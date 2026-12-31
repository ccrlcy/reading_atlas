/**
 * Reading Atlas — ATLAS · 40 drawer (Milestone 4).
 *
 * Reads the slim metadata copy of the 40-site world libraries/plazas archive
 * (`public/data/libraries.json`), lets visitors browse by era, inspect real
 * architectural metadata and mark sites visited/saved (localStorage via
 * game/journal.ts). George Peabody Library is tagged LIVE; every other space is
 * tagged Coming Soon with zero links to non-existent rooms.
 */
import * as journal from '../game/journal';
import type { DrawerManager, ManagedDrawer } from './drawerManager';

interface AtlasSite {
  id: string;
  cat: string;
  catLabel: string;
  name: string;
  en: string;
  city: string;
  country: string;
  year: string;
  arch: string;
  people: string;
  intro: string;
  points: string[];
  scale: string;
  mood: string;
  plateCount: number;
  hasDrawing: boolean;
}

interface AtlasData {
  schema: string;
  counts: {
    sites: number;
    plates?: number;
    sitesWithDrawing?: number;
    byCategory?: Record<string, number>;
  };
  categories: Record<string, string>;
  categoryOrder: string[];
  sites: AtlasSite[];
}

export interface AtlasDrawerCallbacks {
  /** "In the Hall" on the LIVE Peabody card — returns to the 3D scene. */
  onEnterHall?: () => void;
}

const ERAS: Record<string, { en: string; ko: string }> = {
  ancient: { en: 'Ancient', ko: '고대' },
  medieval: { en: 'Medieval / Baroque', ko: '중세·바로크' },
  modern: { en: 'Modern', ko: '근대·현대' },
  philo: { en: 'Philosophy Plaza / Cafe', ko: '철학 광장·카페' }
};

const LIVE_IDS = new Set(['peabody']);

function escapeHtml(text: string): string {
  return text
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;');
}

export class AtlasDrawer implements ManagedDrawer {
  readonly id = 'atlas';
  readonly element: HTMLElement;
  private readonly drawers: DrawerManager;
  private readonly cb: AtlasDrawerCallbacks;
  private openState = false;
  private data: AtlasData | null = null;
  private loadPromise: Promise<void> | null = null;
  private loadFailed = false;
  private activeTab = 'all';

  private grid: HTMLElement;
  private tabs: HTMLElement;
  private showing: HTMLElement;
  private marks: HTMLElement;
  private introMeta: HTMLElement;

  constructor(root: HTMLElement, drawers: DrawerManager, callbacks: AtlasDrawerCallbacks = {}) {
    this.drawers = drawers;
    this.cb = callbacks;

    const wrap = document.createElement('div');
    wrap.innerHTML = this.template();
    this.element = wrap.firstElementChild as HTMLElement;
    root.appendChild(this.element);

    const q = <T extends HTMLElement>(sel: string): T => this.element.querySelector<T>(sel)!;
    this.grid = q('[data-grid]');
    this.tabs = q('[data-tabs]');
    this.showing = q('[data-showing]');
    this.marks = q('[data-marks]');
    this.introMeta = q('[data-intro-meta]');

    q<HTMLButtonElement>('[data-close]').addEventListener('click', () => this.drawers.close());
    this.tabs.addEventListener('click', (e) => this.onTabClick(e));
    this.grid.addEventListener('click', (e) => this.onGridClick(e));
    journal.subscribeJournal(() => {
      if (this.openState) this.applyMarks();
    });
  }

  private template(): string {
    return `
      <aside class="sheet atlas" id="atlas-drawer" aria-hidden="true" aria-label="Atlas of 40 world libraries and plazas">
        <div class="sheet__head">
          <span class="sheet__kicker">Atlas · 40<span class="sheet__dot"></span>World Libraries &amp; Plazas</span>
          <button class="sheet__close" type="button" data-close aria-label="Close Atlas">×</button>
        </div>
        <div class="atlas__body">
          <div class="atlas__intro">
            <div class="atlas__plate" data-intro-meta>WORLD ATLAS · 40 SITES</div>
            <h2 class="atlas__title">World Libraries &amp; Philosophy Plazas</h2>
            <p class="atlas__ko">고대 아고라에서 현대 도서관까지 — 세계 40곳의 열람 공간 아카이브</p>
            <div class="atlas__legend">
              <span class="atlas-state atlas-state--live"><em aria-hidden="true"></em>Live in 3D · George Peabody Library</span>
              <span class="atlas-state"><em aria-hidden="true"></em>Coming Soon</span>
              <span class="atlas__marks" data-marks>Visited 0 · Saved 0</span>
            </div>
          </div>
          <nav class="atlas__tabs" data-tabs aria-label="Filter sites by era"></nav>
          <div class="atlas__meta"><span data-showing>Loading the atlas…</span></div>
          <div class="atlas__grid" data-grid>
            <div class="atlas__loading">Loading the atlas…</div>
          </div>
        </div>
      </aside>
    `;
  }

