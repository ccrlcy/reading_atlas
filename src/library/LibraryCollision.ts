import { getFurnitureSpec } from '../library/FurnitureCatalog';
import type { FurniturePlacement, RoomBounds } from '../library/LibrarySpace';

export interface OrientedCollider {
  id: string;
  cx: number;
  cz: number;
  halfW: number;
  halfD: number;
  cos: number;
  sin: number;
}

export function buildLibraryColliders(placements: FurniturePlacement[]): OrientedCollider[] {
  const colliders: OrientedCollider[] = [];
  for (const p of placements) {
    const spec = getFurnitureSpec(p.furnitureType);
    if (spec.allowFloorOverlap) continue; // Rugs/carpets can be walked on
    const halfW = (spec.width * p.scaleX) / 2;
    const halfD = (spec.depth * p.scaleZ) / 2;
    colliders.push({
      id: p.id,
      cx: p.positionX,
      cz: p.positionZ,
      halfW,
      halfD,
      cos: Math.cos(p.rotationY),
      sin: Math.sin(p.rotationY)
    });
  }
  return colliders;
}

/**
 * Resolves 2D circle-vs-OBB collisions and clamps the character inside the room walls.
 * Uses local rotated space so rotated bookshelves, desks, and sofas match their visual footprint
 * and allow smooth corner sliding without snagging.
 */
export function resolveLibraryMovement(
  x: number,
  z: number,
  radius: number,
  colliders: OrientedCollider[],
  bounds: RoomBounds,
  wallPadding = 0.14
): { x: number; z: number } {
  let px = x;
  let pz = z;

  const limitX = Math.max(0.4, bounds.halfWidth - radius - wallPadding);
  const limitZ = Math.max(0.4, bounds.halfDepth - radius - wallPadding);

  px = Math.max(-limitX, Math.min(limitX, px));
  pz = Math.max(-limitZ, Math.min(limitZ, pz));

  // Two passes stabilize corner contacts between adjacent furniture pieces
  for (let pass = 0; pass < 2; pass++) {
    for (const box of colliders) {
      const dx = px - box.cx;
      const dz = pz - box.cz;

      // Transform world delta into box local coordinates (rotationY around Y)
      const lx = dx * box.cos - dz * box.sin;
      const lz = dx * box.sin + dz * box.cos;

      const clampedX = Math.max(-box.halfW, Math.min(box.halfW, lx));
      const clampedZ = Math.max(-box.halfD, Math.min(box.halfD, lz));

      const distX = lx - clampedX;
      const distZ = lz - clampedZ;
      const distSq = distX * distX + distZ * distZ;

      if (distSq >= radius * radius) continue;

      let pushLocalX = 0;
      let pushLocalZ = 0;

      if (distSq > 1e-6) {
        const dist = Math.sqrt(distSq);
        const overlap = radius - dist;
        pushLocalX = (distX / dist) * overlap;
        pushLocalZ = (distZ / dist) * overlap;
      } else {
        // Center is inside the box; push out along the shallowest axis
        const penX = box.halfW - Math.abs(lx) + radius;
        const penZ = box.halfD - Math.abs(lz) + radius;
        if (penX < penZ) {
          pushLocalX = lx >= 0 ? penX : -penX;
        } else {
          pushLocalZ = lz >= 0 ? penZ : -penZ;
        }
      }

      // Rotate local push vector back to world XZ
      px += pushLocalX * box.cos + pushLocalZ * box.sin;
      pz += -pushLocalX * box.sin + pushLocalZ * box.cos;

      px = Math.max(-limitX, Math.min(limitX, px));
      pz = Math.max(-limitZ, Math.min(limitZ, pz));
    }
  }

  return { x: px, z: pz };
}
