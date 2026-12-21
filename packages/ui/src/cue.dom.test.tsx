// D0 v150 ActionCue, in a DOM (happy-dom): « Continuer » locked by a gesture elsewhere points at
// it (the reason beside the lock, the target scrolled to, focused, rippled), plays it once at the
// step's first display, and ripples once itself when freed.
import { act, type ReactNode } from 'react'
import { createRoot, type Root } from 'react-dom/client'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { ActionCue, Button, JourneyShell } from './index'

declare global {
  var IS_REACT_ACT_ENVIRONMENT: boolean
}
globalThis.IS_REACT_ACT_ENVIRONMENT = true

let root: Root | undefined
beforeEach(() => {
  vi.useFakeTimers()
  window.sessionStorage.clear()
})
afterEach(() => {
  act(() => root?.unmount())
  root = undefined
  document.body.innerHTML = ''
  vi.useRealTimers()
  vi.restoreAllMocks()
})

function step(locked: boolean, onClick = () => {}, type?: 'submit'): ReactNode {
  return (
    <JourneyShell
      railTitle="Souscription"
      railLabel="Étapes"
      steps={[]}
      title="Fonds"
      next={{
        label: 'Continuer',
        disabled: locked,
        onClick,
        type,
        cue: { name: 'kid', reason: 'Ouvrez le document d’informations clés pour continuer.' },
      }}
      locale="fr"
    >
      <ActionCue name="kid">
        <Button variant="primary">Ouvrir</Button>
      </ActionCue>
    </JourneyShell>
  )
}
function mount(node: ReactNode) {
  document.body.innerHTML = '<div class="iv-app"></div>'
  root = createRoot(document.body.lastElementChild as HTMLElement)
  act(() => root?.render(node))
}
const target = () => document.querySelector('[data-cue="kid"]') as HTMLElement
const next = () => document.querySelector('.iv-journey__next') as HTMLButtonElement

describe('« Continuer » locked by a gesture elsewhere (D0 v150)', () => {
  it('is a button that answers, with its lock and its reason beside it', () => {
    mount(step(true))
    const reason = document.querySelector('p.iv-cue-reason') as HTMLElement
    expect([
      next().classList.contains('is-locked'),
      next().getAttribute('aria-disabled'),
      next().getAttribute('aria-describedby') === reason.id,
      reason.textContent,
    ]).toEqual([true, 'true', true, 'Ouvrez le document d’informations clés pour continuer.'])
  })

  it('plays the cue once, a second after the step’s first display in the session', () => {
    mount(step(true))
    expect(target().classList.contains('is-playing')).toBe(false)
    act(() => vi.advanceTimersByTime(1000))
    expect(target().classList.contains('is-playing')).toBe(true)
    act(() => vi.advanceTimersByTime(2400))
    expect(target().classList.contains('is-playing')).toBe(false)
    act(() => root?.unmount())
    mount(step(true))
    act(() => vi.advanceTimersByTime(1000))
    expect(target().classList.contains('is-playing')).toBe(false)
  })

  it('on a click: the target scrolled to, focused, then rippled', () => {
    window.sessionStorage.setItem(`iv-cue:${window.location.pathname}:kid`, '1')
    mount(step(true))
    const scrolled = vi.fn()
    Element.prototype.scrollIntoView = scrolled
    act(() => next().click())
    const button = target().querySelector('button')
    expect([
      scrolled.mock.calls[0]?.[0]?.block,
      document.activeElement === button,
      target().classList.contains('is-playing'),
    ]).toEqual(['center', true, true])
    act(() => vi.advanceTimersByTime(2400))
    expect(target().classList.contains('is-playing')).toBe(false)
  })

  it('locked, neither submits its form nor runs its action', () => {
    const submitted = vi.fn((event: { preventDefault(): void }) => event.preventDefault())
    const action = vi.fn()
    document.body.innerHTML = '<form class="iv-app"></form>'
    const form = document.body.lastElementChild as HTMLFormElement
    form.addEventListener('submit', submitted)
    root = createRoot(form)
    act(() => root?.render(step(true, action, 'submit')))
    act(() => next().click())
    expect([submitted.mock.calls.length, action.mock.calls.length]).toEqual([0, 0])
  })

  it('under reduced motion: the target reached at once', () => {
    window.sessionStorage.setItem(`iv-cue:${window.location.pathname}:kid`, '1')
    vi.spyOn(window, 'matchMedia').mockReturnValue({ matches: true } as MediaQueryList)
    mount(step(true))
    const scrolled = vi.fn()
    Element.prototype.scrollIntoView = scrolled
    act(() => next().click())
    expect(scrolled.mock.calls[0]?.[0]?.behavior).toBe('auto')
  })

  it('freed, drops its lock and ripples once itself', () => {
    mount(step(true))
    act(() => root?.render(step(false)))
    const own = next().closest('.iv-cue') as HTMLElement
    expect([
      next().classList.contains('is-locked'),
      document.querySelector('p.iv-cue-reason') === null,
      own.classList.contains('iv-cue--once'),
      own.classList.contains('is-playing'),
    ]).toEqual([false, true, true, true])
    act(() => vi.advanceTimersByTime(1200))
    expect(own.classList.contains('is-playing')).toBe(false)
  })
})
