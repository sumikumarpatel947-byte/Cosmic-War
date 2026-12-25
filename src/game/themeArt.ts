import Phaser from 'phaser';
import type { SilhouetteKind, ThemeDef } from './themes';

/**
 * Procedural parallax backdrop art. Textures are rendered at half resolution
 * and displayed at 2x, which keeps the whole 7-theme cache small (~46 MB
 * worst case) and well inside the CrazyGames initial-load budget.
 */
const SKY_W = 640;
const SKY_H = 360;
const FAR_W = 1150;
const FAR_H = 360;
const MID_W = 1400;
const MID_H = 360;
const FORE_W = 800;
const FORE_H = 360;

export interface ThemeArtKeys {
  sky: string;
  far: string;
  mid: string;
  fore: string;
  light: string;
}

function css(color: number): string {
  return `#${(color >>> 0).toString(16).padStart(6, '0').slice(-6)}`;
}

function rgba(color: number, alpha: number): string {
  const r = (color >> 16) & 255;
  const g = (color >> 8) & 255;
  const b = color & 255;
  return `rgba(${r},${g},${b},${alpha})`;
}

function makeCanvas(w: number, h: number): [HTMLCanvasElement, CanvasRenderingContext2D | null] {
  const canvas = document.createElement('canvas');
  canvas.width = w;
  canvas.height = h;
  return [canvas, canvas.getContext('2d')];
}

