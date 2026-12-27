import Phaser from 'phaser';

const W = 64;
const H = 96;

type Limb = [number, number];

interface Pose {
  lean: number;
  armB: Limb;
  armF: Limb;
  legB: Limb;
  legF: Limb;
}

const POSES: Record<string, Pose> = {
  'sf-idle': {
    lean: 0,
    armB: [-0.35, -0.55],
    armF: [0.3, 0.5],
    legB: [-0.05, -0.02],
    legF: [0.05, 0.02],
  },
  'sf-run1': {
    lean: 0.14,
    armB: [1.05, 0.7],
    armF: [-0.95, -0.6],
    legB: [-0.85, -0.5],
    legF: [1.35, 0.55],
  },
  'sf-run2': {
    lean: 0.2,
    armB: [-0.3, -0.9],
    armF: [0.35, 0.95],
    legB: [0.1, 0.4],
    legF: [-0.15, -0.05],
  },
  'sf-air': {
    lean: 0.1,
    armB: [2.5, 2.8],
    armF: [2.7, 2.95],
    legB: [-0.6, -1.5],
    legF: [1.0, 1.9],
  },
  'sf-dash': {
    lean: 0.5,
    armB: [-1.3, -1.1],
    armF: [-1.5, -1.3],
    legB: [-1.2, -0.9],
    legF: [-0.8, -0.5],
  },
  // Enemy-only casting poses (hovering casters never touch the ground).
  'sf-cast': {
    lean: 0.04,
    armB: [-0.45, -0.7],
    armF: [0.6, 0.9],
    legB: [-0.08, -0.05],
    legF: [0.1, 0.06],
  },
  'sf-ritual': {
    lean: 0.03,
    armB: [-0.7, -0.9],
    armF: [0.6, 0.8],
    legB: [-0.08, -0.05],
    legF: [0.1, 0.06],
  },
};

interface DrawStyle {
  horns?: boolean;
  shield?: boolean;
  blade?: boolean;
  hood?: boolean;
  crown?: boolean;
  /** Heavy war-maul + armored harness. */
  maul?: boolean;
  /** Orb-topped mage staff held in the front hand. */
  staff?: boolean;
  /** Wide-brimmed pointed warlock hat. */
  hat?: boolean;
  /** Floating arcane tome beside the caster. */
  tome?: boolean;
  /** Mini-boss greatsword. */
  greatsword?: boolean;
  /** Spiked power mace held in the front hand. */
  baton?: boolean;
  /** Spiked iron helm with a crest fin. */
  helm?: boolean;
  /** Flowing war-cape behind the mini-boss. */
  cape?: boolean;
  /** Armored shoulder plates. */
  pauldrons?: boolean;
  /** Studded knuckle gauntlets on both fists. */
  gauntlets?: boolean;
  /** Crimson tied headband with fluttering tails. */
  bandana?: boolean;
  /** Speed scarf + cyber visor band. */
  scarf?: boolean;
  near?: string;
  far?: string;
  visor?: string;
  accent?: string;
  /** Plate-armor base colour. */
  armor?: string;
  /** Metallic trim / horn tint. */
  trim?: string;
  /** Back cloth fill (summoner robe / caster mantle). */
  robe?: string;
  /** Darker cloth for hoods and hats. */
  robeDark?: string;
}

interface Pt {
  x: number;
  y: number;
}

const clampX = (v: number): number => Math.max(4, Math.min(60, v));
const clampY = (v: number): number => Math.max(4, Math.min(92, v));

function limbEnd(x: number, y: number, arm: Limb, l1: number, l2: number): Pt {
  const kx = x + Math.sin(arm[0]) * l1;
  const ky = y + Math.cos(arm[0]) * l1;
  return { x: kx + Math.sin(arm[1]) * l2, y: ky + Math.cos(arm[1]) * l2 };
}

function limb(
  ctx: CanvasRenderingContext2D,
  x: number,
  y: number,
  a1: number,
  l1: number,
  a2: number,
  l2: number,
): void {
  const kx = x + Math.sin(a1) * l1;
  const ky = y + Math.cos(a1) * l1;
  const fx = kx + Math.sin(a2) * l2;
  const fy = ky + Math.cos(a2) * l2;
  ctx.beginPath();
  ctx.moveTo(x, y);
  ctx.lineTo(kx, ky);
  ctx.lineTo(fx, fy);
  ctx.stroke();
}

