# Exhibition Creation — Product & Technical Specification

> Status: Approved product direction / Phase 1 implementation scope  
> Project: READING ATLAS  
> Date: 2027-01-02  
> Baseline: `main` (repository state supplied for this task: `13b5dfd`)

## 1. Product definition

Exhibition Creation lets a user compose a 3D exhibition from books, quotations, writing, journals, and exhibition objects. It is not a generic post editor or a static collection page. The user creates a spatial narrative: selecting source material, placing it in a room, explaining the relationships, and deciding who may visit.

**Product promise:** Create a world of your thoughts.

### Approved decisions

| Decision | Approved direction |
|---|---|
| Space ownership | Both: an exhibition room inside a personal library and a separately owned independent exhibition venue |
| Creation method | Free-form creation; do not make templates a prerequisite |
| Audience | Both private/personal records and visitor/public exhibitions |
| Default privacy | Private; publishing requires an explicit user action |
| Interaction style | Quiet, reflective, non-competitive |

## 2. Core product surfaces

### 2.1 Exhibition Builder
Owner-only editing surface for exhibition metadata, content selection, 3D placement, and publication settings.

### 2.2 Exhibition Collection
User-defined collections that group source content for an exhibition. A collection is an organizational layer; it must not duplicate or take ownership of source content.

### 2.3 Exhibition Viewer
Read-only visitor surface for moving through an exhibition, opening displayed content, reading curator notes, and following an optional route.

Builder and Viewer must be separate interaction modes. Visitors must never receive editing capabilities.

## 3. Space model

Two venue types share the same exhibition/content model:

1. **Personal-library exhibition room** — a room or exhibition area associated with an existing personal library space.
2. **Independent exhibition venue** — a separately owned venue that can contain one or more exhibitions/rooms.

The venue type determines ownership and navigation context, not the content schema. Avoid implementing two separate exhibition systems.

Phase 1 must support creating and identifying both venue types in the data/API model. If the current 3D scene cannot yet render a separate venue, expose a valid venue association and keep the UI honest; do not claim an independent 3D venue is complete until it is navigable in the scene.

## 4. Content model

Supported source kinds:

- `BOOK`: book metadata and cover/reference
- `QUOTE`: collected quotation or user-authored sentence
- `WRITING`: user-created writing
- `JOURNAL`: personal reading/thought record, only when its privacy permits exhibition use
- `OBJECT`: an existing or exhibition-specific 3D object

Each exhibition item references a source record where applicable. The exhibition placement is a separate record/value.

**Source preservation invariant:** removing an item from an exhibition removes only the exhibition association/placement. It must never delete the original book, quote, writing, journal, or creation.

**Privacy invariant:** publishing an exhibition must not expose a private source. Check the source's current authorization on the server when adding it and when returning visitor-visible exhibition data. If source-level permissions do not permit the intended audience, reject or omit the item with an explicit owner-facing explanation.

## 5. Exhibition metadata

Required/optional fields:

| Field | Requirement |
|---|---|
| Title | Required, trimmed, bounded length |
| Description | Optional, bounded length |
| Subtitle | Optional |
| Cover/thumbnail | Optional; use an existing supported asset reference |
| Theme/topic | Optional |
| Venue type/reference | Required |
| Privacy | Required: PRIVATE / VISITORS / PUBLIC |
| Publication state | Draft / Published; publishing is explicit |
| Created/updated timestamps | Server-managed |
| Owner | Server-derived from authenticated identity |

Do not trust client-supplied owner IDs or owner hashes.

## 6. User-defined collections

Users can create, rename, describe, reorder, and delete collections within an exhibition.

Collection fields:
- exhibition reference
- name
- optional description
- sort order
- optional cover/reference

Deleting a collection must not delete source content. Define whether its items are detached or reassigned; default to detaching exhibition-item associations while preserving the sources.

## 7. 3D placement model

A displayed item has a placement independent from its source content:

- position: x, y, z
- rotation: x, y, z (document units and radians/degrees consistently)
- scale: x, y, z or validated uniform scale
- display kind / presentation type
- optional parent/group identifier
- stable ordering

Builder operations:
- add from collection/source
- select
- move
- rotate
- scale
- duplicate
- delete placement
- align/snap (where supported)
- group/ungroup (later if it materially complicates Phase 1)
- save and reload

