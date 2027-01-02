import * as THREE from 'three';
import {
  CharacterController,
  type CharacterPromptInfo,
  type DoorInteractionTarget
} from '../character/CharacterController';
import type { OrientedCollider } from '../library/LibraryCollision';
import type { FurniturePlacement, FurnitureType } from '../library/LibrarySpace';
import {
  getZoneForZ,
  getBuildingLayout,
  type BuildingLayout,
  type BuildingZone,
  type DoorSlot
} from '../building/BuildingLayout';
import {
  BuildingRoomRegistry,
  type BuildingRegistrySnapshot,
  type RoomDoorAssignment
} from '../building/BuildingRoomRegistry';
import { createBuildingDoor, type BuildingDoorView } from '../building/BuildingDoor';
import {
  makeFloorMaterial,
  makePlasterMaterial,
  makeRugMaterial,
  makeRunnerMaterial,
  makeSignMaterial,
  makeWainscotMaterial,
  standardMat
} from '../building/BuildingMaterials';
import type { SharedBuilding } from '../building/SharedBuilding';
import { ReaderCharacter } from './reader';
import { createPersonalFurnitureMesh } from './PersonalLibraryFurniture';

/** How long the door leaf swings open before the room scene takes over (ms). */
const DOOR_OPEN_DELAY_MS = 320;

export interface BuildingDoorFocus {
  slotIndex: number;
  slotId: string;
  roomNumber: string;
  assignment: RoomDoorAssignment | null;
  canEnter: boolean;
  distance: number;
}

export interface SharedBuildingCallbacks {
  onPromptChange?: (prompt: CharacterPromptInfo | null) => void;
  onZoneChange?: (zone: BuildingZone) => void;
  onDoorFocusChange?: (focus: BuildingDoorFocus | null) => void;
  onRegistryChange?: (snapshot: BuildingRegistrySnapshot, previousAssignedCount: number | null) => void;
  onEnterRoom?: (assignment: RoomDoorAssignment) => void;
}

export interface SharedBuildingSceneState {
  buildingId: string;
  zone: string;
  zoneLabelKo: string;
  x: number;
  z: number;
  yaw: number;
  camYaw: number;
  camPitch: number;
  camDistance: number;
  prompt: string | null;
  focus: {
    slotIndex: number;
    slotId: string;
    roomNumber: string;
    spaceId: string | null;
    spaceName: string | null;
    assigned: boolean;
    canEnter: boolean;
    distance: number;
  } | null;
  assignedCount: number;
  slotCount: number;
  doors: Array<{
    slotIndex: number;
    slotId: string;
    roomNumber: string;
    spaceId: string | null;
    spaceName: string | null;
    canEnter: boolean;
    openAmount: number;
  }>;
}

function addBox(
  parent: THREE.Object3D,
  w: number,
  h: number,
  d: number,
  x: number,
  y: number,
  z: number,
  material: THREE.Material,
  castShadow = true,
  receiveShadow = true
): THREE.Mesh {
  const mesh = new THREE.Mesh(new THREE.BoxGeometry(w, h, d), material);
  mesh.position.set(x, y, z);
  mesh.castShadow = castShadow;
  mesh.receiveShadow = receiveShadow;
  parent.add(mesh);
  return mesh;
}

/**
 * Reading Atlas — Shared Building 3D scene (`classic-hall`).
 *
 * A walkable ivory-and-walnut library hall (lobby → main corridor → reading lounge)
 * lined with numbered door slots. Doors open the existing `LibrarySpace` rooms
 * through `onEnterRoom` — this scene never builds its own room model.
 * Movement, camera and collision reuse the shared `CharacterController`.
 */
export class SharedBuildingScene {
  readonly scene: THREE.Scene;
  readonly camera: THREE.PerspectiveCamera;
  readonly reader: ReaderCharacter;
  readonly character: CharacterController;
  readonly building: SharedBuilding;
  readonly layout: BuildingLayout;

