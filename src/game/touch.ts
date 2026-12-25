export const touch = {
  left: false,
  right: false,
  jump: false,
  dash: false,
  special: false,
};

export function resetTouch(): void {
  touch.left = false;
  touch.right = false;
  touch.jump = false;
  touch.dash = false;
  touch.special = false;
}

export function initTouchControls(): void {
  const isTouch =
    'ontouchstart' in window || navigator.maxTouchPoints > 0;
  if (!isTouch) return;

  const root = document.getElementById('touch-controls');
  if (!root) return;
  root.classList.remove('hidden');

  root.querySelectorAll<HTMLButtonElement>('button[data-t]').forEach((btn) => {
    const key = btn.dataset.t as keyof typeof touch;
    const on = (e: Event) => {
      e.preventDefault();
      touch[key] = true;
    };
    const off = (e: Event) => {
      e.preventDefault();
      touch[key] = false;
    };
    btn.addEventListener('pointerdown', on);
    btn.addEventListener('pointerup', off);
    btn.addEventListener('pointercancel', off);
    btn.addEventListener('pointerleave', off);
    btn.addEventListener('lostpointercapture', off);
    btn.addEventListener('contextmenu', (e) => e.preventDefault());
  });

  window.addEventListener('blur', resetTouch);
  document.addEventListener('visibilitychange', () => {
    if (document.hidden) resetTouch();
  });
}
