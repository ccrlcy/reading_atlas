import './style.css';
import { PeabodyScene, type Quality } from './scene/PeabodyScene';
import type { ThemeMode } from './scene/lighting';
import { getReaderAvatar, setReaderAvatar, type ReaderAvatar, type ReaderCharacter, type ReaderPoseState } from './scene/reader';
import { Overlay } from './ui/overlay';
import { DrawerManager } from './ui/drawerManager';
import { BookReader, type TimerSnapshot } from './ui/bookReader';
import { JournalDrawer } from './ui/journalDrawer';
import { CreatorStudioDrawer } from './ui/creatorStudio';
import { ExhibitionReaderDrawer } from './ui/exhibitionReader';
import { ExhibitionManagerDrawer } from './ui/exhibitionManager';
import * as exhibitionStore from './exhibition/exhibitionStore';
import type { ExhibitionDisplayItem } from './exhibition/types';
import { ShelfPicker, type ShelfOpenOptions } from './ui/shelfPicker';
import { AtlasDrawer } from './ui/atlasDrawer';
import { VirtualJoystick } from './ui/joystick';
import { PresenceBar } from './ui/presenceBar';
import { LibraryAudio } from './game/audio';
import { ExploreController, type ExploreSnapshot } from './game/movement';
import { OpeningCinematic } from './game/openingCinematic';
import './game/openingCinematic.css';
import { buildPeabodyAnchors } from './game/anchors';
import { LocalPresenceBus, PresenceHalo, type GreetingKind } from './game/social';
import { QUOTES, countByCollection, getCollectionPosition, getQuoteById, getQuoteIndex } from './game/quotes';
import * as journal from './game/journal';
import * as creationStore from './creator/creationStore';
import { QuestHud } from './ui/questHud';
import { DiscoveryCard } from './ui/discoveryCard';
import { ExplorationMap } from './ui/explorationMap';
import { detectZoneAt } from './exploration/catalog';
import {
  checkDestinationArrival,
  getExplorationSummary,
  loadExploration,
  pullExplorationFromCloud,
  recordActualReading,
  recordDiscovery,
  recordSeatedAtReadingChair,
  recordShelfBrowse,
  recordZoneVisit,
  setMapDestination,
  subscribeExploration
} from './exploration/explorationStore';
import { SPACE_THEMES, type LibrarySpace, type SpaceVisibility } from './library/LibrarySpace';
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
import { SharedRoomBanner } from './ui/sharedRoomBanner';
import {
  checkCloudHealth,
  fetchSharedSpace,
  pullCreationsFromCloud,
  pullExhibitionsFromCloud,
  pullJournalFromCloud,
  pullSpacesFromCloud,
  pushCreationToCloud,
  pushExhibitionToCloud,
  subscribeCloudStatus,
  syncJournalToCloud,
  syncSpacesToCloud,
  type CloudHealth,
  type SharedRoom
} from './sync/cloudSync';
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
let studioDrawer!: CreatorStudioDrawer;
let exhibitionReader!: ExhibitionReaderDrawer;
let exhibitionManager!: ExhibitionManagerDrawer;
let shelfPicker!: ShelfPicker;
let atlasDrawer!: AtlasDrawer;
let presenceBar!: PresenceBar;
let presenceHalo!: PresenceHalo;
let joystick!: VirtualJoystick;
let discoveryCard!: DiscoveryCard;
let explorationMap!: ExplorationMap;
let questHud!: QuestHud;
let readerDwellSec = 0;
let lastZoneId: string | null = null;
let lastOrbitPreset = 'entrance';
let openingCinematic: OpeningCinematic | null = null;

const audio = new LibraryAudio();
const presenceBus = new LocalPresenceBus();

