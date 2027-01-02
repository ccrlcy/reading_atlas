/**
 * Reading Atlas — Curated Peabody Atrium Exploration Catalog (PR #18).
 *
 * All coordinates align with the widened George Peabody Library atrium:
 *   - halfW = 6.4 m (inner width 12.8 m), halfL = 11.45 m
 *   - SHELF_X = 8.30 m, SHELF_Z = 13.35 m
 *   - TABLE_X = [-3.6, 3.6], TABLE_Z = [-6.6, -2.2, 2.2, 6.6]
 *
 * Content prioritises quality over volume: original archival descriptions and
 * concise public-domain literary/philosophical notes — no copyrighted long texts.
 */
import type { DiscoveryItem, MapZone, QuestDefinition, StampDefinition } from './types';

export const EXPLORATION_QUESTS: QuestDefinition[] = [
  {
    id: 'explore_plaza',
    order: 1,
    title: 'EXPLORE THE PLAZA',
    titleKo: '피바디 광장 탐험',
    hint: 'Walk into the central marble plaza.',
    hintKo: '중앙 대리석 광장으로 걸어가 보세요.',
    targetX: 0,
    targetZ: 0.4,
    targetLabel: 'Central Plaza',
    targetLabelKo: '중앙 광장',
    stampId: 'first_visit'
  },
  {
    id: 'find_bookshelf',
    order: 2,
    title: 'FIND THE BOOKSHELF',
    titleKo: '서가 찾기',
    hint: 'Approach a wall bookshelf and browse it.',
    hintKo: '벽면 서가에 다가가 서가를 열어 보세요.',
    targetX: -7.32,
    targetZ: -1.6,
    targetLabel: 'West Stack · Centre',
    targetLabelKo: '서쪽 중앙 서가',
    stampId: 'shelf_explorer'
  },
  {
    id: 'discover_book',
    order: 3,
    title: 'DISCOVER A BOOK',
    titleKo: '책 발견하기',
    hint: 'Choose a book from the shelf to open its page.',
    hintKo: '서가에서 책 한 권을 골라 상세 화면을 열어 보세요.',
    targetX: -7.32,
    targetZ: -1.6,
    targetLabel: 'Classic Shelf',
    targetLabelKo: '고전 서가'
  },
  {
    id: 'find_reading_place',
    order: 4,
    title: 'FIND YOUR READING PLACE',
    titleKo: '독서 자리 찾기',
    hint: 'Walk to a reading chair and take a seat.',
    hintKo: '열람석 의자로 이동해 자리에 앉아 보세요.',
    targetX: -4.4,
    targetZ: 2.2,
    targetLabel: 'Reading Chair',
    targetLabelKo: '열람석'
  },
  {
    id: 'read_book',
    order: 5,
    title: 'READ A BOOK',
    titleKo: '책 읽기',
    hint: 'Read actively: turn a page, write a note, or dwell 6s.',
    hintKo: '페이지를 넘기거나, 여백 노트를 적거나, 6초 이상 머물며 읽어 보세요.',
    targetX: -4.4,
    targetZ: 2.2,
    targetLabel: 'Reading Table',
    targetLabelKo: '열람 책상',
    stampId: 'first_reading'
  },
  {
    id: 'collect_quote',
    order: 6,
    title: 'COLLECT A QUOTE',
    titleKo: '문장 수집하기',
    hint: 'Save a passage to your MY STUDY collection.',
    hintKo: '마음에 남은 문장을 MY STUDY에 저장해 보세요.',
    targetX: -2.61,
    targetZ: 2.2,
    targetLabel: 'Save a Passage',
    targetLabelKo: '문장 저장',
    stampId: 'quote_collector'
  }
];

