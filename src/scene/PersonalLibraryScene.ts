import * as THREE from 'three';
import { OrbitControls } from 'three/examples/jsm/controls/OrbitControls.js';
import {
  CharacterController,
  type CharacterControllerCallbacks,
  type DoorInteractionTarget
} from '../character/CharacterController';
import type { FurnitureEditor } from '../library/FurnitureEditor';
import {
  makeCurtainMaterial,
  makeExitSignMaterial,
  makeFloorMaterial,
  makeLightShaftMaterial,
  makePlasterMaterial,
  makeSoftGlowMaterial,
  makeWainscotMaterial,
  makeWindowViewMaterial,
  standardMat,
  type FloorPalette,
  type RoomStyleKind,
  type WainscotPalette
} from '../building/BuildingMaterials';
import {
  SPACE_THEMES,
  getRoomBounds,
  type FurniturePlacement,
  type LibrarySpace,
  type RoomBounds
} from '../library/LibrarySpace';
import {
  createPersonalFurnitureMesh,
  createSelectionRing
} from './PersonalLibraryFurniture';
import { ReaderCharacter } from './reader';
import {
  createExhibitionObject,
  disposeExhibitionObject,
  type BuiltExhibitionObject
} from './ExhibitionObjects';
import type { WallSide } from '../exhibition/slots';
import type { ExhibitionDisplayItem } from '../exhibition/types';

interface WallSegment {
  id: string;
  group: THREE.Group;
  materials: THREE.Material[];
  currentOpacity: number;
  targetOpacity: number;
}

export interface PersonalLibrarySceneOptions {
  /** Doorway the character can activate to leave the room (건물 방 → 복도). */
  exitDoor?: DoorInteractionTarget | null;
  /** Where to place the character on entry (defaults to the existing south-centre spawn). */
  spawn?: {
    x: number;
    z: number;
    yaw?: number;
    camYaw?: number;
    camPitch?: number;
    camDistance?: number;
  } | null;
  /** Called when a visitor/owner clicks or taps an exhibited book, frame or lectern. */
  onExhibitOpen?: (exhibitionId: string) => void;
}

/* ------------------------------------------------------------------ */
/* Per-theme interior looks                                            */
/* ------------------------------------------------------------------ */

interface RoomThemeVisual {
  /** Backdrop visible beyond the open-top walls (paper-mist tone). */
  backdrop: string;
  plasterTint: string;
  floor: FloorPalette;
  floorBorder: string;
  wainscot: WainscotPalette;
  wood: string;
  woodDark: string;
  brass: string;
  cream: string;
  emerald: string;
  rail: 'brass' | 'wood';
  pictureRail: boolean;
  windowView: RoomStyleKind;
  curtains: 'emerald' | 'linen' | 'none';
  sconceStyle: 'candle' | 'tube';
  sconceShade: string;
  light: {
    hemiSky: string;
    hemiGround: string;
    hemiIntensity: number;
    keyColor: string;
    keyIntensity: number;
    fillColor: string;
    fillIntensity: number;
    windowColor: string;
    windowIntensity: number;
    sconceColor: string;
    sconceIntensity: number;
  };
}

const ROOM_VISUALS: Record<LibrarySpace['themeId'], RoomThemeVisual> = {
  'classic-library': {
    backdrop: '#D9CFBB',
    plasterTint: '#F5F3EE',
    floor: {
      planks: ['#5E4030', '#684936', '#543829', '#634332'],
      grainLight: 'rgba(255,222,182,0.075)',
      grainDark: 'rgba(24,13,7,0.16)',
      gap: 'rgba(26,15,9,0.62)',
      edgeLight: 'rgba(255,230,200,0.08)',
      roughness: 0.66
    },
    floorBorder: '#3E2A1C',
    wainscot: {
      base: '#5A3E2B',
      panel: '#66472F',
      inset: '#5C402C',
      highlight: 'rgba(255,225,190,0.18)',
      shadow: 'rgba(13,7,4,0.34)',
      line: 'rgba(20,12,6,0.45)',
      grainLight: 'rgba(255,220,180,0.03)',
      grainDark: 'rgba(20,10,5,0.08)'
    },
    wood: '#5A3E2B',
    woodDark: '#3A2618',
    brass: '#B88A44',
    cream: '#EDE4D1',
    emerald: '#1E4D3B',
    rail: 'brass',
    pictureRail: true,
    windowView: 'classic',
    curtains: 'emerald',
    sconceStyle: 'candle',
    sconceShade: '#FFE3B4',
    light: {
      hemiSky: '#FFF7EA',
      hemiGround: '#8B755C',
      hemiIntensity: 1.0,
      keyColor: '#FFE8C6',
      keyIntensity: 2.15,
      fillColor: '#FFEFDB',
      fillIntensity: 0.55,
      windowColor: '#FFD79C',
      windowIntensity: 0.9,
      sconceColor: '#FFC98A',
      sconceIntensity: 0.5
    }
  },
  'cozy-reading-room': {
    backdrop: '#DFCFB2',
    plasterTint: '#F4EAD8',
    floor: {
      planks: ['#B98B5C', '#C4956A', '#AD7F53', '#BE8E60'],
      grainLight: 'rgba(255,238,208,0.10)',
      grainDark: 'rgba(94,58,28,0.16)',
      gap: 'rgba(96,62,34,0.5)',
      edgeLight: 'rgba(255,242,220,0.10)',
      roughness: 0.68
    },
    floorBorder: '#8C6A4A',
    wainscot: {
      base: '#8C6A4A',
      panel: '#987250',
      inset: '#866445',
      highlight: 'rgba(255,236,206,0.22)',
      shadow: 'rgba(52,32,14,0.30)',
      line: 'rgba(70,46,22,0.4)',
      grainLight: 'rgba(255,230,195,0.04)',
      grainDark: 'rgba(70,42,18,0.075)'
    },
    wood: '#8C6A4A',
    woodDark: '#634628',
    brass: '#C4994F',
    cream: '#F0E9DA',
    emerald: '#2E6F56',
    rail: 'brass',
    pictureRail: true,
    windowView: 'cozy',
    curtains: 'linen',
    sconceStyle: 'candle',
    sconceShade: '#FFE2AE',
    light: {
      hemiSky: '#FFF4E2',
      hemiGround: '#9A7E5F',
      hemiIntensity: 1.08,
      keyColor: '#FFE3B8',
      keyIntensity: 2.05,
      fillColor: '#FFE9CE',
      fillIntensity: 0.6,
      windowColor: '#FFD08E',
      windowIntensity: 1.0,
      sconceColor: '#FFC482',
      sconceIntensity: 0.55
    }
  },
  'modern-study': {
    backdrop: '#D5D1C8',
    plasterTint: '#EDEBE6',
    floor: {
      planks: ['#D6C8B4', '#CDBEA9', '#DCD0BD', '#C6B59E'],
      grainLight: 'rgba(255,250,240,0.16)',
      grainDark: 'rgba(120,102,82,0.12)',
      gap: 'rgba(112,98,82,0.4)',
      edgeLight: 'rgba(255,250,242,0.12)',
      roughness: 0.62
    },
    floorBorder: '#5A5148',
    wainscot: {
      base: '#34302D',
      panel: '#3B3633',
      inset: '#2E2A28',
      highlight: 'rgba(255,245,230,0.12)',
      shadow: 'rgba(0,0,0,0.4)',
      line: 'rgba(0,0,0,0.5)',
      grainLight: 'rgba(255,240,220,0.025)',
      grainDark: 'rgba(0,0,0,0.1)'
    },
    wood: '#4A4039',
    woodDark: '#26211E',
    brass: '#C49B52',
    cream: '#E7E1D7',
    emerald: '#2A5A48',
    rail: 'brass',
    pictureRail: false,
    windowView: 'modern',
    curtains: 'none',
    sconceStyle: 'tube',
    sconceShade: '#FFE9C8',
    light: {
      hemiSky: '#FFF9F0',
      hemiGround: '#989189',
      hemiIntensity: 1.15,
      keyColor: '#FFF0D8',
      keyIntensity: 2.0,
      fillColor: '#F7F1E8',
      fillIntensity: 0.55,
      windowColor: '#FFE3B8',
      windowIntensity: 0.6,
      sconceColor: '#FFDCAE',
      sconceIntensity: 0.42
    }
  }
};

