import { describe, expect, it, vi } from 'vitest'

const callCore = vi.fn()
vi.mock('@1vest/portal/server', () => ({
  locale: async () => 'fr',
  caller: async () => ({ token: 't' }),
  callCore: (...args: unknown[]) => callCore(...args),
}))
const calendar = await import('./calendar')
const { texts } = await import('./text')

import type { CalendarItem } from './calendar'

const x = texts('fr')
const NB = '\u00a0'
const NNB = '\u202f'
const flat = (s: string | undefined) => (s ?? '').replaceAll(NB, ' ').replaceAll(NNB, ' ')

const item = (over: Partial<CalendarItem> = {}): CalendarItem => ({
  key: 'event:e-1:h-1',
  kind: 'distribution',
  date: '2026-12-04',
  status: 'to_receive',
  subjectId: 'e-1',
  holder: { id: 'h-1', name: 'Camille Vasseur' },
  fund: { id: 'f-1', name: 'Cap Innovation Patrimoine n°10', shortName: 'CIP 10' },
  amount: 155000,
  currency: 'EUR',
  perUnit: '50.000000',
  commitmentShareBp: null,
  units: null,
  tranche: null,
  first: false,
  example: true,
  reason: null,
  ...over,
})

describe('a line of INV-27 (D1 `Calendrier`, foundations 7.5)', () => {
  it('a distribution to receive: its amount, its word, its example mark, its detail', () => {
    const row = calendar.rowOf(item(), x, false)
    expect(row.kind).toBe('Distribution')
    expect(row.subject).toBe('Cap Innovation Patrimoine n°10')
    expect(row.status).toEqual({ tone: 'info', label: 'À recevoir' })
    expect(flat(row.amount)).toBe('1 550,00 €')
    expect(row.toConfirm).toBe(false)
    expect(row.demo).toBe(true)
    expect(row.before).toBeUndefined()
    expect(row.href).toBe('/portefeuille/calendrier/e-1')
  })

  it('an amount not fixed is « Montant à confirmer », never a figure', () => {
    const row = calendar.rowOf(item({ status: 'announced', amount: null }), x, false)
    expect(row.amount).toBeUndefined()
    expect(row.toConfirm).toBe(true)
    expect(row.status).toEqual({ tone: 'neutral', label: 'Annoncée' })
  })

  it('a cancelled line is muted with its reason, and no amount to confirm', () => {
    const row = calendar.rowOf(
      item({ status: 'cancelled', amount: null, reason: 'Distribution reportée.' }),
      x,
      false,
    )
    expect(row.off).toBe(true)
    expect(row.reason).toBe('Distribution reportée.')
    expect(row.toConfirm).toBe(false)
  })

  it('a call to pay: its tranche, « Par virement », the entity before the fund for a team', () => {
    const row = calendar.rowOf(
      item({
        kind: 'capital_call',
        status: 'to_pay',
        tranche: 4,
        holder: { id: 'h-2', name: 'SC Montclar' },
      }),
      x,
      true,
      calendar.PORTFOLIO_CALENDAR,
      '2026-12-01',
    )
    expect(row.kind).toBe('Appel de fonds, tranche 4')
    expect(row.status).toEqual({ tone: 'warning', label: 'À payer' })
    expect(row.detail).toBe('Par virement')
    expect(row.before).toBe('SC Montclar')
    expect(row.href).toBe('/portefeuille/calendrier/e-1?titulaire=h-2')
  })

  it('a call to pay past its day is « En retard », by its days; on its day it is not', () => {
    const call = item({ kind: 'capital_call', status: 'to_pay', date: '2026-12-18' })
    const row = (today: string) =>
      calendar.rowOf(call, x, true, calendar.COMMITMENTS_CALENDAR, today)
    expect(row('2026-12-25').status).toEqual({ tone: 'error', label: 'En retard' })
    expect(row('2026-12-18').status).toEqual({ tone: 'warning', label: 'À payer' })
    expect(calendar.lateBy('to_pay', '2026-12-18', '2026-12-25')).toBe(7)
    expect(calendar.lateBy('to_pay', '2026-12-18', '2026-12-18')).toBe(0)
    // Paid, or a sum she receives, is never late.
    expect(calendar.lateBy('paid', '2026-12-18', '2026-12-25')).toBe(0)
    expect(calendar.lateBy('to_receive', '2026-12-18', '2026-12-25')).toBe(0)
  })

  it('a redemption in units: « 50 parts », its amount to confirm, to her operations', () => {
    const row = calendar.rowOf(
      item({
        kind: 'redemption',
        status: 'redemption_requested',
        amount: null,
        units: { scaled: 50_000, decimals: 3 },
        example: false,
      }),
      x,
      false,
    )
    expect(row.kind).toBe('Rachat : centralisation')
    expect(flat(row.amount)).toBe('50 parts')
    expect(row.toConfirm).toBe(true)
    expect(row.href).toBe('/portefeuille/operations')
    expect(calendar.shortOf(item({ kind: 'redemption' }), x)).toBe('Rachat')
  })

  it('a file update: what it is about, « À faire », to her file, no amount', () => {
    const row = calendar.rowOf(
      item({ kind: 'file_update', status: 'to_do', fund: null, amount: null, reason: 'identity' }),
      x,
      false,
    )
    expect(row.subject).toBe('Pièce d’identité à renouveler')
    expect(row.status).toEqual({ tone: 'warning', label: 'À faire' })
    expect(row.amount).toBeUndefined()
    expect(row.toConfirm).toBe(false)
    expect(row.reason).toBeUndefined()
    // Straight to the piece's card, whose « Remplacer la pièce » opens the update.
    expect(row.href).toBe('/profil/dossier#c-identity')
    const review = calendar.rowOf(
      item({ kind: 'file_update', status: 'to_do', fund: null, amount: null, reason: 'review' }),
      x,
      false,
    )
    expect(review.href).toBe('/profil/dossier')
  })

  it('a meeting has no detail: its line leads to the meetings of the calendar', () => {
    const row = calendar.rowOf(item({ kind: 'assembly', status: 'held', amount: null }), x, false)
    expect(row.href).toBe('/portefeuille/calendrier?type=assembly')
    expect(row.toConfirm).toBe(false)
  })
})

