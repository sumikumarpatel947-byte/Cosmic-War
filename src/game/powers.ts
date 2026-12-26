export type PowerId = 'web' | 'mech' | 'storm' | 'sovereign' | 'fist';
export type UpgradeId = 'damage' | 'maxHp' | 'magnet';

export interface PowerStats {
  /** 1-5 pips shown on the level-clear gear cards. */
  speed: number;
  range: number;
  damage: number;
}

export interface PowerDef {
  id: PowerId;
  name: string;
  cost: number;
  color: number;
  css: string;
  tapDesc: string;
  holdDesc: string;
  stats: PowerStats;
}

// TEMP-FREE-WEAPONS: all power costs set to 0 for weapon testing.
// Restore original prices: mech 500, storm 1500, sovereign 3500, fist 7500.
export const POWERS: PowerDef[] = [
  {
    id: 'web',
    name: 'Web-Striker',
    cost: 0,
    color: 0x7dffb0,
    css: '#7dffb0',
    tapDesc: 'Web-line: damage + yank enemy toward you',
    holdDesc: 'Triple web spread',
    stats: { speed: 4, range: 4, damage: 2 },
  },
  {
    id: 'mech',
    name: 'Armor-Mech',
    cost: 0,
    color: 0x7db4ff,
    css: '#7db4ff',
    tapDesc: 'Repulsor bolt',
    holdDesc: 'Charged chest laser beam',
    stats: { speed: 2, range: 5, damage: 4 },
  },
  {
    id: 'storm',
    name: 'Storm God',
    cost: 0,
    color: 0xffe14d,
    css: '#ffe14d',
    tapDesc: 'Boomerang shock hammer',
    holdDesc: 'Ground lightning slam (breaks shields)',
    stats: { speed: 3, range: 3, damage: 5 },
  },
  {
    id: 'sovereign',
    name: 'Iron Sovereign',
    cost: 0,
    color: 0x3dff9e,
    css: '#3dff9e',
    tapDesc: 'Emerald arcane bolt',
    holdDesc: 'Arcane shield bubble (4s)',
    stats: { speed: 3, range: 3, damage: 4 },
  },
  {
    id: 'fist',
    name: 'Cosmic Fist',
    cost: 0,
    color: 0xffd34d,
    css: '#ffd34d',
    tapDesc: 'Gauntlet shockwave',
    holdDesc: 'ULTIMATE: screen-clearing AoE',
    stats: { speed: 2, range: 2, damage: 5 },
  },
];

export const POWER_BY_ID: Record<PowerId, PowerDef> = Object.fromEntries(
  POWERS.map((p) => [p.id, p]),
) as Record<PowerId, PowerDef>;

export interface UpgradeDef {
  id: UpgradeId;
  name: string;
  short: string;
  css: string;
  baseCost: number;
  costGrowth: number;
  maxLevel: number;
  step: number;
}

export const UPGRADES: UpgradeDef[] = [
  {
    id: 'damage',
    name: 'Damage',
    short: 'DMG',
    css: '#ff8a5c',
    baseCost: 80,
    costGrowth: 1.6,
    maxLevel: 15,
    step: 0.08,
  },
  {
    id: 'maxHp',
    name: 'Max HP',
    short: 'HP',
    css: '#3dff9e',
    baseCost: 70,
    costGrowth: 1.55,
    maxLevel: 15,
    step: 20,
  },
  {
    id: 'magnet',
    name: 'Coin Magnet',
    short: 'MAG',
    css: '#ffd34d',
    baseCost: 50,
    costGrowth: 1.5,
    maxLevel: 12,
    step: 35,
  },
];

export const UPGRADE_BY_ID: Record<UpgradeId, UpgradeDef> = Object.fromEntries(
  UPGRADES.map((u) => [u.id, u]),
) as Record<UpgradeId, UpgradeDef>;

export const BASE_MAX_HP = 100;
export const BASE_MAGNET_RADIUS = 170;