/**
 * Exit-door interaction target for a personal room: the west-wall door already built
 * in `buildRoomShell`. Standing within 1.3 m opens the [E] 나가기 / TAP 나가기 prompt.
 */
export function getRoomExitDoorTarget(space: LibrarySpace): DoorInteractionTarget | null {
  if (space.type !== 'room') return null;
  const bounds = getRoomBounds(space.type);
  const doorZ = bounds.halfDepth * 0.48;
  return {
    id: 'exit_door',
    kind: 'exit',
    interactX: -bounds.halfWidth + 1.05,
    interactZ: doorZ,
    interactYaw: -Math.PI / 2,
    radius: 1.3,
    label: 'Exit to Corridor',
    labelKo: '나가기'
  };
}

function disposeObject3D(root: THREE.Object3D): void {
  root.traverse((obj) => {
    const mesh = obj as THREE.Mesh;
    if (mesh.geometry) mesh.geometry.dispose();
    const mat = mesh.material as THREE.Material | THREE.Material[] | undefined;
    const list = Array.isArray(mat) ? mat : mat ? [mat] : [];
    for (const m of list) {
      if (m.userData && m.userData.sharedMaterial) continue;
      const sm = m as THREE.MeshStandardMaterial;
      sm.map?.dispose();
      sm.emissiveMap?.dispose();
      m.dispose();
    }
  });
}

export class PersonalLibraryScene {
  readonly scene: THREE.Scene;
  readonly camera: THREE.PerspectiveCamera;
  readonly controls: OrbitControls;
  readonly reader: ReaderCharacter;
  readonly character: CharacterController;

  private readonly canvas: HTMLCanvasElement;
  private space: LibrarySpace;
  private bounds: RoomBounds;
  private editor: FurnitureEditor | null = null;
  private editMode = false;

  private readonly roomGroup = new THREE.Group();
  private readonly furnitureGroup = new THREE.Group();
  private readonly exhibitionGroup = new THREE.Group();
  private readonly gridHelperGroup = new THREE.Group();
  private wallSegments: WallSegment[] = [];
  private selectionRing: THREE.Mesh | null = null;
  private placementMeshes = new Map<string, THREE.Group>();

  /* PR #15 — Personal Exhibition objects (bookshelf book · framed writing · lectern) */
  private exhibitionItems: ExhibitionDisplayItem[] = [];
  private exhibitionEntries: Array<{
    id: string;
    exhibitionType: string;
    slotKey: string;
    wall: WallSide | null;
    group: THREE.Group;
    materials: THREE.Material[];
    textures: THREE.Texture[];
  }> = [];
  private exhibitionLayoutSig = '';
  private exhibitionRebuildTimer: number | null = null;
  private disposed = false;
  private readonly onExhibitOpen: ((exhibitionId: string) => void) | null;
  private exhibitTapPointerId: number | null = null;
  private exhibitTapStartX = 0;
  private exhibitTapStartY = 0;
  private exhibitTapStartTime = 0;

  private hemiLight!: THREE.HemisphereLight;
  private keyLight!: THREE.DirectionalLight;
  private fillLight!: THREE.DirectionalLight;
  private windowLight!: THREE.PointLight;
  private sconceLights: THREE.PointLight[] = [];

  private readonly raycaster = new THREE.Raycaster();
  private readonly occlusionRay = new THREE.Raycaster();
  private readonly occlusionDir = new THREE.Vector3();
  private readonly occlusionTarget = new THREE.Vector3();
  private readonly occlusionTarget2 = new THREE.Vector3();
  private readonly occlusionTargets: THREE.Vector3[] = [];
  private readonly pointerNdc = new THREE.Vector2();
  private readonly floorPlane = new THREE.Plane(new THREE.Vector3(0, 1, 0), 0);
  private readonly hitPoint = new THREE.Vector3();

  private activePointerId: number | null = null;
  private draggingSelected = false;
  private dragOffsetX = 0;
  private dragOffsetZ = 0;
  private unsubEditor: (() => void) | null = null;
  private elapsed = 0;

  constructor(
    canvas: HTMLCanvasElement,
    space: LibrarySpace,
    editor: FurnitureEditor | null = null,
    charCallbacks: CharacterControllerCallbacks = {},
    options: PersonalLibrarySceneOptions = {}
  ) {
    this.canvas = canvas;
    this.space = space;
    this.bounds = getRoomBounds(space.type);
    this.editor = editor;
    this.onExhibitOpen = options.onExhibitOpen ?? null;

    this.scene = new THREE.Scene();
    const theme = SPACE_THEMES[space.themeId] ?? SPACE_THEMES['classic-library'];
    this.scene.background = new THREE.Color(this.visual().backdrop ?? theme.wallHex);

    const w = canvas.clientWidth || window.innerWidth;
    const h = canvas.clientHeight || window.innerHeight;
    this.camera = new THREE.PerspectiveCamera(52, w / h, 0.1, 80);
    const camDist = space.type === 'room' ? 6.2 : 8.4;
    this.camera.position.set(camDist * 0.62, camDist * 0.56, camDist * 0.78);

    this.controls = new OrbitControls(this.camera, canvas);
    this.controls.enableDamping = true;
    this.controls.dampingFactor = 0.07;
    /* PR #16 — calm, consistent touch/mouse orbit feel (was default 1.0). */
    this.controls.rotateSpeed = 0.45;
    this.controls.zoomSpeed = 0.7;
    this.controls.target.set(0, 0.9, 0);
    this.controls.minDistance = 2.6;
    this.controls.maxDistance = space.type === 'room' ? 10.5 : 14.5;
    this.controls.maxPolarAngle = Math.PI * 0.47;
    this.controls.minPolarAngle = 0.25;

    this.setupLighting();
    this.applyThemeLighting();

    this.scene.add(this.roomGroup);
    this.scene.add(this.gridHelperGroup);
    this.scene.add(this.furnitureGroup);
    this.scene.add(this.exhibitionGroup);

    this.buildRoomShell();
    this.buildGridOverlay();

    // Reuse Reading Atlas ReaderCharacter (v4 rigged GLB · M/F avatar · procedural idle/walk/sit + AnimationMixer hook)
    this.reader = new ReaderCharacter(4);
    this.scene.add(this.reader.group);
    void this.reader.load();

    const initialPlacements = editor ? editor.getSnapshot().placements : [];
    this.character = new CharacterController(
      canvas,
      this.camera,
      this.reader,
      this.bounds,
      initialPlacements,
      charCallbacks
    );

    if (options.exitDoor) {
      this.character.setDoorTarget(options.exitDoor);
    }
    if (options.spawn) {
      const sp = options.spawn;
      this.character.debugTeleport(sp.x, sp.z, sp.yaw);
      this.character.setCameraAngles(
        sp.camYaw ?? sp.yaw ?? Math.PI,
        sp.camPitch ?? 0.3,
        sp.camDistance ?? 4.4
      );
    }

    if (editor) {
      this.attachEditor(editor);
    }

    canvas.addEventListener('pointerdown', this.onPointerDown);
    canvas.addEventListener('pointerdown', this.onExhibitPointerDown);
    window.addEventListener('pointermove', this.onPointerMove);
    window.addEventListener('pointerup', this.onPointerUp);
    window.addEventListener('pointerup', this.onExhibitPointerUp);
    window.addEventListener('pointercancel', this.onPointerUp);
    window.addEventListener('pointercancel', this.onExhibitPointerUp);
  }

