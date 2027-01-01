import './style.css';
import { PeabodyScene, type Quality } from './scene/PeabodyScene';
import type { ThemeMode } from './scene/lighting';
import { Overlay } from './ui/overlay';
import { DrawerManager } from './ui/drawerManager';
import { BookReader, type TimerSnapshot } from './ui/bookReader';
import { JournalDrawer } from './ui/journalDrawer';
import { ShelfPicker, type ShelfOpenOptions } from './ui/shelfPicker';
import { AtlasDrawer } from './ui/atlasDrawer';
import { VirtualJoystick } from './ui/joystick';
import { PresenceBar } from './ui/presenceBar';
import { LibraryAudio } from './game/audio';
import { ExploreController, type ExploreSnapshot } from './game/movement';
import { buildPeabodyAnchors } from './game/anchors';
import { LocalPresenceBus, PresenceHalo, type GreetingKind } from './game/social';
import { QUOTES, countByCollection, getCollectionPosition, getQuoteIndex } from './game/quotes';
import * as journal from './game/journal';
import type { LibrarySpace, SpaceVisibility } from './library/LibrarySpace';
import { LibrarySpaceManager } from './library/LibrarySpaceManager';
import { FurnitureEditor } from './library/FurnitureEditor';
import { canViewSpace } from './library/SpacePermissions';
import { getRoomBounds } from './library/LibrarySpace';
import { PersonalLibraryScene, getRoomExitDoorTarget, type PersonalLibrarySceneOptions } from './scene/PersonalLibraryScene';
import { LibraryManagerDrawer } from './ui/libraryManager';
import { LibraryEditorUI } from './ui/libraryEditor';
import { BuildingRoomRegistry, type RoomDoorAssignment } from './building/BuildingRoomRegistry';
import { DEFAULT_SHARED_BUILDING_ID, getSharedBuilding } from './building/SharedBuilding';
import { getRoomEntryView } from './building/BuildingLayout';
import { SharedBuildingScene } from './scene/SharedBuildingScene';
import { BuildingHud } from './ui/buildingHud';
import type { CharacterPromptInfo } from './character/CharacterController';
import type { CharacterState } from './character/CharacterState';

const canvas = document.getElementById('scene') as HTMLCanvasElement;
const uiRoot = document.getElementById('ui-root') as HTMLElement;
const veil = document.getElementById('veil') as HTMLElement;

function pickInitialQuality(): Quality {
  const coarse = window.matchMedia('(pointer: coarse)').matches;
  const small = window.innerWidth < 900;
  return coarse || small ? 'standard' : 'high';
}

const isTouch =
  window.matchMedia('(pointer: coarse)').matches ||
  (typeof navigator !== 'undefined' && navigator.maxTouchPoints > 0 && window.innerWidth < 900);

veil.classList.add('is-covering');

const initialQuality = pickInitialQuality();

/* Late-bound references so callbacks can point at modules created just below. */
let overlay!: Overlay;
let drawers!: DrawerManager;
let peabody!: PeabodyScene;
let explore!: ExploreController;
let bookReader!: BookReader;
let journalDrawer!: JournalDrawer;
let shelfPicker!: ShelfPicker;
let atlasDrawer!: AtlasDrawer;
let presenceBar!: PresenceBar;
let presenceHalo!: PresenceHalo;
let joystick!: VirtualJoystick;
let lastOrbitPreset = 'entrance';

const audio = new LibraryAudio();
const presenceBus = new LocalPresenceBus();

function frameUpdate(dt: number): void {
  if (explore) explore.update(dt);
  if (presenceHalo && peabody) {
    const pos = peabody.reader.group.position;
    presenceHalo.update(dt, pos.x, pos.z, peabody.reader.getHeadY());
  }
}

peabody = new PeabodyScene(canvas, initialQuality, {
  onUpdate: (dt) => frameUpdate(dt)
});

