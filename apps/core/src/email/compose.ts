import { catalogue, type MessageKey, t } from '@1vest/i18n'
import {
  fill,
  paragraphs,
  type RenderedEmail,
  renderSignIn,
  when,
  withCodeBox,
} from '../cms/email/render'
import {
  defaultTemplate,
  type EmailTemplate,
  type EmailTemplateKey,
  type Locale,
} from '../cms/email/templates'
import { SIGN_IN_HELP } from '../domain/auth/help'
import { unseal } from '../domain/auth/secrets'
import type { Audience } from '../domain/auth/signIn'
import type { OutboxRow } from '../domain/outbox/delivery'
import { insideDemoMailbox, shownAddress } from '../domain/outbox/mailbox'
import { FILE_REMINDER, fileReminderText } from './file-reminder'
import { INTRODUCTION_TEMPLATES, type IntroductionTemplate, introductionText } from './introduction'
import { render } from './layout'

/** The adviser's e-mail of « Écrire à mon conseiller » (#1258), as `notify` names it. */
const CLIENT_MESSAGE = 'client.message'

/** A message ready for a transport: who it is from and to, its text, and the mailbox labels. */
export type Mail = RenderedEmail & {
  fromName: string
  to: string
  labels: string[]
}

export type ComposeDeps = {
  /** `AUTH_SECRET`: the sign-in code and link travel sealed in the outbox row. */
  secret: string
  portalUrls: Record<Audience, string>
  /** The CMS's template; null when it has none, and the seeded default is used. */
  template: (key: string, locale: Locale) => Promise<EmailTemplate | null>
  /** The preview of the back-office log: the code and the link are never shown. */
  masked?: boolean
  /** The logo's PNG, served by `core` (`/email/onevest-logo.png`); none, no image. */
  logoUrl?: string
}

/** The kinds of notice e-mail (foundations 12): E1 for the security notice N15, then E5 to E11. */
export const NOTICE_EMAILS = ['E1', 'E5', 'E6', 'E7', 'E8', 'E9', 'E10', 'E11'] as const
type NoticeEmail = (typeof NOTICE_EMAILS)[number]

const APPS = ['investor', 'partner', 'backoffice'] as const
type App = (typeof APPS)[number]

/**
 * The two labels that make one mailbox read like separate ones (build plan 9): the persona the
 * message is addressed to and the app that sent it. The composer names them; how the mailbox
 * applies them (filters per alias or labels set by its interface) is the transport's (#3).
 */
const label = (key: MessageKey, locale: Locale) => t(key, locale)

export class ComposeError extends Error {}

const localeOf = (row: OutboxRow): Locale => (row.params.locale === 'en' ? 'en' : 'fr')
const appOf = (row: OutboxRow): App => {
  if ((APPS as readonly string[]).includes(row.sendingApp)) return row.sendingApp as App
  throw new ComposeError(`unknown_app:${row.sendingApp}`)
}

/**
 * The key of an e-mail's subject, as the reader's language says it (the back office's log,
 * BO-92); null for a push or a row no template renders. A sign-in's subject is the default one:
 * the CMS may word it otherwise.
 */
export function subjectKeyOf(row: Pick<OutboxRow, 'template' | 'sendingApp' | 'params'>) {
  const known = (key: string) => (key in catalogue('fr') ? (key as MessageKey) : null)
  const [family, kind] = row.template.split('.')
  if (family === 'sign-in') return known(`email.sign_in.${kind}.subject`)
  if (row.template === 'signature-code') {
    return known(
      `email.${row.params.mode === 'file' ? 'file_code' : row.params.mode === 'entity_update' ? 'entity_update_code' : row.params.mode === 'tax_form' ? 'tax_form_code' : 'signature_code'}.subject`,
    )
  }
  if (row.template === 'summary') return known('email.summary.subject')
  if (row.template === SIGN_IN_HELP) return known('email.sign_in_help.subject')
  if (row.template === 'spot_check')
    return known(`email.spot_check.subject.${Number(row.params.count) === 1 ? 'one' : 'many'}`)
  if (row.template === FILE_REMINDER) return known('email.file_reminder.subject')
  if (row.template === CLIENT_MESSAGE) return known('email.client_message.subject')
  if (row.template === 'invitation.E4.signatory') return known('email.invitation.E4.signatory.log')
  if (family === 'invitation') {
    return row.sendingApp === 'partner'
      ? known(`email.invitation.${kind}.partner.log`)
      : known(`email.invitation.${kind}.subject`)
  }
  if (family === 'introduction') return known(`email.${row.template}.subject`)
  if (family === 'notice') {
    // An adviser reads about a client's operation or file, not their own (E6, E8).
    return (
      known(`email.notice.${kind}.${row.sendingApp}.subject`) ??
      known(`email.notice.${kind}.subject`)
    )
  }
  return null
}