  /* ------------------------------------------------------------------ */
  /* Personal Exhibition objects (PR #15)                                */
  /* ------------------------------------------------------------------ */

  /** Replaces the exhibited items (already live-joined against CREATOR STUDIO). */
  setExhibitions(items: ExhibitionDisplayItem[]): void {
    this.exhibitionItems = Array.isArray(items) ? items : [];
    this.rebuildExhibitions();
  }

  private clearExhibitionObjects(): void {
    for (const entry of this.exhibitionEntries) {
      this.exhibitionGroup.remove(entry.group);
      const built: BuiltExhibitionObject = {
        group: entry.group,
        wall: entry.wall,
        materials: entry.materials,
        textures: entry.textures
      };
      disposeExhibitionObject(built);
    }
    this.exhibitionEntries = [];
  }

  private exhibitionLayoutSignature(): string {
    const placements = this.editor?.getSnapshot().placements ?? [];
    return placements
      .filter((p) => p.furnitureType !== 'rug')
      .map(
        (p) =>
          `${p.id}:${p.furnitureType}:${p.positionX.toFixed(2)}:${p.positionZ.toFixed(2)}:${p.rotationY.toFixed(2)}:${p.scaleX.toFixed(2)}:${p.scaleZ.toFixed(2)}`
      )
      .sort()
      .join('|');
  }

  private rebuildExhibitions(): void {
    if (this.exhibitionRebuildTimer !== null) {
      window.clearTimeout(this.exhibitionRebuildTimer);
      this.exhibitionRebuildTimer = null;
    }
    this.clearExhibitionObjects();
    const placements = this.editor?.getSnapshot().placements ?? [];
    this.exhibitionLayoutSig = this.exhibitionLayoutSignature();
    const ctx = { spaceType: this.space.type, themeId: this.space.themeId, placements };
    for (const item of this.exhibitionItems) {
      const built = createExhibitionObject(item, ctx);
      if (!built) continue;
      this.exhibitionGroup.add(built.group);
      this.exhibitionEntries.push({
        id: item.exhibition.id,
        exhibitionType: item.exhibition.exhibitionType,
        slotKey: item.exhibition.slotKey,
        wall: built.wall,
        group: built.group,
        materials: built.materials,
        textures: built.textures
      });
    }
    this.applyExhibitionWallFade();
  }

  private scheduleExhibitionRebuild(): void {
    if (this.exhibitionRebuildTimer !== null) return;
    this.exhibitionRebuildTimer = window.setTimeout(() => {
      this.exhibitionRebuildTimer = null;
      if (!this.disposed) this.rebuildExhibitions();
    }, 60);
  }

  /** Frames mounted on a wall fade together with that wall's occlusion opacity. */
  private applyExhibitionWallFade(): void {
    for (const entry of this.exhibitionEntries) {
      if (!entry.wall) continue;
      const seg = this.wallSegments.find((s) => s.id === `wall-${entry.wall}`);
      const opacity = seg ? seg.currentOpacity : 1;
      for (const m of entry.materials) {
        m.transparent = opacity < 0.99;
        m.depthWrite = opacity >= 0.99;
        m.opacity = opacity;
      }
      entry.group.visible = opacity > 0.02;
    }
  }

  /** Debug/E2E snapshot: projected screen centers + wall-fade state of each exhibit. */
  getExhibitionState(): {
    count: number;
    items: Array<{
      id: string;
      exhibitionType: string;
      slotKey: string;
      wall: WallSide | null;
      visible: boolean;
      wallOpacity: number;
      center: [number, number, number];
      screen: [number, number] | null;
    }>;
  } {
    const rect = this.canvas.getBoundingClientRect();
    const items = this.exhibitionEntries.map((entry) => {
      entry.group.updateMatrixWorld(true);
      const box = new THREE.Box3().setFromObject(entry.group);
      const center = box.getCenter(new THREE.Vector3());
      const projected = center.clone().project(this.camera);
      const screen: [number, number] | null =
        projected.z > -1 && projected.z < 1
          ? [
              Math.round(rect.left + ((projected.x + 1) / 2) * rect.width),
              Math.round(rect.top + ((1 - projected.y) / 2) * rect.height)
            ]
          : null;
      const seg = entry.wall ? this.wallSegments.find((s) => s.id === `wall-${entry.wall}`) : null;
      const opacity = seg ? seg.currentOpacity : 1;
      return {
        id: entry.id,
        exhibitionType: entry.exhibitionType,
        slotKey: entry.slotKey,
        wall: entry.wall,
        visible: entry.group.visible && opacity > 0.25,
        wallOpacity: Number(opacity.toFixed(3)),
        center: [Number(center.x.toFixed(3)), Number(center.y.toFixed(3)), Number(center.z.toFixed(3))] as [number, number, number],
        screen
      };
    });
    return { count: items.length, items };
  }

  private onExhibitPointerDown = (e: PointerEvent): void => {
    if (this.editMode) {
      this.exhibitTapPointerId = null;
      return;
    }
    if (e.pointerType === 'mouse' && e.button !== 0) return;
    this.exhibitTapPointerId = e.pointerId;
    this.exhibitTapStartX = e.clientX;
    this.exhibitTapStartY = e.clientY;
    this.exhibitTapStartTime = performance.now();
  };

  /** A short click/tap (not a camera drag) on an exhibited piece opens the reader. */
  private onExhibitPointerUp = (e: PointerEvent): void => {
    if (this.exhibitTapPointerId === null || e.pointerId !== this.exhibitTapPointerId) return;
    this.exhibitTapPointerId = null;
    if (this.editMode || !this.onExhibitOpen || this.exhibitionEntries.length === 0) return;
    const moved = Math.hypot(e.clientX - this.exhibitTapStartX, e.clientY - this.exhibitTapStartY);
    if (moved > 8 || performance.now() - this.exhibitTapStartTime > 800) return;
    this.updateNdc(e);
    this.raycaster.setFromCamera(this.pointerNdc, this.camera);
    const hits = this.raycaster.intersectObjects(this.exhibitionGroup.children, true);
    for (const hit of hits) {
      const id = hit.object.userData?.exhibitionId;
      if (typeof id !== 'string') continue;
      const entry = this.exhibitionEntries.find((en) => en.id === id);
      if (!entry) continue;
      if (entry.wall) {
        const seg = this.wallSegments.find((s) => s.id === `wall-${entry.wall}`);
        if (seg && seg.currentOpacity < 0.25) continue;
      }
      this.onExhibitOpen(id);
      return;
    }
  };