function drawStickman(
  ctx: CanvasRenderingContext2D,
  pose: Pose,
  style: DrawStyle = {},
): void {
  const NEAR = style.near ?? '#eaf7ff';
  const FAR = style.far ?? '#8fc3e8';
  const VISOR = style.visor ?? '#39e6ff';
  const ACCENT = style.accent ?? '#7df9ff';
  const ARMOR = style.armor ?? '#3b4364';
  const TRIM = style.trim ?? '#9fb0e8';
  const {
    horns = false,
    shield = false,
    blade = false,
    hood = false,
    crown = false,
    maul = false,
    staff = false,
    hat = false,
    tome = false,
    greatsword = false,
    baton = false,
    helm = false,
    cape = false,
    pauldrons = false,
    gauntlets = false,
    bandana = false,
    scarf = false,
  } = style;
  const hipX = 32;
  const hipY = 50;
  const shX = 32 + pose.lean * 16;
  const shY = 28;
  const headX = shX + Math.sin(pose.lean * 2) * 4;
  const headY = 13;
  const handB = limbEnd(shX - 3, shY + 2, pose.armB, 16, 16);
  const handF = limbEnd(shX + 3, shY + 3, pose.armF, 16, 16);

  ctx.lineCap = 'round';
  ctx.lineJoin = 'round';

  /* ---------- Back layers: capes, robes, floating tomes ---------- */

  if (cape) {
    // Tattered royal war-cape streaming behind the mini-boss.
    ctx.fillStyle = 'rgba(122, 18, 38, 0.95)';
    ctx.strokeStyle = TRIM;
    ctx.lineWidth = 1.8;
    ctx.beginPath();
    ctx.moveTo(shX - 9, 22);
    ctx.quadraticCurveTo(shX - 25, 40, shX - 24, 78);
    ctx.lineTo(shX - 17, 69);
    ctx.lineTo(shX - 12, 84);
    ctx.lineTo(shX - 5, 67);
    ctx.lineTo(shX + 1, 76);
    ctx.lineTo(shX + 8, 42);
    ctx.lineTo(shX + 10, 24);
    ctx.closePath();
    ctx.fill();
    ctx.stroke();
    ctx.strokeStyle = 'rgba(255, 126, 104, 0.4)';
    ctx.lineWidth = 2.2;
    ctx.beginPath();
    ctx.moveTo(shX - 10, 30);
    ctx.quadraticCurveTo(shX - 18, 48, shX - 17, 68);
    ctx.stroke();
  }

  if (hood) {
    // Flowing arcane robe behind the limbs.
    ctx.fillStyle = style.robe ?? 'rgba(96, 46, 170, 0.9)';
    ctx.strokeStyle = ACCENT;
    ctx.lineWidth = 2;
    ctx.beginPath();
    ctx.moveTo(32, 24);
    ctx.lineTo(50, 42);
    ctx.lineTo(48, 84);
    ctx.lineTo(38, 72);
    ctx.lineTo(32, 88);
    ctx.lineTo(26, 72);
    ctx.lineTo(16, 84);
    ctx.lineTo(14, 42);
    ctx.closePath();
    ctx.fill();
    ctx.stroke();
  }

  if (hat) {
    // Star-lined warlock mantle.
    ctx.fillStyle = style.robe ?? 'rgba(42, 28, 84, 0.92)';
    ctx.strokeStyle = ACCENT;
    ctx.lineWidth = 1.6;
    ctx.beginPath();
    ctx.moveTo(shX - 8, 24);
    ctx.quadraticCurveTo(shX - 20, 44, shX - 17, 70);
    ctx.lineTo(shX - 9, 60);
    ctx.lineTo(shX - 4, 74);
    ctx.lineTo(shX + 4, 58);
    ctx.lineTo(shX + 9, 46);
    ctx.lineTo(shX + 9, 25);
    ctx.closePath();
    ctx.fill();
    ctx.stroke();
    ctx.fillStyle = ACCENT;
    for (const [dx, dy] of [
      [-12, 38],
      [-13, 52],
      [-8, 63],
      [2, 55],
    ]) {
      ctx.beginPath();
      ctx.arc(shX + dx, dy, 1.2, 0, Math.PI * 2);
      ctx.fill();
    }
  }

  if (tome) {
    // Floating open spellbook radiating violet light.
    const tx = Math.max(11, Math.min(24, shX - 20));
    const ty = 44 + pose.lean * 6;
    ctx.fillStyle = 'rgba(255, 140, 255, 0.18)';
    ctx.beginPath();
    ctx.arc(tx, ty, 14, 0, Math.PI * 2);
    ctx.fill();
    ctx.fillStyle = '#3a1f7a';
    ctx.strokeStyle = '#ff8cff';
    ctx.lineWidth = 1.6;
    ctx.beginPath();
    ctx.moveTo(tx - 10, ty - 5);
    ctx.lineTo(tx, ty - 1);
    ctx.lineTo(tx + 10, ty - 5);
    ctx.lineTo(tx + 10, ty + 7);
    ctx.lineTo(tx, ty + 11);
    ctx.lineTo(tx - 10, ty + 7);
    ctx.closePath();
    ctx.fill();
    ctx.stroke();
    ctx.fillStyle = '#ffe9ff';
    ctx.beginPath();
    ctx.moveTo(tx - 8, ty - 4);
    ctx.quadraticCurveTo(tx - 4, ty - 3, tx, ty);
    ctx.lineTo(tx, ty + 8);
    ctx.quadraticCurveTo(tx - 4, ty + 5, tx - 8, ty + 5);
    ctx.closePath();
    ctx.fill();
    ctx.beginPath();
    ctx.moveTo(tx + 8, ty - 4);
    ctx.quadraticCurveTo(tx + 4, ty - 3, tx, ty);
    ctx.lineTo(tx, ty + 8);
    ctx.quadraticCurveTo(tx + 4, ty + 5, tx + 8, ty + 5);
    ctx.closePath();
    ctx.fill();
    ctx.strokeStyle = '#ff8cff';
    ctx.lineWidth = 1;
    ctx.beginPath();
    ctx.moveTo(tx - 6, ty - 1);
    ctx.lineTo(tx - 2, ty + 1);
    ctx.stroke();
    ctx.beginPath();
    ctx.moveTo(tx + 6, ty - 1);
    ctx.lineTo(tx + 2, ty + 1);
    ctx.stroke();
    ctx.fillStyle = '#ffd6ff';
    ctx.beginPath();
    ctx.arc(tx + 3, ty - 12, 1.8, 0, Math.PI * 2);
    ctx.fill();
  }

  if (maul) {
    // Heavy war-maul gripped by the back hand, head rising above the shoulder.
    const mx = Math.max(15, Math.min(49, handB.x - 3));
    const my = Math.max(14, handB.y - 40);
    ctx.strokeStyle = '#2c3352';
    ctx.lineWidth = 4.6;
    ctx.beginPath();
    ctx.moveTo(handB.x, handB.y + 6);
    ctx.lineTo(mx, my + 6);
    ctx.stroke();
    ctx.strokeStyle = '#9fb0e8';
    ctx.lineWidth = 1.3;
    ctx.beginPath();
    ctx.moveTo(handB.x, handB.y + 6);
    ctx.lineTo(mx, my + 6);
    ctx.stroke();
    ctx.save();
    ctx.translate(mx, my);
    ctx.rotate(-0.14);
    ctx.fillStyle = '#4a5478';
    ctx.strokeStyle = '#c4d0ff';
    ctx.lineWidth = 2;
    rrect(ctx, -11, -7, 22, 14, 3);
    ctx.fill();
    ctx.stroke();
    ctx.fillStyle = '#e6ecff';
    ctx.fillRect(-11, -7, 4.5, 14);
    ctx.fillRect(6.5, -7, 4.5, 14);
    ctx.fillStyle = '#ff7d6b';
    ctx.fillRect(-4, -2.2, 8, 4.4);
    ctx.fillStyle = '#ffd9a0';
    ctx.fillRect(-4, -0.8, 8, 1.6);
    ctx.restore();
  }

  /* ---------- Limbs ---------- */

  ctx.strokeStyle = FAR;
  ctx.lineWidth = 4;
  limb(ctx, shX - 3, shY + 2, pose.armB[0], 16, pose.armB[1], 16);
  limb(ctx, hipX - 3, hipY, pose.legB[0], 19, pose.legB[1], 19);

  ctx.strokeStyle = NEAR;
  ctx.lineWidth = 5;
  ctx.beginPath();
  ctx.moveTo(hipX, hipY);
  ctx.lineTo(shX, shY);
  ctx.stroke();
  ctx.beginPath();
  ctx.arc(hipX, hipY, 3.5, 0, Math.PI * 2);
  ctx.fillStyle = NEAR;
  ctx.fill();

  ctx.lineWidth = 4;
  limb(ctx, shX + 3, shY + 3, pose.armF[0], 16, pose.armF[1], 16);
  limb(ctx, hipX + 3, hipY + 1, pose.legF[0], 19, pose.legF[1], 19);

  /* ---------- Torso harness / armor ---------- */

  if (maul) {
    // Cross-body harness + riveted belt for the brute.
    ctx.strokeStyle = '#2c3352';
    ctx.lineWidth = 5;
    ctx.beginPath();
    ctx.moveTo(shX - 4, 29);
    ctx.lineTo(hipX + 5, 48);
    ctx.stroke();
    ctx.strokeStyle = '#ff7d6b';
    ctx.lineWidth = 1.6;
    ctx.beginPath();
    ctx.moveTo(shX - 4, 29);
    ctx.lineTo(hipX + 5, 48);
    ctx.stroke();
    ctx.fillStyle = '#ffd34d';
    ctx.beginPath();
    ctx.arc(hipX + 2, 43, 1.8, 0, Math.PI * 2);
    ctx.fill();
  }

  if (cape) {
    // Glowing ember heart-core on the mini-boss chest.
    const cx = 32 + (shX - 32) * 0.5;
    const cy = 38;
    const gl = ctx.createRadialGradient(cx, cy, 1, cx, cy, 11);
    gl.addColorStop(0, 'rgba(255, 200, 90, 0.8)');
    gl.addColorStop(1, 'rgba(255, 140, 40, 0)');
    ctx.fillStyle = gl;
    ctx.beginPath();
    ctx.arc(cx, cy, 11, 0, Math.PI * 2);
    ctx.fill();
    ctx.fillStyle = '#ffd34d';
    ctx.strokeStyle = '#8a3a10';
    ctx.lineWidth = 1.5;
    ctx.beginPath();
    ctx.moveTo(cx, cy - 5.5);
    ctx.lineTo(cx + 5, cy);
    ctx.lineTo(cx, cy + 5.5);
    ctx.lineTo(cx - 5, cy);
    ctx.closePath();
    ctx.fill();
    ctx.stroke();
    ctx.fillStyle = '#fff6d6';
    ctx.beginPath();
    ctx.arc(cx, cy, 1.7, 0, Math.PI * 2);
    ctx.fill();
  }

  /* ---------- Shoulder armor / accents ---------- */

  if (bandana) {
    // Studded single shoulder pad for the brawler.
    ctx.fillStyle = '#4a2c22';
    ctx.strokeStyle = '#ffb347';
    ctx.lineWidth = 1.6;
    ctx.beginPath();
    ctx.moveTo(shX - 14, 25);
    ctx.quadraticCurveTo(shX - 8, 20, shX - 2, 25);
    ctx.lineTo(shX - 3, 32);
    ctx.quadraticCurveTo(shX - 8, 34, shX - 13, 31);
    ctx.closePath();
    ctx.fill();
    ctx.stroke();
    ctx.fillStyle = '#ffd34d';
    ctx.beginPath();
    ctx.arc(shX - 8, 27, 1.7, 0, Math.PI * 2);
    ctx.fill();
  }

  if (scarf) {
    // Streaming speed-scarf for the dash striker.
    ctx.fillStyle = 'rgba(45, 212, 255, 0.82)';
    ctx.strokeStyle = '#d9fbff';
    ctx.lineWidth = 1.2;
    ctx.beginPath();
    ctx.moveTo(shX - 4, 24);
    ctx.quadraticCurveTo(shX - 14, 22, shX - 23, 30);
    ctx.lineTo(shX - 15, 32);
    ctx.quadraticCurveTo(shX - 10, 28, shX - 5, 30);
    ctx.closePath();
    ctx.fill();
    ctx.stroke();
    ctx.fillStyle = 'rgba(45, 212, 255, 0.6)';
    ctx.beginPath();
    ctx.moveTo(shX - 6, 27);
    ctx.quadraticCurveTo(shX - 16, 32, shX - 25, 40);
    ctx.lineTo(shX - 16, 38);
    ctx.quadraticCurveTo(shX - 11, 33, shX - 5, 31);
    ctx.closePath();
    ctx.fill();
  }

  if (pauldrons) {
    // Layered spiked pauldrons.
    ctx.fillStyle = ARMOR;
    ctx.strokeStyle = TRIM;
    ctx.lineWidth = 1.8;
    ctx.beginPath();
    ctx.moveTo(shX - 17, 24);
    ctx.quadraticCurveTo(shX - 10, 16, shX - 1, 22);
    ctx.lineTo(shX - 2, 31);
    ctx.quadraticCurveTo(shX - 10, 34, shX - 17, 31);
    ctx.closePath();
    ctx.fill();
    ctx.stroke();
    ctx.fillStyle = TRIM;
    ctx.beginPath();
    ctx.moveTo(shX - 14, 21);
    ctx.lineTo(shX - 19, 13);
    ctx.lineTo(shX - 9, 18);
    ctx.closePath();
    ctx.fill();
    ctx.beginPath();
    ctx.moveTo(shX - 8, 18);
    ctx.lineTo(shX - 10, 10);
    ctx.lineTo(shX - 3, 18);
    ctx.closePath();
    ctx.fill();
    ctx.fillStyle = ARMOR;
    ctx.strokeStyle = TRIM;
    ctx.beginPath();
    ctx.moveTo(shX + 1, 22);
    ctx.quadraticCurveTo(shX + 9, 17, shX + 15, 25);
    ctx.quadraticCurveTo(shX + 13, 33, shX + 3, 32);
    ctx.closePath();
    ctx.fill();
    ctx.stroke();
    ctx.fillStyle = ACCENT;
    ctx.beginPath();
    ctx.arc(shX - 8, 27, 2, 0, Math.PI * 2);
    ctx.fill();
    ctx.beginPath();
    ctx.arc(shX + 8, 27, 2, 0, Math.PI * 2);
    ctx.fill();
  }

  /* ---------- Weapons & hand gear ---------- */

  if (gauntlets) {
    // Iron knuckle gauntlets with bright spikes on both fists.
    for (const [h, dir] of [
      [handB, -1],
      [handF, 1],
    ] as [Pt, number][]) {
      ctx.fillStyle = '#3a3142';
      ctx.strokeStyle = '#ffb347';
      ctx.lineWidth = 1.6;
      ctx.beginPath();
      ctx.arc(h.x, h.y, 5.4, 0, Math.PI * 2);
      ctx.fill();
      ctx.stroke();
      ctx.fillStyle = '#ffd34d';
      ctx.beginPath();
      ctx.arc(h.x, h.y, 1.7, 0, Math.PI * 2);
      ctx.fill();
      ctx.fillStyle = '#d7deff';
      for (const a of [-0.55, 0.15]) {
        const bx = h.x + Math.cos(a) * 4.2 * dir;
        const by = h.y + Math.sin(a) * 4.2;
        const tx = clampX(bx + dir * 4.2);
        ctx.beginPath();
        ctx.moveTo(bx, by - 1.7);
        ctx.lineTo(tx, by - 3.4);
        ctx.lineTo(bx, by + 1.7);
        ctx.closePath();
        ctx.fill();
      }
    }
  }

  if (baton) {
    // Ember power-mace held forward.
    const h = handF;
    const tx = Math.max(8, Math.min(55, h.x + 9));
    const ty = Math.max(8, h.y - 20);
    ctx.strokeStyle = 'rgba(255, 179, 71, 0.34)';
    ctx.lineWidth = 10;
    ctx.beginPath();
    ctx.moveTo(h.x, h.y);
    ctx.lineTo(tx, ty);
    ctx.stroke();
    ctx.strokeStyle = '#5a3b2a';
    ctx.lineWidth = 3.2;
    ctx.beginPath();
    ctx.moveTo(h.x, h.y);
    ctx.lineTo(tx, ty);
    ctx.stroke();
    ctx.strokeStyle = '#ffb347';
    ctx.lineWidth = 1.2;
    ctx.beginPath();
    ctx.moveTo(h.x, h.y);
    ctx.lineTo(tx, ty);
    ctx.stroke();
    // Molten mace spikes.
    ctx.fillStyle = '#ffb347';
    for (const a of [-2.1, -0.8, 0.5]) {
      const c = Math.cos(a);
      const s = Math.sin(a);
      const p1x = tx + c * 4.4 - s * 2.2;
      const p1y = ty + s * 4.4 + c * 2.2;
      const p2x = tx + c * 4.4 + s * 2.2;
      const p2y = ty + s * 4.4 - c * 2.2;
      ctx.beginPath();
      ctx.moveTo(p1x, p1y);
      ctx.lineTo(clampX(tx + c * 9.5), clampY(ty + s * 9.5));
      ctx.lineTo(p2x, p2y);
      ctx.closePath();
      ctx.fill();
    }
    ctx.fillStyle = '#ffd34d';
    ctx.strokeStyle = '#a44a12';
    ctx.lineWidth = 1.6;
    ctx.beginPath();
    ctx.arc(tx, ty, 5, 0, Math.PI * 2);
    ctx.fill();
    ctx.stroke();
    ctx.fillStyle = '#fff6d6';
    ctx.beginPath();
    ctx.arc(tx - 1.3, ty - 1.5, 1.8, 0, Math.PI * 2);
    ctx.fill();
  }

  if (shield) {
    // Tower shield with steel frame, specular stripe and crimson emblem.
    const sx = shX + 5;
    const sy = shY + 1;
    const sw = 16;
    const sh = 41;
    ctx.fillStyle = 'rgba(106, 159, 255, 0.26)';
    rrect(ctx, sx - 2.5, sy - 2.5, sw + 5, sh + 5, 7);
    ctx.fill();
    const grd = ctx.createLinearGradient(sx, sy, sx + sw, sy + sh);
    grd.addColorStop(0, '#5a74c9');
    grd.addColorStop(0.5, '#31427f');
    grd.addColorStop(1, '#1e2a55');
    ctx.fillStyle = grd;
    ctx.beginPath();
    ctx.moveTo(sx + 3, sy);
    ctx.lineTo(sx + sw - 3, sy);
    ctx.quadraticCurveTo(sx + sw, sy, sx + sw, sy + 5);
    ctx.lineTo(sx + sw, sy + sh - 13);
    ctx.quadraticCurveTo(sx + sw - 2, sy + sh - 4, sx + sw / 2, sy + sh);
    ctx.quadraticCurveTo(sx + 2, sy + sh - 4, sx, sy + sh - 13);
    ctx.lineTo(sx, sy + 5);
    ctx.quadraticCurveTo(sx, sy, sx + 3, sy);
    ctx.closePath();
    ctx.fill();
    ctx.strokeStyle = '#c8d4ff';
    ctx.lineWidth = 2.6;
    ctx.stroke();
    ctx.strokeStyle = 'rgba(10, 18, 46, 0.55)';
    ctx.lineWidth = 1.2;
    ctx.stroke();
    ctx.fillStyle = 'rgba(255, 255, 255, 0.28)';
    rrect(ctx, sx + 3.4, sy + 4, 2.6, sh - 19, 1.3);
    ctx.fill();
    const ex = sx + sw / 2;
    const ey = sy + sh * 0.44;
    ctx.fillStyle = 'rgba(12, 20, 50, 0.85)';
    ctx.beginPath();
    ctx.arc(ex, ey, 6.2, 0, Math.PI * 2);
    ctx.fill();
    ctx.strokeStyle = '#ff7d6b';
    ctx.lineWidth = 1.6;
    ctx.stroke();
    ctx.fillStyle = '#ff7d6b';
    ctx.beginPath();
    ctx.moveTo(ex, ey - 4);
    ctx.lineTo(ex + 3.4, ey);
    ctx.lineTo(ex, ey + 4);
    ctx.lineTo(ex - 3.4, ey);
    ctx.closePath();
    ctx.fill();
    ctx.fillStyle = '#e6ecff';
    for (const [rx, ry] of [
      [sx + 3.6, sy + 5],
      [sx + sw - 3.6, sy + 5],
      [sx + sw / 2, sy + sh - 6.5],
      [sx + 3.6, sy + sh - 17],
      [sx + sw - 3.6, sy + sh - 17],
    ]) {
      ctx.beginPath();
      ctx.arc(rx, ry, 1.2, 0, Math.PI * 2);
      ctx.fill();
    }
  }

  if (blade) {
    // Dash striker: forward energy blade with hilt, guard and white-hot core.
    const h = handF;
    const tx = Math.max(8, Math.min(57, h.x + 13));
    const ty = Math.max(6, h.y - 25);
    const dx = tx - h.x;
    const dy = ty - h.y;
    const len = Math.hypot(dx, dy) || 1;
    const ux = dx / len;
    const uy = dy / len;
    const nx = -uy;
    const ny = ux;
    ctx.strokeStyle = 'rgba(89, 240, 255, 0.3)';
    ctx.lineWidth = 12;
    ctx.beginPath();
    ctx.moveTo(h.x + ux * 4, h.y + uy * 4);
    ctx.lineTo(tx, ty);
    ctx.stroke();
    ctx.strokeStyle = '#173a5a';
    ctx.lineWidth = 5;
    ctx.beginPath();
    ctx.moveTo(clampX(h.x - ux * 6), clampY(h.y - uy * 6));
    ctx.lineTo(h.x + ux * 3, h.y + uy * 3);
    ctx.stroke();
    ctx.strokeStyle = '#59f0ff';
    ctx.lineWidth = 3;
    ctx.beginPath();
    ctx.moveTo(h.x + ux * 3 - nx * 6, h.y + uy * 3 - ny * 6);
    ctx.lineTo(h.x + ux * 3 + nx * 6, h.y + uy * 3 + ny * 6);
    ctx.stroke();
    ctx.fillStyle = 'rgba(125, 249, 255, 0.92)';
    ctx.strokeStyle = '#d9fdff';
    ctx.lineWidth = 1.4;
    ctx.beginPath();
    ctx.moveTo(h.x + ux * 4 + nx * 3.4, h.y + uy * 4 + ny * 3.4);
    ctx.lineTo(tx - ux * 2 + nx * 2.2, ty - uy * 2 + ny * 2.2);
    ctx.lineTo(clampX(tx + ux * 4.5), clampY(ty + uy * 4.5));
    ctx.lineTo(tx - ux * 2 - nx * 2.2, ty - uy * 2 - ny * 2.2);
    ctx.lineTo(h.x + ux * 4 - nx * 3.4, h.y + uy * 4 - ny * 3.4);
    ctx.closePath();
    ctx.fill();
    ctx.stroke();
    ctx.strokeStyle = '#ffffff';
    ctx.lineWidth = 1.6;
    ctx.beginPath();
    ctx.moveTo(h.x + ux * 6, h.y + uy * 6);
    ctx.lineTo(tx, ty);
    ctx.stroke();
  }

  if (greatsword) {
    // Mini-boss colossal ember greatsword.
    const h = handF;
    const tx = Math.max(14, Math.min(56, h.x + 15));
    const ty = Math.max(7, h.y - 34);
    const dx = tx - h.x;
    const dy = ty - h.y;
    const len = Math.hypot(dx, dy) || 1;
    const ux = dx / len;
    const uy = dy / len;
    const nx = -uy;
    const ny = ux;
    const px = clampX(h.x - ux * 12);
    const py = clampY(h.y - uy * 12);
    ctx.strokeStyle = '#3a2030';
    ctx.lineWidth = 5.5;
    ctx.beginPath();
    ctx.moveTo(px, py);
    ctx.lineTo(h.x + ux * 2, h.y + uy * 2);
    ctx.stroke();
    ctx.fillStyle = '#ffd34d';
    ctx.strokeStyle = '#8a3a10';
    ctx.lineWidth = 1.3;
    ctx.beginPath();
    ctx.arc(px, py, 3, 0, Math.PI * 2);
    ctx.fill();
    ctx.stroke();
    ctx.strokeStyle = 'rgba(255, 154, 60, 0.34)';
    ctx.lineWidth = 15;
    ctx.beginPath();
    ctx.moveTo(h.x + ux * 5, h.y + uy * 5);
    ctx.lineTo(tx, ty);
    ctx.stroke();
    ctx.strokeStyle = '#ffd34d';
    ctx.lineWidth = 4.5;
    ctx.beginPath();
    ctx.moveTo(h.x + ux * 4 - nx * 9, h.y + uy * 4 - ny * 9);
    ctx.lineTo(h.x + ux * 4 + nx * 9, h.y + uy * 4 + ny * 9);
    ctx.stroke();
    const grd = ctx.createLinearGradient(h.x, h.y, tx, ty);
    grd.addColorStop(0, '#ffb24d');
    grd.addColorStop(0.55, '#ffe6a8');
    grd.addColorStop(1, '#fff9e8');
    ctx.fillStyle = grd;
    ctx.strokeStyle = '#ff9a3c';
    ctx.lineWidth = 2;
    ctx.beginPath();
    ctx.moveTo(h.x + ux * 5 + nx * 5.5, h.y + uy * 5 + ny * 5.5);
    ctx.lineTo(tx - ux * 6 + nx * 5.5, ty - uy * 6 + ny * 5.5);
    ctx.lineTo(clampX(tx + ux * 6), clampY(ty + uy * 6));
    ctx.lineTo(tx - ux * 6 - nx * 5.5, ty - uy * 6 - ny * 5.5);
    ctx.lineTo(h.x + ux * 5 - nx * 5.5, h.y + uy * 5 - ny * 5.5);
    ctx.closePath();
    ctx.fill();
    ctx.stroke();
    ctx.strokeStyle = '#fffdf5';
    ctx.lineWidth = 2;
    ctx.beginPath();
    ctx.moveTo(h.x + ux * 9, h.y + uy * 9);
    ctx.lineTo(tx - ux * 2, ty - uy * 2);
    ctx.stroke();
    ctx.fillStyle = '#ff5c3a';
    for (const sgn of [-1, 1]) {
      ctx.beginPath();
      ctx.arc(h.x + ux * 4 + nx * 8 * sgn, h.y + uy * 4 + ny * 8 * sgn, 2, 0, Math.PI * 2);
      ctx.fill();
    }
  }

  /* ---------- Head ---------- */

  ctx.beginPath();
  ctx.arc(headX, headY, 9, 0, Math.PI * 2);
  ctx.fillStyle = NEAR;
  ctx.fill();

  if (hood) {
    // Conjuring motes hovering over both raised hands.
    for (const h of [handB, handF]) {
      const gx = Math.max(9, Math.min(55, h.x));
      const gy = Math.max(5, Math.min(90, h.y));
      const gl = ctx.createRadialGradient(gx, gy, 0.5, gx, gy, 8);
      gl.addColorStop(0, 'rgba(255, 214, 255, 0.95)');
      gl.addColorStop(0.4, 'rgba(255, 140, 255, 0.55)');
      gl.addColorStop(1, 'rgba(255, 140, 255, 0)');
      ctx.fillStyle = gl;
      ctx.beginPath();
      ctx.arc(gx, gy, 8, 0, Math.PI * 2);
      ctx.fill();
      ctx.fillStyle = '#fff0ff';
      ctx.beginPath();
      ctx.arc(gx, gy, 2.2, 0, Math.PI * 2);
      ctx.fill();
    }
    // Deep hood with glowing eyes, gold curled horns and an orbiting summon ring.
    ctx.fillStyle = style.robeDark ?? 'rgba(58, 24, 120, 0.95)';
    ctx.strokeStyle = ACCENT;
    ctx.lineWidth = 2;
    ctx.beginPath();
    ctx.arc(headX, headY - 1, 12.5, Math.PI * 0.9, Math.PI * 2.1);
    ctx.quadraticCurveTo(headX + 13, headY + 12, headX, headY + 15);
    ctx.quadraticCurveTo(headX - 13, headY + 12, headX - 12.5, headY + 1);
    ctx.closePath();
    ctx.fill();
    ctx.stroke();
    ctx.strokeStyle = 'rgba(0, 0, 0, 0.35)';
    ctx.lineWidth = 1.2;
    ctx.beginPath();
    ctx.arc(headX, headY + 1, 7.5, 0.1 * Math.PI, 0.9 * Math.PI);
    ctx.stroke();
    ctx.strokeStyle = TRIM;
    ctx.lineWidth = 3;
    ctx.beginPath();
    ctx.arc(headX - 12, headY - 2, 5.5, Math.PI * 1.05, Math.PI * 1.85);
    ctx.stroke();
    ctx.beginPath();
    ctx.arc(headX + 12, headY - 2, 5.5, Math.PI * 1.15, Math.PI * 1.95);
    ctx.stroke();
    ctx.strokeStyle = 'rgba(255, 140, 255, 0.8)';
    ctx.lineWidth = 2;
    ctx.beginPath();
    ctx.ellipse(32, 56 + Math.sin(pose.lean * 2) * 2, 22, 7, -0.16, 0, Math.PI * 2);
    ctx.stroke();
    ctx.fillStyle = '#ffd6ff';
    ctx.beginPath();
    ctx.arc(10, 54, 2.4, 0, Math.PI * 2);
    ctx.fill();
    ctx.beginPath();
    ctx.arc(55, 52, 1.8, 0, Math.PI * 2);
    ctx.fill();
  }

  if (helm) {
    // Spiked iron helm with crimson crest fin.
    ctx.fillStyle = ARMOR;
    ctx.strokeStyle = TRIM;
    ctx.lineWidth = 1.8;
    ctx.beginPath();
    ctx.arc(headX, headY + 1, 10, Math.PI * 0.98, Math.PI * 2.02);
    ctx.lineTo(headX + 9.5, headY + 5);
    ctx.lineTo(headX + 4.5, headY + 2);
    ctx.lineTo(headX - 4.5, headY + 2);
    ctx.lineTo(headX - 9.5, headY + 5);
    ctx.closePath();
    ctx.fill();
    ctx.stroke();
    ctx.fillStyle = ACCENT;
    ctx.strokeStyle = 'rgba(70, 14, 14, 0.8)';
    ctx.lineWidth = 1.2;
    ctx.beginPath();
    ctx.moveTo(headX - 9, headY - 3);
    ctx.quadraticCurveTo(headX - 12, headY - 10, headX - 1, headY - 11);
    ctx.quadraticCurveTo(headX - 1, headY - 8, headX + 3, headY - 8);
    ctx.quadraticCurveTo(headX - 3, headY - 6, headX - 2, headY - 4);
    ctx.closePath();
    ctx.fill();
    ctx.stroke();
  }

  if (hat) {
    // Wide-brimmed pointed warlock hat.
    ctx.fillStyle = style.robeDark ?? '#241a44';
    ctx.strokeStyle = ACCENT;
    ctx.lineWidth = 1.6;
    ctx.beginPath();
    ctx.ellipse(headX, headY - 4, 17, 4.6, -0.06, 0, Math.PI * 2);
    ctx.fill();
    ctx.stroke();
    ctx.fillStyle = style.robeDark ?? '#2e1f5c';
    ctx.beginPath();
    ctx.moveTo(headX - 9, headY - 5);
    ctx.quadraticCurveTo(headX - 6, headY - 10, headX + 3, headY - 10);
    ctx.lineTo(headX + 9, headY - 11);
    ctx.quadraticCurveTo(headX + 5, headY - 8, headX + 9, headY - 5);
    ctx.quadraticCurveTo(headX, headY - 2, headX - 9, headY - 5);
    ctx.closePath();
    ctx.fill();
    ctx.stroke();
    ctx.strokeStyle = '#7df9ff';
    ctx.lineWidth = 2.2;
    ctx.beginPath();
    ctx.moveTo(headX - 8, headY - 6);
    ctx.quadraticCurveTo(headX, headY - 3.5, headX + 8, headY - 6);
    ctx.stroke();
    ctx.fillStyle = '#ffd34d';
    ctx.beginPath();
    ctx.arc(headX + 3, headY - 8.5, 1.6, 0, Math.PI * 2);
    ctx.fill();
  }

  if (crown) {
    // Gold war-crown nestled between the horns.
    ctx.fillStyle = '#ffd34d';
    ctx.strokeStyle = '#8a5a08';
    ctx.lineWidth = 1.5;
    ctx.beginPath();
    ctx.moveTo(headX - 9, headY - 4);
    ctx.lineTo(headX - 11, headY - 10.5);
    ctx.lineTo(headX - 5, headY - 7);
    ctx.lineTo(headX - 1, headY - 11.5);
    ctx.lineTo(headX + 3, headY - 7);
    ctx.lineTo(headX + 9, headY - 10.5);
    ctx.lineTo(headX + 8, headY - 4);
    ctx.closePath();
    ctx.fill();
    ctx.stroke();
    ctx.fillStyle = '#ff5c3a';
    ctx.beginPath();
    ctx.arc(headX - 1, headY - 6, 1.8, 0, Math.PI * 2);
    ctx.fill();
  }

  if (horns) {
    // Swept horns framing the crown.
    ctx.fillStyle = TRIM;
    ctx.strokeStyle = '#6b3a12';
    ctx.lineWidth = 1.3;
    ctx.beginPath();
    ctx.moveTo(headX - 6, headY - 4);
    ctx.quadraticCurveTo(headX - 13, headY - 6, headX - 14.5, headY - 11);
    ctx.quadraticCurveTo(headX - 9, headY - 8, headX - 3, headY - 7);
    ctx.closePath();
    ctx.fill();
    ctx.stroke();
    ctx.beginPath();
    ctx.moveTo(headX + 6, headY - 4);
    ctx.quadraticCurveTo(headX + 13, headY - 6, headX + 14.5, headY - 11);
    ctx.quadraticCurveTo(headX + 9, headY - 8, headX + 3, headY - 7);
    ctx.closePath();
    ctx.fill();
    ctx.stroke();
  }

  if (bandana) {
    // Crimson tied headband with fluttering tails.
    ctx.fillStyle = '#c72c41';
    ctx.strokeStyle = '#ff8f7a';
    ctx.lineWidth = 1.2;
    ctx.beginPath();
    ctx.moveTo(headX - 9, headY - 4);
    ctx.lineTo(headX + 9, headY - 4);
    ctx.lineTo(headX + 9, headY + 1);
    ctx.lineTo(headX - 9, headY + 1);
    ctx.closePath();
    ctx.fill();
    ctx.stroke();
    ctx.beginPath();
    ctx.moveTo(headX - 8, headY - 1);
    ctx.lineTo(headX - 17, headY - 5);
    ctx.lineTo(headX - 13, headY + 1);
    ctx.lineTo(headX - 19, headY + 6);
    ctx.lineTo(headX - 8, headY + 3);
    ctx.closePath();
    ctx.fill();
    ctx.stroke();
    ctx.fillStyle = '#ffd34d';
    for (const dx of [-5, 0, 5]) {
      ctx.beginPath();
      ctx.arc(headX + dx, headY - 1.5, 1, 0, Math.PI * 2);
      ctx.fill();
    }
  }

  if (scarf) {
    // Cyber visor band behind the glowing eye slit.
    ctx.fillStyle = '#123a58';
    rrect(ctx, headX - 9, headY - 5, 18, 8, 3);
    ctx.fill();
    ctx.strokeStyle = 'rgba(125, 249, 255, 0.7)';
    ctx.lineWidth = 1.2;
    ctx.stroke();
  }

  ctx.fillStyle = VISOR;
  ctx.fillRect(headX + 1, headY - 3, 8, 5);
  ctx.fillStyle = 'rgba(255, 255, 255, 0.85)';
  ctx.fillRect(headX + 2.4, headY - 2.5, 2.6, 2);

  if (staff) {
    // Orb-topped mage staff gripped in the front hand.
    const h = handF;
    const topX = Math.max(8, Math.min(55, h.x + 1.5));
    const topY = Math.max(10, h.y - 30);
    const botX = Math.max(6, Math.min(56, h.x - 3));
    const botY = Math.min(92, h.y + 20);
    ctx.strokeStyle = '#241a44';
    ctx.lineWidth = 4.4;
    ctx.beginPath();
    ctx.moveTo(botX, botY);
    ctx.lineTo(topX, topY);
    ctx.stroke();
    ctx.strokeStyle = '#9a7bff';
    ctx.lineWidth = 1.4;
    ctx.beginPath();
    ctx.moveTo(botX, botY);
    ctx.lineTo(topX, topY);
    ctx.stroke();
    ctx.strokeStyle = '#ffd34d';
    ctx.lineWidth = 1.4;
    ctx.beginPath();
    ctx.moveTo(h.x - 3, h.y - 2);
    ctx.lineTo(h.x + 3, h.y + 2);
    ctx.stroke();
    ctx.beginPath();
    ctx.moveTo(h.x - 2, h.y + 2);
    ctx.lineTo(h.x + 4, h.y + 6);
    ctx.stroke();
    ctx.fillStyle = NEAR;
    ctx.beginPath();
    ctx.arc(h.x + 0.5, h.y + 1, 2.6, 0, Math.PI * 2);
    ctx.fill();
    const orbX = topX;
    const orbY = topY - 4;
    const gl = ctx.createRadialGradient(orbX, orbY, 1, orbX, orbY, 11);
    gl.addColorStop(0, 'rgba(160, 250, 255, 0.85)');
    gl.addColorStop(0.45, 'rgba(125, 249, 255, 0.35)');
    gl.addColorStop(1, 'rgba(125, 249, 255, 0)');
    ctx.fillStyle = gl;
    ctx.beginPath();
    ctx.arc(orbX, orbY, 11, 0, Math.PI * 2);
    ctx.fill();
    ctx.strokeStyle = ACCENT;
    ctx.lineWidth = 2;
    ctx.beginPath();
    ctx.arc(orbX, orbY + 1, 6.5, 0.15 * Math.PI, 0.85 * Math.PI);
    ctx.stroke();
    ctx.fillStyle = '#38d6ff';
    ctx.strokeStyle = '#e6fdff';
    ctx.lineWidth = 1.3;
    ctx.beginPath();
    ctx.arc(orbX, orbY, 4.6, 0, Math.PI * 2);
    ctx.fill();
    ctx.stroke();
    ctx.fillStyle = '#ffffff';
    ctx.beginPath();
    ctx.arc(orbX - 1.4, orbY - 1.5, 1.5, 0, Math.PI * 2);
    ctx.fill();
    ctx.fillStyle = ACCENT;
    ctx.beginPath();
    ctx.arc(Math.min(60, botX + 7), Math.min(92, botY - 8), 1.8, 0, Math.PI * 2);
    ctx.fill();
  }
}

