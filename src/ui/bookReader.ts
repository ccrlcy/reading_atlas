/**
 * Reading Atlas — Classic Book Reader sheet + Contemplation Timer (Milestone 2/3).
 *
 * A right-hand editorial sheet: EN original + Korean translation + author/work
 * metadata, page-turn arrows, a "Save Quote" bookmark, a one-line margin note
 * (persisted via game/journal.ts) and a 5 / 15 / 25-minute contemplation timer
 * with a hairline progress bar and a gentle chime.
 */
import { QUOTES, type ClassicPassage } from '../game/quotes';
import * as journal from '../game/journal';
import type { LibraryAudio } from '../game/audio';
import type { DrawerManager, ManagedDrawer } from './drawerManager';

export interface BookReaderCallbacks {
  onOpenChange?: (open: boolean, index: number) => void;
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

  private el: {
    close: HTMLButtonElement;
    index: HTMLElement;
    era: HTMLElement;
    page: HTMLElement;
    en: HTMLElement;
    ko: HTMLElement;
    note: HTMLElement;
    author: HTMLElement;
    work: HTMLElement;
    save: HTMLButtonElement;
    saveLabel: HTMLElement;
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
      index: q('[data-index]'),
      era: q('[data-era]'),
      page: q('[data-page]'),
      en: q('[data-en]'),
      ko: q('[data-ko]'),
      note: q('[data-note]'),
      author: q('[data-author]'),
      work: q('[data-work]'),
      save: q<HTMLButtonElement>('[data-save]'),
      saveLabel: q('[data-save-label]'),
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
          <div class="bookreader__meta">
            <span class="bookreader__index" data-index>01 / 12</span>
            <span class="bookreader__era" data-era></span>
          </div>
          <div class="bookreader__page" data-page>
            <blockquote class="bookreader__en" data-en></blockquote>
            <p class="bookreader__ko" data-ko></p>
            <p class="bookreader__note" data-note></p>
            <div class="bookreader__source">
              <span class="bookreader__author" data-author></span>
              <span class="bookreader__work" data-work></span>
            </div>
          </div>
          <div class="bookreader__actions">
            <button class="bookreader__save" type="button" data-save aria-pressed="false">
              <span class="bookreader__save-mark" aria-hidden="true"></span>
              <span data-save-label>Save Quote</span>
            </button>
            <div class="bookreader__pager" role="group" aria-label="Passage pages">
              <button type="button" data-prev aria-label="Previous passage">←</button>
              <span class="bookreader__pager-count" data-count>01 / 12</span>
              <button type="button" data-next aria-label="Next passage">→</button>
            </div>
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

  /** Open the sheet at a specific passage (0-based, wraps). */
  openAt(index: number): void {
    if (!this.openState) this.setPassage(index, false);
    else this.setPassage(index, true);
    this.drawers.open('reader');
  }

  next(): void {
    this.setPassage(this.index + 1, true);
  }

  prev(): void {
    this.setPassage(this.index - 1, true);
  }

  private setPassage(index: number, withFlip: boolean): void {
    const next = ((index % QUOTES.length) + QUOTES.length) % QUOTES.length;
    if (next === this.index && withFlip) return;
    // keep any unsaved note on the page we are leaving
    if (this.noteDirty) this.commitNote(false);
    this.index = next;
    this.noteDirty = false;
    this.renderPassage();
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

  private renderPassage(): void {
    const q = this.currentQuote;
    const num = String(this.index + 1).padStart(2, '0');
    const total = String(QUOTES.length).padStart(2, '0');
    this.el.index.textContent = `${num} / ${total}`;
    this.el.count.textContent = `${num} / ${total}`;
    this.el.era.textContent = q.era;
    this.el.en.textContent = `“${q.en}”`;
    this.el.ko.textContent = q.ko;
    this.el.note.textContent = q.note;
    this.el.author.textContent = `${q.author} · ${q.authorKo}`;
    this.el.work.textContent = `${q.work} (${q.workKo}) · ${q.locator}`;
    this.el.source.textContent = q.source;
    this.el.noteInput.setAttribute('aria-label', `${q.author} — 한 줄 여백 노트`);
  }

  /** Sync bookmark state + margin note textarea from the journal store. */
  private applyJournalState(): void {
    const q = this.currentQuote;
    const entry = journal.getQuoteEntry(q.id);
    const saved = !!entry;
    this.el.save.classList.toggle('is-saved', saved);
    this.el.save.setAttribute('aria-pressed', String(saved));
    this.el.saveLabel.textContent = saved ? 'Saved · In My Study' : 'Save Quote';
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
      this.el.noteStatus.textContent = 'Removed from My Study';
    } else {
      this.el.noteStatus.textContent = 'Collected · 문장 도감에 담김';
    }
    this.applyJournalState();
    if (nowSaved) {
      // applyJournalState resets the status text — keep the collected confirmation
      this.el.noteStatus.textContent = 'Collected · 문장 도감에 담김';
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
    // idle or paused → run
    if (this.timerState === 'paused') {
      // already committed the elapsed portion; keep counting from here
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
