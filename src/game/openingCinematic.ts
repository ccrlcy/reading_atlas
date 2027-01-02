import type { PeabodyScene } from '../scene/PeabodyScene';
import type { CameraPose } from '../scene/cameraRig';
import type { ReaderLookCue } from '../scene/reader';

interface OpeningShot {
  duration: number;
  position: [number, number, number];
  target: [number, number, number];
  fov: number;
  /** Optional end pose for a slow drift inside the cut (entry is `position/target/fov`). */
  driftTo?: { position: [number, number, number]; target: [number, number, number]; fov: number };
  /** Subtle procedural head/body cue for the reader (idle look cues, no animation clip required). */
  cue?: ReaderLookCue;
  kicker: string;
  title: string;
  body: string;
}

export interface OpeningCinematicCallbacks {
  onStart?: () => void;
  onCut?: (index: number) => void;
  onFinish?: (skipped: boolean) => void;
}

const SEEN_KEY = 'reading_atlas_opening_seen_v1';
const EASE = (t: number): number => t < 0.5 ? 4 * t * t * t : 1 - Math.pow(-2 * t + 2, 3) / 2;
const TRANSITION_S = 1.05;

/** Twenty live camera shots in the existing Peabody 3D scene (82 seconds total). */
const SHOTS: OpeningShot[] = [
  { duration: 4, position: [0, 6.0, 10.4], target: [0, 8.6, -6.5], fov: 68, kicker: 'PROLOGUE · 01 / 20', title: 'A quiet place, waiting to be found.', body: 'A library is more than a room filled with books.' },
  { duration: 4, position: [0.45, 1.5, 4.5], target: [0, 14.4, -2.6], fov: 76, kicker: 'THE ARCHITECTURE', title: 'Look up.', body: 'Let the light lead you into the heart of the library.' },
  { duration: 4, position: [7.1, 11.62, 6.6], target: [-2.8, 8.8, -3.4], fov: 62, kicker: 'THE GALLERY', title: 'Room to wander. Room to wonder.', body: 'Shelves rise around a space made for unhurried discovery.' },
  { duration: 4, position: [0, 2.55, 11.15], target: [0, 6.8, -7.5], fov: 64, kicker: 'WELCOME', title: 'Welcome to Reading Atlas.', body: 'A world of books, ideas, and quiet moments.' },
  { duration: 4, position: [0.6, 1.9, 6.7], target: [-2.67, 1.2, 2.62], fov: 50, cue: { bodyYaw: 0.26, yaw: 0.3, pitch: -0.03 }, kicker: 'YOUR FIRST VISIT', title: 'You are here.', body: 'Take a moment to settle into the space.' },
  { duration: 4, position: [1.8, 2.2, 6.0], target: [-2.67, 1.15, 2.62], fov: 50, cue: { bodyYaw: 0.08, yaw: 0.06, pitch: -0.26 }, kicker: 'A MOMENT TO LOOK', title: 'Notice what draws your eye.', body: 'There is no rush, and no single right way to explore.' },
  { duration: 4, position: [-2.42, 1.68, 2.3], target: [0.2, 3.2, -6.0], fov: 62, kicker: 'YOUR VIEW', title: 'See the library from your own perspective.', body: 'Move the camera, look around, and find your bearings.' },
  { duration: 4, position: [-1.85, 1.85, 5.0], target: [0, 2.4, -4.0], fov: 58, cue: { bodyYaw: 0.14, yaw: 0.18, pitch: -0.03 }, kicker: 'EXPLORE', title: 'Take your first steps.', body: 'Walk between the shelves and discover the reading spaces.' },
  { duration: 4, position: [-4.55, 1.45, 3.6], target: [-3.62, 0.82, 2.2], fov: 46, kicker: 'THE READING TABLE', title: 'A place to pause.', body: 'Find a quiet seat and give a thought some time.' },
  { duration: 4, position: [7.35, 2.1, 4.6], target: [8.15, 2.35, -3.0], fov: 50, kicker: 'THE SHELVES', title: 'Every shelf holds a possibility.', body: 'Approach a bookshelf to browse the collection.' },
  { duration: 4, position: [-1.6, 2.1, 4.4], target: [-2.67, 1.0, 2.62], fov: 42, cue: { yaw: 0.04, pitch: 0.14 }, kicker: 'DISCOVER', title: 'Choose a book that speaks to you.', body: 'The Book Reader opens with a selection of public-domain texts.' },
  { duration: 5, position: [-1.4, 1.9, 3.8], target: [-2.33, 1.1, 2.26], fov: 38, cue: { yaw: 0.02, pitch: 0.2 }, kicker: 'READ', title: 'Read a passage.', body: 'Take your time with the words. There is no timer to beat.' },
  { duration: 4, position: [-1.3, 1.8, 3.7], target: [-2.34, 1.3, 2.2], fov: 40, cue: { yaw: 0.02, pitch: 0.2 }, kicker: 'REFLECT', title: 'Stay with a line that matters.', body: 'A sentence can become the beginning of a new thought.' },
  { duration: 4, position: [-1.5, 2.0, 4.0], target: [-2.25, 1.1, 2.26], fov: 40, cue: { yaw: 0.02, pitch: 0.2 }, kicker: 'COLLECT', title: 'Keep the words you want to remember.', body: 'Save a passage or leave a note in the Book Reader.' },
  { duration: 4, position: [-1.6, 2.4, 4.3], target: [-2.02, 1.0, 2.2], fov: 50, cue: { yaw: -0.12, pitch: -0.02 }, kicker: 'MY STUDY', title: 'Your reading leaves a trace.', body: 'Saved passages and notes gather in your personal study.' },
  { duration: 4, position: [2.4, 3.3, 9.3], target: [-1.0, 5.6, -5.4], fov: 60, kicker: 'A WORLD THAT REMEMBERS YOU', title: 'Your thoughts have a place here.', body: 'Return to what you read, and see how your ideas grow.' },
  { duration: 4, position: [-6.0, 3.2, 0.5], target: [0, 3.0, -6.0], fov: 60, kicker: 'MAKE IT YOURS', title: 'Create a place of your own.', body: 'Build a personal library and arrange the books and ideas you value.' },
  { duration: 4, position: [-2.06, 1.4, 4.68], target: [-2.67, 1.12, 2.62], fov: 36, driftTo: { position: [-2.768, 1.36, 4.759], target: [-2.687, 1.12, 2.667], fov: 36 }, cue: { bodyYaw: 0.1, yaw: 0.2, pitch: 0.06 }, kicker: 'YOUR JOURNEY', title: 'Read. Reflect. Create.', body: 'Explore at your own pace, alone or alongside other readers.' },
  { duration: 5, position: [-1.95, 1.78, 5.15], target: [0.3, 4.4, -5.0], fov: 60, kicker: 'EVERY JOURNEY', title: 'Every journey begins with a thought.', body: 'Your first chapter starts now.' },
  { duration: 4, position: [0, 2.55, 11.15], target: [0, 6.8, -7.5], fov: 64, kicker: 'READING ATLAS', title: 'Explore freely.', body: 'WASD / arrow keys to move · drag to look · E to interact' }
];

