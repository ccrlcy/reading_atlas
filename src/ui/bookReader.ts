/**
 * Reading Atlas — Classic Book Reader sheet + Contemplation Timer (Milestone 2/3 → Discovery Loop v3).
 *
 * A right-hand editorial sheet: collection breadcrumb, EN original + Korean
 * translation + reflection prompt, author/work metadata, same-collection
 * prev/next book arrows, a 1-tap 문장 수집 bookmark, a "MY STUDY에서 보기"
 * jump, a "책장 보기" picker jump, a one-line margin note (persisted via
 * game/journal.ts) and a 5 / 15 / 25-minute contemplation timer with a
 * hairline progress bar and a gentle chime.
 */
import {
  QUOTES,
  formatQuoteYear,
  getAdjacentInCollection,
  getCollection,
  getCollectionPosition,
  getQuoteIndex,
  type ClassicPassage,
  type CollectionId
} from '../game/quotes';
import * as journal from '../game/journal';
import { recordActualReading, recordBookOpened, recordQuoteCollected } from '../exploration/explorationStore';
import type { LibraryAudio } from '../game/audio';
import type { DrawerManager, ManagedDrawer } from './drawerManager';

export interface BookReaderCallbacks {
  onOpenChange?: (open: boolean, index: number) => void;
  /** Jump to MY STUDY with the given shelf collection focused. */
  onOpenStudy?: (collection: CollectionId) => void;
  /** Open the Shelf Collection / Book Picker at the given collection. */
  onOpenShelf?: (collection: CollectionId) => void;
}

type TimerState = 'idle' | 'running' | 'paused' | 'done';

export interface TimerSnapshot {
  state: TimerState;
  durationMin: number;
  totalSeconds: number;
  elapsedSeconds: number;
  remainingSeconds: number;
  progress: number;
  journalContemplationSeconds: number;
}

function fmtClock(seconds: number): string {
  const s = Math.max(0, Math.round(seconds));
  const m = Math.floor(s / 60);
  const r = s % 60;
  return `${String(m).padStart(2, '0')}:${String(r).padStart(2, '0')}`;
}

export class BookReader implements ManagedDrawer {
  readonly id = 'reader';
  readonly element: HTMLElement;
  private readonly drawers: DrawerManager;
  private readonly audio: LibraryAudio;
  private readonly cb: BookReaderCallbacks;

  private index = 0;
  private openState = false;
  private noteDirty = false;
  private previewOnly = false;

  private el: {
    close: HTMLButtonElement;
    crumbShelf: HTMLElement;
    crumbCollection: HTMLElement;
    crumbBook: HTMLElement;
    index: HTMLElement;
    era: HTMLElement;
    page: HTMLElement;
    en: HTMLElement;
    ko: HTMLElement;
    note: HTMLElement;
    reflectKo: HTMLElement;
    reflectEn: HTMLElement;
    author: HTMLElement;
    work: HTMLElement;
    save: HTMLButtonElement;
    saveLabel: HTMLElement;
    openStudy: HTMLButtonElement;
    openShelf: HTMLButtonElement;
    count: HTMLElement;
    prev: HTMLButtonElement;
    next: HTMLButtonElement;
    noteInput: HTMLTextAreaElement;
    noteStatus: HTMLElement;
    source: HTMLElement;
    saveNote: HTMLButtonElement;
    durationBtns: HTMLButtonElement[];
    fill: HTMLElement;
    time: HTMLElement;
    hint: HTMLElement;
    timerBtn: HTMLButtonElement;
  };

  /* ---- contemplation timer ---- */
  private timerState: TimerState = 'idle';
  private durationMin = 5;
  private totalSec = 300;
  private elapsedSec = 0;
  private committedSec = 0;
  private lastTickMs = 0;
  private readonly timerInterval: number;
  private flipTimer: number | null = null;

