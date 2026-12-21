import { codeCatalogue, replaceable, t } from '@1vest/i18n'
import { describe, expect, it, vi } from 'vitest'
import {
  defaultTemplate,
  EMAIL_TEMPLATE_KEYS,
  type EmailTemplate,
  type Locale,
  templateProblems,
  templateSources,
} from '../cms/email/templates'
import { seal } from '../domain/auth/secrets'
import type { OutboxRow } from '../domain/outbox/delivery'
import { composeEmail } from './compose'

/**
 * E2 to E9 (foundations 12, #371): each e-mail is written from its template in the CMS
 * (`email-templates`), beside the sign-in's, its default seeded from `packages/i18n`.
 */
const SECRET = 'a-test-secret-of-at-least-thirty-two-characters'
const portalUrls = {
  investor: 'https://investor.example.test',
  partner: 'https://partner.example.test',
  backoffice: 'https://backoffice.example.test',
}

/** A CMS that answers with the builders' words for the keys given, and records what is asked. */
function cms(edited: Partial<Record<string, Partial<EmailTemplate>>>) {
  const asked: string[] = []
  const template = async (key: string, locale: Locale) => {
    asked.push(`${key} ${locale}`)
    const words = edited[key]
    return words ? { ...defaultTemplate(key as EmailTemplate['key'], locale), ...words } : null
  }
  return { asked, deps: { secret: SECRET, portalUrls, template } }
}

const row = (over: Partial<OutboxRow>): OutboxRow => ({
  id: '00000000-0000-4000-8000-000000000001',
  channel: 'email',
  recipientUserId: null,
  recipientAddress: 'demo.mailbox+client1@example.test',
  template: 'notice.E7',
  persona: 'client1',
  sendingApp: 'investor',
  params: { locale: 'fr', code: 'N10', target: '/documents' },
  notificationId: null,
  status: 'pending',
  attempts: 0,
  lastError: null,
  providerMessageId: null,
  sentAt: null,
  notBefore: null,
  visitorId: null,
  journeyRunId: null,
  createdAt: new Date('2026-12-01T08:00:00Z'),
  ...over,
})

const link = 'https://investor.example.test/invitation?token=abcdefghijklmnopqrstuv'
const invitation = (template: string, params: Record<string, string> = {}) =>
  row({
    template,
    params: {
      locale: 'fr',
      validDays: '14',
      sentAt: '2026-12-01T08:30:00.000Z',
      sealed: seal(SECRET, { link }),
      ...params,
    },
  })

