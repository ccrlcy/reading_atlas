/**
 * Reading Atlas — Exploration & Discovery local + cloud store (PR #18).
 *
 * Persists quests, discoveries, visited places, stamps, exploration journal logs,
 * and active map destination in `localStorage['reading_atlas_exploration_v1']`.
 * Degrades cleanly to in-memory storage if blocked, and syncs additively with
 * `/api/exploration` using the existing anonymous `X-Owner-Token` when online.
 *
 * Merge strategy is union/idempotent so offline progress is never lost and
 * discoveries/stamps/quests are never duplicated.
 */
import { getOwnerToken } from '../sync/cloudSync';
import {
  DISCOVERY_ITEMS,
  EXPLORATION_QUESTS,
  EXPLORATION_STAMPS,
  MAP_ZONES,
  getDiscoveryById,
  getQuestById,
  getStampById
} from './catalog';
import type {
  DiscoveryKind,
  ExplorationEventType,
  ExplorationLogEntry,
  ExplorationState,
  ExplorationSummary,
  MapDestination,
  QuestId,
  StampId
} from './types';

export const EXPLORATION_KEY = 'reading_atlas_exploration_v1';
const MAX_JOURNAL_ENTRIES = 80;

export interface ExplorationToast {
  kind: 'quest' | 'stamp' | 'discovery' | 'arrival';
  title: string;
  subtitle: string;
  glyph?: string;
}

export type ExplorationListener = (state: ExplorationState) => void;
export type ToastListener = (toast: ExplorationToast) => void;

const listeners = new Set<ExplorationListener>();
const toastListeners = new Set<ToastListener>();
let memory: ExplorationState | null = null;
let syncTimer: number | null = null;

function nowIso(): string {
  return new Date().toISOString();
}

function makeLogId(): string {
  return `exp_${Date.now().toString(36)}_${Math.random().toString(36).slice(2, 8)}`;
}

function emptyState(): ExplorationState {
  return {
    version: 1,
    activeQuestId: 'explore_plaza',
    completedQuests: {},
    discoveries: {},
    visitedPlaces: {},
    stamps: {},
    journal: [],
    destination: null,
    updatedAt: nowIso()
  };
}

function canUseStorage(): boolean {
  try {
    return typeof window !== 'undefined' && !!window.localStorage;
  } catch {
    return false;
  }
}

function nextIncompleteQuest(completed: Record<string, string>): QuestId | null {
  for (const q of EXPLORATION_QUESTS) {
    if (!completed[q.id]) return q.id;
  }
  return null;
}

export function normalizeExplorationState(raw: unknown): ExplorationState {
  const base = emptyState();
  if (!raw || typeof raw !== 'object') return base;
  const r = raw as Partial<ExplorationState>;

  const completedQuests: Record<string, string> = {};
  if (r.completedQuests && typeof r.completedQuests === 'object') {
    for (const [k, v] of Object.entries(r.completedQuests)) {
      if (getQuestById(k) && typeof v === 'string') completedQuests[k] = v;
    }
  }

  const discoveries: Record<string, { kind: DiscoveryKind; discoveredAt: string }> = {};
  if (r.discoveries && typeof r.discoveries === 'object') {
    for (const [k, v] of Object.entries(r.discoveries)) {
      const def = getDiscoveryById(k);
      if (!def || !v || typeof v !== 'object') continue;
      const d = v as { discoveredAt?: unknown };
      discoveries[k] = {
        kind: def.kind,
        discoveredAt: typeof d.discoveredAt === 'string' ? d.discoveredAt : base.updatedAt
      };
    }
  }

  const visitedPlaces: Record<string, string> = {};
  if (r.visitedPlaces && typeof r.visitedPlaces === 'object') {
    for (const [k, v] of Object.entries(r.visitedPlaces)) {
      if (typeof v === 'string') visitedPlaces[k] = v;
    }
  }

  const stamps: Record<string, string> = {};
  if (r.stamps && typeof r.stamps === 'object') {
    for (const [k, v] of Object.entries(r.stamps)) {
      if (getStampById(k) && typeof v === 'string') stamps[k] = v;
    }
  }

  const journal: ExplorationLogEntry[] = [];
  if (Array.isArray(r.journal)) {
    for (const item of r.journal) {
      if (!item || typeof item !== 'object') continue;
      const e = item as Partial<ExplorationLogEntry>;
      if (
        typeof e.id === 'string' &&
        typeof e.eventType === 'string' &&
        typeof e.targetId === 'string' &&
        typeof e.label === 'string' &&
        typeof e.occurredAt === 'string'
      ) {
        journal.push({
          id: e.id,
          eventType: e.eventType as ExplorationEventType,
          targetId: e.targetId,
          label: e.label,
          occurredAt: e.occurredAt
        });
      }
      if (journal.length >= MAX_JOURNAL_ENTRIES) break;
    }
  }

  let destination: MapDestination | null = null;
  if (r.destination && typeof r.destination === 'object') {
    const d = r.destination as Partial<MapDestination>;
    if (
      typeof d.id === 'string' &&
      typeof d.label === 'string' &&
      typeof d.labelKo === 'string' &&
      typeof d.x === 'number' &&
      typeof d.z === 'number' &&
      Number.isFinite(d.x) &&
      Number.isFinite(d.z)
    ) {
      destination = { id: d.id, label: d.label, labelKo: d.labelKo, x: d.x, z: d.z };
    }
  }

  const activeQuestId =
    typeof r.activeQuestId === 'string' && getQuestById(r.activeQuestId) && !completedQuests[r.activeQuestId]
      ? (r.activeQuestId as QuestId)
      : nextIncompleteQuest(completedQuests);

  return {
    version: 1,
    activeQuestId,
    completedQuests,
    discoveries,
    visitedPlaces,
    stamps,
    journal,
    destination,
    updatedAt: typeof r.updatedAt === 'string' ? r.updatedAt : base.updatedAt
  };
}