  private readonly cb: SharedBuildingCallbacks;
  private readonly doors: BuildingDoorView[] = [];
  private readonly unsubRegistry: () => void;

  private snapshot: BuildingRegistrySnapshot;
  private currentZone: BuildingZone | null = null;
  private lastFocus: BuildingDoorFocus | null = null;
  private lastFocusKey = '\u0000';
  private lastTargetKey = '\u0000';
  private elapsed = 0;

  private transitioning = false;
  private transitionTimer: number | null = null;

  constructor(
    canvas: HTMLCanvasElement,
    building: SharedBuilding,
    registry: BuildingRoomRegistry,
    callbacks: SharedBuildingCallbacks = {}
  ) {
    this.building = building;
    this.cb = callbacks;
    this.layout = getBuildingLayout(building.layoutId);
    this.snapshot = registry.getSnapshot();

    this.scene = new THREE.Scene();
    this.scene.background = new THREE.Color('#E9E2D4');
    this.scene.fog = new THREE.Fog('#E9E2D4', 22, 48);

    const w = canvas.clientWidth || window.innerWidth;
    const h = canvas.clientHeight || window.innerHeight;
    this.camera = new THREE.PerspectiveCamera(52, w / h, 0.1, 90);

    this.setupLighting();
    this.buildShell();
    const decor = this.buildDecor();
    this.buildDoors();

    // Reuse the Reading Atlas v4 rigged reader (M/F avatar follows localStorage) + CharacterController.
    this.reader = new ReaderCharacter(4);
    this.scene.add(this.reader.group);
    void this.reader.load();

    this.character = new CharacterController(
      canvas,
      this.camera,
      this.reader,
      this.layout.bounds,
      decor.placements,
      {
        onPromptChange: (prompt) => this.cb.onPromptChange?.(prompt ?? null),
        onDoorInteract: (target) => this.handleDoorInteract(target)
      },
      { furnitureInteractions: false, extraColliders: decor.extraColliders }
    );

    this.applySnapshot(this.snapshot);
    this.unsubRegistry = registry.subscribe((snap, prev) => {
      this.snapshot = snap;
      this.applySnapshot(snap);
      this.cb.onRegistryChange?.(snap, prev);
      // Room list changed: force plaque/card refresh on the next tick.
      this.lastFocusKey = '\u0000';
      this.lastTargetKey = '\u0000';
      if (!this.transitioning) this.refreshFocus();
    });
  }

  /* ------------------------------------------------------------------ */
  /* Lighting                                                            */
  /* ------------------------------------------------------------------ */

  private setupLighting(): void {
    const pal = this.building.palette;
    this.scene.add(new THREE.HemisphereLight('#fff9ef', '#a08a72', 1.55));

    const sun = new THREE.DirectionalLight('#fff1d6', 1.9);
    sun.position.set(5.5, 13, 15);
    sun.target.position.set(0, 0.8, -1);
    sun.castShadow = true;
    sun.shadow.mapSize.set(1024, 1024);
    sun.shadow.camera.left = -11;
    sun.shadow.camera.right = 11;
    sun.shadow.camera.top = 16;
    sun.shadow.camera.bottom = -16;
    sun.shadow.camera.near = 1;
    sun.shadow.camera.far = 50;
    sun.shadow.bias = -0.0003;
    sun.shadow.normalBias = 0.04;
    this.scene.add(sun);
    this.scene.add(sun.target);

    // Warm 2700K fill pools: lobby, corridor ×2, reading lounge.
    const pools: Array<[number, number, number, number]> = [
      [0, 3.1, 8.1, 1.3],
      [0, 3.1, 2.6, 1.15],
      [0, 3.1, -1.8, 1.15],
      [0, 3.0, -8.3, 1.25]
    ];
    for (const [x, y, z, intensity] of pools) {
      const light = new THREE.PointLight(pal.glowHex, intensity, 11, 1.6);
      light.position.set(x, y, z);
      this.scene.add(light);
    }
  }

