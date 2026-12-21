import { type MessageKey, t } from '@1vest/i18n'

type Locale = 'fr' | 'en'
export type RenderedEmail = { subject: string; text: string; html: string }

export const escapeHtml = (value: string) =>
  value
    .replaceAll('&', '&amp;')
    .replaceAll('<', '&lt;')
    .replaceAll('>', '&gt;')
    .replaceAll('"', '&quot;')
    .replaceAll("'", '&#39;')

/** A title is a subject: one line, whatever a template holds. */
const oneLine = (text: string) => text.replace(/[\r\n]+/g, ' ')

/**
 * The e-mail that leaves, as design system D0 v53 builds it (#99): « au build, l'e-mail est un
 * tableau à une colonne avec styles en ligne et une version texte ». One column of 560 px at
 * most (fixed at 560 for Outlook, which reads no `max-width`), every style inline (a mail client
 * keeps no stylesheet), and meant to stay light: the colours are written on each cell and the
 * message declares the light scheme only, so that a client's dark mode has no reason to turn the
 * card or its text unreadable. The text version holds the same sentences in the same order, the
 * whole link in place of each link.
 */
export type Letter = {
  app: 'investor' | 'partner' | 'backoffice'
  locale: Locale
  /** The title, one sentence: the subject. */
  title: string
  /** What happened, in one or two sentences each. */
  body: string[]
  /** A list after the body (the daily summary's counts). */
  list?: string[]
  /** The button, a link named by where it leads; the text version writes the whole link. */
  action?: { label: string; href: string }
  /** Under the button, smaller: the validity, the space opened one's own way. */
  after?: string[]
  /**
   * The code to copy (E1; D0 v53 `.iv-mail__code`): its sentence, then the six digits large in a
   * box. `value` is written whole, with no space, so that a double tap or a click selects all of
   * it and a paste gives the code (`groupedCode` shows it in two groups of three without one).
   */
  code?: { lead?: string; value: string }
  /** Between two rules, under those: E2's adviser and firm, their initials in a disc (D0 v53). */
  contact?: { label: string; name: string; initials: string }
  signature?: string
  /**
   * Under the card: « ignorez cet e-mail », R12, then R10, the demonstration's line, which opens
   * with `ui.mail.demo.lead` and is drawn over a rule, the lead in bold.
   */
  foot: string[]
  /** Last, for a notice: why it comes, and the page where one chooses one's notifications. */
  preferences?: { why: string; label: string; href: string }
  /** The logo, a PNG `core` serves (an SVG or a data URI is dropped by most mail clients). */
  logoUrl?: string
}

/**
 * The code in its box (D0 v53 `.iv-mail__code`): the sentence in muted 15 px, then the digits in
 * 28 px, tabular, spaced. D0 groups them by three with a space; a space would end a word, so a
 * double tap would take half of the code. One word instead, the second group set apart by a
 * margin, which a client that ignores it (Outlook on Windows) shows as one run of digits.
 */
function codeBox(code: { lead?: string; value: string }): string {
  const digits =
    code.value.length === 6 ? [code.value.slice(0, 3), code.value.slice(3)] : [code.value]
  const shown = digits
    .map((group, i) =>
      i === 0 ? escapeHtml(group) : `<span style="margin-left:.45em">${escapeHtml(group)}</span>`,
    )
    .join('')
  const lead = code.lead
    ? `<p style="margin:0 0 6px;${TEXT};font-size:15px;line-height:21px;color:${C.muted}">${escapeHtml(code.lead)}</p>`
    : ''
  return `<table role="presentation" width="100%" cellpadding="0" cellspacing="0" border="0" style="margin:20px 0 24px"><tr><td bgcolor="${C.bg}" style="padding:16px 20px;border-radius:8px;background:${C.bg}">${lead}<p translate="no" style="margin:0;${TEXT};font-size:28px;line-height:34px;font-weight:600;letter-spacing:.08em;color:${C.text};-webkit-user-select:all;user-select:all">${shown}</p></td></tr></table>`
}

