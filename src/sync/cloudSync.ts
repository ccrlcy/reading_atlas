/**
 * Reading Atlas — Cloudflare Workers + D1 cloud sync & shareable room links (PR #12).
 *
 * Zero-friction anonymous cloud backup:
 *   - A random owner token is generated once (`crypto.randomUUID()`) and kept in
 *     `localStorage['reading_atlas_owner_v1']`. It is sent as `X-Owner-Token`; the
 *     worker stores only its SHA-256 digest.
 *   - Every call degrades silently to `localStorage` when offline or when D1 is not
 *     bound yet (`GET /api/health` → `{ ok: true, db: 'unconfigured' }`). No function
 *     in this module throws and none logs to the console.
 *
 * The local storage keys `reading_atlas_spaces_v1` / `reading_atlas_journal_v1` are
 * never touched here — callers pass the data in and apply pulled results themselves.
 */
import type { JournalData } from '../game/journal';
import { normalizeJournal } from '../game/journal';
import {
  getRoomBounds,
  isValidSpaceType,
  isValidThemeId,
  isValidVisibility,
  sanitizeSpaceDescription,
  sanitizeSpaceName,
  type LibrarySpace,
  type SpaceLayout,
  type SpaceThemeId,
  type SpaceType,
  type SpaceVisibility
} from '../library/LibrarySpace';
import { sanitizeSpaceLayout } from '../library/FurniturePlacement';
import { normalizeCreations, normalizeSources, normalizeVersions, type Creation } from '../creator/types';
import {
  EXHIBITION_AUTHOR_LABEL,
  normalizeExhibition,
  type Exhibition,
  type ExhibitionDisplayItem
} from '../exhibition/types';

export const OWNER_TOKEN_KEY = 'reading_atlas_owner_v1';

export type CloudDbState = 'unknown' | 'd1' | 'unconfigured';

export interface CloudHealth {
  ok: boolean;
  db: CloudDbState;
}

export interface CloudSpaceBundle {
  space: LibrarySpace;
  layout: SpaceLayout | null;
}

export interface CloudShareResult {
  ok: boolean;
  shareSlug?: string;
  shareUrl?: string;
  reason?: string;
}

export interface SharedRoom {
  slug: string;
  /** Stable synthetic id used only for the read-only visit scene. */
  id: string;
  title: string;
  themeId: SpaceThemeId;
  spaceType: SpaceType;
  updatedAt: string;
  /** Sanitised room metadata (ownerId is synthetic — `shared_<slug>`). */
  space: LibrarySpace;
  /** Sanitised furniture layout ready for PersonalLibraryScene. */
  layout: SpaceLayout;
  /** `visibility = 'public'` exhibitions joined live with their creations (zero owner fields). */
  exhibitions: ExhibitionDisplayItem[];
}

const SHARE_SLUG_RE = /^[A-Za-z0-9]{8}$/;
const SPACE_ID_RE = /^[a-zA-Z0-9_-]{1,48}$/;

/* ------------------------------------------------------------------ */
/* Anonymous owner token                                               */
/* ------------------------------------------------------------------ */

let memoryOwnerToken: string | null = null;

function generateOwnerToken(): string {
  try {
    if (typeof crypto !== 'undefined' && typeof crypto.randomUUID === 'function') {
      return crypto.randomUUID();
    }
  } catch {
    /* randomUUID needs a secure context — fall through */
  }
  try {
    if (typeof crypto !== 'undefined' && typeof crypto.getRandomValues === 'function') {
      const bytes = new Uint8Array(16);
      crypto.getRandomValues(bytes);
      let out = '';
      for (let i = 0; i < bytes.length; i++) out += bytes[i].toString(16).padStart(2, '0');
      return out;
    }
  } catch {
    /* ignore */
  }
  let fallback = 'owner_';
  for (let i = 0; i < 32; i++) fallback += Math.floor(Math.random() * 16).toString(16);
  return fallback;
}

/** Returns the persisted anonymous owner token, creating it on first use. */
export function getOwnerToken(): string {
  if (memoryOwnerToken) return memoryOwnerToken;
  let stored: string | null = null;
  try {
    stored = window.localStorage.getItem(OWNER_TOKEN_KEY);
  } catch {
    stored = null;
  }
  if (stored && stored.length >= 16 && stored.length <= 256) {
    memoryOwnerToken = stored;
    return stored;
  }
  const token = generateOwnerToken();
  memoryOwnerToken = token;
  try {
    window.localStorage.setItem(OWNER_TOKEN_KEY, token);
  } catch {
    /* storage blocked — keep the in-memory token for this session */
  }
  return token;
}

