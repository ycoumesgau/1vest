import { describe, expect, it } from 'vitest'
import type { Block, TimelineLine } from './core'
import { formatsOf } from './formats'
import {
  adviserLine,
  adviserNoteShown,
  adviserRow,
  adviserSending,
  channelRow,
  clientSince,
  depositOf,
  fromHistory,
  historyDetail,
  historyNotes,
  hitDecider,
  openOrders,
  ordersMark,
  paidIn,
  proposedRow,
  type RecordBlock,
  type RecordOrder,
  reviewIs,
  shownBlocks,
} from './holders'
import type { HolderLine, PositionLine } from './records'

const line = (file: Partial<NonNullable<HolderLine['file']>> | null): HolderLine => ({
  id: 'h',
  type: 'person',
  name: 'Personne',
  referent: null,
  file:
    file === null
      ? null
      : {
          id: 'f',
          status: 'approved',
          nextReviewAt: null,
          dueOn: null,
          due: null,
          overdue: false,
          ...file,
        },
})

const block = (kind: string): RecordBlock =>
  ({ id: kind, kind, status: 'up_to_date', source: 'holder' }) as unknown as Block

describe('BO-30, the review filter', () => {
  const today = '2026-11-30'
  it('keeps a review within 90 days, and not one after, nor a file not approved yet', () => {
    expect(reviewIs(line({ nextReviewAt: '2027-02-28' }), '90', today)).toBe(true)
    expect(reviewIs(line({ nextReviewAt: '2027-03-01' }), '90', today)).toBe(false)
    expect(reviewIs(line({ status: 'in_review', nextReviewAt: '2027-01-01' }), '90', today)).toBe(
      false,
    )
    expect(reviewIs(line(null), '90', today)).toBe(false)
  })
  it('keeps a late review as `core` says it, and everything without a filter', () => {
    expect(reviewIs(line({ overdue: true }), 'retard', today)).toBe(true)
    expect(reviewIs(line({ overdue: false }), 'retard', today)).toBe(false)
    expect(reviewIs(line(null), '', today)).toBe(true)
  })
})

describe('BO-31, the blocks shown', () => {
  const blocks = ['pep_status', 'bank_details', 'identity', 'contact'].map(block)
  it('hides the public-function block from whoever is not compliance', () => {
    expect(shownBlocks(blocks, ['middle_office']).some((b) => b.kind === 'pep_status')).toBe(false)
    expect(shownBlocks(blocks, ['compliance']).some((b) => b.kind === 'pep_status')).toBe(true)
    for (const roles of [['sales'], ['admin'], [], null, undefined])
      expect(shownBlocks(blocks, roles).some((b) => b.kind === 'pep_status')).toBe(false)
    expect(
      shownBlocks(blocks, ['middle_office', 'compliance']).some((b) => b.kind === 'pep_status'),
    ).toBe(true)
  })
  it('orders the blocks as the canvas does', () => {
    expect(shownBlocks(blocks, ['compliance']).map((b) => b.kind)).toEqual([
      'identity',
      'contact',
      'bank_details',
      'pep_status',
    ])
  })
})

const order = (o: Partial<RecordOrder>): RecordOrder => ({
  id: 's',
  reference: 'SOUS-2026-00042',
  status: 'under_review',
  ownerRole: 'middle_office',
  ownerUserId: null,
  amount: 2_000_000,
  currency: 'EUR',
  entryFeeBp: null,
  kidOpenedAt: '2026-11-10T10:00:00Z',
  declarationsAccepted: [{ key: 'k', userId: 'u', version: '1', acceptedAt: '2026-11-10' }],
  signedAt: '2026-11-10T18:05:00Z',
  createdAt: '2026-11-09T10:00:00Z',
  ...o,
})

