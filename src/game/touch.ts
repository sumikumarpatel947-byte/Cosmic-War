export type TouchMode = 'auto' | 'on' | 'off';

type ActionName = 'melee' | 'power' | 'jump' | 'sprint' | 'swap';

/**
 * Shared input snapshot read by PlayScene.
 *  - left/right come ONLY from the left-thumb movement joystick.
 *  - jump/special/attack/dash are held states driven by their own buttons.
 *  - melee and swap also queue an edge on press so a quick tap always lands.
 */
export const touch = {
  left: false,
  right: false,
  jump: false,
  dash: false,
  special: false,
  attack: false,
};

const queues = {
  melee: 0,
  swap: 0,
};

const MODE_KEY = 'shcw-touch-mode-v1';
const PAD_SELECTOR = '#tc-pad';
const KNOB_SELECTOR = '#tc-knob';
/** Horizontal travel threshold (fraction of stick radius). */
const STICK_DEADZONE = 0.22;

const ACTION_SELECTORS: Record<ActionName, string> = {
  melee: '#tc-melee',
  power: '#tc-power',
  jump: '#tc-jump',
  sprint: '#tc-sprint',
  swap: '#tc-swap',
};

let rootEl: HTMLElement | null = null;
let padEl: HTMLElement | null = null;
let knobEl: HTMLElement | null = null;
let toggleEl: HTMLButtonElement | null = null;
let mode: TouchMode = 'auto';
let initialized = false;
let padPointerId: number | null = null;
const pointerActions = new Map<number, ActionName>();
const actionPointers: Record<ActionName, Set<number>> = {
  melee: new Set<number>(),
  power: new Set<number>(),
  jump: new Set<number>(),
  sprint: new Set<number>(),
  swap: new Set<number>(),
};
const buttons: Record<ActionName, HTMLButtonElement | null> = {
  melee: null,
  power: null,
  jump: null,
  sprint: null,
  swap: null,
};

function isTouchMode(value: unknown): value is TouchMode {
  return value === 'auto' || value === 'on' || value === 'off';
}

function readStoredMode(): TouchMode {
  try {
    const raw = localStorage.getItem(MODE_KEY);
    return isTouchMode(raw) ? raw : 'auto';
  } catch {
    return 'auto';
  }
}

function storeMode(next: TouchMode): void {
  try {
    localStorage.setItem(MODE_KEY, next);
  } catch {
    /* storage unavailable */
  }
}

function deviceWantsTouch(): boolean {
  const mq = (query: string): boolean => {
    try {
      return typeof window.matchMedia === 'function' && window.matchMedia(query).matches;
    } catch {
      return false;
    }
  };
  const coarse = mq('(pointer: coarse)') || mq('(any-pointer: coarse)');
  const noHover = mq('(hover: none)');
  const hasTouchApi =
    'ontouchstart' in window || (navigator.maxTouchPoints ?? 0) > 0;
  return coarse || (noHover && hasTouchApi);
}

function touchShouldShow(): boolean {
  return mode === 'on' || (mode === 'auto' && deviceWantsTouch());
}

function applyVisibility(): void {
  const shown = touchShouldShow();
  rootEl?.classList.toggle('hidden', !shown);
  document.documentElement.classList.toggle('touch-on', shown);
  if (rootEl) rootEl.setAttribute('aria-hidden', shown ? 'false' : 'true');
  if (toggleEl) {
    toggleEl.textContent = `TOUCH CONTROLS: ${mode.toUpperCase()}`;
    toggleEl.dataset.mode = mode;
    toggleEl.setAttribute('aria-label', `Touch controls ${mode}. Activate to change mode.`);
  }
  if (!shown) resetTouch();
}

export function setTouchMode(next: TouchMode): void {
  if (!isTouchMode(next)) return;
  mode = next;
  storeMode(mode);
  applyVisibility();
}

export function cycleTouchMode(): TouchMode {
  const order: TouchMode[] = ['auto', 'on', 'off'];
  const idx = order.indexOf(mode);
  setTouchMode(order[(idx + 1) % order.length]);
  return mode;
}

export function getTouchMode(): TouchMode {
  return mode;
}

/** Drops queued melee/swap edges without touching held states. */
export function drainTouchEdges(): void {
  queues.melee = 0;
  queues.swap = 0;
}

export function consumeTouchMelee(): boolean {
  if (queues.melee <= 0) return false;
  queues.melee--;
  return true;
}

export function consumeTouchSwap(): boolean {
  if (queues.swap <= 0) return false;
  queues.swap--;
  return true;
}

function clearPadState(): void {
  padPointerId = null;
  touch.left = false;
  touch.right = false;
  if (padEl) {
    padEl.classList.remove('active', 'dir-left', 'dir-right', 'dir-up', 'dir-down');
  }
  if (knobEl) {
    knobEl.style.transform = 'translate(-50%, -50%)';
  }
}