/* ------------------------------------------------------------------ */
/* Cloud health (cached + subscribable for the MY LIBRARY status pill) */
/* ------------------------------------------------------------------ */

let cachedHealth: CloudHealth | null = null;
let healthInflight: Promise<CloudHealth> | null = null;
const statusListeners = new Set<(health: CloudHealth) => void>();

export function subscribeCloudStatus(listener: (health: CloudHealth) => void): () => void {
  statusListeners.add(listener);
  return () => statusListeners.delete(listener);
}

export function getCloudStatus(): CloudHealth {
  return cachedHealth ?? { ok: false, db: 'unknown' };
}

function emitStatus(health: CloudHealth): void {
  statusListeners.forEach((fn) => {
    try {
      fn(health);
    } catch {
      /* listener failure must never break sync */
    }
  });
}

function isOnline(): boolean {
  try {
    return typeof navigator === 'undefined' || navigator.onLine !== false;
  } catch {
    return true;
  }
}

/**
 * `GET /api/health`. Returns `{ ok: false, db: 'unconfigured' }` when the API is
 * absent, offline, non-JSON, or D1 is not bound yet — never throws.
 */
export async function checkCloudHealth(force = false): Promise<CloudHealth> {
  if (!force && cachedHealth) return cachedHealth;
  if (healthInflight) return healthInflight;

  healthInflight = (async (): Promise<CloudHealth> => {
    let result: CloudHealth = { ok: false, db: 'unconfigured' };
    if (isOnline()) {
      try {
        const res = await fetch('/api/health', {
          method: 'GET',
          headers: { accept: 'application/json' },
          cache: 'no-store'
        });
        const contentType = res.headers.get('content-type') ?? '';
        if (res.ok && contentType.includes('application/json')) {
          const data = (await res.json()) as { ok?: unknown; db?: unknown };
          if (data && data.ok === true && data.db === 'd1') {
            result = { ok: true, db: 'd1' };
          } else if (data && data.ok === true && data.db === 'unconfigured') {
            result = { ok: false, db: 'unconfigured' };
          }
        }
      } catch {
        /* offline / worker missing / blocked — silent local fallback */
      }
    }
    cachedHealth = result;
    healthInflight = null;
    emitStatus(result);
    return result;
  })();

  return healthInflight;
}

async function isCloudActive(): Promise<boolean> {
  const health = await checkCloudHealth();
  return health.ok && health.db === 'd1';
}

/* ------------------------------------------------------------------ */
/* Low-level JSON request helper (never throws)                        */
/* ------------------------------------------------------------------ */

interface ApiResult {
  ok: boolean;
  status: number;
  data: Record<string, unknown> | null;
  reason?: string;
}

function asRecord(value: unknown): Record<string, unknown> | null {
  if (!value || typeof value !== 'object' || Array.isArray(value)) return null;
  return value as Record<string, unknown>;
}

async function cloudRequest(
  path: string,
  init: { method: string; body?: string }
): Promise<ApiResult> {
  if (!isOnline()) return { ok: false, status: 0, data: null, reason: 'offline' };
  try {
    const headers: Record<string, string> = {
      accept: 'application/json',
      'X-Owner-Token': getOwnerToken()
    };
    if (init.body !== undefined) headers['content-type'] = 'application/json';
    const res = await fetch(`/api${path}`, {
      method: init.method,
      headers,
      body: init.body,
      cache: 'no-store'
    });
    let data: Record<string, unknown> | null = null;
    const contentType = res.headers.get('content-type') ?? '';
    if (contentType.includes('application/json')) {
      try {
        data = asRecord(await res.json());
      } catch {
        data = null;
      }
    }
    if (!res.ok) {
      const reason = typeof data?.reason === 'string' ? data.reason : `http_${res.status}`;
      return { ok: false, status: res.status, data, reason };
    }
    return { ok: true, status: res.status, data };
  } catch {
    return { ok: false, status: 0, data: null, reason: 'network_error' };
  }
}

/* ------------------------------------------------------------------ */
/* Payload normalisers                                                 */
/* ------------------------------------------------------------------ */

