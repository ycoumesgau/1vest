// Moving the guide (D0 v137) in a DOM (happy-dom): the corner nearest a point, the grip's arrows,
// « Place du guide » in the guide's menu, the card dragged by its head and the pill past 6 px
// (a click still opens it), Escape putting it back, the dock's corner and its announcement, the
// bar and the sheet at the top at phone width.
import { act, useState } from 'react'
import { createRoot, type Root } from 'react-dom/client'
import { afterEach, describe, expect, it, vi } from 'vitest'
import { GuideCard, GuideDock } from './business/guide'
import { cornerBy, type GuideCorner, nearestCorner } from './business/guide-corner'

declare global {
  var IS_REACT_ACT_ENVIRONMENT: boolean
}
globalThis.IS_REACT_ACT_ENVIRONMENT = true

let root: Root | undefined
afterEach(() => {
  act(() => root?.unmount())
  root = undefined
  document.body.innerHTML = ''
})

const mount = (node: React.ReactNode) => {
  document.body.innerHTML = '<div class="iv-app"></div>'
  root = createRoot(document.body.firstElementChild as HTMLElement)
  act(() => root?.render(node))
}

const card = (
  corner: GuideCorner,
  onMove: (c: GuideCorner) => void,
  extra: Partial<Parameters<typeof GuideCard>[0]> = {},
) => (
  <GuideCard
    journey="J"
    step={1}
    steps={['Un', 'Deux']}
    instruction="Faites."
    validated
    folded={false}
    menu={{ items: [] }}
    place={{ corner, onMove }}
    onFold={() => undefined}
    onNext={() => undefined}
    onMailbox={() => undefined}
    {...extra}
  />
)

// The window is 1024 by 768 px; happy-dom lays nothing out, so the card's box is at 0, 0.
// A press of the main button: held while it moves, `buttons` 0 once released (or `button`, as given).
const pointer = (
  el: Element | null | undefined,
  type: string,
  x: number,
  y: number,
  { button = 0, buttons = type === 'pointerup' ? 0 : 1 } = {},
) =>
  act(() => {
    el?.dispatchEvent(
      new PointerEvent(type, {
        bubbles: true,
        button,
        buttons,
        pointerId: 1,
        clientX: x,
        clientY: y,
      }),
    )
  })

describe('the corner of the guide (D0 v137)', () => {
  it('finds the corner nearest a point, and the next one an arrow points to', () => {
    expect(nearestCorner(10, 10, 1000, 800)).toBe('top-left')
    expect(nearestCorner(990, 10, 1000, 800)).toBe('top-right')
    expect(nearestCorner(10, 790, 1000, 800)).toBe('bottom-left')
    expect(nearestCorner(990, 790, 1000, 800)).toBe('bottom-right')
    expect(cornerBy('bottom-right', 'ArrowUp')).toBe('top-right')
    expect(cornerBy('bottom-right', 'ArrowLeft')).toBe('bottom-left')
    expect(cornerBy('top-left', 'ArrowDown')).toBe('bottom-left')
    expect(cornerBy('top-left', 'ArrowRight')).toBe('top-right')
    // Already there, another key, or sideways at phone width: nowhere.
    expect(cornerBy('bottom-right', 'ArrowRight')).toBe(null)
    expect(cornerBy('bottom-right', 'Enter')).toBe(null)
    expect(cornerBy('bottom-right', 'ArrowLeft', true)).toBe(null)
    expect(cornerBy('bottom-right', 'ArrowUp', true)).toBe('top-right')
  })
})

/** A card whose corner moves as the visitor moves it. */
function Moving({ from }: { from: GuideCorner }) {
  const [at, setAt] = useState(from)
  return card(at, setAt)
}

