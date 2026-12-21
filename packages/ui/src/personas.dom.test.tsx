// « Changer de profil » (D0 v99) in a DOM (happy-dom): the Dialog's `profiles` variant gives the
// focus to the current profile as it opens, and a compound name is never cut at its hyphen.
import { act, useState } from 'react'
import { createRoot, type Root } from 'react-dom/client'
import { afterEach, describe, expect, it } from 'vitest'
import { Dialog } from './app/feedback'
import { type PersonaGroup, PersonaPicker } from './business/brand'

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

const groups: PersonaGroup[] = [
  {
    id: 'backoffice',
    title: 'Back-office',
    open: true,
    personas: [
      { id: 'a', name: 'Sarah Benali', role: 'Middle office', story: '…' },
      { id: 'b', name: 'Grégoire Aubertin-Lesueur', role: 'Ventes', story: '…' },
    ],
  },
]

function Switch() {
  const [open, setOpen] = useState(false)
  return (
    <div className="iv-app">
      <button type="button" id="open" onClick={() => setOpen(true)}>
        {'Changer de profil'}
      </button>
      <Dialog
        open={open}
        onClose={() => setOpen(false)}
        title="Changer de profil"
        wide
        stack
        profiles
        actions={null}
      >
        <PersonaPicker groups={groups} current="b" onPick={() => undefined} />
      </Dialog>
    </div>
  )
}

describe('« Changer de profil » (D0 v99)', () => {
  it('gives the focus to the current profile as it opens', () => {
    document.body.innerHTML = '<div></div>'
    root = createRoot(document.body.lastElementChild as HTMLElement)
    act(() => root?.render(<Switch />))
    act(() => (document.getElementById('open') as HTMLElement).click())
    const focused = document.activeElement
    expect(focused?.getAttribute('aria-current')).toBe('true')
    expect(focused?.textContent?.includes('Aubertin-Lesueur')).toBe(true)
    expect(document.querySelector('.iv-dialog--profiles') !== null).toBe(true)
  })

  it('keeps a compound name whole and marks only the open space', () => {
    document.body.innerHTML = '<div></div>'
    root = createRoot(document.body.lastElementChild as HTMLElement)
    act(() => root?.render(<PersonaPicker groups={groups} current="a" onPick={() => undefined} />))
    const kept = [...document.querySelectorAll('.iv-nowrap')].map((n) => n.textContent)
    expect(kept).toEqual(['Aubertin-Lesueur'])
    expect(document.querySelectorAll('.iv-profiles__head .iv-badge').length).toBe(1)
  })
})
