import { describe, expect, it } from 'vitest'
import {
  PROBE,
  REVIVE,
  type ReviveEvent,
  type ReviveState,
  readProbe,
  reloadAt,
  revive,
  reviveInitial,
  serverFailed,
} from './revive'

const PORTAL = 'https://investor.1vest.app'
const PAGE = `${PORTAL}/portefeuille`

/** Runs the probe's script against a fake document and returns what it posted. */
function run(doc: { readyState: string; body: { innerText: string } | null }) {
  const posted: string[] = []
  const window = { ReactNativeWebView: { postMessage: (m: string) => posted.push(m) } }
  new Function('window', 'document', PROBE)(window, doc)
  return posted
}

/**
 * The shell as `App.tsx` drives it: a reload mounts the next view at once, and a tick runs every
 * second. Returns the state, the effects seen and the views mounted.
 */
function play(events: ReviveEvent[], from: ReviveState = reviveInitial) {
  let state = from
  const effects: string[] = []
  for (const event of events) {
    const step = revive(state, event)
    state = step.state
    if (step.effect) effects.push(`${event.at}:${step.effect}`)
    if (step.effect === 'reload')
      state = revive(state, { type: 'mounted', view: state.view + 1, at: event.at }).state
  }
  return { state, effects }
}

const ticks = (from: number, to: number, offline = false): ReviveEvent[] =>
  Array.from({ length: Math.floor((to - from) / 1000) + 1 }, (_, i) => ({
    type: 'tick' as const,
    at: from + i * 1000,
    offline,
  }))

const mounted: ReviveEvent = { type: 'mounted', view: 0, at: 0 }

describe('the probe of a drawn page', () => {
  it('says painted, blank or loading from the document', () => {
    expect(run({ readyState: 'complete', body: { innerText: ' Démonstration ' } })).toEqual([
      '{"ivProbe":"painted"}',
    ])
    expect(run({ readyState: 'complete', body: { innerText: '  \n ' } })).toEqual([
      '{"ivProbe":"blank"}',
    ])
    expect(run({ readyState: 'interactive', body: null })).toEqual(['{"ivProbe":"blank"}'])
    expect(run({ readyState: 'loading', body: null })).toEqual(['{"ivProbe":"loading"}'])
  })

  it('reads an answer of the portal only', () => {
    const data = '{"ivProbe":"painted"}'
    expect(readProbe({ data, url: PAGE }, PORTAL)).toBe('painted')
    expect(readProbe({ data, url: 'https://evil.example/x' }, PORTAL)).toBeNull()
    expect(readProbe({ data, url: 'about:blank' }, PORTAL)).toBeNull()
    expect(readProbe({ data, url: undefined }, PORTAL)).toBeNull()
  })

  it('ignores what is not an answer', () => {
    const at = (data: unknown) => readProbe({ data, url: PAGE }, PORTAL)
    expect(at('{"type":"session","signedIn":true}')).toBeNull()
    expect(at('{"ivProbe":"gone"}')).toBeNull()
    expect(at('{"ivProbe":1}')).toBeNull()
    expect(at('ivProbe{')).toBeNull()
    expect(at({ ivProbe: 'painted' })).toBeNull()
  })

  it('counts a server error as a failure, never a 4xx', () => {
    expect([500, 504, 404, 200].map(serverFailed)).toEqual([true, true, false, false])
  })

  it('loads again where the page was, if it is the portal', () => {
    expect(reloadAt(PAGE, PORTAL)).toBe(PAGE)
    expect(reloadAt(null, PORTAL)).toBe(PORTAL)
    expect(reloadAt('https://player.vimeo.com/video/1', PORTAL)).toBe(PORTAL)
    expect(reloadAt('about:blank', PORTAL)).toBe(PORTAL)
    expect(reloadAt(`${PORTAL}/auth/deconnexion`, PORTAL)).toBe(PORTAL)
  })
})