/** Renders an e-mail row of the outbox. Throws `ComposeError` for a row it cannot render. */
export async function composeEmail(row: OutboxRow, deps: ComposeDeps): Promise<Mail> {
  const app = appOf(row)
  const locale = localeOf(row)
  const rendered = row.template.startsWith('sign-in.')
    ? await signIn(row, app, locale, deps)
    : row.template.startsWith('invitation.')
      ? await invitation(row, app, locale, deps)
      : row.template === 'signature-code'
        ? signatureCode(row, app, locale, deps)
        : row.template.startsWith('introduction.')
          ? introduction(row, app, locale, deps)
          : row.template === 'summary'
            ? summary(row, app, locale, deps)
            : row.template === 'spot_check'
              ? spotCheck(row, app, locale, deps)
              : row.template === FILE_REMINDER
                ? fileReminder(row, app, locale, deps)
                : row.template === CLIENT_MESSAGE
                  ? clientMessage(row, app, locale, deps)
                  : row.template === SIGN_IN_HELP
                    ? signInHelp(row, app, locale, deps)
                    : await notice(row, app, locale, deps)
  // The labels are the mailbox's, in French whatever the reader's language.
  const labels = [label(`email.label.app.${app}` as MessageKey, 'fr')]
  if (row.persona) labels.unshift(`${label('email.label.persona', 'fr')}${row.persona}`)
  // Header fields hold one line: a line break from a template must never add a header.
  return {
    ...rendered,
    subject: oneLine(rendered.subject),
    fromName: oneLine(t(`email.sender.${app}` as MessageKey, locale)),
    to: row.recipientAddress,
    labels: labels.map(oneLine),
  }
}

const oneLine = (text: string) => text.replace(/[\r\n]+/g, ' ')

/** Where one chooses one's notifications: INV-42's security page, PAR-80's section. */
const PREFERENCES_PATH = { investor: '/profil/securite', partner: '/profil#notifications' } as const

/**
 * The end of a notice (D0 v53): why it comes, and the page of one's own space that stops it. A
 * code, a sign-in, an invitation or the security notice (E1) has none: it cannot be turned off.
 */
function preferencesOf(app: App, locale: Locale, deps: ComposeDeps, why?: string) {
  if (app !== 'investor' && app !== 'partner') return undefined
  const base = deps.portalUrls[app]
  if (!base) return undefined
  return {
    why: why ?? t(`ui.mail.why.${app}`, locale),
    label: t('ui.mail.preferences', locale),
    href: new URL(PREFERENCES_PATH[app], base).toString(),
  }
}

/**
 * The CMS's template of an e-mail, or its seeded default when the CMS has none or cannot be
 * read: E2 to E9 went out in the code's words before they had templates, and an invitation
 * carries the only link of a sign-up, so a CMS outage never holds it back (#371).
 */
async function templateOf(key: EmailTemplateKey, locale: Locale, deps: ComposeDeps) {
  try {
    const stored = await deps.template(key, locale)
    if (stored) return stored
  } catch (error) {
    console.warn(
      `email: template ${key} unread, its default sent`,
      error instanceof Error ? error.name : 'error',
    )
  }
  return defaultTemplate(key, locale)
}

