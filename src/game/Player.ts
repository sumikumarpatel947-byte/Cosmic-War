import Phaser from 'phaser';
import { sound } from './sound';
import type { PowerId } from './powers';

const SPEED = 340;
const WALK_OUT_SPEED = 250;
const EXIT_X = 265;
const JUMP_VEL = 850;
const DASH_SPEED = 1050;
const DASH_TIME = 0.16;
const DASH_COOLDOWN = 0.9;
const COYOTE_TIME = 0.1;
const JUMP_BUFFER = 0.12;
const HURT_TIME = 0.9;
const HURT_KNOCKBACK = 420;
const GROUND_ACCEL = 14;
const AIR_ACCEL = 8;

interface Swing {
  startup: number;
  active: number;
  recover: number;
  dmg: number;
  lunge: number;
}

export interface AssistTarget {
  x: number;
  y: number;
  dead: boolean;
}

const SWINGS: Swing[] = [
  { startup: 0.06, active: 0.12, recover: 0.14, dmg: 8, lunge: 260 },
  { startup: 0.06, active: 0.12, recover: 0.14, dmg: 9, lunge: 285 },
  { startup: 0.13, active: 0.16, recover: 0.32, dmg: 18, lunge: 430 },
];

export class Player extends Phaser.Physics.Arcade.Sprite {
  maxHp = 100;
  hp = 100;
  /** Permanent Damage upgrade multiplier applied to melee swings. */
  damageMult = 1;
  autoWalk = false;
  hasControl = false;
  cheatInvincible = false;

  attackActive = false;
  attackDamage = 0;
  attackHeavy = false;
  attackDir = 1;
  swingId = 0;
  attacking = false;
  powerId: PowerId = 'web';
  shieldT = 0;
  /** Increments each time a dash starts, so the scene can spawn afterimages. */
  dashId = 0;
  /** Fired when the Sovereign shield negates a hit (for refraction FX). */
  onShieldBlock?: () => void;

  private facing = 1;
  private dashTime = 0;
  private dashCooldown = 0;
  private dashDir = 1;
  private coyote = 0;
  private jumpBuffer = 0;
  private hurtT = 0;
  private graceT = 0;
  private flashT = 0;
  private blinkT = 0;

  private attackIndex = -1;
  private attackElapsed = 0;
  private attackQueued = false;
  private currentAnim = '';
  private assistTarget: AssistTarget | null = null;
  private curEnemies: AssistTarget[] = [];

  constructor(scene: Phaser.Scene, x: number, y: number) {
    super(scene, x, y, 'sf-idle');
    scene.add.existing(this);
    scene.physics.add.existing(this);
    const body = this.body as Phaser.Physics.Arcade.Body;
    body.setSize(20, 74);
    body.setOffset(22, 14);
    body.setMaxVelocityY(1400);
    this.setDepth(5);
  }

  isGrounded(): boolean {
    const body = this.body as Phaser.Physics.Arcade.Body;
    return body.blocked.down || body.touching.down;
  }

  get fallSpeed(): number {
    return (this.body as Phaser.Physics.Arcade.Body).velocity.y;
  }

  isInvulnerable(): boolean {
    return this.hurtT > 0 || this.graceT > 0 || this.cheatInvincible;
  }

  /**
   * Pit-fall rescue: minor damage, brief mercy i-frames, then a clean snap to
   * the given ledge with full control (no knockback, stun or velocity carried
   * over). Returns true when damage was actually taken.
   */
  pitFall(dmg: number, x: number, y: number, srcX: number): boolean {
    const canHurt = !this.isInvulnerable() && this.hp > 0;
    if (canHurt) this.hurt(dmg, srcX);
    // hurt() arms the 0.9 s stagger; drop it so the hero keeps control, and
    // grant separate grace frames so the ledge respawn is never an instant re-hit.
    this.hurtT = 0;
    this.graceT = 0.9;
    this.blinkT = 0;
    this.setAlpha(1);
    this.attackIndex = -1;
    this.attackElapsed = 0;
    this.attackQueued = false;
    this.attackActive = false;
    this.attacking = false;
    this.assistTarget = null;
    this.dashTime = 0;
    const body = this.body as Phaser.Physics.Arcade.Body;
    body.reset(x, y);
    body.setVelocity(0, 0);
    return canHurt;
  }

  get isDead(): boolean {
    return this.hp <= 0;
  }

  hurt(dmg: number, srcX: number): void {
    if (this.isInvulnerable() || this.hp <= 0) return;
    if (this.shieldT > 0) {
      sound.clang();
      this.onShieldBlock?.();
      return;
    }
    this.hp = Math.max(0, this.hp - Math.max(0, dmg));
    this.hurtT = HURT_TIME;
    this.flashT = 0.18;
    this.setTintFill(0xff4d4d);
    this.attackIndex = -1;
    this.attackQueued = false;
    this.attackActive = false;
    this.attacking = false;
    this.assistTarget = null;
    const dir = this.x >= srcX ? 1 : -1;
    this.setVelocity(dir * HURT_KNOCKBACK, -300);
    sound.hurt();
  }

