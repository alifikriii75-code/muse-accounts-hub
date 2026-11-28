# Muse Accounts Hub — Cloudflare

Dashboard untuk menampung banyak akun Muse + chat per akun dari satu tempat.
Dibangun di Cloudflare Workers + D1 + Workers AI. Tanpa build step.

## Yang penting dulu — batas jujur

Ini **bukan Muse itu sendiri**. Muse adalah layanan Meta, tidak ada API
publik resmi untuk login sebagai akun Muse dan chat lewat Worker.

Yang aplikasi ini lakukan:
1. **Dashboard akun** — simpan banyak profil: nama, email, label, warna, catatan.
2. **Chat terpisah per akun** — riwayat tiap akun disimpan sendiri di D1.
3. **Mesin chat per akun, dua jalur:**
   - **Jalur A (kalau kamu punya):** akun diisi `api_endpoint` + `api_key`
     yang kompatibel OpenAI `/chat/completions`, Worker meneruskan ke sana.
   - **Jalur B (default):** Workers AI `@cf/meta/llama-3.1-8b-instruct`.
     Jadi chat-nya jalan, tapi modelnya Llama di Cloudflare, bukan Muse Meta.

**Jangan isi password Meta / Muse di aplikasi ini.** Kolom API hanya untuk
API key / token endpoint sendiri.

## Struktur

```
wrangler.toml        # Worker + Assets (public/) + D1 + Workers AI
schema.sql           # Tabel accounts + messages
src/index.js         # API: CRUD akun, riwayat, /chat
public/index.html    # Dashboard + chat, satu file, Bahasa Indonesia
```

API:
- `GET /api/accounts` — daftar akun (api_key tidak dikembalikan)
- `POST /api/accounts` — tambah akun
- `DELETE /api/accounts/:id` — hapus akun + riwayatnya
- `GET /api/accounts/:id/messages` — riwayat chat akun itu
- `POST /api/accounts/:id/chat` — kirim pesan, simpan user + balasan

## Deploy (10 menit)

Butuh: akun Cloudflare (gratis bisa), Node.js, `wrangler` login.

```bash
cd muse-accounts-cloudflare
npm i -g wrangler        # kalau belum ada
npx wrangler login
npx wrangler d1 create muse-accounts-db
# -> salin database_id yang keluar, tempel ke wrangler.toml

npx wrangler d1 execute muse-accounts-db --file=./schema.sql
npx wrangler deploy
# -> dapat URL https://muse-accounts-hub.<subdomain>.workers.dev
```

Cek cepat setelah deploy:
1. Buka URL, tambah 1 akun tes (nama saja cukup).
2. Kirim 1 pesan chat — harus dibalas Workers AI.
3. Tambah akun ke-2, cek riwayatnya tidak tercampur dengan akun ke-1.

## Sebelum dipakai ramai-ramai

- Pasang **Cloudflare Access** di depan Worker ini, atau tambahkan
  password aplikasi di Worker, supaya hanya kamu yang bisa buka.
- Jangan simpan API key sensitif mentah di D1 untuk produksi —
  enkripsi dulu, atau simpan sebagai Secret per akun di Worker.
- Workers AI dan D1 punya kuota gratis; cek pemakaian di dashboard
  Cloudflare kalau akunnya sudah banyak dan chat-nya ramai.

## Yang masih perlu jawaban dari kamu

1. Akunnya akun login Meta, atau kamu memang punya API key / endpoint?
   Kalau yang pertama, jalur chat-nya tetap Jalur B di atas, plus tombol
   buka cepat ke muse.ai per akun.
2. Berapa akun yang mau ditampung?
3. Sudah punya akun Cloudflare? Kalau belum, saya bisa pandu buatnya,
   atau deploy-kan setelah kamu login wrangler.


Deploy otomatis: Worker muse-accounts-hub terhubung ke repo ini lewat Cloudflare Workers Builds (branch main).
