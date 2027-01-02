/**
 * Reading Atlas — 3D exhibition objects (PR #15 · Personal Exhibition).
 *
 * Builds the three exhibition pieces shown inside a personal library space:
 *   - `bookshelf`: cloth-bound hardcover book standing face-out on a bookshelf shelf
 *                  (canvas-rendered cover + spine title, emerald / brass / burgundy cloth)
 *   - `frame`    : walnut & brass wall plaque with a canvas-laid-out excerpt, title and
 *                  author credit that adapts its type size to the text length
 *   - `lectern`  : walnut & brass reading lectern carrying an open manuscript whose two
 *                  canvas pages show the title / meta (left) and the writing itself (right)
 *
 * Every piece is a plain THREE.Group with `userData.exhibitionId` baked onto all
 * descendants so the scene can raycast a tap/click straight to the exhibition.
 * Placement comes from `slots.ts` (never overlaps furniture, window, door or sconces).
 */
import * as THREE from 'three';
import { RoundedBoxGeometry } from 'three/examples/jsm/geometries/RoundedBoxGeometry.js';
import { kindMeta, type Creation } from '../creator/types';
import type { FurniturePlacement, SpaceThemeId, SpaceType } from '../library/LibrarySpace';
import {
  BOOK_DEPTH,
  BOOK_HEIGHT,
  BOOK_WIDTH,
  FRAME_HEIGHT,
  FRAME_WIDTH,
  lecternPosition,
  resolveExhibitionPlacement,
  type WallSide
} from '../exhibition/slots';
import type { ExhibitionDisplayItem } from '../exhibition/types';

export interface ExhibitionBuildContext {
  spaceType: SpaceType;
  themeId: SpaceThemeId;
  placements: FurniturePlacement[];
}

export interface BuiltExhibitionObject {
  group: THREE.Group;
  wall: WallSide | null;
  materials: THREE.Material[];
  textures: THREE.Texture[];
}

interface ExhibitPalette {
  wood: string;
  woodDark: string;
  woodLight: string;
  brass: string;
  paper: string;
  ink: string;
  muted: string;
  cloth: string[];
}

const PALETTES: Record<SpaceThemeId, ExhibitPalette> = {
  'classic-library': {
    wood: '#5A3E2B',
    woodDark: '#3A2618',
    woodLight: '#7A583C',
    brass: '#B88A44',
    paper: '#F4EDDF',
    ink: '#26221D',
    muted: '#6B6053',
    cloth: ['#1E4D3B', '#7A2E2A', '#A87A34']
  },
  'cozy-reading-room': {
    wood: '#8C6A4A',
    woodDark: '#634628',
    woodLight: '#A98460',
    brass: '#C4994F',
    paper: '#F7F0E1',
    ink: '#2C241C',
    muted: '#75675A',
    cloth: ['#2E6F56', '#8E3A30', '#C4994F']
  },
  'modern-study': {
    wood: '#4A4039',
    woodDark: '#26211E',
    woodLight: '#665850',
    brass: '#C49B52',
    paper: '#F5F2EC',
    ink: '#242220',
    muted: '#6F6963',
    cloth: ['#2A5A48', '#7A2F2A', '#B08A48']
  }
};

const SERIF_FAMILY = '"Hahmlet", "Newsreader Variable", "Newsreader", Georgia, serif';
const MONO_FAMILY = '"IBM Plex Mono", ui-monospace, Menlo, monospace';

/* ------------------------------------------------------------------ */
/* Small canvas helpers                                                */
/* ------------------------------------------------------------------ */

interface Canvas2D {
  canvas: HTMLCanvasElement;
  ctx: CanvasRenderingContext2D;
}

function makeCanvas(width: number, height: number): Canvas2D | null {
  try {
    const canvas = document.createElement('canvas');
    canvas.width = width;
    canvas.height = height;
    const ctx = canvas.getContext('2d');
    if (!ctx) return null;
    return { canvas, ctx };
  } catch {
    return null;
  }
}

function toTexture(canvas: HTMLCanvasElement): THREE.CanvasTexture {
  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.anisotropy = 8;
  tex.minFilter = THREE.LinearMipmapLinearFilter;
  tex.magFilter = THREE.LinearFilter;
  tex.generateMipmaps = true;
  tex.needsUpdate = true;
  return tex;
}

function luminance(hex: string): number {
  const m = /^#?([0-9a-f]{6})$/i.exec(hex.trim());
  if (!m) return 0.5;
  const n = Number.parseInt(m[1], 16);
  const r = (n >> 16) & 255;
  const g = (n >> 8) & 255;
  const b = n & 255;
  return (0.299 * r + 0.587 * g + 0.114 * b) / 255;
}

function hashString(value: string): number {
  let h = 2166136261;
  for (let i = 0; i < value.length; i++) {
    h ^= value.charCodeAt(i);
    h = Math.imul(h, 16777619);
  }
  return h >>> 0;
}

function cleanFlat(text: string): string {
  return text.replace(/\r\n?/g, '\n').replace(/[ \t]+/g, ' ').trim();
}

/** Character-aware wrap that also keeps Latin words together. */
function wrapText(ctx: CanvasRenderingContext2D, text: string, maxWidth: number, maxLines: number): string[] {
  const out: string[] = [];
  const paragraphs = text
    .split(/\n+/)
    .map((p) => p.replace(/\s+/g, ' ').trim())
    .filter(Boolean);
  for (const para of paragraphs) {
    if (out.length >= maxLines) break;
    let line = '';
    for (const ch of para) {
      const test = line + ch;
      if (line === '' || ctx.measureText(test).width <= maxWidth) {
        line = test;
        continue;
      }
      const lastSpace = line.lastIndexOf(' ');
      const isLatinWord = /[A-Za-z0-9]/.test(ch) && lastSpace > 0 && lastSpace > line.length - 16;
      if (isLatinWord) {
        out.push(line.slice(0, lastSpace).trimEnd());
        line = line.slice(lastSpace + 1) + ch;
      } else {
        out.push(line.trimEnd());
        line = ch === ' ' ? '' : ch;
      }
      if (out.length >= maxLines) {
        line = '';
        break;
      }
    }
    if (line.trim() && out.length < maxLines) out.push(line.trim());
  }
  return out;
}

interface FitBlock {
  fontSize: number;
  lineHeight: number;
  lines: string[];
  height: number;
  truncated: boolean;
}

