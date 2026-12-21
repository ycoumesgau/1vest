import { describe, expect, it } from 'vitest'
import {
  type Assemblies,
  type AssemblyItem,
  assembliesView,
  assemblyFilter,
  type ConsultationItem,
  consultationRow,
  parisClock,
  percentOf,
  singularIn,
} from './assemblies'

const VDL = { id: 'f-vdl', name: '1vest Direct Lending VIII' }
const GROWTH = { id: 'f-growth', name: '1vest Scale-up Fund IV' }
const SC = { id: 'h-sc', name: 'SC Montclar Patrimoine' }
const CORBELIE = { id: 'h-co', name: 'Corbélie Participations SAS' }

const consultation = (over: Partial<ConsultationItem> = {}): ConsultationItem => ({
  id: 'c-1',
  fund: VDL,
  assemblyId: null,
  state: 'open',
  opensOn: '2026-12-10',
  closesAt: '2026-12-31T17:00:00.000Z',
  resolutions: 3,
  example: true,
  holders: [{ ...SC, canVote: true, voted: null }],
  result: null,
  ...over,
})
const assembly = (over: Partial<AssemblyItem> = {}): AssemblyItem => ({
  id: 'a-1',
  fund: VDL,
  holders: [SC],
  date: '2027-01-19',
  status: 'announced',
  type: 'annual',
  example: true,
  convocation: null,
  minutes: null,
  cancelled: null,
  ...over,
})
const data = (over: Partial<Assemblies> = {}): Assemblies => ({
  consultations: [],
  assemblies: [],
  funds: [VDL, GROWTH],
  entities: [
    { ...SC, ongoing: [] },
    { ...CORBELIE, ongoing: [] },
  ],
  toVote: 0,
  ...over,
})
const NONE = { fund: '', entity: '', state: '' } as const
const TODAY = '2026-12-14'

describe('a consultation’s row (D1 (suite) v57 3 a, 3 b, 7 b)', () => {
  it('is to vote while an entity the session signs for has not voted', () => {
    expect(consultationRow(consultation()).kind).toBe('to_vote')
  })
  it('voted, its result to come, is « À venir »; closed, « Tenues »', () => {
    const voted = consultation({ holders: [{ ...SC, canVote: true, voted: { at: 'x' } }] })
    expect(consultationRow(voted)).toMatchObject({ kind: 'voted', filter: 'coming' })
    expect(consultationRow(consultation({ state: 'closed' }))).toMatchObject({
      kind: 'closed',
      filter: 'held',
    })
  })
  it('for whom signs for no entity, open is « En cours », never to vote', () => {
    const reader = consultation({ holders: [{ ...SC, canVote: false, voted: null }] })
    expect(consultationRow(reader)).toMatchObject({ kind: 'ongoing', filter: 'coming' })
  })
  it('under an entity filter, only that entity’s vote counts', () => {
    const two = consultation({
      holders: [
        { ...SC, canVote: true, voted: { at: 'x' } },
        { ...CORBELIE, canVote: true, voted: null },
      ],
    })
    expect(consultationRow(two).kind).toBe('to_vote')
    expect(consultationRow(two, SC.id).kind).toBe('voted')
    expect(consultationRow(two, CORBELIE.id).kind).toBe('to_vote')
  })
})

describe('an assembly’s place (D1 (suite) v57 5)', () => {
  it('is « À venir » until its day, then « Tenues »; a cancelled one follows its date', () => {
    expect(assemblyFilter(assembly(), TODAY)).toBe('coming')
    expect(assemblyFilter(assembly({ date: TODAY }), TODAY)).toBe('coming')
    expect(assemblyFilter(assembly({ date: '2026-12-12' }), TODAY)).toBe('held')
    expect(assemblyFilter(assembly({ status: 'held', date: '2027-01-19' }), TODAY)).toBe('held')
    expect(assemblyFilter(assembly({ status: 'cancelled' }), TODAY)).toBe('coming')
    expect(assemblyFilter(assembly({ status: 'cancelled', date: '2026-11-01' }), TODAY)).toBe(
      'held',
    )
  })
})

