import { t } from '@1vest/i18n'
import { describe, expect, it } from 'vitest'
import { escapeHtml } from '../cms/email/render'
import { seal } from '../domain/auth/secrets'
import type { OutboxRow } from '../domain/outbox/delivery'
import { logLine } from '../domain/outbox/log'
import { ComposeError, composeEmail, insideDemoMailbox, subjectKeyOf } from './compose'
import { makeDeliver, stubTransport } from './deliver'

const SECRET = 'a-test-secret-of-at-least-thirty-two-characters'
const MAILBOX = 'demo.mailbox@example.test'
const deps = {
  secret: SECRET,
  portalUrls: {
    investor: 'https://investor.example.test',
    partner: 'https://partner.example.test',
    backoffice: 'https://backoffice.example.test',
  },
  template: async () => null,
}

const row = (over: Partial<OutboxRow>): OutboxRow => ({
  id: '00000000-0000-4000-8000-000000000001',
  channel: 'email',
  recipientUserId: null,
  recipientAddress: 'demo.mailbox+client1@example.test',
  template: 'notice.E6',
  persona: 'client1',
  sendingApp: 'investor',
  params: { locale: 'fr', code: 'N7', target: '/subscriptions/abc' },
  notificationId: null,
  status: 'pending',
  attempts: 0,
  lastError: null,
  providerMessageId: null,
  sentAt: null,
  notBefore: null,
  visitorId: null,
  journeyRunId: null,
  createdAt: new Date('2026-11-26T08:00:00Z'),
  ...over,
})

const signIn = (over: Partial<OutboxRow> = {}) =>
  row({
    template: 'sign-in.partner',
    sendingApp: 'partner',
    params: {
      locale: 'fr',
      requestedAt: '2026-11-26T08:00:00Z',
      device: 'iPhone',
      validMinutes: '10',
      sealed: seal(SECRET, { code: '482913', link: 'https://partner.example.test/auth/link?t=x' }),
    },
    ...over,
  })

describe('the demo mailbox', () => {
  it('takes the mailbox and its aliases, nothing else', () => {
    const cases = [
      ['demo.mailbox@example.test', true],
      ['Demo.Mailbox+Client1@Example.test', true],
      ['demo.mailbox+a+b@example.test', true],
      ['someone@example.test', false],
      ['demo.mailbox@example.test.evil', false],
      ['demo.mailbox@other.test', false],
      ['x+demo.mailbox@example.test', false],
      // Its dots are kept: each alias is a persona of its own, never folded into another.
      ['demomailbox@example.test', false],
      ['demo.mail.box+client1@example.test', false],
      ['demo.mailbox+x,victim@example.test', false],
      ['demo.mailbox+x>,<victim@example.test', false],
      ['demo.mailbox+"victim"@example.test', false],
      ['demo.mailbox+a;victim@example.test', false],
      ['demo.mailbox+a victim@example.test', false],
      [' demo.mailbox@example.test', false],
      ['', false],
    ] as const
    expect(cases.map(([address]) => insideDemoMailbox(address, MAILBOX))).toEqual(
      cases.map(([, inside]) => inside),
    )
    // The Kelvin sign lowercases to a "k": the address is matched as written.
    expect(insideDemoMailbox('\u212aim@example.test', 'kim@example.test')).toBe(false)
  })
})

