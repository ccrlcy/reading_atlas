import { getFurnitureSpec, isValidFurnitureType } from './FurnitureCatalog';
import type { FurniturePlacement, FurnitureType, RoomBounds, SpaceLayout } from './LibrarySpace';

export interface FootprintRect {
  minX: number;
  maxX: number;
  minZ: number;
  maxZ: number;
}

export function getRotatedHalfExtents(
  type: FurnitureType,
  rotationY: number,
  scaleX = 1,
  scaleZ = 1
): { halfX: number; halfZ: number } {
  const spec = getFurnitureSpec(type);
  const hw = (spec.width * scaleX) / 2;
  const hd = (spec.depth * scaleZ) / 2;
  const c = Math.abs(Math.cos(rotationY));
  const s = Math.abs(Math.sin(rotationY));
  return {
    halfX: hw * c + hd * s,
    halfZ: hw * s + hd * c
  };
}

export function getPlacementFootprint(p: FurniturePlacement): FootprintRect {
  const { halfX, halfZ } = getRotatedHalfExtents(p.furnitureType, p.rotationY, p.scaleX, p.scaleZ);
  return {
    minX: p.positionX - halfX,
    maxX: p.positionX + halfX,
    minZ: p.positionZ - halfZ,
    maxZ: p.positionZ + halfZ
  };
}

export function clampPositionToBounds(
  type: FurnitureType,
  x: number,
  z: number,
  rotationY: number,
  scaleX: number,
  scaleZ: number,
  bounds: RoomBounds,
  wallMargin = 0.08
): { x: number; z: number } {
  const { halfX, halfZ } = getRotatedHalfExtents(type, rotationY, scaleX, scaleZ);
  const limitX = Math.max(0.2, bounds.halfWidth - halfX - wallMargin);
  const limitZ = Math.max(0.2, bounds.halfDepth - halfZ - wallMargin);
  return {
    x: Math.max(-limitX, Math.min(limitX, x)),
    z: Math.max(-limitZ, Math.min(limitZ, z))
  };
}

export function isInsideBounds(candidate: FurniturePlacement, bounds: RoomBounds, wallMargin = 0.04): boolean {
  const { halfX, halfZ } = getRotatedHalfExtents(
    candidate.furnitureType,
    candidate.rotationY,
    candidate.scaleX,
    candidate.scaleZ
  );
  return (
    Math.abs(candidate.positionX) + halfX <= bounds.halfWidth - wallMargin &&
    Math.abs(candidate.positionZ) + halfZ <= bounds.halfDepth - wallMargin
  );
}

export function footprintsOverlap(a: FootprintRect, b: FootprintRect, padding = 0.04): boolean {
  return (
    a.minX < b.maxX - padding &&
    a.maxX > b.minX + padding &&
    a.minZ < b.maxZ - padding &&
    a.maxZ > b.minZ + padding
  );
}

export function checkPlacementValid(
  candidate: FurniturePlacement,
  others: FurniturePlacement[],
  bounds: RoomBounds
): { valid: boolean; reason?: 'out_of_bounds' | 'overlap' } {
  if (!isInsideBounds(candidate, bounds)) {
    return { valid: false, reason: 'out_of_bounds' };
  }
  const spec = getFurnitureSpec(candidate.furnitureType);
  if (spec.allowFloorOverlap) {
    return { valid: true };
  }
  const candRect = getPlacementFootprint(candidate);
  for (const other of others) {
    if (other.id === candidate.id) continue;
    const otherSpec = getFurnitureSpec(other.furnitureType);
    if (otherSpec.allowFloorOverlap) continue;
    if (footprintsOverlap(candRect, getPlacementFootprint(other))) {
      return { valid: false, reason: 'overlap' };
    }
  }
  return { valid: true };
}

export function snapCoord(value: number, step: number): number {
  if (!step || step <= 0) return value;
  return Math.round(value / step) * step;
}