/** Small arcane construct: a floating diamond core with shard limbs. */
function drawConstruct(ctx: CanvasRenderingContext2D, pose: Pose): void {
  const cx = 32 + pose.lean * 8;
  const cy = 38 + Math.sin(pose.lean * 3) * 2;

  ctx.lineCap = 'round';
  ctx.lineJoin = 'round';

  // Shard legs.
  ctx.strokeStyle = '#c7b3ff';
  ctx.lineWidth = 4;
  ctx.beginPath();
  ctx.moveTo(cx - 6, cy + 14);
  ctx.lineTo(cx - 5 + Math.sin(pose.legB[0]) * 11, cy + 27 + pose.legB[1] * 3);
  ctx.stroke();
  ctx.beginPath();
  ctx.moveTo(cx + 6, cy + 14);
  ctx.lineTo(cx + 5 + Math.sin(pose.legF[0]) * 11, cy + 27 + pose.legF[1] * 3);
  ctx.stroke();

  // Floating shard fists.
  const fists: [number, Limb][] = [
    [-1, pose.armB],
    [1, pose.armF],
  ];
  for (const [side, arm] of fists) {
    const fx = cx + side * 18 + Math.sin(arm[0]) * 6;
    const fy = cy + 2 + Math.cos(arm[1]) * 8;
    ctx.fillStyle = '#efe6ff';
    ctx.strokeStyle = '#c7b3ff';
    ctx.lineWidth = 2;
    ctx.beginPath();
    ctx.moveTo(fx, fy - 7);
    ctx.lineTo(fx + 6, fy);
    ctx.lineTo(fx, fy + 7);
    ctx.lineTo(fx - 6, fy);
    ctx.closePath();
    ctx.fill();
    ctx.stroke();
  }

  // Orbit ring.
  ctx.strokeStyle = 'rgba(199, 179, 255, 0.55)';
  ctx.lineWidth = 1.5;
  ctx.beginPath();
  ctx.ellipse(cx, cy, 25, 8, 0.2, 0, Math.PI * 2);
  ctx.stroke();

  // Diamond core body.
  ctx.fillStyle = 'rgba(84, 44, 150, 0.92)';
  ctx.strokeStyle = '#e8dcff';
  ctx.lineWidth = 2.5;
  ctx.beginPath();
  ctx.moveTo(cx, cy - 21);
  ctx.lineTo(cx + 15, cy);
  ctx.lineTo(cx, cy + 21);
  ctx.lineTo(cx - 15, cy);
  ctx.closePath();
  ctx.fill();
  ctx.stroke();

  // Glowing rune eye.
  ctx.fillStyle = '#ff8cff';
  ctx.beginPath();
  ctx.moveTo(cx - 7, cy - 2);
  ctx.lineTo(cx + 7, cy - 2);
  ctx.lineTo(cx + 3, cy + 5);
  ctx.lineTo(cx - 3, cy + 5);
  ctx.closePath();
  ctx.fill();
  ctx.fillStyle = 'rgba(255, 255, 255, 0.9)';
  ctx.fillRect(cx - 4, cy, 8, 2);
}

