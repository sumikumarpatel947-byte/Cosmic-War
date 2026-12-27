import Phaser from 'phaser';
import { sound } from './sound';
import { DIFFICULTY_BY_ID, type DifficultyId } from './powers';
import { ARENA_W, GROUND_TOP } from './themes';
import { WEAPON_BY_ID, type WeaponId } from './weapons';

export type EnemyKind =
  | 'brawler'
  | 'brute'
  | 'caster'
  | 'boss'
  | 'striker'
  | 'summoner'
  | 'construct';
export type HitResult = 'dead' | 'hit' | 'blocked' | 'immune';

export interface EnemyContext {
  player: {
    x: number;
    y: number;
    isInvulnerable(): boolean;
    hurt(dmg: number, srcX: number): void;
  };
  spawnOrb(x: number, y: number, vx: number, vy: number, tint: number, dmg: number): void;
  segX0: number;
  segX1: number;
  /** Spawns a minion in the current wave segment (used by Arcane Summoner). */
  spawnMinion?(kind: EnemyKind, x: number): Enemy | null;
  /** Local walkable ground top at X (raised on terrain terraces). */
  groundYAt?(x: number): number;
  /** False over bottomless pits; used for ledge-aware chase and dashes. */
  hasGroundAt?(x: number): boolean;
  onBossPhase?(e: Enemy, phase: number): void;
  onBossShockwave?(e: Enemy, phase: number, dmg: number): void;
  onBossTelegraph?(e: Enemy, kind: 'shockwave'): void;
  onBossTelegraphEnd?(e: Enemy): void;
  onChannelStart?(e: Enemy, x: number, y: number): void;
  onChannelInterrupted?(e: Enemy, x: number, y: number): void;
  onSummonComplete?(e: Enemy, x: number, y: number): void;
  onStrikerDash?(e: Enemy, endX: number): void;
  /** Enemy relic-weapon swing / slam / drop FX (telegraph is drawn by the enemy). */
  onEnemyWeaponFx?(
    e: Enemy,
    event: 'windup' | 'swing' | 'slam' | 'throw' | 'drop' | 'break',
    weaponId: WeaponId,
    dir: number,
  ): void;
  /** Enemy weapon projectile (chakram disc / katana crescent wave). */
  spawnEnemyShot?(
    kind: 'disc' | 'crescent',
    x: number,
    y: number,
    dir: number,
    owner: Enemy,
    weaponId: WeaponId,
  ): void;
}

/* ---------------- Enemy relic-weapon attacks ---------------- */

type WeaponAtkKind = 'slash' | 'sweep' | 'quake' | 'thrust' | 'throw' | 'bossCombo';

interface WeaponAtk {
  kind: WeaponAtkKind;
  /** Base windup in seconds before difficulty attack-rate scaling. */
  windup: number;
  strike: number;
  recover: number;
  range: number;
  lunge: number;
  dmgMul: number;
  radius?: number;
  /** Height of the thrust/slash hit lane. */
  laneH?: number;
}

const WPN_ATK: Record<WeaponId, Partial<Record<EnemyKind, WeaponAtk>>> = {
  katana: {
    brawler: { kind: 'slash', windup: 0.42, strike: 0.18, recover: 0.5, range: 124, lunge: 540, dmgMul: 1.0 },
    striker: { kind: 'slash', windup: 0.34, strike: 0.16, recover: 0.42, range: 130, lunge: 720, dmgMul: 1.05 },
    brute: { kind: 'sweep', windup: 0.6, strike: 0.22, recover: 0.72, range: 178, lunge: 140, dmgMul: 1.12, laneH: 120 },
    boss: { kind: 'bossCombo', windup: 0.6, strike: 0.5, recover: 0.72, range: 150, lunge: 420, dmgMul: 1.0, laneH: 110 },
  },
  maul: {
    brawler: { kind: 'quake', windup: 0.62, strike: 0.2, recover: 0.65, range: 0, lunge: 0, dmgMul: 1.12, radius: 118 },
    striker: { kind: 'quake', windup: 0.5, strike: 0.18, recover: 0.55, range: 0, lunge: 0, dmgMul: 1.0, radius: 112 },
    brute: { kind: 'quake', windup: 0.72, strike: 0.22, recover: 0.8, range: 0, lunge: 0, dmgMul: 1.25, radius: 164 },
    boss: { kind: 'quake', windup: 0.82, strike: 0.24, recover: 0.82, range: 0, lunge: 0, dmgMul: 1.22, radius: 208 },
  },
  lance: {
    brawler: { kind: 'thrust', windup: 0.45, strike: 0.18, recover: 0.5, range: 238, lunge: 640, dmgMul: 1.05, laneH: 48 },
    striker: { kind: 'thrust', windup: 0.4, strike: 0.2, recover: 0.5, range: 262, lunge: 840, dmgMul: 1.1, laneH: 48 },
    brute: { kind: 'thrust', windup: 0.6, strike: 0.22, recover: 0.66, range: 248, lunge: 430, dmgMul: 1.15, laneH: 62 },
    boss: { kind: 'thrust', windup: 0.66, strike: 0.26, recover: 0.72, range: 304, lunge: 560, dmgMul: 1.1, laneH: 76 },
  },
  chakram: {
    brawler: { kind: 'throw', windup: 0.46, strike: 0.15, recover: 0.58, range: 0, lunge: 0, dmgMul: 0.95 },
    striker: { kind: 'throw', windup: 0.4, strike: 0.15, recover: 0.52, range: 0, lunge: 0, dmgMul: 0.95 },
    brute: { kind: 'throw', windup: 0.56, strike: 0.18, recover: 0.68, range: 0, lunge: 0, dmgMul: 1.0 },
    boss: { kind: 'throw', windup: 0.56, strike: 0.2, recover: 0.66, range: 0, lunge: 0, dmgMul: 1.05 },
  },
};

/** Minion kinds that can pick up and swing relic weapons. */
export function canWieldRelic(kind: EnemyKind): boolean {
  return kind === 'brawler' || kind === 'brute' || kind === 'striker' || kind === 'boss';
}

interface KindCfg {
  hp: number;
  speed: number;
  dmg: number;
  tint: number;
  hover: boolean;
  spawnY: number;
}

export const KIND_CFG: Record<EnemyKind, KindCfg> = {
  brawler: { hp: 30, speed: 165, dmg: 8, tint: 0xffab7a, hover: false, spawnY: 600 },
  brute: { hp: 85, speed: 100, dmg: 14, tint: 0xff7d7d, hover: false, spawnY: 586 },
  caster: { hp: 36, speed: 85, dmg: 8, tint: 0xd9a7ff, hover: true, spawnY: 556 },
  striker: { hp: 28, speed: 190, dmg: 11, tint: 0x7df9ff, hover: false, spawnY: 600 },
  summoner: { hp: 52, speed: 76, dmg: 9, tint: 0xff8cff, hover: true, spawnY: 550 },
  construct: { hp: 14, speed: 138, dmg: 5, tint: 0xc7b3ff, hover: false, spawnY: 614 },
  boss: { hp: 280, speed: 115, dmg: 16, tint: 0xffc766, hover: false, spawnY: 567 },
};

