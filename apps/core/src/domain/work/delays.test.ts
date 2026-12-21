import { describe, expect, it } from 'vitest'
import { alertAtOf, dueAtOf, invalidTaskDelays, TASK_DELAYS_DEFAULT } from './delays'

/** BO-94 « File de travail » (D3 v98, #253): each kind's delay and alert, in business days. */
describe('the delays of the work queue', () => {
  it('accept the defaults D3 draws', () => {
    expect(invalidTaskDelays(TASK_DELAYS_DEFAULT)).toBe(null)
    expect(TASK_DELAYS_DEFAULT.adviser_request).toEqual({ role: 'sales', delay: 2, alert: 1 })
  })

  it('refuse a value that is not one delay per kind, each with a team, a delay and an alert', () => {
    expect(invalidTaskDelays(null)).toEqual({ value: 'object_of_kinds' })
    expect(invalidTaskDelays([])).toEqual({ value: 'object_of_kinds' })
    expect(invalidTaskDelays({})).toEqual({ value: 'object_of_kinds' })
    expect(invalidTaskDelays({ 'Bad Kind': { role: 'sales', delay: 1, alert: 0 } })).toEqual({
      'Bad Kind': 'invalid_kind',
    })
    expect(invalidTaskDelays({ invite: 3 })).toEqual({ invite: 'invalid' })
    expect(invalidTaskDelays({ invite: { role: 'sales', delay: 1, alert: 0, x: 1 } })).toEqual({
      invite: 'invalid',
    })
    expect(invalidTaskDelays({ invite: { role: 'nobody', delay: 1, alert: 0 } })).toEqual({
      'invite.role': 'invalid',
    })
    expect(invalidTaskDelays({ invite: { role: 'sales', delay: 366, alert: 0 } })).toEqual({
      'invite.delay': 'days_0_to_365',
    })
    expect(invalidTaskDelays({ invite: { role: 'sales', delay: 1.5, alert: 0 } })).toEqual({
      'invite.delay': 'days_0_to_365',
    })
    expect(invalidTaskDelays({ invite: { role: 'sales', delay: 1, alert: 2 } })).toEqual({
      'invite.alert': 'alert_after_due',
    })
    expect(invalidTaskDelays({ invite: { role: 'sales', delay: 365, alert: 365 } })).toBe(null)
    // « Proposer un conseiller » is sales's alone: another queue could neither propose nor close.
    expect(
      invalidTaskDelays({ adviser_request: { role: 'compliance', delay: 2, alert: 1 } }),
    ).toEqual({ 'adviser_request.role': 'sales_only' })
  })

  it('fall due at the end of the Paris day, business days later, weekends skipped', () => {
    // Friday 27 November 2026, 10:00 in Paris: two business days on is Tuesday 1 December.
    const due = dueAtOf(new Date('2026-11-27T09:00:00Z'), 2)
    expect(due.toISOString()).toBe('2026-12-01T22:59:59.999Z')
    // On the day itself with no delay.
    expect(dueAtOf(new Date('2026-11-30T09:00:00Z'), 0).toISOString()).toBe(
      '2026-11-30T22:59:59.999Z',
    )
    // Late on a Paris evening is still that Paris day, not the UTC one.
    expect(dueAtOf(new Date('2026-11-30T23:30:00Z'), 0).toISOString()).toBe(
      '2026-12-01T22:59:59.999Z',
    )
  })

  it('alert from the start of the day business days before the due day, or at the due time', () => {
    const due = new Date('2026-12-01T22:59:59.999Z')
    // One business day before Tuesday is Monday 30 November, from midnight in Paris.
    expect(alertAtOf(due, 1).toISOString()).toBe('2026-11-29T23:00:00.000Z')
    // Two before is Friday 27 November, over the weekend.
    expect(alertAtOf(due, 2).toISOString()).toBe('2026-11-26T23:00:00.000Z')
    expect(alertAtOf(due, 0)).toBe(due)
  })
})