overlay = new Overlay(uiRoot, {
  onPreset: (id) => applyPreset(id, false),
  onTheme: (mode) => applyTheme(mode, false),
  onQuality: (q) => applyQuality(q),
  onHide: (hidden) => handleHideUi(hidden),
  onWalk: (on) => setWalking(on),
  onToggleDrawer: (id) => drawers.toggle(id),
  onBuilding: () => enterSharedBuilding(),
  onSound: () => void handleSound(),
  onPrompt: () => handlePrompt()
});
overlay.setTouch(isTouch);

drawers = new DrawerManager(overlay.scrimEl);

/* ---------------- drawers ---------------- */

bookReader = new BookReader(uiRoot, drawers, audio, {
  onOpenChange: (open) => {
    explore?.setReading(open);
  },
  onOpenStudy: (collection) => {
    journalDrawer.focusCollection(collection);
    drawers.open('study');
  },
  onOpenShelf: (collection) => {
    shelfPicker.openWith({ collection, status: 'recommend' });
  }
});

journalDrawer = new JournalDrawer(uiRoot, drawers, {
  onOpenPassage: (index) => bookReader.openAt(index)
});

shelfPicker = new ShelfPicker(uiRoot, drawers, {
  onOpenBook: (index) => bookReader.openAt(index)
});

atlasDrawer = new AtlasDrawer(uiRoot, drawers, {
  onEnterHall: () => applyPreset('entrance', false)
});

const spaceManager = new LibrarySpaceManager();
const buildingRegistry = new BuildingRoomRegistry(spaceManager, DEFAULT_SHARED_BUILDING_ID);
let activePersonalScene: PersonalLibraryScene | null = null;
let activePersonalEditor: FurnitureEditor | null = null;
let activePersonalUi: LibraryEditorUI | null = null;
let personalReturnSlotIndex: number | null = null;
let personalReturnSpaceId: string | null = null;
let buildingScene: SharedBuildingScene | null = null;
let buildingHud: BuildingHud | null = null;

function teardownPersonalSpace(): void {
  activePersonalUi?.dispose();
  activePersonalScene?.dispose();
  activePersonalUi = null;
  activePersonalScene = null;
  activePersonalEditor = null;
  document.body.classList.remove('in-personal-library');
}

/** Back to the Peabody atrium (standalone libraries / leaving the shared building). */
function exitPersonalSpace(): void {
  teardownPersonalSpace();
  personalReturnSlotIndex = null;
  personalReturnSpaceId = null;
  buildingScene?.cancelTransition();
  buildingScene?.character.setEnabled(false);
  document.body.classList.remove('in-shared-building');
  peabody.setExternalScene(null);
  syncJoystick();
}

function ensureBuildingHud(): BuildingHud {
  if (buildingHud) return buildingHud;
  buildingHud = new BuildingHud(uiRoot, isTouch, {
    onExitToPeabody: () => exitSharedBuilding(),
    onInteractPrompt: () => buildingScene?.character.interact(),
    onJoystickChange: (x, y) => buildingScene?.character.setJoystick(x, y)
  });
  buildingHud.setBuilding(getSharedBuilding(DEFAULT_SHARED_BUILDING_ID));
  return buildingHud;
}

function ensureBuildingScene(): SharedBuildingScene {
  if (buildingScene) return buildingScene;
  const building = getSharedBuilding(DEFAULT_SHARED_BUILDING_ID);
  buildingScene = new SharedBuildingScene(canvas, building, buildingRegistry, {
    onPromptChange: (prompt) => buildingHud?.setPrompt(prompt),
    onZoneChange: (zone) => buildingHud?.setZone(zone),
    onDoorFocusChange: (focus) => buildingHud?.setDoorFocus(focus),
    onRegistryChange: (snap, prev) => {
      buildingHud?.setRegistry(snap);
      if (prev !== null && prev !== snap.assignedCount) {
        buildingHud?.showToast(
          prev < snap.assignedCount
            ? `새 개인 방이 배정되었습니다 — 복도 문 ${snap.assignedCount}개`
            : `개인 방이 정리되었습니다 — 복도 문 ${snap.assignedCount}개`
        );
      }
    },
    onEnterRoom: (assignment) => enterRoomFromBuilding(assignment)
  });
  return buildingScene;
}

