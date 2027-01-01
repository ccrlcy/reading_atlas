-- Reading Atlas — Cloudflare D1 creator studio schema (PR #13: Creator Studio · M8 Phase 1)
-- Apply with:  wrangler d1 migrations apply reading-atlas-db --remote
-- All statements are idempotent so the file can be re-run safely during setup.
-- Existing `spaces` and `journals` tables from 0001_init.sql are untouched.

CREATE TABLE IF NOT EXISTS creations (
  id TEXT PRIMARY KEY,
  owner_hash TEXT NOT NULL,
  kind TEXT NOT NULL,
  title TEXT NOT NULL,
  body TEXT NOT NULL,
  status TEXT NOT NULL DEFAULT 'draft',
  current_version INTEGER NOT NULL DEFAULT 1,
  created_at TEXT NOT NULL,
  updated_at TEXT NOT NULL
);

CREATE TABLE IF NOT EXISTS creation_versions (
  id TEXT PRIMARY KEY,
  creation_id TEXT NOT NULL,
  version_number INTEGER NOT NULL,
  title TEXT NOT NULL,
  body TEXT NOT NULL,
  created_at TEXT NOT NULL,
  UNIQUE(creation_id, version_number)
);

CREATE TABLE IF NOT EXISTS creation_sources (
  id TEXT PRIMARY KEY,
  creation_id TEXT NOT NULL,
  book_id TEXT,
  quote_id TEXT,
  author_name TEXT,
  book_title TEXT,
  excerpt TEXT,
  created_at TEXT NOT NULL
);

CREATE INDEX IF NOT EXISTS idx_creations_owner_updated ON creations(owner_hash, updated_at DESC);
CREATE INDEX IF NOT EXISTS idx_creation_versions_creation ON creation_versions(creation_id, version_number DESC);
CREATE INDEX IF NOT EXISTS idx_creation_sources_creation ON creation_sources(creation_id);
