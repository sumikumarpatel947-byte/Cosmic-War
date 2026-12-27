import Phaser from 'phaser';

/** Shared lightweight FX helpers. Every helper pushes its objects into the
 * optional fx group so level resets / shutdowns clean them up automatically. */
export type FxGroup = Phaser.GameObjects.Group | null | undefined;

function track(group: FxGroup, obj: Phaser.GameObjects.GameObject): void {
  group?.add(obj);
}

/** Expanding additive ring. */
export function fxRing(
  scene: Phaser.Scene,
  group: FxGroup,
  x: number,
  y: number,
  fromR: number,
  toR: number,
  color: number,
  width = 4,
  dur = 280,
  alpha = 0.9,
  yScale = 1,
  delay = 0,
): Phaser.GameObjects.Arc {
  const ring = scene.add
    .circle(x, y, Math.max(1, fromR))
    .setStrokeStyle(Math.max(1, width), color, alpha)
    .setDepth(7)
    .setBlendMode(Phaser.BlendModes.ADD);
  if (yScale !== 1) ring.setScale(1, yScale);
  track(group, ring);
  scene.tweens.add({
    targets: ring,
    scaleX: toR / Math.max(1, fromR),
    scaleY: (toR / Math.max(1, fromR)) * yScale,
    alpha: 0,
    duration: dur,
    delay,
    ease: 'Cubic.easeOut',
    onComplete: () => ring.destroy(),
  });
  return ring;
}

/** Radial flash sprite (`rim-glow`). */
export function fxFlash(
  scene: Phaser.Scene,
  group: FxGroup,
  x: number,
  y: number,
  color: number,
  from = 0.5,
  to = 1.6,
  dur = 220,
  alpha = 0.85,
  delay = 0,
): Phaser.GameObjects.Image {
  const img = scene.add
    .image(x, y, 'rim-glow')
    .setDepth(7.1)
    .setTint(color)
    .setBlendMode(Phaser.BlendModes.ADD)
    .setAlpha(alpha)
    .setScale(from);
  track(group, img);
  scene.tweens.add({
    targets: img,
    scaleX: to,
    scaleY: to,
    alpha: 0,
    duration: dur,
    delay,
    ease: 'Cubic.easeOut',
    onComplete: () => img.destroy(),
  });
  return img;
}

/** Straight/additive beam line between two points (optionally jagged). */
export function fxLine(
  scene: Phaser.Scene,
  group: FxGroup,
  x0: number,
  y0: number,
  x1: number,
  y1: number,
  color: number,
  width = 4,
  dur = 190,
  jag = 0,
): Phaser.GameObjects.Graphics {
  const g = scene.add
    .graphics()
    .setDepth(7.2)
    .setBlendMode(Phaser.BlendModes.ADD);
  track(group, g);
  const draw = (alphaMul: number, wMul: number) => {
    g.clear();
    const dx = x1 - x0;
    const dy = y1 - y0;
    const len = Math.hypot(dx, dy) || 1;
    const nx = -dy / len;
    const ny = dx / len;
    const segs = jag > 0 ? Math.max(2, Math.round(len / 34)) : 1;
    const pts: Array<{ x: number; y: number }> = [{ x: x0, y: y0 }];
    for (let i = 1; i < segs; i++) {
      const t = i / segs;
      const off = jag > 0 ? (Math.random() - 0.5) * 2 * jag : 0;
      pts.push({ x: x0 + dx * t + nx * off, y: y0 + dy * t + ny * off });
    }
    pts.push({ x: x1, y: y1 });
    g.lineStyle(Math.max(1.5, width * wMul), color, 0.9 * alphaMul);
    g.beginPath();
    pts.forEach((p, i) => (i === 0 ? g.moveTo(p.x, p.y) : g.lineTo(p.x, p.y)));
    g.strokePath();
    g.lineStyle(Math.max(1, width * 0.4 * wMul), 0xffffff, 0.95 * alphaMul);
    g.beginPath();
    pts.forEach((p, i) => (i === 0 ? g.moveTo(p.x, p.y) : g.lineTo(p.x, p.y)));
    g.strokePath();
  };
  draw(1, 1);
  scene.tweens.addCounter({
    from: 1,
    to: 0,
    duration: dur,
    ease: 'Cubic.easeOut',
    onUpdate: (tw: Phaser.Tweens.Tween) => {
      const v = Number(tw.getValue() ?? 0);
      draw(v, 0.6 + v * 0.5);
    },
    onComplete: () => g.destroy(),
  });
  return g;
}