export const DISCOVERY_ITEMS: DiscoveryItem[] = [
  {
    id: 'disc-book-peabody-folio',
    kind: 'BOOK',
    title: 'The Founding Folio (1878)',
    titleKo: '피바디 도서관 개관 기록집',
    bodyEn:
      'A bound ledger describing how iron columns, bright glass, and open shelves were arranged so any visitor could read beneath natural sky.',
    bodyKo:
      '주철 기둥과 천창, 열린 서가를 어떻게 배치해 모든 방문객이 자연광 아래서 읽을 수 있게 했는지 기록한 초기 장서 목록입니다.',
    source: 'Archival Note · George Peabody Library, Baltimore',
    locationHint: 'West reading table, south-centre',
    locationHintKo: '서쪽 중앙 열람 책상',
    x: -3.28,
    z: 2.65,
    y: 0.785,
    yaw: 0.35
  },
  {
    id: 'disc-book-iron-catalogue',
    kind: 'BOOK',
    title: 'Catalogue of the Stack Hall',
    titleKo: '서가 홀 분류 목록',
    bodyEn:
      'Six vertical tiers hold nearly 300,000 volumes within reach of light. Early librarians organised them as an architecture of memory.',
    bodyKo:
      '6층 수직 회랑은 빛이 닿는 공간 안에 방대한 장서를 품고 있습니다. 초기 사서들은 이를 기억의 건축물로 정리했습니다.',
    source: 'Archival Note · Stack Hall Tier 0–5',
    locationHint: 'East reading table, north-centre',
    locationHintKo: '동쪽 중앙 열람 책상',
    x: 3.28,
    z: -2.65,
    y: 0.785,
    yaw: -0.45
  },
  {
    id: 'disc-quote-plaza-silence',
    kind: 'QUOTE',
    title: 'A Quiet Room for Thought',
    titleKo: '사색을 위한 고요한 방',
    bodyEn: '“A library is not a luxury but one of the necessities of life.”',
    bodyKo: '“도서관은 사치가 아니라 삶을 지탱하는 필수품 중 하나다.”',
    source: 'Henry Ward Beecher · Public domain',
    locationHint: 'Centre of the emerald plaza runner',
    locationHintKo: '중앙 에메랄드 광장 한가운데',
    x: 0,
    z: 0.25,
    y: 0.008,
    yaw: 0.1
  },
  {
    id: 'disc-quote-seneca-edge',
    kind: 'QUOTE',
    title: 'On Few and Steady Books',
    titleKo: '소수의 깊은 책에 대하여',
    bodyEn: '“Be careful not to scatter your mind over too many authors; linger with those that nourish you.”',
    bodyKo: '“너무 많은 저자에게 마음을 흩뜨리지 말라. 자신을 깊이 길러 주는 문장 곁에 오래 머물라.”',
    source: 'Seneca, Epistulae Morales · Adapted summary',
    locationHint: 'East reading table, south row',
    locationHintKo: '동쪽 남측 열람 책상',
    x: 3.28,
    z: 6.2,
    y: 0.785,
    yaw: -0.22,
    linkedQuoteId: 'seneca-2-2'
  },
  {
    id: 'disc-bookmark-emerald',
    kind: 'BOOKMARK',
    title: 'Emerald Ribbon Bookmark',
    titleKo: '에메랄드 리본 책갈피',
    bodyEn:
      'Dyed to echo the banker’s lamp shades lining the reading hall. Leave it between chapters whenever you pause to reflect.',
    bodyKo:
      '열람석 뱅커스 램프의 초록빛을 닮은 리본 책갈피입니다. 잠시 생각을 멈출 때마다 장 사이에 끼워 두는 작은 표시입니다.',
    source: 'Reading Atlas Collection · Bookmark 01',
    locationHint: 'West reading table, north-centre',
    locationHintKo: '서쪽 북측 중앙 책상',
    x: -3.28,
    z: -1.8,
    y: 0.785,
    yaw: 0.65
  },
  {
    id: 'disc-bookmark-brass',
    kind: 'BOOKMARK',
    title: 'Brass Folio Marker',
    titleKo: '황동 서표',
    bodyEn:
      'Stamped with the geometry of the skylight ribs above. Over time, brass gathers a soft patina from every reader’s hand.',
    bodyKo:
      '천창 격자의 비례를 새긴 얇은 황동 서표입니다. 시간이 흐르며 독자들의 손길을 타고 은은한 빛을 머금습니다.',
    source: 'Reading Atlas Collection · Bookmark 02',
    locationHint: 'North edge of the central plaza',
    locationHintKo: '중앙 광장 북쪽 끝',
    x: 0,
    z: -5.8,
    y: 0.008,
    yaw: 0.0
  },
  {
    id: 'disc-note-lind-sketch',
    kind: 'NOTE',
    title: 'Edmund G. Lind’s Proportion Note',
    titleKo: '에드먼드 린드의 비례 메모',
    bodyEn:
      '“Keep the floor open and the iron pale, so the room breathes upward toward the glass. Let the reader feel held, never crowded.”',
    bodyKo:
      '“바닥은 비우고 주철은 밝게 두어 공간이 유리 천창을 향해 숨 쉬게 하라. 읽는 이가 답답함이 아니라 품어지는 감각을 느끼게 하라.”',
    source: 'Curatorial Note · After Edmund G. Lind (1878)',
    locationHint: 'West outer circulation corridor',
    locationHintKo: '서쪽 바깥 순환 통로',
    x: -5.45,
    z: -5.2,
    y: 0.008,
    yaw: 0.42
  },
  {
    id: 'disc-note-reader-1894',
    kind: 'NOTE',
    title: 'A Reader’s Pencil Note (1894)',
    titleKo: '1894년 독자의 연필 메모',
    bodyEn:
      '“Arrived in rain, stayed until dusk. When the lamps came on beneath the blue skylight, the hall felt quieter than winter.”',
    bodyKo:
      '“비 오는 오후에 들어와 해 질 녘까지 머물렀다. 푸른 천창 아래 램프가 켜지자 도서관이 겨울보다 더 고요해졌다.”',
    source: 'Fictional Archival Fragment · Reading Atlas',
    locationHint: 'East outer circulation corridor',
    locationHintKo: '동쪽 바깥 순환 통로',
    x: 5.45,
    z: 4.4,
    y: 0.008,
    yaw: -0.35
  },
  {
    id: 'disc-arch-skylight',
    kind: 'ARCHITECTURE',
    title: 'The 61-Foot Laylight',
    titleKo: '18.6m 천창과 수직 빛',
    bodyEn:
      'Daylight filters through a recessed coffered laylight 18.6 metres above the marble floor, softening glare so every gallery stays legible.',
    bodyKo:
      '대리석 바닥 위 18.6m 높이에 자리한 우물형 천창이 강한 햇살을 부드럽게 걸러내어 6층 회랑 전체를 균일하게 비춥니다.',
    source: 'Architecture Record · Plate 01',
    locationHint: 'South plaza looking upward',
    locationHintKo: '남쪽 광장 (천창 아래)',
    x: 0,
    z: 5.2,
    y: 0.008,
    yaw: 0.0
  },
  {
    id: 'disc-arch-portal',
    kind: 'ARCHITECTURE',
    title: 'The Far-End Archway',
    titleKo: '북측 아치 포털과 회랑',
    bodyEn:
      'Beyond the central hall sits the arched wooden threshold — a quiet hinge between the Peabody stack hall and the wider atlas of libraries.',
    bodyKo:
      '중앙 광장 끝에 자리한 아치형 문턱은 피바디 열람 홀과 세계 40곳의 도서관 아틀라스를 이어 주는 조용한 경계입니다.',
    source: 'Architecture Record · Plate 02',
    locationHint: 'Threshold before the far archway',
    locationHintKo: '북측 아치 포털 앞',
    x: 0,
    z: -10.4,
    y: 0.008,
    yaw: Math.PI
  }
];