function makeCanvas(w: number, h: number): [HTMLCanvasElement, CanvasRenderingContext2D | null] {
  const canvas = document.createElement('canvas');
  canvas.width = w;
  canvas.height = h;
  return [canvas, canvas.getContext('2d')];
}

function rrect(
  ctx: CanvasRenderingContext2D,
  x: number,
  y: number,
  w: number,
  h: number,
  r: number,
): void {
  const rr = Math.max(0, Math.min(r, w / 2, h / 2));
  ctx.beginPath();
  ctx.moveTo(x + rr, y);
  ctx.arcTo(x + w, y, x + w, y + h, rr);
  ctx.arcTo(x + w, y + h, x, y + h, rr);
  ctx.arcTo(x, y + h, x, y, rr);
  ctx.arcTo(x, y, x + w, y, rr);
  ctx.closePath();
}

export function createGameTextures(scene: Phaser.Scene): void {
  if (scene.textures.exists('sf-idle')) {
    createFxTextures(scene);
    createPowerTextures(scene);
    return;
  }
  for (const [key, pose] of Object.entries(POSES)) {
    const [canvas, ctx] = makeCanvas(W, H);
    if (ctx) drawStickman(ctx, pose);
    scene.textures.addCanvas(key, canvas);
  }

  const [dot, dctx] = makeCanvas(16, 16);
  if (dctx) {
    const grad = dctx.createRadialGradient(8, 8, 0, 8, 8, 8);
    grad.addColorStop(0, 'rgba(255,255,255,1)');
    grad.addColorStop(1, 'rgba(255,255,255,0)');
    dctx.fillStyle = grad;
    dctx.fillRect(0, 0, 16, 16);
  }
  scene.textures.addCanvas('dot', dot);

  const [coin, cctx] = makeCanvas(24, 24);
  if (cctx) {
    const grad = cctx.createRadialGradient(12, 12, 2, 12, 12, 11);
    grad.addColorStop(0, '#fff3b0');
    grad.addColorStop(0.55, '#ffd34d');
    grad.addColorStop(1, '#c98a12');
    cctx.fillStyle = grad;
    cctx.beginPath();
    cctx.arc(12, 12, 10, 0, Math.PI * 2);
    cctx.fill();
    cctx.strokeStyle = '#8a5a08';
    cctx.lineWidth = 2;
    cctx.stroke();
    cctx.fillStyle = '#8a5a08';
    cctx.font = 'bold 13px system-ui, sans-serif';
    cctx.textAlign = 'center';
    cctx.textBaseline = 'middle';
    cctx.fillText('C', 12, 13);
  }
  scene.textures.addCanvas('coin', coin);

  const [slash, sctx] = makeCanvas(96, 56);
  if (sctx) {
    sctx.lineCap = 'round';
    sctx.strokeStyle = 'rgba(94, 234, 255, 0.35)';
    sctx.lineWidth = 16;
    sctx.beginPath();
    sctx.arc(46, 30, 30, -1.15, 0.55);
    sctx.stroke();
    sctx.strokeStyle = 'rgba(230, 250, 255, 0.95)';
    sctx.lineWidth = 6;
    sctx.beginPath();
    sctx.arc(46, 30, 27, -1.0, 0.45);
    sctx.stroke();
    sctx.strokeStyle = 'rgba(255, 255, 255, 0.9)';
    sctx.lineWidth = 3;
    sctx.beginPath();
    sctx.arc(44, 28, 22, -0.85, 0.3);
    sctx.stroke();
  }
  scene.textures.addCanvas('slash', slash);

  const [lock, lctx] = makeCanvas(28, 28);
  if (lctx) {
    lctx.strokeStyle = '#ffd34d';
    lctx.lineWidth = 3;
    lctx.beginPath();
    lctx.moveTo(14, 4);
    lctx.lineTo(24, 16);
    lctx.lineTo(14, 24);
    lctx.lineTo(4, 16);
    lctx.closePath();
    lctx.stroke();
    lctx.fillStyle = 'rgba(255, 211, 77, 0.35)';
    lctx.fill();
  }
  scene.textures.addCanvas('lock', lock);

  const [orb, octx] = makeCanvas(32, 32);
  if (octx) {
    const grad = octx.createRadialGradient(16, 16, 2, 16, 16, 15);
    grad.addColorStop(0, '#eaffff');
    grad.addColorStop(0.4, '#54d8ff');
    grad.addColorStop(1, 'rgba(42, 120, 255, 0)');
    octx.fillStyle = grad;
    octx.beginPath();
    octx.arc(16, 16, 15, 0, Math.PI * 2);
    octx.fill();
    octx.strokeStyle = '#c8f4ff';
    octx.lineWidth = 2;
    octx.beginPath();
    octx.moveTo(16, 4);
    octx.lineTo(24, 16);
    octx.lineTo(16, 28);
    octx.lineTo(8, 16);
    octx.closePath();
    octx.stroke();
    octx.fillStyle = '#ffffff';
    octx.font = 'bold 13px system-ui, sans-serif';
    octx.textAlign = 'center';
    octx.textBaseline = 'middle';
    octx.fillText('T', 16, 17);
  }
  scene.textures.addCanvas('trial-orb', orb);

  const [hammer, hctx] = makeCanvas(40, 40);
  if (hctx) {
    hctx.translate(20, 20);
    hctx.strokeStyle = '#c9d6e8';
    hctx.lineWidth = 5;
    hctx.lineCap = 'round';
    hctx.beginPath();
    hctx.moveTo(0, 14);
    hctx.lineTo(0, -8);
    hctx.stroke();
    hctx.fillStyle = '#ffe14d';
    hctx.strokeStyle = '#8a6a12';
    hctx.lineWidth = 2;
    rrect(hctx, -12, -16, 24, 12, 4);
    hctx.fill();
    hctx.stroke();
    hctx.fillStyle = 'rgba(255,255,255,0.55)';
    hctx.fillRect(-9, -14, 18, 3);
  }
  scene.textures.addCanvas('hammer', hammer);

  const [bubble, bctx] = makeCanvas(120, 120);
  if (bctx) {
    const grad = bctx.createRadialGradient(60, 60, 30, 60, 60, 58);
    grad.addColorStop(0, 'rgba(61, 255, 158, 0.05)');
    grad.addColorStop(0.8, 'rgba(61, 255, 158, 0.16)');
    grad.addColorStop(1, 'rgba(61, 255, 158, 0.4)');
    bctx.fillStyle = grad;
    bctx.beginPath();
    bctx.arc(60, 60, 57, 0, Math.PI * 2);
    bctx.fill();
    bctx.strokeStyle = 'rgba(160, 255, 210, 0.85)';
    bctx.lineWidth = 3;
    bctx.beginPath();
    bctx.arc(60, 60, 55, 0, Math.PI * 2);
    bctx.stroke();
    bctx.strokeStyle = 'rgba(255,255,255,0.5)';
    bctx.lineWidth = 2;
    bctx.beginPath();
    bctx.arc(60, 60, 44, -0.6, 0.9);
    bctx.stroke();
  }
  scene.textures.addCanvas('shield-bubble', bubble);

  const [beam, bectx] = makeCanvas(64, 24);
  if (bectx) {
    const grad = bectx.createLinearGradient(0, 0, 64, 0);
    grad.addColorStop(0, 'rgba(255,255,255,0.95)');
    grad.addColorStop(0.5, 'rgba(125, 180, 255, 0.8)');
    grad.addColorStop(1, 'rgba(125, 180, 255, 0)');
    bectx.fillStyle = grad;
    rrect(bectx, 0, 4, 64, 16, 8);
    bectx.fill();
    bectx.fillStyle = 'rgba(255,255,255,0.9)';
    bectx.fillRect(4, 9, 56, 6);
  }
  scene.textures.addCanvas('beam', beam);

  const [zap, zctx] = makeCanvas(48, 64);
  if (zctx) {
    zctx.strokeStyle = '#ffe14d';
    zctx.lineWidth = 5;
    zctx.lineJoin = 'round';
    zctx.beginPath();
    zctx.moveTo(26, 2);
    zctx.lineTo(14, 26);
    zctx.lineTo(24, 26);
    zctx.lineTo(12, 62);
    zctx.stroke();
    zctx.strokeStyle = 'rgba(255,255,255,0.85)';
    zctx.lineWidth = 2;
    zctx.beginPath();
    zctx.moveTo(27, 4);
    zctx.lineTo(17, 25);
    zctx.lineTo(25, 25);
    zctx.lineTo(15, 58);
    zctx.stroke();
  }
  scene.textures.addCanvas('zap', zap);

  const [heal, hectx] = makeCanvas(28, 28);
  if (hectx) {
    const grad = hectx.createRadialGradient(14, 14, 2, 14, 14, 13);
    grad.addColorStop(0, '#ffffff');
    grad.addColorStop(0.45, '#8dffb8');
    grad.addColorStop(1, 'rgba(30, 200, 110, 0)');
    hectx.fillStyle = grad;
    hectx.beginPath();
    hectx.arc(14, 14, 13, 0, Math.PI * 2);
    hectx.fill();
    hectx.fillStyle = '#0f7a45';
    hectx.fillRect(12, 6, 4, 16);
    hectx.fillRect(6, 12, 16, 4);
    hectx.fillStyle = '#eafff2';
    hectx.fillRect(12.8, 7, 2.4, 14);
    hectx.fillRect(7, 12.8, 14, 2.4);
  }
  scene.textures.addCanvas('heal-orb', heal);
  createFxTextures(scene);
  createPowerTextures(scene);
}