/** Strips local-only owner fields before upload (the server re-sanitises too). */
function toCloudSpace(space: LibrarySpace): Record<string, unknown> {
  return {
    id: space.id,
    type: space.type,
    name: space.name,
    description: space.description,
    themeId: space.themeId,
    visibility: space.visibility,
    createdAt: space.createdAt,
    updatedAt: space.updatedAt
  };
}

function toLibrarySpace(raw: unknown, fallbackId: string, ownerId: string): LibrarySpace | null {
  const r = asRecord(raw);
  if (!r) return null;
  const rawId = typeof r.id === 'string' && SPACE_ID_RE.test(r.id) ? r.id : fallbackId;
  const now = new Date().toISOString();
  const name = sanitizeSpaceName(r.name) || sanitizeSpaceName(r.title) || 'Untitled Library';
  const themeId: SpaceThemeId = isValidThemeId(r.themeId) ? r.themeId : 'classic-library';
  const type: SpaceType = isValidSpaceType(r.type) ? r.type : 'standalone';
  const visibility: SpaceVisibility = isValidVisibility(r.visibility) ? r.visibility : 'PRIVATE';
  return {
    id: rawId,
    ownerId,
    type,
    name,
    description: sanitizeSpaceDescription(r.description),
    themeId,
    visibility,
    createdAt: typeof r.createdAt === 'string' ? r.createdAt : now,
    updatedAt: typeof r.updatedAt === 'string' ? r.updatedAt : now
  };
}

function isBundleLike(value: unknown): value is CloudSpaceBundle {
  const r = asRecord(value);
  return !!r && 'space' in r && !!asRecord(r.space);
}

/* ------------------------------------------------------------------ */
/* Spaces: push / pull / share / delete                                */
/* ------------------------------------------------------------------ */

export interface CloudSyncSpacesResult {
  ok: boolean;
  synced: number;
  reason?: string;
}

/**
 * Pushes the given space bundles (space meta + furniture layout) to D1.
 * Accepts `{ space, layout }` bundles or bare `LibrarySpace` objects. When D1 is not
 * configured yet this returns `{ ok: false, synced: 0, reason: 'db_unconfigured' }`
 * without making any network request beyond the cached health check.
 */
export async function syncSpacesToCloud(
  spaces: Array<CloudSpaceBundle | LibrarySpace>
): Promise<CloudSyncSpacesResult> {
  if (!(await isCloudActive())) return { ok: false, synced: 0, reason: 'db_unconfigured' };
  let synced = 0;
  for (const item of spaces) {
    const bundle: CloudSpaceBundle | null = isBundleLike(item)
      ? item
      : asRecord(item) && typeof (item as LibrarySpace).id === 'string'
        ? { space: item as LibrarySpace, layout: null }
        : null;
    if (!bundle) continue;
    const space = bundle.space;
    if (!SPACE_ID_RE.test(space.id)) continue;
    const layout: SpaceLayout =
      bundle.layout ??
      {
        spaceId: space.id,
        version: 1,
        placements: [],
        updatedAt: space.updatedAt
      };
    const res = await cloudRequest(`/spaces/${encodeURIComponent(space.id)}`, {
      method: 'PUT',
      body: JSON.stringify({ space: toCloudSpace(space), layout })
    });
    if (res.ok) synced++;
  }
  return { ok: true, synced };
}

export interface CloudPullSpacesResult {
  ok: boolean;
  spaces: CloudSpaceBundle[];
  reason?: string;
}

/**
 * Pulls the owner's cloud spaces. The returned `space.ownerId` is a placeholder
 * (`'cloud'`) — callers re-own imported spaces with their local owner id.
 */
export async function pullSpacesFromCloud(): Promise<CloudPullSpacesResult> {
  if (!(await isCloudActive())) return { ok: false, spaces: [], reason: 'db_unconfigured' };
  const res = await cloudRequest('/spaces', { method: 'GET' });
  if (!res.ok) return { ok: false, spaces: [], reason: res.reason };
  const rows = Array.isArray(res.data?.spaces) ? (res.data?.spaces as unknown[]) : [];
  const spaces: CloudSpaceBundle[] = [];
  for (const rowRaw of rows) {
    const row = asRecord(rowRaw);
    if (!row || typeof row.id !== 'string' || !SPACE_ID_RE.test(row.id)) continue;
    const payload = asRecord(row.payload);
    const space = toLibrarySpace(payload?.space ?? row, row.id, 'cloud');
    if (!space) continue;
    space.id = row.id;
    const bounds = getRoomBounds(space.type);
    const layout = sanitizeSpaceLayout(payload?.layout, space.id, bounds);
    spaces.push({ space, layout });
  }
  return { ok: true, spaces };
}

