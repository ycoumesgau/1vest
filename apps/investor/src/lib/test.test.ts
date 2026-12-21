// INV-46 and INV-47 in words (D1 v209 `TestReponsesSuite`, `TestTextes`, `TestEltifAccord`): the
// questions in the fund's version, never a duration the fund has not published, E3 only after an
// E2 that is not « Aucun », and each result's points and motives in D1's order.

import { describe, expect, it, vi } from 'vitest'
import type { TestState } from './core'

vi.mock('@1vest/portal/server', () => ({ locale: async () => 'fr' }))
const {
  eltifMotives,
  gapText,
  keepOf,
  positionOf,
  QUESTIONS,
  questionsOf,
  s2Errors,
  shownOf,
  statementOf,
  suitableOf,
  topicsOf,
  viewOf,
  warningPoints,
} = await import('./test')
const { texts } = await import('./text')

/** The texts put thin spaces before « ? » and « : »; read as plain spaces. */
const plain = (text: string | undefined) => text?.replace(/[\u00a0\u202f]/g, ' ')
const ALL = QUESTIONS.map(([code]) => code)
const PROFILES = ['closed_ended', 'evergreen'] as const

describe('questionsOf', () => {
  it('puts every question and answer in words, in both versions, with and without a duration', () => {
    for (const l of ['fr', 'en'] as const)
      for (const profile of PROFILES)
        for (const years of [8, null])
          for (const q of questionsOf(ALL, profile, years, 'f', texts(l))) {
            expect([l, profile, years, q.code, typeof q.legend]).toEqual([
              l,
              profile,
              years,
              q.code,
              'string',
            ])
            for (const o of q.options)
              expect([q.code, o.value, typeof o.label]).toEqual([q.code, o.value, 'string'])
          }
  })

  it('quotes the published duration, and never one the fund has not published (#249)', () => {
    const x = texts('fr')
    const o1 = (profile: (typeof PROFILES)[number], years: number | null) =>
      questionsOf(['O1'], profile, years, 'm', x)[0]
    expect(plain(o1('evergreen', 8)?.legend)).toBe(
      'Pouvez-vous laisser cet argent investi au moins 8 ans, puis attendre si un rachat est reporté ou réduit ?',
    )
    expect(o1('evergreen', 8)?.help).toBe(undefined)
    expect(o1('evergreen', null)?.legend.includes('de longues années')).toBe(true)
    expect(o1('evergreen', null)?.help).toBe(
      'La durée de placement recommandée de ce fonds n’est pas encore publiée.',
    )
    const k5 = questionsOf(['K5'], 'evergreen', null, 'm', x)[0]
    expect(k5?.options[0]?.label).toBe('Plusieurs années : c’est un placement de long terme')
    expect(/\d+.ans/.test(JSON.stringify(questionsOf(ALL, 'evergreen', null, 'f', x)))).toBe(false)
  })

  it('gives E1, E2, E3, E4 and O3 their own help, and O1 « sûre » to a woman', () => {
    const qs = questionsOf(ALL, 'closed_ended', 10, 'f', texts('fr'))
    expect(qs.filter((q) => q.help).map((q) => q.code)).toEqual([
      'E1',
      'E2',
      'E3',
      'E4',
      'O3',
      'S1',
      'S2',
    ])
    expect(qs.find((q) => q.code === 'E1')?.multiple).toBe(true)
    expect(qs.find((q) => q.code === 'O1')?.options.at(-1)?.label).toBe('Je ne suis pas sûre')
    expect(qs.find((q) => q.code === 'E3')?.options.map((o) => o.value)).toEqual([
      'under_5k',
      '5k_20k',
      '20k_50k',
      'over_50k',
    ])
  })

  it('asks only what core asks, in the test’s order', () => {
    const qs = questionsOf(['O1', 'K5', 'K1'], 'closed_ended', 10, 'm', texts('fr'))
    expect(qs.map((q) => q.code)).toEqual(['K1', 'K5', 'O1'])
  })
})