const TOTAL_DURATION = SHOTS.reduce((sum, shot) => sum + shot.duration, 0);

function lerpPose(a: CameraPose, b: CameraPose, k: number): CameraPose {
  return {
    position: a.position.map((v, i) => v + (b.position[i] - v) * k) as CameraPose['position'],
    target: a.target.map((v, i) => v + (b.target[i] - v) * k) as CameraPose['target'],
    fov: a.fov + (b.fov - a.fov) * k
  };
}

function entryPose(shot: OpeningShot): CameraPose {
  return { position: [...shot.position], target: [...shot.target], fov: shot.fov };
}

/** Pose of a shot at a local time within the cut (entry → optional slow drift). */
function poseWithinShot(shot: OpeningShot, localSeconds: number): CameraPose {
  const entry = entryPose(shot);
  if (!shot.driftTo) return entry;
  const end: CameraPose = {
    position: [...shot.driftTo.position],
    target: [...shot.driftTo.target],
    fov: shot.driftTo.fov
  };
  const k = EASE(Math.min(1, Math.max(0, localSeconds / shot.duration)));
  return lerpPose(entry, end, k);
}

function hasSeen(): boolean {
  try { return window.localStorage.getItem(SEEN_KEY) === '1'; }
  catch { return false; }
}

function markSeen(): void {
  try { window.localStorage.setItem(SEEN_KEY, '1'); }
  catch { /* Storage can be disabled; never block the game. */ }
}