/** Deletes one of the owner's spaces from D1 (used when the user deletes it locally). */
export async function deleteSpaceFromCloud(spaceId: string): Promise<{ ok: boolean; reason?: string }> {
  if (!(await isCloudActive())) return { ok: false, reason: 'db_unconfigured' };
  if (!SPACE_ID_RE.test(spaceId)) return { ok: false, reason: 'invalid_id' };
  const res = await cloudRequest(`/spaces/${encodeURIComponent(spaceId)}`, { method: 'DELETE' });
  return res.ok ? { ok: true } : { ok: false, reason: res.reason };
}

/** Absolute `/?room=<slug>` URL for the current origin. */
export function buildShareUrl(slug: string): string {
  let origin = '';
  try {
    origin = window.location.origin;
  } catch {
    origin = '';
  }
  return `${origin}/?room=${encodeURIComponent(slug)}`;
}

/**
 * Uploads the latest space + layout, then asks the worker to mint (or reuse) its
 * 8-char share slug. Returns `{ ok: false, reason: 'db_unconfigured' }` silently when
 * D1 is not bound so the UI can show the honest "not active yet" toast.
 */
export async function shareSpace(
  space: LibrarySpace,
  layout?: SpaceLayout | null
): Promise<CloudShareResult> {
  if (!isOnline()) return { ok: false, reason: 'offline' };
  if (!(await isCloudActive())) return { ok: false, reason: 'db_unconfigured' };
  if (!SPACE_ID_RE.test(space.id)) return { ok: false, reason: 'invalid_id' };

  const put = await cloudRequest(`/spaces/${encodeURIComponent(space.id)}`, {
    method: 'PUT',
    body: JSON.stringify({
      space: toCloudSpace(space),
      layout:
        layout ?? {
          spaceId: space.id,
          version: 1,
          placements: [],
          updatedAt: space.updatedAt
        }
    })
  });
  if (!put.ok) return { ok: false, reason: put.reason };

  const share = await cloudRequest(`/spaces/${encodeURIComponent(space.id)}/share`, { method: 'POST' });
  if (!share.ok) return { ok: false, reason: share.reason };
  const shareSlug = typeof share.data?.shareSlug === 'string' ? share.data.shareSlug : '';
  if (!SHARE_SLUG_RE.test(shareSlug)) return { ok: false, reason: 'invalid_response' };
  return { ok: true, shareSlug, shareUrl: buildShareUrl(shareSlug) };
}

/* ------------------------------------------------------------------ */
/* Public shared room (read-only visit)                                */
/* ------------------------------------------------------------------ */

function normalizeSharedExhibitions(raw: unknown): ExhibitionDisplayItem[] {
  if (!Array.isArray(raw)) return [];
  const out: ExhibitionDisplayItem[] = [];
  for (const itemRaw of raw) {
    const r = asRecord(itemRaw);
    if (!r) continue;
    const ex = normalizeExhibition({
      id: r.id,
      spaceId: r.spaceId,
      creationId: r.creationId,
      exhibitionType: r.exhibitionType,
      displayKind: r.displayKind,
      collectionTag: r.collectionTag,
      collectionTitle: r.collectionTitle,
      collectionDescription: r.collectionDescription,
      privacy: r.privacy ?? r.privacyScope,
      offset: r.offset,
      slotKey: r.slotKey,
      position: r.position,
      sortOrder: r.sortOrder,
      visibility: r.visibility,
      createdAt: r.createdAt,
      updatedAt: r.updatedAt
    });
    if (!ex) continue;
    /* Defense in depth: a shared link never surfaces a private exhibition. */
    if (ex.privacy === 'private' || ex.visibility !== 'public') continue;
    const c = asRecord(r.creation);
    let creation: Creation | null = null;
    let authorLabel = EXHIBITION_AUTHOR_LABEL;
    if (c && typeof c.id === 'string') {
      const now = new Date().toISOString();
      const createdAt = typeof c.createdAt === 'string' ? c.createdAt : now;
      const updatedAt = typeof c.updatedAt === 'string' ? c.updatedAt : createdAt;
      const normalized = normalizeCreations({
        creations: [
          {
            id: c.id,
            kind: c.kind,
            title: c.title,
            body: c.body,
            status: c.status,
            currentVersion: c.currentVersion,
            createdAt,
            updatedAt,
            sources: normalizeSources(c.sources, createdAt),
            versions: [],
            cloudVersion: c.currentVersion,
            cloudSyncedAt: now
          }
        ]
      });
      creation = normalized[0] ?? null;
      if (typeof c.authorLabel === 'string' && c.authorLabel.trim()) authorLabel = c.authorLabel.trim();
    }
    out.push({ exhibition: ex, creation, authorLabel, source: 'cloud' });
  }
  return out;
}

