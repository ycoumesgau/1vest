import { describe, expect, it } from 'vitest'
import { delayChanges, delayRows, mergeDelays, readDelays } from './delays'

const value = {
  adviser_request: { role: 'sales', delay: 2, alert: 1 },
  check_subscription: { role: 'middle_office', delay: 4, alert: 1 },
  second_look: { role: 'compliance', delay: 2, alert: 0 },
  zeta_kind: { role: 'sales', delay: 3, alert: 1 },
  broken: { role: 'sales', delay: -1, alert: 0 },
}

describe('BO-94 « File de travail » (D3 v98, BO-94-file)', () => {
  it('lists the kinds in the order of D3, then the others, and drops a malformed one', () => {
    expect(delayRows(value).map((r) => r.kind)).toEqual([
      'check_subscription',
      'second_look',
      'adviser_request',
      'zeta_kind',
    ])
    expect(delayRows(null)).toEqual([])
  })

  it('reads whole days, the alert no later than the due date', () => {
    const rows = delayRows(value)
    const form = (over: Record<string, string>) => (name: string) =>
      over[name] ??
      String(rows.find((r) => name.endsWith(r.kind))?.[name[0] === 'd' ? 'delay' : 'alert'])
    const read = readDelays(rows, form({ 'd-second_look': '3' }))
    expect('value' in read && read.value.second_look).toEqual({
      role: 'compliance',
      delay: 3,
      alert: 0,
    })
    expect(readDelays(rows, form({ 'a-adviser_request': '3' }))).toEqual({
      error: 'alert_after_due',
    })
    expect(readDelays(rows, form({ 'd-zeta_kind': '1,5' }))).toEqual({ error: 'delay' })
    expect(readDelays(rows, form({ 'a-zeta_kind': '' }))).toEqual({ error: 'alert' })
  })

  it('says each change, newest first: a new kind, a delay, an alert', () => {
    const before = { second_look: { role: 'compliance', delay: 2, alert: 1 } }
    const after = {
      second_look: { role: 'compliance', delay: 2, alert: 0 },
    }
    const added = { ...after, adviser_request: { role: 'sales', delay: 2, alert: 1 } }
    const changes = delayChanges([
      { before, after, by: { id: 'u', name: 'Camille R' }, at: '2026-11-02T10:00:00Z' },
      { before: after, after: added, by: null, at: '2026-11-10T10:00:00Z' },
    ])
    expect(changes.map((c) => [c.kind, c.change])).toEqual([
      ['adviser_request', 'new'],
      ['second_look', 'alert'],
    ])
    expect(changes[1]).toMatchObject({ before: 1, after: 0 })
  })

  it('names a changed delay with its value before and after', () => {
    const before = { check_subscription: { role: 'middle_office', delay: 4, alert: 1 } }
    const after = { check_subscription: { role: 'middle_office', delay: 5, alert: 1 } }
    const changes = delayChanges([{ before, after, by: null, at: '2026-11-12T10:00:00Z' }])
    expect(changes.map((c) => [c.kind, c.change])).toEqual([['check_subscription', 'delay']])
    expect(changes[0]).toMatchObject({ before: 4, after: 5 })
  })

  it('saves only the delay and the alert, keeping a kind or a field the page does not show', () => {
    const current = {
      review_file: { role: 'compliance', delay: 4, alert: 1, note: 'x' },
      broken: { role: 'sales', delay: -1, alert: 0 },
    }
    expect(
      mergeDelays(current, { review_file: { role: 'compliance', delay: 5, alert: 2 } }),
    ).toEqual({
      review_file: { role: 'compliance', delay: 5, alert: 2, note: 'x' },
      broken: { role: 'sales', delay: -1, alert: 0 },
    })
  })
})
