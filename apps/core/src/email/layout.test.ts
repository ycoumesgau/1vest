import { createHash } from 'node:crypto'
import { readFileSync } from 'node:fs'
import { fileURLToPath } from 'node:url'
import { type MessageKey, t } from '@1vest/i18n'
import { describe, expect, it } from 'vitest'
import { seal } from '../domain/auth/secrets'
import type { OutboxRow } from '../domain/outbox/delivery'
import { composeEmail, type Mail } from './compose'
import { logoUrlOf } from './index'
import { COLOURS, LOGO as DRAWN, render } from './layout'

/**
 * The e-mail that leaves, as D0 v53 builds it (#99): a one-column table of 560 px at most, styles
 * inline, meant to stay light, and a text version with the same sentences in the same order;
 * neither holds an amount, a holding or an attachment (AGENTS rule 9).
 */
const SECRET = 'a-test-secret-of-at-least-thirty-two-characters'
const LOGO = 'https://core.example.test/email/onevest-logo.png'
const deps = {
  secret: SECRET,
  portalUrls: {
    investor: 'https://investor.example.test',
    partner: 'https://partner.example.test',
    backoffice: 'https://backoffice.example.test',
  },
  template: async () => null,
  logoUrl: LOGO,
}

const SIGNATURES = [
  'email.signature.investor',
  'email.signature.partner',
  'email.signature.backoffice',
  'email.signature.institutional',
] as const

