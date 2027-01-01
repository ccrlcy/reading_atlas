/**
 * Reading Atlas — single-drawer coordinator for the editorial sheets
 * (Dossier, Classic Reader, My Study, Atlas · 40).
 *
 * Only one sheet is open at a time; the shared scrim, Escape key and scrim
 * click all route through here so the overlays never fight each other.
 */
export interface ManagedDrawer {
  id: string;
  open(): void;
  close(): void;
  isOpen(): boolean;
}

export type DrawerListener = (id: string | null) => void;

export class DrawerManager {
  private readonly drawers = new Map<string, ManagedDrawer>();
  private readonly listeners = new Set<DrawerListener>();
  private readonly scrim: HTMLElement;
  private activeId: string | null = null;
  /** Timestamp of the last open() — ignores the synthetic click that follows a touch tap. */
  private openedAt = 0;

  constructor(scrim: HTMLElement) {
    this.scrim = scrim;
    this.scrim.addEventListener('click', (e) => {
      /*
       * On touch devices a tap on the 3D canvas opens a sheet on `pointerup`; the
       * browser then dispatches a compatibility `click` at the same point, which now
       * lands on the freshly opened scrim. Ignore that click-through so the sheet stays.
       */
      if (performance.now() - this.openedAt < 350) {
        e.preventDefault();
        e.stopPropagation();
        return;
      }
      this.close();
    });
    window.addEventListener('keydown', (e) => {
      if (e.key === 'Escape' && this.activeId) {
        const target = e.target as HTMLElement | null;
        if (target && (target.tagName === 'TEXTAREA' || target.tagName === 'INPUT')) return;
        e.preventDefault();
        this.close();
      }
    });
  }

  register(drawer: ManagedDrawer): void {
    this.drawers.set(drawer.id, drawer);
  }

  get active(): string | null {
    return this.activeId;
  }

  isOpen(): boolean {
    return this.activeId !== null;
  }

  open(id: string): void {
    const next = this.drawers.get(id);
    if (!next) return;
    if (this.activeId === id) return;
    if (this.activeId) this.drawers.get(this.activeId)?.close();
    this.activeId = id;
    this.openedAt = performance.now();
    next.open();
    this.scrim.classList.add('is-open');
    this.emit();
  }

  close(): void {
    if (!this.activeId) return;
    const current = this.drawers.get(this.activeId);
    this.activeId = null;
    current?.close();
    this.scrim.classList.remove('is-open');
    this.emit();
  }

  toggle(id: string): void {
    if (this.activeId === id) this.close();
    else this.open(id);
  }

  subscribe(listener: DrawerListener): () => void {
    this.listeners.add(listener);
    return () => this.listeners.delete(listener);
  }

  private emit(): void {
    this.listeners.forEach((fn) => fn(this.activeId));
  }
}