describe('shownOf', () => {
  const qs = questionsOf(ALL, 'closed_ended', 10, 'm', texts('fr'))
  it('counts E3 until E2 says « Aucun »', () => {
    const has = (answers: Record<string, string>) =>
      shownOf(qs, answers).some((q) => q.code === 'E3')
    expect(has({})).toBe(true)
    // S2 waits for « Oui » at S1 (#35).
    expect(shownOf(qs, {}).length).toBe(qs.length - 1)
    expect(has({ E2: '0' })).toBe(false)
    expect(has({ E2: '1_2' })).toBe(true)
  })

  it('shows S2 after « Oui » only, and counts it as S1’s second screen (#35)', () => {
    const s2 = (answers: Record<string, string>) =>
      shownOf(qs, answers).some((q) => q.code === 'S2')
    expect([s2({}), s2({ S1: 'no' }), s2({ S1: 'yes' })]).toEqual([false, false, true])
    const list = shownOf(qs, { S1: 'yes' })
    expect(positionOf(list, list.length - 2)).toEqual({ n: 13, total: 13, continued: false })
    expect(positionOf(list, list.length - 1)).toEqual({ n: 13, total: 13, continued: true })
  })

  it('holds S2 back by its fields: no criterion, a share, the topics (#35)', () => {
    expect(s2Errors({})).toEqual({ S2: 'none' })
    expect(s2Errors({ S2: ['sfdr', 'pai', 'taxonomy'], S2_taxonomy: '5' })).toEqual({
      S2_sfdr: 'share',
      S2_pai: 'topic',
    })
    expect(s2Errors({ S2: ['pai'], S2_pai: ['climate'] })).toEqual({})
  })
})

describe('gapText (#35)', () => {
  const s = {
    preferences: { sfdr: 10, pai: ['climate', 'social'] },
    gaps: ['sfdr', 'pai'] as ('sfdr' | 'pai')[],
    commitments: { taxonomy: null, sfdr: null, pai: null, publishedOn: null },
    adaptedAt: null,
  }
  it('says what she wants and that the fund publishes nothing, in the statement’s words', () => {
    expect(gapText(s, texts('fr')).replace(/\u00a0/g, ' ')).toBe(
      'Vous souhaitez au moins 10 % d’investissements durables au sens du règlement SFDR. Ce fonds ne publie pas encore d’engagement sur ce point. Vous souhaitez que le fonds prenne en compte ses principales incidences négatives (climat et environnement et questions sociales et de personnel, droits humains). Ce fonds ne publie pas encore d’engagement sur ce point.',
    )
    expect(gapText({ ...s, gaps: ['sfdr'] }, texts('en')).replace(/\u00a0/g, ' ')).toBe(
      'You want at least 10 % sustainable investments within the meaning of SFDR. This fund does not yet publish a commitment on this point.',
    )
  })
})

const state = (over: Partial<TestState>, latest?: Partial<NonNullable<TestState['latest']>>) =>
  ({
    regime: 'appropriateness',
    profile: 'evergreen',
    ask: ALL,
    attemptsLeft: 1,
    blocked: false,
    latest: latest
      ? {
          attempt: 1,
          result: 'warning',
          score: 3,
          reasons: [],
          missed: [],
          answers: {},
          doneAt: '2026-11-25T10:12:00Z',
          validUntil: null,
          warningAcknowledgedAt: null,
          reportDocumentId: null,
          ...latest,
        }
      : null,
    ...over,
  }) as TestState

describe('viewOf', () => {
  it('reads each result as its screen', () => {
    expect(viewOf(state({}))).toBe('questions')
    expect(viewOf(state({ blocked: true }))).toBe('blocked')
    // An ELTIF the house refused, on a new order of that fund: no attempt, `houseRefusal`.
    expect(
      viewOf(
        state({ regime: 'eltif_suitability', blocked: true, attemptsLeft: 0, houseRefusal: true }),
      ),
    ).toBe('refused')
    expect(viewOf(state({ regime: 'eltif_suitability', blocked: true, attemptsLeft: 0 }))).toBe(
      'blocked',
    )
    expect(viewOf(state({}, { result: 'appropriate' }))).toBe('appropriate')
    expect(viewOf(state({}, { result: 'warning' }))).toBe('warning')
    expect(viewOf(state({ regime: 'eltif_suitability' }, { result: 'warning' }))).toBe('consent')
    expect(viewOf(state({}, { result: 'blocked' }))).toBe('retry')
    expect(viewOf(state({ attemptsLeft: 0 }, { result: 'blocked' }))).toBe('blocked')
    expect(viewOf(state({}, { result: 'blocked', reasons: ['knowledge_too_low', 'final'] }))).toBe(
      'blocked',
    )
    expect(
      viewOf(
        state({ regime: 'eltif_suitability' }, { result: 'blocked', reasons: ['house_refusal'] }),
      ),
    ).toBe('refused')
  })
})