describe('a notice e-mail', () => {
  it('says what happened in general words, links the page, and ends with R12 and R10', async () => {
    const mail = await composeEmail(row({}), deps)
    expect(mail.fromName).toBe('1vest · Espace investisseurs · Démo')
    expect(mail.labels).toEqual(['Persona / client1', 'App / investisseur'])
    expect(mail.subject).toBe('Une de vos opérations a changé de statut')
    const lines = [
      'https://investor.example.test/subscriptions/abc',
      'sans ce lien',
      '1vest ne vous demandera jamais',
      // R10's lead is bold in the HTML (`layout.test.ts`).
      'Données fictives, aucune opération réelle',
    ]
    expect(lines.filter((l) => !mail.text.includes(l) || !mail.html.includes(l))).toEqual([])
    expect(mail.text.includes('Démonstration. Données fictives')).toBe(true)
  })

  it('never says « ignorez cet e-mail »: the reader asked for nothing', async () => {
    const mail = await composeEmail(row({}), deps)
    expect(mail.text.includes('ignorez cet e-mail')).toBe(false)
  })

  it('is written in the reader’s language', async () => {
    const mail = await composeEmail(
      row({ params: { locale: 'en', code: 'N10', target: '/documents' }, template: 'notice.E7' }),
      deps,
    )
    expect([mail.fromName, mail.subject]).toEqual([
      '1vest · Investor space · Demo',
      'A new document is available',
    ])
  })

  it('names each space’s sender: the brand, the space, then « Démo »', async () => {
    const senders = []
    for (const sendingApp of ['partner', 'backoffice'] as const) {
      for (const locale of ['fr', 'en'] as const) {
        const mail = await composeEmail(
          row({ sendingApp, params: { locale, code: 'N10', target: '/documents' } }),
          deps,
        )
        senders.push(mail.fromName)
      }
    }
    expect(senders).toEqual([
      '1vest · Espace partenaires · Démo',
      '1vest · Partner space · Demo',
      '1vest · Back-office · Démo',
      '1vest · Back office · Demo',
    ])
  })

  it('tells an adviser about a client’s file, not their own', async () => {
    const adviser = await composeEmail(row({ template: 'notice.E8', sendingApp: 'partner' }), deps)
    const client = await composeEmail(row({ template: 'notice.E8' }), deps)
    expect([adviser.subject, client.subject]).toEqual([
      'Le dossier d’un de vos clients doit être mis à jour',
      'Votre dossier doit être mis à jour',
    ])
  })

  it('is signed by Investor Relations for an LP, by the team otherwise', async () => {
    const lp = await composeEmail(row({ params: { locale: 'fr', mode: 'institutional' } }), deps)
    const retail = await composeEmail(row({}), deps)
    expect([
      lp.text.includes('L’équipe Investor Relations'),
      retail.text.includes('L’équipe 1vest'),
      retail.text.includes('Investor Relations'),
    ]).toEqual([true, true, false])
  })

  it('opens a page of the portal only, never another site', async () => {
    for (const target of ['https://evil.test/x', '//evil.test/x', '/\\evil.test/x']) {
      const mail = await composeEmail(row({ params: { target } }), deps)
      expect(mail.text.includes('evil.test'), target).toBe(false)
    }
  })

  it('keeps a header on one line, whatever the template says', async () => {
    const mail = await composeEmail(signIn(), {
      ...deps,
      template: async () => ({
        key: 'sign-in.partner',
        subject: 'Votre code\r\nBcc: someone@example.org',
        body: '{{code}}',
        action: 'Ouvrir',
        footer: '',
      }),
    })
    expect(/[\r\n]/.test(mail.subject)).toBe(false)
  })

  it('fails for good on a portal address it cannot read', async () => {
    await expect(
      composeEmail(row({}), { ...deps, portalUrls: { ...deps.portalUrls, investor: 'not a url' } }),
    ).rejects.toBeInstanceOf(ComposeError)
  })

  it('refuses a template it does not know', async () => {
    await expect(composeEmail(row({ template: 'notice.E4' }), deps)).rejects.toBeInstanceOf(
      ComposeError,
    )
  })
})

describe('a sign-in e-mail', () => {
  it('opens the sealed code and link for the reader only', async () => {
    const mail = await composeEmail(signIn(), deps)
    expect([mail.text.includes('482913'), mail.html.includes('/auth/link?t=x')]).toEqual([
      true,
      true,
    ])
    expect(mail.subject.includes('482')).toBe(false)
  })

  it('is refused from another app than its own', async () => {
    await expect(
      composeEmail(signIn({ template: 'sign-in.investor' }), deps),
    ).rejects.toBeInstanceOf(ComposeError)
  })

  it('shows neither in the back office’s preview', async () => {
    const mail = await composeEmail(signIn(), { ...deps, masked: true })
    expect([mail.text.includes('482'), mail.html.includes('/auth/link')]).toEqual([false, false])
  })

  it('refuses a seal made with another secret', async () => {
    await expect(
      composeEmail(signIn(), { ...deps, secret: 'another-secret-of-thirty-two-characters!!' }),
    ).rejects.toBeInstanceOf(ComposeError)
  })
})