  isOpen(): boolean {
    return this.openState;
  }

  open(): void {
    this.openState = true;
    this.element.classList.add('is-open');
    this.element.setAttribute('aria-hidden', 'false');
    void this.ensureData();
    if (this.data) this.applyMarks();
  }

  close(): void {
    if (!this.openState) return;
    this.openState = false;
    this.element.classList.remove('is-open');
    this.element.setAttribute('aria-hidden', 'true');
  }

  private async ensureData(): Promise<void> {
    if (this.data || this.loadPromise) return this.loadPromise ?? undefined;
    this.loadPromise = (async () => {
      try {
        const res = await fetch(`${import.meta.env.BASE_URL}data/libraries.json`, { cache: 'force-cache' });
        if (!res.ok) throw new Error(`HTTP ${res.status}`);
        const json = (await res.json()) as AtlasData;
        if (!json || !Array.isArray(json.sites)) throw new Error('invalid atlas payload');
        this.data = json;
        this.renderTabs();
        this.renderCards();
        this.applyMarks();
        this.applyFilter();
      } catch {
        this.loadFailed = true;
        this.showing.textContent = 'Atlas unavailable';
        this.grid.innerHTML =
          '<div class="atlas__error">아틀라스 데이터를 불러오지 못했습니다. 잠시 후 다시 열어 주세요.</div>';
      }
    })();
    return this.loadPromise;
  }

  private renderTabs(): void {
    if (!this.data) return;
    const counts = this.data.counts.byCategory ?? {};
    const total = this.data.sites.length;
    const tabs: Array<{ id: string; label: string }> = [{ id: 'all', label: `All · ${total}` }];
    const order = this.data.categoryOrder?.length ? this.data.categoryOrder : Object.keys(ERAS);
    for (const cat of order) {
      const n = counts[cat] ?? this.data.sites.filter((s) => s.cat === cat).length;
      tabs.push({ id: cat, label: `${ERAS[cat]?.en ?? this.data.categories?.[cat] ?? cat} · ${n}` });
    }
    this.tabs.innerHTML = tabs
      .map(
        (t) =>
          `<button class="atlas-tab${t.id === this.activeTab ? ' is-active' : ''}" type="button" data-filter="${t.id}" aria-pressed="${t.id === this.activeTab}">${escapeHtml(t.label)}</button>`
      )
      .join('');
    const plates = this.data.counts.plates ?? 0;
    const drawings = this.data.counts.sitesWithDrawing ?? 0;
    this.introMeta.textContent = `WORLD ATLAS · ${total} SITES · ${plates} PLATES · ${drawings} DRAWINGS`;
  }

  private renderCards(): void {
    if (!this.data) return;
    const cards = this.data.sites
      .map((s, i) => {
        const idx = String(i + 1).padStart(2, '0');
        const era = ERAS[s.cat]?.en ?? s.catLabel ?? s.cat;
        const live = LIVE_IDS.has(s.id);
        const points = (s.points ?? []).map((p) => `<li>${escapeHtml(p)}</li>`).join('');
        return `
          <article class="atlas-card${live ? ' is-live' : ''}" data-id="${escapeHtml(s.id)}" data-cat="${escapeHtml(s.cat)}">
            <div class="atlas-card__top">
              <span class="atlas-card__idx">${idx}</span>
              <span class="atlas-card__era">${escapeHtml(era)}<em>${escapeHtml(s.catLabel ?? '')}</em></span>
              <span class="atlas-card__status ${live ? 'is-live' : 'is-soon'}">${live ? 'LIVE' : 'Coming Soon'}</span>
            </div>
            <h3 class="atlas-card__name">${escapeHtml(s.name)}</h3>
            <div class="atlas-card__en">${escapeHtml(s.en)}</div>
            <div class="atlas-card__place">${escapeHtml(s.city)} · ${escapeHtml(s.country)} · ${escapeHtml(s.year)}</div>
            <div class="atlas-card__arch">${escapeHtml(s.arch)}</div>
            <p class="atlas-card__intro">${escapeHtml(s.intro)}</p>
            <div class="atlas-card__detail" hidden>
              <dl class="atlas-card__specs">
                <div><dt>Architect</dt><dd>${escapeHtml(s.arch)}</dd></div>
                ${s.people ? `<div><dt>People</dt><dd>${escapeHtml(s.people)}</dd></div>` : ''}
                ${s.scale ? `<div><dt>Scale</dt><dd>${escapeHtml(s.scale)}</dd></div>` : ''}
                ${s.mood ? `<div><dt>Atmosphere</dt><dd>${escapeHtml(s.mood)}</dd></div>` : ''}
                <div><dt>Plates</dt><dd>${s.plateCount}${s.hasDrawing ? ' · measured drawing' : ''}</dd></div>
              </dl>
              ${points ? `<ul class="atlas-card__points">${points}</ul>` : ''}
            </div>
            <div class="atlas-card__foot">
              <button class="chip-btn" type="button" data-visit aria-pressed="false">Visited</button>
              <button class="chip-btn" type="button" data-save aria-pressed="false">Save</button>
              ${live ? '<button class="chip-btn chip-btn--live" type="button" data-enter>In the Hall →</button>' : ''}
              <button class="chip-btn chip-btn--ghost" type="button" data-details aria-expanded="false">Details +</button>
            </div>
          </article>
        `;
      })
      .join('');
    this.grid.innerHTML = cards;
  }