function mountBuildingExternalScene(): void {
  const sceneHost = ensureBuildingScene();
  peabody.setExternalScene({
    scene: sceneHost.scene,
    camera: sceneHost.camera,
    onUpdate: (dt) => sceneHost.update(dt),
    onResize: (w, h) => sceneHost.resize(w, h)
  });
}

/** 공동 건물 entry: lobby spawn, or directly outside a given room's door. */
function enterSharedBuilding(spaceId?: string | null): void {
  if (explore.active) exitWalk(false);
  drawers.close();
  if (activePersonalScene) {
    teardownPersonalSpace();
    document.body.classList.remove('in-personal-library');
  }
  personalReturnSlotIndex = null;
  personalReturnSpaceId = null;

  const hud = ensureBuildingHud();
  const sceneHost = ensureBuildingScene();
  joystick.setVisible(false);
  document.body.classList.add('in-shared-building');
  hud.setRegistry(buildingRegistry.getSnapshot());
  hud.setPrompt(null);
  hud.setDoorFocus(null);

  const slotIndex = spaceId ? buildingRegistry.getAssignmentForSpace(spaceId)?.slotIndex ?? null : null;
  if (slotIndex !== null) sceneHost.resumeAtSlot(slotIndex);
  else sceneHost.resetToLobby();

  mountBuildingExternalScene();
}

function exitSharedBuilding(): void {
  buildingScene?.cancelTransition();
  buildingScene?.character.setEnabled(false);
  buildingHud?.setPrompt(null);
  buildingHud?.setDoorFocus(null);
  document.body.classList.remove('in-shared-building');
  peabody.setExternalScene(null);
  syncJoystick();
}

function enterRoomFromBuilding(assignment: RoomDoorAssignment): void {
  enterPersonalSpace(assignment.space, false, assignment.slotIndex);
}

/** Exit door / back button inside a building room: return to the corridor outside its door. */
function exitPersonalToBuilding(): void {
  const slotIndex =
    personalReturnSlotIndex ??
    (personalReturnSpaceId
      ? buildingRegistry.getAssignmentForSpace(personalReturnSpaceId)?.slotIndex ?? null
      : null);
  teardownPersonalSpace();
  personalReturnSlotIndex = null;
  personalReturnSpaceId = null;

  const hud = ensureBuildingHud();
  const sceneHost = ensureBuildingScene();
  document.body.classList.remove('in-personal-library');
  document.body.classList.add('in-shared-building');
  hud.setRegistry(buildingRegistry.getSnapshot());
  hud.setPrompt(null);
  if (slotIndex !== null) sceneHost.resumeAtSlot(slotIndex);
  else sceneHost.resetToLobby();
  mountBuildingExternalScene();
}

