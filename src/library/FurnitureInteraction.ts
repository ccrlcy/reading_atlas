import { getFurnitureSpec } from './FurnitureCatalog';
import type { FurniturePlacement, FurnitureType, RoomBounds } from './LibrarySpace';

export type FurnitureInteractionType =
  | 'sit'
  | 'desk'
  | 'bookshelf'
  | 'lighting'
  | 'decor';

export interface FurnitureInteractionTarget {
  id: string;
  placementId: string;
  furnitureType: FurnitureType;
  interactionType: FurnitureInteractionType;
  /** World XZ where the character stands/sits during interaction. */
  interactX: number;
  interactZ: number;
  /** Facing angle (radians, 0 = +Z). */
  interactYaw: number;
  /** World XZ to return to when standing up (clear of collider). */
  standX: number;
  standZ: number;
  seatHeight?: number;
  label: string;
  labelKo: string;
  radius: number;
}

function clampToRoom(x: number, z: number, bounds: RoomBounds, margin = 0.42): { x: number; z: number } {
  return {
    x: Math.max(-bounds.halfWidth + margin, Math.min(bounds.halfWidth - margin, x)),
    z: Math.max(-bounds.halfDepth + margin, Math.min(bounds.halfDepth - margin, z))
  };
}

export function getInteractionTypeForFurniture(type: FurnitureType): FurnitureInteractionType {
  switch (type) {
    case 'chair':
    case 'reading-chair':
    case 'sofa':
      return 'sit';
    case 'desk':
      return 'desk';
    case 'bookshelf':
      return 'bookshelf';
    case 'table-lamp':
    case 'floor-lamp':
      return 'lighting';
    default:
      return 'decor';
  }
}

export function buildLibraryInteractions(
  placements: FurniturePlacement[],
  bounds: RoomBounds
): FurnitureInteractionTarget[] {
  const targets: FurnitureInteractionTarget[] = [];
  const chairs = placements.filter(
    (p) => p.furnitureType === 'chair' || p.furnitureType === 'reading-chair'
  );

  for (const p of placements) {
    const spec = getFurnitureSpec(p.furnitureType);
    const kind = getInteractionTypeForFurniture(p.furnitureType);
    const fx = Math.sin(p.rotationY);
    const fz = Math.cos(p.rotationY);

    if (kind === 'sit') {
      const seatOffset = p.furnitureType === 'sofa' ? 0.14 : 0.06;
      const standDist = (spec.depth * p.scaleZ) / 2 + 0.56;
      const stand = clampToRoom(p.positionX + fx * standDist, p.positionZ + fz * standDist, bounds);
      const seatHeight =
        p.furnitureType === 'sofa' ? 0.4 : p.furnitureType === 'reading-chair' ? 0.43 : 0.45;
      const labelKo =
        p.furnitureType === 'sofa'
          ? '소파에 앉기'
          : p.furnitureType === 'reading-chair'
            ? '독서 의자에 앉기'
            : '의자에 앉기';
      const label =
        p.furnitureType === 'sofa'
          ? 'Sit on Sofa'
          : p.furnitureType === 'reading-chair'
            ? 'Sit in Armchair'
            : 'Sit';

      targets.push({
        id: `int_${p.id}`,
        placementId: p.id,
        furnitureType: p.furnitureType,
        interactionType: 'sit',
        interactX: p.positionX + fx * seatOffset,
        interactZ: p.positionZ + fz * seatOffset,
        interactYaw: p.rotationY,
        standX: stand.x,
        standZ: stand.z,
        seatHeight,
        label,
        labelKo,
        radius: p.furnitureType === 'sofa' ? 1.55 : 1.35
      });
      continue;
    }

    if (kind === 'desk') {
      // Check if a chair is placed near this desk
      let pairedChair: FurniturePlacement | null = null;
      let bestDist = 1.45;
      for (const c of chairs) {
        const d = Math.hypot(c.positionX - p.positionX, c.positionZ - p.positionZ);
        if (d < bestDist) {
          bestDist = d;
          pairedChair = c;
        }
      }

      if (pairedChair) {
        const cSpec = getFurnitureSpec(pairedChair.furnitureType);
        const cfx = Math.sin(pairedChair.rotationY);
        const cfz = Math.cos(pairedChair.rotationY);
        const stand = clampToRoom(
          pairedChair.positionX - cfx * ((cSpec.depth * pairedChair.scaleZ) / 2 + 0.56),
          pairedChair.positionZ - cfz * ((cSpec.depth * pairedChair.scaleZ) / 2 + 0.56),
          bounds
        );
        const yawToDesk = Math.atan2(
          p.positionX - pairedChair.positionX,
          p.positionZ - pairedChair.positionZ
        );
        targets.push({
          id: `int_${p.id}`,
          placementId: p.id,
          furnitureType: p.furnitureType,
          interactionType: 'desk',
          interactX: pairedChair.positionX,
          interactZ: pairedChair.positionZ,
          interactYaw: yawToDesk,
          standX: stand.x,
          standZ: stand.z,
          seatHeight: pairedChair.furnitureType === 'reading-chair' ? 0.43 : 0.45,
          label: 'Use Desk',
          labelKo: '책상 사용하기',
          radius: 1.55
        });
      } else {
        const standDist = (spec.depth * p.scaleZ) / 2 + 0.48;
        const spot = clampToRoom(p.positionX + fx * standDist, p.positionZ + fz * standDist, bounds);
        targets.push({
          id: `int_${p.id}`,
          placementId: p.id,
          furnitureType: p.furnitureType,
          interactionType: 'desk',
          interactX: spot.x,
          interactZ: spot.z,
          interactYaw: p.rotationY + Math.PI,
          standX: spot.x,
          standZ: spot.z,
          label: 'Use Desk',
          labelKo: '책상 사용하기',
          radius: 1.5
        });
      }
      continue;
    }

    if (kind === 'bookshelf') {
      const standDist = (spec.depth * p.scaleZ) / 2 + 0.55;
      const spot = clampToRoom(p.positionX + fx * standDist, p.positionZ + fz * standDist, bounds);
      targets.push({
        id: `int_${p.id}`,
        placementId: p.id,
        furnitureType: p.furnitureType,
        interactionType: 'bookshelf',
        interactX: spot.x,
        interactZ: spot.z,
        interactYaw: p.rotationY + Math.PI,
        standX: spot.x,
        standZ: spot.z,
        label: 'Browse Bookshelf',
        labelKo: '책장 살펴보기',
        radius: 1.6
      });
    }
  }

  return targets;
}

export function findNearestLibraryInteraction(
  targets: FurnitureInteractionTarget[],
  x: number,
  z: number
): FurnitureInteractionTarget | null {
  let best: FurnitureInteractionTarget | null = null;
  let bestDist = Infinity;
  for (const t of targets) {
    const d = Math.hypot(t.interactX - x, t.interactZ - z);
    if (d <= t.radius && d < bestDist) {
      best = t;
      bestDist = d;
    }
  }
  return best;
}
