// #183, #239 (D2 PAR-33-remplir): when « Remplir pour le client » is offered, which filling the
// order shows as « Saisi par vous », the document it rests on, and the marks of the reading.
import { describe, expect, it } from 'vitest'
import type { HolderLine, Subscription, TimelineLine } from './core'
import {
  confirmedOn,
  evidenceAsked,
  evidenceOf,
  filledForClient,
  fillState,
  marksOf,
  mayFillForClient,
  originKey,
  readingOf,
  sentAfter,
  sentToClient,
} from './fill'

const sub = (over: Partial<Subscription>) =>
  ({
    channel: 'advised',
    status: 'awaiting_investor',
    declarationsAccepted: [],
    ...over,
  }) as Subscription

const line = (over: Partial<TimelineLine>): TimelineLine => ({
  id: over.id ?? 'l',
  action: 'subscription.filled',
  actorUserId: 'u-adviser',
  actorName: 'Julien Abadie',
  onBehalfOfHolderId: 'h1',
  source: 'in_app',
  before: { answers: {} },
  after: { answers: { sourceOfFunds: ['property_sale'] } },
  reason: null,
  occurredAt: '2026-11-26T10:24:00.000Z',
  ...over,
})

describe('mayFillForClient', () => {
  it('is offered on an advised order waiting for its client', () => {
    expect(mayFillForClient(sub({}))).toBe(true)
  })
  it('is not offered once the client accepted the group', () => {
    expect(mayFillForClient(sub({ declarationsAccepted: [{ key: 'source_of_funds' }] }))).toBe(
      false,
    )
  })
  it('is not offered at another status or on another channel', () => {
    expect(mayFillForClient(sub({ status: 'awaiting_adviser' }))).toBe(false)
    expect(mayFillForClient(sub({ channel: 'direct' }))).toBe(false)
  })
  it('stays offered when another group was accepted', () => {
    expect(mayFillForClient(sub({ declarationsAccepted: [{ key: 'risks' }] }))).toBe(true)
  })
})

describe('filledForClient', () => {
  it('finds the adviser’s filling for the client', () => {
    expect(filledForClient([line({ id: 'a' })])?.id).toBe('a')
  })
  it('forgets it once the client changed the answers since', () => {
    const client = line({
      id: 'b',
      onBehalfOfHolderId: null,
      before: { answers: { sourceOfFunds: ['property_sale'] } },
      after: { answers: { sourceOfFunds: ['savings'] } },
      occurredAt: '2026-11-27T09:00:00.000Z',
    })
    expect(filledForClient([line({ id: 'a' }), client])).toBe(undefined)
  })
  it('ignores a filling that changed no origin (the amount, the fee)', () => {
    const amount = line({
      id: 'c',
      onBehalfOfHolderId: null,
      before: { amount: 1 },
      after: { amount: 2 },
      occurredAt: '2026-11-27T09:00:00.000Z',
    })
    expect(filledForClient([line({ id: 'a' }), amount])?.id).toBe('a')
  })
  it('is « Saisi par vous » only for the session’s own filling', () => {
    expect(filledForClient([line({ id: 'a' })], 'u-adviser')?.id).toBe('a')
    expect(filledForClient([line({ id: 'a', actorUserId: 'u-middle-office' })], 'u-adviser')).toBe(
      undefined,
    )
  })

  it('counts a change of the details alone', () => {
    const detail = line({
      id: 'd',
      before: { answers: { sourceOfFunds: ['savings'] } },
      after: { answers: { sourceOfFunds: ['savings'], sourceOfFundsDetail: 'Vente' } },
    })
    expect(filledForClient([detail])?.id).toBe('d')
  })

  it('counts a saving that kept the answers the client had left (core writes it all the same)', () => {
    const client = line({
      id: 'b',
      onBehalfOfHolderId: null,
      actorUserId: 'u-client',
      after: { answers: { sourceOfFunds: ['savings'] } },
      occurredAt: '2026-11-25T09:00:00.000Z',
    })
    const kept = line({
      id: 'k',
      before: { answers: { sourceOfFunds: ['savings'] } },
      after: { answers: { sourceOfFunds: ['savings'] } },
    })
    expect(filledForClient([client, kept], 'u-adviser')?.id).toBe('k')
    // The client's own saving of the same answers is not theirs to take over.
    const same = { ...client, id: 'b2', before: kept.after, occurredAt: '2026-11-27T09:00:00.000Z' }
    expect(filledForClient([client, kept, same], 'u-adviser')?.id).toBe('k')
  })
})

