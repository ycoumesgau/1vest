// D0 v157 InfoTip, in a DOM (happy-dom): closed by default; a click opens it with its text, a
// second click, Escape (the focus back on the button) or a click outside closes it; one open at
// a time.
import { act } from 'react'
import { createRoot, type Root } from 'react-dom/client'
import { afterEach, describe, expect, it, vi } from 'vitest'
import { InfoTip } from './index'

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

const TEXT = 'Un client est une personne que le cabinet suit.'

function mount(count = 1) {
  const host = document.createElement('div')
  document.body.append(host)
  root = createRoot(host)
  act(() =>
    root?.render(
      <p>
        {['a', 'b', 'c'].slice(0, count).map((n) => (
          <InfoTip key={n} label={`À propos ${n}`} text={`${TEXT} ${n}`} />
        ))}
      </p>,
    ),
  )
  const buttons = [...host.querySelectorAll<HTMLButtonElement>('.iv-infotip__btn')]
  const bubbles = [...host.querySelectorAll<HTMLElement>('.iv-infotip__bubble')]
  return { host, buttons, bubbles }
}

const isOpen = (b: HTMLButtonElement, bubble: HTMLElement) =>
  b.getAttribute('aria-expanded') === 'true' && !bubble.hidden

describe('InfoTip (D0 v157)', () => {
  it('is closed by default, named, and writes its text only once open', () => {
    const { buttons, bubbles } = mount()
    const [b, bubble] = [buttons[0] as HTMLButtonElement, bubbles[0] as HTMLElement]
    expect(isOpen(b, bubble)).toBe(false)
    expect(b.getAttribute('aria-label')).toBe('À propos a')
    expect(b.getAttribute('aria-controls')).toBe(bubble.id)
    expect(bubble.getAttribute('role')).toBe('status')
    expect(bubble.textContent).toBe('')
    act(() => b.click())
    expect(isOpen(b, bubble)).toBe(true)
    expect(bubble.textContent).toBe(`${TEXT} a`)
    act(() => b.click())
    expect(isOpen(b, bubble)).toBe(false)
  })

  it('closes on Escape, the focus back on its button, and on a click outside', () => {
    const { host, buttons, bubbles } = mount()
    const [b, bubble] = [buttons[0] as HTMLButtonElement, bubbles[0] as HTMLElement]
    act(() => b.click())
    act(() => {
      document.dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape', bubbles: true }))
    })
    expect(isOpen(b, bubble)).toBe(false)
    expect(document.activeElement === b).toBe(true)
    act(() => b.click())
    act(() => {
      host.dispatchEvent(new PointerEvent('pointerdown', { bubbles: true }))
    })
    expect(isOpen(b, bubble)).toBe(false)
  })

  it('leaves the focus where the person moved it, on Escape', () => {
    const { host, buttons, bubbles } = mount()
    const [b, bubble] = [buttons[0] as HTMLButtonElement, bubbles[0] as HTMLElement]
    const field = document.createElement('input')
    host.append(field)
    act(() => b.click())
    field.focus()
    act(() => {
      document.dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape', bubbles: true }))
    })
    expect(isOpen(b, bubble)).toBe(false)
    expect(document.activeElement === field).toBe(true)
  })

  it('keeps its bubble 16 px inside the screen, on either side', () => {
    const at = (left: number, right: number) =>
      vi.spyOn(HTMLElement.prototype, 'getBoundingClientRect').mockReturnValue({
        left,
        right,
        top: 0,
        bottom: 0,
        width: right - left,
        height: 0,
        x: left,
        y: 0,
        toJSON: () => ({}),
      })
    vi.spyOn(window, 'innerWidth', 'get').mockReturnValue(390)
    const { host, buttons } = mount()
    const b = buttons[0] as HTMLButtonElement
    const tip = host.querySelector('.iv-infotip') as HTMLElement
    // 46 px past the right edge's margin (420 − 374): moved left by 46.
    at(140, 420)
    act(() => b.click())
    expect(tip.style.getPropertyValue('--iv-infotip-shift')).toBe('46px')
    act(() => b.click())
    expect(tip.style.getPropertyValue('--iv-infotip-shift')).toBe('')
    // 12 px short of the left edge's margin (16 − 4): moved right by 12.
    at(4, 284)
    act(() => b.click())
    expect(tip.style.getPropertyValue('--iv-infotip-shift')).toBe('-12px')
    vi.restoreAllMocks()
  })

  it('keeps one open at a time', () => {
    const { buttons, bubbles } = mount(2)
    const [b0, b1] = buttons as [HTMLButtonElement, HTMLButtonElement]
    const [u0, u1] = bubbles as [HTMLElement, HTMLElement]
    act(() => b0.click())
    act(() => b1.click())
    expect(isOpen(b0, u0)).toBe(false)
    expect(isOpen(b1, u1)).toBe(true)
  })
})
