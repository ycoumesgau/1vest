// D0 v153: the drop of the floating TabBar slides to the tapped tab, sized by the tab's final
// width read under `.is-measuring`; the first display is placed without animation.
import { act } from 'react'
import { createRoot, type Root } from 'react-dom/client'
import { afterAll, afterEach, beforeAll, describe, expect, it, vi } from 'vitest'
import { type NavLink, TabBar } from './app/navigation'

declare global {
  var IS_REACT_ACT_ENVIRONMENT: boolean
}
globalThis.IS_REACT_ACT_ENVIRONMENT = true

// happy-dom lays nothing out: a tab is 48 px closed; open, 120 px once its transition ended (read
// under `.is-measuring`), 77 px while it runs. Each tab starts 50 px after the one before.
// `grown` stands for a look that changes the sizes after the first display (the app's `data-os`).
let grown = 0
// A wider face, loaded after the first display.
let letter = 0
const sizes = {
  offsetWidth(this: HTMLElement) {
    if (this.tagName !== 'A') return 0
    if (this.getAttribute('aria-current') !== 'page') return 48
    return (this.closest('nav')?.classList.contains('is-measuring') ? 120 : 77) + grown
  },
  // A name's content: 8 px a letter.
  scrollWidth(this: HTMLElement) {
    return this.classList.contains('iv-tabbar__label')
      ? (this.textContent?.length ?? 0) * (8 + letter)
      : 0
  },
  offsetLeft(this: HTMLElement) {
    if (this.tagName !== 'A') return 0
    return [...(this.parentElement?.querySelectorAll('a') ?? [])].indexOf(this as never) * 50
  },
}
const saved = new Map<string, PropertyDescriptor | undefined>()
beforeAll(() => {
  for (const [name, get] of Object.entries(sizes)) {
    saved.set(name, Object.getOwnPropertyDescriptor(HTMLElement.prototype, name))
    Object.defineProperty(HTMLElement.prototype, name, { configurable: true, get })
  }
})
afterAll(() => {
  for (const [name, descriptor] of saved)
    if (descriptor) Object.defineProperty(HTMLElement.prototype, name, descriptor)
})

let root: Root | undefined
afterEach(() => {
  act(() => root?.unmount())
  root = undefined
  document.body.innerHTML = ''
  document.head.innerHTML = ''
  document.documentElement.removeAttribute('data-os')
  grown = 0
  letter = 0
  vi.useRealTimers()
})

const tabs = (current: number | null): NavLink[] =>
  ['Accueil', 'Portefeuille', 'Souscrire'].map((label, i) => ({
    href: `#${i}`,
    label,
    current: i === current,
  }))

const render = (current: number | null = 0, float = true) => {
  if (!root) {
    const host = document.createElement('div')
    document.body.append(host)
    root = createRoot(host)
  }
  act(() => root?.render(<TabBar label="Navigation" items={tabs(current)} float={float} />))
  const nav = document.querySelector('nav') as HTMLElement
  return { nav, drop: nav.querySelector('.iv-tabbar__drop') as HTMLElement }
}
const place = (drop: HTMLElement) => [
  drop.style.getPropertyValue('--drop-x'),
  drop.style.getPropertyValue('--drop-w'),
]
const shown = (nav: HTMLElement) =>
  [...nav.querySelectorAll('a')].findIndex((a) => a.getAttribute('aria-current') === 'page')
const tap = (link: Element, init: MouseEventInit = {}) =>
  act(() => {
    link.dispatchEvent(new MouseEvent('click', { bubbles: true, cancelable: true, ...init }))
  })