  private visual(): RoomThemeVisual {
    return ROOM_VISUALS[this.space.themeId] ?? ROOM_VISUALS['classic-library'];
  }

  /* ------------------------------------------------------------------ */
  /* Lighting                                                            */
  /* ------------------------------------------------------------------ */

  private setupLighting(): void {
    this.hemiLight = new THREE.HemisphereLight('#fff7ea', '#8b755c', 1.0);
    this.scene.add(this.hemiLight);

    // Warm daylight streaming in through the north window.
    this.keyLight = new THREE.DirectionalLight('#ffe8c6', 2.1);
    this.keyLight.castShadow = true;
    this.keyLight.shadow.mapSize.set(2048, 2048);
    this.keyLight.shadow.bias = -0.00035;
    this.keyLight.shadow.normalBias = 0.035;
    this.keyLight.shadow.radius = 3;
    this.scene.add(this.keyLight);
    this.scene.add(this.keyLight.target);

    // Soft front fill from the camera side so furniture faces read clearly.
    this.fillLight = new THREE.DirectionalLight('#ffefdb', 0.55);
    this.scene.add(this.fillLight);
    this.scene.add(this.fillLight.target);

    // Window bounce light — soft warm pool at the window wall.
    this.windowLight = new THREE.PointLight('#ffd79c', 0.9, 8.5, 1.8);
    this.scene.add(this.windowLight);

    // Two 2700K practical wall sconces flanking the window.
    for (let i = 0; i < 2; i++) {
      const light = new THREE.PointLight('#ffc98a', 0.5, 5.0, 2.0);
      this.scene.add(light);
      this.sconceLights.push(light);
    }
  }

  private applyThemeLighting(): void {
    const vis = this.visual();
    const { halfWidth: hw, halfDepth: hd, wallHeight: wh } = this.bounds;
    const l = vis.light;

    this.hemiLight.color.set(l.hemiSky);
    this.hemiLight.groundColor.set(l.hemiGround);
    this.hemiLight.intensity = l.hemiIntensity;

    this.keyLight.color.set(l.keyColor);
    this.keyLight.intensity = l.keyIntensity;
    this.keyLight.position.set(hw * 0.28, wh * 1.85, -Math.max(5.8, hd * 1.7));
    this.keyLight.target.position.set(0, 0.7, hd * 0.16);
    this.keyLight.target.updateMatrixWorld();
    const shadowHalf = Math.max(hw, hd) + 2.0;
    this.keyLight.shadow.camera.left = -shadowHalf;
    this.keyLight.shadow.camera.right = shadowHalf;
    this.keyLight.shadow.camera.top = shadowHalf + 2.0;
    this.keyLight.shadow.camera.bottom = -shadowHalf - 2.0;
    this.keyLight.shadow.camera.near = 0.5;
    this.keyLight.shadow.camera.far = 30;
    this.keyLight.shadow.camera.updateProjectionMatrix();

    this.fillLight.color.set(l.fillColor);
    this.fillLight.intensity = l.fillIntensity;
    this.fillLight.position.set(hw * 0.85, wh * 0.95, Math.max(4.6, hd * 1.55));
    this.fillLight.target.position.set(0, 0.8, 0);
    this.fillLight.target.updateMatrixWorld();

    const { winW, winH, winY } = this.windowMetrics();
    this.windowLight.color.set(l.windowColor);
    this.windowLight.intensity = l.windowIntensity;
    this.windowLight.position.set(0, winY - winH * 0.12, -hd + 0.85);

    const sconceX = winW / 2 + 0.72;
    const sconceY = wh * 0.6;
    this.sconceLights.forEach((light, i) => {
      light.color.set(l.sconceColor);
      light.intensity = l.sconceIntensity;
      light.position.set(i === 0 ? -sconceX : sconceX, sconceY, -hd + 0.4);
    });
  }

  private windowMetrics(): { winW: number; winH: number; sillY: number; winY: number } {
    const isRoom = this.space.type === 'room';
    const winW = isRoom ? 1.85 : 2.5;
    const winH = isRoom ? 1.85 : 2.45;
    const sillY = isRoom ? 1.08 : 1.15;
    return { winW, winH, sillY, winY: sillY + winH / 2 };
  }

  /* ------------------------------------------------------------------ */
  /* Architecture shell                                                  */
  /* ------------------------------------------------------------------ */

  private buildRoomShell(): void {
    disposeObject3D(this.roomGroup);
    this.roomGroup.clear();
    this.wallSegments = [];

    const vis = this.visual();
    const hw = this.bounds.halfWidth;
    const hd = this.bounds.halfDepth;
    const wh = this.bounds.wallHeight;

    /* Floor: procedural plank wood + perimeter inlay border */
    const floorMat = makeFloorMaterial((hw * 2) / 0.88, (hd * 2) / 2.4, vis.floor);
    const floor = new THREE.Mesh(new THREE.BoxGeometry(hw * 2, 0.12, hd * 2), floorMat);
    floor.position.y = -0.06;
    floor.receiveShadow = true;
    this.roomGroup.add(floor);

    const borderMat = standardMat(vis.floorBorder, 0.72, 0.04);
    const bw = 0.26;
    for (const [w, d, x, z] of [
      [hw * 2, bw, 0, -hd + bw / 2],
      [hw * 2, bw, 0, hd - bw / 2],
      [bw, hd * 2 - bw * 2, -hw + bw / 2, 0],
      [bw, hd * 2 - bw * 2, hw - bw / 2, 0]
    ] as Array<[number, number, number, number]>) {
      const strip = new THREE.Mesh(new THREE.BoxGeometry(w, 0.008, d), borderMat);
      strip.position.set(x, 0.004, z);
      strip.receiveShadow = true;
      this.roomGroup.add(strip);
    }

    /* Perimeter walls (local +Z = into the room) */
    const wainsH = Math.min(1.02, wh * 0.27);
    this.buildWall('wall-north', hw * 2, [0, 0, -hd], 0, vis, {
      cornerFill: true,
      wainsH,
      window: true
    });
    this.buildWall('wall-south', hw * 2, [0, 0, hd], Math.PI, vis, {
      cornerFill: true,
      wainsH,
      sconcesAt: [-Math.min(1.9, hw * 0.56), Math.min(1.9, hw * 0.56)]
    });
    this.buildWall('wall-west', hd * 2, [-hw, 0, 0], Math.PI / 2, vis, {
      cornerFill: false,
      wainsH,
      door: true,
      sconcesAt: [hd * 0.3]
    });
    this.buildWall('wall-east', hd * 2, [hw, 0, 0], -Math.PI / 2, vis, {
      cornerFill: false,
      wainsH,
      sconcesAt: [0]
    });

    /* Window light shaft + soft warm glow pool on the floor */
    const { winW, winH, winY } = this.windowMetrics();
    const shaftTopY = winY + winH / 2 - 0.08;
    const shaftBottomY = 0.22;
    const shaftTopZ = -hd + 0.06;
    const shaftBottomZ = -hd + 2.5;
    const dy = shaftTopY - shaftBottomY;
    const dz = shaftBottomZ - shaftTopZ;
    const shaftLen = Math.hypot(dy, dz);
    const shaft = new THREE.Mesh(
      new THREE.PlaneGeometry(winW * 0.94, shaftLen),
      makeLightShaftMaterial('#FFE6B8', 0.5)
    );
    shaft.position.set(0, (shaftTopY + shaftBottomY) / 2, (shaftTopZ + shaftBottomZ) / 2);
    // Rotate about X so the plane's long axis runs along the beam (top edge at the window).
    shaft.rotation.x = -Math.atan2(dz, dy);
    shaft.renderOrder = 2;
    this.roomGroup.add(shaft);

    const glow = new THREE.Mesh(
      new THREE.PlaneGeometry(winW * 2.0, 1.9),
      makeSoftGlowMaterial('#FFE2B0', 0.42)
    );
    glow.rotation.x = -Math.PI / 2;
    glow.position.set(0, 0.016, -hd + 1.55);
    glow.renderOrder = 1;
    this.roomGroup.add(glow);
  }