function frameUpdate(dt: number): void {
  openingCinematic?.update(dt);
  if (explore) explore.update(dt);
  if (presenceHalo && peabody) {
    const pos = peabody.reader.group.position;
    presenceHalo.update(dt, pos.x, pos.z, peabody.reader.getHeadY());
  }
  if (explore?.active && peabody) {
    const pos = peabody.reader.group.position;
    const zone = detectZoneAt(pos.x, pos.z);
    if (zone && zone.id !== lastZoneId) {
      lastZoneId = zone.id;
      recordZoneVisit(zone.id, zone.labelKo);
    }
    checkDestinationArrival(pos.x, pos.z);
  }
  if (bookReader?.isOpen() && !openingCinematic?.isPlaying) {
    readerDwellSec += dt;
    if (readerDwellSec >= 6) {
      recordActualReading('6초 이상 차분히 독서');
    }
  } else {
    readerDwellSec = 0;
  }
}

peabody = new PeabodyScene(canvas, initialQuality, {
  onUpdate: (dt) => frameUpdate(dt)
});

overlay = new Overlay(uiRoot, {
  onPreset: (id) => applyPreset(id, false),
  onTheme: (mode) => applyTheme(mode, false),
  onQuality: (q) => applyQuality(q),
  onAvatar: (avatar) => applyAvatar(avatar),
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
  onOpenPassage: (index) => bookReader.openAt(index),
  onDevelopQuote: (quoteId) => {
    const quote = getQuoteById(quoteId);
    if (!quote) return;
    studioDrawer.openFromQuote(quote);
    drawers.open('studio');
  }
});

studioDrawer = new CreatorStudioDrawer(uiRoot, drawers, {
  onMutate: () => scheduleCloudSync(600)
});

exhibitionReader = new ExhibitionReaderDrawer(uiRoot, drawers);

function openExhibitionManager(space: LibrarySpace): void {
  exhibitionManager.openForSpace(space);
  drawers.open('exhibitions');
}

/** Live-joined exhibition display items for the room currently on screen. */
function exhibitionItemsForActiveScene(): ExhibitionDisplayItem[] {
  if (activeSharedRoom) return activeSharedRoom.exhibitions;
  const spaceId = activePersonalEditor?.getSpace().id ?? null;
  if (!spaceId) return [];
  return exhibitionStore.resolveSpaceExhibitions(spaceId, { visitorOnly: exhibitionManager.isVisitorView() });
}

function refreshActiveExhibitions(): void {
  if (!activePersonalScene) return;
  activePersonalScene.setExhibitions(exhibitionItemsForActiveScene());
}

function openLocalExhibit(exhibitionId: string): void {
  const item = exhibitionStore.resolveExhibitionItem(exhibitionId);
  if (!item) return;
  exhibitionReader.setItem(item, { spaceName: activePersonalEditor?.getSpace().name ?? '' });
  drawers.open('exhibition-reader');
}

function openSharedExhibit(room: SharedRoom, exhibitionId: string): void {
  const item = room.exhibitions.find((it) => it.exhibition.id === exhibitionId);
  if (!item) return;
  exhibitionReader.setItem(item, { spaceName: room.title });
  drawers.open('exhibition-reader');
}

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
let activePersonalHud: LibraryEditorUI | SharedRoomBanner | null = null;
let sharedVisitBanner: SharedRoomBanner | null = null;
let sharedErrorBanner: SharedRoomBanner | null = null;
let activeSharedRoom: SharedRoom | null = null;
let personalReturnSlotIndex: number | null = null;
let personalReturnSpaceId: string | null = null;
let buildingScene: SharedBuildingScene | null = null;
let buildingHud: BuildingHud | null = null;

/** The reader currently on screen (personal room / shared building / Peabody atrium). */
function activeReader(): ReaderCharacter | null {
  if (activePersonalScene) return activePersonalScene.reader;
  if (buildingScene && document.body.classList.contains('in-shared-building')) return buildingScene.reader;
  return peabody?.reader ?? null;
}

exhibitionManager = new ExhibitionManagerDrawer(uiRoot, drawers, spaceManager, {
  onVisitorViewChange: () => refreshActiveExhibitions(),
  onPreview: (item, spaceName) => {
    exhibitionReader.setItem(item, { spaceName });
    drawers.open('exhibition-reader');
  },
  onOpenStudio: () => drawers.open('studio')
});

