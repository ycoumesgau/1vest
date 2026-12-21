// D0 v107 (#483): the app's floating tab bar, a modifier of the same TabBar; its labels keep one
// line by their own class.
import { act } from 'react'
import { createRoot, type Root } from 'react-dom/client'
import { afterEach, describe, expect, it } from 'vitest'
import { type NavLink, TabBar } from './app/navigation'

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

const items: NavLink[] = [
  { href: '#home', label: 'Accueil', icon: 'home', current: true },
  { href: '#portfolio', label: 'Portefeuille', icon: 'portfolio' },
]

const nav = (float?: boolean) => {
  const host = document.createElement('div')
  document.body.append(host)
  root = createRoot(host)
  act(() => root?.render(<TabBar label="Navigation" items={items} float={float} />))
  return host.querySelector('nav') as HTMLElement
}

describe('the floating TabBar (D0 v107)', () => {
  it('is the same bar with the modifier; the flat one stays the default', () => {
    expect(nav(true).className).toBe('iv-tabbar iv-tabbar--float')
    act(() => root?.unmount())
    expect(nav().className).toBe('iv-tabbar')
  })

  it('names each label, which keeps one line', () => {
    const labels = [...nav(true).querySelectorAll('.iv-tabbar__label')]
    expect(labels.map((l) => l.textContent)).toEqual(['Accueil', 'Portefeuille'])
  })
})
