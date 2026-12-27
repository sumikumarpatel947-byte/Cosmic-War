/**
 * Chaos Director: per-level twists, style rank, Fever → COSMIC OVERDRIVE and
 * the rotating world-event scheduler. Pure logic — PlayScene owns all FX/UI.
 */

export type TwistId =
  | 'doublejump'
  | 'lowgrav'
  | 'berserk'
  | 'glasscannon'
  | 'coinrain'
  | 'pitparty';

export interface TwistDef {
  id: TwistId;
  name: string;
  sub: string;
  css: string;
  color: number;
}

export const TWISTS: TwistDef[] = [
  { id: 'doublejump', name: 'Double Jump', sub: 'One mid-air jump per airtime', css: '#7df9ff', color: 0x7df9ff },
  // Coin Rain / Pit Party / Berserk sit in the early slots because they never
  // alter jump physics or survivability; Low Gravity and Glass Cannon arrive later.
  { id: 'coinrain', name: 'Coin Rain', sub: 'Every coin is worth triple', css: '#ffd34d', color: 0xffd34d },
  { id: 'berserk', name: 'Berserk Melee', sub: 'Melee +40% damage and faster swings', css: '#ff8a3d', color: 0xff8a3d },
  { id: 'pitparty', name: 'Pit Party', sub: 'Pit rescues blast foes and rain coins', css: '#3dff9e', color: 0x3dff9e },
  { id: 'lowgrav', name: 'Low Gravity', sub: 'Float higher and fall slower', css: '#bfa7ff', color: 0xbfa7ff },
  { id: 'glasscannon', name: 'Glass Cannon', sub: 'Deal 1.6× damage · take 1.5× damage', css: '#ff5c7a', color: 0xff5c7a },
];

export function twistForLevel(level: number): TwistDef {
  return TWISTS[(((level - 1) % TWISTS.length) + TWISTS.length) % TWISTS.length];
}

export type SetPieceId =
  | 'bridgeCollapse'
  | 'railSiege'
  | 'lastStand'
  | 'twistedRematch';

export interface SetPieceDef {
  id: SetPieceId;
  name: string;
  sub: string;
  css: string;
}

export const SETPIECES: Record<SetPieceId, SetPieceDef> = {
  bridgeCollapse: {
    id: 'bridgeCollapse',
    name: 'Collapsing Bridge',
    sub: 'Quake pillars erupt behind you — keep moving forward',
    css: '#ff8a3d',
  },
  railSiege: {
    id: 'railSiege',
    name: 'Rail Gun Siege',
    sub: 'The arena rail cannon sweeps the lane — jump or slip behind it',
    css: '#5eeaff',
  },
  lastStand: {
    id: 'lastStand',
    name: 'Last Stand · 45s',
    sub: 'Endless horde pressure. Survive 45 seconds for a coin bonus',
    css: '#ff5c7a',
  },
  twistedRematch: {
    id: 'twistedRematch',
    name: 'Twisted Rematch',
    sub: 'The mini-boss returns stronger and armed with relic weapons',
    css: '#ff5ce1',
  },
};

/** Every ~3rd level layers a set-piece on top of the normal generated plan. */
export function setPieceForLevel(level: number): SetPieceDef | null {
  if (level >= 12 && level % 12 === 0) return SETPIECES.twistedRematch;
  if (level >= 9 && level % 9 === 0) return SETPIECES.lastStand;
  if (level >= 6 && level % 6 === 0) return SETPIECES.railSiege;
  if (level >= 3 && level % 3 === 0) return SETPIECES.bridgeCollapse;
  return null;
}

/* ---------------- Chaos Events ---------------- */

export type ChaosEventId =
  | 'meteor'
  | 'laser'
  | 'lowgrav'
  | 'goldrush'
  | 'frenzy'
  | 'giant'
  | 'supply'
  | 'bounty'
  | 'weapondrop'
  | 'iaistorm'
  | 'armory';

export interface ChaosEventDef {
  id: ChaosEventId;
  name: string;
  sub: string;
  css: string;
  color: number;
  telegraph: number;
  duration: number;
  core: boolean;
}

