export type TouchMode = 'auto' | 'on' | 'off';

type ActionName = 'melee' | 'power' | 'swap';

/**
 * Shared input snapshot read by PlayScene. Move/jump/dash/power are held
 * states; melee and swap are edge queues consumed once per press.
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
  swap: new Set<number>(),
};
let buttons: Record<ActionName, HTMLButtonElement | null> = {
  melee: null,
  power: null,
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
  touch.jump = false;
  touch.dash = false;
  if (padEl) {
    padEl.classList.remove('active', 'dir-left', 'dir-right', 'dir-up', 'dir-down');
  }
  if (knobEl) {
    knobEl.style.transform = 'translate(-50%, -50%)';
  }
}

function applyPadAxis(nx: number, ny: number): void {
  // nx/ny are clamped knob offsets in [-1, 1]; a generous deadzone keeps
  // the 4-way pad from firing on tiny thumb wobble.
  const dead = 0.3;
  const left = nx < -dead;
  const right = nx > dead;
  const jump = ny < -dead;
  const dash = ny > dead;
  touch.left = left;
  touch.right = right;
  touch.jump = jump;
  touch.dash = dash;
  if (padEl) {
    padEl.classList.toggle('active', nx !== 0 || ny !== 0);
    padEl.classList.toggle('dir-left', left);
    padEl.classList.toggle('dir-right', right);
    padEl.classList.toggle('dir-up', jump);
    padEl.classList.toggle('dir-down', dash);
  }
}

function updatePadFromPointer(e: PointerEvent): void {
  if (!padEl) return;
  const rect = padEl.getBoundingClientRect();
  if (rect.width <= 0 || rect.height <= 0) return;
  const cx = rect.left + rect.width / 2;
  const cy = rect.top + rect.height / 2;
  const travel = Math.max(1, Math.min(rect.width, rect.height) * 0.36);
  const rawX = (e.clientX - cx) / travel;
  const rawY = (e.clientY - cy) / travel;
  const len = Math.hypot(rawX, rawY);
  const nx = len > 1 ? rawX / len : rawX;
  const ny = len > 1 ? rawY / len : rawY;
  applyPadAxis(nx, ny);
  if (knobEl) {
    knobEl.style.transform = `translate(calc(-50% + ${(nx * travel).toFixed(1)}px), calc(-50% + ${(ny * travel).toFixed(1)}px))`;
  }
}

function padPointerDown(e: PointerEvent): void {
  if (!padEl) return;
  if (padPointerId !== null) return;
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

function actionForPointer(pointerId: number): ActionName | undefined {
  return pointerActions.get(pointerId);
}

function syncActionState(action: ActionName): void {
  const held = actionPointers[action].size > 0;
  if (action === 'melee') touch.attack = held;
  else if (action === 'power') touch.special = held;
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
  const action = actionForPointer(pointerId);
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
    if (action) {
      actionPointers[action].delete(id);
      buttons[action]?.classList.remove('pressed', 'active');
    }
  }
  pointerActions.clear();
  actionPointers.melee.clear();
  actionPointers.power.clear();
  actionPointers.swap.clear();
  touch.attack = false;
  touch.special = false;
  touch.left = false;
  touch.right = false;
  touch.jump = false;
  touch.dash = false;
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
    if (action === 'melee') queues.melee = Math.min(2, queues.melee + 1);
    else if (action === 'swap') queues.swap = Math.min(2, queues.swap + 1);
    else {
      // Keyboard power tap: mirror the pad's tap-vs-hold semantics with a
      // short press window. Held pointer presses are handled above.
      touch.special = true;
      window.setTimeout(() => {
        if (actionPointers.power.size === 0 && pointerActionsHasAction('power') === false) {
          touch.special = false;
        }
      }, 80);
    }
  });
}

function pointerActionsHasAction(action: ActionName): boolean {
  return actionPointers[action].size > 0;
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
  buttons = {
    melee: rootEl?.querySelector<HTMLButtonElement>('#tc-melee') ?? null,
    power: rootEl?.querySelector<HTMLButtonElement>('#tc-power') ?? null,
    swap: rootEl?.querySelector<HTMLButtonElement>('#tc-swap') ?? null,
  };

  bindPad();
  (Object.keys(buttons) as ActionName[]).forEach(bindActionButton);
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
