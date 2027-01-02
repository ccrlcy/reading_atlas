/**
 * Reading Atlas — Editorial Exhibition Reader (PR #15).
 *
 * A calm reading sheet opened by clicking / tapping an exhibited object in the 3D
 * room (cloth-bound book on a shelf, framed writing on a wall, open manuscript on
 * the lectern) or from `미리보기` in the exhibition manager.
 *
 * Shows the full title, kind badge, exhibition type, byline (anonymous author
 * label), updated date / version, source quote & attribution and the full body in
 * a scrollable editorial column (long essays and reviews scroll smoothly).
 */
import { kindMeta } from '../creator/types';
import { listCustomCollectionsForSpace } from '../exhibition/collectionStore';
import {
  effectiveDisplayKind,
  effectivePrivacy,
  exhibitionCollectionMeta,
  exhibitionDisplayKindMeta,
  privacyLabelKo,
  type ExhibitionDisplayItem
} from '../exhibition/types';
import type { DrawerManager, ManagedDrawer } from './drawerManager';

export interface ExhibitionReaderOpenOptions {
  spaceName?: string;
}

export interface ExhibitionReaderDebugState {
  open: boolean;
  exhibitionId: string | null;
  title: string;
  kind: string;
  exhibitionType: string;
  slotKey: string;
  visibility: string;
  authorLabel: string;
  bodyLength: number;
  sourceCount: number;
  spaceName: string;
}

function escapeHtml(text: string): string {
  return text
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;');
}

function formatDate(iso: string): string {
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return iso.slice(0, 10);
  const pad = (n: number): string => String(n).padStart(2, '0');
  return `${d.getFullYear()}.${pad(d.getMonth() + 1)}.${pad(d.getDate())} ${pad(d.getHours())}:${pad(d.getMinutes())}`;
}

function paragraphsHtml(body: string): string {
  const parts = body
    .replace(/\r\n?/g, '\n')
    .split(/\n+/)
    .map((p) => p.trim())
    .filter(Boolean);
  if (parts.length === 0) return '<p class="exreader__empty-body">본문이 비어 있습니다.</p>';
  return parts.map((p) => `<p>${escapeHtml(p)}</p>`).join('');
}

export class ExhibitionReaderDrawer implements ManagedDrawer {
  readonly id = 'exhibition-reader';
  readonly element: HTMLElement;
  private readonly drawers: DrawerManager;
  private openState = false;
  private current: ExhibitionDisplayItem | null = null;
  private spaceName = '';

  private readonly bodyEl: HTMLElement;

  constructor(root: HTMLElement, drawers: DrawerManager) {
    this.drawers = drawers;

    const wrap = document.createElement('div');
    wrap.innerHTML = `
      <aside class="sheet exreader" id="exhibition-reader" aria-hidden="true" aria-label="Exhibition Reader">
        <div class="sheet__head">
          <span class="sheet__kicker">Exhibition Reader<span class="sheet__dot"></span>전시 감상</span>
          <button class="sheet__close" type="button" data-exreader-close aria-label="Close Exhibition Reader">×</button>
        </div>
        <div class="exreader__body" data-exreader-scroll>
          <div class="exreader__content" data-exreader-content></div>
        </div>
      </aside>
    `;
    this.element = wrap.firstElementChild as HTMLElement;
    root.appendChild(this.element);

    this.bodyEl = this.element.querySelector<HTMLElement>('[data-exreader-content]')!;
    this.element.querySelector('[data-exreader-close]')?.addEventListener('click', () => this.drawers.close());
  }

  isOpen(): boolean {
    return this.openState;
  }

  open(): void {
    this.openState = true;
    this.element.classList.add('is-open');
    this.element.setAttribute('aria-hidden', 'false');
    const scroll = this.element.querySelector<HTMLElement>('[data-exreader-scroll]');
    if (scroll) scroll.scrollTop = 0;
  }

  close(): void {
    if (!this.openState) return;
    this.openState = false;
    this.element.classList.remove('is-open');
    this.element.setAttribute('aria-hidden', 'true');
  }

  /** Renders the given exhibition item (live-joined creation) and marks it current. */
  setItem(item: ExhibitionDisplayItem, opts: ExhibitionReaderOpenOptions = {}): void {
    this.current = item;
    this.spaceName = opts.spaceName ?? '';
    this.render();
  }