export const CHAOS_EVENTS: Record<ChaosEventId, ChaosEventDef> = {
  meteor: { id: 'meteor', name: 'Meteor Shower', sub: 'Red rings mark impact zones — lure foes in!', css: '#ff8a3d', color: 0xff8a3d, telegraph: 1.7, duration: 2.4, core: true },
  laser: { id: 'laser', name: 'Orbital Laser Sweep', sub: 'A rail beam sweeps the arena — jump it or duck behind foes', css: '#ff5c7a', color: 0xff5c7a, telegraph: 1.8, duration: 2.2, core: true },
  lowgrav: { id: 'lowgrav', name: 'Low-G Burst', sub: 'Gravity drops for everyone — juggle them!', css: '#bfa7ff', color: 0xbfa7ff, telegraph: 1.5, duration: 6, core: true },
  goldrush: { id: 'goldrush', name: 'Gold Rush', sub: 'Double coins and a treasure burst', css: '#ffd34d', color: 0xffd34d, telegraph: 1.6, duration: 6, core: true },
  frenzy: { id: 'frenzy', name: 'Frenzy', sub: 'Foes hit faster and harder — score is doubled', css: '#ff8a3d', color: 0xff8a3d, telegraph: 1.6, duration: 7, core: true },
  giant: { id: 'giant', name: 'Giant Elite', sub: 'A colossal brute stomps in — drop it for big loot', css: '#ff7d7d', color: 0xff7d7d, telegraph: 1.7, duration: 5, core: true },
  supply: { id: 'supply', name: 'Supply Piñata', sub: 'Smash the golden piñata for coins and a relic weapon', css: '#ffd34d', color: 0xffd34d, telegraph: 1.6, duration: 4, core: false },
  bounty: { id: 'bounty', name: 'Bounty Contract', sub: 'Marked foe — defeat it in 12s for a 30 coin bounty', css: '#3dff9e', color: 0x3dff9e, telegraph: 1.6, duration: 5, core: false },
  weapondrop: { id: 'weapondrop', name: 'Weapon Drop', sub: 'A relic weapon is incoming!', css: '#7df9ff', color: 0x7df9ff, telegraph: 1.5, duration: 2, core: false },
  iaistorm: { id: 'iaistorm', name: 'Iai Storm', sub: 'Every melee swing launches a crescent wave', css: '#5eeaff', color: 0x5eeaff, telegraph: 1.5, duration: 7, core: false },
  armory: { id: 'armory', name: 'Golden Armory', sub: 'Three relic weapons rain into the arena', css: '#ffe14d', color: 0xffe14d, telegraph: 1.7, duration: 3, core: false },
};

const CORE_ROTATION: ChaosEventId[][] = [
  ['meteor'],
  ['laser'],
  ['lowgrav'],
  ['goldrush', 'frenzy', 'giant'],
];
const EXTRA_POOL: ChaosEventId[] = [
  'supply',
  'bounty',
  'weapondrop',
  'iaistorm',
  'armory',
];

/* ---------------- Style Rank ---------------- */

export type StyleRank = 'D' | 'C' | 'B' | 'A' | 'S';

export interface StyleRankDef {
  r: StyleRank;
  min: number;
  css: string;
}

export const STYLE_RANKS: StyleRankDef[] = [
  { r: 'D', min: 0, css: '#9fb8d8' },
  { r: 'C', min: 120, css: '#7df9ff' },
  { r: 'B', min: 300, css: '#3dff9e' },
  { r: 'A', min: 560, css: '#ffd34d' },
  { r: 'S', min: 900, css: '#ff5ce1' },
];

export function rankFor(style: number): StyleRankDef {
  let out = STYLE_RANKS[0];
  for (const r of STYLE_RANKS) if (style >= r.min) out = r;
  return out;
}

export function rankIndex(r: StyleRank): number {
  return STYLE_RANKS.findIndex((x) => x.r === r);
}

export const OVERDRIVE_TIME = 7;
export const FEVER_MAX = 100;
export const EVENT_MIN_GAP = 45;
export const EVENT_MAX_GAP = 75;

