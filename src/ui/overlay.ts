import { CAMERA_PRESETS } from '../scene/cameraRig';
import type { ReaderAvatar } from '../scene/reader';

export interface OverlayCallbacks {
  onPreset: (id: string) => void;
  onTheme: (mode: 'day' | 'dusk') => void;
  onQuality: (q: 'high' | 'standard') => void;
  onAvatar: (avatar: ReaderAvatar) => void;
  onHide: (hidden: boolean) => void;
  onWalk: (on: boolean) => void;
  onToggleDrawer: (id: string) => void;
  onBuilding: () => void;
  onSound: () => void;
  onPrompt: () => void;
}

export class Overlay {
  private cb: OverlayCallbacks;
  readonly chromeEl: HTMLElement;
  readonly scrimEl: HTMLElement;
  readonly promptEl: HTMLButtonElement;
  readonly joystickRootEl: HTMLElement;
  readonly presenceRootEl: HTMLElement;

  private dossier: HTMLElement;
  private showUiBtn: HTMLButtonElement;
  private walkBtn: HTMLButtonElement;
  private soundBtn: HTMLButtonElement;
  private soundLong: HTMLElement;
  private promptKey: HTMLElement;
  private promptLabel: HTMLElement;
  private presetBtns: Map<string, HTMLButtonElement> = new Map();
  private themeBtns: Map<string, HTMLButtonElement> = new Map();
  private qualityBtns: Map<string, HTMLButtonElement> = new Map();
  private avatarBtns: Map<ReaderAvatar, HTMLButtonElement> = new Map();
  private drawerBtns: Map<string, HTMLButtonElement> = new Map();
  private presetsWrap: HTMLElement;
  private presetsNav: HTMLElement;
  private uiHidden = false;
  private dossierOpen = false;
  private walking = false;
  private touch = false;

  constructor(root: HTMLElement, cb: OverlayCallbacks) {
    this.cb = cb;
    root.insertAdjacentHTML('beforeend', this.template());

    this.chromeEl = root.querySelector<HTMLElement>('#chrome')!;
    this.scrimEl = root.querySelector<HTMLElement>('#scrim')!;
    this.dossier = root.querySelector<HTMLElement>('#dossier')!;
    this.showUiBtn = root.querySelector<HTMLButtonElement>('#show-ui')!;
    this.walkBtn = root.querySelector<HTMLButtonElement>('#btn-walk')!;
    this.soundBtn = root.querySelector<HTMLButtonElement>('#btn-sound')!;
    this.soundLong = root.querySelector<HTMLElement>('[data-sound-long]')!;
    this.promptEl = root.querySelector<HTMLButtonElement>('#prompt-chip')!;
    this.promptKey = root.querySelector<HTMLElement>('[data-prompt-key]')!;
    this.promptLabel = root.querySelector<HTMLElement>('[data-prompt-label]')!;
    this.joystickRootEl = root.querySelector<HTMLElement>('#joystick-root')!;
    this.presenceRootEl = root.querySelector<HTMLElement>('#presence-root')!;
    this.presetsWrap = root.querySelector<HTMLElement>('.presets-wrap')!;
    this.presetsNav = root.querySelector<HTMLElement>('.presets')!;

    root.querySelectorAll<HTMLButtonElement>('.preset').forEach((btn) => {
      const id = btn.dataset.preset!;
      this.presetBtns.set(id, btn);
      btn.addEventListener('click', () => this.cb.onPreset(id));
    });

    root.querySelectorAll<HTMLButtonElement>('[data-theme]').forEach((btn) => {
      const t = btn.dataset.theme as 'day' | 'dusk';
      this.themeBtns.set(t, btn);
      btn.addEventListener('click', () => this.cb.onTheme(t));
    });

    root.querySelectorAll<HTMLButtonElement>('[data-quality]').forEach((btn) => {
      const q = btn.dataset.quality as 'high' | 'standard';
      this.qualityBtns.set(q, btn);
      btn.addEventListener('click', () => this.cb.onQuality(q));
    });

    root.querySelectorAll<HTMLButtonElement>('[data-avatar]').forEach((btn) => {
      const avatar = btn.dataset.avatar as ReaderAvatar;
      this.avatarBtns.set(avatar, btn);
      btn.addEventListener('click', () => this.cb.onAvatar(avatar));
    });

    root.querySelectorAll<HTMLButtonElement>('[data-drawer]').forEach((btn) => {
      const id = btn.dataset.drawer!;
      this.drawerBtns.set(id, btn);
      btn.addEventListener('click', () => this.cb.onToggleDrawer(id));
    });

    this.walkBtn.addEventListener('click', () => this.cb.onWalk(!this.walking));
    this.soundBtn.addEventListener('click', () => this.cb.onSound());
    this.promptEl.addEventListener('click', () => this.cb.onPrompt());
    root.querySelector<HTMLButtonElement>('#btn-building')!.addEventListener('click', () => this.cb.onBuilding());

    root.querySelector<HTMLButtonElement>('[data-action="hide"]')!.addEventListener('click', () => this.cb.onHide(true));
    this.showUiBtn.addEventListener('click', () => this.cb.onHide(false));

    this.presetsNav.addEventListener('scroll', () => this.updatePresetCue(), { passive: true });
    window.addEventListener('resize', () => this.updatePresetCue());
    this.updatePresetCue();
    requestAnimationFrame(() => this.updatePresetCue());

    window.addEventListener('keydown', (e) => {
      if ((e.key === 'h' || e.key === 'H') && !(e.target instanceof HTMLInputElement) && !(e.target instanceof HTMLTextAreaElement)) {
        this.cb.onHide(!this.uiHidden);
      }
    });
  }

