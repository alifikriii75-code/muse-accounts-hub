-- Jalankan sekali setelah D1 dibuat:
-- npx wrangler d1 execute muse-accounts-db --file=./schema.sql
-- Aman dijalankan ulang: semua CREATE memakai IF NOT EXISTS.

CREATE TABLE IF NOT EXISTS accounts (
  id TEXT PRIMARY KEY,
  name TEXT NOT NULL,
  email TEXT,
  label TEXT,
  color TEXT DEFAULT '#7c5cff',
  provider TEXT DEFAULT 'muse',
  api_endpoint TEXT,
  api_key TEXT,
  notes TEXT,
  created_at INTEGER NOT NULL
);

CREATE TABLE IF NOT EXISTS messages (
  id TEXT PRIMARY KEY,
  account_id TEXT NOT NULL,
  role TEXT NOT NULL, -- 'user' atau 'assistant'
  content TEXT NOT NULL,
  created_at INTEGER NOT NULL,
  FOREIGN KEY (account_id) REFERENCES accounts(id) ON DELETE CASCADE
);

CREATE INDEX IF NOT EXISTS idx_messages_account ON messages(account_id, created_at);

-- Wadah pipeline konten: satu item = satu konten yang mengalir
-- Riset -> Bikin Konten -> Upload -> Selesai.
-- brief sengaja PENDEK (ringkasan handoff), supaya akun tahap berikut
-- tidak perlu membaca seluruh percakapan riset: hemat token.
CREATE TABLE IF NOT EXISTS items (
  id TEXT PRIMARY KEY,
  title TEXT NOT NULL,
  brief TEXT NOT NULL DEFAULT '',
  source TEXT NOT NULL DEFAULT '',
  result TEXT NOT NULL DEFAULT '',
  stage TEXT NOT NULL DEFAULT 'riset', -- 'riset' | 'bikin' | 'upload' | 'selesai'
  file_name TEXT NOT NULL DEFAULT '',
  file_size INTEGER NOT NULL DEFAULT 0,
  file_key TEXT NOT NULL DEFAULT '',
  created_at INTEGER NOT NULL,
  updated_at INTEGER NOT NULL
);

CREATE INDEX IF NOT EXISTS idx_items_stage ON items(stage, updated_at);

-- Migrasi untuk database yang sudah ada (jalankan sekali di D1 Console):
-- ALTER TABLE items ADD COLUMN file_name TEXT NOT NULL DEFAULT '';
-- ALTER TABLE items ADD COLUMN file_size INTEGER NOT NULL DEFAULT 0;
-- ALTER TABLE items ADD COLUMN file_key TEXT NOT NULL DEFAULT '';