describe('the address of the calendar (PRD 9.3: Engagements for an LP team)', () => {
  it("leads a team's line under Engagements, and keeps a query when sending to it", () => {
    const team = calendar.COMMITMENTS_CALENDAR
    expect(calendar.rowOf(item({ holder: { id: 'h-2', name: 'SC' } }), x, true, team).href).toBe(
      '/engagements/calendrier/e-1?titulaire=h-2',
    )
    // A meeting: « Assemblées et votes » (INV-29, D1 v269 `CalendrierInstit`).
    expect(calendar.rowOf(item({ kind: 'assembly', amount: null }), x, true, team).href).toBe(
      '/engagements/assemblees',
    )
    // An entity's file update: the group's view, not the member's own file (a 404 for her).
    const update = item({ kind: 'file_update', status: 'to_do', fund: null, amount: null })
    expect(calendar.rowOf({ ...update, reason: 'identity' }, x, true, team).href).toBe('/groupe')
    expect(calendar.queryOf({ fonds: 'f-1', vue: 'mois', none: undefined })).toBe(
      '?fonds=f-1&vue=mois',
    )
    expect(calendar.queryOf({})).toBe('')
  })
})

describe('the order and the groups of INV-27', () => {
  it('a line of today is still coming; the past ones come the most recent first', () => {
    const lines = ['2026-11-02', '2026-11-30', '2026-12-01', '2027-01-03'].map((date) =>
      item({ key: date, date }),
    )
    const { coming, past } = calendar.split(lines, '2026-12-01')
    expect(coming.map((i) => i.date)).toEqual(['2026-12-01', '2027-01-03'])
    expect(past.map((i) => i.date)).toEqual(['2026-11-30', '2026-11-02'])
    // A call still to pay after its day stays with what is to come.
    const late = calendar.split(
      [item({ key: 'late', date: '2026-11-24', kind: 'capital_call', status: 'to_pay' })],
      '2026-12-01',
    )
    expect([late.coming.length, late.past.length]).toEqual([1, 0])
  })

  it('groups by month in the order given, each titled with its month and year', () => {
    const lines = ['2026-12-04', '2026-12-15', '2027-02-14'].map((date) =>
      item({ key: date, date }),
    )
    const groups = calendar.byMonth(lines)
    expect(groups.map((g) => [g.month, g.items.length])).toEqual([
      ['2026-12', 2],
      ['2027-02', 1],
    ])
    expect(calendar.monthTitle('2026-12', x)).toBe('Décembre 2026')
    expect(calendar.monthTitle('2027-02', texts('en'))).toBe('February 2027')
  })
})