  constructor(root: HTMLElement, drawers: DrawerManager, audio: LibraryAudio, callbacks: BookReaderCallbacks = {}) {
    this.drawers = drawers;
    this.audio = audio;
    this.cb = callbacks;

    const wrap = document.createElement('div');
    wrap.innerHTML = this.template();
    const el = wrap.firstElementChild as HTMLElement;
    this.element = el;
    root.appendChild(el);

    const q = <T extends HTMLElement>(sel: string): T => el.querySelector<T>(sel)!;
    this.el = {
      close: q<HTMLButtonElement>('[data-close]'),
      crumbShelf: q('[data-crumb-shelf]'),
      crumbCollection: q('[data-crumb-collection]'),
      crumbBook: q('[data-crumb-book]'),
      index: q('[data-index]'),
      era: q('[data-era]'),
      page: q('[data-page]'),
      en: q('[data-en]'),
      ko: q('[data-ko]'),
      note: q('[data-note]'),
      reflectKo: q('[data-reflect-ko]'),
      reflectEn: q('[data-reflect-en]'),
      author: q('[data-author]'),
      work: q('[data-work]'),
      save: q<HTMLButtonElement>('[data-save]'),
      saveLabel: q('[data-save-label]'),
      openStudy: q<HTMLButtonElement>('[data-open-study]'),
      openShelf: q<HTMLButtonElement>('[data-open-shelf]'),
      count: q('[data-count]'),
      prev: q<HTMLButtonElement>('[data-prev]'),
      next: q<HTMLButtonElement>('[data-next]'),
      noteInput: q<HTMLTextAreaElement>('[data-note-input]'),
      noteStatus: q('[data-note-status]'),
      source: q('[data-source]'),
      saveNote: q<HTMLButtonElement>('[data-save-note]'),
      durationBtns: Array.from(el.querySelectorAll<HTMLButtonElement>('[data-min]')),
      fill: q('[data-fill]'),
      time: q('[data-time]'),
      hint: q('[data-timer-hint]'),
      timerBtn: q<HTMLButtonElement>('[data-timer]')
    };

    this.el.close.addEventListener('click', () => this.drawers.close());
    this.el.prev.addEventListener('click', () => this.prev());
    this.el.next.addEventListener('click', () => this.next());
    this.el.save.addEventListener('click', () => this.toggleSaveQuote());
    this.el.saveNote.addEventListener('click', () => this.commitNote(true));
    this.el.openStudy.addEventListener('click', () => this.cb.onOpenStudy?.(this.currentQuote.collection));
    this.el.openShelf.addEventListener('click', () => this.cb.onOpenShelf?.(this.currentQuote.collection));
    this.el.noteInput.addEventListener('input', () => {
      this.noteDirty = true;
      this.el.noteStatus.textContent = 'Unsaved · 저장 대기';
    });
    this.el.durationBtns.forEach((btn) => {
      btn.addEventListener('click', () => this.setDuration(Number(btn.dataset.min)));
    });
    this.el.timerBtn.addEventListener('click', () => this.toggleTimer());

    window.addEventListener('keydown', (e) => {
      if (drawers.active !== 'reader') return;
      const target = e.target as HTMLElement | null;
      if (target && (target.tagName === 'TEXTAREA' || target.tagName === 'INPUT')) return;
      if (e.key === 'ArrowRight') {
        e.preventDefault();
        this.next();
      } else if (e.key === 'ArrowLeft') {
        e.preventDefault();
        this.prev();
      }
    });

    journal.subscribeJournal(() => {
      if (this.openState && !this.noteDirty) this.applyJournalState();
    });

    this.timerInterval = window.setInterval(() => this.tick(), 250);
    this.renderPassage();
    this.renderTimer();
  }