function enterPersonalSpace(space: LibrarySpace, editMode: boolean, fromBuildingSlotIndex: number | null = null): void {
  if (!canViewSpace(space, spaceManager.getOwnerId())) return;
  if (explore.active) exitWalk(false);
  drawers.close();
  teardownPersonalSpace();
  buildingScene?.cancelTransition();
  buildingScene?.character.setEnabled(false);
  document.body.classList.remove('in-shared-building');

  const isBuildingRoom = space.type === 'room';
  personalReturnSpaceId = isBuildingRoom ? space.id : null;
  personalReturnSlotIndex = isBuildingRoom
    ? fromBuildingSlotIndex ?? buildingRegistry.getAssignmentForSpace(space.id)?.slotIndex ?? null
    : null;

  const editor = new FurnitureEditor(spaceManager, space);
  let hud!: LibraryEditorUI;
  // PersonalLibraryScene emits its first prompt/state during construction (before the HUD
  // exists), so buffer them and flush once the HUD is mounted.
  let pendingPrompt: CharacterPromptInfo | null = null;
  let pendingState: CharacterState | null = null;
  const sceneOptions: PersonalLibrarySceneOptions = {
    exitDoor: isBuildingRoom ? getRoomExitDoorTarget(space) : null,
    spawn: getRoomEntryView(space.type, getRoomBounds(space.type))
  };
  const sceneHost = new PersonalLibraryScene(
    canvas,
    space,
    editor,
    {
      onStateChange: (state) => (hud ? hud.setCharacterState(state) : (pendingState = state)),
      onPromptChange: (prompt) => (hud ? hud.setPrompt(prompt) : (pendingPrompt = prompt)),
      onDoorInteract: () => {
        if (isBuildingRoom) exitPersonalToBuilding();
      },
      onInteractFurniture: (target, state) => {
        if (state === 'INTERACTING' && target.furnitureType === 'bookshelf') {
          // Shelf interaction opens the shared editorial Book Picker (also used by Peabody shelves).
          shelfPicker.openWith({ collection: 'all', status: 'recommend' });
        } else if (state === 'WRITING' || state === 'READING') {
          hud?.showToast('책상에 자리 잡았습니다. MY STUDY 또는 고전 읽기를 열 수 있습니다.');
        }
      }
    },
    sceneOptions
  );
  sceneHost.setEditMode(editMode);

  hud = new LibraryEditorUI(uiRoot, spaceManager, editor, editMode, isTouch, {
    onExitToPeabody: () => {
      if (isBuildingRoom) exitPersonalToBuilding();
      else exitPersonalSpace();
    },
    backLabel: isBuildingRoom ? '공동 건물 복도' : '피바디 도서관',
    onEditModeChange: (editing) => sceneHost.setEditMode(editing),
    onSpaceMetaUpdated: (updated) => sceneHost.setSpaceMetadata(updated),
    onInteractPrompt: () => sceneHost.character.interact(),
    onJoystickChange: (x, y) => sceneHost.character.setJoystick(x, y),
    onOpenStudy: () => drawers.open('study'),
    onOpenReader: () => bookReader.openAt(pickPassage())
  });
  if (pendingState) hud.setCharacterState(pendingState);
  hud.setPrompt(editMode ? null : pendingPrompt);

  activePersonalEditor = editor;
  activePersonalScene = sceneHost;
  activePersonalUi = hud;

  document.body.classList.add('in-personal-library');
  joystick.setVisible(false);

  peabody.setExternalScene({
    scene: sceneHost.scene,
    camera: sceneHost.camera,
    onUpdate: (dt) => sceneHost.update(dt),
    onResize: (w, h) => sceneHost.resize(w, h)
  });
}

const libraryDrawer = new LibraryManagerDrawer(uiRoot, drawers, spaceManager, {
  onEnterSpace: (space, editMode) => enterPersonalSpace(space, editMode)
});

drawers.register({
  id: 'dossier',
  open: () => overlay.setDossierOpen(true),
  close: () => overlay.setDossierOpen(false),
  isOpen: () => overlay.isDossierOpen()
});
drawers.register(bookReader);
drawers.register(journalDrawer);
drawers.register(shelfPicker);
drawers.register(atlasDrawer);
drawers.register(libraryDrawer);

drawers.subscribe((id) => {
  overlay.setActiveDrawer(id);
  overlay.setPrompt(null);
  document.body.classList.toggle('has-drawer', id !== null);
  explore?.clearInput();
});

/* ---------------- explore mode · anchors · presence · joystick ---------------- */

const anchors = buildPeabodyAnchors(peabody.furniture.seats);

presenceHalo = new PresenceHalo();
peabody.scene.add(presenceHalo.group);
presenceBus.subscribe((event) => presenceHalo.applyEvent(event));

presenceBar = new PresenceBar(overlay.presenceRootEl, (kind, on) => {
  presenceBus.announce({ kind, on, at: Date.now() });
});

explore = new ExploreController(peabody.cameraRig, peabody.reader, peabody.furniture.seats, anchors, {
  canAct: () => !drawers.isOpen(),
  onPrompt: (prompt) => {
    if (drawers.isOpen()) {
      overlay.setPrompt(null);
      return;
    }
    overlay.setPrompt(prompt ? prompt.label : null);
  },
  onMoveStart: () => {
    presenceBar.clearQuiet();
  }
});

