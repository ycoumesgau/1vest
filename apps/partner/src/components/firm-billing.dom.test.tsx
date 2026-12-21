// @vitest-environment happy-dom
// PAR-60 « Facturation » (D2 v147): the masked account, its check, and the VAT regime saved as
// it is chosen, put back when the save fails.
import { act } from 'react'
import { createRoot, type Root } from 'react-dom/client'
import { afterEach, describe, expect, it, vi } from 'vitest'

const actions = vi.hoisted(() => ({ saveVatRegime: vi.fn() }))
vi.mock('../app/(espace)/cabinet/actions', () => actions)
const billingActions = vi.hoisted(() => ({
  prepareFirmDocument: vi.fn(),
  readRib: vi.fn(),
  sendBillingCode: vi.fn(),
  confirmAccount: vi.fn(),
}))
vi.mock('../app/(espace)/cabinet/billing-actions', () => billingActions)
const send = vi.hoisted(() => vi.fn())
vi.mock('./send-to-core', () => ({ sendToCore: send }))

const { Billing } = await import('./firm-billing')

declare global {
  var IS_REACT_ACT_ENVIRONMENT: boolean
}
globalThis.IS_REACT_ACT_ENVIRONMENT = true

let root: Root | undefined
afterEach(() => {
  act(() => root?.unmount())
  root = undefined
  document.body.innerHTML = ''
  actions.saveVatRegime.mockReset()
  vi.clearAllMocks()
})
const settle = () => act(async () => await new Promise((r) => setTimeout(r, 0)))
const button = (label: string) =>
  [...document.querySelectorAll('button')].find((b) => text(b) === label) as HTMLButtonElement
const field = (label: string) => {
  const l = [...document.querySelectorAll('label')].find((x) => text(x) === label)
  return document.getElementById(l?.getAttribute('for') ?? '') as HTMLInputElement
}
function type(input: HTMLInputElement, value: string) {
  const set = Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, 'value')?.set
  act(() => {
    set?.call(input, value)
    input.dispatchEvent(new Event('input', { bubbles: true }))
  })
}
const billing = {
  country: 'FR76',
  ibanEnd: '0042',
  verifiedOn: '2026-01-20',
  changedOn: null,
  vatRegime: 'standard' as const,
}
function show(b: typeof billing | Record<string, unknown> = billing) {
  const host = document.createElement('div')
  document.body.append(host)
  root = createRoot(host)
  act(() => root?.render(<Billing billing={b as typeof billing} locale="fr" />))
  return host
}
const text = (e: Element | null | undefined) =>
  (e?.textContent ?? '').replace(/[  ]/g, ' ').replace(/\s+/g, ' ').trim()
const radio = (host: HTMLElement, value: string) =>
  host.querySelector(`input[value="${value}"]`) as HTMLInputElement