describe('an invitation e-mail', () => {
  const invite = (link: string, over: Partial<OutboxRow> = {}) =>
    row({
      template: 'invitation.E3',
      params: {
        locale: 'fr',
        validDays: '14',
        mode: 'institutional',
        sentAt: '2026-11-26T08:42:00.000Z',
        sealed: seal(SECRET, { link }),
      },
      ...over,
    })
  const link = 'https://investor.example.test/invitation?token=abcdefghijklmnopqrstuv'

  it('carries its link to the investor portal, its validity, and Investor Relations’ signature', async () => {
    const mail = await composeEmail(invite(link), deps)
    expect([
      mail.subject,
      mail.text.includes(link),
      mail.html.includes('token=abcdefghijklmnopqrstuv'),
      mail.text.includes('14 jours'),
      mail.text.includes('L’équipe Investor Relations'),
    ]).toEqual(['Vous êtes invité à souscrire', true, true, true, true])
  })

  it('says it follows an action just taken, and when, and ends with « ignorez cet e-mail » (brand guide 6.1)', async () => {
    const mail = await composeEmail(invite(link), deps)
    expect([
      mail.text.startsWith(
        'Votre interlocuteur chez 1vest vient de vous inviter, le 26 novembre 2026 à 09:42,',
      ),
      mail.text.includes('ignorez cet e-mail'),
    ]).toEqual([true, true])
  })

  it('shows no token in the back office’s preview', async () => {
    const mail = await composeEmail(invite(link), { ...deps, masked: true })
    expect([mail.text.includes('token='), mail.html.includes('token=')]).toEqual([false, false])
  })

  it('refuses a link to another site, and a kind it does not know', async () => {
    await expect(
      composeEmail(invite('https://evil.test/invitation?token=x'), deps),
    ).rejects.toBeInstanceOf(ComposeError)
    await expect(
      composeEmail(invite(link, { template: 'invitation.E5' }), deps),
    ).rejects.toBeInstanceOf(ComposeError)
  })
})

describe('E4 of the partner portal: an adviser invited by the firm head (PAR-60)', () => {
  const partnerLink = 'https://partner.example.test/auth/invitation?token=abcdefghijklmnopqrstuv'
  const invite = (link: string, over: Partial<OutboxRow> = {}, params = {}) =>
    row({
      template: 'invitation.E4',
      sendingApp: 'partner',
      params: {
        locale: 'fr',
        validDays: '14',
        sentAt: '2026-12-01T08:30:00.000Z',
        sealed: seal(SECRET, { link }),
        invitee: 'Aurèle Vintrac',
        inviter: 'Nadia Ferrand',
        firm: 'Hélianthe Patrimoine',
        firmRole: 'adviser',
        ...params,
      },
      ...over,
    })

  it('names the adviser, the firm head and the firm, from D2 v145 state 2 c, written without the head’s gender', async () => {
    const mail = await composeEmail(invite(partnerLink), deps)
    expect(mail.subject).toBe('Nadia Ferrand vous invite dans l’espace partenaires')
    expect(mail.fromName).toBe('1vest · Espace partenaires · Démo')
    expect(
      mail.text.startsWith(
        'Bonjour Aurèle Vintrac,\n\nNadia Ferrand, qui dirige Hélianthe Patrimoine, vous invite à rejoindre l’espace partenaires de 1vest comme conseiller du cabinet.\n\nAccepter l’invitation : https://partner.example.test/auth/invitation?token=',
      ),
    ).toBe(true)
    expect([
      mail.text.includes('le 1 décembre 2026 à 09:30') ||
        mail.text.includes('le 1er décembre 2026 à 09:30'),
      mail.text.includes('14 jours'),
      mail.text.includes('ignorez cet e-mail'),
      mail.html.includes('<a href="https://partner.example.test/auth/invitation?token='),
    ]).toEqual([true, true, true, true])
    const head = await composeEmail(invite(partnerLink, {}, { firmRole: 'firm_admin' }), deps)
    expect(head.text.includes('comme dirigeant du cabinet')).toBe(true)
  })

  it('opens the partner portal only, and only as E4 with its names', async () => {
    const investorLink = 'https://investor.example.test/invitation?token=abcdefghijklmnopqrstuv'
    await expect(composeEmail(invite(investorLink), deps)).rejects.toBeInstanceOf(ComposeError)
    await expect(
      composeEmail(invite(partnerLink, { template: 'invitation.E2' }), deps),
    ).rejects.toBeInstanceOf(ComposeError)
    await expect(
      composeEmail(invite(partnerLink, {}, { inviter: '' }), deps),
    ).rejects.toBeInstanceOf(ComposeError)
    await expect(
      composeEmail(invite(partnerLink, { sendingApp: 'backoffice' }), deps),
    ).rejects.toBeInstanceOf(ComposeError)
    const masked = await composeEmail(invite(partnerLink), { ...deps, masked: true })
    expect(masked.text.includes('token=')).toBe(false)
  })

  it('the back office’s log reads its subject without the names', () => {
    expect(subjectKeyOf({ template: 'invitation.E4', sendingApp: 'partner', params: {} })).toBe(
      'email.invitation.E4.partner.log',
    )
  })
})