  private template(): string {
    const presetsHtml = CAMERA_PRESETS.map(
      (p) =>
        `<button class="preset" type="button" data-preset="${p.id}" title="${p.labelKo}">` +
        `<span class="preset__idx">${p.index}</span><span>${p.label}</span></button>`
    ).join('');

    return `
      <div class="chrome" id="chrome">
        <header class="plate">
          <div class="plate__meta"><span class="plate__mark"></span>PL.01 · 1878 · BALTIMORE · 61 FT ATRIUM</div>
          <h1 class="plate__title">George Peabody Library</h1>
          <p class="plate__sub">조지 피바디 도서관<span class="plate__sep"> — </span><span class="plate__sub-en">Stack Hall · Six tiers of cast iron &amp; vellum</span></p>
        </header>

        <nav class="top-nav" aria-label="View options">
          <button class="nav-btn nav-btn--walk" id="btn-walk" type="button" data-action="walk" aria-pressed="false" title="Explore on foot (WASD / joystick)">
            <span class="long">Walk</span><span class="short">Walk</span>
          </button>
          <span class="v-rule" aria-hidden="true"></span>
          <button class="nav-btn" id="btn-atlas" type="button" data-drawer="atlas" aria-expanded="false">
            <span class="long">Atlas · 40</span><span class="short">Atlas</span>
          </button>
          <button class="nav-btn" id="btn-study" type="button" data-drawer="study" aria-expanded="false">
            <span class="long">My Study</span><span class="short">Study</span>
          </button>
          <button class="nav-btn" id="btn-studio" type="button" data-drawer="studio" aria-expanded="false" title="Creator Studio — 문장에서 글로">
            <span class="long">Studio</span><span class="short">Studio</span>
          </button>
          <button class="nav-btn" id="btn-library" type="button" data-drawer="library" aria-expanded="false">
            <span class="long">My Library</span><span class="short">Library</span>
          </button>
          <button class="nav-btn" id="btn-building" type="button" data-action="building" title="공동 건물 복도 둘러보기">
            <span class="long">공동 건물</span><span class="short">건물</span>
          </button>
          <button class="nav-btn" id="btn-dossier" type="button" data-drawer="dossier" aria-expanded="false">
            <span class="long">Dossier</span><span class="short">Dossier</span>
          </button>
          <span class="v-rule" aria-hidden="true"></span>
          <button class="nav-btn nav-btn--sound" id="btn-sound" type="button" data-action="sound" aria-pressed="false" title="Toggle library ambience">
            <span class="sound-mark" aria-hidden="true"></span><span class="long" data-sound-long>Sound · Off</span><span class="short">Sound</span>
          </button>
          <button class="nav-btn" type="button" data-action="hide">
            <span class="long">Hide UI</span><span class="short">Hide</span>
          </button>
        </nav>

        <footer class="bottom">
          <div class="presets-wrap">
            <nav class="presets" aria-label="Camera presets">${presetsHtml}</nav>
            <span class="presets-cue" aria-hidden="true"></span>
          </div>
          <div class="modes">
            <div class="seg" role="group" aria-label="Lighting temperature">
              <button class="seg__btn" type="button" data-theme="day"><span class="seg__dot seg__dot--day"></span>Day<span class="seg__unit"> · 6500K</span></button>
              <button class="seg__btn" type="button" data-theme="dusk"><span class="seg__dot seg__dot--dusk"></span>Dusk<span class="seg__unit"> · 2700K</span></button>
            </div>
            <div class="modes__meta">
              <div class="seg seg--quiet avatar-seg" role="group" aria-label="독자 캐릭터 전환">
                <button class="seg__btn" type="button" data-avatar="male" title="남성 독자 캐릭터 (M)" aria-label="남성 독자 캐릭터">M</button>
                <button class="seg__btn" type="button" data-avatar="female" title="여성 독자 캐릭터 (F)" aria-label="여성 독자 캐릭터">F</button>
              </div>
              <div class="seg seg--quiet" role="group" aria-label="Render quality tier">
                <button class="seg__btn" type="button" data-quality="high">High</button>
                <button class="seg__btn" type="button" data-quality="standard">Standard</button>
              </div>
            </div>
          </div>
        </footer>

        <div class="presence-root" id="presence-root"></div>

        <button class="prompt-chip" id="prompt-chip" type="button" hidden>
          <span class="prompt-chip__key" data-prompt-key>E</span>
          <span class="prompt-chip__label" data-prompt-label></span>
        </button>

        <div class="joystick-root" id="joystick-root" hidden></div>
      </div>

      <div class="scrim" id="scrim"></div>

      <aside class="dossier" id="dossier" aria-hidden="true" aria-label="Architectural dossier">
        <div class="dossier__head">
          <span class="dossier__kicker">Architectural Dossier</span>
          <button class="dossier__close" type="button" aria-label="Close dossier">×</button>
        </div>
        <div class="dossier__body">
          <div class="dossier__plate">PL.01 — BALTIMORE, MARYLAND</div>
          <h2 class="dossier__title">George Peabody Library</h2>
          <p class="dossier__ko">조지 피바디 도서관 · 1878</p>

          <dl class="facts">
            <div><dt>Completed</dt><dd>1878</dd></div>
            <div><dt>Architect</dt><dd>Edmund G. Lind</dd></div>
            <div><dt>Atrium height</dt><dd>61 ft · 18.6 m</dd></div>
            <div><dt>Laylight span</dt><dd>25 × 75 ft · 7.6 × 22.9 m</dd></div>
            <div><dt>Stack structure</dt><dd>5 balcony tiers · 6 levels</dd></div>
            <div><dt>Collection</dt><dd>c. 300,000 volumes</dd></div>
            <div><dt>Location</dt><dd>17 E Mount Vernon Place</dd></div>
          </dl>

          <p class="dossier__text">Commissioned by the financier George Peabody and designed by Edmund G. Lind for the Peabody Institute, the Stack Hall is a cathedral of books: five tiers of cream-painted cast iron, gilded neo-Grec balustrades and a luminous laylight pouring cool daylight onto black-and-white marble.</p>
          <p class="dossier__text dossier__text--ko">조지 피바디가 세우고 에드먼드 린드가 설계한 서가 홀은 5개 층의 주철 회랑과 6단 서가, 천창에서 쏟아지는 6500K의 자연광과 2700K의 에메랄드 뱅커 램프가 대비되는 공간입니다.</p>

          <section class="legend">
            <h3>Materials &amp; Light</h3>
            <ul>
              <li><span class="swatch swatch--iron"></span>Painted cast iron &amp; gold leaf</li>
              <li><span class="swatch swatch--brass"></span>Brushed brass · fretwork balustrades</li>
              <li><span class="swatch swatch--marble"></span>Black &amp; white marble inlay</li>
              <li><span class="swatch swatch--emerald"></span>Emerald glass banker's lamps · 2700K</li>
              <li><span class="swatch swatch--sky"></span>Laylight daylight · 6500K</li>
            </ul>
          </section>

          <section class="credits">
            <h3>Credits &amp; Method</h3>
            <p>Geometry, marble, wood, fretwork and laylight maps are generated procedurally in the browser — no third-party textures. The reader figures are Reading Atlas original 3D characters (Tripo image-to-3D, Mixamo-rigged 65-bone skeletons, optimized to ~52,000 tris with 1536² WebP PBR maps). Built with Three.js (MIT). Typefaces: Newsreader, Hahmlet, Inter, Pretendard, IBM Plex Mono (SIL OFL). Reading Atlas · Phase 1 vertical slice + Phase 2 core gameplay (walk · sit · read · study · atlas).</p>
          </section>
        </div>
      </aside>

      <button class="show-ui" id="show-ui" type="button" hidden>Show UI</button>
    `;
  }