/** Soft contact shadow, rim glow, and power-bolt helper textures. */
function createFxTextures(scene: Phaser.Scene): void {
  if (!scene.textures.exists('soft-shadow')) {
    const [c, ctx] = makeCanvas(96, 28);
    if (ctx) {
      ctx.save();
      ctx.translate(48, 14);
      ctx.scale(1, 14 / 48);
      const g = ctx.createRadialGradient(0, 0, 2, 0, 0, 46);
      g.addColorStop(0, 'rgba(0, 0, 0, 0.82)');
      g.addColorStop(0.55, 'rgba(0, 0, 0, 0.46)');
      g.addColorStop(1, 'rgba(0, 0, 0, 0)');
      ctx.fillStyle = g;
      ctx.beginPath();
      ctx.arc(0, 0, 46, 0, Math.PI * 2);
      ctx.fill();
      ctx.restore();
    }
    scene.textures.addCanvas('soft-shadow', c);
  }

  if (!scene.textures.exists('rim-glow')) {
    const [c, ctx] = makeCanvas(96, 128);
    if (ctx) {
      ctx.save();
      ctx.translate(48, 64);
      ctx.scale(0.62, 0.94);
      const g = ctx.createRadialGradient(0, 0, 4, 0, 0, 60);
      g.addColorStop(0, 'rgba(255, 255, 255, 0.9)');
      g.addColorStop(0.46, 'rgba(255, 255, 255, 0.42)');
      g.addColorStop(0.78, 'rgba(255, 255, 255, 0.12)');
      g.addColorStop(1, 'rgba(255, 255, 255, 0)');
      ctx.fillStyle = g;
      ctx.beginPath();
      ctx.arc(0, 0, 60, 0, Math.PI * 2);
      ctx.fill();
      ctx.restore();
    }
    scene.textures.addCanvas('rim-glow', c);
  }

  if (!scene.textures.exists('web-bolt')) {
    const [c, ctx] = makeCanvas(40, 16);
    if (ctx) {
      ctx.lineCap = 'round';
      const g = ctx.createLinearGradient(0, 8, 40, 8);
      g.addColorStop(0, 'rgba(125, 255, 176, 0)');
      g.addColorStop(0.3, 'rgba(125, 255, 176, 0.85)');
      g.addColorStop(0.72, 'rgba(220, 255, 235, 0.95)');
      g.addColorStop(1, 'rgba(125, 255, 176, 0)');
      ctx.strokeStyle = g;
      ctx.lineWidth = 4;
      ctx.beginPath();
      ctx.moveTo(1, 8);
      ctx.lineTo(39, 8);
      ctx.stroke();
      ctx.lineWidth = 1.2;
      ctx.strokeStyle = 'rgba(230, 255, 240, 0.85)';
      ctx.beginPath();
      ctx.moveTo(10, 4);
      ctx.lineTo(20, 8);
      ctx.lineTo(12, 12);
      ctx.moveTo(22, 3);
      ctx.lineTo(31, 8);
      ctx.lineTo(23, 13);
      ctx.stroke();
      ctx.fillStyle = '#ffffff';
      ctx.beginPath();
      ctx.arc(28, 8, 2.2, 0, Math.PI * 2);
      ctx.fill();
    }
    scene.textures.addCanvas('web-bolt', c);
  }

  if (!scene.textures.exists('bolt-orb')) {
    const [c, ctx] = makeCanvas(32, 32);
    if (ctx) {
      const g = ctx.createRadialGradient(16, 16, 1, 16, 16, 15);
      g.addColorStop(0, 'rgba(255, 255, 255, 1)');
      g.addColorStop(0.32, 'rgba(255, 255, 255, 0.86)');
      g.addColorStop(0.68, 'rgba(200, 220, 255, 0.34)');
      g.addColorStop(1, 'rgba(160, 190, 255, 0)');
      ctx.fillStyle = g;
      ctx.fillRect(0, 0, 32, 32);
      ctx.strokeStyle = 'rgba(255, 255, 255, 0.9)';
      ctx.lineWidth = 2;
      ctx.beginPath();
      ctx.arc(16, 16, 8, 0, Math.PI * 2);
      ctx.stroke();
    }
    scene.textures.addCanvas('bolt-orb', c);
  }
}