describe('a delivery', () => {
  const sent: string[] = []
  const deliver = makeDeliver({
    ...deps,
    mailbox: MAILBOX,
    transport: async (mail) => {
      sent.push(mail.to)
      return { status: 'sent', providerMessageId: 'm1' }
    },
  })

  it('never writes outside the demo mailbox', async () => {
    expect(await deliver(row({ recipientAddress: 'real.person@example.org' }))).toEqual({
      status: 'failed',
      error: 'outside_demo_mailbox',
      retry: false,
    })
    expect(sent).toEqual([])
  })

  it('holds everything until the mailbox is set', async () => {
    const without = makeDeliver({ ...deps, mailbox: '', transport: stubTransport })
    expect(await without(row({}))).toEqual({ status: 'held', reason: 'no_demo_mailbox' })
    // A mailbox that is not a plain address counts as missing.
    const alias = makeDeliver({ ...deps, mailbox: 'demo+x@example.test', transport: stubTransport })
    expect(await alias(row({}))).toEqual({ status: 'held', reason: 'no_demo_mailbox' })
    // Rendered first: a broken template fails before the mailbox exists.
    expect(await without(row({ template: 'notice.E2' }))).toMatchObject({
      status: 'failed',
      retry: false,
    })
  })

  it('fails for good a row it cannot render, and holds a push', async () => {
    expect(await deliver(row({ template: 'notice.E2' }))).toMatchObject({
      status: 'failed',
      retry: false,
    })
    expect(await deliver(row({ channel: 'push', recipientAddress: 'device' }))).toEqual({
      status: 'held',
      reason: 'no_push_service',
    })
  })

  it('hands a rendered message to the transport, and the stub holds it', async () => {
    expect(await deliver(row({}))).toEqual({ status: 'sent', providerMessageId: 'm1' })
    expect(sent).toEqual(['demo.mailbox+client1@example.test'])
    const stub = makeDeliver({ ...deps, mailbox: MAILBOX, transport: stubTransport })
    expect(await stub(row({}))).toEqual({ status: 'held', reason: 'no_transport' })
  })
})

