import Phaser from 'phaser';
import { Enemy, EnemyContext, EnemyKind, KIND_CFG } from './Enemy';
import { DIFFICULTY_BY_ID, type DifficultyId } from './powers';
import { sound } from './sound';
import { ARENA_W, GROUND_TOP, waveLayoutForLevel, type WaveLayout } from './themes';

interface SpawnEntry {
  kind: EnemyKind;
  dx: number;
  delay: number;
}

interface Segment {
  x0: number;
  x1: number;
  triggerX: number;
  spawns: SpawnEntry[];
  started: boolean;
  cleared: boolean;
  pending: { kind: EnemyKind; x: number; t: number }[];
  spawned: Enemy[];
  walls: Phaser.GameObjects.Rectangle[];
}

type CompTable = EnemyKind[][];

// Bigger, room-filling waves: the expanded arena gives each composition
// breathing room while keeping every archetype (and the summoner's constructs)
// in the rotation. Level scaling adds extra brawlers on top of these.
const COMPS: Record<number, CompTable> = {
  1: [
    ['brawler', 'brawler', 'brawler'],
    ['brawler', 'striker', 'brawler', 'brawler'],
    ['brawler', 'brawler', 'brute', 'striker'],
  ],
  2: [
    ['brawler', 'brawler', 'striker', 'caster'],
    ['brute', 'brawler', 'striker', 'brawler'],
    ['caster', 'striker', 'brawler', 'brawler', 'brute'],
    ['striker', 'striker', 'caster', 'brawler'],
  ],
  3: [
    ['brawler', 'striker', 'caster', 'brawler'],
    ['brute', 'summoner', 'brawler', 'brawler', 'striker'],
    ['striker', 'summoner', 'caster', 'brawler', 'brute'],
  ],
};

export class WaveManager {
  level = 1;
  difficulty: DifficultyId = 'standard';
  segments: Segment[] = [];
  enemies: Enemy[] = [];
  current = -1;

  onBanner?: (text: string, sub?: string) => void;
  onLevelComplete?: () => void;
  onEnemyKilled?: (e: Enemy) => void;

  private scene: Phaser.Scene;
  private levelClearT = -1;

  constructor(scene: Phaser.Scene) {
    this.scene = scene;
  }

  private get hpMul(): number {
    const diff = DIFFICULTY_BY_ID[this.difficulty] ?? DIFFICULTY_BY_ID.standard;
    return (1 + 0.35 * (this.level - 1)) * diff.hpMul;
  }

  buildLevel(level: number): void {
    for (const seg of this.segments) {
      for (const w of seg.walls) w.destroy();
      seg.walls = [];
      seg.pending = [];
    }
    for (const e of this.enemies) {
      e.collider?.destroy();
      e.destroy();
    }
    this.level = level;
    this.segments = [];
    this.enemies = [];
    this.current = -1;
    this.levelClearT = -1;

    const key = Math.min(level, 3);
    const comps = COMPS[key].map((c) => [...c]);
    const layout: WaveLayout = waveLayoutForLevel(level, comps.length);
    const bossLevel = layout.boss;
    const segCount = comps.length + (bossLevel ? 1 : 0);

    for (let i = 0; i < segCount; i++) {
      const span = layout.segments[i];
      const x0 = span.x0;
      const x1 = span.x1;
      const isBossSeg = bossLevel && i === segCount - 1;

      let kinds: EnemyKind[];
      if (isBossSeg) {
        kinds = level > 5 ? ['boss', 'caster', 'brawler'] : ['boss', 'caster'];
      } else {
        const comp = comps[i];
        kinds = [...comp];
        if (level > 3 && i === segCount - 1 - (bossLevel ? 1 : 0)) {
          kinds.push('brawler');
        }
      }

      // Spread the wave through the middle of the room, leaving a generous
      // staging pocket at the entrance and room to kite around every enemy.
      const spread = Math.min(layout.segW - 420, 780);
      const spawns: SpawnEntry[] = [];
      kinds.forEach((kind, j) => {
        const t = kinds.length === 1 ? 0.5 : j / (kinds.length - 1);
        const dx = (t - 0.5) * spread + (Math.random() - 0.5) * 50;
        spawns.push({ kind, dx, delay: j * 0.32 });
      });

      this.segments.push({
        x0,
        x1,
        triggerX: x0 + 50,
        spawns,
        started: false,
        cleared: false,
        pending: [],
        spawned: [],
        walls: [],
      });
    }
  }

  /**
   * Opening vanguard: a small free-roaming group that appears in the first
   * camera view the instant gameplay starts (not bound to a segment wall).
   */
  spawnVanguard(level: number): Enemy[] {
    const kinds: EnemyKind[] =
      level <= 1
        ? ['brawler', 'brawler', 'striker']
        : level % 3 === 0
          ? ['brawler', 'striker', 'brawler']
          : ['brawler', 'striker', 'brute'];
    const spots = [470, 650, 790];
    const out: Enemy[] = [];
    kinds.forEach((kind, i) => {
      const x = Phaser.Math.Clamp(spots[i] ?? 560 + i * 110, 360, ARENA_W - 360);
      out.push(this.spawnEnemy(kind, x));
    });
    return out;
  }

  activeBounds(): { x0: number; x1: number } | null {
    if (this.current < 0) return null;
    const seg = this.segments[this.current];
    if (!seg || seg.cleared) return null;
    return { x0: seg.x0, x1: seg.x1 };
  }