export function loadExploration(): ExplorationState {
  if (memory) return memory;
  if (canUseStorage()) {
    try {
      const raw = window.localStorage.getItem(EXPLORATION_KEY);
      if (raw) {
        memory = normalizeExplorationState(JSON.parse(raw));
        return memory;
      }
    } catch {
      /* blocked or corrupted — fall back to empty in-memory state */
    }
  }
  memory = emptyState();
  return memory;
}

function emit(state: ExplorationState): void {
  listeners.forEach((fn) => {
    try {
      fn(state);
    } catch {
      /* ignore listener errors */
    }
  });
}

function emitToast(toast: ExplorationToast): void {
  toastListeners.forEach((fn) => {
    try {
      fn(toast);
    } catch {
      /* ignore listener errors */
    }
  });
}

function persist(state: ExplorationState, scheduleCloud = true): void {
  state.updatedAt = nowIso();
  memory = state;
  if (canUseStorage()) {
    try {
      window.localStorage.setItem(EXPLORATION_KEY, JSON.stringify(state));
    } catch {
      /* quota or private mode */
    }
  }
  emit(state);
  if (scheduleCloud) scheduleCloudPush();
}

function appendLog(state: ExplorationState, eventType: ExplorationEventType, targetId: string, label: string): void {
  const entry: ExplorationLogEntry = {
    id: makeLogId(),
    eventType,
    targetId,
    label,
    occurredAt: nowIso()
  };
  state.journal.unshift(entry);
  if (state.journal.length > MAX_JOURNAL_ENTRIES) {
    state.journal.length = MAX_JOURNAL_ENTRIES;
  }
}

export function subscribeExploration(fn: ExplorationListener): () => void {
  listeners.add(fn);
  return () => listeners.delete(fn);
}

export function subscribeExplorationToast(fn: ToastListener): () => void {
  toastListeners.add(fn);
  return () => toastListeners.delete(fn);
}

/* ---------------- Stamps & Quests ---------------- */

function awardStampInternal(state: ExplorationState, stampId: StampId, quiet = false): boolean {
  if (state.stamps[stampId]) return false;
  const def = getStampById(stampId);
  if (!def) return false;
  state.stamps[stampId] = nowIso();
  appendLog(state, 'stamp', stampId, `${def.titleKo} (${def.title})`);
  if (!quiet) {
    emitToast({
      kind: 'stamp',
      title: def.titleKo,
      subtitle: def.title,
      glyph: def.glyph
    });
  }
  return true;
}

