// @vitest-environment happy-dom
// PAR-53 « Déposer ma facture » (D2 v147, PAR-53 · États 2 and 3): the firm's invoice dropped,
// its number and amount read and proposed, an amount that is not the statement's refused beside
// its field, then deposited.
import { act } from 'react'
import { createRoot, type Root } from 'react-dom/client'
import { afterEach, describe, expect, it, vi } from 'vitest'

const actions = vi.hoisted(() => ({
  prepareFirmDocument: vi.fn(),
  readInvoice: vi.fn(),
  depositInvoice: vi.fn(),
}))
vi.mock('../app/(espace)/cabinet/billing-actions', () => actions)
const send = vi.hoisted(() => vi.fn())
vi.mock('./send-to-core', () => ({ sendToCore: send }))

const { DepositInvoice } = await import('./deposit-invoice')

declare global {
  var IS_REACT_ACT_ENVIRONMENT: boolean
}
globalThis.IS_REACT_ACT_ENVIRONMENT = true

let root: Root | undefined
afterEach(() => {
  act(() => root?.unmount())
  root = undefined
  document.body.innerHTML = ''
  vi.clearAllMocks()
})
const text = (e: Element | null | undefined) =>
  (e?.textContent ?? '').replace(/[  ]/g, ' ').replace(/\s+/g, ' ').trim()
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

async function open(locale: 'fr' | 'en' = 'fr') {
  const host = document.createElement('div')
  document.body.append(host)
  root = createRoot(host)
  act(() =>
    root?.render(
      <DepositInvoice statementId="s-q3" amountWithTax={326_314} vat={54_386} locale={locale} />,
    ),
  )
  await act(async () =>
    button(locale === 'en' ? 'Deposit my invoice' : 'Déposer ma facture').click(),
  )
}
async function drop() {
  const input = document.querySelector('.iv-drop input[type="file"]') as HTMLInputElement
  const file = new File([new Uint8Array(64)], 'facture-helianthe-2026-t3.pdf', {
    type: 'application/pdf',
  })
  Object.defineProperty(input, 'files', { value: [file], configurable: true })
  await act(async () => {
    input.dispatchEvent(new Event('change', { bubbles: true }))
  })
  await settle()
  await settle()
}

describe('« Déposer ma facture »', () => {
  it('proposes what was read, refuses another amount, then deposits', async () => {
    send.mockResolvedValue({ key: 'firms/f/k', mimeType: 'application/pdf', title: 'f.pdf' })
    actions.readInvoice.mockResolvedValue({
      ok: true,
      documentId: '11111111-1111-4111-8111-111111111111',
      number: 'HP-2026-118',
      amount: 326_300,
    })
    await open()
    const dialog = document.querySelector('[role="dialog"]')
    expect(text(dialog?.querySelector('p'))).toBe(
      'Elle remplace la facture établie par 1vest pour ce relevé. Son numéro et son montant en sont lus ; le montant doit être celui du relevé : 3 263,14 € toutes taxes comprises.',
    )
    await drop()
    expect(actions.readInvoice).toHaveBeenCalledWith('s-q3', {
      key: 'firms/f/k',
      mimeType: 'application/pdf',
      title: 'f.pdf',
    })
    expect(field('Numéro de facture').value).toBe('HP-2026-118')
    expect(field('Montant toutes taxes comprises').value.replace(/\u202f/g, ' ')).toBe('3 263,00')
    // State 3: the amount read is not the statement's.
    expect(text(document.body)).toContain(
      'Montant lu sur la facture. Le relevé est de 3 263,14 € toutes taxes comprises, dont 543,86 € de TVA.',
    )
    await act(async () => button('Déposer').click())
    expect(actions.depositInvoice).not.toHaveBeenCalled()
    type(field('Montant toutes taxes comprises'), '3 263,14')
    expect(text(document.body)).not.toContain('Le relevé est de')
    actions.depositInvoice.mockResolvedValue({ ok: true })
    await act(async () => button('Déposer').click())
    await settle()
    expect(actions.depositInvoice).toHaveBeenCalledWith('s-q3', {
      documentId: '11111111-1111-4111-8111-111111111111',
      number: 'HP-2026-118',
      amount: 326_314,
    })
    expect(text(document.querySelector('.iv-toasts'))).toBe("Facture déposée. 1vest l'examine.")
  })

  it('says why a file is refused, and keeps the dialog when the deposit fails', async () => {
    send.mockResolvedValue({ key: 'firms/f/k', mimeType: 'application/pdf', title: 'f.pdf' })
    actions.readInvoice.mockResolvedValueOnce({ ok: false, error: 'daily_cap' })
    await open()
    await drop()
    expect(text(document.querySelector('.iv-file'))).toContain(
      'Vous avez atteint le nombre de dépôts du jour. Réessayez demain.',
    )
    await act(async () => button('Remplacer').click())
    actions.readInvoice.mockResolvedValueOnce({
      ok: true,
      documentId: '11111111-1111-4111-8111-111111111111',
      number: null,
      amount: null,
    })
    await drop()
    expect(field('Numéro de facture').value).toBe('')
    expect(text(document.querySelector('.iv-file'))).toContain("Rien n'a pu être lu avec certitude")
    await act(async () => button('Déposer').click())
    expect(text(document.body)).toContain('Renseignez ce champ.')
    type(field('Numéro de facture'), 'HP-2026-118')
    type(field('Montant toutes taxes comprises'), '3263,14')
    actions.depositInvoice.mockResolvedValue({ ok: false, error: 'failed' })
    await act(async () => button('Déposer').click())
    await settle()
    expect(text(document.querySelector('[role="dialog"]'))).toContain(
      "Le dépôt n'a pas abouti. Rien n'a changé ; réessayez dans un instant.",
    )
  })

  it('says a number already used under its field (D2 v153, state 3)', async () => {
    send.mockResolvedValue({ key: 'firms/f/k', mimeType: 'application/pdf', title: 'f.pdf' })
    actions.readInvoice.mockResolvedValue({
      ok: true,
      documentId: '11111111-1111-4111-8111-111111111111',
      number: 'HP-2026-118',
      amount: 326_314,
    })
    await open()
    await drop()
    actions.depositInvoice.mockResolvedValue({ ok: false, error: 'number_used' })
    await act(async () => button('Déposer').click())
    await settle()
    const number = field('Numéro de facture')
    expect(text(number.closest('.iv-field'))).toContain(
      'Ce numéro a déjà été utilisé pour une facture de votre cabinet.',
    )
  })

  it('takes the amount it read in English, its comma grouping thousands', async () => {
    send.mockResolvedValue({ key: 'firms/f/k', mimeType: 'application/pdf', title: 'f.pdf' })
    actions.readInvoice.mockResolvedValue({
      ok: true,
      documentId: '11111111-1111-4111-8111-111111111111',
      number: 'HP-2026-118',
      amount: 326_314,
    })
    actions.depositInvoice.mockResolvedValue({ ok: true })
    await open('en')
    await drop()
    expect(field('Amount including VAT').value).toBe('3,263.14')
    await act(async () => button('Deposit').click())
    await settle()
    expect(actions.depositInvoice).toHaveBeenCalledWith('s-q3', {
      documentId: '11111111-1111-4111-8111-111111111111',
      number: 'HP-2026-118',
      amount: 326_314,
    })
  })
})
