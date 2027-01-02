-- Reading Atlas — Additive Exhibition Creation Phase 2 (3D Exhibition Builder) migration
-- DO NOT run remotely until PR is reviewed and approved.
-- Preserves ALL existing tables from 0001..0006 completely untouched.
--
-- A placement row only references `exhibition_projects.id` and `exhibition_project_items.id`.
-- Deleting or clearing a 3D placement NEVER deletes the source item, creation, or journal.

CREATE TABLE IF NOT EXISTS exhibition_builder_layouts (
  id TEXT PRIMARY KEY,
  exhibition_id TEXT NOT NULL,
  item_id TEXT NOT NULL,
  owner_hash TEXT NOT NULL,
  display_kind TEXT NOT NULL DEFAULT 'frame'
    CHECK (display_kind IN ('bookshelf', 'frame', 'writing_frame', 'lectern', 'display_table')),
  pos_x REAL NOT NULL DEFAULT 0,
  pos_y REAL NOT NULL DEFAULT 0,
  pos_z REAL NOT NULL DEFAULT 0,
  rot_y REAL NOT NULL DEFAULT 0,
  scale REAL NOT NULL DEFAULT 1,
  sort_order INTEGER NOT NULL DEFAULT 0,
  created_at TEXT NOT NULL,
  updated_at TEXT NOT NULL
);

CREATE INDEX IF NOT EXISTS idx_exhibition_builder_layouts_ex
  ON exhibition_builder_layouts(exhibition_id, sort_order, created_at);
CREATE INDEX IF NOT EXISTS idx_exhibition_builder_layouts_item
  ON exhibition_builder_layouts(item_id);
CREATE INDEX IF NOT EXISTS idx_exhibition_builder_layouts_owner
  ON exhibition_builder_layouts(owner_hash);
