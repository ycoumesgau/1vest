// @vitest-environment happy-dom
// PAR-22 step 5 (D2 v198 `PAR-22-societe-etats` 4, #1245): the six origins in the frame's order,
// the « Précisions » sent with the form, then the account; read only once the file left the
// adviser.
import { act } from 'react'
import { createRoot, type Root } from 'react-dom/client'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import type { CompanyAccount } from '../lib/company-core'

const actions = vi.hoisted(() => ({ saveCompanyAccount: vi.fn(), withdrawCompanyRib: vi.fn() }))
vi.mock('next/navigation', () => ({ useRouter: () => ({ push: vi.fn(), refresh: vi.fn() }) }))
vi.mock('../app/(parcours)/clients/[id]/societe/actions', () => actions)
vi.mock('./company-piece', () => ({
  CompanyPieceDrop: ({ itemId, title }: { itemId: string; title: string }) => (
    <p data-drop={itemId}>{title}</p>
  ),
}))

const { CompanyAccountStep } = await import('./company-account')

declare global {
  var IS_REACT_ACT_ENVIRONMENT: boolean
}
globalThis.IS_REACT_ACT_ENVIRONMENT = true

let root: Root | undefined
beforeEach(() => vi.clearAllMocks())
afterEach(() => {
  act(() => root?.unmount())
  root = undefined
  document.body.innerHTML = ''
})

const account: CompanyAccount = {
  documentId: null,
  mode: 'none',
  proposed: null,
  iban: null,
  accountHolder: null,
  accepted: { iban: false, accountHolder: false },
  outside: null,
  fictitious: true,
  otherHolder: null,
  complete: false,
}

function show({
  editable = true,
  origin = 'asset_sale',
  rib = null,
  read = account,
  unusable = false,
}: {
  editable?: boolean
  origin?: 'asset_sale' | null
  rib?: { name: string } | null
  read?: CompanyAccount
  unusable?: boolean
} = {}) {
  const host = document.createElement('div')
  host.className = 'iv-app'
  document.body.append(host)
  root = createRoot(host)
  act(() =>
    root?.render(
      <CompanyAccountStep
        clientId="11111111-1111-4111-8111-111111111111"
        companyId="22222222-2222-4222-8222-222222222222"
        fileId="f1"
        frame={{
          steps: [],
          railTitle: 'Société',
          title: 'Origine des fonds et compte',
          savedAt: null,
          backHref: '/clients/c1/societe/co1/fiscalite',
          update: null,
        }}
        company="Tramontane Participations"
        answers={{ origin, explanation: 'Cession de Lumen SAS, mars 2026.' }}
        rib={rib}
        ribItemId="item-rib"
        account={read}
        unusable={unusable}
        editable={editable}
        originEditable={editable}
        locale="fr"
      />,
    ),
  )
}

const origins = () =>
  [...document.querySelectorAll<HTMLInputElement>('input[name="origin"]')].map((i) => ({
    value: i.value,
    checked: i.checked,
    disabled: i.disabled,
  }))
const explanation = () =>
  document.querySelector<HTMLTextAreaElement>('textarea[name="explanation"]')

describe('PAR-22 step 5', () => {
  it('draws the six origins in order, the details, then the account', () => {
    show()
    const text = document.body.textContent ?? ''
    const at = (s: string) => text.indexOf(s)
    expect(at('D’où viennent les fonds ?') >= 0).toBe(true)
    expect(at('D’où viennent les fonds ?') < at('Précisions')).toBe(true)
    expect(at('Précisions') < at('Compte de la société qui paiera')).toBe(true)
    expect(origins().map((o) => o.value)).toEqual([
      'operating_cash',
      'asset_sale',
      'subsidiary_dividends',
      'shareholder_contribution',
      'borrowing',
      'other',
    ])
    expect(origins().find((o) => o.checked)?.value).toBe('asset_sale')
    expect(explanation()?.value).toBe('Cession de Lumen SAS, mars 2026.')
    expect(document.querySelector('[data-drop="item-rib"]') !== null).toBe(true)
  })

  it('sends the origin chosen with the form', () => {
    show({ origin: null })
    expect(origins().some((o) => o.checked)).toBe(false)
    const loan = document.querySelector<HTMLInputElement>('input[name="origin"][value="borrowing"]')
    act(() => loan?.click())
    const form = document.querySelector('form') as HTMLFormElement
    const sent = new FormData(form)
    expect(sent.get('origin')).toBe('borrowing')
    expect(sent.get('explanation')).toBe('Cession de Lumen SAS, mars 2026.')
  })

  it('reads only once the file left the adviser', () => {
    show({ editable: false })
    expect(origins().every((o) => o.disabled)).toBe(true)
    expect(explanation()?.readOnly).toBe(true)
  })

  it('holds « Continuer » on a RIB with no valid IBAN, says why, and never asks to type one (D2 v215 9)', () => {
    show({
      rib: { name: 'rib-rouviere.pdf' },
      read: { ...account, documentId: 'd1', mode: 'unread' as const },
    })
    const text = document.body.textContent ?? ''
    expect(text.includes('Illisible')).toBe(true)
    expect(text.includes('Aucun IBAN valide n’a été lu sur ce relevé.')).toBe(true)
    expect(
      text.includes('Déposez un relevé d’identité bancaire lisible de la société pour continuer.'),
    ).toBe(true)
    expect(document.querySelector('input[name="iban"]') === null).toBe(true)
    const next = document.querySelector('[aria-describedby="company-account-blocked"]')
    expect(next?.getAttribute('aria-disabled')).toBe('true')
  })

  it('says a RIB in another holder’s name, with the article elided before a vowel', () => {
    show({
      rib: { name: 'rib-etienne-rouviere.pdf' },
      read: {
        ...account,
        documentId: 'd1',
        mode: 'read' as const,
        proposed: {
          iban: 'FR7630001007941234567890185',
          bic: null,
          accountHolder: 'Étienne Rouvière',
        },
        otherHolder: 'Étienne Rouvière',
      },
    })
    const text = (document.body.textContent ?? '').replace(/\s/g, ' ')
    expect(text.includes('Autre titulaire')).toBe(true)
    expect(text.includes('Ce compte est au nom d’Étienne Rouvière, pas de la société.')).toBe(true)
  })
})