joystick = new VirtualJoystick(overlay.joystickRootEl, {
  onChange: (x, y) => explore.setJoystick(x, y)
});

function syncJoystick(): void {
  joystick.setVisible(explore.active && isTouch && !overlay.isUiHidden);
}

/* ---------------- core actions ---------------- */

const applyTheme = (mode: ThemeMode, instant: boolean): void => {
  peabody.setTheme(mode, instant);
  document.body.dataset.theme = mode;
  overlay.setTheme(mode);
  const meta = document.querySelector('meta[name="theme-color"]');
  if (meta) meta.setAttribute('content', mode === 'day' ? '#F5F3EE' : '#1A191B');
};

function applyPreset(id: string, instant: boolean): void {
  if (explore.active) exitWalk(false);
  peabody.setPreset(id, instant);
  overlay.setPreset(id);
  lastOrbitPreset = id;
}

const applyQuality = (q: Quality): void => {
  peabody.setQuality(q);
  overlay.setQuality(q);
};

function handleHideUi(hidden: boolean): void {
  if (hidden) drawers.close();
  overlay.setUiHidden(hidden);
  if (hidden) {
    overlay.setPrompt(null);
    joystick?.setVisible(false);
  } else {
    syncJoystick();
  }
}

function enterWalk(): void {
  if (explore.active) return;
  drawers.close();
  explore.setActive(true);
  overlay.setWalking(true);
  document.body.classList.add('is-walking');
  syncJoystick();
}

function exitWalk(restorePreset: boolean): void {
  if (!explore.active) return;
  explore.setActive(false);
  overlay.setWalking(false);
  overlay.setPrompt(null);
  document.body.classList.remove('is-walking');
  presenceBar.clearQuiet();
  syncJoystick();
  if (restorePreset) {
    peabody.setPreset(lastOrbitPreset, false);
    overlay.setPreset(lastOrbitPreset);
  }
}

function setWalking(on: boolean): void {
  if (on) enterWalk();
  else exitWalk(true);
}

async function handleSound(): Promise<void> {
  const on = await audio.toggle();
  overlay.setSound(on);
}

/** Next uncollected passage, cycling from the one currently open. */
function pickPassage(): number {
  const start = (bookReader.currentIndex + 1) % QUOTES.length;
  for (let k = 0; k < QUOTES.length; k++) {
    const i = (start + k) % QUOTES.length;
    if (!journal.hasQuote(QUOTES[i].id)) return i;
  }
  return start;
}

function handlePrompt(): void {
  if (!explore.active || drawers.isOpen()) return;
  const prompt = explore.getPrompt();
  if (!prompt) return;
  if (prompt.kind === 'stand') {
    explore.standUp();
    return;
  }
  const anchor = prompt.anchor;
  if (!anchor) return;
  switch (anchor.kind) {
    case 'seat':
      explore.sitAt(anchor);
      bookReader.openAt(bookReader.currentIndex);
      break;
    case 'reading_spot':
      explore.faceAnchor(anchor);
      bookReader.openAt(bookReader.currentIndex);
      break;
    case 'bookshelf':
      // Bookshelf interaction opens the Shelf Collection / Book Picker overlay.
      explore.faceAnchor(anchor);
      shelfPicker.openWith({ collection: 'all', status: 'recommend' });
      break;
    case 'portal':
      explore.faceAnchor(anchor);
      drawers.open('atlas');
      break;
    default:
      break;
  }
}

window.addEventListener('keydown', (e) => {
  if (e.code !== 'KeyE' || e.repeat) return;
  const target = e.target as HTMLElement | null;
  if (target && (target.tagName === 'INPUT' || target.tagName === 'TEXTAREA' || target.isContentEditable)) return;
  if (!explore.active || drawers.isOpen()) return;
  handlePrompt();
});

/* ---------------- initial state ---------------- */

document.body.dataset.theme = 'day';
overlay.setPreset('entrance');
overlay.setTheme('day');
overlay.setQuality(initialQuality);
overlay.setSound(false);

peabody.start();