/**
 * Per-power silhouette overlays (64x96, aligned with the player texture),
 * plus the Cosmic Fist's gauntlet flourish. Fully procedural & original.
 */
function createPowerTextures(scene: Phaser.Scene): void {
  if (!scene.textures.exists('pw-web')) {
    const [c, ctx] = makeCanvas(64, 96);
    if (ctx) {
      ctx.lineCap = 'round';
      ctx.lineJoin = 'round';
      // Web mantle.
      ctx.fillStyle = 'rgba(125, 255, 176, 0.22)';
      ctx.strokeStyle = '#7dffb0';
      ctx.lineWidth = 2;
      ctx.beginPath();
      ctx.moveTo(18, 28);
      ctx.lineTo(32, 23);
      ctx.lineTo(46, 28);
      ctx.lineTo(44, 48);
      ctx.lineTo(32, 42);
      ctx.lineTo(20, 48);
      ctx.closePath();
      ctx.fill();
      ctx.stroke();
      // Scarf tails streaming behind.
      ctx.lineWidth = 3;
      ctx.beginPath();
      ctx.moveTo(23, 30);
      ctx.quadraticCurveTo(10, 26, 4, 38);
      ctx.stroke();
      ctx.beginPath();
      ctx.moveTo(22, 33);
      ctx.quadraticCurveTo(12, 36, 8, 48);
      ctx.stroke();
      // Web emblem.
      ctx.lineWidth = 1.5;
      ctx.beginPath();
      ctx.moveTo(32, 30);
      ctx.lineTo(32, 42);
      ctx.moveTo(26, 33);
      ctx.lineTo(38, 39);
      ctx.moveTo(38, 33);
      ctx.lineTo(26, 39);
      ctx.stroke();
      ctx.fillStyle = '#7dffb0';
      ctx.fillRect(31, 10, 12, 3);
      ctx.strokeRect(46, 52, 7, 10);
    }
    scene.textures.addCanvas('pw-web', c);
  }

  if (!scene.textures.exists('pw-mech')) {
    const [c, ctx] = makeCanvas(64, 96);
    if (ctx) {
      ctx.lineCap = 'round';
      ctx.lineJoin = 'round';
      // Heavy shoulder pauldrons.
      ctx.fillStyle = 'rgba(125, 180, 255, 0.46)';
      ctx.strokeStyle = '#7db4ff';
      ctx.lineWidth = 2;
      rrect(ctx, 11, 23, 17, 14, 4);
      ctx.fill();
      ctx.stroke();
      rrect(ctx, 36, 23, 17, 14, 4);
      ctx.fill();
      ctx.stroke();
      // Chest reactor plate.
      ctx.fillStyle = 'rgba(125, 180, 255, 0.32)';
      rrect(ctx, 25, 33, 14, 17, 3);
      ctx.fill();
      ctx.stroke();
      ctx.fillStyle = '#dff0ff';
      ctx.beginPath();
      ctx.arc(32, 41, 3, 0, Math.PI * 2);
      ctx.fill();
      // Helmet crest.
      ctx.fillStyle = '#7db4ff';
      ctx.beginPath();
      ctx.moveTo(30, 3);
      ctx.lineTo(34, 3);
      ctx.lineTo(36, 12);
      ctx.lineTo(28, 12);
      ctx.closePath();
      ctx.fill();
      ctx.strokeStyle = '#dff0ff';
      ctx.lineWidth = 2.5;
      ctx.beginPath();
      ctx.moveTo(31, 12);
      ctx.lineTo(43, 12);
      ctx.stroke();
      // Forearm vents.
      ctx.strokeStyle = 'rgba(125, 180, 255, 0.85)';
      ctx.lineWidth = 2;
      ctx.beginPath();
      ctx.moveTo(44, 58);
      ctx.lineTo(53, 62);
      ctx.moveTo(43, 63);
      ctx.lineTo(51, 68);
      ctx.stroke();
    }
    scene.textures.addCanvas('pw-mech', c);
  }

  if (!scene.textures.exists('pw-storm')) {
    const [c, ctx] = makeCanvas(64, 96);
    if (ctx) {
      ctx.lineCap = 'round';
      ctx.lineJoin = 'round';
      // Storm cape.
      ctx.fillStyle = 'rgba(255, 225, 77, 0.16)';
      ctx.strokeStyle = '#ffe14d';
      ctx.lineWidth = 2;
      ctx.beginPath();
      ctx.moveTo(20, 28);
      ctx.lineTo(44, 28);
      ctx.lineTo(57, 82);
      ctx.lineTo(46, 74);
      ctx.lineTo(38, 86);
      ctx.lineTo(32, 76);
      ctx.lineTo(26, 86);
      ctx.lineTo(18, 74);
      ctx.lineTo(7, 82);
      ctx.closePath();
      ctx.fill();
      ctx.stroke();
      // Halo.
      ctx.beginPath();
      ctx.ellipse(32, 6, 13, 4, 0, 0, Math.PI * 2);
      ctx.stroke();
      // Shoulder arcs.
      ctx.lineWidth = 2.5;
      ctx.beginPath();
      ctx.moveTo(14, 30);
      ctx.lineTo(19, 26);
      ctx.lineTo(22, 31);
      ctx.moveTo(50, 30);
      ctx.lineTo(45, 26);
      ctx.lineTo(42, 31);
      ctx.stroke();
      // Chest bolt.
      ctx.fillStyle = '#ffe14d';
      ctx.beginPath();
      ctx.moveTo(34, 32);
      ctx.lineTo(27, 42);
      ctx.lineTo(32, 42);
      ctx.lineTo(29, 52);
      ctx.lineTo(38, 39);
      ctx.lineTo(33, 39);
      ctx.closePath();
      ctx.fill();
    }
    scene.textures.addCanvas('pw-storm', c);
  }

  if (!scene.textures.exists('pw-sovereign')) {
    const [c, ctx] = makeCanvas(64, 96);
    if (ctx) {
      ctx.lineCap = 'round';
      ctx.lineJoin = 'round';
      // High-collared emerald mantle.
      ctx.fillStyle = 'rgba(61, 255, 158, 0.17)';
      ctx.strokeStyle = '#3dff9e';
      ctx.lineWidth = 2;
      ctx.beginPath();
      ctx.moveTo(14, 36);
      ctx.lineTo(21, 22);
      ctx.lineTo(28, 32);
      ctx.lineTo(36, 32);
      ctx.lineTo(43, 22);
      ctx.lineTo(50, 36);
      ctx.lineTo(46, 51);
      ctx.lineTo(32, 45);
      ctx.lineTo(18, 51);
      ctx.closePath();
      ctx.fill();
      ctx.stroke();
      // Crown.
      ctx.fillStyle = '#3dff9e';
      ctx.beginPath();
      ctx.moveTo(24, 7);
      ctx.lineTo(25, 0);
      ctx.lineTo(29, 4);
      ctx.lineTo(32, -2);
      ctx.lineTo(35, 4);
      ctx.lineTo(39, 0);
      ctx.lineTo(40, 7);
      ctx.closePath();
      ctx.fill();
      ctx.stroke();
      // Arcane diamond core.
      ctx.fillStyle = 'rgba(61, 255, 158, 0.55)';
      ctx.beginPath();
      ctx.moveTo(32, 34);
      ctx.lineTo(39, 42);
      ctx.lineTo(32, 50);
      ctx.lineTo(25, 42);
      ctx.closePath();
      ctx.fill();
      ctx.stroke();
      ctx.strokeStyle = '#eafff2';
      ctx.lineWidth = 1.5;
      ctx.beginPath();
      ctx.moveTo(32, 37);
      ctx.lineTo(36, 42);
      ctx.lineTo(32, 47);
      ctx.lineTo(28, 42);
      ctx.closePath();
      ctx.stroke();
    }
    scene.textures.addCanvas('pw-sovereign', c);
  }

  if (!scene.textures.exists('pw-fist')) {
    const [c, ctx] = makeCanvas(64, 96);
    if (ctx) {
      ctx.lineCap = 'round';
      ctx.lineJoin = 'round';
      // Oversized gauntlets.
      ctx.fillStyle = 'rgba(255, 211, 77, 0.48)';
      ctx.strokeStyle = '#ffd34d';
      ctx.lineWidth = 2;
      rrect(ctx, 7, 50, 18, 16, 5);
      ctx.fill();
      ctx.stroke();
      rrect(ctx, 39, 48, 18, 16, 5);
      ctx.fill();
      ctx.stroke();
      ctx.strokeStyle = '#fff3c4';
      ctx.lineWidth = 1.5;
      for (const x of [11, 15, 19]) {
        ctx.beginPath();
        ctx.moveTo(x, 51);
        ctx.lineTo(x, 56);
        ctx.stroke();
      }
      for (const x of [43, 47, 51]) {
        ctx.beginPath();
        ctx.moveTo(x, 49);
        ctx.lineTo(x, 54);
        ctx.stroke();
      }
      // Shoulder harness and chest star.
      ctx.strokeStyle = 'rgba(255, 211, 77, 0.9)';
      ctx.lineWidth = 2.5;
      ctx.beginPath();
      ctx.moveTo(20, 27);
      ctx.lineTo(32, 34);
      ctx.lineTo(44, 27);
      ctx.stroke();
      ctx.beginPath();
      ctx.moveTo(32, 36);
      ctx.lineTo(32, 48);
      ctx.moveTo(26, 42);
      ctx.lineTo(38, 42);
      ctx.stroke();
      // Energy arcs off the fists.
      ctx.lineWidth = 1.5;
      ctx.beginPath();
      ctx.moveTo(5, 48);
      ctx.lineTo(2, 44);
      ctx.moveTo(59, 46);
      ctx.lineTo(62, 42);
      ctx.stroke();
    }
    scene.textures.addCanvas('pw-fist', c);
  }

  if (!scene.textures.exists('gauntlet')) {
    const [c, ctx] = makeCanvas(48, 48);
    if (ctx) {
      ctx.translate(24, 24);
      const grad = ctx.createRadialGradient(0, 0, 2, 0, 0, 23);
      grad.addColorStop(0, 'rgba(255, 255, 255, 0.95)');
      grad.addColorStop(0.5, 'rgba(255, 225, 120, 0.85)');
      grad.addColorStop(1, 'rgba(255, 179, 60, 0)');
      ctx.fillStyle = grad;
      ctx.beginPath();
      ctx.arc(0, 0, 23, 0, Math.PI * 2);
      ctx.fill();
      ctx.fillStyle = '#ffd34d';
      ctx.strokeStyle = '#8a5a08';
      ctx.lineWidth = 2;
      rrect(ctx, -12, -13, 24, 22, 7);
      ctx.fill();
      ctx.stroke();
      // Knuckle plates.
      for (let i = 0; i < 4; i++) {
        rrect(ctx, -11 + i * 6, -13, 4.5, 6, 2);
        ctx.fillStyle = '#fff3c4';
        ctx.fill();
        ctx.strokeStyle = '#8a5a08';
        ctx.lineWidth = 1;
        ctx.stroke();
      }
      // Cuff.
      ctx.fillStyle = '#ffb347';
      rrect(ctx, -13, 6, 26, 9, 3);
      ctx.fill();
      ctx.strokeStyle = '#8a5a08';
      ctx.lineWidth = 2;
      ctx.stroke();
      ctx.fillStyle = 'rgba(255, 255, 255, 0.55)';
      ctx.fillRect(-7, -5, 14, 3);
    }
    scene.textures.addCanvas('gauntlet', c);
  }
}

