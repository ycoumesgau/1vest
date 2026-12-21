import { describe, expect, it } from 'vitest'
import { amountLabel, type Entitlement, type EventDetail } from '../../../../lib/events'
import { formatsOf } from '../../../../lib/formats'
import { stepsOf } from './steps'

// BO-82 « Suivi » (D3 v145 `BO-82-distribution`, `-appel`, `-assemblee`, `-annulation`): the
// steps an event went through, the one that waits, and its end.
const fr = { ...formatsOf('fr'), me: null }
const sarah = { id: 'u-1', name: 'Sarah Bellanger' }

const detail = (over: Partial<EventDetail> = {}): EventDetail => ({
  id: 'e-1',
  fund: { id: 'f-1', name: '1vest Capital Europe 3', shortName: 'VCE 3' },
  shareClass: { id: 'c-1', code: 'A' },
  kind: 'distribution',
  status: 'confirmed',
  announcedOn: '2026-11-20',
  dueDate: '2026-12-15',
  amount: { basis: 'per_unit', perUnit: '50' },
  example: true,
  holders: 2,
  total: 10_000,
  currency: 'EUR',
  open: 2,
  late: 0,
  cancelReason: null,
  concerned: 2,
  payments: 2,
  settled: 0,
  createdBy: sarah,
  cancelledAt: null,
  notice: null,
  announcedAmount: null,
  confirmedAt: '2026-11-25T10:00:00.000Z',
  confirmedBy: sarah,
  closedAt: null,
  closedBy: null,
  cancelledBy: null,
  noticesFiled: 2,
  entitlements: [line('expected'), line('expected')],
  convoked: [],
  ...over,
})
function line(status: string, late = false): Entitlement {
  return {
    id: `l-${Math.random()}`,
    holder: { id: 'h-1', name: 'Camille Vasseur' },
    shareClass: null,
    origin: 'direct',
    unitsScaled: 100_000,
    commitmentId: null,
    commitmentAmount: null,
    amount: 5_000,
    currency: 'EUR',
    payment: {
      id: 'p-1',
      direction: 'outgoing',
      status,
      reference: 'R',
      late,
      method: 'transfer',
      settledAt: null,
    },
    noticeId: null,
    adviser: null,
    firm: null,
    group: null,
  }
}
const ids = (e: EventDetail, today = '2026-12-01') =>
  stepsOf(e, today, fr).map((s) => `${s.id}:${s.state}`)