describe('the orders of a record (D3 v94)', () => {
  it('an order taken from the history: issued, with no key document opened nor declaration', () => {
    const past = order({ status: 'units_issued', kidOpenedAt: null, declarationsAccepted: [] })
    expect(fromHistory(past)).toBe(true)
    expect(fromHistory(order({ status: 'units_issued' }))).toBe(false)
    expect(fromHistory(order({ status: 'units_issued', declarationsAccepted: [] }))).toBe(false)
    expect(fromHistory(order({ status: 'units_issued', kidOpenedAt: null }))).toBe(false)
    expect(fromHistory(order({ kidOpenedAt: null, declarationsAccepted: [] }))).toBe(false)
  })

  it('what an order paid in counts its entry fee', () => {
    expect(paidIn(order({ amount: 5_000_000, entryFeeBp: 300 }))).toBe(5_150_000)
    expect(paidIn(order({ amount: null }))).toBe(null)
    // Half a cent rounds up, as core's `feeOf` does: 1 000 010 cents at 5 %.
    expect(paidIn(order({ amount: 1_000_010, entryFeeBp: 500 }))).toBe(1_050_011)
  })

  it('the tab counts the orders under way: amber for the viewer’s team, blue otherwise', () => {
    const open = order({})
    const done = order({ id: 'd', status: 'units_issued', ownerRole: 'none' })
    const draft = order({ id: 'x', status: 'draft', ownerRole: 'initiator' })
    expect(openOrders([open, done, draft]).map((s) => s.id)).toEqual(['s'])
    expect(ordersMark([open, done], { roles: ['middle_office'] })).toEqual({ mine: true, count: 1 })
    expect(ordersMark([open, done], { roles: ['compliance'] })).toEqual({ mine: false, count: 1 })
    // An order given to one person is theirs, not their team's.
    const given = order({ ownerUserId: 'u2' })
    expect(ordersMark([given], { userId: 'u1', roles: ['middle_office'] })?.mine).toBe(false)
    expect(ordersMark([done], { roles: ['middle_office'] })).toBe(null)
  })

  it('« Client depuis »: the first investment of the positions', () => {
    const p = (on: string | null, fund: string) =>
      ({ firstInvestedOn: on, fund: { id: fund, name: fund, shortName: null } }) as PositionLine
    expect(clientSince([p('2021-07-15', 'QFC'), p('2017-05-15', 'CIP 10'), p(null, 'X')])).toEqual({
      on: '2017-05-15',
      fund: 'CIP 10',
    })
    expect(clientSince([])).toBe(null)
  })
})

describe("BO-41, « Dossier déposé le » and the adviser's note (D3 v100)", () => {
  const line = (over: Partial<TimelineLine>): TimelineLine => ({
    id: 'l',
    action: 'file.submitted',
    actorUserId: 'u-adviser',
    actorName: 'Benoît Lormel',
    actorSide: 'partner',
    onBehalfOfHolderId: 'h1',
    source: 'web',
    before: null,
    after: null,
    reason: null,
    occurredAt: '2026-11-08T09:00:00.000Z',
    ...over,
  })
  const sending = (over: Partial<TimelineLine>) =>
    line({ action: 'file.sent_to_holder', onBehalfOfHolderId: null, ...over })
  it("is the adviser's latest sending, « par son conseiller »", () => {
    const timeline = [
      sending({ occurredAt: '2026-11-02T09:00:00.000Z' }),
      sending({ occurredAt: '2026-11-08T09:00:00.000Z' }),
      sending({
        occurredAt: '2026-11-09T09:00:00.000Z',
        actorSide: 'staff',
        actorName: 'Sarah B.',
      }),
      line({ actorSide: 'investor', occurredAt: '2026-11-11T09:00:00.000Z' }),
    ]
    expect(depositOf(timeline)).toEqual({ at: '2026-11-08T09:00:00.000Z', byAdviser: true })
    expect(adviserSending(timeline)?.occurredAt).toBe('2026-11-08T09:00:00.000Z')
  })
  it('is else the latest submission, with no adviser named', () => {
    const timeline = [
      sending({ actorSide: 'staff' }),
      line({ actorSide: 'investor', occurredAt: '2026-11-01T09:00:00.000Z' }),
      line({ actorSide: 'investor', occurredAt: '2026-11-12T09:00:00.000Z' }),
      line({ action: 'file.read', occurredAt: '2026-11-20T09:00:00.000Z' }),
    ]
    expect(depositOf(timeline)).toEqual({ at: '2026-11-12T09:00:00.000Z', byAdviser: false })
    expect(adviserSending(timeline)).toBe(null)
    const update = line({ action: 'file.update_submitted', actorSide: 'staff' })
    expect(depositOf([update])?.byAdviser).toBe(false)
  })
  it('is none without a sending or a submission', () => {
    expect(depositOf([line({ action: 'file.read' })])).toBe(null)
    expect(depositOf(null)).toBe(null)
  })
  it("shows the note's section to compliance only, once the file went to the client", () => {
    const sent = { sentToHolderAt: '2026-11-08T09:00:00.000Z' }
    expect(adviserNoteShown(['compliance'], sent)).toBe(true)
    expect(adviserNoteShown(['middle_office', 'compliance'], sent)).toBe(true)
    for (const roles of [['middle_office'], ['sales'], ['admin'], [], null])
      expect(adviserNoteShown(roles, sent)).toBe(false)
    expect(adviserNoteShown(['compliance'], { sentToHolderAt: null })).toBe(false)
  })
})