Do not accept arbitrary executable or unbounded JSON. Validate numeric values, allowed display kinds, ownership, and object counts server-side. Keep placement writes atomic where practical.

Undo/redo, free wall/floor construction, advanced lighting, and multi-room path editing are not Phase 1 requirements.

## 8. Curatorial layer

Later phases add:
- exhibition introduction and curator note
- per-item captions
- optional visitor route/sequence
- related-content links
- quiet visitor reactions

A route is guidance, not forced movement. Visitors retain free navigation.

## 9. Privacy and authorization

Preserve the existing three-level policy:

- `PRIVATE`: owner only
- `VISITORS`: valid visitors under the existing sharing/space access rules
- `PUBLIC`: publicly viewable through supported public discovery/access routes

Enforce authorization on every server read/write path. Hiding UI controls is not authorization.

Required checks:
- only owner may create/update/delete exhibition metadata and placements
- visitors cannot access private exhibitions through direct IDs or guessed share URLs
- visitor/public responses must not expose owner hashes, auth tokens, or private source data
- source content permission is checked independently of exhibition permission
- deleting an exhibition preserves all source creations/content
- changing privacy takes effect immediately on subsequent server requests

## 10. Phase plan

### Phase 1 — Exhibition Core (first implementation PR)

Scope:
1. inspect and document existing D1 schema, API routes, and Personal Exhibition behavior before changing anything
2. create/update/delete exhibition metadata, preserving existing API compatibility
3. support both venue types in the core model (personal-library association and independent venue identity)
4. implement user-defined collection CRUD and ordering
5. connect supported existing source content to exhibition items
6. preserve original content on removal/deletion
7. enforce owner and visitor/source privacy on server
8. add focused automated tests/smoke scripts and update project docs

**Phase 1 explicitly excludes:** the full 3D placement editor, freeform architecture construction, undo/redo, curator route authoring, visitor reactions, monetization, and live deployment.

Acceptance criteria:
- authenticated owner can create, read, update, and delete an exhibition
- owner can create, rename, reorder, and delete collections
- owner can attach and detach supported source items
- reloading returns the same exhibition metadata and collection/item associations
- deleting an exhibition/collection never deletes source content
- non-owner writes are rejected
- private exhibition and private source content are not exposed to visitors
- both venue types can be represented without forking the content model
- migrations are additive, reversible in operational planning, and do not reset existing D1 data
- typecheck/build/tests pass; test evidence is recorded accurately

### Phase 2 — 3D Exhibition Builder
Free placement and transform editing, persistence, desktop/mobile controls, and restore-on-reload.

### Phase 3 — Curatorial System
Curator notes, item captions, exhibition cover/introduction, and optional visitor routes.

### Phase 4 — Exhibition Viewer
Visitor navigation, detail views, privacy-safe source reading, and visitor reactions.

### Phase 5 — Venue Expansion
Editable surfaces/materials, lighting, zones, multiple rooms, signage, and venue navigation.

## 11. Phase 1 engineering workflow

1. Start from the latest `main`; create `feature/exhibition-core`.
2. Inspect existing route handlers, D1 migrations/schema, types, client API, and Personal Exhibition code.
3. Write a short implementation map identifying reusable tables/endpoints and gaps.
4. Design the smallest additive migration only after confirming the current schema.
5. Implement server validation and authorization before exposing UI actions.
6. Implement client workflows and empty/loading/error states.
7. Add tests for owner isolation, privacy, source preservation, and collection ordering.
8. Run the repository's actual typecheck, worker typecheck, build, and relevant tests.
9. Update `docs/PLAN.md` and this spec with implemented status and evidence.
10. Commit and push the branch, then open a PR to `main`. Do not merge or deploy without explicit approval.

## 12. Definition of done

Phase 1 is complete only when all acceptance criteria are evidenced by tests or reproducible manual checks. A code path that has not been executed must be marked unverified. Do not claim browser, mobile, D1, or live verification unless it was actually performed.

## 13. Phase 1 Implementation Record (`feature/exhibition-core`)

> Status: Implemented locally, PR pending review (not merged, not deployed, remote D1 migration NOT applied).

