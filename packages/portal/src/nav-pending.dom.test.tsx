// @vitest-environment happy-dom
// NavPending (D0 v148): a click on a link of the application presses it and runs the bar; the
// page that arrives ends both. A click the browser keeps (new tab, outside, a file) starts nothing.

import { act } from 'react'
import { createRoot, type Root } from 'react-dom/client'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'

const nav = vi.hoisted(() => ({ path: '/accueil', query: '' }))
vi.mock('next/navigation', () => ({
  usePathname: () => nav.path,
  useSearchParams: () => new URLSearchParams(nav.query),
}))

import { NavPending, navigationOf } from './nav-pending'

declare global {
  var IS_REACT_ACT_ENVIRONMENT: boolean
}
globalThis.IS_REACT_ACT_ENVIRONMENT = true

let root: Root | undefined
let host: HTMLElement
const here = new URL('https://investor.example/accueil')

// happy-dom would follow the link: the page stays, as Next's router keeps it until the next one.
const stay = (event: Event) => event.preventDefault()

beforeEach(() => {
  ;(window as unknown as { happyDOM: { setURL(url: string): void } }).happyDOM.setURL(here.href)
  window.addEventListener('click', stay)
  vi.useFakeTimers()
  nav.path = '/accueil'
  host = document.createElement('div')
  document.body.append(host)
})

afterEach(() => {
  act(() => root?.unmount())
  root = undefined
  document.body.innerHTML = ''
  window.removeEventListener('click', stay)
  vi.useRealTimers()
})

const link = (html: string) => {
  const holder = document.createElement('nav')
  holder.innerHTML = html
  document.body.append(holder)
  return holder.querySelector('a') as HTMLAnchorElement
}
const click = (a: HTMLAnchorElement, init: MouseEventInit = {}) => {
  const event = new MouseEvent('click', { bubbles: true, cancelable: true, button: 0, ...init })
  Object.defineProperty(event, 'target', { value: a })
  return event
}

describe('navigationOf', () => {
  it('takes a plain link to another page of the application', () => {
    const a = link('<a href="/portefeuille">Portefeuille</a>')
    expect(navigationOf(click(a), here) === a).toBe(true)
  })

  it('leaves the browser what it keeps: modifier, new tab, outside, file, same page', () => {
    for (const key of ['metaKey', 'ctrlKey', 'shiftKey', 'altKey'])
      expect(navigationOf(click(link('<a href="/x">x</a>'), { [key]: true }), here)).toBeNull()
    expect(navigationOf(click(link('<a href="/x">x</a>'), { button: 1 }), here)).toBeNull()
    expect(navigationOf(click(link('<a href="/x" target="_blank">x</a>')), here)).toBeNull()
    expect(navigationOf(click(link('<a href="https://1vest.app/">x</a>')), here)).toBeNull()
    expect(navigationOf(click(link('<a href="/x" download>x</a>')), here)).toBeNull()
    expect(
      navigationOf(click(link('<a href="/portefeuille/operations/export">x</a>')), here),
    ).toBeNull()
    expect(navigationOf(click(link('<a href="/auth/sortie">x</a>')), here)).toBeNull()
    expect(navigationOf(click(link('<a href="/accueil">x</a>')), here)).toBeNull()
  })
})

describe('navigationOf, another query', () => {
  it('takes the same page with another query as a navigation', () => {
    const a = link('<a href="/accueil?vue=2">x</a>')
    expect(navigationOf(click(a), here) === a).toBe(true)
  })
})

describe('NavPending', () => {
  const mount = () => {
    root = createRoot(host)
    act(() => root?.render(<NavPending locale="fr" />))
  }
  const bar = () => document.querySelector('.iv-navprogress')
  const status = () => document.querySelector('[role="status"]')?.textContent ?? ''

  it('presses the link, runs the bar, then speaks after a second', () => {
    mount()
    const a = link('<a href="/portefeuille">Portefeuille</a>')
    act(() => {
      a.dispatchEvent(new MouseEvent('click', { bubbles: true, cancelable: true, button: 0 }))
    })
    expect(a.getAttribute('aria-busy')).toBe('true')
    expect(bar()?.classList.contains('is-active')).toBe(true)
    expect(status()).toBe('')
    act(() => vi.advanceTimersByTime(1000))
    expect(status()).toContain('Portefeuille')
  })

  it('ends on the page that arrives: link released, bar done then gone', () => {
    mount()
    const a = link('<a href="/portefeuille">Portefeuille</a>')
    act(() => {
      a.dispatchEvent(new MouseEvent('click', { bubbles: true, cancelable: true, button: 0 }))
    })
    nav.path = '/portefeuille'
    act(() => root?.render(<NavPending locale="fr" />))
    expect(a.hasAttribute('aria-busy')).toBe(false)
    expect(bar()?.classList.contains('is-done')).toBe(true)
    act(() => vi.advanceTimersByTime(400))
    expect(bar()).toBeNull()
    expect(status()).toBe('')
  })

  it('starts nothing on a second click of the link already loading', () => {
    mount()
    const a = link('<a href="/portefeuille">Portefeuille</a>')
    const press = () =>
      act(() => {
        a.dispatchEvent(new MouseEvent('click', { bubbles: true, cancelable: true, button: 0 }))
      })
    press()
    act(() => vi.advanceTimersByTime(600))
    press()
    // The first click's second still runs: a new start would have pushed it back.
    act(() => vi.advanceTimersByTime(400))
    expect(status()).toContain('Portefeuille')
    expect(a.getAttribute('aria-busy')).toBe('true')
  })

  it('stays still on a click the browser keeps', () => {
    mount()
    const a = link('<a href="/x" target="_blank">x</a>')
    act(() => {
      a.dispatchEvent(new MouseEvent('click', { bubbles: true, cancelable: true, button: 0 }))
    })
    expect(a.hasAttribute('aria-busy')).toBe(false)
    expect(bar()).toBeNull()
  })

  it('starts on a link whose React handler prevents the default, as `next/link` does', () => {
    root = createRoot(host)
    act(() =>
      root?.render(
        <>
          <NavPending locale="fr" />
          <a href="/portefeuille" onClick={(event) => event.preventDefault()}>
            {'Portefeuille'}
          </a>
        </>,
      ),
    )
    const a = host.querySelector('a') as HTMLAnchorElement
    act(() => {
      a.dispatchEvent(new MouseEvent('click', { bubbles: true, cancelable: true, button: 0 }))
    })
    expect(a.getAttribute('aria-busy')).toBe('true')
    expect(bar()?.classList.contains('is-active')).toBe(true)
  })

  it('lets go of a navigation that never lands, and the link works again', () => {
    mount()
    const a = link('<a href="/portefeuille">Portefeuille</a>')
    const press = () => {
      const event = new MouseEvent('click', { bubbles: true, cancelable: true, button: 0 })
      act(() => {
        a.dispatchEvent(event)
      })
      return event
    }
    press()
    act(() => vi.advanceTimersByTime(15000))
    expect(a.hasAttribute('aria-busy')).toBe(false)
    expect(bar()).toBeNull()
    expect(status()).toBe('')
    press()
    expect(a.getAttribute('aria-busy')).toBe('true')
  })
})
