BEGIN;
ALTER TABLE scenarios ADD COLUMN IF NOT EXISTS share_id uuid;
CREATE UNIQUE INDEX IF NOT EXISTS scenarios_by_share_id ON scenarios (share_id) WHERE share_id IS NOT NULL;
COMMIT;