  reset(x: number, y: number): void {
    const body = this.body as Phaser.Physics.Arcade.Body;
    this.hp = this.maxHp;
    this.cheatInvincible = false;
    this.hurtT = 0;
    this.graceT = 0;
    this.flashT = 0;
    this.blinkT = 0;
    this.dashTime = 0;
    this.dashCooldown = 0;
    this.coyote = 0;
    this.jumpBuffer = 0;
    this.shieldT = 0;
    this.attackIndex = -1;
    this.attackElapsed = 0;
    this.attackQueued = false;
    this.attackActive = false;
    this.attacking = false;
    this.assistTarget = null;
    this.curEnemies = [];
    this.autoWalk = false;
    this.hasControl = true;
    this.facing = 1;
    this.flipX = false;
    this.currentAnim = '';
    this.anims.stop();
    this.setTexture('sf-idle');
    this.clearTint();
    this.setAlpha(1);
    this.setPosition(x, y);
    body.enable = true;
    body.setVelocity(0, 0);
  }

  private swingTotal(s: Swing): number {
    return s.startup + s.active + s.recover;
  }

  get assist(): AssistTarget | null {
    return this.assistTarget;
  }

  private pickTarget(): AssistTarget | null {
    let best: AssistTarget | null = null;
    let bestDist = 560;
    for (const e of this.curEnemies) {
      if (e.dead) continue;
      const dx = e.x - this.x;
      const dy = e.y - this.y;
      if (Math.abs(dy) > 180) continue;
      const d = Math.hypot(dx, dy);
      if (d < bestDist) {
        bestDist = d;
        best = e;
      }
    }
    return best;
  }

  private startSwing(index: number): void {
    this.attackIndex = index;
    this.attackElapsed = 0;
    this.attackQueued = false;
    this.swingId++;
    this.assistTarget = this.pickTarget();
    if (this.assistTarget) {
      const d = Math.sign(this.assistTarget.x - this.x);
      if (d !== 0) this.facing = d;
    }
    this.attackDir = this.facing;
    this.attacking = true;
    sound.swing();
  }

  get comboMul(): number {
    return this.powerId === 'web' ? 0.78 : 1;
  }

  get facingDir(): number {
    return this.facing;
  }

  get isHurt(): boolean {
    return this.hurtT > 0;
  }

  get isDashing(): boolean {
    return this.dashTime > 0;
  }

  /** 0-based index of the current combo swing (-1 when idle). */
  get comboIndex(): number {
    return this.attackIndex;
  }

  debugInfo(): string {
    const swing = this.attackIndex >= 0 ? `atk${this.attackIndex + 1}` : 'none';
    return `${this.currentAnim}|${swing}|vx${Math.round(
      (this.body as Phaser.Physics.Arcade.Body).velocity.x,
    )}`;
  }