interface FitOptions {
  maxWidth: number;
  maxHeight: number;
  maxSize: number;
  minSize: number;
  weight?: number | string;
  family?: string;
  lineRatio?: number;
  allowTruncate?: boolean;
  align?: CanvasTextAlign;
}

function layoutBlock(ctx: CanvasRenderingContext2D, text: string, opts: FitOptions): FitBlock {
  const family = opts.family ?? SERIF_FAMILY;
  const weight = opts.weight ?? 500;
  const ratio = opts.lineRatio ?? 1.42;
  const source = cleanFlat(text);
  const allowTruncate = opts.allowTruncate !== false;
  const totalLen = source.replace(/\s+/g, ' ').length;

  let size = opts.maxSize;
  let last: FitBlock = { fontSize: size, lineHeight: Math.round(size * ratio), lines: [], height: 0, truncated: false };
  while (size >= opts.minSize) {
    ctx.font = `${weight} ${size}px ${family}`;
    const lh = Math.round(size * ratio);
    const maxLines = Math.max(1, Math.floor(opts.maxHeight / lh));
    let lines = wrapText(ctx, source, opts.maxWidth, maxLines);
    const consumed = lines.join(' ').replace(/\s+/g, ' ').length;
    let truncated = totalLen > 0 && consumed < totalLen - 1;
    if (truncated && lines.length > 0) {
      let tail = lines[lines.length - 1];
      while (tail.length > 1 && ctx.measureText(`${tail}…`).width > opts.maxWidth) tail = tail.slice(0, -1);
      lines = [...lines.slice(0, -1), `${tail.replace(/[\s,.;:]+$/, '')}…`];
    }
    const fits = lines.length * lh <= opts.maxHeight + 1;
    last = { fontSize: size, lineHeight: lh, lines, height: lines.length * lh, truncated };
    if (fits && (!truncated || allowTruncate)) return last;
    size -= 2;
  }
  return last;
}

function drawCenteredLines(
  ctx: CanvasRenderingContext2D,
  block: FitBlock,
  centerX: number,
  topY: number
): number {
  ctx.textAlign = 'center';
  ctx.textBaseline = 'alphabetic';
  let y = topY + block.fontSize;
  for (const line of block.lines) {
    ctx.fillText(line, centerX, y);
    y += block.lineHeight;
  }
  return topY + block.height;
}

function drawLeftLines(ctx: CanvasRenderingContext2D, block: FitBlock, leftX: number, topY: number): number {
  ctx.textAlign = 'left';
  ctx.textBaseline = 'alphabetic';
  let y = topY + block.fontSize;
  for (const line of block.lines) {
    ctx.fillText(line, leftX, y);
    y += block.lineHeight;
  }
  return topY + block.height;
}

/** Centered small-caps mono caption with manual letter tracking (canvas-safe). */
function drawTrackedCentered(
  ctx: CanvasRenderingContext2D,
  text: string,
  centerX: number,
  y: number,
  tracking: number
): void {
  const chars = Array.from(text.toUpperCase());
  let total = 0;
  for (const ch of chars) total += ctx.measureText(ch).width + tracking;
  total -= tracking;
  let x = centerX - total / 2;
  ctx.textAlign = 'left';
  for (const ch of chars) {
    ctx.fillText(ch, x, y);
    x += ctx.measureText(ch).width + tracking;
  }
  ctx.textAlign = 'center';
}

function drawRule(ctx: CanvasRenderingContext2D, x0: number, x1: number, y: number, color: string, width = 2): void {
  ctx.strokeStyle = color;
  ctx.lineWidth = width;
  ctx.beginPath();
  ctx.moveTo(x0, y);
  ctx.lineTo(x1, y);
  ctx.stroke();
}

function drawDiamond(ctx: CanvasRenderingContext2D, x: number, y: number, r: number, color: string): void {
  ctx.fillStyle = color;
  ctx.beginPath();
  ctx.moveTo(x, y - r);
  ctx.lineTo(x + r, y);
  ctx.lineTo(x, y + r);
  ctx.lineTo(x - r, y);
  ctx.closePath();
  ctx.fill();
}

function addPaperGrain(ctx: CanvasRenderingContext2D, w: number, h: number, strength = 0.05, seed = 7): void {
  let s = seed >>> 0;
  const rand = (): number => {
    s = (Math.imul(s, 1664525) + 1013904223) >>> 0;
    return s / 4294967296;
  };
  for (let i = 0; i < 260; i++) {
    const x = rand() * w;
    const y = rand() * h;
    const len = 20 + rand() * 90;
    ctx.strokeStyle = rand() > 0.5 ? `rgba(60,44,28,${strength * rand()})` : `rgba(255,252,244,${strength * 1.4 * rand()})`;
    ctx.lineWidth = 1;
    ctx.beginPath();
    ctx.moveTo(x, y);
    ctx.lineTo(x + len, y + (rand() - 0.5) * 3);
    ctx.stroke();
  }
}

function excerpt(text: string, max: number): { text: string; clipped: boolean } {
  const flat = text.replace(/\s+/g, ' ').trim();
  if (flat.length <= max) return { text: flat, clipped: false };
  return { text: `${flat.slice(0, max).trimEnd()}…`, clipped: true };
}

function formatUpdated(iso: string): string {
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return iso.slice(0, 10);
  const pad = (n: number): string => String(n).padStart(2, '0');
  return `${d.getFullYear()}.${pad(d.getMonth() + 1)}.${pad(d.getDate())}`;
}

/* ------------------------------------------------------------------ */
/* Canvas textures: book cover / spine                                 */
/* ------------------------------------------------------------------ */

