/**
 * Reading Atlas — Creator Studio local store (PR #13 · M8 Phase 1).
 *
 * Single `localStorage['reading_atlas_creations_v1']` document holding every
 * creation with its full local version history and attached sources.
 * `reading_atlas_journal_v1` and `reading_atlas_spaces_v1` are never touched.
 *
 * Every mutation keeps the invariant:
 *   - create → `currentVersion = 1` + v1 snapshot
 *   - update → bump `currentVersion` and append a snapshot whenever title or body changes
 *   - delete → removes the creation with all of its versions and sources
 *
 * All storage access is wrapped so a blocked localStorage only falls back to the
 * in-memory mirror — nothing here throws or logs.
 */
import {
  CREATIONS_KEY,
  CREATION_BODY_MAX,
  CREATION_SOURCES_MAX,
  CREATION_TITLE_MAX,
  isCreationKind,
  isCreationStatus,
  normalizeCreations,
  normalizeSources,
  normalizeVersions,
  randomId,
  type Creation,
  type CreationKind,
  type CreationSource,
  type CreationStatus,
  type CreationVersion
} from './types';

export interface CreationInput {
  kind: CreationKind;
  title: string;
  body: string;
  status?: CreationStatus;
  sources?: Array<Partial<CreationSource> & { id?: string }>;
}

export interface CreationPatch {
  kind?: CreationKind;
  title?: string;
  body?: string;
  status?: CreationStatus;
  sources?: Array<Partial<CreationSource> & { id?: string }>;
}

export type CreationListener = (creations: Creation[]) => void;

/* In-memory mirror keeps the studio working when localStorage is blocked. */
let memory: Creation[] | null = null;
const listeners = new Set<CreationListener>();

function canUseStorage(): boolean {
  try {
    return typeof window !== 'undefined' && !!window.localStorage;
  } catch {
    return false;
  }
}

function sortByUpdated(list: Creation[]): Creation[] {
  return [...list].sort((a, b) => b.updatedAt.localeCompare(a.updatedAt) || b.createdAt.localeCompare(a.createdAt));
}

function persist(list: Creation[]): void {
  memory = list;
  if (!canUseStorage()) return;
  try {
    window.localStorage.setItem(
      CREATIONS_KEY,
      JSON.stringify({ version: 1, creations: list, updatedAt: new Date().toISOString() })
    );
  } catch {
    /* storage full / blocked — keep the in-memory mirror */
  }
}

function emit(): void {
  const snapshot = sortByUpdated(loadCreations());
  listeners.forEach((fn) => {
    try {
      fn(snapshot);
    } catch {
      /* listener failure must never break the store */
    }
  });
}

/** Loads every creation, newest `updatedAt` first. */
export function loadCreations(): Creation[] {
  if (memory) return sortByUpdated(memory);
  if (canUseStorage()) {
    try {
      const raw = window.localStorage.getItem(CREATIONS_KEY);
      if (raw) {
        memory = normalizeCreations(JSON.parse(raw));
        return sortByUpdated(memory);
      }
    } catch {
      /* corrupt / unreadable document — start empty */
    }
  }
  memory = [];
  return [];
}

export function getCreation(id: string): Creation | null {
  return loadCreations().find((c) => c.id === id) ?? null;
}

export function getVersions(id: string): CreationVersion[] {
  const c = getCreation(id);
  return c ? [...c.versions].sort((a, b) => b.versionNumber - a.versionNumber) : [];
}

export function subscribeCreations(listener: CreationListener): () => void {
  listeners.add(listener);
  return () => listeners.delete(listener);
}

/** Re-attaches fresh ids to sources that arrive without a valid id. */
function prepareSources(
  sources: Array<Partial<CreationSource> & { id?: string }> | undefined,
  fallbackDate: string
): CreationSource[] {
  if (!Array.isArray(sources)) return [];
  const prepared = sources.slice(0, CREATION_SOURCES_MAX).map((s) => {
    const id = typeof s.id === 'string' && /^[a-zA-Z0-9_-]{1,64}$/.test(s.id) ? s.id : randomId('src_');
    return { ...s, id };
  });
  return normalizeSources(prepared, fallbackDate);
}

function cleanTitle(value: string): string {
  return value
    .replace(/[\u0000-\u001f\u007f]/g, ' ')
    .replace(/\s+/g, ' ')
    .trim()
    .slice(0, CREATION_TITLE_MAX);
}

function cleanBody(value: string): string {
  return value
    .replace(/\r\n?/g, '\n')
    .replace(/[\u0000-\u0008\u000b\u000c\u000e-\u001f\u007f]/g, '')
    .replace(/^\s+|\s+$/g, '')
    .slice(0, CREATION_BODY_MAX);
}

function nextUniqueVersionId(existing: Set<string>): string {
  let id = randomId('v_');
  let guard = 0;
  while (existing.has(id) && guard < 8) {
    id = randomId('v_');
    guard++;
  }
  return id;
}

