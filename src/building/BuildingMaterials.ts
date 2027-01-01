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

export function makeFloorMaterial(repeatX: number, repeatY: number): THREE.MeshStandardMaterial {
  const planks = ['#6B4A33', '#75513A', '#5F412D', '#704C35'];
  const tex = makeCanvasTexture(512, 512, (ctx, w, h) => {
    const rand = mulberry32(23);
    const plankW = w / 4;
    for (let p = 0; p < 4; p++) {
      const x0 = p * plankW;
      ctx.fillStyle = planks[p % planks.length];
      ctx.fillRect(x0, 0, plankW, h);
      // Grain
      for (let g = 0; g < 46; g++) {
        const gx = x0 + 4 + rand() * (plankW - 8);
        const gy = rand() * h;
        ctx.strokeStyle = rand() > 0.5 ? 'rgba(255,225,190,0.07)' : 'rgba(30,18,10,0.12)';
        ctx.lineWidth = 0.8 + rand() * 1.6;
        ctx.beginPath();
        ctx.moveTo(gx, gy);
        ctx.bezierCurveTo(gx + (rand() - 0.5) * 6, gy + 30, gx + (rand() - 0.5) * 6, gy + 70, gx + (rand() - 0.5) * 5, gy + 110);
        ctx.stroke();
      }
      // End joints, staggered per plank
      const jointY = ((p * 137 + 43) % 512);
      ctx.fillStyle = 'rgba(32,20,12,0.55)';
      ctx.fillRect(x0, jointY, plankW, 2);
      ctx.fillStyle = 'rgba(255,235,210,0.08)';
      ctx.fillRect(x0, jointY + 2, plankW, 1);
      // Plank gap
      ctx.fillStyle = 'rgba(34,21,12,0.6)';
      ctx.fillRect(x0, 0, 2.5, h);
      ctx.fillStyle = 'rgba(255,235,210,0.08)';
      ctx.fillRect(x0 + 2.5, 0, 1.5, h);
    }
  });
  tex.repeat.set(repeatX, repeatY);
  return standardMat('#ffffff', 0.7, 0.03, { map: tex });
}

/* ------------------------------------------------------------------ */
/* Walnut wainscoting with raised panels                               */
/* ------------------------------------------------------------------ */

export function makeWainscotMaterial(repeatX: number): THREE.MeshStandardMaterial {
  const tex = makeCanvasTexture(512, 256, (ctx, w, h) => {
    const rand = mulberry32(37);
    ctx.fillStyle = '#5A3E2B';
    ctx.fillRect(0, 0, w, h);
    // Wood grain (kept fine and low-contrast so the narrow stiles between panels stay calm)
    for (let i = 0; i < 130; i++) {
      ctx.strokeStyle = rand() > 0.5 ? 'rgba(255,220,180,0.028)' : 'rgba(20,10,5,0.075)';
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
      ctx.fillStyle = '#644630';
      ctx.fillRect(px, py, pw, ph);
      // bevel: light top/left, shadow bottom/right
      ctx.fillStyle = 'rgba(255,225,190,0.16)';
      ctx.fillRect(px, py, pw, 4);
      ctx.fillRect(px, py, 4, ph);
      ctx.fillStyle = 'rgba(15,8,4,0.32)';
      ctx.fillRect(px, py + ph - 4, pw, 4);
      ctx.fillRect(px + pw - 4, py, 4, ph);
      // inner inset field
      ctx.fillStyle = '#5C402C';
      ctx.fillRect(px + 16, py + 16, pw - 32, ph - 32);
      ctx.strokeStyle = 'rgba(20,12,6,0.45)';
      ctx.lineWidth = 2;
      ctx.strokeRect(px + 16, py + 16, pw - 32, ph - 32);
    }
    // Bottom shadow line where the wainscot meets the skirting
    ctx.fillStyle = 'rgba(15,8,4,0.35)';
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