/** Lightning-style jagged bolt. */
export function fxZap(
  scene: Phaser.Scene,
  group: FxGroup,
  x0: number,
  y0: number,
  x1: number,
  y1: number,
  color: number,
  width = 4,
  dur = 200,
  jag = 16,
): Phaser.GameObjects.Graphics {
  return fxLine(scene, group, x0, y0, x1, y1, color, width, dur, jag);
}

/** Sweeping crescent arc (attack trail). */
export function fxArc(
  scene: Phaser.Scene,
  group: FxGroup,
  x: number,
  y: number,
  radius: number,
  fromA: number,
  toA: number,
  color: number,
  width = 7,
  dur = 200,
  grow = 30,
  ccw = false,
): Phaser.GameObjects.Graphics {
  const g = scene.add
    .graphics()
    .setDepth(7.1)
    .setBlendMode(Phaser.BlendModes.ADD);
  track(group, g);
  const draw = (t: number) => {
    g.clear();
    const r = radius + t * grow;
    const a = 1 - t;
    g.lineStyle(width * (1 - t * 0.4), color, 0.9 * a);
    g.beginPath();
    g.arc(x, y, r, fromA, toA, ccw);
    g.strokePath();
    g.lineStyle(Math.max(1.2, width * 0.35), 0xffffff, 0.85 * a);
    g.beginPath();
    g.arc(x, y, r, fromA, toA, ccw);
    g.strokePath();
  };
  draw(0);
  scene.tweens.addCounter({
    from: 0,
    to: 1,
    duration: dur,
    ease: 'Cubic.easeOut',
    onUpdate: (tw: Phaser.Tweens.Tween) => draw(Number(tw.getValue() ?? 0)),
    onComplete: () => g.destroy(),
  });
  return g;
}

/** Expanding pixel/star burst using the existing small 'dot' texture. */
export function fxBurst(
  scene: Phaser.Scene,
  group: FxGroup,
  x: number,
  y: number,
  color: number,
  count = 8,
  radius = 60,
  size = 0.45,
  dur = 320,
): void {
  for (let i = 0; i < count; i++) {
    const a = (i / count) * Math.PI * 2 + Math.random() * 0.4;
    const d = radius * (0.55 + Math.random() * 0.45);
    const dot = scene.add
      .image(x, y, 'dot')
      .setDepth(7)
      .setTint(color)
      .setBlendMode(Phaser.BlendModes.ADD)
      .setScale(size * (0.7 + Math.random() * 0.6));
    track(group, dot);
    scene.tweens.add({
      targets: dot,
      x: x + Math.cos(a) * d,
      y: y + Math.sin(a) * d,
      scale: 0.05,
      alpha: 0,
      duration: dur * (0.7 + Math.random() * 0.6),
      ease: 'Cubic.easeOut',
      onComplete: () => dot.destroy(),
    });
  }
}

/** Vertical strike column (lightning / meteor / rail shot). */
export function fxColumn(
  scene: Phaser.Scene,
  group: FxGroup,
  x: number,
  topY: number,
  bottomY: number,
  color: number,
  width = 26,
  dur = 260,
): void {
  const g = scene.add
    .graphics()
    .setDepth(7.3)
    .setBlendMode(Phaser.BlendModes.ADD);
  track(group, g);
  g.fillStyle(color, 0.55);
  g.fillRect(x - width / 2, topY, width, bottomY - topY);
  g.fillStyle(0xffffff, 0.9);
  g.fillRect(x - width * 0.18, topY, width * 0.36, bottomY - topY);
  scene.tweens.add({
    targets: g,
    alpha: 0,
    scaleX: 0.3,
    duration: dur,
    ease: 'Cubic.easeOut',
    onComplete: () => g.destroy(),
  });
}
