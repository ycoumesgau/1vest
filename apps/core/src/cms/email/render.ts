import { t } from '@1vest/i18n'
import { escapeHtml, type RenderedEmail, render } from '../../email/layout'
import type { EmailTemplate, Locale } from './templates'

export { escapeHtml, type RenderedEmail }

export type SignInParams = {
  code: string
  link: string
  requestedAt: string
  device: string
  validMinutes: string
}

export const fill = (text: string, values: Record<string, string>) =>
  text.replace(/\{\{\s*([A-Za-z]+)\s*\}\}/g, (_, name: string) => values[name] ?? '')

export const paragraphs = (text: string) =>
  text
    .split(/\n{2,}/)
    .map((p) => p.trim())
    .filter(Boolean)

/** Paris time: the demo's users are in France (foundations 12: the date of the request). */
export function when(iso: string, locale: Locale) {
  const date = new Date(iso)
  const tag = locale === 'fr' ? 'fr-FR' : 'en-GB'
  return {
    date: new Intl.DateTimeFormat(tag, { dateStyle: 'long', timeZone: 'Europe/Paris' }).format(
      date,
    ),
    time: new Intl.DateTimeFormat(tag, { timeStyle: 'short', timeZone: 'Europe/Paris' }).format(
      date,
    ),
  }
}

type App = 'investor' | 'partner' | 'backoffice'

const CODE = /\{\{\s*code\s*\}\}/
/** A sentence's end, whatever a builder wrote before the code: « … ce code : », « … le code. ». */
const LEAD_END = /[\s\u00a0:.,;]+$/
const AFTER_START = /^[\s\u00a0:.,;]+/

/**
 * Takes the code out of the body, to show it in its own box (D0 v53, `.iv-mail__code`): the
 * paragraph before a paragraph made of the code alone is the box's sentence; a code in the middle
 * of a sentence (the former default, still stored in the CMS: « … saisir le code {{code}}. »)
 * leaves the words before it as the sentence, ending in a colon, and the words after it as a
 * paragraph of their own. A body that names the code twice keeps the later ones in the text.
 * Placeholders other than the code are untouched: the caller fills them.
 */
export function withCodeBox(
  body: string[],
  locale: Locale,
): { body: string[]; code?: { lead?: string } } {
  const at = body.findIndex((paragraph) => CODE.test(paragraph))
  if (at < 0) return { body }
  const paragraph = body[at] as string
  const colon = locale === 'fr' ? '\u00a0:' : ':'
  const [before = '', ...rest] = paragraph.split(CODE)
  const after = rest.join('{{code}}').replace(AFTER_START, '').trim()
  const lead = before.replace(LEAD_END, '').trim()
  if (lead) {
    const kept = body.filter((_, i) => i !== at)
    kept.splice(at, 0, ...(after ? [after] : []))
    return { body: kept, code: { lead: `${lead}${colon}` } }
  }
  // The code alone: the sentence before it, when it ends in a colon, is the box's sentence.
  const previous = at > 0 ? (body[at - 1] as string) : ''
  const asks = /[:]\s*$/.test(previous.replace(/\u00a0/g, ' '))
  const kept = body.filter((_, i) => i !== at && !(asks && i === at - 1))
  kept.splice(asks ? at - 1 : at, 0, ...(after ? [after] : []))
  return { body: kept, code: asks ? { lead: previous.trim() } : {} }
}

/**
 * The sign-in e-mail (E1) from its CMS template, in the e-mail's frame (`email/layout.ts`). The
 * code is shown in a box of its own, large, in one piece to copy (`withCodeBox`); the link is a
 * button and, for a mail client without HTML, a line of the text. What the builder writes is text: it is escaped, never HTML.
 * The app is the caller's, the one that sends it; the template's key names it otherwise. Signed
 * as every e-mail of that app (D0 v53).
 */
export function renderSignIn(
  template: EmailTemplate,
  locale: Locale,
  params: SignInParams,
  options: { app?: App; logoUrl?: string } = {},
): RenderedEmail {
  const values = {
    ...when(params.requestedAt, locale),
    code: params.code,
    link: params.link,
    device: params.device || t('email.device_unknown', locale),
    validMinutes: params.validMinutes,
  }
  const app = options.app ?? (template.key.split('.')[1] as App)
  const boxed = withCodeBox(paragraphs(template.body), locale)
  return render({
    app,
    locale,
    title: fill(template.subject, values),
    body: boxed.body.map((paragraph) => fill(paragraph, values)),
    code: boxed.code && {
      ...(boxed.code.lead ? { lead: fill(boxed.code.lead, values) } : {}),
      value: params.code,
    },
    action: { label: fill(template.action, values), href: params.link },
    signature: t(`email.signature.${app}`, locale),
    foot: paragraphs(fill(template.footer, values)),
    logoUrl: options.logoUrl,
  })
}
