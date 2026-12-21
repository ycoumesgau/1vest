// @vitest-environment happy-dom
import { act, createElement as h } from 'react'
import { createRoot, type Root } from 'react-dom/client'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import type { ContactValues } from '../../../../../lib/groups'

// « Contact 1vest » (D3 v226 `BO-32-groupe-etats` 3, v240 `BO-32-contact-etats`): the empty
// form's sentence, `core`'s refusals under their field, the account's values under the fields,
// the foot while it saves, and « Reprendre les valeurs de Salesforce ? », which lists what
// changes and what the card then shows. The actions are stood in for; the words are the catalogue's French.
const actions = vi.hoisted(() => ({ saveContact: vi.fn(), resetContact: vi.fn() }))
vi.mock('./actions', () => actions)

const { ContactForm } = await import('./contact')

;(globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true

const CORRECTED: ContactValues = {
  name: 'Grégoire Aubertin-Lesueur',
  position: 'Relations investisseurs',
  email: 'g.aubertin-lesueur@exemple.fr',
  phone: '01 00 00 00 17',
}
const ACCOUNT: ContactValues = { ...CORRECTED, position: 'Sales', phone: null }

let root: Root | null = null
let host: HTMLElement
beforeEach(() => {
  host = document.createElement('div')
  document.body.append(host)
  for (const f of Object.values(actions)) f.mockReset()
})
afterEach(() => {
  act(() => root?.unmount())
  root = null
  host.remove()
  for (const node of document.body.querySelectorAll('.iv-scrim, [role="dialog"]')) node.remove()
})

async function show(
  contact: ContactValues | null,
  fromSalesforce: ContactValues | null,
  hasAccount = true,
) {
  await act(async () => {
    root = createRoot(host)
    root.render(
      h(ContactForm, {
        groupId: 'g1',
        contact,
        fromSalesforce,
        hasAccount,
        origin: contact ? 'Corrigé par Paul Mercadier le 11/12/2026' : null,
        locale: 'fr',
      }),
    )
  })
}
const page = () => document.body.textContent ?? ''
const field = (name: string) => host.querySelector(`[name="${name}"]`) as HTMLInputElement
const button = (label: string) =>
  [...document.body.querySelectorAll('button')].find((b) => b.textContent?.trim() === label) as
    | HTMLButtonElement
    | undefined
async function type(name: string, value: string) {
  const input = field(name)
  await act(async () => {
    Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, 'value')?.set?.call(input, value)
    input.dispatchEvent(new Event('input', { bubbles: true }))
  })
}
async function click(target: HTMLElement | undefined) {
  await act(async () => {
    target?.click()
  })
}