- **Additive migration:** `migrations/0006_exhibition_core.sql`
  - `exhibition_venues` (independent venue identity)
  - `exhibition_projects` (top-level Exhibition metadata, `PERSONAL_LIBRARY` / `INDEPENDENT_VENUE`, `PRIVATE` / `VISITORS` / `PUBLIC`, `DRAFT` / `PUBLISHED`)
  - `exhibition_project_collections` (per-exhibition collections with ordering)
  - `exhibition_project_items` (source references: `BOOK`, `QUOTE`, `WRITING`, `JOURNAL`, `OBJECT`; never copies creation body)
  - Existing `0001`–`0005` tables (including `exhibitions`, `exhibition_metadata`, `exhibition_collections`) remain completely untouched.
- **Worker API (`worker/index.ts`):**
  - `GET/POST /api/exhibition-venues`, `PUT/DELETE /api/exhibition-venues/:id`
  - `GET/POST /api/exhibition-projects`, `GET/PUT/DELETE /api/exhibition-projects/:id`
  - `GET/POST /api/exhibition-projects/:id/collections`, `PUT /api/exhibition-projects/:id/collections/reorder`, `PUT/DELETE /api/exhibition-projects/:id/collections/:colId`
  - `GET/POST /api/exhibition-projects/:id/items`, `PUT/DELETE /api/exhibition-projects/:id/items/:itemId`
- **Client & UI:**
  - `src/exhibition/coreTypes.ts`, `src/exhibition/coreStore.ts` (`localStorage` offline fallback via `reading_atlas_exhibition_core_v1`)
  - `src/ui/exhibitionCorePanel.ts`, integrated into `src/ui/exhibitionManager.ts` via `내 전시 프로젝트` toggle
  - Responsive CSS added to `src/style.css`
- **Verification:**
  - `npm run build` (`tsc --noEmit && tsc --noEmit -p tsconfig.worker.json && vite build`): **PASS** (0 errors)
  - Local `node:sqlite` Worker API, security, privacy, source-preservation, and Personal Exhibition regression suite: **PASS** (`ALL EXHIBITION CORE PHASE 1 & REGRESSION TESTS PASSED`)
  - Browser / Playwright desktop & mobile UI check: **NOT TESTED** in this run
  - Remote D1 migration / Worker deployment: **NOT EXECUTED** (requires explicit approval)
- **Next (Phase 2 — 3D Exhibition Builder):** free placement/transform editor, independent 3D venue navigation, undo/redo, and Playwright desktop/mobile E2E verification.

## 14. Phase 2 Implementation Record (`feature/exhibition-builder-3d`)

> Status: Implemented locally, PR pending review (not merged, not deployed, remote D1 migration NOT applied).

- **Additive migration:** `migrations/0007_exhibition_builder_layouts.sql`
  - `exhibition_builder_layouts` (`id`, `exhibition_id`, `item_id`, `owner_hash`, `display_kind`, `pos_x`, `pos_y`, `pos_z`, `rot_y`, `scale`, `sort_order`, timestamps)
  - Existing `0001`–`0006` tables remain untouched.
- **Worker API (`worker/index.ts`):**
  - `GET /api/exhibition-projects/:id/layout` (optional token; reuses `canVisitorReadProject` & `isItemPubliclyAuthorized`)
  - `PUT /api/exhibition-projects/:id/layout` (owner-scoped; clamps bounds, verifies `item_id` ownership)
  - `DELETE /api/exhibition-projects/:id/layout/:placementId` (owner-scoped; preserves `exhibition_project_items`, `creations`, `journals`)
- **Client & 3D Scene:**
  - `src/exhibition/builderTypes.ts`, `src/exhibition/builderHistory.ts`, `src/exhibition/builderStore.ts`
  - `src/scene/ExhibitionGalleryView.ts` (reuses `createExhibitionObject`/`disposeExhibitionObject` and 65-bone `ReaderCharacter`)
  - Entry wired in `src/ui/exhibitionCorePanel.ts` (`3D 전시실 열기`)
  - Responsive CSS added in `src/style.css` (`.exb-*`)
- **Verification:**
  - `npm run build` (`tsc --noEmit && tsc --noEmit -p tsconfig.worker.json && vite build`): **PASS** (0 errors, 4.45s)
  - Local `node:sqlite` layout CRUD, bounds clamp, Undo/Redo, ownership `403`, `PRIVATE`/`VISITORS`/private-source filtering, and source preservation tests: **PASS**
  - Playwright PC (1280×720) & Mobile (390×844) screenshot capture: **NOT TESTED**
  - Physical iOS/Android device test: **NOT TESTED**
  - Remote D1 `0007` migration / Worker deployment: **NOT EXECUTED**