  /* ------------------------------------------------------------------ */
  /* Architecture shell                                                  */
  /* ------------------------------------------------------------------ */

  private buildShell(): void {
    const { halfWidth: hw, halfDepth: hd, wallHeight: wh } = this.layout.bounds;
    const t = this.layout.wallThickness;
    const pal = this.building.palette;
    const walnut = standardMat(pal.walnutHex, 0.68, 0.05);
    const walnutDark = standardMat(pal.walnutDarkHex, 0.72, 0.05);
    const brass = standardMat(pal.brassHex, 0.34, 0.82);
    const emerald = standardMat(pal.accentHex, 0.78, 0.04);
    const cream = standardMat(pal.creamHex, 0.86, 0.02);
    const glowWarm = standardMat('#FFF1D2', 0.4, 0.0, {
      emissive: pal.glowHex,
      emissiveIntensity: 1.15
    });
    const windowGlass = standardMat('#FFF7E6', 0.15, 0.0, {
      emissive: '#FFF0D0',
      emissiveIntensity: 0.95
    });

    /* Hardwood plank floor */
    const floorMat = makeFloorMaterial((hw * 2) / 0.88, (hd * 2) / 2.4);
    const floor = new THREE.Mesh(new THREE.BoxGeometry(hw * 2, 0.12, hd * 2), floorMat);
    floor.position.y = -0.06;
    floor.receiveShadow = true;
    this.scene.add(floor);

    /* Ceiling + walnut beams */
    const ceilingMat = standardMat(pal.ceilingHex, 0.92, 0.0);
    const ceiling = new THREE.Mesh(new THREE.BoxGeometry(hw * 2 + t * 2, 0.1, hd * 2 + t * 2), ceilingMat);
    ceiling.position.y = wh + 0.05;
    this.scene.add(ceiling);
    for (let z = -hd + 1.15; z < hd; z += 2.3) {
      const beam = new THREE.Mesh(new THREE.BoxGeometry(hw * 2, 0.18, 0.2), walnutDark);
      beam.position.set(0, wh - 0.09, z);
      this.scene.add(beam);
    }

    /* Perimeter walls: ivory plaster + walnut wainscot + brass chair rail + crown */
    const buildWall = (name: string, len: number, pos: [number, number, number], rotY: number): void => {
      const g = new THREE.Group();
      g.name = name;
      g.position.set(...pos);
      g.rotation.y = rotY;
      const plasterMat = makePlasterMaterial(len / 3.2, wh / 3.0, pal.wallHex);
      const wall = new THREE.Mesh(new THREE.BoxGeometry(len + t * 2, wh, t), plasterMat);
      wall.position.set(0, wh / 2, -t / 2);
      wall.receiveShadow = true;
      g.add(wall);

      const wainsMat = makeWainscotMaterial(len / 1.2);
      const wains = new THREE.Mesh(
        new THREE.BoxGeometry(len, this.layout.wainscotHeight, 0.045),
        wainsMat
      );
      wains.position.set(0, this.layout.wainscotHeight / 2, 0.0225);
      wains.receiveShadow = true;
      g.add(wains);

      addBox(g, len, 0.14, 0.07, 0, 0.07, 0.035, walnutDark, false, true);
      addBox(g, len, 0.055, 0.08, 0, this.layout.wainscotHeight + 0.02, 0.04, brass, false, false);
      addBox(g, len, 0.16, 0.09, 0, wh - 0.2, 0.045, cream, false, true);
      addBox(g, len, 0.05, 0.11, 0, wh - 0.13, 0.055, brass, false, false);
      this.scene.add(g);
    };
    buildWall('shell-wall-south', hw * 2, [0, 0, hd], Math.PI);
    buildWall('shell-wall-north', hw * 2, [0, 0, -hd], 0);
    buildWall('shell-wall-west', hd * 2, [-hw, 0, 0], Math.PI / 2);
    buildWall('shell-wall-east', hd * 2, [hw, 0, 0], -Math.PI / 2);

    /* Rugs: emerald corridor runner + woven lobby & lounge carpets */
    const runner = new THREE.Mesh(new THREE.PlaneGeometry(1.9, 11.7), makeRunnerMaterial());
    runner.rotation.x = -Math.PI / 2;
    runner.position.set(0, 0.012, -0.2);
    runner.receiveShadow = true;
    this.scene.add(runner);

    const lobbyRug = new THREE.Mesh(new THREE.PlaneGeometry(4.8, 3.0), makeRugMaterial('lobby'));
    lobbyRug.rotation.x = -Math.PI / 2;
    lobbyRug.position.set(0, 0.014, 8.2);
    lobbyRug.receiveShadow = true;
    this.scene.add(lobbyRug);

    const loungeRug = new THREE.Mesh(new THREE.PlaneGeometry(5.0, 3.1), makeRugMaterial('lounge'));
    loungeRug.rotation.x = -Math.PI / 2;
    loungeRug.position.set(0, 0.014, -8.35);
    loungeRug.receiveShadow = true;
    this.scene.add(loungeRug);

    /* Windows (walnut frames, mullions, glowing warm daylight panes) */
    const makeWindow = (w: number, h: number): THREE.Group => {
      const g = new THREE.Group();
      const frameT = 0.11;
      const pane = new THREE.Mesh(new THREE.PlaneGeometry(w, h), windowGlass);
      pane.position.z = 0.012;
      g.add(pane);
      addBox(g, w + frameT * 2, frameT, 0.15, 0, h / 2 + frameT / 2, 0, walnut);
      addBox(g, w + frameT * 2, frameT, 0.15, 0, -h / 2 - frameT / 2, 0, walnut);
      addBox(g, frameT, h, 0.15, -w / 2 - frameT / 2, 0, 0, walnut);
      addBox(g, frameT, h, 0.15, w / 2 + frameT / 2, 0, 0, walnut);
      addBox(g, 0.05, h, 0.06, 0, 0, 0.04, walnut);
      for (const yM of [-h * 0.17, h * 0.17]) {
        addBox(g, w, 0.05, 0.06, 0, yM, 0.04, walnut);
      }
      addBox(g, w + frameT * 2 + 0.18, 0.07, 0.24, 0, -h / 2 - frameT - 0.02, 0.06, brass);
      return g;
    };

    // South lobby wall — three tall windows behind the spawn point
    for (const x of [-1.55, 0, 1.55]) {
      const win = makeWindow(1.15, 2.45);
      win.position.set(x, 2.5, hd - 0.02);
      win.rotation.y = Math.PI;
      this.scene.add(win);
    }
    // Lobby side windows
    const westLobbyWin = makeWindow(1.35, 2.3);
    westLobbyWin.position.set(-hw + 0.02, 2.48, 8.6);
    westLobbyWin.rotation.y = Math.PI / 2;
    this.scene.add(westLobbyWin);
    const eastLobbyWin = makeWindow(1.35, 2.3);
    eastLobbyWin.position.set(hw - 0.02, 2.48, 8.6);
    eastLobbyWin.rotation.y = -Math.PI / 2;
    this.scene.add(eastLobbyWin);
    // Lounge north window
    const loungeWin = makeWindow(2.3, 2.35);
    loungeWin.position.set(0, 2.48, -hd + 0.02);
    this.scene.add(loungeWin);

    /* Archway pilasters & lintels marking the corridor zone */
    const archZ = [5.55, -6.15];
    for (const z of archZ) {
      for (const x of [-3.0, 3.0]) {
        addBox(this.scene, 0.36, wh, 0.36, x, wh / 2, z, walnut);
        addBox(this.scene, 0.48, 0.28, 0.48, x, 0.14, z, walnutDark);
        addBox(this.scene, 0.5, 0.13, 0.5, x, 1.08, z, brass);
        addBox(this.scene, 0.52, 0.24, 0.52, x, wh - 0.36, z, walnutDark);
      }
      addBox(this.scene, 6.4, 0.42, 0.34, 0, 3.55, z, cream);
      addBox(this.scene, 6.4, 0.08, 0.4, 0, 3.32, z, walnutDark);
      addBox(this.scene, 6.4, 0.035, 0.42, 0, 3.76, z, brass, false, false);
      addBox(this.scene, 0.36, 0.52, 0.38, 0, 3.55, z, brass);
      addBox(this.scene, 0.16, 0.3, 0.4, 0, 3.55, z, emerald, false, false);
    }

    /* Enamel hanging signs: corridor directory (both faces) + lounge sign */
    const corridorSignMat = makeSignMaterial('corridor');
    for (const rotY of [0, Math.PI]) {
      const sign = new THREE.Mesh(new THREE.PlaneGeometry(3.4, 0.66), corridorSignMat);
      sign.position.set(0, 2.86, 5.55 + (rotY === 0 ? 0.2 : -0.2));
      sign.rotation.y = rotY;
      this.scene.add(sign);
      addBox(this.scene, 0.03, 0.2, 0.03, -1.35, 3.28, 5.55 + (rotY === 0 ? 0.21 : -0.21), brass, false, false);
      addBox(this.scene, 0.03, 0.2, 0.03, 1.35, 3.28, 5.55 + (rotY === 0 ? 0.21 : -0.21), brass, false, false);
    }
    const loungeSignMat = makeSignMaterial('lounge');
    for (const rotY of [0, Math.PI]) {
      const sign = new THREE.Mesh(new THREE.PlaneGeometry(2.6, 0.5), loungeSignMat);
      sign.position.set(0, 2.88, -6.15 + (rotY === 0 ? 0.2 : -0.2));
      sign.rotation.y = rotY;
      this.scene.add(sign);
      addBox(this.scene, 0.03, 0.2, 0.03, -1.0, 3.24, -6.15 + (rotY === 0 ? 0.21 : -0.21), brass, false, false);
      addBox(this.scene, 0.03, 0.2, 0.03, 1.0, 3.24, -6.15 + (rotY === 0 ? 0.21 : -0.21), brass, false, false);
    }

    /* Wall sconces between corridor doors (brass arm + glowing frosted shade) */
    const shadeMat = glowWarm.clone();
    shadeMat.side = THREE.DoubleSide;
    const makeSconce = (): THREE.Group => {
      const g = new THREE.Group();
      addBox(g, 0.17, 0.32, 0.035, 0, 0, 0.018, brass);
      addBox(g, 0.035, 0.035, 0.17, 0, -0.03, 0.1, brass);
      const shade = new THREE.Mesh(new THREE.CylinderGeometry(0.075, 0.105, 0.2, 16, 1, true), shadeMat);
      shade.position.set(0, 0.12, 0.18);
      g.add(shade);
      const cap = new THREE.Mesh(new THREE.CylinderGeometry(0.08, 0.08, 0.022, 14), brass);
      cap.position.set(0, 0.23, 0.18);
      g.add(cap);
      const bulb = new THREE.Mesh(new THREE.SphereGeometry(0.035, 10, 8), glowWarm);
      bulb.position.set(0, 0.1, 0.18);
      g.add(bulb);
      return g;
    };
    for (const z of [3.05, 0.75, -1.55, -3.85]) {
      const west = makeSconce();
      west.position.set(-hw + 0.02, 2.35, z);
      west.rotation.y = Math.PI / 2;
      this.scene.add(west);
      const east = makeSconce();
      east.position.set(hw - 0.02, 2.35, z);
      east.rotation.y = -Math.PI / 2;
      this.scene.add(east);
    }
  }

