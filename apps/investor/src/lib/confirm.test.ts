import { describe, expect, it } from 'vitest'
import { adviserPiecesOf, filledByAdviser, sourceNoteKey } from './confirm'
import type { FundDocument, TimelineLine } from './core'

const line = (action: string, over: Partial<TimelineLine> = {}): TimelineLine => ({
  id: `${action}-${over.occurredAt ?? ''}`,
  action,
  actorUserId: 'u',
  actorName: 'Julien Abadie',
  actorSide: 'partner',
  onBehalfOfHolderId: 'h-1',
  source: 'app',
  before: null,
  after: null,
  reason: null,
  occurredAt: '2026-11-26T09:00:00Z',
  ...over,
})
const SALE = { sourceOfFunds: ['property_sale'] }
/** A filling: the order's answers before and after it (`core` writes the whole object). */
const filled = (
  at: string,
  before: Record<string, unknown>,
  after: Record<string, unknown>,
  over: Partial<TimelineLine> = {},
) =>
  line('subscription.filled', {
    occurredAt: at,
    before: { answers: before },
    after: { answers: after },
    ...over,
  })
const accepted = (at: string, groups = ['source_of_funds']) =>
  line('subscription.declarations_accepted', {
    occurredAt: at,
    actorName: 'Florent Vételay',
    actorSide: 'investor',
    onBehalfOfHolderId: null,
    after: { groups },
  })
const client = {
  actorSide: 'investor' as const,
  actorName: 'Florent Vételay',
  onBehalfOfHolderId: null,
}

describe('a group the adviser filled for the client, as core decides it (INV-53, #240)', () => {
  it('names the filling that changed an answer of the group, not a later change of another', () => {
    const timeline = [
      filled('2026-11-25T10:00:00Z', {}, SALE),
      // The payment method, changed for the client afterwards: not group 5.
      filled('2026-11-27T10:00:00Z', SALE, { ...SALE, paymentMethod: 'transfer' }),
    ]
    expect(filledByAdviser(timeline, 'source_of_funds')).toEqual({
      name: 'Julien Abadie',
      at: '2026-11-25T10:00:00Z',
    })
  })

  it('takes the newest change of the group’s answers, the detail included', () => {
    const timeline = [
      filled('2026-11-25T10:00:00Z', {}, SALE),
      filled('2026-11-26T10:00:00Z', SALE, { ...SALE, sourceOfFundsDetail: 'Vente à Lyon' }),
    ]
    expect(filledByAdviser(timeline, 'source_of_funds')?.at).toBe('2026-11-26T10:00:00Z')
  })

  it('ignores a line that holds no answers', () => {
    const timeline = [
      filled('2026-11-25T10:00:00Z', {}, SALE),
      line('subscription.filled', {
        occurredAt: '2026-11-26T10:00:00Z',
        before: { answers: SALE },
        after: { amount: 3_000_000 },
      }),
    ]
    expect(filledByAdviser(timeline, 'source_of_funds')?.at).toBe('2026-11-25T10:00:00Z')
  })

  it('is settled once the client accepts the group, and back after a new filling', () => {
    const settled = [filled('2026-11-26T08:30:00Z', {}, SALE), accepted('2026-11-26T18:00:00Z')]
    expect(filledByAdviser(settled, 'source_of_funds')).toBe(null)
    expect(
      filledByAdviser([...settled, accepted('2026-11-27T08:00:00Z', ['risks'])], 'source_of_funds'),
    ).toBe(null)
    const again = [...settled, filled('2026-11-27T08:00:00Z', SALE, { sourceOfFunds: ['savings'] })]
    expect(filledByAdviser(again, 'source_of_funds')?.at).toBe('2026-11-27T08:00:00Z')
  })

  it('stays marked when the client accepts another group', () => {
    const timeline = [
      filled('2026-11-26T08:30:00Z', {}, SALE),
      accepted('2026-11-26T09:00:00Z', ['risks']),
    ]
    expect(filledByAdviser(timeline, 'source_of_funds')?.at).toBe('2026-11-26T08:30:00Z')
  })

  it('reads the newest acceptance: filled, accepted, changed by the client, filled again, accepted again', () => {
    const timeline = [
      filled('2026-11-26T08:30:00Z', {}, SALE),
      accepted('2026-11-26T09:00:00Z'),
      filled('2026-11-26T10:00:00Z', SALE, { sourceOfFunds: ['savings'] }, client),
      filled('2026-11-26T11:00:00Z', { sourceOfFunds: ['savings'] }, SALE),
      accepted('2026-11-26T12:00:00Z'),
    ]
    expect(filledByAdviser(timeline, 'source_of_funds')).toBe(null)
  })

  it('is no longer the adviser’s once the client changed the answer, or it was cleared', () => {
    const base = filled('2026-11-26T08:30:00Z', {}, SALE)
    const mine = filled('2026-11-26T09:00:00Z', SALE, { sourceOfFunds: ['savings'] }, client)
    expect(filledByAdviser([base, mine], 'source_of_funds')).toBe(null)
    const cleared = filled('2026-11-26T09:00:00Z', SALE, { sourceOfFunds: null })
    expect(filledByAdviser([base, cleared], 'source_of_funds')).toBe(null)
  })

  it('counts neither the staff, nor a change not made for the holder, nor another group', () => {
    const staff = { actorSide: 'staff' as const, actorName: 'Équipe' }
    expect(
      filledByAdviser([filled('2026-11-26T08:40:00Z', {}, SALE, staff)], 'source_of_funds'),
    ).toBe(null)
    expect(
      filledByAdviser(
        [filled('2026-11-26T08:50:00Z', {}, SALE, { onBehalfOfHolderId: null })],
        'source_of_funds',
      ),
    ).toBe(null)
    const solicited = [filled('2026-11-26T08:50:00Z', {}, { solicited: false })]
    expect(filledByAdviser(solicited, 'source_of_funds')).toBe(null)
    expect(filledByAdviser(solicited, 'advice')?.at).toBe('2026-11-26T08:50:00Z')
  })
})

describe('the pieces the adviser filed with the answers (D1 `DeclarationsConseiller`)', () => {
  const doc = (id: string, over: Partial<FundDocument> = {}): FundDocument => ({
    id,
    category: 'source_of_funds',
    title: 'Attestation de vente du notaire',
    mimeType: 'application/pdf',
    sizeBytes: 1000,
    publishedAt: '2026-11-26T08:20:00Z',
    subscriptionId: 'o-1',
    uploadedBySide: 'partner',
    ...over,
  })

  it('keeps the evidence of the origin of the funds the adviser filed on this order only', () => {
    const documents = [
      doc('d-1'),
      doc('d-2', { uploadedBySide: 'investor' }),
      doc('d-3', { subscriptionId: 'o-2' }),
      doc('d-4', { category: 'identity_document' }),
      doc('d-5', { uploadedBySide: null }),
    ]
    expect(adviserPiecesOf(documents, 'o-1').map((d) => d.id)).toEqual(['d-1'])
  })
})

describe('the note of group 5', () => {
  it('says the adviser attached the evidence, under the threshold and from it', () => {
    expect(sourceNoteKey(3_000_000, false)).toBe('inv.decl.sof.under')
    expect(sourceNoteKey(3_000_000, true)).toBe('inv.decl.sof.under.filed')
    expect(sourceNoteKey(10_000_000, false)).toBe('inv.decl.sof.over')
    expect(sourceNoteKey(10_000_000, true)).toBe('inv.decl.sof.over.filed')
  })
})