describe('the code that signs (INV-54)', () => {
  const code = (over: Partial<OutboxRow> = {}) =>
    row({
      template: 'signature-code',
      params: {
        locale: 'fr',
        requestedAt: '2026-11-29T14:05:00Z',
        validMinutes: '10',
        sealed: seal(SECRET, { code: '482913' }),
      },
      ...over,
    })

  it('gives the code and when it was asked for, and nothing of the order', async () => {
    const mail = await composeEmail(code(), deps)
    expect(mail.subject).toBe('Votre code de signature')
    expect(mail.text.includes('482913')).toBe(true)
    expect(mail.text.includes('le 29 novembre 2026 à 15:05')).toBe(true)
    expect(mail.text.includes('10 minutes')).toBe(true)
    // No amount, no fund, no document name (foundations 12).
    expect(/€|euros?\b|VCE|Bulletin/i.test(mail.text)).toBe(false)
    expect(mail.html.includes('482<span style="margin-left:.45em">913</span>')).toBe(true)
  })

  it('shows every code in the shared box, in one piece to copy', async () => {
    const base = code().params
    for (const mode of [
      undefined,
      'file',
      'email_change',
      'bank_account',
      'billing_account',
      'attestation',
    ]) {
      const mail = await composeEmail(
        code({ params: { ...base, ...(mode ? { mode } : {}) } }),
        deps,
      )
      // The box: the digits alone in their element, in two groups of three, no space between.
      expect(mail.html.includes('translate="no"')).toBe(true)
      expect(mail.html.includes('482<span style="margin-left:.45em">913</span>')).toBe(true)
      // Not in the middle of a sentence any more.
      expect(mail.html.includes('Votre code : 482913')).toBe(false)
    }
  })

  it('confirms a file with its own words, and nothing of the file (INV-48)', async () => {
    const base = code().params
    const mail = await composeEmail(code({ params: { ...base, mode: 'file' } }), deps)
    expect(mail.subject).toBe('Votre code de confirmation')
    expect(mail.text.includes('pour confirmer votre dossier')).toBe(true)
    expect(mail.text.includes('482913')).toBe(true)
    expect(mail.text.includes('signer')).toBe(false)
    const en = await composeEmail(code({ params: { ...base, locale: 'en', mode: 'file' } }), deps)
    expect(en.subject).toBe('Your confirmation code')
  })

  it('signs the sending of an entity’s update in its own words, naming no entity (INV-71)', async () => {
    const base = code().params
    const mail = await composeEmail(code({ params: { ...base, mode: 'entity_update' } }), deps)
    expect(mail.subject).toBe('Votre code de signature')
    expect(mail.text.includes('signer l’envoi d’une mise à jour de dossier')).toBe(true)
    expect(mail.text.includes('votre dossier')).toBe(false)
    expect(mail.text.includes('482913')).toBe(true)
  })

  it('confirms a change of bank account with its own words, and no account (INV-101)', async () => {
    const base = code().params
    const mail = await composeEmail(code({ params: { ...base, mode: 'bank_account' } }), deps)
    expect(mail.subject).toBe('Votre code de confirmation')
    expect(mail.text.includes('le changement de votre compte bancaire')).toBe(true)
    expect(mail.text.includes('482913')).toBe(true)
    const en = await composeEmail(
      code({ params: { ...base, locale: 'en', mode: 'bank_account' } }),
      deps,
    )
    expect(en.text.includes('the change of your bank account')).toBe(true)
  })

  it('is signed by Investor Relations for an LP signatory (brand guide 6.2)', async () => {
    const lp = await composeEmail(
      code({
        params: {
          locale: 'fr',
          requestedAt: '2026-11-29T14:05:00Z',
          validMinutes: '10',
          sealed: seal(SECRET, { code: '482913' }),
          mode: 'institutional',
        },
      }),
      deps,
    )
    const retail = await composeEmail(code(), deps)
    expect(lp.text.includes('Investor Relations')).toBe(true)
    expect(retail.text.includes('Investor Relations')).toBe(false)
  })

  it('is masked in the back office’s preview, and refused when its seal is not readable', async () => {
    const masked = await composeEmail(code(), { ...deps, masked: true })
    expect([masked.text.includes('482913'), masked.text.includes('••••••')]).toEqual([false, true])
    await expect(
      composeEmail(code({ params: { locale: 'fr', requestedAt: '2026-11-29T14:05:00Z' } }), deps),
    ).rejects.toThrow(ComposeError)
    await expect(
      composeEmail(code({ params: { locale: 'fr', sealed: seal(SECRET, { code: '1' }) } }), deps),
    ).rejects.toThrow(ComposeError)
  })
})

