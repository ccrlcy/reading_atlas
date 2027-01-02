/**
 * Reading Atlas — Cloudflare Workers + D1 cloud sync & shareable room links.
 *
 * Routes (all JSON, same-origin, no cookies / no login):
 *   GET    /api/health                → { ok: true, db: 'd1' | 'unconfigured' }
 *   GET    /api/spaces                → owner's spaces (X-Owner-Token required)
 *   PUT    /api/spaces/:id            → create/update a space bundle { space, layout } (≤ 128 KB)
 *   DELETE /api/spaces/:id            → delete owner's space
 *   POST   /api/spaces/:id/share      → generate/reuse an 8-char alphanumeric share slug
 *   GET    /api/share/:slug           → public read-only room (no owner fields)
 *   GET    /api/journal               → owner's reading journal backup
 *   PUT    /api/journal               → upsert reading journal backup (≤ 256 KB)
 *   GET    /api/creations             → owner's creations (optional ?kind= filter, sourceCount)
 *   POST   /api/creations             → create creation + v1 snapshot + optional sources[] (≤ 64 KB)
 *   GET    /api/creations/:id         → owner-verified detail including sources[]
 *   PUT    /api/creations/:id         → owner-verified update (version bump on title/body change)
 *   DELETE /api/creations/:id         → owner-verified delete (cascades versions & sources)
 *   GET    /api/creations/:id/versions → owner-verified version history (newest first)
 *   GET    /api/spaces/:id/exhibitions → owner: all joined exhibits · visitor: public only (shared space)
 *   POST   /api/spaces/:id/exhibitions → owner-verified add exhibit (space owner + creation owner)
 *   GET    /api/exhibitions/:id       → owner: any · visitor: public + shared parent space only
 *   PUT    /api/exhibitions/:id       → owner-verified update (type · slot · position · order · visibility)
 *   DELETE /api/exhibitions/:id       → owner-verified delete (never deletes the source creation)
 *   GET    /api/share/:slug           → public read-only room + sanitized public exhibitions[]
 *
 * Owner identity is an anonymous device token (`X-Owner-Token`, ≥ 16 chars) that the
 * client generates once (crypto.randomUUID). Only its SHA-256 hex digest is stored;
 * the raw token never reaches D1.
 *
 * When `env.DB` is not bound yet (D1 not provisioned), `/api/health` still answers 200
 * with `db: 'unconfigured'` and every other `/api/*` route answers 503 `db_unconfigured`
 * so the client degrades silently to localStorage. Non-API requests are served from the
 * static `ASSETS` binding (or 404 when run without assets).
 */

/* ------------------------------------------------------------------ */
/* Minimal Cloudflare binding types (keeps the worker dependency-free) */
/* ------------------------------------------------------------------ */

export interface D1Result<T> {
  results: T[];
  success: boolean;
}

export interface D1PreparedStatement {
  bind(...values: unknown[]): D1PreparedStatement;
  first<T = Record<string, unknown>>(): Promise<T | null>;
  all<T = Record<string, unknown>>(): Promise<D1Result<T>>;
  run(): Promise<{ success: boolean; meta?: { changes?: number } }>;
}

export interface D1Database {
  prepare(query: string): D1PreparedStatement;
}

export interface Fetcher {
  fetch(request: Request): Promise<Response>;
}

export interface Env {
  DB?: D1Database;
  ASSETS?: Fetcher;
}

/* ------------------------------------------------------------------ */
/* Constants & validation                                              */
/* ------------------------------------------------------------------ */

export const MAX_SPACE_BYTES = 128 * 1024;
export const MAX_JOURNAL_BYTES = 256 * 1024;
export const MAX_CREATION_BYTES = 64 * 1024;
export const MAX_CREATION_TITLE = 200;
export const MAX_CREATION_BODY = 60000;
export const MAX_CREATION_SOURCES = 24;
export const OWNER_TOKEN_MIN = 16;
export const OWNER_TOKEN_MAX = 256;
export const SHARE_SLUG_LENGTH = 8;
const MAX_PLACEMENTS = 64;

const SPACE_ID_RE = /^[a-zA-Z0-9_-]{1,48}$/;
const SHARE_SLUG_RE = /^[A-Za-z0-9]{8}$/;
const CREATION_ID_RE = /^[a-zA-Z0-9_-]{1,64}$/;
const EXHIBITION_ID_RE = /^[a-zA-Z0-9_-]{1,64}$/;
const SLOT_KEY_RE = /^[a-zA-Z0-9_-]{1,48}$/;

const EXHIBITION_TYPES = new Set(['bookshelf', 'frame', 'lectern']);
const EXHIBITION_VISIBILITIES = new Set(['public', 'private']);
const MAX_EXHIBITION_BYTES = 16 * 1024;
const MAX_EXHIBITIONS_PER_SPACE = 48;
/** Honest anonymous byline shown beside an exhibited writing (owner identity is never exposed). */
export const EXHIBITION_AUTHOR_LABEL = 'Reading Atlas 독자';

const CREATION_KINDS = new Set(['quote', 'margin_note', 'impression', 'review', 'essay', 'recommendation']);
const CREATION_STATUSES = new Set(['draft', 'saved']);

const SPACE_TYPES = new Set(['standalone', 'room']);
const THEME_IDS = new Set(['classic-library', 'modern-study', 'cozy-reading-room']);
const CLIENT_VISIBILITIES = new Set(['PRIVATE', 'VISITORS', 'PUBLIC']);
const FURNITURE_TYPES = new Set([
  'bookshelf',
  'desk',
  'reading-chair',
  'chair',
  'sofa',
  'side-table',
  'table-lamp',
  'floor-lamp',
  'plant',
  'rug',
  'frame',
  'ornament'
]);

/* Unambiguous alphanumeric alphabet (still [A-Za-z0-9], easier to read aloud). */
const SLUG_ALPHABET = 'ABCDEFGHJKLMNPQRSTUVWXYZabcdefghijkmnopqrstuvwxyz23456789';

/* ------------------------------------------------------------------ */
/* Response helpers                                                    */
/* ------------------------------------------------------------------ */

function jsonResponse(body: unknown, status = 200): Response {
  return new Response(JSON.stringify(body), {
    status,
    headers: {
      'content-type': 'application/json; charset=utf-8',
      'cache-control': 'no-store',
      'x-content-type-options': 'nosniff'
    }
  });
}

function fail(status: number, reason: string, extra: Record<string, unknown> = {}): Response {
  return jsonResponse({ ok: false, reason, ...extra }, status);
}

/* ------------------------------------------------------------------ */
/* Hashing & input sanitisation                                        */
/* ------------------------------------------------------------------ */

export async function sha256Hex(value: string): Promise<string> {
  const bytes = new TextEncoder().encode(value);
  const digest = await crypto.subtle.digest('SHA-256', bytes);
  const view = new Uint8Array(digest);
  let hex = '';
  for (let i = 0; i < view.length; i++) {
    hex += view[i].toString(16).padStart(2, '0');
  }
  return hex;
}

function isValidOwnerToken(raw: string): boolean {
  if (raw.length < OWNER_TOKEN_MIN || raw.length > OWNER_TOKEN_MAX) return false;
  return /^[\x21-\x7e]+$/.test(raw);
}

function cleanText(value: unknown, max: number): string {
  if (typeof value !== 'string') return '';
  return value.replace(/[\u0000-\u001f\u007f<>]/g, '').trim().slice(0, max);
}

/** Multi-line text cleaner: keeps newlines/tabs, strips other control chars and angle brackets. */
function cleanBody(value: unknown, max: number): string {
  if (typeof value !== 'string') return '';
  return value
    .replace(/\r\n?/g, '\n')
    .replace(/[\u0000-\u0008\u000b\u000c\u000e-\u001f\u007f<>]/g, '')
    .trim()
    .slice(0, max);
}

function randomHexId(prefix: string, bytes = 10): string {
  const buf = new Uint8Array(bytes);
  crypto.getRandomValues(buf);
  let out = prefix;
  for (let i = 0; i < buf.length; i++) out += buf[i].toString(16).padStart(2, '0');
  return out;
}

function finiteNumber(value: unknown, fallback: number, min: number, max: number): number {
  if (typeof value !== 'number' || !Number.isFinite(value)) return fallback;
  return Math.max(min, Math.min(max, value));
}

function isoOr(value: unknown, fallback: string): string {
  if (typeof value === 'string') {
    const parsed = Date.parse(value);
    if (!Number.isNaN(parsed)) return new Date(parsed).toISOString();
  }
  return fallback;
}

function asRecord(value: unknown): Record<string, unknown> | null {
  if (!value || typeof value !== 'object' || Array.isArray(value)) return null;
  return value as Record<string, unknown>;
}

function safeParseJson(text: unknown): unknown {
  if (typeof text !== 'string' || !text) return null;
  try {
    return JSON.parse(text);
  } catch {
    return null;
  }
}

/* ------------------------------------------------------------------ */
/* Space payload (stored in `payload_json`)                            */
/* ------------------------------------------------------------------ */

export interface StoredPlacement {
  id: string;
  spaceId: string;
  furnitureType: string;
  positionX: number;
  positionY: number;
  positionZ: number;
  rotationY: number;
  scaleX: number;
  scaleY: number;
  scaleZ: number;
}

export interface StoredSpacePayload {
  space: {
    id: string;
    type: 'standalone' | 'room';
    name: string;
    description: string;
    themeId: 'classic-library' | 'modern-study' | 'cozy-reading-room';
    visibility: 'PRIVATE' | 'VISITORS' | 'PUBLIC';
    createdAt: string;
    updatedAt: string;
  };
  layout: {
    spaceId: string;
    version: number;
    placements: StoredPlacement[];
    updatedAt: string;
  };
}

function sanitizePlacement(raw: unknown, spaceId: string): StoredPlacement | null {
  const r = asRecord(raw);
  if (!r) return null;
  if (typeof r.furnitureType !== 'string' || !FURNITURE_TYPES.has(r.furnitureType)) return null;
  const id =
    typeof r.id === 'string' && r.id.trim()
      ? r.id.replace(/[^a-zA-Z0-9_-]/g, '').slice(0, 40) || `fp_${Math.random().toString(36).slice(2, 10)}`
      : `fp_${Math.random().toString(36).slice(2, 10)}`;
  return {
    id,
    spaceId,
    furnitureType: r.furnitureType,
    positionX: Number(finiteNumber(r.positionX, 0, -20, 20).toFixed(3)),
    positionY: 0,
    positionZ: Number(finiteNumber(r.positionZ, 0, -20, 20).toFixed(3)),
    rotationY: Number(finiteNumber(r.rotationY, 0, -100, 100).toFixed(4)),
    scaleX: Number(finiteNumber(r.scaleX, 1, 0.2, 4).toFixed(3)),
    scaleY: Number(finiteNumber(r.scaleY, 1, 0.2, 4).toFixed(3)),
    scaleZ: Number(finiteNumber(r.scaleZ, 1, 0.2, 4).toFixed(3))
  };
}

/**
 * Normalises a `{ space, layout }` bundle (the client also tolerates a bare space
 * object) into the canonical stored shape. `ownerId` and any unknown fields are
 * dropped so nothing owner-specific ever lands in a shared payload.
 */
export function sanitizeSpacePayload(raw: unknown, pathId: string, now: string): StoredSpacePayload | null {
  const root = asRecord(raw);
  if (!root) return null;
  const spaceRec = asRecord(root.space) ?? root;

  if (typeof spaceRec.id === 'string' && spaceRec.id.trim() !== '' && spaceRec.id !== pathId) {
    return null;
  }

  const type = typeof spaceRec.type === 'string' && SPACE_TYPES.has(spaceRec.type) ? (spaceRec.type as 'standalone' | 'room') : 'standalone';
  const themeId =
    typeof spaceRec.themeId === 'string' && THEME_IDS.has(spaceRec.themeId)
      ? (spaceRec.themeId as StoredSpacePayload['space']['themeId'])
      : 'classic-library';
  const visibility =
    typeof spaceRec.visibility === 'string' && CLIENT_VISIBILITIES.has(spaceRec.visibility)
      ? (spaceRec.visibility as StoredSpacePayload['space']['visibility'])
      : 'PRIVATE';
  const name = cleanText(spaceRec.name, 48) || cleanText(spaceRec.title, 48) || 'Untitled Library';
  const description = cleanText(spaceRec.description, 200);
  const createdAt = isoOr(spaceRec.createdAt, now);
  const updatedAt = isoOr(spaceRec.updatedAt, now);

  const layoutRec = asRecord(root.layout);
  const rawPlacements = layoutRec && Array.isArray(layoutRec.placements) ? layoutRec.placements : [];
  const placements: StoredPlacement[] = [];
  const seenIds = new Set<string>();
  for (const item of rawPlacements.slice(0, MAX_PLACEMENTS)) {
    const clean = sanitizePlacement(item, pathId);
    if (!clean) continue;
    if (seenIds.has(clean.id)) clean.id = `fp_${Math.random().toString(36).slice(2, 10)}`;
    seenIds.add(clean.id);
    placements.push(clean);
  }
  const layoutUpdatedAt = layoutRec ? isoOr(layoutRec.updatedAt, updatedAt) : updatedAt;
  const version = layoutRec ? Math.max(1, Math.floor(finiteNumber(layoutRec.version, 1, 1, 100000))) : 1;

  return {
    space: { id: pathId, type, name, description, themeId, visibility, createdAt, updatedAt },
    layout: { spaceId: pathId, version, placements, updatedAt: layoutUpdatedAt }
  };
}

/* ------------------------------------------------------------------ */
/* Request parsing                                                     */
/* ------------------------------------------------------------------ */

type BodyResult = { ok: true; value: unknown } | { ok: false; response: Response };

async function readJsonBody(request: Request, maxBytes: number): Promise<BodyResult> {
  const declared = request.headers.get('content-length');
  if (declared !== null) {
    const size = Number(declared);
    if (Number.isFinite(size) && size > maxBytes) {
      return { ok: false, response: fail(413, 'payload_too_large', { maxBytes }) };
    }
  }
  let buffer: ArrayBuffer;
  try {
    buffer = await request.arrayBuffer();
  } catch {
    return { ok: false, response: fail(400, 'invalid_body') };
  }
  if (buffer.byteLength > maxBytes) {
    return { ok: false, response: fail(413, 'payload_too_large', { maxBytes }) };
  }
  if (buffer.byteLength === 0) {
    return { ok: false, response: fail(400, 'invalid_json') };
  }
  let parsed: unknown;
  try {
    parsed = JSON.parse(new TextDecoder().decode(buffer));
  } catch {
    return { ok: false, response: fail(400, 'invalid_json') };
  }
  return { ok: true, value: parsed };
}

/* ------------------------------------------------------------------ */
/* D1 row shapes & route handlers                                      */
/* ------------------------------------------------------------------ */

interface SpaceMetaRow {
  id: string;
  title: string;
  theme_id: string;
  space_type: string;
  visibility: string;
  share_slug: string | null;
  payload_json: string;
  updated_at: string;
  created_at: string;
}

interface JournalRow {
  owner_hash?: string;
  payload_json: string;
  updated_at: string;
}

interface OwnerContext {
  ownerHash: string;
}

function randomShareSlug(): string {
  const bytes = new Uint8Array(SHARE_SLUG_LENGTH);
  crypto.getRandomValues(bytes);
  let out = '';
  for (let i = 0; i < bytes.length; i++) {
    out += SLUG_ALPHABET[bytes[i] % SLUG_ALPHABET.length];
  }
  return out;
}

async function generateUniqueShareSlug(db: D1Database): Promise<string> {
  for (let attempt = 0; attempt < 8; attempt++) {
    const slug = randomShareSlug();
    const existing = await db
      .prepare('SELECT 1 AS hit FROM spaces WHERE share_slug = ?')
      .bind(slug)
      .first<{ hit: number }>();
    if (!existing) return slug;
  }
  throw new Error('share_slug_collision');
}

async function listSpaces(db: D1Database, owner: OwnerContext): Promise<Response> {
  const { results } = await db
    .prepare(
      'SELECT id, title, theme_id, space_type, visibility, share_slug, payload_json, updated_at, created_at FROM spaces WHERE owner_hash = ? ORDER BY updated_at DESC'
    )
    .bind(owner.ownerHash)
    .all<SpaceMetaRow>();
  const spaces = results.map((row) => ({
    id: row.id,
    title: row.title,
    themeId: row.theme_id,
    spaceType: row.space_type,
    visibility: row.visibility,
    shareSlug: row.share_slug ?? null,
    payload: safeParseJson(row.payload_json),
    updatedAt: row.updated_at,
    createdAt: row.created_at
  }));
  return jsonResponse({ ok: true, spaces });
}

async function putSpace(request: Request, db: D1Database, owner: OwnerContext, id: string): Promise<Response> {
  if (!SPACE_ID_RE.test(id)) return fail(400, 'invalid_id');
  const body = await readJsonBody(request, MAX_SPACE_BYTES);
  if (!body.ok) return body.response;

  const now = new Date().toISOString();
  const payload = sanitizeSpacePayload(body.value, id, now);
  if (!payload) return fail(400, 'invalid_space');

  const existing = await db
    .prepare('SELECT owner_hash, share_slug, visibility, created_at FROM spaces WHERE id = ?')
    .bind(id)
    .first<{ owner_hash: string; share_slug: string | null; visibility: string; created_at: string }>();

  if (existing && existing.owner_hash !== owner.ownerHash) {
    return fail(403, 'forbidden');
  }

  const createdAt = existing ? existing.created_at : payload.space.createdAt;
  const shareSlug = existing ? existing.share_slug ?? null : null;
  /* A space that has been shared stays reachable via its slug even after later syncs. */
  const visibility = existing && existing.visibility === 'unlisted' ? 'unlisted' : payload.space.visibility.toLowerCase();
  const updatedAt = payload.space.updatedAt;
  const payloadJson = JSON.stringify(payload);

  if (existing) {
    await db
      .prepare(
        'UPDATE spaces SET title = ?, theme_id = ?, space_type = ?, visibility = ?, payload_json = ?, updated_at = ? WHERE id = ?'
      )
      .bind(payload.space.name, payload.space.themeId, payload.space.type, visibility, payloadJson, updatedAt, id)
      .run();
  } else {
    await db
      .prepare(
        'INSERT INTO spaces (id, owner_hash, share_slug, visibility, title, theme_id, space_type, payload_json, updated_at, created_at) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?)'
      )
      .bind(
        id,
        owner.ownerHash,
        shareSlug,
        visibility,
        payload.space.name,
        payload.space.themeId,
        payload.space.type,
        payloadJson,
        updatedAt,
        createdAt
      )
      .run();
  }

  return jsonResponse({
    ok: true,
    id,
    created: !existing,
    visibility,
    shareSlug,
    updatedAt
  });
}

