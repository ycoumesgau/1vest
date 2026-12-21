import { describe, expect, it } from 'vitest'
import type { OutboxRow } from '../domain/outbox/delivery'
import { ComposeError, composeEmail, subjectKeyOf } from './compose'

/**
 * « Écrire à mon conseiller » (#1258; D2 v214 state 4): the adviser's e-mail says that a client
 * wrote and opens the message; never the client, the subject, the text nor the file. And the
 * daily summary's line of unread client messages.
 */
const deps = {
  secret: 'a-test-secret-of-at-least-thirty-two-characters',
  portalUrls: {
    investor: 'https://investor.example.test',
    partner: 'https://partner.example.test',
    backoffice: 'https://backoffice.example.test',
  },
  template: async () => null,
}

const HOLDER = '0b5c1d7e-0000-4000-8000-000000000001'
const MESSAGE = '0b5c1d7e-0000-4000-8000-000000000002'
const TARGET = `/clients/${HOLDER}/messages?message=${MESSAGE}`

const row = (params: Record<string, string>, over: Partial<OutboxRow> = {}): OutboxRow => ({
  id: '00000000-0000-4000-8000-000000000003',
  channel: 'email',
  visitorId: null,
  journeyRunId: null,
  recipientUserId: null,
  recipientAddress: 'demo.mailbox+cgp@example.test',
  template: 'client.message',
  persona: 'cgp',
  sendingApp: 'partner',
  params: { locale: 'fr', code: 'CLIENT_MESSAGE', target: TARGET, ...params },
  notificationId: null,
  status: 'pending',
  attempts: 0,
  lastError: null,
  providerMessageId: null,
  sentAt: null,
  notBefore: null,
  createdAt: new Date('2026-12-15T10:00:00Z'),
  ...over,
})

describe('the e-mail to the adviser', () => {
  it('says a client wrote and opens the message in the partner space', async () => {
    const mail = await composeEmail(row({}), deps)
    expect(mail.subject).toBe('Un client vous a écrit dans l’espace partenaires')
    for (const line of [
      'Un de vos clients vous a envoyé un message',
      'onglet « Messages »',
      'Lire le message',
      `https://partner.example.test${TARGET}`,
    ])
      expect(mail.text.includes(line)).toBe(true)
  })

  it('names no client, subject, text nor file, whatever its parameters hold', async () => {
    const mail = await composeEmail(
      row({ client: 'Camille Vasseur', subject: 'Une souscription', message: 'Rappelez-moi' }),
      deps,
    )
    for (const word of ['Vasseur', 'souscription', 'Rappelez'])
      expect(mail.text.includes(word)).toBe(false)
  })

  it('opens no other address than the partner space', async () => {
    const mail = await composeEmail(row({ target: '//evil.example/x' }), deps)
    expect(mail.text.includes('evil')).toBe(false)
    expect(mail.text.includes('https://partner.example.test/')).toBe(true)
  })

  it('is written in English for an English reader, and leaves from the partner space only', async () => {
    expect((await composeEmail(row({ locale: 'en' }), deps)).subject).toBe(
      'A client wrote to you in the partner space',
    )
    await expect(composeEmail(row({}, { sendingApp: 'investor' }), deps)).rejects.toBeInstanceOf(
      ComposeError,
    )
  })

  it('has its subject in the back office’s log', () => {
    expect(subjectKeyOf({ template: 'client.message', sendingApp: 'partner', params: {} })).toBe(
      'email.client_message.subject',
    )
  })
})

describe('the daily summary', () => {
  const summary = (params: Record<string, string>) =>
    row(
      { name: 'Julien Abadie', subscriptions: '0', requests: '0', unread: '0', ...params },
      { template: 'summary' },
    )
  it('counts the unread client messages when one waits, and says nothing of none', async () => {
    expect((await composeEmail(summary({ client_messages: '1' }), deps)).text).toContain(
      '1 message de client non lu',
    )
    expect((await composeEmail(summary({ client_messages: '2' }), deps)).text).toContain(
      '2 messages de clients non lus',
    )
    const none = await composeEmail(summary({ client_messages: '0' }), deps)
    expect(none.text.includes('message de client')).toBe(false)
    const before = await composeEmail(summary({}), deps)
    expect(before.text.includes('message de client')).toBe(false)
  })
})
