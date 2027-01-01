/**
 * Reading Atlas — Personal Exhibition slot geometry (PR #15).
 *
 * Slots are semantic keys stored on the exhibition row (`slot_key`). Their 3D
 * placement is derived deterministically from the current room layout so exhibits
 * never collide with furniture, the window, the door or wall sconces:
 *
 *   bookshelf : `shelf-1` … `shelf-4`  — cloth-bound book standing face-out on a
 *                                         bookshelf's top book row (2 per bookshelf)
 *   frame     : `wall-north` · `wall-east` · `wall-west` · `wall-south`
 *                                       — framed writing centered in the widest free
 *                                         span of that wall (single slot per wall)
 *   lectern   : `lectern-main`         — walnut & brass lectern near the room's open
 *                                         side, turned toward the room center
 *
 * Pure math only (no three.js) so the store, the manager UI and the 3D scene can
 * all resolve the exact same transforms.
 */
import { getRoomBounds, type FurniturePlacement, type SpaceType } from '../library/LibrarySpace';
import { getRotatedHalfExtents } from '../library/FurniturePlacement';
import type { ExhibitionPosition, ExhibitionType } from './types';

export type WallSide = 'north' | 'south' | 'east' | 'west';

export const FRAME_WIDTH = 0.64;
export const FRAME_HEIGHT = 0.78;
export const FRAME_CENTER_Y = 1.55;

export const BOOK_WIDTH = 0.17;
export const BOOK_HEIGHT = 0.3;
export const BOOK_DEPTH = 0.115;
/** Top of the 4th shelf board inside the built bookshelf (`shelfYs[3] = 1.48` + half board). */
export const SHELF_ROW_TOP_Y = 1.4975;
export const SHELF_BOOK_OFFSETS_X = [-0.08, 0.1];
export const SHELF_BOOK_OFFSET_Z = 0.16;
export const MAX_SHELF_SLOTS = 4;

const FRAME_WALL_ORDER: WallSide[] = ['east', 'west', 'south', 'north'];

export interface SlotOption {
  key: string;
  type: ExhibitionType;
  labelKo: string;
  available: boolean;
  /** Korean hint shown when the slot is unavailable in the current layout. */
  unavailableReason?: string;
}

export type ResolvedExhibitionPlacement =
  | {
      kind: 'shelf';
      placement: FurniturePlacement;
      local: { x: number; y: number; z: number };
    }
  | { kind: 'frame'; wall: WallSide; position: ExhibitionPosition }
  | { kind: 'lectern'; position: ExhibitionPosition };

export function bookshelfPlacements(placements: FurniturePlacement[]): FurniturePlacement[] {
  return placements
    .filter((p) => p.furnitureType === 'bookshelf')
    .sort((a, b) => a.positionX - b.positionX || a.id.localeCompare(b.id));
}

function subtractSpan(span: [number, number], cuts: Array<[number, number]>): Array<[number, number]> {
  let result: Array<[number, number]> = [span];
  for (const [c0, c1] of cuts) {
    const next: Array<[number, number]> = [];
    for (const [s0, s1] of result) {
      if (c1 <= s0 || c0 >= s1) {
        next.push([s0, s1]);
        continue;
      }
      if (c0 > s0) next.push([s0, c0]);
      if (c1 < s1) next.push([c1, s1]);
    }
    result = next;
  }
  return result.filter(([a, b]) => b - a > 0.01);
}