function drawBookCover(creation: Creation, cloth: string): THREE.CanvasTexture | null {
  const c = makeCanvas(512, 900);
  if (!c) return null;
  const { ctx } = c;
  const light = luminance(cloth) > 0.62;
  const foil = light ? '#2A2014' : '#E4C98C';
  const soft = light ? 'rgba(36,26,14,0.72)' : 'rgba(240,224,186,0.82)';

  ctx.fillStyle = cloth;
  ctx.fillRect(0, 0, 512, 900);

  /* Woven cloth texture: fine warp + weft lines */
  for (let x = 0; x < 512; x += 4) {
    ctx.fillStyle = x % 8 === 0 ? 'rgba(255,255,255,0.035)' : 'rgba(0,0,0,0.05)';
    ctx.fillRect(x, 0, 1.5, 900);
  }
  for (let y = 0; y < 900; y += 4) {
    ctx.fillStyle = y % 8 === 0 ? 'rgba(255,255,255,0.03)' : 'rgba(0,0,0,0.045)';
    ctx.fillRect(0, y, 512, 1.5);
  }
  /* Soft vignette */
  const grad = ctx.createRadialGradient(256, 430, 80, 256, 450, 560);
  grad.addColorStop(0, 'rgba(255,255,255,0.08)');
  grad.addColorStop(0.65, 'rgba(0,0,0,0.02)');
  grad.addColorStop(1, 'rgba(0,0,0,0.28)');
  ctx.fillStyle = grad;
  ctx.fillRect(0, 0, 512, 900);

  /* Foil frame: double rule */
  ctx.strokeStyle = foil;
  ctx.lineWidth = 4;
  ctx.strokeRect(34, 36, 444, 828);
  ctx.lineWidth = 1.5;
  ctx.strokeRect(46, 48, 420, 804);

  /* Kind caption */
  ctx.fillStyle = soft;
  ctx.font = `500 24px ${MONO_FAMILY}`;
  ctx.textBaseline = 'alphabetic';
  drawTrackedCentered(ctx, kindMeta(creation.kind).labelEn, 256, 118, 5);
  drawDiamond(ctx, 256, 148, 7, foil);

  /* Title — shrinks until it fits its area */
  ctx.fillStyle = light ? '#241B10' : '#F6ECD4';
  const titleBlock = layoutBlock(ctx, creation.title || '제목 없는 글', {
    maxWidth: 372,
    maxHeight: 380,
    maxSize: 58,
    minSize: 26,
    weight: 600,
    lineRatio: 1.32,
    allowTruncate: false
  });
  const titleBottom = drawCenteredLines(ctx, titleBlock, 256, 214);

  /* Rule + ornament under the title */
  const ruleY = Math.min(titleBottom + 44, 690);
  drawRule(ctx, 150, 362, ruleY, foil, 2);
  drawDiamond(ctx, 256, ruleY, 8, foil);

  /* Footer imprint */
  ctx.fillStyle = soft;
  ctx.font = `500 22px ${MONO_FAMILY}`;
  drawTrackedCentered(ctx, 'Reading Atlas', 256, 800, 5);
  ctx.font = `400 16px ${MONO_FAMILY}`;
  drawTrackedCentered(ctx, 'Personal Exhibition', 256, 838, 4);

  return toTexture(c.canvas);
}

function drawBookSpine(creation: Creation, cloth: string): THREE.CanvasTexture | null {
  const c = makeCanvas(128, 900);
  if (!c) return null;
  const { ctx } = c;
  const light = luminance(cloth) > 0.62;
  const foil = light ? '#2A2014' : '#E4C98C';

  ctx.fillStyle = cloth;
  ctx.fillRect(0, 0, 128, 900);
  for (let x = 0; x < 128; x += 4) {
    ctx.fillStyle = x % 8 === 0 ? 'rgba(255,255,255,0.05)' : 'rgba(0,0,0,0.07)';
    ctx.fillRect(x, 0, 1.5, 900);
  }
  /* Spine bands */
  for (const y of [64, 112, 788, 836]) {
    ctx.fillStyle = foil;
    ctx.fillRect(12, y, 104, y === 112 || y === 788 ? 4 : 10);
  }
  /* Vertical title */
  ctx.save();
  ctx.translate(64, 450);
  ctx.rotate(-Math.PI / 2);
  ctx.fillStyle = light ? '#241B10' : '#F6ECD4';
  const title = creation.title || '제목 없는 글';
  let size = 48;
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  while (size > 22) {
    ctx.font = `600 ${size}px ${SERIF_FAMILY}`;
    if (ctx.measureText(title).width <= 600) break;
    size -= 2;
  }
  const fitted = ctx.measureText(title).width <= 600 ? title : `${title.slice(0, Math.max(4, Math.floor(title.length * 0.7)))}…`;
  ctx.fillText(fitted, 0, 0);
  ctx.restore();
  return toTexture(c.canvas);
}

/* ------------------------------------------------------------------ */
/* Canvas textures: framed writing                                     */
/* ------------------------------------------------------------------ */

