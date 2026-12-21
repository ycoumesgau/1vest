// AppTabsNav brings the page shown, then the link focused, into its row's view, 24 px clear of
// the edge, as D0 v55's preview does. happy-dom does no layout: the boxes are given here.
import { act } from 'react'
import { createRoot, type Root } from 'react-dom/client'
import { afterEach, describe, expect, it } from 'vitest'
import { AppTabsNav } from './app/tabs'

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

type Box = { left: number; right: number }
const boxes = new Map<string, Box>()
const original = Element.prototype.getBoundingClientRect

function box(element: Element): DOMRect {
  const key = element.getAttribute('href') ?? element.getAttribute('aria-label') ?? ''
  const found = boxes.get(key)
  return (found ? { ...found, top: 0, bottom: 44 } : original.call(element)) as DOMRect
}

function mount(current: string) {
  const host = document.body.appendChild(document.createElement('div'))
  root = createRoot(host)
  const render = (shown: string) =>
    act(() =>
      root?.render(
        <AppTabsNav
          label="Engagements"
          tabs={['#a', '#b', '#c'].map((href) => ({ href, label: href, current: href === shown }))}
        />,
      ),
    )
  render(current)
  return { row: host.querySelector('nav') as HTMLElement, render }
}

describe('AppTabsNav keeps its tab in view', () => {
  it('scrolls to the page shown past the right edge, then to a link focused past the left', () => {
    Element.prototype.getBoundingClientRect = function (this: Element) {
      return box(this)
    }
    try {
      boxes.set('Engagements', { left: 0, right: 300 })
      boxes.set('#a', { left: -120, right: -20 })
      boxes.set('#b', { left: 100, right: 200 })
      boxes.set('#c', { left: 280, right: 380 })
      const { row, render } = mount('#c')
      // 380 - 300 + 24
      expect(row.scrollLeft).toBe(104)
      act(() => (row.querySelector('[href="#a"]') as HTMLElement).focus())
      // 104 - (0 - -120 + 24)
      expect(row.scrollLeft).toBe(-40)
      // A tab already in view moves nothing.
      row.scrollLeft = 0
      act(() => (row.querySelector('[href="#b"]') as HTMLElement).focus())
      expect(row.scrollLeft).toBe(0)
      // A new page shown is brought into view.
      boxes.set('#a', { left: -60, right: 40 })
      render('#a')
      expect(row.scrollLeft).toBe(-84)
    } finally {
      Element.prototype.getBoundingClientRect = original
      boxes.clear()
    }
  })
})