describe('an e-mail about a request « Être mis en relation » (#253)', () => {
  const intro = (template: string, params: Record<string, string>, sendingApp = 'investor') =>
    row({
      template,
      sendingApp: sendingApp as OutboxRow['sendingApp'],
      params: { locale: 'fr', firstName: 'Inès', introductionId: 'x', ...params },
    })

  it('carries sales’s message as written, escaped, with the button to her space', async () => {
    const mail = await composeEmail(
      intro('introduction.proposed', { message: 'Bonjour Inès,\n\nÀ <bientôt> & merci.' }),
      deps,
    )
    expect(mail.text.includes('À <bientôt> & merci.')).toBe(true)
    expect(mail.html.includes('À &lt;bientôt&gt; &amp; merci.')).toBe(true)
    expect(mail.html.includes('<bientôt>')).toBe(false)
    expect(mail.text.includes('https://investor.example.test/')).toBe(true)
    // As every notice, the line that tells her to open her space her own way.
    const ownWay = t('email.notice.own_way', 'fr')
    expect(mail.text.includes(ownWay) && mail.html.includes(escapeHtml(ownWay))).toBe(true)
  })

  it('closes in the house’s words, with her first name and nothing else of the request', async () => {
    const mail = await composeEmail(intro('introduction.closed', { reason: 'unreachable' }), deps)
    expect(mail.text.includes('Inès')).toBe(true)
    expect(mail.text.includes('unreachable')).toBe(false)
  })

  it('names the adviser and the firm that invite her, leads to the invitation, and no more', async () => {
    const invited = (more: Record<string, string>) =>
      intro('introduction.invited', {
        adviser: 'Benoît Lormel',
        firm: 'Cabinet Lormel Conseil',
        civility: 'Mme',
        lastName: 'Kervella',
        ...more,
      })
    const mail = await composeEmail(invited({}), deps)
    expect(mail.subject).toBe('Un conseiller vous invite')
    expect(mail.text.includes('Bonjour Madame Kervella,')).toBe(true)
    expect(
      mail.text.includes(
        'Benoît Lormel, du Cabinet Lormel Conseil, vous invite à rejoindre son cabinet.',
      ),
    ).toBe(true)
    expect(mail.text.includes('https://investor.example.test/conseiller')).toBe(true)
    const elided = await composeEmail(
      invited({ firm: 'Hélianthe Patrimoine', civility: '', lastName: '' }),
      deps,
    )
    expect(elided.text.includes('Bonjour,')).toBe(true)
    expect(elided.text.includes('Benoît Lormel, d’Hélianthe Patrimoine, vous invite')).toBe(true)
    const english = await composeEmail(
      row({
        template: 'introduction.invited',
        params: {
          locale: 'en',
          introductionId: 'x',
          adviser: 'Benoît Lormel',
          firm: 'Cabinet Lormel Conseil',
          civility: 'M.',
          lastName: 'Rouvière',
        },
      }),
      deps,
    )
    expect(english.text.includes('Dear Mr Rouvière,')).toBe(true)
    expect(english.text.includes('Benoît Lormel, of Cabinet Lormel Conseil, invites you')).toBe(
      true,
    )
  })

  it('is refused from another space than the investor’s, or of a template it does not know', async () => {
    await expect(
      composeEmail(intro('introduction.proposed', { message: 'x' }, 'partner'), deps),
    ).rejects.toThrow(ComposeError)
    await expect(composeEmail(intro('introduction.other', {}), deps)).rejects.toThrow(ComposeError)
  })
})

describe('the subject the back office’s log names (BO-92)', () => {
  const of = (template: string, sendingApp = 'investor', params: Record<string, string> = {}) =>
    subjectKeyOf({ template, sendingApp, params })
  it('is the key the e-mail is written with, by template and app', () => {
    expect([
      of('sign-in.partner', 'partner'),
      of('signature-code'),
      of('signature-code', 'investor', { mode: 'file' }),
      of('signature-code', 'investor', { mode: 'entity_update' }),
      of('invitation.E2'),
      of('introduction.proposed'),
      of('notice.E6', 'partner'),
      of('notice.E6'),
      of('push.N7'),
      of('notice.E42'),
    ]).toEqual([
      'email.sign_in.partner.subject',
      'email.signature_code.subject',
      'email.file_code.subject',
      'email.entity_update_code.subject',
      'email.invitation.E2.subject',
      'email.introduction.proposed.subject',
      'email.notice.E6.partner.subject',
      'email.notice.E6.subject',
      null,
      null,
    ])
  })

  it('is read from the line of the log, the parameters it keeps: a file’s code stays a file’s', () => {
    const code = row({
      template: 'signature-code',
      params: { locale: 'fr', mode: 'file', code: 'sealed' },
    })
    const line = logLine(code, MAILBOX)
    expect(subjectKeyOf(line)).toBe('email.file_code.subject')
    expect('code' in line.params).toBe(false)
  })
})

