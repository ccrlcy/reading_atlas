/**
 * Reading Atlas — Phase 2: 3D Exhibition Builder & Gallery Viewer.
 *
 * Self-contained editorial gallery overlay supporting:
 *   - `PERSONAL_LIBRARY` and `INDEPENDENT_VENUE` exhibitions
 *   - Reuses `createExhibitionObject` / `disposeExhibitionObject` from ExhibitionObjects.ts
 *   - Reuses `ReaderCharacter` (65-bone procedural rig from PR #27) in `관람 모드`
 *   - Edit Mode (`제작 모드`): orbit camera, select by click/touch, place connected items,
 *     move (X/Y/Z), rotate (Y), scale (0.5–2.0), grid snap, align, duplicate, delete
 *     (placement only — source preserved), Undo/Redo (Ctrl/Cmd+Z, Ctrl/Cmd+Shift+Z), save to D1
 *   - View Mode (`관람 모드`): hides builder toolbars & grid, walk with ReaderCharacter (WASD /
 *     Arrow keys / mobile touch buttons), click/tap exhibits to inspect editorial reader card
 *   - Properly disposes renderer, geometries, materials, textures, and listeners on close
 */
import * as THREE from 'three';
import { OrbitControls } from 'three/examples/jsm/controls/OrbitControls.js';
import {
  BUILDER_GRID_STEP,
  BUILDER_ROT_STEP,
  BUILDER_SCALE_MAX,
  BUILDER_SCALE_MIN,
  GALLERY_HALF_D,
  GALLERY_HALF_W,
  GALLERY_HEIGHT,
  clamp,
  clampPlacement,
  defaultDisplayKindForSource,
  makePlacementId,
  type BuilderPlacement
} from '../exhibition/builderTypes';
import { BuilderHistory } from '../exhibition/builderHistory';
import * as builderStore from '../exhibition/builderStore';
import {
  CORE_PRIVACY_META,
  CORE_SOURCE_TYPE_META,
  CORE_VENUE_TYPE_META,
  type ExhibitionProjectDetail
} from '../exhibition/coreTypes';
import type { ExhibitionDisplayItem, ExhibitionDisplayKind } from '../exhibition/types';
import {
  createExhibitionObject,
  disposeExhibitionObject,
  type BuiltExhibitionObject
} from './ExhibitionObjects';
import { ReaderCharacter } from './reader';

function esc(text: string): string {
  return text
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;');
}

function toDisplayItem(p: BuilderPlacement, detail: ExhibitionProjectDetail): ExhibitionDisplayItem {
  const sourceItem = detail.items.find((i) => i.id === p.itemId);
  const label = p.sourceLabel || sourceItem?.sourceLabel || sourceItem?.sourceId || p.itemId;
  const st = p.sourceType || sourceItem?.sourceType || 'OBJECT';
  const baseType = p.displayKind === 'bookshelf' ? 'bookshelf' : p.displayKind === 'lectern' || p.displayKind === 'display_table' ? 'lectern' : 'frame';
  return {
    exhibition: {
      id: p.id,
      creationId: p.sourceId || sourceItem?.sourceId || p.itemId,
      spaceId: detail.exhibition.spaceId ?? detail.exhibition.venueId ?? detail.exhibition.id,
      exhibitionType: baseType,
      displayKind: p.displayKind,
      collectionTag: 'my_writings',
      slotKey: 'gallery-free',
      position: { x: p.posX, y: p.posY, z: p.posZ, rotY: p.rotY },
      sortOrder: p.sortOrder,
      visibility: detail.exhibition.privacyScope === 'PRIVATE' ? 'private' : 'public',
      privacy: detail.exhibition.privacyScope === 'PRIVATE' ? 'private' : detail.exhibition.privacyScope === 'VISITORS' ? 'visitors' : 'public',
      cloudSyncedAt: null,
      createdAt: new Date().toISOString(),
      updatedAt: new Date().toISOString()
    },
    creation: {
      id: p.sourceId || sourceItem?.sourceId || p.itemId,
      kind: st === 'QUOTE' ? 'quote' : st === 'BOOK' ? 'review' : 'essay',
      title: label,
      body: `${CORE_SOURCE_TYPE_META[st].labelKo} · ${label}`,
      status: 'saved',
      currentVersion: 1,
      sources: [],
      versions: [],
      cloudVersion: 0,
      cloudSyncedAt: null,
      createdAt: new Date().toISOString(),
      updatedAt: new Date().toISOString()
    },
    authorLabel: '',
    source: 'local'
  };
}