export function findValidSpawnPosition(
  type: FurnitureType,
  existing: FurniturePlacement[],
  bounds: RoomBounds,
  spaceId: string
): { x: number; z: number } {
  const spec = getFurnitureSpec(type);
  const step = 0.5;
  const maxR = Math.max(bounds.halfWidth, bounds.halfDepth);
  // Spiral outward from center to find the nearest valid spot
  for (let r = 0; r <= maxR; r += step) {
    for (let z = -r; z <= r; z += step) {
      for (let x = -r; x <= r; x += step) {
        if (Math.abs(Math.abs(x) - r) > 0.01 && Math.abs(Math.abs(z) - r) > 0.01) continue;
        const clamped = clampPositionToBounds(type, x, z, 0, spec.defaultScale, spec.defaultScale, bounds);
        const test: FurniturePlacement = {
          id: '__probe__',
          spaceId,
          furnitureType: type,
          positionX: clamped.x,
          positionY: 0,
          positionZ: clamped.z,
          rotationY: 0,
          scaleX: spec.defaultScale,
          scaleY: spec.defaultScale,
          scaleZ: spec.defaultScale
        };
        if (checkPlacementValid(test, existing, bounds).valid) {
          return { x: Number(clamped.x.toFixed(2)), z: Number(clamped.z.toFixed(2)) };
        }
      }
    }
  }
  return { x: 0, z: 0 };
}

export function sanitizePlacement(
  raw: unknown,
  spaceId: string,
  bounds: RoomBounds
): FurniturePlacement | null {
  if (!raw || typeof raw !== 'object') return null;
  const r = raw as Partial<FurniturePlacement>;
  if (!isValidFurnitureType(r.furnitureType)) return null;
  const spec = getFurnitureSpec(r.furnitureType);

  const scaleX =
    typeof r.scaleX === 'number' && Number.isFinite(r.scaleX)
      ? Math.max(spec.minScale, Math.min(spec.maxScale, r.scaleX))
      : spec.defaultScale;
  const scaleY =
    typeof r.scaleY === 'number' && Number.isFinite(r.scaleY)
      ? Math.max(spec.minScale, Math.min(spec.maxScale, r.scaleY))
      : spec.defaultScale;
  const scaleZ =
    typeof r.scaleZ === 'number' && Number.isFinite(r.scaleZ)
      ? Math.max(spec.minScale, Math.min(spec.maxScale, r.scaleZ))
      : spec.defaultScale;

  const rotationY =
    typeof r.rotationY === 'number' && Number.isFinite(r.rotationY) ? r.rotationY : 0;

  const rawX = typeof r.positionX === 'number' && Number.isFinite(r.positionX) ? r.positionX : 0;
  const rawZ = typeof r.positionZ === 'number' && Number.isFinite(r.positionZ) ? r.positionZ : 0;
  const clamped = clampPositionToBounds(r.furnitureType, rawX, rawZ, rotationY, scaleX, scaleZ, bounds);

  const id =
    typeof r.id === 'string' && r.id.trim()
      ? r.id.replace(/[^a-zA-Z0-9_-]/g, '').slice(0, 40)
      : `fp_${Math.random().toString(36).slice(2, 10)}`;

  return {
    id,
    spaceId,
    furnitureType: r.furnitureType,
    positionX: Number(clamped.x.toFixed(3)),
    positionY: 0,
    positionZ: Number(clamped.z.toFixed(3)),
    rotationY: Number(rotationY.toFixed(4)),
    scaleX: Number(scaleX.toFixed(3)),
    scaleY: Number(scaleY.toFixed(3)),
    scaleZ: Number(scaleZ.toFixed(3))
  };
}

export function sanitizeSpaceLayout(
  raw: unknown,
  spaceId: string,
  bounds: RoomBounds
): SpaceLayout {
  const now = new Date().toISOString();
  if (!raw || typeof raw !== 'object') {
    return { spaceId, version: 1, placements: [], updatedAt: now };
  }
  const r = raw as Partial<SpaceLayout>;
  const placements: FurniturePlacement[] = [];
  if (Array.isArray(r.placements)) {
    for (const item of r.placements.slice(0, 64)) {
      const clean = sanitizePlacement(item, spaceId, bounds);
      if (clean) placements.push(clean);
    }
  }
  return {
    spaceId,
    version: typeof r.version === 'number' && Number.isFinite(r.version) ? Math.max(1, Math.floor(r.version)) : 1,
    placements,
    updatedAt: typeof r.updatedAt === 'string' ? r.updatedAt : now
  };
}