  /* ------------------------------------------------------------------ */
  /* Lobby & lounge furniture (reuses existing personal-library models)   */
  /* ------------------------------------------------------------------ */

  private buildDecor(): { placements: FurniturePlacement[]; extraColliders: OrientedCollider[] } {
    const placements: FurniturePlacement[] = [];
    let n = 0;
    const add = (type: FurnitureType, x: number, z: number, rotY = 0, scale = 1): void => {
      placements.push({
        id: `bld_${type}_${n++}`,
        spaceId: 'shared-building',
        furnitureType: type,
        positionX: x,
        positionY: 0,
        positionZ: z,
        rotationY: rotY,
        scaleX: scale,
        scaleY: scale,
        scaleZ: scale
      });
    };

    // Lobby (south, +Z) — kept clear around the spawn point and the corridor lane
    add('bookshelf', -4.82, 9.9, Math.PI / 2, 1.1);
    add('bookshelf', 4.82, 9.9, -Math.PI / 2, 1.1);
    add('reading-chair', -3.5, 7.05, 1.2, 1.0);
    add('side-table', -2.55, 7.4, 0, 1.0);
    add('floor-lamp', -4.55, 6.35, 0, 1.0);
    add('plant', -2.0, 10.78, 0, 1.15);
    add('plant', 2.0, 10.78, 0, 1.15);
    add('ornament', 3.4, 6.35, 0, 1.0);

    // Reading lounge (north, -Z) — armchairs around a side table, bookshelves on three sides
    add('bookshelf', -4.82, -8.5, Math.PI / 2, 1.15);
    add('bookshelf', 4.82, -8.5, -Math.PI / 2, 1.15);
    add('bookshelf', -2.55, -11.0, 0, 1.15);
    add('bookshelf', 2.55, -11.0, 0, 1.15);
    add('reading-chair', -1.25, -8.3, 1.25, 1.0);
    add('reading-chair', 1.25, -8.3, -1.25, 1.0);
    add('side-table', 0, -8.35, 0, 1.0);
    add('floor-lamp', 2.75, -9.95, 0, 1.0);
    add('plant', -4.05, -10.55, 0, 1.15);
    add('plant', 4.05, -10.55, 0, 1.15);

    for (const p of placements) {
      const mesh = createPersonalFurnitureMesh(p, 'classic-library');
      this.scene.add(mesh);
    }

    // Archway pilasters are architecture, not furniture — add their footprints as OBB colliders.
    const extraColliders: OrientedCollider[] = [
      { id: 'pilaster_corridor_w', cx: -3.0, cz: 5.55, halfW: 0.22, halfD: 0.22, cos: 1, sin: 0 },
      { id: 'pilaster_corridor_e', cx: 3.0, cz: 5.55, halfW: 0.22, halfD: 0.22, cos: 1, sin: 0 },
      { id: 'pilaster_lounge_w', cx: -3.0, cz: -6.15, halfW: 0.22, halfD: 0.22, cos: 1, sin: 0 },
      { id: 'pilaster_lounge_e', cx: 3.0, cz: -6.15, halfW: 0.22, halfD: 0.22, cos: 1, sin: 0 }
    ];
    return { placements, extraColliders };
  }