/** Free spans (world coordinate along the wall) wide enough for one framed writing. */
export function wallFreeSpans(wall: WallSide, type: SpaceType, placements: FurniturePlacement[]): Array<[number, number]> {
  const bounds = getRoomBounds(type);
  const hw = bounds.halfWidth;
  const hd = bounds.halfDepth;
  const isRoom = type === 'room';
  const margin = 0.35;
  const cuts: Array<[number, number]> = [];
  let lo: number;
  let hi: number;

  if (wall === 'north' || wall === 'south') {
    lo = -(hw - margin);
    hi = hw - margin;
    if (wall === 'north') {
      const windowHalf = (isRoom ? 1.85 : 2.5) / 2 + 0.45;
      cuts.push([-windowHalf, windowHalf]);
    }
    const sconceX = Math.min(1.9, hw * 0.56);
    for (const sx of [-sconceX, sconceX]) cuts.push([sx - 0.22, sx + 0.22]);
  } else {
    lo = -(hd - margin);
    hi = hd - margin;
    if (wall === 'west') {
      const doorZ = hd * 0.48;
      cuts.push([doorZ - 0.8, doorZ + 0.8]);
    }
    const sconceAlong = wall === 'west' ? -hd * 0.3 : 0;
    cuts.push([sconceAlong - 0.22, sconceAlong + 0.22]);
  }

  /* Tall furniture standing close to the wall reserves its footprint. */
  for (const p of placements) {
    if (p.furnitureType === 'rug') continue;
    const { halfX, halfZ } = getRotatedHalfExtents(p.furnitureType, p.rotationY, p.scaleX, p.scaleZ);
    const pad = 0.12;
    if (wall === 'north' && p.positionZ + halfZ < -hd + 0.85) {
      cuts.push([p.positionX - halfX - pad, p.positionX + halfX + pad]);
    } else if (wall === 'south' && p.positionZ - halfZ > hd - 0.85) {
      cuts.push([p.positionX - halfX - pad, p.positionX + halfX + pad]);
    } else if (wall === 'west' && p.positionX - halfX < -hw + 0.85) {
      cuts.push([p.positionZ - halfZ - pad, p.positionZ + halfZ + pad]);
    } else if (wall === 'east' && p.positionX + halfX > hw - 0.85) {
      cuts.push([p.positionZ - halfZ - pad, p.positionZ + halfZ + pad]);
    }
  }

  return subtractSpan([lo, hi], cuts).filter(([a, b]) => b - a >= FRAME_WIDTH + 0.14);
}

function widestSpan(spans: Array<[number, number]>): [number, number] | null {
  let best: [number, number] | null = null;
  for (const s of spans) {
    if (!best || s[1] - s[0] > best[1] - best[0]) best = s;
  }
  return best;
}

export function wallSlotPosition(wall: WallSide, type: SpaceType, placements: FurniturePlacement[]): ExhibitionPosition | null {
  const span = widestSpan(wallFreeSpans(wall, type, placements));
  if (!span) return null;
  const bounds = getRoomBounds(type);
  const along = (span[0] + span[1]) / 2;
  switch (wall) {
    case 'north':
      return { x: Number(along.toFixed(3)), y: FRAME_CENTER_Y, z: Number((-bounds.halfDepth + 0.06).toFixed(3)), rotY: 0 };
    case 'south':
      return { x: Number(along.toFixed(3)), y: FRAME_CENTER_Y, z: Number((bounds.halfDepth - 0.06).toFixed(3)), rotY: Math.PI };
    case 'west':
      return { x: Number((-bounds.halfWidth + 0.06).toFixed(3)), y: FRAME_CENTER_Y, z: Number(along.toFixed(3)), rotY: Math.PI / 2 };
    case 'east':
      return { x: Number((bounds.halfWidth - 0.06).toFixed(3)), y: FRAME_CENTER_Y, z: Number(along.toFixed(3)), rotY: -Math.PI / 2 };
  }
}

export function lecternPosition(type: SpaceType): ExhibitionPosition {
  const bounds = getRoomBounds(type);
  const x = bounds.halfWidth * 0.5;
  const z = bounds.halfDepth * 0.38;
  return {
    x: Number(x.toFixed(3)),
    y: 0,
    z: Number(z.toFixed(3)),
    rotY: Number(Math.atan2(-x, -z).toFixed(4))
  };
}

export function shelfSlotCount(placements: FurniturePlacement[]): number {
  const shelves = bookshelfPlacements(placements).length;
  if (shelves <= 0) return 0;
  return Math.min(MAX_SHELF_SLOTS, Math.max(2, shelves * 2));
}

export function parseShelfSlotIndex(slotKey: string): number {
  const m = /^shelf-(\d{1,2})$/.exec(slotKey);
  if (!m) return 0;
  const n = Number.parseInt(m[1], 10);
  return Number.isFinite(n) && n >= 1 ? n : 0;
}

/** Resolves a `shelf-N` slot onto an actual bookshelf placement + local book offset. */
export function resolveShelfSlot(
  slotKey: string,
  placements: FurniturePlacement[]
): { placement: FurniturePlacement; local: { x: number; y: number; z: number } } | null {
  const index = parseShelfSlotIndex(slotKey);
  if (!index) return null;
  const shelves = bookshelfPlacements(placements);
  if (shelves.length === 0) return null;
  const shelfIdx = Math.min(Math.floor((index - 1) / 2), shelves.length - 1);
  const offsetIdx = (index - 1) % 2;
  const placement = shelves[shelfIdx];
  return {
    placement,
    local: {
      x: SHELF_BOOK_OFFSETS_X[offsetIdx],
      y: SHELF_ROW_TOP_Y + BOOK_HEIGHT / 2,
      z: SHELF_BOOK_OFFSET_Z
    }
  };
}