/**
 * Canvas dimensions include ENEMY_ART_PAD (10 design px) of transparent air on
 * every side so gear/glows never clip. Body boxes keep their original feet and
 * hit feel; only the offsets account for the extra padding. ENEMY_PAD_PX is
 * the same margin in texture pixels (10 * ENEMY_TEX scale) for HUD overlays.
 */
export const ENEMY_PAD_PX: Record<EnemyKind, number> = {
  brawler: 10,
  brute: 12.2,
  caster: 10,
  striker: 10,
  summoner: 10.6,
  construct: 7.2,
  boss: 17,
};

const BODY: Record<EnemyKind, { w: number; h: number; bw: number; bh: number; ox: number; oy: number }> = {
  brawler: { w: 84, h: 116, bw: 20, bh: 74, ox: 32, oy: 24 },
  brute: { w: 102, h: 142, bw: 26, bh: 92, ox: 38, oy: 33.5 },
  caster: { w: 84, h: 116, bw: 20, bh: 74, ox: 32, oy: 24 },
  striker: { w: 84, h: 116, bw: 20, bh: 74, ox: 32, oy: 24 },
  summoner: { w: 89, h: 123, bw: 20, bh: 74, ox: 32.5, oy: 24.5 },
  construct: { w: 60, h: 84, bw: 18, bh: 52, ox: 21, oy: 15.5 },
  boss: { w: 143, h: 197, bw: 34, bh: 122, ox: 54, oy: 50 },
};

type State = 'chase' | 'windup' | 'strike' | 'channel' | 'recover' | 'stagger' | 'dead';

const MELEE: Record<
  string,
  { windup: number; strike: number; recover: number; cd: number; range: number; lunge: number; dmgMul: number }
> = {
  brawler: { windup: 0.38, strike: 0.2, recover: 0.55, cd: 1.1, range: 72, lunge: 640, dmgMul: 1 },
  brute: { windup: 0.6, strike: 0.22, recover: 0.8, cd: 1.7, range: 108, lunge: 0, dmgMul: 1 },
  strikerDash: { windup: 0.55, strike: 0.3, recover: 0.55, cd: 2.1, range: 60, lunge: 0, dmgMul: 1.15 },
  construct: { windup: 0.34, strike: 0.18, recover: 0.42, cd: 1.35, range: 54, lunge: 380, dmgMul: 1 },
  bossSlam: { windup: 0.8, strike: 0.24, recover: 0.8, cd: 1.5, range: 170, lunge: 0, dmgMul: 1 },
  bossCharge: { windup: 0.5, strike: 0.55, recover: 0.7, cd: 1.4, range: 70, lunge: 680, dmgMul: 1 },
  bossShockwave: { windup: 0.95, strike: 0.2, recover: 0.7, cd: 2.3, range: 0, lunge: 0, dmgMul: 1 },
};

const STRIKER_DASH_SPEED = 1400;
const STRIKER_DASH_DIST = 430;
const SUMMON_CHANNEL_TIME = 2.4;
const GROUND_Y = GROUND_TOP;

export class Enemy extends Phaser.Physics.Arcade.Sprite {
  kind: EnemyKind;
  hp: number;
  maxHp: number;
  dead = false;
  lastSwing = -1;
  lastHitId = -1;
  lastBeamId = 0;
  bossPhase = 1;
  collider?: Phaser.Physics.Arcade.Collider;
  onDeath?: (e: Enemy) => void;

  aiState: State = 'chase';
  private aiT = 0;
  private facing = -1;
  private turnCd = 0;
  private stuckT = 0;
  private attackCd = 1.2;
  private hurtT = 0;
  private strikeDir = 1;
  private attackHitDone = false;
  private strikeKind = '';
  private lastPX = 0;
  private currentAnim = '';
  private bobT = Math.random() * 10;
  private hoverBaseY = 0;
  private bossAttackIdx = 0;
  private bossAttackT = 2.2;
  private rate = 1;
  private windupTotal = 0.4;
  private lastCtx: EnemyContext | null = null;
  private telegraph?: Phaser.GameObjects.Shape;
  private shockTelegraphActive = false;
  private sigilG?: Phaser.GameObjects.Graphics;
  private sigilX = 0;
  private sigilY = GROUND_Y;
  private channelDur = SUMMON_CHANNEL_TIME;
  private dashEndX = 0;
  /** Set while a chase is deliberately halted at a pit lip (not really stuck). */
  private edgeBlocked = false;
  /** Counts down while an enemy is mid-leap over a bottomless gap. */
  private gapJumpT = 0;
  /** True from takeoff until landing so leaps never fall short on slow frames. */
  private leaping = false;

  /* ---------------- Relic weapon runtime ---------------- */
  weaponId: WeaponId | null = null;
  weaponHitsLeft = 0;
  /** Giant Elite / bounty / piñata modifiers applied by the Chaos Director. */
  elite = false;
  frenzyMul = 1;
  /** Web-Striker slow (fraction of move speed removed) and root timers. */
  slowT = 0;
  slowMul = 1;
  rootT = 0;
  private baseRate = 1;
  private weaponHeavyHits = 0;
  private wpnImg?: Phaser.GameObjects.Image;
  private wAtk: WeaponAtk | null = null;
  private wHitCount = 0;
  private wBreakPending = false;

  constructor(
    scene: Phaser.Scene,
    x: number,
    y: number,
    kind: EnemyKind,
    hpMul: number,
    difficulty: DifficultyId = 'standard',
  ) {
    super(scene, x, y, `${kind}-idle`);
    this.kind = kind;
    const cfg = KIND_CFG[kind];
    this.rate = DIFFICULTY_BY_ID[difficulty]?.attackRate ?? 1;
    this.baseRate = this.rate;
    this.maxHp = Math.max(1, Math.round(cfg.hp * hpMul));
    this.hp = this.maxHp;
    this.hoverBaseY = y;

    scene.add.existing(this);
    scene.physics.add.existing(this);
    const b = BODY[kind];
    const body = this.body as Phaser.Physics.Arcade.Body;
    body.setSize(b.bw, b.bh);
    body.setOffset(b.ox, b.oy);
    if (cfg.hover) {
      body.setAllowGravity(false);
    }
    this.setDepth(4);
    // Full-colour archetype art is painted per kind in textures.ts; only hit
    // flashes tint the sprite, so each enemy's gear stays readable in play.
    this.clearTint();
    this.setAlpha(0);
    this.attackCd =
      (kind === 'summoner' ? 1.5 + Math.random() * 0.8 : 0.8 + Math.random() * 0.8) /
      this.rate;
    if (kind === 'boss') this.bossAttackT = 1.8 / this.rate;
    this.scene.tweens.add({ targets: this, alpha: 1, duration: 220 });
  }