function teardownPersonalSpace(): void {
  activePersonalHud?.dispose();
  activePersonalScene?.dispose();
  sharedVisitBanner?.dispose();
  activePersonalHud = null;
  activePersonalScene = null;
  activePersonalEditor = null;
  sharedVisitBanner = null;
  activeSharedRoom = null;
  document.body.classList.remove('in-personal-library', 'in-shared-visit');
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
  dismissSharedErrorBanner();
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
  dismissSharedErrorBanner();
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
    spawn: getRoomEntryView(space.type, getRoomBounds(space.type)),
    onExhibitOpen: (exhibitionId) => openLocalExhibit(exhibitionId)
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
  sceneHost.setExhibitions(
    exhibitionStore.resolveSpaceExhibitions(space.id, { visitorOnly: exhibitionManager.isVisitorView() })
  );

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
    onOpenReader: () => bookReader.openAt(pickPassage()),
    onManageExhibitions: (activeSpace) => openExhibitionManager(activeSpace)
  });
  if (pendingState) hud.setCharacterState(pendingState);
  hud.setPrompt(editMode ? null : pendingPrompt);

  activePersonalEditor = editor;
  activePersonalScene = sceneHost;
  activePersonalHud = hud;

  document.body.classList.add('in-personal-library');
  joystick.setVisible(false);

  peabody.setExternalScene({
    scene: sceneHost.scene,
    camera: sceneHost.camera,
    onUpdate: (dt) => sceneHost.update(dt),
    onResize: (w, h) => sceneHost.resize(w, h)
  });
}

/* ---------------- shared room links (/?room=<slug>) · PR #12 ---------------- */

function getRoomParam(): string | null {
  try {
    const params = new URLSearchParams(window.location.search);
    // The app's own share links use ?room=<slug>; accept ?share=<slug> as an alias too.
    const slug = params.get('room') ?? params.get('share');
    return slug && slug.trim() ? slug.trim() : null;
  } catch {
    return null;
  }
}

function clearRoomParamFromUrl(): void {
  try {
    const url = new URL(window.location.href);
    if (!url.searchParams.has('room') && !url.searchParams.has('share')) return;
    url.searchParams.delete('room');
    url.searchParams.delete('share');
    const query = url.searchParams.toString();
    window.history.replaceState(null, '', `${url.pathname}${query ? `?${query}` : ''}${url.hash}`);
  } catch {
    /* history unavailable — ignore */
  }
}

function dismissSharedErrorBanner(): void {
  sharedErrorBanner?.dispose();
  sharedErrorBanner = null;
}

function exitSharedVisitToPeabody(): void {
  clearRoomParamFromUrl();
  exitPersonalSpace();
}

/**
 * Enters someone else's shared room in read-only visit mode: a synthetic space +
 * the shared layout are handed to the normal 3D PersonalLibraryScene, but the editing
 * HUD is replaced by the read-only SharedRoomBanner (no edit/theme/visibility controls).
 */