async function deleteSpace(db: D1Database, owner: OwnerContext, id: string): Promise<Response> {
  if (!SPACE_ID_RE.test(id)) return fail(400, 'invalid_id');
  const existing = await db
    .prepare('SELECT owner_hash FROM spaces WHERE id = ?')
    .bind(id)
    .first<{ owner_hash: string }>();
  if (!existing) return fail(404, 'not_found');
  if (existing.owner_hash !== owner.ownerHash) return fail(403, 'forbidden');
  await db.prepare('DELETE FROM spaces WHERE id = ?').bind(id).run();
  return jsonResponse({ ok: true, deleted: id });
}

async function shareSpace(db: D1Database, owner: OwnerContext, id: string, origin: string): Promise<Response> {
  if (!SPACE_ID_RE.test(id)) return fail(400, 'invalid_id');
  const existing = await db
    .prepare('SELECT id, owner_hash, share_slug FROM spaces WHERE id = ?')
    .bind(id)
    .first<{ id: string; owner_hash: string; share_slug: string | null }>();
  if (!existing) return fail(404, 'not_found');
  if (existing.owner_hash !== owner.ownerHash) return fail(403, 'forbidden');

  let slug = existing.share_slug;
  if (!slug || !SHARE_SLUG_RE.test(slug)) {
    slug = await generateUniqueShareSlug(db);
  }
  await db
    .prepare("UPDATE spaces SET share_slug = ?, visibility = 'unlisted' WHERE id = ?")
    .bind(slug, id)
    .run();

  return jsonResponse({
    ok: true,
    shareSlug: slug,
    shareUrl: `${origin}/?room=${slug}`
  });
}

async function getSharedSpace(db: D1Database, slug: string): Promise<Response> {
  if (!SHARE_SLUG_RE.test(slug)) return fail(400, 'invalid_slug');
  const row = await db
    .prepare(
      'SELECT id, title, theme_id, space_type, visibility, payload_json, updated_at, created_at FROM spaces WHERE share_slug = ?'
    )
    .bind(slug)
    .first<SpaceMetaRow>();
  if (!row) return fail(404, 'not_found');

  const now = new Date().toISOString();
  /* Re-sanitising also guarantees no owner field can leak through a shared link. */
  const payload = sanitizeSpacePayload(safeParseJson(row.payload_json), row.id, now);
  if (!payload) return fail(404, 'not_found');

  /* Valid share-link visitors see `public` + `visitors` exhibits (never `private`), joined with metadata. */
  const exhibitions = await listJoinedExhibitions(db, row.id, 'share_visitor');

  return jsonResponse({
    ok: true,
    room: {
      id: row.id,
      slug,
      title: payload.space.name,
      themeId: payload.space.themeId,
      spaceType: payload.space.type,
      visibility: row.visibility,
      createdAt: row.created_at,
      updatedAt: row.updated_at,
      payload
    },
    exhibitions
  });
}

async function getJournal(db: D1Database, owner: OwnerContext): Promise<Response> {
  const row = await db
    .prepare('SELECT payload_json, updated_at FROM journals WHERE owner_hash = ?')
    .bind(owner.ownerHash)
    .first<JournalRow>();
  if (!row) return jsonResponse({ ok: true, journal: null, updatedAt: null });
  return jsonResponse({ ok: true, journal: safeParseJson(row.payload_json), updatedAt: row.updated_at });
}

async function putJournal(request: Request, db: D1Database, owner: OwnerContext): Promise<Response> {
  const body = await readJsonBody(request, MAX_JOURNAL_BYTES);
  if (!body.ok) return body.response;

  const root = asRecord(body.value);
  if (!root) return fail(400, 'invalid_journal');
  const journal = 'journal' in root && root.journal !== undefined ? root.journal : root;
  if (!journal || typeof journal !== 'object' || Array.isArray(journal)) {
    return fail(400, 'invalid_journal');
  }

  const updatedAt = new Date().toISOString();
  await db
    .prepare(
      'INSERT INTO journals (owner_hash, payload_json, updated_at) VALUES (?, ?, ?) ON CONFLICT(owner_hash) DO UPDATE SET payload_json = excluded.payload_json, updated_at = excluded.updated_at'
    )
    .bind(owner.ownerHash, JSON.stringify(journal), updatedAt)
    .run();
  return jsonResponse({ ok: true, updatedAt });
}

/* ------------------------------------------------------------------ */
/* Creator Studio — creations, versions, sources (PR #13 · M8 Ph.1)    */
/* ------------------------------------------------------------------ */

interface CreationRow {
  id: string;
  owner_hash?: string;
  kind: string;
  title: string;
  body: string;
  status: string;
  current_version: number;
  created_at: string;
  updated_at: string;
  source_count?: number;
}

interface CreationSummaryRow {
  id: string;
  kind: string;
  title: string;
  body: string;
  status: string;
  current_version: number;
  created_at: string;
  updated_at: string;
  source_count: number | null;
}

interface CreationVersionRow {
  id: string;
  version_number: number;
  title: string;
  body: string;
  created_at: string;
}

interface CreationSourceRow {
  id: string;
  book_id: string | null;
  quote_id: string | null;
  author_name: string | null;
  book_title: string | null;
  excerpt: string | null;
  created_at: string;
}

interface CleanCreationSource {
  id: string;
  bookId: string | null;
  quoteId: string | null;
  authorName: string | null;
  bookTitle: string | null;
  excerpt: string | null;
  createdAt: string;
}

function cleanNullable(value: unknown, max: number): string | null {
  const text = cleanText(value, max);
  return text ? text : null;
}

function sanitizeCreationSources(raw: unknown, now: string): CleanCreationSource[] {
  if (!Array.isArray(raw)) return [];
  const out: CleanCreationSource[] = [];
  const seenIds = new Set<string>();
  for (const item of raw.slice(0, MAX_CREATION_SOURCES)) {
    const r = asRecord(item);
    if (!r) continue;
    let id = typeof r.id === 'string' && CREATION_ID_RE.test(r.id) ? r.id : '';
    if (!id || seenIds.has(id)) id = randomHexId('src_', 8);
    while (seenIds.has(id)) id = randomHexId('src_', 8);
    seenIds.add(id);
    const excerpt = cleanBody(r.excerpt, 1000);
    out.push({
      id,
      bookId: cleanNullable(r.bookId, 64),
      quoteId: cleanNullable(r.quoteId, 64),
      authorName: cleanNullable(r.authorName, 120),
      bookTitle: cleanNullable(r.bookTitle, 120),
      excerpt: excerpt ? excerpt : null,
      createdAt: isoOr(r.createdAt, now)
    });
  }
  return out;
}

function creationSourceJson(row: CreationSourceRow): Record<string, unknown> {
  return {
    id: row.id,
    bookId: row.book_id ?? null,
    quoteId: row.quote_id ?? null,
    authorName: row.author_name ?? null,
    bookTitle: row.book_title ?? null,
    excerpt: row.excerpt ?? null,
    createdAt: row.created_at
  };
}

function creationVersionJson(row: CreationVersionRow): Record<string, unknown> {
  return {
    id: row.id,
    versionNumber: row.version_number,
    title: row.title,
    body: row.body,
    createdAt: row.created_at
  };
}

function creationDetailJson(row: CreationRow, sources: CreationSourceRow[]): Record<string, unknown> {
  /* owner_hash is deliberately never serialised. */
  return {
    id: row.id,
    kind: row.kind,
    title: row.title,
    body: row.body,
    status: row.status,
    currentVersion: row.current_version,
    createdAt: row.created_at,
    updatedAt: row.updated_at,
    sources: sources.map(creationSourceJson)
  };
}

async function loadCreationSources(db: D1Database, creationId: string): Promise<CreationSourceRow[]> {
  const { results } = await db
    .prepare(
      'SELECT id, book_id, quote_id, author_name, book_title, excerpt, created_at FROM creation_sources WHERE creation_id = ? ORDER BY created_at ASC'
    )
    .bind(creationId)
    .all<CreationSourceRow>();
  return results;
}

async function insertCreationSource(db: D1Database, creationId: string, source: CleanCreationSource): Promise<void> {
  await db
    .prepare(
      'INSERT INTO creation_sources (id, creation_id, book_id, quote_id, author_name, book_title, excerpt, created_at) VALUES (?, ?, ?, ?, ?, ?, ?, ?)'
    )
    .bind(
      source.id,
      creationId,
      source.bookId,
      source.quoteId,
      source.authorName,
      source.bookTitle,
      source.excerpt,
      source.createdAt
    )
    .run();
}

async function listCreations(db: D1Database, owner: OwnerContext, url: URL): Promise<Response> {
  const kindParam = url.searchParams.get('kind');
  let rows: CreationSummaryRow[];
  if (kindParam !== null && kindParam !== '') {
    if (!CREATION_KINDS.has(kindParam)) return fail(400, 'invalid_kind');
    const res = await db
      .prepare(
        'SELECT c.id, c.kind, c.title, c.body, c.status, c.current_version, c.created_at, c.updated_at, (SELECT COUNT(*) FROM creation_sources s WHERE s.creation_id = c.id) AS source_count FROM creations c WHERE c.owner_hash = ? AND c.kind = ? ORDER BY c.updated_at DESC'
      )
      .bind(owner.ownerHash, kindParam)
      .all<CreationSummaryRow>();
    rows = res.results;
  } else {
    const res = await db
      .prepare(
        'SELECT c.id, c.kind, c.title, c.body, c.status, c.current_version, c.created_at, c.updated_at, (SELECT COUNT(*) FROM creation_sources s WHERE s.creation_id = c.id) AS source_count FROM creations c WHERE c.owner_hash = ? ORDER BY c.updated_at DESC'
      )
      .bind(owner.ownerHash)
      .all<CreationSummaryRow>();
    rows = res.results;
  }
  const creations = rows.map((row) => ({
    id: row.id,
    kind: row.kind,
    title: row.title,
    excerpt: row.body.length > 180 ? `${row.body.slice(0, 180)}…` : row.body,
    status: row.status,
    currentVersion: row.current_version,
    sourceCount: Number(row.source_count ?? 0),
    createdAt: row.created_at,
    updatedAt: row.updated_at
  }));
  return jsonResponse({ ok: true, creations });
}

async function getCreation(db: D1Database, owner: OwnerContext, id: string): Promise<Response> {
  const row = await db
    .prepare(
      'SELECT id, owner_hash, kind, title, body, status, current_version, created_at, updated_at FROM creations WHERE id = ?'
    )
    .bind(id)
    .first<CreationRow>();
  if (!row) return fail(404, 'not_found');
  if (row.owner_hash !== owner.ownerHash) return fail(403, 'forbidden');
  const sources = await loadCreationSources(db, id);
  return jsonResponse({ ok: true, creation: creationDetailJson(row, sources) });
}

async function createCreation(request: Request, db: D1Database, owner: OwnerContext): Promise<Response> {
  const body = await readJsonBody(request, MAX_CREATION_BYTES);
  if (!body.ok) return body.response;
  const root = asRecord(body.value);
  if (!root) return fail(400, 'invalid_creation');

  let id: string;
  if (root.id !== undefined && root.id !== null && root.id !== '') {
    if (typeof root.id !== 'string' || !CREATION_ID_RE.test(root.id)) return fail(400, 'invalid_id');
    id = root.id;
  } else {
    id = randomHexId('cr_', 10);
  }

  if (typeof root.kind !== 'string' || !CREATION_KINDS.has(root.kind)) return fail(400, 'invalid_kind');
  const kind = root.kind;

  if (typeof root.title !== 'string') return fail(400, 'invalid_title');
  const rawTitle = root.title.replace(/[\u0000-\u001f\u007f<>]/g, '').trim();
  if (!rawTitle) return fail(400, 'invalid_title');
  if (rawTitle.length > MAX_CREATION_TITLE) return fail(400, 'title_too_long', { maxChars: MAX_CREATION_TITLE });
  const title = rawTitle;

  if (root.body !== undefined && root.body !== null && typeof root.body !== 'string') return fail(400, 'invalid_body');
  const rawBody = typeof root.body === 'string' ? root.body.replace(/\r\n?/g, '\n').trim() : '';
  if (rawBody.length > MAX_CREATION_BODY) return fail(400, 'body_too_long', { maxChars: MAX_CREATION_BODY });
  const text = cleanBody(rawBody, MAX_CREATION_BODY);

  let status = 'draft';
  if (root.status !== undefined && root.status !== null) {
    if (typeof root.status !== 'string' || !CREATION_STATUSES.has(root.status)) return fail(400, 'invalid_status');
    status = root.status;
  }
  if (root.sources !== undefined && root.sources !== null && !Array.isArray(root.sources)) {
    return fail(400, 'invalid_sources');
  }

  const now = new Date().toISOString();
  const createdAt = isoOr(root.createdAt, now);
  const updatedAt = isoOr(root.updatedAt, now);
  const sources = sanitizeCreationSources(root.sources, now);

  const existing = await db.prepare('SELECT owner_hash FROM creations WHERE id = ?').bind(id).first<{ owner_hash: string }>();
  if (existing) {
    if (existing.owner_hash !== owner.ownerHash) return fail(403, 'forbidden');
    return fail(409, 'creation_exists');
  }

  await db
    .prepare(
      'INSERT INTO creations (id, owner_hash, kind, title, body, status, current_version, created_at, updated_at) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)'
    )
    .bind(id, owner.ownerHash, kind, title, text, status, 1, createdAt, updatedAt)
    .run();
  await db
    .prepare('INSERT INTO creation_versions (id, creation_id, version_number, title, body, created_at) VALUES (?, ?, ?, ?, ?, ?)')
    .bind(randomHexId('v_', 8), id, 1, title, text, createdAt)
    .run();
  for (const source of sources) {
    await insertCreationSource(db, id, source);
  }

  const row: CreationRow = {
    id,
    kind,
    title,
    body: text,
    status,
    current_version: 1,
    created_at: createdAt,
    updated_at: updatedAt
  };
  const storedSources = await loadCreationSources(db, id);
  return jsonResponse({ ok: true, creation: creationDetailJson(row, storedSources) }, 201);
}

async function updateCreation(request: Request, db: D1Database, owner: OwnerContext, id: string): Promise<Response> {
  const body = await readJsonBody(request, MAX_CREATION_BYTES);
  if (!body.ok) return body.response;
  const root = asRecord(body.value);
  if (!root) return fail(400, 'invalid_creation');

  const existing = await db
    .prepare(
      'SELECT id, owner_hash, kind, title, body, status, current_version, created_at, updated_at FROM creations WHERE id = ?'
    )
    .bind(id)
    .first<CreationRow>();
  if (!existing) return fail(404, 'not_found');
  if (existing.owner_hash !== owner.ownerHash) return fail(403, 'forbidden');

  let kind = existing.kind;
  if (root.kind !== undefined && root.kind !== null) {
    if (typeof root.kind !== 'string' || !CREATION_KINDS.has(root.kind)) return fail(400, 'invalid_kind');
    kind = root.kind;
  }

  let title = existing.title;
  if (root.title !== undefined && root.title !== null) {
    if (typeof root.title !== 'string') return fail(400, 'invalid_title');
    const rawTitle = root.title.replace(/[\u0000-\u001f\u007f<>]/g, '').trim();
    if (!rawTitle) return fail(400, 'invalid_title');
    if (rawTitle.length > MAX_CREATION_TITLE) return fail(400, 'title_too_long', { maxChars: MAX_CREATION_TITLE });
    title = rawTitle;
  }

  let text = existing.body;
  if (root.body !== undefined && root.body !== null) {
    if (typeof root.body !== 'string') return fail(400, 'invalid_body');
    const rawBody = root.body.replace(/\r\n?/g, '\n').trim();
    if (rawBody.length > MAX_CREATION_BODY) return fail(400, 'body_too_long', { maxChars: MAX_CREATION_BODY });
    text = cleanBody(rawBody, MAX_CREATION_BODY);
  }

  let status = existing.status;
  if (root.status !== undefined && root.status !== null) {
    if (typeof root.status !== 'string' || !CREATION_STATUSES.has(root.status)) return fail(400, 'invalid_status');
    status = root.status;
  }
  if (root.sources !== undefined && root.sources !== null && !Array.isArray(root.sources)) {
    return fail(400, 'invalid_sources');
  }

  const now = new Date().toISOString();
  const versioned = title !== existing.title || text !== existing.body;
  const nextVersion = versioned ? existing.current_version + 1 : existing.current_version;

  await db
    .prepare('UPDATE creations SET kind = ?, title = ?, body = ?, status = ?, current_version = ?, updated_at = ? WHERE id = ?')
    .bind(kind, title, text, status, nextVersion, now, id)
    .run();
  if (versioned) {
    await db
      .prepare('INSERT INTO creation_versions (id, creation_id, version_number, title, body, created_at) VALUES (?, ?, ?, ?, ?, ?)')
      .bind(randomHexId('v_', 8), id, nextVersion, title, text, now)
      .run();
  }

  /* sources[] is replaced only when the request carries the field. */
  if (root.sources !== undefined && root.sources !== null) {
    await db.prepare('DELETE FROM creation_sources WHERE creation_id = ?').bind(id).run();
    const sources = sanitizeCreationSources(root.sources, now);
    for (const source of sources) {
      await insertCreationSource(db, id, source);
    }
  }

  const storedSources = await loadCreationSources(db, id);
  const row: CreationRow = {
    id,
    kind,
    title,
    body: text,
    status,
    current_version: nextVersion,
    created_at: existing.created_at,
    updated_at: now
  };
  return jsonResponse({ ok: true, versioned, creation: creationDetailJson(row, storedSources) });
}