describe('a view mounted', () => {
  it('asks the page each second until it is drawn, then rests', () => {
    const { state, effects } = play([
      mounted,
      ...ticks(1000, 3000),
      { type: 'answer', state: 'loading', at: 3100 },
      { type: 'answer', state: 'blank', at: 3200 },
      ...ticks(4000, 4000),
      { type: 'answer', state: 'painted', at: 4100 },
      ...ticks(5000, 30_000),
    ])
    expect(effects).toEqual(['1000:probe', '2000:probe', '3000:probe', '4000:probe'])
    expect(state).toMatchObject({ until: null, attempts: 0, screen: null })
  })

  it('reloads at once a view never drawn within 20 s', () => {
    const { effects, state } = play([mounted, ...ticks(1000, 21_000)])
    expect(effects.filter((e) => e.endsWith('reload'))).toEqual(['20000:reload'])
    expect(state).toMatchObject({ view: 1, attempts: 1 })
  })

  it('shows MOB-05 bis after the third failed reload, its fourth as a try, then waits for a tap', () => {
    // Every view fails half a second after its mount (a server that answers 5xx at once): the
    // delays add up to 12 s before the third reload, whose failure shows the screen.
    let state = revive(reviveInitial, mounted).state
    const seen: string[] = []
    let shown = state.screen
    for (let at = 0; at <= 60_000; at += 500) {
      const step = revive(
        state,
        at % 1000 === 0
          ? { type: 'tick', at, offline: false }
          : { type: 'load-failed', view: state.view, at },
      )
      state = step.state
      if (state.screen !== shown) {
        shown = state.screen
        seen.push(`${at}:screen:${shown}`)
      }
      if (step.effect === 'reload') {
        seen.push(`${at}:reload`)
        state = revive(state, { type: 'mounted', view: state.view + 1, at }).state
      }
    }
    expect(seen).toEqual([
      '2000:reload',
      '6000:reload',
      '15000:reload',
      '15500:screen:idle',
      '31000:screen:trying',
      '31000:reload',
      '31500:screen:idle',
    ])
    expect(state).toMatchObject({ screen: 'idle', retryAt: null, attempts: 4 })
    // « Réessayer »: a try, then the page drawn takes the screen away.
    const tap = revive(state, { type: 'retry', at: 70_000 })
    expect(tap.effect).toBe('reload')
    expect(tap.state.screen).toBe('trying')
    const back = play(
      [
        { type: 'mounted', view: 9, at: 70_000 },
        { type: 'answer', state: 'painted', at: 71_000 },
      ],
      tap.state,
    )
    expect(back.state).toMatchObject({ screen: null, drawnAt: 71_000 })
  })

  it('takes a drawn error page for no success: the server error holds until the next view', () => {
    // Android sends the error before the load starts; iOS after: neither event is used.
    const { state } = play([
      mounted,
      { type: 'load-failed', view: 0, at: 200 },
      { type: 'answer', state: 'painted', at: 300 },
    ])
    expect(state).toMatchObject({ attempts: 1, retryAt: 1200, loadFailed: true })
  })

  it('drops a planned reload once the page shows drawn', () => {
    // Drawn, then silent back in front: a reload is planned 1 s after the window, and dropped.
    const drawn = play([mounted, { type: 'answer', state: 'painted', at: 500 }]).state
    const { state, effects } = play(
      [
        { type: 'front', at: 100_000 },
        ...ticks(101_000, 105_000),
        { type: 'answer', state: 'painted', at: 105_400 },
        ...ticks(106_000, 120_000),
      ],
      drawn,
    )
    expect(effects.some((e) => e.endsWith('reload'))).toBe(false)
    // The count waits for the page to live `aliveMs`.
    expect(state).toMatchObject({ retryAt: null, attempts: 1, drawnAt: 105_400 })
  })

  it('takes no error of a view a reload took down for a failure of the next', () => {
    const { state, effects } = play([
      mounted,
      { type: 'ended', view: 0, at: 500 },
      { type: 'load-failed', view: 0, at: 600 },
    ])
    expect(effects).toEqual(['500:reload'])
    expect(state).toMatchObject({ view: 1, attempts: 1, retryAt: null, loadFailed: false })
  })

  it('judges nothing offline, and keeps no reload planned for after it', () => {
    const { effects } = play([
      mounted,
      { type: 'load-failed', view: 0, at: 100 },
      ...ticks(1000, 30_000, true),
    ])
    expect(effects).toEqual([])
  })
})