describe('BO-43, who set a match aside (D3 v104)', () => {
  const line = (over: Partial<TimelineLine>): TimelineLine => ({
    id: 'l',
    action: 'screening.cleared',
    actorUserId: 'u-ik',
    actorName: 'Isabelle Kerjean',
    actorSide: 'staff',
    onBehalfOfHolderId: null,
    source: 'in_app',
    before: null,
    after: { hitId: 'h1' },
    reason: 'Homonyme',
    occurredAt: '2026-11-12T08:27:00.000Z',
    ...over,
  })
  it('is the decision line that names the match', () => {
    const got = hitDecider(
      [
        line({
          after: { hitId: 'h2' },
          actorName: 'Autre',
          occurredAt: '2026-11-13T08:00:00.000Z',
        }),
        line({ action: 'file.read', occurredAt: '2026-11-14T08:00:00.000Z' }),
        line({}),
      ],
      'h1',
    )
    expect(got).toEqual({ name: 'Isabelle Kerjean', at: '2026-11-12T08:27:00.000Z' })
    expect(hitDecider([line({ action: 'screening.confirmed' })], 'h1')?.name).toBe(
      'Isabelle Kerjean',
    )
    expect(hitDecider([line({})], 'h3')).toBe(null)
    expect(hitDecider(null, 'h1')).toBe(null)
  })
})

