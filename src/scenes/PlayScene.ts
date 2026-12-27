import Phaser from 'phaser';
import { Player } from '../game/Player';
import {
  createGameTextures,
  createEnemyTextures,
  createWeaponTextures,
} from '../game/textures';
import { Enemy, EnemyContext, EnemyKind, ENEMY_PAD_PX } from '../game/Enemy';
import { Orb, Coin, TrialOrb, HealPickup } from '../game/Entities';
import { PowerBolt, type BoltOpts } from '../game/Bolts';
import { fxRing, fxFlash, fxLine, fxZap, fxArc, fxBurst, fxColumn } from '../game/fxKit';
import {
  WEAPON_BY_ID,
  WeaponPickup,
  randomWeaponId,
  type WeaponId,
  type WeaponDef,
  type WeaponSwing,
} from '../game/weapons';
import {
  ChaosDirector,
  OVERDRIVE_TIME,
  FEVER_MAX,
  twistForLevel,
  setPieceForLevel,
  rankFor,
  rankIndex,
  type StyleRank,
  type ChaosEventId,
  type ChaosEventDef,
  type DirectorHost,
  type SetPieceDef,
} from '../game/chaosDirector';
import {
  ARENA_W,
  WORLD_H,
  GROUND_TOP,
  CRATE_SIZE,
  CRATE_HALF,
  type LevelPlan,
  type MovingPlatformDef,
  type HazardDef,
  type BouncePadDef,
  type CrateDef,
  type ThemeDef,
  type BridgeStyle,
  type AlcoveDef,
  type BarricadeDef,
  type BarricadeKind,
  type BarrelDef,
  type CrusherDef,
  generateLevelPlan,
} from '../game/themes';
import { ensureThemeArt, type ThemeArtKeys } from '../game/themeArt';
import {
  POWERS,
  POWER_BY_ID,
  POWER_TUNING,
  MODIFIERS,
  MOD_BY_ID,
  loadBests,
  storeBests,
  type ModId,
  type RunBests,
  UPGRADES,
  UPGRADE_BY_ID,
  BASE_MAGNET_RADIUS,
  DIFFICULTY_BY_ID,
  isDifficultyId,
  PowerId,
  DifficultyId,
  UpgradeId,
  PowerSave,
  loadSave,
  storeSave,
  buyPower,
  equipPower,
  isUnlocked,
  buyUpgrade,
  upgradeCost,
  upgradeValue,
  levelClearReward,
} from '../game/powers';
import { WaveManager } from '../game/WaveManager';
import {
  touch,
  resetTouch,
  consumeTouchMelee,
  consumeTouchSwap,
} from '../game/touch';
import { powerGearIcon } from '../ui/cardIcons';
import { sound } from '../game/sound';
import { bootState, qaMode } from '../game/boot';
import { triggerMidgameAd, triggerRewardedAd } from '../platform/crazygamesStub';

export { ARENA_W };

/** Flat coin grant for one completed rewarded-ad view on the level-clear card. */
const AD_REWARD_COINS = 30;

interface MoverRuntime {
  def: MovingPlatformDef;
  rect: Phaser.GameObjects.Rectangle;
  cap: Phaser.GameObjects.Rectangle;
  strip: Phaser.GameObjects.Rectangle;
  under: Phaser.GameObjects.Rectangle;
  rail: Phaser.GameObjects.Graphics;
  x: number;
  topY: number;
}

interface HazardRuntime {
  def: HazardDef;
  g: Phaser.GameObjects.Graphics;
  phase: number;
}

interface PadRuntime {
  def: BouncePadDef;
  g: Phaser.GameObjects.Graphics;
  cooldown: number;
}

interface CrateRuntime {
  def: CrateDef;
  shadow: Phaser.GameObjects.Image;
  rect: Phaser.GameObjects.Rectangle;
  bandH: Phaser.GameObjects.Rectangle;
  bandV: Phaser.GameObjects.Rectangle;
  lock: Phaser.GameObjects.Rectangle;
  hp: number;
  maxHp: number;
  dead: boolean;
  lastSwing: number;
  lastBeamId: number;
  lastHitId: number;
  hitFlash: number;
}

interface BarricadeRuntime {
  def: BarricadeDef;
  shadow: Phaser.GameObjects.Image;
  rect: Phaser.GameObjects.Rectangle;
  core: Phaser.GameObjects.Rectangle;
  band: Phaser.GameObjects.Rectangle;
  lock: Phaser.GameObjects.Rectangle;
  hp: number;
  maxHp: number;
  dead: boolean;
  lastSwing: number;
  lastBeamId: number;
  lastHitId: number;
  hitFlash: number;
}

interface BarrelRuntime {
  def: BarrelDef;
  shadow: Phaser.GameObjects.Image;
  rect: Phaser.GameObjects.Rectangle;
  bandTop: Phaser.GameObjects.Rectangle;
  bandBot: Phaser.GameObjects.Rectangle;
  lock: Phaser.GameObjects.Rectangle;
  hp: number;
  maxHp: number;
  dead: boolean;
  lastSwing: number;
  lastBeamId: number;
  lastHitId: number;
  hitFlash: number;
}

interface CrusherRuntime {
  def: CrusherDef;
  g: Phaser.GameObjects.Graphics;
  headY: number;
  wasDown: boolean;
}

interface PitRim {
  x0: number;
  x1: number;
}

const BARREL_HALF = 17;
const BARREL_H = 44;

function cssColor(color: number): string {
  return `#${(color >>> 0).toString(16).padStart(6, '0').slice(-6)}`;
}

const START_X = 200;
const START_Y = 600;
const WORLD_GRAVITY = 1900;

/** Short, icon-first HUD hints (one compact line per equipped power). */
const POWER_HINTS: Record<PowerId, string> = {
  web: 'K tap: web-line yank + slow · hold: triple root spread',
  mech: 'K tap: repulsor bolt + knockback · hold: chest beam (+DR)',
  storm: 'K tap: shock hammer + chain zap · hold: lightning slam',
  sovereign: 'K tap: seeking orbs ×2 · hold: Aegis (3 blocks + pulse)',
  fist: 'K tap: gauntlet blast · hold: COSMIC FIST (15s)',
};

/* ---------------- Mini objectives ---------------- */

type ObjId = 'crates' | 'coins' | 'kills' | 'powerHits' | 'weaponKills' | 'sweeps';

interface ObjDef {
  id: ObjId;
  label: string;
  goal: number;
  stat: 'crates' | 'coins' | 'kills' | 'powerHits' | 'weaponKills' | 'sweeps';
}

const OBJ_DEFS: Record<ObjId, ObjDef> = {
  crates: { id: 'crates', label: 'Smash 2 supply crates', goal: 2, stat: 'crates' },
  coins: { id: 'coins', label: 'Collect 12 coins', goal: 12, stat: 'coins' },
  kills: { id: 'kills', label: 'Defeat 6 foes', goal: 6, stat: 'kills' },
  powerHits: { id: 'powerHits', label: 'Land 4 power hits', goal: 4, stat: 'powerHits' },
  weaponKills: { id: 'weaponKills', label: 'Defeat 2 foes with a relic weapon', goal: 2, stat: 'weaponKills' },
  sweeps: { id: 'sweeps', label: 'Blast 2+ foes with one power', goal: 1, stat: 'sweeps' },
};

const OBJ_ORDER: ObjId[] = ['crates', 'coins', 'kills', 'powerHits', 'weaponKills', 'sweeps'];

interface ObjRuntime {
  def: ObjDef;
  done: boolean;
}

interface StrikeRuntime {
  x: number;
  y: number;
  r: number;
  /** Seconds until the next impact. */
  t: number;
  delay: number;
  /** For repeating zones (lingering static / fire): time between pulses and remaining life. */
  every: number;
  left: number;
  dmg: number;
  color: number;
  kind: 'meteor' | 'static' | 'fire' | 'shard' | 'quake';
  hitEnemies: boolean;
  hitPlayer: boolean;
  heavy: boolean;
  life: number;
}

interface BeamRuntime {
  kind: 'laser' | 'rail';
  x: number;
  y: number;
  vx: number;
  t: number;
  w: number;
  dmg: number;
  tick: number;
  color: number;
  /** Sweep warning time before the beam goes live (rail siege). */
  delay?: number;
  /** Set once the initial warning tick was counted. */
  live?: boolean;
  /** Sweep bounds captured when the beam spawned. */
  x0?: number;
  x1?: number;
}

interface EvRun {
  id: ChaosEventId;
  def: ChaosEventDef;
  t: number;
  tick: number;
  data: Record<string, number>;
}

/** Enemy-thrown relic projectile (chakram disc / katana crescent wave). */
interface EnemyShot {
  kind: 'disc' | 'crescent';
  img: Phaser.GameObjects.Image;
  owner: Enemy;
  weaponId: WeaponId;
  x: number;
  y: number;
  dir: number;
  speed: number;
  range: number;
  travelled: number;
  dmg: number;
  heavy: boolean;
  t: number;
  pass: number;
  lastHitId: number;
  returning: boolean;
  dead: boolean;
}

/** Runtime state for the per-level set-piece layered on the generated plan. */
interface SetPieceRuntime {
  def: SetPieceDef;
  stage: number;
  t: number;
  timer: number;
  x0: number;
  x1: number;
  tick: number;
  done: boolean;
  data: Record<string, number>;
}

const ENEMY_FX: Record<
  string,
  { tint: number; sw: number; sh: number; gw: number; gh: number }
> = {
  brawler: { tint: 0xffab7a, sw: 0.72, sh: 0.85, gw: 1.15, gh: 1.65 },
  brute: { tint: 0xff7d7d, sw: 0.95, sh: 1.0, gw: 1.55, gh: 2.15 },
  caster: { tint: 0xd9a7ff, sw: 0.62, sh: 0.75, gw: 1.1, gh: 1.6 },
  striker: { tint: 0x7df9ff, sw: 0.72, sh: 0.85, gw: 1.2, gh: 1.7 },
  summoner: { tint: 0xff8cff, sw: 0.7, sh: 0.82, gw: 1.25, gh: 1.8 },
  construct: { tint: 0xc7b3ff, sw: 0.5, sh: 0.6, gw: 0.8, gh: 1.1 },
  boss: { tint: 0xffc766, sw: 1.5, sh: 1.2, gw: 2.5, gh: 3.3 },
};

export class PlayScene extends Phaser.Scene {
  ready = false;
  solids: Phaser.GameObjects.GameObject[] = [];
  plan!: LevelPlan;

  /* ---------------- Level / theme runtime ---------------- */
  private themeArt: ThemeArtKeys | null = null;
  private bgFar: Phaser.GameObjects.TileSprite | null = null;
  private bgMid: Phaser.GameObjects.TileSprite | null = null;
  private bgFore: Phaser.GameObjects.TileSprite | null = null;
  private bgSky: Phaser.GameObjects.Image | null = null;
  private bgLight: Phaser.GameObjects.Image | null = null;
  private bgLightAdd: Phaser.GameObjects.Image | null = null;
  private bgSeed: Phaser.GameObjects.Graphics | null = null;
  private bgFitZoom = 1;
  private levelObjects: Phaser.GameObjects.GameObject[] = [];
  private moverRuntimes: MoverRuntime[] = [];
  private hazardRuntimes: HazardRuntime[] = [];
  private padRuntimes: PadRuntime[] = [];
  private crates: CrateRuntime[] = [];
  private barricades: BarricadeRuntime[] = [];
  private barrels: BarrelRuntime[] = [];
  private crusherRuntimes: CrusherRuntime[] = [];
  private pitFxG: Phaser.GameObjects.Graphics | null = null;
  private pitRims: PitRim[] = [];
  private extractionG: Phaser.GameObjects.Graphics | null = null;
  private extractionGlow: Phaser.GameObjects.Image | null = null;
  private alcoveFxG: Phaser.GameObjects.Graphics | null = null;
  private alcoveHealAcc = 0;
  private alcoveFxT = 0;
  private pitFalls = 0;
  private propBreaks = 0;
  private healPickups: HealPickup[] = [];
  private fxGroup: Phaser.GameObjects.Group | null = null;
  private levelTime = 0;

  private player!: Player;
  private door!: Phaser.GameObjects.Rectangle;
  private doorR!: Phaser.GameObjects.Rectangle;
  private doorLightRed!: Phaser.GameObjects.Rectangle;
  private doorLightGreen!: Phaser.GameObjects.Rectangle;
  private podGlow: Phaser.GameObjects.Image | null = null;
  private podRailG: Phaser.GameObjects.Graphics | null = null;
  private podSparks: Phaser.GameObjects.Particles.ParticleEmitter | null = null;
  private podRailT = 0;
  private podOpen = false;

  /* ---------------- Grounding, rim-light and camera-feel visuals ---------------- */
  private playerShadow: Phaser.GameObjects.Image | null = null;
  private playerGlow: Phaser.GameObjects.Image | null = null;
  private enemyFx = new Map<
    Enemy,
    { shadow: Phaser.GameObjects.Image; glow: Phaser.GameObjects.Image }
  >();
  private promptEl: HTMLElement | null = null;
  private promptDismissed = false;
  private zoomTarget = 1;
  private zoomLockT = 0;
  private zoomKick = 0;
  private dust!: Phaser.GameObjects.Particles.ParticleEmitter;
  private sparksHit!: Phaser.GameObjects.Particles.ParticleEmitter;
  private sparksBlock!: Phaser.GameObjects.Particles.ParticleEmitter;
  private sparksHurt!: Phaser.GameObjects.Particles.ParticleEmitter;
  private sparksCoin!: Phaser.GameObjects.Particles.ParticleEmitter;
  private lockMarker!: Phaser.GameObjects.Image;
  /** Floating archetype health pips above every live enemy. */
  private enemyHpG!: Phaser.GameObjects.Graphics;
  /** Animated containment barriers that mark the active wave-lock walls. */
  private waveGateG!: Phaser.GameObjects.Graphics;
  private gateHintEl: HTMLElement | null = null;
  private gateScroll = 0;
  private gatePinned = false;

  private waves!: WaveManager;
  private orbs: Orb[] = [];
  private coins: Coin[] = [];
  private coinCount = 0;
  private projectiles: PowerBolt[] = [];
  private trialOrbs: TrialOrb[] = [];
  private save!: PowerSave;
  private trial: { id: PowerId; t: number } | null = null;
  private trialOrbTimer = 12;
  private specPrev = false;
  private specHoldT = 0;
  private cds = { tap: 0, hold: 0 };
  private beam: { t: number; tick: number; tickId: number; dir: number; dmg?: number; echo?: number } | null = null;
  private beamImg: Phaser.GameObjects.Image | null = null;
  private beamTickSeq = 0;
  private pendingSlam: { t: number; x: number; dmg?: number; echo?: number } | null = null;
  private slamTelegraph: Phaser.GameObjects.Ellipse | null = null;
  private bubble: Phaser.GameObjects.Image | null = null;
  private aura: Phaser.GameObjects.Image | null = null;
  private lastAuraColor = -1;
  private lastHudName = '';
  private lastHudHint = '';
  private powerHintCache: Partial<Record<PowerId, string>> = {};
  private powerNameEl!: HTMLElement | null;
  private powerHintEl!: HTMLElement | null;
  private powerIcoEl: HTMLElement | null = null;
  private trialBarEl!: HTMLElement | null;
  private trialFillEl!: HTMLElement | null;
  private trialLabelEl!: HTMLElement | null;
  private powersPanel!: HTMLElement | null;
  private ppList!: HTMLElement | null;
  private ppUpgradesEl!: HTMLElement | null;
  private ppBestEl!: HTMLElement | null;
  private ppCoinsEl!: HTMLElement | null;
  private ppTitleEl!: HTMLElement | null;
  private ppCloseEl!: HTMLElement | null;
  private ppContinueEl!: HTMLButtonElement | null;
  private lcOverlay: HTMLElement | null = null;
  private lcCardsEl: HTMLElement | null = null;
  private lcTitleEl: HTMLElement | null = null;
  private lcCoinsEl: HTMLElement | null = null;
  private lcScoreEl: HTMLElement | null = null;
  private lcAdBtn: HTMLButtonElement | null = null;
  private lcAdMainEl: HTMLElement | null = null;
  private lcAdSubEl: HTMLElement | null = null;
  private lcNoticeEl: HTMLElement | null = null;
  private lcNextEl: HTMLButtonElement | null = null;
  private scoreEl: HTMLElement | null = null;
  private worldHpBg: Phaser.GameObjects.Rectangle | null = null;
  private worldHpFill: Phaser.GameObjects.Rectangle | null = null;
  private hpFill!: HTMLElement | null;
  private hpTextEl!: HTMLElement | null;
  private gameOverEl!: HTMLElement | null;
  private lastHpPct = -1;
  private lastHpText = '';
  private lastTrialPct = -1;
  private lastBossPct = -1;
  private bossShown = false;
  private saveDirty = false;
  private saveFlushT = 0;
  private levelScore = 0;
  private lastScoreText = '';
  /** Incremented whenever any ad/reward flow is started or invalidated. */
  private adSeq = 0;

  /* ---------------- Progression state ---------------- */
  private betweenLevels = false;
  private levelReward = 0;
  private rewardClaimed = false;
  private pendingAd = false;
  private shopNotice = '';
  private dmgMult = 1;
  private magnetRadius = BASE_MAGNET_RADIUS;

  private started = false;
  private paused = false;
  private gameOver = false;
  private pendingLevelUp = false;
  private prevJump = false;
  private prevDash = false;
  private prevVy = 0;
  private wasGrounded = true;
  private pendingAttack = false;
  private hitStopMs = 0;
  private lastSlashSwing = -1;
  private qaGfx!: Phaser.GameObjects.Graphics;
  private qaEl!: HTMLElement | null;
  private kQ1!: Phaser.Input.Keyboard.Key;
  private kQ2!: Phaser.Input.Keyboard.Key;
  private kQ3!: Phaser.Input.Keyboard.Key;

  private onPowerBtn = (): void => {
    (document.activeElement as HTMLElement | null)?.blur?.();
    this.togglePowers();
  };
  private onPpClose = (): void => {
    (document.activeElement as HTMLElement | null)?.blur?.();
    this.closePowers();
  };
  private onPpContinue = (): void => {
    (document.activeElement as HTMLElement | null)?.blur?.();
    if (this.betweenLevels) {
      sound.unlock();
      sound.ui();
      this.continueToNextLevel();
    } else {
      this.closePowers();
    }
  };
  private onPpBackdrop = (e: MouseEvent): void => {
    if (e.target === this.powersPanel) this.closePowers();
  };
  private onDoubleCoins = (): void => {
    (document.activeElement as HTMLElement | null)?.blur?.();
    if (
      !this.started ||
      !this.betweenLevels ||
      this.gameOver ||
      this.rewardClaimed ||
      this.pendingAd
    ) {
      return;
    }
    sound.unlock();
    sound.ui();
    this.pendingAd = true;
    this.shopNotice = 'LOADING REWARDED AD…';
    this.renderLevelClear();
    const seq = ++this.adSeq;
    triggerRewardedAd((rewarded: boolean) => {
      // Stale callback from an earlier ad, reset or shutdown: ignore entirely.
      if (seq !== this.adSeq) return;
      this.pendingAd = false;
      if (
        !this.ready ||
        !this.started ||
        this.gameOver ||
        !this.betweenLevels
      ) {
        this.renderLevelClear();
        return;
      }
      if (rewarded && !this.rewardClaimed) {
        this.rewardClaimed = true;
        this.grantCoins(AD_REWARD_COINS);
        this.addScore(AD_REWARD_COINS * 5);
        this.persistSave();
        this.saveDirty = false;
        this.saveFlushT = 0;
        this.shopNotice = `BONUS CLAIMED: +${AD_REWARD_COINS} COINS`;
        sound.buy();
      } else {
        this.shopNotice = 'AD NOT COMPLETED — NO BONUS';
      }
      this.renderLevelClear();
    });
  };
  private onPauseBtn = (): void => {
    (document.activeElement as HTMLElement | null)?.blur?.();
    if (!this.started || this.gameOver || !this.ready) return;
    sound.unlock();
    this.togglePowers();
  };
  private onLcNext = (): void => {
    (document.activeElement as HTMLElement | null)?.blur?.();
    if (!this.betweenLevels || this.pendingAd) return;
    sound.unlock();
    sound.ui();
    this.continueToNextLevel();
  };
  /** Level-clear modifier cards: one pick per cleared level (non-blocking). */
  private onLcModsClick = (e: MouseEvent): void => {
    const el = (e.target as HTMLElement | null)?.closest?.(
      'button[data-mod]',
    ) as HTMLButtonElement | null;
    if (!el || el.disabled) return;
    (document.activeElement as HTMLElement | null)?.blur?.();
    const id = el.dataset.mod;
    if (!id) return;
    sound.unlock();
    this.pickRunModifier(id as ModId);
  };
  private onRestartBtn = (): void => {
    (document.activeElement as HTMLElement | null)?.blur?.();
    sound.unlock();
    sound.ui();
    this.restartRun();
  };

  private onRetryBtn = (): void => {
    (document.activeElement as HTMLElement | null)?.blur?.();
    sound.unlock();
    sound.ui();
    this.retryMatch();
  };
  private onMuteChanged = (): void => {
    if (!this.save) return;
    this.save.muted = sound.muted;
    this.persistSave();
  };
  private onPageHide = (): void => this.flushSave();
  private onVisibility = (): void => {
    if (!document.hidden) return;
    this.resetInputState();
    this.flushSave();
  };
  private onDifficultyClick = (e: Event): void => {
    const btn = e.currentTarget as HTMLButtonElement | null;
    btn?.blur();
    const id = btn?.dataset.difficulty;
    if (!isDifficultyId(id)) return;
    sound.unlock();
    this.setDifficulty(id);
  };

  private bindDifficultyUI(): void {
    this.difficultyBtns = Array.from(
      document.querySelectorAll<HTMLButtonElement>('.diff-btn[data-difficulty]'),
    );
    for (const b of this.difficultyBtns) {
      const id = b.dataset.difficulty;
      if (isDifficultyId(id)) {
        b.style.setProperty('--diff-color', DIFFICULTY_BY_ID[id].css);
      }
      b.addEventListener('click', this.onDifficultyClick);
    }
  }

  private syncDifficultyUI(): void {
    const id: DifficultyId = this.save?.difficulty ?? 'standard';
    const def = DIFFICULTY_BY_ID[id] ?? DIFFICULTY_BY_ID.standard;
    for (const b of this.difficultyBtns) {
      const on = b.dataset.difficulty === id;
      b.classList.toggle('active', on);
      b.setAttribute('aria-pressed', on ? 'true' : 'false');
    }
    if (this.startDiffDescEl) this.startDiffDescEl.textContent = def.tagline;
    const lockedMidLevel = this.started && !this.betweenLevels && !this.gameOver;
    document.getElementById('drawer-diff')?.classList.toggle('locked', lockedMidLevel);
    if (this.drawerDiffDescEl) {
      this.drawerDiffDescEl.classList.remove('warn');
      this.drawerDiffDescEl.textContent = lockedMidLevel
        ? 'Locked mid-level — change between levels.'
        : def.tagline;
    }
    if (this.diffHudEl) {
      this.diffHudEl.textContent = def.name.toUpperCase();
      this.diffHudEl.style.color = def.css;
      this.diffHudEl.style.borderColor = def.css;
    }
  }

  /** Changes difficulty before the run starts or between levels and persists it. */
  private setDifficulty(id: DifficultyId): void {
    if (!this.save) return;
    if (this.save.difficulty === id) {
      this.syncDifficultyUI();
      return;
    }
    if (this.started && !this.betweenLevels) {
      // Mid-level: refuse the change and explain why right under the buttons.
      sound.clang();
      this.syncDifficultyUI();
      if (this.drawerDiffDescEl && this.paused) {
        this.drawerDiffDescEl.textContent =
          'LOCKED MID-LEVEL — change difficulty before starting or between levels.';
        this.drawerDiffDescEl.classList.add('warn');
      }
      return;
    }
    const def = DIFFICULTY_BY_ID[id];
    this.save.difficulty = id;
    if (this.waves) this.waves.difficulty = id;
    if (!this.started) {
      // Pre-run preview: regenerate the level layout with the new hazard count.
      this.resetCameraFx();
      this.fxGroup?.clear(true, true);
      this.clearLevelObjects();
      this.buildLevel(1);
      this.waves.buildLevel(1);
      this.player.reset(START_X, START_Y);
      this.player.hasControl = false;
      this.player.autoWalk = false;
      this.cameras.main.centerOn(START_X, START_Y);
      this.resetPodState();
      this.resetInputState();
      this.lastDashSerial = this.player.dashId;
      this.coinCarry = 0;
      this.beamRecoil = 0;
    }
    this.persistSave();
    this.saveDirty = false;
    this.saveFlushT = 0;
    this.shopNotice = `DIFFICULTY: ${def.name.toUpperCase()}`;
    sound.ui();
    this.syncDifficultyUI();
    this.updateBossBar();
    this.renderPowerPanel();
  }

  private cursors!: Phaser.Types.Input.Keyboard.CursorKeys;
  private kA!: Phaser.Input.Keyboard.Key;
  private kD!: Phaser.Input.Keyboard.Key;
  private kW!: Phaser.Input.Keyboard.Key;
  private kSpace!: Phaser.Input.Keyboard.Key;
  private kL!: Phaser.Input.Keyboard.Key;
  private kJ!: Phaser.Input.Keyboard.Key;
  private kShift!: Phaser.Input.Keyboard.Key;
  private kM!: Phaser.Input.Keyboard.Key;
  private kK!: Phaser.Input.Keyboard.Key;
  private kP!: Phaser.Input.Keyboard.Key;
  private kEsc!: Phaser.Input.Keyboard.Key;

  private enemyCtx!: EnemyContext;
  private coinEl!: HTMLElement | null;
  private bossBar!: HTMLElement | null;
  private bossFill!: HTMLElement | null;
  private bossLabelEl: HTMLElement | null = null;
  private bossPips: HTMLElement[] = [];
  private lastBossPhase = -1;

  /* ---------------- Difficulty & power-visual runtime ---------------- */
  private difficultyBtns: HTMLButtonElement[] = [];
  private diffHudEl: HTMLElement | null = null;
  private startDiffDescEl: HTMLElement | null = null;
  private drawerDiffDescEl: HTMLElement | null = null;
  private powerOverlay: Phaser.GameObjects.Image | null = null;
  private bubbleGlow: Phaser.GameObjects.Image | null = null;
  private shieldG: Phaser.GameObjects.Graphics | null = null;
  private bossWarn: Phaser.GameObjects.Rectangle | null = null;
  private lastDashSerial = 0;
  /** Fractional coin drops from the per-difficulty kill reward multiplier. */
  private coinCarry = 0;
  /** 1 → 0 after a Mech beam shot; drifts the hero back for recoil. */
  private beamRecoil = 0;

  /* ---------------- Relic weapons, Chaos Director & roguelite runtime ---------------- */
  private director!: ChaosDirector;
  private directorHost!: DirectorHost;
  private weaponPickups: WeaponPickup[] = [];
  private enemyShots: EnemyShot[] = [];
  private chaosStrikes: StrikeRuntime[] = [];
  private chaosBeams: BeamRuntime[] = [];
  private evRun: EvRun | null = null;
  private fistWindup: {
    t: number;
    x: number;
    dir: number;
    radius: number;
    dmg: number;
    hold: boolean;
  } | null = null;
  private lastWeaponSerial = -1;
  private lastWeaponId: WeaponId | null = null;
  private lastFeverPct = -1;
  private bests: RunBests = { bestScore: 0, bestStyle: 'D', bestLevel: 1, clears: 0 };
  private objectives: ObjRuntime[] = [];
  private objStats: Record<string, number> = {};
  private setPiece: SetPieceRuntime | null = null;
  private runMods: ModId[] = [];
  private modOffered: ModId[] = [];
  private modPicked: ModId | null = null;
  private secondWindUsed = false;
  private weaponKills = 0;
  private killsThisLevel = 0;
  private powerHitCount = 0;
  private powerSweeps = 0;
  private crateBreaks = 0;
  private levelHurtStart = 0;
  private lowGravEventT = 0;
  private frenzyEventT = 0;
  private iaiStormT = 0;
  private summaryText = '';
  private lastChaosText = '';
  private lastChaosStyle = '';
  private lastChaosObj = '';
  private lastChaosEvent = '';
  private lastWeaponHud = '';
  private weaponHudEl!: HTMLElement | null;
  private weaponNameEl!: HTMLElement | null;
  private weaponPipsEl!: HTMLElement | null;
  private weaponIcoEl!: HTMLElement | null;
  private chaosHudEl!: HTMLElement | null;
  private chaosRankEl!: HTMLElement | null;
  private chaosTwistEl!: HTMLElement | null;
  private chaosStyleEl!: HTMLElement | null;
  private chaosObjEl!: HTMLElement | null;
  private chaosEventEl!: HTMLElement | null;
  private chaosFeverEl!: HTMLElement | null;
  private lcSummaryEl!: HTMLElement | null;
  private lcModsEl!: HTMLElement | null;
  private lcNextSubEl!: HTMLElement | null;
  private weaponPickupColliders = new Map<WeaponPickup, Phaser.Physics.Arcade.Collider>();
  private weaponDealt = new WeakSet<Enemy>();
  private weaponDropAcc = 0;
  private maulRingSwing = -1;
  private powerEcho: { t: number; id: PowerId; kind: 'tap' | 'hold' } | null = null;
  private chaosFxG!: Phaser.GameObjects.Graphics;
  private chaosAuraG!: Phaser.GameObjects.Graphics;
  private echoCast = false;
  private powerCastHits = 0;
  private echoFactor = 1;
  private bountyTarget: Enemy | null = null;
  private supplyTarget: Enemy | null = null;
  private twistBoss: Enemy | null = null;
  private lastRankKey = '';
  private odWasActive = false;

  constructor() {
    super('play');
  }

  create(): void {
    this.ready = false;
    this.started = false;
    this.paused = false;
    this.gameOver = false;
    this.pendingLevelUp = false;
    this.hitStopMs = 0;
    this.solids = [];
    this.orbs = [];
    this.coins = [];
    this.projectiles = [];
    this.trialOrbs = [];
    this.trial = null;
    this.trialOrbTimer = 12;
    this.beam = null;
    this.beamImg = null;
    this.pendingSlam = null;
    this.slamTelegraph = null;
    this.bubble = null;
    this.aura = null;
    this.lastAuraColor = -1;
    this.lastHudName = '';
    this.lastHudHint = '';
    this.lastHpPct = -1;
    this.lastHpText = '';
    this.lastTrialPct = -1;
    this.lastBossPct = -1;
    this.bossShown = false;
    this.lastBossPhase = -1;
    this.powerOverlay = null;
    this.bubbleGlow = null;
    this.shieldG = null;
    this.bossWarn = null;
    this.podGlow = null;
    this.podRailG = null;
    this.podSparks = null;
    this.podRailT = 0;
    this.podOpen = false;
    this.playerShadow = null;
    this.playerGlow = null;
    this.enemyFx.clear();
    this.promptEl = null;
    this.promptDismissed = false;
    this.zoomTarget = 1;
    this.zoomLockT = 0;
    this.zoomKick = 0;
    this.lastDashSerial = 0;
    this.coinCarry = 0;
    this.beamRecoil = 0;
    this.difficultyBtns = [];
    this.saveDirty = false;
    this.saveFlushT = 0;
    this.prevJump = false;
    this.prevDash = false;
    this.prevVy = 0;
    this.wasGrounded = true;
    this.pendingAttack = false;
    this.lastSlashSwing = -1;
    this.specPrev = false;
    this.specHoldT = 0;
    this.cds = { tap: 0, hold: 0 };
    this.betweenLevels = false;
    this.levelReward = 0;
    this.rewardClaimed = false;
    this.pendingAd = false;
    this.shopNotice = '';
    this.levelScore = 0;
    this.lastScoreText = '';
    this.adSeq = 0;
    this.worldHpBg = null;
    this.worldHpFill = null;
    this.dmgMult = 1;
    this.magnetRadius = BASE_MAGNET_RADIUS;
    this.levelObjects = [];
    this.moverRuntimes = [];
    this.hazardRuntimes = [];
    this.padRuntimes = [];
    this.crates = [];
    this.healPickups = [];
    this.bgFar = null;
    this.bgMid = null;
    this.bgFore = null;
    this.bgSky = null;
    this.bgLight = null;
    this.bgLightAdd = null;
    this.bgSeed = null;
    this.bgFitZoom = 1;
    this.levelTime = 0;
    this.weaponPickups = [];
    this.enemyShots = [];
    this.chaosStrikes = [];
    this.chaosBeams = [];
    this.weaponPickupColliders.clear();
    this.evRun = null;
    this.fistWindup = null;
    this.lastWeaponSerial = -1;
    this.lastWeaponId = null;
    this.lastFeverPct = -1;
    this.objectives = [];
    this.objStats = {};
    this.setPiece = null;
    this.modOffered = [];
    this.modPicked = null;
    this.secondWindUsed = false;
    this.weaponKills = 0;
    this.killsThisLevel = 0;
    this.powerHitCount = 0;
    this.powerSweeps = 0;
    this.crateBreaks = 0;
    this.levelHurtStart = 0;
    this.lowGravEventT = 0;
    this.frenzyEventT = 0;
    this.summaryText = '';
    this.lastChaosText = '';
    this.lastChaosStyle = '';
    this.lastChaosObj = '';
    this.lastChaosEvent = '';
    this.lastWeaponHud = '';
    this.bests = loadBests();
    this.director = new ChaosDirector(true);
    this.directorHost = this.makeDirectorHost();

    // Load the save before building the first level so the persisted difficulty
    // controls hazard count (and later enemy stats) from the very first frame.
    this.save = loadSave();
    this.runMods = [...(this.save.runMods ?? [])];
    this.coinCount = this.save.coins;

    createGameTextures(this);
    createEnemyTextures(this);
    createWeaponTextures(this);
    this.fxGroup = this.add.group();
    this.buildLevel(1);
    this.buildElevator();
    this.buildPlayer();
    this.player.onShieldBlock = (remaining) => this.onShieldBlocked(remaining);
    this.player.onLethal = () => this.trySecondWind();
    this.player.onDamaged = (taken) => this.onPlayerHurt(taken);
    // Grounded contact shadow + power-tinted rim light behind the hero.
    this.playerShadow = this.add
      .image(this.player.x, this.player.y + 46, 'soft-shadow')
      .setDepth(2.6)
      .setTint(0x000000)
      .setAlpha(0.52)
      .setScale(0.8, 0.95);
    this.playerGlow = this.add
      .image(this.player.x, this.player.y - 4, 'rim-glow')
      .setDepth(4.6)
      .setBlendMode(Phaser.BlendModes.ADD)
      .setTint(POWER_BY_ID[this.save.equipped].color)
      .setAlpha(0.34)
      .setScale(0.95, 1.4);
    this.powerOverlay = this.add
      .image(this.player.x, this.player.y, `pw-${this.save.equipped}`)
      .setDepth(5.5);
    // World-space mini HP bar floating just above the hero's head.
    this.worldHpBg = this.add
      .rectangle(this.player.x, this.player.y - 68, 52, 9, 0x041225, 0.86)
      .setDepth(9.4)
      .setStrokeStyle(1, 0x9feaff, 0.7)
      .setVisible(false);
    this.worldHpFill = this.add
      .rectangle(this.player.x, this.player.y - 68, 48, 5, 0x3dff9e, 1)
      .setDepth(9.5)
      .setVisible(false);
    this.buildAnims();
    this.buildInput();
    this.buildParticles();
    this.applyThemeTints();
    this.buildWaves();
    this.physics.add.collider(this.player, this.solids);
    this.setupCamera();

    this.coinEl = document.getElementById('coin-count');
    this.bossBar = document.getElementById('boss-bar');
    this.bossFill = document.getElementById('boss-fill');
    this.bossLabelEl = document.getElementById('boss-label');
    this.bossPips = Array.from(document.querySelectorAll('#boss-pips i'));
    this.diffHudEl = document.getElementById('diff-hud');
    this.startDiffDescEl = document.getElementById('start-diff-desc');
    this.drawerDiffDescEl = document.getElementById('drawer-diff-desc');
    this.bindDifficultyUI();

    if (this.coinEl) this.coinEl.textContent = String(this.coinCount);
    this.player.powerId = this.save.equipped;

    this.powerNameEl = document.getElementById('power-name');
    this.powerHintEl = document.getElementById('power-hint');
    this.powerIcoEl = document.getElementById('power-ico');
    this.trialBarEl = document.getElementById('trial-bar');
    this.trialFillEl = document.getElementById('trial-fill');
    this.trialLabelEl = document.getElementById('trial-label');
    this.powersPanel = document.getElementById('powers-panel');
    this.ppList = document.getElementById('pp-list');
    this.ppUpgradesEl = document.getElementById('pp-upgrades');
    this.ppBestEl = document.getElementById('pp-best');
    this.ppCoinsEl = document.getElementById('pp-coins');
    this.ppTitleEl = document.getElementById('pp-title');
    this.ppCloseEl = document.getElementById('pp-close');
    this.ppContinueEl = document.getElementById('pp-continue') as HTMLButtonElement | null;
    this.lcOverlay = document.getElementById('level-clear-overlay');
    this.lcCardsEl = document.getElementById('lc-cards');
    this.lcTitleEl = document.getElementById('lc-title');
    this.lcCoinsEl = document.getElementById('lc-coins');
    this.lcScoreEl = document.getElementById('lc-score');
    this.lcAdBtn = document.getElementById('lc-reward-ad') as HTMLButtonElement | null;
    this.lcAdMainEl = document.getElementById('lc-ad-main');
    this.lcAdSubEl = document.getElementById('lc-ad-sub');
    this.lcNoticeEl = document.getElementById('lc-notice');
    this.lcNextEl = document.getElementById('lc-next') as HTMLButtonElement | null;
    this.lcSummaryEl = document.getElementById('lc-summary');
    this.lcModsEl = document.getElementById('lc-mods');
    this.lcNextSubEl = document.getElementById('lc-next-sub');
    this.weaponHudEl = document.getElementById('weapon-hud');
    this.weaponNameEl = document.getElementById('weapon-name');
    this.weaponPipsEl = document.getElementById('weapon-pips');
    this.weaponIcoEl = document.getElementById('weapon-ico');
    this.chaosHudEl = document.getElementById('chaos-hud');
    this.chaosRankEl = document.getElementById('chaos-rank');
    this.chaosTwistEl = document.getElementById('chaos-twist');
    this.chaosStyleEl = document.getElementById('chaos-style');
    this.chaosObjEl = document.getElementById('chaos-obj');
    this.chaosEventEl = document.getElementById('chaos-event');
    this.chaosFeverEl = document.getElementById('fever-fill');
    this.scoreEl = document.getElementById('score-count');
    this.hpFill = document.getElementById('hp-fill');
    this.hpTextEl = document.getElementById('hp-text');
    this.gameOverEl = document.getElementById('gameover-overlay');
    this.promptEl = document.getElementById('onboard-prompt');
    this.promptEl?.classList.add('hidden');

    this.applyUpgrades();
    this.player.hp = this.player.maxHp;

    this.gameOverEl?.classList.add('hidden');
    this.powersPanel?.classList.add('hidden');
    this.setLevelClearVisible(false);
    this.trialBarEl?.classList.add('hidden');
    this.bossBar?.classList.add('hidden');

    document
      .getElementById('power-btn')
      ?.addEventListener('click', this.onPowerBtn);
    document
      .getElementById('pause-btn')
      ?.addEventListener('click', this.onPauseBtn);
    document
      .getElementById('pp-close')
      ?.addEventListener('click', this.onPpClose);
    document
      .getElementById('pp-continue')
      ?.addEventListener('click', this.onPpContinue);
    document
      .getElementById('lc-reward-ad')
      ?.addEventListener('click', this.onDoubleCoins);
    document
      .getElementById('lc-next')
      ?.addEventListener('click', this.onLcNext);
    this.lcModsEl?.addEventListener('click', this.onLcModsClick);
    this.powersPanel?.addEventListener('click', this.onPpBackdrop);
    document
      .getElementById('retry-btn')
      ?.addEventListener('click', this.onRetryBtn);
    document
      .getElementById('restart-btn')
      ?.addEventListener('click', this.onRestartBtn);

    this.game.events.on(Phaser.Core.Events.BLUR, this.handleBlur, this);
    window.addEventListener('cosmic-mute-changed', this.onMuteChanged);
    window.addEventListener('pagehide', this.onPageHide);
    document.addEventListener('visibilitychange', this.onVisibility);
    this.events.once(Phaser.Scenes.Events.SHUTDOWN, this.onShutdown, this);

    this.aura = this.add
      .image(this.player.x, this.player.y - 20, 'dot')
      .setDepth(3)
      .setBlendMode(Phaser.BlendModes.ADD)
      .setScale(4.5)
      .setAlpha(0.16);
    // World-space overlays for Chaos events (telegraphs / active zones / auras).
    this.chaosFxG = this.add.graphics().setDepth(3.4);
    this.chaosAuraG = this.add
      .graphics()
      .setDepth(3.6)
      .setBlendMode(Phaser.BlendModes.ADD);
    this.chaosHudEl?.classList.add('hidden');
    this.weaponHudEl?.classList.add('hidden');

    if (qaMode) this.setupQA();

    this.syncDifficultyUI();
    this.syncPowerOverlay();
    this.updateScoreHud();
    this.updatePowerHud();
    this.updateHpHud();
    this.updateBossBar();

    if (bootState.startRequested) {
      bootState.startRequested = false;
      this.time.delayedCall(150, () => this.startMatch());
    }
    this.ready = true;
  }

  private onShutdown(): void {
    document
      .getElementById('power-btn')
      ?.removeEventListener('click', this.onPowerBtn);
    document
      .getElementById('pause-btn')
      ?.removeEventListener('click', this.onPauseBtn);
    document
      .getElementById('pp-close')
      ?.removeEventListener('click', this.onPpClose);
    document
      .getElementById('pp-continue')
      ?.removeEventListener('click', this.onPpContinue);
    document
      .getElementById('lc-reward-ad')
      ?.removeEventListener('click', this.onDoubleCoins);
    document
      .getElementById('lc-next')
      ?.removeEventListener('click', this.onLcNext);
    this.lcModsEl?.removeEventListener('click', this.onLcModsClick);
    this.powersPanel?.removeEventListener('click', this.onPpBackdrop);
    document
      .getElementById('retry-btn')
      ?.removeEventListener('click', this.onRetryBtn);
    document
      .getElementById('restart-btn')
      ?.removeEventListener('click', this.onRestartBtn);
    for (const b of this.difficultyBtns) {
      b.removeEventListener('click', this.onDifficultyClick);
    }
    this.difficultyBtns = [];
    this.game.events.off(Phaser.Core.Events.BLUR, this.handleBlur, this);
    window.removeEventListener('cosmic-mute-changed', this.onMuteChanged);
    window.removeEventListener('pagehide', this.onPageHide);
    document.removeEventListener('visibilitychange', this.onVisibility);
    this.flushSave();
    // Tear down every timer, tween and transient FX so nothing fires after shutdown.
    this.tweens.killAll();
    this.time.removeAllEvents();
    this.clearTransient();
    this.resetInputState();
    this.trial = null;
    this.pendingSlam = null;
    this.slamTelegraph = null;
    this.beam = null;
    this.hitStopMs = 0;
    this.zoomKick = 0;
    this.resetCameraFx();
    this.powerOverlay = null;
    this.bubbleGlow = null;
    this.shieldG = null;
    this.bossWarn = null;
    this.podGlow = null;
    this.podRailG = null;
    this.podSparks = null;
    this.playerShadow = null;
    this.playerGlow = null;
    this.paused = false;
    this.gameOver = false;
    this.betweenLevels = false;
    this.pendingAd = false;
    this.adSeq++;
    this.worldHpBg = null;
    this.worldHpFill = null;
    if (this.physics.world.isPaused) this.physics.world.resume();
    this.gameOverEl?.classList.add('hidden');
    this.powersPanel?.classList.add('hidden');
    this.setLevelClearVisible(false);
    this.trialBarEl?.classList.add('hidden');
    this.promptEl?.classList.add('hidden');
    this.ready = false;
  }

  private handleBlur(): void {
    this.resetInputState();
  }

  private resetInputState(): void {
    this.pendingAttack = false;
    this.prevJump = false;
    this.prevDash = false;
    this.specPrev = false;
    this.specHoldT = 0;
    this.input.keyboard?.resetKeys();
    resetTouch();
  }

  private syncPhysicsPause(): void {
    const world = this.physics.world;
    const shouldPause = this.hitStopMs > 0 || this.paused || this.gameOver;
    if (shouldPause && !world.isPaused) world.pause();
    else if (!shouldPause && world.isPaused) world.resume();
  }

  private justDown(key?: Phaser.Input.Keyboard.Key): boolean {
    return !!key && Phaser.Input.Keyboard.JustDown(key);
  }

  private isJumpHeld(): boolean {
    return (
      (this.cursors?.up.isDown ?? false) ||
      (this.kW?.isDown ?? false) ||
      (this.kSpace?.isDown ?? false) ||
      touch.jump
    );
  }

  private isDashHeld(): boolean {
    return (
      (this.kL?.isDown ?? false) ||
      (this.kShift?.isDown ?? false) ||
      touch.dash
    );
  }

  private markSaveDirty(): void {
    this.saveDirty = true;
    this.saveFlushT = 0;
  }

  /** Writes the full save immediately, keeping the mute flag in sync with the sound manager. */
  private persistSave(): void {
    this.save.muted = sound.muted;
    storeSave(this.save);
  }

  private flushSave(): void {
    if (!this.saveDirty) return;
    this.saveDirty = false;
    this.saveFlushT = 0;
    this.persistSave();
  }

  private syncCoinHud(): void {
    this.coinCount = this.save.coins;
    if (this.coinEl) this.coinEl.textContent = String(this.coinCount);
  }

  private addScore(points: number): void {
    const n = Math.max(0, Math.floor(points));
    if (n <= 0) return;
    this.levelScore += n;
    this.updateScoreHud();
  }

  private updateScoreHud(): void {
    const text = String(this.levelScore);
    if (text === this.lastScoreText) return;
    this.lastScoreText = text;
    if (this.scoreEl) this.scoreEl.textContent = text;
  }

  private grantCoins(amount: number): void {
    const n = Math.max(0, Math.floor(amount));
    if (n <= 0) return;
    this.save.coins = Math.max(0, this.save.coins + n);
    this.syncCoinHud();
    this.markSaveDirty();
  }

  /**
   * Recomputes permanent stat upgrades and pushes them onto the player.
   * `healDelta` adds the newly gained Max HP on purchase (used by the shop).
   */
  private applyUpgrades(healDelta = false): void {
    const prevMax = this.player.maxHp;
    const newMax = Math.round(upgradeValue('maxHp', this.save.upgrades.maxHp));
    this.player.maxHp = newMax;
    if (healDelta && newMax > prevMax) {
      this.player.hp = Math.min(newMax, this.player.hp + (newMax - prevMax));
    }
    this.player.hp = Math.min(this.player.hp, newMax);
    this.dmgMult = upgradeValue('damage', this.save.upgrades.damage);
    this.player.damageMult = this.dmgMult;
    this.magnetRadius =
      upgradeValue('magnet', this.save.upgrades.magnet) +
      (this.runMods.includes('coinMagnet') ? 90 : 0);
    this.lastHpPct = -1;
    this.updateHpHud();
  }

  /** Scales an ability's base damage by the permanent Damage upgrade. */
  private scaled(base: number): number {
    return Math.max(1, Math.round(base * this.dmgMult));
  }

  /** Active difficulty coin multiplier (level clear, kills and crates). */
  private get coinMul(): number {
    return (
      DIFFICULTY_BY_ID[this.save?.difficulty ?? 'standard'] ??
      DIFFICULTY_BY_ID.standard
    ).coinMul;
  }

  /** Called after any shop purchase: persists immediately and refreshes HUD/equipment. */
  private afterPurchase(): void {
    this.persistSave();
    this.saveDirty = false;
    this.saveFlushT = 0;
    this.syncCoinHud();
    if (!this.trial) this.player.powerId = this.save.equipped;
    this.syncPowerOverlay();
    this.updatePowerHud();
    if (this.betweenLevels) this.renderLevelClear();
  }

  startMatch(): void {
    if (this.started || !this.ready) return;
    this.started = true;
    this.gameOver = false;
    this.paused = false;
    this.levelScore = 0;
    this.updateScoreHud();
    this.syncPhysicsPause();
    this.resetInputState();
    this.syncDifficultyUI();
    this.initLevelRuntime(1, false);
    // Drop-pod burst (0.6 s exit) + immediate control + opening vanguard wave
    // with crates already inside the first camera view.
    this.openPod();
    this.updatePowerHud();
    this.updateHpHud();
    this.spawnVanguardWave(1, true);
    this.showPrompt();
    this.showBanner('LEVEL 1', `${this.plan.theme.name.toUpperCase()} · ${this.plan.theme.tagline}`);
  }

  /** Spawns the opening vanguard wave with its entry shockwave FX. */
  private spawnVanguardWave(level: number, burst: boolean): void {
    const list = this.waves.spawnVanguard(level);
    if (!burst) return;
    for (const e of list) {
      const ring = this.add
        .circle(e.x, e.y - 22, 14)
        .setStrokeStyle(3, 0xffd34d, 0.85)
        .setDepth(6)
        .setBlendMode(Phaser.BlendModes.ADD);
      this.fxGroup?.add(ring);
      this.tweens.add({
        targets: ring,
        scale: 3.4,
        alpha: 0,
        duration: 320,
        ease: 'Cubic.easeOut',
        onComplete: () => ring.destroy(),
      });
      this.sparksHit.explode(7, e.x, e.y - 24);
      this.dust.explode(6, e.x, e.y + 40);
    }
    this.floatingText(620, 430, 'VANGUARD', '#ffd34d');
  }

  private showPrompt(): void {
    this.promptDismissed = false;
    this.promptEl?.classList.remove('hidden');
    this.promptEl?.classList.remove('gone');
  }

  /** Fades the diegetic controls prompt on the very first gameplay input. */
  private dismissPrompt(): void {
    if (this.promptDismissed) return;
    this.promptDismissed = true;
    this.promptEl?.classList.add('gone');
  }

  /**
   * Builds everything that belongs to a single level: theme art, parallax,
   * platforms, moving platforms, hazards, bounce pads, crates and weather.
   * All created objects are tracked in `levelObjects` for a clean reset.
   */
  private buildLevel(level: number): void {
    this.plan = generateLevelPlan(level, this.save?.difficulty ?? 'standard');
    this.levelTime = 0;
    const theme = this.plan.theme;
    this.themeArt = ensureThemeArt(this, theme, this.plan.themeIndex);
    this.buildBackground();
    this.buildArena();
    this.buildHazards();
    this.buildBouncePads();
    this.buildCrates();
    this.buildWeather();
    this.applyThemeTints();
  }

  private applyThemeTints(): void {
    if (!this.plan) return;
    const theme = this.plan.theme;
    this.cameras.main.setBackgroundColor(theme.skyBottom);
    if (this.dust) this.dust.setParticleTint(theme.accent);
    if (this.sparksHit) this.sparksHit.setParticleTint(theme.accent2);
    if (this.door) {
      this.door.setFillStyle(theme.accent, 0.24);
      this.door.setStrokeStyle(2, theme.accent2, 0.75);
    }
    if (this.doorR) {
      this.doorR.setFillStyle(theme.accent, 0.24);
      this.doorR.setStrokeStyle(2, theme.accent2, 0.75);
    }
    if (this.podGlow) this.podGlow.setTint(theme.accent);
    if (this.playerGlow) this.playerGlow.setTint(POWER_BY_ID[this.effPower].color);
    this.lastAuraColor = -1;
  }

  private buildBackground(): void {
    const theme = this.plan.theme;
    const art = this.themeArt!;
    const cam = this.cameras.main;
    const W = cam.width || 1280;
    const H = cam.height || 720;

    // Per-level seeded sky accent (celestial body, rings, light shafts).
    const seedG = this.add.graphics().setDepth(0.05).setScrollFactor(0);
    this.drawSeedBackdrop(seedG, theme);
    this.bgSeed = seedG;
    this.levelObjects.push(seedG);

    const sky = this.add
      .image(0, 0, art.sky)
      .setOrigin(0, 0)
      .setDisplaySize(W, H)
      .setScrollFactor(0)
      .setDepth(0);
    this.bgSky = sky;
    this.levelObjects.push(sky);

    const far = this.add
      .tileSprite(0, 0, W, H, art.far)
      .setOrigin(0, 0)
      .setScrollFactor(0)
      .setDepth(0.1)
      .setTileScale(2, 2);
    this.bgFar = far;
    this.levelObjects.push(far);

    const mid = this.add
      .tileSprite(0, 0, W, H, art.mid)
      .setOrigin(0, 0)
      .setScrollFactor(0)
      .setDepth(0.2)
      .setTileScale(2, 2);
    this.bgMid = mid;
    this.levelObjects.push(mid);

    const light = this.add
      .image(0, 0, art.light)
      .setOrigin(0, 0)
      .setDisplaySize(W, H)
      .setScrollFactor(0)
      .setDepth(0.35);
    this.bgLight = light;
    this.levelObjects.push(light);

    // Soft additive theme light over the playfield.
    const lightAdd = this.add
      .image(0, 0, art.light)
      .setOrigin(0, 0)
      .setDisplaySize(W, H)
      .setScrollFactor(0)
      .setDepth(8.2)
      .setBlendMode(Phaser.BlendModes.ADD)
      .setAlpha(0.22);
    this.bgLightAdd = lightAdd;
    this.levelObjects.push(lightAdd);

    // Foreground framing (drawn above gameplay, below banners/QA overlay).
    const fore = this.add
      .tileSprite(0, 0, W, H, art.fore)
      .setOrigin(0, 0)
      .setScrollFactor(0)
      .setDepth(9)
      .setTileScale(2, 2)
      .setAlpha(0.96);
    this.bgFore = fore;
    this.levelObjects.push(fore);
    this.bgFitZoom = -1;
    this.fitBackdropToZoom(cam.zoom);
    this.updateParallax();
  }

  /**
   * Screen-fixed backdrop layers scale with the camera zoom, so when the camera
   * pulls back (boss arena) they would shrink inside the viewport and expose a
   * bare frame. Re-fit every backdrop layer so it always covers the full view.
   */
  private fitBackdropToZoom(zoom: number): void {
    const cam = this.cameras.main;
    const W = cam.width || 1280;
    const H = cam.height || 720;
    const z = Phaser.Math.Clamp(zoom, 0.5, 1);
    if (Math.abs(z - this.bgFitZoom) < 0.002) return;
    this.bgFitZoom = z;
    const s = 1 / z;
    const w = W * s + 2;
    const h = H * s + 2;
    const x = (W - w) / 2;
    const y = (H - h) / 2;
    for (const img of [this.bgSky, this.bgLight, this.bgLightAdd]) {
      if (!img) continue;
      img.setPosition(x, y);
      img.setDisplaySize(w, h);
    }
    for (const ts of [this.bgFar, this.bgMid, this.bgFore]) {
      if (!ts) continue;
      ts.setPosition(x, y);
      ts.setSize(w, h);
    }
    if (this.bgSeed) {
      this.bgSeed.setPosition(x, y);
      this.bgSeed.setScale(s);
    }
  }

  private drawSeedBackdrop(g: Phaser.GameObjects.Graphics, theme: ThemeDef): void {
    let s = (this.plan.backdropSeed || 1) >>> 0;
    const rnd = (): number => {
      s = (Math.imul(s, 1664525) + 1013904223) >>> 0;
      return s / 4294967296;
    };
    const cx = 170 + rnd() * 940;
    const cy = 74 + rnd() * 140;
    const r = 36 + rnd() * 48;
    g.fillStyle(theme.haze, 0.1);
    g.fillCircle(cx, cy, r * 1.85);
    g.fillStyle(theme.accent2, 0.13);
    g.fillCircle(cx, cy, r);
    g.lineStyle(2, theme.accent, 0.24);
    g.strokeEllipse(cx, cy, r * 3.4, r * 0.85);
    if (this.plan.level % 2 === 0) {
      g.lineStyle(2, theme.accent2, 0.16);
      g.strokeEllipse(cx, cy, r * 4.3, r * 1.25);
    }
    g.lineStyle(1, theme.accent, 0.12);
    for (let i = 0; i < 5; i++) {
      const bx = 80 + rnd() * 1120;
      g.lineBetween(bx, 420, bx + (rnd() - 0.5) * 190, 650);
    }
    g.fillStyle(theme.haze, 0.08);
    g.fillEllipse(280 + rnd() * 720, 545 + rnd() * 70, 520 + rnd() * 260, 110);
  }

  private updateParallax(): void {
    const cam = this.cameras.main;
    const sx = cam.scrollX;
    if (this.bgFar) this.bgFar.tilePositionX = (sx * 0.18) / 2;
    if (this.bgMid) this.bgMid.tilePositionX = (sx * 0.42) / 2;
    if (this.bgFore) this.bgFore.tilePositionX = (sx * 1.18) / 2;
  }

  private addSolid(
    cx: number,
    cy: number,
    w: number,
    h: number,
    visible = true,
    fill?: number,
    edge?: number,
    stripColor?: number,
  ): Phaser.GameObjects.Rectangle {
    const theme = this.plan.theme;
    const r = this.add.rectangle(
      cx,
      cy,
      w,
      h,
      fill ?? theme.platformFill,
      visible ? 1 : 0,
    );
    r.setDepth(2);
    if (visible) {
      // Thick, beveled industrial plating: lit top lip, bolted face and a
      // dark underside so platforms read as solid structures, not neon lines.
      const edgeColor = edge ?? theme.platformEdge;
      const lipColor = stripColor ?? theme.platformEdge;
      r.setStrokeStyle(2, edgeColor, 0.9);
      const top = cy - h / 2;
      const capH = Math.max(3, Math.min(6, h * 0.32));
      const cap = this.add
        .rectangle(cx, top + capH / 2 + 0.5, Math.max(4, w - 2), capH, 0xffffff, 0.14)
        .setDepth(2.02);
      const glowStrip = this.add
        .rectangle(cx, top + 1.5, Math.max(4, w - 14), 2.5, lipColor, 0.92)
        .setDepth(2.05);
      const shade = this.add
        .rectangle(cx, cy + h / 2 - Math.max(2, h * 0.2), Math.max(4, w - 2), Math.max(3, h * 0.36), 0x02040a, 0.55)
        .setDepth(2.01);
      this.levelObjects.push(cap, glowStrip, shade);
      if (w >= 70) {
        const seams = this.add.graphics().setDepth(2.04);
        const step = 34;
        const count = Math.max(2, Math.floor((w - 20) / step));
        const seamTop = top + capH + 1;
        const seamH = Math.max(1, cy + h / 2 - 2 - seamTop);
        seams.fillStyle(0x03050c, 0.6);
        for (let i = 0; i <= count; i++) {
          const sx = cx - w / 2 + 10 + ((w - 20) * i) / count;
          seams.fillRect(sx - 0.5, seamTop, 1, seamH);
        }
        seams.fillStyle(0xdfe9ff, 0.5);
        for (let i = 0; i <= count; i++) {
          const sx = cx - w / 2 + 10 + ((w - 20) * i) / count;
          seams.fillRect(sx - 1.5, cy - 0.5, 3, 3);
        }
        seams.fillStyle(0x02040a, 0.5);
        seams.fillRect(cx - w / 2 + 2, cy + h / 2 - 3, w - 4, 2);
        this.levelObjects.push(seams);
      } else {
        const strip = this.add
          .rectangle(cx, cy - h / 2 + 3, Math.max(4, w - 8), 4, lipColor, 0.5)
          .setDepth(2.03);
        this.levelObjects.push(strip);
      }
    }
    this.physics.add.existing(r, true);
    this.solids.push(r);
    this.levelObjects.push(r);
    return r;
  }

  private buildArena(): void {
    const theme = this.plan.theme;
    const ext = this.plan.extraction;

    // Bottomless pits / sunken trenches are painted first so the floor slabs
    // frame them as real holes in the arena floor.
    this.buildPits();

    // Base floor: one solid slab per ground span. Pits and the extraction bay
    // are cut out of the floor, so falls are physical rather than cosmetic.
    for (const sp of this.plan.groundSpans) {
      const w = sp.x1 - sp.x0;
      if (w <= 2) continue;
      this.addSolid(sp.x0 + w / 2, GROUND_TOP + 40, w, 80, true);
    }

    // Extraction bay slab: raised dais or recessed dock at the far right.
    this.addSolid(
      (ext.x0 + ext.x1) / 2,
      ext.floorY + 40,
      ext.x1 - ext.x0,
      80,
      true,
      undefined,
      theme.accent2,
      theme.accent2,
    );

    this.addSolid(-20, WORLD_H / 2, 40, WORLD_H, false);
    this.addSolid(ARENA_W + 20, WORLD_H / 2, 40, WORLD_H, false);

    this.buildBridges();
    this.buildExtractionBay();
    this.buildTerrainBlocks();
    this.buildAlcoves();

    for (const p of this.plan.platforms) {
      const r = this.addSolid(p.x, p.topY + p.h / 2, p.w, p.h, true);
      if (p.tier === 2) {
        r.setStrokeStyle(2, theme.accent2, 0.85);
      } else if (p.tier === 1) {
        r.setStrokeStyle(2, theme.accent2, 0.7);
      }
      // Small underside brackets make elevated ledges read as structures.
      const bracket = this.add.rectangle(
        p.x,
        p.topY + p.h + 4,
        Math.max(18, p.w * 0.34),
        4,
        theme.accent,
        p.tier === 0 ? 0.18 : 0.28,
      );
      bracket.setDepth(1);
      this.levelObjects.push(bracket);
    }

    this.buildMovers();
    this.buildCrushers();
    this.buildProps();

    const edge = this.add.graphics().setDepth(1);
    edge.fillStyle(theme.accent, 0.08);
    edge.fillRect(0, 0, 6, WORLD_H);
    edge.fillRect(ARENA_W - 6, 0, 6, WORLD_H);
    this.levelObjects.push(edge);
  }

  /**
   * Bottomless gap pits and combat trenches: deep ink wells with edge walls,
   * floor-rim hazard plates and falling chevrons, so holes read as lethal
   * drops rather than dark floor paint.
   */
  private buildPits(): void {
    const theme = this.plan.theme;
    const g = this.add.graphics().setDepth(1.35);
    this.levelObjects.push(g);
    this.pitRims = [];
    for (const pit of this.plan.pits) {
      const { x0, x1 } = pit;
      const w = x1 - x0;
      const top = GROUND_TOP;
      const spanH = WORLD_H - top + 14;
      this.pitRims.push({ x0, x1 });
      // Abyss body: deep ink well with a faint hazard glow fading downward.
      g.fillStyle(0x02040a, 0.98);
      g.fillRect(x0, top, w, spanH);
      for (let i = 0; i < 5; i++) {
        g.fillStyle(theme.danger, 0.16 - i * 0.03);
        g.fillRect(x0, top + i * 9, w, 9);
      }
      // Inner side walls.
      g.fillStyle(0x1a2238, 0.95);
      g.fillRect(x0, top, 4, spanH);
      g.fillRect(x1 - 4, top, 4, spanH);
      g.fillStyle(theme.danger, 0.62);
      g.fillRect(x0, top, 2, spanH);
      g.fillRect(x1 - 2, top, 2, spanH);
      // Rim warning plates sitting on the floor lips.
      for (const side of [-1, 1] as const) {
        const rx = side < 0 ? x0 - 22 : x1;
        g.fillStyle(0x141008, 0.96);
        g.fillRect(rx, top - 4, 20, 4);
        for (let i = 0; i < 3; i++) {
          g.fillStyle(0xffd34d, 0.86);
          g.fillRect(rx + 2 + i * 6.4, top - 4, 3.4, 4);
        }
      }
      // Falling chevron stack inside the hole.
      g.lineStyle(2.5, theme.danger, 0.28);
      for (let row = 0; row < 3; row++) {
        const yy = top + 36 + row * 26;
        for (const cx of [x0 + w * 0.3, x0 + w * 0.5, x0 + w * 0.7]) {
          g.beginPath();
          g.moveTo(cx - 9, yy);
          g.lineTo(cx, yy + 9);
          g.lineTo(cx + 9, yy);
          g.strokePath();
        }
      }
      // Faint glow strips deep in the trench.
      g.fillStyle(theme.accent, 0.08);
      g.fillRect(x0 + 6, top + spanH - 26, w - 12, 3);
    }
    this.pitFxG = this.add.graphics().setDepth(2.25);
    this.levelObjects.push(this.pitFxG);
  }

  private updatePits(): void {
    const g = this.pitFxG;
    if (!g) return;
    g.clear();
    const pulse = 0.5 + 0.5 * Math.sin(this.levelTime * 7);
    for (const r of this.pitRims) {
      for (const px of [r.x0 - 4, r.x1 + 4]) {
        g.fillStyle(0xffd34d, 0.55 + 0.4 * pulse);
        g.fillRect(px - 2.6, GROUND_TOP - 6.6, 5.2, 5.2);
        g.fillStyle(0xfff2c4, 0.4 + 0.3 * pulse);
        g.fillRect(px - 1.1, GROUND_TOP - 5.1, 2.2, 2.2);
      }
    }
  }

  /** Walkable bridges spanning a pit, with per-style plank/stone/energy trim. */
  private buildBridges(): void {
    const theme = this.plan.theme;
    for (const b of this.plan.bridges) {
      const w = b.x1 - b.x0;
      const cx = (b.x0 + b.x1) / 2;
      const h = 18;
      const styles: Record<BridgeStyle, { fill: number; edge: number; strip: number }> = {
        plank: { fill: 0x5a3d28, edge: 0xffb87a, strip: 0xffcf9a },
        stone: { fill: theme.platformFill, edge: theme.platformEdge, strip: theme.accent2 },
        energy: { fill: 0x101c3a, edge: theme.accent, strip: theme.accent2 },
      };
      const st = styles[b.style] ?? styles.plank;
      this.addSolid(cx, b.topY + h / 2, w, h, true, st.fill, st.edge, st.strip);
      const g = this.add.graphics().setDepth(2.22);
      this.levelObjects.push(g);
      const top = b.topY;
      if (b.style === 'plank') {
        g.fillStyle(0x2a1a10, 0.55);
        for (let x = b.x0 + 10; x < b.x1 - 4; x += 16) g.fillRect(x, top + 0.5, 2, 12);
        g.lineStyle(2, 0xffcf9a, 0.55);
        g.lineBetween(b.x0 + 6, top - 8, b.x1 - 6, top - 8);
        for (const x of [b.x0 + 4, b.x1 - 4]) {
          g.fillStyle(0x9a6b45, 0.9);
          g.fillRect(x - 3, top - 18, 6, 22);
          g.fillStyle(0xffd34d, 0.95);
          g.fillRect(x - 3.2, top - 23.2, 6.4, 6.4);
          g.fillStyle(0xfff3c9, 0.75);
          g.fillRect(x - 2, top - 22, 2.4, 2.4);
        }
      } else if (b.style === 'stone') {
        g.fillStyle(0x0b1220, 0.5);
        for (let x = b.x0 + 12; x < b.x1 - 6; x += 26) g.fillRect(x, top + 4, 1.5, 10);
        g.fillStyle(0xdfe9ff, 0.35);
        for (let x = b.x0 + 16; x < b.x1 - 6; x += 26) g.fillRect(x - 1.4, top + 4.6, 2.8, 2.8);
        for (const x of [b.x0, b.x1 - 6]) {
          g.fillStyle(theme.accent2, 0.85);
          g.fillRect(x, top - 12, 6, 14);
          g.fillStyle(theme.accent, 0.9);
          g.fillRect(x, top - 15, 6, 4);
        }
      } else {
        g.fillStyle(0x7df9ff, 0.14);
        g.fillRect(b.x0, top - 18, w, 16);
        g.lineStyle(2.5, 0x7df9ff, 0.8);
        for (let x = b.x0 + 26; x < b.x1 - 14; x += 30) {
          g.beginPath();
          g.moveTo(x, top - 14);
          g.lineTo(x + 9, top - 8);
          g.lineTo(x, top - 2);
          g.strokePath();
        }
        g.fillStyle(0x9ff2ff, 0.85);
        g.fillRect(b.x0, top - 2, 7, 6);
        g.fillRect(b.x1 - 7, top - 2, 7, 6);
      }
    }
  }

  /** Exit extraction bay: raised dais or recessed dock carrying the exit lift. */
  private buildExtractionBay(): void {
    const theme = this.plan.theme;
    const ext = this.plan.extraction;
    const g = this.add.graphics().setDepth(2.12);
    this.levelObjects.push(g);
    const floor = ext.floorY;
    const cx = ext.liftX;
    const left = ext.x0;
    const w = ext.x1 - ext.x0;
    // Deck trim.
    g.fillStyle(0x02040a, 0.5);
    g.fillRect(left, floor - 1, w, 3);
    g.fillStyle(theme.accent2, 0.9);
    g.fillRect(left, floor - 2.5, 6, 5);
    g.fillRect(ext.x1 - 6, floor - 2.5, 6, 5);
    // Riser / recess face between arena floor height and bay floor.
    if (ext.mode === 'elevated') {
      g.fillStyle(0x0b1224, 0.95);
      g.fillRect(left - 5, floor, 5, GROUND_TOP - floor + 4);
      g.fillStyle(theme.accent2, 0.7);
      g.fillRect(left - 5, floor, 2, GROUND_TOP - floor + 4);
    } else {
      g.fillStyle(0x0b1224, 0.95);
      g.fillRect(left - 4, GROUND_TOP, 4, floor - GROUND_TOP + 10);
      g.fillStyle(theme.accent, 0.5);
      g.fillRect(left - 4, GROUND_TOP, 1.5, floor - GROUND_TOP + 10);
    }
    // Lift gantry: twin rails + header beam + base plate.
    const topY = floor - 158;
    g.fillStyle(0x0a1122, 0.96);
    g.fillRect(cx - 52, topY, 8, 158);
    g.fillRect(cx + 44, topY, 8, 158);
    g.fillRect(cx - 58, topY - 10, 116, 12);
    g.fillStyle(0x1a2748, 0.96);
    g.fillRect(cx - 46, topY + 4, 92, 5);
    g.fillStyle(theme.accent, 0.8);
    g.fillRect(cx - 56, topY - 12, 112, 3);
    // Base plate on the bay floor.
    g.fillStyle(0x16223f, 0.98);
    g.fillRect(cx - 46, floor - 8, 92, 9);
    g.fillStyle(theme.accent2, 0.85);
    g.fillRect(cx - 40, floor - 9, 80, 2.5);
    // Chevron stack over the deck reads as "exit / lift".
    g.lineStyle(3, theme.accent, 0.8);
    for (let i = 0; i < 2; i++) {
      const yy = floor - 34 - i * 13;
      g.beginPath();
      g.moveTo(cx - 12, yy);
      g.lineTo(cx, yy - 9);
      g.lineTo(cx + 12, yy);
      g.strokePath();
    }
    // Rung-like treads on the rails.
    g.fillStyle(0x2c3f70, 0.9);
    for (let i = 0; i < 5; i++) {
      g.fillRect(cx - 44, topY + 26 + i * 24, 8, 3);
      g.fillRect(cx + 36, topY + 26 + i * 24, 8, 3);
    }
    // Over-bay pendant lamp.
    g.fillStyle(0x060b16, 0.95);
    g.fillRect(cx - 3, topY - 34, 6, 24);
    g.fillStyle(theme.accent2, 0.9);
    g.fillRect(cx - 12, topY - 14, 24, 7);

    this.extractionG = this.add.graphics().setDepth(2.3);
    this.levelObjects.push(this.extractionG);
    // Pulsing beacon light so the exit bay reads as an objective from afar.
    this.extractionGlow = this.add
      .image(cx, floor - 82, 'rim-glow')
      .setDepth(2.2)
      .setBlendMode(Phaser.BlendModes.ADD)
      .setTint(theme.accent2)
      .setAlpha(0.2)
      .setScale(1.5, 2.6);
    this.levelObjects.push(this.extractionGlow);
    const sign = this.add
      .text(cx, topY - 42, 'EXIT LIFT', {
        fontFamily: 'system-ui, sans-serif',
        fontSize: '11px',
        fontStyle: 'bold',
        color: cssColor(theme.accent2),
        stroke: '#04060f',
        strokeThickness: 3,
      })
      .setOrigin(0.5)
      .setDepth(2.35)
      .setAlpha(0.92);
    this.levelObjects.push(sign);
  }

  private updateExtraction(): void {
    const g = this.extractionG;
    if (!g) return;
    const ext = this.plan.extraction;
    const theme = this.plan.theme;
    g.clear();
    const segs = this.waves?.segments ?? [];
    const cleared = segs.length > 0 && segs.every((s) => s.cleared);
    const pulse = 0.5 + 0.5 * Math.sin(this.levelTime * 5);
    const cx = ext.liftX;
    const floor = ext.floorY;
    const col = cleared ? 0x5dffa8 : theme.accent2;
    // Lift shaft light curtain.
    g.fillStyle(col, (cleared ? 0.14 : 0.06) + pulse * 0.06);
    g.fillRect(cx - 38, floor - 144, 76, 136);
    // Rising motes: slow idle drift until the bay goes live, then faster.
    const dots = cleared ? 7 : 3;
    const speed = cleared ? 78 : 34;
    for (let i = 0; i < dots; i++) {
      const yy = floor - 12 - ((this.levelTime * speed + i * 24) % 124);
      g.fillStyle(col, 0.3 + 0.4 * ((i % 3) / 2));
      g.fillRect(cx - 26 + ((i * 37) % 52), yy, 3.5, 8);
    }
    // Beacon lamp + status bar.
    g.fillStyle(col, 0.6 + 0.35 * pulse);
    g.fillRect(cx - 9, floor - 190, 18, 5);
    g.fillStyle(cleared ? 0x9dffc8 : 0xffd34d, 0.85 + 0.15 * pulse);
    g.fillRect(cx - 4.5, floor - 203.5, 9, 9);
    g.fillStyle(0xffffff, 0.35 + 0.25 * pulse);
    g.fillRect(cx - 2, floor - 201, 4, 4);
    // Deck edge lights.
    for (const lx of [ext.x0 + 12, ext.x1 - 12]) {
      g.fillStyle(col, 0.55 + 0.35 * pulse);
      g.fillRect(lx - 7, floor - 11, 14, 3);
    }
    if (this.extractionGlow) {
      this.extractionGlow
        .setTint(cleared ? 0x5dffa8 : theme.accent2)
        .setAlpha((cleared ? 0.36 : 0.18) + pulse * 0.08);
    }
  }

  /** Recessed side med-bays on each non-boss room's shoulder. */
  private buildAlcoves(): void {
    const theme = this.plan.theme;
    for (const a of this.plan.alcoves) {
      const x0 = a.x - a.w / 2;
      const x1 = a.x + a.w / 2;
      const g = this.add.graphics().setDepth(1.62);
      const top = a.topY;
      // Recessed pocket with soft inner glow.
      g.fillStyle(0x050b18, 0.94);
      g.fillRect(x0, top, x1 - x0, GROUND_TOP - top + 4);
      g.fillStyle(theme.haze, 0.22);
      g.fillRect(x0 + 5, top + 8, a.w - 10, GROUND_TOP - top - 16);
      // Roof + pillars.
      g.fillStyle(0x0d1730, 0.98);
      g.fillRect(x0 - 6, top - 10, a.w + 12, 14);
      g.fillStyle(theme.accent2, 0.85);
      g.fillRect(x0 - 4, top - 10, a.w + 8, 3);
      g.fillStyle(0x0d1730, 0.98);
      g.fillRect(x0 - 4, top - 2, 8, GROUND_TOP - top + 6);
      g.fillRect(x1 - 4, top - 2, 8, GROUND_TOP - top + 6);
      g.fillStyle(theme.accent, 0.55);
      g.fillRect(x0 - 4, top - 2, 2, GROUND_TOP - top + 6);
      g.fillRect(x1 + 2, top - 2, 2, GROUND_TOP - top + 6);
      // Cross emblem = field med-bay.
      const cy = top + 36;
      g.fillStyle(0x3dff9e, 0.9);
      g.fillRect(a.x - 4, cy - 12, 8, 24);
      g.fillRect(a.x - 12, cy - 4, 24, 8);
      g.fillStyle(0x04140d, 0.3);
      g.fillRect(a.x - 1.5, cy - 9, 3, 18);
      // Entrance chevron on the floor line.
      g.fillStyle(0x3dff9e, 0.62);
      g.fillTriangle(a.x - 7, GROUND_TOP - 6, a.x, GROUND_TOP - 13, a.x + 7, GROUND_TOP - 6);
      this.levelObjects.push(g);
    }
    this.alcoveFxG = this.add.graphics().setDepth(2.4);
    this.levelObjects.push(this.alcoveFxG);
  }

  /** Field med-bays slowly restore HP while the hero holds the pocket. */
  private updateAlcoves(dtSec: number): void {
    const p = this.player;
    const feet = p.y + 40;
    let inside: AlcoveDef | null = null;
    if (p.hp > 0 && Math.abs(feet - GROUND_TOP) <= 16) {
      for (const a of this.plan.alcoves) {
        if (p.x >= a.x - a.w / 2 + 10 && p.x <= a.x + a.w / 2 - 10) {
          inside = a;
          break;
        }
      }
    }
    const g = this.alcoveFxG;
    if (!inside || p.hp >= p.maxHp) {
      this.alcoveHealAcc = 0;
      if (!inside) this.alcoveFxT = 0;
      g?.clear();
      return;
    }
    this.alcoveFxT = Math.max(0, this.alcoveFxT - dtSec);
    this.alcoveHealAcc += dtSec * 2.4;
    const whole = Math.floor(this.alcoveHealAcc);
    if (whole >= 1) {
      this.alcoveHealAcc -= whole;
      const before = p.hp;
      p.hp = Math.min(p.maxHp, p.hp + whole);
      if (this.alcoveFxT <= 0 && p.hp > before) {
        this.alcoveFxT = 0.9;
        this.floatingText(p.x, p.y - 92, `MED-BAY +${p.hp - before}`, '#8dffb8');
        this.sparksCoin.explode(5, p.x, p.y - 28);
        sound.heal();
      }
    }
    if (g) {
      g.clear();
      const pulse = 0.5 + 0.5 * Math.sin(this.levelTime * 6);
      g.lineStyle(2.5, 0x3dff9e, 0.3 + 0.35 * pulse);
      g.strokeRoundedRect(
        inside.x - inside.w / 2 + 4,
        inside.topY + 4,
        inside.w - 8,
        GROUND_TOP - inside.topY - 8,
        8,
      );
      g.fillStyle(0x8dffb8, 0.28 + 0.3 * pulse);
      for (let i = 0; i < 4; i++) {
        const yy = GROUND_TOP - 16 - ((this.levelTime * 40 + i * 26) % 96);
        g.fillRect(
          inside.x - 34 + i * 22 + Math.sin(this.levelTime * 3 + i) * 4,
          yy,
          3,
          8,
        );
      }
    }
  }

  /* ---------------- Overhead crusher gates ---------------- */

  private buildCrushers(): void {
    for (const def of this.plan.crushers) {
      const g = this.add.graphics().setDepth(2.6);
      this.levelObjects.push(g);
      this.crusherRuntimes.push({ def, g, headY: def.upY, wasDown: false });
    }
  }

  /**
   * Crusher cycle: rest overhead, telegraph shudder, fast slam, hold, retract.
   * The head's lowest point always leaves >= MIN_GROUND_CLEARANCE (136 px)
   * above the base floor, so only airborne heroes/enemies get swatted.
   */
  private crusherPhase(def: CrusherDef): {
    ct: number;
    headY: number;
    warning: boolean;
    down: boolean;
    landed: boolean;
  } {
    const ct = (((this.levelTime / def.cycle + def.phase) % 1) + 1) % 1;
    const warnStart = 0.56;
    const slamStart = 0.68;
    const slamEnd = 0.75;
    const holdEnd = 0.87;
    let headY = def.upY;
    if (ct < warnStart) {
      headY = def.upY;
    } else if (ct < slamStart) {
      const k = (ct - warnStart) / (slamStart - warnStart);
      headY = def.upY + Math.sin(k * Math.PI * 6) * 2.2 + k * 10;
    } else if (ct < slamEnd) {
      const k = (ct - slamStart) / (slamEnd - slamStart);
      headY = def.upY + 10 + (def.downY - def.upY - 10) * k * k;
    } else if (ct < holdEnd) {
      headY = def.downY;
    } else {
      const k = (ct - holdEnd) / (1 - holdEnd);
      const e = k * k * (3 - 2 * k);
      headY = def.downY + (def.upY - def.downY) * e;
    }
    return {
      ct,
      headY,
      warning: ct >= warnStart && ct < slamEnd,
      down: ct >= slamStart && ct < holdEnd,
      landed: ct >= slamEnd && ct < holdEnd,
    };
  }

  private updateCrushers(): void {
    const p = this.player;
    const pBody = p.body as Phaser.Physics.Arcade.Body;
    const theme = this.plan.theme;
    for (const rt of this.crusherRuntimes) {
      const d = rt.def;
      const ph = this.crusherPhase(d);
      rt.headY = ph.headY;
      const g = rt.g;
      const cx = d.x;
      const half = d.w / 2;
      const y = ph.headY;
      const bottom = y + d.h;
      const pulse = 0.5 + 0.5 * Math.sin(this.levelTime * 18 + cx * 0.05);
      g.clear();
      // Guide rails up to the arena ceiling.
      g.fillStyle(0x0a1122, 0.9);
      g.fillRect(cx - half - 12, 0, 6, d.downY + d.h + 14);
      g.fillRect(cx + half + 6, 0, 6, d.downY + d.h + 14);
      g.fillStyle(theme.accent, ph.warning ? 0.55 + pulse * 0.4 : 0.25);
      g.fillRect(cx - half - 12, 0, 2, d.downY + d.h + 14);
      g.fillRect(cx + half + 10, 0, 2, d.downY + d.h + 14);
      // Ceiling mount.
      g.fillStyle(0x101a33, 0.98);
      g.fillRect(cx - half - 20, 0, d.w + 40, 22);
      g.fillStyle(theme.accent2, 0.7);
      g.fillRect(cx - half - 16, 19, d.w + 32, 3);
      // Piston rods.
      g.fillStyle(0x27365c, 0.98);
      g.fillRect(cx - 10, 22, 20, Math.max(0, y - 22));
      g.fillStyle(0x8fa8d8, 0.5);
      g.fillRect(cx - 4, 22, 4, Math.max(0, y - 22));
      g.fillStyle(0x101a33, 0.96);
      g.fillRect(cx - half * 0.55, 22, 10, Math.max(0, y - 22));
      g.fillRect(cx + half * 0.55 - 10, 22, 10, Math.max(0, y - 22));
      // Telegraph: amber glow stack + landing ring under the head.
      if (ph.warning) {
        g.fillStyle(0xffb347, 0.06 + pulse * 0.08);
        g.fillRect(cx - half, bottom, d.w, Math.max(0, GROUND_TOP - bottom));
        g.lineStyle(2, 0xffb347, 0.4 + pulse * 0.45);
        g.strokeEllipse(cx, GROUND_TOP - 3, d.w * 0.9, 12);
      }
      // Head casing.
      g.fillStyle(0x141f3a, 0.99);
      g.fillRect(cx - half, y, d.w, d.h);
      g.fillStyle(0x22335c, 0.95);
      g.fillRect(cx - half + 5, y + 5, d.w - 10, Math.max(8, d.h * 0.3));
      g.fillStyle(0x0a1122, 0.95);
      g.fillRect(cx - half + 2, bottom - 15, d.w - 4, 12);
      // Hazard stripes along the striking lip.
      const stripes = Math.max(4, Math.floor((d.w - 8) / 14));
      const sw = (d.w - 8) / stripes;
      for (let i = 0; i < stripes; i++) {
        g.fillStyle(i % 2 === 0 ? 0xffd34d : 0x1b1406, 0.92);
        g.fillRect(cx - half + 4 + i * sw, bottom - 14, sw, 10);
      }
      // Pressure plate core + status lamps.
      g.fillStyle(ph.down ? 0xff5c5c : theme.danger, 0.85);
      g.fillRect(cx - 14, y + d.h * 0.28, 28, Math.max(8, d.h * 0.22));
      g.fillStyle(0xfff2c4, 0.4 + 0.4 * pulse);
      g.fillRect(cx - 9, y + d.h * 0.28 + 3, 18, 3);
      for (const sx of [cx - half + 7, cx + half - 7]) {
        g.fillStyle(
          ph.warning ? (pulse > 0.5 ? 0xff4d4d : 0xffd34d) : 0x3a4a70,
          ph.warning ? 0.95 : 0.9,
        );
        g.fillRect(sx - 3.4, y + 6.6, 6.8, 6.8);
      }
      // Landing impact burst on the hold transition.
      if (ph.landed && !rt.wasDown) {
        this.dust.explode(10, cx, GROUND_TOP - 6);
        this.sparksBlock.explode(6, cx, bottom + 4);
        this.cameras.main.shake(70, 0.0022);
      }
      rt.wasDown = ph.landed;
      // Airborne hero under the press head at any point of the slam/hold.
      if (ph.down && p.hp > 0) {
        const xOverlap = Math.abs(p.x - cx) < half + 8;
        const yOverlap =
          pBody.position.y < bottom - 4 && pBody.position.y + pBody.height > y + 4;
        if (xOverlap && yOverlap && !p.isInvulnerable()) {
          p.hurt(d.dmg, cx);
          this.sparksHurt.explode(12, p.x, p.y - 16);
          this.floatingText(p.x, p.y - 92, 'CRUSHED!', '#ff9a8a');
          this.cameras.main.shake(120, 0.005);
        }
      }
      // Airborne non-boss enemies are swatted mid-jump/leap too.
      if (ph.down) {
        for (const e of [...this.waves.enemies]) {
          if (e.dead || e.kind === 'boss') continue;
          const eb = e.body as Phaser.Physics.Arcade.Body;
          if (!eb || !eb.enable) continue;
          if (Math.abs(e.x - cx) > half + 8) continue;
          if (eb.position.y < bottom - 6 && eb.position.y + eb.height > y + 6) {
            this.dealDamage(e, d.dmg, Math.sign(e.x - cx) || 1, false);
          }
        }
      }
    }
  }

  /* ---------------- Breakable field props ---------------- */

  private buildProps(): void {
    const theme = this.plan.theme;
    const kindTint: Record<BarricadeKind, number> = {
      plank: 0xffb347,
      stone: 0xc8d6f2,
      energy: 0x7df9ff,
    };
    for (const def of this.plan.barricades) {
      const x = def.x;
      const cy = def.surfaceY - def.h / 2;
      const shadow = this.add
        .image(x, def.surfaceY + 3, 'soft-shadow')
        .setDepth(2.3)
        .setTint(0x000000)
        .setAlpha(0.5)
        .setScale(0.8, 0.7);
      const rect = this.add
        .rectangle(x, cy, def.w, def.h, theme.crateColor, 1)
        .setDepth(3)
        .setStrokeStyle(2, theme.crateEdge, 0.95);
      const tint = kindTint[def.kind] ?? 0xffb347;
      const core = this.add
        .rectangle(x, cy, def.w - 14, def.h - 16, 0x0a1122, 0.82)
        .setDepth(3.01)
        .setStrokeStyle(2, tint, 0.85);
      const band = this.add
        .rectangle(x, cy, def.w - 22, 7, tint, 0.55)
        .setDepth(3.02);
      const lock = this.add
        .rectangle(x, cy, 15, 15, tint, 0.95)
        .setDepth(3.03)
        .setAngle(45);
      this.levelObjects.push(shadow, rect, core, band, lock);
      this.barricades.push({
        def,
        shadow,
        rect,
        core,
        band,
        lock,
        hp: def.hp,
        maxHp: def.hp,
        dead: false,
        lastSwing: -1,
        lastBeamId: 0,
        lastHitId: -1,
        hitFlash: 0,
      });
    }
    for (const def of this.plan.barrels) {
      const x = def.x;
      const cy = def.surfaceY - BARREL_H / 2;
      const shadow = this.add
        .image(x, def.surfaceY + 3, 'soft-shadow')
        .setDepth(2.3)
        .setTint(0x000000)
        .setAlpha(0.52)
        .setScale(0.62, 0.62);
      const rect = this.add
        .rectangle(x, cy, BARREL_HALF * 2, BARREL_H, 0xb63b2c, 1)
        .setDepth(3)
        .setStrokeStyle(2, 0xffd34d, 0.95);
      const bandTop = this.add
        .rectangle(x, cy - 11, BARREL_HALF * 2, 6, 0xffd34d, 0.85)
        .setDepth(3.02);
      const bandBot = this.add
        .rectangle(x, cy + 11, BARREL_HALF * 2, 6, 0xffd34d, 0.85)
        .setDepth(3.02);
      const lock = this.add
        .rectangle(x, cy, 14, 14, 0x1b1406, 0.95)
        .setDepth(3.03)
        .setStrokeStyle(2, 0xffd34d, 0.95)
        .setAngle(45);
      this.levelObjects.push(shadow, rect, bandTop, bandBot, lock);
      this.barrels.push({
        def,
        shadow,
        rect,
        bandTop,
        bandBot,
        lock,
        hp: def.hp,
        maxHp: def.hp,
        dead: false,
        lastSwing: -1,
        lastBeamId: 0,
        lastHitId: -1,
        hitFlash: 0,
      });
    }
  }

  private damageBarricade(b: BarricadeRuntime, dmg: number, dir: number): void {
    if (b.dead) return;
    b.hp -= dmg;
    b.hitFlash = 0.12;
    this.sparksBlock.explode(5, b.rect.x, b.rect.y - 4);
    if (b.hp > 0) {
      sound.clang();
      return;
    }
    this.destroyBarricade(b, dir);
  }

  private destroyBarricade(b: BarricadeRuntime, dir: number): void {
    if (b.dead) return;
    b.dead = true;
    const cx = b.rect.x;
    const cy = b.rect.y;
    for (const obj of [b.rect, b.core, b.band, b.lock, b.shadow]) {
      this.forgetLevelObject(obj);
      obj.destroy();
    }
    this.propBreaks++;
    this.sparksHit.explode(16, cx, cy);
    this.dust.explode(12, cx, cy + 16);
    sound.crateBreak();
    this.cameras.main.shake(80, 0.003);
    const push = Math.sign(dir) || 1;
    const n = Math.max(1, Math.round((2 + Math.floor(Math.random() * 3)) * this.coinMul));
    for (let i = 0; i < n; i++) {
      this.spawnCoinAt(
        cx + Phaser.Math.Between(-10, 10),
        cy - 14 - i * 4,
        Phaser.Math.Between(-170, 170) + push * 30,
        Phaser.Math.Between(-340, -160),
      );
    }
    this.floatingText(cx, cy - 40, `+${n} COINS`, '#ffd34d');
  }

  private damageBarrel(b: BarrelRuntime, dmg: number, dir: number): void {
    if (b.dead) return;
    b.hp -= dmg;
    b.hitFlash = 0.1;
    this.sparksBlock.explode(5, b.rect.x, b.rect.y);
    if (b.hp <= 0) {
      this.explodeBarrel(b, dir, 0);
    } else {
      sound.clang();
    }
  }

  /** Explosive barrel: AoE damage + launch, breaks props, chain-reacts. */
  private explodeBarrel(b: BarrelRuntime, dir: number, depth: number): void {
    if (b.dead) return;
    b.dead = true;
    const cx = b.rect.x;
    const cy = b.rect.y;
    const def = b.def;
    const R = def.radius;
    for (const obj of [b.rect, b.bandTop, b.bandBot, b.lock, b.shadow]) {
      this.forgetLevelObject(obj);
      obj.destroy();
    }
    this.propBreaks++;
    // Blast FX: flash disc, shock ring, sparks, dust, shake.
    const flash = this.add
      .circle(cx, cy, R * 0.42, 0xffd34d, 0.5)
      .setDepth(6.5)
      .setBlendMode(Phaser.BlendModes.ADD);
    this.fxGroup?.add(flash);
    this.tweens.add({
      targets: flash,
      scale: 2.4,
      alpha: 0,
      duration: 240,
      ease: 'Cubic.easeOut',
      onComplete: () => flash.destroy(),
    });
    const ring = this.add
      .circle(cx, cy, 18, 0x000000, 0)
      .setStrokeStyle(6, 0xffb347, 0.95)
      .setDepth(6.6)
      .setBlendMode(Phaser.BlendModes.ADD);
    this.fxGroup?.add(ring);
    this.tweens.add({
      targets: ring,
      scale: R / 18,
      alpha: 0,
      duration: 300,
      ease: 'Cubic.easeOut',
      onComplete: () => ring.destroy(),
    });
    this.sparksHit.explode(22, cx, cy);
    this.dust.explode(16, cx, cy + 10);
    sound.shock();
    sound.crateBreak();
    this.cameras.main.shake(180, 0.008 + Math.min(0.006, depth * 0.002));

    const push = Math.sign(dir) || 1;
    // Enemies: AoE damage + outward/upward launch so they tumble down tiers
    // and into pits.
    for (const e of [...this.waves.enemies]) {
      if (e.dead) continue;
      const dx = e.x - cx;
      const reach = R + e.halfWidth * 0.6;
      if (Math.abs(dx) > reach) continue;
      if (Math.abs(e.y - 22 - cy) > R * 0.85 + 34) continue;
      const edir = Math.sign(dx) || push;
      const res = this.dealDamage(e, def.dmg, edir, true);
      if (res !== 'immune' && !e.dead) {
        e.setVelocity(
          edir * (e.kind === 'boss' ? 200 : 430),
          e.kind === 'boss' ? -220 : -470,
        );
      }
    }
    // Breakable props inside the blast radius.
    for (const c of this.crates) {
      if (c.dead) continue;
      if (Math.abs(c.rect.x - cx) < R + 10 && Math.abs(c.rect.y - cy) < R * 0.8 + 20) {
        this.damageCrate(c, 999, Math.sign(c.rect.x - cx) || push);
      }
    }
    for (const br of [...this.barricades]) {
      if (br.dead) continue;
      if (
        Math.abs(br.rect.x - cx) < R + br.def.w / 2 &&
        Math.abs(br.rect.y - cy) < R * 0.8 + 30
      ) {
        this.damageBarricade(br, 999, Math.sign(br.rect.x - cx) || push);
      }
    }
    for (const other of [...this.barrels]) {
      if (other.dead || other === b) continue;
      if (Math.abs(other.def.x - cx) < R + 8) {
        this.explodeBarrel(other, Math.sign(other.def.x - cx) || push, depth + 1);
      }
    }
    // The hero can also be caught in the blast (aegis / i-frames apply).
    const p = this.player;
    if (
      p.hp > 0 &&
      Math.abs(p.x - cx) < R * 0.86 &&
      Math.abs(p.y + 6 - cy) < R * 0.9 + 24 &&
      !p.isInvulnerable()
    ) {
      p.hurt(Math.round(def.dmg * 1.15), cx);
      this.sparksHurt.explode(14, p.x, p.y - 20);
      if (p.hp > 0) {
        this.floatingText(p.x, p.y - 96, 'BARREL BLAST!', '#ff9a8a');
      }
    }
  }

  private updateCrateFlash(dtSec: number): void {
    for (const c of this.crates) {
      if (c.dead || c.hitFlash <= 0) continue;
      c.hitFlash = Math.max(0, c.hitFlash - dtSec);
      const a = c.hitFlash > 0 ? 0.5 + 0.5 * Math.abs(Math.sin(c.hitFlash * 95)) : 1;
      c.rect.setAlpha(a);
      c.bandH.setAlpha(a);
      c.bandV.setAlpha(a);
      c.lock.setAlpha(a);
    }
    for (const b of this.barricades) {
      if (b.dead || b.hitFlash <= 0) continue;
      b.hitFlash = Math.max(0, b.hitFlash - dtSec);
      const a = b.hitFlash > 0 ? 0.5 + 0.5 * Math.abs(Math.sin(b.hitFlash * 95)) : 1;
      b.rect.setAlpha(a);
      b.core.setAlpha(a);
      b.band.setAlpha(a);
      b.lock.setAlpha(a);
    }
    for (const b of this.barrels) {
      if (b.dead || b.hitFlash <= 0) continue;
      b.hitFlash = Math.max(0, b.hitFlash - dtSec);
      const a = b.hitFlash > 0 ? 0.5 + 0.5 * Math.abs(Math.sin(b.hitFlash * 95)) : 1;
      b.rect.setAlpha(a);
      b.bandTop.setAlpha(a);
      b.bandBot.setAlpha(a);
      b.lock.setAlpha(a);
    }
  }

  /**
   * Walkable surface at X for spawning and step-up assist: raised terraces,
   * bridge decks and the extraction bay floor on top of the base ground.
   * (A bare pit simply reports base ground; spawns are shifted by safeGroundX.)
   */
  groundTopAt(x: number): number {
    // The exit bay has its own deck height (raised dais or sunken dock) and is
    // not backed by the base floor slab, so it answers directly.
    const ext = this.plan.extraction;
    if (x >= ext.x0 - 0.5 && x <= ext.x1) return ext.floorY;
    let top = GROUND_TOP;
    for (const t of this.plan.terrain) {
      if (x < t.x - t.w / 2 - 4 || x > t.x + t.w / 2 + 4) continue;
      if (t.topY < top) top = t.topY;
    }
    for (const b of this.plan.bridges) {
      if (x >= b.x0 - 1 && x <= b.x1 + 1 && b.topY < top) top = b.topY;
    }
    return top;
  }

  /** True when X is over solid footing: a floor span, a bridge or the bay. */
  hasGroundAt(x: number): boolean {
    const ext = this.plan.extraction;
    if (x >= ext.x0 && x <= ext.x1) return true;
    for (const b of this.plan.bridges) {
      if (x >= b.x0 && x <= b.x1) return true;
    }
    for (const sp of this.plan.groundSpans) {
      if (x >= sp.x0 && x <= sp.x1) return true;
    }
    return false;
  }

  /** Nearest solid-footing X on a floor span, inset from pit edges. */
  safeGroundX(x: number, inset = 30): number {
    let best = inset;
    let bestD = Infinity;
    for (const sp of this.plan.groundSpans) {
      const lo = Math.min(sp.x0 + inset, (sp.x0 + sp.x1) / 2);
      const hi = Math.max(sp.x1 - inset, (sp.x0 + sp.x1) / 2);
      const cand = Phaser.Math.Clamp(x, lo, hi);
      const d = Math.abs(cand - x);
      if (d < bestD) {
        bestD = d;
        best = cand;
        if (d === 0) break;
      }
    }
    return best;
  }

  /** Hero fell into a pit: minor damage + flash + clean respawn on nearest ledge. */
  private checkPitFalls(): void {
    const p = this.player;
    if (p.hp <= 0) return;
    if (p.y < WORLD_H - 34) return;
    const pb = p.body as Phaser.Physics.Arcade.Body;
    const fellX = p.x;
    const vx = pb.velocity.x;
    const spot = this.safeGroundX(fellX, 34);
    const top = this.groundTopAt(spot);
    // pitFall applies the chip damage, grants brief mercy frames and snaps the
    // hero onto the ledge with zero velocity; the stagger/knockback is skipped
    // so control resumes on the very next frame.
    const hurt = p.pitFall(8, spot, top - 40, fellX - Math.sign(vx || p.facingDir) * 24);
    if (hurt) {
      p.setTintFill(0xff4d4d);
      this.time.delayedCall(190, () => {
        if (p.active && p.hp > 0) p.clearTint();
      });
      this.cameras.main.flash(150, 255, 96, 96, false);
    }
    this.pitFalls++;
    this.sparksHurt.explode(12, spot, top - 12);
    this.dust.explode(8, spot, top - 4);
    this.cameras.main.shake(140, 0.006);
    this.floatingText(spot, top - 104, hurt ? 'PIT FALL  −8' : 'PIT RESCUE', '#ffb347');
    sound.hurt();
  }

  /**
   * Raised ground terrain: each terrace step is a full static solid from its
   * walkable top down into the arena floor, painted as thick grounded masonry
   * (lit cap, accent lip, bolted face, dark seam) so the map reads as rolling
   * multi-level terrain rather than a flat plane.
   */
  private buildTerrainBlocks(): void {
    const theme = this.plan.theme;
    for (const t of this.plan.terrain) {
      const bottom = GROUND_TOP + 16;
      const h = bottom - t.topY;
      const cy = t.topY + h / 2;
      const r = this.add
        .rectangle(t.x, cy, t.w, h, theme.platformFill, 1)
        .setDepth(2)
        .setStrokeStyle(2, theme.platformEdge, 0.78);
      this.physics.add.existing(r, true);
      this.solids.push(r);
      this.levelObjects.push(r);

      const cap = this.add
        .rectangle(t.x, t.topY + 3.2, Math.max(4, t.w - 2), 6, 0xffffff, 0.12)
        .setDepth(2.02);
      const lip = this.add
        .rectangle(t.x, t.topY + 1.5, Math.max(4, t.w - 2), 3.4, theme.accent2, 0.94)
        .setDepth(2.05);
      const foot = this.add
        .rectangle(t.x, GROUND_TOP - 1, Math.max(4, t.w - 2), 4, 0x02040a, 0.55)
        .setDepth(2.03);
      this.levelObjects.push(cap, lip, foot);

      const face = this.add.graphics().setDepth(2.04);
      const step = 26;
      const count = Math.max(1, Math.floor(t.w / step));
      const seamBot = Math.min(GROUND_TOP + 6, t.topY + h * 0.72);
      const seamH = Math.max(1, seamBot - (t.topY + 7));
      face.fillStyle(0x03050c, 0.46);
      for (let i = 0; i <= count; i++) {
        const sx = t.x - t.w / 2 + 8 + ((t.w - 16) * i) / count;
        face.fillRect(sx - 0.5, t.topY + 7, 1, seamH);
      }
      face.fillStyle(0xdfe9ff, 0.42);
      for (let i = 0; i < count; i++) {
        const sx = t.x - t.w / 2 + 8 + ((t.w - 16) * i) / count;
        face.fillRect(sx + 1.6, t.topY + 10.6, 2.8, 2.8);
      }
      // Short side-light streak makes the raised face feel chiseled, not flat.
      face.fillStyle(theme.accent, 0.2);
      face.fillRect(t.x - t.w / 2 + 3, t.topY + 12, 3, Math.max(6, h - 26));
      this.levelObjects.push(face);
    }
  }

  /**
   * Auto-step assist for low ledges: when a grounded body is blocked by a
   * terrace riser, bridge lip or the extraction-bay step (<= 24 px) it pops
   * smoothly up instead of stalling. Probes the real walkable surface at X so
   * bridges and the exit bay join the walkable floor seam-free.
   */
  private tryStepUpTerrain(): void {
    const tryBody = (spr: Phaser.Physics.Arcade.Sprite, maxRise: number): void => {
      const body = spr.body as Phaser.Physics.Arcade.Body | null;
      if (!body || !body.enable) return;
      if (!(body.blocked.down || body.touching.down)) return;
      const dir =
        body.blocked.left || body.touching.left
          ? -1
          : body.blocked.right || body.touching.right
            ? 1
            : 0;
      if (dir === 0) return;
      const feet = body.position.y + body.height;
      const bodyLeft = body.position.x;
      const bodyRight = body.position.x + body.width;
      const probe = dir > 0 ? bodyRight + 6 : bodyLeft - 6;
      const top = this.groundTopAt(probe);
      const rise = feet - top;
      if (rise <= 0.5 || rise > maxRise) return;
      spr.y -= rise + 0.6;
      spr.x += dir * 2.5;
    };
    tryBody(this.player, 24);
    for (const e of this.waves.enemies) {
      if (e.dead || e.kind === 'caster' || e.kind === 'summoner') continue;
      tryBody(e, 24);
    }
  }

  private buildMovers(): void {
    const theme = this.plan.theme;
    for (const m of this.plan.movers) {
      const cx = m.baseX;
      const cy = m.baseTopY + m.h / 2;
      const rect = this.add
        .rectangle(cx, cy, m.w, m.h, theme.platformFill, 1)
        .setDepth(2)
        .setStrokeStyle(2, theme.accent2, 0.9);
      this.physics.add.existing(rect, true);
      this.solids.push(rect);
      // Lit top bevel + bolted seam + heavy underside shadow.
      const cap = this.add
        .rectangle(cx, m.baseTopY + 2.5, m.w - 2, 5, 0xffffff, 0.16)
        .setDepth(2.02);
      const strip = this.add
        .rectangle(cx, m.baseTopY + 2, m.w - 12, 3, theme.accent2, 0.95)
        .setDepth(2.05);
      const under = this.add
        .rectangle(cx, m.baseTopY + m.h + 3, m.w - 6, 7, 0x02040a, 0.62)
        .setDepth(1.98);
      const railG = this.add.graphics().setDepth(2.04);
      const segs = Math.max(2, Math.floor(m.w / 30));
      railG.fillStyle(0x03050c, 0.6);
      for (let i = 0; i <= segs; i++) {
        const sx = -m.w / 2 + 8 + ((m.w - 16) * i) / segs;
        railG.fillRect(sx - 0.5, -m.h / 2 + 5, 1, Math.max(1, m.h - 7));
      }
      railG.fillStyle(0xdfe9ff, 0.45);
      for (let i = 0; i <= segs; i++) {
        const sx = -m.w / 2 + 8 + ((m.w - 16) * i) / segs;
        railG.fillRect(sx - 1.4, -1.4, 2.8, 2.8);
      }
      railG.setPosition(cx, cy);
      this.levelObjects.push(rect, cap, strip, under, railG);
      this.moverRuntimes.push({
        def: m,
        rect,
        cap,
        strip,
        under,
        rail: railG,
        x: m.baseX,
        topY: m.baseTopY,
      });
    }
  }

  private buildHazards(): void {
    for (const def of this.plan.hazards) {
      const g = this.add.graphics().setDepth(3);
      this.levelObjects.push(g);
      const rt: HazardRuntime = { def, g, phase: def.phase };
      this.hazardRuntimes.push(rt);
      this.drawHazard(rt);
    }
  }

  private buildBouncePads(): void {
    for (const def of this.plan.pads) {
      const g = this.add.graphics().setDepth(3);
      this.levelObjects.push(g);
      const rt: PadRuntime = { def, g, cooldown: 0 };
      this.padRuntimes.push(rt);
      this.drawBouncePad(rt);
    }
  }

  private buildCrates(): void {
    const theme = this.plan.theme;
    // Opening vanguard crates: always inside the first camera view, clear of
    // hazards, pads, platforms and other crates, so frame 1 of gameplay has
    // destructible props alongside the opening wave.
    const vanguardDefs: CrateDef[] = [];
    for (const cx of [720, 660, 790, 600, 850, 560]) {
      if (vanguardDefs.length >= 2) break;
      const blocked =
        this.plan.hazards.some((h) => Math.abs(h.x - cx) < h.w / 2 + 38) ||
        this.plan.pads.some((p) => Math.abs(p.x - cx) < p.w / 2 + 38) ||
        this.plan.crates.some((c) => Math.abs(c.x - cx) < 54) ||
        this.plan.platforms.some(
          (p) => p.topY < GROUND_TOP && cx > p.x - p.w / 2 - 24 && cx < p.x + p.w / 2 + 24,
        ) ||
        this.plan.terrain.some(
          (t) => cx > t.x - t.w / 2 - 32 && cx < t.x + t.w / 2 + 32,
        ) ||
        vanguardDefs.some((c) => Math.abs(c.x - cx) < 54);
      if (!blocked) {
        vanguardDefs.push({
          x: cx,
          surfaceY: GROUND_TOP,
          drop: vanguardDefs.length === 0 ? 'coins' : 'heal',
          hp: 24,
        });
      }
    }
    for (const def of [...vanguardDefs, ...this.plan.crates]) {
      const cx = def.x;
      const cy = def.surfaceY - CRATE_HALF;
      // Grounded contact shadow before the crate body.
      const shadow = this.add
        .image(cx, def.surfaceY + 3, 'soft-shadow')
        .setDepth(2.3)
        .setTint(0x000000)
        .setAlpha(0.55)
        .setScale(0.72, 0.78);
      const rect = this.add
        .rectangle(cx, cy, CRATE_SIZE, CRATE_SIZE, theme.crateColor, 1)
        .setDepth(3)
        .setStrokeStyle(2, theme.crateEdge, 0.95);
      // Supply crates are non-blocking breakables: they never stop the hero
      // (or enemies) mid-run. Smash them with melee/powers for their drop;
      // only the level's ledges and movers are physical solids.
      const bevel = this.add
        .rectangle(cx, cy - CRATE_SIZE / 2 + 3, CRATE_SIZE - 6, 5, 0xffffff, 0.16)
        .setDepth(3.02);
      const bandH = this.add
        .rectangle(cx, cy, CRATE_SIZE - 8, 6, theme.crateEdge, 0.55)
        .setDepth(3.03);
      const bandV = this.add
        .rectangle(cx, cy, 6, CRATE_SIZE - 8, theme.crateEdge, 0.55)
        .setDepth(3.03);
      const lock = this.add
        .rectangle(cx, cy, 13, 13, def.drop === 'heal' ? 0x3dff9e : 0xffd34d, 0.95)
        .setDepth(3.04)
        .setAngle(45);
      this.levelObjects.push(shadow, rect, bevel, bandH, bandV, lock);
      this.crates.push({
        def,
        shadow,
        rect,
        bandH,
        bandV,
        lock,
        hp: def.hp,
        maxHp: def.hp,
        dead: false,
        lastSwing: -1,
        lastBeamId: 0,
        lastHitId: -1,
        hitFlash: 0,
      });
    }
  }

  private buildWeather(): void {
    const theme = this.plan.theme;
    const kind = theme.weather;
    const cfg: Phaser.Types.GameObjects.Particles.ParticleEmitterConfig = {
      x: { min: 0, max: 1280 },
      y: { min: 0, max: 720 },
      tint: theme.weatherColor,
      blendMode: theme.weatherAdditive ? Phaser.BlendModes.ADD : Phaser.BlendModes.NORMAL,
    };
    if (kind === 'rain') {
      cfg.lifespan = 900;
      cfg.frequency = 28;
      cfg.quantity = 2;
      cfg.speedX = { min: -170, max: -90 };
      cfg.speedY = { min: 720, max: 920 };
      cfg.scale = { start: 0.32, end: 0.18 };
      cfg.alpha = { start: 0.55, end: 0.1 };
    } else if (kind === 'embers') {
      cfg.lifespan = 3600;
      cfg.frequency = 110;
      cfg.quantity = 1;
      cfg.speedX = { min: -32, max: 32 };
      cfg.speedY = { min: -95, max: -35 };
      cfg.scale = { start: 0.5, end: 0 };
      cfg.alpha = { start: 0.9, end: 0 };
    } else if (kind === 'sparks') {
      cfg.lifespan = 620;
      cfg.frequency = 70;
      cfg.quantity = 1;
      cfg.speedX = { min: -70, max: 70 };
      cfg.speedY = { min: -50, max: 50 };
      cfg.scale = { start: 0.38, end: 0 };
      cfg.alpha = { start: 0.85, end: 0 };
    } else if (kind === 'stars') {
      cfg.lifespan = 3200;
      cfg.frequency = 140;
      cfg.quantity = 1;
      cfg.speedX = { min: -10, max: 10 };
      cfg.speedY = { min: -6, max: 6 };
      cfg.scale = { start: 0.4, end: 0 };
      cfg.alpha = { start: 0.85, end: 0 };
    } else if (kind === 'snow') {
      cfg.lifespan = 6200;
      cfg.frequency = 75;
      cfg.quantity = 1;
      cfg.speedX = { min: -46, max: -10 };
      cfg.speedY = { min: 38, max: 92 };
      cfg.scale = { start: 0.5, end: 0.3 };
      cfg.alpha = { start: 0.78, end: 0.25 };
    } else if (kind === 'dust') {
      cfg.lifespan = 4200;
      cfg.frequency = 135;
      cfg.quantity = 1;
      cfg.speedX = { min: 22, max: 72 };
      cfg.speedY = { min: -16, max: 10 };
      cfg.scale = { start: 0.4, end: 0.1 };
      cfg.alpha = { start: 0.38, end: 0 };
    } else {
      cfg.lifespan = 5000;
      cfg.frequency = 125;
      cfg.quantity = 1;
      cfg.speedX = { min: -22, max: 22 };
      cfg.speedY = { min: -28, max: -6 };
      cfg.scale = { start: 0.42, end: 0.1 };
      cfg.alpha = { start: 0.72, end: 0 };
    }
    const em = this.add.particles(0, 0, 'dot', cfg);
    em.setScrollFactor(0).setDepth(8.4);
    this.levelObjects.push(em);
  }

  /* ---------------- Environmental hazards & interactives ---------------- */

  private drawHazard(rt: HazardRuntime): void {
    const g = rt.g;
    const theme = this.plan.theme;
    const d = rt.def;
    const x0 = d.x - d.w / 2;
    const x1 = d.x + d.w / 2;
    const y = GROUND_TOP;
    const ph = rt.phase;
    g.clear();

    if (d.type === 'spikes') {
      const active = ph >= 0.58 && ph < 0.86;
      const warning = ph >= 0.34 && ph < 0.58;

      // Base plate and hazard chevrons along the floor.
      g.fillStyle(0x070b16, 0.95);
      g.fillRect(x0, y - 5, d.w, 9);
      g.fillStyle(theme.danger, 0.24);
      g.fillRect(x0 + 3, y - 4, d.w - 6, 3);
      g.fillStyle(theme.danger, 0.9);
      g.fillRect(x0 - 3, y - 20, 5, 22);
      g.fillRect(x1 - 2, y - 20, 5, 22);

      // Telegraph: amber strip and rising chevrons before the spikes fire.
      if (warning) {
        const pulse = 0.5 + 0.5 * Math.sin(this.levelTime * 18 + d.x * 0.05);
        g.fillStyle(0xffd34d, 0.3 + pulse * 0.5);
        g.fillRect(x0 + 4, y - 15, d.w - 8, 5);
        g.lineStyle(3, 0xffd34d, 0.45 + pulse * 0.5);
        for (let cx = x0 + 14; cx < x1 - 8; cx += 22) {
          g.beginPath();
          g.moveTo(cx - 6, y - 38);
          g.lineTo(cx, y - 49);
          g.lineTo(cx + 6, y - 38);
          g.strokePath();
        }
      }

      if (active) {
        const count = Math.max(4, Math.floor(d.w / 16));
        const step = d.w / count;
        for (let i = 0; i < count; i++) {
          const sx = x0 + i * step + step / 2;
          g.fillStyle(theme.danger, 0.96);
          g.fillTriangle(sx - step * 0.43, y - 2, sx, y - 31, sx + step * 0.43, y - 2);
          g.fillStyle(0xffffff, 0.6);
          g.fillTriangle(sx - 2, y - 6, sx, y - 27, sx + 2, y - 6);
        }
      }

      const lamp = active || warning ? 0xffd34d : theme.accent;
      g.fillStyle(lamp, active || warning ? 0.95 : 0.55);
      g.fillRect(x0 - 4, y - 25, 6, 6);
      g.fillRect(x1 - 2, y - 25, 6, 6);
    } else {
      // Acid / coolant pool: always on, clearly fenced and bubbling.
      const pulse = 0.5 + 0.5 * Math.sin(this.levelTime * 6 + d.x * 0.04);
      g.fillStyle(0x060a12, 0.96);
      g.fillRect(x0 - 2, y - 6, d.w + 4, 10);
      g.fillStyle(theme.danger, 0.22);
      g.fillRect(x0 - 2, y - 11, d.w + 4, 8);
      // Warning pylons on both ends.
      g.fillStyle(0xffd34d, 0.92);
      g.fillRect(x0 - 5, y - 24, 4, 26);
      g.fillRect(x1 + 1, y - 24, 4, 26);
      g.fillStyle(0xffd34d, 0.45 + pulse * 0.5);
      g.fillRect(x0 - 6, y - 28, 6, 5);
      g.fillRect(x1, y - 28, 6, 5);
      // Wavy surface and bubbles.
      g.fillStyle(theme.danger, 0.82);
      g.fillRect(x0, y - 9, d.w, 10);
      g.fillStyle(0xffffff, 0.3);
      g.fillRect(x0 + 2, y - 10, d.w - 4, 2);
      for (let i = 0; i < Math.floor(d.w / 18); i++) {
        const bx = x0 + 9 + i * 18 + Math.sin(this.levelTime * 4 + i * 1.7) * 3;
        const by = y - 8 - ((ph * (20 + (i % 3) * 8) + i * 13) % 20);
        const br = 2 + (i % 3);
        g.fillStyle(theme.danger, 0.68);
        g.fillRect(bx - br, by - br, br * 2, br * 2);
        g.lineStyle(1, 0xffffff, 0.4);
        g.strokeRect(bx - br, by - br, br * 2, br * 2);
      }
    }
  }

  private drawBouncePad(rt: PadRuntime): void {
    const g = rt.g;
    const theme = this.plan.theme;
    const d = rt.def;
    const x0 = d.x - d.w / 2;
    const y = GROUND_TOP;
    const pulse = 0.5 + 0.5 * Math.sin(this.levelTime * 6 + d.x * 0.05);
    g.clear();
    g.fillStyle(0x080e1c, 0.96);
    g.fillRect(x0, y - 7, d.w, 11);
    g.fillStyle(theme.accent2, 0.88);
    g.fillRect(x0 + 4, y - 8, d.w - 8, 4);
    g.fillStyle(theme.accent, 0.34 + pulse * 0.36);
    g.fillRect(x0 + 10, y - 11, d.w - 20, 3);
    g.fillStyle(theme.accent2, 0.85);
    g.fillRect(x0, y - 19, 4, 15);
    g.fillRect(x0 + d.w - 4, y - 19, 4, 15);
    // Pulsing up-arrows.
    for (let i = 0; i < 2; i++) {
      const ay = y - 22 - i * 12 - pulse * 3;
      g.lineStyle(3, theme.accent, 0.62 + pulse * 0.35 - i * 0.22);
      g.beginPath();
      g.moveTo(d.x - 14, ay + 8);
      g.lineTo(d.x, ay);
      g.lineTo(d.x + 14, ay + 8);
      g.strokePath();
    }
  }

  private updateLevel(dtSec: number): void {
    this.levelTime += dtSec;
    this.updateMovers();
    this.updateHazards();
    this.updateBouncePads(dtSec);
    this.updatePits();
    this.updateCrushers();
    this.updateAlcoves(dtSec);
    this.updateExtraction();
    this.updateCrateFlash(dtSec);
  }

  private updateMovers(): void {
    const p = this.player;
    for (const rt of this.moverRuntimes) {
      const m = rt.def;
      const off = Math.sin(m.phase * Math.PI * 2 + this.levelTime * (m.speed / m.range)) * m.range;
      const nx = m.axis === 'x' ? m.baseX + off : m.baseX;
      const nTop = m.axis === 'y' ? m.baseTopY + off : m.baseTopY;
      const dx = nx - rt.x;
      const dy = nTop - rt.topY;
      if (dx === 0 && dy === 0) continue;
      const riding =
        p.isGrounded() &&
        Math.abs(p.y + 40 - rt.topY) <= 10 &&
        p.x >= rt.x - m.w / 2 - 8 &&
        p.x <= rt.x + m.w / 2 + 8;
      rt.x = nx;
      rt.topY = nTop;
      rt.rect.setPosition(nx, nTop + m.h / 2);
      rt.cap.setPosition(nx, nTop + 2.5);
      rt.strip.setPosition(nx, nTop + 2);
      rt.under.setPosition(nx, nTop + m.h + 3);
      rt.rail.setPosition(nx, nTop + m.h / 2);
      (rt.rect.body as Phaser.Physics.Arcade.StaticBody).updateFromGameObject();
      if (riding) {
        p.x += dx;
        p.y += dy;
      }
    }
  }

  private updateHazards(): void {
    const p = this.player;
    const feet = p.y + 40;
    const inFloorBand = feet >= GROUND_TOP - 10 && feet <= GROUND_TOP + 26;
    for (const rt of this.hazardRuntimes) {
      rt.phase = (rt.def.phase + this.levelTime / rt.def.cycle) % 1;
      this.drawHazard(rt);
      if (!inFloorBand || p.hp <= 0) continue;
      const x0 = rt.def.x - rt.def.w / 2 + 6;
      const x1 = rt.def.x + rt.def.w / 2 - 6;
      if (p.x < x0 || p.x > x1) continue;
      const active =
        rt.def.type === 'spikes'
          ? rt.phase >= 0.58 && rt.phase < 0.86
          : true;
      if (!active || p.isInvulnerable()) continue;
      p.hurt(rt.def.dmg, rt.def.x);
      this.sparksHurt.explode(12, p.x, GROUND_TOP - 14);
      this.cameras.main.shake(110, 0.004);
      this.floatingText(
        p.x,
        p.y - 72,
        rt.def.type === 'acid' ? 'ACID!' : 'SPIKES!',
        '#ff9a8a',
      );
    }
  }

  private updateBouncePads(dtSec: number): void {
    const p = this.player;
    const body = p.body as Phaser.Physics.Arcade.Body;
    const feet = p.y + 40;
    for (const rt of this.padRuntimes) {
      rt.cooldown = Math.max(0, rt.cooldown - dtSec);
      this.drawBouncePad(rt);
      if (rt.cooldown > 0 || p.hp <= 0) continue;
      if (feet < GROUND_TOP - 12 || feet > GROUND_TOP + 10) continue;
      if (body.velocity.y < -40) continue;
      if (Math.abs(p.x - rt.def.x) > rt.def.w / 2 + 6) continue;
      rt.cooldown = 0.25;
      p.setVelocityY(-rt.def.power);
      this.dust.explode(14, p.x, GROUND_TOP - 6);
      this.sparksHit.explode(8, p.x, GROUND_TOP - 10);
      this.floatingText(p.x, p.y - 78, 'BOOST!', '#9feaff');
      sound.bounce();
    }
  }

  private forgetLevelObject(obj: Phaser.GameObjects.GameObject): void {
    const idx = this.levelObjects.indexOf(obj);
    if (idx >= 0) this.levelObjects.splice(idx, 1);
  }

  private spawnCoinAt(x: number, y: number, vx: number, vy: number): void {
    const coin = new Coin(this, x, y);
    coin.setVelocity(vx, vy);
    coin.collider = this.physics.add.collider(coin, this.solids);
    this.coins.push(coin);
  }

  private spawnHealAt(x: number, y: number, vx: number, vy: number): void {
    const pickup = new HealPickup(this, x, y, 25);
    pickup.setVelocity(vx, vy);
    pickup.collider = this.physics.add.collider(pickup, this.solids);
    this.healPickups.push(pickup);
  }

  private damageCrate(crate: CrateRuntime, dmg: number, dir: number): void {
    if (crate.dead) return;
    crate.hp -= dmg;
    crate.hitFlash = 0.12;
    this.sparksBlock.explode(5, crate.rect.x, crate.rect.y - 6);
    if (crate.hp > 0) {
      sound.clang();
      return;
    }
    this.destroyCrate(crate, dir);
  }

  private destroyCrate(crate: CrateRuntime, dir: number): void {
    if (crate.dead) return;
    crate.dead = true;
    const cx = crate.rect.x;
    const cy = crate.rect.y;
    const solidIdx = this.solids.indexOf(crate.rect);
    if (solidIdx >= 0) this.solids.splice(solidIdx, 1);
    for (const obj of [crate.rect, crate.bandH, crate.bandV, crate.lock, crate.shadow]) {
      this.forgetLevelObject(obj);
      obj.destroy();
    }
    this.sparksHit.explode(16, cx, cy);
    this.dust.explode(10, cx, cy + 10);
    sound.crateBreak();
    this.cameras.main.shake(70, 0.0025);
    this.crateBreaks++;
    this.addObjStat('crates');
    const push = Math.sign(dir) || 1;
    // Every second smashed crate pops out a relic weapon pickup for hero/foes.
    this.weaponDropAcc++;
    if (this.weaponDropAcc >= 2) {
      this.weaponDropAcc = 0;
      this.spawnWeaponPickup(
        cx,
        Math.min(cy - 8, this.groundTopAt(cx) - 40),
        randomWeaponId(this.player.weaponId),
        push * 80,
        -300,
        0.3,
        0.9,
      );
    }
    if (crate.def.drop === 'heal') {
      this.spawnHealAt(cx, cy - 12, push * 60, -260);
      this.floatingText(cx, cy - 36, 'HEAL CACHE', '#8dffb8');
    } else {
      const n = Math.max(
        1,
        Math.round((3 + Math.floor(Math.random() * 3)) * this.coinMul),
      );
      for (let i = 0; i < n; i++) {
        this.spawnCoinAt(
          cx + Phaser.Math.Between(-10, 10),
          cy - 8 - i * 4,
          Phaser.Math.Between(-170, 170) + push * 40,
          Phaser.Math.Between(-360, -160),
        );
      }
      this.floatingText(cx, cy - 36, `+${n} COINS`, '#ffd34d');
    }
  }

  /** Destroys all level-owned visuals, solids, hazards, crates and weather. */
  private clearLevelObjects(): void {
    for (const obj of this.levelObjects) obj.destroy();
    this.levelObjects = [];
    this.solids.length = 0;
    this.moverRuntimes = [];
    this.hazardRuntimes = [];
    this.padRuntimes = [];
    this.crates = [];
    this.barricades = [];
    this.barrels = [];
    this.crusherRuntimes = [];
    this.pitFxG = null;
    this.pitRims = [];
    this.extractionG = null;
    this.extractionGlow = null;
    this.alcoveFxG = null;
    this.alcoveHealAcc = 0;
    this.alcoveFxT = 0;
    this.pitFalls = 0;
    this.propBreaks = 0;
    this.bgFar = null;
    this.bgMid = null;
    this.bgFore = null;
    this.bgSky = null;
    this.bgLight = null;
    this.bgLightAdd = null;
    this.bgSeed = null;
    this.themeArt = null;
    this.levelTime = 0;
  }

  private buildElevator(): void {
    // Framed sci-fi drop-pod at the left edge of the arena. Thick beveled
    // casing, interior light shafts, hydraulic pistons and twin sliding doors.
    const g = this.add.graphics().setDepth(3.1);
    const L = 20;
    const R = 220;
    const T = 112;
    const B = GROUND_TOP;
    const cx = 120;

    // Soft grounding shadow under the whole pod.
    for (let i = 0; i < 4; i++) {
      g.fillStyle(0x02040a, 0.28);
      g.fillRect(L - 10 - i * 5, T + 10 - i * 3, R - L + 20 + i * 10, WORLD_H - T + 12);
    }
    // Outer casing.
    g.fillStyle(0x0b1228, 1);
    g.fillRect(L, T, R - L, WORLD_H - T);
    g.fillStyle(0x121d3c, 1);
    g.fillRect(L, T, R - L, 58);
    // Interior cavity.
    g.fillStyle(0x040914, 1);
    g.fillRect(42, 170, 156, B - 170);
    // Padded inner wall panels.
    for (let i = 0; i < 6; i++) {
      g.fillStyle(i % 2 ? 0x0a1730 : 0x0d1e3f, 0.75);
      g.fillRect(46, 176 + i * 74, 12, 66);
      g.fillRect(182, 176 + i * 74, 12, 66);
    }
    // Interior guide rails (static groove).
    g.fillStyle(0x152848, 1);
    g.fillRect(56, 170, 6, B - 192);
    g.fillRect(178, 170, 6, B - 192);
    g.fillStyle(0x02050c, 0.65);
    g.fillRect(58, 170, 2, B - 192);
    g.fillRect(180, 170, 2, B - 192);
    g.fillStyle(0x2ee6ff, 0.42);
    g.fillRect(48, 170, 2, B - 190);
    g.fillRect(190, 170, 2, B - 190);

    // Beveled landing floor with tread plate and hazard lip.
    g.fillStyle(0x1b2748, 1);
    g.fillRect(26, B - 18, 188, 24);
    g.fillStyle(0x3a5088, 1);
    g.fillRect(26, B - 18, 188, 4);
    g.fillStyle(0x040811, 0.75);
    g.fillRect(30, B + 2, 180, 5);
    for (let x = 40; x < 200; x += 24) {
      g.fillStyle(0xffc24d, 0.55);
      g.fillRect(x, B - 10, 10, 4);
    }

    // Top housing: vents, hydraulic pistons and hazard stripes.
    g.fillStyle(0x1a2748, 1);
    g.fillRect(30, 118, 180, 12);
    g.fillStyle(0x45619e, 1);
    g.fillRect(30, 118, 180, 2);
    for (let x = 38; x < 204; x += 26) {
      g.fillStyle(0x050912, 0.85);
      g.fillRect(x, 136, 16, 7);
      g.fillStyle(0xffc24d, 0.5);
      g.fillRect(x, 146, 16, 2);
    }
    g.fillStyle(0x2b3d68, 1);
    g.fillRect(68, 92, 14, 28);
    g.fillRect(158, 92, 14, 28);
    g.fillStyle(0x7c97d2, 1);
    g.fillRect(68, 92, 14, 4);
    g.fillRect(158, 92, 14, 4);
    g.fillStyle(0x0a1024, 1);
    g.fillRect(64, 88, 22, 6);
    g.fillRect(154, 88, 22, 6);

    // Thick side struts: lit left edge + bolts.
    g.fillStyle(0x22335c, 1);
    g.fillRect(26, 118, 12, WORLD_H - 118);
    g.fillRect(202, 118, 12, WORLD_H - 118);
    g.fillStyle(0x5473b4, 0.9);
    g.fillRect(26, 118, 3, WORLD_H - 118);
    g.fillStyle(0x405a92, 0.7);
    g.fillRect(211, 118, 3, WORLD_H - 118);
    g.fillStyle(0xc4d8ff, 0.65);
    for (let y = 190; y < B - 30; y += 56) {
      g.fillRect(29.4, y - 2.6, 5.2, 5.2);
      g.fillRect(205.4, y - 2.6, 5.2, 5.2);
    }

    // Outer & interior outlines (dark keyline + steel rim).
    g.lineStyle(2, 0x5c7cba, 0.85);
    g.strokeRect(L, T, R - L, WORLD_H - T);
    g.lineStyle(1, 0x061020, 0.9);
    g.strokeRect(42, 170, 156, B - 170);
    g.lineStyle(2, 0x3a5088, 0.9);
    g.strokeRect(42, 170, 156, 170);

    // Interior glow + overhead work lamp.
    this.podGlow = this.add
      .image(cx, 430, 'rim-glow')
      .setDepth(3.4)
      .setBlendMode(Phaser.BlendModes.ADD)
      .setTint(0x54d8ff)
      .setScale(3.4, 6.6)
      .setAlpha(0.4);
    const lamp = this.add
      .rectangle(cx, 174, 124, 5, 0x9ff2ff, 0.6)
      .setDepth(3.5)
      .setBlendMode(Phaser.BlendModes.ADD);
    lamp.setName('pod-lamp');

    // Animated rail ticks and interior light shaft.
    this.podRailG = this.add.graphics().setDepth(3.6);

    // Twin sliding blast doors.
    this.door = this.add
      .rectangle(cx - 36, 430, 72, 384, 0x54d8ff, 0.26)
      .setDepth(6)
      .setStrokeStyle(2, 0xbff2ff, 0.75);
    this.doorR = this.add
      .rectangle(cx + 36, 430, 72, 384, 0x54d8ff, 0.26)
      .setDepth(6)
      .setStrokeStyle(2, 0xbff2ff, 0.75);

    this.doorLightRed = this.add
      .rectangle(cx, 150, 34, 8, 0xff4d6d, 1)
      .setDepth(7);
    this.doorLightGreen = this.add
      .rectangle(cx, 150, 34, 8, 0x3bffa0, 0)
      .setDepth(7);

    // Exit sparks thrown from the landing lip when the pod opens.
    this.podSparks = this.add.particles(0, 0, 'dot', {
      speed: { min: 90, max: 300 },
      angle: { min: 200, max: 340 },
      lifespan: { min: 240, max: 520 },
      scale: { start: 0.5, end: 0 },
      alpha: { start: 1, end: 0 },
      tint: [0x9ff2ff, 0xffe14d, 0xffffff],
      blendMode: Phaser.BlendModes.ADD,
      emitting: false,
    });
    this.podSparks.setDepth(7.2);
  }

  /** Animates the drop-pod rails, light shaft and floor gauges. */
  private updatePod(dt: number): void {
    const g = this.podRailG;
    if (!g) return;
    this.podRailT += dt * (this.podOpen ? 2.6 : 0.85);
    g.clear();
    const y0 = 176;
    const span = GROUND_TOP - 200;
    for (const rx of [59, 181]) {
      for (let i = 0; i < 7; i++) {
        const y = y0 + ((i * 64 + this.podRailT * 62) % span);
        g.fillStyle(0x7fe9ff, 0.55);
        g.fillRect(rx - 2, y, 4, 16);
        g.fillStyle(0xffffff, 0.55);
        g.fillRect(rx - 1, y + 3, 2, 6);
      }
    }
    const pulse = 0.5 + 0.5 * Math.sin(this.podRailT * 3.4);
    g.fillStyle(0x54d8ff, 0.08 + pulse * 0.12);
    g.fillRect(66, 176, 108, GROUND_TOP - 196);
    g.fillStyle(0x9ff2ff, 0.5 + pulse * 0.4);
    for (let i = 0; i < 5; i++) {
      g.fillRect(60 + i * 30, GROUND_TOP - 13, 12, 3);
    }
    // Understated accent lights along the inside frame.
    g.fillStyle(0x2ee6ff, 0.35 + pulse * 0.35);
    g.fillRect(45, 180, 2, GROUND_TOP - 214);
    g.fillRect(193, 180, 2, GROUND_TOP - 214);
  }

  /** Opens the drop-pod in under a second and unlocks control immediately. */
  private openPod(): void {
    if (!this.podOpen) {
      this.podOpen = true;
      if (this.door) {
        this.tweens.killTweensOf(this.door);
        this.tweens.add({
          targets: this.door,
          x: this.door.x - 62,
          alpha: 0,
          duration: 190,
          ease: 'Cubic.easeOut',
          onComplete: () => this.door.setVisible(false),
        });
      }
      if (this.doorR) {
        this.tweens.killTweensOf(this.doorR);
        this.tweens.add({
          targets: this.doorR,
          x: this.doorR.x + 62,
          alpha: 0,
          duration: 190,
          ease: 'Cubic.easeOut',
          onComplete: () => this.doorR.setVisible(false),
        });
      }
      if (this.doorLightRed) {
        this.tweens.killTweensOf(this.doorLightRed);
        this.tweens.add({ targets: this.doorLightRed, alpha: 0, duration: 140 });
      }
      if (this.doorLightGreen) {
        this.tweens.killTweensOf(this.doorLightGreen);
        this.tweens.add({
          targets: this.doorLightGreen,
          alpha: 1,
          duration: 160,
          delay: 70,
        });
      }
      if (this.podGlow) {
        this.tweens.killTweensOf(this.podGlow);
        this.tweens.add({
          targets: this.podGlow,
          alpha: 0.92,
          duration: 170,
          yoyo: true,
          ease: 'Sine.easeOut',
        });
      }
      this.podSparks?.explode(26, 148, GROUND_TOP - 8);
      this.time.delayedCall(130, () => this.podSparks?.explode(14, 186, GROUND_TOP - 22));
      this.time.delayedCall(260, () => this.podSparks?.explode(10, 228, GROUND_TOP - 14));
      this.cameras.main.shake(90, 0.0022);
    }
    // Entry is automatic and brief (~0.6 s walk-out), but the hero is under
    // player control from the very first frame of gameplay.
    this.player.autoWalk = true;
    this.player.hasControl = true;
  }

  /** Restores the closed, pre-launch pod (used before a run starts). */
  private resetPodState(): void {
    const cx = 120;
    if (this.door) {
      this.tweens.killTweensOf(this.door);
      this.door.setVisible(true).setAlpha(1).setPosition(cx - 36, 430);
    }
    if (this.doorR) {
      this.tweens.killTweensOf(this.doorR);
      this.doorR.setVisible(true).setAlpha(1).setPosition(cx + 36, 430);
    }
    if (this.doorLightRed) {
      this.tweens.killTweensOf(this.doorLightRed);
      this.doorLightRed.setAlpha(1);
    }
    if (this.doorLightGreen) {
      this.tweens.killTweensOf(this.doorLightGreen);
      this.doorLightGreen.setAlpha(0);
    }
    if (this.podGlow) {
      this.tweens.killTweensOf(this.podGlow);
      this.podGlow.setAlpha(0.4);
    }
    this.podOpen = false;
  }

  private buildPlayer(): void {
    this.player = new Player(this, 112, 600);
    this.player.autoWalk = false;
    this.player.hasControl = false;
  }

  private buildAnims(): void {
    if (this.anims.exists('sf-run')) return;
    this.anims.create({
      key: 'sf-run',
      frames: [{ key: 'sf-run1' }, { key: 'sf-run2' }],
      frameRate: 12,
      repeat: -1,
    });
  }

  private buildInput(): void {
    const kb = this.input.keyboard;
    if (kb) {
      this.cursors = kb.createCursorKeys();
      this.kA = kb.addKey(Phaser.Input.Keyboard.KeyCodes.A);
      this.kD = kb.addKey(Phaser.Input.Keyboard.KeyCodes.D);
      this.kW = kb.addKey(Phaser.Input.Keyboard.KeyCodes.W);
      this.kSpace = kb.addKey(Phaser.Input.Keyboard.KeyCodes.SPACE);
      this.kL = kb.addKey(Phaser.Input.Keyboard.KeyCodes.L);
      this.kJ = kb.addKey(Phaser.Input.Keyboard.KeyCodes.J);
      this.kShift = kb.addKey(Phaser.Input.Keyboard.KeyCodes.SHIFT);
      this.kM = kb.addKey(Phaser.Input.Keyboard.KeyCodes.M);
      this.kK = kb.addKey(Phaser.Input.Keyboard.KeyCodes.K);
      this.kP = kb.addKey(Phaser.Input.Keyboard.KeyCodes.P);
      this.kEsc = kb.addKey(Phaser.Input.Keyboard.KeyCodes.ESC);
      if (qaMode) {
        this.kQ1 = kb.addKey(Phaser.Input.Keyboard.KeyCodes.ONE);
        this.kQ2 = kb.addKey(Phaser.Input.Keyboard.KeyCodes.TWO);
        this.kQ3 = kb.addKey(Phaser.Input.Keyboard.KeyCodes.THREE);
      }
    }

    this.input.on('pointerdown', (pointer: Phaser.Input.Pointer) => {
      if (pointer.leftButtonDown() || pointer.wasTouch) {
        this.pendingAttack = true;
      }
    });
    this.input.once('pointerdown', () => sound.unlock());
    this.input.mouse?.disableContextMenu();
  }

  private buildParticles(): void {
    const mk = (
      tint: number,
      speedMin: number,
      speedMax: number,
      scale = 0.5,
    ) =>
      this.add.particles(0, 0, 'dot', {
        speed: { min: speedMin, max: speedMax },
        lifespan: 320,
        scale: { start: scale, end: 0 },
        alpha: { start: 0.9, end: 0 },
        tint,
        emitting: false,
      });

    this.dust = mk(0x9fdcff, 30, 110, 0.55);
    this.dust.setDepth(4);
    this.sparksHit = mk(0x9fe8ff, 120, 300);
    this.sparksHit.setDepth(7);
    this.sparksBlock = mk(0x6a9fff, 100, 240);
    this.sparksBlock.setDepth(7);
    this.sparksHurt = mk(0xffa060, 140, 320);
    this.sparksHurt.setDepth(7);
    this.sparksCoin = mk(0xffd34d, 60, 180, 0.4);
    this.sparksCoin.setDepth(7);

    this.lockMarker = this.add
      .image(0, 0, 'lock')
      .setDepth(8)
      .setVisible(false);
  }

  private buildWaves(): void {
    this.waves = new WaveManager(this);
    this.waves.difficulty = this.save?.difficulty ?? 'standard';
    this.waves.buildLevel(1);
    this.waves.onBanner = (text, sub) => this.showBanner(text, sub);
    this.waves.onLevelComplete = () => {
      this.pendingLevelUp = true;
    };
    this.waves.onEnemyKilled = (e) => this.onEnemyKilled(e);
    this.enemyHpG = this.add.graphics().setDepth(8.5);
    this.waveGateG = this.add.graphics().setDepth(5.5);
    this.gateHintEl = document.getElementById('wave-gate-hint');

    this.enemyCtx = {
      player: this.player,
      spawnOrb: (x, y, vx, vy, tint, dmg) => this.spawnOrb(x, y, vx, vy, tint, dmg),
      segX0: 0,
      segX1: ARENA_W,
      spawnMinion: (kind, x) => this.spawnMinion(kind, x),
      groundYAt: (x) => this.groundTopAt(x),
      hasGroundAt: (x) => this.hasGroundAt(x),
      onBossPhase: (e, phase) => this.onBossPhase(e, phase),
      onBossShockwave: (e, phase, dmg) => this.onBossShockwave(e, phase, dmg),
      onBossTelegraph: () => this.onBossShockwaveTelegraph(true),
      onBossTelegraphEnd: () => this.onBossShockwaveTelegraph(false),
      onChannelStart: (_e, x, y) => this.onSummonerChannel('start', x, y),
      onChannelInterrupted: (_e, x, y) => this.onSummonerChannel('interrupted', x, y),
      onSummonComplete: (_e, x, y) => this.onSummonerChannel('complete', x, y),
      onStrikerDash: (e, endX) => this.onStrikerDash(e, endX),
      onEnemyWeaponFx: (e, event, weaponId, dir) =>
        this.onEnemyWeaponFx(e, event, weaponId, dir),
      spawnEnemyShot: (kind, x, y, dir, owner, weaponId) =>
        this.spawnEnemyShot(kind, x, y, dir, owner, weaponId),
    };
  }

  /* ---------------- Enemy archetype & mini-boss hooks ---------------- */

  /** Arcane Summoner finishes its channel: two constructs rise at the sigil. */
  private spawnMinion(kind: EnemyKind, x: number): Enemy | null {
    if (!this.waves || this.gameOver) return null;
    const e = this.waves.spawnEnemy(kind, x);
    // WaveManager nudges spawns off pits and terraces; ring the real spawn spot.
    const sx = e ? e.x : this.safeGroundX(x, 34);
    const gy = this.groundTopAt(sx);
    const ring = this.add
      .ellipse(sx, gy - 8, 30, 12, 0xff8cff, 0.35)
      .setStrokeStyle(3, 0xffd0ff, 0.9)
      .setDepth(6)
      .setBlendMode(Phaser.BlendModes.ADD);
    this.fxGroup?.add(ring);
    this.tweens.add({
      targets: ring,
      scaleX: 3,
      scaleY: 2.2,
      alpha: 0,
      duration: 260,
      ease: 'Cubic.easeOut',
      onComplete: () => ring.destroy(),
    });
    this.sparksHit.explode(8, sx, gy - 30);
    return e;
  }

  /** Mini-boss crosses a 66% / 33% HP threshold: hit-stop + camera punch. */
  private onBossPhase(e: Enemy, phase: number): void {
    const cam = this.cameras.main;
    this.freeze(phase >= 3 ? 220 : 160);
    // Additive zoom kick on top of the dynamic boss-arena zoom-out; it decays
    // smoothly instead of fighting the camera framing each frame.
    this.zoomKick = Math.max(this.zoomKick, phase >= 3 ? 0.095 : 0.065);
    cam.flash(180, 255, 190, phase >= 3 ? 90 : 150, false);
    cam.shake(phase >= 3 ? 280 : 200, phase >= 3 ? 0.009 : 0.006);
    sound.bossPhase();
    this.showBanner(
      `PHASE ${phase}`,
      phase >= 3 ? 'MINI-BOSS ENRAGED · ARENA SHOCKWAVES' : 'ARENA SHOCKWAVE UNLOCKED',
    );
    // Boss weapon phase: from phase 2 the mini-boss arms itself with a relic.
    if (phase >= 2 && !e.weaponId && e.canWieldWeapon()) {
      const wid = randomWeaponId(this.player.weaponId);
      e.giveWeapon(wid);
      const wd = WEAPON_BY_ID[wid];
      fxRing(this, this.fxGroup, e.x, e.y - 30, 16, 112, wd.color, 5, 380, 0.9);
      fxFlash(this, this.fxGroup, e.x, e.y - 30, wd.color, 0.4, 1.8, 300, 0.8);
      this.floatingText(e.x, e.y - 112, `${wd.name.toUpperCase()} PHASE`, wd.css);
    }
    const ring = this.add
      .circle(e.x, e.y - 34, 30)
      .setStrokeStyle(6, phase >= 3 ? 0xff5c8a : 0xffd34d, 0.95)
      .setDepth(7)
      .setBlendMode(Phaser.BlendModes.ADD);
    this.fxGroup?.add(ring);
    this.tweens.add({
      targets: ring,
      scale: 4.2,
      alpha: 0,
      duration: 360,
      ease: 'Cubic.easeOut',
      onComplete: () => ring.destroy(),
    });
    this.updateBossBar();
  }

  /** Arena-wide wind-up marker for the mini-boss ground shockwave. */
  private onBossShockwaveTelegraph(active: boolean): void {
    if (this.bossWarn) {
      this.tweens.killTweensOf(this.bossWarn);
      this.bossWarn.destroy();
      this.bossWarn = null;
    }
    if (!active) return;
    const arena = this.plan?.bossArena;
    const x0 = arena ? arena.x0 : this.enemyCtx.segX0;
    const x1 = arena ? arena.x1 : this.enemyCtx.segX1;
    const w = Math.max(80, x1 - x0);
    const warn = this.add
      .rectangle((x0 + x1) / 2, GROUND_TOP - 12, w, 22, 0xff4d4d, 0.16)
      .setStrokeStyle(3, 0xffb347, 0.9)
      .setDepth(3.5);
    this.bossWarn = warn;
    this.fxGroup?.add(warn);
    this.tweens.add({
      targets: warn,
      alpha: { from: 0.45, to: 1 },
      duration: 170,
      yoyo: true,
      repeat: -1,
    });
    if (this.player.y >= GROUND_TOP - 75) {
      this.floatingText(this.player.x, this.player.y - 108, 'JUMP THE SHOCKWAVE!', '#ffb347');
    }
  }

  /** Mini-boss ground shockwave: visible arena-wide band, damages grounded heroes only. */
  private onBossShockwave(e: Enemy, phase: number, dmg: number): void {
    const arena = this.plan?.bossArena;
    const x0 = arena ? arena.x0 : this.enemyCtx.segX0;
    const x1 = arena ? arena.x1 : this.enemyCtx.segX1;
    const cx = (x0 + x1) / 2;
    const w = Math.max(80, x1 - x0);

    for (let i = 0; i < 2; i++) {
      const wave = this.add
        .rectangle(e.x, GROUND_TOP - 8 - i * 5, 46, 16, i === 0 ? 0xffd34d : 0xfff2b0, 0.45)
        .setStrokeStyle(2, 0xffb347, 0.9)
        .setDepth(6)
        .setBlendMode(Phaser.BlendModes.ADD);
      this.fxGroup?.add(wave);
      this.tweens.add({
        targets: wave,
        x: cx,
        scaleX: w / 46,
        alpha: 0,
        duration: 280 + i * 90,
        ease: 'Cubic.easeOut',
        onComplete: () => wave.destroy(),
      });
    }
    const pulse = this.add
      .rectangle(cx, GROUND_TOP - 8, w, 26, 0xffd34d, 0.34)
      .setDepth(5.5)
      .setBlendMode(Phaser.BlendModes.ADD);
    this.fxGroup?.add(pulse);
    this.tweens.add({
      targets: pulse,
      alpha: 0,
      duration: 340,
      ease: 'Cubic.easeOut',
      onComplete: () => pulse.destroy(),
    });

    const p = this.player;
    // Platforms in the arena sit at y≈465–520, standing on the floor is y≈600.
    if (p.y >= GROUND_TOP - 75 && !p.isInvulnerable()) {
      const blockedByShield = p.shieldT > 0;
      p.hurt(dmg, e.x);
      if (blockedByShield) {
        this.floatingText(p.x, p.y - 96, 'AEGIS BLOCK', '#3dff9e');
      } else if (p.hp > 0) {
        this.sparksHurt.explode(16, p.x, p.y - 20);
        this.floatingText(p.x, p.y - 96, 'SHOCKWAVE', '#ffb347');
      }
    } else if (p.y < GROUND_TOP - 75) {
      this.floatingText(p.x, p.y - 100, 'DODGED!', '#9feaff');
    }
    this.freeze(110);
    this.cameras.main.shake(300, phase >= 3 ? 0.012 : 0.008);
    sound.shock();
  }

  /** Summoner channel feedback: start warning, interrupt reward, spawn burst. */
  private onSummonerChannel(
    stage: 'start' | 'interrupted' | 'complete',
    x: number,
    y: number,
  ): void {
    const gy = y - 6;
    const color = stage === 'interrupted' ? 0x7dffb0 : 0xff8cff;
    const ring = this.add
      .ellipse(x, gy, 54, 16)
      .setStrokeStyle(3, color, 0.9)
      .setDepth(6)
      .setBlendMode(Phaser.BlendModes.ADD);
    this.fxGroup?.add(ring);
    this.tweens.add({
      targets: ring,
      scaleX: stage === 'start' ? 2.4 : 1.7,
      scaleY: stage === 'start' ? 2.4 : 1.7,
      alpha: 0,
      duration: 360,
      ease: 'Cubic.easeOut',
      onComplete: () => ring.destroy(),
    });
    if (stage === 'start') {
      this.floatingText(x, y - 150, 'SUMMONING — INTERRUPT!', '#ff8cff');
    } else if (stage === 'interrupted') {
      this.floatingText(x, y - 126, 'CHANNEL BROKEN', '#7dffb0');
      this.sparksHit.explode(14, x, gy - 16);
    } else {
      this.floatingText(x, y - 132, 'CONSTRUCTS!', '#ff8cff');
      this.sparksHit.explode(12, x, gy - 16);
    }
  }

  /** Dash Striker commits to its telegraphed lane slash. */
  private onStrikerDash(e: Enemy, endX: number): void {
    const len = Math.abs(endX - e.x);
    if (len < 4) return;
    const dir = Math.sign(endX - e.x) || 1;
    const mx = (e.x + endX) / 2;
    const my = e.y - 22;
    const glow = this.add
      .rectangle(mx, my, len, 20, 0x7df9ff, 0.3)
      .setDepth(4.4)
      .setBlendMode(Phaser.BlendModes.ADD);
    const core = this.add
      .rectangle(mx, my, len, 5, 0xeaffff, 0.85)
      .setDepth(4.5)
      .setBlendMode(Phaser.BlendModes.ADD);
    this.fxGroup?.add(glow);
    this.fxGroup?.add(core);
    this.tweens.add({
      targets: glow,
      scaleY: 0.3,
      alpha: 0,
      duration: 240,
      ease: 'Cubic.easeOut',
      onComplete: () => glow.destroy(),
    });
    this.tweens.add({
      targets: core,
      scaleX: 0.55,
      x: mx - dir * len * 0.2,
      alpha: 0,
      duration: 200,
      ease: 'Cubic.easeOut',
      onComplete: () => core.destroy(),
    });
    this.sparksHit.explode(8, e.x, my);
  }

  /**
   * Mobile framing multiplier. Phones run the 1280x720 stage inside a much
   * smaller FIT canvas, which makes the hero read tiny; touch mode pulls the
   * camera in so the stick hero and nearby terrain stay legible. Desktop KBM
   * keeps the original 1.0 framing.
   */
  private baseCameraZoom(): number {
    if (!document.documentElement.classList.contains('touch-on')) return 1;
    const minDim = Math.min(window.innerWidth || 1280, window.innerHeight || 720);
    if (minDim <= 480) return 1.4;
    if (minDim <= 820) return 1.2;
    return 1.06;
  }

  private setupCamera(): void {
    const cam = this.cameras.main;
    cam.setBounds(0, 0, ARENA_W, WORLD_H);
    cam.startFollow(this.player, false, 0.12, 0.12);
    cam.setDeadzone(210, 100);
    cam.setFollowOffset(0, 32);
    const base = this.baseCameraZoom();
    cam.setZoom(base);
    this.zoomTarget = base;
    this.fitBackdropToZoom(base);
  }

  /**
   * Dynamic combat framing:
   *  - 1.20× tight zoom while brawling with nearby enemies,
   *  - smooth zoom-out (~0.90×) inside a mini-boss arena while the boss lives,
   *  - 1.0× neutral framing otherwise, with an additive decay kick for boss phases.
   */
  private updateCameraZoom(dtSec: number): void {
    const cam = this.cameras.main;
    this.zoomKick *= Math.exp(-dtSec * 5.2);
    if (this.zoomKick < 0.001) this.zoomKick = 0;
    if (this.zoomLockT > 0) {
      this.zoomLockT = Math.max(0, this.zoomLockT - dtSec);
      return;
    }
    const p = this.player;
    const base = this.baseCameraZoom();
    let brawl = false;
    let bossAlive = false;
    for (const e of this.waves.enemies) {
      if (e.dead) continue;
      if (e.kind === 'boss') {
        bossAlive = true;
        continue;
      }
      if (Math.abs(e.x - p.x) <= 520 && Math.abs(e.y - p.y) <= 260) brawl = true;
    }
    const arena = this.plan?.bossArena ?? null;
    const inArena =
      !!arena && p.x >= arena.x0 - 90 && p.x <= arena.x1 + 90;
    let target = base;
    if (inArena && bossAlive) target = 0.9 * base;
    else if (inArena) target = 0.94 * base;
    else if (brawl) target = 1.2 * base;
    this.zoomTarget = target;
    const finalTarget = Phaser.Math.Clamp(
      this.zoomTarget + this.zoomKick * base,
      0.84 * base,
      1.3 * base,
    );
    const rate = finalTarget > cam.zoom ? 6 : 3.4;
    const k = 1 - Math.exp(-dtSec * rate);
    const nz = Phaser.Math.Linear(cam.zoom, finalTarget, k);
    cam.setZoom(Math.abs(nz - finalTarget) < 0.0015 ? finalTarget : nz);
    this.fitBackdropToZoom(cam.zoom);
  }

  /**
   * Level cleared: pay out the clear reward, run the midgame ad hook, then open
   * the Powers & Upgrades drawer so the player can spend coins before continuing.
   */
  private completeLevel(): void {
    if (this.betweenLevels || this.gameOver) return;
    const cleared = this.waves.level;
    this.betweenLevels = true;
    this.paused = true;
    this.pendingAttack = false;
    this.specPrev = false;
    this.specHoldT = 0;
    this.resetInputState();
    this.syncPhysicsPause();
    this.clearTransient();
    this.resetBossBar();
    this.syncDifficultyUI();
    this.trial = null;
    this.player.powerId = this.save.equipped;
    this.trialBarEl?.classList.add('hidden');
    this.cds.tap = 0;
    this.cds.hold = 0;

    this.levelReward = levelClearReward(cleared, this.save.difficulty);
    this.rewardClaimed = false;
    this.shopNotice = '';
    this.grantCoins(this.levelReward);
    this.addScore(50 + cleared * 10);
    if (cleared + 1 > this.save.highestLevel) {
      this.save.highestLevel = cleared + 1;
    }
    this.persistSave();
    this.saveDirty = false;
    this.saveFlushT = 0;
    sound.buy();
    this.recordBests(cleared);
    this.pickRunModifiers();
    this.updatePowerHud();
    this.updateHpHud();

    const seq = ++this.adSeq;
    this.pendingAd = true;
    triggerMidgameAd(() => {
      if (seq !== this.adSeq) return;
      this.pendingAd = false;
      if (
        !this.ready ||
        !this.started ||
        this.gameOver ||
        !this.betweenLevels
      ) {
        return;
      }
      this.openPowers();
    });
  }

  private continueToNextLevel(): void {
    if (!this.betweenLevels || this.pendingAd) return;
    this.adSeq++;
    this.betweenLevels = false;
    this.levelReward = 0;
    this.rewardClaimed = false;
    this.shopNotice = '';
    this.powersPanel?.classList.add('hidden');
    this.setLevelClearVisible(false);
    const next = this.waves.level + 1;
    this.resetForLevel(next);
    this.showBanner(`LEVEL ${next}`, `${this.plan.theme.name.toUpperCase()} · ${this.plan.theme.tagline}`);
  }

  private clearTransient(): void {
    for (const b of this.projectiles) b.fizzle();
    this.projectiles = [];
    for (const o of this.orbs) o.fizzle();
    this.orbs = [];
    for (const c of this.coins) {
      c.collider?.destroy();
      c.collider = undefined;
      c.destroy();
    }
    this.coins = [];
    for (const h of this.healPickups) {
      h.collider?.destroy();
      h.collider = undefined;
      h.destroy();
    }
    this.healPickups = [];
    for (const t of this.trialOrbs) t.destroy();
    this.trialOrbs = [];
    this.beam = null;
    this.beamImg?.destroy();
    this.beamImg = null;
    this.pendingSlam = null;
    this.slamTelegraph?.destroy();
    this.slamTelegraph = null;
    if (this.bubble) {
      this.bubble.destroy();
      this.bubble = null;
    }
    if (this.bubbleGlow) {
      this.bubbleGlow.destroy();
      this.bubbleGlow = null;
    }
    if (this.shieldG) {
      this.shieldG.destroy();
      this.shieldG = null;
    }
    if (this.bossWarn) {
      this.tweens.killTweensOf(this.bossWarn);
      this.bossWarn.destroy();
      this.bossWarn = null;
    }
    this.lockMarker?.setVisible(false);
    for (const fx of this.enemyFx.values()) {
      fx.shadow.destroy();
      fx.glow.destroy();
    }
    this.enemyFx.clear();
    this.enemyHpG?.clear();
    this.waveGateG?.clear();
    this.gatePinned = false;
    this.gateHintEl?.classList.add('hidden');
    this.clearEnemyShots();
    this.clearWeaponPickups();
    this.chaosStrikes = [];
    this.chaosBeams = [];
    this.evRun = null;
    this.fistWindup = null;
    this.resetCameraFx();
  }

  /** Restores camera zoom/shake state after a mini-boss phase punch or reset. */
  private resetCameraFx(): void {
    const base = this.baseCameraZoom();
    this.zoomKick = 0;
    this.zoomTarget = base;
    this.zoomLockT = 0;
    if (!this.cameras?.main) return;
    this.tweens.killTweensOf(this.cameras.main);
    this.cameras.main.setZoom(base);
    this.fitBackdropToZoom(base);
  }

  private resetForLevel(level: number): void {
    this.clearTransient();
    // Tear down every level-scoped tween, timer and transient FX before rebuild.
    this.tweens.killAll();
    this.time.removeAllEvents();
    this.fxGroup?.clear(true, true);
    this.clearLevelObjects();
    this.flushSave();
    this.adSeq++;
    this.betweenLevels = false;
    this.levelReward = 0;
    this.rewardClaimed = false;
    this.pendingAd = false;
    this.shopNotice = '';
    this.levelScore = 0;
    this.updateScoreHud();
    this.trial = null;
    this.trialOrbTimer = 12;
    this.lastTrialPct = -1;
    this.trialBarEl?.classList.add('hidden');
    this.pendingLevelUp = false;
    this.cds.tap = 0;
    this.cds.hold = 0;
    this.pendingAttack = false;
    this.hitStopMs = 0;
    this.gameOver = false;
    this.paused = false;
    this.powersPanel?.classList.add('hidden');
    this.setLevelClearVisible(false);
    this.gameOverEl?.classList.add('hidden');
    if (level > this.save.highestLevel) {
      this.save.highestLevel = level;
    }
    this.persistSave();
    this.saveDirty = false;
    this.saveFlushT = 0;
    this.player.powerId = this.save.equipped;
    this.applyUpgrades();
    this.player.reset(START_X, START_Y);
    this.lastDashSerial = this.player.dashId;
    this.coinCarry = 0;
    this.beamRecoil = 0;
    this.waves.difficulty = this.save.difficulty;
    this.waves.buildLevel(level);
    this.buildLevel(level);
    this.cameras.main.centerOn(START_X, START_Y);
    this.resetCameraFx();
    this.resetInputState();
    this.lastHudName = '';
    this.lastHudHint = '';
    this.lastHpPct = -1;
    this.lastHpText = '';
    this.resetBossBar();
    this.lastAuraColor = -1;
    this.lastSlashSwing = -1;
    this.prevVy = 0;
    this.wasGrounded = true;
    this.syncPhysicsPause();
    this.syncDifficultyUI();
    this.syncPowerOverlay();
    this.updatePowerHud();
    this.updateHpHud();
    this.updateBossBar();
    this.initLevelRuntime(level, false);
    // Every level (re)opens with the drop-pod, vanguard wave and prompt.
    this.openPod();
    this.spawnVanguardWave(level, true);
    this.showPrompt();
  }

  private triggerGameOver(): void {
    if (this.gameOver) return;
    this.gameOver = true;
    this.adSeq++;
    this.betweenLevels = false;
    this.pendingAd = false;
    this.pendingLevelUp = false;
    this.shopNotice = '';
    this.trial = null;
    this.hitStopMs = 0;
    this.powersPanel?.classList.add('hidden');
    this.setLevelClearVisible(false);
    this.promptEl?.classList.add('hidden');
    this.trialBarEl?.classList.add('hidden');
    this.clearTransient();
    this.cds.tap = 0;
    this.cds.hold = 0;
    this.lastHudName = '';
    this.lastHudHint = '';
    this.flushSave();
    // Run-scoped modifiers end with the run; keep only persistent bests.
    this.save.runMods = [];
    this.runMods = [];
    this.persistSave();
    this.recordBests(0);
    this.resetInputState();
    this.syncPhysicsPause();
    this.syncDifficultyUI();
    this.updatePowerHud();
    this.updateHpHud();
    this.resetBossBar();
    this.gameOverEl?.classList.remove('hidden');
  }

  /** RETRY LEVEL: restart the current level with the same coins and upgrades. */
  private retryMatch(): void {
    this.gameOverEl?.classList.add('hidden');
    const lvl = Math.max(1, this.waves.level);
    this.resetForLevel(lvl);
    this.syncPhysicsPause();
    this.showBanner(`LEVEL ${lvl}`, `${this.plan.theme.name.toUpperCase()} · ${this.plan.theme.tagline}`);
  }

  /** RESTART RUN: back to Level 1 of the current difficulty. */
  private restartRun(): void {
    this.gameOverEl?.classList.add('hidden');
    this.resetForLevel(1);
    this.syncPhysicsPause();
    this.showBanner('LEVEL 1', `${this.plan.theme.name.toUpperCase()} · ${this.plan.theme.tagline}`);
  }

  private showBanner(text: string, sub?: string): void {
    const cam = this.cameras.main;
    const accent = this.plan ? cssColor(this.plan.theme.accent) : '#0af';
    const subColor = this.plan ? cssColor(this.plan.theme.accent2) : '#9feaff';
    const t = this.add
      .text(cam.width / 2, 170, text, {
        fontFamily: 'system-ui, sans-serif',
        fontSize: '44px',
        fontStyle: 'bold',
        color: '#ffffff',
        stroke: accent,
        strokeThickness: 6,
      })
      .setOrigin(0.5)
      .setScrollFactor(0)
      .setDepth(60)
      .setAlpha(0);
    let subText: Phaser.GameObjects.Text | null = null;
    if (sub) {
      subText = this.add
        .text(cam.width / 2, 215, sub, {
          fontFamily: 'system-ui, sans-serif',
          fontSize: '18px',
          color: subColor,
          stroke: '#04060f',
          strokeThickness: 3,
        })
        .setOrigin(0.5)
        .setScrollFactor(0)
        .setDepth(60)
        .setAlpha(0);
    }
    this.fxGroup?.add(t);
    if (subText) this.fxGroup?.add(subText);
    this.tweens.add({
      targets: subText ? [t, subText] : t,
      alpha: 1,
      y: '-=20',
      duration: 250,
      ease: 'Cubic.easeOut',
      onComplete: () => {
        this.time.delayedCall(1400, () => {
          this.tweens.add({
            targets: subText ? [t, subText] : t,
            alpha: 0,
            duration: 400,
            onComplete: () => {
              t.destroy();
              subText?.destroy();
            },
          });
        });
      },
    });
  }

  private freeze(ms: number): void {
    this.hitStopMs = Math.max(this.hitStopMs, ms);
    this.syncPhysicsPause();
  }

  /** Twist multipliers applied to melee damage that already includes upgrades. */
  private twistedMelee(dmg: number): number {
    const mul = (this.director?.meleeMult ?? 1) * (this.director?.dealtMult ?? 1);
    return Math.max(1, Math.round(dmg * mul));
  }

  private resolveMelee(): void {
    const p = this.player;
    const sw = p.currentSwing;
    const wpn = p.weaponDef;
    // Chakram throw is a projectile; it never lands a melee hitbox.
    if (wpn && sw?.strike === 'throw') return;
    const slam = sw?.strike === 'slam';
    const reach = (sw?.range ?? 85) + (slam ? 0 : 0);
    const dir = p.attackDir;
    const hitDmg = this.twistedMelee(p.attackDamage);
    const inFrontOrRadial = (dx: number): boolean =>
      slam || dx === 0 || Math.sign(dx) === dir || Math.abs(dx) < 26;

    if (wpn && sw?.ring && this.maulRingSwing !== p.swingId) {
      this.maulRingSwing = p.swingId;
      this.spawnWeaponRing(p.x, sw.ringRadius ?? 110, this.meleeDamage(sw.ring), dir);
    }

    for (const e of [...this.waves.enemies]) {
      if (e.dead || e.lastSwing === p.swingId) continue;
      const dx = e.x - p.x;
      const adx = Math.abs(dx);
      if (!inFrontOrRadial(dx)) continue;
      if (adx > reach + e.halfWidth || Math.abs(e.y - p.y) > 160) continue;

      const res = e.takeHit(
        hitDmg,
        Math.sign(dx) || dir,
        p.attackHeavy,
      );
      e.lastSwing = p.swingId;
      if (wpn) {
        this.weaponDealt.add(e);
      }
      this.dealDamageFx(e, res, hitDmg, p.attackHeavy, dir);
      // Melee Ricochet modifier: successful melee hits fling a chasing bolt.
      if (wpn && res !== 'immune' && this.runMods.includes('meleeRicochet')) {
        this.tryMeleeRicochet(e, hitDmg);
      }
    }

    for (const c of this.crates) {
      if (c.dead || c.lastSwing === p.swingId) continue;
      const dx = c.rect.x - p.x;
      const adx = Math.abs(dx);
      if (!inFrontOrRadial(dx)) continue;
      if (adx > reach + CRATE_HALF || Math.abs(c.rect.y - p.y) > 130) continue;
      c.lastSwing = p.swingId;
      const dmg = hitDmg * (p.attackHeavy ? 1.5 : 1);
      this.damageCrate(c, dmg, Math.sign(dx) || dir);
    }

    // Breakable barricades & explosive barrels share the crate swing rules.
    for (const bar of [...this.barricades]) {
      if (bar.dead || bar.lastSwing === p.swingId) continue;
      const dx = bar.rect.x - p.x;
      const adx = Math.abs(dx);
      if (!inFrontOrRadial(dx)) continue;
      if (adx > reach + bar.def.w / 2 || Math.abs(bar.rect.y - p.y) > 130) continue;
      bar.lastSwing = p.swingId;
      const dmg = hitDmg * (p.attackHeavy ? 1.5 : 1);
      this.damageBarricade(bar, dmg, Math.sign(dx) || dir);
    }
    for (const brl of [...this.barrels]) {
      if (brl.dead || brl.lastSwing === p.swingId) continue;
      const dx = brl.rect.x - p.x;
      const adx = Math.abs(dx);
      if (!inFrontOrRadial(dx)) continue;
      if (adx > reach + BARREL_HALF || Math.abs(brl.rect.y - p.y) > 130) continue;
      brl.lastSwing = p.swingId;
      const dmg = hitDmg * (p.attackHeavy ? 1.5 : 1);
      this.damageBarrel(brl, dmg, Math.sign(dx) || dir);
    }
  }

  /** War Maul finisher shock ring: radial ground damage + guard break. */
  private spawnWeaponRing(x: number, radius: number, dmg: number, dir: number): void {
    const gy = this.groundTopAt(x);
    fxRing(this, this.fxGroup, x, gy - 8, 20, radius, 0xff8a3d, 8, 380, 0.95, 0.36);
    fxRing(this, this.fxGroup, x, gy - 8, 10, radius * 0.65, 0xffe14b, 4, 280, 0.85, 0.36, 40);
    fxColumn(this, this.fxGroup, x, gy - 190, gy, 0xff8a3d, 60, 260);
    fxBurst(this, this.fxGroup, x, gy - 14, 0xffb347, 12, 110, 0.5, 340);
    this.dust.explode(10, x, gy - 4);
    sound.hammer();
    this.cameras.main.shake(150, 0.006);
    for (const e of [...this.waves.enemies]) {
      if (e.dead) continue;
      if (Math.abs(e.x - x) <= radius + e.halfWidth && Math.abs(e.y - gy) < 170) {
        const res = this.dealDamage(e, dmg, Math.sign(e.x - x) || dir, true);
        if (res !== 'immune') this.weaponDealt.add(e);
      }
    }
    for (const c of this.crates) {
      if (c.dead) continue;
      if (Math.abs(c.rect.x - x) <= radius + CRATE_HALF && Math.abs(c.rect.y - gy) < 150) {
        this.damageCrate(c, dmg, Math.sign(c.rect.x - x) || dir);
      }
    }
    for (const bar of [...this.barricades]) {
      if (bar.dead) continue;
      if (Math.abs(bar.rect.x - x) <= radius + bar.def.w / 2 && Math.abs(bar.rect.y - gy) < 150) {
        this.damageBarricade(bar, dmg, Math.sign(bar.rect.x - x) || dir);
      }
    }
    for (const brl of [...this.barrels]) {
      if (brl.dead) continue;
      if (Math.abs(brl.rect.x - x) <= radius + BARREL_HALF && Math.abs(brl.rect.y - gy) < 150) {
        this.damageBarrel(brl, dmg, Math.sign(brl.rect.x - x) || dir);
      }
    }
  }

  /** Melee Ricochet modifier: fling a seeking bolt at the next nearby foe. */
  private tryMeleeRicochet(from: Enemy, hitDmg: number): void {
    let best: Enemy | null = null;
    let bestD = 560;
    for (const e of this.waves.enemies) {
      if (e.dead || e === from) continue;
      const d = Math.hypot(e.x - from.x, e.y - from.y);
      if (d < bestD) {
        bestD = d;
        best = e;
      }
    }
    if (!best) return;
    const ang = Math.atan2(best.y - 30 - (from.y - 24), best.x - from.x);
    this.firePowerBolt(ang, {
      dmg: Math.max(1, Math.round(hitDmg * 0.45)),
      speed: 780,
      tint: 0x7df9ff,
      homing: 7,
      range: 520,
      tag: 'mod-ricochet',
      trail: 0x7df9ff,
      tex: 'bolt-orb',
      scale: 1.6,
    });
  }

  private dealDamageFx(
    e: Enemy,
    res: 'dead' | 'hit' | 'blocked' | 'immune',
    dmg: number,
    heavy: boolean,
    dir: number,
  ): void {
    const hx = e.x - dir * e.halfWidth * 0.5;
    const hy = e.y - 20;

    if (res === 'blocked') {
      this.sparksBlock.explode(9, hx, hy);
      this.floatingText(hx, hy - 20, 'BLOCKED', '#8fb8ff');
      sound.clang();
      this.cameras.main.shake(80, 0.002);
    } else if (res === 'hit' || res === 'dead') {
      this.sparksHit.explode(res === 'dead' ? 18 : heavy ? 22 : 10, hx, hy);
      this.floatingText(
        hx,
        hy - (heavy ? 30 : 20),
        String(dmg),
        heavy ? '#ffd34d' : '#ffffff',
      );
      if (heavy && e.kind === 'brute') {
        this.floatingText(hx, hy - 58, 'GUARD BREAK', '#7db4ff');
      }
      sound.hitFlesh();
      this.cameras.main.shake(
        heavy ? 160 : 90,
        new Phaser.Math.Vector2(dir * (heavy ? 0.006 : 0.002), -0.001),
      );
      if (heavy) this.freeze(60);
      else if (e.kind === 'boss') this.freeze(25);
    }
  }

  private dealDamage(
    e: Enemy,
    dmg: number,
    dir: number,
    heavy: boolean,
  ): 'dead' | 'hit' | 'blocked' | 'immune' {
    const res = e.takeHit(dmg, dir, heavy);
    this.dealDamageFx(e, res, dmg, heavy, dir);
    return res;
  }

  /* ---------------- Powers ---------------- */

  private get effPower(): PowerId {
    return this.trial ? this.trial.id : this.save.equipped;
  }

  private aimAngle(): number {
    const p = this.player;
    const ox = p.x;
    const oy = p.y - 35;
    let best: Enemy | null = null;
    let bestScore = Infinity;
    for (const e of this.waves.enemies) {
      if (e.dead) continue;
      const dx = e.x - ox;
      const dy = e.y - 30 - oy;
      if (Math.abs(dy) > 300) continue;
      const d = Math.hypot(dx, dy);
      if (d > 640) continue;
      const inFront = Math.sign(dx) === p.facingDir || Math.abs(dx) < 30;
      const score = d + (inFront ? 0 : 260);
      if (score < bestScore) {
        bestScore = score;
        best = e;
      }
    }
    if (best) return Math.atan2(best.y - 30 - oy, best.x - ox);
    return p.facingDir > 0 ? 0 : Math.PI;
  }

  private firePowerBolt(angle: number, opts: BoltOpts): void {
    const p = this.player;
    const b = new PowerBolt(
      this,
      p.x + Math.cos(angle) * 34,
      p.y - 35 + Math.sin(angle) * 18,
      angle,
      opts,
    );
    this.projectiles.push(b);
  }

  private tryCast(kind: 'tap' | 'hold'): void {
    if (!this.started || this.player.isHurt) return;
    if (this.cds[kind] > 0) return;
    const id = this.effPower;
    const tune = POWER_TUNING[id];
    const base = kind === 'tap' ? tune.tapCd : tune.holdCd;
    const d = this.director;
    this.cds[kind] = d && d.powerFree ? 0 : base * (d ? d.powerCdMult : 1);
    this.echoCast = false;
    this.echoFactor = 1;
    this.powerCastHits = 0;
    this.castPower(id, kind);
    // Power Echo modifier: schedule a weaker second cast shortly after.
    if (this.runMods.includes('powerEcho')) {
      this.powerEcho = { t: 0.38, id, kind };
    }
  }

  /** Slight damage scaling for echo casts (Power Echo modifier). */
  private powerDamage(base: number): number {
    const mul = (this.director?.dealtMult ?? 1) * this.echoFactor;
    return Math.max(1, Math.round(this.scaled(base) * mul));
  }

  /** Power hit bookkeeping: objective counters + style (style fuels Fever/Overdrive). */
  private dealPowerDamage(
    e: Enemy,
    dmg: number,
    dir: number,
    heavy: boolean,
    style = 6,
  ): 'dead' | 'hit' | 'blocked' | 'immune' {
    const res = this.dealDamage(e, dmg, dir, heavy);
    if (res === 'immune') return res;
    this.powerCastHits++;
    this.powerHitCount++;
    this.addObjStat('powerHits');
    if (this.powerCastHits === 2) {
      this.powerSweeps++;
      this.addObjStat('sweeps');
    }
    this.director?.addStyle(style, this.directorHost);
    return res;
  }

  /** Power-tinted silhouette overlay (hood, armor, cape, crown or gauntlets). */
  private syncPowerOverlay(): void {
    const o = this.powerOverlay;
    if (!o) return;
    const p = this.player;
    const key = `pw-${this.effPower}`;
    if (o.texture.key !== key) o.setTexture(key);
    o.setPosition(p.x, p.y);
    o.setFlipX(p.flipX);
    const base = p.isHurt ? p.alpha * 0.75 : 0.94;
    o.setAlpha(base);
  }

  /** Web-Striker dash & every other power leave a colour-coded afterimage trail. */
  private spawnDashAfterimages(): void {
    const p = this.player;
    const def = POWER_BY_ID[this.effPower];
    const count = this.effPower === 'web' ? 4 : 3;
    const tex = p.texture.key;
    const dir = p.facingDir;
    for (let i = 0; i < count; i++) {
      const ghost = this.add
        .image(p.x - dir * (12 + i * 18), p.y, tex)
        .setDepth(4.5)
        .setFlipX(p.flipX)
        .setTint(def.color)
        .setAlpha(0.5 - i * 0.08)
        .setBlendMode(Phaser.BlendModes.ADD);
      this.fxGroup?.add(ghost);
      this.tweens.add({
        targets: ghost,
        alpha: 0,
        x: ghost.x - dir * 46,
        scaleX: 1.12,
        scaleY: 0.94,
        duration: 180 + i * 55,
        ease: 'Cubic.easeOut',
        onComplete: () => ghost.destroy(),
      });
    }
    if (this.effPower === 'web') {
      // Layered sticky web strands left hanging in the dash lane.
      for (let s = 0; s < 3; s++) {
        const strand = this.add
          .image(
            p.x - dir * (36 + s * 28),
            p.y - 10 - s * 12 + (s % 2) * 28,
            'web-bolt',
          )
          .setDepth(4.4)
          .setRotation(dir > 0 ? Math.PI : 0)
          .setTint(def.color)
          .setScale(1.7, 1.05 + (s % 2) * 0.25)
          .setAlpha(0.85)
          .setBlendMode(Phaser.BlendModes.ADD);
        this.fxGroup?.add(strand);
        this.tweens.add({
          targets: strand,
          alpha: 0,
          scaleX: 0.4,
          duration: 280,
          delay: s * 35,
          onComplete: () => strand.destroy(),
        });
      }
    }
    // Power-coloured burst at the dash origin ties the trail together.
    const burst = this.add
      .image(p.x, p.y - 8, 'rim-glow')
      .setDepth(4.3)
      .setTint(def.color)
      .setBlendMode(Phaser.BlendModes.ADD)
      .setAlpha(0.7)
      .setScale(1.1, 1.6);
    this.fxGroup?.add(burst);
    this.tweens.add({
      targets: burst,
      scaleX: 2.2,
      scaleY: 2.4,
      alpha: 0,
      duration: 220,
      ease: 'Cubic.easeOut',
      onComplete: () => burst.destroy(),
    });
  }

  /** Short coloured cast streak from the player's hand toward a projectile. */
  private spawnPowerTrail(
    angle: number,
    color: number,
    length = 90,
    width = 5,
  ): void {
    const p = this.player;
    const sx = p.x + Math.cos(angle) * 26;
    const sy = p.y - 30 + Math.sin(angle) * 14;
    const ex = sx + Math.cos(angle) * length;
    const ey = sy + Math.sin(angle) * length;
    const g = this.add
      .graphics()
      .setDepth(7)
      .setBlendMode(Phaser.BlendModes.ADD);
    g.lineStyle(width, color, 0.85);
    g.lineBetween(sx, sy, ex, ey);
    g.lineStyle(Math.max(1, width * 0.35), 0xffffff, 0.9);
    g.lineBetween(sx, sy, ex, ey);
    this.fxGroup?.add(g);
    this.tweens.add({
      targets: g,
      alpha: 0,
      duration: 170,
      onComplete: () => g.destroy(),
    });
    // Muzzle rim-light flash at the casting hand.
    const mx = p.x + Math.cos(angle) * 22;
    const my = p.y - 30 + Math.sin(angle) * 14;
    const flash = this.add
      .image(mx, my, 'rim-glow')
      .setDepth(6.8)
      .setTint(color)
      .setBlendMode(Phaser.BlendModes.ADD)
      .setAlpha(0.8)
      .setScale(0.45, 0.45);
    this.fxGroup?.add(flash);
    this.tweens.add({
      targets: flash,
      scaleX: 0.95,
      scaleY: 0.95,
      alpha: 0,
      duration: 200,
      ease: 'Cubic.easeOut',
      onComplete: () => flash.destroy(),
    });
  }

  /** Storm God: sweeping golden hammer arc around the throw direction. */
  private spawnHammerArc(angle: number): void {
    const p = this.player;
    const cx = p.x;
    const cy = p.y - 32;
    const g = this.add
      .graphics()
      .setDepth(7)
      .setBlendMode(Phaser.BlendModes.ADD);
    const glowImg = this.add
      .image(cx, cy, 'rim-glow')
      .setDepth(6.9)
      .setTint(0xffe14d)
      .setBlendMode(Phaser.BlendModes.ADD)
      .setScale(1.2, 1.2)
      .setAlpha(0.95);
    this.fxGroup?.add(glowImg);
    this.tweens.add({
      targets: glowImg,
      scaleX: 2.6,
      scaleY: 2.6,
      alpha: 0,
      duration: 300,
      ease: 'Cubic.easeOut',
      onComplete: () => glowImg.destroy(),
    });
    this.tweens.add({
      targets: g,
      alpha: 0,
      duration: 320,
      onComplete: () => g.destroy(),
    });
    this.fxGroup?.add(g);
    const ccw = p.facingDir < 0;
    const draw = (t: number): void => {
      if (!g.active) return;
      g.clear();
      const sweep = 1.7 + t * 0.55;
      const start = angle - sweep * 0.55 + t * 0.5 * p.facingDir;
      const radius = 54 + t * 34;
      g.lineStyle(10 - t * 6, 0xffb347, 0.55 * (1 - t));
      g.beginPath();
      g.arc(cx, cy, radius + 6, start, start + sweep, ccw);
      g.strokePath();
      g.lineStyle(8 - t * 4, 0xffe14d, 0.9 * (1 - t));
      g.beginPath();
      g.arc(cx, cy, radius, start, start + sweep, ccw);
      g.strokePath();
      g.lineStyle(2.5, 0xffffff, 0.9 * (1 - t));
      g.beginPath();
      g.arc(cx, cy, radius, start, start + sweep, ccw);
      g.strokePath();
    };
    draw(0);
    this.tweens.addCounter({
      from: 0,
      to: 1,
      duration: 300,
      ease: 'Cubic.easeOut',
      onUpdate: (tw: Phaser.Tweens.Tween) => draw(Number(tw.getValue() ?? 0)),
      onComplete: () => g.destroy(),
    });
  }

  /** Cosmic Fist: gauntlet flash thrust along the facing direction. */
  private spawnGauntletPunch(dir: number, big = false): void {
    const p = this.player;
    const img = this.add
      .image(p.x + dir * 28, p.y - 34, 'gauntlet')
      .setDepth(8)
      .setFlipX(dir < 0)
      .setTint(0xffd34d)
      .setScale(big ? 1.9 : 1.5)
      .setAlpha(0.95)
      .setBlendMode(Phaser.BlendModes.ADD);
    this.fxGroup?.add(img);
    this.tweens.add({
      targets: img,
      x: img.x + dir * (big ? 72 : 46),
      scale: big ? 2.9 : 2.2,
      angle: dir * 18,
      alpha: 0,
      duration: big ? 440 : 250,
      ease: 'Cubic.easeOut',
      onComplete: () => img.destroy(),
    });
  }

  /** Sovereign shield: layered bubble + rotating prismatic refraction arcs. */
  private updateShieldVisual(): void {
    const p = this.player;
    if (p.shieldT > 0) {
      const now = this.time.now;
      if (!this.bubble) {
        this.bubble = this.add
          .image(p.x, p.y - 15, 'shield-bubble')
          .setDepth(6)
          .setBlendMode(Phaser.BlendModes.ADD);
      }
      if (!this.bubbleGlow) {
        this.bubbleGlow = this.add
          .image(p.x, p.y - 15, 'shield-bubble')
          .setDepth(6.1)
          .setTint(0x3dff9e)
          .setBlendMode(Phaser.BlendModes.ADD);
      }
      if (!this.shieldG) {
        this.shieldG = this.add
          .graphics()
          .setDepth(6.2)
          .setBlendMode(Phaser.BlendModes.ADD);
      }
      const pulse = 1 + Math.sin(now * 0.008) * 0.04;
      this.bubble
        .setPosition(p.x, p.y - 15)
        .setScale(pulse)
        .setAlpha(0.62 + Math.sin(now * 0.008) * 0.16);
      this.bubbleGlow
        .setPosition(p.x, p.y - 15)
        .setRotation(now * 0.0016)
        .setScale(0.72 + Math.sin(now * 0.011) * 0.08)
        .setAlpha(0.42 + Math.sin(now * 0.013) * 0.18);
      const g = this.shieldG;
      g.clear();
      const colors = [0x3dff9e, 0x5eeaff, 0xffe14d];
      for (let i = 0; i < 3; i++) {
        const a0 = now * 0.0022 + i * ((Math.PI * 2) / 3);
        g.lineStyle(3, colors[i], 0.68);
        g.beginPath();
        g.arc(p.x, p.y - 15, 46 + i * 3, a0, a0 + 0.7);
        g.strokePath();
      }
      // Each blocked hit leaves a jagged fracture until the Aegis shatters.
      const cracks = p.shieldHits > 0 ? Math.max(0, 3 - p.shieldHits) : 0;
      if (cracks > 0) {
        const cy = p.y - 15;
        for (let i = 0; i < cracks; i++) {
          const base = -0.75 + i * 2.15 + Math.sin(now * 0.004 + i) * 0.05;
          g.lineStyle(2.6, i >= 2 ? 0xff8aa5 : 0xfff2b0, 0.92);
          g.beginPath();
          g.moveTo(p.x + Math.cos(base) * 46, cy + Math.sin(base) * 46);
          for (let s = 1; s <= 3; s++) {
            const rr = 46 - s * 12;
            const aa = base + (s % 2 === 0 ? 0.17 : -0.15);
            g.lineTo(p.x + Math.cos(aa) * rr, cy + Math.sin(aa) * rr);
          }
          g.strokePath();
        }
      }
    } else {
      if (this.bubble) {
        this.bubble.destroy();
        this.bubble = null;
      }
      if (this.bubbleGlow) {
        this.bubbleGlow.destroy();
        this.bubbleGlow = null;
      }
      if (this.shieldG) {
        this.shieldG.destroy();
        this.shieldG = null;
      }
    }
  }

  /** Sovereign shield negated a hit: cracked bubble → prismatic resonances → shatter. */
  private onShieldBlocked(remaining: number): void {
    const p = this.player;
    const ring = this.add
      .circle(p.x, p.y - 15, 46)
      .setStrokeStyle(remaining > 0 ? 5 : 7, remaining > 0 ? 0x3dff9e : 0xff5c7a, 0.95)
      .setDepth(7)
      .setBlendMode(Phaser.BlendModes.ADD);
    this.fxGroup?.add(ring);
    this.tweens.add({
      targets: ring,
      scale: remaining > 0 ? 1.55 : 2.1,
      alpha: 0,
      duration: remaining > 0 ? 240 : 340,
      ease: 'Cubic.easeOut',
      onComplete: () => ring.destroy(),
    });
    const prism = this.add
      .circle(p.x, p.y - 15, 40)
      .setStrokeStyle(3, remaining > 0 ? 0xffe14d : 0xff8aa5, 0.8)
      .setDepth(7)
      .setBlendMode(Phaser.BlendModes.ADD);
    this.fxGroup?.add(prism);
    this.tweens.add({
      targets: prism,
      scale: 1.9,
      angle: 140,
      alpha: 0,
      duration: 320,
      ease: 'Cubic.easeOut',
      onComplete: () => prism.destroy(),
    });
    this.sparksBlock.explode(remaining > 0 ? 14 : 24, p.x, p.y - 20);
    if (remaining > 0) {
      fxBurst(this, this.fxGroup, p.x, p.y - 15, 0xffe14d, 8, 74, 0.4, 320);
      this.floatingText(p.x, p.y - 98, `AEGIS BLOCK · ${remaining}`, '#8dffb8');
      this.freeze(30);
      this.cameras.main.shake(70, 0.003);
    } else if (p.shieldT > 0) {
      // Legacy / externally-set shield without a charge count: hold + reflect.
      fxBurst(this, this.fxGroup, p.x, p.y - 15, 0x8dffb8, 10, 78, 0.45, 320);
      this.floatingText(p.x, p.y - 98, 'REFLECT', '#8dffb8');
      this.freeze(24);
      this.cameras.main.shake(60, 0.0025);
    } else {
      // Final charge spent: the Aegis cracks apart into shards.
      fxRing(this, this.fxGroup, p.x, p.y - 15, 10, 190, 0x3dff9e, 7, 420, 0.95);
      fxBurst(this, this.fxGroup, p.x, p.y - 15, 0x3dff9e, 16, 150, 0.55, 460);
      fxFlash(this, this.fxGroup, p.x, p.y - 15, 0x8dffb8, 0.6, 2.2, 260, 0.85);
      this.floatingText(p.x, p.y - 98, 'AEGIS SHATTERED', '#ff8aa5');
      this.freeze(70);
      this.cameras.main.shake(150, 0.006);
    }
  }

  /** Highest solid top directly below (or at) the given feet position. */
  private groundBelow(x: number, feetY: number): number {
    let best = -1;
    for (const s of this.solids) {
      const r = s as Phaser.GameObjects.Rectangle;
      const w = r.width;
      const h = r.height;
      if (!(w > 0) || !(h > 0)) continue;
      if (x < r.x - w / 2 - 4 || x > r.x + w / 2 + 4) continue;
      const top = r.y - h / 2;
      if (top < feetY - 14 || top > feetY + 440) continue;
      if (best < 0 || top < best) best = top;
    }
    return best;
  }

  /**
   * Draws the active wave-lock as bright containment barriers on both ends of
   * the combat segment and surfaces a short HUD hint when the hero is pressed
   * against the forward barrier, so the lock never reads as an invisible wall.
   */
  private updateWaveGate(dtSec: number): void {
    const g = this.waveGateG;
    if (!g) return;
    const bounds = this.waves.activeBounds();
    g.clear();
    if (!bounds) {
      if (this.gatePinned) {
        this.gatePinned = false;
        this.gateHintEl?.classList.add('hidden');
      }
      return;
    }
    this.gateScroll = (this.gateScroll + dtSec * 96) % 46;
    const top = 168;
    const bottom = 648;
    const t = this.time.now * 0.006;
    for (const side of [-1, 1] as const) {
      const gx = side < 0 ? bounds.x0 : bounds.x1;
      const isFront = side > 0;
      const pulse = 0.5 + 0.5 * Math.sin(t + (isFront ? 0 : 1.9));
      // Outer energy haze + inner curtain.
      g.fillStyle(0xff8a2a, 0.07 + 0.03 * pulse);
      g.fillRect(gx - 16, top, 32, bottom - top);
      g.fillStyle(0xffb347, 0.16 + 0.06 * pulse);
      g.fillRect(gx - 7, top, 14, bottom - top);
      g.fillStyle(0xfff1cf, 0.82 + 0.12 * pulse);
      g.fillRect(gx - 1.6, top, 3.2, bottom - top);
      // Rising lattice cells so the barrier visibly hums with energy.
      for (let y = top - 46 + this.gateScroll; y < bottom - 6; y += 46) {
        const y0 = Math.max(top + 2, y);
        const y1 = Math.min(bottom - 6, y + 7);
        if (y1 <= y0) continue;
        g.fillStyle(0x2a1705, 0.55);
        g.fillRect(gx - 9, y0, 18, y1 - y0);
        g.fillStyle(0xffc766, 0.85);
        g.fillRect(gx - 6, y0 + 2, 12, Math.max(1.5, y1 - y0 - 4));
      }
      // Floor + ceiling emitter nodes.
      g.fillStyle(0x241204, 0.92);
      g.fillRect(gx - 17, bottom - 6, 34, 12);
      g.fillStyle(0xffb347, 0.96);
      g.fillRect(gx - 12, bottom - 3.5, 24, 6);
      g.fillStyle(0xfff6da, 0.96);
      const sr = 3.2 + pulse * 1.4;
      g.fillRect(gx - sr, bottom - sr, sr * 2, sr * 2);
      g.fillStyle(0x241204, 0.88);
      g.fillRect(gx - 11, top - 5, 22, 10);
      g.fillStyle(0xffb347, 0.96);
      g.fillRect(gx - 7, top - 2.5, 14, 5);
      // Lock sigil hovering in the barrier.
      const sy = 404;
      g.lineStyle(2.2, 0xffd34d, 0.75 + 0.2 * pulse);
      g.strokeCircle(gx, sy, 15 + pulse * 1.5);
      g.lineStyle(1.6, 0xfff1cf, 0.55);
      g.strokeCircle(gx, sy, 23 + pulse * 2.5);
      g.fillStyle(0x1a0d03, 0.86);
      g.fillRect(gx - 8, sy - 8, 16, 16);
      g.fillStyle(0xffd34d, 0.95);
      g.fillRect(gx - 4.5, sy - 1, 9, 7);
      g.lineStyle(2, 0xffd34d, 0.95);
      g.beginPath();
      g.arc(gx, sy - 1, 3.4, Math.PI, 0, false);
      g.strokePath();
    }
    // Surface the hint only while the hero is pinned against the forward gate.
    const pinned = bounds.x1 - 30 - this.player.x < 22;
    if (pinned !== this.gatePinned) {
      this.gatePinned = pinned;
      this.gateHintEl?.classList.toggle('hidden', !pinned);
    }
  }

  /** Keeps contact shadows + rim lights pinned to the hero and every live enemy. */
  private updateGroundingFx(): void {
    const p = this.player;
    const now = this.time.now;
    const pb = p.body as Phaser.Physics.Arcade.Body;
    const pFeet = pb.bottom;
    const pGy = this.groundBelow(p.x, pFeet);
    const pGround = pGy >= 0 ? pGy : pFeet + 2;
    const pAir = Math.max(0, pGround - pFeet);
    if (this.playerShadow) {
      const sc = Phaser.Math.Clamp(1 - pAir / 520, 0.35, 1);
      this.playerShadow
        .setPosition(p.x, pGround + 4)
        .setScale(0.8 * sc, 0.95 * sc)
        .setAlpha(Phaser.Math.Clamp(0.56 - pAir / 360, 0.1, 0.56));
    }
    if (this.playerGlow) {
      const def = POWER_BY_ID[this.effPower];
      this.playerGlow
        .setPosition(p.x, p.y - 2)
        .setTint(def.color)
        .setAlpha((p.shieldT > 0 ? 0.48 : 0.3) + Math.sin(now * 0.006) * 0.06)
        .setScale(0.95, 1.4);
    }

    const alive = new Set<Enemy>();
    this.enemyHpG?.clear();
    for (const e of this.waves.enemies) {
      if (e.dead) continue;
      alive.add(e);
      let fx = this.enemyFx.get(e);
      if (!fx) {
        const shadow = this.add
          .image(e.x, e.y + 40, 'soft-shadow')
          .setDepth(2.55)
          .setTint(0x000000)
          .setAlpha(0.5);
        const glow = this.add
          .image(e.x, e.y - 4, 'rim-glow')
          .setDepth(3.75)
          .setBlendMode(Phaser.BlendModes.ADD)
          .setAlpha(0.28);
        fx = { shadow, glow };
        this.enemyFx.set(e, fx);
      }
      const cfg = ENEMY_FX[e.kind] ?? ENEMY_FX.brawler;
      const eb = e.body as Phaser.Physics.Arcade.Body;
      const feet = eb.bottom;
      const gy = this.groundBelow(e.x, feet);
      const ground = gy >= 0 ? gy : feet + 2;
      const air = Math.max(0, ground - feet);
      const sc = Phaser.Math.Clamp(1 - air / 480, 0.4, 1);
      fx.glow
        .setPosition(e.x, e.y - 4)
        .setTint(cfg.tint)
        .setAlpha(0.25 + Math.sin(now * 0.005 + e.x * 0.01) * 0.06)
        .setScale(cfg.gw, cfg.gh);
      fx.shadow
        .setPosition(e.x, ground + 4)
        .setScale(cfg.sw * sc, cfg.sh * sc)
        .setAlpha(Phaser.Math.Clamp(0.52 - air / 340, 0.1, 0.52));
      // Floating health pip above each archetype: makes enemy durability readable.
      const hpW = e.kind === 'boss' ? 86 : e.kind === 'brute' ? 42 : e.kind === 'summoner' ? 36 : 28;
      const hpH = e.kind === 'boss' ? 5 : 3.5;
      const hpX = e.x - hpW / 2;
      const hpY = e.y - e.displayHeight * 0.5 + (ENEMY_PAD_PX[e.kind] ?? 0) - 8;
      const ratio = Phaser.Math.Clamp(e.hp / e.maxHp, 0, 1);
      this.enemyHpG.fillStyle(0x040711, 0.82);
      this.enemyHpG.fillRect(hpX - 1.5, hpY - 1.5, hpW + 3, hpH + 3);
      this.enemyHpG.fillStyle(0x2a3148, 0.92);
      this.enemyHpG.fillRect(hpX, hpY, hpW, hpH);
      if (ratio > 0) {
        this.enemyHpG.fillStyle(cfg.tint, 1);
        this.enemyHpG.fillRect(hpX, hpY, Math.max(1.5, hpW * ratio), hpH);
        this.enemyHpG.fillStyle(0xffffff, 0.3);
        this.enemyHpG.fillRect(hpX + 0.5, hpY + 0.5, Math.max(0.5, hpW * ratio - 1), Math.max(1, hpH - 2.5));
      }
    }
    for (const [e, fx] of this.enemyFx) {
      if (alive.has(e) && e.active) continue;
      fx.shadow.destroy();
      fx.glow.destroy();
      this.enemyFx.delete(e);
    }
  }

  private castPower(id: PowerId, kind: 'tap' | 'hold'): void {
    const p = this.player;
    const t = POWER_TUNING[id];
    const ang = this.aimAngle();
    const dir = p.facingDir;
    switch (id) {
      case 'web':
        if (kind === 'tap') {
          this.firePowerBolt(ang, {
            dmg: this.powerDamage(t.tapDmg),
            speed: t.tapSpeed,
            tint: 0x7dffb0,
            pull: t.pull ?? 70,
            slow: t.slow ?? 0.25,
            slowTime: t.slowTime ?? 1.2,
            range: t.range,
            tex: 'web-bolt',
            tag: 'power-web',
            trail: 0x7dffb0,
          });
          this.spawnPowerTrail(ang, 0x7dffb0, 108, 5);
          fxRing(
            this,
            this.fxGroup,
            p.x + Math.cos(ang) * 30,
            p.y - 30,
            6,
            34,
            0x7dffb0,
            3,
            200,
            0.85,
          );
          sound.web();
        } else {
          const bolts = t.bolts ?? 3;
          const spread = t.spread ?? 0.24;
          for (let i = 0; i < bolts; i++) {
            const off = (i - (bolts - 1) / 2) * spread;
            this.firePowerBolt(ang + off, {
              dmg: this.powerDamage(t.holdDmg),
              speed: t.tapSpeed,
              tint: 0x7dffb0,
              root: t.root ?? 0.8,
              slow: t.slow ?? 0.25,
              slowTime: t.slowTime ?? 1.2,
              range: t.range,
              tex: 'web-bolt',
              tag: 'power-web',
              trail: 0x7dffb0,
            });
            this.spawnPowerTrail(ang + off, 0x7dffb0, 82, 3);
          }
          fxArc(this, this.fxGroup, p.x, p.y - 30, 44, -0.9, 0.9, 0x7dffb0, 5, 220, 26);
          sound.web();
        }
        break;
      case 'mech':
        if (kind === 'tap') {
          this.firePowerBolt(ang, {
            dmg: this.powerDamage(t.tapDmg),
            speed: t.tapSpeed,
            tint: 0x7db4ff,
            knock: t.knock ?? 520,
            heavy: true,
            range: t.range,
            tag: 'power-mech',
            trail: 0x7db4ff,
          });
          this.spawnPowerTrail(ang, 0x7db4ff, 84, 6);
          fxRing(
            this,
            this.fxGroup,
            p.x + Math.cos(ang) * 30,
            p.y - 32,
            6,
            42,
            0x7db4ff,
            4,
            220,
            0.9,
          );
          sound.bolt();
        } else {
          const beamTime = t.beamTime ?? 0.9;
          this.beamImg?.destroy();
          this.beam = {
            t: beamTime,
            tick: 0,
            tickId: 0,
            dir,
            dmg: this.powerDamage(t.holdDmg),
            echo: this.echoCast ? 1 : 0,
          };
          p.drT = Math.max(p.drT, beamTime + 0.12);
          p.drMul = 1 - (t.dr ?? 0.25);
          this.beamImg = this.add
            .image(p.x + dir * 215, p.y - 42, 'beam')
            .setDepth(7)
            .setBlendMode(Phaser.BlendModes.ADD)
            .setScale(6.7, 1.4)
            .setAlpha(0.9);
          this.beamRecoil = 1;
          this.freeze(20);
          this.cameras.main.shake(90, 0.003);
          fxRing(this, this.fxGroup, p.x - dir * 20, p.y - 42, 18, 70, 0x7db4ff, 5, 260, 0.9, 0.7);
          fxFlash(this, this.fxGroup, p.x + dir * 18, p.y - 42, 0x7db4ff, 0.4, 1.6, 240, 0.8);
          if (!this.echoCast) this.floatingText(p.x, p.y - 104, 'AEGIS PLATING -25% DMG', '#7db4ff');
          sound.laser();
        }
        break;
      case 'storm':
        if (kind === 'tap') {
          this.firePowerBolt(ang, {
            dmg: this.powerDamage(t.tapDmg),
            speed: t.tapSpeed,
            tint: 0xffe14d,
            boomerang: true,
            range: t.range,
            heavy: true,
            knock: 160,
            slow: 0.2,
            slowTime: 0.9,
            tag: 'power-storm',
            trail: 0xffe14d,
          });
          this.spawnHammerArc(ang);
          fxRing(this, this.fxGroup, p.x + dir * 28, p.y - 34, 8, 52, 0xffe14d, 4, 240, 0.9);
          sound.hammer();
        } else {
          this.pendingSlam = {
            t: t.slamTime ?? 0.5,
            x: p.x,
            dmg: this.powerDamage(t.holdDmg),
            echo: this.echoCast ? 1 : 0,
          };
          this.slamTelegraph?.destroy();
          this.slamTelegraph = this.add
            .ellipse(p.x, this.groundTopAt(p.x) - 8, 600, 126, 0xffe14d, 0.07)
            .setStrokeStyle(3, 0xffe14d, 0.75)
            .setDepth(2);
          fxRing(this, this.fxGroup, p.x, p.y - 40, 10, 90, 0xffe14d, 4, 300, 0.85, 0.42);
          sound.zap();
        }
        break;
      case 'sovereign':
        if (kind === 'tap') {
          const n = t.targets ?? 2;
          for (let i = 0; i < n; i++) {
            const off = n > 1 ? (i - (n - 1) / 2) * 0.34 : 0;
            this.firePowerBolt(ang + off, {
              dmg: this.powerDamage(t.tapDmg),
              speed: t.tapSpeed,
              tint: 0x3dff9e,
              homing: 5.2,
              hits: 2,
              range: t.range,
              tag: 'power-sovereign',
              trail: 0x3dff9e,
            });
            this.spawnPowerTrail(ang + off, 0x3dff9e, 88, 4);
          }
          sound.magic();
        } else {
          this.castAegisPulse(
            this.powerDamage(t.pulseDmg ?? 12),
            t.pulseRadius ?? 165,
            t.shieldTime ?? 4,
            t.shieldHits ?? 3,
          );
        }
        break;
      case 'fist':
        if (kind === 'tap') {
          this.fistWindup = {
            t: t.windup ?? 0.12,
            x: p.x,
            dir,
            radius: t.range,
            dmg: this.powerDamage(t.tapDmg),
            hold: false,
          };
          fxRing(this, this.fxGroup, p.x, p.y - 30, 10, 64, 0xffd34d, 4, 180, 0.9);
          fxFlash(this, this.fxGroup, p.x + dir * 22, p.y - 30, 0xffd34d, 0.3, 1.4, 180, 0.85);
          sound.bolt();
        } else {
          const holdDmg = this.powerDamage(t.holdDmg);
          const radius = t.holdRadius ?? 330;
          // Star-charge windup: super armor keeps the cast alive through hits.
          p.superArmorT = Math.max(p.superArmorT, 0.95);
          fxRing(this, this.fxGroup, p.x, p.y - 28, 20, 150, 0xffe14d, 8, 260, 0.95, 0.8);
          fxBurst(this, this.fxGroup, p.x, p.y - 34, 0xfff2b0, 14, 130, 0.55, 300);
          this.fistWindup = {
            t: 0.14,
            x: p.x,
            dir,
            radius,
            dmg: holdDmg,
            hold: true,
          };
        }
        break;
    }
  }

  /** Sovereign hold: Aegis shield (3 blocks) + casting knockback pulse + orb reflect. */
  private castAegisPulse(dmg: number, radius: number, shieldTime: number, shieldHits: number): void {
    const p = this.player;
    p.shieldT = Math.max(p.shieldT, shieldTime);
    p.shieldHits = Math.max(p.shieldHits, shieldHits);
    this.floatingText(p.x, p.y - 96, 'AEGIS', '#3dff9e');
    fxRing(this, this.fxGroup, p.x, p.y - 15, 24, radius, 0x3dff9e, 7, 360, 0.95, 0.72);
    fxRing(this, this.fxGroup, p.x, p.y - 15, 12, radius * 0.7, 0xffe14d, 4, 300, 0.85, 0.72, 60);
    fxFlash(this, this.fxGroup, p.x, p.y - 20, 0x3dff9e, 0.5, 2.0, 260, 0.8);
    for (const e of [...this.waves.enemies]) {
      if (e.dead) continue;
      if (Math.abs(e.x - p.x) > radius || Math.abs(e.y - p.y) > 170) continue;
      const dir = Math.sign(e.x - p.x) || p.facingDir;
      this.dealPowerDamage(e, dmg, dir, true, 8);
      if (!e.dead) e.setVelocity(dir * 420, -230);
    }
    for (const c of this.crates) {
      if (c.dead) continue;
      if (Math.abs(c.rect.x - p.x) > radius || Math.abs(c.rect.y - p.y) > 140) continue;
      this.damageCrate(c, dmg, Math.sign(c.rect.x - p.x) || p.facingDir);
    }
    // Reflected caster orbs convert into coins; enemy relic shots pop mid-air.
    for (const orb of [...this.orbs]) {
      if (Math.abs(orb.x - p.x) > radius || Math.abs(orb.y - p.y) > radius) continue;
      orb.fizzle();
      this.spawnCoinAt(orb.x, orb.y - 10, Phaser.Math.Between(-120, 120), -260);
      fxRing(this, this.fxGroup, orb.x, orb.y, 8, 44, 0x3dff9e, 3, 220, 0.9);
      fxBurst(this, this.fxGroup, orb.x, orb.y, 0x3dff9e, 8, 60, 0.4, 300);
    }
    for (const shot of [...this.enemyShots]) {
      if (Math.abs(shot.x - p.x) > radius || Math.abs(shot.y - (p.y - 20)) > radius) continue;
      shot.dead = true;
      fxBurst(this, this.fxGroup, shot.x, shot.y, 0x3dff9e, 8, 56, 0.4, 280);
    }
    this.cameras.main.shake(120, 0.004);
    sound.magic();
  }

  private shockwave(radius: number, dmg: number, dir = this.player.facingDir): void {
    const p = this.player;
    this.spawnGauntletPunch(dir, radius > 260);
    const ring = this.add
      .ellipse(p.x, this.groundTopAt(p.x) - 10, 48, 18)
      .setStrokeStyle(5, 0xffd34d, 0.95)
      .setDepth(7)
      .setBlendMode(Phaser.BlendModes.ADD);
    this.fxGroup?.add(ring);
    this.tweens.add({
      targets: ring,
      scaleX: radius / 24,
      scaleY: (radius / 24) * 2.2,
      alpha: 0,
      duration: 380,
      ease: 'Cubic.easeOut',
      onComplete: () => ring.destroy(),
    });
    fxRing(this, this.fxGroup, p.x, p.y - 26, 14, radius * 0.85, 0xffd34d, 6, 320, 0.85, 0.78);
    fxFlash(this, this.fxGroup, p.x + dir * 34, p.y - 32, 0xffe14d, 0.4, 1.7, 220, 0.85);
    fxBurst(this, this.fxGroup, p.x + dir * 40, p.y - 30, 0xffd34d, 12, 84, 0.5, 340);
    for (const e of [...this.waves.enemies]) {
      if (e.dead) continue;
      if (Math.abs(e.x - p.x) < radius && Math.abs(e.y - p.y) < 160) {
        this.dealPowerDamage(e, dmg, Math.sign(e.x - p.x) || dir, true, 8);
      }
    }
    for (const c of this.crates) {
      if (c.dead) continue;
      if (Math.abs(c.rect.x - p.x) < radius && Math.abs(c.rect.y - p.y) < 140) {
        this.damageCrate(c, dmg, Math.sign(c.rect.x - p.x) || dir);
      }
    }
    for (const bar of [...this.barricades]) {
      if (bar.dead) continue;
      if (Math.abs(bar.rect.x - p.x) < radius && Math.abs(bar.rect.y - p.y) < 140) {
        this.damageBarricade(bar, dmg, Math.sign(bar.rect.x - p.x) || dir);
      }
    }
    for (const brl of [...this.barrels]) {
      if (brl.dead) continue;
      if (Math.abs(brl.rect.x - p.x) < radius && Math.abs(brl.rect.y - p.y) < 140) {
        this.damageBarrel(brl, dmg, Math.sign(brl.rect.x - p.x) || dir);
      }
    }
    this.sparksHit.explode(24, p.x, p.y - 30);
    sound.shock();
    this.freeze(50);
    this.cameras.main.shake(160, 0.006);
  }

  private ultimate(dmg: number, radius: number, dir = this.player.facingDir): void {
    const p = this.player;
    this.spawnGauntletPunch(dir, true);
    this.floatingText(p.x, p.y - 110, 'COSMIC FIST', '#ffd34d');
    // Astral star shock: big ellipse wavefront reading the real hit radius.
    const ring = this.add
      .ellipse(p.x, this.groundTopAt(p.x) - 10, 56, 22)
      .setStrokeStyle(9, 0xfff2b0, 1)
      .setDepth(8)
      .setBlendMode(Phaser.BlendModes.ADD);
    this.fxGroup?.add(ring);
    this.tweens.add({
      targets: ring,
      scaleX: radius / 26,
      scaleY: (radius / 26) * 2.4,
      alpha: 0,
      duration: 640,
      ease: 'Cubic.easeOut',
      onComplete: () => ring.destroy(),
    });
    fxRing(this, this.fxGroup, p.x, p.y - 26, 22, radius, 0xffd34d, 10, 520, 0.95, 0.7);
    fxRing(this, this.fxGroup, p.x, p.y - 26, 12, radius * 0.72, 0xff5ce1, 6, 420, 0.9, 0.7, 70);
    fxFlash(this, this.fxGroup, p.x, p.y - 34, 0xfff2b0, 0.7, 3.0, 340, 0.9);
    for (const e of [...this.waves.enemies]) {
      if (e.dead) continue;
      if (Math.abs(e.x - p.x) < radius && Math.abs(e.y - p.y) < 190) {
        this.dealPowerDamage(e, dmg, Math.sign(e.x - p.x) || dir, true, 10);
      }
    }
    for (const c of this.crates) {
      if (c.dead) continue;
      if (Math.abs(c.rect.x - p.x) < radius && Math.abs(c.rect.y - p.y) < 170) {
        this.damageCrate(c, dmg, Math.sign(c.rect.x - p.x) || dir);
      }
    }
    for (const bar of [...this.barricades]) {
      if (bar.dead) continue;
      if (Math.abs(bar.rect.x - p.x) < radius && Math.abs(bar.rect.y - p.y) < 170) {
        this.damageBarricade(bar, dmg, Math.sign(bar.rect.x - p.x) || dir);
      }
    }
    for (const brl of [...this.barrels]) {
      if (brl.dead) continue;
      if (Math.abs(brl.rect.x - p.x) < radius && Math.abs(brl.rect.y - p.y) < 170) {
        this.damageBarrel(brl, dmg, Math.sign(brl.rect.x - p.x) || dir);
      }
    }
    sound.shock();
    sound.bossRoar();
    this.freeze(150);
    this.cameras.main.shake(340, 0.013);
    this.cameras.main.flash(160, 255, 226, 140, false);
  }

  private executeSlam(x: number, slamDmg?: number, echoFlag?: number): void {
    const slam = this.pendingSlam;
    const st = POWER_TUNING.storm;
    const dmg = slamDmg ?? slam?.dmg ?? this.powerDamage(st.holdDmg);
    void echoFlag;
    this.slamTelegraph?.destroy();
    this.slamTelegraph = null;
    this.pendingSlam = null;
    const p = this.player;
    const gy = this.groundTopAt(x);
    fxRing(this, this.fxGroup, x, gy - 8, 30, 320, 0xffe14d, 10, 420, 0.95, 0.42);
    fxRing(this, this.fxGroup, x, gy - 8, 16, 240, 0xffffff, 5, 320, 0.9, 0.42, 50);
    fxColumn(this, this.fxGroup, x, gy - 430, gy, 0xffe14d, 86, 320);
    fxFlash(this, this.fxGroup, x, gy - 30, 0xfff2b0, 0.7, 3.0, 320, 0.9);
    for (let i = 0; i < 7; i++) {
      const zx = Phaser.Math.Clamp(x + Phaser.Math.Between(-160, 160), 60, ARENA_W - 60);
      const zy = Phaser.Math.Between(80, 420);
      const zap = this.add
        .image(zx, zy, 'zap')
        .setDepth(7)
        .setAlpha(0)
        .setScale(Phaser.Math.FloatBetween(1.2, 2));
      this.fxGroup?.add(zap);
      this.tweens.add({
        targets: zap,
        alpha: { from: 0.95, to: 0 },
        scaleY: '*=1.6',
        duration: 260,
        onComplete: () => zap.destroy(),
      });
    }
    for (const e of [...this.waves.enemies]) {
      if (e.dead) continue;
      if (Math.abs(e.x - x) < 300 && Math.abs(e.y - p.y) < 180) {
        this.dealPowerDamage(e, dmg, Math.sign(e.x - x) || 1, true, 10);
      }
    }
    for (const c of this.crates) {
      if (c.dead) continue;
      if (Math.abs(c.rect.x - x) < 300 && Math.abs(c.rect.y - p.y) < 180) {
        this.damageCrate(c, dmg, Math.sign(c.rect.x - x) || 1);
      }
    }
    for (const bar of [...this.barricades]) {
      if (bar.dead) continue;
      if (Math.abs(bar.rect.x - x) < 300 && Math.abs(bar.rect.y - p.y) < 180) {
        this.damageBarricade(bar, dmg, Math.sign(bar.rect.x - x) || 1);
      }
    }
    for (const brl of [...this.barrels]) {
      if (brl.dead) continue;
      if (Math.abs(brl.rect.x - x) < 300 && Math.abs(brl.rect.y - p.y) < 180) {
        this.damageBarrel(brl, dmg, Math.sign(brl.rect.x - x) || 1);
      }
    }
    // Lingering static: three crackling zones keep ticking for lingerTime.
    const lingerDmg = this.powerDamage(st.lingerDmg ?? 8);
    const every = st.lingerTick ?? 0.4;
    const lingerTicks = Math.max(1, Math.round((st.lingerTime ?? 1.6) / every));
    const left = Math.max(0, lingerTicks - 1);
    for (const off of [-150, 0, 150]) {
      const zx = Phaser.Math.Clamp(x + off, 70, ARENA_W - 70);
      const zy = this.groundTopAt(zx);
      this.chaosStrikes.push({
        x: zx,
        y: zy - 10,
        r: 86,
        t: 0.2,
        delay: 0.2,
        every,
        left,
        dmg: lingerDmg,
        color: 0x5eeaff,
        kind: 'static',
        hitEnemies: true,
        hitPlayer: false,
        heavy: false,
        life: 0.2,
      });
    }
    sound.zap();
    this.freeze(90);
    this.cameras.main.shake(260, 0.01);
  }

  private updateBeam(dt: number): void {
    const b = this.beam;
    if (!b) return;
    const p = this.player;
    const st = POWER_TUNING.mech;
    const range = st.range ?? 430;
    const tickDmg = b.dmg ?? this.powerDamage(st.holdDmg);
    b.t -= dt;
    b.tick -= dt;
    // Armor-Mech plating: 25% damage reduction for the full channel.
    if (b.t > 0) p.drT = Math.max(p.drT, b.t + 0.04);
    if (this.beamImg) {
      this.beamImg
        .setPosition(p.x + b.dir * (range / 2), p.y - 42)
        .setFlipX(b.dir < 0)
        .setAlpha(0.55 + Math.random() * 0.35);
    }
    if (b.tick <= 0) {
      b.tick = st.tick ?? 0.05;
      b.tickId = -(++this.beamTickSeq);
      const x0 = Math.min(p.x, p.x + b.dir * range);
      const x1 = Math.max(p.x, p.x + b.dir * range);
      for (const e of [...this.waves.enemies]) {
        if (e.dead || e.lastBeamId === b.tickId) continue;
        if (e.x < x0 - 10 || e.x > x1 + 10) continue;
        if (Math.abs(e.y - (p.y - 42)) > 90) continue;
        e.lastBeamId = b.tickId;
        this.dealPowerDamage(e, tickDmg, b.dir, false, 3);
      }
      for (const c of this.crates) {
        if (c.dead || c.lastBeamId === b.tickId) continue;
        if (c.rect.x < x0 - 10 || c.rect.x > x1 + 10) continue;
        if (Math.abs(c.rect.y - (p.y - 42)) > 76) continue;
        c.lastBeamId = b.tickId;
        this.damageCrate(c, tickDmg, b.dir);
      }
      for (const bar of [...this.barricades]) {
        if (bar.dead || bar.lastBeamId === b.tickId) continue;
        if (bar.rect.x < x0 - 10 || bar.rect.x > x1 + 10) continue;
        if (Math.abs(bar.rect.y - (p.y - 42)) > 76) continue;
        bar.lastBeamId = b.tickId;
        this.damageBarricade(bar, tickDmg, b.dir);
      }
      for (const brl of [...this.barrels]) {
        if (brl.dead || brl.lastBeamId === b.tickId) continue;
        if (brl.rect.x < x0 - 10 || brl.rect.x > x1 + 10) continue;
        if (Math.abs(brl.rect.y - (p.y - 42)) > 76) continue;
        brl.lastBeamId = b.tickId;
        this.damageBarrel(brl, tickDmg, b.dir);
      }
    }
    if (b.t <= 0) {
      this.beam = null;
      this.beamRecoil = 0;
      this.beamImg?.destroy();
      this.beamImg = null;
    }
  }

  /* ---------------- Trial orbs ---------------- */

  private pickTrialPower(): PowerId | null {
    const locked = POWERS.filter((p) => !isUnlocked(this.save, p.id));
    if (locked.length === 0) return null;
    return locked[Math.floor(Math.random() * locked.length)].id;
  }

  private startTrial(id: PowerId): void {
    this.trial = { id, t: 15 };
    this.player.powerId = id;
    const def = POWER_BY_ID[id];
    if (this.trialLabelEl) this.trialLabelEl.textContent = `TRIAL: ${def.name}`;
    this.trialBarEl?.classList.remove('hidden');
    this.lastTrialPct = -1;
    this.floatingText(this.player.x, this.player.y - 100, `POWER TRIAL: ${def.name}`, def.css);
    sound.trial();
    this.updatePowerHud();
  }

  private endTrial(): void {
    this.trial = null;
    this.player.powerId = this.save.equipped;
    this.trialBarEl?.classList.add('hidden');
    this.floatingText(this.player.x, this.player.y - 100, 'POWER REVERTED', '#9feaff');
    this.updatePowerHud();
  }

  private updateTrial(dt: number): void {
    if (this.trial) {
      this.trial.t -= dt;
      const pct = Math.max(0, Math.round((this.trial.t / 15) * 100));
      if (pct !== this.lastTrialPct) {
        this.lastTrialPct = pct;
        if (this.trialFillEl) this.trialFillEl.style.width = `${pct}%`;
      }
      if (this.trial.t <= 0) this.endTrial();
    }
    if (this.waves.level >= 2 && !this.trial && this.trialOrbs.length === 0) {
      this.trialOrbTimer -= dt;
      if (
        this.trialOrbTimer <= 0 &&
        POWERS.some((p) => !isUnlocked(this.save, p.id))
      ) {
        this.trialOrbTimer = 16 + Math.random() * 8;
        const dir = Math.random() < 0.5 ? -1 : 1;
        const x = Phaser.Math.Clamp(
          this.player.x + dir * Phaser.Math.Between(450, 850),
          200,
          ARENA_W - 200,
        );
        this.trialOrbs.push(
          new TrialOrb(this, x, Phaser.Math.Between(380, 500)),
        );
      }
    }
    for (let i = this.trialOrbs.length - 1; i >= 0; i--) {
      const orb = this.trialOrbs[i];
      const ox = orb.x;
      const oy = orb.y;
      const r = orb.update(dt, this.player.x, this.player.y, ARENA_W);
      if (r === 'collect') {
        const id = this.pickTrialPower();
        if (id) this.startTrial(id);
        this.sparksCoin.explode(14, ox, oy);
      }
      if (r || orb.dead) this.trialOrbs.splice(i, 1);
    }
  }

  /* ---------------- Powers panel ---------------- */

  /** Toggles the level-clear overlay and hides gameplay HUD underneath it. */
  private setLevelClearVisible(visible: boolean): void {
    this.lcOverlay?.classList.toggle('hidden', !visible);
    document.body.classList.toggle('level-clear-open', visible);
  }

  private togglePowers(): void {
    if (this.paused) this.closePowers();
    else this.openPowers();
  }

  private openPowers(): void {
    if (!this.started || this.gameOver) return;
    // Between levels the dedicated hex-card overlay takes over; the slide-in
    // shop drawer stays reserved for mid-level pauses.
    if (this.betweenLevels) {
      this.powersPanel?.classList.add('hidden');
      this.setLevelClearVisible(true);
      this.renderLevelClear();
      this.updateHpHud();
      return;
    }
    if (this.paused) return;
    this.paused = true;
    this.pendingAttack = false;
    this.specPrev = false;
    this.specHoldT = 0;
    this.resetInputState();
    // Clean neutral framing while the shop drawer is open; dynamic zoom
    // eases back in once play resumes.
    this.resetCameraFx();
    this.syncPhysicsPause();
    this.powersPanel?.classList.remove('hidden');
    this.syncDifficultyUI();
    this.renderPowerPanel();
    this.updateHpHud();
    sound.ui();
  }

  private closePowers(): void {
    // Between levels the overlay is advanced only with the Next Level button.
    if (this.betweenLevels || this.pendingAd) return;
    this.powersPanel?.classList.add('hidden');
    if (this.paused) {
      this.paused = false;
      this.pendingAttack = false;
      this.specPrev = false;
      this.specHoldT = 0;
      this.prevJump = this.isJumpHeld();
      this.prevDash = this.isDashHeld();
      this.prevVy = 0;
      this.zoomTarget = this.baseCameraZoom();
      this.zoomKick = 0;
      this.syncPhysicsPause();
      this.updateHpHud();
    }
  }

  /** Builds the post-wave overlay: header, hex gear cards, ad card and CTA. */
  private renderLevelClear(): void {
    if (this.lcTitleEl) {
      this.lcTitleEl.textContent = `LEVEL CLEARED · COINS EARNED: ${this.levelReward}`;
    }
    if (this.lcCoinsEl) this.lcCoinsEl.textContent = String(this.save.coins);
    if (this.lcScoreEl) this.lcScoreEl.textContent = String(this.levelScore);

    if (this.lcCardsEl) {
      this.lcCardsEl.innerHTML = '';
      for (const def of POWERS) {
        const unlocked = isUnlocked(this.save, def.id);
        const equipped = this.save.equipped === def.id;
        const afford = unlocked || def.cost === 0 || this.save.coins >= def.cost;
        const state = equipped ? 'equipped' : unlocked ? 'owned' : 'locked';

        const card = document.createElement('button');
        card.type = 'button';
        card.className = 'lc-card';
        card.dataset.power = def.id;
        card.dataset.state = state;
        card.style.setProperty('--gear', def.css);
        if (!afford) card.classList.add('unaffordable');
        card.disabled = equipped || !afford;

        const label = equipped
          ? `${def.name} equipped`
          : unlocked
            ? `Equip ${def.name}`
            : afford
              ? `Unlock ${def.name} for ${def.cost} coins`
              : `${def.name} costs ${def.cost} coins`;
        card.setAttribute('aria-label', label);

        const frame = document.createElement('span');
        frame.className = 'lc-hex-frame';
        const inner = document.createElement('span');
        inner.className = 'lc-hex-inner';

        const flag = document.createElement('span');
        flag.className = 'lc-flag';
        flag.textContent = equipped ? 'EQUIPPED' : unlocked ? 'OWNED' : 'UNLOCK';
        const gear = document.createElement('span');
        gear.className = 'lc-gear';
        gear.innerHTML = powerGearIcon(def.id);
        inner.append(flag, gear);
        frame.appendChild(inner);

        const name = document.createElement('span');
        name.className = 'lc-name';
        name.textContent = def.name.toUpperCase();

        const stats = document.createElement('span');
        stats.className = 'lc-stats';
        const rows: Array<[string, number]> = [
          ['Speed', def.stats.speed],
          ['Range', def.stats.range],
          ['Damage', def.stats.damage],
        ];
        for (const [statName, value] of rows) {
          const row = document.createElement('span');
          row.className = 'lc-stat';
          const statLabel = document.createElement('span');
          statLabel.className = 'lc-stat-label';
          statLabel.textContent = statName;
          const bar = document.createElement('span');
          bar.className = 'lc-bar';
          const fill = document.createElement('i');
          fill.style.width = `${Math.max(8, Math.min(100, (value / 5) * 100))}%`;
          bar.appendChild(fill);
          row.append(statLabel, bar);
          stats.appendChild(row);
        }

        const price = document.createElement('span');
        price.className = 'lc-price';
        if (unlocked) {
          price.textContent = 'OWNED';
        } else {
          const dot = document.createElement('span');
          dot.className = 'coin-dot';
          price.append(dot, document.createTextNode(def.cost === 0 ? 'FREE' : String(def.cost)));
        }

        const cta = document.createElement('span');
        cta.className = 'lc-cta';
        cta.textContent = equipped
          ? 'EQUIPPED'
          : unlocked
            ? 'EQUIP'
            : afford
              ? def.cost === 0
                ? 'UNLOCK · FREE'
                : 'UNLOCK'
              : `NEED ${def.cost}`;

        card.append(frame, name, stats, price, cta);
        card.addEventListener('click', () => {
          if (!this.betweenLevels || !this.started || this.pendingAd) return;
          const nowUnlocked = isUnlocked(this.save, def.id);
          if (!nowUnlocked) {
            if (!buyPower(this.save, def.id)) {
              sound.clang();
              return;
            }
            equipPower(this.save, def.id);
            sound.buy();
          } else {
            if (!equipPower(this.save, def.id)) return;
            sound.ui();
          }
          this.afterPurchase();
        });
        this.lcCardsEl.appendChild(card);
      }
    }

    const claimed = this.rewardClaimed;
    if (this.lcAdBtn) {
      this.lcAdBtn.disabled = claimed || this.pendingAd;
      this.lcAdBtn.classList.toggle('claimed', claimed);
      this.lcAdBtn.setAttribute(
        'aria-label',
        claimed
          ? 'Rewarded ad bonus already claimed'
          : `Watch a rewarded ad for ${AD_REWARD_COINS} bonus coins`,
      );
    }
    if (this.lcAdMainEl) {
      this.lcAdMainEl.textContent = this.pendingAd
        ? 'LOADING…'
        : claimed
          ? `+${AD_REWARD_COINS} CLAIMED`
          : `+${AD_REWARD_COINS} COINS`;
    }
    if (this.lcAdSubEl) {
      this.lcAdSubEl.textContent = this.pendingAd
        ? 'Please wait'
        : claimed
          ? 'Bonus secured'
          : 'Watch ad?';
    }
    if (this.lcNextEl) {
      this.lcNextEl.disabled = this.pendingAd;
    }
    if (this.lcSummaryEl) {
      this.lcSummaryEl.textContent = this.summaryText;
      this.lcSummaryEl.classList.toggle('hidden', !this.summaryText);
    }
    if (this.lcModsEl) {
      this.lcModsEl.innerHTML = '';
      for (const id of this.modOffered) {
        const def = MOD_BY_ID[id];
        const picked = this.modPicked === id;
        const card = document.createElement('button');
        card.type = 'button';
        card.className = `mod-card${picked ? ' picked' : ''}`;
        card.dataset.mod = id;
        card.disabled = this.modPicked !== null;
        card.style.setProperty('--mod', def.css);
        card.setAttribute(
          'aria-label',
          picked ? `${def.name} equipped for this run` : `Pick modifier: ${def.name}. ${def.desc}`,
        );
        const name = document.createElement('span');
        name.className = 'mc-name';
        name.textContent = picked ? `${def.name.toUpperCase()} ✓` : def.name.toUpperCase();
        const desc = document.createElement('span');
        desc.className = 'mc-desc';
        desc.textContent = def.desc;
        card.append(name, desc);
        this.lcModsEl.appendChild(card);
      }
    }
    if (this.lcNextSubEl) {
      const nxt = twistForLevel(this.waves.level + 1);
      this.lcNextSubEl.textContent = `NEXT: ${nxt.name.toUpperCase()}`;
    }
    if (this.lcNoticeEl) {
      this.lcNoticeEl.textContent = this.shopNotice;
      this.lcNoticeEl.classList.toggle('hidden', !this.shopNotice);
    }
  }

  /** Touch SWAP: cycles through unlocked powers mid-run. */
  private cycleEquippedPower(): void {
    if (!this.save) return;
    const owned = POWERS.filter((p) => isUnlocked(this.save, p.id));
    if (owned.length <= 1) {
      sound.clang();
      this.floatingText(this.player.x, this.player.y - 92, 'NO OTHER GEAR', '#9feaff');
      return;
    }
    const idx = owned.findIndex((p) => p.id === this.save.equipped);
    const next = owned[(idx + 1) % owned.length];
    if (!equipPower(this.save, next.id)) return;
    this.afterPurchase();
    if (!this.betweenLevels) this.renderPowerPanel();
    sound.ui();
    this.floatingText(this.player.x, this.player.y - 92, next.name.toUpperCase(), next.css);
  }

  private renderPowerPanel(): void {
    if (this.ppBestEl) this.ppBestEl.textContent = String(this.save.highestLevel);
    if (this.ppCoinsEl) this.ppCoinsEl.textContent = String(this.save.coins);
    if (this.ppTitleEl) this.ppTitleEl.textContent = 'POWERS & UPGRADES';
    this.ppCloseEl?.classList.remove('hidden');
    if (this.ppContinueEl) {
      this.ppContinueEl.textContent = 'RESUME';
      this.ppContinueEl.disabled = false;
    }
    this.renderPowerList();
    this.renderUpgradeList();
  }

  private renderPowerList(): void {
    if (!this.ppList) return;
    this.ppList.innerHTML = '';
    for (const def of POWERS) {
      const unlocked = isUnlocked(this.save, def.id);
      const equipped = this.save.equipped === def.id;
      const afford = def.cost === 0 || this.save.coins >= def.cost;

      const card = document.createElement('div');
      card.className = `pp-card${equipped ? ' equipped' : ''}`;

      const swatch = document.createElement('div');
      swatch.className = 'pp-swatch';
      swatch.style.background = def.css;
      swatch.style.boxShadow = `0 0 10px ${def.css}`;

      const info = document.createElement('div');
      info.className = 'pp-info';
      const nameEl = document.createElement('div');
      nameEl.className = 'pp-name';
      nameEl.textContent = def.name.toUpperCase();
      nameEl.style.color = def.css;
      const descEl = document.createElement('div');
      descEl.className = 'pp-desc';
      descEl.textContent = `Tap: ${def.tapDesc} · Hold: ${def.holdDesc}`;
      info.append(nameEl, descEl);

      const costEl = document.createElement('div');
      costEl.className = 'pp-cost';
      costEl.textContent = unlocked ? 'OWNED' : def.cost === 0 ? 'FREE' : `${def.cost}`;

      const btn = document.createElement('button');
      btn.type = 'button';
      btn.className = `pp-btn${unlocked ? ' equip' : ''}`;
      if (equipped) {
        btn.textContent = 'EQUIPPED';
        btn.disabled = true;
      } else if (unlocked) {
        btn.textContent = 'EQUIP';
      } else if (afford) {
        btn.textContent = 'UNLOCK';
      } else {
        btn.textContent = 'LOCKED';
        btn.disabled = true;
      }
      btn.addEventListener('click', () => {
        if (!unlocked) {
          if (!buyPower(this.save, def.id)) return;
          equipPower(this.save, def.id);
          sound.buy();
        } else {
          if (!equipPower(this.save, def.id)) return;
          sound.ui();
        }
        this.afterPurchase();
        this.renderPowerPanel();
      });

      card.append(swatch, info, costEl, btn);
      this.ppList.appendChild(card);
    }
  }

  private upgradeDesc(id: UpgradeId, lv: number): string {
    const cur = upgradeValue(id, lv);
    const maxed = lv >= UPGRADE_BY_ID[id].maxLevel;
    const next = maxed ? cur : upgradeValue(id, lv + 1);
    if (id === 'damage') {
      const a = Math.round((cur - 1) * 100);
      return maxed
        ? `Melee & powers: +${a}% damage (max)`
        : `Melee & powers: +${a}% → +${Math.round((next - 1) * 100)}% damage`;
    }
    if (id === 'maxHp') {
      return maxed
        ? `${Math.round(cur)} max HP (max)`
        : `${Math.round(cur)} → ${Math.round(next)} max HP`;
    }
    return maxed
      ? `${Math.round(cur)}px coin pickup radius (max)`
      : `${Math.round(cur)} → ${Math.round(next)}px coin pickup radius`;
  }

  private renderUpgradeList(): void {
    if (!this.ppUpgradesEl) return;
    this.ppUpgradesEl.innerHTML = '';
    for (const def of UPGRADES) {
      const lv = this.save.upgrades[def.id] ?? 0;
      const maxed = lv >= def.maxLevel;
      const cost = upgradeCost(def.id, lv);
      const afford = !maxed && this.save.coins >= cost;

      const row = document.createElement('div');
      row.className = 'pp-upg';

      const swatch = document.createElement('div');
      swatch.className = 'pp-swatch';
      swatch.style.background = def.css;
      swatch.style.boxShadow = `0 0 10px ${def.css}`;

      const info = document.createElement('div');
      info.className = 'pp-info';
      const nameEl = document.createElement('div');
      nameEl.className = 'pp-name';
      nameEl.style.color = def.css;
      nameEl.textContent = def.name.toUpperCase();
      const lvEl = document.createElement('span');
      lvEl.className = 'pp-lv';
      lvEl.textContent = `LV ${lv}/${def.maxLevel}`;
      nameEl.appendChild(lvEl);

      const descEl = document.createElement('div');
      descEl.className = 'pp-desc';
      descEl.textContent = this.upgradeDesc(def.id, lv);

      const pips = document.createElement('div');
      pips.className = 'pp-pips';
      pips.style.setProperty('--pip', def.css);
      for (let i = 0; i < def.maxLevel; i++) {
        const pip = document.createElement('i');
        if (i < lv) pip.className = 'on';
        pips.appendChild(pip);
      }
      info.append(nameEl, descEl, pips);

      const costEl = document.createElement('div');
      costEl.className = 'pp-cost';
      costEl.textContent = maxed ? 'MAX' : `${cost}`;

      const btn = document.createElement('button');
      btn.type = 'button';
      btn.className = `pp-btn${afford ? ' buy' : ''}`;
      btn.textContent = maxed ? 'MAXED' : 'UPGRADE';
      btn.disabled = maxed || !afford;
      btn.addEventListener('click', () => {
        if (!buyUpgrade(this.save, def.id)) return;
        this.afterPurchase();
        this.applyUpgrades(def.id === 'maxHp');
        sound.buy();
        this.renderPowerPanel();
      });

      row.append(swatch, info, costEl, btn);
      this.ppUpgradesEl.appendChild(row);
    }
  }

  private updatePowerHud(): void {
    const id = this.effPower;
    const def = POWER_BY_ID[id];
    const txt = `${def.name.toUpperCase()}${this.trial ? ' ·TRIAL' : ''}`;
    if (txt !== this.lastHudName) {
      this.lastHudName = txt;
      if (this.powerNameEl) {
        this.powerNameEl.textContent = txt;
        this.powerNameEl.style.color = def.css;
        this.powerNameEl.style.textShadow = `0 0 12px ${def.css}`;
      }
      if (this.powerIcoEl) {
        this.powerIcoEl.style.color = def.css;
        this.powerIcoEl.style.boxShadow = `0 0 14px ${def.css}, inset 0 0 6px ${def.css}`;
        this.powerIcoEl.style.borderColor = def.css;
      }
    }
    const cd = Math.max(this.cds.tap, this.cds.hold);
    let base = this.powerHintCache[id];
    if (base === undefined) {
      base = POWER_HINTS[id];
      this.powerHintCache[id] = base;
    }
    if (cd > 0) {
      // Overdrive refunds cooldowns completely, so hide the stale CD readout.
      if (this.director?.powerFree) {
        this.cds.tap = 0;
        this.cds.hold = 0;
      }
    }
    const cdNow = Math.max(this.cds.tap, this.cds.hold);
    const hint = cdNow > 0 ? `${base} · CD ${cdNow.toFixed(1)}s` : base;
    if (hint !== this.lastHudHint) {
      this.lastHudHint = hint;
      if (this.powerHintEl) this.powerHintEl.textContent = hint;
    }
  }

  private updateHpHud(): void {
    if (!this.hpFill) return;
    const text = `${Math.ceil(Math.max(0, this.player.hp))}/${this.player.maxHp}`;
    if (text !== this.lastHpText) {
      this.lastHpText = text;
      if (this.hpTextEl) this.hpTextEl.textContent = text;
    }
    const pct = Math.max(
      0,
      Math.min(100, Math.ceil((this.player.hp / this.player.maxHp) * 100)),
    );
    if (pct !== this.lastHpPct) {
      this.lastHpPct = pct;
      this.hpFill.style.width = `${pct}%`;
      this.hpFill.style.background =
        pct > 50
          ? 'linear-gradient(90deg, #2ee6ff, #3dff9e)'
          : pct > 25
            ? 'linear-gradient(90deg, #ffd34d, #ffb35c)'
            : 'linear-gradient(90deg, #ff4d6d, #ff7a3c)';
    }
    this.updateWorldHpBar(pct);
  }

  /** Keeps the lightweight two-rectangle HP bar glued above the hero's head. */
  private updateWorldHpBar(pct: number): void {
    if (!this.worldHpBg || !this.worldHpFill) return;
    const show =
      !!this.started &&
      !this.gameOver &&
      !this.paused &&
      !this.betweenLevels;
    this.worldHpBg.setVisible(show);
    this.worldHpFill.setVisible(show);
    if (!show) return;
    const x = Math.round(this.player.x);
    const y = Math.round(this.player.y - 68);
    const innerW = 48;
    const fillW = Math.max(0.001, (innerW * pct) / 100);
    this.worldHpBg.setPosition(x, y);
    this.worldHpFill.setPosition(x - innerW / 2 + fillW / 2, y);
    this.worldHpFill.setDisplaySize(fillW, 5);
    this.worldHpFill.setFillStyle(
      pct > 50 ? 0x3dff9e : pct > 25 ? 0xffd34d : 0xff5c6c,
      1,
    );
  }

  private floatingText(x: number, y: number, text: string, color: string): void {
    const t = this.add
      .text(x, y, text, {
        fontFamily: 'system-ui, sans-serif',
        fontSize: '20px',
        fontStyle: 'bold',
        color,
        stroke: '#000000',
        strokeThickness: 3,
      })
      .setOrigin(0.5)
      .setDepth(50);
    this.fxGroup?.add(t);
    this.tweens.add({
      targets: t,
      y: y - 46,
      alpha: 0,
      duration: 650,
      ease: 'Cubic.easeOut',
      onComplete: () => t.destroy(),
    });
  }

  private spawnOrb(x: number, y: number, vx: number, vy: number, tint: number, dmg: number): void {
    const orb = new Orb(this, x, y, vx, vy, tint, dmg);
    orb.collider = this.physics.add.collider(orb, this.solids);
    this.orbs.push(orb);
  }

  /** Coins granted per collected coin pickup (Overdrive / Gold Rush / Coin Rain). */
  private coinPickupValue(): number {
    const base = this.director?.coinWorth ?? 1;
    const gold = this.evRun?.id === 'goldrush' ? 2 : 1;
    return Math.max(1, Math.round(base * gold));
  }

  private onEnemyKilled(e: Enemy): void {
    sound.enemyDie();
    this.killsThisLevel++;
    this.addObjStat('kills');
    const byWeapon = this.weaponDealt.has(e);
    if (byWeapon) {
      this.weaponKills++;
      this.addObjStat('weaponKills');
    }
    const d = this.director;
    d?.onKill(e.kind, this.directorHost);
    this.addStyleFor(byWeapon ? 8 : 4);
    const scoreBase: Record<string, number> = {
      brawler: 10,
      brute: 25,
      caster: 15,
      striker: 15,
      summoner: 20,
      construct: 10,
      boss: 100,
    };
    const frenzyMul = this.frenzyEventT > 0 ? 2 : 1;
    const odMul = d?.odActive ? 1.5 : 1;
    this.addScore(Math.round((scoreBase[e.kind] ?? 10) * frenzyMul * odMul));
    // Pit deaths happen deep below the floor; drop their coins at the pit rim
    // on the nearest solid ledge and scatter them away from the hole so the
    // reward is never lost to the abyss.
    const pitDeath = !this.hasGroundAt(e.x) && e.y > GROUND_TOP + 30;
    const sx = this.safeGroundX(e.x, pitDeath ? 78 : 26);
    const sy = Math.min(e.y, this.groundTopAt(sx) - 34);
    const away = pitDeath ? Math.sign(sx - e.x) || 1 : 0;
    this.sparksHit.explode(16, sx, sy - 10);
    const counts: Record<string, number> = {
      brawler: 2,
      brute: 4,
      caster: 3,
      striker: 3,
      summoner: 4,
      construct: 1,
      boss: 10,
    };
    let base = counts[e.kind] ?? 2;
    if (e.elite) base = Math.round(base * 2.2);
    if (e === this.supplyTarget) {
      this.supplyTarget = null;
      base += 10;
      const wid = randomWeaponId(this.player.weaponId);
      this.spawnWeaponPickup(sx, sy - 40, wid, Phaser.Math.Between(-90, 90), -320, 0.3, 0.6);
      this.showToast('PIÑATA SMASHED', 'COIN BURST + RELIC DROP', '#ffd34d');
    }
    if (e === this.bountyTarget) {
      this.bountyTarget = null;
      this.grantCoins(30);
      this.addScore(120);
      this.showToast('BOUNTY CLAIMED', '+30 COINS · +120 SCORE', '#3dff9e');
      fxRing(this, this.fxGroup, sx, sy - 20, 14, 110, 0x3dff9e, 5, 340, 0.9);
    }
    if (e === this.twistBoss) {
      this.twistBoss = null;
      if (this.setPiece?.def.id === 'twistedRematch') {
        this.setPiece.done = true;
        this.grantCoins(60);
        this.addScore(400);
        this.showToast('TWISTED REMATCH WON', '+60 COINS · +400 SCORE', '#ff5ce1');
      }
    }
    if (e.kind === 'boss' && this.twistBoss === e) this.twistBoss = null;
    // Scale kill drops by difficulty; carry fractions so averages stay exact.
    this.coinCarry += base * this.coinMul;
    const n = Math.floor(this.coinCarry + 1e-6);
    this.coinCarry = Math.max(0, this.coinCarry - n);
    for (let i = 0; i < n; i++) {
      const vx =
        away !== 0
          ? away * Phaser.Math.Between(50, 150)
          : Phaser.Math.Between(-160, 160);
      this.spawnCoinAt(
        sx + (away !== 0 ? away * Phaser.Math.Between(0, 14) : 0) + Phaser.Math.Between(-12, 12),
        sy - 20 - Math.random() * 30,
        vx,
        pitDeath
          ? Phaser.Math.Between(-300, -190)
          : Phaser.Math.Between(-320, -120),
      );
    }
    if (e.elite) {
      this.grantCoins(12);
      this.floatingText(sx, sy - 68, 'GIANT LOOT +12', '#ffd34d');
    }
  }

  /** Small helper so kills award style without touching Overdrive checks. */
  private addStyleFor(points: number): void {
    this.director?.addStyle(points, this.directorHost);
  }

  private setupQA(): void {
    this.qaEl = document.getElementById('qa-overlay');
    this.qaEl?.classList.remove('hidden');
    this.qaGfx = this.add.graphics().setDepth(100);
  }

  /**
   * Combo slashes: light hits read cool cyan with a slightly different arc,
   * while the heavy finisher is a thick molten double-swing trailing ghost
   * afterimages of the hero's silhouette.
   */
  private spawnSlash(): void {
    const p = this.player;
    const wDef = p.weaponDef;
    const wSwing = p.currentSwing;
    if (wDef && wSwing) {
      this.spawnWeaponSwingFx(wDef, wSwing, p.attackDir);
      return;
    }
    const heavy = p.attackHeavy;
    const combo = p.comboIndex;
    if (heavy) {
      // Ghost afterimages of the finisher pose (silhouette echo).
      for (let gI = 0; gI < 2; gI++) {
        const ghost = this.add
          .image(
            p.x + p.attackDir * (26 + gI * 26),
            p.y - 6,
            p.texture.key,
          )
          .setDepth(6.6 - gI * 0.1)
          .setFlipX(p.flipX)
          .setTint(0xffa040)
          .setAlpha(0.34 - gI * 0.1)
          .setBlendMode(Phaser.BlendModes.ADD)
          .setScale(p.scaleX, p.scaleY);
        this.fxGroup?.add(ghost);
        this.tweens.add({
          targets: ghost,
          x: ghost.x + p.attackDir * (36 + gI * 18),
          alpha: 0,
          scaleX: p.scaleX * 1.12,
          duration: 220 + gI * 50,
          delay: gI * 40,
          ease: 'Cubic.easeOut',
          onComplete: () => ghost.destroy(),
        });
      }
      // Shock-ring pop at the point of impact range.
      const pop = this.add
        .image(p.x + p.attackDir * 72, p.y - 16, 'rim-glow')
        .setDepth(6.8)
        .setTint(0xffa040)
        .setBlendMode(Phaser.BlendModes.ADD)
        .setAlpha(0.75)
        .setScale(0.5, 1.1)
        .setFlipX(p.attackDir < 0);
      this.fxGroup?.add(pop);
      this.tweens.add({
        targets: pop,
        scaleX: 1.35,
        scaleY: 1.75,
        alpha: 0,
        duration: 240,
        ease: 'Cubic.easeOut',
        onComplete: () => pop.destroy(),
      });
    }
    const tint =
      heavy ? 0xffa040 : combo === 1 ? 0x7df9ff : 0x9fe8ff;
    const img = this.add
      .image(p.x + p.attackDir * 48, p.y - 18, 'slash')
      .setDepth(7)
      .setFlipX(p.attackDir < 0)
      .setTint(tint)
      .setScale(heavy ? 1.55 : combo === 1 ? 1.08 : 0.95)
      .setAlpha(0.95)
      .setAngle(p.attackDir * (combo === 1 ? 12 : -18));
    this.fxGroup?.add(img);
    this.tweens.add({
      targets: img,
      alpha: 0,
      scale: heavy ? 2.1 : 1.6,
      angle: `+=${p.attackDir * 40}`,
      x: img.x + p.attackDir * 60,
      duration: heavy ? 170 : 140,
      ease: 'Cubic.easeOut',
      onComplete: () => img.destroy(),
    });
    if (heavy) {
      // Second offset arc for the finisher's double-swing mass.
      const img2 = this.add
        .image(p.x + p.attackDir * 34, p.y - 30, 'slash')
        .setDepth(6.9)
        .setFlipX(p.attackDir < 0)
        .setTint(0xffe14d)
        .setScale(1.2)
        .setAlpha(0.8)
        .setAngle(p.attackDir * 14);
      this.fxGroup?.add(img2);
      this.tweens.add({
        targets: img2,
        alpha: 0,
        scale: 1.8,
        angle: `+=${p.attackDir * -30}`,
        x: img2.x + p.attackDir * 44,
        duration: 190,
        delay: 30,
        ease: 'Cubic.easeOut',
        onComplete: () => img2.destroy(),
      });
      const spark = this.add
        .image(p.x + p.attackDir * 78, p.y - 20, 'rim-glow')
        .setDepth(6.7)
        .setTint(0xffe14d)
        .setBlendMode(Phaser.BlendModes.ADD)
        .setAlpha(0.6)
        .setScale(0.55, 0.55);
      this.fxGroup?.add(spark);
      this.tweens.add({
        targets: spark,
        angle: 90,
        scaleX: 1.5,
        scaleY: 1.5,
        alpha: 0,
        duration: 210,
        ease: 'Cubic.easeOut',
        onComplete: () => spark.destroy(),
      });
    }
  }

  private qaHotkeys(): void {
    if (this.justDown(this.kQ1)) {
      const kinds = ['brawler', 'brute', 'caster', 'striker', 'summoner', 'boss'] as const;
      kinds.forEach((k, i) => {
        const x = Phaser.Math.Clamp(
          this.player.x + (i - 2.5) * 100,
          340,
          ARENA_W - 340,
        );
        this.waves.spawnEnemy(k, x);
      });
    }
    if (this.justDown(this.kQ2)) {
      const seg =
        this.waves.segments.find((s) => !s.cleared) ??
        this.waves.segments[this.waves.segments.length - 1];
      if (seg) {
        this.player.x = seg.x0 + 80;
        this.player.setVelocity(0, 0);
      }
    }
    if (this.justDown(this.kQ3)) {
      this.player.cheatInvincible = !this.player.cheatInvincible;
    }
  }

  private qaFrame = 0;

  private drawQA(): void {
    if (!qaMode || !this.qaGfx) return;
    const g = this.qaGfx;
    g.clear();
    this.qaFrame++;
    const updateText = this.qaFrame % 6 === 0;

    const pb = this.player.body as Phaser.Physics.Arcade.Body;
    g.lineStyle(2, 0x39ff88);
    g.strokeRect(pb.x, pb.y, pb.width, pb.height);

    if (this.player.attackActive) {
      g.fillStyle(0xffe14d, 0.18);
      g.fillRect(
        this.player.attackDir > 0 ? this.player.x : this.player.x - 110,
        this.player.y - 60,
        110,
        110,
      );
      g.lineStyle(2, 0xffe14d, 0.8);
      g.strokeRect(
        this.player.attackDir > 0 ? this.player.x : this.player.x - 110,
        this.player.y - 60,
        110,
        110,
      );
    }

    const kindColors: Record<string, number> = {
      brawler: 0xffab7a,
      brute: 0xff7d7d,
      caster: 0xd9a7ff,
      striker: 0x7df9ff,
      summoner: 0xff8cff,
      construct: 0xc7b3ff,
      boss: 0xffc766,
    };
    for (const e of this.waves.enemies) {
      const b = e.body as Phaser.Physics.Arcade.Body;
      g.lineStyle(2, kindColors[e.kind] ?? 0xffffff);
      g.strokeRect(b.x, b.y, b.width, b.height);
      g.fillStyle(kindColors[e.kind] ?? 0xffffff, 0.12);
      g.fillRect(b.x, b.y, b.width, b.height);
    }

    for (const orb of this.orbs) {
      g.fillStyle(0xd9a7ff, 0.4);
      g.fillCircle(orb.x, orb.y, 10);
    }

    if (this.qaEl && updateText) {
      const alive = this.waves.enemies.filter((e) => !e.dead);
      const seg =
        this.waves.current >= 0 ? this.waves.segments[this.waves.current] : null;
      const eList = alive
        .slice(0, 8)
        .map((e) => `${e.kind}:${e.aiState}${e.kind === 'boss' ? `:P${e.bossPhase}` : ''}`)
        .join(' ');
      this.qaEl.textContent =
        `LV ${this.waves.level} | ${this.plan.theme.name.toUpperCase()} #${this.plan.layoutHash}` +
        ` | seg ${this.waves.current + 1}/${this.waves.segments.length}` +
        ` | alive ${alive.length} | inv ${this.player.cheatInvincible ? 'ON' : 'off'}` +
        `\nDIFF ${this.save.difficulty.toUpperCase()} (hp×${DIFFICULTY_BY_ID[this.save.difficulty].hpMul} rate×${DIFFICULTY_BY_ID[this.save.difficulty].attackRate} coin×${this.coinMul})` +
        ` | power ${this.effPower}${this.trial ? '*' : ''} | shield ${this.player.shieldT.toFixed(1)} | zoom ${this.cameras.main.zoom.toFixed(2)}` +
        `\nPLAT ${this.plan.platforms.length} MOV ${this.plan.movers.length} HAZ ${this.plan.hazards.length}` +
        ` PAD ${this.plan.pads.length} CRATE ${this.crates.filter((c) => !c.dead).length}/${this.plan.crates.length}` +
        ` | arena ${this.plan.bossArena ? `${this.plan.bossArena.style}:${this.plan.bossArena.name}` : '—'}` +
        `\nPIT ${this.plan.pits.length} (bridge ${this.plan.bridges.length}) BRIDGE ${this.plan.bridges.length}` +
        ` SPAN ${this.plan.groundSpans.length} AIR ${this.plan.alcoves.length}` +
        `\nBAR ${this.barricades.filter((b) => !b.dead).length}/${this.plan.barricades.length}` +
        ` BRL ${this.barrels.filter((b) => !b.dead).length}/${this.plan.barrels.length}` +
        ` CRUSH ${this.crusherRuntimes.length} | FALLS ${this.pitFalls} BREAKS ${this.propBreaks}` +
        ` | BAY ${this.plan.extraction.mode}@${this.plan.extraction.floorY} lift ${this.plan.extraction.liftX}` +
        `\nREACH ${this.plan.report.ok ? 'OK' : 'FAIL'} rise ${this.plan.report.maxRise} gap ${this.plan.report.maxBaseGap}` +
        `\nP ${this.player.debugInfo()} @(${Math.round(this.player.x)},${Math.round(this.player.y)})` +
        `\nCHAOS ${this.director?.debugState() ?? 'off'} | weapon ${this.player.weaponId ?? 'none'}:${this.player.weaponHits}/${Math.ceil(this.player.weaponLife)} | mods ${this.runMods.join(',') || 'none'}` +
        ` | obj ${this.objectives.map((o) => `${o.def.id}:${Math.min(o.def.goal, this.objStats[o.def.stat] ?? 0)}/${o.def.goal}${o.done ? '✓' : ''}`).join(' ')}` +
        ` | setPiece ${this.setPiece ? `${this.setPiece.def.id}:${this.setPiece.stage}${this.setPiece.done ? ':done' : ''}` : 'none'}` +
        `\nE ${eList}` +
        (seg ? `\nsegHP pending ${seg.pending.length} spawned ${seg.spawned.length}` : '');
    }
  }

  private updateBossBar(): void {
    if (!this.bossBar || !this.bossFill) return;
    const boss = this.waves.enemies.find((e) => e.kind === 'boss' && !e.dead);
    if (boss) {
      if (!this.bossShown) {
        this.bossShown = true;
        this.bossBar.classList.remove('hidden');
        this.lastBossPct = -1;
        this.lastBossPhase = -1;
      }
      const phase = Phaser.Math.Clamp(boss.bossPhase || 1, 1, 3);
      if (phase !== this.lastBossPhase) {
        this.lastBossPhase = phase;
        if (this.bossLabelEl) {
          this.bossLabelEl.textContent = `MINI-BOSS · PHASE ${phase}/3`;
        }
        this.bossPips.forEach((pip, i) => pip.classList.toggle('on', i < phase));
        const fills = [
          'linear-gradient(90deg, #ff7a3c, #ffc766)',
          'linear-gradient(90deg, #ff5c5c, #ff9a3d)',
          'linear-gradient(90deg, #ff2e63, #ff7a3c)',
        ];
        this.bossFill.style.background = fills[phase - 1];
        this.bossBar.dataset.phase = String(phase);
      }
      const pct = Math.max(
        0,
        Math.round((boss.hp / boss.maxHp) * 1000) / 10,
      );
      if (pct !== this.lastBossPct) {
        this.lastBossPct = pct;
        this.bossFill.style.width = `${pct}%`;
      }
    } else if (this.bossShown) {
      this.resetBossBar();
    }
  }

  /** Hides the mini-boss bar and restores its phase-1 label/pips for the next fight. */
  private resetBossBar(): void {
    this.bossShown = false;
    this.lastBossPct = -1;
    this.lastBossPhase = -1;
    if (this.bossLabelEl) this.bossLabelEl.textContent = 'MINI-BOSS · PHASE 1/3';
    this.bossPips.forEach((pip, i) => pip.classList.toggle('on', i === 0));
    if (this.bossFill) this.bossFill.style.background = '';
    if (this.bossBar) {
      delete this.bossBar.dataset.phase;
      this.bossBar.classList.add('hidden');
    }
  }

  /* ====================================================================== *
   *  RELIC WEAPONS (Phase 1) — pickups shared by hero and enemies
   * ====================================================================== */

  private spawnWeaponPickup(
    x: number,
    y: number,
    id: WeaponId,
    vx = 0,
    vy = -220,
    heroLock = 0,
    enemyLock = 0,
  ): void {
    if (this.weaponPickups.length >= 6) {
      const old = this.weaponPickups.shift();
      if (old) this.removeWeaponPickup(old);
    }
    const pk = new WeaponPickup(this, x, y, id, vx, vy, heroLock, enemyLock);
    pk.collider = this.physics.add.collider(pk, this.solids);
    this.weaponPickups.push(pk);
    const def = WEAPON_BY_ID[id];
    fxRing(this, this.fxGroup, x, y, 8, 44, def.color, 4, 260, 0.9);
    fxFlash(this, this.fxGroup, x, y, def.color, 0.6, 1.8, 240, 0.8);
  }

  private removeWeaponPickup(pk: WeaponPickup): void {
    pk.collider?.destroy();
    pk.collider = undefined;
    this.weaponPickupColliders.delete(pk);
    pk.destroyPickup();
  }

  private clearWeaponPickups(): void {
    for (const pk of this.weaponPickups) {
      pk.collider?.destroy();
      pk.collider = undefined;
      pk.destroy();
    }
    this.weaponPickups = [];
    this.weaponPickupColliders.clear();
  }

  private updateWeaponPickups(dt: number): void {
    const p = this.player;
    for (let i = this.weaponPickups.length - 1; i >= 0; i--) {
      const pk = this.weaponPickups[i];
      const gone = pk.updatePickup(dt);
      if (gone || pk.dead) {
        this.weaponPickups.splice(i, 1);
        this.removeWeaponPickup(pk);
        continue;
      }
      // Hero auto-pickup: walking over while armed swaps (old pops back out).
      if (
        pk.heroLock <= 0 &&
        Math.abs(p.x - pk.x) < 42 &&
        Math.abs(p.y - pk.y) < 78
      ) {
        const incoming = pk.weaponId;
        const old = p.weaponId;
        if (old === incoming && p.weaponHits >= WEAPON_BY_ID[incoming].maxHits) {
          continue;
        }
        const px = pk.x;
        const py = pk.y;
        this.weaponPickups.splice(i, 1);
        this.removeWeaponPickup(pk);
        if (old) {
          const away = Math.sign(px - p.x) || -p.facingDir;
          this.spawnWeaponPickup(px, py - 16, old, away * 150, -300, 1.2, 0.35);
        }
        p.equipWeapon(incoming);
        p.weaponInfinite = this.director?.weaponInfinite ?? false;
        if (p.weaponInfinite) p.weaponLife = WEAPON_BY_ID[incoming].life;
        const def = WEAPON_BY_ID[incoming];
        this.floatingText(p.x, p.y - 100, `${def.name.toUpperCase()} READY`, def.css);
        sound.ui();
        fxRing(this, this.fxGroup, px, py, 10, 64, def.color, 4, 260, 0.9);
        fxBurst(this, this.fxGroup, px, py, def.color, 8, 46, 0.4);
        this.lastWeaponId = incoming;
        this.lastWeaponSerial = p.weaponSerial;
        this.lastWeaponHud = '';
        this.updateWeaponHud();
        continue;
      }
      // Enemies grab an unclaimed relic off the ground (max one per frame).
      if (pk.enemyLock <= 0) {
        for (const e of [...this.waves.enemies]) {
          if (e.dead || e.weaponId || !e.canWieldWeapon()) continue;
          if (Math.abs(e.x - pk.x) > 36 || Math.abs(e.y - pk.y) > 86) continue;
          e.giveWeapon(pk.weaponId);
          const def = WEAPON_BY_ID[pk.weaponId];
          this.floatingText(e.x, e.y - 86, 'ARMED', def.css);
          fxRing(this, this.fxGroup, pk.x, pk.y, 8, 54, def.color, 3, 240, 0.9);
          this.weaponPickups.splice(i, 1);
          this.removeWeaponPickup(pk);
          break;
        }
      }
    }
  }

  /** Weapon durability exhausted or timer ran out: break FX + HUD refresh. */
  private syncWeaponState(): void {
    const p = this.player;
    if (p.weaponSerial === this.lastWeaponSerial) return;
    const prevId = this.lastWeaponId;
    this.lastWeaponSerial = p.weaponSerial;
    this.lastWeaponId = p.weaponId;
    if (prevId && !p.weaponId) {
      const def = WEAPON_BY_ID[prevId];
      fxBurst(this, this.fxGroup, p.x, p.y - 24, def.color, 12, 70, 0.5, 380);
      fxRing(this, this.fxGroup, p.x, p.y - 24, 14, 74, def.color, 4, 280, 0.9);
      this.floatingText(p.x, p.y - 98, `${def.name.toUpperCase()} BROKE`, def.css);
      sound.clang();
      this.cameras.main.shake(70, 0.0025);
    }
    this.lastWeaponHud = '';
    this.updateWeaponHud();
  }

  private updateWeaponHud(): void {
    const el = this.weaponHudEl;
    if (!el) return;
    const p = this.player;
    const id = p.weaponId;
    if (!id) {
      if (!el.classList.contains('hidden')) el.classList.add('hidden');
      this.lastWeaponHud = '';
      return;
    }
    const def = WEAPON_BY_ID[id];
    const inf = p.weaponInfinite || (this.director?.weaponInfinite ?? false);
    const hits = inf ? '9' : String(Math.max(0, p.weaponHits));
    const key = `${id}:${inf ? 'inf' : p.weaponHits}:${inf ? 0 : Math.ceil(p.weaponLife)}`;
    if (key === this.lastWeaponHud) return;
    this.lastWeaponHud = key;
    el.classList.remove('hidden');
    if (this.weaponNameEl) {
      this.weaponNameEl.textContent = inf
        ? `${def.name.toUpperCase()} · OVERDRIVE`
        : def.name.toUpperCase();
      this.weaponNameEl.style.color = def.css;
    }
    if (this.weaponPipsEl) {
      this.weaponPipsEl.textContent = inf
        ? 'INFINITE RELIC'
        : `${hits} HITS · ${Math.max(0, Math.ceil(p.weaponLife))}s`;
    }
    if (this.weaponIcoEl) this.weaponIcoEl.style.color = def.css;
    el.classList.toggle('low', !inf && p.weaponHits <= 3);
  }

  /** Beastly grasp: one melee copy of `takeHit` for weapon breaking / death hooks. */
  onEnemySpawned(e: Enemy): void {
    if (!this.director || !this.waves) return;
    if (e.kind === 'boss') return;
    if (this.frenzyEventT > 0) e.setFrenzy(1.35);
    if (this.evRun?.id === 'frenzy') e.setFrenzy(1.35);
    if (e.dead || e.weaponId || !e.canWieldWeapon()) return;
    const lv = this.director.level;
    const cap = lv >= 8 ? 3 : lv >= 4 ? 2 : lv >= 2 ? 1 : 0;
    if (cap <= 0) return;
    const armed = this.waves.enemies.reduce(
      (n, x) => n + (!x.dead && x.weaponId ? 1 : 0),
      0,
    );
    if (armed >= cap) return;
    const chance = e.kind === 'brawler' ? 0.3 : e.kind === 'brute' ? 0.5 : 0.46;
    if (Math.random() > chance) return;
    e.giveWeapon(randomWeaponId(this.player.weaponId));
    const wid = e.weaponId as WeaponId | null;
    if (!wid) return;
    const def = WEAPON_BY_ID[wid];
    fxRing(this, this.fxGroup, e.x, e.y - 24, 10, 62, def.color, 3, 320, 0.8);
    fxFlash(this, this.fxGroup, e.x, e.y - 24, def.color, 0.3, 1.0, 260, 0.6);
  }

  /** Enemy relic swing / slam / throw / drop / break FX from Enemy AI. */
  private onEnemyWeaponFx(
    e: Enemy,
    event: 'windup' | 'swing' | 'slam' | 'throw' | 'drop' | 'break',
    weaponId: WeaponId,
    dir: number,
  ): void {
    const def = WEAPON_BY_ID[weaponId];
    const cx = e.x;
    const cy = e.y - 26;
    if (event === 'windup') {
      fxFlash(this, this.fxGroup, cx + dir * 22, cy, def.color, 0.3, 1.0, 300, 0.7);
      fxRing(this, this.fxGroup, cx + dir * 22, cy, 6, 34, def.color, 3, 320, 0.8);
      return;
    }
    if (event === 'swing') {
      const r = weaponId === 'katana' ? 70 : weaponId === 'maul' ? 82 : 88;
      const w = weaponId === 'maul' ? 9 : 6;
      if (dir >= 0) {
        fxArc(this, this.fxGroup, cx + 8, cy, r, -1.15, 0.95, def.color, w, 210, 22, false);
      } else {
        fxArc(this, this.fxGroup, cx - 8, cy, r, Math.PI - 0.95, Math.PI + 1.15, def.color, w, 210, 22, false);
      }
      fxFlash(this, this.fxGroup, cx + dir * 46, cy, def.color, 0.4, 1.2, 180, 0.7);
      sound.swing();
      return;
    }
    if (event === 'slam') {
      const gy = this.groundTopAt(cx);
      const r = weaponId === 'maul' ? 120 : 84;
      fxRing(this, this.fxGroup, cx + dir * 30, gy - 6, 10, r, def.color, 5, 300, 0.95, 0.32);
      fxRing(this, this.fxGroup, cx + dir * 30, gy - 6, 6, r * 0.6, 0xffffff, 3, 220, 0.8, 0.32);
      fxBurst(this, this.fxGroup, cx + dir * 30, gy - 10, def.color, 8, 64, 0.45, 300);
      this.dust.explode(8, cx + dir * 30, gy - 4);
      this.cameras.main.shake(110, 0.004);
      sound.hammer();
      return;
    }
    if (event === 'throw') {
      fxFlash(this, this.fxGroup, cx + dir * 26, cy, def.color, 0.4, 1.2, 200, 0.8);
      sound.swing();
      return;
    }
    if (event === 'drop') {
      this.spawnWeaponPickup(cx, cy, weaponId, dir * 90, -240, 0.15, 1.15);
      this.floatingText(cx, cy - 54, 'DISARMED!', def.css);
      return;
    }
    // break
    fxBurst(this, this.fxGroup, cx + dir * 20, cy, def.color, 10, 58, 0.45, 340);
    fxRing(this, this.fxGroup, cx + dir * 20, cy, 8, 52, def.color, 3, 260, 0.9);
    this.floatingText(cx, cy - 54, 'RELIC SHATTERED', def.css);
    sound.clang();
  }

  private spawnEnemyShot(
    kind: 'disc' | 'crescent',
    x: number,
    y: number,
    dir: number,
    owner: Enemy,
    weaponId: WeaponId,
  ): void {
    const def = WEAPON_BY_ID[weaponId];
    const img =
      kind === 'disc'
        ? this.add.image(x, y, 'wp-chakram').setDepth(7).setScale(0.74)
        : this.add
            .image(x, y, 'slash')
            .setDepth(7)
            .setScale(0.46)
            .setTint(def.color)
            .setBlendMode(Phaser.BlendModes.ADD)
            .setFlipX(dir < 0);
    const shot: EnemyShot = {
      kind,
      img,
      owner,
      weaponId,
      x,
      y,
      dir,
      speed: kind === 'disc' ? 520 : 640,
      range: kind === 'disc' ? 340 : 560,
      travelled: 0,
      dmg: owner.shotDmg * (kind === 'disc' ? 1 : 0.85),
      heavy: kind === 'disc',
      t: kind === 'disc' ? 4.6 : 2.2,
      pass: 0,
      lastHitId: -1,
      returning: false,
      dead: false,
    };
    this.enemyShots.push(shot);
    fxFlash(this, this.fxGroup, x, y, def.color, 0.4, 1.1, 180, 0.7);
  }

  private clearEnemyShots(): void {
    for (const s of this.enemyShots) s.img.destroy();
    this.enemyShots = [];
  }

  private updateEnemyShots(dt: number): void {
    const p = this.player;
    for (let i = this.enemyShots.length - 1; i >= 0; i--) {
      const s = this.enemyShots[i];
      s.t -= dt;
      if (s.kind === 'disc') {
        if (!s.returning) {
          s.x += s.dir * s.speed * dt;
          s.travelled += s.speed * dt;
          if (s.travelled >= s.range) {
            s.returning = true;
            s.pass++;
          }
        } else {
          const dx = s.owner.x - s.x;
          const dy = s.owner.y - 24 - s.y;
          const d = Math.hypot(dx, dy) || 1;
          s.x += (dx / d) * s.speed * 1.2 * dt;
          s.y += (dy / d) * s.speed * 1.2 * dt;
          if (d < 30 || s.owner.dead || s.owner.weaponId !== s.weaponId) s.dead = true;
        }
        s.img.setPosition(s.x, s.y).setAngle(s.img.angle + (s.returning ? -1000 : 1000) * dt);
      } else {
        s.x += s.dir * s.speed * dt;
        s.travelled += s.speed * dt;
        s.img.setPosition(s.x, s.y).setAlpha(Math.max(0.3, 1 - s.travelled / s.range));
        if (s.travelled >= s.range) s.dead = true;
      }
      if (
        !s.dead &&
        s.lastHitId !== s.pass &&
        !p.isInvulnerable() &&
        Math.abs(p.x - s.x) < 28 &&
        Math.abs(p.y - 30 - s.y) < 54
      ) {
        s.lastHitId = s.pass;
        const dmg = Math.max(4, Math.round(s.dmg));
        p.hurt(dmg, s.x - s.dir * 22);
        this.sparksHurt.explode(8, s.x, s.y);
        this.cameras.main.shake(90, 0.003);
        if (s.kind === 'crescent') s.dead = true;
      }
      if (s.x < -60 || s.x > ARENA_W + 60 || s.y < -120 || s.y > 780) s.dead = true;
      if (s.dead || s.t <= 0) {
        s.img.destroy();
        this.enemyShots.splice(i, 1);
      }
    }
  }

  /** Weapon-specific swing art + projectile spawns (called once per swing). */
  private spawnWeaponSwingFx(def: WeaponDef, sw: WeaponSwing, dir: number): void {
    const p = this.player;
    const heavy = !!sw.heavy;
    const ang = dir > 0 ? 0 : Math.PI;
    const px = p.x;
    const py = p.y - 26;
    // Each swing spends one point of durability (break resolves at swing end).
    if (p.weaponHits > 0) p.weaponHits = Math.max(0, p.weaponHits - 1);

    if (sw.strike === 'throw') {
      const dmg = this.meleeDamage(sw.dmg);
      this.firePowerBolt(ang, {
        dmg,
        speed: 760,
        tint: def.color,
        boomerang: true,
        range: sw.returnRange ?? 420,
        returnDmg: this.meleeDamage(sw.returnDmg ?? Math.round(sw.dmg * 0.8)),
        tex: 'wp-chakram',
        scale: 0.52,
        heavy: true,
        tag: 'weapon-chakram',
        trail: def.color,
      });
      fxRing(this, this.fxGroup, px + dir * 30, py, 8, 46, def.color, 4, 220, 0.9);
      fxFlash(this, this.fxGroup, px + dir * 30, py, def.color, 0.4, 1.2, 180, 0.7);
      sound.swing();
    } else if (sw.strike === 'thrust') {
      const reach = sw.range;
      fxLine(
        this,
        this.fxGroup,
        px + dir * 26,
        py,
        px + dir * reach,
        py,
        def.color,
        heavy ? 12 : 7,
        heavy ? 240 : 170,
        0,
      );
      fxArc(
        this,
        this.fxGroup,
        px + dir * 12,
        py,
        46,
        dir > 0 ? -0.7 : Math.PI - 0.7,
        dir > 0 ? 0.7 : Math.PI + 0.7,
        0xffffff,
        5,
        160,
        26,
      );
      fxFlash(this, this.fxGroup, px + dir * 64, py, def.color, 0.5, 1.5, 200, 0.8);
      if (heavy) {
        fxZap(this, this.fxGroup, px - dir * 140, py + 12, px, py, def.color, 6, 200, 12);
        fxBurst(this, this.fxGroup, px + dir * 40, py, def.color, 10, 80, 0.5, 280);
        this.cameras.main.shake(110, 0.004);
        sound.bolt();
      } else {
        sound.swing();
      }
    } else if (sw.strike === 'slam') {
      const reach = heavy ? 104 : 52;
      fxArc(
        this,
        this.fxGroup,
        px + dir * 10,
        py - 6,
        heavy ? 96 : 66,
        dir > 0 ? -1.9 : Math.PI + 0.5,
        dir > 0 ? 0.6 : Math.PI + 1.9,
        def.color,
        heavy ? 10 : 7,
        heavy ? 240 : 180,
        20,
      );
      fxFlash(this, this.fxGroup, px + dir * reach, py + 14, def.color, 0.5, 1.5, 220, 0.8);
      sound.swing();
    } else {
      // slash
      const r = heavy ? 84 : 70;
      if (dir > 0) {
        fxArc(this, this.fxGroup, px + 6, py, r, -1.15, 0.95, def.color, heavy ? 9 : 6, heavy ? 220 : 160, 26);
      } else {
        fxArc(this, this.fxGroup, px - 6, py, r, Math.PI - 0.95, Math.PI + 1.15, def.color, heavy ? 9 : 6, heavy ? 220 : 160, 26);
      }
      const slash = this.add
        .image(px + dir * (heavy ? 54 : 44), py, 'slash')
        .setDepth(7)
        .setFlipX(dir < 0)
        .setTint(def.color)
        .setScale(heavy ? 1.35 : 0.95)
        .setAlpha(0.92)
        .setAngle(dir * (heavy ? -10 : 12));
      this.fxGroup?.add(slash);
      this.tweens.add({
        targets: slash,
        alpha: 0,
        scale: heavy ? 1.9 : 1.5,
        angle: `+=${dir * 42}`,
        x: slash.x + dir * 46,
        duration: heavy ? 170 : 130,
        ease: 'Cubic.easeOut',
        onComplete: () => slash.destroy(),
      });
      sound.swing();
    }

    // Katana finisher: piercing crescent wave.
    if (sw.wave) {
      this.firePowerBolt(ang, {
        dmg: this.meleeDamage(sw.wave),
        speed: 920,
        tint: def.color,
        tex: 'slash',
        scale: 0.5,
        hits: 8,
        heavy: true,
        range: 620,
        tag: 'weapon-crescent',
        trail: def.color,
      });
      fxRing(this, this.fxGroup, px + dir * 40, py, 10, 70, def.color, 4, 220, 0.9);
      fxFlash(this, this.fxGroup, px + dir * 50, py, 0xffffff, 0.4, 1.3, 200, 0.8);
    }

    // Iai Storm event: every melee swing launches a crescent wave.
    if (this.iaiStormT > 0) {
      this.firePowerBolt(ang, {
        dmg: this.scaled(9),
        speed: 860,
        tint: 0x5eeaff,
        tex: 'slash',
        scale: 0.42,
        hits: 4,
        heavy: false,
        range: 520,
        tag: 'iai-wave',
        trail: 0x5eeaff,
      });
    }
  }

  /** Melee damage from a raw weapon/swing base value (upgrades + twists). */
  private meleeDamage(base: number): number {
    const mul =
      this.dmgMult *
      (this.director?.meleeMult ?? 1) *
      (this.director?.dealtMult ?? 1);
    return Math.max(1, Math.round(base * mul));
  }

  /* ====================================================================== *
   *  CHAOS DIRECTOR — host callbacks, HUD, style/fever, twists
   * ====================================================================== */

  private makeDirectorHost(): DirectorHost {
    return {
      toast: (text, sub, css) => this.showToast(text, sub, css),
      onRankUp: (rank, css) => this.onStyleRankUp(rank, css),
      onOverdriveStart: () => this.onOverdriveStart(),
      onOverdriveEnd: () => this.onOverdriveEnd(),
      onEventTelegraph: (def) => this.onEventTelegraph(def),
      onEventStart: (def) => this.onEventStart(def),
      canRunEvent: () => this.canRunChaosEvent(),
    };
  }

  /** Small secondary toast (director callouts that must not cover banners). */
  private showToast(text: string, sub: string, css: string): void {
    if (!this.ready || !this.started || this.gameOver) return;
    const cam = this.cameras.main;
    const t = this.add
      .text(cam.width / 2, 138, text, {
        fontFamily: 'system-ui, sans-serif',
        fontSize: '24px',
        fontStyle: 'bold',
        color: '#ffffff',
        stroke: css,
        strokeThickness: 5,
      })
      .setOrigin(0.5)
      .setScrollFactor(0)
      .setDepth(61)
      .setAlpha(0);
    const s = this.add
      .text(cam.width / 2, 164, sub, {
        fontFamily: 'system-ui, sans-serif',
        fontSize: '13px',
        color: '#dff4ff',
        stroke: '#04060f',
        strokeThickness: 3,
      })
      .setOrigin(0.5)
      .setScrollFactor(0)
      .setDepth(61)
      .setAlpha(0);
    this.fxGroup?.add(t);
    this.fxGroup?.add(s);
    this.tweens.add({
      targets: [t, s],
      alpha: 1,
      y: '-=10',
      duration: 180,
      ease: 'Cubic.easeOut',
      onComplete: () => {
        this.time.delayedCall(1050, () => {
          if (!t.active || !s.active) return;
          this.tweens.add({
            targets: [t, s],
            alpha: 0,
            duration: 280,
            onComplete: () => {
              t.destroy();
              s.destroy();
            },
          });
        });
      },
    });
  }

  private onStyleRankUp(rank: string, css: string): void {
    const d = this.director;
    if (d && d.odActive) return;
    this.showToast(`STYLE ${rank}`, 'STYLE RANK UP', css);
    this.cameras.main.flash(90, 255, 255, 255, false);
  }

  private onOverdriveStart(): void {
    const p = this.player;
    this.showBanner('COSMIC OVERDRIVE', 'POWERS FREE · WEAPON INFINITE · 2× COINS · 7s');
    fxRing(this, this.fxGroup, p.x, p.y - 20, 20, 420, 0xffd34d, 10, 520, 0.95);
    fxRing(this, this.fxGroup, p.x, p.y - 20, 12, 280, 0xff5ce1, 7, 420, 0.9);
    fxBurst(this, this.fxGroup, p.x, p.y - 20, 0xffd34d, 18, 180, 0.6, 480);
    this.cameras.main.flash(260, 255, 225, 130, false);
    this.cameras.main.shake(220, 0.007);
    sound.bossPhase();
    // Overdrive refunds any cooldown immediately so the fantasy starts now.
    this.cds.tap = 0;
    this.cds.hold = 0;
    this.syncDirectorMods();
    p.weaponLife = Math.max(p.weaponLife, 8);
  }

  private onOverdriveEnd(): void {
    const p = this.player;
    if (p.weaponId) p.weaponLife = Math.max(p.weaponLife, 6);
    this.syncDirectorMods();
    fxRing(this, this.fxGroup, p.x, p.y - 20, 120, 16, 0xffd34d, 5, 320, 0.8);
    this.floatingText(p.x, p.y - 100, 'OVERDRIVE ENDED', '#ffd34d');
  }

  private canRunChaosEvent(): boolean {
    if (!this.started || this.gameOver || this.paused || this.betweenLevels) return false;
    if (this.pendingLevelUp || !this.waves) return false;
    if (this.evRun) return false;
    const bounds = this.waves.activeBounds();
    if (!bounds) return true; // outside locked waves (roaming/early air) is fine
    return true;
  }

  /** Resets per-level roguelite/director state after buildLevel. */
  private initLevelRuntime(level: number, quiet: boolean): void {
    this.director.beginLevel(level, quiet);
    this.runMods = [...(this.save.runMods ?? [])];
    this.secondWindUsed = false;
    this.weaponKills = 0;
    this.killsThisLevel = 0;
    this.powerHitCount = 0;
    this.powerSweeps = 0;
    this.crateBreaks = 0;
    this.weaponDropAcc = 0;
    this.objStats = {};
    this.objectives = this.pickObjectives();
    this.setPiece = this.makeSetPiece(level);
    this.levelHurtStart = this.player?.hurtCount ?? 0;
    this.modOffered = [];
    this.modPicked = null;
    this.summaryText = '';
    this.evRun = null;
    this.lowGravEventT = 0;
    this.frenzyEventT = 0;
    this.iaiStormT = 0;
    this.chaosStrikes = [];
    this.chaosBeams = [];
    this.fistWindup = null;
    this.powerEcho = null;
    this.lastChaosText = '';
    this.lastChaosStyle = '';
    this.lastChaosObj = '';
    this.lastChaosEvent = '';
    this.lastFeverPct = -1;
    this.clearEnemyShots();
    this.clearWeaponPickups();
    this.lastWeaponSerial = this.player?.weaponSerial ?? 0;
    this.lastWeaponId = this.player?.weaponId ?? null;
    this.lastWeaponHud = '';
    this.syncDirectorMods();
    this.updateChaosHud(true);
    this.updateWeaponHud();
  }

  private pickObjectives(): ObjRuntime[] {
    const pool: ObjId[] = OBJ_ORDER.filter((id) => {
      if (id === 'crates') return this.crates.length >= 2;
      if (id === 'weaponKills') return this.levelIsArmedFriendly();
      return true;
    });
    for (let i = pool.length - 1; i > 0; i--) {
      const j = Math.floor(Math.random() * (i + 1));
      [pool[i], pool[j]] = [pool[j], pool[i]];
    }
    return pool.slice(0, 2).map((id) => ({ def: OBJ_DEFS[id], done: false }));
  }

  private levelIsArmedFriendly(): boolean {
    // Every level drops relics from crates and offers Weapon Drop/Armory
    // events; keep the weapon-kill objective to levels that always have crates.
    return this.director.level >= 2 || this.crates.length >= 2;
  }

  private makeSetPiece(level: number): SetPieceRuntime | null {
    const def = setPieceForLevel(level);
    if (!def) return null;
    return {
      def,
      stage: 0,
      t: 0,
      timer: 0,
      x0: 0,
      x1: 0,
      tick: 0,
      done: false,
      data: {},
    };
  }

  /** Pushes Director/twist/Overdrive modifiers onto the player + world. */
  private syncDirectorMods(): void {
    const p = this.player;
    const d = this.director;
    if (!p || !d) return;
    p.attackSpeedMul = d.attackHaste * d.meleeHaste;
    p.dmgTakenMult = d.takenMult;
    p.maxAirJumps = d.hasDoubleJump ? 1 : 0;
    p.weaponInfinite = d.weaponInfinite;
    this.magnetRadius =
      upgradeValue('magnet', this.save.upgrades.magnet) +
      (this.runMods.includes('coinMagnet') ? 90 : 0);
    const lowG = d.baseLowGrav || this.lowGravEventT > 0;
    const target = WORLD_GRAVITY * (lowG ? 0.58 : 1);
    const g = this.physics?.world?.gravity;
    if (g && Math.abs(g.y - target) > 1) g.y = target;
  }

  private addObjStat(key: string, n = 1): void {
    if (n <= 0) return;
    this.objStats[key] = (this.objStats[key] ?? 0) + n;
    for (const o of this.objectives) {
      if (o.done || o.def.stat !== key) continue;
      if ((this.objStats[key] ?? 0) >= o.def.goal) {
        o.done = true;
        const p = this.player;
        this.showToast(`OBJECTIVE COMPLETE · ${o.def.label.toUpperCase()}`, '+15 COINS · +100 SCORE', '#ffd34d');
        this.grantCoins(15);
        this.addScore(100);
        fxRing(this, this.fxGroup, p.x, p.y - 24, 16, 120, 0xffd34d, 5, 360, 0.9);
        sound.ui();
      }
    }
  }

  /** Second Wind modifier: once per level survive a lethal blow at 35% HP. */
  private trySecondWind(): boolean {
    if (this.secondWindUsed || !this.runMods.includes('secondWind')) return false;
    this.secondWindUsed = true;
    const p = this.player;
    this.showToast('SECOND WIND', 'CHEATED DEATH · ONCE PER LEVEL', '#3dff9e');
    const ring = fxRing(this, this.fxGroup, p.x, p.y - 20, 16, 220, 0x3dff9e, 8, 420, 0.95);
    void ring;
    fxBurst(this, this.fxGroup, p.x, p.y - 20, 0x8dffb8, 16, 140, 0.55, 420);
    this.cameras.main.flash(220, 120, 255, 190, false);
    this.cameras.main.shake(200, 0.006);
    sound.heal();
    return true;
  }

  /** Player took a real hit: drop style/fever, boss shockwave feedback. */
  private onPlayerHurt(taken: number): void {
    void taken;
    if (this.director) this.director.onHurt(this.directorHost);
    this.lastChaosStyle = '';
  }

  private pickRunModifiers(): void {
    if (this.modOffered.length > 0) return;
    const avail = MODIFIERS.filter((m) => !this.runMods.includes(m.id));
    for (let i = avail.length - 1; i > 0; i--) {
      const j = Math.floor(Math.random() * (i + 1));
      [avail[i], avail[j]] = [avail[j], avail[i]];
    }
    this.modOffered = avail.slice(0, 3).map((m) => m.id);
    this.modPicked = null;
  }

  /** Pick one of the offered modifier cards on the level-clear overlay. */
  pickRunModifier(id: ModId): void {
    if (!this.betweenLevels || this.modPicked || !this.modOffered.includes(id)) return;
    if (this.runMods.includes(id)) return;
    this.modPicked = id;
    this.runMods.push(id);
    this.save.runMods = [...this.runMods];
    this.persistSave();
    const def = MOD_BY_ID[id];
    this.shopNotice = `MODIFIER EQUIPPED: ${def.name.toUpperCase()}`;
    if (this.lcNoticeEl) {
      this.lcNoticeEl.textContent = this.shopNotice;
      this.lcNoticeEl.classList.remove('hidden');
    }
    this.renderLevelClear();
    if (!this.trial) this.player.powerId = this.save.equipped;
    this.applyUpgrades();
    sound.buy();
  }

  /* ====================================================================== *
   *  CHAOS DIRECTOR RUNTIME — events, strikes, beams, set-pieces, HUD
   * ====================================================================== */

  /** Local bests (separate optional storage) + near-miss clear summary. */
  private recordBests(cleared: number): void {
    const d = this.director;
    const b = this.bests;
    if (!b) return;
    if (this.levelScore > b.bestScore) b.bestScore = this.levelScore;
    if (d) {
      const r = rankFor(d.bestStyle).r;
      if (rankIndex(r) > rankIndex((b.bestStyle as StyleRank) || 'D')) b.bestStyle = r;
    }
    if (cleared > 0) {
      if (cleared > b.bestLevel) b.bestLevel = cleared;
      b.clears++;
    }
    storeBests(b);
    if (cleared > 0 && d) {
      const hurt = Math.max(0, this.player.hurtCount - this.levelHurtStart);
      const rank = rankFor(d.bestStyle).r;
      const diff = b.bestScore - this.levelScore;
      let near: string;
      if (this.levelScore > 0 && this.levelScore >= b.bestScore) near = 'NEW BEST SCORE!';
      else if (diff <= Math.max(150, Math.round(b.bestScore * 0.12))) near = `${diff} SHORT OF BEST ${b.bestScore}`;
      else near = `BEST ${b.bestScore}`;
      this.summaryText = `STYLE ${rank} · KILLS ${this.killsThisLevel} · HITS TAKEN ${hurt} · ${near}`;
    }
  }

  private onEventTelegraph(def: ChaosEventDef): void {
    if (!this.ready || !this.started || this.gameOver) return;
    this.showToast(`${def.name.toUpperCase()} INCOMING`, def.sub, def.css);
    const p = this.player;
    fxRing(this, this.fxGroup, p.x, p.y - 26, 16, 96, def.color, 4, 420, 0.8);
  }

  /** Director event starts: seed the per-event runtime + immediate effects. */
  private onEventStart(def: ChaosEventDef): void {
    if (!this.ready || !this.started || this.gameOver || this.betweenLevels) return;
    const p = this.player;
    const run: EvRun = {
      id: def.id,
      def,
      t: def.id === 'bounty' ? 12 : def.duration,
      tick: 0,
      data: {},
    };
    this.evRun = run;
    this.showToast(def.name.toUpperCase(), def.sub, def.css);
    fxRing(this, this.fxGroup, p.x, p.y - 24, 18, 150, def.color, 5, 420, 0.9);
    sound.zap();
    const bounds = this.waves?.activeBounds?.() ?? { x0: 0, x1: ARENA_W };
    switch (def.id) {
      case 'lowgrav':
        this.lowGravEventT = def.duration;
        fxRing(this, this.fxGroup, p.x, p.y - 20, 24, 240, 0xbfa7ff, 6, 520, 0.85, 0.6);
        break;
      case 'frenzy':
        this.frenzyEventT = def.duration;
        for (const e of this.waves.enemies) {
          if (!e.dead) e.setFrenzy(1.35);
        }
        break;
      case 'iaistorm':
        this.iaiStormT = def.duration;
        fxArc(this, this.fxGroup, p.x, p.y - 30, 58, -1.2, 1.2, 0x5eeaff, 6, 300, 24);
        break;
      case 'goldrush':
        for (let i = 0; i < 12; i++) {
          const a = (i / 12) * Math.PI * 2;
          this.spawnCoinAt(
            p.x + Math.cos(a) * 34,
            p.y - 44 + Math.sin(a) * 16,
            Math.cos(a) * Phaser.Math.Between(120, 240),
            -260 - Math.random() * 120,
          );
        }
        break;
      case 'meteor':
        run.tick = 0.1;
        break;
      case 'laser': {
        const dir = p.x < (bounds.x0 + bounds.x1) / 2 ? 1 : -1;
        const w = 230;
        const x = dir > 0 ? bounds.x0 - w / 2 : bounds.x1 + w / 2;
        this.chaosBeams.push({
          kind: 'laser',
          x,
          y: GROUND_TOP - 44,
          vx: dir * 400,
          t: 12,
          w,
          dmg: this.eventHurtDmg(16),
          tick: 0,
          color: 0xff5c7a,
          delay: 0.45,
          live: false,
          x0: bounds.x0,
          x1: bounds.x1,
        });
        break;
      }
      case 'giant': {
        const gx = this.safeGroundX(
          Phaser.Math.Clamp(p.x + (p.x < ARENA_W / 2 ? 280 : -280), 100, ARENA_W - 100),
          60,
        );
        const ge = this.waves.spawnEnemy('brute', gx);
        if (ge) {
          ge.makeElite(3, 1.34);
          this.floatingText(ge.x, ge.y - 118, 'GIANT ELITE', '#ff7d7d');
          fxRing(this, this.fxGroup, ge.x, ge.y - 30, 20, 140, 0xff7d7d, 6, 440, 0.9);
          sound.bossRoar();
        }
        break;
      }
      case 'supply': {
        const gx = this.safeGroundX(
          Phaser.Math.Clamp(p.x + (p.x < ARENA_W / 2 ? 240 : -240), 100, ARENA_W - 100),
          60,
        );
        const pe = this.waves.spawnEnemy('brute', gx);
        if (pe) {
          pe.makeElite(2.2, 1.22);
          this.supplyTarget = pe;
          this.floatingText(pe.x, pe.y - 116, 'PIÑATA', '#ffd34d');
          fxRing(this, this.fxGroup, pe.x, pe.y - 30, 18, 130, 0xffd34d, 6, 420, 0.9);
        }
        break;
      }
      case 'bounty': {
        let target: Enemy | null = null;
        let bestD = Infinity;
        for (const e of this.waves.enemies) {
          if (e.dead || e.kind === 'boss') continue;
          const dd = Math.abs(e.x - p.x) + Math.abs(e.y - p.y);
          if (dd < bestD) {
            bestD = dd;
            target = e;
          }
        }
        if (!target) {
          const bx = this.safeGroundX(
            Phaser.Math.Clamp(p.x + (p.x < ARENA_W / 2 ? 200 : -200), 100, ARENA_W - 100),
            50,
          );
          target = this.waves.spawnEnemy('striker', bx);
        }
        if (target) {
          this.bountyTarget = target;
          this.floatingText(target.x, target.y - 108, 'BOUNTY · 30 COINS', '#3dff9e');
          fxRing(this, this.fxGroup, target.x, target.y - 28, 14, 110, 0x3dff9e, 5, 460, 0.9);
        }
        break;
      }
      case 'weapondrop': {
        const wx = this.safeGroundX(
          Phaser.Math.Clamp(p.x + p.facingDir * 130, 80, ARENA_W - 80),
          50,
        );
        const wid = randomWeaponId(this.player.weaponId);
        this.spawnWeaponPickup(wx, this.groundTopAt(wx) - 120, wid, 0, -320, 0.25, 0.5);
        this.floatingText(wx, this.groundTopAt(wx) - 140, `${WEAPON_BY_ID[wid].name.toUpperCase()} INCOMING`, WEAPON_BY_ID[wid].css);
        break;
      }
      case 'armory': {
        const base = Phaser.Math.Clamp(p.x, 150, ARENA_W - 150);
        const picks: WeaponId[] = [];
        for (let i = 0; i < 3; i++) {
          let wid = randomWeaponId(this.player.weaponId);
          let guard = 0;
          while (picks.includes(wid) && guard++ < 6) wid = randomWeaponId(this.player.weaponId);
          picks.push(wid);
        }
        picks.forEach((wid, i) => {
          const wx = this.safeGroundX(Phaser.Math.Clamp(base + (i - 1) * 130, 80, ARENA_W - 80), 40);
          this.spawnWeaponPickup(wx, this.groundTopAt(wx) - 170 - i * 14, wid, (i - 1) * 40, -300, 0.25, 0.6);
        });
        break;
      }
    }
    this.syncDirectorMods();
    this.director?.addStyle(10, this.directorHost);
  }

  /** Event/difficulty damage scaled mildly with level. */
  private eventHurtDmg(base: number): number {
    const lv = this.director?.level ?? 1;
    return Math.round(base + Math.min(18, lv * 0.8));
  }

  private resetEventTimers(): void {
    const hadFrenzy = this.frenzyEventT > 0;
    this.lowGravEventT = 0;
    this.frenzyEventT = 0;
    this.iaiStormT = 0;
    this.bountyTarget = null;
    if (hadFrenzy && this.waves) {
      for (const e of this.waves.enemies) {
        if (!e.dead) e.setFrenzy(1);
      }
    }
    this.syncDirectorMods();
  }

  private updateDirector(dtSec: number): void {
    const d = this.director;
    if (!d) return;
    d.update(dtSec, this.directorHost);
    if (d.odActive !== this.odWasActive) {
      this.odWasActive = d.odActive;
      if (d.odActive) {
        this.cds.tap = 0;
        this.cds.hold = 0;
      }
      this.syncDirectorMods();
    }
    // Fever cools while idle outside Overdrive.
    if (!d.odActive && d.styleIdle > 4 && d.fever > 0) {
      d.fever = Math.max(0, d.fever - 3.2 * dtSec);
    }
    // Keep twist multipliers (haste / air jump / gravity / taken dmg) in sync.
    this.syncDirectorMods();
  }

  private updateEvRun(dtSec: number): void {
    const r = this.evRun;
    if (!r) {
      if (this.lowGravEventT > 0 || this.frenzyEventT > 0 || this.iaiStormT > 0) {
        this.resetEventTimers();
      }
      return;
    }
    r.t -= dtSec;
    const t = Math.max(0, r.t);
    const lowBefore = this.lowGravEventT > 0;
    this.lowGravEventT = r.id === 'lowgrav' ? t : 0;
    this.iaiStormT = r.id === 'iaistorm' ? t : 0;
    const frenzyNow = r.id === 'frenzy' ? t : 0;
    this.frenzyEventT = frenzyNow;
    if (r.id === 'lowgrav' && !lowBefore) this.syncDirectorMods();
    if (r.id === 'meteor') {
      r.tick -= dtSec;
      if (r.tick <= 0) {
        r.tick = 0.17;
        this.spawnMeteorStrike();
      }
    }
    if (r.id === 'bounty' && (!this.bountyTarget || this.bountyTarget.dead)) {
      r.t = 0;
    }
    if (r.t <= 0) {
      this.evRun = null;
      this.resetEventTimers();
      this.showToast(`${r.def.name.toUpperCase()} ENDED`, '', r.def.css);
    }
  }

  private spawnMeteorStrike(): void {
    const p = this.player;
    const alive = this.waves.enemies.filter((e) => !e.dead);
    let tx = p.x + Phaser.Math.Between(-260, 260);
    if (alive.length > 0 && Math.random() < 0.58) {
      const e = alive[Math.floor(Math.random() * alive.length)];
      tx = e.x + Phaser.Math.Between(-50, 50);
    }
    tx = Phaser.Math.Clamp(tx, 44, ARENA_W - 44);
    if (!this.hasGroundAt(tx)) tx = this.safeGroundX(tx, 36);
    const gy = this.groundTopAt(tx);
    this.chaosStrikes.push({
      x: tx,
      y: gy - 8,
      r: 78,
      t: 0.85,
      delay: 0.85,
      every: 0,
      left: 0,
      dmg: this.eventHurtDmg(14),
      color: 0xff8a3d,
      kind: 'meteor',
      hitEnemies: true,
      hitPlayer: true,
      heavy: true,
      life: 0.85,
    });
  }

  private resolveStrikeImpact(s: StrikeRuntime): void {
    const p = this.player;
    const isPower = s.kind === 'static' || s.kind === 'fire' || s.kind === 'shard';
    if (s.kind === 'meteor') {
      fxRing(this, this.fxGroup, s.x, s.y, 12, s.r * 1.3, s.color, 7, 320, 0.95, 0.4);
      fxColumn(this, this.fxGroup, s.x, s.y - 210, s.y + 6, s.color, 46, 240);
      fxFlash(this, this.fxGroup, s.x, s.y - 10, 0xffe14d, 0.5, 2.0, 200, 0.85);
      fxBurst(this, this.fxGroup, s.x, s.y - 10, 0xffb347, 12, 88, 0.5, 320);
      this.dust.explode(10, s.x, s.y);
      sound.hammer();
      this.cameras.main.shake(110, 0.004);
    } else if (s.kind === 'quake') {
      fxRing(this, this.fxGroup, s.x, s.y, 10, s.r * 1.25, s.color, 6, 300, 0.9, 0.5);
      fxColumn(this, this.fxGroup, s.x, s.y - 170, s.y + 6, s.color, 44, 220);
      fxBurst(this, this.fxGroup, s.x, s.y - 8, s.color, 9, 70, 0.45, 280);
      this.dust.explode(9, s.x, s.y);
      sound.clang();
      this.cameras.main.shake(100, 0.004);
    } else if (s.kind === 'fire') {
      fxRing(this, this.fxGroup, s.x, s.y, 6, s.r, 0xff8a3d, 4, 240, 0.8, 0.4);
      fxBurst(this, this.fxGroup, s.x, s.y - 10, 0xff8a3d, 6, 46, 0.4, 240);
    } else if (s.kind === 'static') {
      fxRing(this, this.fxGroup, s.x, s.y, 6, s.r, 0x5eeaff, 3, 200, 0.85, 0.5);
      fxZap(this, this.fxGroup, s.x, s.y - 80, s.x + Phaser.Math.Between(-24, 24), s.y, 0x5eeaff, 4, 160, 10);
    } else {
      fxBurst(this, this.fxGroup, s.x, s.y - 10, s.color, 5, 36, 0.35, 200);
    }
    if (s.hitEnemies) {
      for (const e of [...this.waves.enemies]) {
        if (e.dead) continue;
        if (Math.abs(e.x - s.x) > s.r + e.halfWidth || Math.abs(e.y - s.y) > 160) continue;
        const dir = Math.sign(e.x - s.x) || (s.x < p.x ? 1 : -1);
        if (isPower) this.dealPowerDamage(e, s.dmg, dir, s.heavy, 3);
        else this.dealDamage(e, s.dmg, dir, s.heavy);
      }
    }
    if (s.hitPlayer && !p.isInvulnerable()) {
      if (Math.abs(p.x - s.x) <= s.r && Math.abs(p.y - s.y) < 160) {
        p.hurt(s.dmg, s.x);
      }
    }
  }

  private updateChaosStrikes(dtSec: number): void {
    for (let i = this.chaosStrikes.length - 1; i >= 0; i--) {
      const s = this.chaosStrikes[i];
      s.t -= dtSec;
      if (s.t > 0) continue;
      this.resolveStrikeImpact(s);
      if (s.every > 0 && s.left > 0) {
        s.left--;
        s.t = s.every;
      } else {
        this.chaosStrikes.splice(i, 1);
      }
    }
  }

  private updateChaosBeams(dtSec: number): void {
    const p = this.player;
    for (let i = this.chaosBeams.length - 1; i >= 0; i--) {
      const b = this.chaosBeams[i];
      if (!b.live) {
        if (b.delay && b.delay > 0) {
          b.delay -= dtSec;
          if (b.delay <= 0) {
            b.delay = 0;
            b.live = true;
            sound.zap();
          }
        } else {
          b.live = true;
        }
      }
      if (b.live) {
        b.t -= dtSec;
        b.x += b.vx * dtSec;
      }
      b.tick = Math.max(0, b.tick - dtSec);
      const gy = this.groundTopAt(Phaser.Math.Clamp(b.x, 20, ARENA_W - 20));
      const by = b.kind === 'rail' ? gy - 40 : gy - 44;
      const half = b.w / 2;
      if (
        b.live &&
        b.tick <= 0 &&
        !p.isInvulnerable() &&
        Math.abs(p.x - b.x) < half + 10 &&
        Math.abs(p.y - 30 - by) < (b.kind === 'rail' ? 34 : 28)
      ) {
        p.hurt(b.dmg, b.x - Math.sign(b.vx) * 30);
        b.tick = 0.75;
        this.sparksHurt.explode(8, p.x, p.y - 30);
        this.cameras.main.shake(110, 0.004);
      }
      const minX = (b.x0 ?? -200) - half - 80;
      const maxX = (b.x1 ?? ARENA_W + 200) + half + 80;
      if (b.t <= 0 || b.x < minX || b.x > maxX) {
        this.chaosBeams.splice(i, 1);
      }
    }
  }

  private updateSetPiece(dtSec: number): void {
    const sp = this.setPiece;
    if (!sp || sp.done) return;
    if (!this.started || this.gameOver || this.paused || this.betweenLevels || this.pendingLevelUp) return;
    const p = this.player;
    const level = this.director?.level ?? 1;
    if (sp.def.id === 'bridgeCollapse') {
      sp.t += dtSec;
      if (sp.t < 2.4) return;
      sp.timer -= dtSec;
      if (sp.timer <= 0 && sp.stage < 10) {
        sp.timer = 1.25;
        sp.stage++;
        const x = Phaser.Math.Clamp(p.x - p.facingDir * 145, 44, ARENA_W - 44);
        if (this.hasGroundAt(x)) {
          const gy = this.groundTopAt(x);
          this.chaosStrikes.push({
            x,
            y: gy - 8,
            r: 66,
            t: 0.95,
            delay: 0.95,
            every: 0,
            left: 0,
            dmg: this.eventHurtDmg(15),
            color: 0xff8a3d,
            kind: 'quake',
            hitEnemies: true,
            hitPlayer: true,
            heavy: true,
            life: 0.95,
          });
        }
      }
      if (sp.stage >= 10 && !this.chaosStrikes.some((s) => s.kind === 'quake')) {
        sp.done = true;
      }
      return;
    }
    if (sp.def.id === 'railSiege') {
      sp.t += dtSec;
      if (sp.t < 2) return;
      const bounds = this.waves?.activeBounds?.();
      if (!bounds) return;
      sp.timer -= dtSec;
      if (sp.timer <= 0 && sp.stage < 4) {
        sp.timer = 4.3;
        sp.stage++;
        const dir = sp.data.dir ?? (p.x < (bounds.x0 + bounds.x1) / 2 ? 1 : -1);
        sp.data.dir = -dir;
        const w = 250;
        const x = dir > 0 ? bounds.x0 - w / 2 - 20 : bounds.x1 + w / 2 + 20;
        this.chaosBeams.push({
          kind: 'rail',
          x,
          y: GROUND_TOP - 40,
          vx: dir * 300,
          t: 12,
          w,
          dmg: this.eventHurtDmg(13),
          tick: 0,
          color: 0x5eeaff,
          delay: 0.9,
          live: false,
          x0: bounds.x0,
          x1: bounds.x1,
        });
        this.showToast('RAIL CANNON', 'JUMP THE BEAM', '#5eeaff');
      }
      if (sp.stage >= 4 && !this.chaosBeams.some((b) => b.kind === 'rail')) {
        sp.done = true;
      }
      return;
    }
    if (sp.def.id === 'lastStand') {
      if (sp.stage === 0) {
        if (!this.waves?.activeBounds?.()) return;
        sp.stage = 1;
        sp.t = 45;
        sp.timer = 0;
        sp.data.ticks = 0;
        this.showBanner('LAST STAND', 'SURVIVE 45 SECONDS FOR A COIN BONUS');
      }
      sp.t -= dtSec;
      sp.timer -= dtSec;
      if (sp.timer <= 0 && sp.t > 0) {
        sp.timer = 2.5;
        const bounds = this.waves.activeBounds();
        const alive = this.waves.enemies.reduce((n, e) => n + (!e.dead ? 1 : 0), 0);
        if (bounds && alive < 11) {
          sp.data.ticks = (sp.data.ticks ?? 0) + 1;
          const kinds = ['brawler', 'brawler', 'striker', 'caster', 'brute'] as const;
          const idx = Math.min(kinds.length - 1, Math.floor((level - 9) / 2) + Math.floor(Math.random() * 3));
          const side = sp.data.ticks % 2 === 0 ? -1 : 1;
          const tx = Phaser.Math.Clamp(p.x + side * Phaser.Math.Between(240, 360), bounds.x0 + 50, bounds.x1 - 50);
          const sx = this.safeGroundX(tx, 30);
          const e = this.waves.spawnEnemy(kinds[idx], sx);
          if (e) {
            fxRing(this, this.fxGroup, e.x, e.y - 26, 10, 52, 0xff5c7a, 4, 260, 0.85);
            fxFlash(this, this.fxGroup, e.x, e.y - 26, 0xff5c7a, 0.3, 1.2, 200, 0.7);
          }
        }
      }
      if (sp.t <= 0) {
        sp.done = true;
        const bonus = 80 + (level - 9) * 6;
        this.grantCoins(bonus);
        this.addScore(300);
        this.showToast('LAST STAND SURVIVED', `+${bonus} COINS · +300 SCORE`, '#3dff9e');
        fxRing(this, this.fxGroup, p.x, p.y - 24, 20, 260, 0x3dff9e, 8, 520, 0.95);
        fxBurst(this, this.fxGroup, p.x, p.y - 24, 0x8dffb8, 16, 150, 0.55, 420);
        sound.heal();
      }
      return;
    }
    if (sp.def.id === 'twistedRematch') {
      if (sp.stage === 0) {
        sp.stage = 1;
        sp.timer = 2.6;
        this.showBanner('TWISTED REMATCH', 'AN ELITE MINI-BOSS RETURNS — ARMED');
      }
      if (sp.stage === 1) {
        sp.timer -= dtSec;
        if (sp.timer <= 0 && !this.twistBoss) {
          sp.stage = 2;
          const side = p.x < ARENA_W / 2 ? 1 : -1;
          const x = this.safeGroundX(Phaser.Math.Clamp(p.x + side * 320, 120, ARENA_W - 120), 60);
          const b = this.waves.spawnEnemy('boss', x);
          if (b) {
            b.makeElite(1.4, 1.06);
            const wid = randomWeaponId(this.player.weaponId);
            b.giveWeapon(wid);
            this.twistBoss = b;
            const wd = WEAPON_BY_ID[wid];
            this.floatingText(b.x, b.y - 120, `TWISTED REMATCH · ${wd.name.toUpperCase()}`, wd.css);
            fxRing(this, this.fxGroup, b.x, b.y - 30, 20, 160, 0xff5ce1, 8, 520, 0.95);
            sound.bossRoar();
          }
        }
      }
    }
  }

  private updateChaosWorld(dtSec: number): void {
    this.updateEvRun(dtSec);
    this.updateChaosStrikes(dtSec);
    this.updateChaosBeams(dtSec);
    this.updateSetPiece(dtSec);
  }

  /** World-space Chaos overlays: telegraphs, beams and style auras. */
  private drawChaosFx(): void {
    const g = this.chaosFxG;
    const aura = this.chaosAuraG;
    if (!g || !aura) return;
    g.clear();
    aura.clear();
    if (!this.started || this.gameOver) return;
    const now = this.time.now;
    for (const s of this.chaosStrikes) {
      const total = Math.max(0.02, s.delay || 0.8);
      const prog = Phaser.Math.Clamp(1 - s.t / total, 0, 1);
      if (s.kind === 'meteor' || s.kind === 'quake') {
        const w = s.r * 2 * (1.12 - 0.22 * prog);
        g.lineStyle(3, s.color, 0.45 + 0.4 * Math.abs(Math.sin(now * 0.018)));
        g.strokeEllipse(s.x, s.y, w, w * 0.5);
        g.fillStyle(s.color, 0.06 + prog * 0.14);
        g.fillEllipse(s.x, s.y, s.r * 2 * Math.max(0.15, prog), s.r * Math.max(0.15, prog));
        if (s.kind === 'meteor' && prog > 0.3) {
          g.lineStyle(4, s.color, 0.85);
          g.lineBetween(s.x + (1 - prog) * 150, s.y - (1 - prog) * 520, s.x, s.y - 4);
          g.lineStyle(2, 0xffe14d, 0.8);
          g.lineBetween(s.x + (1 - prog) * 150, s.y - (1 - prog) * 520, s.x, s.y - 4);
        }
      } else {
        g.lineStyle(2, s.color, 0.42 + 0.22 * Math.abs(Math.sin(now * 0.02 + s.x)));
        g.strokeEllipse(s.x, s.y, s.r * 2, s.r);
        g.fillStyle(s.color, 0.07);
        g.fillEllipse(s.x, s.y, s.r * 2, s.r);
      }
    }
    for (const b of this.chaosBeams) {
      const gy = this.groundTopAt(Phaser.Math.Clamp(b.x, 20, ARENA_W - 20));
      const by = b.kind === 'rail' ? gy - 40 : gy - 44;
      const half = b.w / 2;
      if (!b.live) {
        const bl = 0.35 + 0.35 * Math.abs(Math.sin(now * 0.022));
        g.lineStyle(2, b.color, bl);
        g.strokeRect(b.x - half, by - 22, b.w, 44);
        g.fillStyle(b.color, 0.07);
        g.fillRect(b.x - half, by - 22, b.w, 44);
      } else {
        g.fillStyle(b.color, 0.25);
        g.fillRect(b.x - half, by - 20, b.w, 40);
        g.fillStyle(b.color, 0.85);
        g.fillRect(b.x - half, by - 9 + Math.sin(now * 0.05) * 2, b.w, 18);
        g.fillStyle(0xffffff, 0.9);
        g.fillRect(b.x - half, by - 3, b.w, 6);
      }
    }
    const p = this.player;
    const d = this.director;
    if (!p || !d) return;
    const pulse = 0.5 + 0.5 * Math.sin(now * 0.008);
    if (d.odActive) {
      aura.lineStyle(4, 0xffd34d, 0.5 + pulse * 0.3);
      aura.strokeCircle(p.x, p.y - 26, 42 + pulse * 8);
      aura.lineStyle(2, 0xff5ce1, 0.5);
      aura.strokeCircle(p.x, p.y - 26, 56 + pulse * 10);
    } else {
      const ri = rankIndex(d.rank);
      if (ri >= 2) {
        const col = Phaser.Display.Color.HexStringToColor(d.rankDef.css).color;
        aura.lineStyle(3, col, 0.2 + ri * 0.08);
        aura.strokeCircle(p.x, p.y - 26, 38 + ri * 3);
      }
    }
    if (this.iaiStormT > 0) {
      aura.lineStyle(2, 0x5eeaff, 0.5 + 0.3 * Math.sin(now * 0.03));
      for (let i = 0; i < 3; i++) {
        const sx = p.x + Math.sin(now * 0.006 + i * 2.1) * 30;
        aura.lineBetween(sx, p.y - 62, p.x + Math.cos(now * 0.005 + i) * 24, p.y + 20);
      }
    }
    if (this.lowGravEventT > 0 || d.baseLowGrav) {
      for (let i = 0; i < 6; i++) {
        const px = p.x + Math.sin(now * 0.002 + i * 1.7) * 56;
        const py = p.y + 30 - ((now * 0.03 + i * 37) % 90);
        aura.fillStyle(0xbfa7ff, 0.5);
        aura.fillCircle(px, py, 2.5);
      }
    }
  }

  /** Syncs the compact Chaos HUD (rank, twist, fever, objective, event timer). */
  private updateChaosHud(force = false): void {
    const el = this.chaosHudEl;
    if (!el) return;
    const d = this.director;
    const show = !!d && this.started && !this.gameOver;
    if (!show) {
      if (!el.classList.contains('hidden')) el.classList.add('hidden');
      return;
    }
    if (el.classList.contains('hidden')) el.classList.remove('hidden');
    if (force) {
      this.lastRankKey = '';
      this.lastChaosStyle = '';
      this.lastFeverPct = -1;
      this.lastChaosText = '';
      this.lastChaosObj = '';
      this.lastChaosEvent = '';
    }
    const rd = d.rankDef;
    const rankKey = `${rd.r}:${d.odActive ? 1 : 0}`;
    if (rankKey !== this.lastRankKey) {
      this.lastRankKey = rankKey;
      if (this.chaosRankEl) {
        this.chaosRankEl.textContent = rd.r;
        this.chaosRankEl.dataset.rank = rd.r;
        this.chaosRankEl.style.color = d.odActive ? '#ffd34d' : rd.css;
        this.chaosRankEl.style.borderColor = d.odActive ? '#ffd34d' : rd.css;
      }
      el.classList.toggle('od', d.odActive);
    }
    const styleTxt = d.odActive
      ? `OVERDRIVE · ${Math.max(0, d.odT).toFixed(1)}s`
      : `STYLE ${Math.round(d.style)}`;
    if (styleTxt !== this.lastChaosStyle) {
      this.lastChaosStyle = styleTxt;
      if (this.chaosStyleEl) this.chaosStyleEl.textContent = styleTxt;
    }
    const feverPct = d.odActive
      ? Math.round((Math.max(0, d.odT) / OVERDRIVE_TIME) * 100)
      : Math.round((d.fever / FEVER_MAX) * 100);
    const clamped = Math.max(0, Math.min(100, feverPct));
    if (clamped !== this.lastFeverPct) {
      this.lastFeverPct = clamped;
      if (this.chaosFeverEl) this.chaosFeverEl.style.width = `${clamped}%`;
    }
    const twistTxt = `TWIST · ${d.twist.name.toUpperCase()}`;
    if (twistTxt !== this.lastChaosText) {
      this.lastChaosText = twistTxt;
      if (this.chaosTwistEl) {
        this.chaosTwistEl.textContent = twistTxt;
        this.chaosTwistEl.style.color = d.twist.css;
      }
    }
    const activeObj = this.objectives.find((o) => !o.done);
    let objTxt = '';
    let objDone = false;
    if (activeObj) {
      const cur = Math.min(activeObj.def.goal, this.objStats[activeObj.def.stat] ?? 0);
      objTxt = `${activeObj.def.label.toUpperCase()} ${cur}/${activeObj.def.goal}`;
    } else if (this.objectives.length > 0) {
      objTxt = 'ALL OBJECTIVES COMPLETE';
      objDone = true;
    }
    if (objTxt !== this.lastChaosObj) {
      this.lastChaosObj = objTxt;
      if (this.chaosObjEl) {
        this.chaosObjEl.textContent = objTxt;
        this.chaosObjEl.classList.toggle('done', objDone);
      }
    }
    let evTxt = '';
    let evCss = '';
    if (d.evt) {
      evTxt =
        d.evt.stage === 'telegraph'
          ? `${d.evt.def.name.toUpperCase()} IN ${Math.ceil(Math.max(0, d.evt.t))}s`
          : `${d.evt.def.name.toUpperCase()} · ${Math.ceil(Math.max(0, d.evt.t))}s`;
      evCss = d.evt.def.css;
    } else if (this.setPiece && !this.setPiece.done) {
      const sp = this.setPiece;
      if (sp.def.id === 'lastStand' && sp.stage >= 1) {
        evTxt = `LAST STAND · ${Math.ceil(Math.max(0, sp.t))}s`;
      } else if (sp.def.id === 'railSiege' && sp.stage > 0) {
        evTxt = `RAIL SIEGE · ${Math.min(4, sp.stage)}/4`;
      } else if (sp.def.id === 'bridgeCollapse' && sp.stage > 0) {
        evTxt = `BRIDGE COLLAPSE · ${Math.min(10, sp.stage)}/10`;
      } else {
        evTxt = sp.def.name.toUpperCase();
      }
      evCss = sp.def.css;
    }
    if (evTxt !== this.lastChaosEvent) {
      this.lastChaosEvent = evTxt;
      if (this.chaosEventEl) {
        this.chaosEventEl.textContent = evTxt;
        this.chaosEventEl.classList.toggle('hidden', !evTxt);
        if (evCss) this.chaosEventEl.style.color = evCss;
      }
    }
  }

  /** Dash-time roguelite modifiers (Trail of Fire / Dash Shards). */
  private onDashMods(): void {
    const p = this.player;
    if (this.runMods.includes('trailOfFire')) {
      const x = Phaser.Math.Clamp(p.x, 30, ARENA_W - 30);
      const gy = this.groundTopAt(x);
      this.chaosStrikes.push({
        x,
        y: gy - 8,
        r: 44,
        t: 0.1,
        delay: 0.1,
        every: 0.32,
        left: 3,
        dmg: this.powerDamage(9),
        color: 0xff8a3d,
        kind: 'fire',
        hitEnemies: true,
        hitPlayer: false,
        heavy: false,
        life: 0.1,
      });
    }
    if (this.runMods.includes('dashShards')) {
      const n = 6;
      for (let i = 0; i < n; i++) {
        const ang =
          (i / n) * Math.PI * 2 + (p.facingDir > 0 ? 0 : Math.PI / n);
        this.firePowerBolt(ang, {
          dmg: this.powerDamage(8),
          speed: 560,
          tint: 0xff5ce1,
          tex: 'dot',
          scale: 1.7,
          range: 280,
          tag: 'mod-shard',
          trail: 0xff5ce1,
        });
      }
      fxRing(this, this.fxGroup, p.x, p.y - 24, 12, 74, 0xff5ce1, 4, 220, 0.9);
    }
  }

  /** QA / debug helper: force a Chaos event telegraph immediately. */
  forceChaos(id: ChaosEventId): boolean {
    if (!this.director) return false;
    if (this.paused || this.gameOver || this.betweenLevels) return false;
    return this.director.forceEvent(id, this.directorHost);
  }

  update(_time: number, delta: number): void {
    const frameDt = Math.min(delta, 50) / 1000;
    this.updatePod(frameDt);
    if (this.started && !this.gameOver) {
      if (this.justDown(this.kP)) this.togglePowers();
      if (this.paused && this.justDown(this.kEsc)) this.closePowers();
    }
    if (this.paused) return;
    if (this.hitStopMs > 0) {
      this.hitStopMs = Math.max(0, this.hitStopMs - delta);
      if (this.hitStopMs <= 0) this.syncPhysicsPause();
      return;
    }
    if (!this.started || this.gameOver) return;
    this.updateParallax();

    const dtSec = frameDt;
    const jumpDown = this.isJumpHeld();
    const dashDown = this.isDashHeld();
    const jumpPressed = jumpDown && !this.prevJump;
    const dashPressed = dashDown && !this.prevDash;
    this.prevJump = jumpDown;
    this.prevDash = dashDown;

    // Touch attack is hold-to-combo: the queue lands an instant first swing
    // and the held flag keeps the combo chaining until the button is released.
    if (this.justDown(this.kJ) || consumeTouchMelee() || touch.attack) {
      this.pendingAttack = true;
    }
    if (consumeTouchSwap()) this.cycleEquippedPower();
    const attackPressed = this.pendingAttack;
    this.pendingAttack = false;

    if (jumpPressed || dashPressed || attackPressed) sound.unlock();

    if (this.justDown(this.kM)) {
      window.dispatchEvent(new CustomEvent('cosmic-mute'));
    }

    const specDown =
      (this.kK?.isDown ?? false) ||
      touch.special ||
      this.input.activePointer.rightButtonDown();
    if (specDown && !this.specPrev) {
      this.specPrev = true;
      this.specHoldT = 0;
    } else if (specDown) {
      this.specHoldT += dtSec;
    } else if (this.specPrev) {
      this.specPrev = false;
      const holdNeed = POWER_TUNING[this.effPower].holdTime;
      if (this.specHoldT >= holdNeed) this.tryCast('hold');
      else this.tryCast('tap');
    }
    this.cds.tap = Math.max(0, this.cds.tap - dtSec);
    this.cds.hold = Math.max(0, this.cds.hold - dtSec);

    const left =
      (this.cursors?.left.isDown ?? false) ||
      (this.kA?.isDown ?? false) ||
      touch.left;
    const right =
      (this.cursors?.right.isDown ?? false) ||
      (this.kD?.isDown ?? false) ||
      touch.right;

    // Any real gameplay input dismisses the diegetic onboarding prompt.
    if (left || right || jumpDown || dashDown || attackPressed || specDown) {
      this.dismissPrompt();
    }

    this.prevVy = this.player.fallSpeed;
    const groundedAtJump = this.player.isGrounded();
    this.player.update(
      delta,
      left,
      right,
      jumpPressed,
      dashPressed,
      attackPressed,
      this.waves.enemies,
      (this.kJ?.isDown ?? false) || touch.attack,
    );
    // Double Jump twist: one mid-air jump per airtime (after the ground jump check).
    if (jumpPressed && !groundedAtJump && this.player.airJumpsLeft > 0 && !this.player.isHurt) {
      if (this.player.airJump()) {
        fxRing(this, this.fxGroup, this.player.x, this.player.y + 20, 8, 40, 0x7df9ff, 3, 220, 0.85, 0.5);
        this.dust.explode(6, this.player.x, this.player.y + 38);
      }
    }
    this.syncWeaponState();
    this.updateWeaponPickups(dtSec);
    this.updateEnemyShots(dtSec);
    this.updateDirector(dtSec);

    // Per-power silhouette overlay, dash afterimages and Mech beam recoil.
    this.syncPowerOverlay();
    if (this.player.dashId !== this.lastDashSerial) {
      this.lastDashSerial = this.player.dashId;
      this.spawnDashAfterimages();
      this.onDashMods();
    }
    if (this.beam && this.beamRecoil > 0) {
      this.beamRecoil = Math.max(0, this.beamRecoil - dtSec * 4.5);
      this.player.x -= this.beam.dir * 260 * this.beamRecoil * dtSec;
    }

    if (this.player.attackActive && this.player.swingId !== this.lastSlashSwing) {
      this.lastSlashSwing = this.player.swingId;
      this.spawnSlash();
    }

    // Level interactives: moving platforms, hazards, bounce pads, crate FX.
    this.updateLevel(dtSec);

    const assist = this.player.assist;
    if (assist && !assist.dead && this.player.attackActive) {
      this.lockMarker.setVisible(true);
      this.lockMarker.setPosition(assist.x, assist.y - 88);
      const pulse = 1 + Math.sin(this.time.now * 0.02) * 0.15;
      this.lockMarker.setScale(pulse);
      this.lockMarker.setAlpha(0.85);
    } else {
      this.lockMarker.setVisible(false);
    }

    this.updateBeam(dtSec);
    if (this.pendingSlam) {
      this.pendingSlam.t -= dtSec;
      const slamTotal = POWER_TUNING.storm.slamTime ?? 0.5;
      const st = 1 - Math.max(0, this.pendingSlam.t) / slamTotal;
      this.slamTelegraph
        ?.setScale(1.3 - st * 0.3)
        .setAlpha(0.07 + st * 0.1);
      if (this.pendingSlam.t <= 0) {
        this.executeSlam(this.pendingSlam.x, this.pendingSlam.dmg, this.pendingSlam.echo);
      }
    }
    // Cosmic Fist wind-up (tap: quick blast · hold: astral slam with super armor).
    if (this.fistWindup) {
      const fw = this.fistWindup;
      fw.t -= dtSec;
      if (fw.t <= 0) {
        this.fistWindup = null;
        if (fw.hold) this.ultimate(fw.dmg, fw.radius, fw.dir);
        else this.shockwave(fw.radius, fw.dmg, fw.dir);
      }
    }
    // Power Echo modifier: delayed weaker recast.
    if (this.powerEcho) {
      this.powerEcho.t -= dtSec;
      if (this.powerEcho.t <= 0) {
        const ec = this.powerEcho;
        this.powerEcho = null;
        this.echoCast = true;
        this.echoFactor = 0.55;
        this.powerCastHits = 0;
        this.castPower(ec.id, ec.kind);
        this.echoCast = false;
        this.echoFactor = 1;
      }
    }
    this.updateChaosWorld(dtSec);
    this.updateTrial(dtSec);
    this.updateProjectiles(dtSec);

    if (qaMode) this.qaHotkeys();

    const bounds = this.waves.activeBounds();
    if (bounds) {
      this.player.x = Phaser.Math.Clamp(this.player.x, bounds.x0 + 30, bounds.x1 - 30);
    }

    const grounded = this.player.isGrounded();
    if (grounded && !this.wasGrounded && this.prevVy > 350) {
      this.dust.explode(9, this.player.x, this.player.y + 40);
    }
    this.wasGrounded = grounded;

    if (this.player.attackActive) this.resolveMelee();

    this.waves.update(dtSec, this.player.x, this.enemyCtx);
    this.tryStepUpTerrain();
    this.checkPitFalls();
    this.updateWaveGate(dtSec);
    // Grounding shadows, rim lights and dynamic camera framing follow the
    // freshly stepped player + enemy positions.
    this.updateGroundingFx();
    this.updateCameraZoom(dtSec);
    if (this.player.hp <= 0) {
      this.triggerGameOver();
      return;
    }
    if (this.pendingLevelUp) {
      this.pendingLevelUp = false;
      this.completeLevel();
      return;
    }

    for (let i = this.orbs.length - 1; i >= 0; i--) {
      const orb = this.orbs[i];
      const ox = orb.x;
      const oy = orb.y;
      const hit = orb.update(dtSec, this.player.x, this.player.y - 20, ARENA_W);
      if (hit) {
        if (!this.player.isInvulnerable()) {
          this.player.hurt(orb.dmg, ox);
          this.sparksHurt.explode(12, ox, oy);
          this.cameras.main.shake(120, 0.005);
        }
        orb.fizzle();
      }
      if (orb.dead) {
        this.sparksHurt.explode(6, ox, oy);
        this.orbs.splice(i, 1);
      }
    }

    if (this.player.hp <= 0) {
      this.triggerGameOver();
      return;
    }

    for (let i = this.coins.length - 1; i >= 0; i--) {
      const coin = this.coins[i];
      const done = coin.update(dtSec, this.player.x, this.player.y - 20, this.magnetRadius);
      if (done) {
        if (coin.collected) {
          const worth = this.coinPickupValue();
          this.grantCoins(worth);
          this.addScore(2 * worth);
          this.addObjStat('coins', 1);
          sound.coin();
          this.sparksCoin.explode(8, coin.x, coin.y);
        }
        coin.collider?.destroy();
        coin.destroy();
        this.coins.splice(i, 1);
      }
    }

    for (let i = this.healPickups.length - 1; i >= 0; i--) {
      const pickup = this.healPickups[i];
      const done = pickup.update(dtSec, this.player.x, this.player.y - 20, this.magnetRadius);
      if (done) {
        if (pickup.collected) {
          const before = this.player.hp;
          this.player.hp = Math.min(this.player.maxHp, this.player.hp + pickup.healAmount);
          const healed = Math.round(this.player.hp - before);
          if (healed > 0) {
            this.floatingText(this.player.x, this.player.y - 96, `+${healed} HP`, '#8dffb8');
            sound.heal();
          } else {
            this.floatingText(this.player.x, this.player.y - 96, 'HP FULL', '#8dffb8');
            sound.coin();
          }
          this.sparksCoin.explode(12, pickup.x, pickup.y);
          this.updateHpHud();
        }
        pickup.collider?.destroy();
        pickup.collider = undefined;
        pickup.destroy();
        this.healPickups.splice(i, 1);
      }
    }

    if (this.aura) {
      const def = POWER_BY_ID[this.effPower];
      if (this.lastAuraColor !== def.color) {
        this.lastAuraColor = def.color;
        this.aura.setTint(def.color);
      }
      this.aura.setPosition(this.player.x, this.player.y - 20);
    }
    this.updateShieldVisual();

    if (this.saveDirty) {
      this.saveFlushT += dtSec;
      if (this.saveFlushT >= 0.75) this.flushSave();
    }

    this.updatePowerHud();
    this.updateHpHud();
    this.updateBossBar();
    this.updateChaosHud();
    this.updateWeaponHud();
    this.drawChaosFx();
    this.drawQA();
  }

  /** Storm God hammer hits chain a zap to nearby foes within chainRange. */
  private stormChainFrom(first: Enemy, jumps: number, range: number): void {
    const hitSet = new Set<Enemy>([first]);
    let from = first;
    let left = Math.max(0, Math.min(jumps, 5));
    while (left > 0) {
      let next: Enemy | null = null;
      let bestD = range;
      for (const e of this.waves.enemies) {
        if (e.dead || hitSet.has(e)) continue;
        const d = Math.hypot(e.x - from.x, e.y - from.y);
        if (d < bestD) {
          bestD = d;
          next = e;
        }
      }
      if (!next) break;
      hitSet.add(next);
      left--;
      const dmg = this.powerDamage(8);
      fxZap(
        this,
        this.fxGroup,
        from.x,
        from.y - 28,
        next.x,
        next.y - 28,
        0xffe14d,
        4,
        170,
        10,
      );
      this.dealPowerDamage(next, dmg, Math.sign(next.x - from.x) || 1, false, 3);
      from = next;
    }
  }

  /** Bookkeeping when a power projectile lands (objectives, sweeps, style). */
  private notePowerHit(style = 3): void {
    this.powerCastHits++;
    this.powerHitCount++;
    this.addObjStat('powerHits');
    if (this.powerCastHits === 2) {
      this.powerSweeps++;
      this.addObjStat('sweeps');
    }
    this.director?.addStyle(style, this.directorHost);
  }

  private updateProjectiles(dt: number): void {
    const p = this.player;
    for (let i = this.projectiles.length - 1; i >= 0; i--) {
      const b = this.projectiles[i];
      const bx = b.x;
      const by = b.y;
      // Sovereign seeking orbs steer toward the nearest live target.
      if (b.homing > 0 && !b.boomerang) {
        let best: Enemy | null = null;
        let bestD = 520;
        for (const e of this.waves.enemies) {
          if (e.dead) continue;
          if (e.lastHitId === b.hitKey) continue;
          const d = Math.hypot(e.x - b.x, e.y - 30 - b.y);
          if (d < bestD) {
            bestD = d;
            best = e;
          }
        }
        if (best) b.steer(best.x, best.y - 30, dt);
      }
      const gone = b.update(dt, p.x, p.y, ARENA_W);
      const isWeaponBolt =
        b.tag.startsWith('weapon') || b.tag === 'iai-wave';
      const isPowerBolt = b.tag.startsWith('power');
      const consume = (): boolean => {
        if (b.boomerang) return false;
        b.hitsLeft--;
        return b.hitsLeft <= 0;
      };
      if (!b.dead) {
        for (const e of [...this.waves.enemies]) {
          if (b.dead) break;
          if (e.dead || e.lastHitId === b.hitKey) continue;
          if (Math.abs(e.x - b.x) > e.halfWidth + 18) continue;
          if (Math.abs(e.y - 30 - b.y) > 90) continue;
          e.lastHitId = b.hitKey;
          b.hitCount++;
          const knockDir = Math.sign(e.x - b.x) || p.facingDir;
          e.applyCrowdControl(b.slow, b.slowTime, b.root);
          const res = this.dealDamage(
            e,
            b.dmg,
            knockDir,
            b.heavy || b.dmg >= 16,
          );
          if (res !== 'immune') {
            if (b.knock > 0) e.setVelocity(knockDir * b.knock, -240);
            if (b.pull > 0) {
              const pullV = Phaser.Math.Clamp((p.x - e.x) * 5.5, -720, 720);
              e.setVelocity(pullV, -160);
            }
            this.sparksHit.explode(5, b.x, b.y);
            if (isWeaponBolt) this.weaponDealt.add(e);
            if (isPowerBolt) this.notePowerHit(3);
          }
          if (b.tag === 'power-storm') {
            this.stormChainFrom(e, POWER_TUNING.storm.chain ?? 4, POWER_TUNING.storm.chainRange ?? 170);
          }
          if (consume()) {
            b.fizzle();
            break;
          }
        }
        for (const c of this.crates) {
          if (b.dead) break;
          if (c.dead || c.lastHitId === b.hitKey) continue;
          if (Math.abs(c.rect.x - b.x) > CRATE_HALF + 18) continue;
          if (Math.abs(c.rect.y - b.y) > 66) continue;
          c.lastHitId = b.hitKey;
          this.damageCrate(c, b.dmg, Math.sign(b.x - c.rect.x) || p.facingDir);
          if (consume()) {
            b.fizzle();
            break;
          }
        }
        for (const bar of [...this.barricades]) {
          if (b.dead) break;
          if (bar.dead || bar.lastHitId === b.hitKey) continue;
          if (Math.abs(bar.rect.x - b.x) > bar.def.w / 2 + 18) continue;
          if (Math.abs(bar.rect.y - b.y) > 66) continue;
          bar.lastHitId = b.hitKey;
          this.damageBarricade(bar, b.dmg, Math.sign(b.x - bar.rect.x) || p.facingDir);
          if (consume()) {
            b.fizzle();
            break;
          }
        }
        for (const brl of [...this.barrels]) {
          if (b.dead) break;
          if (brl.dead || brl.lastHitId === b.hitKey) continue;
          if (Math.abs(brl.rect.x - b.x) > BARREL_HALF + 18) continue;
          if (Math.abs(brl.rect.y - b.y) > 66) continue;
          brl.lastHitId = b.hitKey;
          this.damageBarrel(brl, b.dmg, Math.sign(b.x - brl.rect.x) || p.facingDir);
          if (consume()) {
            b.fizzle();
            break;
          }
        }
      }
      if (gone || b.dead) {
        // Web bolts that miss splat and leave a sticky burst behind.
        if (b.tag === 'power-web' && b.hitCount === 0) {
          fxRing(this, this.fxGroup, bx, by, 4, 30, 0x7dffb0, 3, 240, 0.8);
          fxBurst(this, this.fxGroup, bx, by, 0x7dffb0, 6, 34, 0.4, 280);
        }
        this.projectiles.splice(i, 1);
      }
    }
  }
}