describe('PAR-60 « Facturation »', () => {
  it('shows the account masked, its check, the regime, and a link to the remuneration', () => {
    const host = show()
    expect(text(host.querySelector('.iv-box__head'))).toBe('FacturationVoir la rémunération')
    expect(host.querySelector('a')?.getAttribute('href')).toBe('/cabinet/remuneration')
    expect([...host.querySelectorAll('.iv-kv dd')].map(text)).toEqual([
      'FR76 •••• •••• 0042',
      'Le 20/01/2026',
    ])
    expect(text(host.querySelector('fieldset'))).toBe(
      'Régime de TVAAssujetti, 20 %Franchise en base',
    )
    expect([radio(host, 'standard').checked, radio(host, 'franchise').checked]).toEqual([
      true,
      false,
    ])
  })

  it('says « À vérifier » for an account not yet checked, « Non renseigné » for none', () => {
    // No change on record (the seed's account): v147's badge in the row, no v152 state 1.
    const unchecked = show({ ...billing, verifiedOn: null })
    expect(text(unchecked.querySelectorAll('.iv-kv dd')[1])).toBe('À vérifier')
    expect(unchecked.querySelector('.iv-box__head .iv-badge')).toBeNull()
    act(() => root?.unmount())
    const none = show({
      ...billing,
      country: null,
      ibanEnd: null,
      verifiedOn: null,
      vatRegime: null,
    })
    expect([...none.querySelectorAll('.iv-kv dd')].map(text)).toEqual([
      'Non renseigné',
      'Non renseigné',
    ])
    expect(none.querySelectorAll('input:checked').length).toBe(0)
  })

  // D2 v152 `PAR-60-facturation-etats`.
  const change = {
    at: '2026-11-27T10:00:00Z',
    byMe: true,
    by: 'Nadia Ferrand',
    previous: { country: 'FR', ibanEnd: '0042' },
  }
  const reason =
    "Le relevé d'identité bancaire déposé ne porte pas le nom actuel du cabinet. Merci d'en déposer un récent."

  it('says a new account « À vérifier », who changed it, and the account it replaced (state 1)', () => {
    const host = show({
      ...billing,
      country: 'FR34',
      ibanEnd: '0077',
      verifiedOn: null,
      change,
      refused: null,
    })
    expect(text(host.querySelector('.iv-box__head'))).toBe(
      'FacturationÀ vérifierVoir la rémunération',
    )
    expect(host.querySelector('.iv-box__head .iv-badge--warning')).not.toBeNull()
    expect([...host.querySelectorAll('.iv-kv dt')].map(text)).toEqual([
      'Compte à créditer',
      'Vérifié par 1vest',
      'Ancien compte',
    ])
    expect([...host.querySelectorAll('.iv-kv dd')].map(text)).toEqual([
      'FR34 •••• •••• 0077Changé le 27/11/2026 par vous, confirmé par un code reçu par e-mail',
      'Pas encore',
      'FR•• •••• •••• 0042Plus utilisé : vous l’avez remplacé',
    ])
    // State 1 draws no « Changer de compte ».
    expect(button('Changer de compte')).toBeUndefined()
    expect(text(host.querySelector('.iv-note'))).toBe(
      '1vest vérifie le nouveau compte avant tout paiement. Les relevés émis attendent cette vérification ; rien n’est perdu.',
    )
    act(() => root?.unmount())
    const other = show({ ...billing, verifiedOn: null, change: { ...change, byMe: false } })
    expect(text(other.querySelector('.iv-kv dd'))).toContain(
      'Changé le 27/11/2026 par Nadia Ferrand, confirmé',
    )
  })

  it('says a verified account as before, with no badge nor former account', () => {
    const host = show({ ...billing, change, refused: null })
    expect(host.querySelector('.iv-box__head .iv-badge')).toBeNull()
    expect([...host.querySelectorAll('.iv-kv dd')].map(text)).toEqual([
      'FR76 •••• •••• 0042',
      'Le 20/01/2026',
    ])
  })

  it('says « Refusé », the reason as typed, and what the head can do (state 2)', async () => {
    const host = show({
      ...billing,
      country: 'FR34',
      ibanEnd: '0077',
      verifiedOn: null,
      change,
      refused: { at: '2026-12-01T10:20:00Z', reason },
    })
    expect(text(host.querySelector('.iv-box__head'))).toBe('FacturationRefuséVoir la rémunération')
    expect(host.querySelector('.iv-box__head .iv-badge--error')).not.toBeNull()
    expect(text(host.querySelector('.iv-banner--error'))).toContain(
      `1vest a refusé le nouveau compte le 01/12/2026. Motif : « ${reason} » Aucun paiement ne part avant qu’un compte soit vérifié.`,
    )
    expect([...host.querySelectorAll('.iv-kv dt')].map(text)).toEqual([
      'Compte refusé',
      'Ancien compte',
      'Paiements',
    ])
    expect([...host.querySelectorAll('.iv-kv dd')].map(text)).toEqual([
      'FR34 •••• •••• 0077Changé le 27/11/2026 par vous, refusé le 01/12/2026',
      'FR•• •••• •••• 0042Plus utilisé : vous l’avez remplacé. Il n’est pas repris de lui-même.',
      'En attente d’un compte vérifié',
    ])
    expect([...host.querySelectorAll('li')].map(text)).toEqual([
      'Déposer un autre RIB, qui répond au motif. Un code par e-mail le confirme, puis 1vest le vérifie.',
      'Revenir à l’ancien compte : déposez son RIB. Il est vérifié à nouveau, comme un nouveau compte.',
      'Une question sur le motif : votre interlocuteur 1vest.',
    ])
    expect(host.querySelector('.iv-note')).toBeNull()
    expect(button('Changer de compte')).toBeUndefined()
    const other = button('Déposer un autre RIB')
    expect(other.className).toContain('iv-button--primary')
    // State 3: the dialog opens on the refusal and its reason.
    await act(async () => other.click())
    const dialog = document.querySelector('[role="dialog"]')
    expect(text(dialog?.querySelector('.iv-note'))).toBe(
      `Compte précédent refusé le 01/12/2026 : « ${reason} »`,
    )
  })

  it('says a refusal with no reason without inventing one', () => {
    const host = show({
      ...billing,
      verifiedOn: null,
      change: null,
      refused: { at: '2026-12-01T10:20:00Z', reason: null },
    })
    expect(text(host.querySelector('.iv-banner--error'))).not.toContain('Motif')
    expect([...host.querySelectorAll('.iv-kv dt')].map(text)).toEqual([
      'Compte refusé',
      'Paiements',
    ])
  })

  it('saves the regime as it is chosen, and puts it back if the save fails', async () => {
    actions.saveVatRegime.mockResolvedValueOnce({ ok: true })
    const host = show()
    await act(async () => radio(host, 'franchise').click())
    await act(async () => await new Promise((r) => setTimeout(r, 0)))
    expect(actions.saveVatRegime).toHaveBeenCalledWith('franchise')
    expect(radio(host, 'franchise').checked).toBe(true)
    expect(text(document.querySelector('.iv-toasts'))).toContain('Modification enregistrée.')
    actions.saveVatRegime.mockResolvedValueOnce({ ok: false })
    await act(async () => radio(host, 'standard').click())
    await act(async () => await new Promise((r) => setTimeout(r, 0)))
    expect(radio(host, 'franchise').checked).toBe(true)
    expect(text(document.body)).toContain('La modification n’a pas pu être enregistrée. Réessayez.')
  })

  it('says how a change of account is confirmed (D2 v147, PAR-60)', () => {
    const host = show()
    expect(text(host.querySelector('.iv-note'))).toBe(
      'Un changement de compte est confirmé par un code envoyé par e-mail, puis vérifié par 1vest avant tout paiement.',
    )
  })

  it('« Changer de compte »: reads the RIB, sends the code, and saves once it is typed', async () => {
    send.mockResolvedValue({ key: 'firms/f/k', mimeType: 'application/pdf', title: 'rib.pdf' })
    billingActions.readRib.mockResolvedValue({
      ok: true,
      documentId: '22222222-2222-4222-8222-222222222222',
      iban: 'FR7630006000011234567890189',
      accountHolder: 'Hélianthe Patrimoine',
      to: 'n•••••@helianthe-patrimoine.example',
    })
    show()
    await act(async () => button('Changer de compte').click())
    const dialog = document.querySelector('[role="dialog"]')
    expect(text(dialog?.querySelector('h2'))).toBe('Nouveau compte à créditer')
    const input = document.querySelector('.iv-drop input[type="file"]') as HTMLInputElement
    const file = new File([new Uint8Array(64)], 'rib-helianthe-patrimoine.pdf', {
      type: 'application/pdf',
    })
    Object.defineProperty(input, 'files', { value: [file], configurable: true })
    await act(async () => {
      input.dispatchEvent(new Event('change', { bubbles: true }))
    })
    await settle()
    await settle()
    expect(field('IBAN du cabinet').value).toBe('FR76 3000 6000 0112 3456 7890 189')
    expect(text(document.querySelector('[role="dialog"]'))).toContain(
      "Lu sur le relevé d'identité bancaire Titulaire : Hélianthe Patrimoine.",
    )
    const code = field('Code reçu par e-mail à n•••••@helianthe-patrimoine.example')
    type(code, '123456')
    billingActions.confirmAccount.mockResolvedValueOnce({ ok: false, error: 'code' })
    await act(async () => button('Confirmer').click())
    await settle()
    expect(billingActions.confirmAccount).toHaveBeenCalledWith({
      documentId: '22222222-2222-4222-8222-222222222222',
      iban: 'FR7630006000011234567890189',
      code: '123456',
    })
    expect(text(document.querySelector('[role="dialog"]'))).toContain(
      "Ce code n'est pas le bon. Vérifiez-le dans l'e-mail reçu.",
    )
    billingActions.confirmAccount.mockResolvedValueOnce({ ok: true })
    await act(async () => button('Confirmer').click())
    await settle()
    expect(text(document.querySelector('.iv-toasts'))).toContain(
      'Compte enregistré. 1vest le vérifie avant tout paiement.',
    )
  })
})
