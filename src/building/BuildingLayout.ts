import type { BuildingLayoutId } from './SharedBuilding';
import type { RoomBounds } from '../library/LibrarySpace';

/**
 * Reading Atlas — Shared Building layout.
 *
 * Scaled for the 1.70 m Reading Atlas character (collision radius 0.27 m, walk speed 1.45 m/s):
 *  - one long hall (10.4 m × 23 m) split into three zones along Z:
 *      lobby (south, +Z)  →  main corridor (centre)  →  reading lounge (north, -Z)
 *  - door slots sit on the west (-X, rooms 101–105) and east (+X, rooms 106–110) walls,
 *    spaced 2.3 m apart so every 1.18 m doorway has a clear wall pier for its plaque.
 *  - the corridor's central walking lane (x between -2.6 and +2.6) is kept free of furniture,
 *    and every door approach point is collision-free (no furniture or pilaster overlaps it).
 */

export type BuildingZoneId = 'lobby' | 'corridor' | 'lounge';

export interface BuildingZone {
  id: BuildingZoneId;
  labelKo: string;
  labelEn: string;
  /** Inclusive lower Z bound of the zone. */
  zMin: number;
  /** Exclusive upper Z bound of the zone. */
  zMax: number;
}

export interface DoorSlot {
  id: string;
  /** Zero-based slot index — also the order used for room numbering (101, 102, …). */
  index: number;
  side: 'west' | 'east';
  /** +1 for the west wall (inward normal +X), -1 for the east wall (inward normal -X). */
  inwardSign: 1 | -1;
  /** Wall-plane position of the doorway. */
  x: number;
  z: number;
  /** Clear standing spot in front of the door where [E] 입장하기 / TAP appears. */
  approachX: number;
  approachZ: number;
  /** Yaw that faces the door while standing at the approach point. */
  faceYaw: number;
  /** Yaw that faces into the corridor after exiting the room. */
  returnYaw: number;
  /** Follow-camera yaw that keeps the camera inside the corridor on return. */
  returnCamYaw: number;
  /** Display number assigned to this slot: 101, 102, … */
  roomNumber: string;
}

export interface BuildingLayout {
  id: BuildingLayoutId;
  bounds: RoomBounds;
  wallThickness: number;
  wainscotHeight: number;
  doorWidth: number;
  doorHeight: number;
  /** Clear distance from the wall plane to the door approach point. */
  approachInset: number;
  /** Prompt visibility radius around the approach point (m). */
  promptRadius: number;
  /** Plaque card focus radius around the approach point (m). */
  focusRadius: number;
  /** Lobby spawn (entering the building for the first time). */
  spawn: { x: number; z: number; yaw: number; camYaw: number };
  zones: BuildingZone[];
  doorSlots: DoorSlot[];
}

const HALF_WIDTH = 5.2;
const HALF_DEPTH = 11.5;
const WALL_HEIGHT = 4.2;
const APPROACH_INSET = 1.25;
const DOOR_WIDTH = 1.18;
const DOOR_HEIGHT = 2.36;
const FIRST_ROOM_NUMBER = 101;
const DOOR_Z_POSITIONS = [4.2, 1.9, -0.4, -2.7, -5.0];

function makeDoorSlot(side: 'west' | 'east', index: number, z: number): DoorSlot {
  const inwardSign: 1 | -1 = side === 'west' ? 1 : -1;
  return {
    id: `${side === 'west' ? 'w' : 'e'}${(index % 5) + 1}`,
    index,
    side,
    inwardSign,
    x: -inwardSign * HALF_WIDTH,
    z,
    approachX: -inwardSign * (HALF_WIDTH - APPROACH_INSET),
    approachZ: z,
    faceYaw: -inwardSign * (Math.PI / 2),
    returnYaw: inwardSign * (Math.PI / 2),
    // Camera sits toward the corridor centre and slightly toward the lobby so the
    // character is framed in front of their door without the wall clipping the camera.
    returnCamYaw: Math.atan2(-inwardSign * 0.65, -0.76),
    roomNumber: String(FIRST_ROOM_NUMBER + index)
  };
}

function buildDoorSlots(): DoorSlot[] {
  const slots: DoorSlot[] = [];
  DOOR_Z_POSITIONS.forEach((z, i) => slots.push(makeDoorSlot('west', i, z)));
  DOOR_Z_POSITIONS.forEach((z, i) => slots.push(makeDoorSlot('east', 5 + i, z)));
  return slots;
}

export const CLASSIC_HALL_LAYOUT: BuildingLayout = {
  id: 'classic-hall',
  bounds: {
    halfWidth: HALF_WIDTH,
    halfDepth: HALF_DEPTH,
    wallHeight: WALL_HEIGHT,
    gridStep: 0.25
  },
  wallThickness: 0.3,
  wainscotHeight: 1.02,
  doorWidth: DOOR_WIDTH,
  doorHeight: DOOR_HEIGHT,
  approachInset: APPROACH_INSET,
  promptRadius: 1.38,
  focusRadius: 2.4,
  spawn: { x: 0, z: 8.0, yaw: Math.PI, camYaw: Math.PI },
  zones: [
    { id: 'lounge', labelKo: '휴식 라운지', labelEn: 'READING LOUNGE', zMin: -HALF_DEPTH, zMax: -6.1 },
    { id: 'corridor', labelKo: '중앙 복도', labelEn: 'MAIN CORRIDOR', zMin: -6.1, zMax: 5.5 },
    { id: 'lobby', labelKo: '로비', labelEn: 'LOBBY', zMin: 5.5, zMax: HALF_DEPTH }
  ],
  doorSlots: buildDoorSlots()
};

export const BUILDING_LAYOUTS: Record<BuildingLayoutId, BuildingLayout> = {
  'classic-hall': CLASSIC_HALL_LAYOUT
};

export function getBuildingLayout(id: BuildingLayoutId): BuildingLayout {
  return BUILDING_LAYOUTS[id] ?? CLASSIC_HALL_LAYOUT;
}

export function getZoneForZ(layout: BuildingLayout, z: number): BuildingZone {
  for (const zone of layout.zones) {
    if (z >= zone.zMin && z < zone.zMax) return zone;
  }
  return layout.zones[layout.zones.length - 1];
}

/** Where the character spawns inside a personal room entered from the corridor. */
export function getRoomEntryView(spaceType: 'standalone' | 'room', bounds: RoomBounds): {
  x: number;
  z: number;
  yaw: number;
  camYaw: number;
  camPitch: number;
  camDistance: number;
} {
  if (spaceType === 'room') {
    // Inside the west-wall door area, facing into the room (+X). Placed in the clear pocket
    // between the starter desk/chair and the exit-door prompt (x = -hw + 1.05) so entering
    // shows no stray prompt, and far enough north that the follow camera frames the room.
    return {
      x: -bounds.halfWidth + 1.8,
      z: -bounds.halfDepth * 0.06,
      yaw: Math.PI / 2,
      camYaw: Math.PI,
      camPitch: 0.3,
      camDistance: 3.6
    };
  }
  return {
    x: 0,
    z: bounds.halfDepth * 0.42,
    yaw: Math.PI,
    camYaw: Math.PI,
    camPitch: 0.28,
    camDistance: 3.6
  };
}