export const EXPLORATION_STAMPS: StampDefinition[] = [
  {
    id: 'first_visit',
    title: 'First Visit',
    titleKo: '첫 방문 도장',
    subtitle: 'Entered the Peabody plaza',
    subtitleKo: '피바디 중앙 광장 첫 발자국',
    glyph: 'I'
  },
  {
    id: 'shelf_explorer',
    title: 'Stack Explorer',
    titleKo: '서가 탐험 도장',
    subtitle: 'Browsed a library stack',
    subtitleKo: '서가에 다가가 장서를 살핌',
    glyph: 'II'
  },
  {
    id: 'first_reading',
    title: 'First Reading',
    titleKo: '첫 독서 도장',
    subtitle: 'Lingered over a real passage',
    subtitleKo: '고전 한 편을 차분히 읽음',
    glyph: 'III'
  },
  {
    id: 'quote_collector',
    title: 'Quote Keeper',
    titleKo: '문장 수집 도장',
    subtitle: 'Saved a passage to My Study',
    subtitleKo: '인상적인 문장을 서재에 보관',
    glyph: 'IV'
  },
  {
    id: 'peabody_complete',
    title: 'Peabody Complete',
    titleKo: '피바디 탐험 완료 도장',
    subtitle: 'Completed the first-visit journey',
    subtitleKo: '첫 방문 탐험 여정을 마침',
    glyph: '✦'
  }
];