async function deleteCreation(db: D1Database, owner: OwnerContext, id: string): Promise<Response> {
  const existing = await db.prepare('SELECT owner_hash FROM creations WHERE id = ?').bind(id).first<{ owner_hash: string }>();
  if (!existing) return fail(404, 'not_found');
  if (existing.owner_hash !== owner.ownerHash) return fail(403, 'forbidden');
  const versions = await db.prepare('DELETE FROM creation_versions WHERE creation_id = ?').bind(id).run();
  const sources = await db.prepare('DELETE FROM creation_sources WHERE creation_id = ?').bind(id).run();
  await db.prepare('DELETE FROM creations WHERE id = ?').bind(id).run();
  return jsonResponse({
    ok: true,
    deleted: id,
    versionsDeleted: versions.meta?.changes ?? 0,
    sourcesDeleted: sources.meta?.changes ?? 0
  });
}

async function listCreationVersions(db: D1Database, owner: OwnerContext, id: string): Promise<Response> {
  const existing = await db.prepare('SELECT owner_hash FROM creations WHERE id = ?').bind(id).first<{ owner_hash: string }>();
  if (!existing) return fail(404, 'not_found');
  if (existing.owner_hash !== owner.ownerHash) return fail(403, 'forbidden');
  const { results } = await db
    .prepare(
      'SELECT id, version_number, title, body, created_at FROM creation_versions WHERE creation_id = ? ORDER BY version_number DESC'
    )
    .bind(id)
    .all<CreationVersionRow>();
  return jsonResponse({ ok: true, versions: results.map(creationVersionJson) });
}

/* ------------------------------------------------------------------ */
/* Personal Exhibition — exhibits joined live with creations (PR #15)  */
/*                                                                     */
/* Content and placement are separate: `exhibitions` stores only a     */
/* `creation_id` (+ `space_id`, slot, position, visibility), and every */
/* read re-joins `creations` + `creation_sources` so edits to the      */
/* source writing show through instantly and deleting an exhibition    */
/* never touches the creation row.                                     */
/* ------------------------------------------------------------------ */

interface ExhibitionRow {
  id: string;
  owner_hash?: string;
  creation_id: string;
  space_id: string;
  exhibition_type: string;
  slot_key: string;
  position_json: string;
  sort_order: number;
  visibility: string;
  created_at: string;
  updated_at: string;
}

interface ExhibitionSpaceRow {
  id: string;
  owner_hash: string;
  share_slug: string | null;
  visibility: string;
}

interface ExhibitionPosition {
  x: number;
  y: number;
  z: number;
  rotY: number;
}

function sanitizeExhibitionPosition(raw: unknown): ExhibitionPosition {
  const r = asRecord(raw) ?? {};
  return {
    x: Number(finiteNumber(r.x, 0, -20, 20).toFixed(3)),
    y: Number(finiteNumber(r.y, 0, -2, 12).toFixed(3)),
    z: Number(finiteNumber(r.z, 0, -20, 20).toFixed(3)),
    rotY: Number(finiteNumber(r.rotY, 0, -100, 100).toFixed(4))
  };
}

function joinedCreationJson(row: CreationRow, sources: CreationSourceRow[]): Record<string, unknown> {
  /* owner_hash is never serialised — the byline is a neutral anonymous label. */
  return {
    id: row.id,
    kind: row.kind,
    title: row.title,
    body: row.body,
    status: row.status,
    currentVersion: row.current_version,
    createdAt: row.created_at,
    updatedAt: row.updated_at,
    authorLabel: EXHIBITION_AUTHOR_LABEL,
    sources: sources.map(creationSourceJson)
  };
}

type ExhibitionAccessMode = 'owner' | 'share_visitor' | 'public_only';

interface ExhibitionMetaRow {
  exhibition_id: string;
  display_kind: string | null;
  collection_tag: string | null;
  privacy_scope: string | null;
  offset_x: number | null;
  offset_y: number | null;
  offset_z: number | null;
  offset_rot_y: number | null;
}

interface ExhibitionJoinedRow extends ExhibitionRow {
  display_kind: string | null;
  collection_tag: string | null;
  privacy_scope: string | null;
  offset_x: number | null;
  offset_y: number | null;
  offset_z: number | null;
  offset_rot_y: number | null;
}

function effectivePrivacyScope(
  baseVisibility: string,
  metaPrivacyScope: string | null | undefined
): 'private' | 'visitors' | 'public' {
  if (metaPrivacyScope === 'private' || metaPrivacyScope === 'visitors' || metaPrivacyScope === 'public') {
    return metaPrivacyScope;
  }
  return baseVisibility === 'private' ? 'private' : 'public';
}

function isExhibitAllowed(
  scope: 'private' | 'visitors' | 'public',
  mode: ExhibitionAccessMode
): boolean {
  if (mode === 'owner') return true;
  if (scope === 'private') return false;
  if (scope === 'visitors') return mode === 'share_visitor';
  return true; // 'public'
}

const CUSTOM_COLLECTION_ID_RE = /^col_[a-zA-Z0-9_-]{4,48}$/;

function isValidCollectionTag(tag: unknown): tag is string {
  return typeof tag === 'string' && (VALID_COLLECTION_TAGS.has(tag) || CUSTOM_COLLECTION_ID_RE.test(tag));
}

function exhibitionJson(
  row: ExhibitionJoinedRow | ExhibitionRow,
  creation: CreationRow | null,
  sources: CreationSourceRow[],
  metaOverride?: Partial<ExhibitionMetaRow> | null,
  collectionInfo?: { title?: string | null; description?: string | null } | null
): Record<string, unknown> {
  const joined = row as Partial<ExhibitionJoinedRow & { collection_title?: string | null; collection_description?: string | null }>;
  const pos = sanitizeExhibitionPosition(safeParseJson(row.position_json));
  const rawDisplayKind = metaOverride?.display_kind ?? joined.display_kind ?? row.exhibition_type;
  const displayKind =
    typeof rawDisplayKind === 'string' && VALID_DISPLAY_KINDS.has(rawDisplayKind)
      ? rawDisplayKind
      : row.exhibition_type;
  const rawCollection = metaOverride?.collection_tag ?? joined.collection_tag ?? 'my_writings';
  const collectionTag = isValidCollectionTag(rawCollection) ? rawCollection : 'my_writings';
  const collectionTitle = collectionInfo?.title ?? joined.collection_title ?? null;
  const collectionDescription = collectionInfo?.description ?? joined.collection_description ?? null;
  const privacy = effectivePrivacyScope(row.visibility, metaOverride?.privacy_scope ?? joined.privacy_scope);
  const offset = {
    x: clampNum(metaOverride?.offset_x ?? joined.offset_x ?? 0, -4, 4),
    y: clampNum(metaOverride?.offset_y ?? joined.offset_y ?? 0, -1, 2),
    z: clampNum(metaOverride?.offset_z ?? joined.offset_z ?? 0, -4, 4),
    rotY: clampNum(metaOverride?.offset_rot_y ?? joined.offset_rot_y ?? 0, -Math.PI * 2, Math.PI * 2)
  };
  return {
    id: row.id,
    spaceId: row.space_id,
    creationId: row.creation_id,
    exhibitionType: row.exhibition_type,
    displayKind,
    collectionTag,
    ...(collectionTitle ? { collectionTitle } : {}),
    ...(collectionDescription ? { collectionDescription } : {}),
    privacy,
    privacyScope: privacy,
    slotKey: row.slot_key,
    position: pos,
    offset,
    sortOrder: row.sort_order,
    visibility: privacy === 'private' ? 'private' : 'public',
    createdAt: row.created_at,
    updatedAt: row.updated_at,
    authorLabel: EXHIBITION_AUTHOR_LABEL,
    creation: creation ? joinedCreationJson(creation, sources) : null
  };
}

async function loadJoinedCreation(
  db: D1Database,
  creationId: string
): Promise<{ creation: CreationRow | null; sources: CreationSourceRow[] }> {
  const creation = await db
    .prepare(
      'SELECT id, owner_hash, kind, title, body, status, current_version, created_at, updated_at FROM creations WHERE id = ?'
    )
    .bind(creationId)
    .first<CreationRow>();
  if (!creation) return { creation: null, sources: [] };
  const sources = await loadCreationSources(db, creationId);
  return { creation, sources };
}

async function listJoinedExhibitions(
  db: D1Database,
  spaceId: string,
  modeOrPublicOnly: ExhibitionAccessMode | boolean
): Promise<Array<Record<string, unknown>>> {
  const mode: ExhibitionAccessMode =
    typeof modeOrPublicOnly === 'boolean' ? (modeOrPublicOnly ? 'public_only' : 'owner') : modeOrPublicOnly;
  const sql = `
    SELECT e.id, e.owner_hash, e.creation_id, e.space_id, e.exhibition_type, e.slot_key, e.position_json,
           e.sort_order, e.visibility, e.created_at, e.updated_at,
           m.display_kind, m.collection_tag, m.privacy_scope,
           m.offset_x, m.offset_y, m.offset_z, m.offset_rot_y,
           ec.title AS collection_title, ec.description AS collection_description
    FROM exhibitions e
    LEFT JOIN exhibition_metadata m ON m.exhibition_id = e.id
    LEFT JOIN exhibition_collections ec ON ec.id = m.collection_tag AND ec.space_id = e.space_id
    WHERE e.space_id = ?
    ORDER BY e.sort_order ASC, e.created_at ASC`;
  const { results } = await db.prepare(sql).bind(spaceId).all<ExhibitionJoinedRow>();
  const out: Array<Record<string, unknown>> = [];
  for (const row of results) {
    const scope = effectivePrivacyScope(row.visibility, row.privacy_scope);
    if (!isExhibitAllowed(scope, mode)) continue;
    const { creation, sources } = await loadJoinedCreation(db, row.creation_id);
    /* A visitor never sees an exhibit whose source writing is gone. */
    if (!creation && mode !== 'owner') continue;
    out.push(exhibitionJson(row, creation, sources));
  }
  return out;
}

/**
 * Reads the optional `X-Owner-Token` on read routes that also serve visitors.
 * No header → visitor. Header present but malformed → 401.
 */
async function resolveOptionalOwner(
  request: Request
): Promise<{ ownerHash: string | null; response?: Response }> {
  const raw = request.headers.get('X-Owner-Token');
  if (raw === null || raw.trim() === '') return { ownerHash: null };
  const token = raw.trim();
  if (!isValidOwnerToken(token)) return { ownerHash: null, response: fail(401, 'invalid_owner_token') };
  return { ownerHash: await sha256Hex(token) };
}

async function loadExhibitionSpace(db: D1Database, spaceId: string): Promise<ExhibitionSpaceRow | null> {
  return db
    .prepare('SELECT id, owner_hash, share_slug, visibility FROM spaces WHERE id = ?')
    .bind(spaceId)
    .first<ExhibitionSpaceRow>();
}

function resolveVisitorMode(request: Request, space: ExhibitionSpaceRow): ExhibitionAccessMode | null {
  if (!space.share_slug || !SHARE_SLUG_RE.test(space.share_slug)) return null;
  try {
    const url = new URL(request.url);
    const provided = (url.searchParams.get('share') ?? '').trim();
    if (provided && provided === space.share_slug) return 'share_visitor';
  } catch {
    /* ignore malformed url */
  }
  return 'public_only';
}

async function listSpaceExhibitionsRoute(
  request: Request,
  db: D1Database,
  spaceId: string
): Promise<Response> {
  if (!SPACE_ID_RE.test(spaceId)) return fail(400, 'invalid_id');
  const auth = await resolveOptionalOwner(request);
  if (auth.response) return auth.response;

  const space = await loadExhibitionSpace(db, spaceId);
  if (!space) return fail(404, 'not_found');

  const isOwner = auth.ownerHash !== null && space.owner_hash === auth.ownerHash;
  if (!isOwner) {
    /* Visitors only read a space that has a live shared link. */
    const mode = resolveVisitorMode(request, space);
    if (!mode) return fail(403, 'forbidden');
    const exhibitions = await listJoinedExhibitions(db, spaceId, mode);
    return jsonResponse({ ok: true, spaceId, exhibitions, visitorView: true });
  }

  const exhibitions = await listJoinedExhibitions(db, spaceId, 'owner');
  return jsonResponse({ ok: true, spaceId, exhibitions, visitorView: false });
}

async function getExhibitionRoute(request: Request, db: D1Database, id: string): Promise<Response> {
  if (!EXHIBITION_ID_RE.test(id)) return fail(400, 'invalid_id');
  const auth = await resolveOptionalOwner(request);
  if (auth.response) return auth.response;

  const row = await db
    .prepare(
      `SELECT e.id, e.owner_hash, e.creation_id, e.space_id, e.exhibition_type, e.slot_key, e.position_json,
              e.sort_order, e.visibility, e.created_at, e.updated_at,
              m.display_kind, m.collection_tag, m.privacy_scope,
              m.offset_x, m.offset_y, m.offset_z, m.offset_rot_y
       FROM exhibitions e
       LEFT JOIN exhibition_metadata m ON m.exhibition_id = e.id
       WHERE e.id = ?`
    )
    .bind(id)
    .first<ExhibitionJoinedRow>();
  if (!row) return fail(404, 'not_found');

  const isOwner = auth.ownerHash !== null && row.owner_hash === auth.ownerHash;
  if (!isOwner) {
    const scope = effectivePrivacyScope(row.visibility, row.privacy_scope);
    /* Private exhibits are indistinguishable from missing ones for non-owners (no existence leak). */
    if (scope === 'private') return fail(404, 'not_found');
    const space = await loadExhibitionSpace(db, row.space_id);
    if (!space) return fail(404, 'not_found');
    const mode = resolveVisitorMode(request, space);
    if (!mode || !isExhibitAllowed(scope, mode)) return fail(404, 'not_found');
  }

  const { creation, sources } = await loadJoinedCreation(db, row.creation_id);
  if (!isOwner && !creation) return fail(404, 'not_found');
  return jsonResponse({ ok: true, exhibition: exhibitionJson(row, creation, sources), visitorView: !isOwner });
}

async function createExhibitionRoute(
  request: Request,
  db: D1Database,
  owner: OwnerContext,
  spaceId: string
): Promise<Response> {
  if (!SPACE_ID_RE.test(spaceId)) return fail(400, 'invalid_id');
  const space = await loadExhibitionSpace(db, spaceId);
  if (!space) return fail(404, 'not_found');
  if (space.owner_hash !== owner.ownerHash) return fail(403, 'forbidden');

  const body = await readJsonBody(request, MAX_EXHIBITION_BYTES);
  if (!body.ok) return body.response;
  const root = asRecord(body.value);
  if (!root) return fail(400, 'invalid_exhibition');

  const creationId = typeof root.creationId === 'string' ? root.creationId : '';
  if (!CREATION_ID_RE.test(creationId)) return fail(400, 'invalid_creation_id');
  const creationOwner = await db
    .prepare('SELECT owner_hash FROM creations WHERE id = ?')
    .bind(creationId)
    .first<{ owner_hash: string }>();
  if (!creationOwner) return fail(404, 'creation_not_found');
  if (creationOwner.owner_hash !== owner.ownerHash) return fail(403, 'forbidden');

  if (typeof root.exhibitionType !== 'string' || !EXHIBITION_TYPES.has(root.exhibitionType)) {
    return fail(400, 'invalid_exhibition_type');
  }
  const exhibitionType = root.exhibitionType;
  if (typeof root.slotKey !== 'string' || !SLOT_KEY_RE.test(root.slotKey)) return fail(400, 'invalid_slot_key');
  const slotKey = root.slotKey;

  let visibility = 'public';
  if (root.visibility !== undefined && root.visibility !== null) {
    if (typeof root.visibility !== 'string' || !EXHIBITION_VISIBILITIES.has(root.visibility)) {
      return fail(400, 'invalid_visibility');
    }
    visibility = root.visibility;
  }

  const position = sanitizeExhibitionPosition(root.position);
  const sortOrder = Math.floor(finiteNumber(root.sortOrder, 0, 0, 1000));

  let id: string;
  if (root.id !== undefined && root.id !== null && root.id !== '') {
    if (typeof root.id !== 'string' || !EXHIBITION_ID_RE.test(root.id)) return fail(400, 'invalid_id');
    id = root.id;
  } else {
    id = randomHexId('ex_', 10);
  }

  const existing = await db
    .prepare('SELECT owner_hash FROM exhibitions WHERE id = ?')
    .bind(id)
    .first<{ owner_hash: string }>();
  if (existing) {
    if (existing.owner_hash !== owner.ownerHash) return fail(403, 'forbidden');
    return fail(409, 'exhibition_exists');
  }

  const slotTaken = await db
    .prepare('SELECT id FROM exhibitions WHERE space_id = ? AND slot_key = ?')
    .bind(spaceId, slotKey)
    .first<{ id: string }>();
  if (slotTaken) return fail(409, 'slot_occupied', { slotKey });

  const countRow = await db
    .prepare('SELECT COUNT(*) AS n FROM exhibitions WHERE space_id = ?')
    .bind(spaceId)
    .first<{ n: number }>();
  if (Number(countRow?.n ?? 0) >= MAX_EXHIBITIONS_PER_SPACE) {
    return fail(409, 'too_many_exhibitions', { max: MAX_EXHIBITIONS_PER_SPACE });
  }

  const privacyCreate =
    typeof root.privacy === 'string' && VALID_PRIVACY_SCOPES.has(root.privacy)
      ? root.privacy
      : typeof root.privacyScope === 'string' && VALID_PRIVACY_SCOPES.has(root.privacyScope)
        ? root.privacyScope
        : visibility === 'private'
          ? 'private'
          : 'public';
  const baseVisCreate = privacyCreate === 'private' ? 'private' : 'public';
  const displayKindCreate =
    typeof root.displayKind === 'string' && VALID_DISPLAY_KINDS.has(root.displayKind)
      ? root.displayKind
      : exhibitionType;
  const collectionTagCreate = isValidCollectionTag(root.collectionTag) ? root.collectionTag : 'my_writings';
  if (CUSTOM_COLLECTION_ID_RE.test(collectionTagCreate)) {
    const colRow = await db
      .prepare('SELECT id, owner_hash, space_id FROM exhibition_collections WHERE id = ?')
      .bind(collectionTagCreate)
      .first<{ id: string; owner_hash: string; space_id: string }>();
    if (!colRow || colRow.owner_hash !== owner.ownerHash || colRow.space_id !== spaceId) {
      return fail(403, 'invalid_collection_reference');
    }
  }
  const rawOffCreate = asRecord(root.offset);
  const offCreate = {
    x: clampNum(rawOffCreate?.x, -4, 4),
    y: clampNum(rawOffCreate?.y, -1, 2),
    z: clampNum(rawOffCreate?.z, -4, 4),
    rotY: clampNum(rawOffCreate?.rotY, -Math.PI * 2, Math.PI * 2)
  };

  const now = new Date().toISOString();
  const createdAt = isoOr(root.createdAt, now);
  const positionJson = JSON.stringify(position);
  await db
    .prepare(
      'INSERT INTO exhibitions (id, owner_hash, creation_id, space_id, exhibition_type, slot_key, position_json, sort_order, visibility, created_at, updated_at) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)'
    )
    .bind(
      id,
      owner.ownerHash,
      creationId,
      spaceId,
      exhibitionType,
      slotKey,
      positionJson,
      sortOrder,
      baseVisCreate,
      createdAt,
      now
    )
    .run();

  await db
    .prepare(
      `INSERT INTO exhibition_metadata
        (exhibition_id, owner_hash, display_kind, collection_tag, privacy_scope, offset_x, offset_y, offset_z, offset_rot_y, updated_at)
       VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
       ON CONFLICT(exhibition_id) DO UPDATE SET
         display_kind = excluded.display_kind,
         collection_tag = excluded.collection_tag,
         privacy_scope = excluded.privacy_scope,
         offset_x = excluded.offset_x,
         offset_y = excluded.offset_y,
         offset_z = excluded.offset_z,
         offset_rot_y = excluded.offset_rot_y,
         updated_at = excluded.updated_at`
    )
    .bind(
      id,
      owner.ownerHash,
      displayKindCreate,
      collectionTagCreate,
      privacyCreate,
      offCreate.x,
      offCreate.y,
      offCreate.z,
      offCreate.rotY,
      now
    )
    .run();

  const { creation, sources } = await loadJoinedCreation(db, creationId);
  const row: ExhibitionJoinedRow = {
    id,
    creation_id: creationId,
    space_id: spaceId,
    exhibition_type: exhibitionType,
    slot_key: slotKey,
    position_json: positionJson,
    sort_order: sortOrder,
    visibility: baseVisCreate,
    created_at: createdAt,
    updated_at: now,
    display_kind: displayKindCreate,
    collection_tag: collectionTagCreate,
    privacy_scope: privacyCreate,
    offset_x: offCreate.x,
    offset_y: offCreate.y,
    offset_z: offCreate.z,
    offset_rot_y: offCreate.rotY
  };
  return jsonResponse({ ok: true, exhibition: exhibitionJson(row, creation, sources) }, 201);
}