describe('the drop of the floating TabBar (D0 v153)', () => {
  it('is the first child, hidden from screen readers, in every bar', () => {
    for (const float of [true, false]) {
      const { nav, drop } = render(0, float)
      expect(nav.firstElementChild === drop).toBe(true)
      expect(drop.getAttribute('aria-hidden')).toBe('true')
      act(() => root?.unmount())
      root = undefined
    }
  })

  it('stands on the shown tab at once, then is ready to move', () => {
    const { drop } = render(1)
    expect(place(drop)).toEqual(['50px', '120px'])
    expect(drop.classList.contains('is-ready')).toBe(true)
  })

  it('waits, unready, while no tab is shown', () => {
    const { drop } = render(1)
    render(null)
    expect(drop.classList.contains('is-ready')).toBe(false)
  })

  it('a tap on the shown tab changes nothing', () => {
    const { nav, drop } = render(1)
    grown = 5
    tap(nav.querySelectorAll('a')[1] as Element)
    expect(place(drop)).toEqual(['50px', '120px'])
    expect(shown(nav)).toBe(1)
  })

  it('follows a look that changes the sizes after the first display (the app floats the bar)', async () => {
    const { drop } = render(1)
    grown = 10
    await act(async () => {
      document.documentElement.setAttribute('data-os', 'ios')
    })
    expect(place(drop)).toEqual(['50px', '130px'])
    expect(drop.classList.contains('is-ready')).toBe(true)
  })

  it('goes back to the router’s tab when the tapped page never comes', () => {
    vi.useFakeTimers()
    const { nav, drop } = render(0)
    tap(nav.querySelectorAll('a')[2] as Element)
    render(0)
    expect(shown(nav)).toBe(2)
    act(() => {
      vi.advanceTimersByTime(15000)
    })
    expect(shown(nav)).toBe(0)
    expect(place(drop)).toEqual(['0px', '120px'])
  })

  it('keeps the tapped tab once its page came', () => {
    vi.useFakeTimers()
    const { nav } = render(0)
    tap(nav.querySelectorAll('a')[2] as Element)
    render(2)
    act(() => {
      vi.advanceTimersByTime(15000)
    })
    expect(shown(nav)).toBe(2)
  })

  it('moves nothing on the flat bar, where the drop is not drawn', () => {
    const style = document.createElement('style')
    style.textContent = '.iv-tabbar:not(.iv-tabbar--float) > .iv-tabbar__drop { display: none }'
    document.head.append(style)
    const { nav } = render(0, false)
    tap(nav.querySelectorAll('a')[2] as Element)
    expect(shown(nav)).toBe(0)
    render(1, false)
    expect(shown(nav)).toBe(1)
  })

  it('on a tap, moves to the final size of the new tab, measured with the transitions stopped', () => {
    const { nav, drop } = render(0)
    tap(nav.querySelectorAll('a')[2] as Element)
    expect(place(drop)).toEqual(['100px', '120px'])
    expect(shown(nav)).toBe(2)
    expect(nav.classList.contains('is-measuring')).toBe(false)
    expect(drop.classList.contains('is-ready')).toBe(true)
  })

  it('the page that follows the tap leaves the move as it is', () => {
    const { nav, drop } = render(0)
    tap(nav.querySelectorAll('a')[2] as Element)
    render(2)
    expect(place(drop)).toEqual(['100px', '120px'])
    expect(drop.classList.contains('is-ready')).toBe(true)
  })

  it('moves the same way when the router changes the tab (back)', () => {
    const { nav, drop } = render(0)
    render(1)
    expect(place(drop)).toEqual(['50px', '120px'])
    expect(shown(nav)).toBe(1)
    expect(drop.classList.contains('is-ready')).toBe(true)
  })

  it('leaves a tap with a modifier to the browser (a new tab)', () => {
    const { nav, drop } = render(0)
    tap(nav.querySelectorAll('a')[2] as Element, { metaKey: true })
    expect(shown(nav)).toBe(0)
    expect(place(drop)).toEqual(['0px', '120px'])
  })

  it('opens each name to its own width, so that the bar never swells between two tabs', () => {
    const { nav } = render(0)
    const widths = [...nav.querySelectorAll<HTMLElement>('.iv-tabbar__label')].map((l) =>
      l.style.getPropertyValue('--label-w'),
    )
    // « Accueil », « Portefeuille », « Souscrire »: 7, 12 and 9 letters, and a pixel more.
    expect(widths).toEqual(['57px', '97px', '73px'])
  })

  it('measures the names again when the window or the face changes, and when a name changes', () => {
    const { nav } = render(0)
    const widths = () =>
      [...nav.querySelectorAll<HTMLElement>('.iv-tabbar__label')].map((l) =>
        l.style.getPropertyValue('--label-w'),
      )
    letter = 1
    act(() => {
      window.dispatchEvent(new Event('resize'))
    })
    expect(widths()).toEqual(['64px', '109px', '82px'])
    // The same tab shown, a name changed (a language, a count): measured again.
    letter = 0
    act(() =>
      root?.render(
        <TabBar
          label="Navigation"
          items={tabs(0).map((t, i) => (i === 0 ? { ...t, label: 'Home' } : t))}
          float
        />,
      ),
    )
    expect(widths()).toEqual(['33px', '97px', '73px'])
  })
})