  /* ------------------------------------------------------------------ */
  /* Doors                                                               */
  /* ------------------------------------------------------------------ */

  private buildDoors(): void {
    for (const slot of this.layout.doorSlots) {
      const door = createBuildingDoor(slot, this.building, this.layout);
      this.scene.add(door.group);
      this.doors[slot.index] = door;
    }
  }

  private applySnapshot(snapshot: BuildingRegistrySnapshot): void {
    this.layout.doorSlots.forEach((slot, i) => {
      this.doors[i]?.setAssignment(snapshot.assignments[slot.index] ?? null);
    });
  }

  /* ------------------------------------------------------------------ */
  /* Entry / exit transitions                                            */
  /* ------------------------------------------------------------------ */

  /** Places the character at the lobby spawn facing down the corridor. */
  resetToLobby(): void {
    this.cancelTransition();
    for (const d of this.doors) d.closeCue();
    const sp = this.layout.spawn;
    this.character.debugTeleport(sp.x, sp.z, sp.yaw);
    this.character.setCameraAngles(sp.camYaw, 0.3, 4.4);
    this.character.setEnabled(true);
    this.forceRefresh();
  }

  /** Returns from a room to the exact corridor spot in front of that room's door. */
  resumeAtSlot(slotIndex: number): void {
    this.cancelTransition();
    for (const d of this.doors) d.closeCue();
    const slot = this.layout.doorSlots[slotIndex];
    if (!slot) {
      this.resetToLobby();
      return;
    }
    this.character.debugTeleport(slot.approachX, slot.approachZ, slot.returnYaw);
    this.character.setCameraAngles(slot.returnCamYaw, 0.3, 4.4);
    this.character.setEnabled(true);
    this.forceRefresh();
  }

