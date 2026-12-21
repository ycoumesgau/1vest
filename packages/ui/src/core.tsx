import { defaultLocale, type Locale, type MessageKey, t } from '@1vest/i18n'
import type { CSSProperties } from 'react'
import { directionalIcons, type IconName } from './icons'
import { logoOnDark, logoOnLight } from './logos'

/** Joins class names, dropping the empty ones. */
export const cx = (...names: (string | false | null | undefined)[]): string =>
  names.filter(Boolean).join(' ')

/** The text of a kit key. Components with built-in texts take a `locale` (French by default). */
export const tx = (key: MessageKey, locale: Locale = defaultLocale): string => t(key, locale)

/** Fills `{{name}}` placeholders of a text. */
export const fill = (text: string, values: Record<string, string | number>): string =>
  text.replace(/\{\{(\w+)\}\}/g, (_, name: string) => String(values[name] ?? `{{${name}}}`))

/**
 * « de Montclar » or « de 1vest Capital Europe 3 » (French elides before a vowel or a
 * mute h), « of … » in English: a name after « de » in a kit text.
 */
// Before an « h » the spelling does not tell a mute one from an aspirated one (« de Hollande »):
// « de » is never wrong there, « d' » can be.
export const ofName = (name: string, locale: Locale = defaultLocale): string =>
  fill(tx(/^[aeiouyàâäéèêëîïôöùûü]/i.test(name) ? 'ui.of.vowel' : 'ui.of', locale), { name })

/** Props every component with built-in texts accepts. */
export type WithLocale = { locale?: Locale }

/** A CSS custom property set inline (`--i`, `--w`, `--area`…). */
export const vars = (values: Record<`--${string}`, string | number | undefined>): CSSProperties =>
  values as CSSProperties

export type IconSize = 'sm' | 'md' | 'lg'

/**
 * An app icon, painted with the current text colour (`.iv-i`, a CSS mask). Decorative by default;
 * an icon alone in a control gives its name to the control, not to itself.
 */
export function Icon({
  name,
  size = 'md',
  className,
}: {
  name: IconName
  size?: IconSize
  className?: string
}) {
  return (
    <span
      className={cx(
        'iv-i',
        size !== 'md' && `iv-i--${size}`,
        directionalIcons.includes(name) && 'iv-i--dir',
        className,
      )}
      style={vars({ '--i': `var(--iv-icon-${name})` })}
      aria-hidden="true"
    />
  )
}

/**
 * The 1vest logo, never redrawn nor recoloured. On a light ground it follows the theme: both
 * files are written and the stylesheet shows the white one in the dark theme (the hidden one is
 * `display: none`, so it is read once). `onDark` forces the white logo, for a ink or inverse ground.
 */
export function Logo({
  onDark = false,
  className,
  style,
  locale,
}: { onDark?: boolean; className?: string; style?: CSSProperties } & WithLocale) {
  const alt = tx('ui.logo.alt', locale)
  if (onDark) return <img src={logoOnDark} alt={alt} className={className} style={style} />
  return (
    <>
      <img src={logoOnLight} alt={alt} className={cx('iv-logo-light', className)} style={style} />
      <img src={logoOnDark} alt={alt} className={cx('iv-logo-dark', className)} style={style} />
    </>
  )
}

/**
 * FirmLogo: the adviser's firm logo, never redrawn; on an inverse ground it sits on a white
 * plate. Without a logo, the firm's name in text.
 */
export function FirmLogo({
  name,
  src,
  plate,
  height,
}: {
  name: string
  src?: string
  plate?: boolean
  height?: number
}) {
  if (!src) return <span className="iv-firmname">{name}</span>
  return (
    <span className={cx('iv-firmlogo', plate && 'iv-firmlogo--plate')}>
      <img alt={name} src={src} style={height ? { height } : undefined} />
    </span>
  )
}

// ---------- Formats (design system, « Contenu » : Intl, never by hand) ----------

const intlLocale = (locale: Locale) => (locale === 'fr' ? 'fr-FR' : 'en-GB')

