/**
 * Wadah Konten — Cloudflare Worker + D1 (+ Workers AI untuk draf kasar)
 *
 * Batas jujur:
 * - Ini BUKAN Muse itu sendiri dan TIDAK login ke akun Muse Meta.
 *   Muse adalah layanan Meta, tidak ada API publik resmi untuk login
 *   sebagai akun Muse dan chat lewat Worker.
 * - Yang aplikasi ini lakukan: satu papan kerja bersama (wadah) untuk
 *   tiga tahap — Riset -> Bikin Konten -> Upload -> Selesai.
 *   Akun Riset menulis ide + brief PENDEK, akun Bikin Konten mengambil
 *   ide itu dan menaruh hasilnya, akun Upload mengambil hasil jadi itu.
 *   Brief sengaja pendek supaya tahap berikut hemat token: tidak perlu
 *   membaca seluruh percakapan riset.
 * - Chat Llama lama (per akun) tetap tersedia lewat /api/accounts/:id/chat
 *   sebagai draf kasar gratis, tapi BUKAN Muse.
 * - JANGAN isi password Meta/Muse ke kolom api_key.
 */

const STAGES = ["riset", "bikin", "upload", "selesai"];

const HTML = `<!doctype html>
<html lang="id">
<head>
<meta charset="utf-8">
<meta name="viewport" content="width=device-width, initial-scale=1">
<title>Wadah Konten — Riset, Bikin, Upload</title>
<style>
*{box-sizing:border-box} body{margin:0;font-family:system-ui,-apple-system,Segoe UI,Roboto,sans-serif;background:#0f1220;color:#eef0ff}
.wrap{max-width:1100px;margin:0 auto;padding:16px}
h1{font-size:22px;margin:4px 0 2px} p.muted{color:#aab0d6;font-size:13px;margin:4px 0 14px}
.card{background:#1b1f38;border:1px solid #2a2f4d;border-radius:12px;padding:12px}
.note{font-size:12px;color:#ffb86b;background:#2a2113;border:1px solid #5a431a;padding:10px;border-radius:10px;margin:10px 0}
input,textarea{width:100%;padding:9px 10px;margin:6px 0;border-radius:8px;border:1px solid #33395e;background:#12152a;color:#fff}
button{padding:8px 12px;border:0;border-radius:9px;background:#7c5cff;color:#fff;font-weight:700;cursor:pointer;margin:2px}
button.ghost{background:#2a2f4d} button.danger{background:#c0392b} button.green{background:#1e7a4c}
.flow{display:flex;gap:6px;flex-wrap:wrap;margin:8px 0;font-size:13px;color:#aab0d6}
.flow b{color:#fff}
.board{display:grid;grid-template-columns:repeat(4,1fr);gap:12px;margin-top:12px;align-items:start}
.col h3{margin:2px 0 8px;font-size:15px}
.col .count{color:#aab0d6;font-weight:400;font-size:12px}
.item{background:#12152a;border:1px solid #33395e;border-radius:10px;padding:10px;margin-bottom:10px}
.item h4{margin:0 0 6px;font-size:14px}
.item p{margin:4px 0;font-size:13px;line-height:1.5;white-space:pre-wrap}
.item .lbl{font-size:11px;color:#9db4ff;text-transform:uppercase;letter-spacing:.04em}
.item .src{font-size:12px;color:#aab0d6;word-break:break-all}
.item .res{font-size:13px;background:#1b1f38;border:1px solid #2a2f4d;border-radius:8px;padding:8px}
@media(max-width:860px){.board{grid-template-columns:1fr 1fr}}
@media(max-width:560px){.board{grid-template-columns:1fr}}
</style>
</head>
<body>
<div class="wrap">
<h1>Wadah Konten</h1>
<p class="muted">Satu papan kerja bersama untuk 3 tahap: Riset → Bikin Konten → Upload.</p>
<div class="flow"><span><b>1. Riset</b> taruh ide + brief pendek</span><span>→</span><span><b>2. Bikin Konten</b> ambil ide, taruh hasil jadi</span><span>→</span><span><b>3. Upload</b> ambil hasil jadi, upload</span><span>→</span><span><b>Selesai</b></span></div>
<div class="note">⚠️ Ini wadah kerja bersama, bukan Muse-nya Meta. Akun Muse tidak login di sini dan tidak saling memicu otomatis — tiap akun membuka papan ini dari HP yang sama, mengambil kerja di tahapnya, lalu memindahkan ke tahap berikut. Brief sengaja pendek supaya hemat token.</div>

<div class="card">
<h3 style="margin:0 0 6px">+ Ide baru (dari Riset)</h3>
<input id="title" placeholder="Judul ide / konten, contoh: 5 cara hemat token saat bikin video">
<textarea id="brief" rows="3" maxlength="2000" placeholder="Brief singkat untuk tahap Bikin Konten — judul, poin penting, dan nada konten. Cukup ringkas saja, jangan tempel seluruh hasil riset."></textarea>
<input id="source" placeholder="Sumber / link riset (opsional)">
<button id="add" style="width:100%">Simpan ke tahap Riset</button>
</div>

<div class="board" id="board"></div>
<div style="margin-top:12px"><button class="ghost" id="refresh">Muat ulang papan</button></div>
</div>
<script>
const STAGES=[['riset','Riset'],['bikin','Bikin Konten'],['upload','Upload'],['selesai','Selesai']];
const NEXT={riset:'bikin',bikin:'upload',upload:'selesai'};
const NEXT_LABEL={riset:'→ Bikin Konten',bikin:'→ Upload',upload:'→ Selesai'};
const PREV={bikin:'riset',upload:'bikin',selesai:'upload'};
let items=[];
const $=s=>document.querySelector(s);
const esc=s=>(s||'').replace(/</g,'&lt;').replace(/>/g,'&gt;');
async function load(){
  const r=await fetch('/api/items'); const j=await r.json();
  items=j.items||[]; render();
}
function render(){
  $('#board').innerHTML=STAGES.map(([key,label])=>{
    const list=items.filter(i=>i.stage===key);
    return \`<div class="col card"><h3>\${label} <span class="count">(\${list.length})</span></h3>\`+
    (list.map(it=>\`<div class="item"><h4>\${esc(it.title)}</h4>
      \${it.brief?\`<div class="lbl">Brief</div><p>\${esc(it.brief)}</p>\`:''}
      \${it.source?\`<div class="lbl">Sumber</div><p class="src">\${esc(it.source)}</p>\`:''}
      \${it.result?\`<div class="lbl">Hasil</div><p class="res">\${esc(it.result)}</p>\`:''}
      \${it.has_file?\`<div class="lbl">File konten</div><p>📥 \${esc(it.file_name||'file')} (\${(it.file_size/1048576).toFixed(1)} MB)</p><div><a href="/api/items/\${it.id}/file"><button class="green">Download file</button></a></div>\`:''}
      <div class="lbl">Upload file konten</div>
      <input type="file" id="file-\${it.id}">
      <div><button class="ghost" onclick="uploadFile('\${it.id}')">Upload file ini</button></div>
      <textarea id="res-\${it.id}" rows="2" placeholder="Tulis hasil / link hasil jadi di sini…">\${esc(it.result||'')}</textarea>
      <div><button class="green" onclick="saveResult('\${it.id}')">Simpan hasil</button></div>
      <div>\${PREV[it.stage]?\`<button class="ghost" onclick="move('\${it.id}','\${PREV[it.stage]}')">← Kembali</button>\`:''}
      \${NEXT[it.stage]?\`<button onclick="move('\${it.id}','\${NEXT[it.stage]}')">\${NEXT_LABEL[it.stage]}</button>\`:''}
      <button class="danger" onclick="del('\${it.id}')">Hapus</button></div>
    </div>\`).join('')||'<p class="muted">Belum ada.</p>')+\`</div>\`;
  }).join('');
}
window.move=async(id,stage)=>{ await fetch(\`/api/items/\${id}\`,{method:'PATCH',headers:{'Content-Type':'application/json'},body:JSON.stringify({stage})}); await load(); };
window.del=async(id)=>{ if(!confirm('Hapus item ini dari papan?')) return; await fetch(\`/api/items/\${id}\`,{method:'DELETE'}); await load(); };
window.uploadFile=async(id)=>{
  const input=document.getElementById('file-'+id);
  if(!input.files || !input.files[0]) return alert('Pilih dulu file yang mau diunggah.');
  const fd=new FormData(); fd.append('file', input.files[0]);
  const r=await fetch(\`/api/items/\${id}/upload\`,{method:'POST',body:fd});
  const j=await r.json(); if(!r.ok) return alert(j.error||'Upload gagal');
  await load(); alert('File terunggah: '+j.file_name);
};
window.saveResult=async(id)=>{
  const v=document.getElementById('res-'+id).value.trim();
  await fetch(\`/api/items/\${id}\`,{method:'PATCH',headers:{'Content-Type':'application/json'},body:JSON.stringify({result:v})});
  await load(); alert('Hasil tersimpan.');
};
$('#add').onclick=async()=>{
  const body={title:$('#title').value.trim(),brief:$('#brief').value.trim(),source:$('#source').value.trim()};
  if(!body.title) return alert('Judul wajib diisi');
  const r=await fetch('/api/items',{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify(body)});
  const j=await r.json(); if(!r.ok) return alert(j.error||'Gagal');
  $('#title').value=''; $('#brief').value=''; $('#source').value='';
  await load();
};
$('#refresh').onclick=load;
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

  // ---- Wadah pipeline ----
  // GET /api/items
  if (parts[1] === "items" && parts.length === 2 && method === "GET") {
    const { results } = await env.DB.prepare(
      "SELECT id, title, brief, source, result, stage, file_name, file_size, file_key, created_at, updated_at FROM items ORDER BY updated_at DESC LIMIT 200"
    ).all();
    return json({ items: (results || []).map((r) => ({ ...r, has_file: !!r.file_key })) });
  }

  // POST /api/items/:id/upload — upload file konten (multipart, field "file").
  // Disimpan di R2 bucket FILES, metadata dicatat di D1. Maks 100 MB.
  if (parts[1] === "items" && parts.length === 4 && parts[3] === "upload" && method === "POST") {
    if (!env.FILES) return json({ error: "Penyimpanan file (R2) belum terhubung ke Worker ini." }, 500);
    const item = await env.DB.prepare("SELECT * FROM items WHERE id = ?").bind(parts[2]).first();
    if (!item) return json({ error: "Item tidak ditemukan." }, 404);
    const form = await request.formData().catch(() => null);
    const file = form && form.get("file");
    if (!file || typeof file.stream !== "function") return json({ error: "Tidak ada file yang diunggah." }, 400);
    if (file.size > 100 * 1024 * 1024) return json({ error: "File terlalu besar, maks 100 MB." }, 400);
    const safeName = (file.name || "file").replace(/[^A-Za-z0-9._-]+/g, "_").slice(0, 120) || "file";
    const key = `items/${parts[2]}/${Date.now()}-${safeName}`;
    await env.FILES.put(key, file.stream(), {
      httpMetadata: { contentType: file.type || "application/octet-stream" },
    });
    await env.DB.prepare(
      "UPDATE items SET file_name=?, file_size=?, file_key=?, updated_at=? WHERE id=?"
    ).bind(safeName, file.size, key, Date.now(), parts[2]).run();
    return json({ ok: true, file_name: safeName, file_size: file.size });
  }

  // GET /api/items/:id/file — download file konten (untuk akun Upload: klik, unduh).
  if (parts[1] === "items" && parts.length === 4 && parts[3] === "file" && method === "GET") {
    if (!env.FILES) return json({ error: "Penyimpanan file (R2) belum terhubung ke Worker ini." }, 500);
    const item = await env.DB.prepare("SELECT * FROM items WHERE id = ?").bind(parts[2]).first();
    if (!item || !item.file_key) return json({ error: "Belum ada file untuk item ini." }, 404);
    const obj = await env.FILES.get(item.file_key);
    if (!obj) return json({ error: "File tidak ditemukan di penyimpanan." }, 404);
    const headers = new Headers();
    obj.writeHttpMetadata(headers);
    headers.set("Content-Disposition", `attachment; filename="${(item.file_name || "file").replace(/"/g, "")}"`);
    return new Response(obj.body, { headers });
  }

  // POST /api/items  { title, brief, source }
  if (parts[1] === "items" && parts.length === 2 && method === "POST") {
    const b = await request.json().catch(() => ({}));
    const title = (b.title || "").trim();
    if (!title) return json({ error: "Judul ide wajib diisi." }, 400);
    const now = Date.now();
    const row = {
      id: id(), title, brief: (b.brief || "").trim().slice(0, 2000),
      source: (b.source || "").trim().slice(0, 500),
      result: "", stage: "riset", created_at: now, updated_at: now,
    };
    await env.DB.prepare(
      "INSERT INTO items (id,title,brief,source,result,stage,created_at,updated_at) VALUES (?,?,?,?,?,?,?,?)"
    ).bind(row.id, row.title, row.brief, row.source, row.result, row.stage, row.created_at, row.updated_at).run();
    return json({ item: row }, 201);
  }

  // PATCH /api/items/:id  { stage, brief, result, title, source }
  if (parts[1] === "items" && parts.length === 3 && method === "PATCH") {
    const b = await request.json().catch(() => ({}));
    const cur = await env.DB.prepare("SELECT * FROM items WHERE id = ?").bind(parts[2]).first();
    if (!cur) return json({ error: "Item tidak ditemukan." }, 404);
    const next = {
      title: (b.title ?? cur.title).toString().trim() || cur.title,
      brief: (b.brief ?? cur.brief).toString().slice(0, 2000),
      source: (b.source ?? cur.source).toString().slice(0, 500),
      result: (b.result ?? cur.result).toString().slice(0, 4000),
      stage: STAGES.includes(b.stage) ? b.stage : cur.stage,
    };
    await env.DB.prepare(
      "UPDATE items SET title=?, brief=?, source=?, result=?, stage=?, updated_at=? WHERE id=?"
    ).bind(next.title, next.brief, next.source, next.result, next.stage, Date.now(), parts[2]).run();
    return json({ item: { ...cur, ...next } });
  }

  // DELETE /api/items/:id
  if (parts[1] === "items" && parts.length === 3 && method === "DELETE") {
    await env.DB.prepare("DELETE FROM items WHERE id = ?").bind(parts[2]).run();
    return json({ ok: true });
  }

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
    if (url.pathname === "/" || url.pathname === "/index.html") {
      return new Response(HTML, { headers: { "Content-Type": "text/html; charset=utf-8" } });
    }
    return new Response("Not found", { status: 404 });
  },
};
