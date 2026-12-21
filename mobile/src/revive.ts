// A page drawn again when it went blank or does not answer. The phone's system ends a web view's
// page process when it needs the memory, most often while the app waits in the background;
// `react-native-webview` hears it (iOS `webViewWebContentProcessDidTerminate`, Android
// `onRenderProcessGone`) and, unless the app answers, does nothing more: WebKit no longer reloads by
// itself once the delegate is there, and Android's view is dead.
//
// The page must show itself drawn (a probe that finds text in its body, from the portal's origin)
// within a window: `loadMs` after a web view is mounted, `frontMs` after the app comes back in
// front. The load events of the web view are not used: on Android a client-side navigation
// (`pushState`) sends a load start and no load end, on iOS it sends a load end.
// A failure is a window that ends without a drawn page, the page's process ended, or a load of the
// top frame that failed on a connected phone (a server error, 5xx, or no answer from the server). Each failure mounts a new web view after 1, 3, 8, then 15 s (at once when
// the process ended); after the third failed reload MOB-05 bis shows (D1 (suite) v49
// `MEspaceNeRepondPas`), the fourth reload as a try; after it, only « Réessayer » reloads. A
// failure that comes `aliveMs` or more after the page showed drawn (with no server error since its
// view was mounted) starts the count again: a page whose process ends soon after each draw is not
// reloaded forever.
//
// A pure machine, tested off the phone with the events of both platforms; `App.tsx` feeds it the
// events and a tick every second, and runs its effects.
import { fromPortal, type Posted } from './bridge'

export const REVIVE = {
  /** How long a newly mounted view has to show its page drawn. */
  loadMs: 20_000,
  /** How long the page has to show itself drawn once the app is back in front. */
  frontMs: 5_000,
  /** The delays before each automatic reload; there are as many reloads as delays. */
  retryMs: [1_000, 3_000, 8_000, 15_000],
  /** Failed reloads after which MOB-05 bis shows. */
  screenAfter: 3,
  /** How long a drawn page must live for its next failure to start the count again. */
  aliveMs: 30_000,
  /** A gap between two ticks longer than this: the app's clock rested in the background. */
  restMs: 3_000,
} as const

type Limits = {
  loadMs: number
  frontMs: number
  retryMs: readonly number[]
  screenAfter: number
  aliveMs: number
  restMs: number
}

/** The key of the probe's answer: no message of the grammar carries it. */
const PROBE_KEY = 'ivProbe'

export type PageState = 'loading' | 'painted' | 'blank'

/**
 * The script that asks the page whether it is drawn: `loading` while the document is read,
 * `painted` when its body shows text (every page of the portal carries the « Démonstration »
 * banner), `blank` otherwise. A page whose process ended never runs it: its silence is the answer.
 */
export const PROBE = `(function(){try{var b=document.body;var s=document.readyState==='loading'?'loading':(b&&(b.innerText||'').trim().length>0?'painted':'blank');window.ReactNativeWebView&&window.ReactNativeWebView.postMessage(JSON.stringify({${PROBE_KEY}:s}));}catch(e){}})();true;`

/** The probe's answer, if the message is one and comes from the portal; null otherwise. */
export function readProbe(posted: Posted, portal: string): PageState | null {
  if (typeof posted.data !== 'string' || !posted.data.includes(PROBE_KEY)) return null
  if (!fromPortal(posted.url, portal)) return null
  let value: unknown
  try {
    value = JSON.parse(posted.data)
  } catch {
    return null
  }
  if (!value || typeof value !== 'object') return null
  const state = (value as Record<string, unknown>)[PROBE_KEY]
  return state === 'loading' || state === 'painted' || state === 'blank' ? state : null
}

/** Whether the top frame's status is a failure: a server error, never a 4xx the page explains. */
export function serverFailed(status: number): boolean {
  return status >= 500
}

/**
 * The address to load again: where the page was, if it is a page of the portal; the portal
 * otherwise, and for a step of the sign-in or sign-out (`/auth/…`), which a second load would
 * repeat or refuse.
 */
export function reloadAt(last: string | null, portal: string): string {
  if (!last || !fromPortal(last, portal)) return portal
  return new URL(last).pathname.startsWith('/auth/') ? portal : last
}

export type ReviveState = {
  /** The web view mounted last (the shell's `reload` key). */
  view: number
  /** Reloads made in this run of failures. */
  attempts: number
  /**
   * Whether the page of this view has shown itself drawn once, a server's error page excepted: the
   * launch screen covers the view until then (D1 v239 `MAppLancement`).
   */
  shown: boolean
  /** When the page of this view first showed drawn; null before, and after a failure. */
  drawnAt: number | null
  /** The last tick; a long gap after it is a rest in the background, not a silent page. */
  lastTick: number | null
  /** A failed load since the view was mounted: a drawn error page is no success. */
  loadFailed: boolean
  /** The time by which the page must show itself drawn; null when nothing is awaited. */
  until: number | null
  /** The time of the next reload; null when none is planned. */
  retryAt: number | null
  /** Whether that reload shows as a try on MOB-05 bis (the fourth one). */
  retryShown: boolean
  /** MOB-05 bis: hidden, shown, or shown while a try runs. */
  screen: 'idle' | 'trying' | null
}

