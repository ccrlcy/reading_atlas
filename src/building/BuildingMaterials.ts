import * as THREE from 'three';

/**
 * Reading Atlas — Shared Building procedural materials.
 *
 * Every surface (plaster, plank floor, walnut wainscoting, emerald runner, rugs,
 * enamel signage) is painted onto an offscreen canvas at runtime so the building
 * ships with zero extra asset bytes while still reading as textured, lived-in
 * architecture instead of flat untextured boxes.
 */

const MONO = '"IBM Plex Mono", "Pretendard", monospace';
const SANS = '"Pretendard", "Inter", sans-serif';
const SERIF = '"Hahmlet", "Newsreader", serif';

function mulberry32(seed: number): () => number {
  let a = seed >>> 0;
  return () => {
    a = (a + 0x6d2b79f5) >>> 0;
    let t = a;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

function makeCanvasTexture(
  width: number,
  height: number,
  draw: (ctx: CanvasRenderingContext2D, w: number, h: number) => void
): THREE.CanvasTexture {
  const canvas = document.createElement('canvas');
  canvas.width = width;
  canvas.height = height;
  const ctx = canvas.getContext('2d')!;
  draw(ctx, width, height);
  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.wrapS = THREE.RepeatWrapping;
  tex.wrapT = THREE.RepeatWrapping;
  tex.anisotropy = 4;
  return tex;
}

export function standardMat(
  color: string,
  roughness = 0.75,
  metalness = 0.04,
  extra: THREE.MeshStandardMaterialParameters = {}
): THREE.MeshStandardMaterial {
  return new THREE.MeshStandardMaterial({ color, roughness, metalness, ...extra });
}

/* ------------------------------------------------------------------ */
/* Ivory plaster walls (subtle limewash mottling + trowel streaks)     */
/* ------------------------------------------------------------------ */

export function makePlasterMaterial(repeatX: number, repeatY: number, tint = '#F5F3EE'): THREE.MeshStandardMaterial {
  const base = new THREE.Color(tint);
  const light = `#${base.clone().offsetHSL(0, 0, 0.025).getHexString()}`;
  const shade = `#${base.clone().offsetHSL(0.01, 0.03, -0.055).getHexString()}`;
  const tex = makeCanvasTexture(256, 256, (ctx, w, h) => {
    const rand = mulberry32(11);
    ctx.fillStyle = tint;
    ctx.fillRect(0, 0, w, h);
    for (let i = 0; i < 320; i++) {
      const x = rand() * w;
      const y = rand() * h;
      const r = 10 + rand() * 38;
      ctx.fillStyle = rand() > 0.5 ? light : shade;
      ctx.globalAlpha = 0.028 + rand() * 0.035;
      ctx.beginPath();
      ctx.ellipse(x, y, r, r * (0.45 + rand() * 0.4), rand() * Math.PI, 0, Math.PI * 2);
      ctx.fill();
    }
    ctx.globalAlpha = 1;
    // Faint vertical trowel streaks
    for (let i = 0; i < 70; i++) {
      const x = rand() * w;
      ctx.strokeStyle = rand() > 0.5 ? light : shade;
      ctx.globalAlpha = 0.05;
      ctx.lineWidth = 1;
      ctx.beginPath();
      ctx.moveTo(x, rand() * h);
      ctx.lineTo(x + (rand() - 0.5) * 6, rand() * h);
      ctx.stroke();
    }
    ctx.globalAlpha = 1;
  });
  tex.repeat.set(repeatX, repeatY);
  return standardMat('#ffffff', 0.9, 0.0, { map: tex });
}

/* ------------------------------------------------------------------ */
/* Hardwood floor planks                                               */
/* ------------------------------------------------------------------ */

export interface FloorPalette {
  /** Four alternating plank colors (one per plank in the 4-plank canvas tile). */
  planks: string[];
  /** Light grain streak color (rgba) */
  grainLight?: string;
  /** Dark grain streak color (rgba) */
  grainDark?: string;
  /** Plank joint / gap color (rgba) */
  gap?: string;
  /** Edge highlight color (rgba) */
  edgeLight?: string;
  /** Surface roughness (default 0.7) */
  roughness?: number;
}

export const CLASSIC_FLOOR_PALETTE: FloorPalette = {
  planks: ['#6B4A33', '#75513A', '#5F412D', '#704C35']
};

export function makeFloorMaterial(
  repeatX: number,
  repeatY: number,
  palette: FloorPalette = CLASSIC_FLOOR_PALETTE
): THREE.MeshStandardMaterial {
  const planks = palette.planks;
  const grainLight = palette.grainLight ?? 'rgba(255,225,190,0.07)';
  const grainDark = palette.grainDark ?? 'rgba(30,18,10,0.12)';
  const gap = palette.gap ?? 'rgba(34,21,12,0.6)';
  const edgeLight = palette.edgeLight ?? 'rgba(255,235,210,0.08)';
  const tex = makeCanvasTexture(512, 512, (ctx, w, h) => {
    const rand = mulberry32(23);
    const plankW = w / 4;
    for (let p = 0; p < 4; p++) {
      const x0 = p * plankW;
      ctx.fillStyle = planks[p % planks.length];
      ctx.fillRect(x0, 0, plankW, h);
      // Subtle plank-to-plank tonal variation
      ctx.fillStyle = p % 2 === 0 ? 'rgba(255,240,220,0.025)' : 'rgba(20,12,6,0.035)';
      ctx.fillRect(x0, 0, plankW, h);
      // Grain
      for (let g = 0; g < 46; g++) {
        const gx = x0 + 4 + rand() * (plankW - 8);
        const gy = rand() * h;
        ctx.strokeStyle = rand() > 0.5 ? grainLight : grainDark;
        ctx.lineWidth = 0.8 + rand() * 1.6;
        ctx.beginPath();
        ctx.moveTo(gx, gy);
        ctx.bezierCurveTo(gx + (rand() - 0.5) * 6, gy + 30, gx + (rand() - 0.5) * 6, gy + 70, gx + (rand() - 0.5) * 5, gy + 110);
        ctx.stroke();
      }
      // End joints, staggered per plank
      const jointY = ((p * 137 + 43) % 512);
      ctx.fillStyle = gap;
      ctx.fillRect(x0, jointY, plankW, 2);
      ctx.fillStyle = edgeLight;
      ctx.fillRect(x0, jointY + 2, plankW, 1);
      // Plank gap
      ctx.fillStyle = gap;
      ctx.fillRect(x0, 0, 2.5, h);
      ctx.fillStyle = edgeLight;
      ctx.fillRect(x0 + 2.5, 0, 1.5, h);
    }
  });
  tex.repeat.set(repeatX, repeatY);
  return standardMat('#ffffff', palette.roughness ?? 0.7, 0.03, { map: tex });
}

/* ------------------------------------------------------------------ */
/* Walnut wainscoting with raised panels                               */
/* ------------------------------------------------------------------ */

export interface WainscotPalette {
  base: string;
  panel: string;
  inset: string;
  highlight: string;
  shadow: string;
  line: string;
  grainLight: string;
  grainDark: string;
}

export const CLASSIC_WAINSCOT_PALETTE: WainscotPalette = {
  base: '#5A3E2B',
  panel: '#644630',
  inset: '#5C402C',
  highlight: 'rgba(255,225,190,0.16)',
  shadow: 'rgba(15,8,4,0.32)',
  line: 'rgba(20,12,6,0.45)',
  grainLight: 'rgba(255,220,180,0.028)',
  grainDark: 'rgba(20,10,5,0.075)'
};

export function makeWainscotMaterial(
  repeatX: number,
  palette: WainscotPalette = CLASSIC_WAINSCOT_PALETTE
): THREE.MeshStandardMaterial {
  const tex = makeCanvasTexture(512, 256, (ctx, w, h) => {
    const rand = mulberry32(37);
    ctx.fillStyle = palette.base;
    ctx.fillRect(0, 0, w, h);
    // Wood grain (kept fine and low-contrast so the narrow stiles between panels stay calm)
    for (let i = 0; i < 130; i++) {
      ctx.strokeStyle = rand() > 0.5 ? palette.grainLight : palette.grainDark;
      ctx.lineWidth = 1 + rand() * 2;
      const y = rand() * h;
      ctx.beginPath();
      ctx.moveTo(0, y);
      ctx.bezierCurveTo(w * 0.3, y + (rand() - 0.5) * 10, w * 0.7, y + (rand() - 0.5) * 10, w, y + (rand() - 0.5) * 6);
      ctx.stroke();
    }
    // Two raised panels per 1.2 m tile
    for (let i = 0; i < 2; i++) {
      const px = i * (w / 2) + 24;
      const py = 26;
      const pw = w / 2 - 48;
      const ph = h - 52;
      ctx.fillStyle = palette.panel;
      ctx.fillRect(px, py, pw, ph);
      // bevel: light top/left, shadow bottom/right
      ctx.fillStyle = palette.highlight;
      ctx.fillRect(px, py, pw, 4);
      ctx.fillRect(px, py, 4, ph);
      ctx.fillStyle = palette.shadow;
      ctx.fillRect(px, py + ph - 4, pw, 4);
      ctx.fillRect(px + pw - 4, py, 4, ph);
      // inner inset field
      ctx.fillStyle = palette.inset;
      ctx.fillRect(px + 16, py + 16, pw - 32, ph - 32);
      ctx.strokeStyle = palette.line;
      ctx.lineWidth = 2;
      ctx.strokeRect(px + 16, py + 16, pw - 32, ph - 32);
    }
    // Bottom shadow line where the wainscot meets the skirting
    ctx.fillStyle = palette.shadow;
    ctx.fillRect(0, h - 6, w, 6);
  });
  tex.repeat.set(repeatX, 1);
  return standardMat('#ffffff', 0.62, 0.05, { map: tex });
}

/* ------------------------------------------------------------------ */
/* Corridor runner rug — emerald field, brass & cream border           */
/* ------------------------------------------------------------------ */

export function makeRunnerMaterial(): THREE.MeshStandardMaterial {
  const tex = makeCanvasTexture(256, 1024, (ctx, w, h) => {
    const rand = mulberry32(53);
    ctx.fillStyle = '#1E4D3B';
    ctx.fillRect(0, 0, w, h);
    // Woven noise
    for (let i = 0; i < 2600; i++) {
      ctx.fillStyle = rand() > 0.5 ? 'rgba(255,240,210,0.035)' : 'rgba(0,0,0,0.05)';
      ctx.fillRect(rand() * w, rand() * h, 2, 1);
    }
    // Borders
    const border = (inset: number, width: number, color: string) => {
      ctx.strokeStyle = color;
      ctx.lineWidth = width;
      ctx.strokeRect(inset, inset, w - inset * 2, h - inset * 2);
    };
    border(10, 5, '#E6D9BC');
    border(22, 3, '#B88A44');
    border(31, 1.5, '#E6D9BC');
    // Repeating lozenge medallions along the runner
    for (let y = 128; y < h; y += 128) {
      const cx = w / 2;
      const drawLozenge = (size: number, color: string, width: number, fill: boolean) => {
        ctx.beginPath();
        ctx.moveTo(cx, y - size);
        ctx.lineTo(cx + size * 0.82, y);
        ctx.lineTo(cx, y + size);
        ctx.lineTo(cx - size * 0.82, y);
        ctx.closePath();
        if (fill) {
          ctx.fillStyle = color;
          ctx.fill();
        } else {
          ctx.strokeStyle = color;
          ctx.lineWidth = width;
          ctx.stroke();
        }
      };
      drawLozenge(40, '#B88A44', 3, false);
      drawLozenge(25, 'rgba(237,228,209,0.9)', 0, true);
      drawLozenge(13, '#1E4D3B', 0, true);
      // Small brass diamonds flanking
      for (const dx of [-62, 62]) {
        ctx.fillStyle = '#B88A44';
        ctx.beginPath();
        ctx.moveTo(cx + dx, y - 9);
        ctx.lineTo(cx + dx + 7, y);
        ctx.lineTo(cx + dx, y + 9);
        ctx.lineTo(cx + dx - 7, y);
        ctx.closePath();
        ctx.fill();
      }
    }
    // Short fringe ends
    ctx.fillStyle = '#E6D9BC';
    for (let x = 18; x < w - 18; x += 7) {
      ctx.fillRect(x, 0, 2.5, 8);
      ctx.fillRect(x, h - 8, 2.5, 8);
    }
  });
  return standardMat('#ffffff', 0.96, 0.0, { map: tex });
}

/* ------------------------------------------------------------------ */
/* Lobby & lounge area rugs                                            */
/* ------------------------------------------------------------------ */

export function makeRugMaterial(kind: 'lobby' | 'lounge'): THREE.MeshStandardMaterial {
  const field = kind === 'lobby' ? '#E7DCC4' : '#1E4D3B';
  const border = kind === 'lobby' ? '#1E4D3B' : '#B88A44';
  const accent = kind === 'lobby' ? '#B88A44' : '#EDE4D1';
  const tex = makeCanvasTexture(512, 340, (ctx, w, h) => {
    const rand = mulberry32(kind === 'lobby' ? 71 : 89);
    ctx.fillStyle = field;
    ctx.fillRect(0, 0, w, h);
    for (let i = 0; i < 2200; i++) {
      ctx.fillStyle = rand() > 0.5 ? 'rgba(255,245,225,0.04)' : 'rgba(0,0,0,0.05)';
      ctx.fillRect(rand() * w, rand() * h, 2, 2);
    }
    const stroke = (inset: number, width: number, color: string) => {
      ctx.strokeStyle = color;
      ctx.lineWidth = width;
      ctx.strokeRect(inset, inset, w - inset * 2, h - inset * 2);
    };
    stroke(12, 10, border);
    stroke(28, 3, accent);
    stroke(38, 1.5, border);
    // Central medallion
    const cx = w / 2;
    const cy = h / 2;
    const diamond = (size: number, color: string, width: number, fill: boolean) => {
      ctx.beginPath();
      ctx.moveTo(cx, cy - size);
      ctx.lineTo(cx + size * 1.45, cy);
      ctx.lineTo(cx, cy + size);
      ctx.lineTo(cx - size * 1.45, cy);
      ctx.closePath();
      if (fill) {
        ctx.fillStyle = color;
        ctx.fill();
      } else {
        ctx.strokeStyle = color;
        ctx.lineWidth = width;
        ctx.stroke();
      }
    };
    diamond(96, border, 4, false);
    diamond(70, accent, 3, false);
    diamond(44, accent, 0, true);
    diamond(22, kind === 'lobby' ? '#1E4D3B' : '#B88A44', 0, true);
    // Corner squares
    for (const [sx, sy] of [
      [54, 54],
      [w - 54, 54],
      [54, h - 54],
      [w - 54, h - 54]
    ]) {
      ctx.strokeStyle = border;
      ctx.lineWidth = 3;
      ctx.strokeRect(sx - 13, sy - 13, 26, 26);
      ctx.fillStyle = accent;
      ctx.fillRect(sx - 4, sy - 4, 8, 8);
    }
  });
  tex.wrapS = THREE.ClampToEdgeWrapping;
  tex.wrapT = THREE.ClampToEdgeWrapping;
  return standardMat('#ffffff', 0.95, 0.0, { map: tex });
}

/* ------------------------------------------------------------------ */
/* Enamel hanging signs (emerald board, brass rule, cream lettering)   */
/* ------------------------------------------------------------------ */

export type BuildingSignKind = 'corridor' | 'lounge';

export function makeSignMaterial(kind: BuildingSignKind): THREE.MeshStandardMaterial {
  const tex = makeCanvasTexture(1024, 200, (ctx, w, h) => {
    ctx.fillStyle = '#1A4033';
    ctx.fillRect(0, 0, w, h);
    ctx.strokeStyle = '#B88A44';
    ctx.lineWidth = 5;
    ctx.strokeRect(10, 10, w - 20, h - 20);
    ctx.strokeStyle = 'rgba(237,228,209,0.35)';
    ctx.lineWidth = 1.5;
    ctx.strokeRect(20, 20, w - 40, h - 40);
    ctx.textBaseline = 'middle';
    ctx.fillStyle = '#EDE4D1';

    if (kind === 'corridor') {
      ctx.textAlign = 'center';
      ctx.font = `500 30px ${MONO}`;
      ctx.fillText('M A I N   C O R R I D O R   ·   중 앙   복 도', w / 2, 66);
      ctx.font = `600 52px ${MONO}`;
      ctx.textAlign = 'left';
      ctx.fillStyle = '#E2C88F';
      ctx.fillText('←  101 – 105', 64, 136);
      ctx.textAlign = 'right';
      ctx.fillText('106 – 110  →', w - 64, 136);
      ctx.fillStyle = '#EDE4D1';
      ctx.textAlign = 'center';
      ctx.font = `500 24px ${SANS}`;
      ctx.fillText('개인 방', w / 2, 138);
    } else {
      ctx.textAlign = 'center';
      ctx.font = `500 30px ${MONO}`;
      ctx.fillText('R E A D I N G   L O U N G E', w / 2, 68);
      ctx.font = `600 50px ${SERIF}`;
      ctx.fillStyle = '#E2C88F';
      ctx.fillText('휴식 라운지', w / 2, 134);
    }
  });
  tex.wrapS = THREE.ClampToEdgeWrapping;
  tex.wrapT = THREE.ClampToEdgeWrapping;
  return standardMat('#ffffff', 0.55, 0.15, { map: tex });
}

/* ------------------------------------------------------------------ */
/* Small illuminated EXIT plate (inside personal rooms)                */
/* ------------------------------------------------------------------ */

export function makeExitSignMaterial(): THREE.MeshStandardMaterial {
  const tex = makeCanvasTexture(384, 112, (ctx, w, h) => {
    ctx.fillStyle = '#1E4D3B';
    ctx.fillRect(0, 0, w, h);
    ctx.strokeStyle = '#B88A44';
    ctx.lineWidth = 4;
    ctx.strokeRect(6, 6, w - 12, h - 12);
    ctx.fillStyle = '#F3EBD6';
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.font = `600 30px ${MONO}`;
    ctx.fillText('EXIT', 78, h / 2);
    ctx.font = `600 34px ${SANS}`;
    ctx.fillText('복도로 나가기', 240, h / 2);
  });
  tex.wrapS = THREE.ClampToEdgeWrapping;
  tex.wrapT = THREE.ClampToEdgeWrapping;
  return standardMat('#ffffff', 0.5, 0.05, {
    map: tex,
    emissive: new THREE.Color('#ffffff'),
    emissiveMap: tex,
    emissiveIntensity: 0.45
  });
}

/* ------------------------------------------------------------------ */
/* Personal room interior materials (themes: classic / cozy / modern)  */
/* ------------------------------------------------------------------ */

export type RoomStyleKind = 'classic' | 'cozy' | 'modern';

/* Woven room rugs — emerald & brass, terracotta & cream, charcoal & brass */
export function makeRoomRugMaterial(kind: RoomStyleKind): THREE.MeshStandardMaterial {
  const tex = makeCanvasTexture(512, 352, (ctx, w, h) => {
    const rand = mulberry32(kind === 'classic' ? 101 : kind === 'cozy' ? 211 : 307);
    const woven = (count: number) => {
      for (let i = 0; i < count; i++) {
        ctx.fillStyle = rand() > 0.5 ? 'rgba(255,245,225,0.045)' : 'rgba(0,0,0,0.055)';
        ctx.fillRect(rand() * w, rand() * h, 2, 1.5);
      }
    };
    const stroke = (inset: number, width: number, color: string) => {
      ctx.strokeStyle = color;
      ctx.lineWidth = width;
      ctx.strokeRect(inset, inset, w - inset * 2, h - inset * 2);
    };
    const lozenge = (cx: number, cy: number, sx: number, sy: number, color: string, width: number, fill: boolean) => {
      ctx.beginPath();
      ctx.moveTo(cx, cy - sy);
      ctx.lineTo(cx + sx, cy);
      ctx.lineTo(cx, cy + sy);
      ctx.lineTo(cx - sx, cy);
      ctx.closePath();
      if (fill) {
        ctx.fillStyle = color;
        ctx.fill();
      } else {
        ctx.strokeStyle = color;
        ctx.lineWidth = width;
        ctx.stroke();
      }
    };

    if (kind === 'classic') {
      ctx.fillStyle = '#1E4D3B';
      ctx.fillRect(0, 0, w, h);
      woven(3000);
      stroke(8, 6, '#E6D9BC');
      stroke(19, 10, '#B88A44');
      stroke(31, 2.5, '#EDE4D1');
      stroke(38, 1.5, '#B88A44');
      // Central brass-framed medallion + corner quarter fans
      lozenge(w / 2, h / 2, 112, 78, '#B88A44', 4, false);
      lozenge(w / 2, h / 2, 84, 58, '#EDE4D1', 2.5, false);
      lozenge(w / 2, h / 2, 58, 40, '#B88A44', 0, true);
      lozenge(w / 2, h / 2, 32, 22, '#1E4D3B', 0, true);
      for (const [sx, sy] of [
        [66, 58],
        [w - 66, 58],
        [66, h - 58],
        [w - 66, h - 58]
      ]) {
        lozenge(sx, sy, 24, 17, '#B88A44', 0, true);
        lozenge(sx, sy, 12, 8, '#EDE4D1', 0, true);
      }
      // Small brass diamonds on the long rails
      for (const dx of [-170, -110, 110, 170]) {
        lozenge(w / 2 + dx, h / 2, 10, 14, '#B88A44', 0, true);
      }
      // Fringe along the short ends
      ctx.fillStyle = '#E6D9BC';
      for (let y = 14; y < h - 14; y += 6) {
        ctx.fillRect(0, y, 9, 2.4);
        ctx.fillRect(w - 9, y, 9, 2.4);
      }
    } else if (kind === 'cozy') {
      ctx.fillStyle = '#B4694D';
      ctx.fillRect(0, 0, w, h);
      woven(3400);
      // Soft horizontal woven bands
      for (let y = 46; y < h - 46; y += 44) {
        ctx.fillStyle = 'rgba(244,232,210,0.14)';
        ctx.fillRect(42, y, w - 84, 9);
        ctx.fillStyle = 'rgba(126,142,122,0.35)';
        ctx.fillRect(42, y + 13, w - 84, 2);
      }
      stroke(12, 18, '#EFE0C4');
      stroke(29, 3, '#7E8E7A');
      stroke(37, 1.5, '#EFE0C4');
      // Running cream diamond band
      for (let x = 90; x <= w - 90; x += 66) {
        lozenge(x, h / 2, 22, 30, '#EFE0C4', 2.5, false);
        lozenge(x + 33, h / 2, 12, 17, '#7E8E7A', 0, true);
      }
      ctx.fillStyle = '#EFE0C4';
      for (let y = 12; y < h - 12; y += 7) {
        ctx.fillRect(0, y, 12, 3);
        ctx.fillRect(w - 12, y, 12, 3);
      }
    } else {
      ctx.fillStyle = '#55504A';
      ctx.fillRect(0, 0, w, h);
      woven(2600);
      // Quiet tonal blocks + brass rule lines (gallery minimal)
      ctx.fillStyle = 'rgba(233,228,218,0.10)';
      ctx.fillRect(44, 44, 170, h - 88);
      ctx.fillStyle = 'rgba(30,27,24,0.16)';
      ctx.fillRect(w - 214, 44, 170, h - 88);
      ctx.fillStyle = 'rgba(201,162,92,0.85)';
      ctx.fillRect(226, 52, 4, h - 104);
      ctx.fillStyle = 'rgba(201,162,92,0.7)';
      ctx.fillRect(w - 240, 52, 3, h - 104);
      stroke(14, 3, '#C9A25C');
      stroke(23, 1.5, 'rgba(233,228,218,0.55)');
      stroke(30, 1, '#C9A25C');
    }
  });
  tex.wrapS = THREE.ClampToEdgeWrapping;
  tex.wrapT = THREE.ClampToEdgeWrapping;
  return standardMat('#ffffff', 0.95, 0.0, { map: tex });
}

/* Window daylight view — soft warm gradient sky, garden silhouettes, sun glow */
export function makeWindowViewMaterial(kind: RoomStyleKind): THREE.MeshBasicMaterial {
  const tex = makeCanvasTexture(320, 448, (ctx, w, h) => {
    const rand = mulberry32(kind === 'classic' ? 401 : kind === 'cozy' ? 503 : 607);
    const top = kind === 'classic' ? '#86B8D2' : kind === 'cozy' ? '#A6CBB4' : '#9BC1DB';
    const upper = kind === 'classic' ? '#C9DEE0' : kind === 'cozy' ? '#DCE7D2' : '#D3E3E8';
    const mid = kind === 'classic' ? '#F0E6CC' : kind === 'cozy' ? '#F7E8C8' : '#F0ECE2';
    const low = kind === 'classic' ? '#FFD996' : kind === 'cozy' ? '#FFCB86' : '#FFDDA8';

    const sky = ctx.createLinearGradient(0, 0, 0, h);
    sky.addColorStop(0, top);
    sky.addColorStop(0.34, upper);
    sky.addColorStop(0.66, mid);
    sky.addColorStop(1, low);
    ctx.fillStyle = sky;
    ctx.fillRect(0, 0, w, h);

    // Warm morning sun bloom (compact so the sky gradient stays readable)
    const sunX = w * 0.72;
    const sunY = h * 0.2;
    const sun = ctx.createRadialGradient(sunX, sunY, 3, sunX, sunY, w * 0.24);
    sun.addColorStop(0, 'rgba(255,248,228,0.9)');
    sun.addColorStop(0.3, 'rgba(255,232,184,0.34)');
    sun.addColorStop(1, 'rgba(255,222,164,0)');
    ctx.fillStyle = sun;
    ctx.fillRect(0, 0, w, h);

    // Distant garden: soft clustered tree canopies + a hedge band along the bottom
    const canopy = (baseY: number, amp: number, color: string, density: number, rMin: number, rMax: number) => {
      ctx.fillStyle = color;
      for (let i = 0; i < density; i++) {
        const x = rand() * w;
        const r = rMin + rand() * (rMax - rMin);
        const y = baseY - rand() * amp - r * 0.35;
        ctx.beginPath();
        ctx.arc(x, y, r, 0, Math.PI * 2);
        ctx.fill();
      }
      ctx.fillRect(0, baseY, w, h - baseY);
    };
    canopy(
      h * 0.86,
      20,
      kind === 'modern' ? 'rgba(152,162,154,0.42)' : 'rgba(124,146,120,0.42)',
      16,
      14,
      26
    );
    canopy(
      h * 0.92,
      12,
      kind === 'modern' ? 'rgba(120,130,123,0.5)' : 'rgba(88,116,88,0.52)',
      20,
      12,
      22
    );
    // Hedge / lawn strip
    const lawn = ctx.createLinearGradient(0, h * 0.92, 0, h);
    lawn.addColorStop(0, 'rgba(255,255,255,0)');
    lawn.addColorStop(1, 'rgba(90,110,76,0.35)');
    ctx.fillStyle = lawn;
    ctx.fillRect(0, h * 0.92, w, h * 0.08);

    // Faint diagonal glass sheen
    ctx.save();
    ctx.globalAlpha = 0.12;
    ctx.fillStyle = '#FFFFFF';
    ctx.beginPath();
    ctx.moveTo(w * 0.08, 0);
    ctx.lineTo(w * 0.42, 0);
    ctx.lineTo(w * 0.12, h);
    ctx.lineTo(-w * 0.1, h);
    ctx.closePath();
    ctx.fill();
    ctx.restore();

    // Gentle inner vignette so the pane sits in its frame
    const vignette = ctx.createRadialGradient(w / 2, h * 0.45, w * 0.2, w / 2, h * 0.5, w * 0.85);
    vignette.addColorStop(0, 'rgba(60,45,30,0)');
    vignette.addColorStop(1, 'rgba(60,45,30,0.22)');
    ctx.fillStyle = vignette;
    ctx.fillRect(0, 0, w, h);
  });
  tex.wrapS = THREE.ClampToEdgeWrapping;
  tex.wrapT = THREE.ClampToEdgeWrapping;
  // Unlit daylight pane: keeps the sky gradient and garden silhouettes readable instead of
  // being washed out by the key light + ACES exposure.
  return new THREE.MeshBasicMaterial({ color: '#ffffff', map: tex });
}

/* Linen / velvet curtain with soft vertical fold shading */
export function makeCurtainMaterial(kind: 'emerald' | 'linen'): THREE.MeshStandardMaterial {
  const base = kind === 'emerald' ? '#1C4636' : '#F0E5CF';
  const hi = kind === 'emerald' ? 'rgba(126,190,160,0.26)' : 'rgba(255,252,242,0.55)';
  const lo = kind === 'emerald' ? 'rgba(4,16,10,0.42)' : 'rgba(120,96,62,0.24)';
  const tex = makeCanvasTexture(192, 256, (ctx, w, h) => {
    const rand = mulberry32(kind === 'emerald' ? 701 : 709);
    ctx.fillStyle = base;
    ctx.fillRect(0, 0, w, h);
    const folds = 5;
    const fw = w / folds;
    for (let f = 0; f < folds; f++) {
      const x0 = f * fw;
      const g = ctx.createLinearGradient(x0, 0, x0 + fw, 0);
      g.addColorStop(0, lo);
      g.addColorStop(0.42, hi);
      g.addColorStop(0.62, 'rgba(0,0,0,0)');
      g.addColorStop(1, lo);
      ctx.fillStyle = g;
      ctx.fillRect(x0, 0, fw + 1, h);
    }
    for (let i = 0; i < 900; i++) {
      ctx.fillStyle = rand() > 0.5 ? 'rgba(255,255,255,0.03)' : 'rgba(0,0,0,0.035)';
      ctx.fillRect(rand() * w, rand() * h, 1.5, 3);
    }
    // Slight bottom hem shadow
    const hem = ctx.createLinearGradient(0, h - 40, 0, h);
    hem.addColorStop(0, 'rgba(0,0,0,0)');
    hem.addColorStop(1, 'rgba(0,0,0,0.22)');
    ctx.fillStyle = hem;
    ctx.fillRect(0, h - 40, w, 40);
  });
  tex.wrapS = THREE.RepeatWrapping;
  tex.wrapT = THREE.ClampToEdgeWrapping;
  return standardMat('#ffffff', 0.92, 0.0, { map: tex, side: THREE.DoubleSide });
}

/* Soft additive light-shaft beam plane (fades toward the floor) */
export function makeLightShaftMaterial(warmHex = '#FFE6B8', opacity = 0.42): THREE.MeshBasicMaterial {
  const tex = makeCanvasTexture(256, 256, (ctx, w, h) => {
    ctx.clearRect(0, 0, w, h);
    const beams: Array<[number, number, number]> = [
      [18, 96, 1.0],
      [104, 146, 0.55],
      [154, 240, 0.9]
    ];
    for (const [x0, x1, a] of beams) {
      const g = ctx.createLinearGradient(x0, 0, x1, 0);
      g.addColorStop(0, 'rgba(255,255,255,0)');
      g.addColorStop(0.3, `rgba(255,255,255,${0.55 * a})`);
      g.addColorStop(0.55, `rgba(255,255,255,${0.85 * a})`);
      g.addColorStop(1, 'rgba(255,255,255,0)');
      ctx.fillStyle = g;
      ctx.fillRect(x0, 0, x1 - x0, h);
    }
    // Fade out toward the floor (canvas bottom = plane bottom)
    ctx.globalCompositeOperation = 'destination-in';
    const fade = ctx.createLinearGradient(0, 0, 0, h);
    fade.addColorStop(0, 'rgba(0,0,0,0.95)');
    fade.addColorStop(0.45, 'rgba(0,0,0,0.45)');
    fade.addColorStop(1, 'rgba(0,0,0,0)');
    ctx.fillStyle = fade;
    ctx.fillRect(0, 0, w, h);
    ctx.globalCompositeOperation = 'source-over';
  });
  tex.wrapS = THREE.ClampToEdgeWrapping;
  tex.wrapT = THREE.ClampToEdgeWrapping;
  return new THREE.MeshBasicMaterial({
    map: tex,
    color: warmHex,
    transparent: true,
    opacity,
    depthWrite: false,
    blending: THREE.AdditiveBlending,
    side: THREE.DoubleSide
  });
}

/* Soft radial warm glow pool (floor daylight bounce) */
export function makeSoftGlowMaterial(warmHex = '#FFE2B0', opacity = 0.5): THREE.MeshBasicMaterial {
  const tex = makeCanvasTexture(256, 256, (ctx, w, h) => {
    ctx.clearRect(0, 0, w, h);
    const g = ctx.createRadialGradient(w / 2, h / 2, 4, w / 2, h / 2, w / 2);
    g.addColorStop(0, 'rgba(255,255,255,0.85)');
    g.addColorStop(0.45, 'rgba(255,255,255,0.32)');
    g.addColorStop(1, 'rgba(255,255,255,0)');
    ctx.fillStyle = g;
    ctx.fillRect(0, 0, w, h);
  });
  tex.wrapS = THREE.ClampToEdgeWrapping;
  tex.wrapT = THREE.ClampToEdgeWrapping;
  return new THREE.MeshBasicMaterial({
    map: tex,
    color: warmHex,
    transparent: true,
    opacity,
    depthWrite: false,
    blending: THREE.AdditiveBlending
  });
}

/* ---- Furniture helper textures & materials (cached across placements) ---- */

const materialCache = new Map<string, THREE.Material>();

function cachedCanvasMaterial(
  key: string,
  width: number,
  height: number,
  draw: (ctx: CanvasRenderingContext2D, w: number, h: number) => void,
  make: (tex: THREE.CanvasTexture) => THREE.MeshStandardMaterial
): THREE.MeshStandardMaterial {
  const hit = materialCache.get(key);
  if (hit) return hit as THREE.MeshStandardMaterial;
  const tex = makeCanvasTexture(width, height, draw);
  tex.repeat.set(1, 1);
  const material = make(tex);
  materialCache.set(key, material);
  return material;
}

/** Warm furniture wood with fine grain (map baked in the palette color). */
export function makeWoodMaterial(
  key: string,
  base: string,
  dark: string,
  light: string,
  roughness = 0.6
): THREE.MeshStandardMaterial {
  return cachedCanvasMaterial(
    `wood:${key}`,
    256,
    256,
    (ctx, w, h) => {
      const rand = mulberry32(key.length * 97 + 13);
      ctx.fillStyle = base;
      ctx.fillRect(0, 0, w, h);
      for (let i = 0; i < 70; i++) {
        const y = rand() * h;
        ctx.strokeStyle = rand() > 0.5 ? light : dark;
        ctx.globalAlpha = 0.1 + rand() * 0.2;
        ctx.lineWidth = 0.8 + rand() * 2.2;
        ctx.beginPath();
        ctx.moveTo(0, y);
        ctx.bezierCurveTo(
          w * 0.3,
          y + (rand() - 0.5) * 14,
          w * 0.7,
          y + (rand() - 0.5) * 14,
          w,
          y + (rand() - 0.5) * 8
        );
        ctx.stroke();
      }
      ctx.globalAlpha = 1;
      // A couple of subtle knots
      for (const [kx, ky] of [
        [w * 0.28, h * 0.36],
        [w * 0.72, h * 0.7]
      ]) {
        const g = ctx.createRadialGradient(kx, ky, 1, kx, ky, 16);
        g.addColorStop(0, dark);
        g.addColorStop(1, 'rgba(0,0,0,0)');
        ctx.fillStyle = g;
        ctx.fillRect(kx - 18, ky - 18, 36, 36);
      }
    },
    (tex) => standardMat('#ffffff', roughness, 0.05, { map: tex })
  );
}

/** Soft woven upholstery fabric with fine crosshatch. */
export function makeFabricMaterial(
  key: string,
  base: string,
  hi: string,
  lo: string,
  roughness = 0.92
): THREE.MeshStandardMaterial {
  return cachedCanvasMaterial(
    `fabric:${key}`,
    128,
    128,
    (ctx, w, h) => {
      const rand = mulberry32(key.length * 53 + 7);
      ctx.fillStyle = base;
      ctx.fillRect(0, 0, w, h);
      for (let y = 0; y < h; y += 3) {
        ctx.fillStyle = hi;
        ctx.globalAlpha = 0.16;
        ctx.fillRect(0, y, w, 1);
      }
      for (let x = 0; x < w; x += 3) {
        ctx.fillStyle = lo;
        ctx.globalAlpha = 0.16;
        ctx.fillRect(x, 0, 1, h);
      }
      ctx.globalAlpha = 1;
      for (let i = 0; i < 500; i++) {
        ctx.fillStyle = rand() > 0.5 ? hi : lo;
        ctx.globalAlpha = 0.12 + rand() * 0.1;
        ctx.fillRect(rand() * w, rand() * h, 1.5, 1.5);
      }
      ctx.globalAlpha = 1;
    },
    (tex) => standardMat('#ffffff', roughness, 0.02, { map: tex })
  );
}

/** Cream printed book page with fine text rules. */
export function makePageMaterial(): THREE.MeshStandardMaterial {
  return cachedCanvasMaterial(
    'page',
    128,
    160,
    (ctx, w, h) => {
      const rand = mulberry32(811);
      ctx.fillStyle = '#F4EDDD';
      ctx.fillRect(0, 0, w, h);
      ctx.fillStyle = 'rgba(70,58,44,0.5)';
      for (let y = 20; y < h - 16; y += 9) {
        const len = w - 28 - rand() * 26 - (y < 34 ? 34 : 0);
        ctx.fillRect(14, y, Math.max(20, len), 1.6);
      }
      // Heading rule
      ctx.fillStyle = 'rgba(120,70,48,0.55)';
      ctx.fillRect(14, 10, 46, 2.5);
    },
    (tex) => standardMat('#ffffff', 0.9, 0.0, { map: tex })
  );
}

/** Framed easel artwork per room theme. */
export function makeArtworkMaterial(kind: RoomStyleKind): THREE.MeshStandardMaterial {
  return cachedCanvasMaterial(
    `art:${kind}`,
    256,
    320,
    (ctx, w, h) => {
      const rand = mulberry32(kind === 'classic' ? 907 : kind === 'cozy' ? 919 : 929);
      if (kind === 'classic') {
        ctx.fillStyle = '#EFE6D2';
        ctx.fillRect(0, 0, w, h);
        ctx.strokeStyle = '#B88A44';
        ctx.lineWidth = 3;
        ctx.strokeRect(14, 14, w - 28, h - 28);
        // Botanical branch in emerald ink
        ctx.strokeStyle = '#1E4D3B';
        ctx.lineWidth = 4;
        ctx.beginPath();
        ctx.moveTo(w * 0.5, h * 0.84);
        ctx.bezierCurveTo(w * 0.46, h * 0.62, w * 0.56, h * 0.46, w * 0.5, h * 0.24);
        ctx.stroke();
        for (let i = 0; i < 7; i++) {
          const t = i / 7;
          const y = h * (0.76 - t * 0.5);
          const side = i % 2 === 0 ? 1 : -1;
          ctx.save();
          ctx.translate(w * 0.5 + side * 30, y);
          ctx.rotate(side * -0.5);
          ctx.fillStyle = i % 3 === 0 ? 'rgba(46,111,86,0.85)' : 'rgba(30,77,59,0.78)';
          ctx.beginPath();
          ctx.ellipse(0, 0, 26 - rand() * 8, 11, 0, 0, Math.PI * 2);
          ctx.fill();
          ctx.restore();
        }
        ctx.fillStyle = 'rgba(60,50,40,0.55)';
        ctx.fillRect(w * 0.3, h - 54, w * 0.4, 2);
      } else if (kind === 'cozy') {
        const sky = ctx.createLinearGradient(0, 0, 0, h);
        sky.addColorStop(0, '#F6E2BE');
        sky.addColorStop(0.6, '#F3D7AE');
        sky.addColorStop(1, '#E8C094');
        ctx.fillStyle = sky;
        ctx.fillRect(0, 0, w, h);
        ctx.fillStyle = '#FBF1D6';
        ctx.beginPath();
        ctx.arc(w * 0.64, h * 0.3, 34, 0, Math.PI * 2);
        ctx.fill();
        // Layered warm hills
        const hill = (baseY: number, color: string) => {
          ctx.fillStyle = color;
          ctx.beginPath();
          ctx.moveTo(0, h);
          ctx.lineTo(0, baseY);
          ctx.quadraticCurveTo(w * 0.3, baseY - 46, w * 0.62, baseY + 6);
          ctx.quadraticCurveTo(w * 0.85, baseY + 36, w, baseY - 10);
          ctx.lineTo(w, h);
          ctx.closePath();
          ctx.fill();
        };
        hill(h * 0.68, '#C4865F');
        hill(h * 0.78, '#8E9B74');
        hill(h * 0.9, '#6F7E5C');
        ctx.strokeStyle = '#C4994F';
        ctx.lineWidth = 4;
        ctx.strokeRect(10, 10, w - 20, h - 20);
      } else {
        ctx.fillStyle = '#E9E4DA';
        ctx.fillRect(0, 0, w, h);
        ctx.fillStyle = '#C49B52';
        ctx.beginPath();
        ctx.arc(w * 0.38, h * 0.36, 48, 0, Math.PI * 2);
        ctx.fill();
        ctx.fillStyle = '#34302D';
        ctx.fillRect(w * 0.36, h * 0.56, w * 0.44, h * 0.24);
        ctx.fillStyle = '#B4694D';
        ctx.beginPath();
        ctx.moveTo(w * 0.14, h * 0.86);
        ctx.arc(w * 0.14, h * 0.86, 58, -Math.PI / 2, 0);
        ctx.lineTo(w * 0.14, h * 0.86);
        ctx.closePath();
        ctx.fill();
        ctx.strokeStyle = '#34302D';
        ctx.lineWidth = 2;
        ctx.strokeRect(18, 18, w - 36, h - 36);
      }
    },
    (tex) => standardMat('#ffffff', 0.86, 0.0, { map: tex })
  );
}

