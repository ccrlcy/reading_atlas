-- Reading Atlas — Cloudflare D1 initial schema (PR #12: cloud sync & shareable room links)
-- Apply with:  wrangler d1 migrations apply reading-atlas-db --remote
-- All statements are idempotent so the file can be re-run safely during setup.

CREATE TABLE IF NOT EXISTS spaces (
  id TEXT PRIMARY KEY,
  owner_hash TEXT NOT NULL,
  share_slug TEXT UNIQUE,
  visibility TEXT NOT NULL DEFAULT 'private',
  title TEXT NOT NULL,
  theme_id TEXT NOT NULL,
  space_type TEXT NOT NULL,
  payload_json TEXT NOT NULL,
  updated_at TEXT NOT NULL,
  created_at TEXT NOT NULL
);

CREATE TABLE IF NOT EXISTS journals (
  owner_hash TEXT PRIMARY KEY,
  payload_json TEXT NOT NULL,
  updated_at TEXT NOT NULL
);

CREATE INDEX IF NOT EXISTS idx_spaces_owner_hash ON spaces(owner_hash);
CREATE INDEX IF NOT EXISTS idx_spaces_share_slug ON spaces(share_slug);