  get halfWidth(): number {
    return (this.body as Phaser.Physics.Arcade.Body).width / 2;
  }

  /** Damage carried by thrown relic projectiles (chakram disc / crescent wave). */
  get shotDmg(): number {
    return Math.max(4, Math.round(this.cfg.dmg * (this.kind === 'boss' ? 1.0 : 0.85)));
  }

  private get cfg(): KindCfg {
    return KIND_CFG[this.kind];
  }

  private groundAt(ctx: EnemyContext | null, x: number): number {
    return ctx?.groundYAt?.(x) ?? GROUND_Y;
  }

  /** True when every sampled point between x0 and x1 has solid footing. */
  private groundPathClear(ctx: EnemyContext, x0: number, x1: number): boolean {
    const has = ctx.hasGroundAt;
    if (!has) return true;
    const lo = Math.min(x0, x1);
    const hi = Math.max(x0, x1);
    for (let x = lo; x <= hi; x += 10) {
      if (!has(x)) return false;
    }
    return has(hi);
  }

  /**
   * Probes the footing just ahead of the body in `dir`. Returns the measured
   * gap width from the body edge to the next solid surface (capped at 200) or
   * `gap: false` when the lip is safe.
   */
  private ledgeAhead(
    ctx: EnemyContext,
    dir: number,
  ): { gap: boolean; width: number } {
    const has = ctx.hasGroundAt;
    if (!has) return { gap: false, width: 0 };
    const edgeProbe = this.x + dir * (this.halfWidth + 10);
    if (has(edgeProbe)) return { gap: false, width: 0 };
    for (let d = 8; d <= 200; d += 8) {
      if (has(edgeProbe + dir * d)) return { gap: true, width: d };
    }
    return { gap: true, width: 200 };
  }

  takeHit(dmg: number, knockDir: number, heavy: boolean): HitResult {
    if (this.dead) return 'immune';
    const channeling = this.aiState === 'channel';
    const frontal =
      this.kind === 'brute' &&
      (this.lastPX - this.x) * this.facing > 0;
    if (this.kind === 'brute' && !heavy && frontal) {
      this.aiState = 'stagger';
      this.aiT = 0.2 / this.rate;
      this.setVelocity(knockDir * 90, -60);
      this.hurtT = 0.08;
      this.setTintFill(0x6a9fff);
      this.clearTelegraph();
      return 'blocked';
    }
    this.hp -= dmg;
    this.hurtT = 0.1;
    this.setTintFill(0xffffff);
    const kbBase = this.kind === 'boss' ? 140 : this.kind === 'brute' ? 175 : 250;
    this.setVelocity(knockDir * kbBase * (heavy ? 1.75 : 1), -170);
    this.aiState = 'stagger';
    this.aiT = heavy ? 0.55 : 0.3;
    this.clearTelegraph();
    // Disarm loop: two heavy staggers knock a relic weapon out of minion hands.
    if (
      heavy &&
      this.weaponId &&
      this.kind !== 'boss' &&
      !this.dead &&
      this.hp > 0
    ) {
      this.weaponHeavyHits++;
      if (this.weaponHeavyHits >= 2) this.dropWeapon(this.lastCtx, false);
    }
    if (this.hp <= 0) {
      this.clearSigil();
      this.die();
      return 'dead';
    }
    if (channeling) this.interruptChannel();
    if (this.kind === 'boss') this.checkBossPhase();
    return 'hit';
  }

  private checkBossPhase(): void {
    if (this.kind !== 'boss' || this.dead) return;
    const frac = this.hp / Math.max(1, this.maxHp);
    const raw = frac <= 0.33 ? 3 : frac <= 0.66 ? 2 : 1;
    // Step through each phase even after a huge burst (keeps the multi-phase show).
    const next = Math.min(raw, this.bossPhase + 1);
    if (next <= this.bossPhase) return;
    this.bossPhase = next;
    this.clearTelegraph();
    this.aiState = 'stagger';
    this.aiT = 0.9;
    this.setVelocityX(0);
    this.bossAttackIdx = 0;
    this.bossAttackT = (next >= 3 ? 0.8 : 1.1) / this.rate;
    sound.bossRoar();
    this.lastCtx?.onBossPhase?.(this, next);
  }

  private die(): void {
    this.dead = true;
    this.aiState = 'dead';
    if (this.weaponId) this.dropWeapon(this.lastCtx, false);
    this.clearTelegraph();
    this.clearSigil();
    this.collider?.destroy();
    this.collider = undefined;
    const body = this.body as Phaser.Physics.Arcade.Body;
    this.setVelocity(0, -260);
    body.enable = false;
    this.scene.tweens.add({
      targets: this,
      alpha: 0,
      duration: 280,
      onComplete: () => this.destroy(),
    });
    this.onDeath?.(this);
  }

  destroy(fromScene?: boolean): void {
    this.wpnImg?.destroy();
    this.wpnImg = undefined;
    this.clearTelegraph();
    this.clearSigil();
    super.destroy(fromScene);
  }

  /* ---------------- Relic weapon methods ---------------- */

  canWieldWeapon(): boolean {
    return canWieldRelic(this.kind) && !this.dead;
  }

  /** Equips a relic weapon (from a crate drop, pickup, or boss phase). */
  giveWeapon(id: WeaponId): void {
    const def = WEAPON_BY_ID[id];
    this.weaponId = id;
    this.weaponHitsLeft = def.maxHits;
    this.weaponHeavyHits = 0;
    this.wAtk = null;
    this.wHitCount = 0;
    this.wpnImg?.destroy();
    this.wpnImg = this.scene.add
      .image(this.x, this.y, def.tex)
      .setDepth(4.65)
      .setScale(0.86);
    this.updateWeaponVisual();
  }

  /** Drops or breaks the current weapon; `broke` suppresses the pickup drop. */
  private dropWeapon(ctx: EnemyContext | null, broke: boolean): void {
    const id = this.weaponId;
    if (!id) return;
    this.weaponId = null;
    this.weaponHitsLeft = 0;
    this.weaponHeavyHits = 0;
    this.wAtk = null;
    this.wHitCount = 0;
    this.wBreakPending = false;
    this.wpnImg?.destroy();
    this.wpnImg = undefined;
    ctx?.onEnemyWeaponFx?.(this, broke ? 'break' : 'drop', id, this.facing);
  }

  /** Web-Striker tether zones: slows movement, then roots briefly. */
  applyCrowdControl(slow: number, slowTime: number, root: number): void {
    if (this.dead) return;
    if (root > 0) this.rootT = Math.max(this.rootT, root);
    if (slow > 0 && slowTime > 0) {
      this.slowT = Math.max(this.slowT, slowTime);
      this.slowMul = Math.min(this.slowMul, 1 - Phaser.Math.Clamp(slow, 0, 0.75));
    }
  }

