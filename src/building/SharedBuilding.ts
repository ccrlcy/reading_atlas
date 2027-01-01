/**
 * Reading Atlas — Shared Building catalog.
 *
 * A "shared building" is a walkable public hall where readers' personal rooms
 * (LibrarySpace type 'room') open off a corridor as numbered doors. Buildings are
 * data-driven so future wings (modern, contemplation, literature, philosophy) can
 * be added without touching the scene/controller code: each entry supplies its own
 * id, identity and Reading Atlas palette, and points at a BuildingLayout.
 */
export type SharedBuildingId =
  | 'classic-hall'
  | 'modern-atrium'
  | 'contemplation-cloister'
  | 'literature-wing'
  | 'philosophy-rotunda';

export type BuildingLayoutId = 'classic-hall';

export interface SharedBuildingPalette {
  /** Ivory plaster walls */
  wallHex: string;
  /** Library emerald accents (runners, glass, upholstery accent) */
  accentHex: string;
  /** Brushed brass plaques, hardware and trim */
  brassHex: string;
  /** Warm walnut wainscoting / door leaves */
  walnutHex: string;
  walnutDarkHex: string;
  /** Hardwood floor planks */
  floorHex: string;
  ceilingHex: string;
  /** Corridor runner rug field + border */
  runnerHex: string;
  runnerBorderHex: string;
  /** Warm cream linen / paper */
  creamHex: string;
  /** 2700K warm lamp glow */
  glowHex: string;
}

export interface SharedBuilding {
  id: SharedBuildingId;
  nameKo: string;
  nameEn: string;
  /** Small mono line shown above the building title in the HUD */
  kicker: string;
  descriptionKo: string;
  /** False for buildings that are catalogued for future phases but have no layout yet. */
  implemented: boolean;
  layoutId: BuildingLayoutId;
  palette: SharedBuildingPalette;
}

const CLASSIC_PALETTE: SharedBuildingPalette = {
  wallHex: '#F5F3EE',
  accentHex: '#1E4D3B',
  brassHex: '#B88A44',
  walnutHex: '#5A3E2B',
  walnutDarkHex: '#3E2A1C',
  floorHex: '#6B4A33',
  ceilingHex: '#EBE5D8',
  runnerHex: '#1E4D3B',
  runnerBorderHex: '#B88A44',
  creamHex: '#EDE4D1',
  glowHex: '#FFD9A0'
};

export const DEFAULT_SHARED_BUILDING_ID: SharedBuildingId = 'classic-hall';

export const SHARED_BUILDINGS: Record<SharedBuildingId, SharedBuilding> = {
  'classic-hall': {
    id: 'classic-hall',
    nameKo: '클래식 공동 도서관',
    nameEn: 'Classic Hall',
    kicker: 'SHARED BUILDING · CLASSIC HALL',
    descriptionKo: '아이보리 회벽과 월넛 세장, 황동 명판이 이어지는 고전 도서관의 공동 복도. 독자들의 개인 방이 번호 매긴 문 뒤에 이어집니다.',
    implemented: true,
    layoutId: 'classic-hall',
    palette: CLASSIC_PALETTE
  },
  'modern-atrium': {
    id: 'modern-atrium',
    nameKo: '모던 아트리움',
    nameEn: 'Modern Atrium',
    kicker: 'SHARED BUILDING · MODERN ATRIUM',
    descriptionKo: '트래버틴과 에스프레소 우드, 유리 난간이 어우러진 현대적 공동 도서관 (후속 확장 예정).',
    implemented: false,
    layoutId: 'classic-hall',
    palette: { ...CLASSIC_PALETTE, wallHex: '#EAE7E0', walnutHex: '#2C2826', walnutDarkHex: '#1F1C1A', floorHex: '#463F3A', ceilingHex: '#DEDAD2' }
  },
  'contemplation-cloister': {
    id: 'contemplation-cloister',
    nameKo: '사색의 회랑',
    nameEn: 'Contemplation Cloister',
    kicker: 'SHARED BUILDING · CONTEMPLATION CLOISTER',
    descriptionKo: '아케이드와 조용한 정원을 두른 명상·사색을 위한 회랑형 공동 건물 (후속 확장 예정).',
    implemented: false,
    layoutId: 'classic-hall',
    palette: { ...CLASSIC_PALETTE, wallHex: '#EFEDE4', accentHex: '#2E5D4B', floorHex: '#8A7A64' }
  },
  'literature-wing': {
    id: 'literature-wing',
    nameKo: '문학의 서익',
    nameEn: 'Literature Wing',
    kicker: 'SHARED BUILDING · LITERATURE WING',
    descriptionKo: '소설·시·희곡의 서가가 복도를 따라 늘어선 문학 전문 공동 건물 (후속 확장 예정).',
    implemented: false,
    layoutId: 'classic-hall',
    palette: { ...CLASSIC_PALETTE, wallHex: '#F3EFE4', accentHex: '#5A3B2E', runnerHex: '#6E3B2F', runnerBorderHex: '#C9A66B' }
  },
  'philosophy-rotunda': {
    id: 'philosophy-rotunda',
    nameKo: '철학의 원형홀',
    nameEn: 'Philosophy Rotunda',
    kicker: 'SHARED BUILDING · PHILOSOPHY ROTUNDA',
    descriptionKo: '돔 천창 아래 원형 복도가 이어지는 철학 전문 공동 건물 (후속 확장 예정).',
    implemented: false,
    layoutId: 'classic-hall',
    palette: { ...CLASSIC_PALETTE, wallHex: '#F1EEE6', accentHex: '#1E4D3B', brassHex: '#C49B52' }
  }
};

export function getSharedBuilding(id: SharedBuildingId = DEFAULT_SHARED_BUILDING_ID): SharedBuilding {
  return SHARED_BUILDINGS[id] ?? SHARED_BUILDINGS['classic-hall'];
}

/** Buildings that are catalogued for future phases (not yet buildable). */
export function listPlannedBuildings(): SharedBuilding[] {
  return Object.values(SHARED_BUILDINGS).filter((b) => b.id !== 'classic-hall');
}
