// Android's back button (#375): what it does, by what covers the page. A pure rule, tested off
// the phone; `App.tsx` gives the state and does the effect. iOS has no such button.

export type BackState = {
  /** A scan is open over the page. */
  scan: boolean
  /** The Face ID or notifications question is shown. */
  ask: boolean
  /** The lock's phase (`src/lock.ts`): anything but `open` is the lock or its failures. */
  phase: string
  /** The offline screen, or the app switcher's cover, hides the page. */
  offline: boolean
  cover: boolean
  /** The web view has a page to go back to. */
  canGoBack: boolean
}

/**
 * `scan`: the scan is cancelled, as its own cancel; `ask`: the question is left for later, as
 * « Plus tard »; `web`: the portal's previous page; `system`: Android's own (the app goes to the
 * background). The lock is never passed by the back button.
 */
export type BackAction = 'scan' | 'ask' | 'web' | 'system'

export function onBack(state: BackState): BackAction {
  if (state.phase !== 'open' || state.offline || state.cover) return 'system'
  if (state.scan) return 'scan'
  if (state.ask) return 'ask'
  return state.canGoBack ? 'web' : 'system'
}
