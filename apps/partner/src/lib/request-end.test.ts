// The closing line of a request in the adviser's follow-up (D3 v121, « avec la même phrase »).
import { describe, expect, it } from 'vitest'
import { closingLine, requestView } from './request-end'

const at = '2026-11-30T15:20:00.000Z'

describe('the closing line of a request', () => {
  it('says when the answer went, as before', () => {
    expect(
      closingLine({ status: 'answered', answeredAt: at, closedAt: at, cause: 'answered' }, 'fr'),
    ).toBe('Réponse envoyée le 30/11/2026.')
  })

  it('says the paper signature recorded, or the filing voided, as the back office does', () => {
    expect(
      closingLine({ status: 'cancelled', closedAt: at, cause: 'signature_recorded' }, 'fr'),
    ).toBe(
      'Demande close le 30/11/2026 à 16:20 : la signature papier est enregistrée, la demande n’attend plus rien.',
    )
    expect(closingLine({ status: 'cancelled', closedAt: at, cause: 'filing_voided' }, 'fr')).toBe(
      'Demande close le 30/11/2026 à 16:20 : le bulletin papier est annulé.',
    )
  })

  it('names the status the order moved to, by the adviser’s label', () => {
    expect(
      closingLine(
        { status: 'cancelled', closedAt: at, cause: 'order_moved', movedTo: 'cancelled' },
        'fr',
      ),
    ).toBe(
      'Demande close le 30/11/2026 à 16:20 : l’ordre a changé, il est passé à « Annulée ». La demande n’attend plus rien ; vous ne pouvez plus y répondre.',
    )
    expect(
      closingLine(
        { status: 'cancelled', closedAt: at, cause: 'order_moved', movedTo: 'under_review' },
        'en',
      ),
    ).toBe(
      'Request closed on 30/11/2026 at 16:20: the order changed, it moved to “Being checked by 1vest”. The request no longer waits for anything; you can no longer answer it.',
    )
  })

  it('says nothing it cannot back: open, no date, no status, or another reason', () => {
    expect(closingLine({ status: 'open', closedAt: null, cause: null }, 'fr')).toBeUndefined()
    expect(
      closingLine({ status: 'cancelled', closedAt: null, cause: 'filing_voided' }, 'fr'),
    ).toBeUndefined()
    expect(
      closingLine({ status: 'cancelled', closedAt: at, cause: 'order_moved', movedTo: null }, 'fr'),
    ).toBeUndefined()
    expect(closingLine({ status: 'cancelled', closedAt: at, cause: null }, 'fr')).toBeUndefined()
  })
})

describe('a request in PAR-33', () => {
  it('shows a request closed by the paper form or the order as no longer asked, with its line', () => {
    const view = requestView(
      { status: 'cancelled', closedAt: at, cause: 'signature_recorded' },
      'fr',
    )
    expect(view.state).toBe('waived')
    expect(view.closed?.startsWith('Demande close le 30/11/2026 à 16:20')).toBe(true)
    expect(requestView({ status: 'open', closedAt: null, cause: null }, 'fr')).toEqual({
      state: 'todo',
      closed: undefined,
    })
    expect(
      requestView({ status: 'answered', answeredAt: at, closedAt: at, cause: 'answered' }, 'fr'),
    ).toEqual({ state: 'received', closed: 'Réponse envoyée le 30/11/2026.' })
  })
})
