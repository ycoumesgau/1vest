import { describe, expect, it } from 'vitest'
import type { InvestorFile } from './core'
import {
  actsAs,
  changedWithin,
  fileGate,
  matchesStatus,
  STATUSES,
  startCaption,
  statusOf,
} from './states'

const file = (status: string, pending = false) =>
  ({
    status,
    screening: pending ? [{ decision: 'pending' }] : [],
  }) as unknown as InvestorFile

describe('the file’s gate (issue #182)', () => {
  it('draws core’s reading as the gate boxes do', () => {
    expect([
      fileGate(null, null, 'to_do'),
      fileGate(null, null, 'in_progress'),
      fileGate(null, null, 'passed'),
      fileGate(null, null, 'refused'),
    ]).toEqual(['todo', 'progress', 'ok', 'refused'])
  })

  it('lets core’s reading win over the file the portal reads', () => {
    // The middle office reads no match: the approved file looks passed, while `core` knows one
    // is still open (BO-21 shows « En cours »).
    expect(fileGate(file('approved'), 'approved', 'in_progress')).toBe('progress')
    expect(fileGate(file('in_review'), 'in_review', 'passed')).toBe('ok')
  })

  it('reads the file itself when core gave nothing', () => {
    expect(fileGate(file('approved'))).toBe('ok')
    expect(fileGate(file('approved', true))).toBe('progress')
    expect(fileGate(null, 'rejected')).toBe('refused')
    expect(fileGate(null, 'draft')).toBe('todo')
  })
})

describe('an institutional order the client started (#910, D3 v208)', () => {
  const client = { by: 'client' as const, userId: 'u', name: 'Hugues Montclar', at: '2026-12-07' }
  it('reads « Lancée par le client » until its entity is chosen, and is a value of the filter', () => {
    expect([
      statusOf({ status: 'invited', startedBy: client }),
      statusOf({ status: 'invited', startedBy: { by: 'onevest' } }),
      statusOf({ status: 'vehicle_selected', startedBy: client }),
      statusOf({ status: 'under_review', startedBy: null }),
    ]).toEqual(['lp_started', 'invited', 'vehicle_selected', 'under_review'])
    expect(STATUSES.indexOf('lp_started')).toBe(STATUSES.indexOf('invited') + 1)
  })

  it('splits the filter: « Invitation envoyée » and « Lancée par le client » are two values', () => {
    const started = { status: 'invited', startedBy: client }
    const sent = { status: 'invited', startedBy: { by: 'onevest' as const } }
    const done = { status: 'units_issued', startedBy: null }
    const pick = (statut: string) =>
      [started, sent, done]
        .filter((s) => matchesStatus(s, statut))
        .map((s) => (s === started ? 'started' : s === sent ? 'sent' : 'done'))
    expect([pick('lp_started'), pick('invited'), pick('cours'), pick('tous')]).toEqual([
      ['started'],
      ['sent'],
      ['started', 'sent'],
      ['started', 'sent', 'done'],
    ])
    expect(new Set(STATUSES).size).toBe(STATUSES.length)
  })
  it('keeps a list of statuses, from BO-12’s « Refusée ou annulée »', () => {
    const of = (status: string) => ({ status, startedBy: null })
    expect(
      ['rejected', 'cancelled', 'units_issued'].map((x) =>
        matchesStatus(of(x), 'rejected,cancelled'),
      ),
    ).toEqual([true, true, false])
  })
  it('keeps the owners and the days BO-12’s links name', () => {
    expect(
      ['investor', 'initiator', 'adviser'].map((r) => actsAs(r, 'investor,initiator')),
    ).toEqual([true, true, false])
    expect(actsAs('adviser', '')).toBe(true)
    expect(
      ['2026-11-30', '2026-12-01', '2026-12-12', '2026-12-13'].map((d) =>
        changedWithin(d, '2026-12-01', '2026-12-12'),
      ),
    ).toEqual([false, true, true, false])
    expect(changedWithin('2020-01-01', '', '')).toBe(true)
  })
  it('captions who started it, or who sent the invitation, by a short name', () => {
    const at = '2026-12-07T10:00:00.000Z'
    expect([
      startCaption({ status: 'invited', startedBy: client }),
      startCaption({
        status: 'invited',
        startedBy: { by: 'onevest' },
        invitedBy: { name: 'Grégoire Aubry', at },
      }),
      startCaption({
        status: 'vehicle_selected',
        startedBy: { by: 'onevest' },
        invitedBy: { name: 'Grégoire Aubry', at },
      }),
      startCaption({ status: 'invited', startedBy: { by: 'onevest' }, invitedBy: null }),
    ]).toEqual([
      { name: 'Hugues Montclar', at: '2026-12-07' },
      { name: 'Grégoire A.', at },
      null,
      null,
    ])
  })
})