/** A template's text, its placeholders filled; a function, so a `$` in a value is kept. */
const filled = (text: string | null | undefined, values: Record<string, string>) =>
  paragraphs(fill(text ?? '', values))

async function signIn(
  row: OutboxRow,
  app: App,
  locale: Locale,
  deps: ComposeDeps,
): Promise<RenderedEmail> {
  if (row.template !== `sign-in.${app}`) throw new ComposeError(`unknown_template:${row.template}`)
  const key = row.template as EmailTemplate['key']
  const template = (await deps.template(key, locale)) ?? defaultTemplate(key, locale)
  let secret: { code?: string; link?: string }
  if (deps.masked) {
    secret = { code: '••••••', link: deps.portalUrls[app] || '#' }
  } else {
    try {
      secret = unseal(deps.secret, row.params.sealed ?? '')
    } catch {
      throw new ComposeError('sealed_unreadable')
    }
  }
  if (!secret.code || !secret.link) throw new ComposeError('sealed_unreadable')
  return renderSignIn(
    template,
    locale,
    {
      code: secret.code,
      link: secret.link,
      requestedAt: row.params.requestedAt ?? row.createdAt.toISOString(),
      device: row.params.device ?? '',
      validMinutes: row.params.validMinutes ?? '',
    },
    { app, logoUrl: deps.logoUrl },
  )
}

/**
 * The code that signs (INV-54), confirms a file (INV-48, `mode: 'file'`) or a new sign-in address
 * (INV-100, `mode: 'email_change'`): six digits, sealed like a sign-in code and masked in the back
 * office's preview. It names no amount, fund or document (foundations 12), and says when it was
 * asked for, so that a code nobody asked for is noticed.
 */
function signatureCode(row: OutboxRow, app: App, locale: Locale, deps: ComposeDeps): RenderedEmail {
  let code: string | undefined
  if (deps.masked) {
    code = '••••••'
  } else {
    try {
      code = unseal(deps.secret, row.params.sealed ?? '').code
    } catch {
      throw new ComposeError('sealed_unreadable')
    }
  }
  if (!code) throw new ComposeError('sealed_unreadable')
  if (!row.params.requestedAt || Number.isNaN(Date.parse(row.params.requestedAt))) {
    throw new ComposeError('no_requested_at')
  }
  const asked = when(row.params.requestedAt, locale)
  const keys =
    row.params.mode === 'file'
      ? ({ subject: 'email.file_code.subject', body: 'email.file_code.body' } as const)
      : row.params.mode === 'entity_update'
        ? ({
            subject: 'email.entity_update_code.subject',
            body: 'email.entity_update_code.body',
          } as const)
        : row.params.mode === 'tax_form'
          ? ({ subject: 'email.tax_form_code.subject', body: 'email.tax_form_code.body' } as const)
          : row.params.mode === 'email_change'
            ? ({
                subject: 'email.email_change_code.subject',
                body: 'email.email_change_code.body',
              } as const)
            : row.params.mode === 'bank_account'
              ? ({ subject: 'email.bank_code.subject', body: 'email.bank_code.body' } as const)
              : row.params.mode === 'billing_account'
                ? ({
                    subject: 'email.firm_bank_code.subject',
                    body: 'email.firm_bank_code.body',
                  } as const)
                : row.params.mode === 'attestation'
                  ? ({
                      subject: 'email.firm_attestation_code.subject',
                      body: 'email.firm_attestation_code.body',
                    } as const)
                  : row.params.mode === 'team'
                    ? ({
                        subject: 'email.team_code.subject',
                        body: 'email.team_code.body',
                      } as const)
                    : row.params.mode === 'vote'
                      ? ({
                          subject: 'email.vote_code.subject',
                          body: 'email.vote_code.body',
                        } as const)
                      : ({
                          subject: 'email.signature_code.subject',
                          body: 'email.signature_code.body',
                        } as const)
  // The code goes in the shared box, as the sign-in's does (`withCodeBox`).
  const boxed = withCodeBox(paragraphs(t(keys.body, locale)), locale)
  const values = { ...asked, validMinutes: row.params.validMinutes ?? '' }
  const body = boxed.body.map((paragraph) => fill(paragraph, values))
  // Brand guide 6.2: an LP signatory hears from Investor Relations, as when she votes (INV-28).
  const signature = t(
    row.params.mode === 'institutional' || row.params.mode === 'vote'
      ? 'email.signature.institutional'
      : (`email.signature.${app}` as MessageKey),
    locale,
  )
  return render({
    app,
    locale,
    title: t(keys.subject, locale),
    body,
    code: boxed.code && {
      ...(boxed.code.lead ? { lead: fill(boxed.code.lead, values) } : {}),
      value: code,
    },
    signature,
    foot: paragraphs(t('email.footer', locale)),
    logoUrl: deps.logoUrl,
  })
}

