/**
 * Reading Atlas — Exhibition Core API client with localStorage offline fallback.
 *
 * Uses the existing X-Owner-Token header via `ensureOwnerToken()` so server-side
 * ownership and privacy invariants are always enforced when online.
 */
import { getOwnerToken } from '../sync/cloudSync';
import {
  CORE_STORE_KEY,
  type CorePrivacyScope,
  type CorePublicationState,
  type CoreSourceType,
  type ExhibitionProject,
  type ExhibitionProjectDetail,
  type ExhibitionVenue,
  type ExhibitionVenueType,
  type ProjectCollection,
  type ProjectItem
} from './coreTypes';

export interface CoreResult<T> {
  ok: boolean;
  data?: T;
  error?: string;
  offline?: boolean;
}

interface LocalCoreCache {
  venues: ExhibitionVenue[];
  projects: ExhibitionProject[];
  collections: ProjectCollection[];
  items: ProjectItem[];
}

function readCache(): LocalCoreCache {
  try {
    const raw = localStorage.getItem(CORE_STORE_KEY);
    if (!raw) return { venues: [], projects: [], collections: [], items: [] };
    const parsed = JSON.parse(raw) as Partial<LocalCoreCache>;
    return {
      venues: Array.isArray(parsed.venues) ? parsed.venues : [],
      projects: Array.isArray(parsed.projects) ? parsed.projects : [],
      collections: Array.isArray(parsed.collections) ? parsed.collections : [],
      items: Array.isArray(parsed.items) ? parsed.items : []
    };
  } catch {
    return { venues: [], projects: [], collections: [], items: [] };
  }
}

function writeCache(cache: LocalCoreCache): void {
  try {
    localStorage.setItem(CORE_STORE_KEY, JSON.stringify(cache));
  } catch {
    /* quota/storage unavailable */
  }
}

async function apiJson<T>(
  method: string,
  path: string,
  body?: Record<string, unknown>
): Promise<{ ok: true; json: T } | { ok: false; status: number; reason: string; network?: boolean }> {
  const token = getOwnerToken();
  const headers: Record<string, string> = { 'X-Owner-Token': token };
  if (body !== undefined) headers['content-type'] = 'application/json';
  try {
    const res = await fetch(path, {
      method,
      headers,
      body: body !== undefined ? JSON.stringify(body) : undefined
    });
    const text = await res.text();
    let json: Record<string, unknown> = {};
    try {
      json = JSON.parse(text) as Record<string, unknown>;
    } catch {
      /* non-JSON response */
    }
    if (!res.ok) {
      return {
        ok: false,
        status: res.status,
        reason: typeof json.reason === 'string' ? json.reason : `http_${res.status}`
      };
    }
    return { ok: true, json: json as T };
  } catch {
    return { ok: false, status: 0, reason: 'network_error', network: true };
  }
}

function recalcCounts(cache: LocalCoreCache): void {
  for (const p of cache.projects) {
    p.collectionCount = cache.collections.filter((c) => c.exhibitionId === p.id).length;
    p.itemCount = cache.items.filter((i) => i.exhibitionId === p.id).length;
  }
}

export async function listVenues(): Promise<CoreResult<ExhibitionVenue[]>> {
  const r = await apiJson<{ ok: boolean; venues: ExhibitionVenue[] }>('GET', '/api/exhibition-venues');
  if (!r.ok) {
    if (r.network) return { ok: true, data: readCache().venues, offline: true };
    return { ok: false, error: r.reason };
  }
  const venues = Array.isArray(r.json.venues) ? r.json.venues : [];
  const cache = readCache();
  cache.venues = venues;
  writeCache(cache);
  return { ok: true, data: venues };
}

export async function createVenue(input: { name: string; description?: string }): Promise<CoreResult<ExhibitionVenue>> {
  const r = await apiJson<{ ok: boolean; venue: ExhibitionVenue }>('POST', '/api/exhibition-venues', {
    name: input.name,
    description: input.description ?? ''
  });
  if (!r.ok) return { ok: false, error: r.reason, offline: r.network };
  const cache = readCache();
  cache.venues = [r.json.venue, ...cache.venues.filter((v) => v.id !== r.json.venue.id)];
  writeCache(cache);
  return { ok: true, data: r.json.venue };
}

export async function listProjects(): Promise<CoreResult<ExhibitionProject[]>> {
  const r = await apiJson<{ ok: boolean; exhibitions: ExhibitionProject[] }>('GET', '/api/exhibition-projects');
  if (!r.ok) {
    if (r.network) {
      const cache = readCache();
      recalcCounts(cache);
      return { ok: true, data: cache.projects, offline: true };
    }
    return { ok: false, error: r.reason };
  }
  const list = Array.isArray(r.json.exhibitions) ? r.json.exhibitions : [];
  const cache = readCache();
  cache.projects = list;
  writeCache(cache);
  return { ok: true, data: list };
}

