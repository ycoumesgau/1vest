// @vitest-environment happy-dom
// D0 v160 and v161 (issue #1229): an open page follows a reset while it runs and once the core
// says it ran. A demo profile is sent to the sign-in, which says so once; a real account keeps its
// session and reloads; an account the full reset erased finds the sign-in saying so. A page ends
// only the reset it saw, and a failed read changes nothing.
import { act } from 'react'
import { createRoot, type Root } from 'react-dom/client'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { ResetNotice, ResetSignIn, takeResetDone } from './reset'

const nav = vi.hoisted(() => ({ path: '/' }))
vi.mock('next/navigation', () => ({ usePathname: () => nav.path }))

declare global {
  var IS_REACT_ACT_ENVIRONMENT: boolean
}
globalThis.IS_REACT_ACT_ENVIRONMENT = true

let root: Root | undefined
let host: HTMLElement
const RUN_AT = '2026-12-15T09:00:10.000Z'
type Answer = { state: string; gesture: string; runAt: string } | null | 'failed'
let answers: Answer[] = []
let serverNow = RUN_AT

beforeEach(() => {
  vi.useFakeTimers()
  window.sessionStorage.clear()
  answers = []
  serverNow = RUN_AT
  nav.path = '/'
  vi.stubGlobal(
    'fetch',
    vi.fn(async () => {
      const next = answers.length > 1 ? answers.shift() : answers[0]
      if (next === 'failed') return { ok: false, json: async () => ({ error: 'unavailable' }) }
      return { ok: true, json: async () => ({ notice: next ?? null, now: serverNow }) }
    }),
  )
})

afterEach(() => {
  act(() => root?.unmount())
  root = undefined
  host?.remove()
  vi.useRealTimers()
  vi.unstubAllGlobals()
})

const said = () => document.body.textContent?.replaceAll('\u00a0', ' ') ?? ''

async function mount(node: React.ReactNode) {
  host = document.createElement('div')
  document.body.append(host)
  root = createRoot(host)
  await act(async () => root?.render(node))
}

/** One poll: three seconds, then the answer read. */
async function poll() {
  await act(async () => {
    await vi.advanceTimersByTimeAsync(3000)
  })
}

const notice = (state: string, gesture = 'demo', runAt = RUN_AT): Answer => ({
  state,
  gesture,
  runAt,
})