function normalizeSharedRoom(slug: string, raw: unknown, rawExhibitions?: unknown): SharedRoom | null {
  const r = asRecord(raw);
  if (!r) return null;
  const payload = asRecord(r.payload);
  const visitId = `shared_${slug}`;
  const space = toLibrarySpace(payload?.space ?? r, visitId, `shared_${slug}`);
  if (!space) return null;
  space.id = visitId;
  const bounds = getRoomBounds(space.type);
  const layout = sanitizeSpaceLayout(payload?.layout, visitId, bounds);
  const exhibitions = normalizeSharedExhibitions(rawExhibitions);
  for (const item of exhibitions) item.exhibition.spaceId = visitId;
  return {
    slug,
    id: visitId,
    title: space.name,
    themeId: space.themeId,
    spaceType: space.type,
    updatedAt: space.updatedAt,
    space,
    layout,
    exhibitions
  };
}

export interface FetchSharedRoomResult {
  ok: boolean;
  room?: SharedRoom;
  reason?: string;
}

/**
 * Fetches a public read-only room by its 8-char share slug. Does not require the
 * owner token or D1 to be configured (returns `{ ok: false, reason }` cleanly).
 */
export async function fetchSharedSpace(slug: string): Promise<FetchSharedRoomResult> {
  const clean = typeof slug === 'string' ? slug.trim() : '';
  if (!SHARE_SLUG_RE.test(clean)) return { ok: false, reason: 'invalid_slug' };
  if (!isOnline()) return { ok: false, reason: 'offline' };
  try {
    const res = await fetch(`/api/share/${encodeURIComponent(clean)}`, {
      method: 'GET',
      headers: { accept: 'application/json' },
      cache: 'no-store'
    });
    let data: Record<string, unknown> | null = null;
    const contentType = res.headers.get('content-type') ?? '';
    if (contentType.includes('application/json')) {
      try {
        data = asRecord(await res.json());
      } catch {
        data = null;
      }
    }
    if (!res.ok) {
      const reason = typeof data?.reason === 'string' ? data.reason : `http_${res.status}`;
      return { ok: false, reason };
    }
    const room = normalizeSharedRoom(clean, data?.room, data?.exhibitions);
    if (!room) return { ok: false, reason: 'invalid_response' };
    return { ok: true, room };
  } catch {
    return { ok: false, reason: 'network_error' };
  }
}

/* ------------------------------------------------------------------ */
/* Reading journal backup                                              */
/* ------------------------------------------------------------------ */

export interface CloudJournalResult {
  ok: boolean;
  reason?: string;
}

/** Uploads the whole `reading_atlas_journal_v1` document as an anonymous backup. */
export async function syncJournalToCloud(journal: JournalData): Promise<CloudJournalResult> {
  if (!(await isCloudActive())) return { ok: false, reason: 'db_unconfigured' };
  const res = await cloudRequest('/journal', {
    method: 'PUT',
    body: JSON.stringify({ journal })
  });
  return res.ok ? { ok: true } : { ok: false, reason: res.reason };
}

export interface CloudJournalPullResult {
  ok: boolean;
  journal?: JournalData | null;
  reason?: string;
}

/** Downloads the owner's last journal backup (normalised with the current schema). */
export async function pullJournalFromCloud(): Promise<CloudJournalPullResult> {
  if (!(await isCloudActive())) return { ok: false, reason: 'db_unconfigured' };
  const res = await cloudRequest('/journal', { method: 'GET' });
  if (!res.ok) return { ok: false, reason: res.reason };
  const raw = res.data?.journal;
  return { ok: true, journal: raw ? normalizeJournal(raw) : null };
}