  /** Difficulty frenzy (Chaos event) scales attack cadence without compounding. */
  setFrenzy(mul: number): void {
    if (this.frenzyMul === mul) return;
    this.frenzyMul = mul;
    this.rate = this.baseRate * mul;
  }

  /** Giant Elite: buffs HP, size and worth; used by the Giant Elite event. */
  makeElite(hpMul = 3, scaleUp = 1.34): void {
    if (this.elite) return;
    this.elite = true;
    this.maxHp = Math.round(this.maxHp * hpMul);
    this.hp = this.maxHp;
    this.setScale(scaleUp);
  }

  private weaponAtk(): WeaponAtk | null {
    if (!this.weaponId || !this.wAtk) {
      this.wAtk = this.weaponId ? WPN_ATK[this.weaponId][this.kind] ?? null : null;
    }
    return this.wAtk;
  }

  /** Windup + color-coded telegraph for the equipped relic weapon. */
  private beginWeaponWindup(ctx: EnemyContext): void {
    const atk = this.weaponAtk();
    const def = this.weaponId ? WEAPON_BY_ID[this.weaponId] : null;
    if (!atk || !def) return;
    this.aiState = 'windup';
    this.strikeKind = 'weapon';
    this.windupTotal = atk.windup / this.rate;
    this.aiT = this.windupTotal;
    this.attackHitDone = false;
    this.wHitCount = 0;
    this.strikeDir = Math.sign(ctx.player.x - this.x) || this.facing;
    this.setVelocityX(0);
    this.clearTelegraph();
    const col = def.color;
    const S = this.scene;
    if (atk.kind === 'quake') {
      this.telegraph = S.add
        .circle(this.x, this.y + 22, atk.radius ?? 120, col, 0.12)
        .setStrokeStyle(3, col, 0.9)
        .setDepth(2);
    } else if (atk.kind === 'slash' || atk.kind === 'sweep' || atk.kind === 'bossCombo') {
      this.telegraph = S.add
        .rectangle(
          this.x + this.strikeDir * (atk.range * 0.5),
          this.y - 16,
          atk.range,
          atk.kind === 'sweep' ? 72 : 34,
          col,
          0.14,
        )
        .setStrokeStyle(3, col, 0.9)
        .setDepth(2);
    } else if (atk.kind === 'thrust') {
      this.telegraph = S.add
        .rectangle(
          this.x + this.strikeDir * (atk.range * 0.5),
          this.y - 20,
          atk.range,
          16,
          col,
          0.2,
        )
        .setStrokeStyle(2, 0xffffff, 0.75)
        .setDepth(2);
    } else {
      // throw: landing marker at the turnaround point
      this.telegraph = S.add
        .circle(this.x + this.strikeDir * 250, this.y - 24, 28, col, 0.12)
        .setStrokeStyle(3, col, 0.9)
        .setDepth(2);
    }
    ctx.onEnemyWeaponFx?.(this, 'windup', def.id, this.strikeDir);
  }

  private executeWeaponAttack(ctx: EnemyContext): void {
    const atk = this.weaponAtk();
    const def = this.weaponId ? WEAPON_BY_ID[this.weaponId] : null;
    if (!atk || !def) {
      this.aiState = 'recover';
      this.aiT = 0.4 / this.rate;
      return;
    }
    this.wHitCount = 0;
    this.wAtk = atk;
    this.strikeKind = 'weapon';
    this.attackHitDone = false;
    if (atk.kind === 'throw') {
      this.clearTelegraph();
      this.setVelocityX(0);
      const shots = this.kind === 'boss' && this.bossPhase >= 2 ? 2 : 1;
      for (let i = 0; i < shots; i++) {
        ctx.spawnEnemyShot?.(
          'disc',
          this.x + this.strikeDir * (26 + i * 10),
          this.y - 24 - i * 16,
          this.strikeDir,
          this,
          def.id,
        );
      }
      this.wSwingHeld(ctx);
      if (this.wBreakPending) {
        this.wBreakPending = false;
        this.dropWeapon(ctx, true);
      }
      this.aiState = 'recover';
      this.aiT = atk.recover / this.rate;
      ctx.onEnemyWeaponFx?.(this, 'throw', def.id, this.strikeDir);
      return;
    }
    this.aiState = 'strike';
    this.aiT = atk.strike;
    this.setVelocityX(this.strikeDir * atk.lunge);
    ctx.onEnemyWeaponFx?.(this, atk.kind === 'quake' ? 'slam' : 'swing', def.id, this.strikeDir);
  }

  /** Durability cost for one weapon swing; breaks at zero (deferred to strike end). */
  private wSwingHeld(ctx: EnemyContext): void {
    void ctx;
    if (this.weaponId && this.weaponHitsLeft > 0) {
      this.weaponHitsLeft--;
      if (this.weaponHitsLeft <= 0) this.wBreakPending = true;
    }
  }

  private updateWeaponStrike(ctx: EnemyContext): void {
    const atk = this.wAtk;
    const def = this.weaponId ? WEAPON_BY_ID[this.weaponId] : null;
    if (!atk) {
      this.aiT = 0;
      return;
    }
    const p = ctx.player;
    const dx = p.x - this.x;
    const adx = Math.abs(dx);
    const dy = Math.abs(p.y - this.y);
    const inFront = dx === 0 || Math.sign(dx) === this.strikeDir || adx < 24;
    const phaseMul = this.kind === 'boss' && this.bossPhase >= 3 ? 1.12 : 1;
    const dmg = Math.round(atk.dmgMul * this.cfg.dmg * phaseMul);
    const canHit = !ctx.player.isInvulnerable();

    if (atk.kind === 'quake') {
      if (!this.attackHitDone && this.aiT <= atk.strike * 0.65) {
        this.attackHitDone = true;
        const r = atk.radius ?? 120;
        if (Math.abs(dx) < r && dy < 130 && canHit) p.hurt(dmg, this.x);
        const ring = this.scene.add
          .circle(this.x, this.y + 20, 16)
          .setStrokeStyle(5, (def?.color ?? 0xffffff) >>> 0, 0.95)
          .setDepth(6)
          .setBlendMode(Phaser.BlendModes.ADD);
        this.scene.tweens.add({
          targets: ring,
          scale: r / 16,
          alpha: 0,
          duration: 300,
          ease: 'Cubic.easeOut',
          onComplete: () => ring.destroy(),
        });
      }
      return;
    }
    if (atk.kind === 'bossCombo') {
      // Two chained cuts + a crescent wave on the second cut.
      if (!this.attackHitDone && this.aiT <= atk.strike * 0.72) {
        if (inFront && adx < atk.range && dy < (atk.laneH ?? 100) && canHit) {
          p.hurt(dmg, this.x);
          this.attackHitDone = true;
        }
        this.wHitCount = 1;
      }
      if (this.wHitCount === 1 && this.aiT <= atk.strike * 0.38) {
        this.wHitCount = 2;
        this.attackHitDone = false;
        if (def) {
          ctx.spawnEnemyShot?.(
            'crescent',
            this.x + this.strikeDir * 34,
            this.y - 26,
            this.strikeDir,
            this,
            def.id,
          );
          this.wSwingHeld(ctx);
        }
      }
      if (!this.attackHitDone && this.wHitCount === 2 && this.aiT <= atk.strike * 0.3) {
        if (inFront && adx < atk.range + 40 && dy < (atk.laneH ?? 100) + 16 && canHit) {
          p.hurt(Math.round(dmg * 1.25), this.x);
          this.attackHitDone = true;
        }
      }
      return;
    }
    // slash / sweep / thrust: one active hit window at the start of the strike.
    if (!this.attackHitDone && this.aiT > atk.strike * 0.3) {
      const lane = atk.laneH ?? 92;
      if (inFront && adx < atk.range && dy < lane && canHit) {
        p.hurt(dmg, this.x);
        this.attackHitDone = true;
      }
    }
  }