  private template(): string {
    return `
      <aside class="sheet bookreader" id="book-reader" aria-hidden="true" aria-label="Classic book reader">
        <div class="sheet__head">
          <span class="sheet__kicker">Classic Reader<span class="sheet__dot"></span>Public Domain</span>
          <button class="sheet__close" type="button" data-close aria-label="Close book reader">×</button>
        </div>
        <div class="bookreader__body">
          <nav class="bookreader__crumb" aria-label="Shelf breadcrumb">
            <span class="bookreader__crumb-root" data-crumb-shelf></span>
            <span class="bookreader__crumb-sep" aria-hidden="true">›</span>
            <span class="bookreader__crumb-col" data-crumb-collection></span>
            <span class="bookreader__crumb-sep" aria-hidden="true">›</span>
            <span class="bookreader__crumb-book" data-crumb-book></span>
            <button class="bookreader__shelf-btn" type="button" data-open-shelf>책장 보기</button>
          </nav>
          <div class="bookreader__meta">
            <span class="bookreader__index" data-index>01 / ${QUOTES.length}</span>
            <span class="bookreader__era" data-era></span>
          </div>
          <div class="bookreader__page" data-page>
            <blockquote class="bookreader__en" data-en></blockquote>
            <p class="bookreader__ko" data-ko></p>
            <p class="bookreader__note" data-note></p>
            <div class="bookreader__reflect">
              <span class="bookreader__reflect-kicker">Reflection · 생각해 볼 질문</span>
              <p class="bookreader__reflect-ko" data-reflect-ko></p>
              <p class="bookreader__reflect-en" data-reflect-en></p>
            </div>
            <div class="bookreader__source">
              <span class="bookreader__author" data-author></span>
              <span class="bookreader__work" data-work></span>
            </div>
          </div>
          <div class="bookreader__actions">
            <button class="bookreader__save" type="button" data-save aria-pressed="false">
              <span class="bookreader__save-mark" aria-hidden="true"></span>
              <span data-save-label>문장 수집</span>
            </button>
            <button class="bookreader__study-btn" type="button" data-open-study>MY STUDY에서 보기</button>
          </div>
          <div class="bookreader__nav-row" role="group" aria-label="Books on the same shelf">
            <button class="bookreader__booknav" type="button" data-prev aria-label="이전 책 (같은 서가)"><span aria-hidden="true">←</span> 이전 책</button>
            <span class="bookreader__pager-count" data-count>01 / 01</span>
            <button class="bookreader__booknav" type="button" data-next aria-label="다음 책 (같은 서가)">다음 책 <span aria-hidden="true">→</span></button>
          </div>
          <section class="margin-note">
            <div class="margin-note__head">
              <label class="margin-note__label" for="margin-note-input">한 줄 여백 노트<span>Margin Note</span></label>
              <span class="margin-note__status" data-note-status>Local · 이 기기에 저장</span>
            </div>
            <textarea id="margin-note-input" class="margin-note__input" data-note-input rows="2" maxlength="280" placeholder="이 문장이 남긴 생각을 한 줄로 적어 보세요…"></textarea>
            <div class="margin-note__foot">
              <span class="margin-note__source" data-source></span>
              <button class="margin-note__save" type="button" data-save-note>Save Note</button>
            </div>
          </section>
          <section class="contemplate" aria-label="Contemplation timer">
            <div class="contemplate__head">
              <span class="contemplate__kicker">Contemplation</span>
              <div class="contemplate__durations" role="group" aria-label="Timer duration">
                <button type="button" data-min="5" class="is-active">5 min</button>
                <button type="button" data-min="15">15 min</button>
                <button type="button" data-min="25">25 min</button>
              </div>
            </div>
            <div class="contemplate__bar" role="progressbar" aria-label="Contemplation progress" aria-valuemin="0" aria-valuemax="100" aria-valuenow="0" data-progress>
              <span class="contemplate__fill" data-fill></span>
            </div>
            <div class="contemplate__foot">
              <span class="contemplate__time" data-time>05:00</span>
              <span class="contemplate__hint" data-timer-hint>No streaks · just quiet time</span>
              <button class="contemplate__toggle" type="button" data-timer>Begin</button>
            </div>
          </section>
        </div>
      </aside>
    `;
  }