let activeGallery: ExhibitionGalleryView | null = null;

export function openExhibitionGallery(detail: ExhibitionProjectDetail): void {
  if (activeGallery) {
    activeGallery.dispose();
    activeGallery = null;
  }
  activeGallery = new ExhibitionGalleryView(detail, () => {
    activeGallery = null;
  });
}

export class ExhibitionGalleryView {
  private readonly overlay: HTMLElement;
  private readonly canvasWrap: HTMLElement;
  private readonly uiRoot: HTMLElement;
  private readonly renderer: THREE.WebGLRenderer;
  private readonly scene: THREE.Scene;
  private readonly camera: THREE.PerspectiveCamera;
  private readonly controls: OrbitControls;
  private readonly raycaster = new THREE.Raycaster();
  private readonly pointer = new THREE.Vector2();
  private readonly gridHelper: THREE.GridHelper;
  private readonly selRing: THREE.Mesh;
  private readonly builtMap = new Map<string, BuiltExhibitionObject>();
  private readonly history = new BuilderHistory();

  private reader: ReaderCharacter | null = null;
  private readerPos = new THREE.Vector3(0, 0, 2.8);
  private readerYaw = Math.PI;
  private keys = new Set<string>();
  private touchMove = { x: 0, z: 0 };

  private placements: BuilderPlacement[] = [];
  private selectedId: string | null = null;
  private mode: 'edit' | 'view' = 'edit';
  private gridSnap = true;
  private statusMsg = '';
  private statusError = false;
  private saving = false;
  private dirty = false;
  private readerCardItem: BuilderPlacement | null = null;

  private rafId = 0;
  private lastT = performance.now();
  private disposed = false;

  private readonly onResizeBound = () => this.handleResize();
  private readonly onKeyDownBound = (e: KeyboardEvent) => this.handleKeyDown(e);
  private readonly onKeyUpBound = (e: KeyboardEvent) => this.handleKeyUp(e);
  private readonly onPointerDownBound = (e: PointerEvent) => this.handleCanvasPointer(e);