function enterSharedVisitRoom(room: SharedRoom): void {
  dismissSharedErrorBanner();
  if (explore.active) exitWalk(false);
  drawers.close();
  teardownPersonalSpace();
  buildingScene?.cancelTransition();
  buildingScene?.character.setEnabled(false);
  document.body.classList.remove('in-shared-building');

  const visitSpace: LibrarySpace = { ...room.space };
  const editor = new FurnitureEditor(spaceManager, visitSpace, room.layout);
  let banner!: SharedRoomBanner;
  let bannerReady = false;
  let pendingPrompt: CharacterPromptInfo | null = null;
  const sceneHost = new PersonalLibraryScene(
    canvas,
    visitSpace,
    editor,
    {
      onPromptChange: (prompt) => {
        if (bannerReady) banner.setPrompt(prompt);
        else pendingPrompt = prompt;
      },
      onInteractFurniture: (target, state) => {
        if (state === 'INTERACTING' && target.furnitureType === 'bookshelf') {
          shelfPicker.openWith({ collection: 'all', status: 'recommend' });
        } else if (state === 'WRITING' || state === 'READING') {
          banner?.showToast('공유된 서재를 둘러보는 중입니다. 읽기 전용 모드입니다.');
        }
      }
    },
    {
      exitDoor: null,
      spawn: getRoomEntryView(visitSpace.type, getRoomBounds(visitSpace.type)),
      onExhibitOpen: (exhibitionId) => openSharedExhibit(room, exhibitionId)
    }
  );
  sceneHost.setEditMode(false);
  /* Only the `visibility = 'public'` exhibits attached to the share link are shown. */
  sceneHost.setExhibitions(room.exhibitions);

  const theme = SPACE_THEMES[room.space.themeId];
  banner = new SharedRoomBanner(uiRoot, {
    mode: 'visit',
    title: room.title,
    themeLabel: theme?.name ?? '',
    isTouch,
    onClone: () => cloneSharedRoomToLibrary(room),
    onExit: () => exitSharedVisitToPeabody(),
    onInteract: () => sceneHost.character.interact(),
    onJoystickChange: (x, y) => sceneHost.character.setJoystick(x, y)
  });
  bannerReady = true;
  banner.setPrompt(pendingPrompt);

  activePersonalEditor = editor;
  activePersonalScene = sceneHost;
  activePersonalHud = banner;
  sharedVisitBanner = banner;
  activeSharedRoom = room;

  document.body.classList.add('in-personal-library', 'in-shared-visit');
  joystick.setVisible(false);

  peabody.setExternalScene({
    scene: sceneHost.scene,
    camera: sceneHost.camera,
    onUpdate: (dt) => sceneHost.update(dt),
    onResize: (w, h) => sceneHost.resize(w, h)
  });
}

function cloneSharedRoomToLibrary(room: SharedRoom): void {
  const baseName = room.title.slice(0, 38) || '공유된 서재';
  const existingNames = new Set(spaceManager.listSpaces().map((s) => s.name));
  let name = `${baseName} (복제)`;
  let n = 2;
  while (existingNames.has(name) && n < 100) {
    name = `${baseName} (복제 ${n})`;
    n++;
  }
  const { space: created } = spaceManager.createSpace({
    type: room.spaceType,
    name,
    description: room.space.description,
    themeId: room.space.themeId,
    visibility: 'PRIVATE'
  });
  const placements = room.layout.placements.map((p) => ({
    ...p,
    id: `${created.id}_${p.id}`,
    spaceId: created.id
  }));
  spaceManager.saveLayout(created.id, placements);
  const cloned = spaceManager.getSpace(created.id) ?? created;
  clearRoomParamFromUrl();
  enterPersonalSpace(cloned, false);
  activePersonalHud?.showToast('공유된 서재를 내 서재로 복제했습니다.');
}

function showSharedRoomError(reason: string): void {
  let message = '공유 서재를 불러오지 못했습니다.';
  if (reason === 'not_found') message = '삭제되었거나 존재하지 않는 공유 서재입니다.';
  else if (reason === 'invalid_slug') message = '공유 링크 주소가 올바르지 않습니다.';
  else if (reason === 'db_unconfigured') message = '아직 클라우드 공유가 활성화되지 않았습니다.';
  else if (reason === 'offline' || reason === 'network_error') message = '네트워크에 연결되어 있지 않아 공유 서재를 불러오지 못했습니다.';
  dismissSharedErrorBanner();
  sharedErrorBanner = new SharedRoomBanner(uiRoot, {
    mode: 'error',
    message,
    onExit: () => {
      clearRoomParamFromUrl();
      dismissSharedErrorBanner();
    }
  });
}

async function maybeEnterSharedRoomFromUrl(): Promise<void> {
  const slug = getRoomParam();
  if (!slug) return;
  const res = await fetchSharedSpace(slug);
  if (res.ok && res.room) {
    enterSharedVisitRoom(res.room);
    return;
  }
  showSharedRoomError(res.reason ?? 'not_found');
}

/* ---------------- anonymous cloud sync (D1) · PR #12 ---------------- */

let cloudReady = false;
let cloudSyncTimer: number | null = null;
let cloudSyncRunning = false;
let cloudSyncQueued = false;

