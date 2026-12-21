import { describe, expect, it } from 'vitest'
import type { OutboxRow } from '../domain/outbox/delivery'
import { ComposeError, composeEmail, subjectKeyOf } from './compose'

/** BO-51 « Contrôler par sondage »: the e-mail to the firm's heads (D2 v196, state 12). */
const deps = {
  secret: 'a-test-secret-of-at-least-thirty-two-characters',
  portalUrls: {
    investor: 'https://investor.example.test',
    partner: 'https://partner.example.test',
    backoffice: 'https://backoffice.example.test',
  },
  template: async () => null,
}

const row = (params: Record<string, string>, over: Partial<OutboxRow> = {}): OutboxRow => ({
  id: '00000000-0000-4000-8000-000000000002',
  channel: 'email',
  visitorId: null,
  journeyRunId: null,
  recipientUserId: null,
  recipientAddress: 'demo.mailbox+adviser-admin@example.test',
  template: 'spot_check',
  persona: 'adviser-admin',
  sendingApp: 'partner',
  params: {
    locale: 'fr',
    name: 'Nadia Benali',
    civility: 'Mme',
    lastName: 'Benali',
    year: '2026',
    count: '3',
    dueOn: '2026-12-21',
    ...params,
  },
  notificationId: null,
  status: 'pending',
  attempts: 0,
  lastError: null,
  providerMessageId: null,
  sentAt: null,
  notBefore: null,
  createdAt: new Date('2026-12-07T10:00:00Z'),
  ...over,
})

describe('the spot check e-mail', () => {
  it('counts the requests, gives the date and opens the partner space', async () => {
    const mail = await composeEmail(row({}), deps)
    expect(mail.subject).toBe('1vest vous adresse 3 demandes pour votre attestation annuelle')
    for (const line of [
      'Bonjour Madame Benali,',
      'attestation annuelle 2026',
      'avant le 21/12/2026',
      // Several requests: the year's attestation, whose banner lists them (D2 v198 17).
      'https://partner.example.test/attestation/2026',
    ])
      expect(mail.text.includes(line)).toBe(true)
  })

  it('reads one request in the singular, and greets by name without a civility', async () => {
    const mail = await composeEmail(row({ count: '1', civility: '' }), deps)
    expect(mail.subject).toBe('1vest vous adresse une demande pour votre attestation annuelle')
    expect(mail.text.includes('Bonjour Nadia Benali,')).toBe(true)
  })

  it('opens the one request’s sheet, the year’s attestation for several, and no other address', async () => {
    const sheet = '/clients/foyers/0b5c1d7e-0000-4000-8000-000000000001#demandes-onevest'
    const one = await composeEmail(row({ count: '1', path: sheet }), deps)
    expect(one.text.includes(`https://partner.example.test${sheet}`)).toBe(true)
    const many = await composeEmail(row({ count: '3', path: sheet }), deps)
    expect(many.text.includes(sheet)).toBe(false)
    expect(many.text.includes('https://partner.example.test/attestation/2026')).toBe(true)
    const odd = await composeEmail(row({ count: '3', year: 'x2026' }), deps)
    expect(odd.text.includes('https://partner.example.test/')).toBe(true)
    expect(odd.text.includes('/attestation/')).toBe(false)
    const outside = await composeEmail(row({ count: '1', path: '//evil.example/x' }), deps)
    expect(outside.text.includes('evil')).toBe(false)
  })

  it('is written in English for an English reader', async () => {
    const mail = await composeEmail(row({ locale: 'en', civility: 'M.', lastName: 'Morel' }), deps)
    expect(mail.subject).toBe('1vest sends you 3 requests about your yearly attestation')
    expect(mail.text.includes('Dear Mr Morel,')).toBe(true)
  })

  it('names no client and no amount: nothing but its parameters reaches the text (rule 9)', async () => {
    const mail = await composeEmail(row({ client: 'Maëlle Quintrel', amount: '125 000 €' }), deps)
    expect(mail.text.includes('Quintrel') || mail.text.includes('125')).toBe(false)
  })

  it('leaves from the partner space only', async () => {
    await expect(composeEmail(row({}, { sendingApp: 'investor' }), deps)).rejects.toBeInstanceOf(
      ComposeError,
    )
  })

  it('has its subject in the back office’s log', () => {
    const key = (count: string) =>
      subjectKeyOf({ template: 'spot_check', sendingApp: 'partner', params: { count } })
    expect([key('1'), key('4')]).toEqual([
      'email.spot_check.subject.one',
      'email.spot_check.subject.many',
    ])
  })
})