export async function getProjectDetail(projectId: string): Promise<CoreResult<ExhibitionProjectDetail>> {
  const r = await apiJson<ExhibitionProjectDetail & { ok: boolean }>(
    'GET',
    `/api/exhibition-projects/${encodeURIComponent(projectId)}`
  );
  if (!r.ok) {
    if (r.network) {
      const cache = readCache();
      const exhibition = cache.projects.find((p) => p.id === projectId);
      if (exhibition) {
        return {
          ok: true,
          offline: true,
          data: {
            exhibition,
            collections: cache.collections.filter((c) => c.exhibitionId === projectId),
            items: cache.items.filter((i) => i.exhibitionId === projectId),
            isOwner: true
          }
        };
      }
    }
    return { ok: false, error: r.reason };
  }
  const cache = readCache();
  cache.projects = [r.json.exhibition, ...cache.projects.filter((p) => p.id !== projectId)];
  cache.collections = [...cache.collections.filter((c) => c.exhibitionId !== projectId), ...r.json.collections];
  cache.items = [...cache.items.filter((i) => i.exhibitionId !== projectId), ...r.json.items];
  writeCache(cache);
  return {
    ok: true,
    data: {
      exhibition: r.json.exhibition,
      collections: r.json.collections,
      items: r.json.items,
      isOwner: r.json.isOwner
    }
  };
}

export async function createProject(input: {
  title: string;
  subtitle?: string;
  description?: string;
  coverImage?: string;
  theme?: string;
  venueType: ExhibitionVenueType;
  spaceId?: string | null;
  venueId?: string | null;
  privacyScope?: CorePrivacyScope;
  publicationState?: CorePublicationState;
}): Promise<CoreResult<ExhibitionProject>> {
  const r = await apiJson<{ ok: boolean; exhibition: ExhibitionProject }>('POST', '/api/exhibition-projects', {
    title: input.title,
    subtitle: input.subtitle ?? '',
    description: input.description ?? '',
    coverImage: input.coverImage ?? '',
    theme: input.theme ?? '',
    venueType: input.venueType,
    spaceId: input.spaceId ?? null,
    venueId: input.venueId ?? null,
    privacyScope: input.privacyScope ?? 'PRIVATE',
    publicationState: input.publicationState ?? 'DRAFT'
  });
  if (!r.ok) return { ok: false, error: r.reason, offline: r.network };
  const cache = readCache();
  cache.projects = [r.json.exhibition, ...cache.projects.filter((p) => p.id !== r.json.exhibition.id)];
  writeCache(cache);
  return { ok: true, data: r.json.exhibition };
}

export async function updateProject(
  projectId: string,
  patch: Partial<{
    title: string;
    subtitle: string;
    description: string;
    coverImage: string;
    theme: string;
    privacyScope: CorePrivacyScope;
    publicationState: CorePublicationState;
  }>
): Promise<CoreResult<ExhibitionProject>> {
  const r = await apiJson<{ ok: boolean; exhibition: ExhibitionProject }>(
    'PUT',
    `/api/exhibition-projects/${encodeURIComponent(projectId)}`,
    patch as Record<string, unknown>
  );
  if (!r.ok) return { ok: false, error: r.reason, offline: r.network };
  const cache = readCache();
  cache.projects = [r.json.exhibition, ...cache.projects.filter((p) => p.id !== projectId)];
  writeCache(cache);
  return { ok: true, data: r.json.exhibition };
}

export async function deleteProject(projectId: string): Promise<CoreResult<string>> {
  const r = await apiJson<{ ok: boolean; deleted: string }>(
    'DELETE',
    `/api/exhibition-projects/${encodeURIComponent(projectId)}`
  );
  if (!r.ok) return { ok: false, error: r.reason, offline: r.network };
  const cache = readCache();
  cache.projects = cache.projects.filter((p) => p.id !== projectId);
  cache.collections = cache.collections.filter((c) => c.exhibitionId !== projectId);
  cache.items = cache.items.filter((i) => i.exhibitionId !== projectId);
  writeCache(cache);
  return { ok: true, data: projectId };
}

export async function createProjectCollection(
  projectId: string,
  input: { name: string; description?: string; sortOrder?: number }
): Promise<CoreResult<ProjectCollection>> {
  const r = await apiJson<{ ok: boolean; collection: ProjectCollection }>(
    'POST',
    `/api/exhibition-projects/${encodeURIComponent(projectId)}/collections`,
    { name: input.name, description: input.description ?? '', sortOrder: input.sortOrder }
  );
  if (!r.ok) return { ok: false, error: r.reason, offline: r.network };
  const cache = readCache();
  cache.collections = [...cache.collections, r.json.collection];
  recalcCounts(cache);
  writeCache(cache);
  return { ok: true, data: r.json.collection };
}

