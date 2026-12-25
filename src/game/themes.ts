/**
 * Level theme generator for Stick Heroes: Cosmic War.
 *
 * Everything here is deterministic and seeded by the level number:
 *  - 7 original themes rotate with `(level - 1) % 7`, so adjacent levels
 *    always change backdrop, palette, hazard bias and weather,
 *  - platform layouts, moving platforms, hazards, bounce pads and crates are
 *    generated from a level-seeded PRNG,
 *  - the first platform's X offset is derived from `level * 37 % 90`, so two
 *    consecutive levels can never share the same platform signature,
 *  - `verifyLevelPlan` proves every generated platform and gap is comfortably
 *    inside the normal jump envelope (dash not required).
 */

import { DIFFICULTY_BY_ID, type DifficultyId } from './powers';

export const ARENA_W = 6800;
export const WORLD_H = 720;
export const GROUND_TOP = 640;
export const PLATFORM_H = 18;
export const CRATE_SIZE = 44;
export const CRATE_HALF = CRATE_SIZE / 2;
export const PAD_W = 80;

/**
 * Wide, roomy arena pacing. Standard levels run three long wave rooms; boss
 * levels add a fourth room reserved for the mini-boss. Walls sit far apart
 * (≥260 px of open ground between rooms) so each wave has real fighting space.
 */
const WAVE_FIRST_X = 820;
const WAVE_GAP = 260;
const WAVE_END_MARGIN = 320;

export interface WaveSpan {
  x0: number;
  x1: number;
}

export interface WaveLayout {
  boss: boolean;
  count: number;
  segW: number;
  gap: number;
  firstX: number;
  segments: WaveSpan[];
}

export function waveLayoutForLevel(levelInput: number, compCount?: number): WaveLayout {
  const level = Math.max(1, Math.floor(levelInput));
  const boss = level % 3 === 0;
  // Composition tables hold 3 or 4 non-boss waves (level 2 uses the 4-wave
  // table); boss levels add a dedicated arena room at the end.
  const nonBoss = compCount ?? (level % 3 !== 0 && Math.min(level, 3) === 2 ? 4 : 3);
  const count = nonBoss + (boss ? 1 : 0);
  const avail = ARENA_W - WAVE_END_MARGIN - WAVE_FIRST_X - (count - 1) * WAVE_GAP;
  const segW = Math.floor(avail / count / 2) * 2;
  const segments: WaveSpan[] = [];
  for (let i = 0; i < count; i++) {
    const x0 = WAVE_FIRST_X + i * (segW + WAVE_GAP);
    segments.push({ x0, x1: x0 + segW });
  }
  return { boss, count, segW, gap: WAVE_GAP, firstX: WAVE_FIRST_X, segments };
}

/**
 * Minimum open headroom kept between the ground and the underside of every
 * platform or moving platform, so the hero (74 px), Shield Brute (92 px) and
 * Mini-Boss (122 px) can always walk the full ground lane without getting
 * blocked by low ledges. All obstacles float above this corridor and use the
 * full height of the arena instead.
 */
export const MIN_GROUND_CLEARANCE = 136;

/**
 * Player movement envelope (mirrors Player.ts constants):
 *   jump apex  = 850^2 / (2 * 1900) = 190.1 px
 *   air time   = 2 * 850 / 1900     = 0.895 s
 *   jump reach = 0.895 * 340        = 304.2 px
 * Generation keeps every step and gap below these safety limits.
 */
export const MOVE_LIMITS = {
  jumpVel: 850,
  gravity: 1900,
  runSpeed: 340,
  jumpHeight: 190,
  jumpDistance: 304,
  /** Largest rise any ledge may ask for (14 px apex safety margin). */
  maxUpStep: 176,
  maxEdgeGap: 232,
  /** Widest unbridged pit: well inside the 304 px running-jump reach. */
  maxPitJump: 180,
} as const;

export type ThemeId =
  | 'neon-rooftops'
  | 'reactor-core'
  | 'shattered-foundry'
  | 'void-citadel'
  | 'cryo-docks'
  | 'ember-bazaar'
  | 'verdant-reliquary';

export type HazardType = 'spikes' | 'acid';
export type CrateDrop = 'coins' | 'heal';

export type SilhouetteKind =
  | 'city'
  | 'reactor'
  | 'foundry'
  | 'citadel'
  | 'docks'
  | 'bazaar'
  | 'ruins';

export type WeatherKind =
  | 'rain'
  | 'embers'
  | 'sparks'
  | 'stars'
  | 'snow'
  | 'dust'
  | 'pollen';

export interface ThemeLayoutCfg {
  movers: number;
  uppers: number;
  hazards: number;
  pads: number;
  crates: number;
  hazardBias: HazardType[];
}

export interface ThemeDef {
  id: ThemeId;
  name: string;
  tagline: string;
  skyTop: number;
  skyMid: number;
  skyBottom: number;
  haze: number;
  accent: number;
  accent2: number;
  danger: number;
  farColor: number;
  midColor: number;
  foreColor: number;
  platformFill: number;
  platformEdge: number;
  crateColor: number;
  crateEdge: number;
  light: number;
  ambient: number;
  weather: WeatherKind;
  weatherColor: number;
  weatherAdditive: boolean;
  silhouette: SilhouetteKind;
  layout: ThemeLayoutCfg;
}