  /** Keeps the drawn weapon sprite glued to the enemy's hand. */
  private updateWeaponVisual(): void {
    const img = this.wpnImg;
    if (!img) return;
    if (!this.weaponId || this.dead) {
      img.setVisible(false);
      return;
    }
    img.setVisible(true);
    const dir = this.aiState === 'windup' || this.aiState === 'strike' ? this.strikeDir : this.facing;
    let ang = dir > 0 ? -32 : 32;
    if (this.aiState === 'windup') {
      const t = 1 - Math.max(0, this.aiT) / Math.max(0.01, this.windupDur());
      ang += dir * -46 * t;
    } else if (this.aiState === 'strike') {
      ang += dir * 86;
    }
    img
      .setPosition(this.x + dir * 22, this.y - 12)
      .setFlipX(dir < 0)
      .setAngle(ang)
      .setAlpha(this.aiState === 'stagger' ? 0.55 : 1);
  }

  private clearTelegraph(): void {
    this.telegraph?.destroy();
    this.telegraph = undefined;
    if (this.shockTelegraphActive) {
      this.shockTelegraphActive = false;
      this.lastCtx?.onBossTelegraphEnd?.(this);
    }
  }

  private clearSigil(): void {
    this.sigilG?.destroy();
    this.sigilG = undefined;
  }

  private beginWindup(kind: string, windup: number, ctx: EnemyContext): void {
    this.aiState = 'windup';
    this.windupTotal = windup / this.rate;
    this.aiT = this.windupTotal;
    this.strikeKind = kind;
    this.attackHitDone = false;
    this.strikeDir = Math.sign(ctx.player.x - this.x) || this.facing;
    this.setVelocityX(0);

    if (kind === 'bossSlam') {
      const rad = MELEE.bossSlam.range;
      this.telegraph = this.scene.add
        .circle(this.x, this.y - 30, rad, 0xff4d4d, 0.1)
        .setStrokeStyle(3, 0xff6b6b, 0.8)
        .setDepth(1);
    } else if (kind === 'bolt') {
      this.telegraph = this.scene.add
        .circle(this.x + this.strikeDir * 22, this.y - 24, 18, 0xd9a7ff, 0.25)
        .setStrokeStyle(2, 0xe9ccff, 0.9)
        .setDepth(1);
    } else if (kind === 'strikerDash') {
      // Pick the horizontal lane direction with enough room inside the segment.
      const room = (dir: number): number =>
        Math.max(0, Math.min(STRIKER_DASH_DIST, dir > 0 ? ctx.segX1 - 24 - this.x : this.x - (ctx.segX0 + 24)));
      if (room(this.strikeDir) < 120 && room(-this.strikeDir) > room(this.strikeDir)) {
        this.strikeDir = -this.strikeDir;
      }
      const travel = Math.min(STRIKER_DASH_DIST, room(this.strikeDir));
      // Never let the dash lane run off a ledge into a bottomless pit: truncate
      // the travel at the last continuous footing sample.
      let dashTravel = travel;
      if (ctx.hasGroundAt) {
        let safe = 0;
        for (let d = 16; d <= travel; d += 8) {
          if (!ctx.hasGroundAt(this.x + this.strikeDir * d)) break;
          safe = d;
        }
        dashTravel = Math.min(travel, safe);
      }
      this.dashEndX = this.x + this.strikeDir * dashTravel;
      const midX = this.x + (this.strikeDir * dashTravel) / 2;
      this.telegraph = this.scene.add
        .rectangle(midX, this.y - 18, Math.max(24, dashTravel), 20, 0x7df9ff, 0.12)
        .setStrokeStyle(2, 0xd8ffff, 0.85)
        .setDepth(1);
    } else if (kind === 'bossShockwave') {
      this.telegraph = this.scene.add
        .circle(this.x, this.y + 68, 70, 0xffd34d, 0.12)
        .setStrokeStyle(4, 0xffb347, 0.9)
        .setDepth(2);
      this.shockTelegraphActive = true;
      ctx.onBossTelegraph?.(this, 'shockwave');
    }
  }

  private fireBolt(ctx: EnemyContext): void {
    const px = ctx.player.x;
    const py = ctx.player.y - 30;
    const sx = this.x + this.facing * 20;
    const sy = this.y - (this.kind === 'boss' ? 60 : 30);
    const dx = px - sx;
    const dy = py - sy;
    const len = Math.hypot(dx, dy) || 1;
    const spd = this.kind === 'boss' ? 340 + (this.bossPhase - 1) * 24 : 300;
    ctx.spawnOrb(sx, sy, (dx / len) * spd, (dy / len) * spd, this.cfg.tint, this.cfg.dmg);
    sound.orb();
  }

  private fireVolley(ctx: EnemyContext): void {
    const px = ctx.player.x;
    const py = ctx.player.y - 30;
    const sx = this.x;
    const sy = this.y - 60;
    const base = Math.atan2(py - sy, px - sx);
    const offsets =
      this.bossPhase >= 2 ? [-0.42, -0.21, 0, 0.21, 0.42] : [-0.28, 0, 0.28];
    const speed = this.bossPhase >= 3 ? 360 : 320;
    for (const off of offsets) {
      const a = base + off;
      ctx.spawnOrb(sx, sy, Math.cos(a) * speed, Math.sin(a) * speed, 0xffc766, this.cfg.dmg);
    }
    sound.orb();
  }