/* ------------------------------------------------------------------ */
/* Creator Studio creations (PR #13 · M8 Phase 1)                      */
/* ------------------------------------------------------------------ */

export interface CloudCreationPushResult {
  ok: boolean;
  reason?: string;
  /** Version number confirmed by D1 after the push. */
  currentVersion?: number;
}

function creationSourcePayload(creation: Creation): Array<Record<string, unknown>> {
  return creation.sources.map((s) => ({
    id: s.id,
    bookId: s.bookId,
    quoteId: s.quoteId,
    authorName: s.authorName,
    bookTitle: s.bookTitle,
    excerpt: s.excerpt,
    createdAt: s.createdAt
  }));
}

/**
 * Pushes one creation to D1. `existsInCloud` selects POST (first sync → creates the
 * row + v1 snapshot) vs PUT (later saves → the worker bumps the version when title
 * or body changed). A POST answered with 409 `creation_exists` (e.g. a retry after a
 * lost response) falls back to PUT. Never throws; returns `{ ok: false }` silently.
 */
export async function pushCreationToCloud(creation: Creation, existsInCloud: boolean): Promise<CloudCreationPushResult> {
  if (!(await isCloudActive())) return { ok: false, reason: 'db_unconfigured' };
  if (!/^[a-zA-Z0-9_-]{1,64}$/.test(creation.id)) return { ok: false, reason: 'invalid_id' };

  const payload = {
    kind: creation.kind,
    title: creation.title,
    body: creation.body,
    status: creation.status,
    sources: creationSourcePayload(creation)
  };

  let res: ApiResult;
  if (!existsInCloud) {
    res = await cloudRequest('/creations', {
      method: 'POST',
      body: JSON.stringify({
        id: creation.id,
        ...payload,
        createdAt: creation.createdAt,
        updatedAt: creation.updatedAt
      })
    });
    if (!res.ok && (res.status === 409 || res.reason === 'creation_exists')) {
      res = await cloudRequest(`/creations/${encodeURIComponent(creation.id)}`, {
        method: 'PUT',
        body: JSON.stringify(payload)
      });
    }
  } else {
    res = await cloudRequest(`/creations/${encodeURIComponent(creation.id)}`, {
      method: 'PUT',
      body: JSON.stringify(payload)
    });
  }
  if (!res.ok) return { ok: false, reason: res.reason };
  const confirmed = asRecord(res.data?.creation)?.currentVersion;
  const currentVersion = typeof confirmed === 'number' && Number.isFinite(confirmed) ? confirmed : creation.currentVersion;
  return { ok: true, currentVersion };
}

/** Deletes one of the owner's creations from D1 (silent when D1 is not active). */
export async function deleteCreationFromCloud(id: string): Promise<{ ok: boolean; reason?: string }> {
  if (!(await isCloudActive())) return { ok: false, reason: 'db_unconfigured' };
  if (!/^[a-zA-Z0-9_-]{1,64}$/.test(id)) return { ok: false, reason: 'invalid_id' };
  const res = await cloudRequest(`/creations/${encodeURIComponent(id)}`, { method: 'DELETE' });
  if (res.ok || res.status === 404) return { ok: true };
  return { ok: false, reason: res.reason };
}

export interface CloudCreationsPullResult {
  ok: boolean;
  creations: Creation[];
  reason?: string;
}

/**
 * Downloads the owner's creations with their sources and full version history:
 * `GET /api/creations` → for each id `GET /api/creations/:id` + `GET .../versions`.
 * Returned creations carry `cloudVersion = currentVersion` so the store can merge
 * them. Any failure degrades silently to `{ ok: false, creations: [] }`.
 */