async function updateExhibitionRoute(
  request: Request,
  db: D1Database,
  owner: OwnerContext,
  id: string
): Promise<Response> {
  if (!EXHIBITION_ID_RE.test(id)) return fail(400, 'invalid_id');
  const existing = await db
    .prepare(
      `SELECT e.id, e.owner_hash, e.creation_id, e.space_id, e.exhibition_type, e.slot_key, e.position_json,
              e.sort_order, e.visibility, e.created_at, e.updated_at,
              m.display_kind, m.collection_tag, m.privacy_scope,
              m.offset_x, m.offset_y, m.offset_z, m.offset_rot_y
       FROM exhibitions e
       LEFT JOIN exhibition_metadata m ON m.exhibition_id = e.id
       WHERE e.id = ?`
    )
    .bind(id)
    .first<ExhibitionJoinedRow & { owner_hash: string }>();
  if (!existing) return fail(404, 'not_found');
  if (existing.owner_hash !== owner.ownerHash) return fail(403, 'forbidden');

  const body = await readJsonBody(request, MAX_EXHIBITION_BYTES);
  if (!body.ok) return body.response;
  const root = asRecord(body.value);
  if (!root) return fail(400, 'invalid_exhibition');

  let exhibitionType = existing.exhibition_type;
  if (root.exhibitionType !== undefined && root.exhibitionType !== null) {
    if (typeof root.exhibitionType !== 'string' || !EXHIBITION_TYPES.has(root.exhibitionType)) {
      return fail(400, 'invalid_exhibition_type');
    }
    exhibitionType = root.exhibitionType;
  }

  let slotKey = existing.slot_key;
  if (root.slotKey !== undefined && root.slotKey !== null) {
    if (typeof root.slotKey !== 'string' || !SLOT_KEY_RE.test(root.slotKey)) return fail(400, 'invalid_slot_key');
    slotKey = root.slotKey;
  }
  if (slotKey !== existing.slot_key) {
    const taken = await db
      .prepare('SELECT id FROM exhibitions WHERE space_id = ? AND slot_key = ?')
      .bind(existing.space_id, slotKey)
      .first<{ id: string }>();
    if (taken && taken.id !== id) return fail(409, 'slot_occupied', { slotKey });
  }

  let privacy = effectivePrivacyScope(existing.visibility, existing.privacy_scope);
  if (typeof root.privacy === 'string' && VALID_PRIVACY_SCOPES.has(root.privacy)) {
    privacy = root.privacy as 'private' | 'visitors' | 'public';
  } else if (typeof root.privacyScope === 'string' && VALID_PRIVACY_SCOPES.has(root.privacyScope)) {
    privacy = root.privacyScope as 'private' | 'visitors' | 'public';
  } else if (root.visibility !== undefined && root.visibility !== null) {
    if (typeof root.visibility !== 'string' || !EXHIBITION_VISIBILITIES.has(root.visibility)) {
      return fail(400, 'invalid_visibility');
    }
    privacy = root.visibility === 'private' ? 'private' : 'public';
  }
  const visibility = privacy === 'private' ? 'private' : 'public';

  const displayKind =
    typeof root.displayKind === 'string' && VALID_DISPLAY_KINDS.has(root.displayKind)
      ? root.displayKind
      : existing.display_kind ?? exhibitionType;
  const collectionTag =
    typeof root.collectionTag === 'string' && VALID_COLLECTION_TAGS.has(root.collectionTag)
      ? root.collectionTag
      : existing.collection_tag ?? 'my_writings';
  const rawOff = asRecord(root.offset);
  const off = rawOff
    ? {
        x: clampNum(rawOff.x ?? existing.offset_x ?? 0, -4, 4),
        y: clampNum(rawOff.y ?? existing.offset_y ?? 0, -1, 2),
        z: clampNum(rawOff.z ?? existing.offset_z ?? 0, -4, 4),
        rotY: clampNum(rawOff.rotY ?? existing.offset_rot_y ?? 0, -Math.PI * 2, Math.PI * 2)
      }
    : {
        x: existing.offset_x ?? 0,
        y: existing.offset_y ?? 0,
        z: existing.offset_z ?? 0,
        rotY: existing.offset_rot_y ?? 0
      };

  const position =
    root.position !== undefined && root.position !== null
      ? sanitizeExhibitionPosition(root.position)
      : sanitizeExhibitionPosition(safeParseJson(existing.position_json));
  const sortOrder =
    root.sortOrder !== undefined && root.sortOrder !== null
      ? Math.floor(finiteNumber(root.sortOrder, existing.sort_order, 0, 1000))
      : existing.sort_order;

  const now = new Date().toISOString();
  const positionJson = JSON.stringify(position);
  await db
    .prepare(
      'UPDATE exhibitions SET exhibition_type = ?, slot_key = ?, position_json = ?, sort_order = ?, visibility = ?, updated_at = ? WHERE id = ? AND owner_hash = ?'
    )
    .bind(exhibitionType, slotKey, positionJson, sortOrder, visibility, now, id, owner.ownerHash)
    .run();

  await db
    .prepare(
      `INSERT INTO exhibition_metadata
        (exhibition_id, owner_hash, display_kind, collection_tag, privacy_scope, offset_x, offset_y, offset_z, offset_rot_y, updated_at)
       VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
       ON CONFLICT(exhibition_id) DO UPDATE SET
         display_kind = excluded.display_kind,
         collection_tag = excluded.collection_tag,
         privacy_scope = excluded.privacy_scope,
         offset_x = excluded.offset_x,
         offset_y = excluded.offset_y,
         offset_z = excluded.offset_z,
         offset_rot_y = excluded.offset_rot_y,
         updated_at = excluded.updated_at`
    )
    .bind(id, owner.ownerHash, displayKind, collectionTag, privacy, off.x, off.y, off.z, off.rotY, now)
    .run();

  const { creation, sources } = await loadJoinedCreation(db, existing.creation_id);
  const row: ExhibitionJoinedRow = {
    ...existing,
    exhibition_type: exhibitionType,
    slot_key: slotKey,
    position_json: positionJson,
    sort_order: sortOrder,
    visibility,
    updated_at: now,
    display_kind: displayKind,
    collection_tag: collectionTag,
    privacy_scope: privacy,
    offset_x: off.x,
    offset_y: off.y,
    offset_z: off.z,
    offset_rot_y: off.rotY
  };
  return jsonResponse({ ok: true, exhibition: exhibitionJson(row, creation, sources) });
}

async function deleteExhibitionRoute(db: D1Database, owner: OwnerContext, id: string): Promise<Response> {
  if (!EXHIBITION_ID_RE.test(id)) return fail(400, 'invalid_id');
  const existing = await db
    .prepare('SELECT owner_hash FROM exhibitions WHERE id = ?')
    .bind(id)
    .first<{ owner_hash: string }>();
  if (!existing) return fail(404, 'not_found');
  if (existing.owner_hash !== owner.ownerHash) return fail(403, 'forbidden');
  /* Only the placement + metadata rows are removed; the source `creations` row stays intact. */
  await db.prepare('DELETE FROM exhibition_metadata WHERE exhibition_id = ? AND owner_hash = ?').bind(id, owner.ownerHash).run();
  await db.prepare('DELETE FROM exhibitions WHERE id = ? AND owner_hash = ?').bind(id, owner.ownerHash).run();
  return jsonResponse({ ok: true, deleted: id, creationPreserved: true });
}

/* ------------------------------------------------------------------ */
/* Router                                                              */
/* ------------------------------------------------------------------ */

export async function handleApi(request: Request, env: Env, url: URL): Promise<Response> {
  const method = request.method.toUpperCase();
  const pathname = url.pathname.replace(/\/+$/, '') || '/';
  const segments = pathname.split('/').filter(Boolean);

  if (pathname === '/api/health') {
    if (method !== 'GET' && method !== 'HEAD') return fail(405, 'method_not_allowed');
    return jsonResponse({ ok: true, db: env.DB ? 'd1' : 'unconfigured' });
  }

  const db = env.DB;
  if (!db) return fail(503, 'db_unconfigured');

  /* Public read-only share lookup — no owner token. */
  if (segments.length === 3 && segments[0] === 'api' && segments[1] === 'share') {
    if (method !== 'GET') return fail(405, 'method_not_allowed');
    return getSharedSpace(db, segments[2]);
  }

  /* Exhibition reads: optional token — owner sees every exhibit, visitors see only public ones. */
  if (segments.length === 4 && segments[0] === 'api' && segments[1] === 'spaces' && segments[3] === 'exhibitions' && method === 'GET') {
    return listSpaceExhibitionsRoute(request, db, decodeURIComponent(segments[2]));
  }
  if (segments.length === 3 && segments[0] === 'api' && segments[1] === 'exhibitions' && method === 'GET') {
    return getExhibitionRoute(request, db, decodeURIComponent(segments[2]));
  }

  /* Exhibition Core (Phase 1) reads: optional token — owner sees full data, visitors see only authorized published items. */
  if (segments.length === 3 && segments[0] === 'api' && segments[1] === 'exhibition-projects' && method === 'GET') {
    return getExhibitionProjectRoute(request, db, decodeURIComponent(segments[2]));
  }
  if (
    segments.length === 4 &&
    segments[0] === 'api' &&
    segments[1] === 'exhibition-projects' &&
    segments[3] === 'collections' &&
    method === 'GET'
  ) {
    return listProjectCollectionsRoute(request, db, decodeURIComponent(segments[2]));
  }
  if (
    segments.length === 4 &&
    segments[0] === 'api' &&
    segments[1] === 'exhibition-projects' &&
    segments[3] === 'items' &&
    method === 'GET'
  ) {
    return listProjectItemsRoute(request, db, decodeURIComponent(segments[2]));
  }
  if (
    segments.length === 4 &&
    segments[0] === 'api' &&
    segments[1] === 'exhibition-projects' &&
    segments[3] === 'layout' &&
    method === 'GET'
  ) {
    return getProjectLayoutRoute(request, db, decodeURIComponent(segments[2]));
  }

  /* Everything below this line is owner-scoped. */
  const rawToken = request.headers.get('X-Owner-Token');
  if (rawToken === null || rawToken.trim() === '') return fail(401, 'missing_owner_token');
  const token = rawToken.trim();
  if (!isValidOwnerToken(token)) return fail(401, 'invalid_owner_token');
  const owner: OwnerContext = { ownerHash: await sha256Hex(token) };

  /* /api/spaces */
  if (segments.length === 2 && segments[0] === 'api' && segments[1] === 'spaces') {
    if (method !== 'GET') return fail(405, 'method_not_allowed');
    return listSpaces(db, owner);
  }

  /* /api/spaces/:id */
  if (segments.length === 3 && segments[0] === 'api' && segments[1] === 'spaces') {
    const id = decodeURIComponent(segments[2]);
    if (method === 'PUT') return putSpace(request, db, owner, id);
    if (method === 'DELETE') return deleteSpace(db, owner, id);
    return fail(405, 'method_not_allowed');
  }

  /* /api/spaces/:id/share */
  if (segments.length === 4 && segments[0] === 'api' && segments[1] === 'spaces' && segments[3] === 'share') {
    if (method !== 'POST') return fail(405, 'method_not_allowed');
    return shareSpace(db, owner, decodeURIComponent(segments[2]), url.origin);
  }

  /* /api/spaces/:id/exhibition-collections (GET/POST owner-scoped) */
  if (segments.length === 4 && segments[0] === 'api' && segments[1] === 'spaces' && segments[3] === 'exhibition-collections') {
    const spaceId = decodeURIComponent(segments[2]);
    if (method === 'GET') return listSpaceCollectionsRoute(db, owner.ownerHash, spaceId);
    if (method === 'POST') return createSpaceCollectionRoute(request, db, owner.ownerHash, spaceId);
    return fail(405, 'method_not_allowed');
  }

  /* /api/exhibition-collections/:id (PUT/DELETE owner-scoped) */
  if (segments.length === 3 && segments[0] === 'api' && segments[1] === 'exhibition-collections') {
    const colId = decodeURIComponent(segments[2]);
    if (method === 'PUT') return updateCollectionRoute(request, db, owner.ownerHash, colId);
    if (method === 'DELETE') return deleteCollectionRoute(db, owner.ownerHash, colId);
    return fail(405, 'method_not_allowed');
  }

  /* /api/journal */
  if (segments.length === 2 && segments[0] === 'api' && segments[1] === 'journal') {
    if (method === 'GET') return getJournal(db, owner);
    if (method === 'PUT') return putJournal(request, db, owner);
    return fail(405, 'method_not_allowed');
  }

  /* /api/creations */
  if (segments.length === 2 && segments[0] === 'api' && segments[1] === 'creations') {
    if (method === 'GET') return listCreations(db, owner, url);
    if (method === 'POST') return createCreation(request, db, owner);
    return fail(405, 'method_not_allowed');
  }

  /* /api/creations/:id/versions */
  if (segments.length === 4 && segments[0] === 'api' && segments[1] === 'creations' && segments[3] === 'versions') {
    const id = decodeURIComponent(segments[2]);
    if (!CREATION_ID_RE.test(id)) return fail(400, 'invalid_id');
    if (method !== 'GET') return fail(405, 'method_not_allowed');
    return listCreationVersions(db, owner, id);
  }

  /* /api/spaces/:id/exhibitions (GET handled above · POST owner-scoped) */
  if (segments.length === 4 && segments[0] === 'api' && segments[1] === 'spaces' && segments[3] === 'exhibitions') {
    if (method !== 'POST') return fail(405, 'method_not_allowed');
    return createExhibitionRoute(request, db, owner, decodeURIComponent(segments[2]));
  }

  /* /api/exhibitions (GET all owner exhibitions) */
  if (segments.length === 2 && segments[0] === 'api' && segments[1] === 'exhibitions') {
    if (method !== 'GET') return fail(405, 'method_not_allowed');
    return listOwnerExhibitionsRoute(db, owner.ownerHash);
  }

  /* /api/exhibitions/:id/transform (PUT owner-scoped move/rotate offset & metadata) */
  if (segments.length === 4 && segments[0] === 'api' && segments[1] === 'exhibitions' && segments[3] === 'transform') {
    if (method !== 'PUT') return fail(405, 'method_not_allowed');
    return updateExhibitionMetadataRoute(request, db, owner.ownerHash, decodeURIComponent(segments[2]));
  }

  /* /api/exhibitions/:id (GET handled above · PUT/DELETE owner-scoped) */
  if (segments.length === 3 && segments[0] === 'api' && segments[1] === 'exhibitions') {
    const id = decodeURIComponent(segments[2]);
    if (method === 'PUT') return updateExhibitionRoute(request, db, owner, id);
    if (method === 'DELETE') return deleteExhibitionRoute(db, owner, id);
    return fail(405, 'method_not_allowed');
  }

  /* /api/exploration (GET/PUT owner-scoped) */
  if (segments.length === 2 && segments[0] === 'api' && segments[1] === 'exploration') {
    if (method === 'GET') return getExplorationRoute(db, owner.ownerHash);
    if (method === 'PUT') return putExplorationRoute(request, db, owner.ownerHash);
    return fail(405, 'method_not_allowed');
  }

  /* /api/exploration/discover (POST owner-scoped, duplicate-safe) */
  if (segments.length === 3 && segments[0] === 'api' && segments[1] === 'exploration' && segments[2] === 'discover') {
    if (method !== 'POST') return fail(405, 'method_not_allowed');
    return postExplorationDiscoverRoute(request, db, owner.ownerHash);
  }

  /* /api/exploration/journal (POST owner-scoped) */
  if (segments.length === 3 && segments[0] === 'api' && segments[1] === 'exploration' && segments[2] === 'journal') {
    if (method !== 'POST') return fail(405, 'method_not_allowed');
    return postExplorationJournalRoute(request, db, owner.ownerHash);
  }

  /* /api/creations/:id */
  if (segments.length === 3 && segments[0] === 'api' && segments[1] === 'creations') {
    const id = decodeURIComponent(segments[2]);
    if (!CREATION_ID_RE.test(id)) return fail(400, 'invalid_id');
    if (method === 'GET') return getCreation(db, owner, id);
    if (method === 'PUT') return updateCreation(request, db, owner, id);
    if (method === 'DELETE') return deleteCreation(db, owner, id);
    return fail(405, 'method_not_allowed');
  }

  /* /api/exhibition-venues (Phase 1 independent venue CRUD) */
  if (segments.length === 2 && segments[0] === 'api' && segments[1] === 'exhibition-venues') {
    if (method === 'GET') return listExhibitionVenuesRoute(db, owner.ownerHash);
    if (method === 'POST') return createExhibitionVenueRoute(request, db, owner.ownerHash);
    return fail(405, 'method_not_allowed');
  }
  if (segments.length === 3 && segments[0] === 'api' && segments[1] === 'exhibition-venues') {
    const venueId = decodeURIComponent(segments[2]);
    if (method === 'PUT') return updateExhibitionVenueRoute(request, db, owner.ownerHash, venueId);
    if (method === 'DELETE') return deleteExhibitionVenueRoute(db, owner.ownerHash, venueId);
    return fail(405, 'method_not_allowed');
  }

  /* /api/exhibition-projects (Phase 1 top-level exhibition CRUD) */
  if (segments.length === 2 && segments[0] === 'api' && segments[1] === 'exhibition-projects') {
    if (method === 'GET') return listExhibitionProjectsRoute(db, owner.ownerHash);
    if (method === 'POST') return createExhibitionProjectRoute(request, db, owner.ownerHash);
    return fail(405, 'method_not_allowed');
  }
  if (segments.length === 3 && segments[0] === 'api' && segments[1] === 'exhibition-projects') {
    const projectId = decodeURIComponent(segments[2]);
    if (method === 'PUT') return updateExhibitionProjectRoute(request, db, owner.ownerHash, projectId);
    if (method === 'DELETE') return deleteExhibitionProjectRoute(db, owner.ownerHash, projectId);
    return fail(405, 'method_not_allowed');
  }
  if (segments.length === 4 && segments[0] === 'api' && segments[1] === 'exhibition-projects' && segments[3] === 'collections') {
    const projectId = decodeURIComponent(segments[2]);
    if (method === 'POST') return createProjectCollectionRoute(request, db, owner.ownerHash, projectId);
    return fail(405, 'method_not_allowed');
  }
  if (
    segments.length === 5 &&
    segments[0] === 'api' &&
    segments[1] === 'exhibition-projects' &&
    segments[3] === 'collections' &&
    segments[4] === 'reorder'
  ) {
    if (method !== 'PUT') return fail(405, 'method_not_allowed');
    return reorderProjectCollectionsRoute(request, db, owner.ownerHash, decodeURIComponent(segments[2]));
  }
  if (segments.length === 5 && segments[0] === 'api' && segments[1] === 'exhibition-projects' && segments[3] === 'collections') {
    const projectId = decodeURIComponent(segments[2]);
    const colId = decodeURIComponent(segments[4]);
    if (method === 'PUT') return updateProjectCollectionRoute(request, db, owner.ownerHash, projectId, colId);
    if (method === 'DELETE') return deleteProjectCollectionRoute(db, owner.ownerHash, projectId, colId);
    return fail(405, 'method_not_allowed');
  }
  if (segments.length === 4 && segments[0] === 'api' && segments[1] === 'exhibition-projects' && segments[3] === 'items') {
    if (method === 'POST') return createProjectItemRoute(request, db, owner.ownerHash, decodeURIComponent(segments[2]));
    return fail(405, 'method_not_allowed');
  }
  if (segments.length === 5 && segments[0] === 'api' && segments[1] === 'exhibition-projects' && segments[3] === 'items') {
    const projectId = decodeURIComponent(segments[2]);
    const itemId = decodeURIComponent(segments[4]);
    if (method === 'PUT') return updateProjectItemRoute(request, db, owner.ownerHash, projectId, itemId);
    if (method === 'DELETE') return deleteProjectItemRoute(db, owner.ownerHash, projectId, itemId);
    return fail(405, 'method_not_allowed');
  }
  if (segments.length === 4 && segments[0] === 'api' && segments[1] === 'exhibition-projects' && segments[3] === 'layout') {
    if (method === 'PUT') return putProjectLayoutRoute(request, db, owner.ownerHash, decodeURIComponent(segments[2]));
    return fail(405, 'method_not_allowed');
  }
  if (segments.length === 5 && segments[0] === 'api' && segments[1] === 'exhibition-projects' && segments[3] === 'layout') {
    if (method === 'DELETE') {
      return deleteProjectPlacementRoute(db, owner.ownerHash, decodeURIComponent(segments[2]), decodeURIComponent(segments[4]));
    }
    return fail(405, 'method_not_allowed');
  }

  return fail(404, 'not_found');
}