export function completeQuest(questId: QuestId): boolean {
  const state = loadExploration();
  if (state.completedQuests[questId]) return false;
  const def = getQuestById(questId);
  if (!def) return false;

  state.completedQuests[questId] = nowIso();
  appendLog(state, 'quest', questId, `${def.titleKo} · ${def.title}`);

  // If the user's guided map target matches this quest, clear it gently.
  if (state.destination?.id === `quest:${questId}`) {
    state.destination = null;
  }

  emitToast({
    kind: 'quest',
    title: def.titleKo,
    subtitle: `${def.title} 완료`,
    glyph: String(def.order).padStart(2, '0')
  });

  if (def.stampId) {
    awardStampInternal(state, def.stampId, false);
  }

  const next = nextIncompleteQuest(state.completedQuests);
  state.activeQuestId = next;
  if (!next) {
    awardStampInternal(state, 'peabody_complete', false);
  }

  persist(state);
  return true;
}

/* ---------------- Visits, Discoveries, Reading hooks ---------------- */

export function recordZoneVisit(zoneId: string, labelKo?: string): boolean {
  const state = loadExploration();
  const isNew = !state.visitedPlaces[zoneId];
  if (isNew) {
    state.visitedPlaces[zoneId] = nowIso();
    const label = labelKo ?? MAP_ZONES.find((z) => z.id === zoneId)?.labelKo ?? zoneId;
    appendLog(state, 'visit', zoneId, `방문 · ${label}`);
    persist(state);
  }
  if (zoneId === 'zone-plaza') {
    completeQuest('explore_plaza');
  }
  return isNew;
}

export function recordDiscovery(discoveryId: string): { created: boolean; discoveredAt: string } | null {
  const def = getDiscoveryById(discoveryId);
  if (!def) return null;
  const state = loadExploration();
  const existing = state.discoveries[discoveryId];
  if (existing) {
    return { created: false, discoveredAt: existing.discoveredAt };
  }
  const ts = nowIso();
  state.discoveries[discoveryId] = { kind: def.kind, discoveredAt: ts };
  appendLog(state, 'discover', discoveryId, `발견 · ${def.titleKo}`);
  if (state.destination?.id === `disc:${discoveryId}`) {
    state.destination = null;
  }
  emitToast({
    kind: 'discovery',
    title: def.titleKo,
    subtitle: `${def.kind} · MY STUDY에 기록됨`,
    glyph: '◇'
  });
  persist(state);
  void postDiscoveryToCloud(discoveryId, def.kind, def.titleKo);
  return { created: true, discoveredAt: ts };
}

export function hasDiscovered(discoveryId: string): boolean {
  return !!loadExploration().discoveries[discoveryId];
}

export function recordShelfBrowse(): void {
  completeQuest('find_bookshelf');
}

export function recordBookOpened(bookTitle?: string): void {
  const state = loadExploration();
  if (bookTitle) {
    appendLog(state, 'book', `book:${bookTitle}`, `열람 · ${bookTitle}`);
    persist(state);
  }
  completeQuest('discover_book');
}

export function recordSeatedAtReadingChair(): void {
  completeQuest('find_reading_place');
}

export function recordActualReading(reason?: string): void {
  const state = loadExploration();
  if (!state.completedQuests['read_book'] && reason) {
    appendLog(state, 'book', 'read_book', `독서 활동 · ${reason}`);
    persist(state);
  }
  completeQuest('read_book');
}

export function recordQuoteCollected(label?: string): void {
  const state = loadExploration();
  if (!state.completedQuests['collect_quote'] && label) {
    appendLog(state, 'quote', 'collect_quote', `문장 수집 · ${label}`);
    persist(state);
  }
  completeQuest('collect_quote');
}

/* ---------------- Map guided destination ---------------- */

export function setMapDestination(dest: MapDestination | null): void {
  const state = loadExploration();
  state.destination = dest;
  persist(state, false);
}

export function checkDestinationArrival(x: number, z: number): boolean {
  const state = loadExploration();
  const dest = state.destination;
  if (!dest) return false;
  if (Math.hypot(dest.x - x, dest.z - z) <= 1.8) {
    state.destination = null;
    emitToast({
      kind: 'arrival',
      title: `${dest.labelKo} 도착`,
      subtitle: dest.label,
      glyph: '◎'
    });
    persist(state, false);
    return true;
  }
  return false;
}

/* ---------------- Summary ---------------- */

