// @vitest-environment happy-dom
// PAR-21 « Demande de rachat terminée » (D2 v182 `PAR-21-rachat-fin`, #765, states 10 a to 10 e):
// the read-only panel of an ended request, opened by the address over the client's tab.
import type { RedemptionDetail } from '@1vest/portal/redemptions/server'
import { act, type ReactNode } from 'react'
import { createRoot, type Root } from 'react-dom/client'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'

const read = vi.hoisted(() => ({
  detail: null as unknown,
  terms: null as unknown,
  asked: [] as string[],
}))
vi.mock('@1vest/portal/redemptions/server', () => ({
  redemptionCalls: () => ({
    detail: async (id: string) => {
      read.asked.push(id)
      if (read.detail instanceof Error) throw read.detail
      return read.detail
    },
    terms: async () => {
      if (read.terms instanceof Error) throw read.terms
      return read.terms
    },
  }),
}))
const push = vi.hoisted(() => vi.fn())
const refresh = vi.hoisted(() => vi.fn())
vi.mock('next/navigation', () => ({ useRouter: () => ({ push, refresh }) }))
vi.mock('next/link', () => ({
  default: ({ href, children, ...rest }: { href: string; children: ReactNode }) => (
    <a href={href} {...rest}>
      {children}
    </a>
  ),
}))
const civility = vi.hoisted(() => ({ value: 'Mme' as string | null }))
const company = vi.hoisted(() => ({ value: false }))
vi.mock('../../lib/client', () => ({
  clientRecord: async (id: string) => ({
    holder: {
      id,
      type: company.value ? 'legal_entity' : 'person',
      person: company.value
        ? null
        : { civility: civility.value, firstNames: 'Camille', lastName: 'Vasseur' },
      organisation: company.value ? { name: 'Rouvière Participations SAS' } : null,
    },
  }),
}))
vi.mock('../../lib/session', () => ({ session: async () => ({ locale: 'fr' }) }))

const { EndedRequestPanel } = await import('./panel')

let root: Root | null = null
afterEach(() => {
  act(() => root?.unmount())
  root = null
  document.body.innerHTML = ''
})
beforeEach(() => {
  read.asked = []
  read.terms = {
    open: true,
    nav: { date: '2026-12-31', value: '160.12' },
    availableScaled: 281,
    capBp: 500,
  }
  civility.value = 'Mme'
  company.value = false
  read.detail = null
  push.mockReset()
  refresh.mockReset()
})

/** RACH-2026-00007 of Camille Vasseur, VCE 3 part A, as D2 v182 draws it (10 a). */
const request = (over: Partial<RedemptionDetail> = {}): RedemptionDetail =>
  ({
    id: 'r-7',
    reference: 'RACH-2026-00007',
    status: 'executed',
    kind: 'units',
    allUnits: false,
    unitsScaled: 50,
    amount: null,
    currency: 'EUR',
    requestedAt: '2026-11-26T10:02:00.000Z',
    confirmedAt: '2026-11-27T17:42:00.000Z',
    confirmedByName: 'Camille Vasseur',
    cancelledAt: null,
    cancelledByName: null,
    executedAt: '2026-12-31T16:00:00.000Z',
    servedScaled: 50,
    paidAmount: 800_600,
    holder: { id: 'h-camille', name: 'Camille Vasseur' },
    preparedBy: { userId: 'u-julien', name: 'Julien Abadie', firmId: 'o', firmName: 'Hélianthe' },
    fund: { id: 'f', name: '1vest Capital Europe 3', shortName: 'VCE 3' },
    shareClass: { id: 'c-a', code: 'A', isin: null, unitDecimals: 0 },
    position: { heldScaled: 281, value: null },
    nav: null,
    estimate: null,
    dates: { lastDay: '2026-12-21', centralisation: '2026-12-31', cutOffAt: '' },
    execution: {
      navDate: '2026-12-31',
      navValue: '160.12',
      paymentBy: '2027-01-31',
      paidAt: null,
      example: true,
    },
    outcome: null,
    capped: false,
    cancellable: false,
    editable: false,
    updatedAt: '2026-12-31T16:00:00.000Z',
    account: { iban: null, ibanEnd: '017' },
    codeTo: null,
    ...over,
  }) as RedemptionDetail

