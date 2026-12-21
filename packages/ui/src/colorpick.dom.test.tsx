// ColorPicker in a DOM (happy-dom): ColorField's swatch opens it (D0 v162-v163, #1242), the keys
// move the sliders, a complete code moves them back, a colour too light is used adjusted and said,
// and only « Valider la couleur » writes the field; the focus always comes back to the swatch.
import { act, useState } from 'react'
import { createRoot, type Root } from 'react-dom/client'
import { afterEach, describe, expect, it } from 'vitest'
import { ColorField } from './business/brand'
import { hexToHsv, hsvToHex } from './firmcolor'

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

function Owned({ start, sites }: { start: string; sites?: string[] }) {
  const [value, setValue] = useState(start)
  return (
    <ColorField
      id="c"
      value={value}
      onChange={setValue}
      onUseProposed={setValue}
      onReset={() => setValue('')}
      siteColors={sites}
      firmName="Hélianthe Patrimoine"
    />
  )
}

function mount(node: React.ReactNode) {
  document.body.innerHTML = '<div></div>'
  root = createRoot(document.body.firstElementChild as HTMLElement)
  act(() => root?.render(node))
}

const input = () => document.getElementById('c') as HTMLInputElement
const pick = () => document.querySelector('.iv-colorfield__pick') as HTMLButtonElement
const dialog = () => document.querySelector('.iv-colorpick[role="dialog"]')
const button = (text: string) =>
  [...document.querySelectorAll('button')].find((b) => b.textContent === text) as HTMLButtonElement
const key = (el: Element, k: string, shiftKey = false) =>
  act(() => {
    el.dispatchEvent(new KeyboardEvent('keydown', { key: k, shiftKey, bubbles: true }))
  })
const code = () => document.getElementById('c-pick-x') as HTMLInputElement
const type = (el: HTMLInputElement, text: string) =>
  act(() => {
    const set = Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, 'value')?.set
    set?.call(el, text)
    el.dispatchEvent(new Event('input', { bubbles: true }))
  })

describe('ColorPicker', () => {
  it('converts both ways at the sliders’ precision', () => {
    expect(hexToHsv('#7a3e12')).toEqual({ h: 25, s: 85, v: 48 })
    expect(hsvToHex({ h: 0, s: 0, v: 100 })).toBe('#ffffff')
    expect(hsvToHex({ h: 360, s: 100, v: 100 })).toBe('#ff0000')
  })

  it('opens from the swatch, never the browser’s picker, and the code stays typable', () => {
    mount(<Owned start="#7A3E12" />)
    expect(document.querySelector('input[type="color"]')).toBe(null)
    expect(pick().getAttribute('aria-haspopup')).toBe('dialog')
    expect(pick().getAttribute('aria-expanded')).toBe('false')
    expect(input().disabled).toBe(false)
    act(() => pick().click())
    expect(pick().getAttribute('aria-expanded')).toBe('true')
    expect(pick().getAttribute('aria-controls')).toBe(dialog()?.id)
    const thumb = document.querySelector('.iv-colorpick__thumb') as HTMLElement
    expect(document.activeElement).toBe(thumb)
    expect(thumb.getAttribute('aria-valuetext')).toBe('Saturation 85 %, luminosité 48 %')
    // No site colour given: no block.
    expect(document.querySelector('.iv-colorpick__chips')).toBe(null)
  })

  it('moves by 1, by 10 with Shift, to the edges with Home and End, and shows the keys meanwhile', () => {
    mount(<Owned start="#7A3E12" />)
    act(() => pick().click())
    const thumb = document.querySelector('.iv-colorpick__thumb') as HTMLElement
    act(() => thumb.dispatchEvent(new FocusEvent('focusin', { bubbles: true })))
    expect(document.querySelector('.iv-colorpick__keys')?.textContent).toContain('Maj + flèches')
    key(thumb, 'ArrowRight')
    expect(thumb.getAttribute('aria-valuenow')).toBe('86')
    key(thumb, 'ArrowDown', true)
    expect(thumb.getAttribute('aria-valuetext')).toBe('Saturation 86 %, luminosité 38 %')
    key(thumb, 'Home')
    expect(thumb.getAttribute('aria-valuenow')).toBe('0')
    const hue = document.querySelector('.iv-colorpick__huethumb') as HTMLElement
    key(hue, 'ArrowRight', true)
    expect(hue.getAttribute('aria-valuenow')).toBe('35')
    key(hue, 'End')
    expect(hue.getAttribute('aria-valuetext')).toBe('Teinte 360 degrés')
    expect(code().value).toBe(hsvToHex({ h: 360, s: 0, v: 38 }).toUpperCase())
  })

  it('takes a complete code typed, and nothing from an incomplete one', () => {
    mount(<Owned start="#7A3E12" />)
    act(() => pick().click())
    const hue = document.querySelector('.iv-colorpick__huethumb') as HTMLElement
    type(code(), '#2F4')
    expect(hue.getAttribute('aria-valuenow')).toBe('25')
    type(code(), '#2F4A3A')
    expect(hue.getAttribute('aria-valuenow')).toBe('144')
  })

  it('says a colour too light for the band and previews the shade used, never refusing it', () => {
    mount(<Owned start="#3B82F6" sites={['#7A3E12', '#3b82f6', 'nope']} />)
    act(() => pick().click())
    const fix = document.querySelector('.iv-colorpick__fix')
    expect(fix?.getAttribute('role')).toBe('status')
    expect(fix?.textContent).toContain('Votre choix')
    expect(fix?.textContent).toContain('Couleur utilisée')
    const preview = document.querySelector('.iv-colorpick__preview') as HTMLElement
    expect(preview.style.background).not.toBe('')
    expect(preview.textContent).toContain('Hélianthe Patrimoine')
    // The site's colours as pressed buttons named by their code; a value that is not one is left out.
    const chips = [...document.querySelectorAll('.iv-colorpick__chip')]
    expect(chips.map((c) => c.getAttribute('aria-label'))).toEqual(['#7A3E12', '#3B82F6'])
    expect(chips.map((c) => c.getAttribute('aria-pressed'))).toEqual(['false', 'true'])
    act(() => (chips[0] as HTMLButtonElement).click())
    expect(document.querySelector('.iv-colorpick__fix')).toBe(null)
    act(() => button('Valider la couleur').click())
    expect(dialog()).toBe(null)
    expect(input().value).toBe('#7A3E12')
    expect(document.activeElement).toBe(pick())
  })

  it('closes without change on « Annuler », Escape and a click outside, the focus on the swatch', () => {
    mount(<Owned start="#7A3E12" />)
    for (const close of [
      () => button('Annuler').click(),
      () => dialog()?.dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape', bubbles: true })),
      () => document.body.dispatchEvent(new MouseEvent('mousedown', { bubbles: true })),
    ]) {
      act(() => pick().click())
      key(document.querySelector('.iv-colorpick__thumb') as Element, 'End')
      act(close)
      expect(dialog()).toBe(null)
      expect(input().value).toBe('#7A3E12')
      expect(document.activeElement).toBe(pick())
    }
  })
})