  update(
    delta: number,
    left: boolean,
    right: boolean,
    jumpPressed: boolean,
    dashPressed: boolean,
    attackPressed: boolean,
    enemies: AssistTarget[] = [],
  ): void {
    const dt = Math.min(delta, 50) / 1000;
    this.curEnemies = enemies;
    const body = this.body as Phaser.Physics.Arcade.Body;
    const grounded = this.isGrounded();

    this.dashCooldown = Math.max(0, this.dashCooldown - dt);
    this.coyote = grounded ? COYOTE_TIME : Math.max(0, this.coyote - dt);
    this.jumpBuffer = Math.max(0, this.jumpBuffer - dt);
    this.shieldT = Math.max(0, this.shieldT - dt);
    this.graceT = Math.max(0, this.graceT - dt);

    if (this.hurtT > 0) {
      this.hurtT -= dt;
      this.blinkT += dt;
      this.setAlpha(Math.floor(this.blinkT * 18) % 2 === 0 ? 0.35 : 1);
      const decay = Math.max(0, 1 - 7 * dt);
      body.setVelocityX(body.velocity.x * decay);
      if (this.hurtT <= 0) this.setAlpha(1);
      if (this.flashT > 0) {
        this.flashT -= dt;
        if (this.flashT <= 0) this.clearTint();
      }
      this.updateAnim(body);
      return;
    }

    let axis = (right ? 1 : 0) - (left ? 1 : 0);

    if (this.autoWalk) {
      if (axis !== 0 || jumpPressed || dashPressed || attackPressed) {
        this.autoWalk = false;
        this.hasControl = true;
      } else {
        axis = 1;
      }
    }

    if (jumpPressed) this.jumpBuffer = JUMP_BUFFER;
    const inRecovery =
      this.attackIndex >= 0 &&
      this.attackElapsed >
        SWINGS[this.attackIndex].startup + SWINGS[this.attackIndex].active;

    if (this.attackIndex < 0 || inRecovery) {
      if (dashPressed && this.dashCooldown <= 0 && grounded && this.dashTime <= 0) {
        this.dashTime = DASH_TIME;
        this.dashCooldown = DASH_COOLDOWN;
        this.dashDir = this.facing;
        this.dashId++;
        sound.dash();
        this.attackIndex = -1;
        this.attackQueued = false;
        this.attacking = false;
        this.attackActive = false;
      }
      if (
        jumpPressed &&
        this.jumpBuffer > 0 &&
        (grounded || this.coyote > 0) &&
        this.dashTime <= 0
      ) {
        this.setVelocityY(-JUMP_VEL);
        this.jumpBuffer = 0;
        this.coyote = 0;
        sound.jump();
        this.attackIndex = -1;
        this.attackQueued = false;
        this.attacking = false;
        this.attackActive = false;
      }
    }

    if (attackPressed) {
      if (this.attackIndex < 0) {
        this.startSwing(0);
      } else if (this.attackIndex < SWINGS.length - 1) {
        this.attackQueued = true;
      }
    }

    if (this.attackIndex >= 0) {
      const s = SWINGS[this.attackIndex];
      this.attackElapsed += dt * this.comboMul;
      if (this.attackElapsed >= this.swingTotal(s)) {
        if (this.attackQueued && this.attackIndex < SWINGS.length - 1) {
          this.startSwing(this.attackIndex + 1);
        } else {
          this.attackIndex = -1;
          this.attackQueued = false;
          this.attacking = false;
          this.assistTarget = null;
        }
      }
    }

    let attackLunge = false;
    if (this.attackIndex >= 0) {
      const s = SWINGS[this.attackIndex];
      const end = s.startup + s.active;
      attackLunge = this.attackElapsed <= end;
      this.attackActive = this.attackElapsed >= s.startup && attackLunge;
      this.attackDamage = Math.round(s.dmg * this.damageMult);
      this.attackHeavy = this.attackIndex === SWINGS.length - 1;
    } else {
      this.attackActive = false;
    }

    if (this.dashTime > 0) {
      this.dashTime -= dt;
      this.setVelocityX(this.dashDir * DASH_SPEED);
      if (this.dashTime <= 0) {
        this.setVelocityX(this.dashDir * SPEED * 0.8);
      }
    } else if (this.attackIndex >= 0) {
      const s = SWINGS[this.attackIndex];
      if (attackLunge) {
        let dir = this.attackDir;
        const t = this.assistTarget;
        if (t && !t.dead) {
          const sdx = Math.sign(t.x - this.x);
          if (sdx !== 0 && Math.abs(t.x - this.x) > 14) dir = sdx;
        }
        const heavyMul = this.attackHeavy ? 1.3 : 1.15;
        this.setVelocityX(dir * s.lunge * heavyMul);
      } else {
        const k = Math.min(1, dt * (grounded ? GROUND_ACCEL : AIR_ACCEL));
        this.setVelocityX(
          Phaser.Math.Linear(body.velocity.x, axis * SPEED, k),
        );
      }
    } else {
      this.attackActive = false;
      const target = this.autoWalk ? WALK_OUT_SPEED : axis * SPEED;
      const k = Math.min(1, dt * (grounded ? GROUND_ACCEL : AIR_ACCEL));
      this.setVelocityX(Phaser.Math.Linear(body.velocity.x, target, k));
    }

    if (!this.autoWalk && axis !== 0 && this.attackIndex < 0) {
      this.facing = axis > 0 ? 1 : -1;
    }
    if (this.autoWalk) this.facing = 1;
    this.flipX = this.facing < 0;

    if (
      this.jumpBuffer > 0 &&
      (grounded || this.coyote > 0) &&
      this.dashTime <= 0 &&
      this.attackIndex < 0
    ) {
      this.setVelocityY(-JUMP_VEL);
      this.jumpBuffer = 0;
      this.coyote = 0;
      sound.jump();
    }

    if (this.autoWalk && this.x >= EXIT_X) {
      this.autoWalk = false;
      this.hasControl = true;
    }

    this.updateAnim(body);
  }

  private updateAnim(body: Phaser.Physics.Arcade.Body): void {
    const vx = Math.abs(body.velocity.x);
    let anim = 'sf-idle';
    if (this.attackIndex >= 0) anim = 'sf-dash';
    else if (this.dashTime > 0) anim = 'sf-dash';
    else if (!this.isGrounded()) anim = 'sf-air';
    else if (vx > 40) anim = 'sf-run';

    if (anim === 'sf-run') {
      if (this.currentAnim !== 'sf-run') {
        this.anims.play('sf-run');
        this.currentAnim = 'sf-run';
      }
    } else if (this.currentAnim !== anim) {
      this.anims.stop();
      this.setTexture(anim);
      this.currentAnim = anim;
    }
  }
}