  private buildWall(
    id: string,
    len: number,
    pos: [number, number, number],
    rotY: number,
    vis: RoomThemeVisual,
    opts: {
      cornerFill: boolean;
      wainsH: number;
      window?: boolean;
      door?: boolean;
      sconcesAt?: number[];
    }
  ): void {
    const g = new THREE.Group();
    g.name = id;
    g.position.set(...pos);
    g.rotation.y = rotY;

    const t = 0.18;
    const wh = this.bounds.wallHeight;
    const slabLen = len + (opts.cornerFill ? t * 2 : 0);

    const plasterMat = makePlasterMaterial(slabLen / 3.2, wh / 3.0, vis.plasterTint);
    const slab = new THREE.Mesh(new THREE.BoxGeometry(slabLen, wh, t), plasterMat);
    slab.position.set(0, wh / 2, -t / 2);
    slab.receiveShadow = true;
    g.add(slab);

    const woodMat = standardMat(vis.wood, 0.56, 0.06);
    const woodDarkMat = standardMat(vis.woodDark, 0.62, 0.05);
    const creamMat = standardMat(vis.cream, 0.82, 0.02);
    const brassMat = standardMat(vis.brass, 0.34, 0.82);
    const railMat = vis.rail === 'brass' ? brassMat : woodMat;

    const addTrim = (
      w: number,
      h: number,
      d: number,
      x: number,
      y: number,
      z: number,
      m: THREE.Material
    ): THREE.Mesh => {
      const mesh = new THREE.Mesh(new THREE.BoxGeometry(w, h, d), m);
      mesh.position.set(x, y, z);
      mesh.receiveShadow = true;
      g.add(mesh);
      return mesh;
    };

    /* Molded wainscoting */
    const wainsMat = makeWainscotMaterial(len / 1.15, vis.wainscot);
    const wains = new THREE.Mesh(new THREE.BoxGeometry(len, opts.wainsH, 0.045), wainsMat);
    wains.position.set(0, opts.wainsH / 2, 0.0225);
    wains.receiveShadow = true;
    g.add(wains);

    /* Baseboard skirting + bead cap */
    addTrim(len, 0.13, 0.08, 0, 0.065, 0.04, woodDarkMat);
    addTrim(len, 0.03, 0.1, 0, 0.145, 0.05, woodMat);

    /* Chair rail + shadow bead */
    addTrim(len, 0.06, 0.098, 0, opts.wainsH + 0.03, 0.049, railMat);
    addTrim(len, 0.02, 0.06, 0, opts.wainsH - 0.01, 0.032, woodDarkMat);

    /* Picture rail (classic / cozy) */
    if (vis.pictureRail) {
      addTrim(len, 0.036, 0.055, 0, wh * 0.765, 0.027, woodMat);
    }

    /* Crown molding + top cap (open-top diorama rim) */
    addTrim(len, 0.16, 0.1, 0, wh - 0.15, 0.05, creamMat);
    addTrim(len, 0.045, 0.125, 0, wh - 0.048, 0.062, brassMat);
    const cap = addTrim(slabLen, 0.055, t + 0.07, 0, wh + 0.027, -t / 2 + 0.005, woodDarkMat);
    cap.castShadow = false;

    if (opts.window) {
      this.buildWindow(g, vis, woodMat, woodDarkMat, brassMat);
    }
    if (opts.door) {
      this.buildDoor(g, vis, woodMat, woodDarkMat, brassMat);
    }
    if (opts.sconcesAt) {
      for (const sx of opts.sconcesAt) {
        const sconce = this.buildSconce(vis, brassMat);
        sconce.position.set(sx, wh * 0.6, 0.02);
        g.add(sconce);
      }
    }

    this.roomGroup.add(g);
    const materials = this.collectMaterials(g);
    this.wallSegments.push({
      id,
      group: g,
      materials,
      currentOpacity: 1,
      targetOpacity: 1
    });
  }

  private collectMaterials(group: THREE.Object3D): THREE.Material[] {
    const set = new Set<THREE.Material>();
    group.traverse((obj) => {
      const mesh = obj as THREE.Mesh;
      if (!mesh.material) return;
      const list = Array.isArray(mesh.material) ? mesh.material : [mesh.material];
      for (const m of list) set.add(m);
    });
    return Array.from(set);
  }

