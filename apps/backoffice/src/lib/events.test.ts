import { describe, expect, it } from 'vitest'
import {
  amountLabel,
  amountOfInput,
  dayOfInput,
  daysTo,
  type FundEvent,
  nameOf,
  parisToday,
  stateLine,
  unitsOf,
  whenLine,
} from './events'
import { formatsOf, short } from './formats'

// BO-82 « Échéances » (D3 v145 `BO-82-*`): what the person types, and how each event reads.
const fr = { ...formatsOf('fr'), me: null }
const meAs = (id: string) => ({ ...fr, me: { user: { id } } }) as unknown as typeof fr

const event = (over: Partial<FundEvent> = {}): FundEvent => ({
  id: 'e-1',
  fund: { id: 'f-1', name: '1vest Capital Europe 3', shortName: 'VCE 3' },
  shareClass: { id: 'c-1', code: 'A' },
  kind: 'distribution',
  status: 'announced',
  announcedOn: '2026-11-20',
  dueDate: '2026-12-15',
  amount: null,
  example: true,
  holders: null,
  total: null,
  currency: 'EUR',
  open: 0,
  late: 0,
  cancelReason: null,
  concerned: 4,
  payments: 0,
  settled: 0,
  createdBy: { id: 'u-1', name: 'Sarah Bellanger' },
  cancelledAt: null,
  ...over,
})

describe('amountOfInput', () => {
  it('reads an amount per unit as core does, to six decimals', () => {
    expect(amountOfInput('distribution', '100,50')).toEqual({
      basis: 'per_unit',
      perUnit: '100.50',
    })
    expect(amountOfInput('distribution', '1.1234567')).toBe(null)
    expect(amountOfInput('distribution', '0')).toBe(null)
    expect(amountOfInput('distribution', 'abc')).toBe(null)
  })
  it("reads a call's share as basis points of each commitment, at most 100 %", () => {
    expect(amountOfInput('capital_call', '10')).toEqual({
      basis: 'commitment_share',
      commitmentShareBp: 1000,
    })
    expect(amountOfInput('capital_call', '12,5')).toEqual({
      basis: 'commitment_share',
      commitmentShareBp: 1250,
    })
    expect(amountOfInput('capital_call', '100.01')).toBe(null)
    expect(amountOfInput('capital_call', '0')).toBe(null)
  })
  it('gives an assembly no amount', () => {
    expect(amountOfInput('assembly', '10')).toBe(null)
  })
})

describe('dayOfInput', () => {
  it('reads « JJ/MM/AAAA » as an ISO day, and refuses a day the calendar lacks', () => {
    expect(dayOfInput('15/12/2026')).toBe('2026-12-15')
    expect(dayOfInput('1/2/2027')).toBe('2027-02-01')
    expect(dayOfInput('31/02/2027')).toBe(null)
    expect(dayOfInput('2026-12-15')).toBe(null)
    expect(dayOfInput('')).toBe(null)
  })
})

describe('amountLabel', () => {
  it('says the amount per unit, the share, « Sans montant » or « Montant à confirmer »', () => {
    expect(amountLabel(event({ amount: { basis: 'per_unit', perUnit: '50' } }), fr)).toBe(
      fr.say('bo.ev.amount.perUnit', { amount: '50,00 €' }),
    )
    const call = event({
      kind: 'capital_call',
      amount: { basis: 'commitment_share', commitmentShareBp: 1000 },
    })
    expect(amountLabel(call, fr)).toContain('10')
    expect(amountLabel(event({ kind: 'assembly' }), fr)).toBe(fr.say('bo.ev.amount.none'))
    expect(amountLabel(event(), fr)).toBe(fr.say('bo.ev.amount.toConfirm'))
  })
})

describe('days', () => {
  it('counts whole days, negative when past', () => {
    expect(daysTo('2026-12-15', '2026-12-01')).toBe(14)
    expect(daysTo('2026-11-24', '2026-12-01')).toBe(-7)
  })
  it("gives today's day in Paris, past midnight there and not yet in UTC", () => {
    expect(parisToday(new Date('2026-11-30T23:30:00Z'))).toBe('2026-12-01')
  })
  it('says when, by the kind', () => {
    expect(whenLine(event(), '2026-12-15', fr)).toBe(fr.say('bo.ev.when.today'))
    expect(whenLine(event(), '2026-12-01', fr)).toBe(fr.say('bo.ev.when.in', { n: 14 }))
    expect(whenLine(event(), '2026-12-16', fr)).toBe(fr.say('bo.ev.when.past.one', { n: 1 }))
    expect(whenLine(event({ kind: 'assembly' }), '2026-12-17', fr)).toBe(
      fr.say('bo.ev.when.ago', { n: 2 }),
    )
  })
})

describe('stateLine', () => {
  const today = '2026-12-01'
  it('names who announced it, the session by its name too (D3 v156 14)', () => {
    expect(stateLine(event(), today, fr, short)).toBe(
      fr.say('bo.ev.line.announced.by', { date: '20/11/2026', name: short('Sarah Bellanger') }),
    )
    expect(stateLine(event(), today, meAs('u-1'), short)).toBe(
      fr.say('bo.ev.line.announced.by', { date: '20/11/2026', name: short('Sarah Bellanger') }),
    )
    expect(stateLine(event({ createdBy: null }), today, fr, short)).toBe(
      fr.say('bo.ev.line.announced', { date: '20/11/2026' }),
    )
  })
  it('says what waits on a confirmed event: late first, then settled or to send', () => {
    const call = event({ kind: 'capital_call', status: 'confirmed', payments: 3 })
    expect(stateLine({ ...call, late: 1, settled: 1 }, today, fr, short)).toBe(
      fr.say('bo.ev.line.late.one', { n: 1 }),
    )
    expect(stateLine({ ...call, settled: 1 }, today, fr, short)).toBe(
      fr.say('bo.ev.line.settled.one', { n: 1, of: 3 }),
    )
    expect(stateLine(call, today, fr, short)).toBe(fr.say('bo.ev.line.settled.none', { of: 3 }))
    expect(stateLine(event({ status: 'confirmed', open: 4 }), today, fr, short)).toBe(
      fr.say('bo.ev.line.toSend', { n: 4 }),
    )
  })
  it('asks to hold an assembly from its day on, and says a cancellation', () => {
    const assembly = event({ kind: 'assembly', dueDate: '2026-11-28' })
    expect(stateLine(assembly, today, fr, short)).toBe(fr.say('bo.ev.line.toHold'))
    // From its day on, as `core` allows it to be held (D3 v156 draws no « Clore » before it).
    expect(stateLine({ ...assembly, dueDate: today }, today, fr, short)).toBe(
      fr.say('bo.ev.line.toHold'),
    )
    expect(
      stateLine(
        event({ status: 'cancelled', cancelledAt: '2026-10-26T10:00:00.000Z' }),
        today,
        fr,
        short,
      ),
    ).toBe(fr.say('bo.ev.line.cancelled', { date: '26/10/2026' }))
  })
})

describe('names and units', () => {
  it('names a cancelled event apart, for a link read aloud', () => {
    expect(nameOf(event({ status: 'cancelled' }), fr)).not.toBe(nameOf(event(), fr))
  })
  it('reads units over their decimals, none as zero', () => {
    expect(unitsOf(126_023, 3)).toBe(126.023)
    expect(unitsOf(null, 3)).toBe(0)
  })
})
