// D3 v94 (`BO-31-middle-office`): a count in blue says what is under way elsewhere in the screen's
// own words, « , 1 revue en cours à la conformité », not « , 1 point : 1 information ».
import { act } from 'react'
import { createRoot, type Root } from 'react-dom/client'
import { afterEach, describe, expect, it } from 'vitest'
import { AppTabsNav, type TabMark } from './app/tabs'

declare global {
  var IS_REACT_ACT_ENVIRONMENT: boolean
}
globalThis.IS_REACT_ACT_ENVIRONMENT = true

let root: Root | undefined
let host: HTMLElement

afterEach(() => {
  act(() => root?.unmount())
  root = undefined
  host?.remove()
})

function count(mark: TabMark & { said?: string }) {
  host = document.createElement('div')
  document.body.append(host)
  root = createRoot(host)
  act(() =>
    root?.render(
      <AppTabsNav
        label="Sections de la fiche"
        space="office"
        tabs={[{ href: '/a', label: 'Dossier', ...mark }]}
      />,
    ),
  )
  const el = host.querySelector('.iv-apptab__count')
  return el ? [el.className, el.querySelector('.iv-sr')?.textContent] : null
}

describe('a count of points said in the screen’s words', () => {
  it('keeps the tone of its points and reads what the screen says', () => {
    expect(count({ points: { info: 1 }, said: ', 1 revue en cours à la conformité' })).toEqual([
      'iv-apptab__count iv-apptab__count--info',
      ', 1 revue en cours à la conformité',
    ])
  })

  it('without words of its own, reads its points as before', () => {
    expect(count({ points: { info: 1 } })?.[1]).toBe(', 1 point : 1 information')
  })
})