const row = (over: Partial<OutboxRow>): OutboxRow => ({
  id: '00000000-0000-4000-8000-000000000001',
  channel: 'email',
  recipientUserId: null,
  recipientAddress: 'demo.mailbox+client1@example.test',
  template: 'notice.E6',
  persona: 'client1',
  sendingApp: 'investor',
  params: { locale: 'fr', target: '/subscriptions/abc' },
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

/** One row of every e-mail `core` sends, in both languages. */
function everyKind(locale: 'fr' | 'en'): [string, OutboxRow][] {
  const at = '2026-11-26T08:42:00.000Z'
  const rows: [string, OutboxRow][] = [
    ...(['investor', 'partner', 'backoffice'] as const).map((app): [string, OutboxRow] => [
      `sign-in.${app}`,
      row({
        template: `sign-in.${app}`,
        sendingApp: app,
        params: {
          locale,
          requestedAt: at,
          device: 'iPhone',
          validMinutes: '10',
          sealed: seal(SECRET, { code: '482913', link: `${deps.portalUrls[app]}/auth/link?t=x` }),
        },
      }),
    ]),
    ...['sign', 'file', 'bank_account', 'email_change', 'institutional'].map(
      (mode): [string, OutboxRow] => [
        `signature-code.${mode}`,
        row({
          template: 'signature-code',
          params: {
            locale,
            mode,
            requestedAt: at,
            validMinutes: '10',
            sealed: seal(SECRET, { code: '482913' }),
          },
        }),
      ],
    ),
    ...(['E2', 'E3'] as const).map((kind): [string, OutboxRow] => [
      `invitation.${kind}`,
      row({
        template: `invitation.${kind}`,
        params: {
          locale,
          validDays: '14',
          sentAt: at,
          sealed: seal(SECRET, { link: 'https://investor.example.test/invitation?token=abc' }),
          // What `issue` writes for E2 (`clientMailParams`); E3 has no adviser.
          ...(kind === 'E2'
            ? { adviser: 'Nadia Ferrand', firm: 'Hélianthe Patrimoine', adviserCivility: 'Mme' }
            : {}),
        },
      }),
    ]),
    [
      'invitation.E4',
      row({
        template: 'invitation.E4',
        sendingApp: 'partner',
        params: {
          locale,
          validDays: '14',
          sentAt: at,
          sealed: seal(SECRET, { link: 'https://partner.example.test/auth/invitation?token=abc' }),
          invitee: 'Aurèle Vintrac',
          inviter: 'Nadia Ferrand',
          firm: 'Hélianthe Patrimoine',
          firmRole: 'adviser',
        },
      }),
    ],
    ...(['E1', 'E5', 'E6', 'E7', 'E8', 'E9', 'E10', 'E11'] as const).flatMap((kind) =>
      (['investor', 'partner'] as const).map((app): [string, OutboxRow] => [
        `notice.${kind}.${app}`,
        row({ template: `notice.${kind}`, sendingApp: app, params: { locale, target: '/' } }),
      ]),
    ),
    [
      'summary',
      row({
        template: 'summary',
        sendingApp: 'partner',
        params: { locale, name: 'Julien Abadie', subscriptions: '3', requests: '1', unread: '2' },
      }),
    ],
    [
      'introduction.proposed',
      row({
        template: 'introduction.proposed',
        params: {
          locale,
          firstName: 'Inès',
          introductionId: 'x',
          message: 'Bonjour Inès,\n\nÀ bientôt.',
        },
      }),
    ],
    [
      'introduction.invited',
      row({
        template: 'introduction.invited',
        params: {
          locale,
          firstName: 'Inès',
          introductionId: 'x',
          adviser: 'Benoît Lormel',
          firm: 'Cabinet Lormel Conseil',
          civility: 'Mme',
          lastName: 'Kervella',
        },
      }),
    ],
    [
      'introduction.closed',
      row({
        template: 'introduction.closed',
        params: { locale, firstName: 'Inès', introductionId: 'x' },
      }),
    ],
  ]
  return rows
}

const decode = (v: string) =>
  v
    .replaceAll('&lt;', '<')
    .replaceAll('&gt;', '>')
    .replaceAll('&quot;', '"')
    .replaceAll('&#39;', "'")
    .replaceAll('&amp;', '&')

/** The sentences of the HTML: each block's text, the tags dropped. */
const blocks = (html: string) =>
  [...html.matchAll(/<(p|li|h1|a)\b[^>]*>([\s\S]*?)<\/\1>/g)]
    .map((m) => decode((m[2] ?? '').replace(/<[^>]+>/g, '')).trim())
    .filter(Boolean)

async function mails(): Promise<[string, Mail][]> {
  const out: [string, Mail][] = []
  for (const locale of ['fr', 'en'] as const) {
    for (const [name, r] of everyKind(locale))
      out.push([`${name} ${locale}`, await composeEmail(r, deps)])
  }
  return out
}

describe('the e-mail that leaves (D0 v53, #99)', () => {
  it('is one column of 560 px at most, every style inline, its colours written out', async () => {
    const palette = new Set<string>(Object.values(COLOURS))
    for (const [name, mail] of await mails()) {
      const html = mail.html
      const checks = [
        html.startsWith('<!DOCTYPE html>'),
        html.includes('<meta name="color-scheme" content="light only">'),
        html.includes('max-width:560px'),
        // Outlook reads no `max-width`: a fixed column of 560, opened and closed for it alone.
        html.includes(
          '<!--[if mso]><table role="presentation" width="560" cellpadding="0" cellspacing="0" border="0" align="center"><tr><td><![endif]-->',
        ) && html.includes('<!--[if mso]></td></tr></table><![endif]-->'),
        // No stylesheet, no class: a mail client keeps neither.
        /<style|<link|\sclass=/.test(html),
        // Every ground written where a client reads it: the page, the band, the card, the foot.
        html.includes(
          `<body bgcolor="${COLOURS.bg}" style="margin:0;padding:0;background:${COLOURS.bg};`,
        ),
        html.includes(
          `bgcolor="${COLOURS.bg}" style="background:${COLOURS.bg}"><tr><td align="center"`,
        ),
        html.includes(
          `<td bgcolor="${COLOURS.surface}" style="padding:32px;border-radius:8px;background:${COLOURS.surface};color:${COLOURS.text}">`,
        ),
        html.includes(`<td style="padding:20px 32px 0;color:${COLOURS.muted}">`),
        // No colour but the light theme's.
        [...html.matchAll(/#[0-9a-f]{6}\b/gi)].every((m) => palette.has(m[0].toLowerCase())),
        // The logo, a PNG of `core`, 22 px high, named for a reader who blocks images.
        html.includes(`<img src="${LOGO}" width="121" height="28" alt="1vest"`),
      ]
      expect([name, ...checks]).toEqual([
        name,
        ...[true, true, true, true, false],
        ...[true, true, true, true, true, true],
      ])
    }
  })

  it('holds the same sentences in its HTML and its text version, in the same order', async () => {
    for (const [name, mail] of await mails()) {
      const said = blocks(mail.html)
      // The brand head is the app's name, the sender's; the title is the subject: the text
      // repeats neither.
      const [, title, ...rest] = said
      expect([name, title]).toEqual([name, mail.subject])
      // Each link's label is in the text, beside the whole link.
      const lines = mail.text
        .split('\n\n')
        .flatMap((l) => l.split('\n'))
        .filter((l) => l !== '—')
        .map((l) => l.replace(/^- /, '').replace(/ ?: https?:\/\/\S+$/, ''))
      expect([name, lines]).toEqual([name, rest])
      for (const href of mail.text.match(/https?:\/\/\S+/g) ?? []) {
        expect([name, mail.html.includes(`href="${href.replaceAll('&', '&amp;')}"`)]).toEqual([
          name,
          true,
        ])
      }
    }
  })

  it('ends with R10 over a rule, its lead in bold; a notice then says why and where to stop it', async () => {
    for (const [name, mail] of await mails()) {
      const locale = name.endsWith(' en') ? 'en' : 'fr'
      const lead = t('ui.mail.demo.lead', locale)
      const lines = mail.text.split('\n\n')
      const demo = lines.findIndex((l) => l.startsWith(lead))
      // Not the security notice (E1), which cannot be turned off, as no code or invitation.
      const notice = /^(notice\.E([5-9]|1[01])\.|summary|introduction)/.test(name)
      const app = name.includes('.partner') || name.startsWith('summary') ? 'partner' : 'investor'
      const why = name.startsWith('summary')
        ? t('email.summary.why', locale)
        : t(`ui.mail.why.${app}`, locale)
      const page =
        app === 'partner'
          ? 'https://partner.example.test/profil#notifications'
          : 'https://investor.example.test/profil/securite'
      const colon = locale === 'fr' ? ' : ' : ': '
      expect([name, lines.slice(demo + 1), mail.text.split(why).length - 1]).toEqual([
        name,
        notice ? [`${why} ${t('ui.mail.preferences', locale)}${colon}${page}`] : [],
        notice ? 1 : 0,
      ])
      // Signed, as every e-mail of its app (D0 v53), the sign-in too, before the foot.
      const signedBy = lines[lines.indexOf('—') - 1]
      const signature = t(`email.signature.${name.split(/[. ]/)[1] ?? ''}` as MessageKey, locale)
      expect([name, signedBy]).toEqual([name, name.startsWith('sign-in.') ? signature : signedBy])
      expect([name, SIGNATURES.some((k) => t(k, locale) === signedBy)]).toEqual([name, true])
      const html = mail.html
      expect([
        name,
        html.split(`<b style="color:${COLOURS.text}">${lead}</b>`).length - 1,
        html.includes(`border-top:1px solid ${COLOURS.border}"><b style=`),
        html.includes(`href="${page}"`),
      ]).toEqual([name, 1, true, notice])
    }
  })

  it('names, under the button of E2, the adviser and their firm', async () => {
    for (const [name, mail] of await mails()) {
      const locale = name.endsWith(' en') ? 'en' : 'fr'
      const e2 = name.startsWith('invitation.E2')
      const line = `${t('ui.mail.adviser.f', locale)}\nNadia Ferrand, Hélianthe Patrimoine`
      expect([name, mail.text.includes(line)]).toEqual([name, e2])
      expect([
        name,
        mail.html.includes('Nadia Ferrand, Hélianthe Patrimoine'),
        mail.html.includes('font-weight:600;text-align:center">NF</div>'),
      ]).toEqual([name, e2, e2])
    }
  })

  it('holds no amount, no holding and no attachment, in either version', async () => {
    for (const [name, mail] of await mails()) {
      const both = `${mail.subject}\n${mail.text}\n${mail.html}`
      expect([name, /€|\bEUR\b|Content-Disposition|cid:|data:/i.test(both)]).toEqual([name, false])
      // A holding: a number of units, as a portal writes it (« 126,023 parts »).
      // An amount in words or in figures: « 100 000 euros », « 12 000,00 ».
      expect([
        name,
        /\d[\d\s\u202f\u00a0.,]*euros?\b|\d{1,3}(?:[\s\u202f\u00a0.]\d{3})+,\d{2}\b/i.test(both),
      ]).toEqual([name, false])
      expect([name, /\d[\d\s\u202f\u00a0.,]*(?:parts?|units?)\b/i.test(both)]).toEqual([
        name,
        false,
      ])
      expect([name, Object.keys(mail).sort()]).toEqual([
        name,
        ['fromName', 'html', 'labels', 'subject', 'text', 'to'],
      ])
    }
  })

  it('escapes every text, and draws no image without the logo’s address', () => {
    const hostile = (n: number) => `<i>${n}</i> & "<script>x</script>"`
    const letter = {
      app: 'investor' as const,
      locale: 'fr' as const,
      title: '<script>alert(1)</script>\nBcc: x',
      body: [hostile(1)],
      list: [hostile(2)],
      action: { label: hostile(3), href: 'https://x.example.test/?a="><script>' },
      after: [hostile(4)],
      contact: { label: hostile(5), name: hostile(6), initials: hostile(12) },
      signature: hostile(7),
      foot: [hostile(8), `Démonstration. ${hostile(9)}`],
      preferences: { why: hostile(10), label: hostile(11), href: 'https://x.example.test/"><i>' },
    }
    const bare = render(letter).html
    const logo = render({ ...letter, logoUrl: 'https://x.example.test/"><script>' }).html
    expect([
      bare.includes('<script>') || logo.includes('<script>'),
      bare.includes('<i>') || logo.includes('<i>'),
      bare.includes('<img'),
      logo.includes('<img src="https://x.example.test/&quot;&gt;&lt;script&gt;"'),
      bare.split('&lt;i&gt;').length - 1,
      bare.includes('<title>&lt;script&gt;alert(1)&lt;/script&gt; Bcc: x</title>'),
    ]).toEqual([false, false, false, true, 13, true])
  })

  it('serves the logo from `core`, only on a web address', () => {
    expect([
      logoUrlOf('https://core.example.test'),
      logoUrlOf('https://core.example.test/admin'),
      // A name and a password in `CORE_URL`, built so that no credential is written here.
      logoUrlOf(
        Object.assign(new URL('https://core.example.test'), { username: 'u', password: 'p' }).href,
      ),
      logoUrlOf('http://localhost:3000'),
      logoUrlOf('http://core.example.test'),
      logoUrlOf('javascript:alert(1)'),
      logoUrlOf('ftp://core.example.test'),
      logoUrlOf('not a url'),
      logoUrlOf(undefined),
    ]).toEqual([
      'https://core.example.test/email/onevest-logo.png',
      'https://core.example.test/email/onevest-logo.png',
      'https://core.example.test/email/onevest-logo.png',
      'http://localhost:3000/email/onevest-logo.png',
      undefined,
      undefined,
      undefined,
      undefined,
      undefined,
    ])
    // The PNG, twice the drawn size, drawn from the design system's SVG as this digest names it:
    // a new SVG or size turns this red until `node apps/core/scripts/email-logo.mjs` draws it again.
    const file = (path: string) => readFileSync(fileURLToPath(new URL(path, import.meta.url)))
    const png = file('../../public/email/onevest-logo.png')
    const svg = file('../../../../packages/ui/design-system/assets/Logos/onevest-logo.svg')
    expect([
      createHash('sha256').update(svg).digest('hex'),
      png.subarray(1, 4).toString('ascii'),
      png.readUInt32BE(16),
      png.readUInt32BE(20),
    ]).toEqual([
      '81ccc028d5b4202df9db0fe71aa71c2d4c92a1e1b26a85140a79473100deb7c4',
      'PNG',
      DRAWN.width * 2,
      DRAWN.height * 2,
    ])
  })
})