function drawFrameArtwork(
  creation: Creation,
  authorLabel: string,
  palette: ExhibitPalette
): THREE.CanvasTexture | null {
  const W = 760;
  const H = 964;
  const c = makeCanvas(W, H);
  if (!c) return null;
  const { ctx } = c;

  /* Paper ground */
  ctx.fillStyle = palette.paper;
  ctx.fillRect(0, 0, W, H);
  addPaperGrain(ctx, W, H, 0.05, 17 + (hashString(creation.id) % 97));

  /* Mat border */
  ctx.strokeStyle = 'rgba(60,46,30,0.22)';
  ctx.lineWidth = 2;
  ctx.strokeRect(26, 26, W - 52, H - 52);
  ctx.strokeStyle = palette.brass;
  ctx.lineWidth = 1;
  ctx.strokeRect(40, 40, W - 80, H - 80);

  const cx = W / 2;
  const left = 84;
  const contentW = W - 168;

  /* Kind caption */
  ctx.fillStyle = palette.wood;
  ctx.font = `500 24px ${MONO_FAMILY}`;
  ctx.textBaseline = 'alphabetic';
  drawTrackedCentered(ctx, kindMeta(creation.kind).labelEn, cx, 104, 6);
  drawRule(ctx, 180, W - 180, 124, palette.brass, 2);
  drawDiamond(ctx, cx, 124, 6, palette.brass);

  /* Title — centered, shrinks to fit up to 3 lines */
  ctx.fillStyle = palette.ink;
  const titleBlock = layoutBlock(ctx, creation.title || '제목 없는 글', {
    maxWidth: contentW,
    maxHeight: 220,
    maxSize: 52,
    minSize: 28,
    weight: 600,
    lineRatio: 1.28,
    allowTruncate: false
  });
  const titleBottom = drawCenteredLines(ctx, titleBlock, cx, 162);
  const ruleY = titleBottom + 30;
  drawRule(ctx, 250, W - 250, ruleY, 'rgba(60,46,30,0.32)', 1.5);

  /* Body excerpt — left aligned, adapts type size to the text length */
  const hasBody = cleanFlat(creation.body).length > 0;
  const hasSource = creation.sources.length > 0;
  const footerTop = 884;
  const bodyTop = ruleY + 30;
  const bodyMaxHeight = footerTop - bodyTop - (hasSource ? 128 : 12);
  if (hasBody && bodyMaxHeight > 60) {
    ctx.fillStyle = palette.ink;
    const { text, clipped } = excerpt(creation.body, 300);
    const bodyBlock = layoutBlock(ctx, text, {
      maxWidth: contentW,
      maxHeight: bodyMaxHeight,
      maxSize: 30,
      minSize: 17,
      weight: 400,
      family: SERIF_FAMILY,
      lineRatio: 1.52,
      allowTruncate: true
    });
    if (clipped && !bodyBlock.truncated && bodyBlock.lines.length > 0) {
      const last = bodyBlock.lines[bodyBlock.lines.length - 1];
      bodyBlock.lines[bodyBlock.lines.length - 1] = last.endsWith('…') ? last : `${last}…`;
    }
    drawLeftLines(ctx, bodyBlock, left, bodyTop);
  }

  /* Source quote + attribution */
  let cursorY = footerTop;
  if (hasSource) {
    const src = creation.sources[0];
    const quote = (src.excerpt ?? '').trim();
    const attribution = [src.authorName, src.bookTitle].filter(Boolean).join(' · ');
    const blockTop = footerTop - 118;
    drawRule(ctx, left, W - left, blockTop, 'rgba(60,46,30,0.24)', 1.5);
    let y = blockTop + 14;
    if (quote) {
      ctx.fillStyle = palette.ink;
      ctx.font = `italic 400 22px ${SERIF_FAMILY}`;
      const qBlock = layoutBlock(ctx, `“${quote}”`, {
        maxWidth: contentW,
        maxHeight: 46,
        maxSize: 22,
        minSize: 15,
        weight: 400,
        family: SERIF_FAMILY,
        lineRatio: 1.3,
        allowTruncate: true
      });
      y = drawLeftLines(ctx, qBlock, left, y) + 4;
    }
    if (attribution) {
      ctx.fillStyle = palette.muted;
      ctx.font = `500 18px ${MONO_FAMILY}`;
      ctx.textAlign = 'left';
      const clipped = attribution.length > 46 ? `${attribution.slice(0, 45)}…` : attribution;
      ctx.fillText(`— ${clipped}`, left, Math.min(y + 18, footerTop - 4));
    }
    cursorY = footerTop;
  }

  /* Byline footer */
  drawRule(ctx, 180, W - 180, cursorY - 4, 'rgba(60,46,30,0.22)', 1.5);
  ctx.fillStyle = palette.wood;
  ctx.font = `500 20px ${MONO_FAMILY}`;
  drawTrackedCentered(ctx, `지은이 · ${authorLabel}`, cx, cursorY + 30, 2);
  ctx.fillStyle = palette.muted;
  ctx.font = `400 17px ${MONO_FAMILY}`;
  drawTrackedCentered(ctx, `v${creation.currentVersion} · ${formatUpdated(creation.updatedAt)}`, cx, cursorY + 58, 2);

  return toTexture(c.canvas);
}

/* ------------------------------------------------------------------ */
/* Canvas textures: lectern open manuscript pages                      */
/* ------------------------------------------------------------------ */

function drawLecternPage(
  creation: Creation,
  authorLabel: string,
  side: 'left' | 'right',
  palette: ExhibitPalette
): THREE.CanvasTexture | null {
  const W = 480;
  const H = 640;
  const c = makeCanvas(W, H);
  if (!c) return null;
  const { ctx } = c;

  ctx.fillStyle = '#F8F2E4';
  ctx.fillRect(0, 0, W, H);
  addPaperGrain(ctx, W, H, 0.045, side === 'left' ? 31 : 53);

  /* Gutter shading near the spine edge */
  const gutterX = side === 'left' ? W : 0;
  const gGrad = ctx.createLinearGradient(gutterX, 0, side === 'left' ? W - 70 : 70, 0);
  gGrad.addColorStop(0, 'rgba(70,50,26,0.26)');
  gGrad.addColorStop(1, 'rgba(70,50,26,0)');
  ctx.fillStyle = gGrad;
  ctx.fillRect(side === 'left' ? W - 70 : 0, 0, 70, H);

  /* Inner margin + subtle edge rule */
  const cx = W / 2;
  const left = side === 'left' ? 44 : 40;
  const right = W - (side === 'left' ? 40 : 44);
  const contentW = right - left;

  ctx.strokeStyle = 'rgba(70,52,30,0.18)';
  ctx.lineWidth = 1.5;
  ctx.strokeRect(side === 'left' ? 22 : 16, 22, W - 38, H - 44);

  ctx.textBaseline = 'alphabetic';
  if (side === 'left') {
    /* Title page: kind, title, meta, sources */
    ctx.fillStyle = palette.wood;
    ctx.font = `500 19px ${MONO_FAMILY}`;
    drawTrackedCentered(ctx, kindMeta(creation.kind).labelEn, cx, 92, 4);
    drawRule(ctx, 130, W - 130, 108, palette.brass, 1.5);
    drawDiamond(ctx, cx, 108, 5, palette.brass);

    ctx.fillStyle = palette.ink;
    const titleBlock = layoutBlock(ctx, creation.title || '제목 없는 글', {
      maxWidth: contentW - 10,
      maxHeight: 190,
      maxSize: 38,
      minSize: 20,
      weight: 600,
      lineRatio: 1.28,
      allowTruncate: false
    });
    const titleBottom = drawCenteredLines(ctx, titleBlock, cx, 138);
    drawRule(ctx, 160, W - 160, titleBottom + 26, 'rgba(60,46,30,0.3)', 1.5);

    ctx.fillStyle = palette.muted;
    ctx.font = `500 17px ${MONO_FAMILY}`;
    drawTrackedCentered(ctx, `지은이 · ${authorLabel}`, cx, titleBottom + 62, 1.5);
    drawTrackedCentered(ctx, `v${creation.currentVersion} · ${formatUpdated(creation.updatedAt)}`, cx, titleBottom + 88, 1.5);

    const src = creation.sources[0];
    if (src) {
      const blockTop = Math.max(titleBottom + 128, 430);
      drawRule(ctx, left + 14, right - 14, blockTop, 'rgba(60,46,30,0.22)', 1.5);
      ctx.fillStyle = palette.wood;
      ctx.font = `500 16px ${MONO_FAMILY}`;
      drawTrackedCentered(ctx, 'Source', cx, blockTop + 32, 3);
      const attribution = [src.authorName, src.bookTitle].filter(Boolean).join('\n');
      ctx.fillStyle = palette.ink;
      const srcBlock = layoutBlock(ctx, attribution, {
        maxWidth: contentW - 24,
        maxHeight: 96,
        maxSize: 19,
        minSize: 13,
        weight: 500,
        family: SERIF_FAMILY,
        lineRatio: 1.36,
        allowTruncate: true
      });
      drawCenteredLines(ctx, srcBlock, cx, blockTop + 46);
    }
    ctx.fillStyle = palette.muted;
    ctx.font = `400 14px ${MONO_FAMILY}`;
    drawTrackedCentered(ctx, 'Reading Atlas · Exhibition', cx, H - 40, 2);
  } else {
    /* Body page: running head + writing excerpt */
    ctx.fillStyle = palette.muted;
    ctx.font = `500 15px ${MONO_FAMILY}`;
    drawTrackedCentered(ctx, creation.title || '제목 없는 글', cx, 70, 1.5);
    drawRule(ctx, left, right, 86, 'rgba(60,46,30,0.28)', 1.5);

    const bodyTop = 112;
    const bodyBottom = H - 76;
    ctx.fillStyle = palette.ink;
    const bodyText = cleanFlat(creation.body) || '—';
    const bodyBlock = layoutBlock(ctx, bodyText, {
      maxWidth: contentW,
      maxHeight: bodyBottom - bodyTop,
      maxSize: 24,
      minSize: 13,
      weight: 400,
      family: SERIF_FAMILY,
      lineRatio: 1.62,
      allowTruncate: true
    });
    drawLeftLines(ctx, bodyBlock, left, bodyTop);

    ctx.fillStyle = palette.muted;
    ctx.font = `400 15px ${MONO_FAMILY}`;
    ctx.textAlign = 'center';
    ctx.fillText('— 1 —', cx, H - 42);
    ctx.textAlign = 'left';
  }

  return toTexture(c.canvas);
}

