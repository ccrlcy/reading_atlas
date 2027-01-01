import {
  SPACE_THEMES,
  type LibrarySpace,
  type SpaceVisibility
} from '../library/LibrarySpace';
import type { LibrarySpaceManager } from '../library/LibrarySpaceManager';
import { canViewSpace, getVisibilityMeta } from '../library/SpacePermissions';
import { getBuildingLayout, type BuildingLayout, type DoorSlot } from './BuildingLayout';
import { DEFAULT_SHARED_BUILDING_ID, getSharedBuilding, type SharedBuildingId } from './SharedBuilding';

/**
 * A personal room (`LibrarySpace` with type 'room') assigned to one corridor door slot.
 * The registry only *maps* existing spaces — it never duplicates room data or models;
 * the room itself is still opened through the existing PersonalLibraryScene.
 */
export interface RoomDoorAssignment {
  space: LibrarySpace;
  /** 101, 102, … assigned by list order; re-assigned automatically when rooms change. */
  roomNumber: string;
  slotIndex: number;
  slot: DoorSlot;
  /** Client-side prototype access check (see canEnterSharedRoom). */
  canEnter: boolean;
  isOwnedByViewer: boolean;
  ownerLabel: string;
  visibilityId: SpaceVisibility;
  visibilityLabelKo: string;
  visibilityBadgeKo: string;
  themeNameKo: string;
}

export interface BuildingRegistrySnapshot {
  buildingId: SharedBuildingId;
  layoutId: string;
  slots: DoorSlot[];
  /** Parallel to slots: the assignment at each door slot (null = empty slot / 공실). */
  assignments: Array<RoomDoorAssignment | null>;
  /** Assigned rooms in corridor order. */
  rooms: RoomDoorAssignment[];
  assignedCount: number;
  /** Number of personal rooms that exist in storage (may exceed slots.length). */
  totalRooms: number;
  /** Rooms beyond the building's door capacity (kept intact, just not shown as doors yet). */
  overflow: LibrarySpace[];
  ownerId: string;
}

export type BuildingRegistryListener = (
  snapshot: BuildingRegistrySnapshot,
  previousAssignedCount: number | null
) => void;

/**
 * Client-side prototype permission check for entering a room from the corridor.
 * Owner is always allowed; non-owners follow the existing canViewSpace helper
 * (PRIVATE → blocked with no enter prompt, VISITORS/PUBLIC → allowed).
 *
 * NOTE: This is a client-side prototype check only — it is NOT server-verified
 * security. Visibility/ownership must be enforced by the Workers + D1 API once
 * authentication lands (see SpacePermissions.ts TODOs).
 */
export function canEnterSharedRoom(space: LibrarySpace, viewerId: string): boolean {
  return canViewSpace(space, viewerId);
}

function sortRoomsForNumbering(spaces: LibrarySpace[]): LibrarySpace[] {
  return [...spaces].sort((a, b) => {
    const byCreated = a.createdAt.localeCompare(b.createdAt);
    if (byCreated !== 0) return byCreated;
    return a.id.localeCompare(b.id);
  });
}

export class BuildingRoomRegistry {
  private readonly manager: LibrarySpaceManager;
  private readonly buildingId: SharedBuildingId;
  private readonly layout: BuildingLayout;
  private readonly listeners = new Set<BuildingRegistryListener>();
  private readonly unsubManager: () => void;
  private snapshotCache: BuildingRegistrySnapshot | null = null;
  private lastAssignedCount: number | null = null;

  constructor(manager: LibrarySpaceManager, buildingId: SharedBuildingId = DEFAULT_SHARED_BUILDING_ID) {
    this.manager = manager;
    this.buildingId = buildingId;
    this.layout = getBuildingLayout(getSharedBuilding(buildingId).layoutId);
    // Auto-update whenever rooms are created, renamed, re-themed or deleted.
    this.unsubManager = manager.subscribe(() => this.refresh());
  }

  getLayout(): BuildingLayout {
    return this.layout;
  }

  getBuildingId(): SharedBuildingId {
    return this.buildingId;
  }

  getSnapshot(): BuildingRegistrySnapshot {
    if (!this.snapshotCache) this.rebuild(false);
    return this.snapshotCache!;
  }

  /** Recomputes the slot assignments and notifies listeners. */
  refresh(): void {
    this.rebuild(true);
  }

  getAssignmentForSpace(spaceId: string): RoomDoorAssignment | null {
    const snap = this.getSnapshot();
    return snap.rooms.find((r) => r.space.id === spaceId) ?? null;
  }

  subscribe(fn: BuildingRegistryListener): () => void {
    this.listeners.add(fn);
    return () => this.listeners.delete(fn);
  }

  dispose(): void {
    this.unsubManager();
    this.listeners.clear();
  }

  private rebuild(emit: boolean): void {
    const ownerId = this.manager.getOwnerId();
    const rooms = sortRoomsForNumbering(this.manager.listSpaces('room'));
    const slots = this.layout.doorSlots;
    const assignments: Array<RoomDoorAssignment | null> = slots.map(() => null);
    const assigned: RoomDoorAssignment[] = [];

    rooms.forEach((space, i) => {
      if (i >= slots.length) return;
      const slot = slots[i];
      const vis = getVisibilityMeta(space.visibility);
      const isOwnedByViewer = space.ownerId === ownerId;
      const assignment: RoomDoorAssignment = {
        space,
        roomNumber: slot.roomNumber,
        slotIndex: slot.index,
        slot,
        canEnter: canEnterSharedRoom(space, ownerId),
        isOwnedByViewer,
        ownerLabel: isOwnedByViewer ? '나의 방' : '이웃 독자의 방',
        visibilityId: space.visibility,
        visibilityLabelKo: vis.labelKo,
        visibilityBadgeKo: vis.badgeKo,
        themeNameKo: (SPACE_THEMES[space.themeId] ?? SPACE_THEMES['classic-library']).nameKo
      };
      assignments[slot.index] = assignment;
      assigned.push(assignment);
    });

    const snapshot: BuildingRegistrySnapshot = {
      buildingId: this.buildingId,
      layoutId: this.layout.id,
      slots,
      assignments,
      rooms: assigned,
      assignedCount: assigned.length,
      totalRooms: rooms.length,
      overflow: rooms.slice(slots.length),
      ownerId
    };

    const previous = this.lastAssignedCount;
    this.snapshotCache = snapshot;
    this.lastAssignedCount = snapshot.assignedCount;
    if (emit) {
      for (const fn of this.listeners) fn(snapshot, previous);
    }
  }
}