  private forceRefresh(): void {
    this.currentZone = null;
    this.lastFocusKey = '\u0000';
    this.lastTargetKey = '\u0000';
    this.lastFocus = null;
    this.refreshFocus();
  }

  private handleDoorInteract = (target: DoorInteractionTarget): void => {
    if (this.transitioning || target.kind !== 'enter') return;
    const slot = this.layout.doorSlots.find((s) => `door_${s.id}` === target.id);
    if (!slot) return;
    const assignment = this.snapshot.assignments[slot.index];
    // Client-side prototype gate: PRIVATE rooms of other owners never get a prompt,
    // and this guard blocks entry even if a prompt was somehow triggered.
    if (!assignment || !assignment.canEnter) return;

    this.doors[slot.index]?.openCue();
    this.transitioning = true;
    this.character.setEnabled(false);
    if (this.transitionTimer !== null) window.clearTimeout(this.transitionTimer);
    this.transitionTimer = window.setTimeout(() => {
      this.transitionTimer = null;
      this.transitioning = false;
      this.cb.onEnterRoom?.(assignment);
    }, DOOR_OPEN_DELAY_MS);
  };

  cancelTransition(): void {
    if (this.transitionTimer !== null) {
      window.clearTimeout(this.transitionTimer);
      this.transitionTimer = null;
    }
    this.transitioning = false;
  }

