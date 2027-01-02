/**
 * Reading Atlas — Exploration & Discovery types (PR #18).
 *
 * Designed as an additive, non-competitive archive experience layered onto the
 * Peabody atrium: quests guide first-time visitors softly without blocking
 * movement, discoveries reward quiet curiosity, stamps mark milestones, and
 * journal entries build a personal reading record inside MY STUDY.
 */

export type DiscoveryKind = 'BOOK' | 'QUOTE' | 'BOOKMARK' | 'NOTE' | 'ARCHITECTURE';

export type QuestId =
  | 'explore_plaza'
  | 'find_bookshelf'
  | 'discover_book'
  | 'find_reading_place'
  | 'read_book'
  | 'collect_quote';

export type StampId =
  | 'first_visit'
  | 'shelf_explorer'
  | 'first_reading'
  | 'quote_collector'
  | 'peabody_complete';

export type ExplorationEventType = 'visit' | 'discover' | 'quest' | 'stamp' | 'book' | 'quote';

export interface DiscoveryItem {
  id: string;
  kind: DiscoveryKind;
  title: string;
  titleKo: string;
  /** Short original description or brief public-domain quote. */
  bodyKo: string;
  bodyEn: string;
  /** Attribution / archival provenance line. */
  source: string;
  /** Subtle location hint shown on undiscovered archive slots. */
  locationHint: string;
  locationHintKo: string;
  /** World XZ position in metres inside the widened Peabody atrium. */
  x: number;
  z: number;
  /** Placement height in metres (0 = floor plaque, 0.785 = reading table surface). */
  y: number;
  /** Facing angle in radians. */
  yaw: number;
  /** Optional linked ClassicPassage id if opening this discovery references a book. */
  linkedQuoteId?: string;
}

export interface QuestDefinition {
  id: QuestId;
  order: number;
  title: string;
  titleKo: string;
  hint: string;
  hintKo: string;
  /** Map destination XZ when user taps "Guide" on the active quest. */
  targetX: number;
  targetZ: number;
  targetLabel: string;
  targetLabelKo: string;
  /** Optional stamp awarded on completion. */
  stampId?: StampId;
}

export interface StampDefinition {
  id: StampId;
  title: string;
  titleKo: string;
  subtitle: string;
  subtitleKo: string;
  glyph: string;
}

export interface MapZone {
  id: string;
  label: string;
  labelKo: string;
  x: number;
  z: number;
  kind: 'plaza' | 'shelf' | 'reading' | 'portal' | 'corridor';
}

export interface ExplorationLogEntry {
  id: string;
  eventType: ExplorationEventType;
  targetId: string;
  label: string;
  occurredAt: string;
}

export interface MapDestination {
  id: string;
  label: string;
  labelKo: string;
  x: number;
  z: number;
}

export interface ExplorationState {
  version: 1;
  activeQuestId: QuestId | null;
  completedQuests: Record<string, string>; // questId -> ISO completedAt
  discoveries: Record<string, { kind: DiscoveryKind; discoveredAt: string }>;
  visitedPlaces: Record<string, string>; // zoneId -> ISO first visitedAt
  stamps: Record<string, string>; // stampId -> ISO awardedAt
  journal: ExplorationLogEntry[];
  destination: MapDestination | null;
  updatedAt: string;
}

export interface ExplorationSummary {
  discoveriesFound: number;
  discoveriesTotal: number;
  placesVisited: number;
  placesTotal: number;
  questsCompleted: number;
  questsTotal: number;
  stampsEarned: number;
  stampsTotal: number;
  allQuestsDone: boolean;
}