describe('E2 to E9 written from their templates in the CMS', () => {
  it('sends a notice in the builders’ words, the adviser’s own where it has one', async () => {
    const { asked, deps } = cms({
      'notice.E7': {
        subject: 'Un document vous attend',
        body: 'Il est dans votre espace.',
        action: 'Voir mes documents',
        footer: 'Pied de page des builders.',
      },
      'notice.E6.partner': { subject: 'Du nouveau chez un client' },
    })
    const mail = await composeEmail(row({}), deps)
    expect(mail.subject).toBe('Un document vous attend')
    for (const line of [
      'Il est dans votre espace.',
      'Voir mes documents : https://investor.example.test/documents',
      // The space opens without the link, whatever the builders write (foundations 12).
      t('email.notice.own_way', 'fr'),
      'Pied de page des builders.',
    ]) {
      expect([line, mail.text.includes(line)]).toEqual([line, true])
    }
    const adviser = await composeEmail(row({ template: 'notice.E6', sendingApp: 'partner' }), deps)
    expect(adviser.subject).toBe('Du nouveau chez un client')
    // No template: the seeded default, word for word.
    const client = await composeEmail(row({ template: 'notice.E9' }), deps)
    expect(client.subject).toBe('Rappel : une action vous attend')
    // E10 (N17, N19): two digits, and the adviser's own words.
    const event = await composeEmail(row({ template: 'notice.E10' }), deps)
    expect(event.subject).toBe(t('email.notice.E10.subject', 'fr'))
    const firm = await composeEmail(row({ template: 'notice.E10', sendingApp: 'partner' }), deps)
    expect(firm.subject).toBe(t('email.notice.E10.partner.subject', 'fr'))
    // E11 (N20): a statement is available, to the firm's head, with no amount.
    const statement = await composeEmail(
      row({ template: 'notice.E11', sendingApp: 'partner' }),
      deps,
    )
    expect(statement.subject).toBe(t('email.notice.E11.subject', 'fr'))
    expect(asked).toEqual([
      'notice.E7 fr',
      'notice.E6.partner fr',
      'notice.E9 fr',
      'notice.E10 fr',
      'notice.E10.partner fr',
      'notice.E11 fr',
    ])
  })

  it('keeps the security notice (E1) in the code’s texts, as it is no template of these', async () => {
    const { asked, deps } = cms({})
    const mail = await composeEmail(row({ template: 'notice.E1', params: { locale: 'en' } }), deps)
    expect([mail.subject.length > 0, asked]).toEqual([true, []])
  })

  it('sends an invitation in the builders’ words, when it was sent and its validity filled', async () => {
    const { deps } = cms({
      'invitation.E2': {
        subject: 'Une invitation\ndu {{date}}',
        body: 'Invitation du {{date}} à {{time}}, pour {{days}} jours.',
        action: 'Ouvrir, valable {{days}} jours',
        footer: 'Ignorez cet e-mail si vous ne l’attendiez pas.',
      },
    })
    const mail = await composeEmail(invitation('invitation.E2'), deps)
    // A subject is one line, whatever a builder writes.
    expect(mail.subject).toBe('Une invitation du 1 décembre 2026')
    for (const line of [
      'à 09:30, pour 14 jours.',
      `Ouvrir, valable 14 jours : ${link}`,
      'Ignorez cet e-mail si vous ne l’attendiez pas.',
      link,
    ]) {
      expect([line, mail.text.includes(line)]).toEqual([line, true])
    }
    expect(/\{\{|\}\}/.test(mail.text + mail.html + mail.subject)).toBe(false)
  })

  it('sends the firm head’s invitation of an adviser with its names, as the builders word it', async () => {
    const { deps } = cms({
      'invitation.E4.partner': {
        subject: '{{inviter}} vous attend',
        body: 'Bonjour {{invitee}}, {{firm}} vous accueille comme {{role}}.',
        action: 'Rejoindre {{firm}}',
      },
    })
    const mail = await composeEmail(
      row({
        template: 'invitation.E4',
        sendingApp: 'partner',
        params: {
          locale: 'fr',
          validDays: '7',
          sentAt: '2026-12-01T08:30:00.000Z',
          sealed: seal(SECRET, { link: 'https://partner.example.test/auth/invitation?t=x' }),
          invitee: 'Aurèle Vintrac',
          inviter: 'Nadia $& Ferrand',
          firm: 'Hélianthe Patrimoine',
          firmRole: 'adviser',
        },
      }),
      deps,
    )
    expect(mail.subject).toBe('Nadia $& Ferrand vous attend')
    for (const line of [
      'Bonjour Aurèle Vintrac, Hélianthe Patrimoine vous accueille comme conseiller.',
      'Rejoindre Hélianthe Patrimoine : https://partner.example.test/auth/invitation?t=x',
      // Under the button, the code's texts: when it was sent, how long the link works.
      'Invitation envoyée le 1 décembre 2026 à 09:30. Le lien est valable 7 jours.',
    ]) {
      expect([line, mail.text.includes(line)]).toEqual([line, true])
    }
  })

  it('invites the legal representative to sign for the entity it names, never without it (#1152)', async () => {
    const { asked, deps } = cms({})
    const mail = await composeEmail(
      invitation('invitation.E4.signatory', { entity: 'Montclar Holding SAS' }),
      deps,
    )
    expect(asked).toEqual(['invitation.E4.signatory fr'])
    expect(mail.subject).toBe(
      t('email.invitation.E4.signatory.subject', 'fr').replace(
        '{{entity}}',
        'Montclar Holding SAS',
      ),
    )
    for (const line of ['Montclar Holding SAS', link]) {
      expect([line, mail.text.includes(line)]).toEqual([line, true])
    }
    expect(/\{\{|\}\}/.test(mail.text + mail.html + mail.subject)).toBe(false)
    // Without the entity, or from the partner portal, it is not sent.
    await expect(composeEmail(invitation('invitation.E4.signatory'), deps)).rejects.toThrow()
    await expect(
      composeEmail(
        { ...invitation('invitation.E4.signatory', { entity: 'X' }), sendingApp: 'partner' },
        deps,
      ),
    ).rejects.toThrow()
  })

  it('escapes what a builder writes into a notice', async () => {
    const { deps } = cms({
      'notice.E7': { body: '<img src=x onerror=alert(1)>', footer: '<b>x</b>' },
    })
    const mail = await composeEmail(row({}), deps)
    expect([mail.html.includes('<img'), mail.html.includes('<b>x')]).toEqual([false, false])
  })

  it('sends the seeded default when the CMS cannot be read: an invitation is never held back', async () => {
    const warn = vi.spyOn(console, 'warn').mockImplementation(() => undefined)
    const template = async () => {
      throw new Error('cms down')
    }
    const deps = { secret: SECRET, portalUrls, template }
    const mail = await composeEmail(invitation('invitation.E2'), deps)
    expect(mail.subject).toBe(t('email.invitation.E2.subject', 'fr'))
    const notice = await composeEmail(row({}), deps)
    expect(notice.subject).toBe(t('email.notice.E7.subject', 'fr'))
    expect(warn.mock.calls.length).toBe(2)
    warn.mockRestore()
  })
})