export interface DirectorHost {
  toast(text: string, sub: string, color: string): void;
  onRankUp(rank: StyleRank, css: string): void;
  onOverdriveStart(): void;
  onOverdriveEnd(): void;
  onEventTelegraph(def: ChaosEventDef): void;
  onEventStart(def: ChaosEventDef): void;
  canRunEvent(): boolean;
}

export interface ActiveEvent {
  def: ChaosEventDef;
  stage: 'telegraph' | 'active';
  t: number;
}

const KILL_STYLE: Record<string, number> = {
  brawler: 14,
  brute: 34,
  caster: 18,
  striker: 18,
  summoner: 28,
  construct: 10,
  boss: 90,
};

export class ChaosDirector {
  enabled = true;
  level = 1;
  twist: TwistDef = TWISTS[0];
  style = 0;
  bestStyle = 0;
  rank: StyleRank = 'D';
  styleIdle = 0;
  fever = 0;
  odT = 0;
  odActive = false;
  eventT = 50;
  evt: ActiveEvent | null = null;
  eventsFired = 0;
  private coreCursor = 0;
  private lastExtras: ChaosEventId[] = [];

  constructor(enabled: boolean) {
    this.enabled = enabled;
  }

  beginLevel(level: number, quiet = false): void {
    this.level = level;
    this.twist = twistForLevel(level);
    this.style = 0;
    this.bestStyle = 0;
    this.rank = 'D';
    this.styleIdle = 0;
    this.fever = 0;
    this.odT = 0;
    this.odActive = false;
    this.evt = null;
    this.eventsFired = 0;
    // First event lands after 42–56s (inside the 45–75s cadence window).
    this.eventT = quiet ? 99999 : 42 + Math.random() * 14;
    this.coreCursor = 0;
    this.lastExtras = [];
  }

  /* ---------------- Getters used by gameplay ---------------- */

  get coinMult(): number {
    return this.odActive ? 2 : 1;
  }

  get powerFree(): boolean {
    return this.odActive;
  }

  get powerCdMult(): number {
    return this.odActive ? 0.5 : 1;
  }

  get weaponInfinite(): boolean {
    return this.odActive;
  }

  get attackHaste(): number {
    return this.odActive ? 1.35 : 1;
  }

  get meleeMult(): number {
    return this.twist.id === 'berserk' ? 1.4 : 1;
  }

  get meleeHaste(): number {
    return this.twist.id === 'berserk' ? 1.18 : 1;
  }

  get dealtMult(): number {
    return this.twist.id === 'glasscannon' ? 1.6 : 1;
  }

  get takenMult(): number {
    return this.twist.id === 'glasscannon' ? 1.5 : 1;
  }

  get coinWorth(): number {
    return (this.odActive ? 2 : 1) * (this.twist.id === 'coinrain' ? 3 : 1);
  }

  get hasDoubleJump(): boolean {
    return this.twist.id === 'doublejump';
  }

  get baseLowGrav(): boolean {
    return this.twist.id === 'lowgrav';
  }

  get rankDef(): StyleRankDef {
    return rankFor(this.style);
  }

  /* ---------------- Style / Fever ---------------- */

  addStyle(points: number, host: DirectorHost): void {
    if (!this.enabled || points <= 0) return;
    const prev = rankIndex(this.rank);
    this.style = Math.min(1400, this.style + points * (this.odActive ? 1.5 : 1));
    this.styleIdle = 0;
    if (this.style > this.bestStyle) this.bestStyle = this.style;
    const def = rankFor(this.style);
    this.rank = def.r;
    const now = rankIndex(def.r);
    if (now > prev) host.onRankUp(def.r, def.css);
    if (!this.odActive) this.addFever(points * 0.2, host);
  }

  addFever(n: number, host: DirectorHost): void {
    if (!this.enabled || this.odActive || n <= 0) return;
    this.fever = Math.min(FEVER_MAX, this.fever + n);
    if (this.fever >= FEVER_MAX) this.startOverdrive(host);
  }