  private buildWindow(
    g: THREE.Group,
    vis: RoomThemeVisual,
    woodMat: THREE.Material,
    woodDarkMat: THREE.Material,
    brassMat: THREE.Material
  ): void {
    const { winW, winH, winY } = this.windowMetrics();
    const add = (
      w: number,
      h: number,
      d: number,
      x: number,
      y: number,
      z: number,
      m: THREE.Material
    ): THREE.Mesh => {
      const mesh = new THREE.Mesh(new THREE.BoxGeometry(w, h, d), m);
      mesh.position.set(x, y, z);
      mesh.receiveShadow = true;
      g.add(mesh);
      return mesh;
    };

    /* Casings, header cornice, sill and apron */
    add(0.13, winH + 0.3, 0.13, -(winW / 2 + 0.065), winY, 0.045, woodMat);
    add(0.13, winH + 0.3, 0.13, winW / 2 + 0.065, winY, 0.045, woodMat);
    add(winW + 0.4, 0.14, 0.15, 0, winY + winH / 2 + 0.07, 0.05, woodMat);
    add(winW + 0.54, 0.06, 0.2, 0, winY + winH / 2 + 0.18, 0.07, woodDarkMat);
    add(winW + 0.42, 0.07, 0.24, 0, winY - winH / 2 - 0.035, 0.09, woodMat);
    add(winW + 0.26, 0.11, 0.05, 0, winY - winH / 2 - 0.13, 0.028, woodDarkMat);

    /* Inner bead frame around the glass */
    add(winW + 0.06, 0.04, 0.06, 0, winY + winH / 2 - 0.02, 0.05, woodDarkMat);
    add(winW + 0.06, 0.04, 0.06, 0, winY - winH / 2 + 0.02, 0.05, woodDarkMat);
    add(0.04, winH, 0.06, -(winW / 2 - 0.02), winY, 0.05, woodDarkMat);
    add(0.04, winH, 0.06, winW / 2 - 0.02, winY, 0.05, woodDarkMat);

    /* Warm daylight view pane (gradient sky, sun bloom, garden silhouettes) */
    const pane = new THREE.Mesh(
      new THREE.PlaneGeometry(winW, winH),
      makeWindowViewMaterial(vis.windowView)
    );
    pane.position.set(0, winY, 0.03);
    g.add(pane);

    /* Mullions: 2 columns × 3 rows */
    add(0.05, winH, 0.06, 0, winY, 0.062, woodMat);
    add(winW, 0.045, 0.06, 0, winY + winH / 6, 0.062, woodMat);
    add(winW, 0.045, 0.06, 0, winY - winH / 6, 0.062, woodMat);

    /* Curtains on a brass rod */
    if (vis.curtains !== 'none') {
      const rodY = winY + winH / 2 + 0.23;
      const rodLen = winW + 0.78;
      const rod = new THREE.Mesh(new THREE.CylinderGeometry(0.021, 0.021, rodLen, 12), brassMat);
      rod.rotation.z = Math.PI / 2;
      rod.position.set(0, rodY, 0.15);
      g.add(rod);
      for (const side of [-1, 1]) {
        const finial = new THREE.Mesh(new THREE.SphereGeometry(0.042, 12, 10), brassMat);
        finial.position.set(side * (rodLen / 2 + 0.02), rodY, 0.15);
        g.add(finial);
        const bracket = new THREE.Mesh(new THREE.BoxGeometry(0.025, 0.025, 0.14), brassMat);
        bracket.position.set(side * (rodLen / 2 - 0.12), rodY, 0.08);
        g.add(bracket);
      }
      const curtainMat = makeCurtainMaterial(vis.curtains);
      const panelW = 0.42;
      const panelH = winH + 0.56;
      for (const side of [-1, 1]) {
        const panel = new THREE.Mesh(new THREE.PlaneGeometry(panelW, panelH), curtainMat);
        panel.position.set(side * (winW / 2 + 0.19), winY - 0.14, 0.115);
        g.add(panel);
      }
    }
  }

  private buildDoor(
    g: THREE.Group,
    vis: RoomThemeVisual,
    woodMat: THREE.Material,
    woodDarkMat: THREE.Material,
    brassMat: THREE.Material
  ): void {
    const hd = this.bounds.halfDepth;
    const doorX = -hd * 0.48; // west wall local +X maps to world −Z; door sits at world z = +hd·0.48
    const doorW = 1.05;
    const doorH = 2.25;
    const add = (
      w: number,
      h: number,
      d: number,
      x: number,
      y: number,
      z: number,
      m: THREE.Material
    ): THREE.Mesh => {
      const mesh = new THREE.Mesh(new THREE.BoxGeometry(w, h, d), m);
      mesh.position.set(x, y, z);
      mesh.receiveShadow = true;
      g.add(mesh);
      return mesh;
    };

    /* Casing + header */
    add(0.12, doorH + 0.16, 0.11, doorX - doorW / 2 - 0.06, (doorH + 0.16) / 2, 0.05, woodMat);
    add(0.12, doorH + 0.16, 0.11, doorX + doorW / 2 + 0.06, (doorH + 0.16) / 2, 0.05, woodMat);
    add(doorW + 0.4, 0.14, 0.13, doorX, doorH + 0.1, 0.055, woodMat);
    add(doorW + 0.54, 0.055, 0.17, doorX, doorH + 0.19, 0.07, woodDarkMat);

    /* Door leaf with two raised panels */
    add(doorW, doorH, 0.055, doorX, doorH / 2, 0.035, woodMat);
    for (const py of [0.64, 1.56]) {
      const panelH = py < 1 ? 0.82 : 0.96;
      add(0.76, panelH + 0.05, 0.02, doorX, py, 0.066, woodDarkMat);
      add(0.7, panelH, 0.025, doorX, py, 0.072, woodMat);
    }

    /* Brass hardware: knob + rosette + letter plate */
    const knob = new THREE.Mesh(new THREE.SphereGeometry(0.038, 14, 12), brassMat);
    knob.position.set(doorX + doorW / 2 - 0.14, 1.02, 0.1);
    g.add(knob);
    const rosette = new THREE.Mesh(new THREE.CylinderGeometry(0.045, 0.045, 0.018, 14), brassMat);
    rosette.rotation.x = Math.PI / 2;
    rosette.position.set(doorX + doorW / 2 - 0.14, 1.02, 0.072);
    g.add(rosette);
    add(0.16, 0.06, 0.02, doorX + doorW / 2 - 0.14, 1.24, 0.07, brassMat);
    add(0.06, 0.18, 0.018, doorX - doorW / 2 + 0.05, 1.05, 0.072, brassMat);
    add(0.06, 0.18, 0.018, doorX - doorW / 2 + 0.05, 1.05, 0.068, brassMat);

    if (this.space.type === 'room') {
      const plaque = new THREE.Mesh(new THREE.BoxGeometry(0.4, 0.15, 0.024), brassMat);
      plaque.position.set(doorX, 1.68, 0.072);
      g.add(plaque);
      const plaqueInset = new THREE.Mesh(
        new THREE.BoxGeometry(0.34, 0.095, 0.028),
        standardMat(vis.emerald, 0.5, 0.1)
      );
      plaqueInset.position.set(doorX, 1.68, 0.074);
      g.add(plaqueInset);

      // Illuminated emerald EXIT plate above the west door: the way back to the shared corridor.
      const exitMat = makeExitSignMaterial();
      add(0.6, 0.05, 0.06, doorX, 2.46, 0.03, brassMat);
      const exitSign = new THREE.Mesh(new THREE.PlaneGeometry(0.52, 0.152), exitMat);
      exitSign.rotation.y = Math.PI / 2;
      exitSign.position.set(doorX + 0.02, 2.6, 0.062);
      g.add(exitSign);
    }
  }