/**
 * The joystick is movement-only: horizontal offset drives left/right and the
 * knob follows the thumb in 2D for visual feedback. Vertical drag never
 * triggers jump or dash from the stick.
 */
function applyPadAxis(nx: number): void {
  const left = nx < -STICK_DEADZONE;
  const right = nx > STICK_DEADZONE;
  touch.left = left;
  touch.right = right;
  if (padEl) {
    padEl.classList.toggle('active', padPointerId !== null);
    padEl.classList.toggle('dir-left', left);
    padEl.classList.toggle('dir-right', right);
  }
}

function updatePadFromPointer(e: PointerEvent): void {
  if (!padEl) return;
  const rect = padEl.getBoundingClientRect();
  if (rect.width <= 0 || rect.height <= 0) return;
  const cx = rect.left + rect.width / 2;
  const cy = rect.top + rect.height / 2;
  const travel = Math.max(1, Math.min(rect.width, rect.height) * 0.35);
  const rawX = (e.clientX - cx) / travel;
  const rawY = (e.clientY - cy) / travel;
  const len = Math.hypot(rawX, rawY);
  const nx = len > 1 ? rawX / len : rawX;
  const ny = len > 1 ? rawY / len : rawY;
  applyPadAxis(nx);
  if (knobEl) {
    knobEl.style.transform = `translate(calc(-50% + ${(nx * travel).toFixed(1)}px), calc(-50% + ${(ny * travel).toFixed(1)}px))`;
  }
}

function padPointerDown(e: PointerEvent): void {
  if (!padEl) return;
  if (padPointerId !== null) return;
  if (e.pointerType === 'mouse' && e.button !== 0) return;
  e.preventDefault();
  e.stopPropagation();
  padPointerId = e.pointerId;
  try {
    padEl.setPointerCapture(e.pointerId);
  } catch {
    /* synthetic / unsupported pointer capture */
  }
  updatePadFromPointer(e);
}

function padPointerMove(e: PointerEvent): void {
  if (e.pointerId !== padPointerId) return;
  e.preventDefault();
  updatePadFromPointer(e);
}

function releasePadPointer(pointerId: number): void {
  if (pointerId !== padPointerId) return;
  clearPadState();
}

function syncActionState(action: ActionName): void {
  const held = actionPointers[action].size > 0;
  if (action === 'melee') touch.attack = held;
  else if (action === 'power') touch.special = held;
  else if (action === 'jump') touch.jump = held;
  else if (action === 'sprint') touch.dash = held;
  buttons[action]?.classList.toggle('active', held);
}

function pressAction(action: ActionName, pointerId: number, button: HTMLButtonElement): void {
  if (pointerActions.has(pointerId)) return;
  pointerActions.set(pointerId, action);
  actionPointers[action].add(pointerId);
  if (action === 'melee') {
    queues.melee = Math.min(2, queues.melee + 1);
  } else if (action === 'swap') {
    queues.swap = Math.min(2, queues.swap + 1);
  }
  syncActionState(action);
  button.classList.add('pressed');
}

function releasePointer(pointerId: number): void {
  if (pointerId === padPointerId) {
    clearPadState();
  }
  const action = pointerActions.get(pointerId);
  if (!action) return;
  pointerActions.delete(pointerId);
  actionPointers[action].delete(pointerId);
  syncActionState(action);
  if (actionPointers[action].size === 0) {
    buttons[action]?.classList.remove('pressed');
  }
}

/** Releases every held direction/action and clears queues (pause, reset, blur). */
export function resetTouch(): void {
  clearPadState();
  for (const id of [...pointerActions.keys()]) {
    const action = pointerActions.get(id);
    if (action) actionPointers[action].delete(id);
  }
  pointerActions.clear();
  (Object.keys(actionPointers) as ActionName[]).forEach((action) => {
    actionPointers[action].clear();
    buttons[action]?.classList.remove('pressed', 'active');
  });
  touch.attack = false;
  touch.special = false;
  touch.jump = false;
  touch.dash = false;
  touch.left = false;
  touch.right = false;
  queues.melee = 0;
  queues.swap = 0;
}

