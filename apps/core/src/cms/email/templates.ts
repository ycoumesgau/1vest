import { type MessageKey, t } from '@1vest/i18n'

/**
 * The e-mail templates the domain sends, by key, with the placeholders each may use and the ones
 * it must hold. The texts live in the CMS (collection `email-templates`), edited by the builders
 * in French and English; the defaults of `packages/i18n` seed it. The sign-in (E1), then E2 to E10
 * (foundations 12, #371, #147): an invitation, and a notice per kind, with the adviser's own words
 * where a notice tells them of a client's operation, file or holding (E6, E8, E10).
 */
type Spec = {
  /** The placeholders a field may hold. */
  placeholders: readonly string[]
  /** Those the body (or, when it has one, the note) must hold. */
  required: readonly string[]
  /** Those that belong in the body only: a subject shows on a locked phone and in previews. */
  bodyOnly: readonly string[]
}
/** E1: the code beside the link (brand guide 6.1, rule 3), the date and the device (rule 2). */
export const SIGN_IN_PLACEHOLDERS = ['code', 'link', 'date', 'time', 'device', 'validMinutes']
const SIGN_IN: Spec = {
  placeholders: SIGN_IN_PLACEHOLDERS,
  required: ['code'],
  bodyOnly: ['code', 'link'],
}
/** E2 to E4: when the invitation was sent and how long its link works (brand guide 6.1, rule 2). */
const INVITATION: Spec = {
  placeholders: ['date', 'time', 'days'],
  required: ['date', 'time', 'days'],
  bodyOnly: [],
}
/**
 * E4 of the partner portal (PAR-60): the invited adviser, the inviter, the firm, the role. When
 * it was sent and how long the link works are said under the button, by a line of the code's
 * texts (`email.invitation.E4.partner.sent`), so the body need not hold them.
 */
const ADVISER_INVITATION: Spec = {
  placeholders: ['date', 'time', 'days', 'invitee', 'inviter', 'firm', 'role'],
  required: [],
  bodyOnly: [],
}
/**
 * E4 to the legal representative the tax self-certification is sent to (#1152): the entity it is
 * signed for, beside when it was sent and how long its link works.
 */
const SIGNATORY_INVITATION: Spec = {
  placeholders: ['date', 'time', 'days', 'entity'],
  required: ['date', 'time', 'days', 'entity'],
  bodyOnly: [],
}
/** E5 to E10: what happened, in general words; no name, amount, fund or document (12). */
const NOTICE: Spec = { placeholders: [], required: [], bodyOnly: [] }

export const EMAIL_TEMPLATES = {
  'sign-in.investor': SIGN_IN,
  'sign-in.partner': SIGN_IN,
  'sign-in.backoffice': SIGN_IN,
  'invitation.E2': INVITATION,
  'invitation.E3': INVITATION,
  'invitation.E4': INVITATION,
  'invitation.E4.partner': ADVISER_INVITATION,
  'invitation.E4.signatory': SIGNATORY_INVITATION,
  'notice.E5': NOTICE,
  'notice.E6': NOTICE,
  'notice.E6.partner': NOTICE,
  'notice.E7': NOTICE,
  'notice.E8': NOTICE,
  'notice.E8.partner': NOTICE,
  'notice.E9': NOTICE,
  /** Something new on a holding: a fund event (N17), a redemption that moved (N19). */
  'notice.E10': NOTICE,
  'notice.E10.partner': NOTICE,
  /** A remuneration statement is available (N20), to the head of the firm. */
  'notice.E11': NOTICE,
} as const satisfies Record<string, Spec>

export type EmailTemplateKey = keyof typeof EMAIL_TEMPLATES
export const EMAIL_TEMPLATE_KEYS = Object.keys(EMAIL_TEMPLATES) as EmailTemplateKey[]
export const isTemplateKey = (key: string): key is EmailTemplateKey => key in EMAIL_TEMPLATES

export type EmailTemplate = {
  key: EmailTemplateKey
  subject: string
  body: string
  action: string
  footer: string
}

export type Locale = 'fr' | 'en'

/** Reads a text of `packages/i18n` by key; the seed passes one that prefers a builder's words. */
export type Say = (key: string) => string

/**
 * The seeded text of a template, from `packages/i18n`. `say` reads the keys that are the
 * template's own (`templateSources`); what several e-mails share (a footer, the notices' button)
 * is read from the code.
 */