export const MAP_ZONES: MapZone[] = [
  { id: 'zone-plaza', label: 'Central Plaza', labelKo: '중앙 광장', x: 0, z: 0, kind: 'plaza' },
  { id: 'zone-west-corridor', label: 'West Corridor', labelKo: '서쪽 순환 통로', x: -5.5, z: 0, kind: 'corridor' },
  { id: 'zone-east-corridor', label: 'East Corridor', labelKo: '동쪽 순환 통로', x: 5.5, z: 0, kind: 'corridor' },
  { id: 'zone-shelf-w', label: 'West Stacks', labelKo: '서쪽 서가', x: -7.32, z: -1.6, kind: 'shelf' },
  { id: 'zone-shelf-e', label: 'East Stacks', labelKo: '동쪽 서가', x: 7.32, z: 0.8, kind: 'shelf' },
  { id: 'zone-reading-w', label: 'West Reading Tables', labelKo: '서쪽 열람석', x: -3.6, z: 2.2, kind: 'reading' },
  { id: 'zone-reading-e', label: 'East Reading Tables', labelKo: '동쪽 열람석', x: 3.6, z: 2.2, kind: 'reading' },
  { id: 'zone-portal', label: 'Atlas Archway', labelKo: '아틀라스 포털', x: 0, z: -12.0, kind: 'portal' }
];

export function getQuestById(id: string): QuestDefinition | undefined {
  return EXPLORATION_QUESTS.find((q) => q.id === id);
}

export function getDiscoveryById(id: string): DiscoveryItem | undefined {
  return DISCOVERY_ITEMS.find((d) => d.id === id);
}

export function getStampById(id: string): StampDefinition | undefined {
  return EXPLORATION_STAMPS.find((s) => s.id === id);
}

export function detectZoneAt(x: number, z: number): MapZone | null {
  if (Math.abs(x) <= 2.9 && Math.abs(z) <= 5.8) return MAP_ZONES[0]; // central plaza
  if (z <= -10.5 && Math.abs(x) <= 2.2) return MAP_ZONES[7]; // portal
  if (x <= -6.6) return MAP_ZONES[3]; // west stacks
  if (x >= 6.6) return MAP_ZONES[4]; // east stacks
  if (x <= -4.7 && x > -6.6) return MAP_ZONES[1]; // west corridor
  if (x >= 4.7 && x < 6.6) return MAP_ZONES[2]; // east corridor
  if (x < -2.6 && x > -4.7) return MAP_ZONES[5]; // west tables
  if (x > 2.6 && x < 4.7) return MAP_ZONES[6]; // east tables
  return null;
}

/**
 * Simple obstacle-aware route polyline across the widened Peabody atrium.
 * Routes through the clear central plaza (|x| <= 2.6) or outer corridors (|x| >= 5.5)
 * so the guided dashed line never cuts straight across a reading table row.
 */
export function buildGuidePath(
  fromX: number,
  fromZ: number,
  toX: number,
  toZ: number
): Array<[number, number]> {
  const pts: Array<[number, number]> = [[fromX, fromZ]];
  const crossesWestTables = (fromX > -3.0 && toX < -4.1) || (fromX < -4.1 && toX > -3.0);
  const crossesEastTables = (fromX < 3.0 && toX > 4.1) || (fromX > 4.1 && toX < 3.0);

  if (crossesWestTables || crossesEastTables) {
    // Slip cleanly through the open horizontal gap between table rows (z = ±4.4 or 0 or ±8.8)
    const gaps = [-8.8, -4.4, 0, 4.4, 8.8];
    const midZ = (fromZ + toZ) / 2;
    const bestGap = gaps.reduce((best, g) => (Math.abs(g - midZ) < Math.abs(best - midZ) ? g : best), 0);
    pts.push([fromX, bestGap]);
    pts.push([toX, bestGap]);
  }
  pts.push([toX, toZ]);
  return pts;
}
