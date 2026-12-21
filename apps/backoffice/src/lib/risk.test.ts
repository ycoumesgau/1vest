import { describe, expect, it } from 'vitest'
import { formatsOf } from './formats'
import {
  escalationOf,
  type Namer,
  originWords,
  type RiskFactor,
  type RiskOrigin,
  screeningParts,
  updateOriginWords,
} from './risk'
import type { Words } from './say'

/**
 * BO-41's grid in words (D3 v150 `BO-41-decision`, v181 `BO-41-mise-a-jour-decision`, v185
 * `-escalade`): each origin as the table says it, in French.
 */
const w = formatsOf('fr') as unknown as Words
const name: Namer = (id) => (id === 'u-isabelle' ? 'Isabelle K. (vous)' : null)
const f = (origin: RiskOrigin, over: Partial<RiskFactor> = {}): RiskFactor => ({
  code: origin.kind,
  raised: false,
  effect: 'enhanced',
  origin,
  ...over,
})
const screening = (over: Partial<Extract<RiskOrigin, { kind: 'screening' }>> = {}) =>
  ({
    kind: 'screening',
    screenedOn: '2026-11-09',
    possible: 0,
    pending: 0,
    cleared: 0,
    clearedOn: null,
    confirmed: 0,
    confirmedOn: null,
    confirmedBy: null,
    ...over,
  }) as const

describe('the origins of a first review', () => {
  it('says the declaration and the screening of a PEP', () => {
    expect(
      originWords(
        { kind: 'pep', declaredOn: '2026-11-08', confirmedOn: null, screenedOn: '2026-11-09' },
        w,
        name,
      ),
    ).toBe('Déclaration du 08/11/2026, criblage du 09/11/2026')
  })
  it('says the matches and who confirmed one, the count linked apart', () => {
    expect(
      screeningParts(
        screening({
          possible: 1,
          confirmed: 1,
          confirmedOn: '2026-11-12',
          confirmedBy: 'u-isabelle',
        }),
        w,
        name,
        false,
      ),
    ).toEqual({
      main: '1 correspondance possible, confirmée le 12/11/2026',
      by: ', par Isabelle K. (vous)',
    })
    expect(
      originWords(screening({ possible: 1, cleared: 1, clearedOn: '2026-11-12' }), w, name),
    ).toBe('1 correspondance possible, écartée le 12/11/2026')
    expect(originWords(screening(), w, name)).toBe('Criblage du 09/11/2026 : aucune correspondance')
    expect(originWords(screening({ screenedOn: null }), w, name)).toBe('Pas encore criblé')
  })
  it('says the residence and the nationality', () => {
    expect(originWords({ kind: 'country', residence: 'FR', nationalities: ['FR'] }, w, name)).toBe(
      'Résidence : France. Nationalité : française',
    )
    expect(
      originWords({ kind: 'country', residence: 'FR', nationalities: ['FR', 'IT'] }, w, name),
    ).toBe('Résidence : France. Nationalités : française, italienne')
  })
  it('says the situation and the orders', () => {
    expect(
      originWords({ kind: 'sector', sector: 'naf_k', declaredOn: '2026-11-08' }, w, name),
    ).toBe('Situation déclarée le 08/11/2026')
    expect(
      originWords(
        {
          kind: 'payer_amount',
          orders: 1,
          orderOn: '2026-11-09',
          paid: false,
          wealthDeclared: true,
        },
        w,
        name,
      ),
    ).toBe('Ordre du 09/11/2026, situation déclarée. Aucun paiement reçu')
    expect(
      originWords(
        { kind: 'payer_amount', orders: 0, orderOn: null, paid: false, wealthDeclared: true },
        w,
        name,
      ),
    ).toBe('Aucun ordre')
  })
})

describe('the « Avec la mise à jour » column', () => {
  it('says the new residence and that it changed', () => {
    const before = f({ kind: 'country', residence: 'FR', nationalities: ['FR'] })
    const after = f({ kind: 'country', residence: 'BE', nationalities: ['FR'] }, { changed: true })
    expect(updateOriginWords(after, before, w, name)).toBe('Résidence : Belgique. Changé')
  })
  it('says a situation unchanged, and no order since', () => {
    const sector = f({ kind: 'sector', sector: 'naf_k', declaredOn: '2024-03-14' })
    expect(updateOriginWords(sector, sector, w, name)).toBe('Situation inchangée')
    const orders = f({
      kind: 'payer_amount',
      orders: 2,
      orderOn: '2025-01-10',
      paid: true,
      wealthDeclared: true,
    })
    expect(updateOriginWords(orders, orders, w, name)).toBe('Aucun ordre depuis la mise à jour')
  })
  it('says the declaration confirmed, and the screening of the update', () => {
    expect(
      updateOriginWords(
        f({ kind: 'pep', declaredOn: '2024-03-14', confirmedOn: '2026-11-11', screenedOn: null }),
        undefined,
        w,
        name,
      ),
    ).toBe('Déclaration confirmée le 11/11/2026')
    expect(
      screeningParts(
        screening({
          screenedOn: '2026-11-11',
          possible: 1,
          confirmed: 1,
          confirmedOn: '2026-11-12',
          confirmedBy: 'u-isabelle',
        }),
        w,
        name,
        true,
      ),
    ).toEqual({
      main: 'Criblage du 11/11/2026, correspondance confirmée le 12/11/2026',
      by: ' par Isabelle K. (vous)',
    })
  })
})

describe('the escalation of the review in progress', () => {
  const line = (action: string, occurredAt: string) => ({
    action,
    occurredAt,
    actorUserId: 'u-1',
    actorName: 'Sarah Benali',
  })
  it('is the latest mark of the review, when it is the escalation', () => {
    expect(
      escalationOf([
        line('file.review_started', '2026-11-09T08:00:00Z'),
        line('file.escalated', '2026-11-12T08:31:00Z'),
        line('screening.confirmed', '2026-11-12T08:32:00Z'),
      ]),
    ).toEqual({ at: '2026-11-12T08:31:00Z', by: 'u-1', name: 'Sarah Benali' })
    // A decision since closes it; a review reopened is another one.
    expect(
      escalationOf([
        line('file.escalated', '2026-11-12T08:31:00Z'),
        line('file.approved', '2026-11-13T08:31:00Z'),
      ]),
    ).toBeNull()
    expect(escalationOf(null)).toBeNull()
  })
})
