-- Reading Atlas — Cloudflare D1 exploration & discovery schema (PR #18)
-- Apply with:  wrangler d1 migrations apply reading-atlas-db --remote
-- All statements are idempotent so the file can be re-run safely.
-- Existing tables from 0001_init.sql / 0002_creator_studio.sql / 0003_personal_exhibitions.sql are untouched.

CREATE TABLE IF NOT EXISTS exploration_state (
  owner_hash TEXT PRIMARY KEY,
  state_json TEXT NOT NULL,
  updated_at TEXT NOT NULL
);

CREATE TABLE IF NOT EXISTS exploration_discoveries (
  owner_hash TEXT NOT NULL,
  discovery_id TEXT NOT NULL,
  kind TEXT NOT NULL CHECK (kind IN ('BOOK', 'QUOTE', 'BOOKMARK', 'NOTE', 'ARCHITECTURE')),
  discovered_at TEXT NOT NULL,
  PRIMARY KEY (owner_hash, discovery_id)
);

CREATE INDEX IF NOT EXISTS idx_exploration_discoveries_owner
  ON exploration_discoveries(owner_hash);

CREATE TABLE IF NOT EXISTS exploration_journal_entries (
  id TEXT PRIMARY KEY,
  owner_hash TEXT NOT NULL,
  event_type TEXT NOT NULL CHECK (event_type IN ('visit', 'discover', 'quest', 'stamp', 'book', 'quote')),
  target_id TEXT NOT NULL,
  label TEXT NOT NULL,
  occurred_at TEXT NOT NULL
);

CREATE INDEX IF NOT EXISTS idx_exploration_journal_owner_time
  ON exploration_journal_entries(owner_hash, occurred_at DESC);
