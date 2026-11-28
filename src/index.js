/**
 * Muse Accounts Hub — Cloudflare Worker + D1 + Workers AI
 *
 * Batas jujur:
 * - Ini BUKAN Muse itu sendiri. Muse adalah layanan Meta, tidak ada API
 *   publik resmi untuk login sebagai akun Muse dan chat lewat Worker.
 * - Yang aplikasi ini lakukan:
 *   1. Dashboard untuk banyak profil akun (nama, email, label, catatan).
 *   2. Riwayat chat TERPISAH per akun, disimpan di D1.
 *   3. Chat per akun lewat salah satu dari dua jalur:
 *      a. Kalau akun punya api_endpoint + api_key (endpoint yang
 *         kompatibel OpenAI /chat/completions), Worker meneruskan ke sana.
 *      b. Kalau tidak, pakai Workers AI (Llama) sebagai mesin chatnya.
 * - JANGAN isi password Meta/Muse ke kolom api_key.
 */

function json(data, status = 200) {
  return new Response(JSON.stringify(data), {
    status,
    headers: { "Content-Type": "application/json; charset=utf-8" },
  });
}

function id() {
  return crypto.randomUUID();
}

async function handleApi(request, env) {
  const url = new URL(request.url);
  const parts = url.pathname.split("/").filter(Boolean); // api, accounts, ...
  const method = request.method;

  if (!env.DB) return json({ error: "D1 belum terhubung. Cek wrangler.toml." }, 500);

  // GET /api/accounts
  if (parts[1] === "accounts" && parts.length === 2 && method === "GET") {
    const { results } = await env.DB.prepare(
      "SELECT id, name, email, label, color, provider, api_endpoint, notes, created_at FROM accounts ORDER BY created_at ASC"
    ).all();
    return json({ accounts: results || [] });
  }

  // POST /api/accounts
  if (parts[1] === "accounts" && parts.length === 2 && method === "POST") {
    const b = await request.json().catch(() => ({}));
    if (!b.name) return json({ error: "Nama akun wajib diisi." }, 400);
    const now = Date.now();
    const row = {
      id: id(), name: b.name, email: b.email || "", label: b.label || "",
      color: b.color || "#7c5cff", provider: b.provider || "muse",
      api_endpoint: b.api_endpoint || "", api_key: b.api_key || "",
      notes: b.notes || "", created_at: now,
    };
    await env.DB.prepare(
      "INSERT INTO accounts (id,name,email,label,color,provider,api_endpoint,api_key,notes,created_at) VALUES (?,?,?,?,?,?,?,?,?,?)"
    ).bind(row.id, row.name, row.email, row.label, row.color, row.provider, row.api_endpoint, row.api_key, row.notes, row.created_at).run();
    return json({ account: { ...row, api_key: row.api_key ? "••••" : "" } }, 201);
  }

  // DELETE /api/accounts/:id
  if (parts[1] === "accounts" && parts.length === 3 && method === "DELETE") {
    await env.DB.prepare("DELETE FROM messages WHERE account_id = ?").bind(parts[2]).run();
    await env.DB.prepare("DELETE FROM accounts WHERE id = ?").bind(parts[2]).run();
    return json({ ok: true });
  }

  // GET /api/accounts/:id/messages
  if (parts[1] === "accounts" && parts.length === 4 && parts[3] === "messages" && method === "GET") {
    const { results } = await env.DB.prepare(
      "SELECT id, role, content, created_at FROM messages WHERE account_id = ? ORDER BY created_at ASC LIMIT 100"
    ).bind(parts[2]).all();
    return json({ messages: results || [] });
  }

  // POST /api/accounts/:id/chat  { message }
  if (parts[1] === "accounts" && parts.length === 4 && parts[3] === "chat" && method === "POST") {
    const b = await request.json().catch(() => ({}));
    const text = (b.message || "").trim();
    if (!text) return json({ error: "Pesan kosong." }, 400);

    const acc = await env.DB.prepare(
      "SELECT * FROM accounts WHERE id = ?"
    ).bind(parts[2]).first();
    if (!acc) return json({ error: "Akun tidak ditemukan." }, 404);

    const now = Date.now();
    await env.DB.prepare(
      "INSERT INTO messages (id, account_id, role, content, created_at) VALUES (?,?,?,?,?)"
    ).bind(id(), acc.id, "user", text, now).run();

    const { results: hist } = await env.DB.prepare(
      "SELECT role, content FROM messages WHERE account_id = ? ORDER BY created_at DESC LIMIT 20"
    ).bind(acc.id).all();
    const history = (hist || []).reverse().map((m) => ({ role: m.role, content: m.content }));

    let reply = "";
    try {
      if (acc.api_endpoint && acc.api_key) {
        // Jalur A: endpoint OpenAI-compatible milik akun itu sendiri.
        const r = await fetch(acc.api_endpoint, {
          method: "POST",
          headers: { "Content-Type": "application/json", Authorization: `Bearer ${acc.api_key}` },
          body: JSON.stringify({
            model: b.model || "gpt-4o-mini",
            messages: [
              { role: "system", content: `Kamu adalah asisten untuk akun ${acc.name} (${acc.email || "-"}). Jawab dalam Bahasa Indonesia.` },
              ...history,
            ],
          }),
        });
        if (!r.ok) throw new Error(`Endpoint akun balas HTTP ${r.status}`);
        const j = await r.json();
        reply = j.choices?.[0]?.message?.content || "";
      } else if (env.AI) {
        // Jalur B: Workers AI (default).
        const r = await env.AI.run("@cf/meta/llama-3.3-70b-instruct-fp8-fast", {
          messages: [
            { role: "system", content: `Kamu adalah asisten untuk akun ${acc.name}. Jawab dalam Bahasa Indonesia, singkat dan membantu.` },
            ...history,
          ],
        });
        reply = r.response || "";
      } else {
        reply = "Workers AI belum aktif di Worker ini. Isi api_endpoint + api_key di akun ini, atau aktifkan Workers AI di dashboard Cloudflare.";
      }
    } catch (e) {
      reply = `Maaf, chat gagal: ${e.message}. Cek api_endpoint / api_key akun ini, atau coba lagi.`;
    }

    if (!reply) reply = "Maaf, tidak ada balasan dari model.";
    await env.DB.prepare(
      "INSERT INTO messages (id, account_id, role, content, created_at) VALUES (?,?,?,?,?)"
    ).bind(id(), acc.id, "assistant", reply, Date.now()).run();
    return json({ reply });
  }

  return json({ error: "Rute API tidak dikenal." }, 404);
}

export default {
  async fetch(request, env) {
    const url = new URL(request.url);
    if (url.pathname.startsWith("/api/")) return handleApi(request, env);
    // Selain /api/*, sajikan frontend statis dari ./public
    if (env.ASSETS) return env.ASSETS.fetch(request);
    return new Response("Frontend belum ter-deploy. Cek folder public/.", { status: 500 });
  },
};
