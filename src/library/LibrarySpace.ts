export type SpaceType = 'standalone' | 'room';

export type SpaceVisibility = 'PRIVATE' | 'VISITORS' | 'PUBLIC';

export type SpaceThemeId = 'classic-library' | 'modern-study' | 'cozy-reading-room';

export type FurnitureCategory = 'storage' | 'desk' | 'seating' | 'lighting' | 'decor';

export type FurnitureType =
  | 'bookshelf'
  | 'desk'
  | 'reading-chair'
  | 'chair'
  | 'sofa'
  | 'side-table'
  | 'table-lamp'
  | 'floor-lamp'
  | 'plant'
  | 'rug'
  | 'frame'
  | 'ornament';

export interface LibrarySpace {
  id: string;
  ownerId: string;
  type: SpaceType;
  name: string;
  description: string;
  themeId: SpaceThemeId;
  visibility: SpaceVisibility;
  createdAt: string;
  updatedAt: string;
}

export interface FurniturePlacement {
  id: string;
  spaceId: string;
  furnitureType: FurnitureType;
  positionX: number;
  positionY: number;
  positionZ: number;
  rotationY: number;
  scaleX: number;
  scaleY: number;
  scaleZ: number;
}

export interface SpaceLayout {
  spaceId: string;
  version: number;
  placements: FurniturePlacement[];
  updatedAt: string;
}

export interface CreateSpaceInput {
  type: SpaceType;
  name: string;
  description?: string;
  themeId?: SpaceThemeId;
  visibility?: SpaceVisibility;
}

export interface UpdateSpaceInput {
  name?: string;
  description?: string;
  themeId?: SpaceThemeId;
  visibility?: SpaceVisibility;
}

export interface SpaceThemeMeta {
  id: SpaceThemeId;
  name: string;
  nameKo: string;
  descriptionKo: string;
  wallHex: string;
  trimHex: string;
  floorHex: string;
  accentHex: string;
}

export const SPACE_THEMES: Record<SpaceThemeId, SpaceThemeMeta> = {
  'classic-library': {
    id: 'classic-library',
    name: 'Classic Library',
    nameKo: '클래식 라이브러리',
    descriptionKo: '따뜻한 월넛 원목과 크림 회벽, 황동 간접등이 어우러진 고전 서재',
    wallHex: '#F2EDE2',
    trimHex: '#5A3E2B',
    floorHex: '#6B4A33',
    accentHex: '#1E4D3B'
  },
  'modern-study': {
    id: 'modern-study',
    name: 'Modern Study',
    nameKo: '모던 스터디',
    descriptionKo: '트래버틴 스톤과 짙은 에스프레소 우드가 돋보이는 정갈한 현대 서재',
    wallHex: '#EAE7E0',
    trimHex: '#2C2826',
    floorHex: '#463F3A',
    accentHex: '#B88A44'
  },
  'cozy-reading-room': {
    id: 'cozy-reading-room',
    name: 'Cozy Reading Room',
    nameKo: '코지 리딩 룸',
    descriptionKo: '부드러운 세이지 톤과 밝은 오크 마루, 포근한 채광의 아늑한 독서실',
    wallHex: '#E5EBE2',
    trimHex: '#8C6A4A',
    floorHex: '#9D7A56',
    accentHex: '#2E6F56'
  }
};

export interface RoomBounds {
  halfWidth: number;
  halfDepth: number;
  wallHeight: number;
  gridStep: number;
}

export function getRoomBounds(type: SpaceType): RoomBounds {
  if (type === 'room') {
    return {
      halfWidth: 3.4,
      halfDepth: 3.4,
      wallHeight: 3.5,
      gridStep: 0.25
    };
  }
  return {
    halfWidth: 4.8,
    halfDepth: 4.8,
    wallHeight: 4.5,
    gridStep: 0.25
  };
}

export function sanitizeSpaceName(raw: unknown): string {
  if (typeof raw !== 'string') return '';
  return raw.replace(/[\u0000-\u001f\u007f<>]/g, '').trim().slice(0, 48);
}

export function sanitizeSpaceDescription(raw: unknown): string {
  if (typeof raw !== 'string') return '';
  return raw.replace(/[\u0000-\u001f\u007f<>]/g, '').trim().slice(0, 200);
}

export function isValidSpaceType(raw: unknown): raw is SpaceType {
  return raw === 'standalone' || raw === 'room';
}

export function isValidThemeId(raw: unknown): raw is SpaceThemeId {
  return raw === 'classic-library' || raw === 'modern-study' || raw === 'cozy-reading-room';
}

export function isValidVisibility(raw: unknown): raw is SpaceVisibility {
  return raw === 'PRIVATE' || raw === 'VISITORS' || raw === 'PUBLIC';
}