function collectSpaceBundles(): Array<{ space: LibrarySpace; layout: ReturnType<LibrarySpaceManager['getLayout']> }> {
  return spaceManager.listSpaces().map((space) => ({ space, layout: spaceManager.getLayout(space.id) }));
}

async function runCloudSync(): Promise<void> {
  if (!cloudReady) return;
  if (cloudSyncRunning) {
    cloudSyncQueued = true;
    return;
  }
  cloudSyncRunning = true;
  try {
    await syncSpacesToCloud(collectSpaceBundles());
    await syncJournalToCloud(journal.loadJournal());
    await syncCreationsToCloud();
    await syncExhibitionsToCloud();
  } finally {
    cloudSyncRunning = false;
    if (cloudSyncQueued) {
      cloudSyncQueued = false;
      scheduleCloudSync(600);
    }
  }
}

function scheduleCloudSync(delay = 1200): void {
  if (!cloudReady) return;
  if (cloudSyncTimer !== null) window.clearTimeout(cloudSyncTimer);
  cloudSyncTimer = window.setTimeout(() => {
    cloudSyncTimer = null;
    void runCloudSync();
  }, delay);
}

/** Pushes every exhibition placement with unpushed local changes (POST → PUT fallback). */
async function syncExhibitionsToCloud(): Promise<void> {
  const list = exhibitionStore.loadExhibitions();
  for (const ex of list) {
    if (ex.cloudSyncedAt) continue;
    const res = await pushExhibitionToCloud(ex, false);
    if (res.ok) exhibitionStore.markExhibitionSynced(ex.id);
  }
}

/** Pushes every creation with unpushed local changes (POST first time, PUT afterwards). */
async function syncCreationsToCloud(): Promise<void> {
  const creations = creationStore.loadCreations();
  for (const creation of creations) {
    if (creation.cloudSyncedAt && creation.cloudVersion >= creation.currentVersion) continue;
    const res = await pushCreationToCloud(creation, creation.cloudVersion > 0);
    if (res.ok) {
      creationStore.markCreationSynced(creation.id, res.currentVersion ?? creation.currentVersion);
    }
  }
}

function applyCloudReady(health: CloudHealth): void {
  const ready = health.ok && health.db === 'd1';
  const wasReady = cloudReady;
  cloudReady = ready;
  if (ready && !wasReady) scheduleCloudSync(400);
}

/** Startup cloud bootstrap: check `/api/health`, restore cloud-only data, then push local. */
async function initCloudSync(): Promise<void> {
  const health = await checkCloudHealth(true);
  applyCloudReady(health);
  if (!cloudReady) return;

  const pulled = await pullSpacesFromCloud();
  if (pulled.ok && pulled.spaces.length > 0) {
    for (const bundle of pulled.spaces) {
      const cloudSpace = bundle.space;
      const local = spaceManager.getSpace(cloudSpace.id);
      if (local && local.updatedAt >= cloudSpace.updatedAt) continue;
      spaceManager.upsertBundle({ ...cloudSpace, ownerId: spaceManager.getOwnerId() }, bundle.layout);
    }
  }

  const localJournal = journal.loadJournal();
  const localIsEmpty =
    Object.keys(localJournal.quotes).length === 0 &&
    localJournal.contemplationSeconds === 0 &&
    localJournal.atlas.visited.length === 0 &&
    localJournal.atlas.saved.length === 0 &&
    (localJournal.readBookIds ?? []).length === 0;
  if (localIsEmpty) {
    const pulledJournal = await pullJournalFromCloud();
    if (pulledJournal.ok && pulledJournal.journal) {
      journal.importJournal(pulledJournal.journal);
    }
  }

  const pulledCreations = await pullCreationsFromCloud();
  if (pulledCreations.ok && pulledCreations.creations.length > 0) {
    creationStore.mergeCloudCreations(pulledCreations.creations);
  }
  const pulledExhibitions = await pullExhibitionsFromCloud();
  if (pulledExhibitions.ok && pulledExhibitions.exhibitions.length > 0) {
    exhibitionStore.mergeCloudExhibitions(pulledExhibitions.exhibitions);
  }
  await runCloudSync();
}