  setPreset(id: string): void {
    this.presetBtns.forEach((btn, key) => {
      const active = key === id;
      btn.classList.toggle('is-active', active);
      if (active) this.revealPreset(btn);
    });
    this.updatePresetCue();
  }

  /** Keep the active preset visible inside the mobile horizontal strip. */
  private revealPreset(btn: HTMLButtonElement): void {
    const nav = this.presetsNav;
    if (nav.scrollWidth <= nav.clientWidth + 1) return;
    const left = btn.offsetLeft - nav.offsetLeft;
    const target = left - (nav.clientWidth - btn.offsetWidth) / 2;
    const max = nav.scrollWidth - nav.clientWidth;
    nav.scrollTo({ left: Math.max(0, Math.min(max, target)), behavior: 'smooth' });
  }

  /** Toggle the right-edge fade cue only while the preset strip overflows. */
  private updatePresetCue(): void {
    const nav = this.presetsNav;
    const overflow = nav.scrollWidth - nav.clientWidth > 2;
    const atEnd = nav.scrollLeft + nav.clientWidth >= nav.scrollWidth - 2;
    this.presetsWrap.classList.toggle('has-overflow', overflow);
    this.presetsWrap.classList.toggle('is-at-end', !overflow || atEnd);
  }

  setTheme(mode: 'day' | 'dusk'): void {
    this.themeBtns.forEach((btn, key) => btn.classList.toggle('is-active', key === mode));
  }