describe('an open page during a reset', () => {
  it('shows it running, then sends a demo profile to the sign-in, which says so once', async () => {
    answers = [notice('running'), 'failed', notice('done')]
    await mount(<ResetNotice locale="fr" />)
    expect(said()).toContain('Remise à zéro en cours…')
    // A failed read is no end.
    await poll()
    expect(said()).toContain('Remise à zéro en cours…')
    await poll()
    expect(said()).toContain('La démo est remise à zéro.')
    const link = document.querySelector('a.iv-toast__action')
    expect([link?.textContent, link?.getAttribute('href')]).toEqual([
      'Se reconnecter',
      '/connexion',
    ])
    act(() => root?.unmount())
    host.remove()
    await mount(<ResetSignIn locale="fr" />)
    expect(said()).toContain('La démo vient d’être remise à zéro.')
    expect(said()).toContain('Choisissez un profil de démonstration')
    act(() => root?.unmount())
    host.remove()
    await mount(<ResetSignIn locale="fr" />)
    expect(said()).toBe('')
  })

  it('ends a reset quicker than one poll, never read running: at 0 it reads « en cours »', async () => {
    serverNow = '2026-12-15T09:00:05.000Z'
    answers = [notice('announced'), notice('announced'), notice('done')]
    await mount(<ResetNotice locale="fr" />)
    expect(said()).toContain('La démo est remise à zéro dans 5 s')
    serverNow = RUN_AT
    await poll()
    expect(said()).toContain('Remise à zéro en cours…')
    await poll()
    expect(said()).toContain('La démo est remise à zéro.')
  })

  it('ends nothing it did not see: cancelled while hidden, or another reset', async () => {
    serverNow = '2026-12-15T09:00:05.000Z'
    answers = [notice('announced'), null, notice('done')]
    await mount(<ResetNotice locale="fr" />)
    expect(said()).toContain('La démo est remise à zéro dans')
    await poll()
    await poll()
    expect(said()).toBe('')
    answers = [notice('done', 'demo', '2026-12-15T09:30:00.000Z')]
    await poll()
    expect(said()).toBe('')
    expect(takeResetDone()).toBe(null)
  })

  it('keeps a real account signed in: « Recharger la page », gone at the next navigation', async () => {
    answers = [notice('running'), notice('done')]
    await mount(<ResetNotice kept locale="fr" />)
    expect(said()).toContain('Vos données et votre session sont gardées.')
    await poll()
    expect(document.querySelector('a.iv-toast__action')?.textContent).toBe('Recharger la page')
    expect(JSON.parse(window.sessionStorage.getItem('iv-reset-done') ?? '{}').reader).toBe('kept')
    nav.path = '/portefeuille'
    await act(async () => root?.render(<ResetNotice kept locale="fr" />))
    expect(said()).toBe('')
  })

  it('tells an account the full reset erased at its sign-in, with no toast left', async () => {
    answers = [notice('running', 'full'), notice('done', 'full')]
    await mount(<ResetNotice kept locale="fr" />)
    expect(said()).toContain('Le compte que vous avez créé ici est effacé')
    await poll()
    expect(said()).toBe('')
    act(() => root?.unmount())
    host.remove()
    await mount(<ResetSignIn locale="fr" />)
    expect(said()).toContain('Le compte que vous aviez créé ici a été effacé.')
  })

  it('shows the banner a page was sent with once: the address forgets it', async () => {
    window.history.replaceState(null, '', '/connexion?remise=demo&lang=fr')
    await mount(
      <ResetSignIn given={{ title: 'La démo a été remise à zéro.', text: 'Texte.' }} locale="fr" />,
    )
    expect(said()).toContain('La démo a été remise à zéro.')
    expect(window.location.search).toBe('?lang=fr')
  })

  it('says nothing on the tab that announced it, and forgets an old end', async () => {
    window.sessionStorage.setItem('iv-reset-mine', RUN_AT)
    answers = [notice('running'), notice('done')]
    await mount(<ResetNotice locale="fr" />)
    expect(said()).toBe('')
    await poll()
    expect(said()).toBe('')
    window.sessionStorage.setItem(
      'iv-reset-done',
      JSON.stringify({ reader: 'demo', at: Date.now() - 11 * 60 * 1000 }),
    )
    expect(takeResetDone()).toBe(null)
  })
  it('gives the sign-in the reset it saw, for a portal’s own words (BO-01, D3 v237)', async () => {
    answers = [notice('running', 'retail_funded'), notice('done', 'retail_funded')]
    await mount(<ResetNotice locale="fr" />)
    await poll()
    act(() => root?.unmount())
    host.remove()
    const variants = { retail_funded: { title: 'Point rétabli.', text: 'Texte du point.' } }
    await mount(<ResetSignIn variants={variants} locale="fr" />)
    expect(said()).toContain('Point rétabli.')
    expect(said().includes('La démo a été remise à zéro.')).toBe(false)
  })

  it('tells the tab that announced it, reloaded while it ran, once the core says it ran', async () => {
    window.sessionStorage.setItem('iv-reset-mine', RUN_AT)
    answers = [notice('done', 'full')]
    await mount(<ResetSignIn locale="fr" />)
    await act(async () => {
      await vi.advanceTimersByTimeAsync(0)
    })
    expect(said()).toContain('Le compte que vous aviez créé ici a été effacé.')
    expect(window.sessionStorage.getItem('iv-reset-mine')).toBe(null)
  })

  it('says nothing to that tab for another reset’s end, or none', async () => {
    window.sessionStorage.setItem('iv-reset-mine', RUN_AT)
    answers = [notice('done', 'demo', '2026-12-15T08:00:00.000Z')]
    await mount(<ResetSignIn locale="fr" />)
    await act(async () => {
      await vi.advanceTimersByTimeAsync(0)
    })
    expect(said()).toBe('')
    expect(window.sessionStorage.getItem('iv-reset-mine')).toBe(RUN_AT)
  })
})