/** The kinds of invitation e-mail (foundations 12): the client, the LP contact, a colleague. */
export const INVITATION_EMAILS = ['E2', 'E3', 'E4'] as const
type InvitationEmail = (typeof INVITATION_EMAILS)[number]

/**
 * An invitation's e-mail (E2 to E4): who invites in general words, and the link that lets the
 * invited person ask for a code to this address. The link is sealed like a sign-in's, masked in
 * the back office's preview, and must lead to the portal that sends it: the investor portal, or
 * for an adviser invited by their firm head (E4, PAR-60) the partner portal.
 */
async function invitation(
  row: OutboxRow,
  app: App,
  locale: Locale,
  deps: ComposeDeps,
): Promise<RenderedEmail> {
  const parsed = /^invitation\.(E\d)(\.signatory)?$/.exec(row.template)
  const kind = parsed?.[1] as InvitationEmail | undefined
  if (!kind || !INVITATION_EMAILS.includes(kind)) {
    throw new ComposeError(`unknown_template:${row.template}`)
  }
  // E4 to the legal representative the tax form is sent to (#1152): it names the entity.
  const signatory = Boolean(parsed?.[2])
  if (signatory && (kind !== 'E4' || app !== 'investor')) {
    throw new ComposeError(`unknown_template:${row.template}`)
  }
  // Only the two portals an invitation opens; the back office is invited by no one.
  if (app !== 'investor' && app !== 'partner') throw new ComposeError(`unknown_app:${app}`)
  if (app === 'partner' && kind !== 'E4') throw new ComposeError(`unknown_template:${row.template}`)
  const base = deps.portalUrls[app]
  if (!base) throw new ComposeError(`no_portal_url:${app}`)
  let link: string
  if (deps.masked) {
    link = base
  } else {
    let opened: { link?: string }
    try {
      opened = unseal(deps.secret, row.params.sealed ?? '')
    } catch {
      throw new ComposeError('sealed_unreadable')
    }
    let url: URL
    try {
      url = new URL(opened.link ?? '')
    } catch {
      throw new ComposeError('sealed_unreadable')
    }
    // An invitation opens its own portal and nothing else.
    if (url.origin !== new URL(base).origin) throw new ComposeError('link_outside_portal')
    link = url.toString()
  }
  // Brand guide 6.1 rule 2: the e-mail says when the invitation was sent.
  if (!row.params.sentAt || Number.isNaN(Date.parse(row.params.sentAt))) {
    throw new ComposeError('no_sent_at')
  }
  if (app === 'partner') return adviserInvitation(row, locale, link, deps)
  if (signatory && !row.params.entity) throw new ComposeError('no_names')
  const template = await templateOf(
    signatory ? 'invitation.E4.signatory' : `invitation.${kind}`,
    locale,
    deps,
  )
  const values = {
    ...when(row.params.sentAt, locale),
    days: row.params.validDays ?? '',
    ...(signatory ? { entity: row.params.entity ?? '' } : {}),
  }
  const subject = fill(template.subject, values)
  const body = filled(template.body, values)
  const action = fill(template.action, values)
  // D0 v53: E2 names, under the button, the client's referent adviser and their firm.
  const p = row.params
  const contact =
    kind === 'E2' && p.adviser
      ? {
          label: t(p.adviserCivility === 'Mme' ? 'ui.mail.adviser.f' : 'ui.mail.adviser', locale),
          name: p.firm ? `${p.adviser}, ${p.firm}` : p.adviser,
          // As the kit's avatar: the first letters of the first two words of the name.
          initials: p.adviser
            .split(/[\s-]+/)
            .filter(Boolean)
            .slice(0, 2)
            .map((w) => w[0]?.toUpperCase())
            .join(''),
        }
      : undefined
  const signature = t(
    row.params.mode === 'institutional'
      ? 'email.signature.institutional'
      : (`email.signature.${app}` as MessageKey),
    locale,
  )
  return render({
    app,
    locale,
    title: subject,
    body,
    action: { label: action, href: link },
    contact,
    signature,
    foot: filled(template.footer, values),
    logoUrl: deps.logoUrl,
  })
}

