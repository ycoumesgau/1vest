import { describe, expect, it } from 'vitest'
import type { OutboxRow } from './delivery'
import { instantOf, logLine } from './log'

const NOW = new Date('2026-11-30T17:40:00Z')
const minutes = (n: number) => new Date(NOW.getTime() + n * 60_000)

const row = (over: Partial<OutboxRow>): OutboxRow => ({
  id: '00000000-0000-4000-8000-000000000001',
  channel: 'email',
  recipientUserId: null,
  recipientAddress: 'demo.mailbox+client1@example.test',
  template: 'notice.E6',
  persona: 'client1',
  sendingApp: 'investor',
  params: { locale: 'fr' },
  notificationId: null,
  status: 'pending',
  attempts: 1,
  lastError: 'smtp_connection',
  providerMessageId: null,
  sentAt: null,
  notBefore: minutes(1),
  visitorId: null,
  journeyRunId: null,
  createdAt: minutes(-10),
  ...over,
})

const retry = (over: Partial<OutboxRow>) => logLine(row(over), undefined, null, NOW).retry

describe('the retry of a message waiting to be sent (BO-92, D3 v116 `-attente`)', () => {
  it('says when the last try failed, when the next is due, and which try of how many', () => {
    // Failed a minute ago, on its first try: paused 2 minutes (`backoffMinutes(1)`).
    expect(retry({})).toEqual({ failedAt: minutes(-1), nextAt: minutes(1), attempt: 2, of: 3 })
    // Failed on its second try: paused 4 minutes.
    expect(retry({ attempts: 2, notBefore: minutes(3) })).toEqual({
      failedAt: minutes(-1),
      nextAt: minutes(3),
      attempt: 3,
      of: 3,
    })
  })

  it('is none while a run holds the message: its lease is longer than any pause', () => {
    // Claimed a minute ago for its second try: 15 minutes of lease, the first failure kept.
    expect(retry({ attempts: 2, notBefore: minutes(14) })).toBeNull()
  })

  it('is none on the last try, under way or stopped: no run tries it again', () => {
    expect(retry({ attempts: 3, notBefore: minutes(3) })).toBeNull()
    expect(retry({ attempts: 3, notBefore: minutes(-5) })).toBeNull()
  })

  it('is none once its pause is over: the next try waits for a run, at no time that can be said', () => {
    expect(retry({ notBefore: minutes(-1) })).toBeNull()
    expect(retry({ attempts: 2, notBefore: NOW })).toBeNull()
  })

  it('is none for a message that never failed, or that is no longer waiting', () => {
    expect(retry({ lastError: null })).toBeNull()
    expect(retry({ attempts: 0 })).toBeNull()
    expect(retry({ notBefore: null })).toBeNull()
    expect(retry({ status: 'failed' })).toBeNull()
    expect(retry({ status: 'held', lastError: 'outside_demo_mailbox' })).toBeNull()
  })
})

describe('a time of the log’s filters (`since`, `until`)', () => {
  it('is an ISO time with its offset, within years Postgres holds', () => {
    const cases = [
      ['2026-11-29T23:00:00.000Z', true],
      ['2026-11-29T23:00:00Z', true],
      ['2026-11-29T23:00+01:00', true],
      ['2026-11-29', false],
      ['2026-11-29T23:00:00', false],
      ['1', false],
      ['hier', false],
      ['-100000-01-01T00:00:00Z', false],
      ['+275760-09-13T00:00:00.000Z', false],
      ['0001-01-01T00:00:00Z', false],
      ['2026-13-40T00:00:00Z', false],
    ] as const
    expect(cases.map(([text]) => instantOf(text) !== undefined)).toEqual(cases.map(([, ok]) => ok))
    expect(instantOf('2026-11-29T23:00:00.000Z')?.toISOString()).toBe('2026-11-29T23:00:00.000Z')
  })
})

describe('the parameters the log shows (BO-92)', () => {
  it('never names, for an invitation, the adviser, the firm or the people E2 and E4 write', () => {
    const params = {
      locale: 'fr',
      validDays: '14',
      sentAt: '2026-11-26T08:42:00.000Z',
      sealed: 'x',
      adviser: 'Nadia Ferrand',
      firm: 'Hélianthe Patrimoine',
      adviserCivility: 'Mme',
      invitee: 'Aurèle Vintrac',
      inviter: 'Nadia Ferrand',
      firmRole: 'adviser',
    }
    expect(
      ['invitation.E2', 'invitation.E4'].map((template) =>
        Object.keys(logLine(row({ template, params }), undefined).params).sort(),
      ),
    ).toEqual([
      ['locale', 'sentAt', 'validDays'],
      ['locale', 'sentAt', 'validDays'],
    ])
  })
})
