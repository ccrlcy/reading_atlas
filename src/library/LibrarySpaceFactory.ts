import {
  getRoomBounds,
  isValidThemeId,
  isValidVisibility,
  sanitizeSpaceDescription,
  sanitizeSpaceName,
  type CreateSpaceInput,
  type FurniturePlacement,
  type LibrarySpace,
  type SpaceLayout
} from './LibrarySpace';
import { sanitizeSpaceLayout } from './FurniturePlacement';

function generateId(prefix: string): string {
  const ts = Date.now().toString(36).slice(-4);
  const rand = Math.random().toString(36).slice(2, 8);
  return `${prefix}_${ts}${rand}`;
}

export function createStarterPlacements(space: LibrarySpace): FurniturePlacement[] {
  const sid = space.id;
  const nowId = (n: string) => `${sid}_${n}`;

  if (space.type === 'room') {
    return [
      {
        id: nowId('rug1'),
        spaceId: sid,
        furnitureType: 'rug',
        positionX: 0,
        positionY: 0,
        positionZ: 0.25,
        rotationY: 0,
        scaleX: 0.9,
        scaleY: 0.9,
        scaleZ: 0.9
      },
      {
        id: nowId('shelf1'),
        spaceId: sid,
        furnitureType: 'bookshelf',
        positionX: -2.2,
        positionY: 0,
        positionZ: -2.75,
        rotationY: 0,
        scaleX: 1,
        scaleY: 1,
        scaleZ: 1
      },
      {
        id: nowId('desk1'),
        spaceId: sid,
        furnitureType: 'desk',
        positionX: 0.35,
        positionY: 0,
        positionZ: -0.9,
        rotationY: 0,
        scaleX: 1,
        scaleY: 1,
        scaleZ: 1
      },
      {
        id: nowId('chair1'),
        spaceId: sid,
        furnitureType: 'chair',
        positionX: 0.35,
        positionY: 0,
        positionZ: 0.05,
        rotationY: Math.PI,
        scaleX: 1,
        scaleY: 1,
        scaleZ: 1
      },
      {
        id: nowId('flamp1'),
        spaceId: sid,
        furnitureType: 'floor-lamp',
        positionX: 2.3,
        positionY: 0,
        positionZ: -2.4,
        rotationY: 0,
        scaleX: 1,
        scaleY: 1,
        scaleZ: 1
      },
      {
        id: nowId('plant1'),
        spaceId: sid,
        furnitureType: 'plant',
        positionX: -2.55,
        positionY: 0,
        positionZ: 2.2,
        rotationY: 0,
        scaleX: 1,
        scaleY: 1,
        scaleZ: 1
      }
    ];
  }

  return [
    {
      id: nowId('rug1'),
      spaceId: sid,
      furnitureType: 'rug',
      positionX: 0,
      positionY: 0,
      positionZ: 0.25,
      rotationY: 0,
      scaleX: 1.15,
      scaleY: 1.15,
      scaleZ: 1.15
    },
    {
      id: nowId('shelf1'),
      spaceId: sid,
      furnitureType: 'bookshelf',
      positionX: -3.25,
      positionY: 0,
      positionZ: -4.0,
      rotationY: 0,
      scaleX: 1,
      scaleY: 1,
      scaleZ: 1
    },
    {
      id: nowId('shelf2'),
      spaceId: sid,
      furnitureType: 'bookshelf',
      positionX: 3.25,
      positionY: 0,
      positionZ: -4.0,
      rotationY: 0,
      scaleX: 1,
      scaleY: 1,
      scaleZ: 1
    },
    {
      id: nowId('desk1'),
      spaceId: sid,
      furnitureType: 'desk',
      positionX: 0,
      positionY: 0,
      positionZ: -1.4,
      rotationY: 0,
      scaleX: 1,
      scaleY: 1,
      scaleZ: 1
    },
    {
      id: nowId('chair1'),
      spaceId: sid,
      furnitureType: 'reading-chair',
      positionX: 0,
      positionY: 0,
      positionZ: -0.35,
      rotationY: Math.PI,
      scaleX: 1,
      scaleY: 1,
      scaleZ: 1
    },
    {
      id: nowId('sofa1'),
      spaceId: sid,
      furnitureType: 'sofa',
      positionX: -2.5,
      positionY: 0,
      positionZ: 1.75,
      rotationY: Math.PI / 2,
      scaleX: 1,
      scaleY: 1,
      scaleZ: 1
    },
    {
      id: nowId('flamp1'),
      spaceId: sid,
      furnitureType: 'floor-lamp',
      positionX: -3.5,
      positionY: 0,
      positionZ: 3.1,
      rotationY: 0,
      scaleX: 1,
      scaleY: 1,
      scaleZ: 1
    },
    {
      id: nowId('plant1'),
      spaceId: sid,
      furnitureType: 'plant',
      positionX: 3.55,
      positionY: 0,
      positionZ: 2.8,
      rotationY: 0,
      scaleX: 1,
      scaleY: 1,
      scaleZ: 1
    }
  ];
}

export function createSpaceAndStarterLayout(
  input: CreateSpaceInput,
  ownerId: string
): { space: LibrarySpace; layout: SpaceLayout } {
  const now = new Date().toISOString();
  const cleanName =
    sanitizeSpaceName(input.name) ||
    (input.type === 'room' ? '나의 작은 서재' : '나의 개인 도서관');

  const space: LibrarySpace = {
    id: generateId(input.type === 'room' ? 'room' : 'lib'),
    ownerId,
    type: input.type,
    name: cleanName,
    description: sanitizeSpaceDescription(input.description ?? ''),
    themeId: isValidThemeId(input.themeId) ? input.themeId : 'classic-library',
    visibility: isValidVisibility(input.visibility) ? input.visibility : 'PRIVATE',
    createdAt: now,
    updatedAt: now
  };

  const bounds = getRoomBounds(space.type);
  const starter = createStarterPlacements(space);
  const layout = sanitizeSpaceLayout(
    {
      spaceId: space.id,
      version: 1,
      placements: starter,
      updatedAt: now
    },
    space.id,
    bounds
  );

  return { space, layout };
}
