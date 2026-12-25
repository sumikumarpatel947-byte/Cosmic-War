/**
 * CrazyGames SDK integration stubs.
 *
 * Replace the bodies with the real SDK calls at Full Launch:
 *   - triggerMidgameAd: call `window.CrazyGames.SDK.ad.requestAd('midgame', { adFinished, adError })`
 *     and invoke `onComplete` from both callbacks so gameplay can never hang.
 *   - triggerRewardedAd: call `window.CrazyGames.SDK.ad.requestAd('rewarded', { adFinished, adError })`
 *     and invoke `onComplete(true)` on adFinished / `onComplete(false)` on adError.
 */

export function triggerMidgameAd(onComplete: () => void): void {
  onComplete();
}

export function triggerRewardedAd(
  onComplete: (rewarded: boolean) => void,
): void {
  onComplete(true);
}