  onKill(kind: string, host: DirectorHost): void {
    if (!this.enabled) return;
    const base = KILL_STYLE[kind] ?? 12;
    this.addStyle(base, host);
    // Overdrive kills keep the meter warm so chains can extend the fantasy.
    if (this.odActive) this.odT = Math.min(OVERDRIVE_TIME + 2, this.odT + 0.25);
  }

  onHurt(host?: DirectorHost): void {
    if (!this.enabled) return;
    void host;
    this.style = Math.max(0, this.style * 0.6);
    this.styleIdle = 0;
    const def = rankFor(this.style);
    this.rank = def.r;
    if (!this.odActive) this.fever = Math.max(0, this.fever - 12);
  }

  private startOverdrive(host: DirectorHost): void {
    this.odActive = true;
    this.odT = OVERDRIVE_TIME;
    this.fever = 0;
    host.onOverdriveStart();
  }

  private endOverdrive(host: DirectorHost): void {
    this.odActive = false;
    this.odT = 0;
    host.onOverdriveEnd();
  }

  /* ---------------- Event scheduling ---------------- */

  private pickEvent(): ChaosEventDef {
    const useExtra = Math.random() < 0.4;
    if (useExtra) {
      const pool = EXTRA_POOL.filter((id) => !this.lastExtras.includes(id));
      const pick = (pool.length ? pool : EXTRA_POOL)[
        Math.floor(Math.random() * (pool.length ? pool.length : EXTRA_POOL.length))
      ];
      this.lastExtras.push(pick);
      if (this.lastExtras.length > 3) this.lastExtras.shift();
      return CHAOS_EVENTS[pick];
    }
    const group = CORE_ROTATION[this.coreCursor % CORE_ROTATION.length];
    this.coreCursor++;
    const pick = group[Math.floor(Math.random() * group.length)];
    return CHAOS_EVENTS[pick];
  }

  /** Forces a specific event into telegraph (used by QA + set-pieces). */
  forceEvent(id: ChaosEventId, host: DirectorHost): boolean {
    if (!this.enabled || this.evt) return false;
    const def = CHAOS_EVENTS[id];
    this.evt = { def, stage: 'telegraph', t: def.telegraph };
    host.onEventTelegraph(def);
    return true;
  }

  update(dt: number, host: DirectorHost): void {
    if (!this.enabled) return;

    // Style decay after a short idle window.
    this.styleIdle += dt;
    if (this.styleIdle > 2.2 && this.style > 0) {
      this.style = Math.max(0, this.style - 22 * dt * (this.odActive ? 0.4 : 1));
      this.rank = rankFor(this.style).r;
    }

    if (this.odActive) {
      this.odT -= dt;
      if (this.odT <= 0) this.endOverdrive(host);
    }

    if (this.evt) {
      this.evt.t -= dt;
      if (this.evt.stage === 'telegraph' && this.evt.t <= 0) {
        const def = this.evt.def;
        this.evt = { def, stage: 'active', t: def.duration };
        this.eventsFired++;
        host.onEventStart(def);
      } else if (this.evt.stage === 'active' && this.evt.t <= 0) {
        this.evt = null;
        this.eventT = EVENT_MIN_GAP + Math.random() * (EVENT_MAX_GAP - EVENT_MIN_GAP);
      }
      return;
    }

    this.eventT -= dt;
    if (this.eventT <= 0) {
      if (!host.canRunEvent()) {
        this.eventT = 2;
        return;
      }
      const def = this.pickEvent();
      this.evt = { def, stage: 'telegraph', t: def.telegraph };
      host.onEventTelegraph(def);
    }
  }

  debugState(): string {
    const ev = this.evt
      ? `${this.evt.def.id}:${this.evt.stage}:${this.evt.t.toFixed(1)}`
      : `next:${Math.max(0, this.eventT).toFixed(1)}`;
    return `twist=${this.twist.id} rank=${this.rank} style=${Math.round(this.style)} best=${Math.round(this.bestStyle)} fever=${Math.round(this.fever)} od=${this.odActive ? this.odT.toFixed(1) : 'off'} evt=${ev}`;
  }
}
