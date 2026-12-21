import { describe, expect, it, vi } from 'vitest'

const callCore = vi.fn()
vi.mock('@1vest/portal/server', () => ({
  caller: async () => ({ token: 't' }),
  callCore: (...args: unknown[]) => callCore(...args),
}))
const agenda = await import('./agenda')

import type { AgendaItem } from './agenda'
import type { CatalogueFund } from './core'

const flat = (s: string | undefined) => (s ?? '').replaceAll(' ', ' ').replaceAll(' ', ' ')

const item = (over: Partial<AgendaItem> = {}): AgendaItem => ({
  key: 'distribution:e-1:h-1',
  kind: 'distribution',
  date: '2026-12-04',
  status: 'to_receive',
  subjectId: 'e-1',
  holder: { id: 'h-1', name: 'Camille Vasseur', gender: 'female' },
  fund: { id: 'f-1', name: 'Cap Innovation Patrimoine N°10', shortName: 'CIP 10' },
  amount: 155_000,
  currency: 'EUR',
  perUnit: '50.000000',
  units: null,
  tranche: null,
  first: false,
  example: true,
  reason: null,
  adviser: { id: 'u-1', name: 'Julien Abadie' },
  restricted: false,
  ...over,
})

describe('the period of PAR-27 (D2: « du 27/11/2026 au 28/02/2027 »)', () => {
  it('runs from today to the end of the third month, 30 days, 12 months, or up to yesterday', () => {
    expect(agenda.rangeOf('3-mois', '2026-11-27')).toEqual({ from: '2026-11-27', to: '2027-02-28' })
    expect(agenda.rangeOf('30-jours', '2026-11-27')).toEqual({
      from: '2026-11-27',
      to: '2026-12-27',
    })
    expect(agenda.rangeOf('12-mois', '2026-11-27')).toEqual({
      from: '2026-11-27',
      to: '2027-11-30',
    })
    expect(agenda.rangeOf('passees', '2026-12-01')).toEqual({ from: null, to: '2026-11-30' })
    expect(agenda.periodOf('n-importe')).toBe('3-mois')
  })
})

describe('the totals of a week, a month, a period (D2 `PAR-27`, `PAR-27-etats` 2)', () => {
  it('counts what is received and paid; a date to confirm or cancelled stays out', () => {
    const totals = agenda.totalsOf([
      item(),
      item({ key: 'b', amount: 240_000 }),
      item({ key: 'c', kind: 'capital_call', status: 'to_pay', amount: 50_000 }),
      item({ key: 'd', status: 'announced', amount: null }),
      item({ key: 'e', kind: 'redemption', status: 'redemption_requested', amount: null }),
      item({ key: 'f', status: 'cancelled', amount: null }),
      item({ key: 'g', kind: 'file_update', status: 'to_do', amount: null, fund: null }),
      item({ key: 'h', kind: 'assembly', status: 'announced', amount: null }),
      item({ key: 'i', kind: 'redemption', status: 'redemption_not_executed', amount: 1_000_000 }),
      item({ key: 'j', kind: 'redemption', status: 'redemption_requested', amount: 100_000 }),
    ])
    expect(totals).toEqual({ receive: 495_000, pay: 50_000, tbc: 2 })
    expect(flat(agenda.totalsLine(totals, 'fr'))).toBe(
      '4 950,00 € à recevoir · 500,00 € à verser · 2 montants à confirmer, hors totaux',
    )
    expect(flat(agenda.totalsLine({ receive: 155_000, pay: 0, tbc: 0 }, 'fr', true))).toBe(
      '1 550,00 € reçus · 0,00 € versés',
    )
    expect(
      agenda.totalItems({ receive: 0, pay: 0, tbc: 0 }, 'fr', true).map((t) => t.label),
    ).toEqual(['Reçu', 'Versé'])
    expect(agenda.totalItems({ receive: 0, pay: 0, tbc: 0 }, 'fr').map((t) => t.label)).toEqual([
      'À recevoir',
      'À verser',
    ])
    expect(agenda.totalItems({ receive: 0, pay: 0, tbc: 1 }, 'fr').at(-1)).toEqual({
      label: 'Hors totaux',
      value: '1 montant à confirmer',
    })
  })

  it('groups by the Monday of the week, or by month, each with its totals', () => {
    const lines = ['2026-11-30', '2026-12-04', '2026-12-08', '2026-12-15', '2026-12-15'].map(
      (date, n) => item({ key: String(n), date }),
    )
    const weeks = agenda.groupsOf(lines, 'week', 'fr')
    expect(weeks.map((w) => [w.title, w.items.length])).toEqual([
      ['Semaine du 30 novembre 2026', 2],
      ['Semaine du 7 décembre 2026', 1],
      ['Semaine du 14 décembre 2026', 2],
    ])
    expect(weeks[0]?.totals.receive).toBe(310_000)
    expect(agenda.mondayOf('2026-12-06')).toBe('2026-11-30')
    expect(agenda.groupsOf(lines, 'month', 'fr').map((m) => m.title)).toEqual([
      'Novembre 2026',
      'Décembre 2026',
    ])
  })

  it('names the months of the period nothing falls in, after the last date', () => {
    const range = { from: '2026-11-27', to: '2027-02-28' }
    expect(agenda.emptyMonths([item({ date: '2026-12-22' })], range, 'fr')).toBe(
      'Janvier et février 2027',
    )
    expect(agenda.emptyMonths([], range, 'fr')).toBe(
      'Novembre 2026, décembre 2026, janvier 2027 et février 2027',
    )
    expect(agenda.emptyMonths([item({ date: '2027-02-02' })], range, 'fr')).toBeNull()
  })
})