/**
 * E4 of the partner portal (D2 v145, PAR-60 state 2 c): the firm head invites an adviser by
 * name. The invited adviser, the inviter and the firm only; when it was sent, and how long the
 * link works (brand guide 6.1 rules 1 and 2); « ignorez cet e-mail » (rule 5).
 */
async function adviserInvitation(
  row: OutboxRow,
  locale: Locale,
  link: string,
  deps: ComposeDeps,
): Promise<RenderedEmail> {
  const p = row.params
  if (!p.invitee || !p.inviter || !p.firm) throw new ComposeError('no_names')
  if (p.firmRole !== 'adviser' && p.firmRole !== 'firm_admin') throw new ComposeError('no_role')
  const template = await templateOf('invitation.E4.partner', locale, deps)
  const values = {
    ...when(p.sentAt as string, locale),
    days: p.validDays ?? '',
    invitee: p.invitee,
    inviter: p.inviter,
    firm: p.firm,
    role: t(`email.invitation.E4.partner.role.${p.firmRole}` as MessageKey, locale),
  }
  return render({
    app: 'partner',
    locale,
    title: fill(template.subject, values),
    body: filled(template.body, values),
    action: { label: fill(template.action, values), href: link },
    // How one signs in, « ignorez cet e-mail », and when it was sent: the code's texts.
    after: [
      fill(t('email.invitation.E4.partner.small', locale), values),
      fill(t('email.invitation.E4.partner.sent', locale), values),
    ],
    signature: t('email.signature.partner', locale),
    foot: filled(template.footer, values),
    logoUrl: deps.logoUrl,
  })
}

/**
 * A notice's e-mail: what happened in general words, a button to the page of the space, and the
 * reminder that the space can be opened without the link (brand guide 6.1). It carries no name,
 * amount, fund or document: those are read once signed in.
 */
