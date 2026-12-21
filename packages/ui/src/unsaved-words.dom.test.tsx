// D2 v184 `PAR-26-aide` 18 f: the question about an entry not saved in the screen's own words, an
// `alertdialog` with three answers (« Ne pas enregistrer », « Annuler », « Enregistrer »), and a
// BottomSheet whose content moves through it (`guard`), as RowPanel's does.
import { act } from 'react'
import { createRoot, type Root } from 'react-dom/client'
import { afterEach, describe, expect, it, vi } from 'vitest'
import { BottomSheet } from './app/feedback'
import { type RowGuard, throughGuard } from './helpers'

declare global {
  var IS_REACT_ACT_ENVIRONMENT: boolean
}
globalThis.IS_REACT_ACT_ENVIRONMENT = true

let root: Root | undefined
afterEach(() => {
  act(() => root?.unmount())
  root = undefined
  document.body.innerHTML = ''
  vi.restoreAllMocks()
})
const text = (e: Element | null | undefined) => (e?.textContent ?? '').replace(/\s+/g, ' ').trim()
const asked = () => document.querySelector('[role="alertdialog"]')
const answer = (label: string) =>
  [...(asked()?.querySelectorAll('button') ?? [])].find((b) => text(b) === label) as
    | HTMLButtonElement
    | undefined

function sheet(
  dirty: boolean,
  on: { save: () => unknown; discard: () => void; close: () => void },
) {
  const guard: RowGuard = { current: null }
  document.body.innerHTML = '<div class="iv-app"></div>'
  root = createRoot(document.body.lastElementChild as HTMLElement)
  act(() =>
    root?.render(
      <BottomSheet
        open
        size="full"
        onClose={on.close}
        title="Aider Thibault Lescure"
        guard={guard}
        unsaved={
          dirty
            ? {
                onSave: on.save,
                onDiscard: on.discard,
                words: {
                  text: 'Vous avez déposé une nouvelle pièce pour Thibault Lescure sans l’envoyer.',
                  discard: 'Ne pas enregistrer',
                  cancel: 'Annuler',
                },
              }
            : undefined
        }
      >
        <p>{'Contenu'}</p>
      </BottomSheet>,
    ),
  )
  return guard
}

describe('the question in the screen’s words (D2 v184 18 f)', () => {
  it('asks with three answers; « Annuler » keeps the entry, as Escape does', () => {
    const on = { save: vi.fn(), discard: vi.fn(), close: vi.fn() }
    const guard = sheet(true, on)
    const go = vi.fn()
    act(() => throughGuard(guard, go))
    expect(go).not.toHaveBeenCalled()
    expect(text(asked()?.querySelector('h2'))).toBe('Enregistrer vos modifications ?')
    expect(text(asked())).toContain(
      'Vous avez déposé une nouvelle pièce pour Thibault Lescure sans l’envoyer.',
    )
    expect(
      [...(asked()?.querySelectorAll('button') ?? [])].map(text).filter((l) => l !== 'Fermer'),
    ).toEqual(['Ne pas enregistrer', 'Annuler', 'Enregistrer'])
    act(() => answer('Annuler')?.click())
    expect(asked()).toBe(null)
    expect(on.discard).not.toHaveBeenCalled()
    expect(go).not.toHaveBeenCalled()
  })

  it('goes on once saved or dropped; with nothing new, at once', () => {
    const on = { save: vi.fn(), discard: vi.fn(), close: vi.fn() }
    let guard = sheet(true, on)
    const go = vi.fn()
    act(() => throughGuard(guard, go))
    act(() => answer('Ne pas enregistrer')?.click())
    expect(on.discard).toHaveBeenCalledTimes(1)
    expect(go).toHaveBeenCalledTimes(1)
    act(() => throughGuard(guard, go))
    act(() => answer('Enregistrer')?.click())
    expect(on.save).toHaveBeenCalledTimes(1)
    expect(go).toHaveBeenCalledTimes(2)
    act(() => root?.unmount())
    guard = sheet(false, on)
    act(() => throughGuard(guard, go))
    expect(asked()).toBe(null)
    expect(go).toHaveBeenCalledTimes(3)
  })
})