const libraryDrawer = new LibraryManagerDrawer(uiRoot, drawers, spaceManager, {
  onEnterSpace: (space, editMode) => enterPersonalSpace(space, editMode),
  onManageExhibitions: (space) => openExhibitionManager(space)
});

spaceManager.subscribe(() => scheduleCloudSync());
journal.subscribeJournal(() => scheduleCloudSync());
creationStore.subscribeCreations(() => {
  /* Live join: creation edits/deletes flow straight into any open 3D exhibition. */
  refreshActiveExhibitions();
  if (creationStore.hasUnsyncedCreations()) scheduleCloudSync(600);
});
exhibitionStore.subscribeExhibitions(() => {
  refreshActiveExhibitions();
  if (exhibitionStore.hasUnsyncedExhibitions()) scheduleCloudSync(600);
});
subscribeCloudStatus((health) => applyCloudReady(health));

drawers.register({
  id: 'dossier',
  open: () => overlay.setDossierOpen(true),
  close: () => overlay.setDossierOpen(false),
  isOpen: () => overlay.isDossierOpen()
});
drawers.register(bookReader);
drawers.register(journalDrawer);
drawers.register(studioDrawer);
drawers.register(exhibitionReader);
drawers.register(exhibitionManager);
drawers.register(shelfPicker);
drawers.register(atlasDrawer);
drawers.register(libraryDrawer);

discoveryCard = new DiscoveryCard(uiRoot, drawers, {
  onOpenStudy: () => drawers.open('study'),
  onOpenQuote: (quoteId) => {
    const idx = getQuoteIndex(quoteId);
    if (idx >= 0) bookReader.openAt(idx);
  }
});
explorationMap = new ExplorationMap(uiRoot, drawers, () => {
  const pos = peabody.reader.group.position;
  return { x: pos.x, z: pos.z, yaw: peabody.reader.group.rotation.y };
});
drawers.register(discoveryCard);
drawers.register(explorationMap);

questHud = new QuestHud(uiRoot, {
  onOpenMap: () => drawers.toggle('map'),
  onOpenStudy: () => drawers.open('study')
});

subscribeExploration((state) => {
  peabody.discoveries.syncDiscovered(Object.keys(state.discoveries));
});
void pullExplorationFromCloud();
void questHud;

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
  // The non-verbal greeting chips also drive the reader's procedural rig.
  if (on && (kind === 'wave' || kind === 'nod')) activeReader()?.triggerGesture(kind);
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

