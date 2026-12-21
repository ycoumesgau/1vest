// @vitest-environment happy-dom
// A viewer's page: its picture named « Page n », or, where the document gives its text, a group
// named so that holds the text, read in place of the picture (RGAA 1.1, #1046).
import { act } from 'react'
import { createRoot } from 'react-dom/client'
import { describe, expect, it } from 'vitest'
import { ViewerPage } from './app/viewer'

declare global {
  var IS_REACT_ACT_ENVIRONMENT: boolean
}
globalThis.IS_REACT_ACT_ENVIRONMENT = true

function draw(text?: string | null) {
  const host = document.createElement('div')
  const root = createRoot(host)
  act(() => root.render(<ViewerPage n={2} text={text} locale="fr" />))
  const sheet = host.querySelector('.iv-docviewer__sheet') as HTMLElement
  return { sheet, done: () => act(() => root.unmount()) }
}

describe('ViewerPage', () => {
  it('is a picture named « Page n » without a text', () => {
    const { sheet, done } = draw(null)
    expect(sheet.getAttribute('role')).toBe('img')
    expect(sheet.querySelector('p.iv-sr') === null).toBe(true)
    done()
  })
  it('holds the page text, read in place of its picture', () => {
    const { sheet, done } = draw('  Objectif du produit ')
    expect(sheet.getAttribute('role')).toBe('group')
    expect(sheet.getAttribute('aria-label')).toContain('2')
    expect(sheet.querySelector('p.iv-sr')?.textContent).toBe('Objectif du produit')
    done()
  })
})