describe('GuideCard moved by the visitor (D0 v137)', () => {
  it('has a grip, first in its head, described, that the arrows move', () => {
    const moved = vi.fn()
    mount(card('bottom-right', moved))
    const grip = document.querySelector<HTMLButtonElement>(
      '.iv-guidecard__head > .iv-guidecard__grip',
    )
    expect(grip?.parentElement?.firstElementChild).toBe(grip)
    expect(grip?.getAttribute('aria-label')).toBe('Déplacer le guide')
    const hint = document.getElementById(grip?.getAttribute('aria-describedby') ?? '')
    expect(hint?.textContent).toBe("Glissez-le dans un coin de l'écran, ou utilisez les flèches.")
    act(() => {
      grip?.dispatchEvent(new KeyboardEvent('keydown', { key: 'ArrowUp', bubbles: true }))
    })
    expect(moved).toHaveBeenLastCalledWith('top-right')
    act(() => {
      grip?.dispatchEvent(new KeyboardEvent('keydown', { key: 'ArrowRight', bubbles: true }))
    })
    expect(moved).toHaveBeenCalledTimes(1)
  })

  it('offers the four corners in its menu, the current one checked', () => {
    const moved = vi.fn()
    mount(card('top-left', moved))
    act(() => document.querySelector<HTMLButtonElement>('[aria-haspopup="menu"]')?.click())
    const group = document.querySelector('[role="menu"] [role="group"]')
    expect(document.getElementById(group?.getAttribute('aria-labelledby') ?? '')?.textContent).toBe(
      'Place du guide',
    )
    const radios = [...(group?.querySelectorAll<HTMLButtonElement>('[role="menuitemradio"]') ?? [])]
    expect(radios.map((r) => r.getAttribute('aria-checked'))).toEqual([
      'false',
      'false',
      'false',
      'true',
    ])
    expect(radios[0]?.querySelector('.iv-guidemenu__off')).not.toBeNull()
    expect(radios[3]?.querySelector('.iv-guidemenu__off')).toBeNull()
    act(() => radios[2]?.click())
    expect(moved).toHaveBeenLastCalledWith('top-right')
    // The corner it already is in: nothing moves.
    act(() => document.querySelector<HTMLButtonElement>('[aria-haspopup="menu"]')?.click())
    act(() => document.querySelectorAll<HTMLButtonElement>('[role="menuitemradio"]')[3]?.click())
    expect(moved).toHaveBeenCalledTimes(1)
  })

  it('follows the pointer by its head, shows the corners, and settles in the nearest', () => {
    const moved = vi.fn()
    mount(card('bottom-right', moved))
    const head = document.querySelector('.iv-guidecard__head')
    const section = document.querySelector<HTMLElement>('.iv-guidecard')
    pointer(head, 'pointerdown', 900, 700)
    pointer(head, 'pointermove', 100, 100)
    expect(section?.classList.contains('is-dragging')).toBe(true)
    expect(section?.style.transform).toBe('translate(-800px, -600px)')
    const zones = [...document.querySelectorAll('body > .iv-guidedrop > .iv-guidedrop__zone')]
    expect(zones.map((z) => z.getAttribute('data-corner'))).toEqual([
      'bottom-right',
      'bottom-left',
      'top-right',
      'top-left',
    ])
    // The box is at 0, 0: moved by -800, -600, its centre is at the top left.
    expect(document.querySelector('.iv-guidedrop__zone.is-near')?.getAttribute('data-corner')).toBe(
      'top-left',
    )
    expect(document.querySelector('.iv-guidedrop')?.classList.contains('iv-guidedrop--pill')).toBe(
      false,
    )
    pointer(section, 'pointerup', 100, 100)
    expect(moved).toHaveBeenLastCalledWith('top-left')
    expect(section?.classList.contains('is-dragging')).toBe(false)
    expect(document.querySelector('.iv-guidedrop')).toBeNull()
  })

  it('settles in its new corner in 160 ms, and without motion when motion is reduced', () => {
    const animate = vi.fn(
      (_frames: Keyframe[], _options: KeyframeAnimationOptions) =>
        ({ onfinish: null, oncancel: null }) as unknown as Animation,
    )
    const was = HTMLElement.prototype.animate
    HTMLElement.prototype.animate = animate
    const drop = (corner: GuideCorner) => {
      mount(<Moving from={corner} />)
      const head = document.querySelector('.iv-guidecard__head')
      pointer(head, 'pointerdown', 900, 700)
      pointer(head, 'pointermove', 100, 100)
      pointer(document.querySelector('.iv-guidecard'), 'pointerup', 100, 100)
    }
    drop('bottom-right')
    expect(animate).toHaveBeenCalledTimes(1)
    expect(animate.mock.calls[0]?.[1]).toEqual({ duration: 160, easing: 'ease-out' })
    expect(document.querySelector('.iv-guidecard')?.classList.contains('is-settling')).toBe(true)
    animate.mockClear()
    const media = vi
      .spyOn(window, 'matchMedia')
      .mockReturnValue({ matches: true } as MediaQueryList)
    drop('bottom-right')
    expect(animate).not.toHaveBeenCalled()
    media.mockRestore()
    HTMLElement.prototype.animate = was
  })

  it('puts it back on Escape, and starts no move from the head’s buttons', () => {
    const moved = vi.fn()
    mount(card('top-left', moved))
    const head = document.querySelector('.iv-guidecard__head')
    const section = document.querySelector('.iv-guidecard')
    pointer(head, 'pointerdown', 10, 10)
    pointer(head, 'pointermove', 900, 700)
    expect(document.querySelector('.iv-guidedrop')).not.toBeNull()
    act(() => {
      window.dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape', bubbles: true }))
    })
    expect(document.querySelector('.iv-guidedrop')).toBeNull()
    pointer(section, 'pointerup', 900, 700)
    expect(moved).not.toHaveBeenCalled()
    pointer(document.querySelector('[aria-haspopup="menu"]'), 'pointerdown', 10, 10)
    pointer(head, 'pointermove', 900, 700)
    expect(section?.classList.contains('is-dragging')).toBe(false)
  })

  it('follows no pointer released off it, nor a press of another button, nor a fold', () => {
    const moved = vi.fn()
    mount(card('bottom-right', moved))
    const head = document.querySelector('.iv-guidecard__head')
    const section = document.querySelector('.iv-guidecard')
    // Pressed on the head, released on the page before it was followed: a hover moves nothing.
    pointer(head, 'pointerdown', 900, 700)
    pointer(document.body, 'pointerup', 904, 704)
    pointer(section, 'pointermove', 100, 100, { buttons: 0 })
    expect(section?.classList.contains('is-dragging')).toBe(false)
    act(() => document.querySelector<HTMLButtonElement>('.iv-guidecard__mail')?.click())
    expect(moved).not.toHaveBeenCalled()
    // The secondary button.
    pointer(head, 'pointerdown', 900, 700, { button: 2, buttons: 2 })
    pointer(head, 'pointermove', 100, 100, { buttons: 2 })
    expect(section?.classList.contains('is-dragging')).toBe(false)
    // Folded during a move (a modal opens): unfolded, it is where it was, nothing drawn.
    mount(card('bottom-right', moved))
    pointer(document.querySelector('.iv-guidecard__head'), 'pointerdown', 900, 700)
    pointer(document.querySelector('.iv-guidecard__head'), 'pointermove', 100, 100)
    act(() => root?.render(card('bottom-right', moved, { folded: true })))
    act(() => root?.render(card('bottom-right', moved)))
    expect(document.querySelector('.iv-guidecard')?.classList.contains('is-dragging')).toBe(false)
    expect(document.querySelector('.iv-guidedrop')).toBeNull()
    expect(moved).not.toHaveBeenCalled()
  })

  it('moves the pill past 6 px only: a click still opens it', () => {
    const moved = vi.fn()
    const fold = vi.fn()
    mount(card('bottom-right', moved, { folded: true, onFold: fold }))
    const pill = document.querySelector<HTMLButtonElement>('.iv-guidepill')
    // At the bottom right of the window.
    if (pill) pill.getBoundingClientRect = () => new DOMRect(860, 704, 140, 40)
    pointer(pill, 'pointerdown', 900, 700)
    pointer(pill, 'pointermove', 904, 703)
    expect(pill?.classList.contains('is-dragging')).toBe(false)
    pointer(pill, 'pointerup', 904, 703)
    act(() => pill?.click())
    expect(fold).toHaveBeenLastCalledWith(false)
    expect(moved).not.toHaveBeenCalled()
    fold.mockClear()
    pointer(pill, 'pointerdown', 900, 700)
    pointer(pill, 'pointermove', 100, 700)
    expect(pill?.classList.contains('is-dragging')).toBe(true)
    // Above a modal's scrim, as the pill is: the card's corners are not.
    expect(document.querySelector('.iv-guidedrop')?.classList.contains('iv-guidedrop--pill')).toBe(
      true,
    )
    pointer(pill, 'pointerup', 100, 700)
    act(() => pill?.click())
    expect(moved).toHaveBeenLastCalledWith('bottom-left')
    expect(fold).not.toHaveBeenCalled()
    // Moved, then put back by Escape: the click that ends the press opens nothing either.
    pointer(pill, 'pointerdown', 900, 700)
    pointer(pill, 'pointermove', 100, 100)
    act(() => {
      window.dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape', bubbles: true }))
    })
    pointer(pill, 'pointerup', 100, 100)
    act(() => pill?.click())
    expect(fold).not.toHaveBeenCalled()
    expect(moved).toHaveBeenCalledTimes(1)
  })

  it('at phone width, has no grip, offers the top or the bottom, and drags the bar up or down', () => {
    const moved = vi.fn()
    mount(card('bottom-left', moved, { sheet: true }))
    expect(document.querySelector('.iv-guidecard__grip')).toBeNull()
    act(() => document.querySelector<HTMLButtonElement>('[aria-haspopup="menu"]')?.click())
    const radios = [...document.querySelectorAll<HTMLButtonElement>('[role="menuitemradio"]')]
    expect(radios.map((r) => [r.textContent, r.getAttribute('aria-checked')])).toEqual([
      ['En bas', 'true'],
      ['En haut', 'false'],
    ])
    act(() => radios[1]?.click())
    expect(moved).toHaveBeenLastCalledWith('top-left')
    // The bar, dragged sideways and up: up only.
    mount(card('bottom-right', moved, { sheet: true, folded: true }))
    const bar = document.querySelector<HTMLElement>('.iv-guidepill--bar')
    pointer(bar, 'pointerdown', 500, 740)
    pointer(bar, 'pointermove', 50, 60)
    expect(bar?.style.transform).toBe('translate(0px, -680px)')
    pointer(bar, 'pointerup', 50, 60)
    expect(moved).toHaveBeenLastCalledWith('top-right')
  })

  it('opens from the top at phone width: the bar and the sheet', () => {
    mount(card('top-right', () => undefined, { sheet: true, folded: true }))
    const bar = document.querySelector('.iv-guidepill--bar')
    expect(bar?.getAttribute('data-corner')).toBe('top')
    expect(
      (bar?.querySelector('.iv-i:last-child')?.getAttribute('style') ?? '').includes(
        'chevron-down',
      ),
    ).toBe(true)
    mount(card('top-right', () => undefined, { sheet: true }))
    expect(document.querySelector('.iv-guidecard')?.classList.contains('iv-guidecard--top')).toBe(
      true,
    )
    mount(card('top-right', () => undefined))
    expect(document.querySelector('.iv-guidecard--top')).toBeNull()
  })
})

describe('GuideDock in its corner (D0 v137)', () => {
  it('draws the corner, none for the default, the top only at phone width, and says a move', () => {
    const at = (corner: GuideCorner, sheet = false) => {
      mount(
        <GuideDock corner={corner} sheet={sheet} announce="Guide placé en haut à gauche.">
          <span />
        </GuideDock>,
      )
      return document.querySelector('.iv-guidedock')?.getAttribute('data-corner') ?? null
    }
    expect(at('bottom-right')).toBe(null)
    expect(at('top-left')).toBe('top-left')
    expect(at('bottom-left')).toBe('bottom-left')
    expect(at('top-left', true)).toBe('top')
    expect(at('bottom-left', true)).toBe(null)
    const said = document.querySelector('.iv-guidedock > .iv-sr[aria-live="polite"]')
    expect(said?.textContent).toBe('Guide placé en haut à gauche.')
  })
})