/* ------------------------------------------------------------------ */
/* Exploration & Discovery routes (PR #18)                             */
/* ------------------------------------------------------------------ */

const EXPLORATION_KINDS = new Set(['BOOK', 'QUOTE', 'BOOKMARK', 'NOTE', 'ARCHITECTURE']);
const EXPLORATION_EVENT_TYPES = new Set(['visit', 'discover', 'quest', 'stamp', 'book', 'quote']);
const EXPLORATION_ID_RE = /^[a-zA-Z0-9:_-]{1,64}$/;

async function readExplorationJson<T>(request: Request): Promise<T | null> {
  try {
    return (await request.json()) as T;
  } catch {
    return null;
  }
}

const VALID_DISPLAY_KINDS = new Set(['bookshelf', 'frame', 'writing_frame', 'lectern', 'display_table']);
const VALID_PRIVACY_SCOPES = new Set(['private', 'visitors', 'public']);
const VALID_COLLECTION_TAGS = new Set([
  'beloved_quotes',
  'reread_books',
  'reading_log',
  'fragments',
  'recommended',
  'my_writings'
]);

function clampNum(v: unknown, min: number, max: number): number {
  if (typeof v !== 'number' || !Number.isFinite(v)) return 0;
  return Number(Math.max(min, Math.min(max, v)).toFixed(4));
}

async function listOwnerExhibitionsRoute(db: D1Database, ownerHash: string): Promise<Response> {
  const rows = await db
    .prepare(
      `SELECT e.id, e.space_id, e.creation_id, e.exhibition_type, e.slot_key, e.position_json,
              e.sort_order, e.visibility, e.created_at, e.updated_at,
              m.display_kind, m.collection_tag, m.privacy_scope, m.offset_x, m.offset_y, m.offset_z, m.offset_rot_y
       FROM exhibitions e
       LEFT JOIN exhibition_metadata m ON m.exhibition_id = e.id
       WHERE e.owner_hash = ?
       ORDER BY e.space_id ASC, e.sort_order ASC, e.created_at ASC`
    )
    .bind(ownerHash)
    .all<{
      id: string;
      space_id: string;
      creation_id: string;
      exhibition_type: string;
      slot_key: string;
      position_json: string;
      sort_order: number;
      visibility: string;
      created_at: string;
      updated_at: string;
      display_kind: string | null;
      collection_tag: string | null;
      privacy_scope: string | null;
      offset_x: number | null;
      offset_y: number | null;
      offset_z: number | null;
      offset_rot_y: number | null;
    }>();

  const exhibitions = (rows.results ?? []).map((r) => {
    let position = { x: 0, y: 0, z: 0, rotY: 0 };
    try {
      position = JSON.parse(r.position_json) as typeof position;
    } catch {
      /* keep fallback */
    }
    return {
      id: r.id,
      spaceId: r.space_id,
      creationId: r.creation_id,
      exhibitionType: r.exhibition_type,
      slotKey: r.slot_key,
      position,
      sortOrder: r.sort_order,
      visibility: r.visibility,
      createdAt: r.created_at,
      updatedAt: r.updated_at,
      displayKind: r.display_kind ?? r.exhibition_type,
      collectionTag: r.collection_tag ?? 'my_writings',
      privacy: r.privacy_scope ?? (r.visibility === 'private' ? 'private' : 'public'),
      offset: {
        x: r.offset_x ?? 0,
        y: r.offset_y ?? 0,
        z: r.offset_z ?? 0,
        rotY: r.offset_rot_y ?? 0
      }
    };
  });
  return jsonResponse({ ok: true, exhibitions });
}

async function updateExhibitionMetadataRoute(
  request: Request,
  db: D1Database,
  ownerHash: string,
  exhibitionId: string
): Promise<Response> {
  const existing = await db
    .prepare('SELECT id, owner_hash, exhibition_type, visibility FROM exhibitions WHERE id = ?')
    .bind(exhibitionId)
    .first<{ id: string; owner_hash: string; exhibition_type: string; visibility: string }>();
  if (!existing) return fail(404, 'exhibition_not_found');
  if (existing.owner_hash !== ownerHash) return fail(403, 'forbidden');

  const body = await readExplorationJson<{
    displayKind?: unknown;
    collectionTag?: unknown;
    privacy?: unknown;
    offset?: { x?: unknown; y?: unknown; z?: unknown; rotY?: unknown };
  }>(request);
  if (!body || typeof body !== 'object') return fail(400, 'invalid_body');

  const displayKind =
    typeof body.displayKind === 'string' && VALID_DISPLAY_KINDS.has(body.displayKind)
      ? body.displayKind
      : existing.exhibition_type;
  const collectionTag =
    typeof body.collectionTag === 'string' && VALID_COLLECTION_TAGS.has(body.collectionTag)
      ? body.collectionTag
      : 'my_writings';
  const privacy =
    typeof body.privacy === 'string' && VALID_PRIVACY_SCOPES.has(body.privacy)
      ? body.privacy
      : existing.visibility === 'private'
        ? 'private'
        : 'public';
  const offsetX = clampNum(body.offset?.x, -4, 4);
  const offsetY = clampNum(body.offset?.y, -1, 2);
  const offsetZ = clampNum(body.offset?.z, -4, 4);
  const offsetRotY = clampNum(body.offset?.rotY, -Math.PI * 2, Math.PI * 2);
  const now = new Date().toISOString();

  await db
    .prepare(
      `INSERT INTO exhibition_metadata
        (exhibition_id, owner_hash, display_kind, collection_tag, privacy_scope, offset_x, offset_y, offset_z, offset_rot_y, updated_at)
       VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
       ON CONFLICT(exhibition_id) DO UPDATE SET
         display_kind = excluded.display_kind,
         collection_tag = excluded.collection_tag,
         privacy_scope = excluded.privacy_scope,
         offset_x = excluded.offset_x,
         offset_y = excluded.offset_y,
         offset_z = excluded.offset_z,
         offset_rot_y = excluded.offset_rot_y,
         updated_at = excluded.updated_at`
    )
    .bind(exhibitionId, ownerHash, displayKind, collectionTag, privacy, offsetX, offsetY, offsetZ, offsetRotY, now)
    .run();

  // Keep base `exhibitions.visibility` synchronized for legacy visitor queries
  const baseVis = privacy === 'private' ? 'private' : 'public';
  await db
    .prepare('UPDATE exhibitions SET visibility = ?, updated_at = ? WHERE id = ? AND owner_hash = ?')
    .bind(baseVis, now, exhibitionId, ownerHash)
    .run();

  return jsonResponse({
    ok: true,
    exhibitionId,
    displayKind,
    collectionTag,
    privacy,
    offset: { x: offsetX, y: offsetY, z: offsetZ, rotY: offsetRotY },
    updatedAt: now
  });
}

async function getExplorationRoute(db: D1Database, owner: string): Promise<Response> {
  const row = await db
    .prepare('SELECT state_json, updated_at FROM exploration_state WHERE owner_hash = ?')
    .bind(owner)
    .first<{ state_json: string; updated_at: string }>();
  const discoveries = await db
    .prepare(
      'SELECT discovery_id, kind, discovered_at FROM exploration_discoveries WHERE owner_hash = ? ORDER BY discovered_at DESC'
    )
    .bind(owner)
    .all<{ discovery_id: string; kind: string; discovered_at: string }>();
  const journal = await db
    .prepare(
      'SELECT id, event_type, target_id, label, occurred_at FROM exploration_journal_entries WHERE owner_hash = ? ORDER BY occurred_at DESC LIMIT 80'
    )
    .bind(owner)
    .all<{ id: string; event_type: string; target_id: string; label: string; occurred_at: string }>();

  let parsedState: unknown = null;
  if (row?.state_json) {
    try {
      parsedState = JSON.parse(row.state_json);
    } catch {
      parsedState = null;
    }
  }
  return jsonResponse({
    ok: true,
    state: parsedState,
    updatedAt: row?.updated_at ?? null,
    discoveries: discoveries.results ?? [],
    journal: journal.results ?? []
  });
}

async function putExplorationRoute(request: Request, db: D1Database, owner: string): Promise<Response> {
  const body = await readExplorationJson<{ state?: unknown }>(request);
  if (!body || !body.state || typeof body.state !== 'object') {
    return fail(400, 'invalid_state');
  }
  const serialized = JSON.stringify(body.state);
  if (serialized.length > 64_000) {
    return fail(413, 'state_too_large');
  }
  const now = new Date().toISOString();
  await db
    .prepare(
      'INSERT INTO exploration_state (owner_hash, state_json, updated_at) VALUES (?, ?, ?) ON CONFLICT(owner_hash) DO UPDATE SET state_json = excluded.state_json, updated_at = excluded.updated_at'
    )
    .bind(owner, serialized, now)
    .run();
  return jsonResponse({ ok: true, updatedAt: now });
}

async function postExplorationDiscoverRoute(request: Request, db: D1Database, owner: string): Promise<Response> {
  const body = await readExplorationJson<{ discoveryId?: unknown; kind?: unknown; label?: unknown }>(request);
  const discoveryId = typeof body?.discoveryId === 'string' ? body.discoveryId.trim() : '';
  const kind = typeof body?.kind === 'string' ? body.kind.trim().toUpperCase() : '';
  const label = typeof body?.label === 'string' ? body.label.trim().slice(0, 120) : discoveryId;
  if (!EXPLORATION_ID_RE.test(discoveryId)) return fail(400, 'invalid_discovery_id');
  if (!EXPLORATION_KINDS.has(kind)) return fail(400, 'invalid_kind');

  const now = new Date().toISOString();
  const res = await db
    .prepare(
      'INSERT OR IGNORE INTO exploration_discoveries (owner_hash, discovery_id, kind, discovered_at) VALUES (?, ?, ?, ?)'
    )
    .bind(owner, discoveryId, kind, now)
    .run();
  const created = (res.meta?.changes ?? 0) > 0;
  if (created) {
    const logId = `exp_${crypto.randomUUID().replace(/-/g, '').slice(0, 16)}`;
    await db
      .prepare(
        'INSERT INTO exploration_journal_entries (id, owner_hash, event_type, target_id, label, occurred_at) VALUES (?, ?, ?, ?, ?, ?)'
      )
      .bind(logId, owner, 'discover', discoveryId, `발견 · ${label}`, now)
      .run();
  }
  return jsonResponse({ ok: true, created, discoveryId, discoveredAt: now });
}

async function postExplorationJournalRoute(request: Request, db: D1Database, owner: string): Promise<Response> {
  const body = await readExplorationJson<{ eventType?: unknown; targetId?: unknown; label?: unknown }>(request);
  const eventType = typeof body?.eventType === 'string' ? body.eventType.trim() : '';
  const targetId = typeof body?.targetId === 'string' ? body.targetId.trim().slice(0, 64) : '';
  const label = typeof body?.label === 'string' ? body.label.trim().slice(0, 160) : '';
  if (!EXPLORATION_EVENT_TYPES.has(eventType)) return fail(400, 'invalid_event_type');
  if (!targetId || !label) return fail(400, 'invalid_entry');

  const now = new Date().toISOString();
  const id = `exp_${crypto.randomUUID().replace(/-/g, '').slice(0, 16)}`;
  await db
    .prepare(
      'INSERT INTO exploration_journal_entries (id, owner_hash, event_type, target_id, label, occurred_at) VALUES (?, ?, ?, ?, ?, ?)'
    )
    .bind(id, owner, eventType, targetId, label, now)
    .run();
  return jsonResponse({ ok: true, id, occurredAt: now });
}

async function listSpaceCollectionsRoute(db: D1Database, ownerHash: string, spaceId: string): Promise<Response> {
  if (!SPACE_ID_RE.test(spaceId)) return fail(400, 'invalid_id');
  const space = await loadExhibitionSpace(db, spaceId);
  if (!space) return fail(404, 'not_found');
  if (space.owner_hash !== ownerHash) return fail(403, 'forbidden');

  const { results } = await db
    .prepare(
      'SELECT id, space_id, slug, title, description, sort_order, created_at, updated_at FROM exhibition_collections WHERE space_id = ? AND owner_hash = ? ORDER BY sort_order ASC, created_at ASC'
    )
    .bind(spaceId, ownerHash)
    .all<{
      id: string;
      space_id: string;
      slug: string;
      title: string;
      description: string;
      sort_order: number;
      created_at: string;
      updated_at: string;
    }>();

  return jsonResponse({
    ok: true,
    spaceId,
    collections: (results ?? []).map((r) => ({
      id: r.id,
      spaceId: r.space_id,
      slug: r.slug,
      title: r.title,
      description: r.description,
      sortOrder: r.sort_order,
      createdAt: r.created_at,
      updatedAt: r.updated_at
    }))
  });
}

