/**
 * Reading Atlas — Archival Exploration Floorplan Map (PR #18).
 *
 * Matches the real 3D dimensions of the widened George Peabody Library atrium:
 *   - OUTER_X = 8.78 m, OUTER_Z = 13.83 m
 *   - Atrium columns along X = ±6.4 m, Z = ±11.45 m
 *   - Reading tables at X = [-3.6, 3.6], Z = [-6.6, -2.2, 2.2, 6.6] (0.96 × 3.0 m)
 *
 * Shows live player dot & facing arrow, shelves, reading spaces, plaza, portal,
 * visited places, discovered/undiscovered items, active quest destination, and
 * a simple obstacle-aware dashed guide path avoiding the reading tables.
 */
import {
  DISCOVERY_ITEMS,
  MAP_ZONES,
  buildGuidePath,
  getQuestById
} from '../exploration/catalog';
import {
  loadExploration,
  setMapDestination,
  subscribeExploration
} from '../exploration/explorationStore';
import { DIM, OUTER_X, OUTER_Z, SHELF_X, SHELF_Z } from '../scene/dimensions';
import { TABLE_HALF, TABLE_X, TABLE_Z } from '../scene/furniture';
import type { DrawerManager, ManagedDrawer } from './drawerManager';

export interface PlayerMapPose {
  x: number;
  z: number;
  yaw: number;
}

const SVG_W = 260;
const SVG_H = 380;
const PAD = 16;

function worldToSvg(x: number, z: number): [number, number] {
  const usableW = SVG_W - PAD * 2;
  const usableH = SVG_H - PAD * 2;
  const sx = PAD + ((x + OUTER_X) / (OUTER_X * 2)) * usableW;
  const sy = PAD + ((z + OUTER_Z) / (OUTER_Z * 2)) * usableH;
  return [Number(sx.toFixed(1)), Number(sy.toFixed(1))];
}

function worldLenX(dx: number): number {
  return (dx / (OUTER_X * 2)) * (SVG_W - PAD * 2);
}

function worldLenZ(dz: number): number {
  return (dz / (OUTER_Z * 2)) * (SVG_H - PAD * 2);
}

export class ExplorationMap implements ManagedDrawer {
  readonly id = 'map';
  readonly element: HTMLElement;
  private readonly drawers: DrawerManager;
  private readonly getPose: () => PlayerMapPose;
  private openState = false;
  private rafTimer: number | null = null;
  private svgEl: SVGElement;
  private infoEl: HTMLElement;
  private clearBtn: HTMLButtonElement;
  private unsub: () => void;

  constructor(root: HTMLElement, drawers: DrawerManager, getPose: () => PlayerMapPose) {
    this.drawers = drawers;
    this.getPose = getPose;

    const wrap = document.createElement('div');
    wrap.innerHTML = `
      <aside class="sheet exp-map" id="exploration-map" aria-hidden="true" aria-label="Peabody Exploration Map">
        <div class="sheet__head">
          <span class="sheet__kicker">ARCHIVE PLAN<span class="sheet__dot"></span>피바디 도서관 지도</span>
          <button class="sheet__close" type="button" data-close aria-label="Close Map">×</button>
        </div>
        <div class="exp-map__body">
          <p class="exp-map__lead">지도 위의 장소나 발견물을 눌러 안내 경로를 표시할 수 있습니다.</p>
          <div class="exp-map__frame">
            <svg class="exp-map__svg" viewBox="0 0 ${SVG_W} ${SVG_H}" role="img" aria-label="George Peabody Library floor plan" data-svg></svg>
          </div>
          <div class="exp-map__legend">
            <span><i class="dot dot--player"></i>나 (방향)</span>
            <span><i class="dot dot--disc"></i>미발견</span>
            <span><i class="dot dot--found"></i>발견됨</span>
            <span><i class="dot dot--quest"></i>미션 목적지</span>
          </div>
          <div class="exp-map__footer">
            <span class="exp-map__status" data-info>안내 중인 목적지 없음</span>
            <button class="exp-map__clear" type="button" data-clear hidden>안내 해제</button>
          </div>
        </div>
      </aside>
    `;
    this.element = wrap.firstElementChild as HTMLElement;
    root.appendChild(this.element);

    const q = <T extends HTMLElement>(sel: string): T => this.element.querySelector<T>(sel)!;
    this.svgEl = this.element.querySelector<SVGElement>('[data-svg]')!;
    this.infoEl = q('[data-info]');
    this.clearBtn = q<HTMLButtonElement>('[data-clear]');

    q<HTMLButtonElement>('[data-close]').addEventListener('click', () => this.drawers.close());
    this.clearBtn.addEventListener('click', () => setMapDestination(null));

    this.svgEl.addEventListener('click', (e) => {
      const target = (e.target as Element | null)?.closest('[data-dest-id]') as SVGElement | null;
      if (!target) return;
      const id = target.getAttribute('data-dest-id');
      const label = target.getAttribute('data-dest-label') ?? '';
      const labelKo = target.getAttribute('data-dest-ko') ?? label;
      const x = Number(target.getAttribute('data-dest-x'));
      const z = Number(target.getAttribute('data-dest-z'));
      if (id && Number.isFinite(x) && Number.isFinite(z)) {
        setMapDestination({ id, label, labelKo, x, z });
      }
    });

    this.unsub = subscribeExploration(() => {
      if (this.openState) this.render();
    });
  }