describe('ContactForm', () => {
  it('says an empty contact hides the card, and offers no « Reprendre »', async () => {
    await show(null, null)
    expect(page()).toContain('n’est pas montrée au client')
    expect(button('Reprendre les valeurs de Salesforce') === undefined).toBe(true)
  })

  it('posts the four fields and puts core’s refusals under each one', async () => {
    actions.saveContact.mockResolvedValue({
      fields: { email: 'email.invalid', phone: 'phone.invalid' },
      failed: false,
    })
    await show(CORRECTED, null)
    await type('email', 'g.aubertin-lesueur@exemple')
    await type('phone', '01 00 00')
    await click(host.querySelector('button[type="submit"]') as HTMLButtonElement)
    expect(actions.saveContact).toHaveBeenCalledWith('g1', {
      ...CORRECTED,
      email: 'g.aubertin-lesueur@exemple',
      phone: '01 00 00',
    })
    expect(field('email').getAttribute('aria-invalid')).toBe('true')
    expect(page()).toContain('Saisissez une adresse e-mail valide, par exemple nom@exemple.fr.')
    expect(page()).toContain('Saisissez un numéro de téléphone valide, par exemple 01 00 00 00 17.')
    // Typed again, a field loses its refusal; the other keeps its own.
    await type('email', 'g.aubertin-lesueur@exemple.fr')
    expect(field('email').getAttribute('aria-invalid') === 'true').toBe(false)
    expect(field('phone').getAttribute('aria-invalid')).toBe('true')
  })

  it('asks before taking back the account, with what changes', async () => {
    actions.resetContact.mockResolvedValue(undefined)
    await show(CORRECTED, ACCOUNT)
    await click(button('Reprendre les valeurs de Salesforce'))
    expect(page()).toContain('Reprendre les valeurs de Salesforce ?')
    expect(page()).toContain('Relations investisseurs, devient « Sales »')
    expect(page()).toContain('01 00 00 00 17, devient vide')
    expect(page()).toContain('Sans téléphone, la carte du client n’en montre pas.')
    // The name and the address are the same: not listed.
    expect(page().includes('Grégoire Aubertin-Lesueur, devient')).toBe(false)
    expect(actions.resetContact).not.toHaveBeenCalled()
    await click(button('Reprendre les valeurs'))
    expect(actions.resetContact).toHaveBeenCalledWith('g1')
  })

  it('says what the card shows once a position or a phone is emptied', async () => {
    await show(
      { ...CORRECTED, position: 'Directrice des relations investisseurs' },
      { ...CORRECTED, position: null },
    )
    await click(button('Reprendre les valeurs de Salesforce'))
    expect(page()).toContain('Directrice des relations investisseurs, devient vide')
    expect(page()).toContain(
      'Sans fonction, la carte du client montre « Relations investisseurs ».',
    )
    expect(page().includes('Sans téléphone')).toBe(false)
    await act(async () => root?.unmount())
    root = null
    for (const node of document.body.querySelectorAll('.iv-scrim, [role="dialog"]')) node.remove()
    await show(CORRECTED, { ...CORRECTED, position: null, phone: null })
    await click(button('Reprendre les valeurs de Salesforce'))
    expect(page()).toContain('Relations investisseurs, devient vide')
    expect(page()).toContain('01 00 00 00 17, devient vide')
    expect(page()).toContain(
      'Sans fonction, la carte du client montre « Relations investisseurs ». Sans téléphone, elle n’en montre pas.',
    )
  })

  it('gives the account’s value under a corrected field, and says Salesforce has no position', async () => {
    await show(
      { ...CORRECTED, email: 'gregoire@exemple.fr' },
      { ...CORRECTED, position: null, phone: null },
    )
    const help = (name: string) => field(name).closest('.iv-field')?.textContent ?? ''
    expect(help('position')).toContain('Saisie ici : Salesforce ne la donne pas.')
    expect(help('email')).toContain('Corrigé ici. Dans Salesforce : g.aubertin-lesueur@exemple.fr.')
    expect(help('phone')).toContain('Corrigé ici. Dans Salesforce : aucun numéro.')
    // The same value as the account: nothing under the name.
    expect(help('name').includes('Corrigé ici')).toBe(false)
    await act(async () => root?.unmount())
    root = null
    // No account: no « Saisie ici », nothing to compare.
    await show(CORRECTED, null, false)
    expect(page().includes('Saisie ici')).toBe(false)
    expect(page().includes('Corrigé ici')).toBe(false)
  })

  it('puts « Enregistrer » first, and holds the fields and the other button while it saves', async () => {
    let answer: (value: undefined) => void = () => {}
    actions.saveContact.mockReturnValue(new Promise((resolve) => (answer = resolve)))
    await show(CORRECTED, { ...CORRECTED, phone: null })
    const foot = [...host.querySelectorAll('.iv-box__foot button')].map((b) => b.textContent)
    expect(foot).toEqual(['Enregistrer', 'Reprendre les valeurs de Salesforce'])
    const submit = host.querySelector('button[type="submit"]') as HTMLButtonElement
    await click(submit)
    expect(submit.getAttribute('aria-busy')).toBe('true')
    expect(submit.textContent).toBe('Enregistrement…')
    expect(field('name').readOnly).toBe(true)
    expect(button('Reprendre les valeurs de Salesforce')?.disabled).toBe(true)
    await act(async () => answer(undefined))
  })
})
