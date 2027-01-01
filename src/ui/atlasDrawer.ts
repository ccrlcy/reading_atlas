/**
 * Reading Atlas — ATLAS · 40 visual archive drawer.
 *
 * Reads the enriched slim copy of the 40-site world libraries/plazas archive
 * (`public/data/libraries.json`) with optimized WebP plates under
 * `public/data/atlas-assets/`, and renders a museum-grade editorial catalog:
 *
 *   · Card grid with 16:10 cover photos, LIVE 3D / COMING SOON / 도면 badges
 *   · Compact scope chips (전체 40 · LIVE 3D · 도면 보유 17), era tabs + search
 *   · Editorial detail sheet: photo gallery with captions & Wikimedia Commons
 *     attribution, dedicated floor-plan viewer (원본 비율 ↔ 확대 보기) for the
 *     17 sites with real measured drawings, architecture/history metadata.
 *
 * George Peabody Library is tagged LIVE; every other space is tagged Coming Soon
 * with zero links to non-existent rooms. Visited/Saved marks persist through
 * game/journal.ts (localStorage `reading_atlas_journal_v1`).
 */
import * as journal from '../game/journal';
import type { DrawerManager, ManagedDrawer } from './drawerManager';

interface AtlasView {
  slot: string;
  kind: 'exterior' | 'interior' | 'drawing';
  label: string;
  src: string;
  w: number;
  h: number;
  author: string;
  lic: string;
  page: string;
}

interface AtlasCover {
  thumb: string;
  full: string;
  w: number;
  h: number;
  fullW: number;
  fullH: number;
  label: string;
  author: string;
  lic: string;
  page: string;
}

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
  hasFloorPlan?: boolean;
  cover?: AtlasCover;
  views?: AtlasView[];
  floorPlan?: AtlasView | null;
}

interface AtlasData {
  schema: string;
  title?: string;
  assetBase?: string;
  licenseNotice?: string;
  counts: {
    sites: number;
    plates?: number;
    sitesWithDrawing?: number;
    sitesWithFloorPlan?: number;
    byCategory?: Record<string, number>;
  };
  categories: Record<string, string>;
  categoryOrder: string[];
  sites: AtlasSite[];
}

export interface AtlasDrawerCallbacks {
  /** "피바디 3D 입장하기" on the LIVE Peabody detail — returns to the 3D scene. */
  onEnterHall?: () => void;
}

const ERAS: Record<string, { en: string; ko: string }> = {
  ancient: { en: 'Ancient', ko: '고대' },
  medieval: { en: 'Medieval / Baroque', ko: '중세·바로크' },
  modern: { en: 'Modern', ko: '근대·현대' },
  philo: { en: 'Philosophy Plaza / Cafe', ko: '철학 광장·카페' }
};

const SLOT_KO: Record<string, string> = {
  exterior: '외관',
  exterior2: '외관 2',
  interior: '내부',
  interior2: '내부 2',
  interior3: '내부 3',
  dome: '돔',
  drawing: '도면'
};

const LIVE_IDS = new Set(['peabody']);

function escapeHtml(text: string): string {
  return String(text ?? '')
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;');
}

/** Resolve a repo-relative asset path against Vite's base ('./' in build, '/' in dev). */
function asset(path: string): string {
  return `${import.meta.env.BASE_URL}${path}`;
}

function hasPlan(site: AtlasSite): boolean {
  return Boolean(site.floorPlan || site.hasFloorPlan || site.hasDrawing);
}