describe('PAR-27 « Type d’échéance »', () => {
  it('offers every kind, « Centralisation d’un rachat » included (#439)', () => {
    expect(agenda.FILTER_KINDS.includes('redemption')).toBe(true)
    expect(agenda.FILTER_KINDS.length).toBe(agenda.KINDS.length)
  })
})

describe('« Prochaines échéances » of PAR-10 and PAR-25 (D2 `Main`, `PAR-10-etats` 4)', () => {
  it('the next 30 days, cancelled left out, three at most; the 7 days after today, today included', () => {
    const lines = [
      item({ key: 'a', date: '2026-11-30' }),
      item({ key: 'b', date: '2026-12-01', amount: 100_000 }),
      item({ key: 'c', date: '2026-12-02', status: 'cancelled', amount: null }),
      item({ key: 'd', date: '2026-12-07', kind: 'capital_call', status: 'to_pay', amount: 7_000 }),
      item({ key: 'e', date: '2026-12-08', amount: 50_000 }),
      item({ key: 'f', date: '2026-12-31' }),
      item({ key: 'g', date: '2027-01-01' }),
      item({ key: 'h', date: '2026-12-09', kind: 'capital_call', status: 'to_pay', amount: 9_000 }),
    ]
    const next = agenda.nextOf(lines, '2026-12-01')
    expect(next.rows.map((i) => i.key)).toEqual(['b', 'd', 'e'])
    expect(next.week).toEqual({ receive: 150_000, pay: 7_000, tbc: 0 })
    expect(next.range).toEqual({ from: '2026-12-01', to: '2026-12-31' })
    expect(agenda.nextOf(lines.slice(5, 7), '2026-12-01').rows.map((i) => i.key)).toEqual(['f'])
    expect(agenda.weekItems(next.week, 'fr').map((w) => [w.label, flat(w.value)])).toEqual([
      ['Dans les 7 jours, à recevoir', '1 500,00 €'],
      ['à verser', '70,00 €'],
    ])
  })
})