async function notice(
  row: OutboxRow,
  app: App,
  locale: Locale,
  deps: ComposeDeps,
): Promise<RenderedEmail> {
  const kind = /^notice\.(E\d+)$/.exec(row.template)?.[1] as NoticeEmail | undefined
  if (!kind || !NOTICE_EMAILS.includes(kind)) {
    throw new ComposeError(`unknown_template:${row.template}`)
  }
  const base = deps.portalUrls[app]
  if (!base) throw new ComposeError(`no_portal_url:${app}`)
  // A page of this portal only: an absolute or protocol-relative target falls back to its home.
  let home: URL
  let page: URL
  try {
    home = new URL('/', base)
    page = new URL(row.params.target ?? '/', home)
  } catch {
    throw new ComposeError(`bad_url:${app}`)
  }
  const link = (page.origin === home.origin ? page : home).toString()
  // An adviser reads about a client's operation, file or holding, not their own (E6, E8, E10).
  const variant = `email.notice.${kind}.${app}.subject` in catalogue('fr') ? `.${app}` : ''
  const subjectKey = subjectKeyOf(row)
  if (!subjectKey) throw new ComposeError(`unknown_template:${row.template}`)
  // E1 is the security notice (N15), worded in the code's texts; E5 to E11 in the CMS (#371).
  const template =
    kind === 'E1'
      ? {
          subject: t(subjectKey, locale),
          body: t('email.notice.E1.body', locale),
          action: t('email.notice.action', locale),
          footer: t('email.notice.footer', locale),
        }
      : await templateOf(`notice.${kind}${variant}` as EmailTemplateKey, locale, deps)
  // An LP's users are signed by Investor Relations (brand guide 6.2).
  const signature = t(
    row.params.mode === 'institutional'
      ? 'email.signature.institutional'
      : (`email.signature.${app}` as MessageKey),
    locale,
  )
  return render({
    app,
    locale,
    title: template.subject,
    body: filled(template.body, {}),
    action: { label: template.action, href: link },
    // As every notice: the space opens one's own way, without the link (6.1, foundations 12).
    after: [t('email.notice.own_way', locale)],
    signature,
    foot: filled(template.footer, {}),
    // E1 is the security notice (N15): it cannot be turned off, so it names no settings.
    preferences: kind === 'E1' ? undefined : preferencesOf(app, locale, deps),
    logoUrl: deps.logoUrl,
  })
}

/**
 * PAR-80's daily summary (D2 v144, state 1): what waits in the space, in numbers only; never an
 * amount, a client's, fund's or document's name. The adviser's own name greets them.
 */
function summary(row: OutboxRow, app: App, locale: Locale, deps: ComposeDeps): RenderedEmail {
  if (app !== 'partner') throw new ComposeError(`unknown_template:${row.template}`)
  const base = deps.portalUrls.partner
  if (!base) throw new ComposeError('no_portal_url:partner')
  const link = new URL('/', base).toString()
  // « 0 souscription » in French, « 0 subscriptions » in English: the language's rule.
  const plural = new Intl.PluralRules(locale === 'fr' ? 'fr-FR' : 'en-GB')
  const n = (key: string) => {
    const value = Number(row.params[key] ?? '0')
    return Number.isInteger(value) && value >= 0 ? value : 0
  }
  const line = (key: 'subscriptions' | 'requests' | 'unread' | 'client_messages') =>
    t(
      `email.summary.${key}.${plural.select(n(key)) === 'one' ? 'one' : 'many'}` as MessageKey,
      locale,
    ).replace('{{n}}', String(n(key)))
  const subject = t('email.summary.subject', locale)
  const hello = t('email.summary.hello', locale).replace('{{name}}', row.params.name ?? '')
  const intro = t('email.summary.intro', locale)
  const lines = (['subscriptions', 'requests', 'unread'] as const).map(line)
  // « 1 message de client non lu » (D2 v214 state 4), only when one waits: v144's three lines else.
  if (n('client_messages') > 0) lines.push(line('client_messages'))
  const action = t('email.notice.action', locale)
  const safety = t('email.summary.safety', locale)
  // R12 and R10 (foundations 12): the anti-fraud line and the demo line, as every e-mail; then,
  // as every notice, why it comes and where it is stopped (D0 v53).
  return render({
    app,
    locale,
    title: subject,
    body: [hello, intro],
    list: lines,
    action: { label: action, href: link },
    after: [t('email.notice.own_way', locale)],
    signature: t('email.signature.partner', locale),
    foot: [safety, ...paragraphs(t('email.notice.footer', locale))],
    preferences: preferencesOf(app, locale, deps, t('email.summary.why', locale)),
    logoUrl: deps.logoUrl,
  })
}

/**
 * « Contrôler par sondage » (BO-51; D2 v196, state 12): to a firm's head, one a Paris day, how
 * many requests 1vest sends and the earliest date, then the button to the partner space. No
 * client name, no amount, no attachment (rule 9): the detail is in the space.
 */