describe('stepsOf', () => {
  it('follows a confirmed distribution to its payment, the open payments counted', () => {
    const steps = stepsOf(detail(), '2026-12-01', fr)
    expect(steps.map((s) => `${s.id}:${s.state}`)).toEqual([
      'announced:done',
      'confirmed:done',
      'toPay:current',
      'paid:todo',
    ])
    expect(steps[0]?.meta).toContain(fr.say('bo.ev.track.noAmount'))
    expect(steps[2]?.meta).toContain(fr.say('bo.ev.line.toSend', { n: 2 }))
  })
  it('does not say « sans montant » when the distribution was announced with one', () => {
    const steps = stepsOf(
      detail({ announcedAmount: { basis: 'per_unit', perUnit: '50' } }),
      '2026-12-01',
      fr,
    )
    expect(String(steps[0]?.meta).includes(fr.say('bo.ev.track.noAmount'))).toBe(false)
  })
  it("waits on a call's transfers, and says the late ones", () => {
    const call = detail({
      kind: 'capital_call',
      entitlements: [line('matched'), line('expected', true), line('expected')],
    })
    const steps = stepsOf(call, '2026-12-20', fr)
    expect(steps.map((s) => s.id)).toEqual(['announced', 'confirmed', 'awaited', 'paid'])
    expect(steps[2]?.meta).toBe(
      `${fr.say('bo.ev.line.settled.one', { of: 3 })}. ${fr.say('bo.ev.track.awaited.late', { late: 1, date: '15/12/2026' })}`,
    )
    // None matched yet: said as the list says it, never « 0 rapprochés ».
    const none = stepsOf(
      detail({ kind: 'capital_call', entitlements: [line('expected')] }),
      '2026-12-01',
      fr,
    )
    expect(none[2]?.meta).toBe(fr.say('bo.ev.line.settled.none', { of: 1 }))
  })
  it('names who did each step, the session too, and keeps the sentences apart', () => {
    const mine = { ...formatsOf('fr'), me: { user: { id: sarah.id } } } as unknown as typeof fr
    const steps = stepsOf(detail(), '2026-12-01', mine)
    expect(steps[0]?.meta).toBe(
      `${fr.say('bo.ev.track.on.by', { date: '20/11/2026', name: 'Sarah B.' })} ${fr.say('bo.ev.track.noAmount')}`,
    )
    // No one recorded: the date ends its sentence before the amount.
    const anon = stepsOf(detail({ confirmedBy: null, noticesFiled: 0 }), '2026-12-01', fr)
    expect(anon[1]?.meta).toBe(
      `${fr.say('bo.ev.track.on', { date: '25/11/2026' })}. ${fr.say('bo.ev.track.filed.none', { amount: amountLabel(detail(), fr) })}`,
    )
  })
  it('ends a paid event, a held assembly and a cancelled one', () => {
    expect(ids(detail({ status: 'paid', closedAt: '2026-12-15T09:00:00.000Z' }))).toEqual([
      'announced:done',
      'confirmed:done',
      'paid:done',
    ])
    expect(ids(detail({ kind: 'assembly', status: 'held', confirmedAt: null }))).toEqual([
      'announced:done',
      'held:done',
    ])
    expect(ids(detail({ status: 'cancelled', cancelledAt: '2026-11-26T09:00:00.000Z' }))).toEqual([
      'announced:done',
      'cancelled:done',
    ])
  })
  it('asks to hold an assembly from its day on, « Réunion à venir » before it', () => {
    const assembly = detail({ kind: 'assembly', status: 'announced', confirmedAt: null })
    const before = stepsOf(assembly, '2026-12-01', fr)
    const eve = stepsOf(assembly, '2026-12-14', fr)
    const onDay = stepsOf(assembly, '2026-12-15', fr)
    const after = stepsOf(assembly, '2026-12-16', fr)
    expect(before.map((s) => `${s.id}:${s.state}`)).toEqual([
      'announced:done',
      'upcoming:current',
      'held:todo',
    ])
    // D3 v156 A: before its day, « Réunion à venir, le 15/12/2026, dans 14 jours ».
    expect(before[1]?.label).toBe('Réunion à venir')
    expect(before[1]?.meta).toBe('Le 15/12/2026, dans 14 jours')
    expect(eve[1]?.meta).toBe('Le 15/12/2026, dans 1 jour')
    // From its day, « À marquer comme tenue »: `core` holds it from that day (the session's choice).
    for (const s of [onDay, after]) {
      expect(s[1]?.id).toBe('toHold')
      expect(s[1]?.label).toBe(fr.say('bo.ev.track.toHold.due'))
      expect(s[1]?.meta).toBe(fr.say('bo.ev.track.toHold.past', { date: '15/12/2026' }))
    }
    // « Sans montant » is a distribution's: an assembly has none to confirm.
    expect(String(before[0]?.meta).includes(fr.say('bo.ev.track.noAmount'))).toBe(false)
  })

  // D3 v153 `BO-82-appel-paye`, `-distribution-payee`, `-assemblee-tenue`, `-annulee`.
  it('a paid call: its payments received, then paid when the last one was matched', () => {
    const paid = detail({
      kind: 'capital_call',
      status: 'paid',
      closedAt: '2026-11-16T09:00:00.000Z',
      entitlements: [line('matched'), line('matched'), line('matched')],
    })
    const steps = stepsOf(paid, '2026-12-01', fr)
    expect(steps.map((s) => `${s.id}:${s.state}`)).toEqual([
      'announced:done',
      'confirmed:done',
      'received:done',
      'paid:done',
    ])
    expect(steps[2]?.meta).toBe(fr.say('bo.ev.track.received.meta', { n: 3, of: 3 }))
    expect(steps[3]?.meta).toBe(fr.say('bo.ev.track.paid.matched', { date: '16/11/2026' }))
  })
  it('a paid distribution: who paid it, its payments sent and written in each portfolio', () => {
    const paid = detail({
      status: 'paid',
      closedAt: '2026-12-04T09:00:00.000Z',
      closedBy: sarah,
      entitlements: [line('sent'), line('sent')],
    })
    expect(stepsOf(paid, '2026-12-05', fr)[2]?.meta).toBe(
      `${fr.say('bo.ev.track.on.by', { date: '04/12/2026', name: 'Sarah B.' })} ${fr.say('bo.ev.track.paid.sent', { n: 2 })}`,
    )
  })
  it('a held assembly: its day, then when and by whom it was marked', () => {
    const held = detail({
      kind: 'assembly',
      status: 'held',
      confirmedAt: null,
      dueDate: '2026-11-10',
      closedAt: '2026-11-12T09:00:00.000Z',
      closedBy: sarah,
    })
    expect(stepsOf(held, '2026-12-01', fr)[1]?.meta).toBe(
      `${fr.say('bo.ev.track.on', { date: '10/11/2026' })}. ${fr.say('bo.ev.track.held.marked.by', { date: '12/11/2026', name: 'Sarah B.' })}`,
    )
  })
  it('a cancelled date: who cancelled it, and how many holders were told', () => {
    const cancelled = detail({
      status: 'cancelled',
      cancelledAt: '2026-10-26T15:05:00.000Z',
      cancelledBy: sarah,
      concerned: 2,
    })
    expect(stepsOf(cancelled, '2026-12-01', fr)[1]?.meta).toBe(
      `${fr.say('bo.ev.track.on.by', { date: '26/10/2026', name: 'Sarah B.' })} ${fr.say('bo.ev.track.cancelled.told', { n: 2 })}`,
    )
  })
})
