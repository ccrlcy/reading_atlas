import { getFurnitureSpec } from './FurnitureCatalog';
import {
  checkPlacementValid,
  clampPositionToBounds,
  findValidSpawnPosition,
  snapCoord
} from './FurniturePlacement';
import {
  getRoomBounds,
  type FurniturePlacement,
  type FurnitureType,
  type LibrarySpace,
  type RoomBounds,
  type SpaceLayout
} from './LibrarySpace';
import type { LibrarySpaceManager } from './LibrarySpaceManager';

export interface EditorStateSnapshot {
  spaceId: string;
  placements: FurniturePlacement[];
  selectedId: string | null;
  selectedPlacement: FurniturePlacement | null;
  selectedValid: boolean;
  gridSnap: boolean;
  isDirty: boolean;
}

export type EditorListener = (snapshot: EditorStateSnapshot) => void;

export class FurnitureEditor {
  private readonly manager: LibrarySpaceManager;
  private readonly initialLayout: SpaceLayout | null;
  private space: LibrarySpace;
  private bounds: RoomBounds;
  private placements: FurniturePlacement[] = [];
  private savedSnapshot: FurniturePlacement[] = [];
  private selectedId: string | null = null;
  private gridSnap = true;
  private isDirty = false;
  private readonly listeners = new Set<EditorListener>();

  /**
   * `initialLayout` lets a read-only shared visit (`/?room=<slug>`) render furniture
   * for a room that is not in local storage. When omitted, the store is used as before.
   */
  constructor(manager: LibrarySpaceManager, space: LibrarySpace, initialLayout: SpaceLayout | null = null) {
    this.manager = manager;
    this.space = space;
    this.bounds = getRoomBounds(space.type);
    this.initialLayout = initialLayout;
    this.reloadFromStore();
  }

  reloadFromStore(): void {
    const layout = this.initialLayout ?? this.manager.getLayout(this.space.id);
    const list = layout ? layout.placements.map((p) => ({ ...p })) : [];
    this.placements = list;
    this.savedSnapshot = list.map((p) => ({ ...p }));
    this.selectedId = null;
    this.isDirty = false;
    this.emit();
  }

  getBounds(): RoomBounds {
    return this.bounds;
  }

  getSpace(): LibrarySpace {
    return this.space;
  }

  getSnapshot(): EditorStateSnapshot {
    const selectedPlacement = this.placements.find((p) => p.id === this.selectedId) ?? null;
    const selectedValid = selectedPlacement
      ? checkPlacementValid(selectedPlacement, this.placements, this.bounds).valid
      : true;
    return {
      spaceId: this.space.id,
      placements: this.placements.map((p) => ({ ...p })),
      selectedId: this.selectedId,
      selectedPlacement: selectedPlacement ? { ...selectedPlacement } : null,
      selectedValid,
      gridSnap: this.gridSnap,
      isDirty: this.isDirty
    };
  }

  subscribe(fn: EditorListener): () => void {
    this.listeners.add(fn);
    return () => this.listeners.delete(fn);
  }

  setGridSnap(enabled: boolean): void {
    this.gridSnap = enabled;
    this.emit();
  }

  select(id: string | null): void {
    if (this.selectedId === id) return;
    this.selectedId = id && this.placements.some((p) => p.id === id) ? id : null;
    this.emit();
  }

  addFurniture(type: FurnitureType): FurniturePlacement {
    const spec = getFurnitureSpec(type);
    const pos = findValidSpawnPosition(type, this.placements, this.bounds, this.space.id);
    const item: FurniturePlacement = {
      id: `fp_${Date.now().toString(36).slice(-4)}${Math.random().toString(36).slice(2, 6)}`,
      spaceId: this.space.id,
      furnitureType: type,
      positionX: pos.x,
      positionY: 0,
      positionZ: pos.z,
      rotationY: 0,
      scaleX: spec.defaultScale,
      scaleY: spec.defaultScale,
      scaleZ: spec.defaultScale
    };
    this.placements.push(item);
    this.selectedId = item.id;
    this.isDirty = true;
    this.emit();
    return { ...item };
  }