export async function pullCreationsFromCloud(): Promise<CloudCreationsPullResult> {
  if (!(await isCloudActive())) return { ok: false, creations: [], reason: 'db_unconfigured' };
  const list = await cloudRequest('/creations', { method: 'GET' });
  if (!list.ok) return { ok: false, creations: [], reason: list.reason };
  const rows = Array.isArray(list.data?.creations) ? (list.data?.creations as unknown[]) : [];
  const out: Creation[] = [];
  for (const rowRaw of rows.slice(0, 100)) {
    const row = asRecord(rowRaw);
    const id = typeof row?.id === 'string' ? row.id : '';
    if (!id) continue;
    const detail = await cloudRequest(`/creations/${encodeURIComponent(id)}`, { method: 'GET' });
    if (!detail.ok) continue;
    const c = asRecord(detail.data?.creation);
    if (!c || typeof c.id !== 'string') continue;
    const vers = await cloudRequest(`/creations/${encodeURIComponent(id)}/versions`, { method: 'GET' });
    const versions = vers.ok && Array.isArray(vers.data?.versions) ? vers.data?.versions : [];
    const createdAt = typeof c.createdAt === 'string' ? c.createdAt : new Date().toISOString();
    const updatedAt = typeof c.updatedAt === 'string' ? c.updatedAt : createdAt;
    const normalized = normalizeCreations({
      creations: [
        {
          id: c.id,
          kind: c.kind,
          title: c.title,
          body: c.body,
          status: c.status,
          currentVersion: c.currentVersion,
          createdAt,
          updatedAt,
          sources: normalizeSources(c.sources, createdAt),
          versions: normalizeVersions(versions, updatedAt),
          cloudVersion: c.currentVersion,
          cloudSyncedAt: new Date().toISOString()
        }
      ]
    });
    if (normalized.length > 0) out.push(normalized[0]);
  }
  return { ok: true, creations: out };
}

/* ------------------------------------------------------------------ */
/* Personal Exhibition placements (PR #15)                             */
/* ------------------------------------------------------------------ */

export interface CloudExhibitionPushResult {
  ok: boolean;
  reason?: string;
  exhibition?: Exhibition;
}

/**
 * Pushes one exhibition placement to D1. `existsInCloud` selects POST
 * (`/api/spaces/:spaceId/exhibitions`, first sync) vs PUT (`/api/exhibitions/:id`).
 * A POST answered with 409 `exhibition_exists` falls back to PUT. A creation may be
 * exhibited many times; D1 stores only the placement (never the writing body).
 * Never throws; returns `{ ok: false, reason }` silently when D1 is not active.
 */
export async function pushExhibitionToCloud(
  exhibition: Exhibition,
  existsInCloud: boolean
): Promise<CloudExhibitionPushResult> {
  if (!(await isCloudActive())) return { ok: false, reason: 'db_unconfigured' };
  if (!/^[a-zA-Z0-9_-]{1,64}$/.test(exhibition.id)) return { ok: false, reason: 'invalid_id' };
  if (!/^[a-zA-Z0-9_-]{1,48}$/.test(exhibition.spaceId)) return { ok: false, reason: 'invalid_id' };

  const privacy = exhibition.privacy ?? (exhibition.visibility === 'private' ? 'private' : 'public');
  const payload = {
    creationId: exhibition.creationId,
    exhibitionType: exhibition.exhibitionType,
    displayKind: exhibition.displayKind ?? exhibition.exhibitionType,
    collectionTag: exhibition.collectionTag ?? 'my_writings',
    privacy,
    offset: exhibition.offset ?? { x: 0, y: 0, z: 0, rotY: 0 },
    slotKey: exhibition.slotKey,
    position: exhibition.position,
    sortOrder: exhibition.sortOrder,
    visibility: privacy === 'private' ? 'private' : 'public'
  };

  let res: ApiResult;
  if (!existsInCloud) {
    res = await cloudRequest(`/spaces/${encodeURIComponent(exhibition.spaceId)}/exhibitions`, {
      method: 'POST',
      body: JSON.stringify({
        id: exhibition.id,
        ...payload,
        createdAt: exhibition.createdAt,
        updatedAt: exhibition.updatedAt
      })
    });
    if (!res.ok && (res.status === 409 || res.reason === 'exhibition_exists')) {
      res = await cloudRequest(`/exhibitions/${encodeURIComponent(exhibition.id)}`, {
        method: 'PUT',
        body: JSON.stringify(payload)
      });
    }
  } else {
    res = await cloudRequest(`/exhibitions/${encodeURIComponent(exhibition.id)}`, {
      method: 'PUT',
      body: JSON.stringify(payload)
    });
  }
  if (!res.ok) return { ok: false, reason: res.reason };
  const raw = asRecord(res.data?.exhibition);
  const parsed = raw ? normalizeExhibition(raw) : null;
  return parsed ? { ok: true, exhibition: parsed } : { ok: true };
}

