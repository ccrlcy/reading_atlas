import type { PeabodyScene } from '../scene/PeabodyScene';
import type { CameraPose } from '../scene/cameraRig';

interface OpeningShot {
  duration: number;
  position: [number, number, number];
  target: [number, number, number];
  fov: number;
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

/** Twenty live camera shots in the existing Peabody 3D scene (82 seconds total). */
const SHOTS: OpeningShot[] = [
  { duration: 4, position: [0, 14.5, 8.8], target: [0, 8, -6], fov: 58, kicker: 'PROLOGUE · 01 / 20', title: 'A quiet place, waiting to be found.', body: 'A library is more than a room filled with books.' },
  { duration: 4, position: [0.45, 1.5, 4.5], target: [0, 14.4, -2.6], fov: 76, kicker: 'THE ARCHITECTURE', title: 'Look up.', body: 'Let the light lead you into the heart of the library.' },
  { duration: 4, position: [7.1, 11.62, 6.6], target: [-2.8, 8.8, -3.4], fov: 62, kicker: 'THE GALLERY', title: 'Room to wander. Room to wonder.', body: 'Shelves rise around a space made for unhurried discovery.' },
  { duration: 4, position: [0, 2.55, 11.15], target: [0, 6.8, -7.5], fov: 64, kicker: 'WELCOME', title: 'Welcome to Reading Atlas.', body: 'A world of books, ideas, and quiet moments.' },
  { duration: 4, position: [0, 2.65, 10.7], target: [-2.67, 1.15, 2.62], fov: 54, kicker: 'YOUR FIRST VISIT', title: 'You are here.', body: 'Take a moment to settle into the space.' },
  { duration: 4, position: [1.8, 2.2, 6.0], target: [-2.67, 1.15, 2.62], fov: 50, kicker: 'A MOMENT TO LOOK', title: 'Notice what draws your eye.', body: 'There is no rush, and no single right way to explore.' },
  { duration: 4, position: [-2.2, 1.6, 3.5], target: [0, 3, -6], fov: 60, kicker: 'YOUR VIEW', title: 'See the library from your own perspective.', body: 'Move the camera, look around, and find your bearings.' },
  { duration: 4, position: [-1.5, 2.3, 6.5], target: [-2.67, 1.05, 2.62], fov: 55, kicker: 'EXPLORE', title: 'Take your first steps.', body: 'Walk between the shelves and discover the reading spaces.' },
  { duration: 4, position: [-4.2, 1.65, 4.2], target: [-3.7, 0.9, 2.25], fov: 48, kicker: 'THE READING TABLE', title: 'A place to pause.', body: 'Find a quiet seat and give a thought some time.' },
  { duration: 4, position: [5.8, 2.5, 4.8], target: [5.2, 3, -3.5], fov: 48, kicker: 'THE SHELVES', title: 'Every shelf holds a possibility.', body: 'Approach a bookshelf to browse the collection.' },
  { duration: 4, position: [-1.6, 2.1, 4.4], target: [-2.67, 1.0, 2.62], fov: 42, kicker: 'DISCOVER', title: 'Choose a book that speaks to you.', body: 'The Book Reader opens with a selection of public-domain texts.' },
  { duration: 5, position: [-1.4, 1.9, 3.8], target: [-2.67, 1.1, 2.62], fov: 38, kicker: 'READ', title: 'Read a passage.', body: 'Take your time with the words. There is no timer to beat.' },
  { duration: 4, position: [-1.3, 1.8, 3.7], target: [-2.67, 1.3, 2.62], fov: 40, kicker: 'REFLECT', title: 'Stay with a line that matters.', body: 'A sentence can become the beginning of a new thought.' },
  { duration: 4, position: [-1.5, 2.0, 4.0], target: [-2.67, 1.1, 2.62], fov: 40, kicker: 'COLLECT', title: 'Keep the words you want to remember.', body: 'Save a passage or leave a note in the Book Reader.' },
  { duration: 4, position: [-1.6, 2.4, 4.3], target: [-2.67, 1.0, 2.62], fov: 50, kicker: 'MY STUDY', title: 'Your reading leaves a trace.', body: 'Saved passages and notes gather in your personal study.' },
  { duration: 4, position: [0, 2.55, 11.15], target: [0, 6.8, -7.5], fov: 64, kicker: 'A WORLD THAT REMEMBERS YOU', title: 'Your thoughts have a place here.', body: 'Return to what you read, and see how your ideas grow.' },
  { duration: 4, position: [-6.0, 3.2, 0.5], target: [0, 3.0, -6.0], fov: 60, kicker: 'MAKE IT YOURS', title: 'Create a place of your own.', body: 'Build a personal library and arrange the books and ideas you value.' },
  { duration: 4, position: [-2.768, 1.36, 4.759], target: [-2.687, 1.12, 2.667], fov: 36, kicker: 'YOUR JOURNEY', title: 'Read. Reflect. Create.', body: 'Explore at your own pace, alone or alongside other readers.' },
  { duration: 5, position: [0, 2.55, 11.15], target: [0, 6.8, -7.5], fov: 64, kicker: 'EVERY JOURNEY', title: 'Every journey begins with a thought.', body: 'Your first chapter starts now.' },
  { duration: 4, position: [0, 2.55, 11.15], target: [0, 6.8, -7.5], fov: 64, kicker: 'READING ATLAS', title: 'Explore freely.', body: 'WASD / arrow keys to move · drag to look · E to interact' }
];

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
    this.elapsed = 0;
    this.activeIndex = -1;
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
    if (!this.reducedMotion && this.currentPose && this.transitionFrom) {
      const t = Math.min(1, (this.elapsed - this.transitionStart) / 1.05);
      const k = EASE(t);
      this.currentPose = {
        position: this.transitionFrom.position.map((v, i) => v + (shot.position[i] - v) * k) as CameraPose['position'],
        target: this.transitionFrom.target.map((v, i) => v + (shot.target[i] - v) * k) as CameraPose['target'],
        fov: this.transitionFrom.fov + (shot.fov - this.transitionFrom.fov) * k
      };
      this.scene.cameraRig.setCinematicPose(this.currentPose);
    }

    const totalDuration = SHOTS.reduce((sum, item) => sum + item.duration, 0);
    if (this.progress) this.progress.style.transform = `scaleX(${Math.min(1, this.elapsed / totalDuration)})`;
    if (this.elapsed >= totalDuration) this.finish(false);
  }

  skip(): void { if (this.playing) this.finish(true); }
  dispose(): void { this.skip(); }

  private activateShot(index: number): void {
    this.activeIndex = index;
    const shot = SHOTS[index];
    if (!shot) return;
    if (!this.currentPose) {
      this.currentPose = { position: [...shot.position], target: [...shot.target], fov: shot.fov };
      this.scene.cameraRig.setCinematicPose(this.currentPose);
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
