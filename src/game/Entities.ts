import Phaser from 'phaser';

export class Orb extends Phaser.Physics.Arcade.Sprite {
  dmg: number;
  life = 4;
  dead = false;
  collider?: Phaser.Physics.Arcade.Collider;

  constructor(
    scene: Phaser.Scene,
    x: number,
    y: number,
    vx: number,
    vy: number,
    tint: number,
    dmg: number,
  ) {
    super(scene, x, y, 'dot');
    this.dmg = dmg;
    scene.add.existing(this);
    scene.physics.add.existing(this);
    const body = this.body as Phaser.Physics.Arcade.Body;
    body.setSize(12, 12);
    body.setOffset(2, 2);
    body.setAllowGravity(false);
    this.setDepth(6);
    this.setTint(tint);
    this.setScale(1.4);
    this.setBlendMode(Phaser.BlendModes.ADD);
    this.setVelocity(vx, vy);
  }

  fizzle(): void {
    if (this.dead) return;
    this.dead = true;
    this.collider?.destroy();
    this.collider = undefined;
    this.destroy();
  }

  update(dt: number, playerX: number, playerY: number, arenaW: number): boolean {
    if (this.dead) return false;
    this.life -= dt;
    const body = this.body as Phaser.Physics.Arcade.Body;
    const blocked =
      body.blocked.left ||
      body.blocked.right ||
      body.blocked.up ||
      body.blocked.down ||
      body.touching.left ||
      body.touching.right ||
      body.touching.up ||
      body.touching.down;
    if (
      this.life <= 0 ||
      blocked ||
      this.x < -40 ||
      this.x > arenaW + 40 ||
      this.y < -40 ||
      this.y > 760
    ) {
      this.fizzle();
      return false;
    }
    const dx = playerX - this.x;
    const dy = playerY - this.y;
    return Math.hypot(dx, dy) < 30;
  }
}

export class TrialOrb extends Phaser.Physics.Arcade.Sprite {
  life = 22;
  collected = false;
  dead = false;
  collider?: Phaser.Physics.Arcade.Collider;
  private t = Math.random() * 10;
  private baseY = 0;

  constructor(scene: Phaser.Scene, x: number, y: number) {
    super(scene, x, y, 'trial-orb');
    this.baseY = y;
    scene.add.existing(this);
    scene.physics.add.existing(this);
    const body = this.body as Phaser.Physics.Arcade.Body;
    body.setAllowGravity(false);
    body.setSize(26, 26);
    body.setOffset(3, 3);
    this.setDepth(6);
    this.setScale(1.6);
    this.setBlendMode(Phaser.BlendModes.ADD);
  }

  update(dt: number, playerX: number, playerY: number, arenaW: number): 'collect' | 'dead' | null {
    if (this.dead) return null;
    this.life -= dt;
    this.t += dt * 3;
    this.y = this.baseY + Math.sin(this.t) * 10;
    this.setAlpha(0.75 + Math.sin(this.t * 1.7) * 0.25);
    if (this.life <= 0 || this.x < -60 || this.x > arenaW + 60) {
      this.dead = true;
      this.destroy();
      return 'dead';
    }
    const dx = playerX - this.x;
    const dy = playerY - 20 - this.y;
    const dist = Math.hypot(dx, dy);
    if (dist < 46) {
      this.collected = true;
      this.dead = true;
      this.destroy();
      return 'collect';
    }
    if (dist < 220) {
      const spd = 260;
      this.x += (dx / (dist || 1)) * spd * dt;
      this.baseY += (dy / (dist || 1)) * spd * dt * 0.6;
    }
    return null;
  }
}

export class HealPickup extends Phaser.Physics.Arcade.Sprite {
  life = 12;
  collected = false;
  collider?: Phaser.Physics.Arcade.Collider;
  private magnet = false;

  constructor(scene: Phaser.Scene, x: number, y: number, public healAmount = 25) {
    super(scene, x, y, 'heal-orb');
    scene.add.existing(this);
    scene.physics.add.existing(this);
    const body = this.body as Phaser.Physics.Arcade.Body;
    body.setSize(18, 18);
    body.setOffset(5, 5);
    body.setBounce(0.4, 0.35);
    body.setDragX(100);
    this.setDepth(6);
    this.setScale(1.15);
    this.setBlendMode(Phaser.BlendModes.ADD);
  }

  update(
    dt: number,
    playerX: number,
    playerY: number,
    magnetRadius = 170,
  ): boolean {
    this.life -= dt;
    if (this.life <= 0 || this.collected) return true;
    this.setAlpha(this.life < 2.5 ? 0.35 + Math.abs(Math.sin(this.life * 9)) * 0.65 : 1);

    const dx = playerX - this.x;
    const dy = playerY - this.y;
    const dist = Math.hypot(dx, dy);
    const radius = Math.max(60, magnetRadius * 0.85);
    if (!this.magnet && dist < radius) this.magnet = true;
    if (this.magnet) {
      const body = this.body as Phaser.Physics.Arcade.Body;
      body.setAllowGravity(false);
      const speed = Math.min(260 + (radius - dist) * 5, 640);
      body.setVelocity((dx / (dist || 1)) * speed, (dy / (dist || 1)) * speed);
      if (dist < 28) {
        this.collected = true;
        return true;
      }
    }
    return false;
  }
}

export class Coin extends Phaser.Physics.Arcade.Sprite {
  life = 9;
  collected = false;
  collider?: Phaser.Physics.Arcade.Collider;
  private magnet = false;

  constructor(scene: Phaser.Scene, x: number, y: number) {
    super(scene, x, y, 'coin');
    scene.add.existing(this);
    scene.physics.add.existing(this);
    const body = this.body as Phaser.Physics.Arcade.Body;
    body.setSize(16, 16);
    body.setOffset(4, 4);
    body.setBounce(0.45, 0.35);
    body.setDragX(120);
    this.setDepth(6);
  }

  update(
    dt: number,
    playerX: number,
    playerY: number,
    magnetRadius = 170,
  ): boolean {
    this.life -= dt;
    if (this.life <= 0 || this.collected) return true;

    const dx = playerX - this.x;
    const dy = playerY - this.y;
    const dist = Math.hypot(dx, dy);
    const radius = Math.max(40, magnetRadius);

    if (!this.magnet && dist < radius) this.magnet = true;
    if (this.magnet) {
      const body = this.body as Phaser.Physics.Arcade.Body;
      body.setAllowGravity(false);
      const speed = Math.min(240 + (radius - dist) * 5, 620);
      body.setVelocity((dx / (dist || 1)) * speed, (dy / (dist || 1)) * speed);
      if (dist < 26) {
        this.collected = true;
        return true;
      }
    }
    return false;
  }
}
