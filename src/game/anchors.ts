/**
 * Reading Atlas — interactable anchor sockets (Milestone 2).
 *
 * Follows the shared `InteractableAnchor` contract in docs/CHARACTER_SPEC.md §5
 * so the same character / interaction code works in every future library.
 * Peabody's seats are built from the deterministic chair positions exported by
 * the furniture generator, so a seat anchor always lines up with a real chair.
 */
import { SHELF_X } from '../scene/dimensions';
import { TABLE_HALF, TABLE_X, type SeatSpot } from '../scene/furniture';
import { DISCOVERY_ITEMS } from '../exploration/catalog';

export type AnchorKind = 'seat' | 'bookshelf' | 'reading_spot' | 'window_view' | 'portal' | 'discovery';

export interface InteractableAnchor {
  id: string;
  kind: AnchorKind;
  /** World position in metres — on the floor plane at the interaction spot. */
  position: [number, number, number];
  /** Facing angle in radians (0 = +Z, forward = [sin(yaw), 0, cos(yaw)]). */
  yaw: number;
  /** Default 0.45 m (docs/CHARACTER_SPEC.md). */
  seatHeight?: number;
  /** Default 0.75 m (reading-table top). */
  deskHeight?: number;
  /** Prompt label (EN) shown in the editorial proximity chip. */
  label: string;
  labelKo: string;
  /** Where the reader stands after leaving a seat. */
  standPoint?: [number, number];
  /** Optional table / shelf identifier for prompts and future save data. */
  group?: string;
}

export const SEAT_HEIGHT_M = 0.45;
export const DESK_HEIGHT_M = 0.75;

const forward = (yaw: number): [number, number] => [Math.sin(yaw), Math.cos(yaw)];

/** Distance at which each anchor kind offers its proximity prompt. */
export const INTERACT_RADIUS: Record<AnchorKind, number> = {
  seat: 1.45,
  bookshelf: 1.65,
  reading_spot: 1.3,
  window_view: 2.0,
  portal: 2.0,
  discovery: 1.75
};

export function buildPeabodyAnchors(seats: SeatSpot[]): InteractableAnchor[] {
  const anchors: InteractableAnchor[] = [];
  const standMaxX = SHELF_X - 0.8;

  /* ---- reading seats (24 chairs, seat_y = 0.45 m) ---- */
  seats.forEach((s, i) => {
    const [fx, fz] = forward(s.yaw);
    // Stand up just behind the chair (away from the table), clear of the chair collider.
    const standX = Math.max(-standMaxX, Math.min(standMaxX, s.x - fx * 0.8));
    const standZ = Math.max(-12.5, Math.min(12.5, s.z - fz * 0.8));
    anchors.push({
      id: `seat-${String(i + 1).padStart(2, '0')}`,
      kind: 'seat',
      position: [s.x, 0, s.z],
      yaw: s.yaw,
      seatHeight: SEAT_HEIGHT_M,
      deskHeight: DESK_HEIGHT_M,
      label: 'Sit / Read',
      labelKo: '앉아 읽기',
      standPoint: [standX, standZ],
      group: `Table ${s.tableX < 0 ? 'W' : 'E'} · ${s.tableZ}`
    });
  });

  /* ---- desk reading spots (the aisle edge of each reading table) ---- */
  const tableZ = [-6.6, -2.2, 2.2, 6.6];
  const westSpotX = TABLE_X[0] + TABLE_HALF.x + 0.51; // -2.61 m
  const eastSpotX = TABLE_X[1] - TABLE_HALF.x - 0.51; // +2.61 m
  tableZ.forEach((tz, i) => {
    // West row: spot on the aisle side facing the table (-X → yaw -π/2)
    anchors.push({
      id: `desk-w-${i + 1}`,
      kind: 'reading_spot',
      position: [westSpotX, 0, tz],
      yaw: -Math.PI / 2,
      deskHeight: DESK_HEIGHT_M,
      label: 'Read at Desk',
      labelKo: '책상에서 읽기',
      group: `West table · z ${tz}`
    });
    // East row: spot on the aisle side facing the table (+X → yaw +π/2)
    anchors.push({
      id: `desk-e-${i + 1}`,
      kind: 'reading_spot',
      position: [eastSpotX, 0, tz],
      yaw: Math.PI / 2,
      deskHeight: DESK_HEIGHT_M,
      label: 'Read at Desk',
      labelKo: '책상에서 읽기',
      group: `East table · z ${tz}`
    });
  });

  /* ---- hero bookshelves (ground-tier wall cases, ±SHELF_X) ---- */
  const shelfStandX = SHELF_X - 0.98; // ±7.32 m
  const shelves: Array<{ id: string; x: number; z: number; yaw: number; label: string }> = [
    { id: 'shelf-w-1', x: -shelfStandX, z: -7.8, yaw: -Math.PI / 2, label: 'West Stack · North' },
    { id: 'shelf-w-2', x: -shelfStandX, z: -1.6, yaw: -Math.PI / 2, label: 'West Stack · Centre' },
    { id: 'shelf-w-3', x: -shelfStandX, z: 4.8, yaw: -Math.PI / 2, label: 'West Stack · South' },
    { id: 'shelf-e-1', x: shelfStandX, z: -5.4, yaw: Math.PI / 2, label: 'East Stack · North' },
    { id: 'shelf-e-2', x: shelfStandX, z: 0.8, yaw: Math.PI / 2, label: 'East Stack · Centre' },
    { id: 'shelf-e-3', x: shelfStandX, z: 7.0, yaw: Math.PI / 2, label: 'East Stack · South' }
  ];
  shelves.forEach((s) => {
    anchors.push({
      id: s.id,
      kind: 'bookshelf',
      position: [s.x, 0, s.z],
      yaw: s.yaw,
      label: 'Browse Shelf',
      labelKo: '서가 둘러보기',
      group: s.label
    });
  });

  /* ---- far-end archway portal ---- */
  anchors.push({
    id: 'portal-far',
    kind: 'portal',
    position: [0, 0, -12.45],
    yaw: Math.PI,
    label: 'Enter Portal · Atlas',
    labelKo: '포털 · 40곳 아틀라스',
    group: 'Far-end archway'
  });

  /* ---- exploration discovery items (PR #18) ---- */
  DISCOVERY_ITEMS.forEach((d) => {
    anchors.push({
      id: d.id,
      kind: 'discovery',
      position: [d.x, d.y, d.z],
      yaw: d.yaw,
      label: `Inspect · ${d.titleKo}`,
      labelKo: `발견 · ${d.titleKo}`,
      group: d.kind
    });
  });

  return anchors;
}

export interface NearestAnchor {
  anchor: InteractableAnchor;
  distance: number;
}

export function findNearestAnchor(
  anchors: InteractableAnchor[],
  x: number,
  z: number
): NearestAnchor | null {
  let best: NearestAnchor | null = null;
  for (const anchor of anchors) {
    const dx = anchor.position[0] - x;
    const dz = anchor.position[2] - z;
    const distance = Math.hypot(dx, dz);
    if (distance > INTERACT_RADIUS[anchor.kind]) continue;
    if (!best || distance < best.distance) best = { anchor, distance };
  }
  return best;
}