function mulberry32(seed: number): () => number {
  let a = seed >>> 0;
  return () => {
    a = (a + 0x6d2b79f5) | 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

function glow(
  ctx: CanvasRenderingContext2D,
  x: number,
  y: number,
  r: number,
  color: number,
  alpha: number,
): void {
  const g = ctx.createRadialGradient(x, y, 0, x, y, r);
  g.addColorStop(0, rgba(color, alpha));
  g.addColorStop(0.55, rgba(color, alpha * 0.35));
  g.addColorStop(1, rgba(color, 0));
  ctx.fillStyle = g;
  ctx.beginPath();
  ctx.arc(x, y, r, 0, Math.PI * 2);
  ctx.fill();
}

/** Desaturates and darkens a colour so backdrop art recedes behind gameplay. */
function mute(color: number, sat = 0.58, bright = 0.7): number {
  const r = (color >> 16) & 255;
  const g = (color >> 8) & 255;
  const b = color & 255;
  const l = 0.299 * r + 0.587 * g + 0.114 * b;
  const m = (c: number): number =>
    Math.max(0, Math.min(255, Math.round((l + (c - l) * sat) * bright)));
  return (m(r) << 16) | (m(g) << 8) | m(b);
}

function drawSky(ctx: CanvasRenderingContext2D, theme: ThemeDef, idx: number): void {
  const skyTop = mute(theme.skyTop, 0.85, 0.66);
  const skyMid = mute(theme.skyMid, 0.8, 0.6);
  const skyBottom = mute(theme.skyBottom, 0.72, 0.56);
  const haze = mute(theme.haze, 0.5, 0.62);
  const acc = mute(theme.accent, 0.52, 0.66);
  const acc2 = mute(theme.accent2, 0.46, 0.6);

  const grad = ctx.createLinearGradient(0, 0, 0, SKY_H);
  grad.addColorStop(0, css(skyTop));
  grad.addColorStop(0.55, css(skyMid));
  grad.addColorStop(1, css(skyBottom));
  ctx.fillStyle = grad;
  ctx.fillRect(0, 0, SKY_W, SKY_H);

  const rng = mulberry32(0xa11ce + idx * 977);

  // Soft horizon haze.
  const hazeGrad = ctx.createLinearGradient(0, SKY_H * 0.42, 0, SKY_H);
  hazeGrad.addColorStop(0, rgba(haze, 0));
  hazeGrad.addColorStop(0.72, rgba(haze, 0.14));
  hazeGrad.addColorStop(1, rgba(haze, 0.3));
  ctx.fillStyle = hazeGrad;
  ctx.fillRect(0, SKY_H * 0.4, SKY_W, SKY_H * 0.6);

  // Stars / dust motes in the upper sky.
  const starCount = theme.weather === 'rain' ? 46 : theme.weather === 'snow' ? 70 : 130;
  for (let i = 0; i < starCount; i++) {
    const x = rng() * SKY_W;
    const y = rng() * SKY_H * 0.62;
    const r = 0.35 + rng() * 1.15;
    ctx.fillStyle = rgba(i % 3 === 0 ? acc : 0xd8e2f2, 0.18 + rng() * 0.46);
    ctx.beginPath();
    ctx.arc(x, y, r, 0, Math.PI * 2);
    ctx.fill();
  }

  // Celestial body: position varies per theme so every sky reads differently.
  const cx = 110 + ((idx * 137) % 430);
  const cy = 58 + (idx % 3) * 17;
  const cr = 28 + (idx % 2) * 9;
  glow(ctx, cx, cy, cr * 3.2, haze, 0.26);
  ctx.fillStyle = rgba(acc2, 0.72);
  ctx.beginPath();
  ctx.arc(cx, cy, cr, 0, Math.PI * 2);
  ctx.fill();
  ctx.fillStyle = rgba(skyMid, 0.55);
  ctx.beginPath();
  ctx.arc(cx - cr * 0.26, cy - cr * 0.18, cr * 0.25, 0, Math.PI * 2);
  ctx.arc(cx + cr * 0.22, cy + cr * 0.24, cr * 0.17, 0, Math.PI * 2);
  ctx.arc(cx + cr * 0.08, cy - cr * 0.34, cr * 0.11, 0, Math.PI * 2);
  ctx.fill();
  if (idx === 0 || idx === 3 || idx === 4) {
    ctx.strokeStyle = rgba(acc, 0.42);
    ctx.lineWidth = 2;
    ctx.beginPath();
    ctx.ellipse(cx, cy, cr * 1.85, cr * 0.42, -0.25, 0, Math.PI * 2);
    ctx.stroke();
  }

  // Low drifting cloud / smog bands.
  for (let i = 0; i < 7; i++) {
    const x = rng() * SKY_W;
    const y = 120 + rng() * 170;
    const w = 110 + rng() * 180;
    const h = 12 + rng() * 20;
    ctx.fillStyle = rgba(i % 2 === 0 ? haze : acc, 0.05 + rng() * 0.05);
    ctx.beginPath();
    ctx.ellipse(x, y, w, h, 0, 0, Math.PI * 2);
    ctx.fill();
  }

  // Horizon light line.
  const line = ctx.createLinearGradient(0, 0, SKY_W, 0);
  line.addColorStop(0, rgba(acc, 0));
  line.addColorStop(0.3, rgba(acc, 0.3));
  line.addColorStop(0.7, rgba(acc2, 0.3));
  line.addColorStop(1, rgba(acc2, 0));
  ctx.fillStyle = line;
  ctx.fillRect(0, SKY_H - 36, SKY_W, 2);

  // Push the whole sky back with a cool, dark bottom wash.
  const wash = ctx.createLinearGradient(0, SKY_H * 0.3, 0, SKY_H);
  wash.addColorStop(0, 'rgba(3, 5, 12, 0)');
  wash.addColorStop(1, 'rgba(3, 5, 12, 0.34)');
  ctx.fillStyle = wash;
  ctx.fillRect(0, 0, SKY_W, SKY_H);
}

function drawWindows(
  ctx: CanvasRenderingContext2D,
  rng: () => number,
  x: number,
  y: number,
  w: number,
  h: number,
  color: number,
  density = 0.42,
  cell = 9,
): void {
  ctx.fillStyle = rgba(color, 0.6);
  for (let wy = y + 8; wy < y + h - 6; wy += cell) {
    for (let wx = x + 5; wx < x + w - 4; wx += cell) {
      if (rng() < density) ctx.fillRect(wx, wy, 3, 4);
    }
  }
}

function drawFarTower(
  ctx: CanvasRenderingContext2D,
  kind: SilhouetteKind,
  x: number,
  base: number,
  w: number,
  h: number,
  theme: ThemeDef,
  rng: () => number,
  far: boolean,
): void {
  // Backdrop layers are desaturated and pushed dark so bright heroes, enemies,
  // pickups and platforms always separate cleanly from the parallax.
  const body = far
    ? mute(theme.farColor, 0.55, 0.72)
    : mute(theme.midColor, 0.62, 0.6);
  const accent = mute(theme.accent, 0.55, far ? 0.58 : 0.66);
  const accent2 = mute(theme.accent2, 0.5, far ? 0.52 : 0.62);
  ctx.fillStyle = css(body);

  if (kind === 'city') {
    ctx.fillRect(x, base - h, w, h + 20);
    if (rng() < 0.5) ctx.fillRect(x + w * 0.45, base - h - 26, 3, 26);
    if (rng() < 0.35) {
      ctx.fillStyle = rgba(accent2, 0.85);
      ctx.fillRect(x + w * 0.44, base - h - 29, 5, 5);
    }
    drawWindows(ctx, rng, x, base - h, w, h, rng() < 0.5 ? accent : accent2, far ? 0.3 : 0.5, far ? 10 : 12);
    if (!far) {
      ctx.fillStyle = rgba(accent, 0.55);
      ctx.fillRect(x + 4, base - h + 5, w - 8, 2);
    }
  } else if (kind === 'reactor') {
    const topW = w * 0.62;
    ctx.beginPath();
    ctx.moveTo(x, base);
    ctx.lineTo(x + (w - topW) * 0.5, base - h);
    ctx.lineTo(x + (w + topW) * 0.5, base - h);
    ctx.lineTo(x + w, base);
    ctx.closePath();
    ctx.fill();
    ctx.fillStyle = rgba(accent, far ? 0.4 : 0.75);
    ctx.fillRect(x + (w - topW) * 0.5, base - h - 3, topW, 5);
    glow(ctx, x + w * 0.5, base - h * 0.5, w * 0.8, accent, far ? 0.1 : 0.2);
    if (rng() < 0.5) {
      ctx.fillStyle = css(body);
      ctx.fillRect(x + w * 0.5 - 4, base - h - 36, 8, 36);
      ctx.fillStyle = rgba(accent2, 0.8);
      ctx.fillRect(x + w * 0.5 - 2, base - h - 40, 4, 5);
    }
    ctx.strokeStyle = rgba(accent2, far ? 0.25 : 0.5);
    ctx.lineWidth = 2;
    ctx.beginPath();
    ctx.moveTo(x + w + 2, base - h * 0.42);
    ctx.lineTo(x + w + 30, base - h * 0.42);
    ctx.lineTo(x + w + 30, base);
    ctx.stroke();
  } else if (kind === 'foundry') {
    ctx.fillRect(x, base - h, w, h + 20);
    // Sawtooth roof.
    ctx.beginPath();
    ctx.moveTo(x, base - h);
    for (let i = 0; i < 3; i++) {
      const sw = w / 3;
      ctx.lineTo(x + i * sw, base - h - 20);
      ctx.lineTo(x + (i + 1) * sw, base - h);
    }
    ctx.closePath();
    ctx.fill();
    // Smokestack.
    ctx.fillRect(x + w * 0.68, base - h - 62, 9, 62);
    ctx.fillStyle = rgba(accent, far ? 0.35 : 0.7);
    ctx.fillRect(x + w * 0.68 - 2, base - h - 65, 13, 4);
    drawWindows(ctx, rng, x, base - h, w, h, accent2, far ? 0.25 : 0.45, 11);
    if (!far) {
      ctx.fillStyle = rgba(accent, 0.5);
      ctx.fillRect(x + 3, base - h * 0.5, w - 6, 2);
    }
  } else if (kind === 'citadel') {
    // Tall pointed spire.
    const sp = w * 0.5;
    ctx.beginPath();
    ctx.moveTo(x, base);
    ctx.lineTo(x + w * 0.18, base - h * 0.62);
    ctx.lineTo(x + w * 0.5, base - h - 30);
    ctx.lineTo(x + w * 0.82, base - h * 0.62);
    ctx.lineTo(x + w, base);
    ctx.closePath();
    ctx.fill();
    ctx.fillRect(x - w * 0.14, base - h * 0.2, w * 1.28, h * 0.2 + 20);
    ctx.fillStyle = rgba(accent, far ? 0.5 : 0.9);
    ctx.fillRect(x + sp - 1.5, base - h * 0.58, 3, h * 0.28);
    glow(ctx, x + sp, base - h * 0.6, w * 0.7, accent, far ? 0.1 : 0.22);
    if (rng() < 0.4) {
      ctx.strokeStyle = rgba(accent2, far ? 0.3 : 0.6);
      ctx.lineWidth = 2;
      ctx.beginPath();
      ctx.arc(x + sp, base - h - 34, 11, 0, Math.PI * 2);
      ctx.stroke();
    }
  } else if (kind === 'docks') {
    ctx.fillRect(x, base - h * 0.62, w, h * 0.62 + 20);
    // Crane mast + jib.
    const mx = x + w * 0.72;
    const mh = h * 1.25;
    ctx.fillRect(mx, base - mh, 5, mh);
    ctx.fillRect(mx - 42, base - mh + 6, 92, 4);
    ctx.strokeStyle = rgba(accent, far ? 0.35 : 0.7);
    ctx.lineWidth = 1.5;
    ctx.beginPath();
    ctx.moveTo(mx + 2, base - mh);
    ctx.lineTo(mx - 38, base - mh + 6);
    ctx.moveTo(mx + 2, base - mh);
    ctx.lineTo(mx + 48, base - mh + 6);
    ctx.moveTo(mx - 28, base - mh + 9);
    ctx.lineTo(mx - 28, base - mh + 44);
    ctx.stroke();
    ctx.fillStyle = rgba(accent2, far ? 0.5 : 0.85);
    ctx.fillRect(mx - 31, base - mh + 44, 6, 6);
    drawWindows(ctx, rng, x, base - h * 0.62, w * 0.64, h * 0.62, accent, far ? 0.25 : 0.45, 12);
    // Container stacks.
    ctx.fillStyle = rgba(theme.haze, far ? 0.22 : 0.36);
    ctx.fillRect(x + 6, base - 18, w * 0.34, 16);
    ctx.fillRect(x + w * 0.42, base - 15, w * 0.3, 13);
  } else if (kind === 'bazaar') {
    ctx.fillRect(x, base - h * 0.56, w, h * 0.56 + 20);
    // Onion dome.
    const cx = x + w * 0.5;
    const dy = base - h * 0.56;
    ctx.beginPath();
    ctx.moveTo(x + w * 0.14, dy);
    ctx.quadraticCurveTo(x + w * 0.14, dy - h * 0.46, cx, dy - h * 0.66);
    ctx.quadraticCurveTo(x + w * 0.86, dy - h * 0.46, x + w * 0.86, dy);
    ctx.closePath();
    ctx.fill();
    ctx.fillRect(cx - 1.5, dy - h * 0.66 - 18, 3, 20);
    // Minaret.
    ctx.fillRect(x - 10, base - h * 1.08, 8, h * 1.08);
    ctx.beginPath();
    ctx.moveTo(x - 13, base - h * 1.08);
    ctx.lineTo(x - 6, base - h * 1.08 - 16);
    ctx.lineTo(x + 1, base - h * 1.08);
    ctx.closePath();
    ctx.fill();
    // Lantern glows.
    const lc = rng() < 0.5 ? accent : accent2;
    glow(ctx, x + w * 0.3, base - h * 0.34, 22, lc, far ? 0.14 : 0.28);
    glow(ctx, x + w * 0.72, base - h * 0.4, 18, accent2, far ? 0.14 : 0.28);
    ctx.fillStyle = rgba(lc, 0.9);
    ctx.fillRect(x + w * 0.3 - 2, base - h * 0.34 - 2, 4, 5);
    ctx.fillRect(x + w * 0.72 - 2, base - h * 0.4 - 2, 4, 5);
  } else {
    // Overgrown ruins: broken columns, arch, canopy.
    const colW = w * 0.22;
    ctx.fillRect(x, base - h * 0.72, colW, h * 0.72 + 20);
    ctx.fillRect(x + w - colW, base - h * 0.55, colW, h * 0.55 + 20);
    ctx.fillRect(x - 4, base - h * 0.76, w * 0.46, 8);
    ctx.fillRect(x + w * 0.55, base - h * 0.59, w * 0.5, 8);
    // Arch fragment.
    ctx.strokeStyle = css(body);
    ctx.lineWidth = 9;
    ctx.beginPath();
    ctx.arc(x + w * 0.5, base - h * 0.55, w * 0.26, Math.PI, 0);
    ctx.stroke();
    // Canopy / giant leaves.
    ctx.fillStyle = rgba(theme.accent, far ? 0.25 : 0.42);
    for (let i = 0; i < 4; i++) {
      ctx.beginPath();
      ctx.ellipse(x + w * (0.2 + i * 0.2), base - h * (0.86 + (i % 2) * 0.1), w * 0.2, 9, i % 2 ? 0.4 : -0.35, 0, Math.PI * 2);
      ctx.fill();
    }
    ctx.fillStyle = rgba(accent2, far ? 0.4 : 0.7);
    ctx.fillRect(x + w * 0.44, base - h * 0.36, 4, 18);
    glow(ctx, x + w * 0.46, base - h * 0.34, 16, accent2, far ? 0.12 : 0.24);
  }
}

function drawLayer(
  ctx: CanvasRenderingContext2D,
  theme: ThemeDef,
  idx: number,
  width: number,
  height: number,
  far: boolean,
): void {
  const rng = mulberry32((far ? 0xfa4 : 0x31d) + idx * 1319);
  const base = height - 26;
  const kind = theme.silhouette;
  const count = far ? 17 : 11;
  const slot = width / count;

  // Soft depth wash behind the silhouettes.
  const back = ctx.createLinearGradient(0, 0, 0, height);
  back.addColorStop(0, `rgba(4, 6, 14, ${far ? 0.22 : 0.14})`);
  back.addColorStop(0.55, `rgba(4, 6, 14, ${far ? 0.1 : 0.06})`);
  back.addColorStop(1, 'rgba(4, 6, 14, 0.3)');
  ctx.fillStyle = back;
  ctx.fillRect(0, 0, width, height);

  for (let i = 0; i < count; i++) {
    const x = i * slot + (rng() - 0.5) * slot * 0.35;
    const w = far ? 34 + rng() * 44 : 56 + rng() * 82;
    const h = far ? 78 + rng() * 125 : 105 + rng() * 135;
    drawFarTower(ctx, kind, x, base, w, h, theme, rng, far);
  }
  // Ground haze / mist at the base of the layer.
  const haze = mute(theme.haze, 0.45, 0.6);
  const mist = ctx.createLinearGradient(0, base - 70, 0, height);
  mist.addColorStop(0, rgba(haze, 0));
  mist.addColorStop(1, rgba(haze, far ? 0.1 : 0.16));
  ctx.fillStyle = mist;
  ctx.fillRect(0, base - 70, width, height - base + 70);
  // Solid footing below the horizon.
  ctx.fillStyle = css(
    far ? mute(theme.farColor, 0.5, 0.62) : mute(theme.midColor, 0.55, 0.48),
  );
  ctx.fillRect(0, base, width, height - base + 4);
  // Overall darkening gradient keeps the lower half behind the playfield.
  const depth = ctx.createLinearGradient(0, base - 150, 0, height);
  depth.addColorStop(0, 'rgba(3, 5, 12, 0)');
  depth.addColorStop(1, `rgba(3, 5, 12, ${far ? 0.4 : 0.48})`);
  ctx.fillStyle = depth;
  ctx.fillRect(0, base - 150, width, height - base + 150);
}

function drawForeground(ctx: CanvasRenderingContext2D, theme: ThemeDef, idx: number): void {
  const rng = mulberry32(0xf0e + idx * 311);
  const color = css(mute(theme.foreColor, 0.72, 0.72));
  const trim = mute(theme.accent, 0.6, 0.72);
  const trim2 = mute(theme.accent2, 0.55, 0.72);
  const kind = theme.silhouette;

  // Tileable drawing helper: paint each shape at -w, 0 and +w.
  const wrap = (fn: (ox: number) => void): void => {
    for (const ox of [-FORE_W, 0, FORE_W]) fn(ox);
  };

  // Bottom frame lip (world y 696..720, below the player's feet).
  ctx.fillStyle = color;
  ctx.fillRect(0, FORE_H - 12, FORE_W, 12);
  for (let i = 0; i < 26; i++) {
    const x = (i / 26) * FORE_W + (rng() - 0.5) * 14;
    const w = 12 + rng() * 26;
    const h = 5 + rng() * 12;
    ctx.fillRect(x, FORE_H - 12 - h, w, h + 2);
  }

  // Top framing cables / beams with wrapped corner clusters.
  wrap((ox) => {
    if (kind === 'city' || kind === 'docks' || kind === 'foundry') {
      ctx.strokeStyle = color;
      ctx.lineWidth = 4;
      ctx.beginPath();
      ctx.moveTo(ox, 18);
      ctx.quadraticCurveTo(ox + 130, 46, ox + 250, 12);
      ctx.stroke();
      ctx.fillStyle = color;
      ctx.fillRect(ox, 0, 70, 22);
      ctx.fillRect(ox + 190, 0, 44, 14);
      ctx.fillStyle = rgba(trim2, 0.7);
      ctx.fillRect(ox + 96, 30, 6, 6);
    } else if (kind === 'citadel') {
      ctx.fillStyle = color;
      ctx.beginPath();
      ctx.moveTo(ox, 0);
      ctx.lineTo(ox + 120, 0);
      ctx.lineTo(ox + 86, 28);
      ctx.lineTo(ox + 44, 16);
      ctx.lineTo(ox + 20, 44);
      ctx.lineTo(ox, 38);
      ctx.closePath();
      ctx.fill();
      ctx.strokeStyle = rgba(trim, 0.55);
      ctx.lineWidth = 2;
      ctx.beginPath();
      ctx.moveTo(ox + 30, 44);
      ctx.lineTo(ox + 30, 70);
      ctx.stroke();
      ctx.fillStyle = rgba(trim2, 0.7);
      ctx.fillRect(ox + 27, 70, 6, 8);
    } else if (kind === 'ruins') {
      ctx.fillStyle = color;
      for (let i = 0; i < 5; i++) {
        ctx.beginPath();
        ctx.ellipse(ox + 20 + i * 30, 14 + (i % 2) * 10, 30, 10, i % 2 ? 0.5 : -0.4, 0, Math.PI * 2);
        ctx.fill();
      }
      ctx.strokeStyle = color;
      ctx.lineWidth = 5;
      ctx.beginPath();
      ctx.moveTo(ox + 150, 0);
      ctx.quadraticCurveTo(ox + 200, 34, ox + 260, 0);
      ctx.stroke();
    } else if (kind === 'reactor') {
      ctx.fillStyle = color;
      ctx.fillRect(ox, 0, 130, 14);
      ctx.fillRect(ox + 96, 0, 20, 44);
      ctx.fillRect(ox + 200, 0, 10, 26);
      ctx.fillStyle = rgba(trim, 0.62);
      ctx.fillRect(ox + 100, 40, 12, 4);
    } else {
      // Bazaar: hanging lanterns and drapery.
      ctx.fillStyle = color;
      ctx.beginPath();
      ctx.moveTo(ox, 0);
      ctx.lineTo(ox + 230, 0);
      ctx.quadraticCurveTo(ox + 180, 38, ox + 110, 24);
      ctx.quadraticCurveTo(ox + 50, 34, ox, 18);
      ctx.closePath();
      ctx.fill();
      for (let i = 0; i < 3; i++) {
        const lx = ox + 54 + i * 58;
        ctx.strokeStyle = color;
        ctx.lineWidth = 2;
        ctx.beginPath();
        ctx.moveTo(lx, 22);
        ctx.lineTo(lx, 42 + (i % 2) * 10);
        ctx.stroke();
        glow(ctx, lx, 48 + (i % 2) * 10, 16, i % 2 ? trim2 : trim, 0.42);
        ctx.fillStyle = rgba(i % 2 ? trim2 : trim, 0.9);
        ctx.fillRect(lx - 3, 44 + (i % 2) * 10, 6, 8);
      }
    }
  });

  // Side vignette posts repeating with the tile.
  wrap((ox) => {
    ctx.fillStyle = color;
    ctx.fillRect(ox - 4, 0, 16, FORE_H);
    ctx.fillStyle = rgba(trim, 0.42);
    ctx.fillRect(ox + 2, 62, 4, 46);
    ctx.fillRect(ox + 2, 250, 4, 34);
  });
}

function drawLightOverlay(ctx: CanvasRenderingContext2D, theme: ThemeDef, idx: number): void {
  // Colored light pools from the horizon.
  glow(ctx, 90 + (idx * 53) % 140, SKY_H * 0.72, 250, theme.light, 0.2);
  glow(ctx, 560 - (idx * 41) % 120, SKY_H * 0.6, 240, theme.accent, 0.16);
  glow(ctx, SKY_W * 0.5, SKY_H + 20, 340, theme.haze, 0.14);

  // Subtle corner vignette keeps the playfield readable.
  const v = ctx.createRadialGradient(SKY_W / 2, SKY_H / 2, SKY_H * 0.32, SKY_W / 2, SKY_H / 2, SKY_W * 0.62);
  v.addColorStop(0, 'rgba(0,0,0,0)');
  v.addColorStop(1, 'rgba(0,0,0,0.46)');
  ctx.fillStyle = v;
  ctx.fillRect(0, 0, SKY_W, SKY_H);
}

export function ensureThemeArt(scene: Phaser.Scene, theme: ThemeDef, idx: number): ThemeArtKeys {
  const keys: ThemeArtKeys = {
    sky: `theme-sky-${theme.id}`,
    far: `theme-far-${theme.id}`,
    mid: `theme-mid-${theme.id}`,
    fore: `theme-fore-${theme.id}`,
    light: `theme-light-${theme.id}`,
  };
  if (scene.textures.exists(keys.sky)) return keys;

  const add = (key: string, w: number, h: number, draw: (ctx: CanvasRenderingContext2D) => void): void => {
    const [canvas, ctx] = makeCanvas(w, h);
    if (ctx) draw(ctx);
    scene.textures.addCanvas(key, canvas);
  };

  add(keys.sky, SKY_W, SKY_H, (ctx) => drawSky(ctx, theme, idx));
  add(keys.far, FAR_W, FAR_H, (ctx) => drawLayer(ctx, theme, idx, FAR_W, FAR_H, true));
  add(keys.mid, MID_W, MID_H, (ctx) => drawLayer(ctx, theme, idx, MID_W, MID_H, false));
  add(keys.fore, FORE_W, FORE_H, (ctx) => drawForeground(ctx, theme, idx));
  add(keys.light, SKY_W, SKY_H, (ctx) => drawLightOverlay(ctx, theme, idx));

  return keys;
}

export const THEME_ART_SIZE = {
  skyW: SKY_W,
  skyH: SKY_H,
  farW: FAR_W,
  farH: FAR_H,
  midW: MID_W,
  midH: MID_H,
  foreW: FORE_W,
  foreH: FORE_H,
} as const;