/* ------------------------------------------------------------------ */
/* Mesh builders                                                       */
/* ------------------------------------------------------------------ */

interface BuiltPart {
  group: THREE.Group;
  materials: THREE.Material[];
  textures: THREE.Texture[];
}

function matStandard(color: string, roughness: number, metalness: number, extra: Partial<THREE.MeshStandardMaterialParameters> = {}): THREE.MeshStandardMaterial {
  return new THREE.MeshStandardMaterial({ color, roughness, metalness, ...extra });
}

function addBox(
  parent: THREE.Object3D,
  w: number,
  h: number,
  d: number,
  x: number,
  y: number,
  z: number,
  material: THREE.Material,
  opts: { cast?: boolean; receive?: boolean; rx?: number; ry?: number; rz?: number; geo?: THREE.BufferGeometry } = {}
): THREE.Mesh {
  const mesh = new THREE.Mesh(opts.geo ?? new THREE.BoxGeometry(w, h, d), material);
  mesh.position.set(x, y, z);
  if (opts.rx) mesh.rotation.x = opts.rx;
  if (opts.ry) mesh.rotation.y = opts.ry;
  if (opts.rz) mesh.rotation.z = opts.rz;
  mesh.castShadow = opts.cast === true;
  mesh.receiveShadow = opts.receive !== false;
  parent.add(mesh);
  return mesh;
}

function buildBookObject(creation: Creation, palette: ExhibitPalette): BuiltPart {
  const group = new THREE.Group();
  const materials: THREE.Material[] = [];
  const textures: THREE.Texture[] = [];
  const cloth = palette.cloth[hashString(creation.id) % palette.cloth.length] ?? palette.cloth[0];

  const coverTex = drawBookCover(creation, cloth);
  const spineTex = drawBookSpine(creation, cloth);
  if (coverTex) textures.push(coverTex);
  if (spineTex) textures.push(spineTex);

  const clothMat = matStandard(cloth, 0.86, 0.02);
  const pagesMat = matStandard('#EFE6CF', 0.9, 0.0);
  const coverMat = matStandard('#ffffff', 0.82, 0.04, coverTex ? { map: coverTex } : { color: cloth });
  const spineMat = matStandard('#ffffff', 0.84, 0.04, spineTex ? { map: spineTex } : { color: cloth });
  materials.push(clothMat, pagesMat, coverMat, spineMat);

  const geo = new RoundedBoxGeometry(BOOK_WIDTH, BOOK_HEIGHT, BOOK_DEPTH, 3, 0.012);
  /* BoxGeometry material order: +x, -x, +y, -y, +z (front cover), -z (back) */
  const book = new THREE.Mesh(geo, [pagesMat, spineMat, pagesMat, pagesMat, coverMat, clothMat]);
  book.castShadow = true;
  book.receiveShadow = true;
  group.add(book);

  /* Gold page-edge glint along the right edge (thin brass foil) */
  const foilMat = matStandard('#D6B36C', 0.36, 0.72);
  materials.push(foilMat);
  addBox(group, 0.006, BOOK_HEIGHT - 0.024, BOOK_DEPTH - 0.02, BOOK_WIDTH / 2 + 0.001, 0, 0, foilMat, { cast: false, receive: false });

  return { group, materials, textures };
}