function spotCheck(row: OutboxRow, app: App, locale: Locale, deps: ComposeDeps): RenderedEmail {
  if (app !== 'partner') throw new ComposeError(`unknown_template:${row.template}`)
  const base = deps.portalUrls.partner
  if (!base) throw new ComposeError('no_portal_url:partner')
  const n = Number(row.params.count ?? '1')
  const many = Number.isInteger(n) && n > 1
  const count = many ? n : 1
  const day = /^\d{4}-\d{2}-\d{2}$/.test(row.params.dueOn ?? '')
    ? (row.params.dueOn as string).split('-').reverse().join('/')
    : ''
  const fill = (text: string) =>
    text
      .replace('{{n}}', String(count))
      .replace('{{year}}', row.params.year ?? '')
      .replace('{{date}}', day)
  const which = many ? 'many' : 'one'
  const civility = row.params.civility === 'Mme' ? 'f' : row.params.civility === 'M.' ? 'm' : 'x'
  const hello = t(`email.spot_check.hello.${civility}` as MessageKey, locale).replace(
    '{{name}}',
    (civility === 'x' ? row.params.name : row.params.lastName) ?? '',
  )
  const subject = fill(t(`email.spot_check.subject.${which}` as MessageKey, locale))
  return render({
    app,
    locale,
    title: subject,
    body: [hello, fill(t(`email.spot_check.text.${which}` as MessageKey, locale))],
    action: {
      label: t(`email.spot_check.action.${which}` as MessageKey, locale),
      // One request: its sheet; several: the firm's list (D2 v194 state 12).
      href: new URL(sheetPath(row.params.path, many, row.params.year), base).toString(),
    },
    after: [t('email.notice.own_way', locale)],
    signature: t('email.signature.partner', locale),
    foot: [t('email.summary.safety', locale), ...paragraphs(t('email.notice.footer', locale))],
    preferences: preferencesOf(app, locale, deps, t('email.spot_check.why', locale)),
    logoUrl: deps.logoUrl,
  })
}

/**
 * One request: its client's or household's sheet of the partner portal, and nothing else.
 * Several: the year's annual attestation (PAR-62), whose banner lists them (D2 v198 17). Else
 * the dashboard.
 */
const sheetPath = (path: string | undefined, many: boolean, year: string | undefined) =>
  !many && path && /^\/clients\/(foyers\/)?[0-9a-f-]{36}#demandes-onevest$/.test(path)
    ? path
    : many && year && /^\d{4}$/.test(year)
      ? `/attestation/${year}`
      : '/'

/**
 * A request « Être mis en relation » (#253): sales's message when an adviser is proposed, the
 * firm's invitation by the adviser's and the firm's names, or the house's words when it is
 * closed, then the button to the investor space. Neither an amount nor
 * a fund name: the message is checked when it is written, the closing words hold none.
 */
function introduction(row: OutboxRow, app: App, locale: Locale, deps: ComposeDeps): RenderedEmail {
  const template = row.template as IntroductionTemplate
  if (!INTRODUCTION_TEMPLATES.includes(template) || app !== 'investor') {
    throw new ComposeError(`unknown_template:${row.template}`)
  }
  const base = deps.portalUrls.investor
  if (!base) throw new ComposeError('no_portal_url:investor')
  // The invitation's own page (INV-03) when a firm invites her; her home otherwise.
  const link = new URL(template === 'introduction.invited' ? '/conseiller' : '/', base).toString()
  const { subject, message } = introductionText(template, locale, row.params)
  const body = paragraphs(message)
  const action = t('email.notice.action', locale)
  // As every notice: she may open her space her own way, without the link (brand guide 6.1).
  const ownWay = t('email.notice.own_way', locale)
  return render({
    app,
    locale,
    title: subject,
    body,
    action: { label: action, href: link },
    after: [ownWay],
    signature: t('email.signature.investor', locale),
    foot: paragraphs(t('email.notice.footer', locale)),
    preferences: preferencesOf(app, locale, deps),
    logoUrl: deps.logoUrl,
  })
}