describe('INV-29’s lists under the filters (D1 v269 `AssembleesVotes`)', () => {
  const all = data({
    consultations: [
      consultation({ id: 'closed-old', state: 'closed', closesAt: '2026-06-30T16:00:00.000Z' }),
      consultation({ id: 'closed-new', state: 'closed', closesAt: '2026-11-30T17:00:00.000Z' }),
      consultation({
        id: 'voted',
        holders: [{ ...SC, canVote: true, voted: { at: 'x' } }],
        closesAt: '2026-12-20T17:00:00.000Z',
      }),
      consultation({ id: 'later', closesAt: '2027-01-10T17:00:00.000Z' }),
      consultation({ id: 'sooner', closesAt: '2026-12-31T17:00:00.000Z' }),
    ],
    assemblies: [
      assembly({ id: 'held', date: '2026-06-18', status: 'held' }),
      assembly({ id: 'next', date: '2027-01-19' }),
      assembly({ id: 'growth', fund: GROWTH, holders: [CORBELIE], date: '2026-12-12' }),
    ],
  })

  it('orders the consultations to vote first, nearest close first, then voted, then closed latest first', () => {
    const view = assembliesView(all, NONE, TODAY)
    expect(view.consultations.map((c) => c.id)).toEqual([
      'sooner',
      'later',
      'voted',
      'closed-new',
      'closed-old',
    ])
    expect(view.assemblies.map((a) => a.id)).toEqual(['next', 'growth', 'held'])
    expect(view.scope).toBe(8)
  })

  it('counts each state for the « État » list, after the fund, before the state', () => {
    const view = assembliesView(all, { ...NONE, state: 'to_vote' }, TODAY)
    expect(view.counts).toEqual({
      to_vote: { consultations: 2, assemblies: 0 },
      coming: { consultations: 1, assemblies: 1 },
      held: { consultations: 2, assemblies: 2 },
    })
    expect(view.consultations.map((c) => c.id)).toEqual(['sooner', 'later'])
    expect(view.assemblies).toEqual([])
  })

  it('an entity narrows the scope (2 a); a fund narrows the lists, not the scope (2 b)', () => {
    const corbelie = assembliesView(all, { ...NONE, entity: CORBELIE.id }, TODAY)
    expect(corbelie.scope).toBe(1)
    expect(corbelie.assemblies.map((a) => a.id)).toEqual(['growth'])
    const growthOfSc = assembliesView(all, { ...NONE, entity: SC.id, fund: GROWTH.id }, TODAY)
    expect(growthOfSc.scope).toBe(7)
    expect(growthOfSc.consultations).toEqual([])
    expect(growthOfSc.assemblies).toEqual([])
  })
})

describe('the figures of a consultation', () => {
  it('a weight in parts per million is the kit’s percent', () => {
    expect(percentOf(2_500)).toBe(0.25)
    expect(percentOf(784_000)).toBe(78.4)
  })
  it('a close is read on Paris’s clock, summer or winter', () => {
    expect(parisClock('2026-12-31T17:00:00.000Z')).toMatchObject({
      day: '2026-12-31',
      time: '18:00',
      hour: 18,
      minute: 0,
    })
    expect(parisClock('2026-06-30T16:00:00.000Z')).toMatchObject({ day: '2026-06-30', hour: 18 })
    expect(parisClock('2026-12-31T23:30:00.000Z').day).toBe('2027-01-01')
  })
})

describe('singularIn', () => {
  it('reads 0 as a singular in French, a plural in English', () => {
    expect(singularIn('fr', 0)).toBe(true)
    expect(singularIn('fr', 1)).toBe(true)
    expect(singularIn('fr', 2)).toBe(false)
    expect(singularIn('en', 0)).toBe(false)
    expect(singularIn('en', 1)).toBe(true)
  })
})