describe("statementOf (article 30(2): an ELTIF's statement in every case, none for another fund)", () => {
  const report = { reportDocumentId: 'd-report' }
  const of = (over: Partial<TestState>, latest: Partial<NonNullable<TestState['latest']>>) => {
    const s = state(over, { ...report, ...latest })
    return [statementOf(s, viewOf(s)), suitableOf(s, viewOf(s))]
  }

  it('links an ELTIF found suitable, and says it is « adapté »', () => {
    expect(of({ regime: 'eltif_suitability' }, { result: 'appropriate' })).toEqual([
      'd-report',
      true,
    ])
  })

  it('links none for another fund found appropriate, which is not « adapté »', () => {
    expect(of({}, { result: 'appropriate' })).toEqual([null, false])
  })

  it('links an ELTIF not suitable, refused or blocked, and none without a report', () => {
    expect(of({ regime: 'eltif_suitability' }, { result: 'warning' })[0]).toBe('d-report')
    expect(
      of({ regime: 'eltif_suitability' }, { result: 'blocked', reasons: ['house_refusal'] })[0],
    ).toBe('d-report')
    const none = state({ regime: 'eltif_suitability' }, { result: 'appropriate' })
    expect(statementOf(none, viewOf(none))).toBe(null)
  })
})

describe('the results in words', () => {
  const x = texts('fr')

  it('names the topics missed in the fund’s version', () => {
    expect(topicsOf(['K1', 'K3'], 'evergreen', x)).toBe(
      'la limite des rachats et la valeur des parts',
    )
    expect(topicsOf(['K1', 'K3', 'K5'], 'closed_ended', x)).toBe(
      'la sortie de votre argent, la valeur des parts et le retour de l’argent investi',
    )
  })

  it('keeps a text for every question, in its version, without a duration not published', () => {
    for (const profile of PROFILES)
      for (const code of ['K1', 'K2', 'K3', 'K4', 'K5'])
        expect([profile, code, typeof keepOf(code, profile, null, x)]).toEqual([
          profile,
          code,
          'string',
        ])
    expect(keepOf('K5', 'evergreen', 8, x)).toBe(
      'ce fonds recommande de garder vos parts au moins 8 ans. Une sortie plus tôt est possible, mais pas garantie.',
    )
    expect(keepOf('K5', 'evergreen', null, x).includes('longues années')).toBe(true)
  })

  it('lists a warning’s points: experience, the questions missed, then the answers apart', () => {
    const points = warningPoints(
      {
        reasons: [
          'no_experience',
          'e1_none_e2_some',
          'cannot_stay_invested',
          'fund_does_not_distribute',
        ],
        missed: ['K1', 'K4'],
      },
      'closed_ended',
      10,
      'f',
      x,
    )
    expect(points.map((p) => p.title)).toEqual([
      'Vous n’avez pas encore investi dans des sociétés non cotées',
      'La sortie avant la fin du fonds',
      'L’effet des frais',
      'Deux de vos réponses ne concordent pas',
      'La durée de votre placement',
      'Les revenus réguliers',
    ])
    expect(points[4]?.body).toBe(
      'Vous n’êtes pas certaine de pouvoir laisser cet argent investi jusqu’à la fin du fonds, soit environ 10 ans. Une sortie plus tôt n’est en principe pas possible.',
    )
    expect(points.every((p) => typeof p.body === 'string')).toBe(true)
  })

  it('lists an ELTIF’s motives in D1’s order, its duration by version', () => {
    const motives = eltifMotives(
      {
        reasons: [
          'cannot_stay_invested',
          'knowledge_below_pass_mark',
          'no_experience',
          'no_loss_bearable',
          'life_over_ten_years',
        ],
        missed: ['K1', 'K3'],
      },
      'evergreen',
      x,
    )
    expect(motives.map((m) => m.title)).toEqual([
      'Vos connaissances',
      'Votre expérience',
      'La durée de votre placement',
      'Votre capacité à supporter des pertes',
      'La durée de ce fonds',
    ])
    expect(plain(motives[0]?.body)).toBe(
      'Plusieurs réponses montrent que le fonctionnement de ce fonds n’est pas encore connu : la limite des rachats et la valeur des parts.',
    )
    expect(motives[4]?.body).toBe(
      'Ce fonds n’a pas de date de fin : votre argent peut y rester investi plus de dix ans.',
    )
  })
})