/** Deletes one of the owner's exhibition placements from D1 (the creation row stays). */
export async function deleteExhibitionFromCloud(id: string): Promise<{ ok: boolean; reason?: string }> {
  if (!(await isCloudActive())) return { ok: false, reason: 'db_unconfigured' };
  if (!/^[a-zA-Z0-9_-]{1,64}$/.test(id)) return { ok: false, reason: 'invalid_id' };
  const res = await cloudRequest(`/exhibitions/${encodeURIComponent(id)}`, { method: 'DELETE' });
  if (res.ok || res.status === 404) return { ok: true };
  return { ok: false, reason: res.reason };
}

export interface CloudExhibitionsPullResult {
  ok: boolean;
  exhibitions: Exhibition[];
  reason?: string;
}

/**
 * Downloads every exhibition placement of the owner's spaces:
 * `GET /api/spaces` → for each space `GET /api/spaces/:spaceId/exhibitions`.
 * Returned rows carry `cloudSyncedAt` so the store can merge them without re-pushing.
 */
export async function pullExhibitionsFromCloud(): Promise<CloudExhibitionsPullResult> {
  if (!(await isCloudActive())) return { ok: false, exhibitions: [], reason: 'db_unconfigured' };
  const spacesRes = await cloudRequest('/spaces', { method: 'GET' });
  if (!spacesRes.ok) return { ok: false, exhibitions: [], reason: spacesRes.reason };
  const rows = Array.isArray(spacesRes.data?.spaces) ? (spacesRes.data?.spaces as unknown[]) : [];
  const out: Exhibition[] = [];
  const now = new Date().toISOString();
  for (const rowRaw of rows.slice(0, 100)) {
    const row = asRecord(rowRaw);
    const spaceId = typeof row?.id === 'string' ? row.id : '';
    if (!spaceId) continue;
    const listRes = await cloudRequest(`/spaces/${encodeURIComponent(spaceId)}/exhibitions`, { method: 'GET' });
    if (!listRes.ok) continue;
    const items = Array.isArray(listRes.data?.exhibitions) ? (listRes.data?.exhibitions as unknown[]) : [];
    for (const itemRaw of items) {
      const ex = normalizeExhibition(itemRaw);
      if (!ex) continue;
      out.push({ ...ex, spaceId, cloudSyncedAt: now });
    }
  }
  return { ok: true, exhibitions: out };
}

/* ------------------------------------------------------------------ */
/* Custom exhibition collections sync (PR #21)                         */
/* ------------------------------------------------------------------ */

export async function pullCustomCollectionsFromCloud(
  spaceId: string
): Promise<{ ok: boolean; collections: unknown[] }> {
  if (!(await isCloudActive())) return { ok: false, collections: [] };
  const res = await cloudRequest(`/spaces/${encodeURIComponent(spaceId)}/exhibition-collections`, {
    method: 'GET'
  });
  if (!res.ok) return { ok: false, collections: [] };
  const list = Array.isArray(res.data?.collections) ? (res.data?.collections as unknown[]) : [];
  return { ok: true, collections: list };
}

export async function pushCustomCollectionToCloud(
  collection: { id: string; spaceId: string; title: string; description: string; sortOrder: number },
  existsInCloud: boolean
): Promise<{ ok: boolean; reason?: string }> {
  if (!(await isCloudActive())) return { ok: false, reason: 'db_unconfigured' };
  const res = existsInCloud
    ? await cloudRequest(`/exhibition-collections/${encodeURIComponent(collection.id)}`, {
        method: 'PUT',
        body: JSON.stringify({
          title: collection.title,
          description: collection.description,
          sortOrder: collection.sortOrder
        })
      })
    : await cloudRequest(`/spaces/${encodeURIComponent(collection.spaceId)}/exhibition-collections`, {
        method: 'POST',
        body: JSON.stringify({
          id: collection.id,
          title: collection.title,
          description: collection.description,
          sortOrder: collection.sortOrder
        })
      });
  return res.ok ? { ok: true } : { ok: false, reason: res.reason };
}

export async function deleteCustomCollectionFromCloud(id: string): Promise<{ ok: boolean; reason?: string }> {
  if (!(await isCloudActive())) return { ok: false, reason: 'db_unconfigured' };
  const res = await cloudRequest(`/exhibition-collections/${encodeURIComponent(id)}`, { method: 'DELETE' });
  return res.ok ? { ok: true } : { ok: false, reason: res.reason };
}
