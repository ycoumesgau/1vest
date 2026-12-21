// @vitest-environment happy-dom
// BO-94 while a reset runs (D3 v235, issue #1229): the page follows the reset this tab announced,
// here or before a reload, never another's; only its « done » sends it to the sign-in, and its
// failure stays on screen, read from the notice when the run's own call broke.
import { act } from 'react'
import { createRoot, type Root } from 'react-dom/client'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { DemoResets } from './resets'

const run = vi.hoisted(() => ({
  runAt: '',
  settle: null as null | { resolve: (v: unknown) => void; reject: (e: unknown) => void },
}))
vi.mock('../../actions', () => ({
  demoResetPreview: vi.fn(async () => ({
    gesture: 'demo',
    accounts: 0,
    demoFiles: 0,
    active: { people: 0, inJourney: 0, onAccount: 0 },
  })),
  demoResetAnnounce: vi.fn(async () => {
    run.runAt = new Date(Date.now() + 10_000).toISOString()
    return { runAt: run.runAt, now: new Date().toISOString() }
  }),
  demoResetCancel: vi.fn(async () => undefined),
  demoResetRun: vi.fn(
    () =>
      new Promise((resolve, reject) => {
        run.settle = { resolve, reject }
      }),
  ),
}))
vi.mock('next/navigation', () => ({ useRouter: () => ({ push: vi.fn(), replace: vi.fn() }) }))

declare global {
  var IS_REACT_ACT_ENVIRONMENT: boolean
}
globalThis.IS_REACT_ACT_ENVIRONMENT = true

let root: Root | undefined
let host: HTMLElement
let notice: unknown = null
let assign: ReturnType<typeof vi.fn<(url: string | URL) => void>>

beforeEach(() => {
  vi.useFakeTimers({ now: new Date('2026-12-15T09:00:00.000Z') })
  notice = null
  run.settle = null
  window.sessionStorage.clear()
  assign = vi.fn<(url: string | URL) => void>()
  vi.spyOn(window.location, 'assign').mockImplementation(assign)
  vi.stubGlobal(
    'fetch',
    vi.fn(async () => ({
      ok: true,
      json: async () => ({ notice, now: new Date().toISOString() }),
    })),
  )
})

afterEach(() => {
  act(() => root?.unmount())
  root = undefined
  host?.remove()
  vi.useRealTimers()
  vi.unstubAllGlobals()
  vi.restoreAllMocks()
})

const said = () => document.body.textContent?.replaceAll(' ', ' ') ?? ''
const tick = (ms: number) =>
  act(async () => {
    await vi.advanceTimersByTimeAsync(ms)
  })

async function mount() {
  host = document.createElement('div')
  document.body.append(host)
  root = createRoot(host)
  await act(async () =>
    root?.render(<DemoResets admin last={null} fullConfirm={false} locale="fr" />),
  )
}

/** « Remettre la démo à zéro », confirmed, then its ten seconds. */
async function announceAndWait() {
  await act(async () =>
    (document.querySelector('.iv-box__foot button') as HTMLButtonElement).click(),
  )
  await tick(0)
  await act(async () =>
    (document.querySelector('.iv-presenter .iv-button--primary') as HTMLButtonElement).click(),
  )
  await tick(0)
  await tick(10_000)
}

describe('BO-94 while a reset runs', () => {
  it('keeps its own failure on screen, whatever the notice reads', async () => {
    await mount()
    await announceAndWait()
    expect(said()).toContain('Remise à zéro en cours…')
    notice = { state: 'cancelled', gesture: 'demo', runAt: run.runAt }
    await act(async () => run.settle?.resolve({ error: 'failed' }))
    expect(said()).toContain('La remise à zéro n’a pas abouti.')
    await tick(3000)
    expect(said()).toContain('La remise à zéro n’a pas abouti.')
    expect(assign).not.toHaveBeenCalled()
  })

  it('leaves the end to the notice when its call breaks: its « done » sends it to the sign-in', async () => {
    await mount()
    await announceAndWait()
    await act(async () => run.settle?.reject(new Error('network')))
    expect(said()).toContain('Remise à zéro en cours…')
    notice = { state: 'done', gesture: 'demo', runAt: '2026-12-15T09:30:00.000Z' }
    await tick(3000)
    expect(assign).not.toHaveBeenCalled()
    notice = { state: 'done', gesture: 'demo', runAt: run.runAt }
    await tick(3000)
    expect(assign).toHaveBeenCalledWith('/connexion?remise=demo')
  })

  it('says its failure when its call broke and the reset then failed', async () => {
    await mount()
    await announceAndWait()
    await act(async () => run.settle?.reject(new Error('network')))
    notice = { state: 'cancelled', gesture: 'demo', runAt: run.runAt }
    await tick(3000)
    expect(said()).toContain('La remise à zéro n’a pas abouti.')
    expect(assign).not.toHaveBeenCalled()
  })

  it('follows its reset after a reload, without the focus, and says when it failed', async () => {
    const runAt = '2026-12-15T09:00:02.000Z'
    window.sessionStorage.setItem('iv-reset-mine', runAt)
    await mount()
    const button = document.querySelector('.iv-box__foot button') as HTMLButtonElement
    button.focus()
    notice = { state: 'running', gesture: 'full', runAt }
    await tick(3000)
    expect(said()).toContain('Remise à zéro en cours…')
    expect(document.activeElement === button).toBe(true)
    // Missed while hidden: gone, its end was a failure.
    notice = null
    await tick(3000)
    expect(said().includes('Remise à zéro en cours…')).toBe(false)
    expect(said()).toContain('La remise à zéro n’a pas abouti.')
  })

  it('shows no banner for another administrator’s reset', async () => {
    window.sessionStorage.setItem('iv-reset-mine', '2026-12-14T17:00:00.000Z')
    await mount()
    notice = { state: 'running', gesture: 'full', runAt: '2026-12-15T09:00:02.000Z' }
    await tick(3000)
    expect(said().includes('Remise à zéro en cours…')).toBe(false)
    notice = { state: 'done', gesture: 'full', runAt: '2026-12-15T09:00:02.000Z' }
    await tick(3000)
    expect(assign).not.toHaveBeenCalled()
  })

  it('never puts its running reset over an open confirmation', async () => {
    const runAt = '2026-12-15T09:00:02.000Z'
    window.sessionStorage.setItem('iv-reset-mine', runAt)
    await mount()
    await act(async () =>
      (document.querySelector('.iv-box__foot button') as HTMLButtonElement).click(),
    )
    await tick(0)
    expect(document.querySelector('.iv-presenter') === null).toBe(false)
    notice = { state: 'running', gesture: 'demo', runAt }
    await tick(3000)
    expect(document.querySelector('.iv-presenter') === null).toBe(false)
    expect(said().includes('Remise à zéro en cours…')).toBe(false)
  })
})