  private buildSconce(vis: RoomThemeVisual, brassMat: THREE.Material): THREE.Group {
    const g = new THREE.Group();
    const shadeMat = new THREE.MeshStandardMaterial({
      color: '#fff4dc',
      emissive: new THREE.Color(vis.sconceShade),
      emissiveIntensity: 1.35,
      roughness: 0.45,
      metalness: 0.0,
      side: THREE.DoubleSide
    });
    const bulbMat = new THREE.MeshStandardMaterial({
      color: '#fff8ea',
      emissive: new THREE.Color(vis.sconceShade),
      emissiveIntensity: 2.2,
      roughness: 0.3
    });

    if (vis.sconceStyle === 'tube') {
      // Modern gallery sconce: slim brass back bar + frosted glass tube
      const back = new THREE.Mesh(new THREE.BoxGeometry(0.07, 0.4, 0.025), brassMat);
      back.position.set(0, 0, 0.014);
      g.add(back);
      const tube = new THREE.Mesh(new THREE.CylinderGeometry(0.052, 0.052, 0.26, 16, 1, true), shadeMat);
      tube.position.set(0, 0.02, 0.075);
      g.add(tube);
      const capTop = new THREE.Mesh(new THREE.CylinderGeometry(0.056, 0.056, 0.022, 14), brassMat);
      capTop.position.set(0, 0.16, 0.075);
      g.add(capTop);
      const capBot = new THREE.Mesh(new THREE.CylinderGeometry(0.056, 0.056, 0.022, 14), brassMat);
      capBot.position.set(0, -0.12, 0.075);
      g.add(capBot);
      const bulb = new THREE.Mesh(new THREE.SphereGeometry(0.028, 10, 8), bulbMat);
      bulb.position.set(0, 0.02, 0.075);
      g.add(bulb);
      return g;
    }

    // Classic / cozy candle sconce: brass backplate, scrolled arm, frosted bell shade
    const plate = new THREE.Mesh(new THREE.BoxGeometry(0.13, 0.28, 0.026), brassMat);
    plate.position.set(0, 0, 0.014);
    g.add(plate);
    const plateCap = new THREE.Mesh(new THREE.SphereGeometry(0.032, 10, 8), brassMat);
    plateCap.position.set(0, 0.15, 0.02);
    g.add(plateCap);
    const arm = new THREE.Mesh(new THREE.BoxGeometry(0.028, 0.028, 0.15), brassMat);
    arm.position.set(0, -0.05, 0.09);
    g.add(arm);
    const cup = new THREE.Mesh(new THREE.CylinderGeometry(0.05, 0.034, 0.055, 12), brassMat);
    cup.position.set(0, -0.015, 0.16);
    g.add(cup);
    const shade = new THREE.Mesh(
      new THREE.CylinderGeometry(0.082, 0.118, 0.17, 18, 1, true),
      shadeMat
    );
    shade.position.set(0, 0.115, 0.16);
    g.add(shade);
    const rim = new THREE.Mesh(new THREE.TorusGeometry(0.082, 0.008, 8, 18), brassMat);
    rim.rotation.x = Math.PI / 2;
    rim.position.set(0, 0.2, 0.16);
    g.add(rim);
    const bulb = new THREE.Mesh(new THREE.SphereGeometry(0.032, 10, 8), bulbMat);
    bulb.position.set(0, 0.095, 0.16);
    g.add(bulb);
    return g;
  }

  private buildGridOverlay(): void {
    this.gridHelperGroup.clear();
    const size = Math.max(this.bounds.halfWidth, this.bounds.halfDepth) * 2;
    const divisions = Math.round(size / this.bounds.gridStep);
    const grid = new THREE.GridHelper(size, divisions, '#1e4d3b', '#8d887e');
    grid.position.y = 0.012;
    const mats = Array.isArray(grid.material) ? grid.material : [grid.material];
    mats.forEach((m) => {
      m.transparent = true;
      m.opacity = 0.18;
    });
    this.gridHelperGroup.add(grid);
    this.gridHelperGroup.visible = this.editMode;
  }

  attachEditor(editor: FurnitureEditor): void {
    this.unsubEditor?.();
    this.editor = editor;
    this.unsubEditor = editor.subscribe((snap) => {
      this.syncPlacements(snap.placements, snap.selectedId, snap.selectedValid);
      this.character.updateLayout(snap.placements);
    });
    const snap = editor.getSnapshot();
    this.syncPlacements(snap.placements, snap.selectedId, snap.selectedValid);
    this.character.updateLayout(snap.placements);
  }

  setEditMode(enabled: boolean): void {
    this.editMode = enabled;
    this.gridHelperGroup.visible = enabled;
    this.controls.enabled = enabled;
    this.character.setEnabled(!enabled);
    this.reader.group.visible = !enabled;

    if (!enabled) {
      this.draggingSelected = false;
      this.editor?.select(null);
      if (this.editor) {
        this.character.updateLayout(this.editor.getSnapshot().placements);
      }
    } else {
      const camDist = this.space.type === 'room' ? 6.2 : 8.4;
      this.camera.position.set(camDist * 0.62, camDist * 0.56, camDist * 0.78);
      this.controls.target.set(0, 0.9, 0);
      this.controls.update();
    }
  }

  setSpaceMetadata(space: LibrarySpace): void {
    const themeChanged = this.space.themeId !== space.themeId;
    this.space = space;
    if (themeChanged) {
      this.scene.background = new THREE.Color(this.visual().backdrop);
      this.applyThemeLighting();
      this.buildRoomShell();
      if (this.editor) {
        const snap = this.editor.getSnapshot();
        this.syncPlacements(snap.placements, snap.selectedId, snap.selectedValid);
      }
      this.rebuildExhibitions();
    }
  }

  syncPlacements(placements: FurniturePlacement[], selectedId: string | null = null, selectedValid = true): void {
    // Dispose old geometries (materials are cached + shared across placements).
    this.furnitureGroup.traverse((obj) => {
      const mesh = obj as THREE.Mesh;
      if (mesh.geometry) mesh.geometry.dispose();
    });
    if (this.selectionRing) {
      this.selectionRing.geometry.dispose();
      const sm = this.selectionRing.material as THREE.Material;
      sm.dispose();
      this.selectionRing = null;
    }
    this.furnitureGroup.clear();
    this.placementMeshes.clear();

    for (const item of placements) {
      const mesh = createPersonalFurnitureMesh(item, this.space.themeId);
      this.furnitureGroup.add(mesh);
      this.placementMeshes.set(item.id, mesh);

      if (this.editMode && item.id === selectedId) {
        this.selectionRing = createSelectionRing(item);
        const ringMat = this.selectionRing.material as THREE.MeshBasicMaterial;
        ringMat.color.set(selectedValid ? '#1e4d3b' : '#b44332');
        this.furnitureGroup.add(this.selectionRing);
      }
    }

    /* Exhibits follow the furniture layout (bookshelf anchors + wall free spans). */
    if (this.exhibitionLayoutSignature() !== this.exhibitionLayoutSig) {
      this.scheduleExhibitionRebuild();
    }
  }