  /* ---------------- drawer lifecycle ---------------- */

  isOpen(): boolean {
    return this.openState;
  }

  open(): void {
    this.openState = true;
    this.element.classList.add('is-open');
    this.element.setAttribute('aria-hidden', 'false');
    if (!this.previewOnly) this.markCurrentRead();
    this.previewOnly = false;
    this.applyJournalState();
    this.cb.onOpenChange?.(true, this.index);
  }

  close(): void {
    if (!this.openState) return;
    if (this.noteDirty) this.commitNote(false);
    this.openState = false;
    this.element.classList.remove('is-open');
    this.element.setAttribute('aria-hidden', 'true');
    // credit any partial contemplation minutes without stopping the timer
    this.commitElapsed();
    this.cb.onOpenChange?.(false, this.index);
  }

  get currentIndex(): number {
    return this.index;
  }

  get currentQuote(): ClassicPassage {
    return QUOTES[this.index];
  }

  /** Open a passage for a non-persistent cinematic preview without marking it as read. */
  openPreviewAt(index: number): void {
    this.previewOnly = true;
    this.openAt(index);
  }

  /** Open the sheet at a specific passage (0-based, wraps). */
  openAt(index: number): void {
    if (!this.openState) this.setPassage(index, false);
    else this.setPassage(index, true);
    this.drawers.open('reader');
  }

  /** Move to the previous / next book on the same shelf collection. */
  next(): void {
    this.stepInCollection(1);
  }

  prev(): void {
    this.stepInCollection(-1);
  }

  private stepInCollection(direction: 1 | -1): void {
    const target = getAdjacentInCollection(this.currentQuote.id, direction);
    const index = getQuoteIndex(target.id);
    if (index < 0) return;
    recordActualReading('페이지 넘겨 읽기');
    this.setPassage(index, true);
  }

  private setPassage(index: number, withFlip: boolean): void {
    const next = ((index % QUOTES.length) + QUOTES.length) % QUOTES.length;
    if (next === this.index && withFlip) return;
    // keep any unsaved note on the page we are leaving
    if (this.noteDirty) this.commitNote(false);
    this.index = next;
    this.noteDirty = false;
    this.renderPassage();
    if (this.openState) this.markCurrentRead();
    this.applyJournalState();
    if (withFlip) {
      this.audio.pageTurn();
      this.el.page.classList.remove('is-turning');
      // restart the CSS flip transition
      void this.el.page.offsetWidth;
      this.el.page.classList.add('is-turning');
      if (this.flipTimer !== null) window.clearTimeout(this.flipTimer);
      this.flipTimer = window.setTimeout(() => {
        this.el.page.classList.remove('is-turning');
        this.flipTimer = null;
      }, 280);
    }
  }

  /** Record the open book in MY STUDY's "열어 본 책" list (additive journal field). */
  private markCurrentRead(): void {
    journal.markBookRead(this.currentQuote.id);
    recordBookOpened(`${this.currentQuote.work} (${this.currentQuote.workKo})`);
  }

  private renderPassage(): void {
    const q = this.currentQuote;
    const c = getCollection(q.collection);
    const pos = getCollectionPosition(q.id);
    const num = String(this.index + 1).padStart(2, '0');
    const total = String(QUOTES.length).padStart(2, '0');
    this.el.index.textContent = `${num} / ${total}`;
    this.el.count.textContent = `${String(pos.position).padStart(2, '0')} / ${String(pos.total).padStart(2, '0')}`;
    // Collection breadcrumb: Stoic Shelf › 스토아의 서가 › Meditations
    this.el.crumbShelf.textContent = c.shelfLabel;
    this.el.crumbCollection.textContent = c.labelKo;
    this.el.crumbBook.textContent = `${q.work} · ${formatQuoteYear(q.year)}`;
    this.el.era.textContent = q.era;
    this.el.en.textContent = `“${q.en}”`;
    this.el.ko.textContent = q.ko;
    this.el.note.textContent = q.note;
    this.el.reflectKo.textContent = q.reflectionPrompt.ko;
    this.el.reflectEn.textContent = q.reflectionPrompt.en;
    this.el.author.textContent = `${q.author} · ${q.authorKo}`;
    this.el.work.textContent = `${q.work} (${q.workKo}) · ${q.locator} · ${q.shelfLabel}`;
    this.el.source.textContent = q.source;
    this.el.noteInput.setAttribute('aria-label', `${q.author} — 한 줄 여백 노트`);
    this.el.prev.setAttribute('title', `${getAdjacentInCollection(q.id, -1).work} (이전 책)`);
    this.el.next.setAttribute('title', `${getAdjacentInCollection(q.id, 1).work} (다음 책)`);
  }