  constructor(
    private readonly detail: ExhibitionProjectDetail,
    private readonly onClose: () => void
  ) {
    this.mode = detail.isOwner ? 'edit' : 'view';

    this.overlay = document.createElement('div');
    this.overlay.className = 'exb-overlay';
    this.overlay.setAttribute('role', 'dialog');
    this.overlay.setAttribute('aria-label', `${detail.exhibition.title} 3D 전시실`);

    this.canvasWrap = document.createElement('div');
    this.canvasWrap.className = 'exb-canvas-wrap';
    this.uiRoot = document.createElement('div');
    this.uiRoot.className = 'exb-ui';
    this.overlay.appendChild(this.canvasWrap);
    this.overlay.appendChild(this.uiRoot);
    document.body.appendChild(this.overlay);

    // Renderer
    this.renderer = new THREE.WebGLRenderer({ antialias: true, powerPreference: 'high-performance' });
    this.renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, 2));
    this.renderer.toneMapping = THREE.ACESFilmicToneMapping;
    this.renderer.toneMappingExposure = 1.05;
    this.canvasWrap.appendChild(this.renderer.domElement);

    // Scene & Editorial Lighting (Hemisphere + Directional only, zero extra PointLights)
    this.scene = new THREE.Scene();
    this.scene.background = new THREE.Color('#eae3d7');
    this.scene.fog = new THREE.Fog('#eae3d7', 16, 30);

    const hemi = new THREE.HemisphereLight('#fffaf0', '#8f816d', 1.15);
    this.scene.add(hemi);
    const key = new THREE.DirectionalLight('#fff2da', 1.25);
    key.position.set(4.5, 8.5, 5.5);
    this.scene.add(key);

    // Gallery Room Architecture (warm travertine floor, plaster walls, skylight ceiling strip)
    this.buildGalleryRoom();

    // Grid Helper (edit mode only)
    this.gridHelper = new THREE.GridHelper(GALLERY_HALF_W * 2, 22, '#9c8353', '#cfc5b4');
    this.gridHelper.position.y = 0.008;
    this.gridHelper.visible = this.mode === 'edit';
    this.scene.add(this.gridHelper);

    // Brass selection ring (edit mode only)
    const ringGeo = new THREE.RingGeometry(0.55, 0.64, 32);
    ringGeo.rotateX(-Math.PI / 2);
    const ringMat = new THREE.MeshBasicMaterial({ color: '#a57c3a', side: THREE.DoubleSide, transparent: true, opacity: 0.85 });
    this.selRing = new THREE.Mesh(ringGeo, ringMat);
    this.selRing.position.y = 0.015;
    this.selRing.visible = false;
    this.scene.add(this.selRing);

    // Camera & OrbitControls
    const w = this.canvasWrap.clientWidth || window.innerWidth;
    const h = this.canvasWrap.clientHeight || window.innerHeight;
    this.camera = new THREE.PerspectiveCamera(48, w / Math.max(1, h), 0.1, 60);
    this.camera.position.set(0, 3.8, 7.6);
    this.controls = new OrbitControls(this.camera, this.renderer.domElement);
    this.controls.enableDamping = true;
    this.controls.dampingFactor = 0.08;
    this.controls.target.set(0, 1.1, -0.6);
    this.controls.maxPolarAngle = Math.PI * 0.49;
    this.controls.minDistance = 2.0;
    this.controls.maxDistance = 14.0;
    this.controls.update();

    this.handleResize();

    // Events
    window.addEventListener('resize', this.onResizeBound);
    window.addEventListener('keydown', this.onKeyDownBound);
    window.addEventListener('keyup', this.onKeyUpBound);
    this.renderer.domElement.addEventListener('pointerdown', this.onPointerDownBound);
    this.uiRoot.addEventListener('click', (e) => this.handleUiClick(e));
    this.uiRoot.addEventListener('input', (e) => this.handleUiInput(e));
    this.uiRoot.addEventListener('pointerdown', (e) => this.handleTouchPad(e, true));
    this.uiRoot.addEventListener('pointerup', () => {
      this.touchMove.x = 0;
      this.touchMove.z = 0;
    });
    this.uiRoot.addEventListener('pointercancel', () => {
      this.touchMove.x = 0;
      this.touchMove.z = 0;
    });

    // Spawn ReaderCharacter for View Mode (65-bone rig from PR #27)
    this.reader = new ReaderCharacter(Math.min(4, this.renderer.capabilities.getMaxAnisotropy()));
    this.reader.group.position.copy(this.readerPos);
    this.reader.group.rotation.y = this.readerYaw;
    this.reader.group.visible = this.mode === 'view';
    this.scene.add(this.reader.group);
    void this.reader.load().catch(() => {
      /* fallback safely if GLB unavailable in test env */
    });

    this.renderUi();
    void this.loadInitialLayout();
    this.rafId = requestAnimationFrame((t) => this.tick(t));
  }

  private buildGalleryRoom(): void {
    const floorMat = new THREE.MeshStandardMaterial({ color: '#ddd4c4', roughness: 0.86, metalness: 0.02 });
    const floor = new THREE.Mesh(new THREE.PlaneGeometry(GALLERY_HALF_W * 2, GALLERY_HALF_D * 2), floorMat);
    floor.rotation.x = -Math.PI / 2;
    this.scene.add(floor);

    const wallMat = new THREE.MeshStandardMaterial({ color: '#f4efe6', roughness: 0.92, metalness: 0 });
    const backWall = new THREE.Mesh(new THREE.PlaneGeometry(GALLERY_HALF_W * 2, GALLERY_HEIGHT), wallMat);
    backWall.position.set(0, GALLERY_HEIGHT / 2, -GALLERY_HALF_D);
    this.scene.add(backWall);

    const leftWall = new THREE.Mesh(new THREE.PlaneGeometry(GALLERY_HALF_D * 2, GALLERY_HEIGHT), wallMat);
    leftWall.rotation.y = Math.PI / 2;
    leftWall.position.set(-GALLERY_HALF_W, GALLERY_HEIGHT / 2, 0);
    this.scene.add(leftWall);

    const rightWall = new THREE.Mesh(new THREE.PlaneGeometry(GALLERY_HALF_D * 2, GALLERY_HEIGHT), wallMat);
    rightWall.rotation.y = -Math.PI / 2;
    rightWall.position.set(GALLERY_HALF_W, GALLERY_HEIGHT / 2, 0);
    this.scene.add(rightWall);

    // Subtle brass baseboard & skylight strip
    const trimMat = new THREE.MeshStandardMaterial({ color: '#9c8353', roughness: 0.45, metalness: 0.55 });
    const backTrim = new THREE.Mesh(new THREE.BoxGeometry(GALLERY_HALF_W * 2, 0.08, 0.04), trimMat);
    backTrim.position.set(0, 0.04, -GALLERY_HALF_D + 0.02);
    this.scene.add(backTrim);

    const skyMat = new THREE.MeshBasicMaterial({ color: '#fffcf2' });
    const skylight = new THREE.Mesh(new THREE.PlaneGeometry(6.8, 1.8), skyMat);
    skylight.rotation.x = Math.PI / 2;
    skylight.position.set(0, GALLERY_HEIGHT - 0.02, -0.5);
    this.scene.add(skylight);
  }

  private async loadInitialLayout(): Promise<void> {
    const res = await builderStore.loadLayout(this.detail.exhibition.id);
    if (this.disposed) return;
    if (res.ok && res.data) {
      this.placements = res.data.map((p) => clampPlacement(p));
      if (res.offline) this.setStatus('오프라인 캐시 배치를 불러왔습니다.', false);
    } else if (!res.ok) {
      this.setStatus('배치를 불러오지 못했습니다. 새로 배치해 보세요.', true);
    }
    this.syncSceneObjects();
    this.renderUi();
  }

  private syncSceneObjects(): void {
    const keepIds = new Set(this.placements.map((p) => p.id));
    for (const [id, built] of this.builtMap.entries()) {
      if (!keepIds.has(id)) {
        this.scene.remove(built.group);
        disposeExhibitionObject(built);
        this.builtMap.delete(id);
      }
    }

    const ctx = { spaceType: 'standalone' as const, themeId: 'classic-library' as const, placements: [] };
    for (const p of this.placements) {
      let built = this.builtMap.get(p.id);
      if (!built || built.group.userData.displayKind !== p.displayKind) {
        if (built) {
          this.scene.remove(built.group);
          disposeExhibitionObject(built);
          this.builtMap.delete(p.id);
        }
        const created = createExhibitionObject(toDisplayItem(p, this.detail), ctx);
        if (!created) continue;
        built = created;
        built.group.userData.placementId = p.id;
        built.group.userData.displayKind = p.displayKind;
        built.group.traverse((child) => {
          child.userData.placementId = p.id;
        });
        this.scene.add(built.group);
        this.builtMap.set(p.id, built);
      }
      built.group.position.set(p.posX, p.posY, p.posZ);
      built.group.rotation.y = p.rotY;
      built.group.scale.setScalar(p.scale);
    }
    this.updateSelectionRing();
  }

  private updateSelectionRing(): void {
    if (this.mode !== 'edit' || !this.selectedId) {
      this.selRing.visible = false;
      return;
    }
    const p = this.placements.find((x) => x.id === this.selectedId);
    if (!p) {
      this.selRing.visible = false;
      return;
    }
    this.selRing.visible = true;
    this.selRing.position.set(p.posX, 0.016, p.posZ);
    this.selRing.scale.setScalar(p.scale);
  }

  private setStatus(msg: string, isError: boolean): void {
    this.statusMsg = msg;
    this.statusError = isError;
  }

  private pushHistory(): void {
    this.history.push(this.placements);
    this.dirty = true;
  }

  private applyTransform(id: string, patch: Partial<BuilderPlacement>, recordHistory: boolean): void {
    if (recordHistory) this.pushHistory();
    this.placements = this.placements.map((p) =>
      p.id === id ? clampPlacement({ ...p, ...patch }, this.gridSnap && (patch.posX !== undefined || patch.posZ !== undefined)) : p
    );
    this.dirty = true;
    this.syncSceneObjects();
    this.renderUi();
  }

  private addPlacementFromItem(itemId: string, kind?: ExhibitionDisplayKind): void {
    const item = this.detail.items.find((i) => i.id === itemId);
    if (!item) return;
    this.pushHistory();
    const idx = this.placements.length;
    const x = -2.2 + (idx % 4) * 1.45;
    const z = -1.6 + Math.floor(idx / 4) * 1.45;
    const displayKind = kind ?? defaultDisplayKindForSource(item.sourceType);
    const created = clampPlacement(
      {
        id: makePlacementId(),
        exhibitionId: this.detail.exhibition.id,
        itemId: item.id,
        displayKind,
        posX: x,
        posY: displayKind === 'frame' || displayKind === 'writing_frame' ? 1.4 : 0,
        posZ: z,
        rotY: 0,
        scale: 1,
        sortOrder: idx,
        sourceType: item.sourceType,
        sourceId: item.sourceId,
        sourceLabel: item.sourceLabel
      },
      this.gridSnap
    );
    this.placements = [...this.placements, created];
    this.selectedId = created.id;
    this.syncSceneObjects();
    this.setStatus(`‘${item.sourceLabel || item.sourceId}’을 배치했습니다.`, false);
    this.renderUi();
  }

  private duplicateSelected(): void {
    const cur = this.placements.find((p) => p.id === this.selectedId);
    if (!cur) return;
    this.pushHistory();
    const copy = clampPlacement(
      {
        ...cur,
        id: makePlacementId(),
        posX: cur.posX + 0.8,
        sortOrder: this.placements.length
      },
      this.gridSnap
    );
    this.placements = [...this.placements, copy];
    this.selectedId = copy.id;
    this.syncSceneObjects();
    this.setStatus('전시 배치를 복제했습니다.', false);
    this.renderUi();
  }

  private deleteSelected(): void {
    const cur = this.placements.find((p) => p.id === this.selectedId);
    if (!cur) return;
    this.pushHistory();
    this.placements = this.placements.filter((p) => p.id !== cur.id);
    this.selectedId = null;
    this.syncSceneObjects();
    this.setStatus('배치만 제거했습니다. 원본 콘텐츠는 그대로 유지됩니다.', false);
    this.renderUi();
  }

  private doUndo(): void {
    const prev = this.history.undo(this.placements);
    if (!prev) return;
    this.placements = prev;
    if (this.selectedId && !prev.some((p) => p.id === this.selectedId)) this.selectedId = null;
    this.dirty = true;
    this.syncSceneObjects();
    this.renderUi();
  }

  private doRedo(): void {
    const next = this.history.redo(this.placements);
    if (!next) return;
    this.placements = next;
    this.dirty = true;
    this.syncSceneObjects();
    this.renderUi();
  }

  private async doSave(): Promise<void> {
    if (!this.detail.isOwner || this.saving) return;
    this.saving = true;
    this.renderUi();
    const res = await builderStore.saveLayout(this.detail.exhibition.id, this.placements);
    this.saving = false;
    if (res.ok) {
      this.dirty = false;
      this.setStatus(res.offline ? '오프라인 캐시에 저장했습니다.' : '3D 전시 배치를 저장했습니다.', false);
    } else {
      this.setStatus(`저장 실패 (${res.error ?? 'error'})`, true);
    }
    this.renderUi();
  }

  private setMode(next: 'edit' | 'view'): void {
    if (next === 'edit' && !this.detail.isOwner) return;
    this.mode = next;
    this.gridHelper.visible = next === 'edit';
    this.readerCardItem = null;
    if (this.reader) {
      this.reader.group.visible = next === 'view';
    }
    if (next === 'view') {
      this.selRing.visible = false;
      this.readerPos.set(0, 0, 2.8);
      this.readerYaw = Math.PI;
    } else {
      this.controls.enabled = true;
      this.camera.position.set(0, 3.8, 7.6);
      this.controls.target.set(0, 1.1, -0.6);
      this.controls.update();
      this.updateSelectionRing();
    }
    this.renderUi();
  }

  private handleCanvasPointer(e: PointerEvent): void {
    const rect = this.renderer.domElement.getBoundingClientRect();
    this.pointer.x = ((e.clientX - rect.left) / rect.width) * 2 - 1;
    this.pointer.y = -((e.clientY - rect.top) / rect.height) * 2 + 1;
    this.raycaster.setFromCamera(this.pointer, this.camera);
    const groups = Array.from(this.builtMap.values()).map((b) => b.group);
    const hits = this.raycaster.intersectObjects(groups, true);
    if (hits.length > 0) {
      const pid = hits[0].object.userData.placementId as string | undefined;
      if (pid) {
        if (this.mode === 'edit') {
          this.selectedId = pid;
          this.updateSelectionRing();
          this.renderUi();
        } else {
          this.readerCardItem = this.placements.find((p) => p.id === pid) ?? null;
          this.renderUi();
        }
      }
    }
  }

  private handleKeyDown(e: KeyboardEvent): void {
    if (this.mode === 'edit' && (e.ctrlKey || e.metaKey) && e.key.toLowerCase() === 'z') {
      e.preventDefault();
      if (e.shiftKey) this.doRedo();
      else this.doUndo();
      return;
    }
    if (e.key === 'Escape') {
      if (this.readerCardItem) {
        this.readerCardItem = null;
        this.renderUi();
      }
      return;
    }
    this.keys.add(e.key.toLowerCase());
  }

  private handleKeyUp(e: KeyboardEvent): void {
    this.keys.delete(e.key.toLowerCase());
  }

  private handleTouchPad(e: PointerEvent, down: boolean): void {
    const btn = (e.target as HTMLElement | null)?.closest<HTMLElement>('[data-exb-walk]');
    if (!btn || !down) return;
    const dir = btn.dataset.exbWalk;
    if (dir === 'f') this.touchMove.z = -1;
    if (dir === 'b') this.touchMove.z = 1;
    if (dir === 'l') this.touchMove.x = -1;
    if (dir === 'r') this.touchMove.x = 1;
  }

  private handleUiClick(e: MouseEvent): void {
    const target = e.target as HTMLElement | null;
    if (!target) return;
    const hit = (sel: string) => target.closest<HTMLElement>(sel);

    if (hit('[data-exb-close]')) {
      this.dispose();
      return;
    }
    const modeBtn = hit('[data-exb-mode]');
    if (modeBtn) {
      const m = modeBtn.dataset.exbMode === 'view' ? 'view' : 'edit';
      this.setMode(m);
      return;
    }
    if (hit('[data-exb-undo]')) {
      this.doUndo();
      return;
    }
    if (hit('[data-exb-redo]')) {
      this.doRedo();
      return;
    }
    if (hit('[data-exb-save]')) {
      void this.doSave();
      return;
    }
    if (hit('[data-exb-snap]')) {
      this.gridSnap = !this.gridSnap;
      this.renderUi();
      return;
    }
    if (hit('[data-exb-add]')) {
      const sel = this.uiRoot.querySelector<HTMLSelectElement>('[data-exb-add-item]');
      const kindSel = this.uiRoot.querySelector<HTMLSelectElement>('[data-exb-add-kind]');
      if (sel?.value) {
        this.addPlacementFromItem(sel.value, kindSel?.value as ExhibitionDisplayKind | undefined);
      }
      return;
    }
    if (hit('[data-exb-dup]')) {
      this.duplicateSelected();
      return;
    }
    if (hit('[data-exb-del]')) {
      this.deleteSelected();
      return;
    }
    if (hit('[data-exb-align-back]') && this.selectedId) {
      this.applyTransform(this.selectedId, { posZ: -GALLERY_HALF_D + 0.65, rotY: 0 }, true);
      return;
    }
    if (hit('[data-exb-align-center]') && this.selectedId) {
      this.applyTransform(this.selectedId, { posX: 0 }, true);
      return;
    }
    const rotStep = hit('[data-exb-rot-step]');
    if (rotStep && this.selectedId) {
      const cur = this.placements.find((p) => p.id === this.selectedId);
      if (cur) {
        const delta = Number(rotStep.dataset.exbRotStep ?? '0');
        this.applyTransform(this.selectedId, { rotY: cur.rotY + delta }, true);
      }
      return;
    }
    if (hit('[data-exb-card-close]')) {
      this.readerCardItem = null;
      this.renderUi();
    }
  }

  private handleUiInput(e: Event): void {
    const target = e.target as HTMLInputElement | HTMLSelectElement | null;
    if (!target || !this.selectedId) return;
    const field = target.dataset.exbField;
    if (!field) return;
    if (field === 'displayKind') {
      this.applyTransform(this.selectedId, { displayKind: target.value as ExhibitionDisplayKind }, true);
      return;
    }
    const val = Number(target.value);
    if (!Number.isFinite(val)) return;
    if (field === 'posX') this.applyTransform(this.selectedId, { posX: val }, false);
    if (field === 'posY') this.applyTransform(this.selectedId, { posY: val }, false);
    if (field === 'posZ') this.applyTransform(this.selectedId, { posZ: val }, false);
    if (field === 'rotY') this.applyTransform(this.selectedId, { rotY: val }, false);
    if (field === 'scale') this.applyTransform(this.selectedId, { scale: val }, false);
  }

  private renderUi(): void {
    const p = this.detail.exhibition;
    const sel = this.placements.find((x) => x.id === this.selectedId) ?? null;
    const itemOpts = this.detail.items
      .map((i) => `<option value="${esc(i.id)}">[${CORE_SOURCE_TYPE_META[i.sourceType].labelKo}] ${esc(i.sourceLabel || i.sourceId)}</option>`)
      .join('');

    const statusHtml = this.statusMsg
      ? `<div class="exb-status${this.statusError ? ' is-error' : ''}">${esc(this.statusMsg)}</div>`
      : '';

    const readerCardHtml = this.readerCardItem
      ? `<div class="exb-reader-card" data-exb-reader-card>
           <div class="exb-reader-card__head">
             <span class="exc-badge">${esc(CORE_SOURCE_TYPE_META[this.readerCardItem.sourceType || 'OBJECT'].labelEn)}</span>
             <button type="button" class="exm__linkbtn" data-exb-card-close>닫기</button>
           </div>
           <h3>${esc(this.readerCardItem.sourceLabel || this.readerCardItem.itemId)}</h3>
           <p>전시: ${esc(p.title)} · ${esc(CORE_PRIVACY_META[p.privacyScope].labelKo)}</p>
         </div>`
      : '';

    const editDockHtml =
      this.mode === 'edit' && this.detail.isOwner
        ? `<div class="exb-dock" data-exb-dock>
             <div class="exb-dock__row">
               <select class="exb-select" data-exb-add-item aria-label="전시할 항목">${itemOpts || '<option value="">연결된 항목 없음</option>'}</select>
               <select class="exb-select" data-exb-add-kind aria-label="전시 형태">
                 <option value="frame">액자</option>
                 <option value="writing_frame">글 전시판</option>
                 <option value="bookshelf">책장</option>
                 <option value="lectern">독서대</option>
                 <option value="display_table">전시대</option>
               </select>
               <button type="button" class="lib-btn lib-btn--primary" data-exb-add ${this.detail.items.length === 0 ? 'disabled' : ''}>배치</button>
             </div>
             <div class="exb-dock__row exb-dock__tools">
               <button type="button" class="lib-btn" data-exb-undo ${this.history.canUndo ? '' : 'disabled'}>Undo</button>
               <button type="button" class="lib-btn" data-exb-redo ${this.history.canRedo ? '' : 'disabled'}>Redo</button>
               <button type="button" class="lib-btn${this.gridSnap ? ' is-active' : ''}" data-exb-snap>스냅 ${this.gridSnap ? 'ON' : 'OFF'}</button>
               <button type="button" class="lib-btn" data-exb-align-back ${sel ? '' : 'disabled'}>벽 정렬</button>
               <button type="button" class="lib-btn" data-exb-align-center ${sel ? '' : 'disabled'}>중앙</button>
               <button type="button" class="lib-btn" data-exb-dup ${sel ? '' : 'disabled'}>복제</button>
               <button type="button" class="lib-btn lib-btn--danger" data-exb-del ${sel ? '' : 'disabled'}>삭제</button>
             </div>
             ${
               sel
                 ? `<div class="exb-dock__sliders" data-exb-inspector>
                      <label>X <input type="range" min="-5" max="5" step="0.05" value="${sel.posX}" data-exb-field="posX" /><span>${sel.posX.toFixed(2)}</span></label>
                      <label>Y <input type="range" min="0" max="3" step="0.05" value="${sel.posY}" data-exb-field="posY" /><span>${sel.posY.toFixed(2)}</span></label>
                      <label>Z <input type="range" min="-4" max="4" step="0.05" value="${sel.posZ}" data-exb-field="posZ" /><span>${sel.posZ.toFixed(2)}</span></label>
                      <label>회전 <input type="range" min="-3.14" max="3.14" step="0.05" value="${sel.rotY}" data-exb-field="rotY" />
                        <button type="button" class="exm__linkbtn" data-exb-rot-step="-${BUILDER_ROT_STEP}">↺</button>
                        <button type="button" class="exm__linkbtn" data-exb-rot-step="${BUILDER_ROT_STEP}">↻</button>
                      </label>
                      <label>크기 <input type="range" min="${BUILDER_SCALE_MIN}" max="${BUILDER_SCALE_MAX}" step="0.05" value="${sel.scale}" data-exb-field="scale" /><span>${sel.scale.toFixed(2)}x</span></label>
                    </div>`
                 : `<p class="exb-hint">배치된 오브젝트를 클릭해 이동·회전·크기·복제·삭제하세요. (그리드 간격 ${BUILDER_GRID_STEP}m)</p>`
             }
           </div>`
        : `<div class="exb-view-pad" data-exb-view-pad>
             <span class="exb-hint">WASD / 방향키 이동 · 전시물 클릭 열람</span>
             <div class="exb-dpad">
               <button type="button" class="lib-btn" data-exb-walk="l">←</button>
               <button type="button" class="lib-btn" data-exb-walk="f">↑</button>
               <button type="button" class="lib-btn" data-exb-walk="b">↓</button>
               <button type="button" class="lib-btn" data-exb-walk="r">→</button>
             </div>
           </div>`;

    this.uiRoot.innerHTML = `
      <header class="exb-topbar">
        <div class="exb-topbar__title">
          <strong>${esc(p.title)}</strong>
          <span>${esc(CORE_VENUE_TYPE_META[p.venueType].labelKo)} · ${this.placements.length}점</span>
        </div>
        <div class="exb-topbar__actions">
          ${
            this.detail.isOwner
              ? `<button type="button" class="lib-btn${this.mode === 'edit' ? ' lib-btn--primary' : ''}" data-exb-mode="edit">제작 모드</button>
                 <button type="button" class="lib-btn${this.mode === 'view' ? ' lib-btn--primary' : ''}" data-exb-mode="view">관람 모드</button>
                 <button type="button" class="lib-btn" data-exb-save ${this.saving ? 'disabled' : ''}>${this.saving ? '저장 중…' : this.dirty ? '저장*' : '저장'}</button>`
              : `<span class="exc-badge">VIEWER</span>`
          }
          <button type="button" class="lib-btn" data-exb-close>닫기</button>
        </div>
      </header>
      ${statusHtml}
      ${readerCardHtml}
      ${editDockHtml}
    `;
  }

  private handleResize(): void {
    const w = this.canvasWrap.clientWidth || window.innerWidth;
    const h = this.canvasWrap.clientHeight || window.innerHeight;
    this.camera.aspect = w / Math.max(1, h);
    this.camera.updateProjectionMatrix();
    this.renderer.setSize(w, h, false);
  }

  private tick(now: number): void {
    if (this.disposed) return;
    const dt = Math.min(0.05, Math.max(0.001, (now - this.lastT) / 1000));
    this.lastT = now;

    if (this.mode === 'view' && this.reader) {
      let mx = this.touchMove.x;
      let mz = this.touchMove.z;
      if (this.keys.has('w') || this.keys.has('arrowup')) mz -= 1;
      if (this.keys.has('s') || this.keys.has('arrowdown')) mz += 1;
      if (this.keys.has('a') || this.keys.has('arrowleft')) mx -= 1;
      if (this.keys.has('d') || this.keys.has('arrowright')) mx += 1;

      const moving = Math.hypot(mx, mz) > 0.01;
      if (moving) {
        const len = Math.hypot(mx, mz);
        const speed = 2.4;
        const vx = (mx / len) * speed;
        const vz = (mz / len) * speed;
        this.readerPos.x = clamp(this.readerPos.x + vx * dt, -GALLERY_HALF_W + 0.6, GALLERY_HALF_W - 0.6);
        this.readerPos.z = clamp(this.readerPos.z + vz * dt, -GALLERY_HALF_D + 0.8, GALLERY_HALF_D - 0.6);
        this.readerYaw = Math.atan2(vx, vz);
        this.reader.group.position.copy(this.readerPos);
        this.reader.group.rotation.y = this.readerYaw;
      }
      this.reader.setLocomotion({ speed: moving ? 1.5 : 0, moving, stridePhase: moving ? (now * 0.008) % (Math.PI * 2) : 0 });
      this.reader.update(dt, now * 0.001);

      // Calm chase camera in view mode
      const targetCam = new THREE.Vector3(this.readerPos.x * 0.65, 2.35, this.readerPos.z + 3.9);
      this.camera.position.lerp(targetCam, 1 - Math.exp(-5 * dt));
      this.controls.target.lerp(new THREE.Vector3(this.readerPos.x, 1.15, this.readerPos.z - 0.8), 1 - Math.exp(-6 * dt));
    }

    this.controls.update();
    this.renderer.render(this.scene, this.camera);
    this.rafId = requestAnimationFrame((t) => this.tick(t));
  }

  dispose(): void {
    if (this.disposed) return;
    this.disposed = true;
    cancelAnimationFrame(this.rafId);
    window.removeEventListener('resize', this.onResizeBound);
    window.removeEventListener('keydown', this.onKeyDownBound);
    window.removeEventListener('keyup', this.onKeyUpBound);
    this.renderer.domElement.removeEventListener('pointerdown', this.onPointerDownBound);

    for (const built of this.builtMap.values()) {
      this.scene.remove(built.group);
      disposeExhibitionObject(built);
    }
    this.builtMap.clear();
    if (this.reader) {
      this.scene.remove(this.reader.group);
      this.reader.dispose();
      this.reader = null;
    }
    this.controls.dispose();
    this.renderer.dispose();
    this.overlay.remove();
    this.onClose();
  }
}