export function defaultTemplate(
  key: EmailTemplateKey,
  locale: Locale,
  say: Say = (k) => t(k as MessageKey, locale),
): EmailTemplate {
  if (key.startsWith('sign-in.')) {
    const audience = key.slice('sign-in.'.length)
    return {
      key,
      subject: say(`email.sign_in.${audience}.subject`),
      body: say(`email.sign_in.${audience}.body`),
      action: t('email.sign_in.action', locale),
      footer: t('email.footer', locale),
    }
  }
  if (key === 'invitation.E4.partner') {
    const of = (part: string) => say(`email.invitation.E4.partner.${part}`)
    return {
      key,
      subject: of('subject'),
      // The greeting and the body, as two paragraphs.
      body: `${of('greeting')}\n\n${of('body')}`,
      action: of('action'),
      footer: t('email.footer', locale),
    }
  }
  if (key.startsWith('invitation.')) {
    const kind = key.slice('invitation.'.length)
    return {
      key,
      subject: say(`email.invitation.${kind}.subject`),
      body: say(`email.invitation.${kind}.body`),
      action: say(`email.invitation.${kind}.action`),
      // Brand guide 6.1 rule 5: an invitation ends as a sign-in link does, « ignorez cet e-mail ».
      footer: t('email.footer', locale),
    }
  }
  const kind = key.slice('notice.'.length)
  return {
    key,
    subject: say(`email.notice.${kind}.subject`),
    body: say(`email.notice.${kind}.body`),
    action: t('email.notice.action', locale),
    footer: t('email.notice.footer', locale),
  }
}

/**
 * The keys of `packages/i18n` a template is seeded from and that no other e-mail reads: `texts`
 * does not hold them (`HELD_ELSEWHERE`), as an edit there would change nothing.
 */
export function templateSources(key: EmailTemplateKey): string[] {
  const read: string[] = []
  defaultTemplate(key, 'fr', (k) => {
    read.push(k)
    return ''
  })
  return read
}

/**
 * The footers the seed wrote before the e-mail named its sender (2026-12-01, foundations 12),
 * by language. A stored template still holding one was never edited by a builder: the seed
 * brings it to the current default. Any other footer is a builder's and stays.
 */
const PREVIOUS_FOOTERS: Record<Locale, readonly string[]> = {
  fr: [
    'Si vous n’êtes pas à l’origine de cette demande, ignorez cet e-mail.\n\n1vest ne vous demandera jamais vos coordonnées bancaires ou vos identifiants par e-mail ou par téléphone. Les adresses de nos collaborateurs se terminent exclusivement par @1vest.app.\n\nDémonstration. Données fictives, aucune opération réelle. 1vest est une société fictive.',
  ],
  en: [
    'If you did not request this, ignore this e-mail.\n\n1vest will never ask for your bank details or credentials by e-mail or phone. Our employees’ e-mail addresses end only in @1vest.app.\n\nDemo. Fictitious data, no real transaction. 1vest is a fictitious company.',
  ],
}

/** The footer a stored template should now hold, or null when it is to be left as it is. */
export function refreshedFooter(stored: string | null | undefined, locale: Locale): string | null {
  return stored != null && PREVIOUS_FOOTERS[locale].includes(stored)
    ? t('email.footer', locale)
    : null
}

const PLACEHOLDER = /\{\{\s*([A-Za-z]+)\s*\}\}/g

export const placeholdersIn = (text: string) => [...text.matchAll(PLACEHOLDER)].map((m) => m[1])

/**
 * What is wrong with a template's text, as messages for the builder; empty when it can be sent.
 * A placeholder the domain does not fill would reach the reader as braces.
 */
export function templateProblems(template: Partial<EmailTemplate>): string[] {
  const spec: Spec =
    template.key && isTemplateKey(template.key) ? EMAIL_TEMPLATES[template.key] : SIGN_IN
  const problems: string[] = []
  for (const field of ['subject', 'body', 'action', 'footer'] as const) {
    const value = template[field] ?? ''
    if (value.trim() === '') problems.push(`${field} is empty`)
    if (/[{}]/.test(value.replace(PLACEHOLDER, ''))) {
      problems.push(`${field} holds braces that are no placeholder`)
    }
    for (const name of placeholdersIn(value)) {
      if (!spec.placeholders.includes(name as string)) {
        problems.push(`${field} uses {{${name}}}, which is not filled`)
      } else if (field !== 'body' && spec.bodyOnly.includes(name as string)) {
        problems.push(`${field} uses {{${name}}}, which belongs in the body only`)
      }
    }
  }
  const held = placeholdersIn(template.body ?? '')
  for (const name of spec.required) {
    if (!held.includes(name)) problems.push(`body must hold {{${name}}}`)
  }
  return problems
}