  /** Sync bookmark state + margin note textarea from the journal store. */
  private applyJournalState(): void {
    const q = this.currentQuote;
    const entry = journal.getQuoteEntry(q.id);
    const saved = !!entry;
    this.el.save.classList.toggle('is-saved', saved);
    this.el.save.setAttribute('aria-pressed', String(saved));
    this.el.saveLabel.textContent = saved ? '수집됨 · In My Study' : '문장 수집';
    this.el.noteInput.value = entry?.note ?? '';
    if (entry?.note) this.el.noteStatus.textContent = 'Saved · MY STUDY에 기록됨';
    else this.el.noteStatus.textContent = 'Local · 이 기기에 저장';
    this.el.saveNote.classList.remove('is-flash');
  }

  /** Toggle the bookmark for the current passage (returns true when collected). */
  toggleSaveQuote(): boolean {
    const q = this.currentQuote;
    const nowSaved = journal.toggleQuote(q.id);
    if (!nowSaved) {
      this.el.noteInput.value = '';
      this.noteDirty = false;
    }
    this.applyJournalState();
    if (nowSaved) {
      this.el.noteStatus.textContent = 'Collected · 문장 도감에 담김';
      recordActualReading('문장 수집하며 읽기');
      recordQuoteCollected(`${q.author} — ${q.work}`);
    } else {
      this.el.noteStatus.textContent = 'Removed from My Study';
    }
    return nowSaved;
  }

  /** Persist the margin note; a non-empty note also collects the quote. */
  commitNote(flash: boolean): void {
    const q = this.currentQuote;
    const text = this.el.noteInput.value.trim();
    if (text.length > 0 || journal.hasQuote(q.id)) {
      journal.setQuoteNote(q.id, text);
      if (text.length > 0) {
        recordActualReading('여백 노트 기록');
        recordQuoteCollected(`${q.author} — ${q.work}`);
      }
    }
    this.noteDirty = false;
    this.applyJournalState();
    if (flash) {
      this.el.saveNote.classList.remove('is-flash');
      void this.el.saveNote.offsetWidth;
      this.el.saveNote.classList.add('is-flash');
      this.el.noteStatus.textContent = text ? 'Saved · MY STUDY에 기록됨' : 'Saved · 여백 노트 비움';
    }
  }

  /** Programmatic note entry for verification tooling. */
  setNote(value: string): void {
    this.el.noteInput.value = value;
    this.noteDirty = true;
    this.el.noteStatus.textContent = 'Unsaved · 저장 대기';
  }

  /* ---------------- contemplation timer ---------------- */

  private setDuration(min: number): void {
    if (![5, 15, 25].includes(min)) return;
    this.commitElapsed();
    this.durationMin = min;
    this.totalSec = min * 60;
    this.elapsedSec = 0;
    this.committedSec = 0;
    this.timerState = 'idle';
    this.el.durationBtns.forEach((btn) => btn.classList.toggle('is-active', Number(btn.dataset.min) === min));
    this.renderTimer();
  }