  private onTabClick(e: MouseEvent): void {
    const btn = (e.target as HTMLElement | null)?.closest<HTMLButtonElement>('[data-filter]');
    if (!btn) return;
    const filter = btn.dataset.filter ?? 'all';
    if (filter === this.activeTab) return;
    this.activeTab = filter;
    this.tabs.querySelectorAll<HTMLButtonElement>('[data-filter]').forEach((b) => {
      const active = b.dataset.filter === filter;
      b.classList.toggle('is-active', active);
      b.setAttribute('aria-pressed', String(active));
    });
    this.applyFilter();
  }

  private applyFilter(): void {
    if (!this.data) return;
    const total = this.data.sites.length;
    let visible = 0;
    this.grid.querySelectorAll<HTMLElement>('.atlas-card').forEach((card) => {
      const show = this.activeTab === 'all' || card.dataset.cat === this.activeTab;
      card.hidden = !show;
      if (show) visible++;
    });
    this.showing.textContent = `Showing ${visible} of ${total} sites`;
  }

  private applyMarks(): void {
    const st = journal.getAtlasState();
    this.grid.querySelectorAll<HTMLElement>('.atlas-card').forEach((card) => {
      const id = card.dataset.id;
      if (!id) return;
      const visit = card.querySelector<HTMLButtonElement>('[data-visit]');
      const save = card.querySelector<HTMLButtonElement>('[data-save]');
      if (visit) {
        const on = st.visited.includes(id);
        visit.classList.toggle('is-active', on);
        visit.setAttribute('aria-pressed', String(on));
      }
      if (save) {
        const on = st.saved.includes(id);
        save.classList.toggle('is-active', on);
        save.setAttribute('aria-pressed', String(on));
      }
    });
    this.marks.textContent = `Visited ${st.visited.length} · Saved ${st.saved.length}`;
  }

  private onGridClick(e: MouseEvent): void {
    const target = e.target as HTMLElement | null;
    if (!target) return;
    const card = target.closest<HTMLElement>('.atlas-card');
    if (!card) return;
    const id = card.dataset.id ?? '';

    const detailsBtn = target.closest<HTMLButtonElement>('[data-details]');
    if (detailsBtn) {
      const detail = card.querySelector<HTMLElement>('.atlas-card__detail');
      if (!detail) return;
      const willOpen = detail.hidden;
      detail.hidden = !willOpen;
      card.classList.toggle('is-expanded', willOpen);
      detailsBtn.setAttribute('aria-expanded', String(willOpen));
      detailsBtn.textContent = willOpen ? 'Details −' : 'Details +';
      return;
    }
    const visitBtn = target.closest<HTMLButtonElement>('[data-visit]');
    if (visitBtn) {
      journal.toggleAtlasVisited(id);
      return;
    }
    const saveBtn = target.closest<HTMLButtonElement>('[data-save]');
    if (saveBtn) {
      journal.toggleAtlasSaved(id);
      return;
    }
    const enterBtn = target.closest<HTMLButtonElement>('[data-enter]');
    if (enterBtn) {
      this.drawers.close();
      this.cb.onEnterHall?.();
    }
  }

  /** Verification helper — returns counts & filter state. */
  getDebugState(): {
    loaded: boolean;
    failed: boolean;
    total: number;
    visible: number;
    activeTab: string;
    liveIds: string[];
    comingSoon: number;
    visited: string[];
    saved: string[];
    links: number;
  } {
    const cards = Array.from(this.grid.querySelectorAll<HTMLElement>('.atlas-card'));
    const liveIds = cards.filter((c) => c.classList.contains('is-live')).map((c) => c.dataset.id ?? '');
    const comingSoon = cards.filter((c) => c.querySelector('.atlas-card__status.is-soon')).length;
    const st = journal.getAtlasState();
    return {
      loaded: !!this.data,
      failed: this.loadFailed,
      total: cards.length,
      visible: cards.filter((c) => !c.hidden).length,
      activeTab: this.activeTab,
      liveIds,
      comingSoon,
      visited: st.visited,
      saved: st.saved,
      links: this.grid.querySelectorAll('a[href]').length
    };
  }
}