export function getExplorationSummary(state: ExplorationState = loadExploration()): ExplorationSummary {
  const questsCompleted = Object.keys(state.completedQuests).length;
  return {
    discoveriesFound: Object.keys(state.discoveries).length,
    discoveriesTotal: DISCOVERY_ITEMS.length,
    placesVisited: Object.keys(state.visitedPlaces).length,
    placesTotal: MAP_ZONES.length,
    questsCompleted,
    questsTotal: EXPLORATION_QUESTS.length,
    stampsEarned: Object.keys(state.stamps).length,
    stampsTotal: EXPLORATION_STAMPS.length,
    allQuestsDone: questsCompleted >= EXPLORATION_QUESTS.length
  };
}

/* ---------------- Cloud sync (best-effort, union merge) ---------------- */

function mergeStates(local: ExplorationState, remote: ExplorationState): ExplorationState {
  const completedQuests = { ...remote.completedQuests, ...local.completedQuests };
  const discoveries = { ...remote.discoveries, ...local.discoveries };
  const visitedPlaces = { ...remote.visitedPlaces, ...local.visitedPlaces };
  const stamps = { ...remote.stamps, ...local.stamps };

  const seenLog = new Set<string>();
  const journal: ExplorationLogEntry[] = [];
  for (const item of [...local.journal, ...remote.journal].sort((a, b) =>
    a.occurredAt < b.occurredAt ? 1 : a.occurredAt > b.occurredAt ? -1 : 0
  )) {
    if (seenLog.has(item.id)) continue;
    seenLog.add(item.id);
    journal.push(item);
    if (journal.length >= MAX_JOURNAL_ENTRIES) break;
  }

  return normalizeExplorationState({
    version: 1,
    activeQuestId: nextIncompleteQuest(completedQuests),
    completedQuests,
    discoveries,
    visitedPlaces,
    stamps,
    journal,
    destination: local.destination,
    updatedAt: nowIso()
  });
}

function scheduleCloudPush(): void {
  if (typeof window === 'undefined') return;
  if (syncTimer !== null) window.clearTimeout(syncTimer);
  syncTimer = window.setTimeout(() => {
    syncTimer = null;
    void pushExplorationToCloud();
  }, 1500);
}

async function postDiscoveryToCloud(discoveryId: string, kind: DiscoveryKind, label: string): Promise<void> {
  if (typeof navigator !== 'undefined' && navigator.onLine === false) return;
  try {
    await fetch('/api/exploration/discover', {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        'X-Owner-Token': getOwnerToken()
      },
      body: JSON.stringify({ discoveryId, kind, label })
    });
  } catch {
    /* silent offline fallback */
  }
}

export async function pushExplorationToCloud(): Promise<boolean> {
  if (typeof navigator !== 'undefined' && navigator.onLine === false) return false;
  const state = loadExploration();
  try {
    const res = await fetch('/api/exploration', {
      method: 'PUT',
      headers: {
        'Content-Type': 'application/json',
        'X-Owner-Token': getOwnerToken()
      },
      body: JSON.stringify({ state })
    });
    return res.ok;
  } catch {
    return false;
  }
}

export async function pullExplorationFromCloud(): Promise<boolean> {
  if (typeof navigator !== 'undefined' && navigator.onLine === false) return false;
  try {
    const res = await fetch('/api/exploration', {
      method: 'GET',
      headers: { 'X-Owner-Token': getOwnerToken() }
    });
    if (!res.ok) return false;
    const data = (await res.json()) as {
      ok?: boolean;
      state?: unknown;
      discoveries?: Array<{ discovery_id: string; kind: DiscoveryKind; discovered_at: string }>;
      journal?: Array<{ id: string; event_type: ExplorationEventType; target_id: string; label: string; occurred_at: string }>;
    };
    if (!data?.ok) return false;
    const remote = normalizeExplorationState(data.state);
    if (Array.isArray(data.discoveries)) {
      for (const d of data.discoveries) {
        if (!getDiscoveryById(d.discovery_id)) continue;
        remote.discoveries[d.discovery_id] = { kind: d.kind, discoveredAt: d.discovered_at };
      }
    }
    if (Array.isArray(data.journal)) {
      for (const j of data.journal) {
        remote.journal.push({
          id: j.id,
          eventType: j.event_type,
          targetId: j.target_id,
          label: j.label,
          occurredAt: j.occurred_at
        });
      }
    }
    const merged = mergeStates(loadExploration(), remote);
    persist(merged, false);
    return true;
  } catch {
    return false;
  }
}