  private tryMeleeHit(ctx: EnemyContext, cfg: (typeof MELEE)[string]): void {
    if (this.attackHitDone || ctx.player.isInvulnerable()) return;
    const dx = ctx.player.x - this.x;
    const dy = ctx.player.y - this.y;
    const adx = Math.abs(dx);
    const phaseMul = this.kind === 'boss' && this.bossPhase >= 3 ? 1.15 : 1;
    const dmg = Math.round(cfg.dmgMul * this.cfg.dmg * phaseMul);
    if (this.strikeKind === 'bossSlam') {
      if (adx < cfg.range && Math.abs(dy) < 130) {
        ctx.player.hurt(dmg, this.x);
        this.attackHitDone = true;
      }
      return;
    }
    if (this.strikeKind === 'bossCharge') {
      if (adx < cfg.range && Math.abs(dy) < 90) {
        ctx.player.hurt(dmg, this.x);
        this.attackHitDone = true;
      }
      return;
    }
    if (this.strikeKind === 'strikerDash') {
      if (adx < cfg.range && Math.abs(dy) < 98) {
        ctx.player.hurt(dmg, this.x);
        this.attackHitDone = true;
      }
      return;
    }
    const inFront = dx === 0 || Math.sign(dx) === this.strikeDir;
    if (inFront && adx < cfg.range && Math.abs(dy) < 110) {
      ctx.player.hurt(dmg, this.x);
      this.attackHitDone = true;
    }
  }

  private beginChannel(ctx: EnemyContext): void {
    this.aiState = 'channel';
    this.channelDur = SUMMON_CHANNEL_TIME / this.rate;
    this.aiT = this.channelDur;
    this.setVelocityX(0);
    this.sigilX = Phaser.Math.Clamp(
      ctx.player.x,
      ctx.segX0 + 48,
      ctx.segX1 - 48,
    );
    this.sigilY = this.groundAt(ctx, this.sigilX);
    this.sigilG = this.scene.add.graphics().setDepth(2);
    this.drawSigil();
    sound.summon();
    ctx.onChannelStart?.(this, this.sigilX, this.sigilY);
  }

  private drawSigil(): void {
    const g = this.sigilG;
    if (!g) return;
    const p = 1 - Math.max(0, this.aiT) / Math.max(0.01, this.channelDur);
    const cx = this.sigilX;
    const gy = this.sigilY - 6;
    const pulse = 0.5 + 0.5 * Math.sin(this.bobT * 9);
    g.clear();
    // Ground warning pool.
    g.fillStyle(0xff8cff, 0.1 + p * 0.16);
    g.fillEllipse(cx, gy, 132, 36);
    g.lineStyle(3, 0xffb8ff, 0.5 + p * 0.4);
    g.strokeEllipse(cx, gy, 132, 36);
    g.lineStyle(2, 0xff8cff, 0.75);
    g.strokeEllipse(cx, gy, 88, 24);
    // Rotating spokes.
    const spin = this.bobT * 2.2;
    g.lineStyle(2, 0xffe0ff, 0.6);
    for (let i = 0; i < 4; i++) {
      const a = spin + (i * Math.PI) / 2;
      g.lineBetween(
        cx + Math.cos(a) * 24,
        gy + Math.sin(a) * 7,
        cx + Math.cos(a) * 60,
        gy + Math.sin(a) * 16,
      );
    }
    // Rune diamonds.
    for (const dx of [-46, 0, 46]) {
      g.fillStyle(0xffffff, 0.45 + pulse * 0.35);
      g.fillTriangle(cx + dx - 5, gy - 8, cx + dx, gy - 16, cx + dx + 5, gy - 8);
      g.fillTriangle(cx + dx - 5, gy - 8, cx + dx, gy, cx + dx + 5, gy - 8);
    }
    // Rising channel beam shows how close the summon is to completing.
    const h = 36 + p * 150;
    g.fillStyle(0xff8cff, 0.14 + p * 0.14);
    g.fillRect(cx - 5, this.sigilY - h, 10, h);
    g.fillStyle(0xffffff, 0.35 + p * 0.3);
    g.fillRect(cx - 1.5, this.sigilY - h, 3, h);
  }

  private completeChannel(ctx: EnemyContext): void {
    const x = this.sigilX;
    this.clearSigil();
    const left = Phaser.Math.Clamp(x - 40, ctx.segX0 + 22, ctx.segX1 - 22);
    const right = Phaser.Math.Clamp(x + 40, ctx.segX0 + 22, ctx.segX1 - 22);
    ctx.spawnMinion?.('construct', left);
    ctx.spawnMinion?.('construct', right);
    ctx.onSummonComplete?.(this, x, this.sigilY);
    this.aiState = 'recover';
    this.aiT = 0.6 / this.rate;
    this.attackCd = this.nextAttackDelay() / this.rate;
  }

  private interruptChannel(): void {
    const x = this.sigilX;
    this.clearSigil();
    this.attackCd = 2.8 / this.rate;
    this.lastCtx?.onChannelInterrupted?.(this, x, this.sigilY);
  }

  private nextAttackDelay(): number {
    switch (this.kind) {
      case 'boss':
        return this.bossPhase >= 3 ? 1.6 : this.bossPhase === 2 ? 2.15 : 2.75;
      case 'brute':
        return 1.7;
      case 'caster':
        return 1.1;
      case 'striker':
        return 2.1;
      case 'summoner':
        return 4.4;
      case 'construct':
        return 1.35;
      default:
        return 1.1;
    }
  }