export function createCreation(input: CreationInput): Creation {
  const list = loadCreations();
  const now = new Date().toISOString();
  const kind: CreationKind = isCreationKind(input.kind) ? input.kind : 'margin_note';
  const status: CreationStatus = isCreationStatus(input.status) ? input.status : 'saved';
  const title = cleanTitle(input.title) || '제목 없는 글';
  const body = cleanBody(input.body);
  let id = randomId('cr_');
  const ids = new Set(list.map((c) => c.id));
  while (ids.has(id)) id = randomId('cr_');
  const created: Creation = {
    id,
    kind,
    title,
    body,
    status,
    currentVersion: 1,
    createdAt: now,
    updatedAt: now,
    sources: prepareSources(input.sources, now),
    versions: [{ id: randomId('v_'), versionNumber: 1, title, body, createdAt: now }],
    cloudVersion: 0,
    cloudSyncedAt: null
  };
  persist([created, ...list]);
  emit();
  return created;
}

export function updateCreation(id: string, patch: CreationPatch): Creation | null {
  const list = loadCreations();
  const index = list.findIndex((c) => c.id === id);
  if (index < 0) return null;
  const current = list[index];
  const now = new Date().toISOString();

  const kind: CreationKind = patch.kind !== undefined && isCreationKind(patch.kind) ? patch.kind : current.kind;
  const title = patch.title !== undefined ? cleanTitle(patch.title) || current.title : current.title;
  const body = patch.body !== undefined ? cleanBody(patch.body) : current.body;
  const status: CreationStatus = patch.status !== undefined && isCreationStatus(patch.status) ? patch.status : current.status;
  const sources = patch.sources !== undefined ? prepareSources(patch.sources, now) : current.sources;

  const changed = title !== current.title || body !== current.body;
  let currentVersion = current.currentVersion;
  let versions = current.versions;
  if (changed) {
    currentVersion = current.currentVersion + 1;
    const versionIds = new Set(versions.map((v) => v.id));
    const snapshot: CreationVersion = {
      id: nextUniqueVersionId(versionIds),
      versionNumber: currentVersion,
      title,
      body,
      createdAt: now
    };
    versions = [snapshot, ...versions];
  }

  const anyChanged = changed || kind !== current.kind || status !== current.status || sources !== current.sources;
  const updated: Creation = {
    ...current,
    kind,
    title,
    body,
    status,
    currentVersion,
    updatedAt: now,
    sources,
    versions,
    cloudSyncedAt: anyChanged ? null : current.cloudSyncedAt
  };
  const next = [...list];
  next[index] = updated;
  persist(next);
  emit();
  return updated;
}

export function deleteCreation(id: string): boolean {
  const list = loadCreations();
  const next = list.filter((c) => c.id !== id);
  if (next.length === list.length) return false;
  persist(next);
  emit();
  return true;
}

/** Records that the given version number is now confirmed stored in D1. */
export function markCreationSynced(id: string, cloudVersion: number, syncedAt = new Date().toISOString()): void {
  const list = loadCreations();
  const index = list.findIndex((c) => c.id === id);
  if (index < 0) return;
  const current = list[index];
  const clamped = Math.max(0, Math.min(Math.floor(cloudVersion), current.currentVersion));
  if (current.cloudVersion === clamped && current.cloudSyncedAt) return;
  const next = [...list];
  next[index] = { ...current, cloudVersion: clamped, cloudSyncedAt: syncedAt };
  persist(next);
  emit();
}

/** True when at least one creation has local changes not yet pushed to D1. */
export function hasUnsyncedCreations(): boolean {
  return loadCreations().some((c) => !(c.cloudSyncedAt && c.cloudVersion >= c.currentVersion));
}

/**
 * Merges creations pulled from D1 into the local store:
 *   - cloud-only creations are added and marked synced
 *   - cloud versions strictly newer than a locally-synced (no pending edits) copy replace it
 *   - locally edited (unsynced) creations are kept so the next sync pushes them
 */
export function mergeCloudCreations(cloud: Creation[]): number {
  if (!Array.isArray(cloud) || cloud.length === 0) return 0;
  const list = loadCreations();
  const byId = new Map(list.map((c) => [c.id, c] as const));
  const now = new Date().toISOString();
  let changed = 0;

  for (const raw of cloud) {
    const incoming = normalizeCreations({ creations: [raw] })[0];
    if (!incoming) continue;
    const local = byId.get(incoming.id);
    const incomingSynced: Creation = {
      ...incoming,
      versions: normalizeVersions(incoming.versions, incoming.updatedAt),
      sources: normalizeSources(incoming.sources, incoming.createdAt),
      cloudVersion: incoming.currentVersion,
      cloudSyncedAt: raw.cloudSyncedAt ?? now
    };
    if (!local) {
      byId.set(incoming.id, incomingSynced);
      changed++;
      continue;
    }
    const localDirty = !(local.cloudSyncedAt && local.cloudVersion >= local.currentVersion);
    if (!localDirty && incoming.currentVersion > local.currentVersion) {
      byId.set(incoming.id, { ...incomingSynced, cloudSyncedAt: now });
      changed++;
    } else if (!localDirty && incoming.currentVersion === local.currentVersion) {
      if (local.cloudVersion !== local.currentVersion || !local.cloudSyncedAt) {
        byId.set(incoming.id, { ...local, cloudVersion: local.currentVersion, cloudSyncedAt: now });
        changed++;
      }
    }
  }

  if (changed > 0) {
    persist(sortByUpdated([...byId.values()]));
    emit();
  }
  return changed;
}

/** Test/debug helper: clears the in-memory mirror so the next load re-reads localStorage. */
export function resetCreationStoreMirror(): void {
  memory = null;
}