function element<K extends keyof HTMLElementTagNameMap>(tag: K, className: string, text = ''): HTMLElementTagNameMap[K] {
  const node = document.createElement(tag);
  node.className = className;
  node.textContent = text;
  return node;
}

export class OpeningCinematic {
  private playing = false;
  private elapsed = 0;
  private activeIndex = -1;
  private shotStart = 0;
  private transitionStart = 0;
  private transitionFrom: CameraPose | null = null;
  private currentPose: CameraPose | null = null;
  private originalCamera: CameraPose | null = null;
  private originalCharacterPosition: [number, number, number] | null = null;
  private originalCharacterYaw = 0;
  private reducedMotion = false;
  private root: HTMLElement | null = null;
  private kicker!: HTMLElement;
  private title!: HTMLElement;
  private body!: HTMLElement;
  private progress!: HTMLElement;
  private skipButton!: HTMLButtonElement;
  private readonly keyHandler = (event: KeyboardEvent): void => {
    if (!this.playing) return;
    event.stopImmediatePropagation();
    if (event.key === 'Escape') {
      event.preventDefault();
      this.skip();
    } else if (event.key === 'Tab') {
      event.preventDefault();
      this.skipButton.focus({ preventScroll: true });
    }
  };

  constructor(private readonly scene: PeabodyScene, private readonly callbacks: OpeningCinematicCallbacks = {}) {}

  get isPlaying(): boolean { return this.playing; }
  get currentCut(): number { return this.activeIndex + 1; }
  get totalDuration(): number { return TOTAL_DURATION; }
  get currentTime(): number { return this.elapsed; }
  get cutCount(): number { return SHOTS.length; }

  playIfFirstVisit(): boolean {
    if (hasSeen()) return false;
    return this.play();
  }

  /** Force a replay, also used by the browser debug API. */
  play(): boolean {
    if (this.playing) return false;
    this.callbacks.onStart?.();
    this.originalCamera = this.scene.cameraRig.beginCinematic();
    const p = this.scene.reader.group.position;
    this.originalCharacterPosition = [p.x, p.y, p.z];
    this.originalCharacterYaw = this.scene.reader.group.rotation.y;
    this.scene.reader.setFacingYaw(this.originalCharacterYaw);
    this.scene.reader.setLookCue(null, true);
    this.elapsed = 0;
    this.activeIndex = -1;
    this.shotStart = 0;
    this.transitionStart = 0;
    this.transitionFrom = null;
    this.currentPose = null;
    this.reducedMotion = window.matchMedia('(prefers-reduced-motion: reduce)').matches;
    this.playing = true;
    this.mount();
    this.activateShot(0);
    window.addEventListener('keydown', this.keyHandler, true);
    document.body.classList.add('is-cinematic');
    return true;
  }

  update(dt: number): void {
    if (!this.playing) return;
    this.elapsed += Math.min(Math.max(dt, 0), 0.05);
    let elapsedAtStart = 0;
    let index = 0;
    while (index < SHOTS.length - 1 && this.elapsed >= elapsedAtStart + SHOTS[index].duration) {
      elapsedAtStart += SHOTS[index].duration;
      index++;
    }
    if (index !== this.activeIndex) this.activateShot(index);

    const shot = SHOTS[this.activeIndex];
    if (!this.reducedMotion && shot) {
      const local = this.elapsed - this.shotStart;
      const shotPose = poseWithinShot(shot, local);
      let pose = shotPose;
      if (this.transitionFrom) {
        const t = Math.min(1, (this.elapsed - this.transitionStart) / TRANSITION_S);
        pose = lerpPose(this.transitionFrom, shotPose, EASE(t));
        if (t >= 1) this.transitionFrom = null;
      }
      this.currentPose = pose;
      this.scene.cameraRig.setCinematicPose(pose);
    }

    if (this.progress) this.progress.style.transform = `scaleX(${Math.min(1, this.elapsed / TOTAL_DURATION)})`;
    if (this.elapsed >= TOTAL_DURATION) this.finish(false);
  }