function creditHtml(view: { author: string; lic: string; page: string }): string {
  const author = escapeHtml(view.author || 'Wikimedia Commons');
  const lic = escapeHtml(view.lic || '');
  const link = view.page
    ? ` · <a href="${escapeHtml(view.page)}" target="_blank" rel="noopener noreferrer">Wikimedia Commons <span aria-hidden="true">↗</span></a>`
    : '';
  return `<span class="atlas-credit__author">${author}</span>${lic ? ` · <span class="atlas-credit__lic">${lic}</span>` : ''}${link}`;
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
  private query = '';
  private detailId: string | null = null;
  private activeView = 0;
  private planZoom = false;
  private listScrollTop = 0;
  private sitesById = new Map<string, AtlasSite>();
  private haystacks = new Map<string, string>();

  private body: HTMLElement;
  private listView: HTMLElement;
  private detailView: HTMLElement;
  private grid: HTMLElement;
  private filters: HTMLElement;
  private scope: HTMLElement;
  private tabs: HTMLElement;
  private searchInput: HTMLInputElement;
  private showing: HTMLElement;
  private marks: HTMLElement;
  private introMeta: HTMLElement;
  private emptyState: HTMLElement;

  constructor(root: HTMLElement, drawers: DrawerManager, callbacks: AtlasDrawerCallbacks = {}) {
    this.drawers = drawers;
    this.cb = callbacks;

    const wrap = document.createElement('div');
    wrap.innerHTML = this.template();
    this.element = wrap.firstElementChild as HTMLElement;
    root.appendChild(this.element);

    const q = <T extends HTMLElement>(sel: string): T => this.element.querySelector<T>(sel)!;
    this.body = q('[data-body]');
    this.listView = q('[data-list-view]');
    this.detailView = q('[data-detail-view]');
    this.grid = q('[data-grid]');
    this.filters = q('[data-filters]');
    this.scope = q('[data-scope]');
    this.tabs = q('[data-tabs]');
    this.searchInput = q<HTMLInputElement>('[data-search]');
    this.showing = q('[data-showing]');
    this.marks = q('[data-marks]');
    this.introMeta = q('[data-intro-meta]');
    this.emptyState = q('[data-empty]');

    q<HTMLButtonElement>('[data-close]').addEventListener('click', () => this.drawers.close());
    this.filters.addEventListener('click', (e) => this.onFilterClick(e));
    this.searchInput.addEventListener('input', () => {
      this.query = this.searchInput.value;
      this.applyFilter();
    });
    this.grid.addEventListener('click', (e) => this.onGridClick(e));
    this.grid.addEventListener('keydown', (e) => this.onGridKeyDown(e));
    this.detailView.addEventListener('click', (e) => this.onDetailClick(e));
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
        <div class="atlas__body" data-body>
          <div class="atlas__list" data-list-view>
            <div class="atlas__intro">
              <div class="atlas__plate" data-intro-meta>WORLD ATLAS · 40 SITES</div>
              <h2 class="atlas__title">World Libraries &amp; Philosophy Plazas</h2>
              <p class="atlas__ko">고대 아고라에서 현대 도서관까지 — 세계 40곳의 열람 공간 아카이브</p>
              <div class="atlas__legend">
                <span class="atlas-state atlas-state--live"><em aria-hidden="true"></em>Live in 3D · George Peabody Library</span>
                <span class="atlas-state"><em aria-hidden="true"></em>Coming Soon</span>
                <span class="atlas-state atlas-state--plan"><em aria-hidden="true"></em>도면 보유</span>
                <span class="atlas__marks" data-marks>Visited 0 · Saved 0</span>
              </div>
            </div>
            <div class="atlas__filters" data-filters>
              <div class="atlas__scope" data-scope role="group" aria-label="빠른 필터"></div>
              <label class="atlas__search">
                <svg class="atlas__search-icon" viewBox="0 0 16 16" width="13" height="13" aria-hidden="true" focusable="false">
                  <circle cx="7" cy="7" r="4.6" fill="none" stroke="currentColor" stroke-width="1.3"></circle>
                  <line x1="10.4" y1="10.4" x2="14" y2="14" stroke="currentColor" stroke-width="1.3" stroke-linecap="square"></line>
                </svg>
                <input type="search" data-search placeholder="도서관 · 국가 · 시대 검색" aria-label="아틀라스 검색 (도서관·국가·시대, 영문/한글)" autocomplete="off" spellcheck="false" />
              </label>
              <nav class="atlas__tabs" data-tabs aria-label="Filter sites by era"></nav>
            </div>
            <div class="atlas__meta"><span data-showing>Loading the atlas…</span></div>
            <div class="atlas__grid" data-grid>
              <div class="atlas__loading">Loading the atlas…</div>
            </div>
            <div class="atlas__empty" data-empty hidden>검색 결과가 없습니다 — 다른 검색어나 필터를 시도해 보세요.</div>
          </div>
          <div class="atlas__detail-view" data-detail-view hidden></div>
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
    if (this.detailId) this.closeDetail();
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
        this.sitesById = new Map(json.sites.map((s) => [s.id, s]));
        for (const s of json.sites) {
          const era = ERAS[s.cat];
          const parts = [
            s.name,
            s.en,
            s.city,
            s.country,
            s.year,
            s.arch,
            s.people,
            s.catLabel,
            era?.en ?? '',
            era?.ko ?? ''
          ];
          this.haystacks.set(s.id, parts.join(' ').toLowerCase());
        }
        this.renderFilters();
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

  private renderFilters(): void {
    if (!this.data) return;
    const sites = this.data.sites;
    const total = sites.length;
    const drawings = sites.filter(hasPlan).length;

    this.scope.innerHTML = [
      `<button class="atlas-chip" type="button" data-filter="all" aria-pressed="true">전체 <b>${total}</b></button>`,
      `<button class="atlas-chip atlas-chip--live" type="button" data-filter="live" aria-pressed="false"><em aria-hidden="true"></em>LIVE 3D</button>`,
      `<button class="atlas-chip atlas-chip--plan" type="button" data-filter="floorplan" aria-pressed="false">도면 보유 <b>${drawings}</b></button>`
    ].join('');

    const counts = this.data.counts.byCategory ?? {};
    const order = this.data.categoryOrder?.length ? this.data.categoryOrder : Object.keys(ERAS);
    const tabs: Array<{ id: string; label: string }> = [{ id: 'all', label: `All · ${total}` }];
    for (const cat of order) {
      const n = counts[cat] ?? sites.filter((s) => s.cat === cat).length;
      tabs.push({ id: cat, label: `${ERAS[cat]?.en ?? this.data.categories?.[cat] ?? cat} · ${n}` });
    }
    this.tabs.innerHTML = tabs
      .map(
        (t) =>
          `<button class="atlas-tab${t.id === 'all' ? ' is-active' : ''}" type="button" data-filter="${escapeHtml(t.id)}" aria-pressed="${t.id === 'all'}">${escapeHtml(t.label)}</button>`
      )
      .join('');

    const plates = this.data.counts.plates ?? 0;
    this.introMeta.textContent = `WORLD ATLAS · ${total} SITES · ${plates} PLATES · ${drawings} FLOOR PLANS`;
  }

  private renderCards(): void {
    if (!this.data) return;
    const cards = this.data.sites
      .map((s, i) => {
        const idx = String(i + 1).padStart(2, '0');
        const era = ERAS[s.cat]?.en ?? s.catLabel ?? s.cat;
        const live = LIVE_IDS.has(s.id);
        const plan = hasPlan(s);
        const cover = s.cover;
        const img = cover
          ? `<img class="atlas-card__img" src="${escapeHtml(asset(cover.thumb))}" alt="${escapeHtml(
              `${s.name} — ${cover.label}`
            )}" width="${cover.w}" height="${cover.h}" loading="lazy" decoding="async" />`
          : '';
        return `
          <article class="atlas-card${live ? ' is-live' : ''}" data-id="${escapeHtml(s.id)}" data-cat="${escapeHtml(s.cat)}">
            <div class="atlas-card__cover">
              ${img}
              <span class="atlas-card__idx">${idx}</span>
              <div class="atlas-card__badges">
                <span class="atlas-card__status ${live ? 'is-live' : 'is-soon'}">${live ? 'LIVE 3D' : 'COMING SOON'}</span>
                ${plan ? '<span class="atlas-card__plan">도면</span>' : ''}
              </div>
            </div>
            <div class="atlas-card__body">
              <div class="atlas-card__top">
                <span class="atlas-card__era">${escapeHtml(era)}<em>${escapeHtml(s.catLabel ?? '')}</em></span>
              </div>
              <h3 class="atlas-card__name">${escapeHtml(s.name)}</h3>
              <div class="atlas-card__en">${escapeHtml(s.en)}</div>
              <div class="atlas-card__place">${escapeHtml(s.city)} · ${escapeHtml(s.country)} · ${escapeHtml(s.year)}</div>
              <div class="atlas-card__arch" title="${escapeHtml(s.arch)}">${escapeHtml(s.arch)}</div>
              <div class="atlas-card__foot">
                <button class="chip-btn" type="button" data-visit aria-pressed="false">Visited</button>
                <button class="chip-btn" type="button" data-save aria-pressed="false">Save</button>
                <button class="chip-btn chip-btn--ghost" type="button" data-details aria-expanded="false">열람 <span aria-hidden="true">→</span></button>
              </div>
            </div>
          </article>
        `;
      })
      .join('');
    this.grid.innerHTML = cards;
  }

  public setFilter(filter: string): void {
    this.activeTab = filter;
    this.syncFilterButtons();
    this.applyFilter();
  }

  public setQuery(text: string): void {
    this.query = text;
    this.searchInput.value = text;
    this.applyFilter();
  }

  private onFilterClick(e: MouseEvent): void {
    const btn = (e.target as HTMLElement | null)?.closest<HTMLButtonElement>('[data-filter]');
    if (!btn) return;
    const filter = btn.dataset.filter ?? 'all';
    if (filter === this.activeTab) return;
    this.activeTab = filter;
    this.syncFilterButtons();
    this.applyFilter();
  }

  private syncFilterButtons(): void {
    this.filters.querySelectorAll<HTMLButtonElement>('[data-filter]').forEach((b) => {
      const active = b.dataset.filter === this.activeTab;
      b.classList.toggle('is-active', active);
      b.setAttribute('aria-pressed', String(active));
    });
  }

  private applyFilter(): void {
    if (!this.data) return;
    const total = this.data.sites.length;
    const q = this.query.trim().toLowerCase();
    let visible = 0;
    this.grid.querySelectorAll<HTMLElement>('.atlas-card').forEach((card) => {
      const id = card.dataset.id ?? '';
      const site = this.sitesById.get(id);
      const cat = card.dataset.cat ?? '';
      let match = true;
      if (this.activeTab === 'live') match = LIVE_IDS.has(id);
      else if (this.activeTab === 'floorplan') match = Boolean(site && hasPlan(site));
      else if (this.activeTab !== 'all') match = cat === this.activeTab;
      const matchQuery = !q || (this.haystacks.get(id) ?? '').includes(q);
      const show = match && matchQuery;
      card.hidden = !show;
      if (show) visible++;
    });
    this.emptyState.hidden = visible > 0;
    this.showing.textContent = q
      ? `Showing ${visible} of ${total} sites · “${this.query.trim()}”`
      : `Showing ${visible} of ${total} sites`;
  }

  private applyMarks(): void {
    const st = journal.getAtlasState();
    this.element.querySelectorAll<HTMLElement>('.atlas-card').forEach((card) => {
      const id = card.dataset.id;
      if (!id) return;
      this.syncMarkButtons(card, id, st);
    });
    if (this.detailId) this.syncMarkButtons(this.detailView, this.detailId, st);
    this.marks.textContent = `Visited ${st.visited.length} · Saved ${st.saved.length}`;
  }

  private syncMarkButtons(scope: HTMLElement, id: string, st: { visited: string[]; saved: string[] }): void {
    const visit = scope.querySelector<HTMLButtonElement>('[data-visit]');
    const save = scope.querySelector<HTMLButtonElement>('[data-save]');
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
  }

  private onGridClick(e: MouseEvent): void {
    const target = e.target as HTMLElement | null;
    if (!target) return;
    const card = target.closest<HTMLElement>('.atlas-card');
    if (!card) return;
    const id = card.dataset.id ?? '';
    if (target.closest('[data-visit]')) {
      journal.toggleAtlasVisited(id);
      return;
    }
    if (target.closest('[data-save]')) {
      journal.toggleAtlasSaved(id);
      return;
    }
    this.openDetail(id);
  }

  private onGridKeyDown(e: KeyboardEvent): void {
    if (e.key !== 'Enter' && e.key !== ' ') return;
    const target = e.target as HTMLElement | null;
    if (!target || target.closest('button, a, input')) return;
    const card = target.closest<HTMLElement>('.atlas-card');
    if (!card?.dataset.id) return;
    e.preventDefault();
    this.openDetail(card.dataset.id);
  }

  /* ---------------- Detail sub-view ---------------- */

  public openDetail(id: string): void {
    const site = this.sitesById.get(id);
    if (!site || !this.data) return;
    if (!this.detailId) this.listScrollTop = this.body.scrollTop;
    this.detailId = id;
    this.activeView = 0;
    this.planZoom = false;
    this.detailView.innerHTML = this.detailTemplate(site);
    this.listView.hidden = true;
    this.detailView.hidden = false;
    this.element.classList.add('is-detail');
    this.body.scrollTop = 0;
    this.applyMarks();
    const back = this.detailView.querySelector<HTMLButtonElement>('[data-detail-back]');
    back?.focus({ preventScroll: true });
  }

  public closeDetail(): void {
    if (!this.detailId) return;
    this.detailId = null;
    this.detailView.hidden = true;
    this.detailView.innerHTML = '';
    this.listView.hidden = false;
    this.element.classList.remove('is-detail');
    this.body.scrollTop = this.listScrollTop;
  }

  private galleryViews(site: AtlasSite): AtlasView[] {
    if (site.views && site.views.length) return site.views;
    if (site.cover) {
      return [
        {
          slot: 'exterior',
          kind: 'exterior',
          label: site.cover.label,
          src: site.cover.full,
          w: site.cover.fullW,
          h: site.cover.fullH,
          author: site.cover.author,
          lic: site.cover.lic,
          page: site.cover.page
        }
      ];
    }
    return [];
  }

  private detailTemplate(site: AtlasSite): string {
    const total = this.data?.sites.length ?? 40;
    const idx = String((this.data?.sites.findIndex((s) => s.id === site.id) ?? 0) + 1).padStart(2, '0');
    const live = LIVE_IDS.has(site.id);
    const plan = site.floorPlan ?? null;
    const views = this.galleryViews(site);
    const current = views[this.activeView] ?? views[0];
    const era = ERAS[site.cat]?.en ?? site.catLabel ?? site.cat;
    const points = (site.points ?? []).map((p) => `<li>${escapeHtml(p)}</li>`).join('');

    const CTA = live
      ? `<button class="atlas-detail__cta" type="button" data-enter>피바디 3D 입장하기 <span aria-hidden="true">→</span></button>`
      : `<div class="atlas-detail__soon"><b>COMING SOON</b><span>이 공간의 3D 열람실은 준비 중입니다. 아카이브 도판과 도면으로 먼저 둘러보세요.</span></div>`;

    const switcher = views
      .map(
        (v, i) => `
          <button class="atlas-gallery__thumb${i === this.activeView ? ' is-active' : ''}" type="button" data-view-index="${i}" aria-pressed="${i === this.activeView}" title="${escapeHtml(v.label)}">
            <img src="${escapeHtml(asset(v.src))}" alt="" width="${v.w}" height="${v.h}" loading="lazy" decoding="async" />
            <span>${escapeHtml(SLOT_KO[v.slot] ?? v.slot)}</span>
          </button>`
      )
      .join('');

    const planBlock = plan
      ? `
        <section class="atlas-plan" data-plan-section aria-label="실측 도면">
          <div class="atlas-plan__head">
            <div class="atlas-plan__titles">
              <span class="atlas-plan__kicker">FLOOR PLAN <i aria-hidden="true"></i> 실측 도면</span>
              <h3 class="atlas-plan__label">${escapeHtml(plan.label.replace(/^도면\s*·\s*/, ''))}</h3>
            </div>
            <div class="atlas-plan__seg" role="group" aria-label="도면 보기 방식">
              <button class="atlas-plan__seg-btn is-active" type="button" data-plan-view="fit" aria-pressed="true">원본 비율</button>
              <button class="atlas-plan__seg-btn" type="button" data-plan-view="zoom" aria-pressed="false">확대 보기</button>
            </div>
          </div>
          <div class="atlas-plan__frame" data-plan-frame>
            <img class="atlas-plan__img" data-plan-img src="${escapeHtml(asset(plan.src))}" alt="${escapeHtml(
              `${site.name} — ${plan.label}`
            )}" width="${plan.w}" height="${plan.h}" decoding="async" />
          </div>
          <div class="atlas-plan__credit atlas-credit">${creditHtml(plan)}</div>
        </section>`
      : '';

    return `
      <div class="atlas-detail" data-detail-site="${escapeHtml(site.id)}">
        <div class="atlas-detail__bar">
          <button class="atlas-detail__back" type="button" data-detail-back><span aria-hidden="true">←</span> 목록으로</button>
          <span class="atlas-detail__count">PLATE ${idx} / ${total}</span>
        </div>
        <header class="atlas-detail__head">
          <div class="atlas-detail__kicker">${escapeHtml(era)} <i aria-hidden="true"></i> ${escapeHtml(site.catLabel ?? '')}</div>
          <h2 class="atlas-detail__name">${escapeHtml(site.name)}</h2>
          <div class="atlas-detail__en">${escapeHtml(site.en)}</div>
          <div class="atlas-detail__place">${escapeHtml(site.city)} · ${escapeHtml(site.country)} · ${escapeHtml(site.year)}</div>
          <div class="atlas-detail__badges">
            <span class="atlas-card__status ${live ? 'is-live' : 'is-soon'}">${live ? 'LIVE 3D' : 'COMING SOON'}</span>
            ${plan ? '<span class="atlas-card__plan">도면</span>' : ''}
          </div>
        </header>
        ${CTA}
        <div class="atlas-media${plan ? ' atlas-media--spread' : ''}">
          <section class="atlas-gallery" aria-label="도판 갤러리">
            <figure class="atlas-gallery__stage">
              <img data-gallery-img src="${escapeHtml(asset(current.src))}" alt="${escapeHtml(
                `${site.name} — ${current.label}`
              )}" width="${current.w}" height="${current.h}" decoding="async" />
            </figure>
            <div class="atlas-gallery__switcher" role="group" aria-label="도판 선택">${switcher}</div>
            <div class="atlas-gallery__caption">
              <span class="atlas-gallery__label" data-gallery-label>${escapeHtml(current.label)}</span>
              <span class="atlas-gallery__credit atlas-credit" data-gallery-credit>${creditHtml(current)}</span>
            </div>
          </section>
          ${planBlock}
        </div>
        <div class="atlas-detail__actions">
          <button class="chip-btn" type="button" data-visit aria-pressed="false">Visited</button>
          <button class="chip-btn" type="button" data-save aria-pressed="false">Save</button>
        </div>
        <section class="atlas-detail__story">
          <p class="atlas-detail__intro">${escapeHtml(site.intro)}</p>
        </section>
        <dl class="atlas-detail__specs">
          <div><dt>Era</dt><dd>${escapeHtml(site.year)} · ${escapeHtml(era)} (${escapeHtml(site.catLabel ?? '')})</dd></div>
          <div><dt>Location</dt><dd>${escapeHtml(site.city)} · ${escapeHtml(site.country)}</dd></div>
          <div><dt>Architect</dt><dd>${escapeHtml(site.arch)}</dd></div>
          ${site.people ? `<div><dt>People</dt><dd>${escapeHtml(site.people)}</dd></div>` : ''}
          ${site.scale ? `<div><dt>Scale</dt><dd>${escapeHtml(site.scale)}</dd></div>` : ''}
          ${site.mood ? `<div><dt>Atmosphere</dt><dd>${escapeHtml(site.mood)}</dd></div>` : ''}
          <div><dt>Plates</dt><dd>${site.plateCount}점${plan ? ' · 실측 도면 포함' : ''}</dd></div>
        </dl>
        ${
          points
            ? `<section class="atlas-detail__points"><h3 class="atlas-detail__sub">Architectural highlights <i aria-hidden="true"></i> 건축 포인트</h3><ul>${points}</ul></section>`
            : ''
        }
        <div class="atlas-detail__foot">
          <button class="atlas-detail__back" type="button" data-detail-back><span aria-hidden="true">←</span> 목록으로</button>
          <span class="atlas-detail__source">자료 · Wikimedia Commons (CC / Public Domain)</span>
        </div>
      </div>
    `;
  }

  private onDetailClick(e: MouseEvent): void {
    const target = e.target as HTMLElement | null;
    if (!target || !this.detailId) return;

    if (target.closest('[data-detail-back]')) {
      this.closeDetail();
      return;
    }
    if (target.closest('[data-enter]')) {
      this.drawers.close();
      this.cb.onEnterHall?.();
      return;
    }
    if (target.closest('[data-visit]')) {
      journal.toggleAtlasVisited(this.detailId);
      return;
    }
    if (target.closest('[data-save]')) {
      journal.toggleAtlasSaved(this.detailId);
      return;
    }
    const viewBtn = target.closest<HTMLElement>('[data-view-index]');
    if (viewBtn) {
      const i = Number(viewBtn.dataset.viewIndex);
      if (Number.isFinite(i)) this.setGalleryView(i);
      return;
    }
    const planBtn = target.closest<HTMLElement>('[data-plan-view]');
    if (planBtn) {
      this.setPlanZoom(planBtn.dataset.planView === 'zoom');
      return;
    }
    if (target.closest('[data-plan-img]')) {
      // Tapping the drawing itself toggles between fit (원본 비율) and 1:1 zoom (확대 보기).
      this.setPlanZoom(!this.planZoom);
      return;
    }
  }

  public setGalleryView(index: number): void {
    const site = this.detailId ? this.sitesById.get(this.detailId) : null;
    if (!site) return;
    const views = this.galleryViews(site);
    if (index < 0 || index >= views.length) return;
    this.activeView = index;
    const v = views[index];
    const img = this.detailView.querySelector<HTMLImageElement>('[data-gallery-img]');
    if (img) {
      img.src = asset(v.src);
      img.alt = `${site.name} — ${v.label}`;
      img.width = v.w;
      img.height = v.h;
      img.classList.remove('is-switching');
      // restart the subtle cross-fade
      void img.offsetWidth;
      img.classList.add('is-switching');
    }
    const label = this.detailView.querySelector<HTMLElement>('[data-gallery-label]');
    if (label) label.textContent = v.label;
    const credit = this.detailView.querySelector<HTMLElement>('[data-gallery-credit]');
    if (credit) credit.innerHTML = creditHtml(v);
    this.detailView.querySelectorAll<HTMLElement>('[data-view-index]').forEach((b) => {
      const active = Number(b.dataset.viewIndex) === index;
      b.classList.toggle('is-active', active);
      b.setAttribute('aria-pressed', String(active));
    });
  }

  public setPlanZoom(zoom: boolean): void {
    this.planZoom = zoom;
    const frame = this.detailView.querySelector<HTMLElement>('[data-plan-frame]');
    if (frame) {
      frame.classList.toggle('is-zoom', zoom);
      frame.scrollTop = 0;
      frame.scrollLeft = 0;
    }
    this.detailView.querySelectorAll<HTMLElement>('[data-plan-view]').forEach((b) => {
      const active = (b.dataset.planView === 'zoom') === zoom;
      b.classList.toggle('is-active', active);
      b.setAttribute('aria-pressed', String(active));
    });
  }

  /** Verification helper — returns counts, filter & detail state. */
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
    query: string;
    thumbnails: number;
    floorPlanBadges: number;
    detailOpen: boolean;
    detailSite: string | null;
    detailViews: number;
    detailHasPlan: boolean;
    planZoom: boolean;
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
      links: this.grid.querySelectorAll('a[href]').length,
      query: this.query.trim(),
      thumbnails: this.grid.querySelectorAll('.atlas-card__img').length,
      floorPlanBadges: this.grid.querySelectorAll('.atlas-card__plan').length,
      detailOpen: !!this.detailId && !this.detailView.hidden,
      detailSite: this.detailId,
      detailViews: this.detailView.querySelectorAll('[data-view-index]').length,
      detailHasPlan: !!this.detailView.querySelector('[data-plan-section]'),
      planZoom: !!this.detailView.querySelector('[data-plan-frame].is-zoom')
    };
  }
}
