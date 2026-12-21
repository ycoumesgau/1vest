// The app's floating tab bar is switched on by the shell's user agent (#483, D0 v107), and the
// keyboard told by the visual viewport when the shell does not tell it.
import { act } from 'react'
import { createRoot, type Root } from 'react-dom/client'
import { afterEach, describe, expect, it, vi } from 'vitest'

const shell = { os: null as 'ios' | 'android' | null }
vi.mock('@1vest/portal/native', () => ({ useShellPlatform: () => shell.os }))

const { AppEdges, keyboardShown } = await import('./app-edges')

let root: Root | null = null
const html = document.documentElement
const viewport = new EventTarget() as EventTarget & { height: number }

const mount = () => {
  document.body.innerHTML = '<div id="app"></div>'
  root = createRoot(document.getElementById('app') as HTMLElement)
  act(() => root?.render(<AppEdges />))
}
const resize = (height: number) => {
  viewport.height = height
  act(() => {
    viewport.dispatchEvent(new Event('resize'))
  })
}

afterEach(() => {
  act(() => root?.unmount())
  root = null
  html.removeAttribute('data-keyboard')
  html.removeAttribute('data-os')
})

describe('the app’s tab bar switch', () => {
  it('marks the root with the shell’s system, and nothing in a phone’s browser', () => {
    shell.os = null
    mount()
    expect(html.hasAttribute('data-os')).toBe(false)
    act(() => root?.unmount())
    shell.os = 'android'
    mount()
    expect(html.getAttribute('data-os')).toBe('android')
    act(() => root?.unmount())
    root = null
    expect(html.hasAttribute('data-os')).toBe(false)
  })

  it('opens the keyboard when the visual viewport is more than 150 px below the window', () => {
    expect([keyboardShown(800, 650), keyboardShown(800, 649)]).toEqual([false, true])
    Object.defineProperty(window, 'visualViewport', { value: viewport, configurable: true })
    Object.defineProperty(window, 'innerHeight', { value: 800, configurable: true })
    viewport.height = 800
    shell.os = 'ios'
    mount()
    expect(html.hasAttribute('data-keyboard')).toBe(false)
    resize(450)
    expect(html.getAttribute('data-keyboard')).toBe('open')
    resize(800)
    expect(html.hasAttribute('data-keyboard')).toBe(false)
  })

  it('leaves the shell’s own mark alone', () => {
    viewport.height = 800
    shell.os = 'android'
    mount()
    html.setAttribute('data-keyboard', 'open')
    resize(450)
    resize(800)
    expect(html.getAttribute('data-keyboard')).toBe('open')
  })
})