interface DebugApi {
  ready: boolean;
  setPreset: (id: string, instant?: boolean) => void;
  setTheme: (mode: ThemeMode, instant?: boolean) => void;
  setQuality: (q: Quality) => void;
  setCamera: (pos: [number, number, number], target: [number, number, number], fov?: number) => void;
  stats: () => Record<string, number | string>;
  readerInfo: () => Record<string, unknown>;
  waitReader: () => Promise<boolean>;
  waitFrames: (n: number) => Promise<number>;
  setDrawer: (open: boolean) => void;
  hideUi: (hidden: boolean) => void;
  toggle: (name: string, visible: boolean) => boolean;
  pause: () => void;
  resume: () => void;
  walk: (on: boolean) => void;
  teleport: (x: number, z: number, yaw?: number) => void;
  anchors: () => Array<{
    id: string;
    kind: string;
    position: [number, number, number];
    yaw: number;
    label: string;
    standPoint?: [number, number];
  }>;
  exploreInfo: () => ExploreSnapshot;
  promptInfo: () => { hidden: boolean; label: string; key: string };
  interact: () => void;
  openDrawer: (id: string) => void;
  closeDrawer: () => void;
  journal: () => journal.JournalData;
  journalSummary: () => journal.JournalSummary;
  journalMarkdown: () => string;
  atlasState: () => ReturnType<AtlasDrawer['getDebugState']>;
  bookReader: {
    openAt: (index: number) => void;
    openById: (id: string) => boolean;
    next: () => void;
    prev: () => void;
    toggleSave: () => boolean;
    setNote: (text: string) => void;
    saveNote: () => void;
    timer: () => TimerSnapshot;
    advanceTimer: (seconds: number) => TimerSnapshot;
    snapshot: () => { open: boolean; index: number; quoteId: string; collection: string; position: number; collectionTotal: number; saved: boolean; read: boolean; noteValue: string };
  };
  catalog: () => { total: number; collections: Record<string, number>; ids: string[] };
  study: () => ReturnType<JournalDrawer['getDebugState']>;
  shelf: {
    open: (opts?: ShelfOpenOptions) => void;
    close: () => void;
    state: () => ReturnType<ShelfPicker['getDebugState']>;
  };
  presence: (kind: GreetingKind) => void;
  presenceState: () => { bar: ReturnType<PresenceBar['getState']>; halo: { burst: string | null; quiet: boolean } };
  soundState: () => { enabled: boolean; ctx: string };
  toggleSound: () => Promise<boolean>;
  personalLibrary: {
    listSpaces: () => LibrarySpace[];
    activeSpace: () => LibrarySpace | null;
    editorSnapshot: () => ReturnType<FurnitureEditor['getSnapshot']> | null;
    characterSnapshot: () => ReturnType<PersonalLibraryScene['character']['getSnapshot']> | null;
    teleportCharacter: (x: number, z: number, yaw?: number) => void;
    setCameraAngles: (camYaw: number, camPitch?: number, camDist?: number) => void;
    interactCharacter: () => boolean;
    wallOcclusion: () => ReturnType<PersonalLibraryScene['getWallOcclusionState']> | null;
    readerPose: () => ReturnType<PersonalLibraryScene['reader']['getPose']> | null;
    exit: () => void;
  };
  building: {
    enter: (spaceId?: string | null) => void;
    exit: () => void;
    state: () => ReturnType<SharedBuildingScene['getState']> | null;
    snapshot: () => {
      buildingId: string;
      assignedCount: number;
      totalRooms: number;
      overflow: number;
      rooms: Array<{ roomNumber: string; slotId: string; spaceId: string; spaceName: string; visibility: string; canEnter: boolean; ownerLabel: string }>;
      emptySlots: string[];
    };
    teleport: (x: number, z: number, yaw?: number) => void;
    setCameraAngles: (camYaw: number, camPitch?: number, camDist?: number) => void;
    interact: () => boolean;
    toast: (text: string) => void;
    hud: () => Record<string, unknown> | null;
    activeRoomSpaceId: () => string | null;
    createRoom: (name: string, visibility?: SpaceVisibility) => string;
    deleteSpace: (spaceId: string) => boolean;
  };
  isTouch: boolean;
}

