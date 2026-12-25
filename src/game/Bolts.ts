import Phaser from 'phaser';

export interface BoltOpts {
  dmg: number;
  speed: number;
  tint: number;
  scale?: number;
  boomerang?: boolean;
  range?: number;
  pull?: number;
  /** Optional visual texture override ('web-bolt', 'bolt-orb', 'hammer', 'dot'). */
  tex?: string;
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
  private dirX: number;
  private dirY: number;
  private travelled = 0;
  private returning = false;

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
    this.dirX = Math.cos(angle);
    this.dirY = Math.sin(angle);

    scene.add.existing(this);
    scene.physics.add.existing(this);
    const body = this.body as Phaser.Physics.Arcade.Body;
    body.setAllowGravity(false);
    const strand = opts.tex === 'web-bolt';
    body.setSize(strand ? 24 : 14, strand ? 12 : 14);
    this.setDepth(7);
    this.setTint(opts.tint);
    if (opts.boomerang) {
      this.setScale(0.9);
    } else {
      this.setScale(opts.scale ?? (strand ? 1.35 : 2.2));
      this.setBlendMode(Phaser.BlendModes.ADD);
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

  update(dt: number, playerX: number, playerY: number, arenaW: number): boolean {
    if (this.dead) return false;
    const body = this.body as Phaser.Physics.Arcade.Body;

    if (this.boomerang) {
      if (!this.returning) {
        this.travelled += this.speed * dt;
        if (this.travelled >= this.range) {
          this.returning = true;
          this.pass++;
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
    }

    if (
      this.x < -80 ||
      this.x > arenaW + 80 ||
      this.y < -80 ||
      this.y > 800
    ) {
      this.fizzle();
      return true;
    }
    return false;
  }
}
