import './style.css';
import { PeabodyScene, type Quality } from './scene/PeabodyScene';
import type { ThemeMode } from './scene/lighting';
import { Overlay } from './ui/overlay';

const canvas = document.getElementById('scene') as HTMLCanvasElement;
const uiRoot = document.getElementById('ui-root') as HTMLElement;
const veil = document.getElementById('veil') as HTMLElement;

function pickInitialQuality(): Quality {
  const coarse = window.matchMedia('(pointer: coarse)').matches;
  const small = window.innerWidth < 900;
  return coarse || small ? 'standard' : 'high';
}

veil.classList.add('is-covering');

const initialQuality = pickInitialQuality();
let overlay: Overlay;

const peabody = new PeabodyScene(canvas, initialQuality);

const applyTheme = (mode: ThemeMode, instant: boolean): void => {
  peabody.setTheme(mode, instant);
  document.body.dataset.theme = mode;
  overlay.setTheme(mode);
  const meta = document.querySelector('meta[name="theme-color"]');
  if (meta) meta.setAttribute('content', mode === 'day' ? '#F5F3EE' : '#1A191B');
};

const applyPreset = (id: string, instant: boolean): void => {
  peabody.setPreset(id, instant);
  overlay.setPreset(id);
};

const applyQuality = (q: Quality): void => {
  peabody.setQuality(q);
  overlay.setQuality(q);
};

overlay = new Overlay(uiRoot, {
  onPreset: (id) => applyPreset(id, false),
  onTheme: (mode) => applyTheme(mode, false),
  onQuality: (q) => applyQuality(q),
  onHide: (hidden) => overlay.setUiHidden(hidden)
});

document.body.dataset.theme = 'day';
overlay.setPreset('entrance');
overlay.setTheme('day');
overlay.setQuality(initialQuality);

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
  stats: () => peabody.getStats(),
  readerInfo: () => peabody.getReaderInfo() as unknown as Record<string, unknown>,
  waitReader: () => peabody.waitReader(),
  waitFrames: (n) => peabody.waitFrames(n),
  setDrawer: (open) => overlay.setDrawerOpen(open),
  hideUi: (hidden) => overlay.setUiHidden(hidden),
  toggle: (name, visible) => {
    const obj = peabody.scene.getObjectByName(name);
    if (!obj) return false;
    obj.visible = visible;
    return true;
  },
  pause: () => peabody.stop(),
  resume: () => peabody.start()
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