  private render(): void {
    const item = this.current;
    if (!item) {
      this.bodyEl.innerHTML = '';
      return;
    }
    const { exhibition, creation, authorLabel } = item;
    const dKind = effectiveDisplayKind(exhibition);
    const typeMeta = exhibitionDisplayKindMeta(dKind);
    const customCols = listCustomCollectionsForSpace(exhibition.spaceId);
    const colMeta = exhibitionCollectionMeta(exhibition.collectionTag, customCols, exhibition.collectionTitle);
    const privacy = effectivePrivacy(exhibition);
    const visLabel = privacyLabelKo(privacy);

    if (!creation) {
      this.bodyEl.innerHTML = `
        <div class="exreader__plate">
          <span class="exreader__typebadge">${escapeHtml(typeMeta.labelKo)} 전시</span>
          <span class="exreader__collection">${escapeHtml(colMeta.labelKo)}</span>
          <span class="exreader__vis">${escapeHtml(visLabel)}</span>
        </div>
        <h2 class="exreader__title" data-exreader-title>원본 글을 찾을 수 없습니다</h2>
        <p class="exreader__note">CREATOR STUDIO에서 삭제되었거나 아직 이 기기에 동기화되지 않은 글입니다. 전시 자리만 남아 있습니다.</p>
      `;
      return;
    }

    const kind = kindMeta(creation.kind);
    const sourceHtml = creation.sources
      .slice(0, 3)
      .map((src) => {
        const attribution = [src.authorName, src.bookTitle].filter(Boolean).join(' · ');
        return `
          <blockquote class="exreader__source">
            ${src.excerpt ? `<p class="exreader__quote">“${escapeHtml(src.excerpt)}”</p>` : ''}
            ${attribution ? `<footer class="exreader__attribution">— ${escapeHtml(attribution)}</footer>` : ''}
          </blockquote>
        `;
      })
      .join('');

    this.bodyEl.innerHTML = `
      <div class="exreader__plate">
        <span class="exreader__kind" data-exreader-kind="${creation.kind}">${escapeHtml(kind.labelKo)}<em>${escapeHtml(kind.labelEn)}</em></span>
        <span class="exreader__typebadge" data-exreader-type="${dKind}">${escapeHtml(typeMeta.labelKo)} 전시</span>
        <span class="exreader__collection">${escapeHtml(colMeta.labelKo)}</span>
        <span class="exreader__vis" data-exreader-vis="${privacy}">${escapeHtml(visLabel)}</span>
      </div>
      <h2 class="exreader__title" data-exreader-title>${escapeHtml(creation.title || '제목 없는 글')}</h2>
      <div class="exreader__byline">
        <span data-exreader-author>지은이 · ${escapeHtml(authorLabel)}</span>
        <span class="exreader__sep">·</span>
        <span data-exreader-date>v${creation.currentVersion} · ${escapeHtml(formatDate(creation.updatedAt))}</span>
      </div>
      <div class="exreader__rule" aria-hidden="true"></div>
      ${sourceHtml ? `<section class="exreader__sources" aria-label="출처">${sourceHtml}</section>` : ''}
      <article class="exreader__text" data-exreader-body>${paragraphsHtml(creation.body)}</article>
      <p class="exreader__note">${
        this.spaceName ? `‘${escapeHtml(this.spaceName)}’의 ` : ''
      }${escapeHtml(typeMeta.labelKo)}에 전시된 글입니다. 원본은 CREATOR STUDIO에 그대로 보관되어 있습니다.</p>
    `;
  }

  getDebugState(): ExhibitionReaderDebugState {
    const item = this.current;
    return {
      open: this.openState,
      exhibitionId: item?.exhibition.id ?? null,
      title: item?.creation?.title ?? '',
      kind: item?.creation?.kind ?? '',
      exhibitionType: item?.exhibition.exhibitionType ?? '',
      slotKey: item?.exhibition.slotKey ?? '',
      visibility: item?.exhibition.visibility ?? '',
      authorLabel: item?.authorLabel ?? '',
      bodyLength: item?.creation?.body.length ?? 0,
      sourceCount: item?.creation?.sources.length ?? 0,
      spaceName: this.spaceName
    };
  }
}