describe('the launch screen', () => {
  it('covers each new view until its page shows itself drawn, a server error page excepted', () => {
    expect(reviveInitial.shown).toBe(false)
    const blank = play([mounted, { type: 'answer', state: 'blank', at: 500 }]).state
    expect(blank.shown).toBe(false)
    const drawn = play([{ type: 'answer', state: 'painted', at: 900 }], blank).state
    expect(drawn.shown).toBe(true)
    // A server's error page, drawn: still covered, and still a failure.
    const error = play([
      mounted,
      { type: 'load-failed', view: 0, at: 200 },
      { type: 'answer', state: 'painted', at: 300 },
    ]).state
    expect(error).toMatchObject({ shown: false, attempts: 1, retryAt: 1200 })
    // A reload: the new view is covered again until its page draws.
    const again = play([{ type: 'ended', view: 0, at: 5000 }], drawn).state
    expect(again).toMatchObject({ view: 1, shown: false })
  })
})

describe('a page silent under the launch screen', () => {
  it('is reloaded at once at 20 s, then handed to MOB-05 bis if silent again', () => {
    const { state, effects } = play([mounted, ...ticks(1000, 41_000)])
    expect(effects.filter((e) => e.endsWith('reload'))).toEqual(['20000:reload'])
    expect(state).toMatchObject({ screen: 'idle', attempts: 2, shown: false })
  })

  it('keeps the count of the delays once the page has drawn', () => {
    const drawn = play([mounted, { type: 'answer', state: 'painted', at: 500 }]).state
    // Back in front, silent: the first reload after its delay, no screen before the third.
    const { effects, state } = play(
      [{ type: 'front', at: 100_000 }, ...ticks(101_000, 106_000)],
      drawn,
    )
    expect(effects.filter((e) => e.endsWith('reload'))).toEqual(['106000:reload'])
    expect(state.screen).toBe(null)
  })
})

describe('back online', () => {
  it('makes no second reload after the one of the connection back', () => {
    const { effects } = play([
      mounted,
      { type: 'load-failed', view: 0, at: 100 },
      ...ticks(1000, 5000, true),
      // The shell mounts a new view as the connection comes back.
      { type: 'mounted', view: 1, at: 6000 },
      { type: 'answer', state: 'blank', at: 6500 },
      ...ticks(7000, 8000),
    ])
    expect(effects).toEqual(['7000:probe', '8000:probe'])
  })
})

describe('the page process ended', () => {
  it('reloads at once the view on screen, never one a reload took down', () => {
    const now = play([mounted, { type: 'ended', view: 0, at: 500 }])
    expect(now.effects).toEqual(['500:reload'])
    expect(now.state.view).toBe(1)
    const old = play([
      mounted,
      { type: 'ended', view: 0, at: 500 },
      { type: 'ended', view: 0, at: 600 },
    ])
    expect(old.effects).toEqual(['500:reload'])
  })

  it('stops reloading a page that keeps ending, on MOB-05 bis', () => {
    const ended = (at: number, view: number): ReviveEvent => ({ type: 'ended', view, at })
    const { state, effects } = play([
      mounted,
      ended(1, 0),
      ended(2, 1),
      ended(3, 2),
      ended(4, 3),
      ended(5, 4),
    ])
    expect(effects).toEqual(['1:reload', '2:reload', '3:reload', '4:reload'])
    expect(state.screen).toBe('idle')
  })

  it('stops too when each page ends soon after it shows drawn', () => {
    const events: ReviveEvent[] = [mounted]
    // The fifth view ends too; no reload follows it, so nothing answers any more.
    for (let view = 0; view < 5; view += 1) {
      const at = view * 3000
      events.push(
        { type: 'answer', state: 'painted', at: at + 1000 },
        { type: 'ended', view, at: at + 3000 },
      )
    }
    const { state, effects } = play(events)
    expect(effects).toEqual(['3000:reload', '6000:reload', '9000:reload', '12000:reload'])
    expect(state.screen).toBe('idle')
  })

  it('starts the count again when the page lived long enough after it showed drawn', () => {
    // Three endings in a row, then a page that lives an hour before the system ends it again.
    const ended = (at: number, view: number): ReviveEvent => ({ type: 'ended', view, at })
    const { state, effects } = play([
      mounted,
      ended(1, 0),
      ended(2, 1),
      ended(3, 2),
      { type: 'answer', state: 'painted', at: 4000 },
      ended(4000 + REVIVE.aliveMs, 3),
    ])
    expect(effects).toEqual(['1:reload', '2:reload', '3:reload', `${4000 + REVIVE.aliveMs}:reload`])
    expect(state).toMatchObject({ attempts: 1, screen: null })
  })
})

