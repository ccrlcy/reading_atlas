/**
 * Reading Atlas — Custom Exhibition Collections local store (PR #21).
 *
 * Persists user-created exhibition collections per space in
 * `localStorage['reading_atlas_exhibition_collections_v1']`, with tombstones
 * so deleted collections never resurrect on cloud reconnect.
 */
import {
  CUSTOM_COLLECTIONS_KEY,
  MAX_CUSTOM_COLLECTIONS_PER_SPACE,
  normalizeCustomCollections,
  randomCustomCollectionId,
  sanitizeCollectionDescription,
  sanitizeCollectionTitle,
  type CustomExhibitionCollection
} from './types';
import * as exhibitionStore from './exhibitionStore';

interface StoredCollectionDoc {
  version: 1;
  collections: CustomExhibitionCollection[];
  deletedIds: string[];
}

export type CollectionListener = (collections: CustomExhibitionCollection[]) => void;

const listeners = new Set<CollectionListener>();
let memoryDoc: StoredCollectionDoc | null = null;

function canUseStorage(): boolean {
  try {
    return typeof window !== 'undefined' && !!window.localStorage;
  } catch {
    return false;
  }
}

function loadDoc(): StoredCollectionDoc {
  if (memoryDoc) return memoryDoc;
  if (canUseStorage()) {
    try {
      const raw = window.localStorage.getItem(CUSTOM_COLLECTIONS_KEY);
      if (raw) {
        const parsed = JSON.parse(raw) as Partial<StoredCollectionDoc>;
        memoryDoc = {
          version: 1,
          collections: normalizeCustomCollections(parsed),
          deletedIds: Array.isArray(parsed.deletedIds)
            ? parsed.deletedIds.filter((v): v is string => typeof v === 'string').slice(-100)
            : []
        };
        return memoryDoc;
      }
    } catch {
      /* fallback to memory */
    }
  }
  memoryDoc = { version: 1, collections: [], deletedIds: [] };
  return memoryDoc;
}

function persist(doc: StoredCollectionDoc): void {
  memoryDoc = doc;
  if (canUseStorage()) {
    try {
      window.localStorage.setItem(CUSTOM_COLLECTIONS_KEY, JSON.stringify(doc));
    } catch {
      /* ignore quota / privacy mode */
    }
  }
  listeners.forEach((fn) => {
    try {
      fn(doc.collections);
    } catch {
      /* ignore listener errors */
    }
  });
}

function sortCollections(list: CustomExhibitionCollection[]): CustomExhibitionCollection[] {
  return [...list].sort(
    (a, b) =>
      a.spaceId.localeCompare(b.spaceId) ||
      a.sortOrder - b.sortOrder ||
      a.createdAt.localeCompare(b.createdAt)
  );
}

export function subscribeCustomCollections(fn: CollectionListener): () => void {
  listeners.add(fn);
  return () => listeners.delete(fn);
}

export function listCustomCollectionsForSpace(spaceId: string): CustomExhibitionCollection[] {
  return sortCollections(loadDoc().collections.filter((c) => c.spaceId === spaceId));
}

export function getCustomCollection(id: string): CustomExhibitionCollection | null {
  return loadDoc().collections.find((c) => c.id === id) ?? null;
}

export function createCustomCollection(input: {
  spaceId: string;
  title: string;
  description?: string;
  sortOrder?: number;
}): { ok: true; collection: CustomExhibitionCollection } | { ok: false; reason: string } {
  const doc = loadDoc();
  const title = sanitizeCollectionTitle(input.title);
  if (!title) return { ok: false, reason: '컬렉션 이름을 입력해 주세요 (1~24자).' };
  const spaceList = doc.collections.filter((c) => c.spaceId === input.spaceId);
  if (spaceList.length >= MAX_CUSTOM_COLLECTIONS_PER_SPACE) {
    return { ok: false, reason: `사용자 컬렉션은 공간당 최대 ${MAX_CUSTOM_COLLECTIONS_PER_SPACE}개까지 만들 수 있습니다.` };
  }
  if (spaceList.some((c) => c.title.toLowerCase() === title.toLowerCase())) {
    return { ok: false, reason: '같은 이름의 컬렉션이 이미 있습니다.' };
  }

  const now = new Date().toISOString();
  const id = randomCustomCollectionId();
  const col: CustomExhibitionCollection = {
    id,
    spaceId: input.spaceId,
    slug: id,
    title,
    description: sanitizeCollectionDescription(input.description ?? ''),
    sortOrder:
      typeof input.sortOrder === 'number' && Number.isFinite(input.sortOrder)
        ? Math.max(0, Math.min(1000, Math.floor(input.sortOrder)))
        : spaceList.length,
    createdAt: now,
    updatedAt: now,
    cloudSyncedAt: null
  };
  persist({
    ...doc,
    collections: sortCollections([...doc.collections, col]),
    deletedIds: doc.deletedIds.filter((d) => d !== id)
  });
  return { ok: true, collection: col };
}