  setQuality(q: 'high' | 'standard'): void {
    this.qualityBtns.forEach((btn, key) => btn.classList.toggle('is-active', key === q));
  }

  setAvatar(avatar: ReaderAvatar): void {
    this.avatarBtns.forEach((btn, key) => {
      const active = key === avatar;
      btn.classList.toggle('is-active', active);
      btn.setAttribute('aria-pressed', String(active));
    });
  }

  setWalking(on: boolean): void {
    this.walking = on;
    this.walkBtn.classList.toggle('is-active', on);
    this.walkBtn.setAttribute('aria-pressed', String(on));
  }

  setSound(on: boolean): void {
    this.soundBtn.classList.toggle('is-active', on);
    this.soundBtn.setAttribute('aria-pressed', String(on));
    this.soundBtn.setAttribute('aria-label', on ? 'Library ambience on' : 'Library ambience off');
    this.soundLong.textContent = on ? 'Sound · On' : 'Sound · Off';
  }

  setPrompt(label: string | null): void {
    if (label) {
      this.promptLabel.textContent = label;
      this.promptEl.hidden = false;
    } else {
      this.promptEl.hidden = true;
    }
  }

  setTouch(touch: boolean): void {
    this.touch = touch;
    this.promptEl.dataset.input = touch ? 'touch' : 'key';
    this.promptKey.textContent = touch ? 'Tap' : 'E';
  }

  get isTouch(): boolean {
    return this.touch;
  }

  setDossierOpen(open: boolean): void {
    this.dossierOpen = open;
    this.dossier.classList.toggle('is-open', open);
    this.dossier.setAttribute('aria-hidden', String(!open));
  }

  isDossierOpen(): boolean {
    return this.dossierOpen;
  }

  setActiveDrawer(id: string | null): void {
    this.drawerBtns.forEach((btn, key) => {
      const active = key === id;
      btn.classList.toggle('is-active', active);
      btn.setAttribute('aria-expanded', String(active));
    });
  }

  setUiHidden(hidden: boolean): void {
    this.uiHidden = hidden;
    this.chromeEl.classList.toggle('is-hidden', hidden);
    this.showUiBtn.hidden = !hidden;
  }

  get isUiHidden(): boolean {
    return this.uiHidden;
  }
}
