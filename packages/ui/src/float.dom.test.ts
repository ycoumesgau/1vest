// An open list placed over the page, never cut by the card around it (owner, 15 December 2026).
import { afterEach, describe, expect, it } from 'vitest'
import { placeList } from './app/float'

const rect = (top: number, height: number, left = 40, width = 320) =>
  ({
    top,
    bottom: top + height,
    left,
    right: left + width,
    width,
    height,
    x: left,
    y: top,
  }) as DOMRect

function setup(fieldTop: number, windowHeight: number) {
  Object.defineProperty(window, 'innerHeight', { value: windowHeight, configurable: true })
  const field = document.createElement('div')
  const list = document.createElement('ul')
  // The design's own most, from its style sheet (D0 `iv-combo__list`).
  const sheet = document.createElement('style')
  sheet.textContent = '.list { max-height: 288px }'
  list.className = 'list'
  document.body.append(sheet, field, list)
  field.getBoundingClientRect = () => rect(fieldTop, 48)
  Object.defineProperty(list, 'scrollHeight', { value: 600, configurable: true })
  return { field, list }
}

afterEach(() => {
  document.body.innerHTML = ''
})

describe('placeList', () => {
  it('fixes the list to the window under its field, as wide as it, out of a clipping card', () => {
    const { field, list } = setup(100, 900)
    placeList(field, list, { up: false })
    expect(list.style.position).toBe('fixed')
    expect(list.style.top).toBe('152px')
    expect(list.style.left).toBe('40px')
    expect(list.style.width).toBe('320px')
    expect(list.style.maxHeight).toBe('288px')
  })

  it('keeps the list within the window below: its height is the room left, never more', () => {
    const { field, list } = setup(700, 900)
    placeList(field, list, { up: false })
    // 900 - 748 - 4 - 8
    expect(list.style.maxHeight).toBe('140px')
  })

  it('opens upward on its own when the room below is short and larger above', () => {
    const { field, list } = setup(700, 900)
    placeList(field, list, { up: 'auto' })
    expect(list.style.maxHeight).toBe('288px')
    // 700 - 4 - 288
    expect(list.style.top).toBe('408px')
  })

  it('stays under its field when the list holds there', () => {
    const { field, list } = setup(100, 900)
    placeList(field, list, { up: 'auto' })
    expect(list.style.top).toBe('152px')
  })
})