export const THEMES: ThemeDef[] = [
  {
    id: 'neon-rooftops',
    name: 'Neon Rooftops',
    tagline: 'RAIN-SLICKED SKYLINE',
    skyTop: 0x05051a,
    skyMid: 0x17104a,
    skyBottom: 0x3b1d6e,
    haze: 0x6b2cff,
    accent: 0x2ee6ff,
    accent2: 0xff3fd1,
    danger: 0xff4d6d,
    farColor: 0x1a1450,
    midColor: 0x0c0a2c,
    foreColor: 0x050416,
    platformFill: 0x101a3a,
    platformEdge: 0x2ee6ff,
    crateColor: 0x3a225f,
    crateEdge: 0xff3fd1,
    light: 0xff3fd1,
    ambient: 0x2ee6ff,
    weather: 'rain',
    weatherColor: 0x8fdcff,
    weatherAdditive: false,
    silhouette: 'city',
    layout: { movers: 4, uppers: 3, hazards: 3, pads: 3, crates: 5, hazardBias: ['spikes', 'acid'] },
  },
  {
    id: 'reactor-core',
    name: 'Reactor Core',
    tagline: 'COOLANT UNDER PRESSURE',
    skyTop: 0x01120f,
    skyMid: 0x052a24,
    skyBottom: 0x0d4a3a,
    haze: 0x1dffb0,
    accent: 0x4dffc3,
    accent2: 0xd4ff4d,
    danger: 0x8dff3b,
    farColor: 0x0a3d31,
    midColor: 0x05251f,
    foreColor: 0x02120f,
    platformFill: 0x0c2b28,
    platformEdge: 0x4dffc3,
    crateColor: 0x234f2f,
    crateEdge: 0xd4ff4d,
    light: 0x1dffb0,
    ambient: 0x4dffc3,
    weather: 'sparks',
    weatherColor: 0x9dffb0,
    weatherAdditive: true,
    silhouette: 'reactor',
    layout: { movers: 3, uppers: 2, hazards: 5, pads: 3, crates: 5, hazardBias: ['acid', 'acid', 'spikes'] },
  },
  {
    id: 'shattered-foundry',
    name: 'Shattered Foundry',
    tagline: 'MOLTEN LINES, BROKEN GIRDERS',
    skyTop: 0x160806,
    skyMid: 0x3a140d,
    skyBottom: 0x6e2a14,
    haze: 0xff7a2e,
    accent: 0xff9a3d,
    accent2: 0xffd34d,
    danger: 0xff5a36,
    farColor: 0x401b12,
    midColor: 0x26100c,
    foreColor: 0x120705,
    platformFill: 0x2a1814,
    platformEdge: 0xff9a3d,
    crateColor: 0x4a2a1a,
    crateEdge: 0xffd34d,
    light: 0xff7a2e,
    ambient: 0xffb35c,
    weather: 'embers',
    weatherColor: 0xff9a3d,
    weatherAdditive: true,
    silhouette: 'foundry',
    layout: { movers: 3, uppers: 3, hazards: 5, pads: 2, crates: 5, hazardBias: ['spikes', 'spikes', 'acid'] },
  },
  {
    id: 'void-citadel',
    name: 'Void Citadel',
    tagline: 'SPIRES BETWEEN STARS',
    skyTop: 0x07030f,
    skyMid: 0x1b0b3a,
    skyBottom: 0x351a6b,
    haze: 0x9b5cff,
    accent: 0xc18cff,
    accent2: 0x5eeaff,
    danger: 0xff4dd8,
    farColor: 0x1e1244,
    midColor: 0x10092a,
    foreColor: 0x060310,
    platformFill: 0x171335,
    platformEdge: 0xc18cff,
    crateColor: 0x32205a,
    crateEdge: 0x5eeaff,
    light: 0x9b5cff,
    ambient: 0xc18cff,
    weather: 'stars',
    weatherColor: 0xd8c6ff,
    weatherAdditive: true,
    silhouette: 'citadel',
    layout: { movers: 4, uppers: 4, hazards: 4, pads: 3, crates: 6, hazardBias: ['acid', 'spikes'] },
  },
  {
    id: 'cryo-docks',
    name: 'Cryo Docks',
    tagline: 'FROZEN HARBOR CRANES',
    skyTop: 0x03101f,
    skyMid: 0x0a2a4a,
    skyBottom: 0x1a5478,
    haze: 0x7fe8ff,
    accent: 0x8fe6ff,
    accent2: 0xffffff,
    danger: 0x58e0ff,
    farColor: 0x143e5b,
    midColor: 0x0b263d,
    foreColor: 0x04121f,
    platformFill: 0x122b44,
    platformEdge: 0x8fe6ff,
    crateColor: 0x274760,
    crateEdge: 0xffffff,
    light: 0x7fe8ff,
    ambient: 0xbfefff,
    weather: 'snow',
    weatherColor: 0xeaf8ff,
    weatherAdditive: false,
    silhouette: 'docks',
    layout: { movers: 4, uppers: 3, hazards: 4, pads: 2, crates: 5, hazardBias: ['spikes', 'acid'] },
  },
  {
    id: 'ember-bazaar',
    name: 'Ember Bazaar',
    tagline: 'LANTERNS AND HOT DUST',
    skyTop: 0x1a0712,
    skyMid: 0x431026,
    skyBottom: 0x8a2b2b,
    haze: 0xffb347,
    accent: 0xffc14d,
    accent2: 0xff6b6b,
    danger: 0xff8a3d,
    farColor: 0x4d1c26,
    midColor: 0x2c0f19,
    foreColor: 0x16070c,
    platformFill: 0x33202a,
    platformEdge: 0xffc14d,
    crateColor: 0x5a3320,
    crateEdge: 0xff6b6b,
    light: 0xffb347,
    ambient: 0xffc14d,
    weather: 'dust',
    weatherColor: 0xffd9a0,
    weatherAdditive: false,
    silhouette: 'bazaar',
    layout: { movers: 2, uppers: 3, hazards: 5, pads: 3, crates: 6, hazardBias: ['spikes', 'acid'] },
  },
  {
    id: 'verdant-reliquary',
    name: 'Verdant Reliquary',
    tagline: 'OVERGROWN RUINS',
    skyTop: 0x03130f,
    skyMid: 0x0a2a20,
    skyBottom: 0x15543a,
    haze: 0x4dff9e,
    accent: 0x6dffb0,
    accent2: 0xe8ff7a,
    danger: 0xa6ff3d,
    farColor: 0x113f2e,
    midColor: 0x08251a,
    foreColor: 0x03120d,
    platformFill: 0x0f2f26,
    platformEdge: 0x6dffb0,
    crateColor: 0x2c4526,
    crateEdge: 0xe8ff7a,
    light: 0x4dff9e,
    ambient: 0x9dffb0,
    weather: 'pollen',
    weatherColor: 0xd6ff9e,
    weatherAdditive: true,
    silhouette: 'ruins',
    layout: { movers: 2, uppers: 2, hazards: 4, pads: 3, crates: 5, hazardBias: ['acid', 'acid', 'spikes'] },
  },
];

export interface StaticPlatformDef {
  x: number;
  /** World Y of the walkable top surface. */
  topY: number;
  w: number;
  h: number;
  /** 0 = base ledge, 1 = upper ledge, 2 = guaranteed starter ledge. */
  tier: number;
}

export interface MovingPlatformDef {
  baseX: number;
  baseTopY: number;
  w: number;
  h: number;
  axis: 'x' | 'y';
  /** Half-travel distance in pixels. */
  range: number;
  /** Peak speed in px/s. */
  speed: number;
  /** 0..1 phase offset. */
  phase: number;
}

export interface TerrainDef {
  /** Centre X of the solid ground step. */
  x: number;
  /** Width of the step. */
  w: number;
  /** Walkable top surface Y (always between GROUND_TOP-48 and GROUND_TOP). */
  topY: number;
}

/** Solid floor strip at base height. Pits are the gaps between these spans. */
export interface GroundSpanDef {
  x0: number;
  x1: number;
}

export type BridgeStyle = 'plank' | 'stone' | 'energy';

/** Walkable bridge solid that spans one pit. */
export interface BridgeDef {
  x0: number;
  x1: number;
  topY: number;
  style: BridgeStyle;
}

/** Bottomless gap / sunken trench in the arena floor. */
export interface PitDef {
  x0: number;
  x1: number;
  /** gap = between wave rooms; trench = combat pit inside a wide room. */
  kind: 'gap' | 'trench';
  bridge: BridgeDef | null;
}

/** Seeded recessed side bay: a safe alcove that slowly restores hero HP. */
export interface AlcoveDef {
  x: number;
  w: number;
  topY: number;
  side: -1 | 1;
}

export type BarricadeKind = 'plank' | 'stone' | 'energy';

/** Breakable non-blocking field barricade (never seals the hero lane). */
export interface BarricadeDef {
  x: number;
  surfaceY: number;
  w: number;
  h: number;
  hp: number;
  kind: BarricadeKind;
}

/** Explosive barrel: breaks on damage, then chain-reacts with nearby props. */
export interface BarrelDef {
  x: number;
  surfaceY: number;
  hp: number;
  radius: number;
  dmg: number;
}

/** Overhead crusher gate: periodic vertical slam, always clears the 136px lane. */
export interface CrusherDef {
  x: number;
  w: number;
  h: number;
  /** Top Y of the raised (safe) head. */
  upY: number;
  /** Top Y of the extended (slam) head. */
  downY: number;
  cycle: number;
  phase: number;
  dmg: number;
}

/** Exit extraction bay at the far right of the arena, carrying the exit lift. */
export interface ExtractionBayDef {
  x0: number;
  x1: number;
  floorY: number;
  liftX: number;
  mode: 'elevated' | 'recessed';
}

export interface HazardDef {
  type: HazardType;
  x: number;
  w: number;
  cycle: number;
  phase: number;
  dmg: number;
}

export interface BouncePadDef {
  x: number;
  w: number;
  power: number;
}

export interface CrateDef {
  x: number;
  /** Walkable surface Y the crate rests on. */
  surfaceY: number;
  drop: CrateDrop;
  hp: number;
}

export interface ReachReport {
  ok: boolean;
  unreachable: string[];
  maxRise: number;
  /** Largest edge-to-edge gap between consecutive base ledges. */
  maxBaseGap: number;
  maxGap: number;
  maxHazardWidth: number;
  /** Smallest ground-to-underside headroom across all platforms/movers. */
  minClearance: number;
  checked: number;
  moversOk: boolean;
  /** Floor spans, pits/bridges and extraction bay are structurally sound. */
  groundOk: boolean;
  /** Every crusher keeps >= MIN_GROUND_CLEARANCE above the base floor. */
  crushersOk: boolean;
  /** Widest unbridged pit (must stay inside a normal jump). */
  maxPitWidth: number;
  /** Narrowest solid floor span. */
  minSpanW: number;
  bridgeCount: number;
}

export type BossArenaStyle = 'gallery' | 'ziggurat' | 'split';

export interface BossArenaDef {
  style: BossArenaStyle;
  name: string;
  x0: number;
  x1: number;
  centerX: number;
}

export interface LevelPlan {
  level: number;
  themeIndex: number;
  theme: ThemeDef;
  variant: number;
  difficulty: DifficultyId;
  boss: boolean;
  bossArena: BossArenaDef | null;
  layoutHash: string;
  backdropSeed: number;
  /** Solid ground terraces/rises that turn the flat floor into rolling terrain. */
  terrain: TerrainDef[];
  /** Solid base floor spans (pits + the extraction bay are cut out of them). */
  groundSpans: GroundSpanDef[];
  pits: PitDef[];
  bridges: BridgeDef[];
  alcoves: AlcoveDef[];
  extraction: ExtractionBayDef;
  barricades: BarricadeDef[];
  barrels: BarrelDef[];
  crushers: CrusherDef[];
  platforms: StaticPlatformDef[];
  movers: MovingPlatformDef[];
  hazards: HazardDef[];
  pads: BouncePadDef[];
  crates: CrateDef[];
  report: ReachReport;
}