async function open(
  over: Partial<RedemptionDetail> = {},
  { id = 'r-7', holderIds = ['h-camille'] }: { id?: string; holderIds?: string[] } = {},
) {
  read.detail = read.detail instanceof Error ? read.detail : request(over)
  const node = await EndedRequestPanel({
    requestId: id,
    holderIds,
    close: '/clients/h-camille/portefeuille?vue=detaillee',
  })
  document.body.innerHTML = '<div class="iv-app"></div>'
  root = createRoot(document.body.lastElementChild as HTMLElement)
  act(() => root?.render(node))
  return node
}
const plain = (s: string | null | undefined) => (s ?? '').replace(/[  \s]+/g, ' ').trim()
const panel = () => document.querySelector('.iv-sidepanel')
const pairs = () =>
  [...(panel()?.querySelectorAll('dt') ?? [])].map((dt) => [
    plain(dt.textContent),
    plain(dt.nextElementSibling?.textContent),
  ])
const note = () => plain(panel()?.querySelector('.par-rf__note')?.textContent)
const again = () =>
  [...(panel()?.querySelectorAll('a') ?? [])].find((a) => a.textContent === 'Préparer un rachat')

describe('PAR-21 « Demande de rachat terminée » (D2 v182 `PAR-21-rachat-fin`)', () => {
  it('10 a: executed, its payment on its way, with the notice’s figures and no action', async () => {
    await open()
    expect(plain(panel()?.querySelector('.iv-sidepanel__title')?.textContent)).toBe(
      'Demande de rachat RACH-2026-00007',
    )
    expect(plain(panel()?.querySelector('.iv-sidepanel__sub')?.textContent)).toBe(
      'Camille Vasseur · VCE 3, part A',
    )
    // Not modal: the page under it does not change.
    expect(panel()?.getAttribute('aria-modal')).toBe('false')
    expect(panel()?.querySelector('.par-rf__badge .iv-badge')?.className).toBe(
      'iv-badge iv-badge--success',
    )
    expect(plain(panel()?.querySelector('.par-rf__badge')?.textContent)).toBe('Exécutée')
    expect(pairs()).toEqual([
      ['Référence', 'RACH-2026-00007'],
      ['Fonds et part', '1vest Capital Europe 3, part A'],
      ['Parts rachetées', '50 sur 50'],
      ['Valeur de la part', '160,12 € au 31/12/2026 Exemple de démonstration'],
      [
        'Montant à verser',
        '8 006,00 €Sur l’IBAN du dossier se terminant par 017, au plus tard le 31/01/2027',
      ],
      ['Parts restantes', '281'],
      ['Confirmée', 'Par Camille Vasseur, le 27/11/2026 à 18:42'],
      ['Centralisée', 'Le 31/12/2026 à 17 h'],
    ])
    // Without a notice filed (or not read by the firm), neither « Voir l'avis d'opéré » nor its
    // sentence.
    expect(note()).toBe('Exécutée sur la valeur de la part du 31/12/2026.')
    expect(panel()?.querySelectorAll('.par-rf a, .par-rf [data-doc-open]').length).toBe(0)
  })

  it('10 a to 10 c: « Voir l’avis d’opéré » opens the notice filed for her (#841)', async () => {
    const notice = { id: 'd-1', issuedAt: '2027-01-08T09:00:00.000Z' }
    const links = () =>
      // The notice opens in the viewer (D2 v213 PAR-visionneuse): a button that names its file.
      [...(panel()?.querySelectorAll('.par-rf a, .par-rf [data-doc-open]') ?? [])].map((a) => [
        plain(a.textContent),
        a.getAttribute('href') ?? a.getAttribute('data-doc-open'),
      ])
    await open({ notice })
    expect(note()).toBe(
      'Exécutée sur la valeur de la part du 31/12/2026. La cliente a reçu l’avis d’opéré dans son espace.',
    )
    expect(links()).toEqual([['Voir l’avis d’opéré', '/telecharger/d-1']])
    act(() => root?.unmount())
    // 10 b: paid, the button and no footnote.
    await open({
      notice,
      execution: {
        navDate: '2026-12-31',
        navValue: '160.12',
        paymentBy: '2027-01-31',
        paidAt: '2027-01-20T09:00:00.000Z',
        example: false,
      },
    })
    expect([note(), links()]).toEqual(['', [['Voir l’avis d’opéré', '/telecharger/d-1']]])
    act(() => root?.unmount())
    // 10 c: the notice, then « Préparer un rachat ».
    await open({
      notice,
      status: 'partly_executed',
      servedScaled: 30,
      paidAmount: 480_360,
      position: { heldScaled: 301, value: null },
      outcome: { reason: 'cap', capRatioBp: 6_000, capReason: null },
    })
    expect(links()).toEqual([
      ['Voir l’avis d’opéré', '/telecharger/d-1'],
      ['Préparer un rachat', '/clients/h-camille/rachat?part=c-a'],
    ])
    act(() => root?.unmount())
    // Not executed or cancelled: never a notice, whatever is read.
    await open({ notice, status: 'cancelled', cancelledAt: '2026-11-28T08:15:00.000Z' })
    expect(links().some(([label]) => label === 'Voir l’avis d’opéré')).toBe(false)
  })

  it('10 b: paid, « Montant versé » and its day; a published value carries no mark', async () => {
    await open({
      execution: {
        navDate: '2026-12-31',
        navValue: '160.12',
        paymentBy: '2027-01-31',
        paidAt: '2027-01-20T09:00:00.000Z',
        example: false,
      },
    })
    const said = Object.fromEntries(pairs())
    expect(said['Montant versé']).toBe(
      '8 006,00 €Le 20/01/2027, sur l’IBAN du dossier se terminant par 017',
    )
    expect(said['Montant à verser']).toBe(undefined)
    expect(said['Valeur de la part']).toBe('160,12 € au 31/12/2026')
    // Paid, no footnote (D2 v182 10 b).
    expect(note()).toBe('')
  })

  it('10 c: in part under the cap, the reason, the units not served, and a new request', async () => {
    await open({
      status: 'partly_executed',
      servedScaled: 30,
      paidAmount: 480_360,
      position: { heldScaled: 301, value: null },
      outcome: { reason: 'cap', capRatioBp: 6_000, capReason: null },
    })
    expect(plain(panel()?.querySelector('.par-rf__badge')?.textContent)).toBe('Exécutée en partie')
    expect(pairs().slice(2, 6)).toEqual([
      ['Parts rachetées', '30 sur 50'],
      ['Valeur de la part', '160,12 € au 31/12/2026 Exemple de démonstration'],
      [
        'Montant à verser',
        '4 803,60 €Sur l’IBAN du dossier se terminant par 017, au plus tard le 31/01/2027',
      ],
      ['Parts restantes', '301'],
    ])
    expect(note()).toBe(
      'Ce trimestre, les rachats ont été limités à 5 % de l’actif du fonds : chaque demande a été servie en proportion. Les 20 parts non servies ne sont pas reportées ; une nouvelle demande peut être préparée pour la prochaine centralisation.',
    )
    expect(again()?.getAttribute('href')).toBe('/clients/h-camille/rachat?part=c-a')
  })

  it('10 c: served less for the units she held, or by amount, says so', async () => {
    await open({
      status: 'partly_executed',
      servedScaled: 49,
      outcome: { reason: 'units_held', capRatioBp: null, capReason: null },
    })
    expect(note()).toBe(
      'La cliente détenait moins de parts que demandé à la date de la centralisation. La part non servie n’est pas reportée ; une nouvelle demande peut être préparée pour la prochaine centralisation.',
    )
    act(() => root?.unmount())
    await open({
      status: 'partly_executed',
      kind: 'amount',
      amount: 800_000,
      unitsScaled: null,
      servedScaled: 30,
      paidAmount: 480_360,
      position: { heldScaled: 301, value: null },
      outcome: { reason: 'cap', capRatioBp: 6_000, capReason: null },
    })
    expect(pairs().slice(2, 4)).toEqual([
      ['Montant demandé', '8 000,00 €'],
      ['Parts rachetées', '30'],
    ])
    expect(
      note().endsWith(
        'La partie non servie de la demande n’est pas reportée ; une nouvelle demande peut être préparée pour la prochaine centralisation.',
      ),
    ).toBe(true)
  })

  it('10 d: not executed, the reason in plain words, the units still hers', async () => {
    await open({
      status: 'not_executed',
      // The run is executed after the centralisation: its day is the one PAR-25's line gives.
      executedAt: '2027-01-15T10:00:00.000Z',
      servedScaled: 0,
      paidAmount: null,
      execution: null,
      position: { heldScaled: 331, value: null },
      outcome: { reason: 'cap', capRatioBp: 0, capReason: null },
    })
    expect(plain(panel()?.querySelector('.par-rf__badge .iv-badge')?.className)).toBe(
      'iv-badge iv-badge--error',
    )
    expect(pairs()).toEqual([
      ['Référence', 'RACH-2026-00007'],
      ['Fonds et part', '1vest Capital Europe 3, part A'],
      ['Parts rachetées', '0 sur 50'],
      [
        'Motif donné par 1vest',
        'Ce trimestre, les rachats ont été limités à 5 % de l’actif du fonds : aucune part de la demande n’a pu être servie.',
      ],
      ['Parts restantes', '331'],
      ['Confirmée', 'Par Camille Vasseur, le 27/11/2026 à 18:42'],
      ['Non exécutée', 'Le 15/01/2027'],
    ])
    // Under the cap, nothing to lift: the next centralisation.
    expect(note()).toBe(
      'Les 50 parts restent à la cliente. Une nouvelle demande peut être préparée pour la prochaine centralisation.',
    )
    expect(again()?.getAttribute('href')).toBe('/clients/h-camille/rachat?part=c-a')
  })

  it('10 d bis: not executed for want of units, no units left named, the reason to lift', async () => {
    await open({
      status: 'not_executed',
      servedScaled: 0,
      paidAmount: null,
      execution: null,
      position: { heldScaled: 0, value: null },
      outcome: { reason: 'units_held', capRatioBp: null, capReason: null },
    })
    expect(pairs()).toEqual([
      ['Référence', 'RACH-2026-00007'],
      ['Fonds et part', '1vest Capital Europe 3, part A'],
      ['Parts rachetées', '0 sur 50'],
      [
        'Motif donné par 1vest',
        'Aucune des parts demandées n’était disponible à la date de la centralisation.',
      ],
      ['Confirmée', 'Par Camille Vasseur, le 27/11/2026 à 18:42'],
      ['Non exécutée', 'Le 31/12/2026'],
    ])
    expect(note()).toBe('Une nouvelle demande peut être préparée une fois le motif levé.')
  })

  it('10 e: cancelled by her, who prepared and who cancelled it, no value nor amount', async () => {
    await open({
      reference: 'RACH-2026-00006',
      status: 'cancelled',
      unitsScaled: 20,
      requestedAt: '2026-11-20T10:00:00.000Z',
      confirmedAt: null,
      confirmedByName: null,
      cancelledAt: '2026-11-25T08:30:00.000Z',
      cancelledByName: 'Camille Vasseur',
      executedAt: null,
      servedScaled: null,
      paidAmount: null,
      execution: null,
    })
    expect(plain(panel()?.querySelector('.par-rf__badge')?.textContent)).toBe(
      'Annulée par la cliente',
    )
    expect(pairs()).toEqual([
      ['Référence', 'RACH-2026-00006'],
      ['Fonds et part', '1vest Capital Europe 3, part A'],
      ['Parts', '20'],
      ['Préparée', 'Par Julien Abadie, le 20/11/2026'],
      ['Annulée', 'Par Camille Vasseur, le 25/11/2026 à 09:30'],
    ])
    expect(note()).toBe(
      'Annulée avant la centralisation : ses 20 parts sont de nouveau disponibles.',
    )
    expect(again()).not.toBe(undefined)
  })

  it('offers no new request where the firm may not ask one today', async () => {
    read.terms = { open: false, nav: null, availableScaled: 0, capBp: null }
    await open({
      status: 'not_executed',
      servedScaled: 0,
      execution: null,
      outcome: { reason: 'cap', capRatioBp: 0, capReason: null },
    })
    expect(again()).toBe(undefined)
    // Without the class's cap, the reason does not name a rate.
    expect(Object.fromEntries(pairs())['Motif donné par 1vest']).toBe(
      'Ce trimestre, les rachats ont été limités : aucune part de la demande n’a pu être servie.',
    )
    act(() => root?.unmount())
    read.terms = new Error('core')
    await open({ status: 'cancelled', cancelledAt: '2026-11-25T08:30:00.000Z', execution: null })
    expect(panel()).not.toBe(null)
    expect(again()).toBe(undefined)
    act(() => root?.unmount())
    // Open, but every unit of the class already in a request: nothing to ask.
    read.terms = {
      open: true,
      nav: { date: '2026-12-31', value: '160.12' },
      availableScaled: 0,
      capBp: 500,
    }
    await open({ status: 'cancelled', cancelledAt: '2026-11-25T08:30:00.000Z', execution: null })
    expect(again()).toBe(undefined)
  })

  it('reads « le client » for a man', async () => {
    civility.value = 'M.'
    await open({ status: 'not_executed', servedScaled: 0, execution: null, outcome: null })
    expect(note()).toBe(
      'Les 50 parts restent au client. Une nouvelle demande peut être préparée une fois le motif levé.',
    )
    // No reason read: no row rather than a guess.
    expect(Object.fromEntries(pairs())['Motif donné par 1vest']).toBe(undefined)
    act(() => root?.unmount())
    await open({
      status: 'not_executed',
      kind: 'amount',
      amount: 800_000,
      unitsScaled: null,
      servedScaled: 0,
      execution: null,
      outcome: { reason: 'cap', capRatioBp: 0, capReason: null },
    })
    expect(note()).toBe(
      'Rien n’a été racheté : ses parts restent au client. Une nouvelle demande peut être préparée pour la prochaine centralisation.',
    )
  })

  it('cancelled by amount: the amount asked, the units free again', async () => {
    await open({
      status: 'cancelled',
      kind: 'amount',
      amount: 800_000,
      unitsScaled: null,
      confirmedAt: null,
      cancelledAt: '2026-11-25T08:30:00.000Z',
      cancelledByName: 'Camille Vasseur',
      execution: null,
    })
    expect(pairs()[2]).toEqual(['Montant demandé', '8 000,00 €'])
    expect(note()).toBe('Annulée avant la centralisation : ses parts sont de nouveau disponibles.')
  })

  it('a person stands for herself; a company’s representative is never guessed', async () => {
    await open({ confirmedByName: null })
    expect(Object.fromEntries(pairs()).Confirmée).toBe('Par Camille Vasseur, le 27/11/2026 à 18:42')
    act(() => root?.unmount())
    company.value = true
    await open({
      holder: { id: 'h-camille', name: 'Rouvière Participations SAS' },
      confirmedByName: null,
    })
    expect(Object.fromEntries(pairs()).Confirmée).toBe('Le 27/11/2026 à 18:42')
  })

  it('says its read failed, with « Réessayer », when core is out of reach', async () => {
    read.detail = new Error('core answered 503')
    await open()
    expect(plain(panel()?.querySelector('.iv-sidepanel__title')?.textContent)).toBe(
      'Demande de rachat',
    )
    const retry = [...(panel()?.querySelectorAll('button') ?? [])].find(
      (b) => b.textContent === 'Réessayer',
    )
    act(() => retry?.click())
    expect(refresh).toHaveBeenCalledTimes(1)
    expect(pairs()).toEqual([])
  })

  it('names who confirmed it: a company’s legal representative, not the company', async () => {
    await open({
      holder: { id: 'h-camille', name: 'Rouvière Participations SAS' },
      confirmedByName: 'Étienne Rouvière',
    })
    expect(Object.fromEntries(pairs()).Confirmée).toBe(
      'Par Étienne Rouvière, le 27/11/2026 à 18:42',
    )
  })

  it('closes back to the page as it was, keeping its place', async () => {
    await open()
    const close = panel()?.querySelector<HTMLButtonElement>('button[aria-label="Fermer"]')
    act(() => close?.click())
    expect(push.mock.calls).toEqual([
      ['/clients/h-camille/portefeuille?vue=detaillee', { scroll: false }],
    ])
  })

  it('draws nothing for a request in progress, another client’s, or one core refuses', async () => {
    for (const status of ['draft', 'awaiting_confirmation', 'requested', 'centralised'] as const) {
      expect(await open({ status })).toBe(null)
    }
    expect(await open({}, { holderIds: ['h-other'] })).toBe(null)
    // A household: one of its members.
    expect(await open({}, { holderIds: ['h-other', 'h-camille'] })).not.toBe(null)
    // Refused or unknown (`core`'s 4xx gives no request).
    read.detail = null
    expect(
      await EndedRequestPanel({ requestId: 'r-7', holderIds: ['h-camille'], close: '/' }),
    ).toBe(null)
    read.asked = []
    expect(
      await EndedRequestPanel({ requestId: undefined, holderIds: ['h-camille'], close: '/' }),
    ).toBe(null)
    expect(read.asked).toEqual([])
  })
})