describe('sentAfter', () => {
  it('finds the send that followed the filling, not an older one', () => {
    const fill = line({ id: 'a' })
    const old = line({
      id: 's0',
      action: 'subscription.sent_for_confirmation',
      occurredAt: '2026-11-25T10:00:00.000Z',
    })
    expect(sentAfter([fill, old], fill)).toBe(undefined)
    const sent = { ...old, id: 's1', occurredAt: '2026-11-26T10:26:00.000Z' }
    expect(sentAfter([fill, old, sent], fill)?.id).toBe('s1')
  })
})

describe('evidenceOf', () => {
  const doc = (id: string, publishedAt: string, over: Record<string, unknown> = {}) => ({
    id,
    category: 'source_of_funds',
    subscriptionId: 'o1',
    publishedAt,
    source: 'email',
    ...over,
  })
  const fill = line({ occurredAt: '2026-11-27T10:00:30.000Z' })

  it('names the document filed with the filling, not an older one received later', () => {
    const older = doc('a', '2026-11-26T10:00:00.000Z')
    const filed = doc('b', '2026-11-27T10:00:10.000Z')
    expect(evidenceOf([older, filed], 'o1', [fill])?.id).toBe('b')
  })
  it('names none when the filling came without a document', () => {
    expect(evidenceOf([doc('a', '2026-11-26T10:00:00.000Z')], 'o1', [fill])).toBe(undefined)
  })
  it('ignores another order’s or another kind of document', () => {
    const at = '2026-11-27T10:00:10.000Z'
    expect(evidenceOf([doc('c', at, { subscriptionId: 'o2' })], 'o1', [fill])).toBe(undefined)
    expect(evidenceOf([doc('d', at, { category: 'report' })], 'o1', [fill])).toBe(undefined)
  })

  it('names none filed after the filling (the client’s upload days later)', () => {
    expect(evidenceOf([doc('e', '2026-11-29T10:00:00.000Z')], 'o1', [fill])).toBe(undefined)
  })
  it('names none the client uploaded in the app just before', () => {
    const own = doc('f', '2026-11-27T10:00:10.000Z', { source: 'in_app' })
    expect(evidenceOf([own], 'o1', [fill])).toBe(undefined)
  })
  it('keeps the document of an earlier filling when the newest came without one', () => {
    const later = line({ id: 'l2', occurredAt: '2026-11-27T15:00:00.000Z' })
    const filed = doc('b', '2026-11-27T10:00:10.000Z')
    expect(evidenceOf([filed], 'o1', [later, fill])?.id).toBe('b')
  })
})

describe('evidenceOf, the document a filling names (#239)', () => {
  const doc = (id: string, publishedAt: string) => ({
    id,
    category: 'source_of_funds',
    subscriptionId: 'o1',
    publishedAt,
    source: 'email',
  })
  const named = (id: string, at = '2026-11-27T10:30:00.000Z') =>
    line({
      occurredAt: at,
      after: { answers: { sourceOfFunds: ['savings'] }, evidence: { documentId: id } },
    })

  it('takes the document the filling gave its origin to, dropped long before', () => {
    const early = doc('a', '2026-11-27T09:00:00.000Z')
    const near = doc('b', '2026-11-27T10:29:50.000Z')
    expect(evidenceOf([early, near], 'o1', [named('a')])?.id).toBe('a')
  })
  it('does not guess from the time when the document named is gone; an earlier filling’s stays', () => {
    const near = doc('b', '2026-11-27T10:29:50.000Z')
    expect(evidenceOf([near], 'o1', [named('gone')])).toBe(undefined)
    const older = doc('c', '2026-11-26T10:00:00.000Z')
    expect(
      evidenceOf([older], 'o1', [named('gone'), named('c', '2026-11-26T10:05:00.000Z')])?.id,
    ).toBe('c')
  })
})