/** Procedural relic-weapon pickups / HUD icons. */
export function createWeaponTextures(scene: Phaser.Scene): void {
  const mk = (
    key: string,
    draw: (ctx: CanvasRenderingContext2D) => void,
  ): void => {
    if (scene.textures.exists(key)) return;
    const [c, ctx] = makeCanvas(64, 64);
    if (ctx) {
      ctx.translate(32, 32);
      ctx.lineCap = 'round';
      ctx.lineJoin = 'round';
      draw(ctx);
    }
    scene.textures.addCanvas(key, c);
  };

  mk('wp-katana', (ctx) => {
    const glow = ctx.createRadialGradient(0, 0, 4, 0, 0, 31);
    glow.addColorStop(0, 'rgba(125, 249, 255, 0.55)');
    glow.addColorStop(1, 'rgba(125, 249, 255, 0)');
    ctx.fillStyle = glow;
    ctx.fillRect(-32, -32, 64, 64);
    // Blade: long curved steel with a cyan edge.
    ctx.strokeStyle = '#0a2c3a';
    ctx.lineWidth = 9;
    ctx.beginPath();
    ctx.moveTo(-16, 18);
    ctx.quadraticCurveTo(8, 2, 24, -22);
    ctx.stroke();
    ctx.strokeStyle = '#bff8ff';
    ctx.lineWidth = 5;
    ctx.beginPath();
    ctx.moveTo(-15, 17);
    ctx.quadraticCurveTo(8, 1, 23, -23);
    ctx.stroke();
    ctx.strokeStyle = '#ffffff';
    ctx.lineWidth = 1.8;
    ctx.beginPath();
    ctx.moveTo(-12, 13);
    ctx.quadraticCurveTo(9, -2, 24, -24);
    ctx.stroke();
    // Guard.
    ctx.fillStyle = '#ffd34d';
    ctx.strokeStyle = '#7a4c08';
    ctx.lineWidth = 2;
    ctx.beginPath();
    ctx.ellipse(-14, 17, 9, 4, -0.72, 0, Math.PI * 2);
    ctx.fill();
    ctx.stroke();
    // Wrap handle.
    ctx.strokeStyle = '#25324d';
    ctx.lineWidth = 6;
    ctx.beginPath();
    ctx.moveTo(-16, 20);
    ctx.lineTo(-25, 28);
    ctx.stroke();
    ctx.strokeStyle = '#7df9ff';
    ctx.lineWidth = 1.6;
    for (let i = 0; i < 3; i++) {
      ctx.beginPath();
      ctx.moveTo(-18 - i * 3, 21 + i * 3);
      ctx.lineTo(-15 - i * 3, 25 + i * 3);
      ctx.stroke();
    }
  });

  mk('wp-maul', (ctx) => {
    const glow = ctx.createRadialGradient(0, 0, 4, 0, 0, 31);
    glow.addColorStop(0, 'rgba(255, 138, 61, 0.55)');
    glow.addColorStop(1, 'rgba(255, 138, 61, 0)');
    ctx.fillStyle = glow;
    ctx.fillRect(-32, -32, 64, 64);
    // Handle.
    ctx.strokeStyle = '#2a1a12';
    ctx.lineWidth = 7;
    ctx.beginPath();
    ctx.moveTo(-22, 26);
    ctx.lineTo(12, -8);
    ctx.stroke();
    ctx.strokeStyle = '#c98a55';
    ctx.lineWidth = 3;
    ctx.beginPath();
    ctx.moveTo(-20, 24);
    ctx.lineTo(10, -6);
    ctx.stroke();
    ctx.strokeStyle = '#ff8a3d';
    ctx.lineWidth = 2;
    ctx.beginPath();
    ctx.moveTo(-6, 10);
    ctx.lineTo(-1, 15);
    ctx.stroke();
    // Heavy maul head.
    ctx.save();
    ctx.translate(16, -14);
    ctx.rotate(Math.PI / 4);
    ctx.fillStyle = '#3a2a2e';
    ctx.strokeStyle = '#ff8a3d';
    ctx.lineWidth = 2.5;
    rrect(ctx, -15, -11, 30, 22, 5);
    ctx.fill();
    ctx.stroke();
    ctx.fillStyle = '#ffb347';
    rrect(ctx, -15, -11, 7, 22, 3);
    ctx.fill();
    rrect(ctx, 8, -11, 7, 22, 3);
    ctx.fill();
    ctx.fillStyle = '#fff3c4';
    ctx.fillRect(-3, -2.5, 6, 5);
    ctx.restore();
  });

  mk('wp-lance', (ctx) => {
    const glow = ctx.createRadialGradient(0, 0, 4, 0, 0, 31);
    glow.addColorStop(0, 'rgba(255, 92, 225, 0.55)');
    glow.addColorStop(1, 'rgba(255, 92, 225, 0)');
    ctx.fillStyle = glow;
    ctx.fillRect(-32, -32, 64, 64);
    // Shaft.
    ctx.strokeStyle = '#2a1038';
    ctx.lineWidth = 7;
    ctx.beginPath();
    ctx.moveTo(-25, 27);
    ctx.lineTo(16, -14);
    ctx.stroke();
    ctx.strokeStyle = '#ff5ce1';
    ctx.lineWidth = 3.4;
    ctx.beginPath();
    ctx.moveTo(-24, 26);
    ctx.lineTo(15, -13);
    ctx.stroke();
    ctx.strokeStyle = '#ffe6ff';
    ctx.lineWidth = 1.4;
    ctx.beginPath();
    ctx.moveTo(-22, 24);
    ctx.lineTo(-8, 10);
    ctx.stroke();
    // Plasma tip.
    ctx.fillStyle = '#ffb8f4';
    ctx.strokeStyle = '#8a1f7a';
    ctx.lineWidth = 2;
    ctx.beginPath();
    ctx.moveTo(8, -20);
    ctx.lineTo(26, -25);
    ctx.lineTo(19, -7);
    ctx.closePath();
    ctx.fill();
    ctx.stroke();
    ctx.fillStyle = '#ffffff';
    ctx.beginPath();
    ctx.moveTo(14, -19);
    ctx.lineTo(23, -22);
    ctx.lineTo(19, -13);
    ctx.closePath();
    ctx.fill();
    // Energy rings.
    ctx.strokeStyle = '#ff9ef0';
    ctx.lineWidth = 2;
    ctx.beginPath();
    ctx.arc(1, 2, 6, 0, Math.PI * 2);
    ctx.stroke();
  });

  mk('wp-chakram', (ctx) => {
    const glow = ctx.createRadialGradient(0, 0, 4, 0, 0, 31);
    glow.addColorStop(0, 'rgba(255, 225, 77, 0.6)');
    glow.addColorStop(1, 'rgba(255, 225, 77, 0)');
    ctx.fillStyle = glow;
    ctx.fillRect(-32, -32, 64, 64);
    // Four-bladed golden ring.
    ctx.strokeStyle = '#ffe14d';
    ctx.lineWidth = 7;
    ctx.beginPath();
    ctx.arc(0, 0, 15, 0, Math.PI * 2);
    ctx.stroke();
    ctx.strokeStyle = '#fff6c4';
    ctx.lineWidth = 2;
    ctx.beginPath();
    ctx.arc(0, 0, 15, 0, Math.PI * 2);
    ctx.stroke();
    for (let i = 0; i < 4; i++) {
      const a = (i * Math.PI) / 2 + Math.PI / 4;
      ctx.fillStyle = '#ffb347';
      ctx.strokeStyle = '#7a4c08';
      ctx.lineWidth = 1.6;
      ctx.beginPath();
      ctx.moveTo(Math.cos(a - 0.34) * 18, Math.sin(a - 0.34) * 18);
      ctx.lineTo(Math.cos(a) * 30, Math.sin(a) * 30);
      ctx.lineTo(Math.cos(a + 0.34) * 18, Math.sin(a + 0.34) * 18);
      ctx.closePath();
      ctx.fill();
      ctx.stroke();
    }
    ctx.fillStyle = '#5eeaff';
    ctx.beginPath();
    ctx.arc(0, 0, 4.5, 0, Math.PI * 2);
    ctx.fill();
  });
}