const api: DebugApi = {
  ready: false,
  setPreset: (id, instant = true) => applyPreset(id, instant),
  setTheme: (mode, instant = true) => applyTheme(mode, instant),
  setQuality: (q) => applyQuality(q),
  setCamera: (pos, target, fov) => {
    peabody.camera.position.set(...pos);
    peabody.cameraRig.controls.target.set(...target);
    if (fov !== undefined) {
      peabody.camera.fov = fov;
      peabody.camera.updateProjectionMatrix();
    }
    peabody.cameraRig.controls.update();
  },
  stats: () => ({
    ...peabody.getStats(),
    walkActive: explore.active ? 1 : 0,
    seated: explore.seated ? 1 : 0,
    cameraY: Number(peabody.camera.position.y.toFixed(3)),
    readerX: Number(peabody.reader.group.position.x.toFixed(3)),
    readerZ: Number(peabody.reader.group.position.z.toFixed(3))
  }),
  readerInfo: () => ({
    ...(peabody.getReaderInfo() as unknown as Record<string, unknown>),
    live: {
      x: Number(peabody.reader.group.position.x.toFixed(3)),
      y: Number(peabody.reader.group.position.y.toFixed(3)),
      z: Number(peabody.reader.group.position.z.toFixed(3)),
      headY: Number(peabody.reader.getHeadY().toFixed(3))
    }
  }),
  waitReader: () => peabody.waitReader(),
  waitFrames: (n) => peabody.waitFrames(n),
  setDrawer: (open) => {
    if (open) drawers.open('dossier');
    else if (drawers.active === 'dossier') drawers.close();
  },
  hideUi: (hidden) => handleHideUi(hidden),
  toggle: (name, visible) => {
    const obj = peabody.scene.getObjectByName(name);
    if (!obj) return false;
    obj.visible = visible;
    return true;
  },
  pause: () => peabody.stop(),
  resume: () => peabody.start(),
  walk: (on) => setWalking(on),
  teleport: (x, z, yaw) => explore.debugTeleport(x, z, yaw),
  anchors: () =>
    anchors.map((a) => ({
      id: a.id,
      kind: a.kind,
      position: a.position,
      yaw: a.yaw,
      label: a.label,
      standPoint: a.standPoint
    })),
  exploreInfo: () => explore.getSnapshot(),
  promptInfo: () => ({
    hidden: overlay.promptEl.hidden,
    label: overlay.promptEl.querySelector<HTMLElement>('[data-prompt-label]')?.textContent ?? '',
    key: overlay.promptEl.querySelector<HTMLElement>('[data-prompt-key]')?.textContent ?? ''
  }),
  interact: () => handlePrompt(),
  openDrawer: (id) => drawers.open(id),
  closeDrawer: () => drawers.close(),
  journal: () => journal.loadJournal(),
  journalSummary: () => journal.getSummary(),
  journalMarkdown: () => journal.buildJournalMarkdown(),
  atlasState: () => atlasDrawer.getDebugState(),
  bookReader: {
    openAt: (index) => bookReader.openAt(index),
    openById: (id) => {
      const i = getQuoteIndex(id);
      if (i < 0) return false;
      bookReader.openAt(i);
      return true;
    },
    next: () => bookReader.next(),
    prev: () => bookReader.prev(),
    toggleSave: () => bookReader.toggleSaveQuote(),
    setNote: (text) => bookReader.setNote(text),
    saveNote: () => bookReader.commitNote(true),
    timer: () => bookReader.getTimerState(),
    advanceTimer: (seconds) => bookReader.fastForwardTimer(seconds),
    snapshot: () => ({
      open: bookReader.isOpen(),
      index: bookReader.currentIndex,
      quoteId: bookReader.currentQuote.id,
      collection: bookReader.currentQuote.collection,
      position: getCollectionPosition(bookReader.currentQuote.id).position,
      collectionTotal: getCollectionPosition(bookReader.currentQuote.id).total,
      saved: journal.hasQuote(bookReader.currentQuote.id),
      read: journal.hasReadBook(bookReader.currentQuote.id),
      noteValue: (document.querySelector<HTMLTextAreaElement>('[data-note-input]')?.value ?? '')
    })
  },
  catalog: () => ({
    total: QUOTES.length,
    collections: countByCollection(),
    ids: QUOTES.map((q) => q.id)
  }),
  study: () => journalDrawer.getDebugState(),
  shelf: {
    open: (opts) => shelfPicker.openWith(opts ?? {}),
    close: () => {
      if (drawers.active === 'shelf') drawers.close();
    },
    state: () => shelfPicker.getDebugState()
  },
  presence: (kind) => presenceBar.trigger(kind),
  presenceState: () => ({ bar: presenceBar.getState(), halo: presenceHalo.state }),
  soundState: () => ({ enabled: audio.isEnabled, ctx: audio.contextState }),
  toggleSound: () => handleSound().then(() => audio.isEnabled),
  personalLibrary: {
    listSpaces: () => spaceManager.listSpaces(),
    activeSpace: () => activePersonalEditor?.getSpace() ?? null,
    editorSnapshot: () => activePersonalEditor?.getSnapshot() ?? null,
    characterSnapshot: () => activePersonalScene?.character.getSnapshot() ?? null,
    teleportCharacter: (x: number, z: number, yaw?: number) => activePersonalScene?.character.debugTeleport(x, z, yaw),
    setCameraAngles: (camYaw: number, camPitch?: number, camDist?: number) =>
      activePersonalScene?.character.setCameraAngles(camYaw, camPitch, camDist),
    interactCharacter: () => activePersonalScene?.character.interact() ?? false,
    wallOcclusion: () => activePersonalScene?.getWallOcclusionState() ?? null,
    readerPose: () => activePersonalScene?.reader.getPose() ?? null,
    exit: () => exitPersonalSpace()
  },
  building: {
    enter: (spaceId) => enterSharedBuilding(spaceId),
    exit: () => exitSharedBuilding(),
    state: () => buildingScene?.getState() ?? null,
    snapshot: () => {
      const snap = buildingRegistry.getSnapshot();
      return {
        buildingId: snap.buildingId,
        assignedCount: snap.assignedCount,
        totalRooms: snap.totalRooms,
        overflow: snap.overflow.length,
        rooms: snap.rooms.map((r) => ({
          roomNumber: r.roomNumber,
          slotId: r.slot.id,
          spaceId: r.space.id,
          spaceName: r.space.name,
          visibility: r.visibilityId,
          canEnter: r.canEnter,
          ownerLabel: r.ownerLabel
        })),
        emptySlots: snap.slots.filter((s) => !snap.assignments[s.index]).map((s) => s.roomNumber)
      };
    },
    teleport: (x, z, yaw) => buildingScene?.character.debugTeleport(x, z, yaw),
    setCameraAngles: (camYaw, camPitch, camDist) =>
      buildingScene?.character.setCameraAngles(camYaw, camPitch, camDist),
    interact: () => buildingScene?.character.interact() ?? false,
    toast: (text) => buildingHud?.showToast(text),
    hud: () => buildingHud?.getDebugInfo() ?? null,
    activeRoomSpaceId: () => activePersonalEditor?.getSpace().id ?? null,
    createRoom: (name, visibility = 'PRIVATE') =>
      spaceManager.createSpace({ type: 'room', name, visibility }).space.id,
    deleteSpace: (spaceId) => spaceManager.deleteSpace(spaceId)
  },
  isTouch
};

(window as unknown as { __readingAtlas: DebugApi }).__readingAtlas = api;

async function reveal(): Promise<void> {
  try {
    await document.fonts.ready;
  } catch {
    /* fonts API unavailable — continue */
  }
  // Make sure at least two frames of the full scene are on screen before lifting the veil.
  await peabody.waitFrames(3);
  api.ready = true;
  veil.classList.remove('is-covering');
}

void reveal();