describe('her « Être mis en relation » requests in the record history (#278)', () => {
  const fr = formatsOf('fr').say
  const en = formatsOf('en').say
  const request = {
    type: 'adviser_introduction' as const,
    id: 'i-1',
    status: 'closed',
    fund: { name: '1vest Capital Europe 3', shortName: 'VCE 3' },
  }
  it('says where the request comes from, not « Dossier investisseur » (D3 v129)', () => {
    // The class once `core` serves it (after #344); the fund's page alone before.
    expect(historyDetail(request, fr)).toBe('Depuis la page de VCE 3')
    expect(historyDetail({ ...request, shareClass: { code: 'A' } }, fr)).toBe(
      'Depuis la page de VCE 3, part\u00a0A',
    )
    expect(historyDetail({ ...request, shareClass: { code: 'A' } }, en)).toBe(
      'From the page of VCE 3, class\u00a0A',
    )
    expect(
      historyDetail({ ...request, fund: { name: 'VYO', shortName: null }, shareClass: null }, fr),
    ).toBe('Depuis la page de VYO')
    // Asked from « Mon conseiller » (INV-102): no fund to name, and no crash.
    expect(historyDetail({ ...request, fund: null }, fr)).toBe(
      'Depuis «\u00a0Mon conseiller\u00a0», sans fonds',
    )
    expect(historyDetail({ type: 'investor_file', id: 'f', version: 1 }, fr)).toBe(
      'Dossier investisseur',
    )
    // Her contact request closed by the middle office (BO-26, core #294).
    expect(historyDetail({ type: 'task', id: 't', kind: 'assisted_contact' }, fr)).toBe(
      'Demande de contact',
    )
  })
  it('names the adviser proposed on its own line, with the request and the firm told', () => {
    const proposed = (after: Record<string, unknown> | null) => ({
      action: 'introduction.proposed',
      after,
      subject: request,
    })
    expect(
      proposedRow(
        proposed({ adviserName: 'Benoît Lormel', firmName: 'Cabinet Lormel Conseil' }),
        fr,
        true,
      ),
    ).toEqual({
      event: 'Conseiller proposé\u00a0: Benoît Lormel',
      href: '/mises-en-relation/i-1',
      link: 'Mise en relation',
      told: '. Cabinet Lormel Conseil prévenu',
    })
    expect(
      proposedRow(proposed({ adviserName: 'Benoît Lormel', firmName: null }), en, true),
    ).toEqual({
      event: 'Adviser proposed: Benoît Lormel',
      href: '/mises-en-relation/i-1',
      link: 'Introduction',
      told: null,
    })
    // core gives an empty firm name when it cannot find the firm: no « prévenu ».
    expect(
      proposedRow(proposed({ adviserName: 'Benoît Lormel', firmName: '' }), fr, true)?.told,
    ).toBe(null)
    // Before `core` names them (after #344), or when it cannot find the adviser: the event's own
    // words, and still the link to the request, whose id is served today.
    for (const after of [
      { adviserUserId: 'u-1' },
      null,
      { adviserName: '', firmName: 'Cabinet Lormel Conseil' },
      { adviserName: null },
    ]) {
      const row = proposedRow(proposed(after), fr, true)
      expect(row?.event).toBe(null)
      expect(row?.href).toBe('/mises-en-relation/i-1')
      expect(row?.link).toBe('Mise en relation')
    }
    // Only sales open a request: any other reader gets the words, not a link to a 404.
    const other = proposedRow(proposed({ adviserName: 'Benoît Lormel' }), fr, false)
    expect(other?.href).toBe(null)
    expect(other?.link).toBe('Mise en relation')
    // Another line, or another subject: no row of its own.
    expect(
      proposedRow(
        { ...proposed({ adviserName: 'Benoît Lormel' }), action: 'introduction.closed' },
        fr,
        true,
      ),
    ).toBe(null)
    expect(
      proposedRow(
        {
          action: 'introduction.proposed',
          after: { adviserName: 'Benoît Lormel' },
          subject: { type: 'investor_file', id: 'f', version: 1 },
        },
        fr,
        true,
      ),
    ).toBe(null)
  })
  it('says under a history with her requests where they come from, and that she never sees it', () => {
    const order = {
      subject: {
        type: 'subscription' as const,
        id: 's',
        reference: 'SOUS-1',
        fund: { name: 'VYO', shortName: 'VYO' },
      },
    }
    // D3 BO-31-historique: who acted, and the lock for any reader but compliance.
    expect(historyNotes([order], true, false)).toEqual({
      info: 'bo.rec.history.note',
      lock: 'bo.rec.history.reserved',
    })
    expect(historyNotes([order], true, true).lock).toBe(null)
    // D3 v129 `BO-31-historique-relation`: a request in the history changes both notes.
    const notes = historyNotes([order, { subject: request }], true, true)
    expect(
      fr(notes.info).includes('«\u00a0Depuis «\u00a0Mon conseiller\u00a0», sans fonds\u00a0»'),
    ).toBe(true)
    expect(fr(notes.lock ?? '')).toBe(
      'La cliente ne voit jamais cet historique. Elle voit ses demandes et l’état de ses souscriptions, dans son espace.',
    )
    expect(en(historyNotes([{ subject: request }], false, false).lock ?? '')).toBe(
      'The client never sees this history. He sees his requests and the status of his subscriptions, in his space.',
    )
  })
  // The actions core writes on a request (introductions service): each has its words.
  it.each([
    'holder.adviser_requested',
    'introduction.proposed',
    'introduction.invited',
    'introduction.accepted',
    'introduction.declined',
    'introduction.closed',
    'task.done',
  ])('%s has a text in both languages', (action) => {
    const key = `bo.event.${action.replace(/\./g, '_')}`
    expect(fr(key).length > 0).toBe(true)
    expect(en(key).length > 0).toBe(true)
  })
})