function cleanColTitle(raw: unknown): string {
  if (typeof raw !== 'string') return '';
  return raw.replace(/<[^>]*>/g, '').replace(/\s+/g, ' ').trim().slice(0, 24);
}

function cleanColDesc(raw: unknown): string {
  if (typeof raw !== 'string') return '';
  return raw.replace(/<[^>]*>/g, '').replace(/\s+/g, ' ').trim().slice(0, 80);
}

async function createSpaceCollectionRoute(
  request: Request,
  db: D1Database,
  ownerHash: string,
  spaceId: string
): Promise<Response> {
  if (!SPACE_ID_RE.test(spaceId)) return fail(400, 'invalid_id');
  const space = await loadExhibitionSpace(db, spaceId);
  if (!space) return fail(404, 'not_found');
  if (space.owner_hash !== ownerHash) return fail(403, 'forbidden');

  const body = await readExplorationJson<{ id?: unknown; title?: unknown; description?: unknown; sortOrder?: unknown }>(request);
  if (!body || typeof body !== 'object') return fail(400, 'invalid_body');

  const title = cleanColTitle(body.title);
  if (!title) return fail(400, 'invalid_title');
  const description = cleanColDesc(body.description ?? '');

  const existing = await db
    .prepare('SELECT id, title FROM exhibition_collections WHERE space_id = ? AND owner_hash = ?')
    .bind(spaceId, ownerHash)
    .all<{ id: string; title: string }>();
  const rows = existing.results ?? [];
  if (rows.length >= 12) return fail(409, 'too_many_collections', { max: 12 });
  if (rows.some((r) => r.title.toLowerCase() === title.toLowerCase())) {
    return fail(409, 'duplicate_collection_title');
  }

  const id =
    typeof body.id === 'string' && CUSTOM_COLLECTION_ID_RE.test(body.id)
      ? body.id
      : `col_${crypto.randomUUID().replace(/-/g, '').slice(0, 12)}`;
  const sortOrder =
    typeof body.sortOrder === 'number' && Number.isFinite(body.sortOrder)
      ? Math.max(0, Math.min(1000, Math.floor(body.sortOrder)))
      : rows.length;
  const now = new Date().toISOString();

  await db
    .prepare(
      'INSERT INTO exhibition_collections (id, owner_hash, space_id, slug, title, description, sort_order, created_at, updated_at) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)'
    )
    .bind(id, ownerHash, spaceId, id, title, description, sortOrder, now, now)
    .run();

  return jsonResponse(
    {
      ok: true,
      collection: {
        id,
        spaceId,
        slug: id,
        title,
        description,
        sortOrder,
        createdAt: now,
        updatedAt: now
      }
    },
    201
  );
}

async function updateCollectionRoute(
  request: Request,
  db: D1Database,
  ownerHash: string,
  colId: string
): Promise<Response> {
  if (!CUSTOM_COLLECTION_ID_RE.test(colId)) return fail(400, 'invalid_id');
  const existing = await db
    .prepare('SELECT id, owner_hash, space_id, slug, title, description, sort_order, created_at FROM exhibition_collections WHERE id = ?')
    .bind(colId)
    .first<{
      id: string;
      owner_hash: string;
      space_id: string;
      slug: string;
      title: string;
      description: string;
      sort_order: number;
      created_at: string;
    }>();
  if (!existing) return fail(404, 'not_found');
  if (existing.owner_hash !== ownerHash) return fail(403, 'forbidden');

  const body = await readExplorationJson<{ title?: unknown; description?: unknown; sortOrder?: unknown }>(request);
  if (!body || typeof body !== 'object') return fail(400, 'invalid_body');

  const title = body.title !== undefined ? cleanColTitle(body.title) : existing.title;
  if (!title) return fail(400, 'invalid_title');
  const description = body.description !== undefined ? cleanColDesc(body.description) : existing.description;
  const sortOrder =
    body.sortOrder !== undefined && typeof body.sortOrder === 'number' && Number.isFinite(body.sortOrder)
      ? Math.max(0, Math.min(1000, Math.floor(body.sortOrder)))
      : existing.sort_order;

  const dup = await db
    .prepare('SELECT id FROM exhibition_collections WHERE space_id = ? AND id != ? AND LOWER(title) = LOWER(?)')
    .bind(existing.space_id, colId, title)
    .first<{ id: string }>();
  if (dup) return fail(409, 'duplicate_collection_title');

  const now = new Date().toISOString();
  await db
    .prepare('UPDATE exhibition_collections SET title = ?, description = ?, sort_order = ?, updated_at = ? WHERE id = ? AND owner_hash = ?')
    .bind(title, description, sortOrder, now, colId, ownerHash)
    .run();

  return jsonResponse({
    ok: true,
    collection: {
      id: existing.id,
      spaceId: existing.space_id,
      slug: existing.slug,
      title,
      description,
      sortOrder,
      createdAt: existing.created_at,
      updatedAt: now
    }
  });
}

async function deleteCollectionRoute(db: D1Database, ownerHash: string, colId: string): Promise<Response> {
  if (!CUSTOM_COLLECTION_ID_RE.test(colId)) return fail(400, 'invalid_id');
  const existing = await db
    .prepare('SELECT id, owner_hash, space_id FROM exhibition_collections WHERE id = ?')
    .bind(colId)
    .first<{ id: string; owner_hash: string; space_id: string }>();
  if (!existing) return fail(404, 'not_found');
  if (existing.owner_hash !== ownerHash) return fail(403, 'forbidden');

  const now = new Date().toISOString();
  // Move any linked exhibitions in this space to default `my_writings` (never delete exhibits or creations)
  await db
    .prepare("UPDATE exhibition_metadata SET collection_tag = 'my_writings', updated_at = ? WHERE collection_tag = ? AND owner_hash = ?")
    .bind(now, colId, ownerHash)
    .run();
  await db
    .prepare('DELETE FROM exhibition_collections WHERE id = ? AND owner_hash = ?')
    .bind(colId, ownerHash)
    .run();

  return jsonResponse({ ok: true, deleted: colId, fallbackCollection: 'my_writings' });
}

/* ------------------------------------------------------------------ */
/* Exhibition Core routes (Phase 1 · PR #26+)                          */
/* ------------------------------------------------------------------ */

const CORE_ID_RE = /^[a-zA-Z0-9_-]{3,64}$/;
const CORE_VENUE_TYPES = new Set(['PERSONAL_LIBRARY', 'INDEPENDENT_VENUE']);
const CORE_PRIVACY_SCOPES = new Set(['PRIVATE', 'VISITORS', 'PUBLIC']);
const CORE_PUB_STATES = new Set(['DRAFT', 'PUBLISHED']);
const CORE_SOURCE_TYPES = new Set(['BOOK', 'QUOTE', 'WRITING', 'JOURNAL', 'OBJECT']);

const MAX_VENUES_PER_OWNER = 12;
const MAX_PROJECTS_PER_OWNER = 30;
const MAX_COLLECTIONS_PER_PROJECT = 24;
const MAX_ITEMS_PER_PROJECT = 120;

interface VenueRow {
  id: string;
  owner_hash: string;
  name: string;
  description: string;
  created_at: string;
  updated_at: string;
}

interface ProjectRow {
  id: string;
  owner_hash: string;
  title: string;
  subtitle: string;
  description: string;
  cover_image: string;
  theme: string;
  venue_type: string;
  space_id: string | null;
  venue_id: string | null;
  privacy_scope: string;
  publication_state: string;
  created_at: string;
  updated_at: string;
}

interface ProjectCollectionRow {
  id: string;
  exhibition_id: string;
  owner_hash: string;
  name: string;
  description: string;
  sort_order: number;
  created_at: string;
  updated_at: string;
}

interface ProjectItemRow {
  id: string;
  exhibition_id: string;
  collection_id: string | null;
  owner_hash: string;
  source_type: string;
  source_id: string;
  source_label: string;
  sort_order: number;
  created_at: string;
  updated_at: string;
}

function cleanCoreText(raw: unknown, maxLen: number): string {
  if (typeof raw !== 'string') return '';
  return raw
    .replace(/<[^>]*>/g, '')
    .replace(/[\u0000-\u0008\u000B\u000C\u000E-\u001F\u007F]/g, '')
    .trim()
    .slice(0, maxLen);
}

function cleanCoverUrl(raw: unknown): string {
  if (typeof raw !== 'string') return '';
  const trimmed = raw.trim();
  if (!trimmed) return '';
  if (trimmed.startsWith('/') || trimmed.startsWith('https://')) {
    return trimmed.slice(0, 300);
  }
  return '';
}

function genCoreId(prefix: string): string {
  const bytes = new Uint8Array(8);
  crypto.getRandomValues(bytes);
  const hex = Array.from(bytes, (b) => b.toString(16).padStart(2, '0')).join('');
  return `${prefix}_${hex}`;
}

async function optionalOwnerHash(request: Request): Promise<string | null> {
  const raw = request.headers.get('X-Owner-Token');
  if (!raw || raw.trim() === '') return null;
  const token = raw.trim();
  if (!isValidOwnerToken(token)) return null;
  return sha256Hex(token);
}

function venueJson(row: VenueRow, exhibitionCount?: number): Record<string, unknown> {
  const out: Record<string, unknown> = {
    id: row.id,
    name: row.name,
    description: row.description,
    createdAt: row.created_at,
    updatedAt: row.updated_at
  };
  if (exhibitionCount !== undefined) out.exhibitionCount = exhibitionCount;
  return out;
}

function projectJson(row: ProjectRow, counts?: { collectionCount: number; itemCount: number }): Record<string, unknown> {
  return {
    id: row.id,
    title: row.title,
    subtitle: row.subtitle,
    description: row.description,
    coverImage: row.cover_image,
    theme: row.theme,
    venueType: row.venue_type,
    spaceId: row.space_id,
    venueId: row.venue_id,
    privacyScope: row.privacy_scope,
    publicationState: row.publication_state,
    collectionCount: counts?.collectionCount ?? 0,
    itemCount: counts?.itemCount ?? 0,
    createdAt: row.created_at,
    updatedAt: row.updated_at
  };
}

function projectCollectionJson(row: ProjectCollectionRow): Record<string, unknown> {
  return {
    id: row.id,
    exhibitionId: row.exhibition_id,
    name: row.name,
    description: row.description,
    sortOrder: row.sort_order,
    createdAt: row.created_at,
    updatedAt: row.updated_at
  };
}

function projectItemJson(row: ProjectItemRow): Record<string, unknown> {
  return {
    id: row.id,
    exhibitionId: row.exhibition_id,
    collectionId: row.collection_id,
    sourceType: row.source_type,
    sourceId: row.source_id,
    sourceLabel: row.source_label,
    sortOrder: row.sort_order,
    createdAt: row.created_at,
    updatedAt: row.updated_at
  };
}

function extractShareSlug(request: Request): string {
  const headerSlug = request.headers.get('X-Share-Slug')?.trim() ?? '';
  if (headerSlug) return headerSlug;
  try {
    const url = new URL(request.url);
    return url.searchParams.get('share')?.trim() ?? '';
  } catch {
    return '';
  }
}

async function canVisitorReadProject(request: Request, db: D1Database, project: ProjectRow): Promise<boolean> {
  if (project.publication_state !== 'PUBLISHED') return false;
  if (project.privacy_scope === 'PUBLIC') return true;
  if (project.privacy_scope === 'VISITORS') {
    const providedSlug = extractShareSlug(request);
    if (!providedSlug) return false;
    if (project.venue_type === 'PERSONAL_LIBRARY' && project.space_id) {
      const space = await db
        .prepare('SELECT share_slug FROM spaces WHERE id = ?')
        .bind(project.space_id)
        .first<{ share_slug: string | null }>();
      return !!(space && space.share_slug && space.share_slug.trim() !== '' && space.share_slug === providedSlug);
    }
    return false;
  }
  return false;
}

async function listExhibitionVenuesRoute(db: D1Database, ownerHash: string): Promise<Response> {
  const { results } = await db
    .prepare('SELECT id, owner_hash, name, description, created_at, updated_at FROM exhibition_venues WHERE owner_hash = ? ORDER BY updated_at DESC')
    .bind(ownerHash)
    .all<VenueRow>();
  const countRows = await db
    .prepare('SELECT venue_id, COUNT(*) AS cnt FROM exhibition_projects WHERE owner_hash = ? AND venue_id IS NOT NULL GROUP BY venue_id')
    .bind(ownerHash)
    .all<{ venue_id: string; cnt: number }>();
  const counts = new Map<string, number>();
  for (const r of countRows.results ?? []) counts.set(r.venue_id, Number(r.cnt ?? 0));
  return jsonResponse({ ok: true, venues: (results ?? []).map((v) => venueJson(v, counts.get(v.id) ?? 0)) });
}

async function createExhibitionVenueRoute(request: Request, db: D1Database, ownerHash: string): Promise<Response> {
  let body: Record<string, unknown>;
  try {
    body = (await request.json()) as Record<string, unknown>;
  } catch {
    return fail(400, 'invalid_json');
  }
  const name = cleanCoreText(body.name, 48);
  const description = cleanCoreText(body.description, 200);
  if (!name) return fail(400, 'invalid_name');

  const countRow = await db
    .prepare('SELECT COUNT(*) AS cnt FROM exhibition_venues WHERE owner_hash = ?')
    .bind(ownerHash)
    .first<{ cnt: number }>();
  if (Number(countRow?.cnt ?? 0) >= MAX_VENUES_PER_OWNER) return fail(409, 'venue_limit_reached');

  const id = typeof body.id === 'string' && CORE_ID_RE.test(body.id) ? body.id : genCoreId('ven');
  const existing = await db.prepare('SELECT id FROM exhibition_venues WHERE id = ?').bind(id).first<{ id: string }>();
  if (existing) return fail(409, 'id_conflict');

  const now = new Date().toISOString();
  await db
    .prepare('INSERT INTO exhibition_venues (id, owner_hash, name, description, created_at, updated_at) VALUES (?, ?, ?, ?, ?, ?)')
    .bind(id, ownerHash, name, description, now, now)
    .run();

  return jsonResponse(
    { ok: true, venue: venueJson({ id, owner_hash: ownerHash, name, description, created_at: now, updated_at: now }, 0) },
    201
  );
}

async function updateExhibitionVenueRoute(request: Request, db: D1Database, ownerHash: string, venueId: string): Promise<Response> {
  if (!CORE_ID_RE.test(venueId)) return fail(400, 'invalid_id');
  const existing = await db
    .prepare('SELECT id, owner_hash, name, description, created_at, updated_at FROM exhibition_venues WHERE id = ?')
    .bind(venueId)
    .first<VenueRow>();
  if (!existing) return fail(404, 'not_found');
  if (existing.owner_hash !== ownerHash) return fail(403, 'forbidden');

  let body: Record<string, unknown>;
  try {
    body = (await request.json()) as Record<string, unknown>;
  } catch {
    return fail(400, 'invalid_json');
  }
  const name = body.name !== undefined ? cleanCoreText(body.name, 48) : existing.name;
  const description = body.description !== undefined ? cleanCoreText(body.description, 200) : existing.description;
  if (!name) return fail(400, 'invalid_name');

  const now = new Date().toISOString();
  await db
    .prepare('UPDATE exhibition_venues SET name = ?, description = ?, updated_at = ? WHERE id = ? AND owner_hash = ?')
    .bind(name, description, now, venueId, ownerHash)
    .run();
  return jsonResponse({
    ok: true,
    venue: venueJson({ ...existing, name, description, updated_at: now })
  });
}

async function deleteExhibitionVenueRoute(db: D1Database, ownerHash: string, venueId: string): Promise<Response> {
  if (!CORE_ID_RE.test(venueId)) return fail(400, 'invalid_id');
  const existing = await db
    .prepare('SELECT id, owner_hash FROM exhibition_venues WHERE id = ?')
    .bind(venueId)
    .first<{ id: string; owner_hash: string }>();
  if (!existing) return fail(404, 'not_found');
  if (existing.owner_hash !== ownerHash) return fail(403, 'forbidden');

  const inUse = await db
    .prepare('SELECT COUNT(*) AS cnt FROM exhibition_projects WHERE venue_id = ?')
    .bind(venueId)
    .first<{ cnt: number }>();
  if (Number(inUse?.cnt ?? 0) > 0) return fail(409, 'venue_in_use');

  await db.prepare('DELETE FROM exhibition_venues WHERE id = ? AND owner_hash = ?').bind(venueId, ownerHash).run();
  return jsonResponse({ ok: true, deleted: venueId });
}

async function listExhibitionProjectsRoute(db: D1Database, ownerHash: string): Promise<Response> {
  const { results } = await db
    .prepare('SELECT * FROM exhibition_projects WHERE owner_hash = ? ORDER BY updated_at DESC')
    .bind(ownerHash)
    .all<ProjectRow>();
  const colCountsRaw = await db
    .prepare('SELECT exhibition_id, COUNT(*) AS cnt FROM exhibition_project_collections WHERE owner_hash = ? GROUP BY exhibition_id')
    .bind(ownerHash)
    .all<{ exhibition_id: string; cnt: number }>();
  const itemCountsRaw = await db
    .prepare('SELECT exhibition_id, COUNT(*) AS cnt FROM exhibition_project_items WHERE owner_hash = ? GROUP BY exhibition_id')
    .bind(ownerHash)
    .all<{ exhibition_id: string; cnt: number }>();
  const colCounts = new Map<string, number>();
  const itemCounts = new Map<string, number>();
  for (const r of colCountsRaw.results ?? []) colCounts.set(r.exhibition_id, Number(r.cnt ?? 0));
  for (const r of itemCountsRaw.results ?? []) itemCounts.set(r.exhibition_id, Number(r.cnt ?? 0));

  return jsonResponse({
    ok: true,
    exhibitions: (results ?? []).map((p) =>
      projectJson(p, { collectionCount: colCounts.get(p.id) ?? 0, itemCount: itemCounts.get(p.id) ?? 0 })
    )
  });
}

