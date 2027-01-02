-- Reading Atlas — Additive Personal Exhibition System migration (PR #19)
-- DO NOT run remotely until PR #19 is reviewed and approved.
-- Preserves all existing `exhibitions` rows from 0003_personal_exhibitions.sql
-- without rebuilding tables or breaking compatibility.

CREATE TABLE IF NOT EXISTS exhibition_metadata (
  exhibition_id TEXT PRIMARY KEY,
  owner_hash TEXT NOT NULL,
  display_kind TEXT NOT NULL DEFAULT 'frame'
    CHECK (display_kind IN ('bookshelf', 'frame', 'writing_frame', 'lectern', 'display_table')),
  collection_tag TEXT NOT NULL DEFAULT 'my_writings',
  privacy_scope TEXT NOT NULL DEFAULT 'public'
    CHECK (privacy_scope IN ('private', 'visitors', 'public')),
  offset_x REAL NOT NULL DEFAULT 0,
  offset_y REAL NOT NULL DEFAULT 0,
  offset_z REAL NOT NULL DEFAULT 0,
  offset_rot_y REAL NOT NULL DEFAULT 0,
  updated_at TEXT NOT NULL
);

CREATE INDEX IF NOT EXISTS idx_exhibition_metadata_owner
  ON exhibition_metadata(owner_hash);

CREATE TABLE IF NOT EXISTS exhibition_collections (
  id TEXT PRIMARY KEY,
  owner_hash TEXT NOT NULL,
  space_id TEXT NOT NULL,
  slug TEXT NOT NULL,
  title TEXT NOT NULL,
  description TEXT NOT NULL DEFAULT '',
  sort_order INTEGER NOT NULL DEFAULT 0,
  created_at TEXT NOT NULL,
  updated_at TEXT NOT NULL
);

CREATE INDEX IF NOT EXISTS idx_exhibition_collections_space
  ON exhibition_collections(space_id, sort_order);
