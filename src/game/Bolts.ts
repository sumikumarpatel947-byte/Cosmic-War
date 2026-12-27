import Phaser from 'phaser';

export interface BoltOpts {
  dmg: number;
  speed: number;
  tint: number;
  scale?: number;
  boomerang?: boolean;
  range?: number;
  pull?: number;
  /** Optional visual texture override ('web-bolt', 'bolt-orb', 'hammer', 'dot', 'slash', 'wp-chakram'). */
  tex?: string;
  /** How many enemies a straight bolt can pierce before fizzling (default 1). */
  hits?: number;
  /** Turn rate in rad/s when steering toward the nearest live target. */
  homing?: number;
  /** Damage swapped in once a boomerang turns around. */
  returnDmg?: number;
  /** Treat hits as heavy (guard break) and apply knockback velocity. */
  heavy?: boolean;
  /** Knockback impulse (px/s) applied to struck enemies. */
  knock?: number;
  /** Web slow: fraction and seconds applied on hit. */
  slow?: number;
  slowTime?: number;
  /** Root duration (s) applied on hit. */
  root?: number;
  /** Tint of the impact burst / trail colour override. */
  trail?: number;
  /** Tag for debugging / special handling: 'wave' weapon crescents, 'disc', etc. */
  tag?: string;
}

let nextId = 1;

export class PowerBolt extends Phaser.Physics.Arcade.Sprite {
  id = nextId++;
  dmg: number;
  speed: number;
  pull: number;
  boomerang: boolean;
  range: number;
  pass = 0;
  dead = false;
  hitsLeft: number;
  homing: number;
  returnDmg: number;
  heavy: boolean;
  knock: number;
  slow: number;
  slowTime: number;
  root: number;
  tag: string;
  trail: number;
  hitCount = 0;
  private dirX: number;
  private dirY: number;
  private travelled = 0;
  private returning = false;
  private heading: number;
  /** Lifetime for straight bolts (0 = live until off-screen). */
  private ttl = 0;
  private age = 0;

  constructor(
    scene: Phaser.Scene,
    x: number,
    y: number,
    angle: number,
    opts: BoltOpts,
  ) {
    super(scene, x, y, opts.tex ?? (opts.boomerang ? 'hammer' : 'dot'));
    this.dmg = opts.dmg;
    this.speed = opts.speed;
    this.pull = opts.pull ?? 0;
    this.boomerang = opts.boomerang ?? false;
    this.range = opts.range ?? 900;
    this.hitsLeft = Math.max(1, opts.hits ?? 1);
    this.homing = opts.homing ?? 0;
    this.returnDmg = opts.returnDmg ?? 0;
    this.heavy = opts.heavy ?? false;
    this.knock = opts.knock ?? 0;
    this.slow = opts.slow ?? 0;
    this.slowTime = opts.slowTime ?? 0;
    this.root = opts.root ?? 0;
    this.tag = opts.tag ?? '';
    this.trail = opts.trail ?? opts.tint;
    this.heading = angle;
    this.dirX = Math.cos(angle);
    this.dirY = Math.sin(angle);
    if (!opts.boomerang && opts.range && opts.speed > 0) {
      this.ttl = opts.range / opts.speed;
    }

    scene.add.existing(this);
    scene.physics.add.existing(this);
    const body = this.body as Phaser.Physics.Arcade.Body;
    body.setAllowGravity(false);
    const strand = opts.tex === 'web-bolt';
    body.setSize(strand ? 24 : 14, strand ? 12 : 14);
    this.setDepth(7);
    this.setTint(opts.tint);
    if (opts.boomerang) {
      this.setScale(opts.scale ?? 0.9);
      if (opts.tex) this.setScale(opts.scale ?? 0.62);
    } else {
      this.setScale(opts.scale ?? (strand ? 1.35 : 2.2));
      if (opts.tex !== 'slash' && opts.tex !== 'wp-chakram') this.setBlendMode(Phaser.BlendModes.ADD);
      else this.setBlendMode(Phaser.BlendModes.ADD);
      if (strand) this.setRotation(angle);
    }
    if (this.boomerang) this.setAngle(Phaser.Math.RadToDeg(angle));
  }

  get hitKey(): number {
    return this.id * 10 + this.pass;
  }

  fizzle(): void {
    if (this.dead) return;
    this.dead = true;
    this.destroy();
  }

  /** Steers a homing bolt toward (tx, ty). */
  steer(tx: number, ty: number, dt: number): void {
    if (this.homing <= 0 || this.boomerang) return;
    const want = Math.atan2(ty - this.y, tx - this.x);
    let diff = want - this.heading;
    while (diff > Math.PI) diff -= Math.PI * 2;
    while (diff < -Math.PI) diff += Math.PI * 2;
    const maxTurn = this.homing * dt;
    this.heading += Phaser.Math.Clamp(diff, -maxTurn, maxTurn);
    this.dirX = Math.cos(this.heading);
    this.dirY = Math.sin(this.heading);
    this.setRotation(this.heading);
  }

  update(dt: number, playerX: number, playerY: number, arenaW: number): boolean {
    if (this.dead) return false;
    const body = this.body as Phaser.Physics.Arcade.Body;

    if (this.boomerang) {
      if (!this.returning) {
        this.travelled += this.speed * dt;
        if (this.travelled >= this.range) {
          this.returning = true;
          this.pass++;
          if (this.returnDmg > 0) this.dmg = this.returnDmg;
        }
      } else {
        const dx = playerX - this.x;
        const dy = playerY - 30 - this.y;
        const d = Math.hypot(dx, dy) || 1;
        this.dirX = dx / d;
        this.dirY = dy / d;
        this.setAngle(Math.atan2(this.dirY, this.dirX) * Phaser.Math.RAD_TO_DEG + 90);
        if (d < 36) {
          this.fizzle();
          return true;
        }
      }
      body.setVelocity(this.dirX * this.speed, this.dirY * this.speed);
    } else {
      body.setVelocity(this.dirX * this.speed, this.dirY * this.speed);
      body.setAngularVelocity(0);
      this.age += dt;
      if (this.ttl > 0 && this.age >= this.ttl) {
        this.fizzle();
        return true;
      }
    }

    if (
      this.x < -120 ||
      this.x > arenaW + 120 ||
      this.y < -120 ||
      this.y > 820
    ) {
      this.fizzle();
      return true;
    }
    return false;
  }
}