  private toggleTimer(): void {
    if (this.timerState === 'done') {
      this.elapsedSec = 0;
      this.committedSec = 0;
      this.timerState = 'idle';
      this.renderTimer();
      return;
    }
    if (this.timerState === 'running') {
      this.timerState = 'paused';
      this.commitElapsed();
      this.renderTimer();
      return;
    }
    this.timerState = 'running';
    this.lastTickMs = performance.now();
    this.renderTimer();
  }

  private tick(): void {
    if (this.timerState !== 'running') return;
    const now = performance.now();
    const dt = Math.min(2, Math.max(0, (now - this.lastTickMs) / 1000));
    this.lastTickMs = now;
    this.elapsedSec = Math.min(this.totalSec, this.elapsedSec + dt);
    if (this.elapsedSec >= this.totalSec) {
      this.completeTimer();
      return;
    }
    // flush to the journal once per elapsed minute so My Study stays current
    if (Math.floor(this.elapsedSec / 60) > Math.floor(this.committedSec / 60)) this.commitElapsed();
    this.renderTimer();
  }

  private completeTimer(): void {
    this.elapsedSec = this.totalSec;
    this.timerState = 'done';
    this.commitElapsed();
    this.audio.chime();
    this.renderTimer();
  }

  private commitElapsed(): void {
    const delta = this.elapsedSec - this.committedSec;
    if (delta >= 1) {
      journal.addContemplation(Math.round(delta));
      this.committedSec = this.elapsedSec;
    }
  }

  private renderTimer(): void {
    const remaining = Math.max(0, this.totalSec - this.elapsedSec);
    const progress = this.totalSec > 0 ? Math.min(1, this.elapsedSec / this.totalSec) : 0;
    this.el.time.textContent = fmtClock(remaining);
    this.el.fill.style.width = `${(progress * 100).toFixed(2)}%`;
    const bar = this.el.fill.parentElement;
    if (bar) bar.setAttribute('aria-valuenow', String(Math.round(progress * 100)));
    const labels: Record<TimerState, string> = {
      idle: 'Begin',
      running: 'Pause',
      paused: 'Resume',
      done: 'Again'
    };
    this.el.timerBtn.textContent = labels[this.timerState];
    this.el.timerBtn.dataset.state = this.timerState;
    const hints: Record<TimerState, string> = {
      idle: 'No streaks · just quiet time',
      running: 'Stay as long as you like',
      paused: 'Paused · quiet time kept',
      done: `Quiet time recorded · +${this.durationMin} min`
    };
    this.el.hint.textContent = hints[this.timerState];
  }

  getTimerState(): TimerSnapshot {
    return {
      state: this.timerState,
      durationMin: this.durationMin,
      totalSeconds: this.totalSec,
      elapsedSeconds: Number(this.elapsedSec.toFixed(2)),
      remainingSeconds: Number(Math.max(0, this.totalSec - this.elapsedSec).toFixed(2)),
      progress: Number((this.totalSec > 0 ? Math.min(1, this.elapsedSec / this.totalSec) : 0).toFixed(4)),
      journalContemplationSeconds: journal.getContemplationSeconds()
    };
  }

  /** Verification helper: start the timer if needed and jump forward by `seconds`. */
  fastForwardTimer(seconds: number): TimerSnapshot {
    if (this.timerState === 'done') {
      this.elapsedSec = 0;
      this.committedSec = 0;
      this.timerState = 'idle';
    }
    if (this.timerState === 'idle' || this.timerState === 'paused') {
      this.timerState = 'running';
      this.lastTickMs = performance.now();
    }
    this.elapsedSec = Math.min(this.totalSec, this.elapsedSec + Math.max(0, seconds));
    if (this.elapsedSec >= this.totalSec) {
      this.completeTimer();
    } else {
      this.commitElapsed();
      this.renderTimer();
    }
    return this.getTimerState();
  }

  dispose(): void {
    window.clearInterval(this.timerInterval);
    if (this.flipTimer !== null) window.clearTimeout(this.flipTimer);
  }
}