describe('the daily summary (PAR-80)', () => {
  const summary = (
    params: Record<string, string>,
    sendingApp: OutboxRow['sendingApp'] = 'partner',
  ) => row({ template: 'summary', sendingApp, persona: 'cgp', params })
  it('counts what waits, in numbers only, greets the adviser and opens the space', async () => {
    const mail = await composeEmail(
      summary({
        locale: 'fr',
        name: 'Julien Abadie',
        subscriptions: '3',
        requests: '1',
        unread: '0',
      }),
      deps,
    )
    expect(mail.subject).toBe('Votre résumé du jour')
    const lines = [
      'Bonjour Julien Abadie,',
      '3 souscriptions à valider',
      '1 demande de 1vest à traiter',
      '0 notification non lue',
      'https://partner.example.test/',
      'ni montant, ni nom de client',
      'sans ce lien',
      '1vest ne vous demandera jamais',
      'Démonstration. Données fictives',
    ]
    expect(lines.filter((l) => !mail.text.includes(l))).toEqual([])
  })
  it('reads a count that is not a whole number as zero, in English by the English rule', async () => {
    const mail = await composeEmail(
      summary({ locale: 'en', name: 'J', subscriptions: '<b>', requests: '-2', unread: '1' }),
      deps,
    )
    expect(mail.text.includes('0 subscriptions to approve')).toBe(true)
    expect(mail.text.includes('0 requests from 1vest')).toBe(true)
    expect(mail.text.includes('1 unread notification')).toBe(true)
  })
  it('is refused from any space but the partners’', async () => {
    await expect(composeEmail(summary({ locale: 'fr' }, 'investor'), deps)).rejects.toThrow(
      ComposeError,
    )
  })
})

describe('the adviser’s reminder of a file (E9, D2 v173 `PAR-26-etats` state 1)', () => {
  const reminder = (params: Record<string, string>) =>
    row({
      template: 'file.reminder',
      params: {
        locale: 'fr',
        code: 'N12',
        target: '/file/update',
        civility: 'Mme',
        lastName: 'Ravier',
        adviser: 'Julien Abadie',
        ...params,
      },
    })

  it('greets the client, names the adviser who asks, and opens the update', async () => {
    const mail = await composeEmail(reminder({}), deps)
    expect(mail.subject).toBe('Une information de votre dossier est à mettre à jour')
    expect(mail.text.includes('Bonjour Madame Ravier,')).toBe(true)
    expect(
      mail.text.includes(
        'Une information de votre dossier investisseur doit être mise à jour. Cela prend quelques minutes dans votre espace, à la demande de votre conseiller, Julien Abadie.',
      ),
    ).toBe(true)
    expect(mail.text.includes('https://investor.example.test/file/update')).toBe(true)
    expect(mail.text.includes(t('email.notice.own_way', 'fr'))).toBe(true)
    expect(mail.fromName).toBe('1vest · Espace investisseurs · Démo')
    expect(subjectKeyOf(reminder({}))).toBe('email.file_reminder.subject')
  })

  it('says « Monsieur », « Bonjour, » without a civility, and writes English to an English reader', async () => {
    expect((await composeEmail(reminder({ civility: 'M.' }), deps)).text).toContain(
      'Bonjour Monsieur Ravier,',
    )
    expect((await composeEmail(reminder({ civility: '' }), deps)).text).toContain('Bonjour,')
    const nameless = await composeEmail(reminder({ lastName: '' }), deps)
    expect(nameless.text.includes('Bonjour,')).toBe(true)
    expect(nameless.text.includes('Madame')).toBe(false)
    const english = await composeEmail(reminder({ locale: 'en' }), deps)
    expect(english.text.includes('Dear Mrs Ravier,')).toBe(true)
    expect(english.text.includes('at the request of your adviser, Julien Abadie.')).toBe(true)
  })

  it('keeps a name as written, and opens a page of the investor portal only', async () => {
    const mail = await composeEmail(reminder({ adviser: 'A $& B', target: '//evil.test/x' }), deps)
    expect(mail.text.includes('votre conseiller, A $& B.')).toBe(true)
    const named = await composeEmail(reminder({ lastName: "$& d'Arc" }), deps)
    expect(named.text.includes("Bonjour Madame $& d'Arc,")).toBe(true)
    expect(mail.text.includes('evil.test')).toBe(false)
    await expect(composeEmail({ ...reminder({}), sendingApp: 'partner' }, deps)).rejects.toThrow(
      ComposeError,
    )
  })
})
