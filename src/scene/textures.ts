import * as THREE from 'three';

/* ------------------------------------------------------------------ */
/* Seeded RNG + canvas helpers                                         */
/* ------------------------------------------------------------------ */

export function mulberry32(seed: number): () => number {
  let a = seed >>> 0;
  return function () {
    a |= 0;
    a = (a + 0x6d2b79f5) | 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

function makeCanvas(w: number, h: number): [HTMLCanvasElement, CanvasRenderingContext2D] {
  const c = document.createElement('canvas');
  c.width = w;
  c.height = h;
  const ctx = c.getContext('2d');
  if (!ctx) throw new Error('2D canvas context unavailable');
  return [c, ctx];
}

function toTexture(canvas: HTMLCanvasElement, srgb: boolean, aniso = 8): THREE.CanvasTexture {
  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = srgb ? THREE.SRGBColorSpace : THREE.NoColorSpace;
  tex.wrapS = THREE.RepeatWrapping;
  tex.wrapT = THREE.RepeatWrapping;
  tex.anisotropy = aniso;
  tex.needsUpdate = true;
  return tex;
}

/* ------------------------------------------------------------------ */
/* 1. Black & white marble floor — Peabody's diamond / checker inlay   */
/* ------------------------------------------------------------------ */

export interface MarbleMaps {
  map: THREE.CanvasTexture;
  roughnessMap: THREE.CanvasTexture;
  bumpMap: THREE.CanvasTexture;
  tileMeters: number;
}

interface VeinOpts {
  count: number;
  lenMin: number;
  lenMax: number;
  alphaMin: number;
  alphaMax: number;
  widthMin: number;
  widthMax: number;
  rgb: [number, number, number];
}

function strokeVein(
  ctx: CanvasRenderingContext2D,
  rng: () => number,
  ox: number,
  oy: number,
  sx: number,
  sy: number,
  len: number,
  angle: number
): void {
  ctx.beginPath();
  ctx.moveTo(sx + ox, sy + oy);
  let x = sx;
  let y = sy;
  let a = angle;
  const steps = 4 + Math.floor(rng() * 4);
  for (let i = 0; i < steps; i++) {
    a += (rng() - 0.5) * 0.95;
    const l = (len / steps) * (0.55 + rng() * 0.9);
    const nx = x + Math.cos(a) * l;
    const ny = y + Math.sin(a) * l;
    const cx = (x + nx) / 2 + (rng() - 0.5) * l * 0.55;
    const cy = (y + ny) / 2 + (rng() - 0.5) * l * 0.55;
    ctx.quadraticCurveTo(cx + ox, cy + oy, nx + ox, ny + oy);
    x = nx;
    y = ny;
  }
  ctx.stroke();
}

function drawVeins(
  ctx: CanvasRenderingContext2D,
  rng: () => number,
  w: number,
  h: number,
  opts: VeinOpts,
  wrap: boolean
): void {
  for (let i = 0; i < opts.count; i++) {
    const sx = rng() * w;
    const sy = rng() * h;
    const len = opts.lenMin + rng() * (opts.lenMax - opts.lenMin);
    const angle = rng() * Math.PI * 2;
    const alpha = opts.alphaMin + rng() * (opts.alphaMax - opts.alphaMin);
    ctx.strokeStyle = `rgba(${opts.rgb[0]},${opts.rgb[1]},${opts.rgb[2]},${alpha.toFixed(3)})`;
    ctx.lineWidth = opts.widthMin + rng() * (opts.widthMax - opts.widthMin);
    ctx.lineCap = 'round';
    if (wrap) {
      for (let ix = -1; ix <= 1; ix++) {
        for (let iy = -1; iy <= 1; iy++) {
          strokeVein(ctx, rng, ix * w, iy * h, sx, sy, len, angle);
        }
      }
    } else {
      strokeVein(ctx, rng, 0, 0, sx, sy, len, angle);
    }
  }
}

export function createMarbleFloorMaps(tileMeters = 3.8, size = 1024, aniso = 8): MarbleMaps {
  const rng = mulberry32(1878);
  const [c, ctx] = makeCanvas(size, size);
  const pxPerM = size / tileMeters;
  const mod = size / 2; // 1.9 m module
  const black = 1.12 * pxPerM;
  const diamondHalf = 0.2 * pxPerM;
  const margin = (mod - black) / 2;

  // --- white statuary marble field -------------------------------------
  const bg = ctx.createLinearGradient(0, 0, size, size);
  bg.addColorStop(0, '#EAE5DC');
  bg.addColorStop(0.5, '#E4DED3');
  bg.addColorStop(1, '#E8E3DA');
  ctx.fillStyle = bg;
  ctx.fillRect(0, 0, size, size);

  // broad soft clouds
  for (let i = 0; i < 26; i++) {
    const x = rng() * size;
    const y = rng() * size;
    const r = 60 + rng() * 180;
    const g = ctx.createRadialGradient(x, y, 0, x, y, r);
    const tone = rng() > 0.5 ? '255,252,244' : '188,180,168';
    g.addColorStop(0, `rgba(${tone},0.10)`);
    g.addColorStop(1, `rgba(${tone},0)`);
    ctx.fillStyle = g;
    ctx.fillRect(x - r, y - r, r * 2, r * 2);
  }
  // white marble veining
  drawVeins(
    ctx,
    rng,
    size,
    size,
    { count: 26, lenMin: 140, lenMax: 420, alphaMin: 0.03, alphaMax: 0.07, widthMin: 3, widthMax: 7, rgb: [150, 143, 132] },
    true
  );
  drawVeins(
    ctx,
    rng,
    size,
    size,
    { count: 64, lenMin: 70, lenMax: 300, alphaMin: 0.05, alphaMax: 0.14, widthMin: 0.7, widthMax: 2.1, rgb: [138, 130, 118] },
    true
  );
  drawVeins(
    ctx,
    rng,
    size,
    size,
    { count: 14, lenMin: 90, lenMax: 260, alphaMin: 0.04, alphaMax: 0.09, widthMin: 0.8, widthMax: 1.6, rgb: [165, 140, 100] },
    true
  );

  // --- black marble squares (2 × 2 modules) -----------------------------
  const drawBlackSquare = (x: number, y: number, side: number): void => {
    ctx.save();
    ctx.beginPath();
    ctx.rect(x, y, side, side);
    ctx.clip();
    ctx.fillStyle = '#0d0e11';
    ctx.fillRect(x, y, side, side);
    // mottled depth
    for (let i = 0; i < 16; i++) {
      const px = x + rng() * side;
      const py = y + rng() * side;
      const r = 20 + rng() * 70;
      const g = ctx.createRadialGradient(px, py, 0, px, py, r);
      g.addColorStop(0, rng() > 0.5 ? 'rgba(58,60,70,0.16)' : 'rgba(0,0,0,0.22)');
      g.addColorStop(1, 'rgba(0,0,0,0)');
      ctx.fillStyle = g;
      ctx.fillRect(px - r, py - r, r * 2, r * 2);
    }
    drawVeins(
      ctx,
      rng,
      side,
      side,
      { count: 10, lenMin: 60, lenMax: 180, alphaMin: 0.04, alphaMax: 0.13, widthMin: 0.6, widthMax: 1.5, rgb: [216, 210, 198] },
      false
    );
    drawVeins(
      ctx,
      rng,
      side,
      side,
      { count: 5, lenMin: 50, lenMax: 140, alphaMin: 0.05, alphaMax: 0.12, widthMin: 0.6, widthMax: 1.3, rgb: [190, 158, 100] },
      false
    );
    // soft sheen from upper left
    const sheen = ctx.createLinearGradient(x, y, x + side, y + side);
    sheen.addColorStop(0, 'rgba(255,255,255,0.06)');
    sheen.addColorStop(0.45, 'rgba(255,255,255,0)');
    sheen.addColorStop(1, 'rgba(0,0,0,0.12)');
    ctx.fillStyle = sheen;
    ctx.fillRect(x, y, side, side);
    ctx.restore();

    // crisp inlaid edge
    ctx.strokeStyle = 'rgba(92,86,78,0.55)';
    ctx.lineWidth = 2;
    ctx.strokeRect(x + 1, y + 1, side - 2, side - 2);
    ctx.strokeStyle = 'rgba(46,42,38,0.9)';
    ctx.lineWidth = 1;
    ctx.strokeRect(x + 2.5, y + 2.5, side - 5, side - 5);
  };

  for (let j = 0; j < 2; j++) {
    for (let i = 0; i < 2; i++) {
      drawBlackSquare(i * mod + margin, j * mod + margin, black);
    }
  }

  // --- small black diamonds at module corners (wrapped for tiling) ------
  const drawDiamond = (cx: number, cy: number): void => {
    ctx.beginPath();
    ctx.moveTo(cx, cy - diamondHalf);
    ctx.lineTo(cx + diamondHalf, cy);
    ctx.lineTo(cx, cy + diamondHalf);
    ctx.lineTo(cx - diamondHalf, cy);
    ctx.closePath();
    ctx.fillStyle = '#0e0f12';
    ctx.fill();
    ctx.strokeStyle = 'rgba(110,102,92,0.55)';
    ctx.lineWidth = 1.5;
    ctx.stroke();
  };
  for (let iy = -1; iy <= 2; iy++) {
    for (let ix = -1; ix <= 2; ix++) {
      drawDiamond(ix * mod, iy * mod);
    }
  }

  // --- faint grout joints on the module grid ----------------------------
  ctx.strokeStyle = 'rgba(120,112,100,0.14)';
  ctx.lineWidth = 1.5;
  for (let i = 0; i <= 2; i++) {
    ctx.beginPath();
    ctx.moveTo(i * mod, 0);
    ctx.lineTo(i * mod, size);
    ctx.stroke();
    ctx.beginPath();
    ctx.moveTo(0, i * mod);
    ctx.lineTo(size, i * mod);
    ctx.stroke();
  }

  const map = toTexture(c, true, aniso);

  // --- roughness map ----------------------------------------------------
  const [rc, rctx] = makeCanvas(size, size);
  rctx.fillStyle = 'rgb(134,134,134)'; // white marble — polished but waxed
  rctx.fillRect(0, 0, size, size);
  for (let i = 0; i < 220; i++) {
    const x = rng() * size;
    const y = rng() * size;
    const r = 20 + rng() * 90;
    const v = 112 + Math.floor(rng() * 46);
    const g = rctx.createRadialGradient(x, y, 0, x, y, r);
    g.addColorStop(0, `rgba(${v},${v},${v},0.25)`);
    g.addColorStop(1, 'rgba(134,134,134,0)');
    rctx.fillStyle = g;
    rctx.fillRect(x - r, y - r, r * 2, r * 2);
  }
  const roughBlack = (x: number, y: number, side: number): void => {
    rctx.fillStyle = 'rgb(88,88,88)';
    rctx.fillRect(x, y, side, side);
    for (let i = 0; i < 10; i++) {
      const px = x + rng() * side;
      const py = y + rng() * side;
      const r = 15 + rng() * 60;
      const v = 68 + Math.floor(rng() * 34);
      const g = rctx.createRadialGradient(px, py, 0, px, py, r);
      g.addColorStop(0, `rgba(${v},${v},${v},0.35)`);
      g.addColorStop(1, 'rgba(88,88,88,0)');
      rctx.fillStyle = g;
      rctx.fillRect(px - r, py - r, r * 2, r * 2);
    }
  };
  for (let j = 0; j < 2; j++) {
    for (let i = 0; i < 2; i++) roughBlack(i * mod + margin, j * mod + margin, black);
  }
  rctx.fillStyle = 'rgb(88,88,88)';
  for (let iy = -1; iy <= 2; iy++) {
    for (let ix = -1; ix <= 2; ix++) {
      const cx = ix * mod;
      const cy = iy * mod;
      rctx.beginPath();
      rctx.moveTo(cx, cy - diamondHalf);
      rctx.lineTo(cx + diamondHalf, cy);
      rctx.lineTo(cx, cy + diamondHalf);
      rctx.lineTo(cx - diamondHalf, cy);
      rctx.closePath();
      rctx.fill();
    }
  }
  // grout = matte
  rctx.strokeStyle = 'rgb(205,205,205)';
  rctx.lineWidth = 2.5;
  for (let i = 0; i <= 2; i++) {
    rctx.beginPath();
    rctx.moveTo(i * mod, 0);
    rctx.lineTo(i * mod, size);
    rctx.stroke();
    rctx.beginPath();
    rctx.moveTo(0, i * mod);
    rctx.lineTo(size, i * mod);
    rctx.stroke();
  }
  for (let j = 0; j < 2; j++) {
    for (let i = 0; i < 2; i++) {
      rctx.strokeRect(i * mod + margin, j * mod + margin, black, black);
    }
  }
  const roughnessMap = toTexture(rc, false, aniso);

  // --- bump map (grout grooves + inlay seams) ---------------------------
  const [bc, bctx] = makeCanvas(size, size);
  bctx.fillStyle = 'rgb(178,178,178)';
  bctx.fillRect(0, 0, size, size);
  drawVeins(
    bctx,
    rng,
    size,
    size,
    { count: 60, lenMin: 60, lenMax: 280, alphaMin: 0.1, alphaMax: 0.28, widthMin: 0.8, widthMax: 2.4, rgb: [140, 140, 140] },
    true
  );
  bctx.strokeStyle = 'rgb(70,70,70)';
  bctx.lineWidth = 2.5;
  for (let i = 0; i <= 2; i++) {
    bctx.beginPath();
    bctx.moveTo(i * mod, 0);
    bctx.lineTo(i * mod, size);
    bctx.stroke();
    bctx.beginPath();
    bctx.moveTo(0, i * mod);
    bctx.lineTo(size, i * mod);
    bctx.stroke();
  }
  bctx.strokeStyle = 'rgb(100,100,100)';
  bctx.lineWidth = 2;
  for (let j = 0; j < 2; j++) {
    for (let i = 0; i < 2; i++) bctx.strokeRect(i * mod + margin, j * mod + margin, black, black);
  }
  const bumpMap = toTexture(bc, false, aniso);

  return { map, roughnessMap, bumpMap, tileMeters };
}

/* ------------------------------------------------------------------ */
/* 2. Wood (mahogany shelving, oak tables)                             */
/* ------------------------------------------------------------------ */

export function createWoodTexture(
  base: string,
  dark: string,
  light: string,
  seed = 7,
  size = 512,
  grainVertical = false
): THREE.CanvasTexture {
  const rng = mulberry32(seed);
  const [c, ctx] = makeCanvas(size, size);
  ctx.fillStyle = base;
  ctx.fillRect(0, 0, size, size);
  ctx.save();
  if (grainVertical) {
    ctx.translate(size, 0);
    ctx.rotate(Math.PI / 2);
  }
  // broad tonal boards
  for (let i = 0; i < 14; i++) {
    const y = rng() * size;
    const h = 14 + rng() * 60;
    const g = ctx.createLinearGradient(0, y, 0, y + h);
    const tone = rng() > 0.5 ? light : dark;
    g.addColorStop(0, 'rgba(0,0,0,0)');
    g.addColorStop(0.5, tone);
    g.addColorStop(1, 'rgba(0,0,0,0)');
    ctx.globalAlpha = 0.1 + rng() * 0.12;
    ctx.fillStyle = g;
    ctx.fillRect(0, y, size, h);
  }
  ctx.globalAlpha = 1;
  // long flowing grain lines
  for (let i = 0; i < 260; i++) {
    const y0 = rng() * size;
    const amp = 1.5 + rng() * 7;
    const freq = 0.006 + rng() * 0.014;
    const phase = rng() * Math.PI * 2;
    ctx.beginPath();
    for (let x = 0; x <= size; x += 16) {
      const y = y0 + Math.sin(x * freq + phase) * amp + Math.sin(x * freq * 2.7 + phase * 1.7) * amp * 0.35;
      if (x === 0) ctx.moveTo(x, y);
      else ctx.lineTo(x, y);
    }
    ctx.strokeStyle = rng() > 0.5 ? dark : light;
    ctx.globalAlpha = 0.06 + rng() * 0.13;
    ctx.lineWidth = 0.5 + rng() * 1.9;
    ctx.stroke();
  }
  ctx.globalAlpha = 1;
  // pores
  for (let i = 0; i < 900; i++) {
    const x = rng() * size;
    const y = rng() * size;
    ctx.fillStyle = `rgba(20,10,5,${(0.04 + rng() * 0.08).toFixed(3)})`;
    ctx.fillRect(x, y, 2 + rng() * 8, 1);
  }
  // knots
  for (let k = 0; k < 2; k++) {
    const kx = 60 + rng() * (size - 120);
    const ky = 60 + rng() * (size - 120);
    const kr = 14 + rng() * 16;
    const g = ctx.createRadialGradient(kx, ky, 0, kx, ky, kr * 2.2);
    g.addColorStop(0, 'rgba(15,8,4,0.5)');
    g.addColorStop(0.35, 'rgba(30,16,8,0.25)');
    g.addColorStop(1, 'rgba(30,16,8,0)');
    ctx.fillStyle = g;
    ctx.beginPath();
    ctx.ellipse(kx, ky, kr * 2.4, kr, 0, 0, Math.PI * 2);
    ctx.fill();
  }
  ctx.restore();
  return toTexture(c, true, 8);
}

/* ------------------------------------------------------------------ */
/* 3. Painted cream cast iron / plaster                                */
/* ------------------------------------------------------------------ */

export function createPlasterTexture(seed = 21, size = 256): THREE.CanvasTexture {
  const rng = mulberry32(seed);
  const [c, ctx] = makeCanvas(size, size);
  ctx.fillStyle = '#DCCEB5';
  ctx.fillRect(0, 0, size, size);
  for (let i = 0; i < 46; i++) {
    const x = rng() * size;
    const y = rng() * size;
    const r = 18 + rng() * 70;
    const g = ctx.createRadialGradient(x, y, 0, x, y, r);
    const light = rng() > 0.45;
    g.addColorStop(0, light ? 'rgba(246,236,218,0.14)' : 'rgba(150,132,100,0.14)');
    g.addColorStop(1, 'rgba(0,0,0,0)');
    ctx.fillStyle = g;
    ctx.fillRect(x - r, y - r, r * 2, r * 2);
  }
  for (let i = 0; i < 4200; i++) {
    const x = rng() * size;
    const y = rng() * size;
    ctx.fillStyle = rng() > 0.5 ? `rgba(255,250,238,${0.03 + rng() * 0.05})` : `rgba(110,92,64,${0.02 + rng() * 0.05})`;
    ctx.fillRect(x, y, 1 + rng() * 1.5, 1 + rng() * 1.5);
  }
  // faint age streaks
  for (let i = 0; i < 12; i++) {
    const x = rng() * size;
    const g = ctx.createLinearGradient(x, 0, x + 10, size);
    g.addColorStop(0, 'rgba(130,110,80,0.06)');
    g.addColorStop(1, 'rgba(130,110,80,0)');
    ctx.fillStyle = g;
    ctx.fillRect(x, 0, 8 + rng() * 14, size);
  }
  return toTexture(c, true, 4);
}

/* ------------------------------------------------------------------ */
/* 4. Book spine (white base — tinted per instance by instanceColor)   */
/* ------------------------------------------------------------------ */

export function createBookSpineTexture(): THREE.CanvasTexture {
  const [c, ctx] = makeCanvas(64, 256);
  // white base so instanceColor drives the binding hue
  ctx.fillStyle = '#ffffff';
  ctx.fillRect(0, 0, 64, 256);
  // rounded-spine shading (left / right edges)
  const edge = ctx.createLinearGradient(0, 0, 64, 0);
  edge.addColorStop(0, 'rgba(0,0,0,0.55)');
  edge.addColorStop(0.12, 'rgba(0,0,0,0.12)');
  edge.addColorStop(0.32, 'rgba(255,255,255,0.10)');
  edge.addColorStop(0.5, 'rgba(255,255,255,0.16)');
  edge.addColorStop(0.72, 'rgba(255,255,255,0.02)');
  edge.addColorStop(0.88, 'rgba(0,0,0,0.16)');
  edge.addColorStop(1, 'rgba(0,0,0,0.6)');
  ctx.fillStyle = edge;
  ctx.fillRect(0, 0, 64, 256);

  // raised leather bands (top / bottom) — light & dark ridges
  const band = (y: number, h: number, bright: number): void => {
    const g = ctx.createLinearGradient(0, y, 0, y + h);
    g.addColorStop(0, `rgba(255,255,255,${bright})`);
    g.addColorStop(0.45, `rgba(255,255,255,${bright * 0.25})`);
    g.addColorStop(0.55, `rgba(0,0,0,${bright * 0.9})`);
    g.addColorStop(1, 'rgba(0,0,0,0)');
    ctx.fillStyle = g;
    ctx.fillRect(0, y, 64, h);
  };
  band(26, 12, 0.5);
  band(48, 10, 0.42);
  band(196, 10, 0.4);
  band(214, 12, 0.5);

  // title label panel in the middle (slightly darker / tan block)
  ctx.fillStyle = 'rgba(0,0,0,0.16)';
  ctx.fillRect(10, 92, 44, 62);
  ctx.strokeStyle = 'rgba(255,255,255,0.35)';
  ctx.lineWidth = 2;
  ctx.strokeRect(12, 94, 40, 58);
  // gilded rule lines around label
  ctx.fillStyle = 'rgba(255,230,170,0.55)';
  ctx.fillRect(8, 88, 48, 2);
  ctx.fillRect(8, 156, 48, 2);
  // abstract gilt title marks
  ctx.fillStyle = 'rgba(255,228,165,0.6)';
  ctx.fillRect(22, 104, 20, 5);
  ctx.fillRect(16, 116, 32, 4);
  ctx.fillRect(20, 126, 24, 4);
  ctx.fillRect(24, 136, 16, 4);

  // top & bottom headbands
  ctx.fillStyle = 'rgba(0,0,0,0.35)';
  ctx.fillRect(0, 0, 64, 6);
  ctx.fillRect(0, 250, 64, 6);

  const tex = toTexture(c, true, 4);
  tex.wrapS = THREE.ClampToEdgeWrapping;
  tex.wrapT = THREE.ClampToEdgeWrapping;
  return tex;
}

/* ------------------------------------------------------------------ */
/* 5. Ornate cast-iron balustrade panel (alpha-tested fretwork)        */
/* ------------------------------------------------------------------ */

export function createRailingTexture(modules: number, wPx = 1024, hPx = 320): THREE.CanvasTexture {
  const [c, ctx] = makeCanvas(wPx, hPx);
  ctx.clearRect(0, 0, wPx, hPx);

  const iron = '#1f1812';
  const ironMid = '#3a2c1f';
  const brass = '#c49b56';

  const paintStroke = (w: number, gilded: boolean, color = iron): void => {
    ctx.lineWidth = w;
    ctx.strokeStyle = color;
    ctx.stroke();
    if (gilded) {
      ctx.lineWidth = Math.max(1.1, w * 0.3);
      ctx.strokeStyle = brass;
      ctx.globalAlpha = 0.92;
      ctx.stroke();
      ctx.globalAlpha = 1;
    }
  };

  const topH = 22;
  const botH = 20;
  const stile = 8;
  const top = topH;
  const bot = hPx - botH;
  const midY = (top + bot) / 2;
  const usableW = wPx - stile * 2;
  const mw = usableW / modules;
  const panelH = bot - top;

  // ---------- delicate diamond lattice (the lace base) ----------
  ctx.save();
  ctx.beginPath();
  ctx.rect(stile, top, usableW, panelH);
  ctx.clip();
  const step = Math.max(14, mw / 3.6);
  ctx.strokeStyle = 'rgba(31,24,18,0.62)';
  ctx.lineWidth = 2.0;
  for (let x = stile - panelH; x < wPx + panelH; x += step) {
    ctx.beginPath();
    ctx.moveTo(x, top);
    ctx.lineTo(x + panelH * 0.62, bot);
    ctx.stroke();
    ctx.beginPath();
    ctx.moveTo(x, bot);
    ctx.lineTo(x + panelH * 0.62, top);
    ctx.stroke();
  }
  ctx.restore();

  // ---------- top & bottom scroll frieze ----------
  const friezeStep = Math.max(12, mw / 4);
  for (const [fy, dir] of [
    [top + 15, 1],
    [bot - 15, -1]
  ] as [number, number][]) {
    ctx.beginPath();
    for (let x = stile - friezeStep; x <= wPx - stile + friezeStep; x += friezeStep) {
      ctx.moveTo(x, fy);
      ctx.arc(x + friezeStep / 2, fy, friezeStep / 2, Math.PI, 0, dir < 0);
    }
    paintStroke(4.2, true);
  }

  // ---------- medallion rings — the principal neo-Grec motif ----------
  const rOuter = Math.min(mw * 0.3, panelH * 0.17);
  for (let m = 0; m < modules; m++) {
    const cx = stile + (m + 0.5) * mw;

    // outer ring with gilded core
    ctx.beginPath();
    ctx.arc(cx, midY, rOuter, 0, Math.PI * 2);
    paintStroke(7.5, true);

    // inner open ring
    ctx.beginPath();
    ctx.arc(cx, midY, rOuter * 0.66, 0, Math.PI * 2);
    paintStroke(3.6, false, ironMid);

    // 8-petal rosette centre
    for (let p = 0; p < 8; p++) {
      const a = (p / 8) * Math.PI * 2;
      const rr = rOuter * 0.42;
      ctx.beginPath();
      ctx.ellipse(cx + Math.cos(a) * rr * 0.62, midY + Math.sin(a) * rr * 0.62, rr * 0.34, rr * 0.17, a, 0, Math.PI * 2);
      paintStroke(2.8, p % 2 === 0);
    }
    ctx.beginPath();
    ctx.arc(cx, midY, rOuter * 0.12, 0, Math.PI * 2);
    ctx.fillStyle = brass;
    ctx.fill();

    // four little C-scrolls hugging the ring diagonals
    for (let sx = -1; sx <= 1; sx += 2) {
      for (let sy = -1; sy <= 1; sy += 2) {
        const bx = cx + sx * rOuter * 1.22;
        const by = midY + sy * rOuter * 1.22;
        ctx.beginPath();
        ctx.arc(bx, by, rOuter * 0.28, sy > 0 ? Math.PI : 0, sy > 0 ? Math.PI * 1.8 : Math.PI * -0.8, sy < 0);
        paintStroke(3.4, true);
        // stem connecting the scroll to the top / bottom rail
        ctx.beginPath();
        ctx.moveTo(bx, sy < 0 ? top + 4 : bot - 4);
        ctx.lineTo(bx, by - sy * rOuter * 0.28);
        paintStroke(3, false, ironMid);
      }
    }
  }

  // ---------- vertical spindles with double loops between medallions ----------
  for (let m = 0; m <= modules; m++) {
    const x = stile + m * mw;
    ctx.beginPath();
    ctx.moveTo(x, top);
    ctx.lineTo(x, bot);
    paintStroke(5.5, true);

    for (let k = -1; k <= 1; k += 2) {
      const ey = midY + k * panelH * 0.27;
      ctx.beginPath();
      ctx.ellipse(x, ey, mw * 0.075, panelH * 0.085, 0, 0, Math.PI * 2);
      paintStroke(3.6, false, ironMid);
      ctx.beginPath();
      ctx.arc(x, ey, Math.max(2.4, mw * 0.02), 0, Math.PI * 2);
      ctx.fillStyle = brass;
      ctx.fill();
    }
    // small lozenge at the centre of the spindle
    ctx.beginPath();
    ctx.moveTo(x, midY - panelH * 0.07);
    ctx.lineTo(x + mw * 0.055, midY);
    ctx.lineTo(x, midY + panelH * 0.07);
    ctx.lineTo(x - mw * 0.055, midY);
    ctx.closePath();
    paintStroke(3.4, true);
  }

  // ---------- handrail, bottom rail & stiles ----------
  const tg = ctx.createLinearGradient(0, 0, 0, topH);
  tg.addColorStop(0, '#9a763a');
  tg.addColorStop(0.22, '#3e2f1f');
  tg.addColorStop(0.7, '#1d1610');
  tg.addColorStop(1, '#120d09');
  ctx.fillStyle = tg;
  ctx.fillRect(0, 0, wPx, topH);
  ctx.fillStyle = brass;
  ctx.globalAlpha = 0.85;
  ctx.fillRect(0, 4, wPx, 2.5);
  ctx.globalAlpha = 1;
  ctx.fillStyle = '#1a130d';
  ctx.fillRect(0, bot, wPx, botH);
  ctx.fillStyle = brass;
  ctx.globalAlpha = 0.7;
  ctx.fillRect(0, bot + 4, wPx, 2.5);
  ctx.globalAlpha = 1;

  for (const x of [0, wPx - stile]) {
    ctx.fillStyle = '#1a130d';
    ctx.fillRect(x, 0, stile, hPx);
    ctx.fillStyle = ironMid;
    ctx.fillRect(x + stile * 0.38, 0, stile * 0.24, hPx);
  }

  const tex = toTexture(c, true, 8);
  tex.wrapS = THREE.ClampToEdgeWrapping;
  tex.wrapT = THREE.ClampToEdgeWrapping;
  return tex;
}

/* ------------------------------------------------------------------ */
/* 6. Recessed luminous skylight laylight (glass + coffered iron grid) */
/* ------------------------------------------------------------------ */

export function createSkylightTexture(cols = 6, rows = 20, w = 1024, h = 2048): THREE.CanvasTexture {
  const rng = mulberry32(61);
  const [c, ctx] = makeCanvas(w, h);

  // luminous daylight glass
  const sky = ctx.createLinearGradient(0, 0, 0, h);
  sky.addColorStop(0, '#F2F7FE');
  sky.addColorStop(0.35, '#FFFFFF');
  sky.addColorStop(0.7, '#F0F6FE');
  sky.addColorStop(1, '#DFEAF7');
  ctx.fillStyle = sky;
  ctx.fillRect(0, 0, w, h);

  // soft cloud / glass variation
  for (let i = 0; i < 70; i++) {
    const x = rng() * w;
    const y = rng() * h;
    const r = 40 + rng() * 160;
    const g = ctx.createRadialGradient(x, y, 0, x, y, r);
    const bright = rng() > 0.4;
    g.addColorStop(0, bright ? 'rgba(255,255,255,0.35)' : 'rgba(178,202,232,0.22)');
    g.addColorStop(1, 'rgba(255,255,255,0)');
    ctx.fillStyle = g;
    ctx.fillRect(x - r, y - r, r * 2, r * 2);
  }

  const cw = w / cols;
  const rh = h / rows;

  // each glass pane: beveled inner shadow
  for (let r = 0; r < rows; r++) {
    for (let k = 0; k < cols; k++) {
      const x = k * cw;
      const y = r * rh;
      const inset = 9;
      const g = ctx.createLinearGradient(x, y, x + cw, y + rh);
      g.addColorStop(0, 'rgba(120,150,190,0.22)');
      g.addColorStop(0.18, 'rgba(255,255,255,0)');
      g.addColorStop(0.82, 'rgba(255,255,255,0.05)');
      g.addColorStop(1, 'rgba(110,140,180,0.2)');
      ctx.fillStyle = g;
      ctx.fillRect(x + inset, y + inset, cw - inset * 2, rh - inset * 2);
      // tiny diamond leading at pane centre
      ctx.save();
      ctx.translate(x + cw / 2, y + rh / 2);
      ctx.rotate(Math.PI / 4);
      ctx.strokeStyle = 'rgba(120,136,158,0.7)';
      ctx.lineWidth = 4;
      ctx.strokeRect(-cw * 0.13, -cw * 0.13, cw * 0.26, cw * 0.26);
      ctx.restore();
    }
  }

  // coffered cream iron mullions
  const barFill = '#BEA87E';
  const barEdge = 'rgba(52,42,28,1)';
  const drawVBar = (x: number, thickness: number): void => {
    ctx.fillStyle = barFill;
    ctx.fillRect(x - thickness / 2, 0, thickness, h);
    ctx.fillStyle = 'rgba(255,250,235,0.7)';
    ctx.fillRect(x - thickness / 2 + 2, 0, 2.5, h);
    ctx.fillStyle = barEdge;
    ctx.fillRect(x + thickness / 2 - 2.5, 0, 2.5, h);
  };
  const drawHBar = (y: number, thickness: number): void => {
    ctx.fillStyle = barFill;
    ctx.fillRect(0, y - thickness / 2, w, thickness);
    ctx.fillStyle = 'rgba(255,250,235,0.7)';
    ctx.fillRect(0, y - thickness / 2 + 2, w, 2.5);
    ctx.fillStyle = barEdge;
    ctx.fillRect(0, y + thickness / 2 - 2.5, w, 2.5);
  };
  for (let k = 1; k < cols; k++) drawVBar(k * cw, 14);
  for (let r = 1; r < rows; r++) drawHBar(r * rh, 12);

  // perimeter frame
  ctx.strokeStyle = barFill;
  ctx.lineWidth = 30;
  ctx.strokeRect(0, 0, w, h);
  ctx.strokeStyle = barEdge;
  ctx.lineWidth = 3;
  ctx.strokeRect(16, 16, w - 32, h - 32);

  // ornamental rosettes at every coffered crossing
  ctx.fillStyle = '#E2D4B8';
  for (let r = 1; r < rows; r++) {
    for (let k = 1; k < cols; k++) {
      const x = k * cw;
      const y = r * rh;
      ctx.beginPath();
      ctx.arc(x, y, 22, 0, Math.PI * 2);
      ctx.fill();
      ctx.strokeStyle = 'rgba(96,84,62,0.6)';
      ctx.lineWidth = 3;
      ctx.stroke();
      ctx.beginPath();
      ctx.arc(x, y, 11, 0, Math.PI * 2);
      ctx.fillStyle = '#A8905F';
      ctx.fill();
      ctx.beginPath();
      ctx.arc(x, y, 4, 0, Math.PI * 2);
      ctx.fillStyle = '#5e4f38';
      ctx.fill();
      ctx.fillStyle = '#E2D4B8';
    }
  }

  const tex = toTexture(c, true, 8);
  tex.wrapS = THREE.ClampToEdgeWrapping;
  tex.wrapT = THREE.ClampToEdgeWrapping;
  return tex;
}

/* ------------------------------------------------------------------ */
/* 7. Soft radial glow sprite for halos & dust motes                    */
/* ------------------------------------------------------------------ */

export function createGlowTexture(size = 128, softness = 1): THREE.CanvasTexture {
  const [c, ctx] = makeCanvas(size, size);
  const g = ctx.createRadialGradient(size / 2, size / 2, 0, size / 2, size / 2, size / 2);
  g.addColorStop(0, 'rgba(255,255,255,1)');
  g.addColorStop(0.18 * softness, 'rgba(255,255,255,0.72)');
  g.addColorStop(0.42 * softness, 'rgba(255,255,255,0.22)');
  g.addColorStop(0.72 * softness, 'rgba(255,255,255,0.05)');
  g.addColorStop(1, 'rgba(255,255,255,0)');
  ctx.fillStyle = g;
  ctx.fillRect(0, 0, size, size);
  const tex = new THREE.CanvasTexture(c);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.needsUpdate = true;
  return tex;
}

/** Soft pool of light with an elliptical falloff (baked light patch on tables / floor). */
export function createLightPoolTexture(size = 256): THREE.CanvasTexture {
  const [c, ctx] = makeCanvas(size, size);
  const g = ctx.createRadialGradient(size / 2, size / 2, 0, size / 2, size / 2, size / 2);
  g.addColorStop(0, 'rgba(255,252,246,0.98)');
  g.addColorStop(0.16, 'rgba(255,246,232,0.8)');
  g.addColorStop(0.38, 'rgba(255,240,222,0.42)');
  g.addColorStop(0.66, 'rgba(255,236,214,0.14)');
  g.addColorStop(0.86, 'rgba(255,236,214,0.03)');
  g.addColorStop(1, 'rgba(255,236,214,0)');
  ctx.fillStyle = g;
  ctx.fillRect(0, 0, size, size);
  const tex = new THREE.CanvasTexture(c);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.needsUpdate = true;
  return tex;
}

/* ------------------------------------------------------------------ */
/* 8. Oil portrait canvas (gilded frame at the far end wall)            */
/* ------------------------------------------------------------------ */

export function createPortraitTexture(seed = 5, w = 256, h = 320): THREE.CanvasTexture {
  const rng = mulberry32(seed);
  const [c, ctx] = makeCanvas(w, h);
  const bg = ctx.createRadialGradient(w * 0.5, h * 0.35, 10, w * 0.5, h * 0.5, h * 0.7);
  bg.addColorStop(0, '#4a3a28');
  bg.addColorStop(0.55, '#241a12');
  bg.addColorStop(1, '#0d0906');
  ctx.fillStyle = bg;
  ctx.fillRect(0, 0, w, h);
  // bust silhouette
  ctx.fillStyle = '#1a120c';
  ctx.beginPath();
  ctx.ellipse(w * 0.5, h * 0.42, w * 0.14, h * 0.12, 0, 0, Math.PI * 2);
  ctx.fill();
  ctx.beginPath();
  ctx.ellipse(w * 0.5, h * 0.86, w * 0.32, h * 0.28, 0, 0, Math.PI * 2);
  ctx.fill();
  // face highlight
  const fg = ctx.createRadialGradient(w * 0.47, h * 0.39, 2, w * 0.47, h * 0.4, w * 0.13);
  fg.addColorStop(0, 'rgba(206,168,120,0.75)');
  fg.addColorStop(1, 'rgba(120,86,54,0)');
  ctx.fillStyle = fg;
  ctx.beginPath();
  ctx.ellipse(w * 0.48, h * 0.41, w * 0.11, h * 0.1, 0, 0, Math.PI * 2);
  ctx.fill();
  // collar
  ctx.fillStyle = 'rgba(232,224,206,0.8)';
  ctx.beginPath();
  ctx.moveTo(w * 0.4, h * 0.58);
  ctx.lineTo(w * 0.5, h * 0.68);
  ctx.lineTo(w * 0.6, h * 0.58);
  ctx.lineTo(w * 0.56, h * 0.56);
  ctx.lineTo(w * 0.5, h * 0.63);
  ctx.lineTo(w * 0.44, h * 0.56);
  ctx.closePath();
  ctx.fill();
  // canvas varnish grain
  for (let i = 0; i < 900; i++) {
    ctx.fillStyle = `rgba(${rng() > 0.5 ? '255,235,190' : '0,0,0'},${0.02 + rng() * 0.04})`;
    ctx.fillRect(rng() * w, rng() * h, 1 + rng() * 3, 1);
  }
  const tex = new THREE.CanvasTexture(c);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.needsUpdate = true;
  return tex;
}