function buildFrameObject(creation: Creation, authorLabel: string, palette: ExhibitPalette): BuiltPart {
  const group = new THREE.Group();
  const materials: THREE.Material[] = [];
  const textures: THREE.Texture[] = [];

  const W = FRAME_WIDTH;
  const H = FRAME_HEIGHT;
  const border = 0.055;
  const innerW = W - border * 2 - 0.02;
  const innerH = H - border * 2 - 0.02;
  const depth = 0.055;

  const woodMat = matStandard(palette.wood, 0.56, 0.06);
  const woodDarkMat = matStandard(palette.woodDark, 0.62, 0.05);
  const brassMat = matStandard(palette.brass, 0.32, 0.82);
  const backMat = matStandard(palette.woodDark, 0.78, 0.02);
  materials.push(woodMat, woodDarkMat, brassMat, backMat);

  /* Backing board */
  addBox(group, W - 0.02, H - 0.02, 0.02, 0, 0, 0.0, backMat, { receive: true });
  /* Walnut frame bars */
  addBox(group, W, border, depth, 0, H / 2 - border / 2, depth / 2, woodMat, { cast: true });
  addBox(group, W, border, depth, 0, -(H / 2 - border / 2), depth / 2, woodMat, { cast: true });
  addBox(group, border, H - border * 2, depth, -(W / 2 - border / 2), 0, depth / 2, woodMat, { cast: true });
  addBox(group, border, H - border * 2, depth, W / 2 - border / 2, 0, depth / 2, woodMat, { cast: true });
  /* Brass inner bead */
  const bead = 0.012;
  const bz = depth / 2 + 0.004;
  const innerWHalf = innerW / 2;
  const innerHHalf = innerH / 2;
  addBox(group, innerW + bead * 2, bead, 0.012, 0, innerHHalf + bead / 2, bz, brassMat, { receive: false });
  addBox(group, innerW + bead * 2, bead, 0.012, 0, -(innerHHalf + bead / 2), bz, brassMat, { receive: false });
  addBox(group, bead, innerH, 0.012, -(innerWHalf + bead / 2), 0, bz, brassMat, { receive: false });
  addBox(group, bead, innerH, 0.012, innerWHalf + bead / 2, 0, bz, brassMat, { receive: false });
  /* Corner brass squares */
  for (const sx of [-1, 1]) {
    for (const sy of [-1, 1]) {
      addBox(group, 0.05, 0.05, 0.012, sx * (W / 2 - 0.025), sy * (H / 2 - 0.025), depth + 0.001, brassMat, { receive: false });
    }
  }

  /* Artwork plane */
  const tex = drawFrameArtwork(creation, authorLabel, palette);
  if (tex) {
    textures.push(tex);
    const artMat = new THREE.MeshStandardMaterial({
      map: tex,
      roughness: 0.88,
      metalness: 0.0,
      emissive: new THREE.Color('#ffffff'),
      emissiveMap: tex,
      emissiveIntensity: 0.22
    });
    materials.push(artMat);
    const art = new THREE.Mesh(new THREE.PlaneGeometry(innerW, innerH), artMat);
    art.position.set(0, 0, 0.012);
    group.add(art);
  } else {
    const blankMat = matStandard(palette.paper, 0.9, 0);
    materials.push(blankMat);
    addBox(group, innerW, innerH, 0.006, 0, 0, 0.012, blankMat, { receive: false });
  }

  return { group, materials, textures };
}

function buildLecternObject(creation: Creation, authorLabel: string, palette: ExhibitPalette): BuiltPart {
  const group = new THREE.Group();
  const materials: THREE.Material[] = [];
  const textures: THREE.Texture[] = [];

  const woodMat = matStandard(palette.wood, 0.56, 0.05);
  const woodDarkMat = matStandard(palette.woodDark, 0.64, 0.05);
  const brassMat = matStandard(palette.brass, 0.32, 0.84);
  const leatherMat = matStandard(palette.cloth[0], 0.68, 0.04);
  materials.push(woodMat, woodDarkMat, brassMat, leatherMat);

  /* Stepped plinth */
  addBox(group, 0.56, 0.07, 0.44, 0, 0.035, 0, woodDarkMat, { cast: true });
  addBox(group, 0.46, 0.045, 0.35, 0, 0.0925, 0, woodMat, { cast: true });
  /* Brass base inlay */
  addBox(group, 0.5, 0.012, 0.39, 0, 0.074, 0, brassMat, { cast: false });

  /* Turned column */
  const column = new THREE.Mesh(new THREE.CylinderGeometry(0.052, 0.078, 0.74, 18), woodMat);
  column.position.set(0, 0.115 + 0.37, 0);
  column.castShadow = true;
  column.receiveShadow = true;
  group.add(column);
  const collar = new THREE.Mesh(new THREE.CylinderGeometry(0.085, 0.092, 0.035, 20), brassMat);
  collar.position.set(0, 0.135, 0);
  collar.castShadow = true;
  group.add(collar);
  const neck = new THREE.Mesh(new THREE.CylinderGeometry(0.068, 0.056, 0.05, 20), brassMat);
  neck.position.set(0, 0.855, 0);
  neck.castShadow = true;
  group.add(neck);

  /* Slanted reading top */
  const tilt = 0.42;
  const topGroup = new THREE.Group();
  topGroup.position.set(0, 0.965, 0.02);
  topGroup.rotation.x = tilt;
  group.add(topGroup);

  const topBoard = addBox(topGroup, 0.66, 0.05, 0.48, 0, 0, 0, woodMat, { cast: true });
  topBoard.name = 'lectern_top';
  /* Brass edge band + front ledge rail */
  addBox(topGroup, 0.68, 0.02, 0.03, 0, 0.026, 0.235, brassMat, { cast: true });
  addBox(topGroup, 0.03, 0.02, 0.49, 0.33, 0.026, 0, brassMat, { cast: false });
  addBox(topGroup, 0.03, 0.02, 0.49, -0.33, 0.026, 0, brassMat, { cast: false });
  /* Brass corner caps */
  for (const sx of [-1, 1]) {
    addBox(topGroup, 0.05, 0.03, 0.05, sx * 0.31, 0.03, 0.2, brassMat, { cast: false });
  }

  /* Open manuscript lying on the slanted top */
  const bookGroup = new THREE.Group();
  bookGroup.position.set(0, 0.04, 0.0);
  topGroup.add(bookGroup);

  addBox(bookGroup, 0.58, 0.022, 0.4, 0, 0.011, 0, leatherMat, { cast: true });
  const pageBlockMat = matStandard('#EFE7D2', 0.92, 0.0);
  materials.push(pageBlockMat);
  addBox(bookGroup, 0.27, 0.02, 0.36, -0.14, 0.032, 0, pageBlockMat, { cast: false });
  addBox(bookGroup, 0.27, 0.02, 0.36, 0.14, 0.032, 0, pageBlockMat, { cast: false });
  /* Gutter shadow strip */
  const gutterMat = matStandard('#6E5B42', 0.9, 0.0);
  materials.push(gutterMat);
  addBox(bookGroup, 0.012, 0.024, 0.36, 0, 0.032, 0, gutterMat, { cast: false });

  const leftTex = drawLecternPage(creation, authorLabel, 'left', palette);
  const rightTex = drawLecternPage(creation, authorLabel, 'right', palette);
  const pageMaterials: THREE.MeshStandardMaterial[] = [];
  const addPage = (tex: THREE.CanvasTexture | null, x: number): void => {
    const mat = new THREE.MeshStandardMaterial({
      map: tex ?? null,
      color: tex ? '#ffffff' : '#F3EAD6',
      roughness: 0.9,
      metalness: 0.0,
      emissive: new THREE.Color('#ffffff'),
      emissiveMap: tex ?? null,
      emissiveIntensity: tex ? 0.2 : 0.0
    });
    materials.push(mat);
    pageMaterials.push(mat);
    const plane = new THREE.Mesh(new THREE.PlaneGeometry(0.26, 0.35), mat);
    plane.rotation.x = -Math.PI / 2;
    plane.position.set(x, 0.0425, 0);
    plane.receiveShadow = true;
    bookGroup.add(plane);
  };
  if (leftTex) textures.push(leftTex);
  if (rightTex) textures.push(rightTex);
  addPage(leftTex, -0.142);
  addPage(rightTex, 0.142);

  /* Ribbon bookmark hanging off the lower edge */
  const ribbonMat = matStandard('#8A3B32', 0.8, 0.02);
  materials.push(ribbonMat);
  addBox(bookGroup, 0.028, 0.012, 0.17, 0.05, 0.047, -0.26, ribbonMat, { cast: false, rx: 0.75 });

  return { group, materials, textures };
}

