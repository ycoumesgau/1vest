import { describe, expect, it } from 'vitest'
import type { Fund, StartOptions } from './core'
import {
  askedClientReason,
  classOptions,
  clientOption,
  closedTo,
  partFrom,
  subscriptionBack,
} from './start'

/** #897, D2 v197 PAR-avant-clic 1 b and 4: what step 1 greys, removes and says. */
const cls = (id: string, code: string, extra: Record<string, unknown> = {}) => ({
  id,
  code,
  isin: `FR00${id}`,
  retailJourneys: true,
  openToFirm: true,
  subscriberKinds: ['natural_person', 'legal_person'],
  ...extra,
})
const funds = [
  {
    id: 'f-1',
    name: '1vest Capital Europe 3',
    openForSubscription: true,
    shareClasses: [
      cls('a', 'A'),
      cls('c', 'C', { subscriberKinds: ['insurer'] }),
      cls('e', 'E'),
      cls('p', 'P'),
      cls('x', 'X', { openToFirm: false }),
      cls('z', 'Z'),
    ],
  },
  { id: 'f-2', name: 'Fermé', openForSubscription: false, shareClasses: [cls('y', 'Y')] },
] as unknown as Fund[]
const options: StartOptions = {
  fileRestricted: false,
  restrictedAt: null,
  classes: [
    { shareClassId: 'a', refused: null },
    { shareClassId: 'c', refused: 'holder_kind' },
    { shareClassId: 'e', refused: 'not_eligible' },
    { shareClassId: 'p', refused: 'professional_only' },
    { shareClassId: 'x', refused: 'not_in_agreement' },
    { shareClassId: 'z', refused: 'channel_closed' },
    { shareClassId: 'y', refused: 'not_open' },
  ],
}

describe('classOptions (#897)', () => {
  it('greys a class this subscriber cannot take, with its reason, and offers the others', () => {
    const got = classOptions(funds, options, 'legal_entity', 'fr')
    expect(got.map((o) => [o.value, o.disabled ?? false, o.reason])).toEqual([
      ['a', false, 'FR00a'],
      ['c', true, 'Réservée aux compagnies d’assurance'],
      ['e', true, 'Ce souscripteur n’en remplit pas les conditions'],
      ['p', true, 'Réservée aux clients professionnels'],
    ])
    expect(got[0]?.label).toBe('1vest Capital Europe 3 · part A')
  })

  it('names the kind a class is not open to, by the subscriber', () => {
    const persons = {
      ...options,
      classes: [{ shareClassId: 'a', refused: 'holder_kind' }],
    }
    expect(classOptions(funds, persons, 'person', 'fr')[0]?.reason).toBe(
      'Pas ouverte aux personnes physiques',
    )
    expect(classOptions(funds, persons, 'legal_entity', 'fr')[0]?.reason).toBe(
      'Pas ouverte aux sociétés',
    )
  })

  it('offers no class core refuses to every client, nor one it did not answer for', () => {
    const got = classOptions(funds, options, 'person', 'fr').map((o) => o.value)
    for (const id of ['x', 'z', 'y']) expect(got.includes(id)).toBe(false)
    const partial = { ...options, classes: [{ shareClassId: 'a', refused: null }] }
    expect(classOptions(funds, partial, 'person', 'fr').map((o) => o.value)).toEqual(['a'])
  })

  it('keeps the firm’s classes, none greyed, without core’s answer', () => {
    expect(classOptions(funds, null, 'person', 'fr').map((o) => o.value)).toEqual([
      'a',
      'c',
      'e',
      'p',
      'z',
    ])
  })
})

describe('clientOption (#897)', () => {
  it('greys a restricted client with since when', () => {
    const o = clientOption(
      {
        id: 'h',
        name: 'Santerre Participations SAS',
        type: 'legal_entity',
        file: {
          id: 'f',
          status: 'restricted',
          nextReviewAt: null,
          dueOn: null,
          due: null,
          overdue: true,
          restrictedAt: '2026-11-25T10:15:00.000Z',
        },
      },
      'fr',
    )
    expect(o).toEqual({
      value: 'h',
      label: 'Santerre Participations SAS',
      disabled: true,
      reason: 'Opérations restreintes depuis le 25/11/2026',
    })
  })

  it('greys a client whose file 1vest refused, with the day of the decision (D2 v202 1 b)', () => {
    const refused = (rejectedOn?: string | null) =>
      clientOption(
        {
          id: 'h',
          name: 'Camille Vasseur',
          type: 'person',
          file: {
            id: 'f',
            status: 'rejected',
            nextReviewAt: null,
            dueOn: null,
            due: null,
            overdue: false,
            rejectedOn,
          },
        },
        'fr',
      )
    expect(refused('2026-12-03')).toEqual({
      value: 'h',
      label: 'Camille Vasseur',
      disabled: true,
      reason: 'Dossier refusé le 03/12/2026',
    })
    // The day unread: the list's label alone.
    expect(refused(null).reason).toBe('Dossier refusé')
  })

  it('offers any other client, with their kind', () => {
    const o = clientOption({ id: 'h', name: 'Camille Vasseur', type: 'person', file: null }, 'fr')
    expect(o).toEqual({ value: 'h', label: 'Camille Vasseur', reason: 'Personne physique' })
  })
})

