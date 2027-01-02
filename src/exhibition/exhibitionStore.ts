/**
 * Reading Atlas — Personal Exhibition local store (PR #15).
 *
 * Single `localStorage['reading_atlas_exhibitions_v1']` document holding every
 * exhibition placement. The creation body is **never** copied here: local views
 * join live against `creationStore` via `resolveSpaceExhibitions()`, so
 *   - editing a creation instantly updates every exhibition showing it,
 *   - deleting an exhibition only removes the placement row (the creation stays),
 *   - one creation can be exhibited in many spaces / slots.
 *
 * `reading_atlas_creations_v1`, `reading_atlas_spaces_v1` and
 * `reading_atlas_journal_v1` are never touched. Every storage access is wrapped:
 * a blocked localStorage silently falls back to the in-memory mirror.
 */
import {
  EXHIBITIONS_KEY,
  EXHIBITION_AUTHOR_LABEL,
  isExhibitionCollectionId,
  isExhibitionDisplayKind,
  isExhibitionPrivacy,
  isExhibitionType,
  isExhibitionVisibility,
  normalizeExhibitionPosition,
  normalizeExhibitions,
  randomExhibitionId,
  type Exhibition,
  type ExhibitionCollectionId,
  type ExhibitionDisplayItem,
  type ExhibitionDisplayKind,
  type ExhibitionPosition,
  type ExhibitionPrivacy,
  type ExhibitionTransformOffset,
  type ExhibitionType,
  type ExhibitionVisibility
} from './types';
import * as creationStore from '../creator/creationStore';

export interface ExhibitionInput {
  id?: string;
  spaceId: string;
  creationId: string;
  exhibitionType: ExhibitionType;
  slotKey: string;
  position?: Partial<ExhibitionPosition>;
  sortOrder?: number;
  visibility?: ExhibitionVisibility;
  displayKind?: ExhibitionDisplayKind;
  collectionTag?: ExhibitionCollectionId;
  privacy?: ExhibitionPrivacy;
  offset?: Partial<ExhibitionTransformOffset>;
  createdAt?: string;
  updatedAt?: string;
}

export interface ExhibitionPatch {
  exhibitionType?: ExhibitionType;
  slotKey?: string;
  position?: Partial<ExhibitionPosition>;
  sortOrder?: number;
  visibility?: ExhibitionVisibility;
  displayKind?: ExhibitionDisplayKind;
  collectionTag?: ExhibitionCollectionId;
  privacy?: ExhibitionPrivacy;
  offset?: Partial<ExhibitionTransformOffset>;
}

export type ExhibitionListener = (exhibitions: Exhibition[]) => void;

let memory: Exhibition[] | null = null;
const listeners = new Set<ExhibitionListener>();

function canUseStorage(): boolean {
  try {
    return typeof window !== 'undefined' && !!window.localStorage;
  } catch {
    return false;
  }
}

function sortExhibitions(list: Exhibition[]): Exhibition[] {
  return [...list].sort(
    (a, b) =>
      a.spaceId.localeCompare(b.spaceId) ||
      a.sortOrder - b.sortOrder ||
      a.createdAt.localeCompare(b.createdAt) ||
      a.id.localeCompare(b.id)
  );
}

function persist(list: Exhibition[]): void {
  memory = list;
  if (!canUseStorage()) return;
  try {
    window.localStorage.setItem(
      EXHIBITIONS_KEY,
      JSON.stringify({ version: 1, exhibitions: list, updatedAt: new Date().toISOString() })
    );
  } catch {
    /* storage full / blocked — keep the in-memory mirror */
  }
}

function emit(): void {
  const snapshot = sortExhibitions(loadExhibitions());
  listeners.forEach((fn) => {
    try {
      fn(snapshot);
    } catch {
      /* listener failure must never break the store */
    }
  });
}

export function loadExhibitions(): Exhibition[] {
  if (memory) return sortExhibitions(memory);
  if (canUseStorage()) {
    try {
      const raw = window.localStorage.getItem(EXHIBITIONS_KEY);
      if (raw) {
        memory = normalizeExhibitions(JSON.parse(raw));
        return sortExhibitions(memory);
      }
    } catch {
      /* corrupt / unreadable document — start empty */
    }
  }
  memory = [];
  return [];
}

export function listExhibitionsForSpace(spaceId: string): Exhibition[] {
  return loadExhibitions().filter((e) => e.spaceId === spaceId);
}

export function getExhibition(id: string): Exhibition | null {
  return loadExhibitions().find((e) => e.id === id) ?? null;
}

export function subscribeExhibitions(listener: ExhibitionListener): () => void {
  listeners.add(listener);
  return () => listeners.delete(listener);
}

function cleanSlotKey(value: unknown): string {
  return typeof value === 'string' && /^[a-zA-Z0-9_-]{1,48}$/.test(value) ? value : '';
}

