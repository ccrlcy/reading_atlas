import './style.css';
import { PeabodyScene, type Quality } from './scene/PeabodyScene';
import type { ThemeMode } from './scene/lighting';
import { Overlay } from './ui/overlay';
import { DrawerManager } from './ui/drawerManager';
import { BookReader, type TimerSnapshot } from './ui/bookReader';
import { JournalDrawer } from './ui/journalDrawer';
import { AtlasDrawer } from './ui/atlasDrawer';
import { VirtualJoystick } from './ui/joystick';
import { PresenceBar } from './ui/presenceBar';
import { LibraryAudio } from './game/audio';
import { ExploreController, type ExploreSnapshot } from './game/movement';
import { buildPeabodyAnchors } from './game/anchors';
import { LocalPresenceBus, PresenceHalo, type GreetingKind } from './game/social';
import { QUOTES } from './game/quotes';
import * as journal from './game/journal';
import type { LibrarySpace } from './library/LibrarySpace';
import { LibrarySpaceManager } from './library/LibrarySpaceManager';
import { FurnitureEditor } from './library/FurnitureEditor';
import { canViewSpace } from './library/SpacePermissions';
import { PersonalLibraryScene } from './scene/PersonalLibraryScene';
import { LibraryManagerDrawer } from './ui/libraryManager';
import { LibraryEditorUI } from './ui/libraryEditor';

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
  onSound: () => void handleSound(),
  onPrompt: () => handlePrompt()
});
overlay.setTouch(isTouch);

drawers = new DrawerManager(overlay.scrimEl);

/* ---------------- drawers ---------------- */

bookReader = new BookReader(uiRoot, drawers, audio, {
  onOpenChange: (open) => {
    explore?.setReading(open);
  }
});

journalDrawer = new JournalDrawer(uiRoot, drawers, {
  onOpenPassage: (index) => bookReader.openAt(index)
});

atlasDrawer = new AtlasDrawer(uiRoot, drawers, {
  onEnterHall: () => applyPreset('entrance', false)
});

const spaceManager = new LibrarySpaceManager();
let activePersonalScene: PersonalLibraryScene | null = null;
let activePersonalEditor: FurnitureEditor | null = null;
let activePersonalUi: LibraryEditorUI | null = null;

function exitPersonalSpace(): void {
  peabody.setExternalScene(null);
  activePersonalUi?.dispose();
  activePersonalScene?.dispose();
  activePersonalUi = null;
  activePersonalScene = null;
  activePersonalEditor = null;
  document.body.classList.remove('in-personal-library');
  syncJoystick();
}

function enterPersonalSpace(space: LibrarySpace, editMode: boolean): void {
  if (!canViewSpace(space, spaceManager.getOwnerId())) return;
  if (explore.active) exitWalk(false);
  drawers.close();
  exitPersonalSpace();

  const editor = new FurnitureEditor(spaceManager, space);
  let hud!: LibraryEditorUI;
  const sceneHost = new PersonalLibraryScene(canvas, space, editor, {
    onStateChange: (state) => hud?.setCharacterState(state),
    onPromptChange: (prompt) => hud?.setPrompt(prompt),
    onInteractFurniture: (target, state) => {
      if (state === 'INTERACTING' && target.furnitureType === 'bookshelf') {
        hud?.showToast('서가의 책들을 살펴봅니다. "고전 읽기"로 바로 열 수 있습니다.');
      } else if (state === 'WRITING' || state === 'READING') {
        hud?.showToast('책상에 자리 잡았습니다. MY STUDY 또는 고전 읽기를 열 수 있습니다.');
      }
    }
  });
  sceneHost.setEditMode(editMode);

  hud = new LibraryEditorUI(uiRoot, spaceManager, editor, editMode, isTouch, {
    onExitToPeabody: () => exitPersonalSpace(),
    onEditModeChange: (editing) => sceneHost.setEditMode(editing),
    onSpaceMetaUpdated: (updated) => sceneHost.setSpaceMetadata(updated),
    onInteractPrompt: () => sceneHost.character.interact(),
    onJoystickChange: (x, y) => sceneHost.character.setJoystick(x, y),
    onOpenStudy: () => drawers.open('study'),
    onOpenReader: () => bookReader.openAt(pickPassage())
  });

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
      explore.faceAnchor(anchor);
      bookReader.openAt(pickPassage());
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
    next: () => void;
    prev: () => void;
    toggleSave: () => boolean;
    setNote: (text: string) => void;
    saveNote: () => void;
    timer: () => TimerSnapshot;
    advanceTimer: (seconds: number) => TimerSnapshot;
    snapshot: () => { open: boolean; index: number; quoteId: string; saved: boolean; noteValue: string };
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
      saved: journal.hasQuote(bookReader.currentQuote.id),
      noteValue: (document.querySelector<HTMLTextAreaElement>('[data-note-input]')?.value ?? '')
    })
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
