import { describe, expect, it } from 'vitest'
import {
  proposedContents,
  proposedReceived,
  proposedSentAt,
  proposedTaxNotice,
  type ReceivedSituation,
} from './received-reading'

/**
 * What helps the back office check a received piece (BO-21-saisir): the hour it was sent, the
 * sentences quoted, a tax notice's years, what the piece holds, the identity piece's sides.
 */
const NOW = new Date('2026-12-01T10:00:00Z')

/** A situation read, its other fields none. */
const situationOf = (s: Partial<ReceivedSituation>): ReceivedSituation => ({
  professionalStatus: null,
  profession: null,
  sector: null,
  company: null,
  incomeBand: null,
  netWealthBand: null,
  financialAssetsBand: null,
  debtServiceBand: null,
  sourceOfFunds: [],
  sourceOfFundsDetail: null,
  ...s,
})

describe('the instant a message was sent', () => {
  it.each([
    // No offset written: Paris', in winter and in summer.
    ['2026-11-12', '09:02', null, '2026-11-12T09:02:00+01:00'],
    ['2026-07-01', '9h02', null, '2026-07-01T09:02:00+02:00'],
    // An offset written is kept as written.
    ['2026-11-12', '09:02', '+0000', '2026-11-12T09:02:00+00:00'],
    ['2026-11-12', '09:02', 'GMT-5', '2026-11-12T09:02:00-05:00'],
    ['2026-11-12', '09:02', 'UTC', '2026-11-12T09:02:00+00:00'],
    ['2026-11-12', '18:30', '+05:30', '2026-11-12T18:30:00+05:30'],
    // Zones go from -12:00 to +14:00.
    ['2026-11-12', '09:02', '+14:00', '2026-11-12T09:02:00+14:00'],
    ['2026-11-12', '09:02', '-12:00', '2026-11-12T09:02:00-12:00'],
    // Paris' on the days the clocks change: the offset in force at the hour read.
    ['2026-03-29', '01:30', null, '2026-03-29T01:30:00+01:00'],
    ['2026-03-29', '03:30', null, '2026-03-29T03:30:00+02:00'],
    ['2026-10-25', '01:30', null, '2026-10-25T01:30:00+02:00'],
    ['2026-10-25', '03:30', null, '2026-10-25T03:30:00+01:00'],
  ])('reads %s at %s (%s) as %s', (day, time, offset, at) => {
    expect(proposedSentAt(day, time, offset, NOW)).toBe(at)
  })

  it.each([
    // No day kept, no hour, an hour that is none, or an instant still to come.
    [null, '09:02'],
    ['2026-11-12', null],
    ['2026-11-12', '24:00'],
    ['2026-11-12', '09:60'],
    ['2026-11-12', 'le matin'],
    ['2026-12-01', '12:00'],
  ])('proposes none for %s at %s', (day, time) => {
    expect(proposedSentAt(day, time, null, NOW)).toBeNull()
  })

  it.each([
    '+25:00',
    '+14:01',
    '+14:59',
    '-12:30',
    '+09:60',
    // Written but not understood: Paris' would be wrong by as much.
    'EST',
  ])('proposes none for an offset written as %s', (offset) => {
    expect(proposedSentAt('2026-11-12', '09:02', offset, NOW)).toBeNull()
  })

  it('takes an hour of today already passed', () => {
    expect(proposedSentAt('2026-12-01', '10:59', null, NOW)).toBe('2026-12-01T10:59:00+01:00')
  })
})

describe('a tax notice’s years', () => {
  it.each([
    [
      { noticeYear: 2026, incomeYear: 2025 },
      { noticeYear: 2026, incomeYear: 2025 },
    ],
    // The income taxed comes before the notice: a later one is misread.
    [
      { noticeYear: 2025, incomeYear: 2025 },
      { noticeYear: 2025, incomeYear: null },
    ],
    // A year to come, or out of any notice's range, is none.
    [
      { noticeYear: 2027, incomeYear: 2025 },
      { noticeYear: null, incomeYear: 2025 },
    ],
    [{ noticeYear: 1989, incomeYear: null }, null],
    // No notice taxes this year's income yet, notice read or not.
    [{ noticeYear: null, incomeYear: 2026 }, null],
    [
      { noticeYear: null, incomeYear: 2025 },
      { noticeYear: null, incomeYear: 2025 },
    ],
    [{ noticeYear: 2025.5, incomeYear: null }, null],
    [{ noticeYear: null, incomeYear: null }, null],
    [null, null],
  ])('proposes %j as %j', (read, kept) => {
    expect(proposedTaxNotice(read, '2026-12-01')).toEqual(kept)
  })
})