function hash32(n: number): number {
  let x = (n | 0) ^ 0x9e3779b9;
  x = Math.imul(x ^ (x >>> 16), 0x85ebca6b);
  x = Math.imul(x ^ (x >>> 13), 0xc2b2ae35);
  return (x ^ (x >>> 16)) >>> 0;
}

function mulberry32(seed: number): () => number {
  let a = seed >>> 0;
  return () => {
    a = (a + 0x6d2b79f5) | 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

function clamp(v: number, lo: number, hi: number): number {
  return Math.max(lo, Math.min(hi, v));
}

function round(v: number, step = 2): number {
  return Math.round(v / step) * step;
}

/**
 * Segment interiors (inclusive x ranges) where ground hazards may sit. Bands
 * leave at least 56 px to every wave-barrier wall so a pinned hero never lands
 * on a hazard, and keep spawn pockets at each segment entrance hazard-free.
 */
const BOSS_ARENA_STYLES: {
  style: BossArenaStyle;
  name: string;
  platforms: { dx: number; topY: number; w: number }[];
}[] = [
  {
    style: 'gallery',
    name: 'Twin Galleries',
    platforms: [
      { dx: -250, topY: 470, w: 190 },
      { dx: 250, topY: 470, w: 190 },
    ],
  },
  {
    style: 'ziggurat',
    name: 'Sunken Ziggurat',
    platforms: [
      { dx: -280, topY: 486, w: 170 },
      { dx: 0, topY: 464, w: 210 },
      { dx: 280, topY: 486, w: 170 },
    ],
  },
  {
    style: 'split',
    name: 'Split Spires',
    platforms: [
      { dx: -255, topY: 470, w: 180 },
      { dx: 255, topY: 470, w: 180 },
      { dx: 0, topY: 482, w: 150 },
    ],
  },
];

export function themeForLevel(level: number): ThemeDef {
  const lv = Math.max(1, Math.floor(level));
  return THEMES[(lv - 1) % THEMES.length];
}

function overlapsX(ax0: number, ax1: number, bx0: number, bx1: number): boolean {
  return ax1 > bx0 && bx1 > ax0;
}

type ReachExtras = Pick<
  LevelPlan,
  | 'level'
  | 'bossArena'
  | 'terrain'
  | 'groundSpans'
  | 'pits'
  | 'bridges'
  | 'extraction'
  | 'crushers'
> & { waveSegs?: WaveSpan[] };

function makeReachReport(
  platforms: StaticPlatformDef[],
  hazards: HazardDef[],
  movers: MovingPlatformDef[],
  extras?: ReachExtras,
): ReachReport {
  const L = MOVE_LIMITS;
  const sorted = [...platforms].sort((a, b) => b.topY - a.topY || a.x - b.x);
  const reached: { x0: number; x1: number; topY: number }[] = [
    { x0: 0, x1: ARENA_W, topY: GROUND_TOP },
  ];
  const unreachable: string[] = [];
  let maxRise = 0;
  let maxGap = 0;
  let checked = 0;

  for (const p of sorted) {
    const x0 = p.x - p.w / 2;
    const x1 = p.x + p.w / 2;
    let best: { rise: number; gap: number } | null = null;
    for (const r of reached) {
      const rise = r.topY - p.topY;
      if (rise < -20 || rise > L.maxUpStep) continue;
      const gap = Math.max(0, Math.max(r.x0, x0) - Math.min(r.x1, x1));
      if (gap > L.maxEdgeGap) continue;
      if (!best || rise + gap < best.rise + best.gap) best = { rise, gap };
    }
    checked++;
    if (best) {
      reached.push({ x0, x1, topY: p.topY });
      maxRise = Math.max(maxRise, best.rise);
      maxGap = Math.max(maxGap, best.gap);
    } else {
      unreachable.push(`${p.x}:${p.topY}`);
    }
  }

  const bases = platforms.filter((p) => p.tier !== 1).sort((a, b) => a.x - b.x);
  let maxBaseGap = 0;
  for (let i = 1; i < bases.length; i++) {
    const gap = bases[i].x - bases[i].w / 2 - (bases[i - 1].x + bases[i - 1].w / 2);
    maxBaseGap = Math.max(maxBaseGap, gap);
  }

  let maxHazardWidth = 0;
  for (const h of hazards) maxHazardWidth = Math.max(maxHazardWidth, h.w);

  let minClearance = 999;
  for (const p of platforms) {
    minClearance = Math.min(minClearance, GROUND_TOP - (p.topY + p.h));
  }

  let moversOk = true;
  for (const m of movers) {
    const highest = m.axis === 'y' ? m.baseTopY - m.range : m.baseTopY;
    const lowest = m.axis === 'y' ? m.baseTopY + m.range : m.baseTopY;
    minClearance = Math.min(minClearance, GROUND_TOP - (lowest + m.h));
    // A y-mover is boarded at its lowest point, then carries the hero upward;
    // an x-mover is boarded anywhere along its flat top. Both must stay inside
    // the jump envelope and leave the ground corridor open at their lowest.
    if (GROUND_TOP - lowest > L.maxUpStep) moversOk = false;
    if (GROUND_TOP - (lowest + m.h) < MIN_GROUND_CLEARANCE) moversOk = false;
    if (highest + m.h >= GROUND_TOP - 24) moversOk = false;
    if (highest < 200) moversOk = false;
    const minX = m.axis === 'x' ? m.baseX - m.range : m.baseX;
    const maxX = m.axis === 'x' ? m.baseX + m.range : m.baseX;
    if (minX - m.w / 2 < 290 || maxX + m.w / 2 > ARENA_W - 40) moversOk = false;
  }

  /* ---------------- Multi-tier floor validation ---------------- */
  let groundOk = true;
  let crushersOk = true;
  let maxPitWidth = 0;
  let minSpanW = 999;
  let bridgeCount = 0;
  if (extras) {
    const { groundSpans, pits, bridges, extraction, crushers, terrain, bossArena } =
      extras;
    const segs = extras.waveSegs ?? waveLayoutForLevel(extras.level).segments;
    bridgeCount = bridges.length;
    if (groundSpans.length === 0) groundOk = false;
    for (let i = 0; i < groundSpans.length; i++) {
      const sp = groundSpans[i];
      const w = sp.x1 - sp.x0;
      minSpanW = Math.min(minSpanW, w);
      if (w < 56) groundOk = false;
      if (i === 0 && Math.abs(sp.x0) > 0.5) groundOk = false;
      if (i > 0 && sp.x0 < groundSpans[i - 1].x1 - 0.5) groundOk = false;
    }
    if (groundSpans.length > 0 && Math.abs(groundSpans[groundSpans.length - 1].x1 - extraction.x0) > 0.5) {
      groundOk = false;
    }
    if (
      extraction.x0 < ARENA_W - 320 ||
      extraction.x1 !== ARENA_W ||
      extraction.floorY < GROUND_TOP - 28 ||
      extraction.floorY > GROUND_TOP + 28 ||
      extraction.liftX < extraction.x0 + 30 ||
      extraction.liftX > extraction.x1 - 30
    ) {
      groundOk = false;
    }
    for (const t of terrain) {
      const x0 = t.x - t.w / 2;
      const x1 = t.x + t.w / 2;
      const onSpan = groundSpans.some(
        (sp) => x0 >= sp.x0 - 0.5 && x1 <= sp.x1 + 0.5,
      );
      if (!onSpan) groundOk = false;
      if (bossArena && overlapsX(x0, x1, bossArena.x0 - 16, bossArena.x1 + 16)) {
        groundOk = false;
      }
    }
    for (const pit of pits) {
      const w = pit.x1 - pit.x0;
      if (w <= 0) {
        groundOk = false;
        continue;
      }
      const segIdx = segs.findIndex((s) => overlapsX(pit.x0, pit.x1, s.x0, s.x1));
      if (segIdx >= 0) {
        const seg = segs[segIdx];
        if (
          pit.kind !== 'trench' ||
          pit.x0 < seg.x0 + 90 ||
          pit.x1 > seg.x0 + 320 ||
          pit.x1 > seg.x1 - 60
        ) {
          groundOk = false;
        }
        if (pit.x0 < seg.x0 + 64) groundOk = false;
      } else {
        let inGap = false;
        for (let i = 0; i < segs.length - 1; i++) {
          if (
            pit.x0 >= segs[i].x1 + 24 &&
            pit.x1 <= segs[i + 1].x0 - 24
          ) {
            inGap = true;
            break;
          }
        }
        if (pit.kind !== 'gap' || !inGap) groundOk = false;
      }
      if (bossArena && overlapsX(pit.x0, pit.x1, bossArena.x0 - 16, bossArena.x1 + 16)) {
        groundOk = false;
      }
      const bridge = pit.bridge;
      if (bridge) {
        if (
          bridge.x0 > pit.x0 + 0.5 ||
          bridge.x1 < pit.x1 - 0.5 ||
          bridge.topY < GROUND_TOP - 12 ||
          bridge.topY > GROUND_TOP
        ) {
          groundOk = false;
        }
      } else {
        maxPitWidth = Math.max(maxPitWidth, w);
        if (w > L.maxPitJump) groundOk = false;
      }
    }
    if (bridges.length !== pits.filter((p) => p.bridge).length) groundOk = false;
    for (const c of crushers) {
      const clearance = GROUND_TOP - (c.downY + c.h);
      if (
        clearance < MIN_GROUND_CLEARANCE - 0.01 ||
        c.downY - c.upY < 48 ||
        c.upY < 110 ||
        c.w < 48 ||
        c.w > 150
      ) {
        crushersOk = false;
      }
      if (bossArena && overlapsX(c.x - c.w / 2, c.x + c.w / 2, bossArena.x0 - 10, bossArena.x1 + 10)) {
        crushersOk = false;
      }
    }
  }

  const clearanceOk = minClearance >= MIN_GROUND_CLEARANCE;
  const ok =
    unreachable.length === 0 &&
    moversOk &&
    clearanceOk &&
    groundOk &&
    crushersOk &&
    maxHazardWidth <= L.jumpDistance - 60;

  return {
    ok,
    unreachable,
    maxRise,
    maxBaseGap,
    maxGap,
    maxHazardWidth,
    minClearance,
    checked,
    moversOk,
    groundOk,
    crushersOk,
    maxPitWidth,
    minSpanW,
    bridgeCount,
  };
}

/**
 * Verifies a plan's reachability graph, floor structure, pit widths, crusher
 * headroom and hazard widths. Exported so tests and QA can assert the layout.
 */
export function verifyLevelPlan(plan: LevelPlan): ReachReport {
  return makeReachReport(plan.platforms, plan.hazards, plan.movers, plan);
}

export function generateLevelPlan(
  levelInput: number,
  difficulty: DifficultyId = 'standard',
): LevelPlan {
  const level = Math.max(1, Math.floor(levelInput));
  const themeIndex = (level - 1) % THEMES.length;
  const theme = THEMES[themeIndex];
  const diff = DIFFICULTY_BY_ID[difficulty] ?? DIFFICULTY_BY_ID.standard;
  const variant = Math.floor((level - 1) / THEMES.length) % 4;
  const seed = hash32(level * 7919 + themeIndex * 104729 + variant * 15485863 + 17);
  const rng = mulberry32(seed);
  const rand = (min: number, max: number): number => min + rng() * (max - min);
  const irand = (min: number, max: number): number => Math.floor(rand(min, max + 1));
  const pick = <T,>(arr: T[]): T => arr[Math.floor(rng() * arr.length)];

  const extra = Math.min(2, Math.floor((level - 1) / 3));
  const cfg = theme.layout;
  const waveLayout = waveLayoutForLevel(level);
  const bossLevel = waveLayout.boss;
  const waveSegs = waveLayout.segments;
  const bossSeg = bossLevel ? waveSegs[waveSegs.length - 1] : null;
  const segW = waveLayout.segW;
  // Wide (3-room) levels have room for a combat trench at the left shoulder;
  // 4-room and boss levels keep narrow rooms and rely on the two room gaps.
  const wideRooms = segW >= 1500;

  /* ---------------- Ground terrain ---------------- */
  // Each non-boss wave room carries a stepped masonry terrace (rise 12-48 px,
  // every riser <= 16 px so the step-up assist climbs it seamlessly). Wide
  // rooms add a second, lower stepped deck at the far shoulder. The boss room
  // stays perfectly flat for its ground shockwaves.
  const terrain: TerrainDef[] = [];
  const addTerrace = (
    targetCx: number,
    levels: 2 | 3,
    profile: number[],
    minCol: number,
    maxCol: number,
    minLeft: number,
    maxRight: number,
  ): void => {
    const units = [12, 14, 16].filter((u) => u * levels <= 48);
    const unit = pick(units);
    const widths = profile.map(() => round(rand(minCol, maxCol), 2));
    const totalW = widths.reduce((s, w) => s + w, 0);
    const lo = Math.round(minLeft);
    const hi = Math.round(maxRight - totalW);
    let cursor = Math.round(clamp(targetCx - totalW / 2, lo, Math.max(lo, hi)));
    profile.forEach((lv, i) => {
      const w = widths[i];
      terrain.push({
        x: cursor + w / 2,
        w,
        topY: GROUND_TOP - lv * unit,
      });
      cursor += w;
    });
  };
  const PROFILES_3: number[][] = [
    [1, 2, 3, 2, 1],
    [1, 2, 3, 3, 2, 1],
    [1, 2, 2, 2, 1],
    [1, 2, 3, 2, 2, 1],
  ];
  const PROFILES_2: number[][] = [
    [1, 2, 2, 1],
    [1, 2, 2, 2, 1],
    [1, 2, 1],
  ];
  waveSegs.forEach((seg, i) => {
    if (bossLevel && i === waveSegs.length - 1) return;
    const levels: 2 | 3 = rng() < 0.62 ? 3 : 2;
    const profile = pick(levels === 3 ? PROFILES_3 : PROFILES_2);
    if (wideRooms) {
      // Clear of the left-shoulder trench + alcove (ends ~414) and of the
      // second deck (starts >= 0.72 * segW).
      addTerrace(
        seg.x0 + segW * rand(0.4, 0.58),
        levels,
        profile,
        56,
        92,
        seg.x0 + 432,
        seg.x0 + segW * 0.68,
      );
      addTerrace(
        seg.x0 + segW * 0.8,
        2,
        pick(PROFILES_2),
        50,
        70,
        seg.x0 + segW * 0.72,
        seg.x1 - 46,
      );
    } else {
      addTerrace(
        seg.x0 + segW * rand(0.36, 0.62),
        levels,
        profile,
        56,
        92,
        seg.x0 + 40,
        seg.x0 + segW * 0.72,
      );
    }
  });

  /* ---------------- Static platforms ---------------- */
  const platforms: StaticPlatformDef[] = [];
  const inBossZone = (x0: number, x1: number): boolean =>
    !!bossSeg && overlapsX(x0, x1, bossSeg.x0 + 50, bossSeg.x1 - 50);

  // Elevated starter ledge: low enough to jump onto from the ground with a
  // comfortable margin, high enough that the 136 px ground corridor stays open.
  const firstX = 410 + ((level * 37) % 90);
  const firstTopY = 468 + ((level * 23) % 3) * 8;
  const firstW = 140 + ((level * 11) % 50);
  const first: StaticPlatformDef = {
    x: firstX,
    topY: firstTopY,
    w: firstW,
    h: PLATFORM_H,
    tier: 2,
  };
  platforms.push(first);

  const bossStyle = bossLevel
    ? BOSS_ARENA_STYLES[(Math.floor(level / 3) - 1) % BOSS_ARENA_STYLES.length]
    : null;
  let bossArena: BossArenaDef | null = null;
  const bossSpecs: { x: number; topY: number; w: number }[] = [];
  if (bossStyle && bossSeg) {
    const bcx = Math.round((bossSeg.x0 + bossSeg.x1) / 2);
    const half = Math.min(410, Math.floor((waveLayout.segW - 140) / 2));
    bossArena = {
      style: bossStyle.style,
      name: bossStyle.name,
      x0: bcx - half,
      x1: bcx + half,
      centerX: bcx,
    };
    for (const s of bossStyle.platforms) {
      bossSpecs.push({ x: bcx + s.dx, topY: s.topY, w: s.w });
    }
  }

  // Just two roomy floating ledges per non-boss wave room, placed at the
  // shoulders of the room with plenty of open air and ground between them.
  const BASE_TOPS = [486, 480, 474, 468];
  waveSegs.forEach((seg, i) => {
    if (bossLevel && i === waveSegs.length - 1) return;
    const fracs = [0.27, 0.73];
    fracs.forEach((baseFrac, j) => {
      const w = round(rand(148, 214), 2);
      const frac = baseFrac + rand(-0.03, 0.03);
      const x = round(
        clamp(
          seg.x0 + segW * frac + rand(-22, 22),
          seg.x0 + 70 + w / 2,
          seg.x1 - 70 - w / 2,
        ),
        2,
      );
      platforms.push({
        x,
        topY: BASE_TOPS[(level + i * 2 + j) % BASE_TOPS.length],
        w,
        h: PLATFORM_H,
        tier: 0,
      });
    });
  });
  for (const spec of bossSpecs) {
    platforms.push({
      x: spec.x,
      topY: spec.topY,
      w: spec.w,
      h: PLATFORM_H,
      tier: 3,
    });
  }

  /* ---------------- Upper ledges ---------------- */
  const upperTarget = cfg.uppers + (level > 4 ? 1 : 0);
  let upperCount = 0;
  for (let i = 0; i < upperTarget * 14 && upperCount < upperTarget; i++) {
    // Upper ledges sit 124..172 px above a base ledge (full use of the top of
    // the arena, still inside the 176 px jump step). Each one hugs one side of
    // its base ledge and overhangs the gap by at most 22 px, leaving a 64+ px
    // exposed takeoff shelf on the base and keeping the gaps open for pads.
    const anchors = platforms.filter((p) => p.tier === 0 || p.tier === 2);
    if (anchors.length === 0) break;
    const anchor = pick(anchors);
    const side = rng() < 0.5 ? -1 : 1;
    const overhang = round(rand(8, 22), 2);
    const wMax = Math.min(128, anchor.w + overhang - 64);
    const wMin = 80;
    if (wMax < wMin) continue;
    const w = round(rand(wMin, wMax), 2);
    const rise = round(rand(124, 172), 2);
    const topY = anchor.topY - rise;
    if (topY < 290) continue;
    const x = anchor.x + side * ((anchor.w - w) / 2 + overhang);
    const x0 = x - w / 2;
    const x1 = x + w / 2;
    if (x0 < 300 || x1 > ARENA_W - 70) continue;
    if (inBossZone(x0, x1)) continue;
    const hits = platforms.some(
      (p) =>
        overlapsX(x0 - 20, x1 + 20, p.x - p.w / 2, p.x + p.w / 2) &&
        Math.abs(p.topY - topY) < 54,
    );
    if (hits) continue;
    platforms.push({ x, topY, w, h: PLATFORM_H, tier: 1 });
    upperCount++;
  }

  /* ---------------- Pits, bridges & extraction bay ---------------- */
  // Pits are real holes in the floor solid: one wide gap pit between every
  // pair of wave rooms (the first gap is bridged, the second is always an open
  // jump, later gaps are seeded) plus one short combat trench in each wide
  // room's left shoulder. The final 236 px of the arena is the exit bay.
  const pits: PitDef[] = [];
  const bridges: BridgeDef[] = [];
  const BRIDGE_STYLES: BridgeStyle[] = ['plank', 'stone', 'energy'];
  const addPit = (
    x0In: number,
    x1In: number,
    kind: PitDef['kind'],
    bridged: boolean,
  ): void => {
    const x0 = Math.round(x0In);
    const x1 = Math.round(x1In);
    let bridge: BridgeDef | null = null;
    if (bridged) {
      bridge = {
        x0: x0 - 12,
        x1: x1 + 12,
        topY: GROUND_TOP - 6,
        style: pick(BRIDGE_STYLES),
      };
      bridges.push(bridge);
    }
    pits.push({ x0, x1, kind, bridge });
  };
  const gapBridged: boolean[] = [];
  for (let i = 0; i < waveSegs.length - 1; i++) {
    const gx0 = waveSegs[i].x1;
    const gx1 = waveSegs[i + 1].x0;
    const w = Math.round(rand(132, 150));
    const cx = Math.round((gx0 + gx1) / 2 + rand(-8, 8));
    let x0 = Math.round(cx - w / 2);
    x0 = Math.max(gx0 + 46, Math.min(gx1 - 46 - w, x0));
    const bridged = i === 0 ? true : i === 1 ? false : rng() < 0.45;
    gapBridged.push(bridged);
    addPit(x0, x0 + w, 'gap', bridged);
  }
  waveSegs.forEach((seg, i) => {
    if (bossLevel && i === waveSegs.length - 1) return;
    if (!wideRooms) return;
    // Wide-room shoulders get a short combat trench, but only when the room
    // does not open straight out of an unbridged gap: the landing lip after a
    // 300 px running jump needs room to brake before the next hole.
    if (i > 0 && !gapBridged[i - 1]) return;
    const w = Math.round(rand(84, 100));
    const x0 = Math.round(seg.x0 + 150 + rand(0, 10));
    addPit(x0, x0 + w, 'trench', false);
  });
  pits.sort((a, b) => a.x0 - b.x0);
  bridges.sort((a, b) => a.x0 - b.x0);

  const extMode: ExtractionBayDef['mode'] = rng() < 0.5 ? 'elevated' : 'recessed';
  const extraction: ExtractionBayDef = {
    x0: ARENA_W - 236,
    x1: ARENA_W,
    floorY: extMode === 'elevated' ? GROUND_TOP - 20 : GROUND_TOP + 22,
    liftX: ARENA_W - 136,
    mode: extMode,
  };

  const groundSpans: GroundSpanDef[] = [];
  let floorCursor = 0;
  for (const pit of pits) {
    if (pit.x0 > floorCursor + 0.5) {
      groundSpans.push({ x0: floorCursor, x1: pit.x0 });
    }
    floorCursor = Math.max(floorCursor, pit.x1);
  }
  if (floorCursor < extraction.x0 - 0.5) {
    groundSpans.push({ x0: floorCursor, x1: extraction.x0 });
  }

  /* ---------------- Side alcoves ---------------- */
  // Recessed, covered bays at ground level on the shoulder of every non-boss
  // room. They are purely architectural (non-blocking) and slowly heal the
  // hero while standing inside, rewarding a short hold in a calm pocket.
  const alcoves: AlcoveDef[] = [];
  waveSegs.forEach((seg, i) => {
    if (bossLevel && i === waveSegs.length - 1) return;
    const w = wideRooms ? Math.round(rand(134, 148)) : Math.round(122 + rand(0, 12));
    const cx = wideRooms
      ? round(seg.x0 + 338 + rand(-4, 4), 2)
      : round(seg.x1 - 92 + rand(-4, 4), 2);
    const x0 = cx - w / 2;
    const x1 = cx + w / 2;
    const blocked =
      x0 < seg.x0 + 40 ||
      x1 > seg.x1 - 20 ||
      pits.some((p) => overlapsX(x0 - 10, x1 + 10, p.x0, p.x1)) ||
      terrain.some((t) => overlapsX(x0 - 8, x1 + 8, t.x - t.w / 2, t.x + t.w / 2));
    if (!blocked) {
      alcoves.push({
        x: cx,
        w,
        topY: GROUND_TOP - 120,
        side: cx < (seg.x0 + seg.x1) / 2 ? -1 : 1,
      });
    }
  });

  const freeIntervals = (
    blocked: [number, number][],
    lo: number,
    hi: number,
  ): [number, number][] => {
    const clipped = blocked
      .map(
        ([a, b]) =>
          [Math.max(lo, Math.min(a, b)), Math.min(hi, Math.max(a, b))] as [
            number,
            number,
          ],
      )
      .filter(([a, b]) => b > a)
      .sort((p, q) => p[0] - q[0]);
    const out: [number, number][] = [];
    let cursor = lo;
    for (const [a, b] of clipped) {
      if (a > cursor) out.push([cursor, a]);
      cursor = Math.max(cursor, b);
    }
    if (cursor < hi) out.push([cursor, hi]);
    return out;
  };

  /* ---------------- Bounce pads ---------------- */
  // Pads launch straight up (apex ~379 px), so each pad sits on solid base
  // floor with an open sky column. One pad is always pinned to the solid lip
  // at the edge of the first open gap; the rest spread across the arena.
  const pads: BouncePadDef[] = [];
  const padTarget = cfg.pads;
  const PAD_COLUMN = PAD_W / 2 + 20;
  const PAD_MIN_X = 320;
  const PAD_MAX_X = ARENA_W - 90;
  const padBlocked: [number, number][] = [];
  for (const p of platforms) {
    padBlocked.push([p.x - p.w / 2 - PAD_COLUMN, p.x + p.w / 2 + PAD_COLUMN]);
  }
  for (const t of terrain) {
    padBlocked.push([t.x - t.w / 2 - PAD_COLUMN, t.x + t.w / 2 + PAD_COLUMN]);
  }
  for (const a of alcoves) {
    padBlocked.push([a.x - a.w / 2 - 26, a.x + a.w / 2 + 26]);
  }
  for (const p of pits) {
    padBlocked.push([p.x0 - PAD_COLUMN, p.x1 + PAD_COLUMN]);
  }
  padBlocked.push([extraction.x0 - 46, ARENA_W]);
  for (const seg of waveSegs) {
    padBlocked.push([seg.x0 - 64, seg.x0 + 64]);
    padBlocked.push([seg.x1 - 64, seg.x1 + 64]);
  }
  const chosenPads: number[] = [];
  const openGap = pits.find((p) => p.kind === 'gap' && !p.bridge);
  if (openGap && padTarget > 0) {
    // Pin the pad at the open gap's home-room lip, but keep it a full pad plus
    // margin inside the room boundary so it never overlaps a wave-lock barrier
    // (otherwise a hero pinned on the barrier would bounce endlessly on it).
    let hostEnd = -1;
    for (const seg of waveSegs) if (seg.x1 <= openGap.x0) hostEnd = seg.x1;
    const edgeX = round(
      Math.min(openGap.x0 - PAD_W / 2 - 8, hostEnd - PAD_W / 2 - 40),
      2,
    );
    if (edgeX >= PAD_MIN_X && edgeX <= PAD_MAX_X) chosenPads.push(edgeX);
  }
  const padSpots = freeIntervals(padBlocked, PAD_MIN_X, PAD_MAX_X)
    .map(([a, b]) => round((a + b) / 2, 2))
    .filter((x) => x >= PAD_MIN_X && x <= PAD_MAX_X);
  while (chosenPads.length < padTarget && padSpots.length > 0) {
    let best = -1;
    let bestDist = -1;
    for (const spot of padSpots) {
      if (chosenPads.some((x) => Math.abs(x - spot) < PAD_W + 44)) continue;
      const nearest = Math.min(...chosenPads.map((x) => Math.abs(x - spot)));
      if (nearest > bestDist) {
        bestDist = nearest;
        best = spot;
      }
    }
    if (best < 0) break;
    chosenPads.push(best);
  }
  if (chosenPads.length === 0 && padSpots.length > 0) chosenPads.push(padSpots[0]);
  for (const x of chosenPads) pads.push({ x, w: PAD_W, power: 1200 });

  /* ---------------- Moving platforms ---------------- */
  // Movers (oscillating gantries + vertical lifts) live in the remaining
  // open-sky gaps and keep the full ground corridor clear at their lowest.
  const movers: MovingPlatformDef[] = [];
  const moverTarget = Math.min(4, cfg.movers + (level > 4 ? 1 : 0));
  const moverBlocked = (): [number, number][] => {
    const out: [number, number][] = [];
    for (const p of platforms) {
      out.push([p.x - p.w / 2 - 26, p.x + p.w / 2 + 26]);
    }
    for (const t of terrain) {
      out.push([t.x - t.w / 2 - 28, t.x + t.w / 2 + 28]);
    }
    for (const a of alcoves) {
      out.push([a.x - a.w / 2 - 30, a.x + a.w / 2 + 30]);
    }
    for (const seg of waveSegs) {
      out.push([seg.x0 - 48, seg.x0 + 48]);
      out.push([seg.x1 - 48, seg.x1 + 48]);
    }
    for (const pad of pads) {
      out.push([pad.x - PAD_COLUMN - 26, pad.x + PAD_COLUMN + 26]);
    }
    out.push([extraction.x0 - 76, ARENA_W]);
    for (const m of movers) {
      const half = m.w / 2 + (m.axis === 'x' ? m.range : 0) + 26;
      out.push([m.baseX - half, m.baseX + half]);
    }
    return out;
  };
  for (let i = 0; i < moverTarget * 200 && movers.length < moverTarget; i++) {
    const axis: 'x' | 'y' = rng() < 0.5 ? 'x' : 'y';
    const w = axis === 'x' ? round(rand(92, 116), 2) : round(rand(104, 132), 2);
    const range = axis === 'x' ? round(rand(40, 68), 2) : round(rand(36, 52), 2);
    const speed = axis === 'x' ? round(rand(46, 64), 2) : round(rand(30, 42), 2);
    const baseTopY =
      axis === 'x' ? round(rand(466, 480), 2) : round(486 - range, 2);
    const halfExtent = w / 2 + (axis === 'x' ? range : 0);
    const intervals = freeIntervals(moverBlocked(), 300, ARENA_W - 50).filter(
      ([a, b]) => b - a >= 2 * halfExtent,
    );
    if (intervals.length === 0) continue;
    const weights = intervals.map(([a, b]) => b - a - 2 * halfExtent + 1);
    const total = weights.reduce((s, v) => s + v, 0);
    let roll = rng() * total;
    let pickIdx = 0;
    while (pickIdx < intervals.length - 1 && roll > weights[pickIdx]) {
      roll -= weights[pickIdx];
      pickIdx++;
    }
    const [a, b] = intervals[pickIdx];
    const baseX = round(rand(a + halfExtent, b - halfExtent), 2);
    movers.push({
      baseX,
      baseTopY,
      w,
      h: 16,
      axis,
      range,
      speed,
      phase: rng(),
    });
  }

  /* ---------------- Hazards ---------------- */
  // Ground spike strips / acid pools stay inside wave rooms on continuous
  // base floor, clear of pits, bridges, adamant alcoves, terraces, pads and
  // moving platforms. The huge arena still leaves plenty of free movement.
  const hazards: HazardDef[] = [];
  const hazardTarget = clamp(
    Math.round(cfg.hazards * 0.4) + (level > 6 ? 1 : 0) + diff.hazardDelta,
    1,
    4,
  );
  const hazardZones: [number, number][] = waveSegs.map((seg) => [
    seg.x0 + 140,
    seg.x1 - 140,
  ]);
  const HAZARD_GAP = 150;
  const HAZARD_TERRAIN_CLEAR = 64;
  const HAZARD_PAD_CLEAR = 56;
  const HAZARD_MOVER_CLEAR = 36;
  const hazardBlocked = (x0: number, x1: number): boolean => {
    if (
      hazards.some((h) =>
        overlapsX(x0 - HAZARD_GAP, x1 + HAZARD_GAP, h.x - h.w / 2, h.x + h.w / 2),
      )
    ) {
      return true;
    }
    if (
      terrain.some((t) =>
        overlapsX(
          x0 - HAZARD_TERRAIN_CLEAR,
          x1 + HAZARD_TERRAIN_CLEAR,
          t.x - t.w / 2,
          t.x + t.w / 2,
        ),
      )
    ) {
      return true;
    }
    if (
      pads.some((p) =>
        overlapsX(
          x0 - HAZARD_PAD_CLEAR,
          x1 + HAZARD_PAD_CLEAR,
          p.x - PAD_W / 2,
          p.x + PAD_W / 2,
        ),
      )
    ) {
      return true;
    }
    if (
      alcoves.some((a) =>
        overlapsX(x0 - 24, x1 + 24, a.x - a.w / 2, a.x + a.w / 2),
      )
    ) {
      return true;
    }
    if (
      !groundSpans.some(
        (sp) => x0 >= sp.x0 + 10 && x1 <= sp.x1 - 10 && x1 - x0 >= 40,
      )
    ) {
      return true;
    }
    return movers.some((m) => {
      const lo =
        (m.axis === 'x' ? m.baseX - m.range : m.baseX) -
        m.w / 2 -
        HAZARD_MOVER_CLEAR;
      const hi =
        (m.axis === 'x' ? m.baseX + m.range : m.baseX) +
        m.w / 2 +
        HAZARD_MOVER_CLEAR;
      return overlapsX(x0, x1, lo, hi);
    });
  };
  for (let i = 0; i < hazardTarget * 90 && hazards.length < hazardTarget; i++) {
    const zone = hazardZones[(i + hazards.length * 2) % hazardZones.length];
    const w = round(rand(100, 146), 2);
    const x = round(rand(zone[0] + w / 2, zone[1] - w / 2), 2);
    const x0 = x - w / 2;
    const x1 = x + w / 2;
    if (x0 < zone[0] - 1 || x1 > zone[1] + 1) continue;
    if (hazardBlocked(x0, x1)) continue;
    const type = pick(cfg.hazardBias);
    hazards.push({
      type,
      x,
      w,
      cycle:
        type === 'spikes'
          ? round(rand(3.1, 3.8), 0.05)
          : round(rand(2.6, 3.6), 0.05),
      phase: rng(),
      dmg: type === 'spikes' ? 14 : 10,
    });
  }

  /* ---------------- Overhead crusher gates ---------------- */
  // Piston heads drop from the upper arena and slam down to a fixed floor-safe
  // depth (>=136 px above base ground), so they never block the hero lane.
  const crushers: CrusherDef[] = [];
  const crusherTarget = 2 + (level > 4 ? 1 : 0);
  const crusherNearBarrier = (x: number, halfW: number): boolean =>
    waveSegs.some(
      (seg) =>
        Math.abs(x - seg.x0) < halfW + 52 || Math.abs(x - seg.x1) < halfW + 52,
    );
  const crusherBlocked = (def: CrusherDef): boolean => {
    const half = def.w / 2;
    if (crusherNearBarrier(def.x, half)) return true;
    if (def.x + half > extraction.x0 - 54) return true;
    if (bossArena && def.x > bossArena.x0 - 30 && def.x < bossArena.x1 + 30) {
      return true;
    }
    if (
      platforms.some((p) =>
        overlapsX(def.x - half - 14, def.x + half + 14, p.x - p.w / 2, p.x + p.w / 2),
      )
    ) {
      return true;
    }
    if (
      movers.some((m) => {
        const lo = (m.axis === 'x' ? m.baseX - m.range : m.baseX) - m.w / 2 - 16;
        const hi = (m.axis === 'x' ? m.baseX + m.range : m.baseX) + m.w / 2 + 16;
        return overlapsX(def.x - half - 10, def.x + half + 10, lo, hi);
      })
    ) {
      return true;
    }
    if (
      pads.some((p) =>
        overlapsX(def.x - half - 22, def.x + half + 22, p.x - PAD_W / 2, p.x + PAD_W / 2),
      )
    ) {
      return true;
    }
    if (
      hazards.some((h) =>
        overlapsX(def.x - half - 18, def.x + half + 18, h.x - h.w / 2, h.x + h.w / 2),
      )
    ) {
      return true;
    }
    if (
      alcoves.some((a) =>
        overlapsX(def.x - half - 12, def.x + half + 12, a.x - a.w / 2, a.x + a.w / 2),
      )
    ) {
      return true;
    }
    // Keep the press lane clear of terraces and pits so the head never meets a
    // raised floor and its telegraph rings never hang over a hole.
    if (
      terrain.some((t) =>
        overlapsX(def.x - half - 16, def.x + half + 16, t.x - t.w / 2, t.x + t.w / 2),
      )
    ) {
      return true;
    }
    if (pits.some((p) => overlapsX(def.x - half - 10, def.x + half + 10, p.x0, p.x1))) {
      return true;
    }
    return crushers.some((c) =>
      overlapsX(def.x - half - 36, def.x + half + 36, c.x - c.w / 2, c.x + c.w / 2),
    );
  };
  const CRUSHER_BOTTOM_LIMIT = GROUND_TOP - MIN_GROUND_CLEARANCE;
  const makeCrusher = (x: number): CrusherDef => {
    const w = round(rand(70, 92), 2);
    const h = round(rand(62, 80), 2);
    const downY = round(CRUSHER_BOTTOM_LIMIT - h - rand(0, 10), 2);
    return {
      x: round(x, 2),
      w,
      h,
      upY: round(downY - rand(156, 198), 2),
      downY,
      cycle: round(rand(3.6, 4.6), 0.1),
      phase: rng(),
      dmg: Math.round(rand(16, 22)),
    };
  };
  const crusherSpots: number[] = [344, 476, 640, 780];
  waveSegs.forEach((seg, i) => {
    if (bossLevel && i === waveSegs.length - 1) return;
    for (const frac of [0.21, 0.34, 0.5, 0.64, 0.78, 0.9]) {
      crusherSpots.push(round(seg.x0 + segW * frac + rand(-14, 14), 2));
    }
  });
  for (let pass = 0; pass < 3 && crushers.length < crusherTarget; pass++) {
    for (let i = 0; i < crusherSpots.length && crushers.length < crusherTarget; i++) {
      const spot = crusherSpots[(i * 5 + pass * 3 + level) % crusherSpots.length];
      if (crushers.some((c) => Math.abs(c.x - spot) < 70)) continue;
      const def = makeCrusher(spot);
      if (!crusherBlocked(def)) crushers.push(def);
    }
  }
  if (crushers.length === 0) {
    for (let x = 300; x <= extraction.x0 - 70 && crushers.length < crusherTarget; x += 22) {
      const def = makeCrusher(x);
      if (!crusherBlocked(def)) crushers.push(def);
    }
  }

  /* ---------------- Breakable barricades & explosive barrels ---------------- */
  const barrierClear = (x: number, halfW: number, margin = 60): boolean =>
    !waveSegs.some(
      (seg) =>
        Math.abs(x - seg.x0) < halfW + margin ||
        Math.abs(x - seg.x1) < halfW + margin,
    );
  const propBlocked = (x: number, halfW: number): boolean => {
    if (x < 290 || x > extraction.x0 - 50) return true;
    if (!groundSpans.some((sp) => x - halfW - 10 >= sp.x0 && x + halfW + 10 <= sp.x1)) {
      return true;
    }
    if (!barrierClear(x, halfW, 60)) return true;
    if (bossArena && x > bossArena.x0 - 12 && x < bossArena.x1 + 12) return true;
    if (terrain.some((t) => overlapsX(x - halfW - 14, x + halfW + 14, t.x - t.w / 2, t.x + t.w / 2))) {
      return true;
    }
    if (alcoves.some((a) => overlapsX(x - halfW - 8, x + halfW + 8, a.x - a.w / 2, a.x + a.w / 2))) {
      return true;
    }
    if (pads.some((p) => overlapsX(x - halfW - 24, x + halfW + 24, p.x - p.w / 2, p.x + p.w / 2))) {
      return true;
    }
    if (hazards.some((h) => overlapsX(x - halfW - 18, x + halfW + 18, h.x - h.w / 2, h.x + h.w / 2))) {
      return true;
    }
    return crushers.some((c) =>
      overlapsX(x - halfW - 8, x + halfW + 8, c.x - c.w / 2 - 18, c.x + c.w / 2 + 18),
    );
  };
  const roomGroundSpots = (amp: number): number[] => {
    const out: number[] = [];
    for (let x = 304; x <= WAVE_FIRST_X - 104; x += 26) out.push(x);
    waveSegs.forEach((seg, i) => {
      if (bossLevel && i === waveSegs.length - 1) return;
      for (const frac of [0.1, 0.22, 0.34, 0.46, 0.58, 0.7, 0.82, 0.92]) {
        out.push(
          round(
            clamp(seg.x0 + segW * frac + rand(-amp, amp), seg.x0 + 74, seg.x1 - 74),
            2,
          ),
        );
      }
    });
    out.push(round(lastSegX1(waveSegs) + 42, 2));
    return out;
  };
  function lastSegX1(segs: WaveSpan[]): number {
    return segs[segs.length - 1].x1;
  }

  const barricades: BarricadeDef[] = [];
  const barricadeTarget = clamp(2 + (level > 2 ? 1 : 0) + (level > 6 ? 1 : 0), 2, 4);
  const barricadeSpots = roomGroundSpots(16).filter((x) => !propBlocked(x, 38));
  const chosenBarr: number[] = [];
  for (let step = 0; step < barricadeSpots.length && barricades.length < barricadeTarget; step++) {
    const idx = Math.floor(((step + 0.5) * barricadeSpots.length) / barricadeTarget) % barricadeSpots.length;
    const x = barricadeSpots[idx];
    if (chosenBarr.some((cx) => Math.abs(cx - x) < 96)) continue;
    chosenBarr.push(x);
    const w = round(pick([62, 68, 76]) + rand(0, 4), 2);
    const h = round(rand(52, 62), 2);
    barricades.push({
      x,
      surfaceY: GROUND_TOP,
      w,
      h,
      kind: pick(['plank', 'stone', 'energy'] as BarricadeKind[]),
      hp: Math.round(rand(40, 56) + (level > 3 ? 8 : 0)),
    });
  }
  if (barricades.length === 0) {
    for (let x = 304; x <= extraction.x0 - 60 && barricades.length < barricadeTarget; x += 18) {
      if (propBlocked(x, 38)) continue;
      barricades.push({
        x: Math.round(x),
        surfaceY: GROUND_TOP,
        w: 66,
        h: 56,
        kind: 'plank',
        hp: 46,
      });
      break;
    }
  }

  const barrels: BarrelDef[] = [];
  const barrelTarget = clamp(2 + (level > 2 ? 1 : 0) + (level > 5 ? 1 : 0), 2, 4);
  const barrelSpots = roomGroundSpots(20).filter(
    (x) =>
      !propBlocked(x, 22) &&
      !barricades.some((b) => Math.abs(b.x - x) < b.w / 2 + 28),
  );
  for (let step = 0; step < barrelSpots.length && barrels.length < barrelTarget; step++) {
    const idx = Math.floor(((step + 0.5) * barrelSpots.length) / barrelTarget) % barrelSpots.length;
    const x = barrelSpots[idx];
    if (barrels.some((b) => Math.abs(b.x - x) < 60)) continue;
    if (barricades.some((b) => Math.abs(b.x - x) < b.w / 2 + 26)) continue;
    barrels.push({
      x,
      surfaceY: GROUND_TOP,
      hp: irand(8, 12),
      radius: round(rand(112, 140), 2),
      dmg: Math.round(rand(24, 32)),
    });
  }
  if (barrels.length === 0) {
    for (let x = 304; x <= extraction.x0 - 60 && barrels.length < barrelTarget; x += 16) {
      if (propBlocked(x, 22)) continue;
      if (barricades.some((b) => Math.abs(b.x - x) < b.w / 2 + 26)) continue;
      barrels.push({
        x: Math.round(x),
        surfaceY: GROUND_TOP,
        hp: 10,
        radius: 124,
        dmg: 26,
      });
      if (barrels.length >= 1) break;
    }
  }

  /* ---------------- Crates ---------------- */
  const crateTarget = Math.min(7, Math.max(4, cfg.crates - 1 + extra));
  const crates: CrateDef[] = [];
  const dropRoll = (): CrateDrop => (rng() < 0.4 ? 'heal' : 'coins');
  const usedPlatforms = new Set<StaticPlatformDef>();
  const crateClash = (x: number, surfaceY: number): boolean =>
    crates.some((c) => Math.abs(c.x - x) < 58 && Math.abs(c.surfaceY - surfaceY) < 50);
  const padNear = (x: number, halfW: number): boolean =>
    pads.some((p) => Math.abs(p.x - x) < halfW + p.w / 2 + 26);
  const hazardNear = (x: number, halfW: number): boolean =>
    hazards.some((h) =>
      overlapsX(x - halfW - 26, x + halfW + 26, h.x - h.w / 2, h.x + h.w / 2),
    );
  const propNear = (x: number, halfW: number): boolean =>
    barricades.some((b) => overlapsX(x - halfW - 24, x + halfW + 24, b.x - b.w / 2, b.x + b.w / 2)) ||
    barrels.some((b) => Math.abs(b.x - x) < halfW + 26) ||
    crushers.some((c) => overlapsX(x - halfW - 14, x + halfW + 14, c.x - c.w / 2, c.x + c.w / 2)) ||
    alcoves.some((a) => overlapsX(x - halfW - 8, x + halfW + 8, a.x - a.w / 2, a.x + a.w / 2));

  // Prefer upper ledges first (visible reward for climbing), then base ledges.
  const cratePlatforms = [...platforms].sort((a, b) => a.tier - b.tier || a.topY - b.topY);
  for (const p of cratePlatforms) {
    if (crates.length >= crateTarget - 1) break;
    if (usedPlatforms.has(p)) continue;
    if (inBossZone(p.x - 30, p.x + 30) && p.topY < 490) continue;
    const x = round(clamp(p.x + rand(-p.w * 0.22, p.w * 0.22), p.x - p.w / 2 + 30, p.x + p.w / 2 - 30), 2);
    if (crateClash(x, p.topY)) continue;
    crates.push({ x, surfaceY: p.topY, drop: dropRoll(), hp: irand(18, 24) });
    usedPlatforms.add(p);
  }

  // Ground crates only on continuous base floor in calm pockets, never on a
  // bridge, over a pit, inside an alcove or tangled with traps and barrels.
  const groundSlots: number[] = [];
  for (let x = 300; x <= WAVE_FIRST_X - 120; x += 52) groundSlots.push(x);
  for (const seg of waveSegs) {
    groundSlots.push(seg.x0 + 92, seg.x0 + 140, seg.x1 - 140, seg.x1 - 92);
  }
  groundSlots.push(Math.round(waveSegs[waveSegs.length - 1].x1 + 42));
  const terrainNear = (x: number, halfW: number): boolean =>
    terrain.some((t) =>
      overlapsX(x - halfW - 24, x + halfW + 24, t.x - t.w / 2, t.x + t.w / 2),
    );
  let groundPlaced = 0;
  const groundTarget = Math.min(3, crateTarget - crates.length);
  for (let i = 0; i < groundSlots.length && groundPlaced < groundTarget && crates.length < crateTarget; i++) {
    const idx = (i * 7 + level * 3) % groundSlots.length;
    const x = groundSlots[idx];
    if (!groundSpans.some((sp) => x - CRATE_HALF - 8 >= sp.x0 && x + CRATE_HALF + 8 <= sp.x1)) continue;
    if (padNear(x, CRATE_HALF) || hazardNear(x, CRATE_HALF) || terrainNear(x, CRATE_HALF)) continue;
    if (propNear(x, CRATE_HALF) || crateClash(x, GROUND_TOP)) continue;
    crates.push({ x, surfaceY: GROUND_TOP, drop: dropRoll(), hp: irand(18, 24) });
    groundPlaced++;
  }
  // Guarantee both drop types exist in every level.
  if (crates.length > 0) {
    if (!crates.some((c) => c.drop === 'heal')) crates[0].drop = 'heal';
    if (!crates.some((c) => c.drop === 'coins')) {
      const healCount = crates.filter((c) => c.drop === 'heal').length;
      const target =
        (healCount > 1 ? crates.find((c) => c.drop === 'heal') : undefined) ??
        crates[crates.length - 1];
      target.drop = 'coins';
    }
  }

  const layoutHash = hash32(
    [
      ...platforms.map((p) => `${Math.round(p.x)}:${p.topY}:${Math.round(p.w)}`),
      ...terrain.map((t) => `t${Math.round(t.x)}:${t.topY}:${Math.round(t.w)}`),
      ...pits.map((p) => `p${p.x0}:${p.x1}:${p.kind}:${p.bridge ? p.bridge.style : 'open'}`),
      `x${extraction.mode}:${extraction.floorY}`,
      ...alcoves.map((a) => `a${Math.round(a.x)}:${Math.round(a.w)}`),
      ...barricades.map((b) => `b${Math.round(b.x)}:${b.kind}`),
      ...barrels.map((b) => `e${Math.round(b.x)}`),
      ...crushers.map((c) => `c${Math.round(c.x)}:${Math.round(c.w)}`),
    ].join('|').length * 131 +
      seed,
  )
    .toString(16)
    .padStart(8, '0');

  const plan: LevelPlan = {
    level,
    themeIndex,
    theme,
    variant,
    difficulty: diff.id,
    boss: bossLevel,
    bossArena,
    layoutHash,
    backdropSeed: hash32(level * 2654435761 + themeIndex * 97 + variant * 7919),
    terrain,
    groundSpans,
    pits,
    bridges,
    alcoves,
    extraction,
    barricades,
    barrels,
    crushers,
    platforms,
    movers,
    hazards,
    pads,
    crates,
    report: {
      ok: true,
      unreachable: [],
      maxRise: 0,
      maxBaseGap: 0,
      maxGap: 0,
      maxHazardWidth: 0,
      minClearance: 999,
      checked: 0,
      moversOk: true,
      groundOk: true,
      crushersOk: true,
      maxPitWidth: 0,
      minSpanW: 999,
      bridgeCount: 0,
    },
  };

  // Defensive prune: drop any platform (and its crate) that fails verification.
  for (let pass = 0; pass < 4; pass++) {
    const report = verifyLevelPlan(plan);
    plan.report = report;
    if (report.ok) break;
    const bad = new Set(report.unreachable);
    plan.platforms = plan.platforms.filter((p) => !bad.has(`${p.x}:${p.topY}`));
    plan.crates = plan.crates.filter((c) => {
      if (c.surfaceY === GROUND_TOP) {
        return plan.groundSpans.some(
          (sp) => c.x - CRATE_HALF - 4 >= sp.x0 && c.x + CRATE_HALF + 4 <= sp.x1,
        );
      }
      return (
        plan.platforms.some(
          (p) => Math.abs(p.topY - c.surfaceY) < 1 && Math.abs(p.x - c.x) <= p.w / 2 + 4,
        ) ||
        plan.terrain.some(
          (t) => Math.abs(t.topY - c.surfaceY) < 1 && Math.abs(t.x - c.x) <= t.w / 2 + 4,
        )
      );
    });
  }

  return plan;
}

export function planSignature(plan: LevelPlan): string {
  const p = plan.platforms
    .slice(0, 4)
    .map((q) => `${Math.round(q.x)}:${q.topY}:${Math.round(q.w)}`)
    .join(',');
  return `${plan.theme.id}#${plan.layoutHash}#${p}`;
}