describe('readingOf, the marks a filling kept (#239)', () => {
  it('reads the kind and each answer’s mark', () => {
    const fill = line({
      after: {
        answers: {},
        reading: {
          documentId: 'd1',
          kind: 'sale_certificate',
          fields: { sourceOfFunds: 'read', sourceOfFundsDetail: 'corrected' },
          accepted: false,
        },
      },
    })
    expect(readingOf(fill)).toEqual({
      documentId: 'd1',
      kind: 'sale_certificate',
      fields: { sourceOfFunds: 'read', sourceOfFundsDetail: 'corrected' },
    })
  })
  it('drops what it does not know, and is null without a reading', () => {
    const odd = line({
      after: { reading: { kind: 'passport', fields: { sourceOfFunds: 'maybe' } } },
    })
    expect(readingOf(odd)).toEqual({ documentId: null, kind: null, fields: {} })
    expect(readingOf(line({}))).toBe(null)
    expect(readingOf(undefined)).toBe(null)
  })
})

describe('fillState, the marks of the document the filling names (#239)', () => {
  const ev = {
    id: 'B',
    category: 'source_of_funds',
    subscriptionId: 'o1',
    publishedAt: '2026-11-27T09:00:00.000Z',
    source: 'email',
  }
  const filling = (readOn: string, given: string | null) =>
    line({
      after: {
        answers: { sourceOfFunds: ['savings'] },
        ...(given ? { evidence: { documentId: given } } : {}),
        reading: {
          documentId: readOn,
          kind: 'sale_certificate',
          fields: { sourceOfFunds: 'read' },
        },
      },
    })
  const state = (fill: TimelineLine) =>
    fillState({ id: 'o1', actions: [] } as never, [fill], [ev], 'u-adviser').reading

  it('keeps them when the reading is of that document', () => {
    expect(state(filling('B', 'B'))?.kind).toBe('sale_certificate')
  })
  it('drops them when the reading was of another document, or the filling names none', () => {
    expect(state(filling('A', 'B'))).toBe(null)
    expect(state(filling('A', null))).toBe(null)
  })
})

describe('marksOf, the answers against the reading (#239)', () => {
  const proposal = {
    kind: 'sale_certificate',
    sourceOfFunds: ['property_sale', 'savings'],
    sourceOfFundsDetail: 'Vente d’un bien.',
  }
  it('reads the origins as a set and the details trimmed, as core compares them', () => {
    expect(
      marksOf(proposal, {
        sourceOfFunds: ['savings', 'property_sale'],
        sourceOfFundsDetail: '  Vente d’un bien. ',
      }),
    ).toEqual({ sourceOfFunds: 'read', sourceOfFundsDetail: 'read' })
  })
  it('marks a changed answer as corrected', () => {
    expect(
      marksOf(proposal, { sourceOfFunds: ['savings'], sourceOfFundsDetail: 'Autre chose.' }),
    ).toEqual({ sourceOfFunds: 'corrected', sourceOfFundsDetail: 'corrected' })
  })
  it('marks nothing the reading did not give', () => {
    expect(
      marksOf(
        { kind: null, sourceOfFunds: [], sourceOfFundsDetail: null },
        { sourceOfFunds: ['savings'], sourceOfFundsDetail: 'x' },
      ),
    ).toEqual({})
    expect(marksOf(null, { sourceOfFunds: [], sourceOfFundsDetail: '' })).toEqual({})
  })
})