/** The light theme of D0's tokens, written out: a mail client reads no variable. */
export const COLOURS = {
  bg: '#f4f3f1',
  surface: '#ffffff',
  text: '#23282f',
  muted: '#565a60',
  border: '#e1ded9',
  action: '#23282f',
  onAction: '#ffffff',
  link: '#2f5577',
} as const
const C = COLOURS
const TEXT = `font-family:'IBM Plex Sans',Arial,sans-serif`
const DISPLAY = `font-family:'IBM Plex Sans',Arial,sans-serif`
/** The logo's drawn size, 28 px high (the wordmark 20 px, the bar beneath it); its file is twice as large. */
export const LOGO = { width: 121, height: 28 } as const

const p = (value: string, style: string) => `<p style="${style}">${escapeHtml(value)}</p>`

/**
 * The text version: the same sentences, in the same order, each link written out. The title is
 * the subject and the app's name the sender's, which every client shows above it: the text
 * repeats neither.
 */
function text(letter: Letter): string {
  const colon = letter.locale === 'fr' ? ' : ' : ': '
  const prefs = letter.preferences
  return [
    ...letter.body,
    ...(letter.list ? [letter.list.map((l) => `- ${l}`).join('\n')] : []),
    ...(letter.action ? [`${letter.action.label}${colon}${letter.action.href}`] : []),
    ...(letter.after ?? []),
    ...(letter.code ? [[letter.code.lead, letter.code.value].filter(Boolean).join('\n\n')] : []),
    ...(letter.contact ? [`${letter.contact.label}\n${letter.contact.name}`] : []),
    ...(letter.signature ? [letter.signature] : []),
    '—',
    ...letter.foot,
    ...(prefs ? [`${prefs.why} ${prefs.label}${colon}${prefs.href}`] : []),
  ].join('\n\n')
}

