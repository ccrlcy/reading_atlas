/**
 * Reading Atlas — Phase 2: Undo / Redo snapshot history for 3D Exhibition Builder.
 */
import type { BuilderPlacement } from './builderTypes';

const MAX_HISTORY = 50;

function cloneList(items: BuilderPlacement[]): BuilderPlacement[] {
  return items.map((p) => ({ ...p }));
}

export class BuilderHistory {
  private past: BuilderPlacement[][] = [];
  private future: BuilderPlacement[][] = [];

  get canUndo(): boolean {
    return this.past.length > 0;
  }

  get canRedo(): boolean {
    return this.future.length > 0;
  }

  get undoDepth(): number {
    return this.past.length;
  }

  get redoDepth(): number {
    return this.future.length;
  }

  push(current: BuilderPlacement[]): void {
    this.past.push(cloneList(current));
    if (this.past.length > MAX_HISTORY) this.past.shift();
    this.future = [];
  }

  undo(current: BuilderPlacement[]): BuilderPlacement[] | null {
    const prev = this.past.pop();
    if (!prev) return null;
    this.future.push(cloneList(current));
    return cloneList(prev);
  }

  redo(current: BuilderPlacement[]): BuilderPlacement[] | null {
    const next = this.future.pop();
    if (!next) return null;
    this.past.push(cloneList(current));
    return cloneList(next);
  }

  clear(): void {
    this.past = [];
    this.future = [];
  }
}