  moveSelected(rawX: number, rawZ: number): boolean {
    const item = this.placements.find((p) => p.id === this.selectedId);
    if (!item) return false;
    const x = this.gridSnap ? snapCoord(rawX, this.bounds.gridStep) : rawX;
    const z = this.gridSnap ? snapCoord(rawZ, this.bounds.gridStep) : rawZ;
    const clamped = clampPositionToBounds(
      item.furnitureType,
      x,
      z,
      item.rotationY,
      item.scaleX,
      item.scaleZ,
      this.bounds
    );
    const candidate: FurniturePlacement = {
      ...item,
      positionX: Number(clamped.x.toFixed(3)),
      positionZ: Number(clamped.z.toFixed(3))
    };
    const check = checkPlacementValid(candidate, this.placements, this.bounds);
    if (!check.valid) return false;

    item.positionX = candidate.positionX;
    item.positionZ = candidate.positionZ;
    this.isDirty = true;
    this.emit();
    return true;
  }

  rotateSelected(deltaRad: number): boolean {
    const item = this.placements.find((p) => p.id === this.selectedId);
    if (!item) return false;
    const nextRot = item.rotationY + deltaRad;
    const clamped = clampPositionToBounds(
      item.furnitureType,
      item.positionX,
      item.positionZ,
      nextRot,
      item.scaleX,
      item.scaleZ,
      this.bounds
    );
    const candidate: FurniturePlacement = {
      ...item,
      positionX: Number(clamped.x.toFixed(3)),
      positionZ: Number(clamped.z.toFixed(3)),
      rotationY: Number(nextRot.toFixed(4))
    };
    const check = checkPlacementValid(candidate, this.placements, this.bounds);
    if (!check.valid) return false;

    item.positionX = candidate.positionX;
    item.positionZ = candidate.positionZ;
    item.rotationY = candidate.rotationY;
    this.isDirty = true;
    this.emit();
    return true;
  }

  setSelectedScale(uniformScale: number): boolean {
    const item = this.placements.find((p) => p.id === this.selectedId);
    if (!item) return false;
    const spec = getFurnitureSpec(item.furnitureType);
    const s = Number(Math.max(spec.minScale, Math.min(spec.maxScale, uniformScale)).toFixed(3));
    const clamped = clampPositionToBounds(
      item.furnitureType,
      item.positionX,
      item.positionZ,
      item.rotationY,
      s,
      s,
      this.bounds
    );
    const candidate: FurniturePlacement = {
      ...item,
      positionX: Number(clamped.x.toFixed(3)),
      positionZ: Number(clamped.z.toFixed(3)),
      scaleX: s,
      scaleY: s,
      scaleZ: s
    };
    const check = checkPlacementValid(candidate, this.placements, this.bounds);
    if (!check.valid) return false;

    item.positionX = candidate.positionX;
    item.positionZ = candidate.positionZ;
    item.scaleX = s;
    item.scaleY = s;
    item.scaleZ = s;
    this.isDirty = true;
    this.emit();
    return true;
  }

  deleteSelected(): boolean {
    if (!this.selectedId) return false;
    const idx = this.placements.findIndex((p) => p.id === this.selectedId);
    if (idx < 0) return false;
    this.placements.splice(idx, 1);
    this.selectedId = null;
    this.isDirty = true;
    this.emit();
    return true;
  }

  save(): boolean {
    const saved = this.manager.saveLayout(this.space.id, this.placements);
    if (!saved) return false;
    this.placements = saved.placements.map((p) => ({ ...p }));
    this.savedSnapshot = saved.placements.map((p) => ({ ...p }));
    this.isDirty = false;
    this.emit();
    return true;
  }

  cancel(): void {
    this.placements = this.savedSnapshot.map((p) => ({ ...p }));
    this.selectedId = null;
    this.isDirty = false;
    this.emit();
  }

  private emit(): void {
    const snap = this.getSnapshot();
    this.listeners.forEach((fn) => fn(snap));
  }
}