  update(dt: number, ctx: EnemyContext): void {
    if (this.dead) return;
    this.lastCtx = ctx;
    const body = this.body as Phaser.Physics.Arcade.Body;
    this.lastPX = ctx.player.x;
    if (this.slowT > 0) {
      this.slowT -= dt;
      if (this.slowT <= 0) this.slowMul = 1;
    }
    const rooted = this.rootT > 0;
    if (rooted) this.rootT = Math.max(0, this.rootT - dt);
    this.aiT -= rooted ? 0 : dt;
    this.attackCd -= rooted ? 0 : dt;
    this.bobT += dt;
    this.turnCd -= dt;
    this.gapJumpT = Math.max(0, this.gapJumpT - dt);
    this.edgeBlocked = false;

    if (this.hurtT > 0) {
      this.hurtT -= dt;
      if (this.hurtT <= 0) this.clearTint();
    }

    if (this.cfg.hover) {
      this.y = this.hoverBaseY + Math.sin(this.bobT * 2.4) * 9;
      body.setVelocityY(0);
    }

    if (this.aiState === 'chase' && this.turnCd <= 0) {
      const want = ctx.player.x >= this.x ? 1 : -1;
      if (want !== this.facing) {
        this.facing = want;
        this.turnCd = this.kind === 'brute' ? 0.45 : 0.15;
      }
    }
    this.flipX = this.facing < 0;

    switch (this.aiState) {
      case 'chase':
        this.updateChase(dt, ctx);
        break;
      case 'windup': {
        if (this.telegraph) {
          const t = 1 - Math.max(0, this.aiT) / Math.max(0.001, this.windupDur());
          if (this.strikeKind === 'strikerDash') {
            this.telegraph.setAlpha(0.25 + t * 0.65);
            (this.telegraph as Phaser.GameObjects.Rectangle).setFillStyle(
              0x7df9ff,
              0.1 + t * 0.26,
            );
          } else if (this.strikeKind === 'bossShockwave') {
            this.telegraph.setScale(1 + t * 1.9).setAlpha(0.32 + 0.58 * t);
          } else if (this.strikeKind === 'weapon') {
            this.telegraph.setAlpha(0.3 + t * 0.62);
            if (this.weaponAtk()?.kind === 'quake') {
              this.telegraph.setScale(1.14 - t * 0.14);
            }
          } else {
            this.telegraph.setScale(1.35 - t * 0.35);
            this.telegraph.setAlpha(0.1 + t * 0.12);
          }
        }
        if (this.aiT <= 0) this.executeAttack(ctx);
        break;
      }
      case 'strike': {
        if (this.strikeKind === 'weapon') {
          this.updateWeaponStrike(ctx);
          if (this.aiT <= 0) {
            this.clearTelegraph();
            this.aiState = 'recover';
            this.aiT = (this.wAtk?.recover ?? 0.5) / this.rate;
            this.setVelocityX(0);
            if (this.wBreakPending) {
              this.wBreakPending = false;
              this.dropWeapon(ctx, true);
            }
          }
          break;
        }
        const cfg = MELEE[this.strikeKind];
        if (this.strikeKind === 'strikerDash') {
          this.tryMeleeHit(ctx, cfg);
          const passed =
            (this.x - this.dashEndX) * this.strikeDir >= 0;
          if (passed) {
            this.x = this.dashEndX;
            this.setVelocityX(0);
            this.aiT = Math.min(this.aiT, 0);
          }
        } else if (cfg && this.aiT > cfg.strike - 0.15) {
          this.tryMeleeHit(ctx, cfg);
        }
        if (this.aiT <= 0) {
          this.clearTelegraph();
          this.aiState = 'recover';
          this.aiT = (cfg ? cfg.recover : 0.5) / this.rate;
          this.setVelocityX(0);
        }
        break;
      }
      case 'channel':
        this.setVelocityX(0);
        this.drawSigil();
        if (this.aiT <= 0) this.completeChannel(ctx);
        break;
      case 'recover':
        if (this.aiT <= 0) {
          this.aiState = 'chase';
          this.attackCd = this.nextAttackDelay() / this.rate;
        }
        break;
      case 'stagger': {
        body.setVelocityX(body.velocity.x * Math.max(0, 1 - 6 * dt));
        if (this.aiT <= 0) this.aiState = 'chase';
        break;
      }
    }

    this.unstuckRescue(dt, ctx, body);
    this.updateAnim(body);
    this.updateWeaponVisual();
    if (rooted) body.setVelocityX(0);
    else if (this.slowT > 0 && this.slowMul < 1) body.setVelocityX(body.velocity.x * this.slowMul);
  }

  private unstuckRescue(
    dt: number,
    ctx: EnemyContext,
    body: Phaser.Physics.Arcade.Body,
  ): void {
    if (this.y > 780) {
      // Ground enemies knocked or chased into a bottomless pit fall out of the
      // arena: they die where they fell (coins drop at the rim) instead of
      // being teleported back to the fight. Hoverers/bosses keep the rescue.
      if (!this.cfg.hover && this.kind !== 'boss') {
        this.hp = 0;
        this.die();
        return;
      }
    }
    if (this.y > 780 || this.x < -60 || this.x > ARENA_W - 60) {
      const nx = Phaser.Math.Clamp(
        ctx.player.x + Phaser.Math.Between(-90, 90),
        ctx.segX0,
        ctx.segX1,
      );
      const gy = this.groundAt(ctx, nx);
      const spawnY = this.cfg.hover
        ? this.cfg.spawnY
        : this.cfg.spawnY - (GROUND_TOP - gy);
      this.x = nx;
      this.y = spawnY;
      this.hoverBaseY = spawnY;
      body.setVelocity(0, 0);
      this.clearSigil();
      this.aiState = 'chase';
      this.stuckT = 0;
      return;
    }

    const adx = Math.abs(ctx.player.x - this.x);
    let wantsMove = true;
    if (this.kind === 'brawler') wantsMove = adx > 95;
    else if (this.kind === 'brute') wantsMove = adx > 115;
    else if (this.kind === 'caster') wantsMove = adx > 340 || adx < 180;
    else if (this.kind === 'striker') wantsMove = adx > 170;
    else if (this.kind === 'summoner') wantsMove = adx > 400 || adx < 230;
    else if (this.kind === 'construct') wantsMove = adx > 70;

    const chasing = this.aiState === 'chase' && wantsMove;
    const slow = Math.abs(body.velocity.x) < 14;
    const walled =
      body.blocked.left ||
      body.blocked.right ||
      body.touching.left ||
      body.touching.right;
    // Waiting at a pit lip for the hero is deliberate positioning, not a stuck
    // enemy: don't let the unstick shove teleport it into the hole.
    if (chasing && (slow || walled) && !this.edgeBlocked) this.stuckT += dt;
    else this.stuckT = 0;

    if (this.stuckT > 0.9) {
      this.x = Phaser.Math.Clamp(
        this.x + this.facing * 70,
        ctx.segX0,
        ctx.segX1,
      );
      body.setVelocityX(this.facing * this.cfg.speed * 1.7);
      this.stuckT = 0;
    }
  }

  private windupDur(): number {
    if (this.strikeKind === 'bolt') return 0.6 / this.rate;
    if (this.strikeKind === 'volley') return (this.bossPhase >= 2 ? 0.5 : 0.55) / this.rate;
    return this.windupTotal;
  }

