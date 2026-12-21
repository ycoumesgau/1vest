import { describe, expect, it } from 'vitest'
import {
  addDays,
  dayOf,
  draw,
  dueError,
  type FirmSpotChecks,
  type HouseholdSurvey,
  ongoing,
  surveyMatches,
  typed,
} from './spot-check'

const survey = (state: HouseholdSurvey['state']): HouseholdSurvey => ({
  requestId: 'r',
  checkId: 'c',
  state,
  requestedOn: '2026-12-07',
  requestedBy: null,
  dueOn: '2026-12-21',
  relaunchedOn: null,
  thread: [],
  answer: null,
})

describe('the answer date (BO-51 panel, states 2 to 4)', () => {
  it('reads « JJ/MM/AAAA » and only a real day', () => {
    expect(dayOf(' 14/12/2026 ')).toBe('2026-12-14')
    expect(dayOf('31/11/2026')).toBeNull()
    expect(dayOf('14-12-2026')).toBeNull()
    expect(dayOf('2026-12-14')).toBeNull()
    expect(typed('2026-12-14')).toBe('14/12/2026')
    expect(addDays('2026-12-31', 1)).toBe('2027-01-01')
  })

  it('takes tomorrow up to the limit, as core does', () => {
    const today = '2026-11-30'
    expect(dueError('01/12/2026', today, 60)).toBeNull()
    expect(dueError('29/01/2027', today, 60)).toBeNull()
    expect(dueError('30/01/2027', today, 60)).toBe('beyond')
    expect(dueError('30/11/2026', today, 60)).toBe('past')
    expect(dueError('31/11/2026', today, 60)).toBe('format')
    expect(dueError('', today, 60)).toBe('format')
  })
})

describe('the draw', () => {
  const pool = ['a', 'b', 'c', 'd', 'e', 'f']
  it('takes the same households from the same seed, in the list’s order', () => {
    const one = draw(pool, 3, 42)
    expect(one).toEqual(draw(pool, 3, 42))
    expect(one).toHaveLength(3)
    expect(one).toEqual(pool.filter((id) => one.includes(id)))
  })

  it('takes the whole pool when it is smaller, and nothing from an empty one', () => {
    expect(draw(['a', 'b'], 3, 7)).toEqual(['a', 'b'])
    expect(draw([], 3, 7)).toEqual([])
  })
})

describe('the filter « Sondage »', () => {
  it('counts a late household under « En retard » only, and every asked one under « Demandés »', () => {
    expect(surveyMatches(survey('late'), 'retard')).toBe(true)
    expect(surveyMatches(survey('late'), 'attente')).toBe(false)
    expect(surveyMatches(survey('requested'), 'attente')).toBe(true)
    expect(surveyMatches(survey('unanswered'), 'demandes')).toBe(true)
    expect(surveyMatches(undefined, 'demandes')).toBe(false)
    expect(surveyMatches(undefined, 'jamais')).toBe(true)
    expect(surveyMatches(survey('report'), 'jamais')).toBe(false)
    expect(surveyMatches(survey('message'), '')).toBe(true)
  })
})

describe('« Un contrôle est en cours »', () => {
  it('names the open check that still waits, not a closed or answered one', () => {
    const check = (id: string, closedOn: string | null, waiting: number) => ({
      id,
      requestedOn: '2026-12-07',
      requestedBy: null,
      dueOn: '2026-12-21',
      closed: closedOn !== null,
      closedOn,
      closedBy: null,
      reopenedOn: null,
      relaunched: [],
      households: 2,
      waiting,
      late: 0,
      reports: 0,
      messages: 0,
      unanswered: 0,
      lastAnswerOn: null,
      closable: false,
    })
    const s = (checks: ReturnType<typeof check>[]): FirmSpotChecks => ({
      settings: { draw: 3, horizonDays: 60, defaultDays: 14 },
      checks,
      households: {},
      requested: [],
    })
    expect(ongoing(s([check('x', '2026-12-08', 1), check('y', null, 0)]))).toBeNull()
    expect(ongoing(s([check('x', null, 2)]))?.id).toBe('x')
    // A reopened check keeps its closing day but is open again (v202 `-suivi-etats-suite` 4).
    expect(ongoing(s([{ ...check('x', '2026-12-08', 1), closed: false }]))?.id).toBe('x')
  })
})
