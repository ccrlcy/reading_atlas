import {
  getRoomBounds,
  isValidSpaceType,
  isValidThemeId,
  isValidVisibility,
  sanitizeSpaceDescription,
  sanitizeSpaceName,
  type LibrarySpace,
  type SpaceLayout
} from './LibrarySpace';
import { sanitizeSpaceLayout } from './FurniturePlacement';

export const PERSONAL_SPACES_STORAGE_KEY = 'reading_atlas_spaces_v1';
export const SPACES_SCHEMA_VERSION = 1;

export interface PersistedSpacesEnvelope {
  version: number;
  ownerId: string;
  spaces: Record<string, LibrarySpace>;
  layouts: Record<string, SpaceLayout>;
  updatedAt: string;
}

/**
 * Storage adapter interface so localStorage can be swapped for Cloudflare Workers + D1
 * without changing LibrarySpaceManager or UI code.
 * TODO: Implement WorkersD1SpaceAdapter when authentication & backend D1 APIs are added.
 */
export interface SpaceStorageAdapter {
  getOwnerId(): string;
  loadAllSpaces(): LibrarySpace[];
  getSpace(spaceId: string): LibrarySpace | null;
  saveSpace(space: LibrarySpace): void;
  deleteSpace(spaceId: string): void;
  loadLayout(space: LibrarySpace): SpaceLayout;
  saveLayout(layout: SpaceLayout): void;
}

function generateOwnerId(): string {
  const rand = Math.random().toString(36).slice(2, 10);
  return `reader_${rand}`;
}

function sanitizeSpaceRecord(raw: unknown): LibrarySpace | null {
  if (!raw || typeof raw !== 'object') return null;
  const r = raw as Partial<LibrarySpace>;
  if (typeof r.id !== 'string' || !r.id.trim()) return null;
  const name = sanitizeSpaceName(r.name);
  if (!name) return null;
  const now = new Date().toISOString();
  return {
    id: r.id.replace(/[^a-zA-Z0-9_-]/g, '').slice(0, 48),
    ownerId: typeof r.ownerId === 'string' && r.ownerId.trim() ? r.ownerId : 'reader_local',
    type: isValidSpaceType(r.type) ? r.type : 'standalone',
    name,
    description: sanitizeSpaceDescription(r.description),
    themeId: isValidThemeId(r.themeId) ? r.themeId : 'classic-library',
    visibility: isValidVisibility(r.visibility) ? r.visibility : 'PRIVATE',
    createdAt: typeof r.createdAt === 'string' ? r.createdAt : now,
    updatedAt: typeof r.updatedAt === 'string' ? r.updatedAt : now
  };
}

export class LocalStorageSpaceAdapter implements SpaceStorageAdapter {
  private memory: PersistedSpacesEnvelope | null = null;
  private readonly key: string;

  constructor(key = PERSONAL_SPACES_STORAGE_KEY) {
    this.key = key;
  }

  private canUseStorage(): boolean {
    try {
      return typeof window !== 'undefined' && !!window.localStorage;
    } catch {
      return false;
    }
  }

  private loadEnvelope(): PersistedSpacesEnvelope {
    if (this.memory) return this.memory;
    const now = new Date().toISOString();
    let envelope: PersistedSpacesEnvelope = {
      version: SPACES_SCHEMA_VERSION,
      ownerId: generateOwnerId(),
      spaces: {},
      layouts: {},
      updatedAt: now
    };

    if (this.canUseStorage()) {
      try {
        const rawText = window.localStorage.getItem(this.key);
        if (rawText) {
          const parsed = JSON.parse(rawText) as Partial<PersistedSpacesEnvelope>;
          if (parsed && typeof parsed === 'object') {
            if (typeof parsed.ownerId === 'string' && parsed.ownerId.trim()) {
              envelope.ownerId = parsed.ownerId.replace(/[^a-zA-Z0-9_-]/g, '').slice(0, 40);
            }
            if (parsed.spaces && typeof parsed.spaces === 'object') {
              for (const [id, item] of Object.entries(parsed.spaces)) {
                const clean = sanitizeSpaceRecord(item);
                if (clean) envelope.spaces[id] = clean;
              }
            }
            if (parsed.layouts && typeof parsed.layouts === 'object') {
              for (const [id, layoutRaw] of Object.entries(parsed.layouts)) {
                const space = envelope.spaces[id];
                const bounds = getRoomBounds(space?.type ?? 'standalone');
                envelope.layouts[id] = sanitizeSpaceLayout(layoutRaw, id, bounds);
              }
            }
            if (typeof parsed.updatedAt === 'string') {
              envelope.updatedAt = parsed.updatedAt;
            }
          }
        }
      } catch {
        /* Corrupted JSON — recover safely with empty envelope */
      }
    }

    this.memory = envelope;
    this.persistEnvelope(envelope);
    return envelope;
  }

  private persistEnvelope(env: PersistedSpacesEnvelope): void {
    env.updatedAt = new Date().toISOString();
    this.memory = env;
    if (this.canUseStorage()) {
      try {
        window.localStorage.setItem(this.key, JSON.stringify(env));
      } catch {
        /* Storage full or blocked — keep in-memory copy */
      }
    }
  }

  getOwnerId(): string {
    return this.loadEnvelope().ownerId;
  }

  loadAllSpaces(): LibrarySpace[] {
    const env = this.loadEnvelope();
    return Object.values(env.spaces).sort((a, b) => b.updatedAt.localeCompare(a.updatedAt));
  }

  getSpace(spaceId: string): LibrarySpace | null {
    return this.loadEnvelope().spaces[spaceId] ?? null;
  }

  saveSpace(space: LibrarySpace): void {
    const env = this.loadEnvelope();
    env.spaces[space.id] = { ...space };
    this.persistEnvelope(env);
  }

  deleteSpace(spaceId: string): void {
    const env = this.loadEnvelope();
    delete env.spaces[spaceId];
    delete env.layouts[spaceId];
    this.persistEnvelope(env);
  }

  loadLayout(space: LibrarySpace): SpaceLayout {
    const env = this.loadEnvelope();
    const bounds = getRoomBounds(space.type);
    const existing = env.layouts[space.id];
    if (existing) {
      return sanitizeSpaceLayout(existing, space.id, bounds);
    }
    return {
      spaceId: space.id,
      version: 1,
      placements: [],
      updatedAt: space.updatedAt
    };
  }

  saveLayout(layout: SpaceLayout): void {
    const env = this.loadEnvelope();
    const space = env.spaces[layout.spaceId];
    const bounds = getRoomBounds(space?.type ?? 'standalone');
    const clean = sanitizeSpaceLayout(layout, layout.spaceId, bounds);
    clean.updatedAt = new Date().toISOString();
    env.layouts[layout.spaceId] = clean;
    if (space) {
      space.updatedAt = clean.updatedAt;
    }
    this.persistEnvelope(env);
  }
}