export function createExhibition(input: ExhibitionInput): Exhibition {
  const list = loadExhibitions();
  const now = new Date().toISOString();
  const ids = new Set(list.map((e) => e.id));
  let id = input.id && /^[a-zA-Z0-9_-]{1,64}$/.test(input.id) ? input.id : randomExhibitionId();
  while (!input.id && ids.has(id)) id = randomExhibitionId();
  const slotKey = cleanSlotKey(input.slotKey);
  const exhibitionType = isExhibitionType(input.exhibitionType) ? input.exhibitionType : 'frame';
  const privacy: ExhibitionPrivacy = isExhibitionPrivacy(input.privacy)
    ? input.privacy
    : isExhibitionVisibility(input.visibility)
      ? input.visibility
      : 'public';
  const visibility: ExhibitionVisibility = privacy === 'private' ? 'private' : 'public';
  const displayKind: ExhibitionDisplayKind = isExhibitionDisplayKind(input.displayKind)
    ? input.displayKind
    : exhibitionType;
  const collectionTag: ExhibitionCollectionId = isExhibitionCollectionId(input.collectionTag)
    ? input.collectionTag
    : 'my_writings';
  const offset: ExhibitionTransformOffset = {
    x: typeof input.offset?.x === 'number' && Number.isFinite(input.offset.x) ? Math.max(-4, Math.min(4, input.offset.x)) : 0,
    y: typeof input.offset?.y === 'number' && Number.isFinite(input.offset.y) ? Math.max(-1, Math.min(2, input.offset.y)) : 0,
    z: typeof input.offset?.z === 'number' && Number.isFinite(input.offset.z) ? Math.max(-4, Math.min(4, input.offset.z)) : 0,
    rotY:
      typeof input.offset?.rotY === 'number' && Number.isFinite(input.offset.rotY)
        ? Math.max(-Math.PI * 2, Math.min(Math.PI * 2, input.offset.rotY))
        : 0
  };
  const created: Exhibition = {
    id,
    spaceId: input.spaceId,
    creationId: input.creationId,
    exhibitionType,
    slotKey,
    position: normalizeExhibitionPosition(input.position),
    sortOrder:
      typeof input.sortOrder === 'number' && Number.isFinite(input.sortOrder)
        ? Math.max(0, Math.floor(input.sortOrder))
        : list.filter((e) => e.spaceId === input.spaceId).length,
    visibility,
    createdAt: input.createdAt ?? now,
    updatedAt: input.updatedAt ?? now,
    cloudSyncedAt: null,
    displayKind,
    collectionTag,
    privacy,
    offset
  };
  persist([...list, created]);
  emit();
  return created;
}

export function updateExhibition(id: string, patch: ExhibitionPatch): Exhibition | null {
  const list = loadExhibitions();
  const index = list.findIndex((e) => e.id === id);
  if (index < 0) return null;
  const current = list[index];
  const now = new Date().toISOString();

  const exhibitionType =
    patch.exhibitionType !== undefined && isExhibitionType(patch.exhibitionType)
      ? patch.exhibitionType
      : current.exhibitionType;
  const nextSlot = patch.slotKey !== undefined ? cleanSlotKey(patch.slotKey) : '';
  const slotKey = nextSlot || current.slotKey;
  const position = patch.position !== undefined ? normalizeExhibitionPosition(patch.position) : current.position;
  const sortOrder =
    patch.sortOrder !== undefined && Number.isFinite(patch.sortOrder)
      ? Math.max(0, Math.floor(patch.sortOrder))
      : current.sortOrder;

  const privacy: ExhibitionPrivacy =
    patch.privacy !== undefined && isExhibitionPrivacy(patch.privacy)
      ? patch.privacy
      : patch.visibility !== undefined && isExhibitionVisibility(patch.visibility)
        ? patch.visibility
        : current.privacy ?? current.visibility;
  const visibility: ExhibitionVisibility = privacy === 'private' ? 'private' : 'public';
  const displayKind: ExhibitionDisplayKind =
    patch.displayKind !== undefined && isExhibitionDisplayKind(patch.displayKind)
      ? patch.displayKind
      : current.displayKind ?? exhibitionType;
  const collectionTag: ExhibitionCollectionId =
    patch.collectionTag !== undefined && isExhibitionCollectionId(patch.collectionTag)
      ? patch.collectionTag
      : current.collectionTag ?? 'my_writings';
  const baseOff = current.offset ?? { x: 0, y: 0, z: 0, rotY: 0 };
  const offset: ExhibitionTransformOffset = patch.offset
    ? {
        x: Number(Math.max(-4, Math.min(4, patch.offset.x ?? baseOff.x)).toFixed(3)),
        y: Number(Math.max(-1, Math.min(2, patch.offset.y ?? baseOff.y)).toFixed(3)),
        z: Number(Math.max(-4, Math.min(4, patch.offset.z ?? baseOff.z)).toFixed(3)),
        rotY: Number(Math.max(-Math.PI * 2, Math.min(Math.PI * 2, patch.offset.rotY ?? baseOff.rotY)).toFixed(4))
      }
    : baseOff;

  const updated: Exhibition = {
    ...current,
    exhibitionType,
    slotKey,
    position,
    sortOrder,
    visibility,
    updatedAt: now,
    cloudSyncedAt: null,
    displayKind,
    collectionTag,
    privacy,
    offset
  };
  const next = [...list];
  next[index] = updated;
  persist(next);
  emit();
  return updated;
}