async function createExhibitionProjectRoute(request: Request, db: D1Database, ownerHash: string): Promise<Response> {
  let body: Record<string, unknown>;
  try {
    body = (await request.json()) as Record<string, unknown>;
  } catch {
    return fail(400, 'invalid_json');
  }

  const title = cleanCoreText(body.title, 60);
  if (!title) return fail(400, 'invalid_title');
  const subtitle = cleanCoreText(body.subtitle, 100);
  const description = cleanCoreText(body.description, 600);
  const coverImage = cleanCoverUrl(body.coverImage);
  const theme = cleanCoreText(body.theme, 40);

  const venueType = typeof body.venueType === 'string' && CORE_VENUE_TYPES.has(body.venueType) ? body.venueType : null;
  if (!venueType) return fail(400, 'invalid_venue_type');

  const privacyScope =
    typeof body.privacyScope === 'string' && CORE_PRIVACY_SCOPES.has(body.privacyScope) ? body.privacyScope : 'PRIVATE';
  const publicationState =
    typeof body.publicationState === 'string' && CORE_PUB_STATES.has(body.publicationState) ? body.publicationState : 'DRAFT';

  const countRow = await db
    .prepare('SELECT COUNT(*) AS cnt FROM exhibition_projects WHERE owner_hash = ?')
    .bind(ownerHash)
    .first<{ cnt: number }>();
  if (Number(countRow?.cnt ?? 0) >= MAX_PROJECTS_PER_OWNER) return fail(409, 'exhibition_limit_reached');

  let spaceId: string | null = null;
  let venueId: string | null = null;

  if (venueType === 'PERSONAL_LIBRARY') {
    const rawSpace = typeof body.spaceId === 'string' ? body.spaceId.trim() : '';
    if (!rawSpace || !SPACE_ID_RE.test(rawSpace)) return fail(400, 'invalid_space_id');
    const space = await db
      .prepare('SELECT id, owner_hash FROM spaces WHERE id = ?')
      .bind(rawSpace)
      .first<{ id: string; owner_hash: string }>();
    if (!space) return fail(404, 'space_not_found');
    if (space.owner_hash !== ownerHash) return fail(403, 'forbidden');
    spaceId = rawSpace;
  } else {
    const rawVenue = typeof body.venueId === 'string' ? body.venueId.trim() : '';
    if (!rawVenue || !CORE_ID_RE.test(rawVenue)) return fail(400, 'invalid_venue_id');
    const venue = await db
      .prepare('SELECT id, owner_hash FROM exhibition_venues WHERE id = ?')
      .bind(rawVenue)
      .first<{ id: string; owner_hash: string }>();
    if (!venue) return fail(404, 'venue_not_found');
    if (venue.owner_hash !== ownerHash) return fail(403, 'forbidden');
    venueId = rawVenue;
  }

  const id = typeof body.id === 'string' && CORE_ID_RE.test(body.id) ? body.id : genCoreId('exp');
  const existing = await db.prepare('SELECT id FROM exhibition_projects WHERE id = ?').bind(id).first<{ id: string }>();
  if (existing) return fail(409, 'id_conflict');

  const now = new Date().toISOString();
  await db
    .prepare(
      `INSERT INTO exhibition_projects
        (id, owner_hash, title, subtitle, description, cover_image, theme, venue_type, space_id, venue_id, privacy_scope, publication_state, created_at, updated_at)
       VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`
    )
    .bind(id, ownerHash, title, subtitle, description, coverImage, theme, venueType, spaceId, venueId, privacyScope, publicationState, now, now)
    .run();

  const row: ProjectRow = {
    id,
    owner_hash: ownerHash,
    title,
    subtitle,
    description,
    cover_image: coverImage,
    theme,
    venue_type: venueType,
    space_id: spaceId,
    venue_id: venueId,
    privacy_scope: privacyScope,
    publication_state: publicationState,
    created_at: now,
    updated_at: now
  };
  return jsonResponse({ ok: true, exhibition: projectJson(row, { collectionCount: 0, itemCount: 0 }) }, 201);
}

async function isItemPubliclyAuthorized(db: D1Database, ownerHash: string, item: ProjectItemRow): Promise<boolean> {
  if (item.owner_hash !== ownerHash) return false;
  if (item.source_type === 'WRITING') {
    const cr = await db
      .prepare('SELECT id, owner_hash, status FROM creations WHERE id = ? AND owner_hash = ?')
      .bind(item.source_id, ownerHash)
      .first<{ id: string; owner_hash: string; status: string }>();
    return !!(cr && cr.status === 'saved');
  }
  if (item.source_type === 'JOURNAL') {
    // `journals` table has no public/visibility column, so journal entries are private by default.
    return false;
  }
  return true;
}

async function filterVisitorSafeItems(db: D1Database, items: ProjectItemRow[]): Promise<ProjectItemRow[]> {
  const safe: ProjectItemRow[] = [];
  for (const item of items) {
    if (await isItemPubliclyAuthorized(db, item.owner_hash, item)) {
      safe.push(item);
    }
  }
  return safe;
}

async function getExhibitionProjectRoute(request: Request, db: D1Database, projectId: string): Promise<Response> {
  if (!CORE_ID_RE.test(projectId)) return fail(400, 'invalid_id');
  const project = await db.prepare('SELECT * FROM exhibition_projects WHERE id = ?').bind(projectId).first<ProjectRow>();
  if (!project) return fail(404, 'not_found');

  const callerHash = await optionalOwnerHash(request);
  const isOwner = callerHash !== null && callerHash === project.owner_hash;
  if (!isOwner) {
    const allowed = await canVisitorReadProject(request, db, project);
    if (!allowed) return fail(404, 'not_found');
  }

  const colRes = await db
    .prepare('SELECT * FROM exhibition_project_collections WHERE exhibition_id = ? ORDER BY sort_order ASC, created_at ASC')
    .bind(projectId)
    .all<ProjectCollectionRow>();
  const itemRes = await db
    .prepare('SELECT * FROM exhibition_project_items WHERE exhibition_id = ? ORDER BY sort_order ASC, created_at ASC')
    .bind(projectId)
    .all<ProjectItemRow>();
  const collections = colRes.results ?? [];
  const rawItems = itemRes.results ?? [];
  const items = isOwner ? rawItems : await filterVisitorSafeItems(db, rawItems);

  return jsonResponse({
    ok: true,
    exhibition: projectJson(project, { collectionCount: collections.length, itemCount: items.length }),
    collections: collections.map(projectCollectionJson),
    items: items.map(projectItemJson),
    isOwner
  });
}

async function updateExhibitionProjectRoute(request: Request, db: D1Database, ownerHash: string, projectId: string): Promise<Response> {
  if (!CORE_ID_RE.test(projectId)) return fail(400, 'invalid_id');
  const existing = await db.prepare('SELECT * FROM exhibition_projects WHERE id = ?').bind(projectId).first<ProjectRow>();
  if (!existing) return fail(404, 'not_found');
  if (existing.owner_hash !== ownerHash) return fail(403, 'forbidden');

  let body: Record<string, unknown>;
  try {
    body = (await request.json()) as Record<string, unknown>;
  } catch {
    return fail(400, 'invalid_json');
  }

  const title = body.title !== undefined ? cleanCoreText(body.title, 60) : existing.title;
  if (!title) return fail(400, 'invalid_title');
  const subtitle = body.subtitle !== undefined ? cleanCoreText(body.subtitle, 100) : existing.subtitle;
  const description = body.description !== undefined ? cleanCoreText(body.description, 600) : existing.description;
  const coverImage = body.coverImage !== undefined ? cleanCoverUrl(body.coverImage) : existing.cover_image;
  const theme = body.theme !== undefined ? cleanCoreText(body.theme, 40) : existing.theme;

  let privacyScope = existing.privacy_scope;
  if (body.privacyScope !== undefined) {
    if (typeof body.privacyScope !== 'string' || !CORE_PRIVACY_SCOPES.has(body.privacyScope)) {
      return fail(400, 'invalid_privacy_scope');
    }
    privacyScope = body.privacyScope;
  }

  let publicationState = existing.publication_state;
  if (body.publicationState !== undefined) {
    if (typeof body.publicationState !== 'string' || !CORE_PUB_STATES.has(body.publicationState)) {
      return fail(400, 'invalid_publication_state');
    }
    publicationState = body.publicationState;
  }

  const upgradingToPublic =
    privacyScope === 'PUBLIC' && (existing.privacy_scope !== 'PUBLIC' || (publicationState === 'PUBLISHED' && existing.publication_state !== 'PUBLISHED'));
  if (upgradingToPublic) {
    const attached = await db
      .prepare('SELECT * FROM exhibition_project_items WHERE exhibition_id = ?')
      .bind(projectId)
      .all<ProjectItemRow>();
    for (const item of attached.results ?? []) {
      if (!(await isItemPubliclyAuthorized(db, ownerHash, item))) {
        return fail(403, 'private_source_cannot_be_public');
      }
    }
  }

  const now = new Date().toISOString();
  await db
    .prepare(
      `UPDATE exhibition_projects
         SET title = ?, subtitle = ?, description = ?, cover_image = ?, theme = ?, privacy_scope = ?, publication_state = ?, updated_at = ?
       WHERE id = ? AND owner_hash = ?`
    )
    .bind(title, subtitle, description, coverImage, theme, privacyScope, publicationState, now, projectId, ownerHash)
    .run();

  return jsonResponse({
    ok: true,
    exhibition: projectJson({
      ...existing,
      title,
      subtitle,
      description,
      cover_image: coverImage,
      theme,
      privacy_scope: privacyScope,
      publication_state: publicationState,
      updated_at: now
    })
  });
}

async function deleteExhibitionProjectRoute(db: D1Database, ownerHash: string, projectId: string): Promise<Response> {
  if (!CORE_ID_RE.test(projectId)) return fail(400, 'invalid_id');
  const existing = await db
    .prepare('SELECT id, owner_hash FROM exhibition_projects WHERE id = ?')
    .bind(projectId)
    .first<{ id: string; owner_hash: string }>();
  if (!existing) return fail(404, 'not_found');
  if (existing.owner_hash !== ownerHash) return fail(403, 'forbidden');

  // Remove project + its collections + its item links ONLY. Source creations/books/journals are untouched.
  await db.prepare('DELETE FROM exhibition_project_items WHERE exhibition_id = ? AND owner_hash = ?').bind(projectId, ownerHash).run();
  await db.prepare('DELETE FROM exhibition_project_collections WHERE exhibition_id = ? AND owner_hash = ?').bind(projectId, ownerHash).run();
  await db.prepare('DELETE FROM exhibition_projects WHERE id = ? AND owner_hash = ?').bind(projectId, ownerHash).run();
  return jsonResponse({ ok: true, deleted: projectId });
}

async function listProjectCollectionsRoute(request: Request, db: D1Database, projectId: string): Promise<Response> {
  if (!CORE_ID_RE.test(projectId)) return fail(400, 'invalid_id');
  const project = await db.prepare('SELECT * FROM exhibition_projects WHERE id = ?').bind(projectId).first<ProjectRow>();
  if (!project) return fail(404, 'not_found');
  const callerHash = await optionalOwnerHash(request);
  const isOwner = callerHash !== null && callerHash === project.owner_hash;
  if (!isOwner && !(await canVisitorReadProject(request, db, project))) return fail(404, 'not_found');

  const { results } = await db
    .prepare('SELECT * FROM exhibition_project_collections WHERE exhibition_id = ? ORDER BY sort_order ASC, created_at ASC')
    .bind(projectId)
    .all<ProjectCollectionRow>();
  return jsonResponse({ ok: true, collections: (results ?? []).map(projectCollectionJson) });
}

async function createProjectCollectionRoute(request: Request, db: D1Database, ownerHash: string, projectId: string): Promise<Response> {
  if (!CORE_ID_RE.test(projectId)) return fail(400, 'invalid_id');
  const project = await db
    .prepare('SELECT id, owner_hash FROM exhibition_projects WHERE id = ?')
    .bind(projectId)
    .first<{ id: string; owner_hash: string }>();
  if (!project) return fail(404, 'not_found');
  if (project.owner_hash !== ownerHash) return fail(403, 'forbidden');

  let body: Record<string, unknown>;
  try {
    body = (await request.json()) as Record<string, unknown>;
  } catch {
    return fail(400, 'invalid_json');
  }
  const name = cleanCoreText(body.name, 32);
  const description = cleanCoreText(body.description, 120);
  if (!name) return fail(400, 'invalid_name');

  const countRow = await db
    .prepare('SELECT COUNT(*) AS cnt FROM exhibition_project_collections WHERE exhibition_id = ?')
    .bind(projectId)
    .first<{ cnt: number }>();
  if (Number(countRow?.cnt ?? 0) >= MAX_COLLECTIONS_PER_PROJECT) return fail(409, 'collection_limit_reached');

  const dup = await db
    .prepare('SELECT id FROM exhibition_project_collections WHERE exhibition_id = ? AND LOWER(name) = LOWER(?)')
    .bind(projectId, name)
    .first<{ id: string }>();
  if (dup) return fail(409, 'duplicate_name');

  const id = typeof body.id === 'string' && CORE_ID_RE.test(body.id) ? body.id : genCoreId('pcol');
  const sortOrder = typeof body.sortOrder === 'number' && Number.isFinite(body.sortOrder)
    ? Math.max(0, Math.min(999, Math.trunc(body.sortOrder)))
    : Number(countRow?.cnt ?? 0);
  const now = new Date().toISOString();

  await db
    .prepare(
      'INSERT INTO exhibition_project_collections (id, exhibition_id, owner_hash, name, description, sort_order, created_at, updated_at) VALUES (?, ?, ?, ?, ?, ?, ?, ?)'
    )
    .bind(id, projectId, ownerHash, name, description, sortOrder, now, now)
    .run();

  return jsonResponse(
    {
      ok: true,
      collection: projectCollectionJson({
        id,
        exhibition_id: projectId,
        owner_hash: ownerHash,
        name,
        description,
        sort_order: sortOrder,
        created_at: now,
        updated_at: now
      })
    },
    201
  );
}

async function reorderProjectCollectionsRoute(request: Request, db: D1Database, ownerHash: string, projectId: string): Promise<Response> {
  if (!CORE_ID_RE.test(projectId)) return fail(400, 'invalid_id');
  const project = await db
    .prepare('SELECT id, owner_hash FROM exhibition_projects WHERE id = ?')
    .bind(projectId)
    .first<{ id: string; owner_hash: string }>();
  if (!project) return fail(404, 'not_found');
  if (project.owner_hash !== ownerHash) return fail(403, 'forbidden');

  let body: Record<string, unknown>;
  try {
    body = (await request.json()) as Record<string, unknown>;
  } catch {
    return fail(400, 'invalid_json');
  }
  if (!Array.isArray(body.ids)) return fail(400, 'invalid_ids');
  const ids = body.ids.filter((x): x is string => typeof x === 'string' && CORE_ID_RE.test(x));
  const now = new Date().toISOString();
  for (let idx = 0; idx < ids.length; idx++) {
    await db
      .prepare('UPDATE exhibition_project_collections SET sort_order = ?, updated_at = ? WHERE id = ? AND exhibition_id = ? AND owner_hash = ?')
      .bind(idx, now, ids[idx], projectId, ownerHash)
      .run();
  }
  return jsonResponse({ ok: true, ordered: ids });
}

async function updateProjectCollectionRoute(
  request: Request,
  db: D1Database,
  ownerHash: string,
  projectId: string,
  colId: string
): Promise<Response> {
  if (!CORE_ID_RE.test(projectId) || !CORE_ID_RE.test(colId)) return fail(400, 'invalid_id');
  const existing = await db
    .prepare('SELECT * FROM exhibition_project_collections WHERE id = ? AND exhibition_id = ?')
    .bind(colId, projectId)
    .first<ProjectCollectionRow>();
  if (!existing) return fail(404, 'not_found');
  if (existing.owner_hash !== ownerHash) return fail(403, 'forbidden');

  let body: Record<string, unknown>;
  try {
    body = (await request.json()) as Record<string, unknown>;
  } catch {
    return fail(400, 'invalid_json');
  }
  const name = body.name !== undefined ? cleanCoreText(body.name, 32) : existing.name;
  const description = body.description !== undefined ? cleanCoreText(body.description, 120) : existing.description;
  const sortOrder =
    typeof body.sortOrder === 'number' && Number.isFinite(body.sortOrder)
      ? Math.max(0, Math.min(999, Math.trunc(body.sortOrder)))
      : existing.sort_order;
  if (!name) return fail(400, 'invalid_name');

  const dup = await db
    .prepare('SELECT id FROM exhibition_project_collections WHERE exhibition_id = ? AND LOWER(name) = LOWER(?) AND id != ?')
    .bind(projectId, name, colId)
    .first<{ id: string }>();
  if (dup) return fail(409, 'duplicate_name');

  const now = new Date().toISOString();
  await db
    .prepare('UPDATE exhibition_project_collections SET name = ?, description = ?, sort_order = ?, updated_at = ? WHERE id = ? AND exhibition_id = ? AND owner_hash = ?')
    .bind(name, description, sortOrder, now, colId, projectId, ownerHash)
    .run();
  return jsonResponse({
    ok: true,
    collection: projectCollectionJson({ ...existing, name, description, sort_order: sortOrder, updated_at: now })
  });
}

