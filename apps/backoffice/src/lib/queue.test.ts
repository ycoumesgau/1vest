import { describe, expect, it } from 'vitest'
import { levelOf, queueActions, reassignees } from './queue'

describe('what a line of the queue offers (issue #182)', () => {
  it('takes, gives and opens by taking a team’s task nobody holds', () => {
    expect(queueActions({ role: 'middle_office', assigneeUserId: null })).toEqual({
      take: true,
      reassign: true,
      openTakes: true,
      forOther: false,
    })
  })

  it('never takes a second look for who decided first, and says for whom it is (#897)', () => {
    const look = { role: 'compliance', assigneeUserId: null, notFor: 'u-1' }
    expect(queueActions(look, 'u-1')).toEqual({
      take: false,
      reassign: true,
      openTakes: false,
      forOther: true,
    })
    expect(queueActions(look, 'u-2')).toMatchObject({ take: true, forOther: false })
  })

  it('never offers a second look to who decided first, nor a task to its holder (#897)', () => {
    const team = [{ id: 'u-1' }, { id: 'u-2' }, { id: 'u-3' }]
    expect(reassignees(team, { assigneeUserId: 'u-3', notFor: 'u-1' })).toEqual([{ id: 'u-2' }])
    expect(reassignees(team, { assigneeUserId: null })).toEqual(team)
  })

  it('gives on a task someone holds, and opens it as it is', () => {
    expect(queueActions({ role: 'middle_office', assigneeUserId: 'u-1' })).toEqual({
      take: false,
      reassign: true,
      openTakes: false,
      forOther: false,
    })
  })

  it('opens the session’s own task by taking it again, which starts a held review (#577)', () => {
    expect(queueActions({ role: 'compliance', assigneeUserId: 'u-1' }, 'u-1')).toEqual({
      take: false,
      reassign: true,
      openTakes: true,
      forOther: false,
    })
    expect(queueActions({ role: 'compliance', assigneeUserId: 'u-1' }, 'u-2').openTakes).toBe(false)
    expect(queueActions({ role: null, assigneeUserId: 'u-1' }, 'u-1').openTakes).toBe(false)
  })

  it('neither takes nor gives a task of no team', () => {
    expect(queueActions({ role: null, assigneeUserId: null })).toEqual({
      take: false,
      reassign: false,
      openTakes: false,
      forOther: false,
    })
  })
})

describe('the colour of a task’s age (BO-10, BO-94-file)', () => {
  const now = new Date('2026-11-12T09:40:00+01:00')
  it('is red once the due date is past', () => {
    expect(levelOf({ dueAt: '2026-11-11T17:00:00Z', alertAt: null }, now)).toBe('red')
  })
  it('turns amber from the alert BO-94 sets, before the due date', () => {
    const task = { dueAt: '2026-11-16T17:00:00Z', alertAt: '2026-11-12T08:00:00Z' }
    expect(levelOf(task, now)).toBe('amber')
    expect(levelOf(task, new Date('2026-11-11T09:40:00+01:00'))).toBe('ok')
  })
  it('with no alert from core, turns amber on the due date itself', () => {
    expect(levelOf({ dueAt: '2026-11-12T17:00:00Z' }, now)).toBe('amber')
    expect(levelOf({ dueAt: '2026-11-13T17:00:00Z' }, now)).toBe('ok')
  })
  it('stays plain with no due date', () => {
    expect(levelOf({ dueAt: null, alertAt: '2026-11-01T08:00:00Z' }, now)).toBe('ok')
  })
})