describe('the templates of E2 to E9, checked before they are saved', () => {
  it('seeds every key, in both languages, sendable', () => {
    expect(EMAIL_TEMPLATE_KEYS.filter((k) => !k.startsWith('sign-in.'))).toEqual([
      'invitation.E2',
      'invitation.E3',
      'invitation.E4',
      'invitation.E4.partner',
      'invitation.E4.signatory',
      'notice.E5',
      'notice.E6',
      'notice.E6.partner',
      'notice.E7',
      'notice.E8',
      'notice.E8.partner',
      'notice.E9',
      'notice.E10',
      'notice.E10.partner',
      'notice.E11',
    ])
    for (const key of EMAIL_TEMPLATE_KEYS) {
      for (const locale of ['fr', 'en'] as const) {
        expect([key, locale, templateProblems(defaultTemplate(key, locale))]).toEqual([
          key,
          locale,
          [],
        ])
      }
    }
  })

  it('refuses an invitation that does not say when it was sent and for how long, and a placeholder not filled', () => {
    const e2 = defaultTemplate('invitation.E2', 'fr')
    expect(templateProblems({ ...e2, body: 'Vous êtes invité.' })).toEqual([
      'body must hold {{date}}',
      'body must hold {{time}}',
      'body must hold {{days}}',
    ])
    expect(templateProblems({ ...e2, subject: 'Bonjour {{invitee}}' })).toEqual([
      'subject uses {{invitee}}, which is not filled',
    ])
    // The adviser's invitation says it under the button, in the code's texts: taken.
    const e4 = defaultTemplate('invitation.E4.partner', 'fr')
    expect(templateProblems({ ...e4, body: 'Bonjour {{invitee}}.' })).toEqual([])
  })

  it('refuses a notice with a placeholder: it names nothing (foundations 12)', () => {
    const e7 = defaultTemplate('notice.E7', 'fr')
    expect(templateProblems({ ...e7, body: 'Le document {{title}} est là.' })).toEqual([
      'body uses {{title}}, which is not filled',
    ])
    expect(templateProblems({ ...e7, action: ' ' })).toEqual(['action is empty'])
    // Braces that are no placeholder would reach the reader too.
    expect(
      templateProblems({ ...e7, subject: 'Avis {date}', body: 'Bonjour {{first_name}}.' }),
    ).toEqual([
      'subject holds braces that are no placeholder',
      'body holds braces that are no placeholder',
    ])
  })
})

describe('what `texts` holds beside the templates', () => {
  const emails = Object.keys(codeCatalogue('fr')).filter((k) =>
    /^email\.(invitation|notice)\./.test(k),
  )
  const sources = new Set(EMAIL_TEMPLATE_KEYS.flatMap(templateSources))

  it('holds none of a template’s own words, which edited there would change nothing', () => {
    for (const key of sources) {
      expect([key, key in codeCatalogue('fr'), replaceable(key)]).toEqual([key, true, false])
    }
  })

  it('holds every other text of the e-mails, which an e-mail still reads from the code', () => {
    for (const key of emails.filter((k) => !sources.has(k))) {
      expect([key, replaceable(key)]).toEqual([key, true])
    }
    // Among them, what the templates leave to the code.
    for (const key of [
      'email.notice.own_way',
      'email.notice.action',
      'email.notice.footer',
      'email.notice.E1.body',
      'email.invitation.E4.partner.small',
      'email.invitation.E4.partner.sent',
      'email.invitation.E4.partner.log',
    ]) {
      expect([key, emails.includes(key), sources.has(key)]).toEqual([key, true, false])
    }
  })
})