export interface EnemyTexCfg extends DrawStyle {
  scale: number;
  horns: boolean;
  shield: boolean;
  idlePose: string;
  construct?: boolean;
}

export const ENEMY_TEX: Record<string, EnemyTexCfg> = {
  // Ember brawler: crimson headband, iron knuckles and a molten power-mace.
  brawler: {
    scale: 1.0,
    horns: false,
    shield: false,
    idlePose: 'idle',
    bandana: true,
    gauntlets: true,
    baton: true,
    near: '#ffd2a6',
    far: '#e08a4c',
    visor: '#ffe66b',
    accent: '#ffb347',
    armor: '#4a2c22',
    trim: '#ffb347',
  },
  // Armored bulwark: tower shield, war-maul, spiked pauldrons and crest helm.
  brute: {
    scale: 1.22,
    horns: false,
    shield: true,
    idlePose: 'idle',
    maul: true,
    helm: true,
    pauldrons: true,
    near: '#e6ecff',
    far: '#8793c4',
    visor: '#ff4d4d',
    accent: '#ff6b5e',
    armor: '#3b4364',
    trim: '#c4d0ff',
  },
  // Void caster: pointed hat, starry mantle and an orb-topped staff.
  caster: {
    scale: 1.0,
    horns: false,
    shield: false,
    idlePose: 'cast',
    hat: true,
    staff: true,
    near: '#f0dcff',
    far: '#a678e8',
    visor: '#7df9ff',
    accent: '#b388ff',
    robeDark: '#2e1f5c',
    robe: 'rgba(42, 28, 84, 0.92)',
    trim: '#7df9ff',
  },
  // Dash striker: speed scarf, cyber visor band and an energy katana.
  striker: {
    scale: 1.0,
    horns: false,
    shield: false,
    idlePose: 'idle',
    blade: true,
    scarf: true,
    near: '#eafcff',
    far: '#4fc8ee',
    visor: '#ffffff',
    accent: '#59f0ff',
    armor: '#1b5f8a',
    trim: '#7df9ff',
  },
  // Arcane summoner: horned cowl, orbiting summon ring, conjuring motes and tome.
  summoner: {
    scale: 1.06,
    horns: false,
    shield: false,
    idlePose: 'ritual',
    hood: true,
    tome: true,
    near: '#f6e8ff',
    far: '#b07cff',
    visor: '#ffffff',
    accent: '#ff8cff',
    robe: 'rgba(88, 38, 160, 0.92)',
    robeDark: 'rgba(44, 18, 96, 0.95)',
    trim: '#ffd34d',
  },
  construct: {
    scale: 0.72,
    horns: false,
    shield: false,
    idlePose: 'idle',
    construct: true,
    near: '#efe6ff',
    far: '#c7b3ff',
    visor: '#ff8cff',
    accent: '#c7b3ff',
  },
  // Mini-boss: crowned horns, royal war-cape, ember heart-core and greatsword.
  boss: {
    scale: 1.7,
    horns: true,
    shield: false,
    idlePose: 'idle',
    crown: true,
    cape: true,
    greatsword: true,
    pauldrons: true,
    near: '#fff1d6',
    far: '#ffb85c',
    visor: '#ff3b30',
    accent: '#ff9a3c',
    armor: '#3a2030',
    trim: '#ffd34d',
  },
};

/**
 * Transparent padding (in 64x96 design units) baked around every enemy
 * texture. Long weapons, glows and jumping poses can poke outside the nominal
 * body box; the margin guarantees no archetype is ever clipped at the canvas
 * edge. Enemy.ts mirrors this in its body sizes/offsets and pad lookup.
 */
export const ENEMY_ART_PAD = 10;

export function createEnemyTextures(scene: Phaser.Scene): void {
  if (scene.textures.exists('brawler-idle')) return;
  for (const [kind, cfg] of Object.entries(ENEMY_TEX)) {
    const cw = Math.round((W + ENEMY_ART_PAD * 2) * cfg.scale);
    const ch = Math.round((H + ENEMY_ART_PAD * 2) * cfg.scale);
    const framePoses: Record<string, string> = {
      idle: cfg.idlePose,
      run1: 'run1',
      run2: 'run2',
      windup: 'dash',
    };
    for (const [frame, poseName] of Object.entries(framePoses)) {
      const [canvas, ctx] = makeCanvas(cw, ch);
      if (ctx) {
        ctx.scale(cfg.scale, cfg.scale);
        ctx.translate(ENEMY_ART_PAD, ENEMY_ART_PAD);
        const pose = POSES[`sf-${poseName}`];
        if (cfg.construct) drawConstruct(ctx, pose);
        else drawStickman(ctx, pose, cfg);
      }
      scene.textures.addCanvas(`${kind}-${frame}`, canvas);
    }
    if (!scene.anims.exists(`${kind}-run`)) {
      scene.anims.create({
        key: `${kind}-run`,
        frames: [{ key: `${kind}-run1` }, { key: `${kind}-run2` }],
        frameRate: 10,
        repeat: -1,
      });
    }
  }
}