/* ---------------- Difficulty ---------------- */

export type DifficultyId = 'casual' | 'standard' | 'veteran';

export interface DifficultyDef {
  id: DifficultyId;
  name: string;
  /** Short summary shown in the start overlay / shop drawer. */
  tagline: string;
  /** Enemy HP multiplier applied on top of the level HP curve. */
  hpMul: number;
  /** Enemy attack speed multiplier (wind-up + cooldown times are divided by this). */
  attackRate: number;
  /** Added to the generated hazard count (clamped in the theme generator). */
  hazardDelta: number;
  /** Coin reward multiplier for level clears, enemy drops and crates. */
  coinMul: number;
  css: string;
}

export const DIFFICULTIES: DifficultyDef[] = [
  {
    id: 'casual',
    name: 'Casual',
    tagline: 'Lighter foes · fewer hazards · 0.85× coins',
    hpMul: 0.8,
    attackRate: 0.82,
    hazardDelta: -1,
    coinMul: 0.85,
    css: '#7dffb0',
  },
  {
    id: 'standard',
    name: 'Standard',
    tagline: 'Intended challenge · 1.0× enemy HP & speed · 1.0× coins',
    hpMul: 1,
    attackRate: 1,
    hazardDelta: 0,
    coinMul: 1,
    css: '#5eeaff',
  },
  {
    id: 'veteran',
    name: 'Veteran',
    tagline: 'Tougher, faster foes · +1 hazard · 1.3× coins',
    hpMul: 1.3,
    attackRate: 1.22,
    hazardDelta: 1,
    coinMul: 1.3,
    css: '#ff9a3d',
  },
];

export const DIFFICULTY_BY_ID: Record<DifficultyId, DifficultyDef> =
  Object.fromEntries(DIFFICULTIES.map((d) => [d.id, d])) as Record<
    DifficultyId,
    DifficultyDef
  >;

export function isDifficultyId(value: unknown): value is DifficultyId {
  return typeof value === 'string' && DIFFICULTIES.some((d) => d.id === value);
}

export interface PowerSave {
  unlocked: PowerId[];
  equipped: PowerId;
  coins: number;
  highestLevel: number;
  upgrades: Record<UpgradeId, number>;
  muted: boolean;
  difficulty: DifficultyId;
}

const SAVE_KEY = 'shcw-save-v1';
const LEGACY_MUTE_KEY = 'shcw-muted';

function defaultUpgrades(): Record<UpgradeId, number> {
  return { damage: 0, maxHp: 0, magnet: 0 };
}

function readLegacyMute(): boolean {
  try {
    return localStorage.getItem(LEGACY_MUTE_KEY) === '1';
  } catch {
    return false;
  }
}

function defaultSave(): PowerSave {
  return {
    unlocked: ['web'],
    equipped: 'web',
    coins: 0,
    highestLevel: 1,
    upgrades: defaultUpgrades(),
    muted: readLegacyMute(),
    difficulty: 'standard',
  };
}

function sanitizeInt(
  value: unknown,
  min: number,
  max: number,
  fallback: number,
): number {
  const n =
    typeof value === 'number'
      ? value
      : typeof value === 'string' && value.trim() !== ''
        ? Number(value)
        : NaN;
  if (!Number.isFinite(n)) return fallback;
  return Math.min(max, Math.max(min, Math.floor(n)));
}

function isPowerId(value: unknown): value is PowerId {
  return typeof value === 'string' && POWERS.some((p) => p.id === value);
}