/**
 * The adviser's reminder of a file (E9 for N12, D2 v173 `PAR-26-etats` state 1): the client by
 * civility and name, the adviser who asks, then the button to the update in the investor space.
 * The same text PAR-26 previews (`fileReminderText`); never an amount, a holding or a document.
 */
function fileReminder(row: OutboxRow, app: App, locale: Locale, deps: ComposeDeps): RenderedEmail {
  if (app !== 'investor') throw new ComposeError(`unknown_template:${row.template}`)
  const base = deps.portalUrls.investor
  if (!base) throw new ComposeError('no_portal_url:investor')
  let home: URL
  let page: URL
  try {
    home = new URL('/', base)
    page = new URL(row.params.target ?? '/', home)
  } catch {
    throw new ComposeError('bad_url:investor')
  }
  // A page of this portal only, as every notice.
  const link = (page.origin === home.origin ? page : home).toString()
  const text = fileReminderText(locale, row.params)
  return render({
    app,
    locale,
    title: text.subject,
    body: text.body,
    action: { label: text.action, href: link },
    after: [t('email.notice.own_way', locale)],
    signature: t(
      row.params.mode === 'institutional'
        ? 'email.signature.institutional'
        : 'email.signature.investor',
      locale,
    ),
    foot: text.footer,
    preferences: preferencesOf(app, locale, deps),
    logoUrl: deps.logoUrl,
  })
}

/**
 * « Écrire à mon conseiller » (#1258; D2 v214 state 4): to the adviser a client wrote to, that a
 * client wrote, and the button to the message on the partner portal. No client name, subject,
 * text or attachment (foundations 12): all of it is in the space.
 */
function clientMessage(row: OutboxRow, app: App, locale: Locale, deps: ComposeDeps): RenderedEmail {
  if (app !== 'partner') throw new ComposeError(`unknown_template:${row.template}`)
  const base = deps.portalUrls.partner
  if (!base) throw new ComposeError('no_portal_url:partner')
  let home: URL
  let page: URL
  try {
    home = new URL('/', base)
    page = new URL(row.params.target ?? '/', home)
  } catch {
    throw new ComposeError('bad_url:partner')
  }
  const link = (page.origin === home.origin ? page : home).toString()
  const subject = t('email.client_message.subject', locale)
  return render({
    app,
    locale,
    title: subject,
    body: [t('email.client_message.body', locale)],
    action: { label: t('email.client_message.action', locale), href: link },
    after: [t('email.notice.own_way', locale)],
    signature: t('email.signature.partner', locale),
    foot: [t('email.summary.safety', locale), ...paragraphs(t('email.notice.footer', locale))],
    preferences: preferencesOf(app, locale, deps),
    logoUrl: deps.logoUrl,
  })
}

export { insideDemoMailbox }

/**
 * « Écrire à 1vest » of « Aide à la connexion » (#1242), to the demo mailbox only: who wrote,
 * from which portal and when, then the message as typed. No button, no preferences: the visitor
 * has no account to open, and nothing goes back to the address typed (rule 9): the service writes
 * the row to the demo mailbox only, and the delivery refuses any other address (#160).
 */
function signInHelp(row: OutboxRow, app: App, locale: Locale, deps: ComposeDeps): RenderedEmail {
  const sent = when(row.params.sentAt ?? new Date().toISOString(), locale)
  const subject = t('email.sign_in_help.subject', locale)
  return render({
    app,
    locale,
    title: subject,
    body: [
      fill(t('email.sign_in_help.lead', locale), {
        portal: t(`email.sign_in_help.portal.${app}` as MessageKey, locale),
        date: sent.date,
        time: sent.time,
      }),
      // The back office's preview masks the address typed, as any outside address (#160).
      fill(t('email.sign_in_help.from', locale), {
        from: deps.masked
          ? shownAddress(row.params.from ?? '', undefined)
          : (row.params.from ?? ''),
      }),
      ...paragraphs(row.params.message ?? ''),
    ],
    foot: paragraphs(t('email.notice.footer', locale)),
    logoUrl: deps.logoUrl,
  })
}