  /** Tooling/debug: jump the timeline to `seconds` and apply that cut immediately (forward jumps fire skipped cuts' callbacks in order). */
  seek(seconds: number): void {
    if (!this.playing || SHOTS.length === 0) return;
    const target = Math.min(Math.max(seconds, 0), TOTAL_DURATION - 0.01);
    let elapsedAtStart = 0;
    let index = 0;
    while (index < SHOTS.length - 1 && target >= elapsedAtStart + SHOTS[index].duration) {
      elapsedAtStart += SHOTS[index].duration;
      index++;
    }
    if (index > this.activeIndex) {
      for (let skipped = Math.max(0, this.activeIndex + 1); skipped < index; skipped++) this.callbacks.onCut?.(skipped);
    }
    this.elapsed = target;
    this.shotStart = elapsedAtStart;
    if (index !== this.activeIndex) this.activateShot(index);
    this.transitionFrom = null;
    const shot = SHOTS[this.activeIndex];
    if (shot && !this.reducedMotion) {
      const pose = poseWithinShot(shot, target - elapsedAtStart);
      this.currentPose = pose;
      this.scene.cameraRig.setCinematicPose(pose);
    }
    if (this.progress) this.progress.style.transform = `scaleX(${Math.min(1, this.elapsed / TOTAL_DURATION)})`;
  }

  skip(): void { if (this.playing) this.finish(true); }
  dispose(): void { this.skip(); }

  private activateShot(index: number): void {
    this.activeIndex = index;
    this.shotStart = this.elapsed;
    const shot = SHOTS[index];
    if (!shot) return;
    this.scene.reader.setLookCue(this.reducedMotion ? null : (shot.cue ?? null), true);
    if (!this.currentPose) {
      this.currentPose = entryPose(shot);
      this.scene.cameraRig.setCinematicPose(this.currentPose);
      this.transitionFrom = null;
    } else {
      this.transitionFrom = {
        position: [...this.currentPose.position],
        target: [...this.currentPose.target],
        fov: this.currentPose.fov
      };
      this.transitionStart = this.elapsed;
    }
    this.kicker.textContent = shot.kicker;
    this.title.textContent = shot.title;
    this.body.textContent = shot.body;
    this.callbacks.onCut?.(index);
  }

  private mount(): void {
    const root = element('section', 'opening-cinematic');
    root.setAttribute('role', 'dialog');
    root.setAttribute('aria-modal', 'true');
    root.setAttribute('aria-label', 'Reading Atlas opening introduction');
    const skip = element('button', 'opening-cinematic__skip', '건너뛰기 · Skip Intro');
    this.skipButton = skip;
    skip.type = 'button';
    skip.addEventListener('click', () => this.skip());
    const caption = element('div', 'opening-cinematic__caption');
    this.kicker = element('p', 'opening-cinematic__kicker');
    this.title = element('h2', 'opening-cinematic__title');
    this.body = element('p', 'opening-cinematic__body');
    caption.append(this.kicker, this.title, this.body);
    const track = element('div', 'opening-cinematic__progress-track');
    this.progress = element('div', 'opening-cinematic__progress');
    track.append(this.progress);
    root.append(skip, caption, track);
    document.body.appendChild(root);
    this.root = root;
    skip.focus({ preventScroll: true });
  }

  private finish(skipped: boolean): void {
    if (!this.playing) return;
    this.playing = false;
    window.removeEventListener('keydown', this.keyHandler, true);
    document.body.classList.remove('is-cinematic');
    if (this.originalCharacterPosition) this.scene.reader.group.position.set(...this.originalCharacterPosition);
    this.scene.reader.setLookCue(null, true);
    this.scene.reader.setLocomotion({ moving: false, speed: 0, stridePhase: 0 });
    this.scene.reader.setSeated(false);
    this.scene.reader.setReading(false);
    this.scene.reader.setFacingYaw(this.originalCharacterYaw);
    this.scene.reader.releaseFacing();
    this.scene.cameraRig.endCinematic(this.originalCamera ?? undefined);
    this.root?.remove();
    this.root = null;
    markSeen();
    this.callbacks.onFinish?.(skipped);
  }
}