  /* ------------------------------------------------------------------ */
  /* Per-frame focus / prompt / zone                                     */
  /* ------------------------------------------------------------------ */

  private refreshFocus(): void {
    const pos = this.character.getCharacterWorldPosition();
    const zone = getZoneForZ(this.layout, pos.z);
    if (!this.currentZone || this.currentZone.id !== zone.id) {
      this.currentZone = zone;
      this.cb.onZoneChange?.(zone);
    }

    if (this.transitioning) {
      if (this.lastTargetKey !== '') {
        this.lastTargetKey = '';
        this.character.setDoorTarget(null);
      }
      return;
    }

    let bestSlot: DoorSlot | null = null;
    let bestDist = Infinity;
    let enterSlot: DoorSlot | null = null;
    let enterDist = Infinity;

    for (const slot of this.layout.doorSlots) {
      const d = Math.hypot(pos.x - slot.approachX, pos.z - slot.approachZ);
      if (d < bestDist) {
        bestDist = d;
        bestSlot = slot;
      }
      const a = this.snapshot.assignments[slot.index];
      if (a && a.canEnter && d <= this.layout.promptRadius && d < enterDist) {
        enterDist = d;
        enterSlot = slot;
      }
    }

    // HUD plaque card follows the closest door slot (within focus radius)
    let focus: BuildingDoorFocus | null = null;
    if (bestSlot && bestDist <= this.layout.focusRadius) {
      const a = this.snapshot.assignments[bestSlot.index] ?? null;
      focus = {
        slotIndex: bestSlot.index,
        slotId: bestSlot.id,
        roomNumber: bestSlot.roomNumber,
        assignment: a,
        canEnter: !!a?.canEnter,
        distance: Number(bestDist.toFixed(2))
      };
    }
    const focusKey = focus
      ? [
          focus.slotId,
          focus.assignment?.space.id ?? 'empty',
          focus.assignment?.space.name ?? '',
          focus.assignment?.space.updatedAt ?? '',
          focus.assignment?.visibilityId ?? '',
          focus.assignment?.canEnter ?? false
        ].join('|')
      : '';
    this.lastFocus = focus;
    if (focusKey !== this.lastFocusKey) {
      this.lastFocusKey = focusKey;
      this.cb.onDoorFocusChange?.(focus);
    }

    // CharacterController door prompt: nearest *enterable* door inside prompt radius
    const enterAssignment = enterSlot ? this.snapshot.assignments[enterSlot.index] : null;
    const targetKey = enterSlot && enterAssignment ? `door_${enterSlot.id}` : '';
    if (targetKey !== this.lastTargetKey) {
      this.lastTargetKey = targetKey;
      if (enterSlot && enterAssignment) {
        this.character.setDoorTarget({
          id: `door_${enterSlot.id}`,
          kind: 'enter',
          interactX: enterSlot.approachX,
          interactZ: enterSlot.approachZ,
          interactYaw: enterSlot.faceYaw,
          radius: this.layout.promptRadius,
          label: 'Enter Room',
          labelKo: '입장하기'
        });
      } else {
        this.character.setDoorTarget(null);
      }
    }
  }