export function updateCustomCollection(
  id: string,
  patch: { title?: string; description?: string; sortOrder?: number }
): { ok: true; collection: CustomExhibitionCollection } | { ok: false; reason: string } {
  const doc = loadDoc();
  const idx = doc.collections.findIndex((c) => c.id === id);
  if (idx < 0) return { ok: false, reason: '컬렉션을 찾을 수 없습니다.' };
  const cur = doc.collections[idx];

  const title = patch.title !== undefined ? sanitizeCollectionTitle(patch.title) : cur.title;
  if (!title) return { ok: false, reason: '컬렉션 이름을 입력해 주세요 (1~24자).' };
  const dup = doc.collections.some(
    (c) => c.spaceId === cur.spaceId && c.id !== id && c.title.toLowerCase() === title.toLowerCase()
  );
  if (dup) return { ok: false, reason: '같은 이름의 컬렉션이 이미 있습니다.' };

  const updated: CustomExhibitionCollection = {
    ...cur,
    title,
    description:
      patch.description !== undefined ? sanitizeCollectionDescription(patch.description) : cur.description,
    sortOrder:
      patch.sortOrder !== undefined && Number.isFinite(patch.sortOrder)
        ? Math.max(0, Math.min(1000, Math.floor(patch.sortOrder)))
        : cur.sortOrder,
    updatedAt: new Date().toISOString(),
    cloudSyncedAt: null
  };
  const next = [...doc.collections];
  next[idx] = updated;
  persist({ ...doc, collections: sortCollections(next) });
  return { ok: true, collection: updated };
}

/**
 * Deletes a custom collection and moves all linked exhibitions in that space
 * to the default `my_writings` collection. Never deletes exhibits or creations.
 */
export function deleteCustomCollection(id: string): { ok: boolean; movedCount: number } {
  const doc = loadDoc();
  const target = doc.collections.find((c) => c.id === id);
  if (!target) return { ok: false, movedCount: 0 };

  let movedCount = 0;
  for (const ex of exhibitionStore.listExhibitionsForSpace(target.spaceId)) {
    if (ex.collectionTag === id) {
      exhibitionStore.updateExhibition(ex.id, { collectionTag: 'my_writings' });
      movedCount++;
    }
  }

  const deletedIds = doc.deletedIds.includes(id) ? doc.deletedIds : [...doc.deletedIds, id].slice(-100);
  persist({
    ...doc,
    collections: doc.collections.filter((c) => c.id !== id),
    deletedIds
  });
  return { ok: true, movedCount };
}

export function mergeCloudCustomCollections(spaceId: string, cloud: CustomExhibitionCollection[]): number {
  const doc = loadDoc();
  const tombstones = new Set(doc.deletedIds);
  const byId = new Map(doc.collections.map((c) => [c.id, c] as const));
  const now = new Date().toISOString();
  let changed = 0;

  for (const raw of cloud) {
    if (raw.spaceId !== spaceId || tombstones.has(raw.id)) continue;
    const local = byId.get(raw.id);
    if (!local) {
      byId.set(raw.id, { ...raw, cloudSyncedAt: now });
      changed++;
    } else if (local.cloudSyncedAt && raw.updatedAt > local.updatedAt) {
      byId.set(raw.id, { ...raw, cloudSyncedAt: now });
      changed++;
    }
  }

  if (changed > 0) {
    persist({ ...doc, collections: sortCollections([...byId.values()]) });
  }
  return changed;
}

export function markCustomCollectionSynced(id: string, syncedAt = new Date().toISOString()): void {
  const doc = loadDoc();
  const idx = doc.collections.findIndex((c) => c.id === id);
  if (idx < 0) return;
  const next = [...doc.collections];
  next[idx] = { ...next[idx], cloudSyncedAt: syncedAt };
  persist({ ...doc, collections: next });
}