describe('BO-31 « Conseiller » of a direct client (D3 v137 `BO-31-conseiller-etats`)', () => {
  const R = {
    requestedAt: '2026-11-12T07:52:00Z',
    proposedAt: '2026-11-12T08:46:00Z',
    adviserName: 'Benoît Lormel',
    firmName: 'Lormel Conseil',
    statusAt: null,
  }
  const at = '2026-11-14T10:00:00Z'
  it('says her latest request with the day of its status (D3 v137)', () => {
    expect([
      // Core's day of each status: the request's, then the proposal's (`latestRequestOf`).
      adviserLine(
        { ...R, status: 'requested', proposedAt: null, adviserName: null, statusAt: R.requestedAt },
        true,
      ),
      adviserLine({ ...R, status: 'proposed', statusAt: R.proposedAt }, true),
      adviserLine({ ...R, status: 'invited', statusAt: '2026-11-13T09:00:00Z' }, true),
      adviserLine({ ...R, status: 'invited', statusAt: '2026-11-13T09:00:00Z' }, false),
      adviserLine({ ...R, status: 'declined', statusAt: at }, true),
      adviserLine({ ...R, status: 'closed', statusAt: at }, true),
    ]).toEqual([
      { adviser: null, key: 'bo.rec.adviser.requested', vars: { date: R.requestedAt } },
      { adviser: null, key: 'bo.rec.adviser.proposed', vars: { date: R.proposedAt } },
      {
        adviser: null,
        key: 'bo.rec.adviser.invited.f',
        vars: { date: '2026-11-13T09:00:00Z', name: 'Benoît Lormel' },
      },
      {
        adviser: null,
        key: 'bo.rec.adviser.invited',
        vars: { date: '2026-11-13T09:00:00Z', name: 'Benoît Lormel' },
      },
      { adviser: null, key: 'bo.rec.adviser.declined', vars: { date: at } },
      { adviser: null, key: 'bo.rec.adviser.closed', vars: { date: at } },
    ])
  })
  it('says the day core serves, never the request’s or the proposal’s in its place', () => {
    expect(adviserLine({ ...R, status: 'proposed', statusAt: at }, true).vars?.date).toBe(at)
    expect(adviserLine({ ...R, status: 'proposed' }, true)).toEqual({ adviser: null })
  })
  it('says « Aucun » alone with no request, or without the day or names a state needs', () => {
    const none = { adviser: null }
    expect([
      adviserLine(null, true),
      adviserLine(undefined, true),
      adviserLine({ ...R, status: 'closed' }, true),
      adviserLine({ ...R, status: 'invited', statusAt: at, adviserName: null }, true),
      // Accepted, and no firm now: no adviser, whatever the request says.
      adviserLine({ ...R, status: 'accepted', statusAt: at }, true),
      adviserLine({ ...R, status: 'unknown', statusAt: at }, true),
    ]).toEqual([none, none, none, none, none, none])
  })
  it('is a direct client’s row only', () => {
    const request = { ...R, status: 'proposed', statusAt: R.proposedAt }
    expect([
      adviserRow({ channelOfOrigin: 'direct', adviserRequest: null }, true),
      adviserRow({ channelOfOrigin: 'advised', adviserRequest: request }, true),
      adviserRow({ channelOfOrigin: 'institutional', adviserRequest: request }, true),
    ]).toEqual([{ adviser: null }, null, null])
  })
  it('says her adviser now once she has a firm, not her latest request (D3 v137 « Acceptée »)', () => {
    // She accepted a firm; her other request, on another fund and with another firm proposed, was
    // closed and is the latest. Each source has its own values, so the row cannot read the wrong one.
    const closedAt = '2026-11-13T09:00:00Z'
    const joinedAt = '2026-11-20T09:00:00Z'
    const direct = {
      channelOfOrigin: 'direct',
      adviserRequest: {
        ...R,
        firmName: 'Hélianthe Patrimoine',
        status: 'closed',
        statusAt: closedAt,
      },
      adviserFirm: { name: 'Lormel Conseil' },
      referent: { name: 'Claire Vasseur' },
      adviserSince: joinedAt,
    }
    expect([
      adviserRow(direct, true),
      adviserRow({ ...direct, referent: null }, true),
      adviserRow({ ...direct, referent: null, adviserSince: null }, true),
      adviserRow({ ...direct, adviserSince: null }, true),
      adviserRow({ ...direct, adviserFirm: null }, true),
    ]).toEqual([
      {
        adviser: 'Claire Vasseur',
        key: 'bo.rec.adviser.accepted',
        vars: { date: joinedAt, firm: 'Lormel Conseil' },
      },
      // No referent: « Aucun » over her firm and day (design thread, v140 rules).
      {
        adviser: null,
        key: 'bo.rec.adviser.accepted',
        vars: { date: joinedAt, firm: 'Lormel Conseil' },
      },
      { adviser: 'Lormel Conseil' },
      { adviser: 'Claire Vasseur' },
      { adviser: null, key: 'bo.rec.adviser.closed', vars: { date: closedAt } },
    ])
  })
  it('says « Conseillé », direct until the day she joined, once she has a firm (D3 v140)', () => {
    const joined = {
      channelOfOrigin: 'direct',
      adviserFirm: { name: 'Lormel Conseil' },
      adviserSince: at,
    }
    expect([
      channelRow(joined, true),
      channelRow(joined, false),
      channelRow({ ...joined, adviserSince: null }, true),
      channelRow({ ...joined, adviserFirm: null }, true),
      channelRow({ ...joined, channelOfOrigin: 'advised' }, true),
    ]).toEqual([
      { channel: 'advised', key: 'bo.rec.channel.direct.until.f', date: at },
      { channel: 'advised', key: 'bo.rec.channel.direct.until', date: at },
      { channel: 'advised' },
      { channel: 'direct' },
      { channel: 'advised' },
    ])
    const say = formatsOf('fr').say
    expect([
      say('bo.rec.channel.direct.until.f', { date: '14/11/2026' }),
      say('bo.rec.channel.direct.until', { date: '14/11/2026' }),
      formatsOf('en').say('bo.rec.channel.direct.until.f', { date: '14/11/2026' }),
      formatsOf('en').say('bo.rec.channel.direct.until', { date: '14/11/2026' }),
    ]).toEqual([
      'Directe jusqu’au 14/11/2026',
      'Direct jusqu’au 14/11/2026',
      'Direct until 14/11/2026',
      'Direct until 14/11/2026',
    ])
  })
  it('says it in both languages', () => {
    const fr = formatsOf('fr').say
    const en = formatsOf('en').say
    const d = '14/11/2026'
    expect([
      fr('bo.rec.adviser'),
      fr('bo.rec.adviser.none'),
      fr('bo.rec.adviser.requested', { date: d }),
      fr('bo.rec.adviser.proposed', { date: d }),
      fr('bo.rec.adviser.invited.f', { date: d, name: 'Benoît Lormel' }),
      fr('bo.rec.adviser.invited', { date: d, name: 'Benoît Lormel' }),
      fr('bo.rec.adviser.accepted', { date: d, firm: 'Lormel Conseil' }),
      fr('bo.rec.adviser.declined', { date: d }),
      fr('bo.rec.adviser.closed', { date: d }),
    ]).toEqual([
      'Conseiller',
      'Aucun',
      'Mise en relation demandée le 14/11/2026',
      'Mise en relation proposée le 14/11/2026',
      'Invitée par Benoît Lormel le 14/11/2026',
      'Invité par Benoît Lormel le 14/11/2026',
      'Lormel Conseil, depuis le 14/11/2026',
      'Invitation déclinée le 14/11/2026',
      'Demande close sans suite le 14/11/2026',
    ])
    expect([
      en('bo.rec.adviser'),
      en('bo.rec.adviser.none'),
      en('bo.rec.adviser.requested', { date: d }),
      en('bo.rec.adviser.proposed', { date: d }),
      en('bo.rec.adviser.invited.f', { date: d, name: 'Benoît Lormel' }),
      en('bo.rec.adviser.invited', { date: d, name: 'Benoît Lormel' }),
      en('bo.rec.adviser.accepted', { date: d, firm: 'Lormel Conseil' }),
      en('bo.rec.adviser.declined', { date: d }),
      en('bo.rec.adviser.closed', { date: d }),
    ]).toEqual([
      'Adviser',
      'None',
      'Introduction requested on 14/11/2026',
      'Introduction proposed on 14/11/2026',
      'Invited by Benoît Lormel on 14/11/2026',
      'Invited by Benoît Lormel on 14/11/2026',
      'Lormel Conseil, since 14/11/2026',
      'Invitation declined on 14/11/2026',
      'Request closed with no follow-up on 14/11/2026',
    ])
  })
})
