import {
  FURNITURE_CATEGORIES,
  FURNITURE_CATALOG,
  type FurnitureSpec
} from '../library/FurnitureCatalog';
import type { FurnitureCategory, FurnitureType } from '../library/LibrarySpace';

export class FurniturePanel {
  readonly el: HTMLElement;
  private activeCategory: 'all' | FurnitureCategory = 'all';
  private listEl!: HTMLElement;
  private tabBtns: HTMLButtonElement[] = [];
  private readonly onSelectAdd: (type: FurnitureType) => void;

  constructor(onSelectAdd: (type: FurnitureType) => void) {
    this.onSelectAdd = onSelectAdd;
    this.el = document.createElement('aside');
    this.el.className = 'pl-panel pl-panel--left';
    this.el.setAttribute('aria-label', 'Furniture catalog');
    this.el.innerHTML = this.template();

    this.listEl = this.el.querySelector<HTMLElement>('[data-fp-list]')!;
    this.tabBtns = Array.from(this.el.querySelectorAll<HTMLButtonElement>('[data-fp-cat]'));
    this.tabBtns.forEach((btn) => {
      btn.addEventListener('click', () => {
        this.activeCategory = (btn.dataset.fpCat as 'all' | FurnitureCategory) || 'all';
        this.render();
      });
    });

    this.render();
  }

  private template(): string {
    const tabsHtml = FURNITURE_CATEGORIES.map(
      (c) =>
        `<button class="pl-cat-btn${c.id === 'all' ? ' is-active' : ''}" type="button" data-fp-cat="${c.id}">${c.labelKo}</button>`
    ).join('');

    return `
      <div class="pl-panel__head">
        <span>FURNITURE CATALOG</span>
        <span class="pl-panel__sub">탭하여 배치</span>
      </div>
      <div class="pl-cat-row" role="tablist">${tabsHtml}</div>
      <div class="pl-catalog-list" data-fp-list></div>
    `;
  }

  private previewSvg(spec: FurnitureSpec): string {
    switch (spec.category) {
      case 'storage':
        return '<svg viewBox="0 0 32 32" width="24" height="24" fill="none" stroke="currentColor" stroke-width="1.5"><rect x="6" y="4" width="20" height="24"/><line x1="6" y1="12" x2="26" y2="12"/><line x1="6" y1="20" x2="26" y2="20"/></svg>';
      case 'desk':
        return '<svg viewBox="0 0 32 32" width="24" height="24" fill="none" stroke="currentColor" stroke-width="1.5"><rect x="4" y="10" width="24" height="4"/><line x1="7" y1="14" x2="7" y2="26"/><line x1="25" y1="14" x2="25" y2="26"/></svg>';
      case 'seating':
        return '<svg viewBox="0 0 32 32" width="24" height="24" fill="none" stroke="currentColor" stroke-width="1.5"><path d="M8 7h16v10H8z"/><rect x="6" y="17" width="20" height="5"/><line x1="8" y1="22" x2="8" y2="27"/><line x1="24" y1="22" x2="24" y2="27"/></svg>';
      case 'lighting':
        return '<svg viewBox="0 0 32 32" width="24" height="24" fill="none" stroke="currentColor" stroke-width="1.5"><polygon points="10,6 22,6 25,14 7,14"/><line x1="16" y1="14" x2="16" y2="26"/><line x1="11" y1="26" x2="21" y2="26"/></svg>';
      default:
        return '<svg viewBox="0 0 32 32" width="24" height="24" fill="none" stroke="currentColor" stroke-width="1.5"><circle cx="16" cy="14" r="7"/><line x1="16" y1="21" x2="16" y2="27"/><line x1="11" y1="27" x2="21" y2="27"/></svg>';
    }
  }

  private render(): void {
    this.tabBtns.forEach((btn) => {
      btn.classList.toggle('is-active', btn.dataset.fpCat === this.activeCategory);
    });

    const items =
      this.activeCategory === 'all'
        ? FURNITURE_CATALOG
        : FURNITURE_CATALOG.filter((f) => f.category === this.activeCategory);

    this.listEl.innerHTML = items
      .map(
        (f) => `
        <button class="pl-item-btn" type="button" data-add-furniture="${f.type}">
          <span class="pl-item-icon">${this.previewSvg(f)}</span>
          <span class="pl-item-meta">
            <strong>${f.nameKo}</strong>
            <small>${f.name} · ${f.width}×${f.depth}m</small>
          </span>
        </button>
      `
      )
      .join('');

    this.listEl.querySelectorAll<HTMLButtonElement>('[data-add-furniture]').forEach((btn) => {
      btn.addEventListener('click', () => {
        this.onSelectAdd(btn.dataset.addFurniture as FurnitureType);
      });
    });
  }
}