/* ------------------------------------------------------------------ */
/* PR #19 — Writing Frame & Display Table builders                     */
/* ------------------------------------------------------------------ */

function buildWritingFrameObject(
  creation: Creation,
  authorLabel: string,
  palette: ExhibitPalette
): { group: THREE.Group; materials: THREE.Material[]; textures: THREE.Texture[] } {
  const group = new THREE.Group();
  const materials: THREE.Material[] = [];
  const textures: THREE.Texture[] = [];

  const w = 0.56;
  const h = 0.92;
  const railMat = matStandard(palette.woodDark, 0.52, 0.08);
  const brassMat = matStandard(palette.brass, 0.34, 0.8);
  materials.push(railMat, brassMat);

  // Hanging top & weighted bottom walnut/brass rails (editorial scroll panel look)
  addBox(group, w + 0.08, 0.045, 0.036, 0, h / 2 + 0.02, 0.02, railMat, { cast: true });
  addBox(group, w + 0.08, 0.045, 0.036, 0, -h / 2 - 0.02, 0.02, railMat, { cast: true });
  addBox(group, w + 0.02, 0.012, 0.04, 0, h / 2 - 0.002, 0.024, brassMat, { cast: false });
  addBox(group, w + 0.02, 0.012, 0.04, 0, -h / 2 + 0.002, 0.024, brassMat, { cast: false });

  // Canvas-laid archival paper manuscript sheet
  const c = makeCanvas(512, 832);
  let paperMat: THREE.Material;
  if (c) {
    const { ctx } = c;
    ctx.fillStyle = palette.paper;
    ctx.fillRect(0, 0, 512, 832);
    ctx.strokeStyle = 'rgba(130, 108, 72, 0.25)';
    ctx.lineWidth = 2;
    ctx.strokeRect(24, 24, 464, 784);
    ctx.fillStyle = palette.muted;
    ctx.font = `500 18px ${MONO_FAMILY}`;
    ctx.fillText(kindMeta(creation.kind).labelEn.toUpperCase(), 52, 76);
    ctx.fillStyle = palette.ink;
    ctx.font = `600 32px ${SERIF_FAMILY}`;
    const titleText = (creation.title || 'Untitled').slice(0, 26);
    ctx.fillText(titleText, 52, 132);
    ctx.strokeStyle = 'rgba(184, 138, 68, 0.55)';
    ctx.beginPath();
    ctx.moveTo(52, 158);
    ctx.lineTo(180, 158);
    ctx.stroke();

    ctx.fillStyle = palette.ink;
    ctx.font = `400 22px ${SERIF_FAMILY}`;
    const words = (creation.body || '').replace(/\s+/g, ' ').trim();
    const lineLen = 22;
    let y = 216;
    for (let i = 0; i < words.length && y < 710; i += lineLen) {
      ctx.fillText(words.slice(i, i + lineLen), 52, y);
      y += 38;
    }

    ctx.fillStyle = palette.muted;
    ctx.font = `400 17px ${MONO_FAMILY}`;
    ctx.fillText(authorLabel, 52, 768);

    const tex = toTexture(c.canvas);
    textures.push(tex);
    paperMat = new THREE.MeshStandardMaterial({ map: tex, roughness: 0.9, metalness: 0.0 });
  } else {
    paperMat = matStandard(palette.paper, 0.9, 0.0);
  }
  materials.push(paperMat);
  const sheet = new THREE.Mesh(new THREE.BoxGeometry(w, h, 0.014), paperMat);
  sheet.position.set(0, 0, 0.016);
  sheet.receiveShadow = true;
  sheet.castShadow = true;
  group.add(sheet);

  return { group, materials, textures };
}

function buildDisplayTableObject(
  creation: Creation,
  _authorLabel: string,
  palette: ExhibitPalette
): { group: THREE.Group; materials: THREE.Material[]; textures: THREE.Texture[] } {
  const group = new THREE.Group();
  const materials: THREE.Material[] = [];
  const textures: THREE.Texture[] = [];

  const woodMat = matStandard(palette.wood, 0.56, 0.05);
  const woodDarkMat = matStandard(palette.woodDark, 0.6, 0.06);
  const brassMat = matStandard(palette.brass, 0.34, 0.8);
  const clothMat = matStandard(palette.cloth[0] ?? '#1E4D3B', 0.78, 0.04);
  const paperMat = matStandard(palette.paper, 0.88, 0.0);
  materials.push(woodMat, woodDarkMat, brassMat, clothMat, paperMat);

  // Compact walnut display table (0.64 × 0.44 m, height 0.78 m)
  addBox(group, 0.64, 0.04, 0.44, 0, 0.76, 0, woodMat, { cast: true, receive: true });
  addBox(group, 0.56, 0.05, 0.36, 0, 0.72, 0, woodDarkMat, { cast: true });
  for (const lx of [-0.24, 0.24]) {
    for (const lz of [-0.15, 0.15]) {
      addBox(group, 0.042, 0.72, 0.042, lx, 0.36, lz, woodDarkMat, { cast: true });
    }
  }
  // Small brass gallery trim
  addBox(group, 0.65, 0.01, 0.45, 0, 0.78, 0, brassMat, { cast: false });

  // Curated objects resting flush on tabletop (y = 0.785)
  const book = buildBookObject(creation, palette);
  materials.push(...book.materials);
  textures.push(...book.textures);
  book.group.position.set(-0.14, 0.815, 0.02);
  book.group.rotation.set(-Math.PI / 2, 0, -0.18);
  group.add(book.group);

  // Archival paper note card + brass plaque stand
  addBox(group, 0.22, 0.008, 0.16, 0.15, 0.789, 0.03, paperMat, { cast: false, ry: 0.14 });
  addBox(group, 0.18, 0.07, 0.012, 0.14, 0.82, -0.12, brassMat, { cast: false, rx: -0.3 });

  return { group, materials, textures };
}