describe('askedClientReason (#897, #1009, D2 v202 1 c)', () => {
  it('says why a client asked for by URL cannot subscribe, as core answers: refused, restricted, or open', () => {
    const base: Pick<
      StartOptions,
      'fileRestricted' | 'restrictedAt' | 'fileRejected' | 'fileRejectedOn'
    > = { fileRestricted: false, restrictedAt: null, fileRejected: false, fileRejectedOn: null }
    const ask = (o: Partial<typeof base> | null) =>
      askedClientReason(o ? { ...base, ...o } : null, 'Camille Vasseur', 'fr')
    expect(ask({ fileRejected: true, fileRejectedOn: '2026-12-03' })).toBe(
      'Camille Vasseur ne peut pas souscrire : dossier refusé par 1vest le 03/12/2026. Choisissez un autre client.',
    )
    expect(ask({ fileRejected: true })).toBe(
      'Camille Vasseur ne peut pas souscrire : dossier refusé par 1vest. Choisissez un autre client.',
    )
    expect(ask({ fileRestricted: true, restrictedAt: '2026-11-25T10:15:00.000Z' })).toBe(
      'Camille Vasseur ne peut pas souscrire : opérations restreintes depuis le 25/11/2026. Choisissez un autre client.',
    )
    // A refusal wins over a restriction (D2 v202, rules).
    expect(ask({ fileRejected: true, fileRestricted: true, restrictedAt: '2026-11-25' })).toBe(
      'Camille Vasseur ne peut pas souscrire : dossier refusé par 1vest. Choisissez un autre client.',
    )
    expect(ask({})).toBe(null)
    expect(ask(null)).toBe(null)
  })
})

describe('step 1 from a fund’s page and back from PAR-22 (D2 v211 PAR-31-revue)', () => {
  it('reads the part a fund’s page gave only when the firm may still take it', () => {
    expect(partFrom(funds, 'a')).toEqual({
      id: 'a',
      fundId: 'f-1',
      fund: '1vest Capital Europe 3',
      short: '1vest Capital Europe 3',
      code: 'A',
    })
    expect(partFrom(funds, 'y')).toBe(null)
    expect(partFrom(funds, 'nothing')).toBe(null)
    expect(partFrom(funds, null)).toBe(null)
  })

  it('says why a part kept is not open to the subscriber, and nothing for an open one', () => {
    expect(
      closedTo({ disabled: true, reason: 'Pas ouverte aux sociétés' }, 'Rouvière SAS', 'fr'),
    ).toBe(
      'Cette part n’est pas ouverte à Rouvière SAS : pas ouverte aux sociétés. Choisissez une autre part, ou un autre souscripteur.',
    )
    expect(closedTo({ reason: 'ISIN' }, 'Rouvière SAS', 'fr')).toBe(null)
    expect(closedTo(undefined, 'Rouvière SAS', 'fr')).toBe(null)
  })

  it('comes back to step 1 with ids only, never elsewhere', () => {
    const id = '0b6f0c55-8d1c-4c43-9c1f-6d2a8a9f1e10'
    const part = '5a1e3b7c-2d4f-4e6a-8b9c-0d1e2f3a4b5c'
    expect(subscriptionBack(true, part, id)).toBe(
      `/souscriptions/nouvelle?client=${id}&part=${part}&ajout=1`,
    )
    expect(subscriptionBack(true, null, id)).toBe(`/souscriptions/nouvelle?client=${id}&ajout=1`)
    expect(subscriptionBack(true, 'x&next=//evil', id)).toBe(
      `/souscriptions/nouvelle?client=${id}&ajout=1`,
    )
    expect(subscriptionBack(false, part, id)).toBe(null)
    expect(subscriptionBack(true, part, '../x')).toBe(null)
  })
})