  private startSegment(seg: Segment): void {
    seg.started = true;
    this.current = this.segments.indexOf(seg);
    seg.pending = seg.spawns.map((s) => ({
      kind: s.kind,
      x: (seg.x0 + seg.x1) / 2 + s.dx,
      t: s.delay,
    }));
    for (const wx of [seg.x0, seg.x1]) {
      const wall = this.scene.add
        .rectangle(wx, 360, 28, 720, 0x000000, 0)
        .setDepth(8);
      this.scene.physics.add.existing(wall, true);
      seg.walls.push(wall);
    }
    const hasBoss = seg.spawns.some((s) => s.kind === 'boss');
    this.onBanner?.(
      'WAVE INCOMING',
      hasBoss ? 'BARRIER LOCKED · DEFEAT THE MINI-BOSS' : 'BARRIER LOCKED · DEFEAT THE WAVE TO ADVANCE',
    );
    if (hasBoss) sound.bossRoar();
  }

  spawnEnemy(kind: EnemyKind, x: number): Enemy {
    const cfg = KIND_CFG[kind];
    const host = this.scene as unknown as PlaySceneLike;
    // Never materialise an enemy over a bottomless pit: nudge the spawn onto
    // the nearest solid ledge, then sit its feet on the local surface (terrain
    // terraces, bridge decks or the arena floor); hoverers keep their altitude.
    const sx = host.safeGroundX ? host.safeGroundX(x, 34) : x;
    const groundY = host.groundTopAt?.(sx) ?? GROUND_TOP;
    const y = cfg.hover ? cfg.spawnY : cfg.spawnY - (GROUND_TOP - groundY);
    const e = new Enemy(
      this.scene,
      sx,
      y,
      kind,
      this.hpMul,
      this.difficulty,
    );
    const seg = this.current >= 0 ? this.segments[this.current] : null;
    e.onDeath = (en) => {
      this.onEnemyKilled?.(en);
      const idx = this.enemies.indexOf(en);
      if (idx >= 0) this.enemies.splice(idx, 1);
      if (seg) {
        const sidx = seg.spawned.indexOf(en);
        if (sidx >= 0) seg.spawned.splice(sidx, 1);
      }
    };
    e.collider = this.scene.physics.add.collider(
      e,
      (this.scene as unknown as PlaySceneLike).solids,
    );
    if (seg) seg.spawned.push(e);
    this.enemies.push(e);
    (this.scene as unknown as PlaySceneLike).onEnemySpawned?.(e);
    return e;
  }

  update(dt: number, playerX: number, ctx: EnemyContext): void {
    const nextIdx = this.current + 1;
    if (nextIdx < this.segments.length) {
      const next = this.segments[nextIdx];
      if (!next.started && !next.cleared && playerX > next.triggerX) {
        this.startSegment(next);
      }
    }

    const seg = this.current >= 0 ? this.segments[this.current] : null;
    if (seg) {
      ctx.segX0 = seg.x0 + 34;
      ctx.segX1 = seg.x1 - 34;
      for (const p of seg.pending) {
        p.t -= dt;
        if (p.t <= 0) this.spawnEnemy(p.kind, p.x);
      }
      seg.pending = seg.pending.filter((p) => p.t > 0);

      if (
        seg.started &&
        !seg.cleared &&
        seg.pending.length === 0 &&
        seg.spawned.length === 0
      ) {
        seg.cleared = true;
        for (const w of seg.walls) w.destroy();
        seg.walls = [];
        const isLast = this.current === this.segments.length - 1;
        this.onBanner?.(
          isLast ? 'AREA CLEAR' : 'BOUNDARY DOWN',
          isLast ? 'LEVEL COMPLETE' : 'ADVANCE',
        );
        if (isLast) {
          this.levelClearT = 1.8;
        }
      }
    } else {
      ctx.segX0 = 40;
      ctx.segX1 = ARENA_W - 40;
    }

    if (this.levelClearT > 0) {
      this.levelClearT -= dt;
      if (this.levelClearT <= 0) {
        this.levelClearT = -1;
        this.onLevelComplete?.();
      }
    }

    for (const e of this.enemies) {
      if (!e.dead) {
        e.update(dt, ctx);
        const b = e.body as Phaser.Physics.Arcade.Body;
        if (b.velocity.x > 0 && e.x > ctx.segX1) e.x = ctx.segX1;
        else if (b.velocity.x < 0 && e.x < ctx.segX0) e.x = ctx.segX0;
      }
    }

    for (let i = 0; i < this.enemies.length; i++) {
      for (let j = i + 1; j < this.enemies.length; j++) {
        const a = this.enemies[i];
        const b = this.enemies[j];
        if (a.dead || b.dead) continue;
        const dx = b.x - a.x;
        const adx = Math.abs(dx);
        const minDist = a.halfWidth + b.halfWidth + 8;
        if (adx < minDist && Math.abs(a.y - b.y) < 90) {
          const push = ((minDist - adx) / 2) * Math.sign(dx || 1);
          const aw = a.kind === 'boss' ? 0.3 : 1;
          const bw = b.kind === 'boss' ? 0.3 : 1;
          a.x = Phaser.Math.Clamp(a.x - push * aw, ctx.segX0, ctx.segX1);
          b.x = Phaser.Math.Clamp(b.x + push * bw, ctx.segX0, ctx.segX1);
        }
      }
    }
  }
}

interface PlaySceneLike {
  solids: Phaser.GameObjects.GameObject[];
  groundTopAt?(x: number): number;
  safeGroundX?(x: number, inset?: number): number;
  hasGroundAt?(x: number): boolean;
  onEnemySpawned?(e: Enemy): void;
}
