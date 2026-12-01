BEGIN;
CREATE TABLE IF NOT EXISTS accounts (
  id uuid PRIMARY KEY,
  username text NOT NULL UNIQUE,
  password_hash text NOT NULL
);
CREATE TABLE IF NOT EXISTS account_sessions (
  token_hash text PRIMARY KEY,
  account_id uuid NOT NULL REFERENCES accounts (id) ON DELETE CASCADE,
  expires_at timestamptz NOT NULL
);
CREATE INDEX IF NOT EXISTS account_sessions_expiry ON account_sessions (expires_at);
ALTER TABLE scenarios ADD COLUMN IF NOT EXISTS owner_id uuid REFERENCES accounts (id);
CREATE INDEX IF NOT EXISTS scenarios_by_owner ON scenarios (owner_id);
COMMIT;