describe('originKey, « reçue » or « reçu » after the kind read (state 9)', () => {
  it('agrees with the kind in French, with « la pièce » when none is named', () => {
    expect(originKey('email', 'sale_certificate', false)).toBe('partner.fill.by.origin.email')
    expect(originKey('email', null, false)).toBe('partner.fill.by.origin.email')
    expect(originKey('post', 'notarial_deed', false)).toBe('partner.fill.by.origin.m.post')
    expect(originKey('dropped_off', 'bank_statement', true)).toBe(
      'partner.fill.by.origin.m.dropped_off.f',
    )
  })
  it('keeps the older sentence’s agreement with « la pièce » when no reading was kept', () => {
    expect(originKey('meeting', undefined, false)).toBe('partner.fill.by.origin.meeting')
    expect(originKey('dropped_off', undefined, true)).toBe('partner.fill.by.origin.dropped_off.f')
  })
})

describe('the pages’ choices', () => {
  const mine = line({ id: 'a', occurredAt: '2026-11-26T10:24:00.000Z' })
  const send = line({
    id: 's',
    action: 'subscription.sent_for_confirmation',
    occurredAt: '2026-11-26T10:26:00.000Z',
  })
  it('state 10 follows the session’s own filling only', () => {
    expect(sentToClient([mine, send], 'u-adviser')?.id).toBe('s')
    expect(sentToClient([mine, send], 'u-other')).toBe(undefined)
  })
  it('« Remplir pour le client » reads the session’s filling and core’s offer of the send', () => {
    const docs = [
      {
        id: 'd',
        category: 'source_of_funds',
        subscriptionId: 'o1',
        publishedAt: '2026-11-26T10:23:50.000Z',
        source: 'post',
      },
    ]
    const sub = { id: 'o1', actions: ['send_for_confirmation'] }
    expect(fillState(sub, [mine], docs, 'u-adviser')).toMatchObject({
      filled: { id: 'a' },
      evidence: { id: 'd' },
      origin: 'post',
      canSend: true,
    })
    expect(fillState({ ...sub, actions: [] }, [mine], docs, 'u-adviser').canSend).toBe(false)
    expect(fillState(sub, [mine], docs, 'u-other')).toMatchObject({
      filled: undefined,
      evidence: undefined,
    })
  })
})

describe('confirmedOn', () => {
  const holderLine = (over: Partial<HolderLine>): HolderLine =>
    ({
      ...line({}),
      action: 'file.submitted',
      subject: { type: 'investor_file', id: 'f1' },
      ...over,
    }) as HolderLine
  it('dates « Son dossier » by the newest confirmation of that file', () => {
    expect(
      confirmedOn(
        [
          holderLine({ occurredAt: '2026-11-20T09:00:00.000Z' }),
          holderLine({ occurredAt: '2026-11-21T09:00:00.000Z' }),
          holderLine({
            subject: { type: 'investor_file', id: 'f0' },
            occurredAt: '2026-11-22T09:00:00.000Z',
          }),
          holderLine({ action: 'file.updated', occurredAt: '2026-11-23T09:00:00.000Z' }),
        ],
        'f1',
      ),
    ).toBe('2026-11-21T09:00:00.000Z')
  })
})

describe('evidenceAsked', () => {
  it('follows core: asked under enhanced vigilance below the threshold too', () => {
    expect(
      evidenceAsked({
        amount: 3_000_000,
        sourceOfFundsEvidence: { asked: true, threshold: 10_000_000 },
      }),
    ).toEqual({ asked: true, threshold: 10_000_000 })
    expect(
      evidenceAsked({
        amount: 20_000_000,
        sourceOfFundsEvidence: { asked: false, threshold: 25_000_000 },
      }),
    ).toEqual({ asked: false, threshold: 25_000_000 })
  })
  it('reads the amount against the demonstration’s threshold when core gives nothing', () => {
    expect(evidenceAsked({ amount: 10_000_000 }).asked).toBe(true)
    expect(evidenceAsked({ amount: 9_999_999, sourceOfFundsEvidence: null }).asked).toBe(false)
  })
})
