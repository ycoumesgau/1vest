// @vitest-environment happy-dom
import { act, createElement as h } from 'react'
import { createRoot, type Root } from 'react-dom/client'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'

// BO-70 « Actions » and « Retirer le document » (D3 v202 `BO-70-retrait-etats` 1 to 4, 6, 7): the
// menu each line opens, the reason required at the click, the withdrawal, and a refusal that
// keeps the reason. The action is stood in for; the words are the catalogue's French.
const nav = vi.hoisted(() => ({ push: vi.fn(), refresh: vi.fn() }))
vi.mock('next/navigation', () => ({
  useRouter: () => ({ push: nav.push, refresh: nav.refresh, replace: () => {} }),
}))
const actions = vi.hoisted(() => ({ withdrawDocument: vi.fn() }))
vi.mock('./actions', () => actions)

const { RowActions } = await import('./withdraw')

;(globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true

const LINE = {
  id: 'd2',
  title: 'Avis d’opéré',
  fileName: 'avis_SOUS-2026-00033.pdf',
  attached: 'Rattaché à Gaspard Lemarié, SOUS-2026-00033.',
  published: 'Publié le 10/11/2026 par Sarah B.',
  who: 'Gaspard Lemarié, dans son espace. Son cabinet n’y avait pas accès.',
}
const DONE = '/documents?classe=personal&retire=d2'

let root: Root | null = null
beforeEach(() => {
  nav.push.mockReset()
  nav.refresh.mockReset()
  actions.withdrawDocument.mockReset()
})
afterEach(async () => {
  await act(async () => root?.unmount())
  root = null
  document.body.innerHTML = ''
})
async function mount(props: { withdrawn?: boolean; mayWithdraw?: boolean; audit?: string | null }) {
  document.body.innerHTML = '<div></div>'
  root = createRoot(document.body.firstElementChild as HTMLElement)
  await act(async () =>
    root?.render(
      h(RowActions, {
        line: LINE,
        withdrawn: props.withdrawn ?? false,
        mayWithdraw: props.mayWithdraw ?? true,
        audit: props.audit ?? null,
        done: DONE,
        locale: 'fr',
      }),
    ),
  )
}
const click = async (el: Element | null | undefined) => {
  if (!el) throw new Error('nothing to click')
  await act(async () => (el as HTMLElement).click())
  await act(async () => {})
}
const entries = () =>
  [...document.querySelectorAll('[role="menuitem"]')].map((e) => e.textContent ?? '')
const button = (name: string) =>
  [...document.querySelectorAll('button')].find((b) => b.textContent === name)
const text = () => (document.body.textContent ?? '').replace(/ | /g, ' ')
async function type(value: string) {
  const area = document.querySelector('textarea') as HTMLTextAreaElement
  await act(async () => {
    Object.getOwnPropertyDescriptor(HTMLTextAreaElement.prototype, 'value')?.set?.call(area, value)
    area.dispatchEvent(new Event('input', { bubbles: true }))
  })
}

describe('« Actions » of a line', () => {
  it('opens the document, the log for its readers, and « Retirer » apart for the middle office', async () => {
    await mount({ audit: '/administration/journal-d-audit?sujet=Avis' })
    const more = document.querySelector('[aria-haspopup="menu"]')
    expect(more?.getAttribute('aria-label')).toBe('Actions pour Avis d’opéré')
    await click(more)
    expect(more?.getAttribute('aria-expanded')).toBe('true')
    expect(entries()).toEqual([
      'Ouvrir le document',
      'Voir dans le journal d’audit',
      'Retirer le document',
    ])
    expect(document.querySelector('[role="separator"]')).not.toBeNull()
    expect(document.querySelector('[role="menuitem"].is-danger')?.textContent).toBe(
      'Retirer le document',
    )
    expect(document.activeElement?.textContent).toBe('Ouvrir le document')
  })

  it('shows no withdrawal to who may not withdraw, nor on a withdrawn document', async () => {
    await mount({ mayWithdraw: false })
    await click(document.querySelector('[aria-haspopup="menu"]'))
    expect(entries()).toEqual(['Ouvrir le document'])
    await act(async () => root?.unmount())
    await mount({ withdrawn: true })
    const more = document.querySelector('[aria-haspopup="menu"]')
    expect(more?.getAttribute('aria-label')).toBe('Actions pour Avis d’opéré, retiré')
    await click(more)
    expect(entries()).toEqual(['Ouvrir le document'])
  })
})

describe('« Retirer le document ? »', () => {
  async function ask() {
    await mount({})
    await click(document.querySelector('[aria-haspopup="menu"]'))
    await click(
      [...document.querySelectorAll('[role="menuitem"]')].find(
        (e) => e.textContent === 'Retirer le document',
      ),
    )
  }

  it('says what the withdrawal does, and asks the reason at the click', async () => {
    await ask()
    expect(text()).toContain('Retirer le document ?')
    expect(text()).toContain(
      'Avis d’opéré, avis_SOUS-2026-00033.pdf. Rattaché à Gaspard Lemarié, SOUS-2026-00033. Publié le 10/11/2026 par Sarah B.',
    )
    expect(text()).toContain('Qui ne le voit plus')
    expect(text()).toContain(LINE.who)
    expect(text()).toContain('Personne : aucune notification, aucun e-mail.')
    expect(text()).toContain('Lu par les équipes de 1vest seulement. 300 caractères au plus.')
    expect(text()).not.toContain('Écrivez le motif du retrait.')
    expect(document.querySelector('textarea')?.getAttribute('maxlength')).toBe('300')
    await click(button('Retirer le document'))
    expect(text()).toContain('Écrivez le motif du retrait.')
    expect(actions.withdrawDocument).not.toHaveBeenCalled()
  })

  it('withdraws with the reason, then goes back to the list and its toast', async () => {
    actions.withdrawDocument.mockResolvedValue({ ok: true })
    await ask()
    await type('  Montant de l’avis erroné : un avis corrigé suit. ')
    await click(button('Retirer le document'))
    expect(actions.withdrawDocument).toHaveBeenCalledWith(
      'd2',
      'Montant de l’avis erroné : un avis corrigé suit.',
    )
    expect(nav.push).toHaveBeenCalledWith(DONE, { scroll: false })
  })

  it('says a refusal, keeps the reason and leaves « Retirer le document » active (state 4)', async () => {
    actions.withdrawDocument.mockResolvedValue({ error: 'right' })
    await ask()
    await type('Doublon')
    await click(button('Retirer le document'))
    expect(text()).toContain('Le document n’a pas été retiré')
    expect(text()).toContain(
      'Vous n’avez plus le droit de retirer un document : seul le middle office le peut. Rien n’a changé.',
    )
    expect((document.querySelector('textarea') as HTMLTextAreaElement).value).toBe('Doublon')
    expect(button('Retirer le document')?.getAttribute('aria-disabled')).toBeNull()
    expect(nav.push).not.toHaveBeenCalled()
    // A reason too long for `core` comes back under the field.
    actions.withdrawDocument.mockResolvedValue({ error: 'too_long' })
    await click(button('Retirer le document'))
    expect(text()).toContain('Le motif dépasse 300 caractères : raccourcissez-le.')
  })

  it('takes the action away once someone else withdrew the document, and refreshes the list', async () => {
    actions.withdrawDocument.mockResolvedValue({ error: 'gone' })
    await ask()
    await type('Doublon')
    await click(button('Retirer le document'))
    expect(text()).toContain('Il a déjà été retiré, ou n’est plus publié. Rien n’a changé.')
    expect(button('Retirer le document')?.getAttribute('aria-disabled')).toBe('true')
    expect(nav.refresh).toHaveBeenCalledTimes(1)
    await click(button('Retirer le document'))
    expect(actions.withdrawDocument).toHaveBeenCalledTimes(1)
  })

  it('keeps a reference on one line in the summary', async () => {
    await ask()
    const p = document.querySelector('[role="dialog"] p')
    expect(p?.querySelectorAll('.iv-nowrap').length).toBe(2)
  })
})
