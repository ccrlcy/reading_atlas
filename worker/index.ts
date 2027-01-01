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
export const OWNER_TOKEN_MIN = 16;
export const OWNER_TOKEN_MAX = 256;
export const SHARE_SLUG_LENGTH = 8;
const MAX_PLACEMENTS = 64;

const SPACE_ID_RE = /^[a-zA-Z0-9_-]{1,48}$/;
const SHARE_SLUG_RE = /^[A-Za-z0-9]{8}$/;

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
    }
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

  /* /api/journal */
  if (segments.length === 2 && segments[0] === 'api' && segments[1] === 'journal') {
    if (method === 'GET') return getJournal(db, owner);
    if (method === 'PUT') return putJournal(request, db, owner);
    return fail(405, 'method_not_allowed');
  }

  return fail(404, 'not_found');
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
