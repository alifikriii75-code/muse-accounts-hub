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

const HTML = `<!doctype html>
<html lang="id">
<head>
<meta charset="utf-8">
<meta name="viewport" content="width=device-width, initial-scale=1">
<title>Muse Accounts Hub</title>
<style>
*{box-sizing:border-box} body{margin:0;font-family:system-ui,-apple-system,Segoe UI,Roboto,sans-serif;background:#0f1220;color:#eef0ff}
a{color:#9db4ff} .wrap{display:grid;grid-template-columns:300px 1fr;min-height:100vh}
aside{background:#171a2e;padding:16px;border-right:1px solid #2a2f4d;overflow:auto}
main{padding:20px;display:flex;flex-direction:column;gap:12px;min-width:0}
h1{font-size:20px;margin:4px 0 2px} p.muted{color:#aab0d6;font-size:13px;margin:4px 0 14px}
.card{background:#1b1f38;border:1px solid #2a2f4d;border-radius:12px;padding:12px}
input,textarea,select{width:100%;padding:9px 10px;margin:6px 0;border-radius:8px;border:1px solid #33395e;background:#12152a;color:#fff}
button{padding:9px 14px;border:0;border-radius:9px;background:#7c5cff;color:#fff;font-weight:700;cursor:pointer}
button.ghost{background:#2a2f4d} button.danger{background:#c0392b}
.acc{display:flex;gap:10px;align-items:center;padding:10px;border-radius:10px;cursor:pointer;border:1px solid transparent}
.acc.active{background:#232849;border-color:#7c5cff}
.dot{width:34px;height:34px;border-radius:50%;display:grid;place-items:center;font-weight:800;color:#fff;flex:none}
#chat{flex:1;overflow:auto;display:flex;flex-direction:column;gap:10px;min-height:320px}
.msg{max-width:85%;padding:10px 12px;border-radius:12px;white-space:pre-wrap;line-height:1.5}
.msg.user{align-self:flex-end;background:#7c5cff}
.msg.assistant{align-self:flex-start;background:#232849}
.row{display:flex;gap:8px} .row input{flex:1}
.note{font-size:12px;color:#ffb86b;background:#2a2113;border:1px solid #5a431a;padding:10px;border-radius:10px}
@media(max-width:760px){.wrap{grid-template-columns:1fr} aside{border-right:0}}
</style>
</head>
<body>
<div class="wrap">
<aside>
<h1>Muse Accounts Hub</h1>
<p class="muted">Dashboard banyak akun + chat per akun, di Cloudflare.</p>
<div class="note">⚠️ Ini bukan Muse-nya Meta. Jangan isi password Meta/Muse di sini. Kolom API hanya kalau kamu punya endpoint API sendiri.</div>
<div id="list" style="margin-top:12px"></div>
<div class="card" style="margin-top:14px">
<h3 style="margin:0 0 6px">+ Tambah akun</h3>
<input id="name" placeholder="Nama akun, contoh: Muse Utama">
<input id="email" placeholder="Email (opsional)">
<input id="label" placeholder="Label, contoh: Pribadi / Kerja">
<input id="api_endpoint" placeholder="API endpoint (opsional, OpenAI-compatible)">
<input id="api_key" placeholder="API key (opsional)" type="password">
<input id="color" type="color" value="#7c5cff">
<textarea id="notes" placeholder="Catatan"></textarea>
<button id="add" style="width:100%">Simpan akun</button>
</div>
</aside>
<main>
<div class="card"><strong id="title">Pilih akun di kiri</strong><div class="muted" id="subtitle">Riwayat chat tersimpan terpisah per akun di D1.</div></div>
<div id="chat" class="card"></div>
<div class="row"><input id="input" placeholder="Tulis pesan untuk akun yang aktif…" disabled><button id="send" disabled>Kirim</button></div>
<div class="row"><button class="ghost" id="refresh">Muat ulang</button><button class="danger" id="del" disabled>Hapus akun aktif</button></div>
</main>
</div>
<script>
let accounts=[], active=null;
const $=s=>document.querySelector(s);
async function load(){
  const r=await fetch('/api/accounts'); const j=await r.json();
  accounts=j.accounts||[]; renderList();
  if(!active && accounts[0]) select(accounts[0].id);
}
function renderList(){
  $('#list').innerHTML=accounts.map(a=>\`<div class="acc \${a.id===active?'active':''}" onclick="select('\${a.id}')"><div class="dot" style="background:\${a.color}">\${(a.name||'?')[0].toUpperCase()}</div><div><b>\${a.name}</b><br><span class="muted">\${a.email||''} \${a.label?'· '+a.label:''}</span></div></div>\`).join('')||'<p class="muted">Belum ada akun.</p>';
}
async function select(id){
  active=id; renderList();
  const a=accounts.find(x=>x.id===id); if(!a) return;
  $('#title').textContent=a.name; $('#subtitle').textContent=(a.email||'')+(a.label?' · '+a.label:'');
  $('#input').disabled=false; $('#send').disabled=false; $('#del').disabled=false;
  const r=await fetch(\`/api/accounts/\${id}/messages\`); const j=await r.json();
  $('#chat').innerHTML=(j.messages||[]).map(m=>\`<div class="msg \${m.role}">\${m.content.replace(/</g,'&lt;')}</div>\`).join('')||'<p class="muted">Belum ada chat untuk akun ini.</p>';
  $('#chat').scrollTop=99999;
}
window.select=select;
$('#add').onclick=async()=>{
  const body={name:$('#name').value.trim(),email:$('#email').value.trim(),label:$('#label').value.trim(),api_endpoint:$('#api_endpoint').value.trim(),api_key:$('#api_key').value.trim(),color:$('#color').value,notes:$('#notes').value.trim()};
  if(!body.name) return alert('Nama wajib diisi');
  const r=await fetch('/api/accounts',{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify(body)});
  const j=await r.json(); if(!r.ok) return alert(j.error||'Gagal');
  ['name','email','label','api_endpoint','api_key','notes'].forEach(i=>document.getElementById(i).value='');
  await load(); select(j.account.id);
};
async function send(){
  const v=$('#input').value.trim(); if(!v||!active) return;
  $('#input').value=''; $('#chat').innerHTML+=\`<div class="msg user">\${v.replace(/</g,'&lt;')}</div>\`;
  const r=await fetch(\`/api/accounts/\${active}/chat\`,{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify({message:v})});
  const j=await r.json(); $('#chat').innerHTML+=\`<div class="msg assistant">\${(j.reply||j.error||'Gagal').replace(/</g,'&lt;')}</div>\`;
  $('#chat').scrollTop=99999;
}
$('#send').onclick=send;
$('#input').onkeydown=e=>{if(e.key==='Enter') send()};
$('#refresh').onclick=load;
$('#del').onclick=async()=>{ if(!active) return; if(!confirm('Hapus akun ini beserta riwayat chatnya?')) return; await fetch(\`/api/accounts/\${active}\`,{method:'DELETE'}); active=null; $('#chat').innerHTML=''; await load(); };
load();
</script>
</body>
</html>
`;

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
        const r = await env.AI.run("@cf/meta/llama-4-scout-17b-16e-instruct", {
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
    // Selain /api/*, sajikan frontend yang sudah disisipkan di file ini.
    // Versi single-file ini khusus buat deploy lewat dashboard di HP:
    // tidak butuh folder public / Static Assets.
    if (url.pathname === "/" || url.pathname === "/index.html") {
      return new Response(HTML, { headers: { "Content-Type": "text/html; charset=utf-8" } });
    }
    return new Response("Not found", { status: 404 });
  },
};