async function deleteProjectCollectionRoute(db: D1Database, ownerHash: string, projectId: string, colId: string): Promise<Response> {
  if (!CORE_ID_RE.test(projectId) || !CORE_ID_RE.test(colId)) return fail(400, 'invalid_id');
  const existing = await db
    .prepare('SELECT id, owner_hash FROM exhibition_project_collections WHERE id = ? AND exhibition_id = ?')
    .bind(colId, projectId)
    .first<{ id: string; owner_hash: string }>();
  if (!existing) return fail(404, 'not_found');
  if (existing.owner_hash !== ownerHash) return fail(403, 'forbidden');

  const now = new Date().toISOString();
  // Detach items from the deleted collection; never delete items or source content.
  await db
    .prepare('UPDATE exhibition_project_items SET collection_id = NULL, updated_at = ? WHERE collection_id = ? AND exhibition_id = ? AND owner_hash = ?')
    .bind(now, colId, projectId, ownerHash)
    .run();
  await db
    .prepare('DELETE FROM exhibition_project_collections WHERE id = ? AND exhibition_id = ? AND owner_hash = ?')
    .bind(colId, projectId, ownerHash)
    .run();
  return jsonResponse({ ok: true, deleted: colId, detached: true });
}

async function listProjectItemsRoute(request: Request, db: D1Database, projectId: string): Promise<Response> {
  if (!CORE_ID_RE.test(projectId)) return fail(400, 'invalid_id');
  const project = await db.prepare('SELECT * FROM exhibition_projects WHERE id = ?').bind(projectId).first<ProjectRow>();
  if (!project) return fail(404, 'not_found');
  const callerHash = await optionalOwnerHash(request);
  const isOwner = callerHash !== null && callerHash === project.owner_hash;
  if (!isOwner && !(await canVisitorReadProject(request, db, project))) return fail(404, 'not_found');

  const { results } = await db
    .prepare('SELECT * FROM exhibition_project_items WHERE exhibition_id = ? ORDER BY sort_order ASC, created_at ASC')
    .bind(projectId)
    .all<ProjectItemRow>();
  const rawItems = results ?? [];
  const items = isOwner ? rawItems : await filterVisitorSafeItems(db, rawItems);
  return jsonResponse({ ok: true, items: items.map(projectItemJson) });
}

async function createProjectItemRoute(request: Request, db: D1Database, ownerHash: string, projectId: string): Promise<Response> {
  if (!CORE_ID_RE.test(projectId)) return fail(400, 'invalid_id');
  const project = await db.prepare('SELECT * FROM exhibition_projects WHERE id = ?').bind(projectId).first<ProjectRow>();
  if (!project) return fail(404, 'not_found');
  if (project.owner_hash !== ownerHash) return fail(403, 'forbidden');

  let body: Record<string, unknown>;
  try {
    body = (await request.json()) as Record<string, unknown>;
  } catch {
    return fail(400, 'invalid_json');
  }

  const sourceType = typeof body.sourceType === 'string' && CORE_SOURCE_TYPES.has(body.sourceType) ? body.sourceType : null;
  if (!sourceType) return fail(400, 'invalid_source_type');

  const sourceId = typeof body.sourceId === 'string' ? body.sourceId.trim().slice(0, 120) : '';
  if (!sourceId || !/^[a-zA-Z0-9_.:-]+$/.test(sourceId)) return fail(400, 'invalid_source_id');

  let sourceLabel = cleanCoreText(body.sourceLabel, 80);

  // Server-side source ownership and privacy invariants (never trust client body.sourcePrivacy)
  if (sourceType === 'WRITING') {
    const cr = await db
      .prepare('SELECT id, owner_hash, title, status FROM creations WHERE id = ?')
      .bind(sourceId)
      .first<{ id: string; owner_hash: string; title: string; status: string }>();
    if (!cr) return fail(404, 'source_not_found');
    if (cr.owner_hash !== ownerHash) return fail(403, 'forbidden');
    if (project.privacy_scope === 'PUBLIC' && cr.status !== 'saved') {
      return fail(403, 'private_source_cannot_be_public');
    }
    if (!sourceLabel) sourceLabel = cr.title;
  } else if (sourceType === 'JOURNAL') {
    // `journals` table has no public/visibility column, so entries are private by default.
    if (project.privacy_scope === 'PUBLIC') {
      return fail(403, 'private_source_cannot_be_public');
    }
    const jRow = await db
      .prepare('SELECT owner_hash FROM journals WHERE owner_hash = ?')
      .bind(ownerHash)
      .first<{ owner_hash: string }>();
    if (!jRow) return fail(404, 'source_not_found');
  }

  let collectionId: string | null = null;
  if (typeof body.collectionId === 'string' && body.collectionId.trim() !== '') {
    const cid = body.collectionId.trim();
    if (!CORE_ID_RE.test(cid)) return fail(400, 'invalid_collection_id');
    const col = await db
      .prepare('SELECT id, owner_hash, exhibition_id FROM exhibition_project_collections WHERE id = ?')
      .bind(cid)
      .first<{ id: string; owner_hash: string; exhibition_id: string }>();
    if (!col) return fail(404, 'collection_not_found');
    if (col.owner_hash !== ownerHash || col.exhibition_id !== projectId) return fail(403, 'forbidden');
    collectionId = cid;
  }

  const countRow = await db
    .prepare('SELECT COUNT(*) AS cnt FROM exhibition_project_items WHERE exhibition_id = ?')
    .bind(projectId)
    .first<{ cnt: number }>();
  if (Number(countRow?.cnt ?? 0) >= MAX_ITEMS_PER_PROJECT) return fail(409, 'item_limit_reached');

  const dup = await db
    .prepare('SELECT id FROM exhibition_project_items WHERE exhibition_id = ? AND source_type = ? AND source_id = ?')
    .bind(projectId, sourceType, sourceId)
    .first<{ id: string }>();
  if (dup) return fail(409, 'duplicate_item');

  const id = typeof body.id === 'string' && CORE_ID_RE.test(body.id) ? body.id : genCoreId('pit');
  const sortOrder = typeof body.sortOrder === 'number' && Number.isFinite(body.sortOrder)
    ? Math.max(0, Math.min(999, Math.trunc(body.sortOrder)))
    : Number(countRow?.cnt ?? 0);
  const now = new Date().toISOString();

  await db
    .prepare(
      `INSERT INTO exhibition_project_items
        (id, exhibition_id, collection_id, owner_hash, source_type, source_id, source_label, sort_order, created_at, updated_at)
       VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`
    )
    .bind(id, projectId, collectionId, ownerHash, sourceType, sourceId, sourceLabel, sortOrder, now, now)
    .run();

  return jsonResponse(
    {
      ok: true,
      item: projectItemJson({
        id,
        exhibition_id: projectId,
        collection_id: collectionId,
        owner_hash: ownerHash,
        source_type: sourceType,
        source_id: sourceId,
        source_label: sourceLabel,
        sort_order: sortOrder,
        created_at: now,
        updated_at: now
      })
    },
    201
  );
}

async function updateProjectItemRoute(
  request: Request,
  db: D1Database,
  ownerHash: string,
  projectId: string,
  itemId: string
): Promise<Response> {
  if (!CORE_ID_RE.test(projectId) || !CORE_ID_RE.test(itemId)) return fail(400, 'invalid_id');
  const existing = await db
    .prepare('SELECT * FROM exhibition_project_items WHERE id = ? AND exhibition_id = ?')
    .bind(itemId, projectId)
    .first<ProjectItemRow>();
  if (!existing) return fail(404, 'not_found');
  if (existing.owner_hash !== ownerHash) return fail(403, 'forbidden');

  let body: Record<string, unknown>;
  try {
    body = (await request.json()) as Record<string, unknown>;
  } catch {
    return fail(400, 'invalid_json');
  }

  let collectionId = existing.collection_id;
  if (body.collectionId === null || body.collectionId === '') {
    collectionId = null;
  } else if (typeof body.collectionId === 'string') {
    const cid = body.collectionId.trim();
    if (!CORE_ID_RE.test(cid)) return fail(400, 'invalid_collection_id');
    const col = await db
      .prepare('SELECT id, owner_hash, exhibition_id FROM exhibition_project_collections WHERE id = ?')
      .bind(cid)
      .first<{ id: string; owner_hash: string; exhibition_id: string }>();
    if (!col) return fail(404, 'collection_not_found');
    if (col.owner_hash !== ownerHash || col.exhibition_id !== projectId) return fail(403, 'forbidden');
    collectionId = cid;
  }

  const sortOrder =
    typeof body.sortOrder === 'number' && Number.isFinite(body.sortOrder)
      ? Math.max(0, Math.min(999, Math.trunc(body.sortOrder)))
      : existing.sort_order;
  const now = new Date().toISOString();

  await db
    .prepare('UPDATE exhibition_project_items SET collection_id = ?, sort_order = ?, updated_at = ? WHERE id = ? AND exhibition_id = ? AND owner_hash = ?')
    .bind(collectionId, sortOrder, now, itemId, projectId, ownerHash)
    .run();

  return jsonResponse({
    ok: true,
    item: projectItemJson({ ...existing, collection_id: collectionId, sort_order: sortOrder, updated_at: now })
  });
}

async function deleteProjectItemRoute(db: D1Database, ownerHash: string, projectId: string, itemId: string): Promise<Response> {
  if (!CORE_ID_RE.test(projectId) || !CORE_ID_RE.test(itemId)) return fail(400, 'invalid_id');
  const existing = await db
    .prepare('SELECT id, owner_hash FROM exhibition_project_items WHERE id = ? AND exhibition_id = ?')
    .bind(itemId, projectId)
    .first<{ id: string; owner_hash: string }>();
  if (!existing) return fail(404, 'not_found');
  if (existing.owner_hash !== ownerHash) return fail(403, 'forbidden');

  await db
    .prepare('DELETE FROM exhibition_project_items WHERE id = ? AND exhibition_id = ? AND owner_hash = ?')
    .bind(itemId, projectId, ownerHash)
    .run();
  return jsonResponse({ ok: true, deleted: itemId, sourcePreserved: true });
}

/* ------------------------------------------------------------------ */
/* 3D Exhibition Builder Layout routes (Phase 2)                       */
/* ------------------------------------------------------------------ */

const BUILDER_DISPLAY_KINDS = new Set(['bookshelf', 'frame', 'writing_frame', 'lectern', 'display_table']);
const MAX_PLACEMENTS_PER_PROJECT = 80;

interface BuilderLayoutRow {
  id: string;
  exhibition_id: string;
  item_id: string;
  owner_hash: string;
  display_kind: string;
  pos_x: number;
  pos_y: number;
  pos_z: number;
  rot_y: number;
  scale: number;
  sort_order: number;
  created_at: string;
  updated_at: string;
}

function clampFinite(raw: unknown, fallback: number, min: number, max: number): number {
  if (typeof raw !== 'number' || !Number.isFinite(raw)) return fallback;
  return Number(Math.max(min, Math.min(max, raw)).toFixed(4));
}

function layoutJson(row: BuilderLayoutRow, item?: ProjectItemRow | null): Record<string, unknown> {
  const out: Record<string, unknown> = {
    id: row.id,
    exhibitionId: row.exhibition_id,
    itemId: row.item_id,
    displayKind: row.display_kind,
    posX: row.pos_x,
    posY: row.pos_y,
    posZ: row.pos_z,
    rotY: row.rot_y,
    scale: row.scale,
    sortOrder: row.sort_order,
    createdAt: row.created_at,
    updatedAt: row.updated_at
  };
  if (item) {
    out.sourceType = item.source_type;
    out.sourceId = item.source_id;
    out.sourceLabel = item.source_label;
  }
  return out;
}

async function getProjectLayoutRoute(request: Request, db: D1Database, projectId: string): Promise<Response> {
  if (!CORE_ID_RE.test(projectId)) return fail(400, 'invalid_id');
  const project = await db.prepare('SELECT * FROM exhibition_projects WHERE id = ?').bind(projectId).first<ProjectRow>();
  if (!project) return fail(404, 'not_found');

  const callerHash = await optionalOwnerHash(request);
  const isOwner = callerHash !== null && callerHash === project.owner_hash;
  if (!isOwner && !(await canVisitorReadProject(request, db, project))) {
    return fail(404, 'not_found');
  }

  const layoutRes = await db
    .prepare('SELECT * FROM exhibition_builder_layouts WHERE exhibition_id = ? ORDER BY sort_order ASC, created_at ASC')
    .bind(projectId)
    .all<BuilderLayoutRow>();
  const itemRes = await db
    .prepare('SELECT * FROM exhibition_project_items WHERE exhibition_id = ?')
    .bind(projectId)
    .all<ProjectItemRow>();
  const itemMap = new Map<string, ProjectItemRow>();
  for (const it of itemRes.results ?? []) itemMap.set(it.id, it);

  const placements: Record<string, unknown>[] = [];
  for (const row of layoutRes.results ?? []) {
    const item = itemMap.get(row.item_id) ?? null;
    if (!isOwner) {
      if (!item) continue;
      if (!(await isItemPubliclyAuthorized(db, project.owner_hash, item))) continue;
    }
    placements.push(layoutJson(row, item));
  }

  return jsonResponse({ ok: true, exhibitionId: projectId, isOwner, placements });
}

async function putProjectLayoutRoute(request: Request, db: D1Database, ownerHash: string, projectId: string): Promise<Response> {
  if (!CORE_ID_RE.test(projectId)) return fail(400, 'invalid_id');
  const project = await db
    .prepare('SELECT id, owner_hash FROM exhibition_projects WHERE id = ?')
    .bind(projectId)
    .first<{ id: string; owner_hash: string }>();
  if (!project) return fail(404, 'not_found');
  if (project.owner_hash !== ownerHash) return fail(403, 'forbidden');

  let body: Record<string, unknown>;
  try {
    body = (await request.json()) as Record<string, unknown>;
  } catch {
    return fail(400, 'invalid_json');
  }
  if (!Array.isArray(body.placements)) return fail(400, 'invalid_placements');
  if (body.placements.length > MAX_PLACEMENTS_PER_PROJECT) return fail(400, 'placement_limit_exceeded');

  const itemRes = await db
    .prepare('SELECT id, owner_hash FROM exhibition_project_items WHERE exhibition_id = ?')
    .bind(projectId)
    .all<{ id: string; owner_hash: string }>();
  const validItems = new Set<string>();
  for (const r of itemRes.results ?? []) {
    if (r.owner_hash === ownerHash) validItems.add(r.id);
  }

  const now = new Date().toISOString();
  const seenIds = new Set<string>();
  const cleaned: BuilderLayoutRow[] = [];

  for (let i = 0; i < body.placements.length; i++) {
    const raw = body.placements[i] as Record<string, unknown> | null;
    if (!raw || typeof raw !== 'object') return fail(400, 'invalid_placement');
    const itemId = typeof raw.itemId === 'string' ? raw.itemId.trim() : '';
    if (!itemId || !validItems.has(itemId)) return fail(403, 'invalid_or_forbidden_item');
    const displayKind = typeof raw.displayKind === 'string' && BUILDER_DISPLAY_KINDS.has(raw.displayKind) ? raw.displayKind : 'frame';
    let id = typeof raw.id === 'string' && CORE_ID_RE.test(raw.id) ? raw.id : genCoreId('plc');
    if (seenIds.has(id)) id = genCoreId('plc');
    seenIds.add(id);

    cleaned.push({
      id,
      exhibition_id: projectId,
      item_id: itemId,
      owner_hash: ownerHash,
      display_kind: displayKind,
      pos_x: clampFinite(raw.posX, 0, -12, 12),
      pos_y: clampFinite(raw.posY, 0, 0, 5),
      pos_z: clampFinite(raw.posZ, 0, -12, 12),
      rot_y: clampFinite(raw.rotY, 0, -Math.PI * 2, Math.PI * 2),
      scale: clampFinite(raw.scale, 1, 0.5, 2.0),
      sort_order: i,
      created_at: now,
      updated_at: now
    });
  }

  // Replace only layout placements for this exhibition. Source items/creations/journals are untouched.
  await db
    .prepare('DELETE FROM exhibition_builder_layouts WHERE exhibition_id = ? AND owner_hash = ?')
    .bind(projectId, ownerHash)
    .run();
  for (const row of cleaned) {
    await db
      .prepare(
        `INSERT INTO exhibition_builder_layouts
          (id, exhibition_id, item_id, owner_hash, display_kind, pos_x, pos_y, pos_z, rot_y, scale, sort_order, created_at, updated_at)
         VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`
      )
      .bind(
        row.id,
        row.exhibition_id,
        row.item_id,
        row.owner_hash,
        row.display_kind,
        row.pos_x,
        row.pos_y,
        row.pos_z,
        row.rot_y,
        row.scale,
        row.sort_order,
        row.created_at,
        row.updated_at
      )
      .run();
  }

  return jsonResponse({ ok: true, exhibitionId: projectId, placements: cleaned.map((r) => layoutJson(r)) });
}

async function deleteProjectPlacementRoute(
  db: D1Database,
  ownerHash: string,
  projectId: string,
  placementId: string
): Promise<Response> {
  if (!CORE_ID_RE.test(projectId) || !CORE_ID_RE.test(placementId)) return fail(400, 'invalid_id');
  const existing = await db
    .prepare('SELECT id, owner_hash FROM exhibition_builder_layouts WHERE id = ? AND exhibition_id = ?')
    .bind(placementId, projectId)
    .first<{ id: string; owner_hash: string }>();
  if (!existing) return fail(404, 'not_found');
  if (existing.owner_hash !== ownerHash) return fail(403, 'forbidden');

  await db
    .prepare('DELETE FROM exhibition_builder_layouts WHERE id = ? AND exhibition_id = ? AND owner_hash = ?')
    .bind(placementId, projectId, ownerHash)
    .run();
  return jsonResponse({ ok: true, deleted: placementId, sourcePreserved: true });
}

const worker = {
  async fetch(request: Request, env: Env): Promise<Response> {
    const url = new URL(request.url);
    const isApi = url.pathname === '/api' || url.pathname.startsWith('/api/');

    if (!isApi) {
      if (env.ASSETS && typeof env.ASSETS.fetch === 'function') {
        return env.ASSETS.fetch(request);
      }
      return new Response('Not Found', { status: 404, headers: { 'content-type': 'text/plain; charset=utf-8' } });
    }

    try {
      return await handleApi(request, env, url);
    } catch {
      return fail(500, 'internal_error');
    }
  }
};

export default worker;
