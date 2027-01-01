import type { FurnitureCategory, FurnitureType } from './LibrarySpace';

export interface FurnitureSpec {
  type: FurnitureType;
  category: FurnitureCategory;
  name: string;
  nameKo: string;
  width: number;
  depth: number;
  height: number;
  defaultScale: number;
  minScale: number;
  maxScale: number;
  allowFloorOverlap?: boolean;
  descriptionKo: string;
}

export const FURNITURE_CATEGORIES: Array<{ id: 'all' | FurnitureCategory; labelKo: string }> = [
  { id: 'all', labelKo: '전체' },
  { id: 'storage', labelKo: '서가' },
  { id: 'desk', labelKo: '책상' },
  { id: 'seating', labelKo: '의자·소파' },
  { id: 'lighting', labelKo: '조명' },
  { id: 'decor', labelKo: '장식' }
];

export const FURNITURE_CATALOG: FurnitureSpec[] = [
  {
    type: 'bookshelf',
    category: 'storage',
    name: 'Bookshelf',
    nameKo: '책장',
    width: 1.5,
    depth: 0.44,
    height: 2.15,
    defaultScale: 1,
    minScale: 0.8,
    maxScale: 1.35,
    descriptionKo: '원목 5단 서가와 가죽 양장본'
  },
  {
    type: 'desk',
    category: 'desk',
    name: 'Writing Desk',
    nameKo: '책상',
    width: 1.45,
    depth: 0.78,
    height: 0.76,
    defaultScale: 1,
    minScale: 0.8,
    maxScale: 1.3,
    descriptionKo: '넓은 원목 독서·집필 책상'
  },
  {
    type: 'reading-chair',
    category: 'seating',
    name: 'Reading Chair',
    nameKo: '독서 의자',
    width: 0.82,
    depth: 0.82,
    height: 0.94,
    defaultScale: 1,
    minScale: 0.85,
    maxScale: 1.25,
    descriptionKo: '깊은 팔걸이가 있는 1인 독서 암체어'
  },
  {
    type: 'chair',
    category: 'seating',
    name: 'Study Chair',
    nameKo: '일반 의자',
    width: 0.52,
    depth: 0.52,
    height: 0.88,
    defaultScale: 1,
    minScale: 0.85,
    maxScale: 1.25,
    descriptionKo: '책상과 어울리는 클래식 원목 의자'
  },
  {
    type: 'sofa',
    category: 'seating',
    name: 'Reading Sofa',
    nameKo: '소파',
    width: 1.85,
    depth: 0.88,
    height: 0.84,
    defaultScale: 1,
    minScale: 0.85,
    maxScale: 1.2,
    descriptionKo: '여유롭게 기대어 책을 읽는 2인 소파'
  },
  {
    type: 'side-table',
    category: 'desk',
    name: 'Side Table',
    nameKo: '작은 테이블',
    width: 0.64,
    depth: 0.64,
    height: 0.56,
    defaultScale: 1,
    minScale: 0.75,
    maxScale: 1.35,
    descriptionKo: '찻잔과 책을 올려두는 원형 사이드 테이블'
  },
  {
    type: 'table-lamp',
    category: 'lighting',
    name: 'Stand Lamp',
    nameKo: '스탠드 조명',
    width: 0.36,
    depth: 0.36,
    height: 0.62,
    defaultScale: 1,
    minScale: 0.8,
    maxScale: 1.35,
    descriptionKo: '에메랄드 갓이 달린 황동 스탠드 조명'
  },
  {
    type: 'floor-lamp',
    category: 'lighting',
    name: 'Floor Lamp',
    nameKo: '바닥 조명',
    width: 0.44,
    depth: 0.44,
    height: 1.72,
    defaultScale: 1,
    minScale: 0.85,
    maxScale: 1.25,
    descriptionKo: '따뜻한 린넨 갓의 장스탠드 플로어 램프'
  },
  {
    type: 'plant',
    category: 'decor',
    name: 'Potted Plant',
    nameKo: '화분',
    width: 0.52,
    depth: 0.52,
    height: 1.15,
    defaultScale: 1,
    minScale: 0.75,
    maxScale: 1.4,
    descriptionKo: '테라코타 화분에 담긴 실내 관엽식물'
  },
  {
    type: 'rug',
    category: 'decor',
    name: 'Woven Carpet',
    nameKo: '카펫',
    width: 2.6,
    depth: 1.8,
    height: 0.03,
    defaultScale: 1,
    minScale: 0.75,
    maxScale: 1.4,
    allowFloorOverlap: true,
    descriptionKo: '바닥에 까는 클래식 직조 러그'
  },
  {
    type: 'frame',
    category: 'decor',
    name: 'Easel Frame',
    nameKo: '액자',
    width: 0.62,
    depth: 0.46,
    height: 1.38,
    defaultScale: 1,
    minScale: 0.8,
    maxScale: 1.3,
    descriptionKo: '원목 이젤 위에 세워진 고전 판화 액자'
  },
  {
    type: 'ornament',
    category: 'decor',
    name: 'Brass Ornament',
    nameKo: '장식품',
    width: 0.44,
    depth: 0.44,
    height: 0.86,
    defaultScale: 1,
    minScale: 0.75,
    maxScale: 1.35,
    descriptionKo: '좌대 위 황동 지구본과 고서 장식'
  }
];

const CATALOG_MAP = new Map<FurnitureType, FurnitureSpec>(
  FURNITURE_CATALOG.map((item) => [item.type, item])
);

export function getFurnitureSpec(type: FurnitureType): FurnitureSpec {
  return CATALOG_MAP.get(type) ?? FURNITURE_CATALOG[0];
}

export function isValidFurnitureType(raw: unknown): raw is FurnitureType {
  return typeof raw === 'string' && CATALOG_MAP.has(raw as FurnitureType);
}