function bindActionButton(action: ActionName): void {
  const btn = buttons[action];
  if (!btn) return;

  const down = (e: PointerEvent): void => {
    if (e.pointerType === 'mouse' && e.button !== 0) return;
    e.preventDefault();
    e.stopPropagation();
    try {
      btn.setPointerCapture(e.pointerId);
    } catch {
      /* synthetic / unsupported pointer capture */
    }
    pressAction(action, e.pointerId, btn);
  };
  const up = (e: PointerEvent): void => {
    releasePointer(e.pointerId);
  };

  btn.addEventListener('pointerdown', down);
  btn.addEventListener('pointerup', up);
  btn.addEventListener('pointercancel', up);
  btn.addEventListener('lostpointercapture', up);
  btn.addEventListener('contextmenu', (e) => e.preventDefault());

  // Keyboard activation (Enter/Space) fires a click with detail === 0.
  btn.addEventListener('click', (e) => {
    if (e.detail !== 0) return;
    e.preventDefault();
    if (action === 'melee') {
      queues.melee = Math.min(2, queues.melee + 1);
      return;
    }
    if (action === 'swap') {
      queues.swap = Math.min(2, queues.swap + 1);
      return;
    }
    // Keyboard taps mirror a short physical press for held actions.
    const setHeld = (on: boolean): void => {
      if (on && actionPointers[action].size > 0) return;
      if (action === 'power') touch.special = on;
      else if (action === 'jump') touch.jump = on;
      else if (action === 'sprint') touch.dash = on;
      btn.classList.toggle('active', on);
    };
    setHeld(true);
    window.setTimeout(() => setHeld(false), 100);
  });
}

function onWindowPointerRelease(e: PointerEvent): void {
  releasePointer(e.pointerId);
}

function bindPad(): void {
  if (!padEl) return;
  padEl.addEventListener('pointerdown', padPointerDown);
  padEl.addEventListener('pointermove', padPointerMove);
  padEl.addEventListener('pointerup', (e) => {
    e.preventDefault();
    releasePadPointer(e.pointerId);
  });
  padEl.addEventListener('pointercancel', (e) => {
    releasePadPointer(e.pointerId);
  });
  padEl.addEventListener('lostpointercapture', (e) => {
    releasePadPointer(e.pointerId);
  });
  padEl.addEventListener('contextmenu', (e) => e.preventDefault());
}

export function initTouchControls(exposeDebug = false): void {
  if (initialized) return;
  initialized = true;

  rootEl = document.getElementById('touch-controls');
  padEl = rootEl?.querySelector<HTMLElement>(PAD_SELECTOR) ?? null;
  knobEl = rootEl?.querySelector<HTMLElement>(KNOB_SELECTOR) ?? null;
  toggleEl = document.getElementById('touch-toggle') as HTMLButtonElement | null;
  (Object.keys(ACTION_SELECTORS) as ActionName[]).forEach((action) => {
    buttons[action] =
      rootEl?.querySelector<HTMLButtonElement>(ACTION_SELECTORS[action]) ?? null;
  });

  bindPad();
  (Object.keys(ACTION_SELECTORS) as ActionName[]).forEach(bindActionButton);
  rootEl?.addEventListener('contextmenu', (e) => e.preventDefault());

  toggleEl?.addEventListener('click', () => {
    cycleTouchMode();
    toggleEl?.blur();
  });

  window.addEventListener('blur', resetTouch);
  document.addEventListener('visibilitychange', () => {
    if (document.hidden) resetTouch();
  });
  window.addEventListener('pointerup', onWindowPointerRelease, true);
  window.addEventListener('pointercancel', onWindowPointerRelease, true);

  const coarseQueries: MediaQueryList[] = [];
  try {
    coarseQueries.push(
      window.matchMedia('(pointer: coarse)'),
      window.matchMedia('(any-pointer: coarse)'),
      window.matchMedia('(hover: none)'),
    );
  } catch {
    /* matchMedia unavailable */
  }
  const onChange = (): void => {
    if (mode === 'auto') applyVisibility();
  };
  for (const mq of coarseQueries) {
    if (typeof mq.addEventListener === 'function') mq.addEventListener('change', onChange);
  }

  // URL override for QA/hybrid testing: ?touch=1 / ?touch=0 / ?touch=auto.
  const stored = readStoredMode();
  let urlMode: TouchMode | null = null;
  try {
    const raw = new URLSearchParams(window.location.search).get('touch');
    if (raw === '1' || raw === 'on') urlMode = 'on';
    else if (raw === '0' || raw === 'off') urlMode = 'off';
    else if (raw === 'auto') urlMode = 'auto';
  } catch {
    /* ignore malformed query */
  }
  mode = urlMode ?? stored;
  applyVisibility();

  if (exposeDebug) {
    (
      window as unknown as {
        __touch?: {
          getMode: () => TouchMode;
          setMode: (m: TouchMode) => void;
          isVisible: () => boolean;
          reset: () => void;
        };
      }
    ).__touch = {
      getMode: () => mode,
      setMode: (m: TouchMode) => setTouchMode(m),
      isVisible: () => !!rootEl && !rootEl.classList.contains('hidden'),
      reset: resetTouch,
    };
  }
}