describe('the account credited (D1 `Echeance`)', () => {
  it('shows its country, check digits and last three only', () => {
    expect(calendar.maskedIban('FR76 0000 DEMO 0000 0000 0000 017')).toBe(
      'FR76 •••• •••• •••• •••• •••• 017',
    )
    expect(calendar.maskedIban('DE89370400440532013000')).toBe('DE89 •••• •••• •••• •••• 000')
  })
})

describe('reading the calendar from core', () => {
  it('walks the pages with the filters, and is null when core refuses', async () => {
    const pages = [
      { items: [item({ key: 'a' })], next: 'c1' },
      { items: [item({ key: 'b' })], next: null },
    ]
    callCore.mockReset()
    callCore.mockImplementation(async () => ({ status: 200, json: async () => pages.shift() }))
    const lines = await calendar.calendarItems({ fundId: 'f-1', kind: 'distribution' })
    expect(lines?.map((i) => i.key)).toEqual(['a', 'b'])
    const queries = callCore.mock.calls.map((call) => (call[1] as { query: unknown }).query)
    expect(queries).toEqual([
      { limit: '100', fundId: 'f-1', kind: 'distribution' },
      { limit: '100', fundId: 'f-1', kind: 'distribution', cursor: 'c1' },
    ])
    expect(callCore.mock.calls[0]?.[0]).toBe('investor/calendar')

    callCore.mockImplementation(async () => ({ status: 404, json: async () => ({}) }))
    expect(await calendar.calendarItems({ holderId: 'h-x' })).toBeNull()
  })

  it('drops a cancelled assembly, which only INV-29 keeps (D1 (suite) v57 5)', async () => {
    const pages = [
      {
        items: [
          item({ key: 'gone', kind: 'assembly', status: 'cancelled' }),
          item({ key: 'held', kind: 'assembly', status: 'held' }),
          item({ key: 'call', kind: 'capital_call', status: 'cancelled' }),
        ],
        next: null,
      },
    ]
    callCore.mockReset()
    callCore.mockImplementation(async () => ({ status: 200, json: async () => pages.shift() }))
    const lines = await calendar.calendarItems({ holderId: 'h-cancelled' })
    expect(lines?.map((i) => i.key)).toEqual(['held', 'call'])
  })
})

describe('a subscription’s direct debit (D1 (suite) v48 `CalendrierPrelevement`)', () => {
  const debit = (over: Partial<CalendarItem> = {}) =>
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

  it('« Prévu », neutral, its fund and class, the total to pay, the subscription’s payment', () => {
    const row = calendar.rowOf(debit(), x, false)
    expect(row.kind).toBe('Prélèvement')
    expect(row.status).toEqual({ tone: 'neutral', label: 'Prévu' })
    expect([row.subject, row.reason]).toEqual([
      '1vest Capital Europe 3',
      'votre souscription, part A',
    ])
    expect(flat(row.amount)).toBe('20 800,00 €')
    expect([row.toConfirm, row.demo, row.detail]).toEqual([false, false, undefined])
    expect(row.href).toBe('/souscriptions/s-1/reglement')
    expect(calendar.shortOf(debit(), x)).toBe('Prélèvement')
  })

  it('« Prélevé », « Suspendu » and « Non abouti », each with what it asks', () => {
    expect(calendar.rowOf(debit({ status: 'debit_collected' }), x, false).status).toEqual({
      tone: 'success',
      label: 'Prélevé',
    })
    const suspended = calendar.rowOf(debit({ status: 'debit_suspended' }), x, false)
    expect([suspended.status, suspended.reason]).toEqual([
      { tone: 'warning', label: 'Suspendu' },
      'en attente de votre nouveau mandat',
    ])
    const rejected = calendar.rowOf(debit({ status: 'debit_rejected' }), x, false)
    expect([rejected.status, rejected.reason]).toEqual([
      { tone: 'error', label: 'Non abouti' },
      'réglez par virement',
    ])
  })

  it('stays to come past its day while planned or suspended; collected or not completed, past', () => {
    const lines = ['debit_planned', 'debit_suspended', 'debit_collected', 'debit_rejected'].map(
      (status, n) =>
        debit({ key: `d-${n}`, date: '2026-12-16', status: status as CalendarItem['status'] }),
    )
    const { coming, past } = calendar.split(lines, '2026-12-18')
    expect(coming.map((i) => i.status)).toEqual(['debit_planned', 'debit_suspended'])
    expect(past.map((i) => i.status)).toEqual(['debit_rejected', 'debit_collected'])
  })
})