/** World transform of a point given in a furniture placement's local space. */
function placementLocalToWorld(placement: FurniturePlacement, local: { x: number; y: number; z: number }): ExhibitionPosition {
  const lx = local.x * placement.scaleX;
  const ly = local.y * placement.scaleY;
  const lz = local.z * placement.scaleZ;
  const cos = Math.cos(placement.rotationY);
  const sin = Math.sin(placement.rotationY);
  return {
    x: Number((placement.positionX + lx * cos + lz * sin).toFixed(3)),
    y: Number((placement.positionY + ly).toFixed(3)),
    z: Number((placement.positionZ - lx * sin + lz * cos).toFixed(3)),
    rotY: Number(placement.rotationY.toFixed(4))
  };
}

/** Floor stand-in used when a bookshelf exhibit's bookcase was removed from the room. */
function shelfFallbackPosition(type: SpaceType): ExhibitionPosition {
  const bounds = getRoomBounds(type);
  return {
    x: Number((-bounds.halfWidth + 0.9).toFixed(3)),
    y: 0,
    z: Number((-bounds.halfDepth + 0.7).toFixed(3)),
    rotY: 0.4
  };
}

export function resolveExhibitionPlacement(
  slotKey: string,
  type: SpaceType,
  placements: FurniturePlacement[]
): ResolvedExhibitionPlacement | null {
  if (slotKey === 'lectern-main') {
    return { kind: 'lectern', position: lecternPosition(type) };
  }
  const wallMatch = /^wall-(north|south|east|west)$/.exec(slotKey);
  if (wallMatch) {
    const wall = wallMatch[1] as WallSide;
    const position = wallSlotPosition(wall, type, placements);
    if (!position) return null;
    return { kind: 'frame', wall, position };
  }
  if (slotKey.startsWith('shelf-')) {
    const resolved = resolveShelfSlot(slotKey, placements);
    if (!resolved) return null;
    return { kind: 'shelf', placement: resolved.placement, local: resolved.local };
  }
  return null;
}

/** World-space `position_json` value stored for a slot (falls back to a safe anchor). */
export function resolveExhibitionPosition(
  slotKey: string,
  type: SpaceType,
  placements: FurniturePlacement[]
): ExhibitionPosition {
  const resolved = resolveExhibitionPlacement(slotKey, type, placements);
  if (!resolved) {
    if (slotKey.startsWith('shelf-')) return shelfFallbackPosition(type);
    return lecternPosition(type);
  }
  if (resolved.kind === 'shelf') return placementLocalToWorld(resolved.placement, resolved.local);
  return resolved.position;
}

/** Slots offered per exhibition type for the space's current furniture layout. */
export function listSlotOptions(type: ExhibitionType, spaceType: SpaceType, placements: FurniturePlacement[]): SlotOption[] {
  if (type === 'bookshelf') {
    const count = shelfSlotCount(placements);
    const options: SlotOption[] = [];
    for (let i = 1; i <= MAX_SHELF_SLOTS; i++) {
      options.push({
        key: `shelf-${i}`,
        type: 'bookshelf',
        labelKo: `책장 진열 ${i}`,
        available: i <= count,
        unavailableReason: count === 0 ? '서재에 책장 가구가 있어야 합니다' : undefined
      });
    }
    return options;
  }
  if (type === 'frame') {
    const labels: Record<WallSide, string> = {
      east: '동쪽 벽 액자',
      west: '서쪽 벽 액자',
      south: '남쪽 벽 액자',
      north: '북쪽 벽 · 창가 액자'
    };
    return FRAME_WALL_ORDER.map((wall) => {
      const position = wallSlotPosition(wall, spaceType, placements);
      return {
        key: `wall-${wall}`,
        type: 'frame' as const,
        labelKo: labels[wall],
        available: position !== null,
        unavailableReason: position === null ? '가구·창·문이 벽면을 가리고 있습니다' : undefined
      };
    });
  }
  return [{ key: 'lectern-main', type: 'lectern', labelKo: '독서대 · 방 안', available: true }];
}

/** First slot of the given type not yet occupied in this space (null when none free). */
export function firstFreeSlot(
  type: ExhibitionType,
  spaceType: SpaceType,
  placements: FurniturePlacement[],
  occupiedSlotKeys: Set<string>
): SlotOption | null {
  const options = listSlotOptions(type, spaceType, placements);
  for (const opt of options) {
    if (opt.available && !occupiedSlotKeys.has(opt.key)) return opt;
  }
  return null;
}