export async function updateProjectCollection(
  projectId: string,
  colId: string,
  patch: Partial<{ name: string; description: string; sortOrder: number }>
): Promise<CoreResult<ProjectCollection>> {
  const r = await apiJson<{ ok: boolean; collection: ProjectCollection }>(
    'PUT',
    `/api/exhibition-projects/${encodeURIComponent(projectId)}/collections/${encodeURIComponent(colId)}`,
    patch as Record<string, unknown>
  );
  if (!r.ok) return { ok: false, error: r.reason, offline: r.network };
  const cache = readCache();
  cache.collections = cache.collections.map((c) => (c.id === colId ? r.json.collection : c));
  writeCache(cache);
  return { ok: true, data: r.json.collection };
}

export async function reorderProjectCollections(projectId: string, ids: string[]): Promise<CoreResult<string[]>> {
  const r = await apiJson<{ ok: boolean; ordered: string[] }>(
    'PUT',
    `/api/exhibition-projects/${encodeURIComponent(projectId)}/collections/reorder`,
    { ids }
  );
  if (!r.ok) return { ok: false, error: r.reason, offline: r.network };
  const cache = readCache();
  const orderMap = new Map(ids.map((id, idx) => [id, idx]));
  cache.collections = cache.collections
    .map((c) => (c.exhibitionId === projectId && orderMap.has(c.id) ? { ...c, sortOrder: orderMap.get(c.id)! } : c))
    .sort((a, b) => a.sortOrder - b.sortOrder);
  writeCache(cache);
  return { ok: true, data: r.json.ordered };
}

export async function deleteProjectCollection(projectId: string, colId: string): Promise<CoreResult<string>> {
  const r = await apiJson<{ ok: boolean; deleted: string }>(
    'DELETE',
    `/api/exhibition-projects/${encodeURIComponent(projectId)}/collections/${encodeURIComponent(colId)}`
  );
  if (!r.ok) return { ok: false, error: r.reason, offline: r.network };
  const cache = readCache();
  cache.collections = cache.collections.filter((c) => c.id !== colId);
  cache.items = cache.items.map((i) => (i.collectionId === colId ? { ...i, collectionId: null } : i));
  recalcCounts(cache);
  writeCache(cache);
  return { ok: true, data: colId };
}

export async function attachProjectItem(
  projectId: string,
  input: {
    sourceType: CoreSourceType;
    sourceId: string;
    sourceLabel?: string;
    sourcePrivacy?: 'public' | 'private';
    collectionId?: string | null;
  }
): Promise<CoreResult<ProjectItem>> {
  const r = await apiJson<{ ok: boolean; item: ProjectItem }>(
    'POST',
    `/api/exhibition-projects/${encodeURIComponent(projectId)}/items`,
    input as Record<string, unknown>
  );
  if (!r.ok) return { ok: false, error: r.reason, offline: r.network };
  const cache = readCache();
  cache.items = [...cache.items, r.json.item];
  recalcCounts(cache);
  writeCache(cache);
  return { ok: true, data: r.json.item };
}

export async function updateProjectItem(
  projectId: string,
  itemId: string,
  patch: Partial<{ collectionId: string | null; sortOrder: number }>
): Promise<CoreResult<ProjectItem>> {
  const r = await apiJson<{ ok: boolean; item: ProjectItem }>(
    'PUT',
    `/api/exhibition-projects/${encodeURIComponent(projectId)}/items/${encodeURIComponent(itemId)}`,
    patch as Record<string, unknown>
  );
  if (!r.ok) return { ok: false, error: r.reason, offline: r.network };
  const cache = readCache();
  cache.items = cache.items.map((i) => (i.id === itemId ? r.json.item : i));
  writeCache(cache);
  return { ok: true, data: r.json.item };
}

export async function detachProjectItem(projectId: string, itemId: string): Promise<CoreResult<string>> {
  const r = await apiJson<{ ok: boolean; deleted: string }>(
    'DELETE',
    `/api/exhibition-projects/${encodeURIComponent(projectId)}/items/${encodeURIComponent(itemId)}`
  );
  if (!r.ok) return { ok: false, error: r.reason, offline: r.network };
  const cache = readCache();
  cache.items = cache.items.filter((i) => i.id !== itemId);
  recalcCounts(cache);
  writeCache(cache);
  return { ok: true, data: itemId };
}
