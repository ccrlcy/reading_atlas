import * as THREE from 'three';
import { OrbitControls } from 'three/examples/jsm/controls/OrbitControls.js';
import {
  CharacterController,
  type CharacterControllerCallbacks,
  type DoorInteractionTarget
} from '../character/CharacterController';
import type { FurnitureEditor } from '../library/FurnitureEditor';
import { makeExitSignMaterial } from '../building/BuildingMaterials';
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

interface WallSegment {
  id: string;
  group: THREE.Group;
  materials: THREE.MeshStandardMaterial[];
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
}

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
  private readonly gridHelperGroup = new THREE.Group();
  private wallSegments: WallSegment[] = [];
  private selectionRing: THREE.Mesh | null = null;
  private placementMeshes = new Map<string, THREE.Group>();

  private readonly raycaster = new THREE.Raycaster();
  private readonly occlusionRay = new THREE.Raycaster();
  private readonly occlusionDir = new THREE.Vector3();
  private readonly occlusionTarget = new THREE.Vector3();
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

    this.scene = new THREE.Scene();
    const theme = SPACE_THEMES[space.themeId] ?? SPACE_THEMES['classic-library'];
    this.scene.background = new THREE.Color(theme.wallHex);

    const w = canvas.clientWidth || window.innerWidth;
    const h = canvas.clientHeight || window.innerHeight;
    this.camera = new THREE.PerspectiveCamera(52, w / h, 0.1, 80);
    const camDist = space.type === 'room' ? 6.2 : 8.4;
    this.camera.position.set(camDist * 0.62, camDist * 0.56, camDist * 0.78);

    this.controls = new OrbitControls(this.camera, canvas);
    this.controls.enableDamping = true;
    this.controls.dampingFactor = 0.08;
    this.controls.target.set(0, 0.9, 0);
    this.controls.minDistance = 2.6;
    this.controls.maxDistance = space.type === 'room' ? 10.5 : 14.5;
    this.controls.maxPolarAngle = Math.PI * 0.47;
    this.controls.minPolarAngle = 0.25;

    this.setupLighting();
    this.scene.add(this.roomGroup);
    this.scene.add(this.gridHelperGroup);
    this.scene.add(this.furnitureGroup);

    this.buildRoomShell();
    this.buildGridOverlay();

    // Reuse Reading Atlas ReaderCharacter (static GLB with procedural idle/walk/sit + AnimationMixer hook)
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
        sp.camPitch ?? 0.28,
        sp.camDistance ?? 3.6
      );
    }

    if (editor) {
      this.attachEditor(editor);
    }

    canvas.addEventListener('pointerdown', this.onPointerDown);
    window.addEventListener('pointermove', this.onPointerMove);
    window.addEventListener('pointerup', this.onPointerUp);
    window.addEventListener('pointercancel', this.onPointerUp);
  }

  private setupLighting(): void {
    const hemi = new THREE.HemisphereLight('#fff9ef', '#8f7d69', 1.35);
    this.scene.add(hemi);

    const key = new THREE.DirectionalLight('#fff2da', 1.65);
    key.position.set(4.5, 7.5, 5.2);
    key.castShadow = true;
    key.shadow.mapSize.set(1024, 1024);
    key.shadow.camera.left = -6;
    key.shadow.camera.right = 6;
    key.shadow.camera.top = 6;
    key.shadow.camera.bottom = -6;
    key.shadow.bias = -0.0005;
    this.scene.add(key);

    const fill = new THREE.PointLight('#ffdca6', 1.1, 14, 1.5);
    fill.position.set(-2.5, 2.8, -2.0);
    this.scene.add(fill);
  }

  private makeWallMaterials(themeId: LibrarySpace['themeId']): {
    wallMat: THREE.MeshStandardMaterial;
    trimMat: THREE.MeshStandardMaterial;
    glassMat: THREE.MeshStandardMaterial;
    brassMat: THREE.MeshStandardMaterial;
  } {
    const theme = SPACE_THEMES[themeId] ?? SPACE_THEMES['classic-library'];
    return {
      wallMat: new THREE.MeshStandardMaterial({ color: theme.wallHex, roughness: 0.88, metalness: 0.0 }),
      trimMat: new THREE.MeshStandardMaterial({ color: theme.trimHex, roughness: 0.62, metalness: 0.06 }),
      glassMat: new THREE.MeshStandardMaterial({
        color: '#e9f2f4',
        emissive: '#dfecee',
        emissiveIntensity: 0.55,
        roughness: 0.15
      }),
      brassMat: new THREE.MeshStandardMaterial({ color: '#b88a44', roughness: 0.34, metalness: 0.82 })
    };
  }

  private buildRoomShell(): void {
    this.roomGroup.clear();
    this.wallSegments = [];

    const theme = SPACE_THEMES[this.space.themeId] ?? SPACE_THEMES['classic-library'];
    const hw = this.bounds.halfWidth;
    const hd = this.bounds.halfDepth;
    const wh = this.bounds.wallHeight;
    const wallThickness = 0.18;
    const wainscotH = 0.92;

    const floorMat = new THREE.MeshStandardMaterial({
      color: theme.floorHex,
      roughness: 0.72,
      metalness: 0.04
    });

    // Hardwood floor
    const floor = new THREE.Mesh(new THREE.BoxGeometry(hw * 2, 0.12, hd * 2), floorMat);
    floor.position.y = -0.06;
    floor.receiveShadow = true;
    this.roomGroup.add(floor);

    const plankMat = new THREE.MeshBasicMaterial({
      color: theme.trimHex,
      transparent: true,
      opacity: 0.14
    });
    for (let z = -hd + 0.6; z < hd; z += 0.6) {
      const line = new THREE.Mesh(new THREE.BoxGeometry(hw * 2 - 0.04, 0.002, 0.015), plankMat);
      line.position.set(0, 0.002, z);
      this.roomGroup.add(line);
    }

    // 1. North Wall (-Z) with sunlit window
    {
      const g = new THREE.Group();
      g.name = 'wall-north';
      const mats = this.makeWallMaterials(this.space.themeId);
      const backWall = new THREE.Mesh(
        new THREE.BoxGeometry(hw * 2 + wallThickness * 2, wh, wallThickness),
        mats.wallMat
      );
      backWall.position.set(0, wh / 2, -hd - wallThickness / 2);
      backWall.receiveShadow = true;
      g.add(backWall);

      const wBack = new THREE.Mesh(new THREE.BoxGeometry(hw * 2, wainscotH, 0.05), mats.trimMat);
      wBack.position.set(0, wainscotH / 2, -hd + 0.025);
      g.add(wBack);

      const winW = this.space.type === 'room' ? 1.85 : 2.5;
      const winH = this.space.type === 'room' ? 1.85 : 2.45;
      const winY = 1.15 + winH / 2;
      const winFrame = new THREE.Mesh(new THREE.BoxGeometry(winW + 0.16, winH + 0.16, 0.08), mats.trimMat);
      winFrame.position.set(0, winY, -hd + 0.03);
      g.add(winFrame);

      const winPane = new THREE.Mesh(new THREE.BoxGeometry(winW, winH, 0.09), mats.glassMat);
      winPane.position.set(0, winY, -hd + 0.035);
      g.add(winPane);

      const mullionV = new THREE.Mesh(new THREE.BoxGeometry(0.05, winH, 0.11), mats.trimMat);
      mullionV.position.set(0, winY, -hd + 0.04);
      g.add(mullionV);
      const mullionH = new THREE.Mesh(new THREE.BoxGeometry(winW, 0.05, 0.11), mats.trimMat);
      mullionH.position.set(0, winY + 0.12, -hd + 0.04);
      g.add(mullionH);

      this.roomGroup.add(g);
      this.wallSegments.push({
        id: 'wall-north',
        group: g,
        materials: [mats.wallMat, mats.trimMat, mats.glassMat],
        currentOpacity: 1,
        targetOpacity: 1
      });
    }

    // 2. South Wall (+Z) — enables 360-degree camera orbit + automatic front-wall occlusion fade
    {
      const g = new THREE.Group();
      g.name = 'wall-south';
      const mats = this.makeWallMaterials(this.space.themeId);
      const frontWall = new THREE.Mesh(
        new THREE.BoxGeometry(hw * 2 + wallThickness * 2, wh, wallThickness),
        mats.wallMat
      );
      frontWall.position.set(0, wh / 2, hd + wallThickness / 2);
      frontWall.receiveShadow = true;
      g.add(frontWall);

      const wFront = new THREE.Mesh(new THREE.BoxGeometry(hw * 2, wainscotH, 0.05), mats.trimMat);
      wFront.position.set(0, wainscotH / 2, hd - 0.025);
      g.add(wFront);

      this.roomGroup.add(g);
      this.wallSegments.push({
        id: 'wall-south',
        group: g,
        materials: [mats.wallMat, mats.trimMat],
        currentOpacity: 1,
        targetOpacity: 1
      });
    }

    // 3. West Wall (-X) with corridor/entrance door
    {
      const g = new THREE.Group();
      g.name = 'wall-west';
      const mats = this.makeWallMaterials(this.space.themeId);
      const leftWall = new THREE.Mesh(new THREE.BoxGeometry(wallThickness, wh, hd * 2), mats.wallMat);
      leftWall.position.set(-hw - wallThickness / 2, wh / 2, 0);
      leftWall.receiveShadow = true;
      g.add(leftWall);

      const wLeft = new THREE.Mesh(new THREE.BoxGeometry(0.05, wainscotH, hd * 2), mats.trimMat);
      wLeft.position.set(-hw + 0.025, wainscotH / 2, 0);
      g.add(wLeft);

      const doorX = -hw + 0.04;
      const doorW = 1.05;
      const doorH = 2.25;
      const doorFrame = new THREE.Mesh(new THREE.BoxGeometry(0.09, doorH + 0.12, doorW + 0.14), mats.trimMat);
      doorFrame.position.set(doorX, (doorH + 0.12) / 2, hd * 0.48);
      g.add(doorFrame);

      const doorLeaf = new THREE.Mesh(new THREE.BoxGeometry(0.06, doorH, doorW), mats.trimMat);
      doorLeaf.position.set(doorX + 0.02, doorH / 2, hd * 0.48);
      g.add(doorLeaf);

      const handle = new THREE.Mesh(new THREE.SphereGeometry(0.035, 10, 8), mats.brassMat);
      handle.position.set(doorX + 0.07, 1.02, hd * 0.48 - 0.36);
      g.add(handle);

      const segMats = [mats.wallMat, mats.trimMat, mats.brassMat];
      if (this.space.type === 'room') {
        const plaque = new THREE.Mesh(new THREE.BoxGeometry(0.03, 0.16, 0.42), mats.brassMat);
        plaque.position.set(doorX + 0.06, 1.66, hd * 0.48);
        g.add(plaque);

        // Illuminated emerald EXIT plate above the west door: the way back to the shared corridor.
        const exitMat = makeExitSignMaterial();
        segMats.push(exitMat);
        const plate = new THREE.Mesh(new THREE.BoxGeometry(0.04, 0.05, 0.58), mats.brassMat);
        plate.position.set(doorX + 0.05, 2.43, hd * 0.48);
        g.add(plate);
        const exitSign = new THREE.Mesh(new THREE.PlaneGeometry(0.52, 0.152), exitMat);
        exitSign.rotation.y = Math.PI / 2;
        exitSign.position.set(doorX + 0.075, 2.56, hd * 0.48);
        g.add(exitSign);
      }

      this.roomGroup.add(g);
      this.wallSegments.push({
        id: 'wall-west',
        group: g,
        materials: segMats,
        currentOpacity: 1,
        targetOpacity: 1
      });
    }

    // 4. East Wall (+X)
    {
      const g = new THREE.Group();
      g.name = 'wall-east';
      const mats = this.makeWallMaterials(this.space.themeId);
      const rightWall = new THREE.Mesh(new THREE.BoxGeometry(wallThickness, wh, hd * 2), mats.wallMat);
      rightWall.position.set(hw + wallThickness / 2, wh / 2, 0);
      rightWall.receiveShadow = true;
      g.add(rightWall);

      const wRight = new THREE.Mesh(new THREE.BoxGeometry(0.05, wainscotH, hd * 2), mats.trimMat);
      wRight.position.set(hw - 0.025, wainscotH / 2, 0);
      g.add(wRight);

      this.roomGroup.add(g);
      this.wallSegments.push({
        id: 'wall-east',
        group: g,
        materials: [mats.wallMat, mats.trimMat],
        currentOpacity: 1,
        targetOpacity: 1
      });
    }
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
      m.opacity = 0.28;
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
      const theme = SPACE_THEMES[space.themeId] ?? SPACE_THEMES['classic-library'];
      this.scene.background = new THREE.Color(theme.wallHex);
      this.buildRoomShell();
      if (this.editor) {
        const snap = this.editor.getSnapshot();
        this.syncPlacements(snap.placements, snap.selectedId, snap.selectedValid);
      }
    }
  }

  syncPlacements(placements: FurniturePlacement[], selectedId: string | null = null, selectedValid = true): void {
    this.furnitureGroup.clear();
    this.placementMeshes.clear();
    this.selectionRing = null;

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
  }

  /**
   * Raycasts from camera to character (or room center in edit mode) and fades only
   * the wall segments that block the line of sight, restoring them when clear.
   */
  private updateWallOcclusion(dt: number): void {
    const charPos = this.character.getCharacterWorldPosition();
    if (this.editMode) {
      this.occlusionTarget.set(0, 0.9, 0);
    } else {
      this.occlusionTarget.set(charPos.x, charPos.y + 1.15, charPos.z);
    }

    this.occlusionDir.subVectors(this.occlusionTarget, this.camera.position);
    const distToTarget = this.occlusionDir.length();
    const occludedIds = new Set<string>();

    if (distToTarget > 0.25) {
      this.occlusionDir.divideScalar(distToTarget);
      this.occlusionRay.set(this.camera.position, this.occlusionDir);
      this.occlusionRay.far = Math.max(0.1, distToTarget - 0.15);

      for (const seg of this.wallSegments) {
        const hits = this.occlusionRay.intersectObject(seg.group, true);
        if (hits.length > 0) {
          occludedIds.add(seg.id);
        }
      }
    }

    // Camera is clamped inside the room, so rays rarely cross a wall. Also fade a wall
    // when the camera hugs it (or sits beyond it) while the target is clearly farther inside.
    const hw = this.bounds.halfWidth;
    const hd = this.bounds.halfDepth;
    const cam = this.camera.position;
    const tgt = this.occlusionTarget;
    const planes: Array<{ id: string; camDist: number; tgtDist: number }> = [
      { id: 'wall-north', camDist: cam.z + hd, tgtDist: tgt.z + hd },
      { id: 'wall-south', camDist: hd - cam.z, tgtDist: hd - tgt.z },
      { id: 'wall-west', camDist: cam.x + hw, tgtDist: tgt.x + hw },
      { id: 'wall-east', camDist: hw - cam.x, tgtDist: hw - tgt.x },
    ];
    for (const p of planes) {
      const seg = this.wallSegments.find((s) => s.id === p.id);
      if (!seg) continue;
      const enter = seg.targetOpacity < 0.99 ? 1.2 : 0.9; // hysteresis
      if (p.camDist < enter && p.tgtDist - p.camDist > 0.6) occludedIds.add(p.id);
    }

    const fadeLerp = 1 - Math.exp(-12 * dt);
    for (const seg of this.wallSegments) {
      seg.targetOpacity = occludedIds.has(seg.id) ? 0.16 : 1.0;
      seg.currentOpacity += (seg.targetOpacity - seg.currentOpacity) * fadeLerp;
      if (Math.abs(seg.targetOpacity - seg.currentOpacity) < 0.01) {
        seg.currentOpacity = seg.targetOpacity;
      }
      const isTranslucent = seg.currentOpacity < 0.99;
      for (const m of seg.materials) {
        m.transparent = isTranslucent;
        m.depthWrite = !isTranslucent;
        m.opacity = seg.currentOpacity;
      }
    }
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
    this.unsubEditor?.();
    this.character.dispose();
    this.canvas.removeEventListener('pointerdown', this.onPointerDown);
    window.removeEventListener('pointermove', this.onPointerMove);
    window.removeEventListener('pointerup', this.onPointerUp);
    window.removeEventListener('pointercancel', this.onPointerUp);
    this.controls.dispose();
  }
}