describe('a line of PAR-27 (foundations 7.5)', () => {
  it('a distribution: its amount and per unit, the client, « suivie par » on the whole firm', () => {
    const row = agenda.rowOf(item(), false, 'fr')
    expect(row.kind).toBe('Distribution')
    expect(row.before).toBe('Camille Vasseur')
    expect(flat(row.amount)).toBe('1 550,00 €')
    expect(flat(row.detail)).toBe('50,00 € par part')
    expect(row.status).toEqual({ tone: 'info', label: 'À recevoir' })
    expect(row.href).toBe('/clients/h-1/portefeuille')
    expect(agenda.rowOf(item(), true, 'fr').before).toBe(
      'Camille Vasseur, suivie par Julien Abadie',
    )
    const him = item({ holder: { id: 'h-2', name: 'Olivier Santerre', gender: 'male' } })
    expect(agenda.rowOf(him, true, 'fr').before).toBe('Olivier Santerre, suivi par Julien Abadie')
    // A company, or no civility: « suivi par », as French says « ce client ».
    const company = item({ holder: { id: 'h-3', name: 'Santerre Participations', gender: null } })
    expect(agenda.rowOf(company, true, 'fr').before).toBe(
      'Santerre Participations, suivi par Julien Abadie',
    )
    // On a client's own portfolio (PAR-25), no client.
    expect(agenda.rowOf(item(), false, 'fr', false).before).toBeUndefined()
  })

  it('a first distribution announced: « Montant à confirmer », never a figure', () => {
    const row = agenda.rowOf(item({ first: true, status: 'announced', amount: null }), false, 'fr')
    expect(row.kind).toBe('Première distribution')
    expect(row.amount).toBeUndefined()
    expect(row.toConfirm).toBe(true)
    expect(row.status.tone).toBe('neutral')
  })

  it('a redemption: « 50 parts », its amount to confirm; a file update: what it is about', () => {
    const row = agenda.rowOf(
      item({
        kind: 'redemption',
        status: 'redemption_requested',
        amount: null,
        units: { scaled: 50_000, decimals: 3 },
        example: false,
      }),
      false,
      'fr',
    )
    expect(row.kind).toBe('Rachat : centralisation')
    expect(flat(row.amount)).toBe('50 parts')
    expect(row.toConfirm).toBe(true)
    expect(row.status.label).toBe('Demande reçue')
    const file = agenda.rowOf(
      item({ kind: 'file_update', status: 'to_do', amount: null, fund: null, reason: 'review' }),
      false,
      'fr',
    )
    expect(file.subject).toBe('Revue annuelle du dossier')
    expect(file.href).toBe('/clients/h-1/dossier')
    expect(file.toConfirm).toBe(false)
  })

  it('a cancelled date: muted, its reason, no amount', () => {
    const row = agenda.rowOf(
      item({ status: 'cancelled', amount: null, reason: 'Reportée.' }),
      false,
      'fr',
    )
    expect([row.off, row.reason, row.amount, row.toConfirm]).toEqual([
      true,
      'Reportée.',
      undefined,
      false,
    ])
  })

  it('only a confirmed distribution still to receive leads to funds for its amount', () => {
    expect(agenda.reinvestable(item())).toBe(true)
    expect(agenda.reinvestable(item({ status: 'announced', amount: null }))).toBe(false)
    expect(agenda.reinvestable(item({ status: 'received' }))).toBe(false)
    expect(agenda.reinvestable(item({ kind: 'capital_call', status: 'to_pay' }))).toBe(false)
  })

  it('a client with a restricted file has the sentence, not the funds (D2 `PAR-27-etats` 5)', () => {
    expect(agenda.actionOf(item())).toBe('funds')
    expect(agenda.actionOf(item({ restricted: true }))).toBe('restricted')
    expect(
      agenda.actionOf(item({ restricted: true, status: 'announced', amount: null })),
    ).toBeNull()
  })
})