  /* ------------------------------------------------------------------ */
  /* Loop / lifecycle                                                    */
  /* ------------------------------------------------------------------ */

  resize(width: number, height: number): void {
    this.camera.aspect = Math.max(0.1, width / Math.max(1, height));
    this.camera.updateProjectionMatrix();
  }

  update(dt: number): void {
    this.elapsed += dt;
    this.character.update(dt, this.elapsed);
    for (const d of this.doors) d.update(dt);
    this.refreshFocus();
  }

  getState(): SharedBuildingSceneState {
    const c = this.character.getSnapshot();
    const focus = this.lastFocus;
    return {
      buildingId: this.building.id,
      zone: this.currentZone?.id ?? '',
      zoneLabelKo: this.currentZone?.labelKo ?? '',
      x: c.x,
      z: c.z,
      yaw: c.yaw,
      camYaw: c.camYaw,
      camPitch: c.camPitch,
      camDistance: c.camDistance,
      prompt: c.prompt,
      focus: focus
        ? {
            slotIndex: focus.slotIndex,
            slotId: focus.slotId,
            roomNumber: focus.roomNumber,
            spaceId: focus.assignment?.space.id ?? null,
            spaceName: focus.assignment?.space.name ?? null,
            assigned: !!focus.assignment,
            canEnter: focus.canEnter,
            distance: focus.distance
          }
        : null,
      assignedCount: this.snapshot.assignedCount,
      slotCount: this.layout.doorSlots.length,
      doors: this.doors.map((door) => {
        const a = this.snapshot.assignments[door.slot.index];
        return {
          slotIndex: door.slot.index,
          slotId: door.slot.id,
          roomNumber: door.slot.roomNumber,
          spaceId: a?.space.id ?? null,
          spaceName: a?.space.name ?? null,
          canEnter: a?.canEnter ?? false,
          openAmount: door.getOpenAmount()
        };
      })
    };
  }

  dispose(): void {
    this.cancelTransition();
    this.unsubRegistry();
    this.character.dispose();
    this.reader.dispose();
    for (const door of this.doors) door.dispose();
    this.scene.traverse((obj) => {
      const mesh = obj as THREE.Mesh;
      if (mesh.geometry) mesh.geometry.dispose();
      const mat = mesh.material as THREE.Material | THREE.Material[] | undefined;
      const list = Array.isArray(mat) ? mat : mat ? [mat] : [];
      for (const m of list) {
        const withMap = m as THREE.MeshStandardMaterial;
        withMap.map?.dispose();
        m.dispose();
      }
    });
    this.scene.clear();
  }
}
