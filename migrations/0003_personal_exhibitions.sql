-- Reading Atlas — Cloudflare D1 personal exhibition schema (PR #15: Personal Exhibition)
-- Apply with:  wrangler d1 migrations apply reading-atlas-db --remote
-- All statements are idempotent so the file can be re-run safely during setup.
-- Existing tables from 0001_init.sql / 0002_creator_studio.sql are untouched.
--
-- Content and exhibition placement are deliberately separated: an `exhibitions` row only
-- references a `creations.id` (and a `spaces.id`), so the same creation can be exhibited in
-- many spaces/slots, deleting an exhibition never deletes the source creation, and every
-- read joins the live `creations` + `creation_sources` rows so edits always show through.

CREATE TABLE IF NOT EXISTS exhibitions (
  id TEXT PRIMARY KEY,
  owner_hash TEXT NOT NULL,
  creation_id TEXT NOT NULL,
  space_id TEXT NOT NULL,
  exhibition_type TEXT NOT NULL CHECK (exhibition_type IN ('bookshelf', 'frame', 'lectern')),
  slot_key TEXT NOT NULL,
  position_json TEXT NOT NULL DEFAULT '{"x":0,"y":0,"z":0,"rotY":0}',
  sort_order INTEGER NOT NULL DEFAULT 0,
  visibility TEXT NOT NULL DEFAULT 'public' CHECK (visibility IN ('public', 'private')),
  created_at TEXT NOT NULL,
  updated_at TEXT NOT NULL
);

CREATE INDEX IF NOT EXISTS idx_exhibitions_space_sort ON exhibitions(space_id, sort_order);
CREATE INDEX IF NOT EXISTS idx_exhibitions_creation ON exhibitions(creation_id);
CREATE INDEX IF NOT EXISTS idx_exhibitions_owner ON exhibitions(owner_hash);