describe('« Fonds ouverts pour ce montant » (D2 `PAR-27-etats` 1 and 3), by rule', () => {
  const fund = (id: string, minimum: number, over: Partial<CatalogueFund> = {}) =>
    ({
      id,
      name: `Fonds ${id}`,
      status: 'open',
      openForSubscription: true,
      assetClass: 'private_equity',
      shareClasses: [
        {
          id: `${id}-A`,
          code: 'A',
          subscriberKinds: ['natural_person', 'legal_person'],
          retailJourneys: true,
          openToFirm: true,
          minimumAmount: minimum,
        },
      ],
      ...over,
    }) as unknown as CatalogueFund
  it('lists the funds open to the firm whose minimum the amount reaches, in order; names the others', () => {
    const { listed, over } = agenda.fundsFor(
      155_000,
      [
        fund('a', 1_000_000),
        fund('b', 1_000_000, { status: 'closed' }),
        fund('c', 100_000),
        fund('d', 155_000),
        fund('e', 0, { openForSubscription: false }),
      ],
      'fr',
    )
    expect(listed.map((f) => f.id)).toEqual(['c', 'd'])
    expect(flat(listed[0]?.line)).toBe(
      'Part A · capital-investissement · minimum 1 000 € · période de souscription ouverte',
    )
    expect(over.map(flat)).toEqual([
      'Non listé : Fonds a, part A, dont le minimum de 10 000 € dépasse ce montant.',
    ])
    const closed = fund('f', 0)
    ;(closed.shareClasses[0] as { openToFirm: boolean }).openToFirm = false
    expect(agenda.fundsFor(155_000, [closed], 'fr')).toEqual({ listed: [], over: [] })
  })

  it('says « d’Odyssée » and « de Fonds » (D2 `PAR-27-etats` 1)', () => {
    expect(agenda.ofName('Odyssée Patrimoine N°10', 'fr')).toBe('d’Odyssée Patrimoine N°10')
    expect(agenda.ofName('Fonds a', 'fr')).toBe('de Fonds a')
    expect(agenda.ofName('1vest Yield Credit', 'en')).toBe('1vest Yield Credit')
  })
})

describe('reading the agenda from core', () => {
  it('walks the pages with the filters, and is null when core refuses', async () => {
    const pages = [
      { items: [item({ key: 'a' })], next: 'c1' },
      { items: [item({ key: 'b' })], next: null },
    ]
    callCore.mockReset()
    callCore.mockImplementation(async () => ({ status: 200, json: async () => pages.shift() }))
    const lines = await agenda.agendaItems({
      scope: 'mine',
      fundId: '',
      from: '2026-12-01',
      to: null,
    })
    expect(lines?.map((i) => i.key)).toEqual(['a', 'b'])
    expect(callCore.mock.calls.map((c) => (c[1] as { query: unknown }).query)).toEqual([
      { scope: 'mine', from: '2026-12-01', limit: '100' },
      { scope: 'mine', from: '2026-12-01', limit: '100', cursor: 'c1' },
    ])
    expect(callCore.mock.calls[0]?.[0]).toBe('partner/calendar')
    callCore.mockImplementation(async () => ({ status: 404, json: async () => ({}) }))
    expect(await agenda.agendaItems({})).toBeNull()
  })
})

describe('a subscription’s direct debit (D2 v207 `PAR-27-prelevement`)', () => {
  const debit = (over: Partial<AgendaItem> = {}) =>
    item({
      key: 'debit:p-1:h-1',
      kind: 'debit',
      status: 'debit_planned',
      subjectId: 's-1',
      fund: { id: 'f-3', name: '1vest Capital Europe 3', shortName: 'VCE 3' },
      subscription: { shareClass: 'A', signedOn: '2026-12-14' },
      amount: 2_080_000,
      perUnit: null,
      example: false,
      ...over,
    })

  it('« Prévu », the client, the fund and the subscription’s day, no amount, its follow-up', () => {
    const row = agenda.rowOf(debit(), false, 'fr')
    expect(row.kind).toBe('Prélèvement')
    expect(row.status).toEqual({ tone: 'neutral', label: 'Prévu' })
    expect([row.before, row.subject, row.reason]).toEqual([
      'Camille Vasseur',
      '1vest Capital Europe 3',
      'souscription du 14/12/2026',
    ])
    expect([row.amount, row.toConfirm, row.demo]).toEqual([undefined, false, false])
    expect(row.href).toBe('/souscriptions/s-1')
    expect(agenda.rowOf(debit({ status: 'debit_collected' }), false, 'fr').status).toEqual({
      tone: 'success',
      label: 'Prélevé',
    })
  })

  it('never enters « À verser »', () => {
    expect(agenda.totalsOf([debit(), debit({ status: 'debit_collected' })])).toEqual({
      receive: 0,
      pay: 0,
      tbc: 0,
    })
  })

  it('is left out of PAR-10 and PAR-25 « Prochaines échéances »', () => {
    expect(agenda.nextOf([debit({ date: '2026-12-16' })], '2026-12-14').rows).toEqual([])
  })
})