export type ReviveEvent =
  /** A new web view is on screen. */
  | { type: 'mounted'; view: number; at: number }
  /** The app is back in front and the page uncovered. */
  | { type: 'front'; at: number }
  /** The probe's answer, from the portal's origin. */
  | { type: 'answer'; state: PageState; at: number }
  /** A load of the top frame of the view `view` failed, the phone connected: a server error, or no answer. */
  | { type: 'load-failed'; view: number; at: number }
  /** The system ended the page's process of the view `view`. */
  | { type: 'ended'; view: number; at: number }
  /** « Réessayer » of MOB-05 bis. */
  | { type: 'retry'; at: number }
  /** Every second; `offline` while MOB-05 covers the page, when nothing can be judged. */
  | { type: 'tick'; at: number; offline: boolean }

/** What the shell does after an event: ask the page, mount a new view, or nothing. */
export type ReviveEffect = 'probe' | 'reload' | null

export const reviveInitial: ReviveState = {
  view: 0,
  attempts: 0,
  shown: false,
  drawnAt: null,
  lastTick: null,
  loadFailed: false,
  until: null,
  retryAt: null,
  retryShown: false,
  screen: null,
}

type Step = { state: ReviveState; effect: ReviveEffect }

/** The planned reload, now. */
function reload(state: ReviveState): Step {
  return {
    state: {
      ...state,
      retryAt: null,
      until: null,
      screen: state.retryShown ? 'trying' : state.screen,
    },
    effect: 'reload',
  }
}

/**
 * A failure: the next reload planned, MOB-05 bis shown from the third failed reload. A page that
 * stays silent under the launch screen (`silent`, never drawn) is reloaded at once, and hands over
 * to MOB-05 bis if it stays silent again (D1 (suite) v53 `MAppLancementAttente`, state 5).
 */
function failed(
  state: ReviveState,
  at: number,
  now: boolean,
  limits: Limits,
  silent = false,
): Step {
  if (state.retryAt !== null)
    return { state: { ...state, until: null, drawnAt: null }, effect: null }
  // A page that lived long enough after it showed drawn: this failure opens a new run.
  const lived = state.drawnAt !== null && at - state.drawnAt >= limits.aliveMs
  const attempts = lived ? 0 : state.attempts
  if (attempts >= limits.retryMs.length)
    return { state: { ...state, until: null, drawnAt: null, screen: 'idle' }, effect: null }
  const veiled = silent && !state.shown
  const screen = attempts >= limits.screenAfter || (veiled && attempts >= 1) ? 'idle' : state.screen
  const delay = now || (veiled && attempts === 0) ? 0 : (limits.retryMs[attempts] as number)
  const next: ReviveState = {
    ...state,
    attempts: attempts + 1,
    drawnAt: null,
    until: null,
    retryAt: at + delay,
    retryShown: screen !== null,
    screen,
  }
  return delay === 0 ? reload(next) : { state: next, effect: null }
}

export function revive(state: ReviveState, event: ReviveEvent, limits: Limits = REVIVE): Step {
  switch (event.type) {
    case 'mounted':
      return {
        // A new view: no failed load yet, no reload left to make, its page awaited.
        state: {
          ...state,
          view: event.view,
          shown: false,
          drawnAt: null,
          loadFailed: false,
          retryAt: null,
          until: event.at + limits.loadMs,
        },
        effect: null,
      }
    case 'front':
      // A reload planned keeps its course. A window still open (a view still loading) gets at
      // least the time of a return: its clock rested in the background.
      if (state.retryAt !== null) return { state, effect: null }
      return {
        state: { ...state, until: Math.max(state.until ?? 0, event.at + limits.frontMs) },
        effect: 'probe',
      }
    case 'answer':
      if (event.state !== 'painted') return { state, effect: null }
      // A server's error page drawn is no page: the launch screen stays over it, the failure
      // keeps its course (D1 (suite) v53, state 5).
      if (state.loadFailed) return { state, effect: null }
      // Drawn: a planned reload is dropped and MOB-05 bis goes. The count starts again only once
      // the page has lived `aliveMs` (`failed`).
      return {
        state: {
          ...state,
          shown: true,
          drawnAt: state.drawnAt ?? event.at,
          until: null,
          retryAt: null,
          retryShown: false,
          screen: null,
        },
        effect: null,
      }
    case 'load-failed':
      // Only the view on screen: the error of a view a reload took down is no failure of the next.
      if (event.view !== state.view) return { state, effect: null }
      return failed({ ...state, loadFailed: true }, event.at, false, limits)
    case 'ended':
      // Only the view on screen: a view taken down by a reload is no failure.
      if (event.view !== state.view) return { state, effect: null }
      return failed(state, event.at, true, limits)
    case 'retry':
      return reload({ ...state, retryShown: true })
    case 'tick': {
      const rested = state.lastTick !== null && event.at - state.lastTick > limits.restMs
      const ticked = { ...state, lastTick: event.at }
      // Offline, MOB-05 covers the page and the shell reloads once back online.
      if (event.offline) return { state: ticked, effect: null }
      if (ticked.retryAt !== null && event.at >= ticked.retryAt) return reload(ticked)
      if (ticked.until === null) return { state: ticked, effect: null }
      // The first tick after a rest in the background, before the app's 'front': a window that
      // ran out meanwhile gets the time of a return, as 'front' gives it.
      if (rested && event.at >= ticked.until)
        return { state: { ...ticked, until: event.at + limits.frontMs }, effect: 'probe' }
      if (event.at >= ticked.until) return failed(ticked, event.at, false, limits, true)
      return { state: ticked, effect: 'probe' }
    }
  }
}