export function loadSave(): PowerSave {
  const fallback = defaultSave();
  try {
    const raw = localStorage.getItem(SAVE_KEY);
    if (!raw) return fallback;
    const parsed: unknown = JSON.parse(raw);
    if (!parsed || typeof parsed !== 'object' || Array.isArray(parsed)) {
      return fallback;
    }
    const s = parsed as Record<string, unknown>;

    const unlocked = Array.from(
      new Set(
        (Array.isArray(s.unlocked) ? s.unlocked : []).filter(isPowerId),
      ),
    );
    if (!unlocked.includes('web')) unlocked.unshift('web');
    const equipped: PowerId =
      isPowerId(s.equipped) && unlocked.includes(s.equipped)
        ? s.equipped
        : 'web';

    const rawUpgrades =
      s.upgrades && typeof s.upgrades === 'object' && !Array.isArray(s.upgrades)
        ? (s.upgrades as Record<string, unknown>)
        : {};
    const upgrades = defaultUpgrades();
    for (const def of UPGRADES) {
      upgrades[def.id] = sanitizeInt(rawUpgrades[def.id], 0, def.maxLevel, 0);
    }

    return {
      unlocked,
      equipped,
      coins: sanitizeInt(s.coins, 0, 1_000_000_000, 0),
      highestLevel: sanitizeInt(s.highestLevel, 1, 9999, 1),
      upgrades,
      muted: typeof s.muted === 'boolean' ? s.muted : fallback.muted,
      difficulty: isDifficultyId(s.difficulty)
        ? s.difficulty
        : fallback.difficulty,
    };
  } catch {
    /* corrupted / unavailable storage -> safe defaults */
    return fallback;
  }
}

export function storeSave(s: PowerSave): void {
  try {
    localStorage.setItem(SAVE_KEY, JSON.stringify(s));
  } catch {
    /* storage unavailable */
  }
}

export function isUnlocked(s: PowerSave, id: PowerId): boolean {
  return s.unlocked.includes(id);
}

export function canAfford(s: PowerSave, cost: number): boolean {
  return s.coins >= cost || cost === 0;
}

export function buyPower(s: PowerSave, id: PowerId): boolean {
  const def = POWER_BY_ID[id];
  if (isUnlocked(s, id) || s.coins < def.cost) return false;
  s.coins -= def.cost;
  s.unlocked.push(id);
  storeSave(s);
  return true;
}

export function equipPower(s: PowerSave, id: PowerId): boolean {
  if (!isUnlocked(s, id)) return false;
  s.equipped = id;
  storeSave(s);
  return true;
}

/** Coin cost of buying the next level of an upgrade (Infinity when maxed). */
export function upgradeCost(id: UpgradeId, level: number): number {
  const def = UPGRADE_BY_ID[id];
  const lv = Math.max(0, Math.floor(level));
  if (lv >= def.maxLevel) return Infinity;
  return Math.round(def.baseCost * Math.pow(def.costGrowth, lv));
}

/**
 * Effective stat value at a given upgrade level:
 * damage -> multiplier (1 = 100%), maxHp -> HP, magnet -> radius in px.
 */
export function upgradeValue(id: UpgradeId, level: number): number {
  const def = UPGRADE_BY_ID[id];
  const lv = Math.max(0, Math.min(def.maxLevel, Math.floor(level)));
  if (id === 'damage') return 1 + def.step * lv;
  if (id === 'maxHp') return BASE_MAX_HP + def.step * lv;
  return BASE_MAGNET_RADIUS + def.step * lv;
}

export function buyUpgrade(s: PowerSave, id: UpgradeId): boolean {
  const def = UPGRADE_BY_ID[id];
  const lv = s.upgrades[id] ?? 0;
  if (lv >= def.maxLevel) return false;
  const cost = upgradeCost(id, lv);
  if (!Number.isFinite(cost) || s.coins < cost) return false;
  s.coins -= cost;
  s.upgrades[id] = lv + 1;
  storeSave(s);
  return true;
}

/** Coins awarded for clearing a level (before any rewarded-ad bonus). */
export function levelClearReward(
  level: number,
  difficulty: DifficultyId = 'standard',
): number {
  const base = 40 + Math.max(1, Math.floor(level)) * 20;
  const diff = DIFFICULTY_BY_ID[difficulty] ?? DIFFICULTY_BY_ID.standard;
  return Math.round(base * diff.coinMul);
}