  isOpen(): boolean {
    return this.openState;
  }

  open(): void {
    this.openState = true;
    this.element.classList.add('is-open');
    this.element.setAttribute('aria-hidden', 'false');
    this.render();
    if (this.rafTimer === null) {
      this.rafTimer = window.setInterval(() => {
        if (this.openState) this.render();
      }, 400);
    }
  }

  close(): void {
    this.openState = false;
    this.element.classList.remove('is-open');
    this.element.setAttribute('aria-hidden', 'true');
    if (this.rafTimer !== null) {
      window.clearInterval(this.rafTimer);
      this.rafTimer = null;
    }
  }

  private render(): void {
    const state = loadExploration();
    const pose = this.getPose();
    const activeQuest = state.activeQuestId ? getQuestById(state.activeQuestId) : null;

    const [shelfX0, shelfY0] = worldToSvg(-SHELF_X, -SHELF_Z);
    const shelfW = worldLenX(SHELF_X * 2);
    const shelfH = worldLenZ(SHELF_Z * 2);

    const [atrX0, atrY0] = worldToSvg(-DIM.halfW, -DIM.halfL);
    const atrW = worldLenX(DIM.halfW * 2);
    const atrH = worldLenZ(DIM.halfL * 2);

    const [runX0, runY0] = worldToSvg(-1.3, -3.1);
    const runW = worldLenX(2.6);
    const runH = worldLenZ(6.2);

    const parts: string[] = [];
    // Outer wall & shelf perimeter
    parts.push(`<rect x="${shelfX0}" y="${shelfY0}" width="${shelfW}" height="${shelfH}" fill="#f4eee1" stroke="#6f6250" stroke-width="2" />`);
    // Atrium inner colonnade boundary
    parts.push(`<rect x="${atrX0}" y="${atrY0}" width="${atrW}" height="${atrH}" fill="#fbf8f1" stroke="#b9ab92" stroke-width="1" stroke-dasharray="3 3" />`);
    // Central emerald runner
    parts.push(`<rect x="${runX0}" y="${runY0}" width="${runW}" height="${runH}" fill="#1a4736" fill-opacity="0.22" stroke="#c29c52" stroke-width="1" />`);

    // Portal marker
    const [px0, py0] = worldToSvg(0, -12.8);
    parts.push(`<rect x="${px0 - 14}" y="${py0 - 4}" width="28" height="8" rx="2" fill="#8b6b3e" />`);
    parts.push(`<text x="${px0}" y="${py0 - 8}" text-anchor="middle" font-size="8" fill="#5e503c" font-family="IBM Plex Mono, monospace">PORTAL</text>`);

    // Reading tables
    for (const tx of TABLE_X) {
      for (const tz of TABLE_Z) {
        const [rx, ry] = worldToSvg(tx - TABLE_HALF.x, tz - TABLE_HALF.z);
        const rw = worldLenX(TABLE_HALF.x * 2);
        const rh = worldLenZ(TABLE_HALF.z * 2);
        parts.push(`<rect x="${rx}" y="${ry}" width="${rw}" height="${rh}" rx="1.5" fill="#7d5336" fill-opacity="0.72" />`);
      }
    }

    // Visited zone subtle rings
    for (const z of MAP_ZONES) {
      const [zx, zy] = worldToSvg(z.x, z.z);
      const visited = !!state.visitedPlaces[z.id];
      if (z.kind === 'shelf' || z.kind === 'portal') {
        parts.push(
          `<g class="map-hit" data-dest-id="zone:${z.id}" data-dest-label="${z.label}" data-dest-ko="${z.labelKo}" data-dest-x="${z.x}" data-dest-z="${z.z}">
            <circle cx="${zx}" cy="${zy}" r="7" fill="${visited ? '#1d543f' : '#d8ccb4'}" fill-opacity="${visited ? '0.28' : '0.45'}" stroke="#6f6250" stroke-width="0.9" />
          </g>`
        );
      }
    }

    // Guided path polyline
    const activeTarget = state.destination ?? (activeQuest ? {
      id: `quest:${activeQuest.id}`,
      label: activeQuest.targetLabel,
      labelKo: activeQuest.targetLabelKo,
      x: activeQuest.targetX,
      z: activeQuest.targetZ
    } : null);

    if (activeTarget) {
      const pathPts = buildGuidePath(pose.x, pose.z, activeTarget.x, activeTarget.z)
        .map(([wx, wz]) => worldToSvg(wx, wz).join(','))
        .join(' ');
      parts.push(`<polyline points="${pathPts}" fill="none" stroke="#164a37" stroke-width="1.6" stroke-dasharray="4 3" opacity="0.78" />`);
    }

    // Discovery pins
    for (const d of DISCOVERY_ITEMS) {
      const [dx, dy] = worldToSvg(d.x, d.z);
      const found = !!state.discoveries[d.id];
      parts.push(
        `<g class="map-hit" data-dest-id="disc:${d.id}" data-dest-label="${d.title}" data-dest-ko="${d.titleKo}" data-dest-x="${d.x}" data-dest-z="${d.z}">
          <circle cx="${dx}" cy="${dy}" r="9" fill="transparent" />
          <circle cx="${dx}" cy="${dy}" r="4.2" fill="${found ? '#1d543f' : '#c99b3b'}" stroke="#fbf8f1" stroke-width="1.2" />
        </g>`
      );
    }

    // Active quest target halo
    if (activeQuest) {
      const [qx, qy] = worldToSvg(activeQuest.targetX, activeQuest.targetZ);
      parts.push(
        `<g class="map-hit" data-dest-id="quest:${activeQuest.id}" data-dest-label="${activeQuest.targetLabel}" data-dest-ko="${activeQuest.targetLabelKo}" data-dest-x="${activeQuest.targetX}" data-dest-z="${activeQuest.targetZ}">
          <circle cx="${qx}" cy="${qy}" r="10" fill="none" stroke="#a63c2e" stroke-width="1.5" stroke-dasharray="2.5 2" />
        </g>`
      );
    }

    // Player dot + facing triangle
    const [ux, uy] = worldToSvg(pose.x, pose.z);
    // yaw 0 = +Z (down in SVG), sin(yaw) = +X (right in SVG)
    const fx = Math.sin(pose.yaw);
    const fy = Math.cos(pose.yaw);
    const tipX = ux + fx * 11;
    const tipY = uy + fy * 11;
    const leftX = ux - fy * 4.5 + fx * 2;
    const leftY = uy + fx * 4.5 + fy * 2;
    const rightX = ux + fy * 4.5 + fx * 2;
    const rightY = uy - fx * 4.5 + fy * 2;
    parts.push(`<polygon points="${tipX.toFixed(1)},${tipY.toFixed(1)} ${leftX.toFixed(1)},${leftY.toFixed(1)} ${rightX.toFixed(1)},${rightY.toFixed(1)}" fill="#164a37" />`);
    parts.push(`<circle cx="${ux}" cy="${uy}" r="4.5" fill="#164a37" stroke="#fbf8f1" stroke-width="1.5" />`);

    this.svgEl.innerHTML = parts.join('');

    if (state.destination) {
      const dist = Math.hypot(state.destination.x - pose.x, state.destination.z - pose.z).toFixed(1);
      this.infoEl.textContent = `안내 중 · ${state.destination.labelKo} (${dist} m)`;
      this.clearBtn.hidden = false;
    } else if (activeQuest) {
      this.infoEl.textContent = `현재 미션 · ${activeQuest.titleKo}`;
      this.clearBtn.hidden = true;
    } else {
      this.infoEl.textContent = '안내 중인 목적지 없음';
      this.clearBtn.hidden = true;
    }
  }

  dispose(): void {
    this.unsub();
    if (this.rafTimer !== null) window.clearInterval(this.rafTimer);
  }
}
