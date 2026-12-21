// The waiting of the launch screen (D1 (suite) v53 `MAppLancementAttente`, after D1 v239
// `MAppLancement`): the pure rule; the drawing is `screens/launch.tsx`.
//
// - The clock runs from the screen's first showing, and goes on across the reload of a page that
//   did not draw (the screen stays as it is, the bar where it was, the line kept).
// - Nothing before 2 s: a page that loads fast never shows a wait. Then the kit's bar, following
//   the web view's approached progress, capped at 90 % and never going back.
// - A bar still for 1.5 s stalls: a sheen runs over it, or its tip beats under « Réduire les
//   animations ».
// - At 10 s, « Le chargement est plus long que d'habitude. », said once.
// - The first page drawn fills the bar, then the screen fades; MOB-05 bis takes over with a fade
//   and no fill (`src/revive.ts` decides when).
export const LAUNCH = {
  barMs: 2_000,
  slowMs: 10_000,
  stallMs: 1_500,
  /** The least the bar shows when it appears (the frame's state 1). */
  floor: 0.2,
  cap: 0.9,
} as const

export type LaunchClock = {
  /** When the screen first showed. */
  start: number
  /** The progress shown, 0 to the cap. */
  progress: number
  /** The last time it went forward; null before. */
  steppedAt: number | null
}

export const launchClock = (now: number): LaunchClock => ({
  start: now,
  progress: 0,
  steppedAt: null,
})

/** The web view's progress (0 to 1) as the bar shows it: capped, never back. */
export function advance(clock: LaunchClock, raw: number, now: number): LaunchClock {
  const value = Number.isFinite(raw) ? Math.min(LAUNCH.cap, Math.max(0, raw)) : 0
  return value > clock.progress ? { ...clock, progress: value, steppedAt: now } : clock
}

export type LaunchView = { bar: boolean; slow: boolean; stalled: boolean; progress: number }

export function launchView(clock: LaunchClock, now: number): LaunchView {
  const elapsed = now - clock.start
  const bar = elapsed >= LAUNCH.barMs
  // A bar still for 1.5 s once it shows: a step before it appeared does not count.
  const since = Math.max(clock.steppedAt ?? clock.start, clock.start + LAUNCH.barMs)
  return {
    bar,
    slow: elapsed >= LAUNCH.slowMs,
    stalled: bar && now - since >= LAUNCH.stallMs,
    progress: bar ? Math.max(LAUNCH.floor, clock.progress) : clock.progress,
  }
}

/** How the launch screen ends: the page drawn (the bar fills), or another screen takes over. */
export type LaunchEnd = 'drawn' | 'handover' | null

/**
 * The end of the launch screen, from the shell's state: drawn once the page of the view shows
 * itself drawn; handed over to MOB-05 bis or, without a fill nor the screen kept under it, to
 * MOB-05 offline (« Hors connexion : MHorsLigne, sans calque »).
 */
export function launchEnd(shown: boolean, screen: unknown, offline: boolean): LaunchEnd {
  if (shown) return 'drawn'
  return screen !== null || offline ? 'handover' : null
}

/** Whether a new launch screen covers the view: not drawn yet, and nothing else over it. */
export function launchCovers(shown: boolean, screen: unknown, offline: boolean): boolean {
  return launchEnd(shown, screen, offline) === null
}

/**
 * Once the launch screen is gone, the screen reader's focus goes to the page's first heading
 * (D1 (suite) v53, VoiceOver): the script focuses it without scrolling, and nothing is said.
 */
export const FOCUS_HEADING = `(function(){try{var h=document.querySelector('h1,[role="heading"]');if(h){if(!h.hasAttribute('tabindex'))h.setAttribute('tabindex','-1');h.focus({preventScroll:true});}}catch(e){}})();true;`