function html(letter: Letter): string {
  const lang = letter.locale === 'fr' ? 'fr' : 'en'
  const title = oneLine(letter.title)
  const para = `margin:0 0 16px;${TEXT};font-size:16px;line-height:24px;color:${C.text}`
  const small = `margin:0 0 16px;${TEXT};font-size:14px;line-height:20px;color:${C.muted}`
  const app = escapeHtml(t(`app.${letter.app}.name` as MessageKey, letter.locale))
  const logo = letter.logoUrl
    ? `<img src="${escapeHtml(letter.logoUrl)}" width="${LOGO.width}" height="${LOGO.height}" alt="${escapeHtml(t('ui.logo.alt', letter.locale))}" style="display:inline-block;border:0;vertical-align:middle;margin:0 16px 0 0">`
    : ''
  const brand = `<p style="margin:0 0 28px;${TEXT};font-size:15px;line-height:20px;font-weight:600;color:${C.muted}">${logo}<span style="display:inline-block;white-space:nowrap;vertical-align:middle;margin:4px 0">${app}</span></p>`
  const h1 = `<h1 style="margin:0 0 16px;${DISPLAY};font-size:24px;line-height:30px;font-weight:600;color:${C.text}">${escapeHtml(title)}</h1>`
  const list = letter.list
    ? `<ul style="margin:0 0 16px;padding:0 0 0 20px;${TEXT};font-size:16px;line-height:24px;color:${C.text}">${letter.list.map((l) => `<li style="margin:0 0 4px">${escapeHtml(l)}</li>`).join('')}</ul>`
    : ''
  // A button made of a table cell: the colour holds where a client drops a link's padding.
  const button = letter.action
    ? `<table role="presentation" cellpadding="0" cellspacing="0" border="0" style="margin:24px 0 12px;border-collapse:separate"><tr><td bgcolor="${C.action}" style="border-radius:4px;background:${C.action}"><a href="${escapeHtml(letter.action.href)}" style="display:inline-block;padding:12px 20px;${TEXT};font-size:15px;line-height:18px;font-weight:600;color:${C.onAction};text-decoration:none;border-radius:4px">${escapeHtml(letter.action.label)}</a></td></tr></table>`
    : ''
  const after = (letter.after ?? []).map((l) => p(l, small)).join('')
  const code = letter.code ? codeBox(letter.code) : ''
  const who = letter.contact
  const rule = `1px solid ${C.border}`
  const contact = who
    ? `<table role="presentation" width="100%" cellpadding="0" cellspacing="0" border="0" style="margin:0 0 24px"><tr><td width="52" valign="middle" style="width:52px;padding:12px 0;border-top:${rule};border-bottom:${rule}"><div aria-hidden="true" style="width:40px;height:40px;border-radius:20px;background:${C.action};color:${C.onAction};${DISPLAY};font-size:15px;line-height:40px;font-weight:600;text-align:center">${escapeHtml(who.initials)}</div></td><td valign="middle" style="padding:12px 0;border-top:${rule};border-bottom:${rule}">${p(who.label, `margin:0;${TEXT};font-size:13px;line-height:18px;color:${C.muted}`)}${p(who.name, `margin:0;${TEXT};font-size:15px;line-height:20px;font-weight:600;color:${C.text}`)}</td></tr></table>`
    : ''
  const signature = letter.signature
    ? p(letter.signature, `${para.replace('margin:0 0 16px', 'margin:24px 0 0')};font-weight:600`)
    : ''
  const footStyle = `margin:0 0 10px;${TEXT};font-size:13px;line-height:18px;color:${C.muted}`
  // R10, the demonstration's line, under a rule and its lead in bold (D0 v53).
  const lead = t('ui.mail.demo.lead', letter.locale)
  const foot = letter.foot
    .map((l) =>
      l.startsWith(lead)
        ? `<p style="${footStyle};padding-top:10px;border-top:1px solid ${C.border}"><b style="color:${C.text}">${escapeHtml(lead)}</b>${escapeHtml(l.slice(lead.length))}</p>`
        : p(l, footStyle),
    )
    .join('')
  const prefs = letter.preferences
  const preferences = prefs
    ? `<p style="${footStyle}">${escapeHtml(prefs.why)} <a href="${escapeHtml(prefs.href)}" style="color:${C.link};font-weight:600;text-decoration:underline">${escapeHtml(prefs.label)}</a></p>`
    : ''
  return [
    '<!DOCTYPE html>',
    `<html lang="${lang}" xmlns="http://www.w3.org/1999/xhtml">`,
    '<head>',
    '<meta charset="utf-8">',
    '<meta name="viewport" content="width=device-width,initial-scale=1">',
    '<meta name="color-scheme" content="light only">',
    '<meta name="supported-color-schemes" content="light">',
    `<title>${escapeHtml(title)}</title>`,
    '</head>',
    `<body bgcolor="${C.bg}" style="margin:0;padding:0;background:${C.bg};color-scheme:light only">`,
    `<table role="presentation" width="100%" cellpadding="0" cellspacing="0" border="0" bgcolor="${C.bg}" style="background:${C.bg}"><tr><td align="center" style="padding:32px 16px">`,
    // Outlook on Windows reads no `max-width`: a fixed column of 560 for it alone.
    '<!--[if mso]><table role="presentation" width="560" cellpadding="0" cellspacing="0" border="0" align="center"><tr><td><![endif]-->',
    `<table role="presentation" width="100%" cellpadding="0" cellspacing="0" border="0" style="max-width:560px;width:100%"><tr><td bgcolor="${C.surface}" style="padding:32px;border-radius:8px;background:${C.surface};color:${C.text}">`,
    brand,
    h1,
    ...letter.body.map((l) => p(l, para)),
    list,
    button,
    after,
    code,
    contact,
    signature,
    '</td></tr>',
    `<tr><td style="padding:20px 32px 0;color:${C.muted}">${foot}${preferences}</td></tr>`,
    '</table>',
    '<!--[if mso]></td></tr></table><![endif]-->',
    '</td></tr></table>',
    '</body>',
    '</html>',
  ].join('')
}

/** The e-mail of a letter: its subject is its title. */
export const render = (letter: Letter): RenderedEmail => ({
  subject: letter.title,
  text: text(letter),
  html: html(letter),
})
