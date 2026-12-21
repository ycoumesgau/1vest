import { en } from './en'
import { fr, type MessageKey } from './fr'

export type Locale = 'fr' | 'en'
export type { MessageKey }

export const locales: readonly Locale[] = ['fr', 'en']
export const defaultLocale: Locale = 'fr'

const catalogues: Record<Locale, Record<MessageKey, string>> = { fr, en }

/**
 * The texts the builders replaced in the CMS (foundations 2, `texts`), by locale. Empty until a
 * portal or `core` loads them: the code's texts are the defaults. Held on `globalThis`, not in
 * this module: a Next server bundles a copy of the package per layer (its start, its server
 * components, the server pass of its client components), and all of them read the one set.
 */
type Store = {
  replaced: Record<Locale, Partial<Record<MessageKey, string>>>
  merged: Partial<Record<Locale, Record<MessageKey, string>>>
  onRead: (() => void) | null
}
const STORE = Symbol.for('@1vest/i18n/replacements')
const held = globalThis as unknown as Record<symbol, Store | undefined>
held[STORE] ??= { replaced: { fr: {}, en: {} }, merged: {}, onRead: null }
const store = held[STORE]

/** The text of a key in a locale: the one replaced in the CMS, else the code's. */
export function t(key: MessageKey, locale: Locale = defaultLocale): string {
  store.onRead?.()
  return store.replaced[locale][key] ?? catalogues[locale][key]
}

export const keys = Object.keys(fr) as MessageKey[]
export const catalogue = (locale: Locale): Readonly<Record<MessageKey, string>> => {
  store.onRead?.()
  const whole =
    store.merged[locale] ??
    ({ ...catalogues[locale], ...store.replaced[locale] } as Record<MessageKey, string>)
  store.merged[locale] = whole
  return whole
}

/** The code's own texts of a locale, whatever the CMS replaced (the seed writes them there). */
export const codeCatalogue = (locale: Locale): Readonly<Record<MessageKey, string>> =>
  catalogues[locale]

// `{{name}}` as the kit's `fill` fills it, and `{in}`, which a few screens fill by hand.
const PLACEHOLDER = /\{\{\w+\}\}|\{\w+\}/g
/**
 * The placeholders of a text as written, sorted, each as often as it is written: some call sites
 * fill only the first of a name, so a second would show.
 */
export const placeholdersOf = (text: string) =>
  [...text.matchAll(PLACEHOLDER)].map((m) => m[0]).sort()

/**
 * Keys the CMS's `texts` does not hold: the e-mails' own words, whose templates are entries of
 * `email-templates` (the sign-in's, E2 to E9's, #371; `templateSources` in `core`, whose test
 * holds this list to them), and the mailbox's labels, which its filters read (#3). The rest stays
 * in `texts`: E1's security notice, the line under a notice's button, the adviser invitation's
 * lines under its button, a role's name, the subjects the back office's log shows for the
 * adviser's and the signatory's invitations, and the code's footers and notices' button, which E1, the summary and the
 * introductions read (E2 to E9 hold their own copies). Nor the CMS connector's consent screen,
 * which the admin draws from the code (`cms.connector.`): edited there, it would change nothing,
 * and the connector could not rewrite what it asks a builder to consent to.
 */
const HELD_ELSEWHERE = [
  'cms.connector.',
  'email.sign_in.',
  'email.label.',
  'email.invitation.E2.',
  'email.invitation.E3.',
  'email.invitation.E4.subject',
  'email.invitation.E4.body',
  'email.invitation.E4.action',
  'email.invitation.E4.partner.subject',
  'email.invitation.E4.partner.greeting',
  'email.invitation.E4.partner.body',
  'email.invitation.E4.partner.action',
  'email.invitation.E4.signatory.subject',
  'email.invitation.E4.signatory.body',
  'email.invitation.E4.signatory.action',
  'email.notice.E5.',
  'email.notice.E6.',
  'email.notice.E7.',
  'email.notice.E8.',
  'email.notice.E9.',
  'email.notice.E10.',
  'email.notice.E11.',
]
export const replaceable = (key: string) => !HELD_ELSEWHERE.some((p) => key.startsWith(p))

/**
 * Whether a replacement may stand for a text of the code: not blank, and the same placeholders,
 * as many times (one dropped would leave a sentence without its name; one added would reach the
 * reader as braces).
 */
export function fitsText(base: string, text: unknown): text is string {
  if (typeof text !== 'string' || text.trim() === '') return false
  // Braces that are no placeholder (« {{ name }} », « {{name} ») would reach the reader.
  if (/[{}]/.test(text.replace(PLACEHOLDER, ''))) return false
  return placeholdersOf(base).join() === placeholdersOf(text).join()
}

/** Whether a replacement may stand for a key's text in a locale: a key `texts` holds, and it fits. */
export function replacementFits(key: string, locale: Locale, text: unknown): text is string {
  const base = (catalogues[locale] as Record<string, string | undefined>)[key]
  return base !== undefined && replaceable(key) && fitsText(base, text)
}

export type Replacements = Partial<Record<Locale, Record<string, string>>>

/**
 * Takes the texts replaced in the CMS, the whole set at once: a key left out is the code's again.
 * A replacement that does not fit (`replacementFits`) is dropped, never shown.
 */
export function setReplacements(texts: Replacements) {
  const next: Store['replaced'] = { fr: {}, en: {} }
  for (const locale of locales) {
    for (const [key, text] of Object.entries(texts[locale] ?? {})) {
      if (replacementFits(key, locale, text)) next[locale][key as MessageKey] = text
    }
  }
  store.replaced = next
  store.merged = {}
}

/** The replacements in force, as `setReplacements` takes them (a portal hands them to its pages). */
export const replacements = (): Replacements => ({
  fr: { ...store.replaced.fr },
  en: { ...store.replaced.en },
})

/** Called before each read of a text (`keepReplacements`); null stops it. */
export function onTextRead(listener: (() => void) | null) {
  store.onRead = listener
}

/**
 * Keeps the replacements of a server fresh: read again from `load` once they are older than
 * `maxAgeMs`, in the background of the text read that finds them old, so that no page waits on
 * it. A failed read keeps the ones in force and is tried again after `maxAgeMs`. Returns `fresh`,
 * which waits for them when they are old (an e-mail about to be written), and never throws.
 */
export function keepReplacements(
  load: () => Promise<Replacements>,
  maxAgeMs = 60_000,
  now: () => number = Date.now,
): () => Promise<void> {
  let at: number | null = null
  let pending: Promise<void> | null = null
  const refresh = () => {
    pending ??= load()
      .then(setReplacements, () => undefined)
      .finally(() => {
        at = now()
        pending = null
      })
    return pending
  }
  const old = () => at === null || now() - at > maxAgeMs
  onTextRead(() => {
    if (!pending && old()) void refresh()
  })
  return async () => {
    if (pending) return pending
    if (old()) return refresh()
  }
}

// INV-43's bands and sectors in words, for the investor portal and the back office.
export { bandLabel, sectorLabel } from './bands'
// A country in a sentence: « en Belgique », « la Belgique ».
export { inCountry, pluralCountry, theCountry } from './country-in'
// BO-51 « Historique »: a firm's line and its words, for the back office and `core`'s export.
export * from './firm-history-words'
export { LEGAL_PAGES } from './legal'
// A firm's name in a sentence: « du Cabinet … », « d’Hélianthe … » (INV-03).
export { ofFirmKey, partnerKey } from './of-firm'
