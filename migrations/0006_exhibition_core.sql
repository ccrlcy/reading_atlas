-- Reading Atlas — Additive Exhibition Creation Phase 1 (Exhibition Core) migration
-- DO NOT run remotely until PR is reviewed and approved.
-- Preserves ALL existing tables from 0001..0005 (`spaces`, `journals`, `creations`,
-- `exhibitions`, `exhibition_metadata`, `exhibition_collections`, `exploration_*`).
--
-- Note on naming:
--   `exhibitions` (0003) stores individual placed 3D exhibit items inside a personal space.
--   `exhibition_projects` (0006) stores top-level Exhibition entities (metadata, venue
--   type, privacy, publication state) that can live in either a PERSONAL_LIBRARY space
--   or an INDEPENDENT_VENUE.

CREATE TABLE IF NOT EXISTS exhibition_venues (
  id TEXT PRIMARY KEY,
  owner_hash TEXT NOT NULL,
  name TEXT NOT NULL,
  description TEXT NOT NULL DEFAULT '',
  created_at TEXT NOT NULL,
  updated_at TEXT NOT NULL
);

CREATE INDEX IF NOT EXISTS idx_exhibition_venues_owner
  ON exhibition_venues(owner_hash, updated_at DESC);

CREATE TABLE IF NOT EXISTS exhibition_projects (
  id TEXT PRIMARY KEY,
  owner_hash TEXT NOT NULL,
  title TEXT NOT NULL,
  subtitle TEXT NOT NULL DEFAULT '',
  description TEXT NOT NULL DEFAULT '',
  cover_image TEXT NOT NULL DEFAULT '',
  theme TEXT NOT NULL DEFAULT '',
  venue_type TEXT NOT NULL CHECK (venue_type IN ('PERSONAL_LIBRARY', 'INDEPENDENT_VENUE')),
  space_id TEXT,
  venue_id TEXT,
  privacy_scope TEXT NOT NULL DEFAULT 'PRIVATE'
    CHECK (privacy_scope IN ('PRIVATE', 'VISITORS', 'PUBLIC')),
  publication_state TEXT NOT NULL DEFAULT 'DRAFT'
    CHECK (publication_state IN ('DRAFT', 'PUBLISHED')),
  created_at TEXT NOT NULL,
  updated_at TEXT NOT NULL
);

CREATE INDEX IF NOT EXISTS idx_exhibition_projects_owner
  ON exhibition_projects(owner_hash, updated_at DESC);
CREATE INDEX IF NOT EXISTS idx_exhibition_projects_space
  ON exhibition_projects(space_id);
CREATE INDEX IF NOT EXISTS idx_exhibition_projects_venue
  ON exhibition_projects(venue_id);
CREATE INDEX IF NOT EXISTS idx_exhibition_projects_public
  ON exhibition_projects(privacy_scope, publication_state, updated_at DESC);

CREATE TABLE IF NOT EXISTS exhibition_project_collections (
  id TEXT PRIMARY KEY,
  exhibition_id TEXT NOT NULL,
  owner_hash TEXT NOT NULL,
  name TEXT NOT NULL,
  description TEXT NOT NULL DEFAULT '',
  sort_order INTEGER NOT NULL DEFAULT 0,
  created_at TEXT NOT NULL,
  updated_at TEXT NOT NULL
);

CREATE INDEX IF NOT EXISTS idx_exhibition_project_collections_ex
  ON exhibition_project_collections(exhibition_id, sort_order, created_at);
CREATE INDEX IF NOT EXISTS idx_exhibition_project_collections_owner
  ON exhibition_project_collections(owner_hash);

CREATE TABLE IF NOT EXISTS exhibition_project_items (
  id TEXT PRIMARY KEY,
  exhibition_id TEXT NOT NULL,
  collection_id TEXT,
  owner_hash TEXT NOT NULL,
  source_type TEXT NOT NULL CHECK (source_type IN ('BOOK', 'QUOTE', 'WRITING', 'JOURNAL', 'OBJECT')),
  source_id TEXT NOT NULL,
  source_label TEXT NOT NULL DEFAULT '',
  sort_order INTEGER NOT NULL DEFAULT 0,
  created_at TEXT NOT NULL,
  updated_at TEXT NOT NULL,
  UNIQUE (exhibition_id, source_type, source_id)
);

CREATE INDEX IF NOT EXISTS idx_exhibition_project_items_ex
  ON exhibition_project_items(exhibition_id, sort_order, created_at);
CREATE INDEX IF NOT EXISTS idx_exhibition_project_items_col
  ON exhibition_project_items(collection_id);
CREATE INDEX IF NOT EXISTS idx_exhibition_project_items_source
  ON exhibition_project_items(source_type, source_id);
