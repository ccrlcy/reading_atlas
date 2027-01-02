/**
 * Reading Atlas — Editorial Discovery Paper Card (PR #18).
 *
 * Shown when a visitor inspects a 3D discovery object in the Peabody atrium.
 * Renders as a warm archival card with provenance, reflection note, and a
 * quiet collected stamp marker.
 */
import { getDiscoveryById } from '../exploration/catalog';
import { recordDiscovery } from '../exploration/explorationStore';
import type { DrawerManager, ManagedDrawer } from './drawerManager';

export interface DiscoveryCardCallbacks {
  onOpenStudy: () => void;
  onOpenQuote?: (quoteId: string) => void;
}

export class DiscoveryCard implements ManagedDrawer {
  readonly id = 'discovery';
  readonly element: HTMLElement;
  private readonly drawers: DrawerManager;
  private readonly cb: DiscoveryCardCallbacks;
  private activeLinkedQuoteId: string | null = null;

  private kickerEl: HTMLElement;
  private titleKoEl: HTMLElement;
  private titleEnEl: HTMLElement;
  private bodyKoEl: HTMLElement;
  private bodyEnEl: HTMLElement;
  private sourceEl: HTMLElement;
  private stampEl: HTMLElement;
  private openQuoteBtn: HTMLButtonElement;

  constructor(root: HTMLElement, drawers: DrawerManager, callbacks: DiscoveryCardCallbacks) {
    this.drawers = drawers;
    this.cb = callbacks;

    const wrap = document.createElement('div');
    wrap.innerHTML = `
      <aside class="sheet discovery-card" id="discovery-card" aria-hidden="true" aria-label="Discovery Record">
        <div class="sheet__head">
          <span class="sheet__kicker" data-kicker>DISCOVERY</span>
          <button class="sheet__close" type="button" data-close aria-label="Close Discovery">×</button>
        </div>
        <div class="discovery-card__body">
          <div class="discovery-card__stamp" data-stamp>NEW DISCOVERY · 수집됨</div>
          <h2 class="discovery-card__title" data-title-ko></h2>
          <p class="discovery-card__subtitle" data-title-en></p>
          <div class="discovery-card__rule"></div>
          <p class="discovery-card__text-ko" data-body-ko></p>
          <p class="discovery-card__text-en" data-body-en></p>
          <p class="discovery-card__source" data-source></p>
          <div class="discovery-card__actions">
            <button class="discovery-card__btn is-primary" type="button" data-open-study>MY STUDY에서 보기</button>
            <button class="discovery-card__btn" type="button" data-open-quote hidden>원문 책 열기</button>
          </div>
        </div>
      </aside>
    `;
    this.element = wrap.firstElementChild as HTMLElement;
    root.appendChild(this.element);

    const q = <T extends HTMLElement>(sel: string): T => this.element.querySelector<T>(sel)!;
    this.kickerEl = q('[data-kicker]');
    this.titleKoEl = q('[data-title-ko]');
    this.titleEnEl = q('[data-title-en]');
    this.bodyKoEl = q('[data-body-ko]');
    this.bodyEnEl = q('[data-body-en]');
    this.sourceEl = q('[data-source]');
    this.stampEl = q('[data-stamp]');
    this.openQuoteBtn = q<HTMLButtonElement>('[data-open-quote]');

    q<HTMLButtonElement>('[data-close]').addEventListener('click', () => this.drawers.close());
    q<HTMLButtonElement>('[data-open-study]').addEventListener('click', () => {
      this.cb.onOpenStudy();
    });
    this.openQuoteBtn.addEventListener('click', () => {
      if (this.activeLinkedQuoteId && this.cb.onOpenQuote) {
        this.cb.onOpenQuote(this.activeLinkedQuoteId);
      }
    });
  }

  openDiscovery(discoveryId: string): boolean {
    const item = getDiscoveryById(discoveryId);
    if (!item) return false;
    const res = recordDiscovery(discoveryId);
    this.kickerEl.textContent = `DISCOVERY · ${item.kind}`;
    this.titleKoEl.textContent = item.titleKo;
    this.titleEnEl.textContent = item.title;
    this.bodyKoEl.textContent = item.bodyKo;
    this.bodyEnEl.textContent = item.bodyEn;
    this.sourceEl.textContent = item.source;
    this.stampEl.textContent = res?.created
      ? 'RECORDED · MY STUDY에 새로 보관됨'
      : 'ALREADY COLLECTED · 이미 발견한 기록';
    this.stampEl.classList.toggle('is-new', !!res?.created);

    this.activeLinkedQuoteId = item.linkedQuoteId ?? null;
    this.openQuoteBtn.hidden = !this.activeLinkedQuoteId || !this.cb.onOpenQuote;

    this.drawers.open('discovery');
    return true;
  }

  private openState = false;

  isOpen(): boolean {
    return this.openState;
  }

  open(): void {
    this.openState = true;
    this.element.classList.add('is-open');
    this.element.setAttribute('aria-hidden', 'false');
  }

  close(): void {
    this.openState = false;
    this.element.classList.remove('is-open');
    this.element.setAttribute('aria-hidden', 'true');
  }
}
