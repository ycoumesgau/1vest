import { type Locale, type MessageKey, t } from '@1vest/i18n'
import { fill, formatAmount, formatDate, formatNumber, pluralForm } from '@1vest/ui'

/**
 * The partner screens' formats. `core` gives money in minor units (cents) and dates in ISO; the
 * kit formats euros. Nothing is computed here but the units of display.
 */

/** A text of the catalogue, filled. */
export const say = (
  key: MessageKey,
  locale: Locale,
  values: Record<string, string | number> = {},
) =>
  fill(t(key, locale), Object.fromEntries(Object.entries(values).map(([k, v]) => [k, String(v)])))

/** A key built from data (a status, an action): its text, or null when the catalogue has none. */
export const sayMaybe = (key: string, locale: Locale): string | null => {
  const text = t(key as MessageKey, locale) as string | undefined
  return text === undefined ? null : text
}

/** `.one` or `.many` of a key, by the language's rule. */
export const counted = (
  key: string,
  count: number,
  locale: Locale,
  values: Record<string, string | number> = {},
) => say(`${key}.${pluralForm(count, locale)}` as MessageKey, locale, { ...values, count })

/** Cents as euros: 2 decimals by default, 0 for a dashboard's totals. */
export const money = (cents: number, locale: Locale, decimals = 2, currency = 'EUR') =>
  formatAmount(cents / 100, { locale, currency, decimals })

/** A signed amount: « +966,81 € », « −668,36 € » (the true minus sign). */
export const signedMoney = (cents: number, locale: Locale) =>
  `${cents > 0 ? '+' : cents < 0 ? '−' : ''}${money(Math.abs(cents), locale)}`

export const day = (iso: string, locale: Locale) => formatDate(iso, locale)

export const clock = (iso: string, locale: Locale) =>
  new Intl.DateTimeFormat(locale === 'fr' ? 'fr-FR' : 'en-GB', {
    timeZone: 'Europe/Paris',
    hour: '2-digit',
    minute: '2-digit',
  }).format(new Date(iso))

export const parisDay = (d: Date) =>
  new Intl.DateTimeFormat('en-CA', { timeZone: 'Europe/Paris' }).format(d)

/** « aujourd'hui, 09:12 » or « 24/11/2026, 19:30 ». */
export function when(iso: string, locale: Locale, now = new Date()) {
  const time = clock(iso, locale)
  return parisDay(new Date(iso)) === parisDay(now)
    ? say('partner.when.today', locale, { time })
    : say('partner.when.at', locale, { date: day(iso, locale), time })
}

/** Whole days since a moment (0 the same day). */
export const daysSince = (iso: string, now = new Date()) =>
  Math.max(0, Math.floor((now.getTime() - new Date(iso).getTime()) / 86_400_000))

/** Units held, scaled by the class's decimals; shown without decimals (Yoann, 27/11). */
export const units = (scaled: number, decimals: number, locale: Locale) =>
  formatNumber(Math.floor(scaled / 10 ** decimals), locale, 0)

/** A multiple: « 1,04x ». */
export const multiple = (value: number | null, locale: Locale) =>
  value === null ? t('partner.dash', locale) : `${formatNumber(value, locale, 2)}x`

/** The name a holder goes by: first names and last name, or the legal name. */
export function holderName(holder: {
  person: { firstNames: string; lastName: string } | null
  organisation: { legalName: string } | null
}) {
  if (holder.person) return `${holder.person.firstNames} ${holder.person.lastName}`
  return holder.organisation?.legalName ?? ''
}

/** A company's order (D2 PAR-33 state 7): « Bulletin signé pour la société ». */
export const isCompany = (holder: { type: string }) => holder.type === 'legal_entity'

/** « Mme » reads the feminine of a text (« la cliente »). */
export const feminine = (holder: { person: { civility: string | null } | null }) =>
  holder.person?.civility === 'Mme'

/** A fund's short name, else its name. */
export const shortOf = (fund: { name: string; shortName: string | null }) =>
  fund.shortName ?? fund.name

/** A file still being put together or checked: the order and the file move on side by side. */
export const FILE_IN_PROGRESS = ['draft', 'submitted', 'in_review', 'info_requested']

/**
 * An investor file's status in the adviser's words (D2 v115, question 2: « Brouillon », « En
 * contrôle chez 1vest », « Opérations restreintes »…), the same as PAR-20 and PAR-21.
 */
export function fileStatusLabel(status: string | undefined, locale: Locale): string {
  return (
    (status ? sayMaybe(`partner.clients.file.${status}`, locale) : null) ??
    t('partner.journey.file.pending', locale)
  )
}

/**
 * The same, for a file the adviser may have sent (PAR-24 « Envoyer au client »): a draft sent
 * to the client waits for the client to read and confirm it, the words of PAR-33 state 10.
 * Once the client confirms, `core` moves it on and its status speaks again.
 */
export function fileStatusOf(
  file: { status: string; sentToHolderAt?: string | null } | null | undefined,
  female: boolean,
  locale: Locale,
): string {
  if (file?.status === 'draft' && file.sentToHolderAt) {
    return t(female ? 'partner.fill.waiting.f' : 'partner.fill.waiting', locale)
  }
  return fileStatusLabel(file?.status, locale)
}