/** Nudge an exhibit's position/rotation relative to its resolved slot. */
export function nudgeExhibition(id: string, dx: number, dz: number, dRotY: number): Exhibition | null {
  const current = getExhibition(id);
  if (!current) return null;
  const base = current.offset ?? { x: 0, y: 0, z: 0, rotY: 0 };
  return updateExhibition(id, {
    offset: {
      x: base.x + dx,
      y: base.y,
      z: base.z + dz,
      rotY: base.rotY + dRotY
    }
  });
}

/** Reset an exhibit's move/rotation offset back to its slot origin. */
export function resetExhibitionTransform(id: string): Exhibition | null {
  return updateExhibition(id, { offset: { x: 0, y: 0, z: 0, rotY: 0 } });
}

/** Removes only the exhibition placement. The source creation is never touched. */
export function deleteExhibition(id: string): boolean {
  const list = loadExhibitions();
  const next = list.filter((e) => e.id !== id);
  if (next.length === list.length) return false;
  persist(next);
  emit();
  return true;
}

/** Removes every exhibition placement linked to a space (used when a space is deleted). */
export function deleteExhibitionsForSpace(spaceId: string): number {
  const list = loadExhibitions();
  const next = list.filter((e) => e.spaceId !== spaceId);
  const removed = list.length - next.length;
  if (removed === 0) return 0;
  persist(next);
  emit();
  return removed;
}

export function markExhibitionSynced(id: string, syncedAt = new Date().toISOString()): void {
  const list = loadExhibitions();
  const index = list.findIndex((e) => e.id === id);
  if (index < 0) return;
  const current = list[index];
  if (current.cloudSyncedAt === syncedAt) return;
  const next = [...list];
  next[index] = { ...current, cloudSyncedAt: syncedAt };
  persist(next);
  emit();
}

export function hasUnsyncedExhibitions(): boolean {
  return loadExhibitions().some((e) => !e.cloudSyncedAt);
}

/**
 * Merges exhibitions pulled from D1:
 *   - cloud-only rows are added and marked synced
 *   - a cloud row newer than a locally-synced copy replaces it
 *   - locally edited (unsynced) rows are kept so the next sync pushes them
 */
export function mergeCloudExhibitions(cloud: Exhibition[]): number {
  if (!Array.isArray(cloud) || cloud.length === 0) return 0;
  const list = loadExhibitions();
  const byId = new Map(list.map((e) => [e.id, e] as const));
  const now = new Date().toISOString();
  let changed = 0;

  for (const raw of cloud) {
    const incoming = normalizeExhibitions({ exhibitions: [raw] })[0];
    if (!incoming) continue;
    const local = byId.get(incoming.id);
    if (!local) {
      byId.set(incoming.id, { ...incoming, cloudSyncedAt: now });
      changed++;
      continue;
    }
    const localDirty = !local.cloudSyncedAt;
    if (!localDirty && incoming.updatedAt > local.updatedAt) {
      byId.set(incoming.id, { ...incoming, cloudSyncedAt: now });
      changed++;
    } else if (!localDirty) {
      byId.set(incoming.id, { ...local, cloudSyncedAt: local.cloudSyncedAt ?? now });
    }
  }

  if (changed > 0) {
    persist(sortExhibitions([...byId.values()]));
    emit();
  }
  return changed;
}

/**
 * Live join of a space's exhibitions against the CREATOR STUDIO store.
 * `visitorOnly` hides `private` rows so the owner can preview exactly what a
 * visitor sees. Creations deleted from the studio resolve to `creation: null`.
 */
export function resolveSpaceExhibitions(spaceId: string, opts: { visitorOnly?: boolean } = {}): ExhibitionDisplayItem[] {
  const visitorOnly = opts.visitorOnly === true;
  return listExhibitionsForSpace(spaceId)
    .filter((e) => !visitorOnly || e.visibility === 'public')
    .map((exhibition) => ({
      exhibition,
      creation: creationStore.getCreation(exhibition.creationId),
      authorLabel: EXHIBITION_AUTHOR_LABEL,
      source: 'local' as const
    }));
}

export function resolveExhibitionItem(id: string): ExhibitionDisplayItem | null {
  const exhibition = getExhibition(id);
  if (!exhibition) return null;
  return {
    exhibition,
    creation: creationStore.getCreation(exhibition.creationId),
    authorLabel: EXHIBITION_AUTHOR_LABEL,
    source: 'local'
  };
}

/** Test/debug helper: clears the in-memory mirror so the next load re-reads localStorage. */
export function resetExhibitionStoreMirror(): void {
  memory = null;
}
