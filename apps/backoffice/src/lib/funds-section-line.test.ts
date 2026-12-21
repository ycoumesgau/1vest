import { describe, expect, it } from 'vitest'
import { formatsOf } from './formats'
import {
  automatic,
  FUNDS_RETURNED,
  FUNDS_WITHDRAWN,
  fundsSectionDetail,
  lineAt,
} from './funds-section-line'

// BO-41 « Historique », INV-66's section back to review then sent again (D3 v227 4, #1192).
const { say } = formatsOf('fr')
const withdrawn = {
  action: FUNDS_WITHDRAWN,
  occurredAt: '2026-11-13T08:00:00.000Z',
  after: {
    kind: 'left',
    payer: 'SC Montclar Patrimoine',
    entity: 'Corbélie Participations SAS',
    since: '2026-11-12T08:41:00.000Z',
    items: 3,
  },
}

describe('the section back to review, then sent again', () => {
  it('dates the withdrawal by its reason, with no author, and says why and how many', () => {
    expect(lineAt(withdrawn)).toBe('2026-11-12T08:41:00.000Z')
    expect(automatic(withdrawn)).toBe(true)
    expect(fundsSectionDetail(withdrawn, say)).toBe(
      'SC Montclar Patrimoine n’est plus dans la détention validée. 3 pièces retirées de la revue.',
    )
    expect(
      fundsSectionDetail({ ...withdrawn, after: { ...withdrawn.after, kind: 'unvalidated' } }, say),
    ).toBe(
      'Le lien entre SC Montclar Patrimoine et Corbélie Participations SAS n’est plus validé. 3 pièces retirées de la revue.',
    )
  })

  it('says the send by its author, at its own time, and the pieces back', () => {
    const returned = {
      action: FUNDS_RETURNED,
      occurredAt: '2026-11-13T09:05:00.000Z',
      after: { since: '2026-11-01T00:00:00.000Z', items: 1 },
    }
    expect(lineAt(returned)).toBe(returned.occurredAt)
    expect(automatic(returned)).toBe(false)
    expect(fundsSectionDetail(returned, say)).toBe('1 pièce revient à contrôler.')
  })

  it('leaves another line, or one without its count, as it was', () => {
    expect(fundsSectionDetail({ ...withdrawn, action: 'file.submitted' }, say)).toBeNull()
    expect(fundsSectionDetail({ ...withdrawn, after: { kind: 'left' } }, say)).toBeNull()
    expect(lineAt({ ...withdrawn, after: { since: 'not a date' } })).toBe(withdrawn.occurredAt)
  })
})