openingCinematic = new OpeningCinematic(peabody, {
  onStart: () => {
    if (explore.active) exitWalk(false);
    drawers.close();
    handleHideUi(false);
  },
  onCut: (index) => {
    // Show the actual in-game reading and study drawers during their storyboard beats.
    if (index === 11) bookReader.openPreviewAt(0);
    if (index === 14) {
      drawers.close();
      drawers.open('study');
    }
    if (index === 15) drawers.close();
  },
  onFinish: () => {
    if (drawers.isOpen()) drawers.close();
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

/** Shared M/F reader switch — persisted in localStorage and followed by every scene's ReaderCharacter. */
const applyAvatar = (avatar: ReaderAvatar): void => {
  const next = setReaderAvatar(avatar);
  overlay.setAvatar(next);
  void peabody.reader.setAvatar(next).then((ok) => {
    if (!ok) console.warn('[reader] avatar switch failed:', peabody.reader.getMetrics().error);
  });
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
      recordSeatedAtReadingChair();
      bookReader.openAt(bookReader.currentIndex);
      break;
    case 'reading_spot':
      explore.faceAnchor(anchor);
      bookReader.openAt(bookReader.currentIndex);
      break;
    case 'bookshelf':
      // Bookshelf interaction opens the Shelf Collection / Book Picker overlay.
      explore.faceAnchor(anchor);
      recordShelfBrowse();
      shelfPicker.openWith({ collection: 'all', status: 'recommend' });
      break;
    case 'discovery':
      explore.faceAnchor(anchor);
      discoveryCard.openDiscovery(anchor.id);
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
overlay.setAvatar(getReaderAvatar());
overlay.setSound(false);

peabody.start();

void maybeEnterSharedRoomFromUrl();
void initCloudSync();

interface DebugApi {
  ready: boolean;
  openingCinematic: {
    play: () => boolean;
    skip: () => void;
    seek: (seconds: number) => void;
    state: () => { playing: boolean; cut: number; elapsed: number; totalDuration: number; cuts: number };
  };
  setPreset: (id: string, instant?: boolean) => void;
  setTheme: (mode: ThemeMode, instant?: boolean) => void;
  setQuality: (q: Quality) => void;
  setAvatar: (avatar: ReaderAvatar) => Promise<{
    avatar: ReaderAvatar;
    loaded: boolean;
    bones: number;
    skinJoints: number;
    heightM: number;
    triangles: number;
  }>;
  setCamera: (pos: [number, number, number], target: [number, number, number], fov?: number) => void;
  /** QA pose helper — forces idle · walk · sit · read, fires wave / nod, or releases (`null`). */
  setPose: (state: ReaderPoseState | null, phase?: number) => { state: ReaderPoseState; procedural: number; gesture: string | null };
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
  studio: {
    state: () => ReturnType<CreatorStudioDrawer['getDebugState']>;
    open: () => void;
    openFromQuote: (quoteId: string) => boolean;
  };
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
    readerInfo: () => ReturnType<PersonalLibraryScene['reader']['getMetrics']> | null;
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
    readerInfo: () => ReturnType<SharedBuildingScene['reader']['getMetrics']> | null;
    activeRoomSpaceId: () => string | null;
    createRoom: (name: string, visibility?: SpaceVisibility) => string;
    deleteSpace: (spaceId: string) => boolean;
  };
  cloud: {
    status: () => Promise<CloudHealth>;
    refresh: () => Promise<CloudHealth>;
    syncNow: () => Promise<void>;
  };
  sharedRoom: {
    active: () => boolean;
    mode: () => 'visit' | 'error' | null;
    title: () => string;
    exit: () => void;
    clone: () => void;
  };
  exhibitions: {
    state: () => ReturnType<ExhibitionManagerDrawer['getDebugState']>;
    reader: () => ReturnType<ExhibitionReaderDrawer['getDebugState']>;
    scene: () => ReturnType<PersonalLibraryScene['getExhibitionState']> | null;
    openManager: (spaceId: string) => boolean;
    openForActiveSpace: () => boolean;
    preview: (exhibitionId: string) => boolean;
    closeReader: () => void;
  };
  isTouch: boolean;
  exploration: {
    state: () => ReturnType<typeof loadExploration>;
    summary: () => ReturnType<typeof getExplorationSummary>;
    discover: (id: string) => ReturnType<typeof recordDiscovery>;
    openDiscovery: (id: string) => boolean;
    setDestination: (dest: { id: string; label: string; labelKo: string; x: number; z: number } | null) => void;
    openMap: () => void;
    closeDrawer: () => void;
  };
}

const api: DebugApi = {
  ready: false,
  openingCinematic: {
    play: () => openingCinematic?.play() ?? false,
    skip: () => openingCinematic?.skip(),
    seek: (seconds) => openingCinematic?.seek(seconds),
    state: () => ({
      playing: openingCinematic?.isPlaying ?? false,
      cut: openingCinematic?.currentCut ?? 0,
      elapsed: Number((openingCinematic?.currentTime ?? 0).toFixed(2)),
      totalDuration: openingCinematic?.totalDuration ?? 0,
      cuts: openingCinematic?.cutCount ?? 0
    })
  },
  setPreset: (id, instant = true) => applyPreset(id, instant),
  setTheme: (mode, instant = true) => applyTheme(mode, instant),
  setQuality: (q) => applyQuality(q),
  setAvatar: async (avatar) => {
    const next = setReaderAvatar(avatar);
    overlay.setAvatar(next);
    await peabody.reader.setAvatar(next);
    const m = peabody.reader.getMetrics();
    return {
      avatar: m.avatar,
      loaded: m.loaded,
      bones: m.bones,
      skinJoints: m.skinJoints,
      heightM: m.heightM,
      triangles: m.triangles
    };
  },
  setCamera: (pos, target, fov) => {
    peabody.camera.position.set(...pos);
    peabody.cameraRig.controls.target.set(...target);
    if (fov !== undefined) {
      peabody.camera.fov = fov;
      peabody.camera.updateProjectionMatrix();
    }
    peabody.cameraRig.controls.update();
  },
  setPose: (state, phase) => {
    const reader = activeReader();
    if (reader) reader.setPose(state, phase);
    const pose = reader?.getPose();
    return { state: pose?.state ?? 'idle', procedural: pose?.procedural ?? 0, gesture: pose?.gesture ?? null };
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
    },
    pose: peabody.reader.getPose(),
    rig: peabody.reader.getRigInfo()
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
  studio: {
    state: () => studioDrawer.getDebugState(),
    open: () => drawers.open('studio'),
    openFromQuote: (quoteId) => {
      const quote = getQuoteById(quoteId);
      if (!quote) return false;
      studioDrawer.openFromQuote(quote);
      drawers.open('studio');
      return true;
    }
  },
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
  cloud: {
    status: () => checkCloudHealth(),
    refresh: () => checkCloudHealth(true),
    syncNow: () => runCloudSync()
  },
  sharedRoom: {
    active: () => sharedVisitBanner !== null || sharedErrorBanner !== null,
    mode: () => sharedVisitBanner?.mode ?? sharedErrorBanner?.mode ?? null,
    title: () => document.querySelector<HTMLElement>('[data-shared-title]')?.textContent ?? '',
    exit: () => exitSharedVisitToPeabody(),
    clone: () => {
      if (activeSharedRoom) cloneSharedRoomToLibrary(activeSharedRoom);
    }
  },
  exhibitions: {
    state: () => exhibitionManager.getDebugState(),
    reader: () => exhibitionReader.getDebugState(),
    scene: () => activePersonalScene?.getExhibitionState() ?? null,
    openManager: (spaceId) => {
      const space = spaceManager.getSpace(spaceId);
      if (!space) return false;
      openExhibitionManager(space);
      return true;
    },
    openForActiveSpace: () => {
      const space = activePersonalEditor?.getSpace();
      if (!space) return false;
      openExhibitionManager(space);
      return true;
    },
    preview: (exhibitionId) => {
      const item = exhibitionStore.resolveExhibitionItem(exhibitionId);
      if (!item) return false;
      if (activeSharedRoom) {
        const shared = activeSharedRoom.exhibitions.find((it) => it.exhibition.id === exhibitionId);
        if (shared) exhibitionReader.setItem(shared, { spaceName: activeSharedRoom.title });
        else exhibitionReader.setItem(item, {});
      } else {
        exhibitionReader.setItem(item, { spaceName: activePersonalEditor?.getSpace().name ?? '' });
      }
      drawers.open('exhibition-reader');
      return true;
    },
    closeReader: () => {
      if (drawers.active === 'exhibition-reader') drawers.close();
    }
  },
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
    readerInfo: () => activePersonalScene?.reader.getMetrics() ?? null,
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
    readerInfo: () => buildingScene?.reader.getMetrics() ?? null,
    activeRoomSpaceId: () => activePersonalEditor?.getSpace().id ?? null,
    createRoom: (name, visibility = 'PRIVATE') =>
      spaceManager.createSpace({ type: 'room', name, visibility }).space.id,
    deleteSpace: (spaceId) => spaceManager.deleteSpace(spaceId)
  },
  isTouch,
  exploration: {
    state: () => loadExploration(),
    summary: () => getExplorationSummary(),
    discover: (id) => recordDiscovery(id),
    openDiscovery: (id) => discoveryCard.openDiscovery(id),
    setDestination: (dest) => setMapDestination(dest),
    openMap: () => drawers.open('map'),
    closeDrawer: () => drawers.close()
  }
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
  // Shared-room deep links go directly to the requested room.
  if (!getRoomParam()) openingCinematic?.playIfFirstVisit();
}

void reveal();