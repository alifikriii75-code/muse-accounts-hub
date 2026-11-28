-- Jalankan sekali setelah D1 dibuat:
-- npx wrangler d1 execute muse-accounts-db --file=./schema.sql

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
