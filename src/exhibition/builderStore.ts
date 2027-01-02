/**
 * Reading Atlas — Phase 2: 3D Exhibition Builder API & localStorage fallback store.
 */
import { getOwnerToken } from '../sync/cloudSync';
import { BUILDER_STORAGE_KEY, type BuilderPlacement } from './builderTypes';

export interface BuilderStoreResult<T> {
  ok: boolean;
  data?: T;
  error?: string;
  offline?: boolean;
}

type CacheMap = Record<string, BuilderPlacement[]>;

function readAllCache(): CacheMap {
  try {
    const raw = localStorage.getItem(BUILDER_STORAGE_KEY);
    if (!raw) return {};
    const parsed = JSON.parse(raw) as unknown;
    return parsed && typeof parsed === 'object' ? (parsed as CacheMap) : {};
  } catch {
    return {};
  }
}

function writeProjectCache(projectId: string, placements: BuilderPlacement[]): void {
  try {
    const all = readAllCache();
    all[projectId] = placements;
    localStorage.setItem(BUILDER_STORAGE_KEY, JSON.stringify(all));
  } catch {
    /* ignore storage quota */
  }
}

export async function loadLayout(projectId: string, shareSlug?: string): Promise<BuilderStoreResult<BuilderPlacement[]>> {
  const headers: Record<string, string> = { 'X-Owner-Token': getOwnerToken() };
  if (shareSlug) headers['X-Share-Slug'] = shareSlug;
  const qs = shareSlug ? `?share=${encodeURIComponent(shareSlug)}` : '';
  try {
    const res = await fetch(`/api/exhibition-projects/${encodeURIComponent(projectId)}/layout${qs}`, {
      method: 'GET',
      headers
    });
    if (!res.ok) {
      const cached = readAllCache()[projectId];
      if (cached && res.status >= 500) return { ok: true, data: cached, offline: true };
      return { ok: false, error: `http_${res.status}` };
    }
    const json = (await res.json()) as { ok?: boolean; placements?: BuilderPlacement[] };
    const list = Array.isArray(json.placements) ? json.placements : [];
    writeProjectCache(projectId, list);
    return { ok: true, data: list };
  } catch {
    return { ok: true, data: readAllCache()[projectId] ?? [], offline: true };
  }
}

export async function saveLayout(
  projectId: string,
  placements: BuilderPlacement[]
): Promise<BuilderStoreResult<BuilderPlacement[]>> {
  writeProjectCache(projectId, placements);
  try {
    const res = await fetch(`/api/exhibition-projects/${encodeURIComponent(projectId)}/layout`, {
      method: 'PUT',
      headers: {
        'content-type': 'application/json',
        'X-Owner-Token': getOwnerToken()
      },
      body: JSON.stringify({ placements })
    });
    if (!res.ok) {
      const text = await res.text();
      let reason = `http_${res.status}`;
      try {
        const j = JSON.parse(text) as { reason?: string };
        if (j.reason) reason = j.reason;
      } catch {
        /* ignore */
      }
      return { ok: false, error: reason };
    }
    const json = (await res.json()) as { ok?: boolean; placements?: BuilderPlacement[] };
    const saved = Array.isArray(json.placements) ? json.placements : placements;
    writeProjectCache(projectId, saved);
    return { ok: true, data: saved };
  } catch {
    return { ok: true, data: placements, offline: true };
  }
}

export async function deletePlacement(projectId: string, placementId: string): Promise<BuilderStoreResult<string>> {
  const cached = readAllCache()[projectId] ?? [];
  writeProjectCache(
    projectId,
    cached.filter((p) => p.id !== placementId)
  );
  try {
    const res = await fetch(
      `/api/exhibition-projects/${encodeURIComponent(projectId)}/layout/${encodeURIComponent(placementId)}`,
      {
        method: 'DELETE',
        headers: { 'X-Owner-Token': getOwnerToken() }
      }
    );
    if (!res.ok) return { ok: false, error: `http_${res.status}` };
    return { ok: true, data: placementId };
  } catch {
    return { ok: true, data: placementId, offline: true };
  }
}