/**
 * The grammatical number of a count, by the language's own rule: in French 0 and 1 are singular
 * (« 0 pièce est fournie »), in English only 1 (« 0 documents are provided »).
 */
export function pluralForm(count: number, locale: Locale = defaultLocale): 'one' | 'many' {
  return new Intl.PluralRules(intlLocale(locale)).select(count) === 'one' ? 'one' : 'many'
}

/** Some fonts lack U+202F: the narrow no-break space becomes a no-break space. */
const noNarrow = (text: string) => text.replace(/ /g, ' ')

/**
 * « 20 000 », « 20 000,50 », « 20000.5 » in euros, to cents: null when empty, NaN when it is not a
 * number. The adviser's entry (partner) and the client's own (investor, INV-52) read it alike.
 */
export function parseEuros(text: string | null): number | null {
  if (!text?.trim()) return null
  const clean = text.replace(/[\s  €]/g, '').replace(',', '.')
  if (!/^\d+(\.\d{1,2})?$/.test(clean)) return Number.NaN
  return Math.round(Number(clean) * 100)
}

export function formatAmount(
  value: number,
  { locale = defaultLocale, currency = 'EUR', decimals = 2 } = {} as {
    locale?: Locale
    currency?: string
    decimals?: number
  },
): string {
  return noNarrow(
    new Intl.NumberFormat(intlLocale(locale), {
      style: 'currency',
      currency,
      minimumFractionDigits: decimals,
      maximumFractionDigits: decimals,
    }).format(value),
  )
}

export function formatNumber(value: number, locale: Locale = defaultLocale, decimals = 0): string {
  return noNarrow(
    new Intl.NumberFormat(intlLocale(locale), {
      minimumFractionDigits: decimals,
      maximumFractionDigits: decimals,
    }).format(value),
  )
}

/** A percentage with its sign when `signed`; the minus is the true minus sign (U+2212). */
export function formatPercent(
  value: number,
  { locale = defaultLocale, decimals = 1, signed = false } = {} as {
    locale?: Locale
    decimals?: number
    signed?: boolean
  },
): string {
  const text = noNarrow(
    new Intl.NumberFormat(intlLocale(locale), {
      style: 'percent',
      minimumFractionDigits: decimals,
      maximumFractionDigits: decimals,
      signDisplay: signed ? 'exceptZero' : 'auto',
    }).format(value / 100),
  )
  return text.replace('-', '−')
}

export function formatDate(
  date: Date | string,
  locale: Locale = defaultLocale,
  style: 'short' | 'long' = 'short',
): string {
  const value = typeof date === 'string' ? new Date(date) : date
  return new Intl.DateTimeFormat(intlLocale(locale), {
    timeZone: 'Europe/Paris',
    ...(style === 'short'
      ? { day: '2-digit', month: '2-digit', year: 'numeric' }
      : { day: 'numeric', month: 'long', year: 'numeric' }),
  }).format(value)
}

/** An IBAN written by groups of four (PaymentCard). */
export const groupIban = (iban: string): string =>
  iban
    .replace(/\s+/g, '')
    .replace(/(.{4})/g, '$1 ')
    .trim()

// ---------- Contrast (the firm's colour, `firmcolor.ts`) ----------

const channel = (value: number) => {
  const c = value / 255
  return c <= 0.03928 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4
}

const luminance = (hex: string): number => {
  // The `#` is required: a CSS value without it is invalid and would drop the accent's ground.
  const m = /^#([0-9a-f]{6})$/i.exec(hex.trim())
  if (!m?.[1]) return Number.NaN
  const n = Number.parseInt(m[1], 16)
  return (
    0.2126 * channel((n >> 16) & 255) + 0.7152 * channel((n >> 8) & 255) + 0.0722 * channel(n & 255)
  )
}

/** The WCAG 2.x contrast ratio of two colours written `#rrggbb` (NaN when one is not). */
export function contrastRatio(a: string, b: string): number {
  const [hi, lo] = [luminance(a), luminance(b)].sort((x, y) => y - x) as [number, number]
  return (hi + 0.05) / (lo + 0.05)
}