/* ------------------------------------------------------------------ */
/* Public factory                                                      */
/* ------------------------------------------------------------------ */

function wallFromRotY(rotY: number): WallSide | null {
  const norm = Math.atan2(Math.sin(rotY), Math.cos(rotY));
  if (Math.abs(norm) < 0.35) return 'north';
  if (Math.abs(Math.abs(norm) - Math.PI) < 0.35) return 'south';
  if (Math.abs(norm - Math.PI / 2) < 0.35) return 'west';
  if (Math.abs(norm + Math.PI / 2) < 0.35) return 'east';
  return null;
}

/**
 * Builds one exhibition piece positioned for the current room layout.
 * Returns null when the linked creation is missing (nothing to show).
 */
export function createExhibitionObject(
  item: ExhibitionDisplayItem,
  ctx: ExhibitionBuildContext
): BuiltExhibitionObject | null {
  const creation = item.creation;
  if (!creation) return null;
  const palette = PALETTES[ctx.themeId] ?? PALETTES['classic-library'];
  const resolved = resolveExhibitionPlacement(item.exhibition.slotKey, ctx.spaceType, ctx.placements);
  const type: 'shelf' | 'frame' | 'lectern' = resolved
    ? resolved.kind
    : item.exhibition.exhibitionType === 'bookshelf'
      ? 'shelf'
      : item.exhibition.exhibitionType === 'frame'
        ? 'frame'
        : 'lectern';
  const displayKind = item.exhibition.displayKind ?? item.exhibition.exhibitionType;
  const group = new THREE.Group();
  let materials: THREE.Material[] = [];
  let textures: THREE.Texture[] = [];
  let wall: WallSide | null = null;

  if (type === 'shelf') {
    const part = buildBookObject(creation, palette);
    materials = part.materials;
    textures = part.textures;
    if (resolved && resolved.kind === 'shelf') {
      const p = resolved.placement;
      group.position.set(p.positionX, p.positionY, p.positionZ);
      group.rotation.y = p.rotationY;
      group.scale.set(p.scaleX, p.scaleY, p.scaleZ);
      part.group.position.set(resolved.local.x, resolved.local.y, resolved.local.z);
      group.add(part.group);
    } else {
      /* The bookcase was removed — show the book on a small walnut stand instead of floating. */
      const pos = item.exhibition.position;
      group.position.set(pos.x, 0, pos.z);
      group.rotation.y = pos.rotY;
      const plinthMat = matStandard(palette.woodDark, 0.6, 0.05);
      const plinthTopMat = matStandard(palette.wood, 0.55, 0.05);
      materials.push(plinthMat, plinthTopMat);
      addBox(group, 0.36, 0.06, 0.26, 0, 0.03, 0, plinthMat, { cast: true });
      addBox(group, 0.3, 0.025, 0.2, 0, 0.0725, 0, plinthTopMat, { cast: true });
      part.group.position.set(0, 0.085 + BOOK_HEIGHT / 2, 0);
      group.add(part.group);
    }
  } else if (type === 'frame') {
    const part =
      displayKind === 'writing_frame'
        ? buildWritingFrameObject(creation, item.authorLabel, palette)
        : buildFrameObject(creation, item.authorLabel, palette);
    materials = part.materials;
    textures = part.textures;
    const position = resolved && resolved.kind === 'frame' ? resolved.position : item.exhibition.position;
    wall = resolved && resolved.kind === 'frame' ? resolved.wall : wallFromRotY(position.rotY);
    group.position.set(position.x, position.y, position.z);
    group.rotation.y = position.rotY;
    group.add(part.group);
  } else {
    const part =
      displayKind === 'display_table'
        ? buildDisplayTableObject(creation, item.authorLabel, palette)
        : buildLecternObject(creation, item.authorLabel, palette);
    materials = part.materials;
    textures = part.textures;
    const position = resolved && resolved.kind === 'lectern' ? resolved.position : lecternPosition(ctx.spaceType);
    group.position.set(position.x, position.y, position.z);
    group.rotation.y = position.rotY;
    group.add(part.group);
  }

  // PR #19 — apply user move/rotate offset cleanly relative to resolved slot
  const off = item.exhibition.offset;
  if (off) {
    group.position.x += off.x;
    group.position.y += off.y;
    group.position.z += off.z;
    group.rotation.y += off.rotY;
  }

  group.name = `exhibition_${item.exhibition.id}`;
  group.userData.exhibitionId = item.exhibition.id;
  group.userData.exhibitionType = type;
  group.userData.displayKind = displayKind;
  group.userData.slotKey = item.exhibition.slotKey;
  group.traverse((obj) => {
    obj.userData.exhibitionId = item.exhibition.id;
    obj.userData.exhibitionType = type;
    obj.userData.displayKind = displayKind;
  });

  return { group, wall, materials, textures };
}

export function disposeExhibitionObject(built: BuiltExhibitionObject): void {
  built.group.traverse((obj) => {
    const mesh = obj as THREE.Mesh;
    if (mesh.geometry) mesh.geometry.dispose();
    const mat = mesh.material as THREE.Material | THREE.Material[] | undefined;
    const list = Array.isArray(mat) ? mat : mat ? [mat] : [];
    for (const m of list) m.dispose();
  });
  for (const t of built.textures) t.dispose();
}