  /**
   * Fades any wall that sits between the camera and the room centre / character.
   * Works both in Editor orbit mode (camera outside the room) and Walk/View mode
   * (camera clamped inside), including corner cases where the camera sits beyond
   * two walls at once (which previously left a clipped slab on the right side).
   */
  private updateWallOcclusion(dt: number): void {
    const hw = this.bounds.halfWidth;
    const hd = this.bounds.halfDepth;
    const cam = this.camera.position;
    const charPos = this.character.getCharacterWorldPosition();

    this.occlusionTargets.length = 0;
    if (this.editMode) {
      this.occlusionTarget.set(0, 0.9, 0);
      this.occlusionTargets.push(this.occlusionTarget);
    } else {
      this.occlusionTarget.set(charPos.x, charPos.y + 1.15, charPos.z);
      this.occlusionTargets.push(this.occlusionTarget);
      this.occlusionTarget2.set(0, 0.9, 0);
      this.occlusionTargets.push(this.occlusionTarget2);
    }
    const primary = this.occlusionTargets[0];

    const occludedIds = new Set<string>();

    // 1) Line-of-sight raycasts from the camera to the target(s)
    for (const target of this.occlusionTargets) {
      this.occlusionDir.subVectors(target, cam);
      const distToTarget = this.occlusionDir.length();
      if (distToTarget > 0.25) {
        this.occlusionDir.divideScalar(distToTarget);
        this.occlusionRay.set(cam, this.occlusionDir);
        this.occlusionRay.far = Math.max(0.1, distToTarget - 0.15);
        for (const seg of this.wallSegments) {
          if (this.occlusionRay.intersectObject(seg.group, true).length > 0) {
            occludedIds.add(seg.id);
          }
        }
      }
    }

    // 2) Geometric wall-plane test: a wall fades when the camera is at/beyond its
    //    inner plane (or hugging it inside) while the target is clearly farther inside.
    const planes: Array<{ id: string; camOutside: number; tgtOutside: number }> = [
      { id: 'wall-north', camOutside: -(cam.z + hd), tgtOutside: -(primary.z + hd) },
      { id: 'wall-south', camOutside: cam.z - hd, tgtOutside: primary.z - hd },
      { id: 'wall-west', camOutside: -(cam.x + hw), tgtOutside: -(primary.x + hw) },
      { id: 'wall-east', camOutside: cam.x - hw, tgtOutside: primary.x - hw }
    ];
    for (const p of planes) {
      const seg = this.wallSegments.find((s) => s.id === p.id);
      if (!seg) continue;
      const camInside = -p.camOutside; // distance inside the wall plane (negative when outside)
      const tgtInside = -p.tgtOutside;
      const threshold = seg.targetOpacity < 0.99 ? 1.05 : 0.85; // hysteresis
      if (camInside < threshold && tgtInside - camInside > 0.55) {
        occludedIds.add(p.id);
      }
    }

    const fadeLerp = 1 - Math.exp(-12 * dt);
    for (const seg of this.wallSegments) {
      // Fade fully out when occluded: even a 10–15 % slab leaves a milky haze + clipped edge
      // over the room in editor orbit shots, so occluded walls vanish completely.
      seg.targetOpacity = occludedIds.has(seg.id) ? 0.0 : 1.0;
      seg.currentOpacity += (seg.targetOpacity - seg.currentOpacity) * fadeLerp;
      if (Math.abs(seg.targetOpacity - seg.currentOpacity) < 0.01) {
        seg.currentOpacity = seg.targetOpacity;
      }
      const isTranslucent = seg.currentOpacity < 0.99;
      for (const m of seg.materials) {
        const mat = m as THREE.MeshStandardMaterial;
        const baseTransparent = mat.userData?.alwaysTransparent === true;
        mat.transparent = isTranslucent || baseTransparent;
        mat.depthWrite = !isTranslucent && !baseTransparent;
        if (!baseTransparent) mat.opacity = seg.currentOpacity;
      }
    }

    /* Framed writings mounted on a faded wall fade with it. */
    this.applyExhibitionWallFade();
  }

  getWallOcclusionState(): { occludedWalls: string[]; opacities: Record<string, number> } {
    const occludedWalls: string[] = [];
    const opacities: Record<string, number> = {};
    for (const seg of this.wallSegments) {
      opacities[seg.id] = Number(seg.currentOpacity.toFixed(3));
      if (seg.targetOpacity < 0.99) occludedWalls.push(seg.id);
    }
    return { occludedWalls, opacities };
  }

  private updateNdc(e: PointerEvent): void {
    const rect = this.canvas.getBoundingClientRect();
    this.pointerNdc.x = ((e.clientX - rect.left) / rect.width) * 2 - 1;
    this.pointerNdc.y = -((e.clientY - rect.top) / rect.height) * 2 + 1;
  }

  private onPointerDown = (e: PointerEvent): void => {
    if (!this.editMode || !this.editor) return;
    if (e.button !== 0 && e.pointerType === 'mouse') return;

    this.updateNdc(e);
    this.raycaster.setFromCamera(this.pointerNdc, this.camera);

    const hits = this.raycaster.intersectObjects(this.furnitureGroup.children, true);
    const hitPlacementId = hits.find((h) => typeof h.object.userData?.placementId === 'string')
      ?.object.userData.placementId as string | undefined;

    if (hitPlacementId) {
      this.editor.select(hitPlacementId);
      const selected = this.editor.getSnapshot().selectedPlacement;
      if (selected && this.raycaster.ray.intersectPlane(this.floorPlane, this.hitPoint)) {
        this.activePointerId = e.pointerId;
        this.draggingSelected = true;
        this.dragOffsetX = selected.positionX - this.hitPoint.x;
        this.dragOffsetZ = selected.positionZ - this.hitPoint.z;
        this.controls.enabled = false;
      }
    } else {
      this.editor.select(null);
    }
  };

  private onPointerMove = (e: PointerEvent): void => {
    if (!this.editMode || !this.editor || !this.draggingSelected) return;
    if (this.activePointerId !== null && e.pointerId !== this.activePointerId) return;

    this.updateNdc(e);
    this.raycaster.setFromCamera(this.pointerNdc, this.camera);
    if (this.raycaster.ray.intersectPlane(this.floorPlane, this.hitPoint)) {
      this.editor.moveSelected(
        this.hitPoint.x + this.dragOffsetX,
        this.hitPoint.z + this.dragOffsetZ
      );
    }
  };

  private onPointerUp = (e: PointerEvent): void => {
    if (this.activePointerId !== null && e.pointerId !== this.activePointerId) return;
    if (this.draggingSelected) {
      this.draggingSelected = false;
      this.activePointerId = null;
      this.controls.enabled = this.editMode;
    }
  };

  resize(width: number, height: number): void {
    this.camera.aspect = Math.max(0.1, width / Math.max(1, height));
    this.camera.updateProjectionMatrix();
  }

  update(dt: number): void {
    this.elapsed += dt;
    if (this.editMode) {
      this.controls.update();
    } else {
      this.character.update(dt, this.elapsed);
    }
    this.updateWallOcclusion(dt);
  }

  dispose(): void {
    this.disposed = true;
    if (this.exhibitionRebuildTimer !== null) {
      window.clearTimeout(this.exhibitionRebuildTimer);
      this.exhibitionRebuildTimer = null;
    }
    this.clearExhibitionObjects();
    this.unsubEditor?.();
    this.character.dispose();
    this.reader.dispose();
    this.canvas.removeEventListener('pointerdown', this.onPointerDown);
    this.canvas.removeEventListener('pointerdown', this.onExhibitPointerDown);
    window.removeEventListener('pointermove', this.onPointerMove);
    window.removeEventListener('pointerup', this.onPointerUp);
    window.removeEventListener('pointerup', this.onExhibitPointerUp);
    window.removeEventListener('pointercancel', this.onPointerUp);
    window.removeEventListener('pointercancel', this.onExhibitPointerUp);
    this.controls.dispose();
    disposeObject3D(this.roomGroup);
    this.roomGroup.clear();
    this.furnitureGroup.traverse((obj) => {
      const mesh = obj as THREE.Mesh;
      if (mesh.geometry) mesh.geometry.dispose();
    });
    this.furnitureGroup.clear();
    if (this.selectionRing) {
      const sm = this.selectionRing.material as THREE.Material;
      sm.dispose();
    }
  }
}