describe('what a piece holds', () => {
  it('keeps a count of pages and the parts of the list, once each', () => {
    expect(
      proposedContents({ pageCount: 2, parts: ['letter', 'invoice', 'letter', 'postcard'] }),
    ).toEqual({ pageCount: 2, parts: ['letter', 'invoice'] })
    for (const pageCount of [0, 501, 1.5, null]) {
      expect(proposedContents({ pageCount, parts: null })).toEqual({ pageCount: null, parts: [] })
    }
    expect(proposedContents({ pageCount: 500 }).pageCount).toBe(500)
    expect(proposedContents(null)).toEqual({ pageCount: null, parts: [] })
  })
})

describe('the sentences quoted, and the identity piece’s sides', () => {
  const said = 'Je suis à la retraite depuis le 1er novembre.'
  const origin = 'Mon patrimoine vient de la vente de mon cabinet.'

  it('quotes a sentence by a value read, trimmed, up to 300 characters', () => {
    const read = proposedReceived(
      {
        sentOn: null,
        address: null,
        situation: situationOf({ professionalStatus: 'retired', sourceOfFunds: ['business_sale'] }),
        quotes: { situation: `  ${said}  `, origin: 'x'.repeat(300) },
      },
      NOW,
    )
    expect(read.quotes).toEqual({ situation: said, origin: 'x'.repeat(300) })
  })

  it('quotes the sentence as written, never cut', () => {
    const quotes = (origin: string) =>
      proposedReceived(
        {
          sentOn: null,
          address: null,
          situation: situationOf({ sourceOfFunds: ['savings'] }),
          quotes: { origin },
        },
        NOW,
      ).quotes.origin
    expect([quotes('Mon  épargne,\nsur vingt ans.'), quotes('x'.repeat(301))]).toEqual([
      'Mon  épargne,\nsur vingt ans.',
      null,
    ])
  })

  it('quotes nothing a value read does not stand by', () => {
    // No situation read: neither sentence. The origins alone: the origin's only.
    expect(
      proposedReceived({ sentOn: null, address: null, quotes: { situation: said, origin } }, NOW)
        .quotes,
    ).toEqual({ situation: null, origin: null })
    expect(
      proposedReceived(
        {
          sentOn: null,
          address: null,
          situation: situationOf({ sourceOfFundsDetail: 'La vente de son cabinet.' }),
          quotes: { situation: said, origin },
        },
        NOW,
      ).quotes,
    ).toEqual({ situation: null, origin })
    expect(
      proposedReceived(
        {
          sentOn: null,
          address: null,
          situation: situationOf({ professionalStatus: 'retired' }),
          quotes: { situation: '   ', origin },
        },
        NOW,
      ).quotes,
    ).toEqual({ situation: null, origin: null })
  })

  it('gives the sides of an identity piece read, of the list only', () => {
    const identity = (sides: string | null) =>
      proposedReceived(
        {
          sentOn: null,
          address: null,
          identity: {
            type: 'identity_card',
            number: 'X4RTBPFW4',
            issuedOn: null,
            expiresOn: null,
            issuingCountry: null,
            civility: null,
            lastName: null,
            firstNames: null,
            birthDate: null,
            birthPlace: null,
            birthCountry: null,
            nationality: null,
            sides,
          },
        },
        NOW,
      ).identity
    expect([identity('both')?.sides, identity('front')?.sides, identity('edge')?.sides]).toEqual([
      'both',
      'front',
      null,
    ])
  })

  it('gives the hour as an instant beside the day, never past the day kept', () => {
    const at = (sentOn: string, sentTime: string) =>
      proposedReceived({ sentOn, sentTime, address: null }, NOW)
    expect([at('2026-11-12', '09:02').sentAt, at('2026-11-31', '09:02').sentAt]).toEqual([
      '2026-11-12T09:02:00+01:00',
      null,
    ])
  })
})
