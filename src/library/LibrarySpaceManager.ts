import {
  getRoomBounds,
  isValidThemeId,
  isValidVisibility,
  sanitizeSpaceDescription,
  sanitizeSpaceName,
  type CreateSpaceInput,
  type LibrarySpace,
  type SpaceLayout,
  type SpaceType,
  type UpdateSpaceInput
} from './LibrarySpace';
import { createSpaceAndStarterLayout } from './LibrarySpaceFactory';
import { sanitizeSpaceLayout } from './FurniturePlacement';
import { LocalStorageSpaceAdapter, type SpaceStorageAdapter } from './LibrarySpaceStore';
import { canEditSpace } from './SpacePermissions';

export type SpaceManagerListener = (spaces: LibrarySpace[]) => void;

export class LibrarySpaceManager {
  private readonly adapter: SpaceStorageAdapter;
  private readonly listeners = new Set<SpaceManagerListener>();

  constructor(adapter: SpaceStorageAdapter = new LocalStorageSpaceAdapter()) {
    this.adapter = adapter;
  }

  getOwnerId(): string {
    return this.adapter.getOwnerId();
  }

  listSpaces(type?: SpaceType): LibrarySpace[] {
    const all = this.adapter.loadAllSpaces();
    return type ? all.filter((s) => s.type === type) : all;
  }

  getSpace(spaceId: string): LibrarySpace | null {
    return this.adapter.getSpace(spaceId);
  }

  createSpace(input: CreateSpaceInput): { space: LibrarySpace; layout: SpaceLayout } {
    const created = createSpaceAndStarterLayout(input, this.getOwnerId());
    this.adapter.saveSpace(created.space);
    this.adapter.saveLayout(created.layout);
    this.emit();
    return created;
  }

  updateSpaceMeta(spaceId: string, patch: UpdateSpaceInput): LibrarySpace | null {
    const existing = this.adapter.getSpace(spaceId);
    if (!existing) return null;
    if (!canEditSpace(existing, this.getOwnerId())) return null;

    const nextName =
      patch.name !== undefined ? sanitizeSpaceName(patch.name) || existing.name : existing.name;
    const nextDesc =
      patch.description !== undefined
        ? sanitizeSpaceDescription(patch.description)
        : existing.description;
    const nextTheme = isValidThemeId(patch.themeId) ? patch.themeId : existing.themeId;
    const nextVis = isValidVisibility(patch.visibility) ? patch.visibility : existing.visibility;

    const updated: LibrarySpace = {
      ...existing,
      name: nextName,
      description: nextDesc,
      themeId: nextTheme,
      visibility: nextVis,
      updatedAt: new Date().toISOString()
    };
    this.adapter.saveSpace(updated);
    this.emit();
    return updated;
  }

  /**
   * Inserts or replaces a space bundle pulled from the cloud backup, re-owned by
   * this device's local owner id. Used only by cloud restore — never overwrites a
   * newer local copy (callers compare `updatedAt` first).
   */
  upsertBundle(space: LibrarySpace, layout?: SpaceLayout | null): LibrarySpace {
    const cleanSpace: LibrarySpace = { ...space, ownerId: this.getOwnerId() };
    this.adapter.saveSpace(cleanSpace);
    if (layout) {
      const bounds = getRoomBounds(cleanSpace.type);
      const cleanLayout = sanitizeSpaceLayout(layout, cleanSpace.id, bounds);
      this.adapter.saveLayout(cleanLayout);
    }
    this.emit();
    return cleanSpace;
  }

  deleteSpace(spaceId: string): boolean {
    const existing = this.adapter.getSpace(spaceId);
    if (!existing) return false;
    if (!canEditSpace(existing, this.getOwnerId())) return false;
    this.adapter.deleteSpace(spaceId);
    this.emit();
    return true;
  }

  getLayout(spaceId: string): SpaceLayout | null {
    const space = this.adapter.getSpace(spaceId);
    if (!space) return null;
    return this.adapter.loadLayout(space);
  }

  saveLayout(spaceId: string, placements: SpaceLayout['placements']): SpaceLayout | null {
    const space = this.adapter.getSpace(spaceId);
    if (!space) return null;
    if (!canEditSpace(space, this.getOwnerId())) return null;

    const prev = this.adapter.loadLayout(space);
    const bounds = getRoomBounds(space.type);
    const nextLayout = sanitizeSpaceLayout(
      {
        spaceId: space.id,
        version: (prev.version || 1) + 1,
        placements,
        updatedAt: new Date().toISOString()
      },
      space.id,
      bounds
    );
    this.adapter.saveLayout(nextLayout);
    this.emit();
    return nextLayout;
  }

  subscribe(fn: SpaceManagerListener): () => void {
    this.listeners.add(fn);
    return () => this.listeners.delete(fn);
  }

  private emit(): void {
    const list = this.listSpaces();
    this.listeners.forEach((fn) => fn(list));
  }
}