describe('back in front', () => {
  const rested = play([mounted, { type: 'answer', state: 'painted', at: 1000 }]).state

  it('asks the page at once and reloads it if it stays silent 5 s', () => {
    const { effects } = play([{ type: 'front', at: 100_000 }, ...ticks(101_000, 106_000)], rested)
    expect(effects).toEqual([
      '100000:probe',
      '101000:probe',
      '102000:probe',
      '103000:probe',
      '104000:probe',
      '106000:reload',
    ])
  })

  it('rests once the page answers drawn', () => {
    const { effects } = play(
      [
        { type: 'front', at: 100_000 },
        { type: 'answer', state: 'painted', at: 100_050 },
        ...ticks(101_000, 120_000),
      ],
      rested,
    )
    expect(effects).toEqual(['100000:probe'])
  })

  it('leaves a planned reload to its course, without asking the page', () => {
    const planned = play([mounted, { type: 'load-failed', view: 0, at: 100 }]).state
    expect(revive(planned, { type: 'front', at: 500 })).toEqual({ state: planned, effect: null })
  })

  it('gives a window that ran out in the background the time of a return, never less', () => {
    const loading = revive(reviveInitial, mounted).state
    // Mounted at 0, the app away until 60 s: no failure on the first tick back.
    const back = play([{ type: 'front', at: 60_000 }, ...ticks(61_000, 64_000)], loading)
    expect(back.effects.every((e) => e.endsWith('probe'))).toBe(true)
    expect(back.state.until).toBe(65_000)
    // Back at 2 s, the window of the mount (20 s) is the longer one.
    expect(revive(loading, { type: 'front', at: 2000 }).state.until).toBe(REVIVE.loadMs)
  })

  it('fails no window on the first tick after a rest, when it comes before the return', () => {
    const loading = play([mounted, ...ticks(1000, 2000)]).state
    const back = play(ticks(60_000, 64_000), loading)
    expect(back.effects.every((e) => e.endsWith('probe'))).toBe(true)
    expect(back.state.until).toBe(60_000 + REVIVE.frontMs)
    // Silent still, the window of the return ends it: never drawn, reloaded at once.
    expect(play(ticks(65_000, 65_000), back.state).effects).toEqual(['65000:reload'])
  })

  it('keeps the window of the delays as drawn', () => {
    expect(REVIVE.retryMs.slice(0, REVIVE.screenAfter).reduce((a: number, b) => a + b, 0)).toBe(
      12_000,
    )
  })
})

describe('any run of events', () => {
  /** A small seeded generator (mulberry32): the same runs on every machine. */
  function random(seed: number) {
    let a = seed
    return () => {
      a = (a + 0x6d2b79f5) | 0
      let t = Math.imul(a ^ (a >>> 15), 1 | a)
      t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t
      return ((t ^ (t >>> 14)) >>> 0) / 4294967296
    }
  }

  it('makes no more automatic reloads than delays while no page lives long enough', () => {
    // No page lives long enough (`aliveMs` out of reach): whatever the order of answers, endings,
    // failures, returns and ticks, only « Réessayer » reloads past the fourth.
    const limits = { ...REVIVE, aliveMs: Number.POSITIVE_INFINITY }
    for (let seed = 1; seed <= 300; seed += 1) {
      const next = random(seed)
      let state = revive(reviveInitial, mounted, limits).state
      let at = 0
      let reloads = 0
      for (let i = 0; i < 400; i += 1) {
        at += Math.floor(next() * 2500)
        const pick = next()
        const view = next() < 0.8 ? state.view : state.view - 1
        const event: ReviveEvent =
          pick < 0.4
            ? { type: 'tick', at, offline: next() < 0.1 }
            : pick < 0.55
              ? { type: 'answer', state: next() < 0.7 ? 'painted' : 'blank', at }
              : pick < 0.7
                ? { type: 'ended', view, at }
                : pick < 0.85
                  ? { type: 'load-failed', view, at }
                  : { type: 'front', at }
        const step = revive(state, event, limits)
        state = step.state
        if (step.effect === 'reload') {
          reloads += 1
          state = revive(state, { type: 'mounted', view: state.view + 1, at }, limits).state
        }
      }
      expect(reloads, `seed ${seed}`).toBeLessThanOrEqual(REVIVE.retryMs.length)
    }
  })
})
