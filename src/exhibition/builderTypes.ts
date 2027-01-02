/**
 * Reading Atlas — Phase 2: 3D Exhibition Builder types and bounds.
 */
import type { ExhibitionDisplayKind } from './types';
import type { CoreSourceType } from './coreTypes';

export const GALLERY_HALF_W = 5.6;
export const GALLERY_HALF_D = 4.6;
export const GALLERY_HEIGHT = 4.4;

export const BUILDER_POS_MIN = -5.0;
export const BUILDER_POS_MAX = 5.0;
export const BUILDER_Y_MIN = 0;
export const BUILDER_Y_MAX = 3.2;
export const BUILDER_SCALE_MIN = 0.5;
export const BUILDER_SCALE_MAX = 2.0;
export const BUILDER_GRID_STEP = 0.25;
export const BUILDER_ROT_STEP = Math.PI / 12; // 15 deg

export interface BuilderPlacement {
  id: string;
  exhibitionId: string;
  itemId: string;
  displayKind: ExhibitionDisplayKind;
  posX: number;
  posY: number;
  posZ: number;
  rotY: number;
  scale: number;
  sortOrder: number;
  sourceType?: CoreSourceType;
  sourceId?: string;
  sourceLabel?: string;
}

export const BUILDER_STORAGE_KEY = 'reading_atlas_exhibition_builder_v1';

export function clamp(n: number, min: number, max: number): number {
  return Math.max(min, Math.min(max, n));
}

export function snapToGrid(n: number, step = BUILDER_GRID_STEP): number {
  return Number((Math.round(n / step) * step).toFixed(3));
}

export function clampPlacement(p: BuilderPlacement, gridSnap = false): BuilderPlacement {
  const x = clamp(p.posX, -GALLERY_HALF_W + 0.6, GALLERY_HALF_W - 0.6);
  const z = clamp(p.posZ, -GALLERY_HALF_D + 0.6, GALLERY_HALF_D - 0.6);
  const y = clamp(p.posY, BUILDER_Y_MIN, BUILDER_Y_MAX);
  const scale = Number(clamp(p.scale, BUILDER_SCALE_MIN, BUILDER_SCALE_MAX).toFixed(2));
  const rotY = Number(clamp(p.rotY, -Math.PI * 2, Math.PI * 2).toFixed(4));
  return {
    ...p,
    posX: gridSnap ? snapToGrid(x) : Number(x.toFixed(3)),
    posY: gridSnap ? snapToGrid(y) : Number(y.toFixed(3)),
    posZ: gridSnap ? snapToGrid(z) : Number(z.toFixed(3)),
    rotY,
    scale
  };
}

export function defaultDisplayKindForSource(sourceType: CoreSourceType): ExhibitionDisplayKind {
  switch (sourceType) {
    case 'BOOK':
      return 'bookshelf';
    case 'QUOTE':
      return 'frame';
    case 'WRITING':
      return 'writing_frame';
    case 'JOURNAL':
      return 'lectern';
    case 'OBJECT':
      return 'display_table';
    default:
      return 'frame';
  }
}

export function makePlacementId(): string {
  const rand = Math.random().toString(36).slice(2, 10);
  return `plc_${rand}${Date.now().toString(36).slice(-4)}`;
}
