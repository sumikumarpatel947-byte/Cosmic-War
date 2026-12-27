import Phaser from 'phaser';

export type WeaponId = 'katana' | 'maul' | 'lance' | 'chakram';
export type WeaponStrike = 'slash' | 'slam' | 'thrust' | 'throw';

export interface WeaponSwing {
  startup: number;
  active: number;
  recover: number;
  dmg: number;
  lunge: number;
  heavy: boolean;
  strike: WeaponStrike;
  range: number;
  pierce?: boolean;
  /** Katana finisher: piercing crescent wave damage. */
  wave?: number;
  /** Maul finisher: ground shock-ring damage / radius. */
  ring?: number;
  ringRadius?: number;
  /** Chakram: returning disc damage. */
  returnDmg?: number;
  returnRange?: number;
  /** Lance charged lunge (requires holding ATTACK). */
  charge?: boolean;
}

export interface WeaponDef {
  id: WeaponId;
  name: string;
  color: number;
  css: string;
  tex: string;
  maxHits: number;
  life: number;
  desc: string;
  swings: WeaponSwing[];
}

export const WEAPONS: WeaponDef[] = [
  {
    id: 'katana',
    name: 'Katana',
    color: 0x7df9ff,
    css: '#7df9ff',
    tex: 'wp-katana',
    maxHits: 16,
    life: 18,
    desc: '3-hit combo · finisher fires a piercing crescent wave',
    swings: [
      { startup: 0.05, active: 0.1, recover: 0.1, dmg: 16, lunge: 300, heavy: false, strike: 'slash', range: 100 },
      { startup: 0.05, active: 0.1, recover: 0.12, dmg: 16, lunge: 310, heavy: false, strike: 'slash', range: 100 },
      { startup: 0.1, active: 0.14, recover: 0.26, dmg: 24, lunge: 440, heavy: true, strike: 'slash', range: 112, wave: 18 },
    ],
  },
  {
    id: 'maul',
    name: 'War Maul',
    color: 0xff8a3d,
    css: '#ff8a3d',
    tex: 'wp-maul',
    maxHits: 8,
    life: 18,
    desc: 'Overhead slam · shock ring breaks guards and barricades',
    swings: [
      { startup: 0.11, active: 0.14, recover: 0.24, dmg: 26, lunge: 240, heavy: false, strike: 'slam', range: 104, ring: 10, ringRadius: 96 },
      { startup: 0.2, active: 0.18, recover: 0.36, dmg: 40, lunge: 300, heavy: true, strike: 'slam', range: 124, ring: 20, ringRadius: 155 },
    ],
  },
  {
    id: 'lance',
    name: 'Plasma Lance',
    color: 0xff5ce1,
    css: '#ff5ce1',
    tex: 'wp-lance',
    maxHits: 10,
    life: 16,
    desc: 'Piercing thrust · hold ATTACK to charge a piercing lunge',
    swings: [
      { startup: 0.07, active: 0.09, recover: 0.2, dmg: 26, lunge: 360, heavy: false, strike: 'thrust', range: 215, pierce: true },
      { startup: 0.13, active: 0.18, recover: 0.34, dmg: 45, lunge: 740, heavy: true, strike: 'thrust', range: 255, pierce: true, charge: true },
    ],
  },
  {
    id: 'chakram',
    name: 'Storm Chakram',
    color: 0xffe14d,
    css: '#ffe14d',
    tex: 'wp-chakram',
    maxHits: 5,
    life: 16,
    desc: 'Returning disc · pierces every foe on the lane',
    swings: [
      { startup: 0.08, active: 0.1, recover: 0.26, dmg: 22, lunge: 0, heavy: false, strike: 'throw', range: 420, returnDmg: 18, returnRange: 420 },
    ],
  },
];

export const WEAPON_BY_ID: Record<WeaponId, WeaponDef> = Object.fromEntries(
  WEAPONS.map((w) => [w.id, w]),
) as Record<WeaponId, WeaponDef>;

export function isWeaponId(v: unknown): v is WeaponId {
  return typeof v === 'string' && WEAPONS.some((w) => w.id === v);
}

export function randomWeaponId(except?: WeaponId | null): WeaponId {
  const pool = WEAPONS.filter((w) => w.id !== except);
  return pool[Math.floor(Math.random() * pool.length)].id;
}

/** Physics pickup shared by hero and enemies. Owner locks stop instant re-pickup. */
export class WeaponPickup extends Phaser.Physics.Arcade.Sprite {
  readonly weaponId: WeaponId;
  life: number;
  /** Seconds before the hero may collect it (after a swap drop). */
  heroLock = 0;
  /** Seconds before enemies may collect it (after a disarm / death drop). */
  enemyLock = 0;
  dead = false;
  collider?: Phaser.Physics.Arcade.Collider;
  private t = Math.random() * 6;

  constructor(
    scene: Phaser.Scene,
    x: number,
    y: number,
    weaponId: WeaponId,
    vx = 0,
    vy = -220,
    heroLock = 0,
    enemyLock = 0,
  ) {
    const def = WEAPON_BY_ID[weaponId];
    super(scene, x, y, def.tex);
    this.weaponId = weaponId;
    this.life = def.life;
    this.heroLock = heroLock;
    this.enemyLock = enemyLock;
    scene.add.existing(this);
    scene.physics.add.existing(this);
    const body = this.body as Phaser.Physics.Arcade.Body;
    body.setSize(30, 30);
    body.setOffset((this.width - 30) / 2, (this.height - 30) / 2);
    body.setBounce(0.35, 0.3);
    body.setDragX(140);
    body.setVelocity(vx, vy);
    this.setDepth(6);
    this.setScale(1.05);
  }

  updatePickup(dt: number): boolean {
    if (this.dead) return true;
    this.life -= dt;
    this.heroLock = Math.max(0, this.heroLock - dt);
    this.enemyLock = Math.max(0, this.enemyLock - dt);
    this.t += dt;
    const body = this.body as Phaser.Physics.Arcade.Body;
    if (Math.abs(body.velocity.x) < 8 && body.blocked.down) {
      this.y += Math.sin(this.t * 3.2) * 0.35;
    }
    this.setAlpha(this.life < 3 ? 0.35 + Math.abs(Math.sin(this.life * 9)) * 0.65 : 1);
    if (this.life <= 0 || this.y > 820 || this.x < -80 || this.x > 5200) {
      this.dead = true;
      return true;
    }
    return false;
  }

  destroyPickup(): void {
    if (this.dead && !this.active) return;
    this.dead = true;
    this.collider?.destroy();
    this.collider = undefined;
    this.destroy();
  }
}