  private updateChase(dt: number, ctx: EnemyContext): void {
    const dx = ctx.player.x - this.x;
    const adx = Math.abs(dx);
    const moveDir = Math.sign(dx) || this.facing;
    const body = this.body as Phaser.Physics.Arcade.Body;

    if (this.kind === 'caster') {
      let mv = 0;
      if (adx > 320) mv = moveDir;
      else if (adx < 200) mv = -moveDir;
      body.setVelocityX(mv * this.cfg.speed);
      if (this.attackCd <= 0 && adx < 460) {
        this.beginWindup('bolt', 0.6, ctx);
      }
      return;
    }

    if (this.kind === 'summoner') {
      let mv = 0;
      if (adx > 400) mv = moveDir;
      else if (adx < 230) mv = -moveDir;
      body.setVelocityX(mv * this.cfg.speed);
      if (this.attackCd <= 0 && adx < 640) {
        this.beginChannel(ctx);
      }
      return;
    }

    if (this.kind === 'boss') {
      this.bossAttackT -= dt;
      const spd =
        this.cfg.speed *
        (this.bossPhase >= 3 ? 1.35 : this.bossPhase === 2 ? 1.15 : 1);
      body.setVelocityX(moveDir * spd);
      if (this.bossAttackT <= 0 && adx < 600) {
        // Armed bosses alternate relic combos with their native kit every phase.
        if (this.weaponId && this.weaponAtk() && this.bossAttackIdx % 2 === 0) {
          this.bossAttackIdx++;
          this.beginWeaponWindup(ctx);
          this.bossAttackT = this.nextAttackDelay() / this.rate;
          sound.bossRoar();
          return;
        }
        const cycles: Record<number, string[]> = {
          1: ['bossSlam', 'volley', 'bossCharge'],
          2: ['bossShockwave', 'bossSlam', 'bossCharge', 'volley'],
          3: ['bossShockwave', 'bossCharge', 'bossSlam', 'volley', 'bossShockwave'],
        };
        const cycle = cycles[this.bossPhase] ?? cycles[1];
        const pick = cycle[this.bossAttackIdx % cycle.length];
        this.bossAttackIdx++;
        if (pick === 'volley') {
          this.beginWindup('volley', this.bossPhase >= 2 ? 0.5 : 0.55, ctx);
        } else {
          const m = MELEE[pick];
          this.beginWindup(pick, m.windup, ctx);
        }
        this.bossAttackT = this.nextAttackDelay() / this.rate;
        if (pick === 'bossSlam' || pick === 'bossShockwave') sound.bossRoar();
      }
      return;
    }

    const range =
      this.kind === 'brute'
        ? 85
        : this.kind === 'construct'
          ? 48
          : this.kind === 'striker'
            ? 170
            : 62;
    const trigger =
      this.kind === 'brute'
        ? 100
        : this.kind === 'construct'
          ? 58
          : this.kind === 'striker'
            ? 300
            : 74;
    const grounded = body.blocked.down || body.touching.down;
    if (this.leaping && grounded) this.leaping = false;

    // Mid-leap over a pit: keep carrying momentum toward the hero until landing.
    if ((this.leaping || this.gapJumpT > 0) && !grounded) {
      body.setVelocityX(moveDir * Math.max(this.cfg.speed * 1.55, 268));
      return;
    }

    let vx = 0;
    if (adx > range) {
      const ledge = this.ledgeAhead(ctx, moveDir);
      if (!ledge.gap) {
        vx = moveDir * this.cfg.speed;
      } else if (grounded && ledge.width <= 170) {
        // Short pit: hop it with a boosted leap so the chase stays on the hero.
        body.setVelocityY(-830);
        this.gapJumpT = 0.95;
        this.leaping = true;
        vx = moveDir * Math.max(this.cfg.speed * 1.55, 268);
        this.edgeBlocked = false;
      } else if (grounded) {
        // Too wide to clear: brake at the lip and wait for the hero to return.
        vx = 0;
        this.edgeBlocked = true;
        this.stuckT = 0;
      } else if (this.gapJumpT > 0) {
        vx = moveDir * Math.max(this.cfg.speed * 1.55, 268);
      } else {
        vx = moveDir * this.cfg.speed;
      }
    }
    body.setVelocityX(vx);

    // Armed minions lead with their relic weapon instead of bare fists.
    if (this.weaponId && this.weaponAtk() && this.attackCd <= 0) {
      const wk = this.weaponAtk()!.kind;
      const wTrig =
        wk === 'throw' ? 500 : wk === 'thrust' ? 300 : wk === 'quake' ? 148 : 150;
      if (adx < wTrig) {
        if (!this.groundPathClear(ctx, this.x, ctx.player.x)) return;
        this.beginWeaponWindup(ctx);
        return;
      }
    }
    if (this.attackCd <= 0 && adx < trigger) {
      // Never start a strike/dash across a bottomless pit: wait for solid ground.
      if (!this.groundPathClear(ctx, this.x, ctx.player.x)) return;
      const swingKind =
        this.kind === 'striker'
          ? 'strikerDash'
          : this.kind === 'construct'
            ? 'construct'
            : this.kind;
      this.beginWindup(swingKind, MELEE[swingKind].windup, ctx);
    }
  }

  private executeAttack(ctx: EnemyContext): void {
    switch (this.strikeKind) {
      case 'bolt':
        this.fireBolt(ctx);
        this.aiState = 'recover';
        this.aiT = 0.5 / this.rate;
        break;
      case 'volley':
        this.fireVolley(ctx);
        this.aiState = 'recover';
        this.aiT = 0.8 / this.rate;
        break;
      case 'strikerDash': {
        const cfg = MELEE.strikerDash;
        this.aiState = 'strike';
        this.aiT = cfg.strike;
        this.setVelocityX(this.strikeDir * STRIKER_DASH_SPEED);
        sound.striker();
        this.lastCtx?.onStrikerDash?.(this, this.dashEndX);
        break;
      }
      case 'bossShockwave': {
        const dmg = Math.round(this.cfg.dmg * (this.bossPhase >= 3 ? 1.15 : 1));
        this.clearTelegraph();
        this.lastCtx?.onBossShockwave?.(this, this.bossPhase, dmg);
        this.aiState = 'recover';
        this.aiT = MELEE.bossShockwave.recover / this.rate;
        this.setVelocityX(0);
        break;
      }
      case 'weapon':
        this.executeWeaponAttack(ctx);
        break;
      case 'brawler':
      case 'brute':
      case 'construct':
      case 'bossSlam':
      case 'bossCharge': {
        const cfg = MELEE[this.strikeKind];
        this.aiState = 'strike';
        this.aiT = cfg.strike;
        if (cfg.lunge > 0) {
          const mul = this.kind === 'boss' && this.bossPhase >= 3 ? 1.15 : 1;
          this.setVelocityX(this.strikeDir * cfg.lunge * mul);
        } else {
          this.setVelocityX(0);
        }
        break;
      }
      default:
        this.aiState = 'recover';
        this.aiT = 0.4 / this.rate;
        break;
    }
  }

  private updateAnim(body: Phaser.Physics.Arcade.Body): void {
    const vx = Math.abs(body.velocity.x);
    let anim = `${this.kind}-idle`;
    if (
      this.aiState === 'windup' ||
      this.aiState === 'stagger' ||
      this.aiState === 'channel'
    ) {
      anim = `${this.kind}-windup`;
    } else if (vx > 30) {
      if (this.currentAnim !== `${this.kind}-run`) {
        this.anims.play(`${this.kind}-run`);
        this.currentAnim = `${this.kind}-run`;
      }
      return;
    }
    if (this.currentAnim !== anim) {
      this.anims.stop();
      this.setTexture(anim);
      this.currentAnim = anim;
    }
  }
}
