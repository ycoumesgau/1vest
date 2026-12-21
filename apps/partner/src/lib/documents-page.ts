import type { Locale } from '@1vest/i18n'
import type { CatalogueFund, ClientLine, Document } from './core'
import { day, sayMaybe } from './format'
import { firmClasses, isOpen } from './fund'

/**
 * PAR-50's « Fonds » list: the funds the firm sells (a class its agreement covers, the fund open)
 * and the funds its clients hold, in the catalogue's order. A fund neither sold nor held has no
 * document an adviser needs here; its page stays in « Fonds ».
 */
export function fundChoices(catalogue: CatalogueFund[]) {
  return catalogue
    .filter((f) => (isOpen(f) && firmClasses(f).length > 0) || f.heldByClients === true)
    .map((f) => ({ value: f.id, label: f.name }))
}

/** PAR-50's « Client » list: the firm's clients, by name. */
export function clientChoices(clients: ClientLine[], locale: string) {
  const order = new Intl.Collator(locale, { sensitivity: 'base' })
  return [...clients]
    .sort((a, b) => order.compare(a.name, b.name))
    .map((c) => ({ value: c.id, label: c.name }))
}

/** The choice the address names when a list holds it, else the list's first; null on none. */
export function picked(choices: { value: string }[], wanted: string | undefined) {
  if (wanted && choices.some((c) => c.value === wanted)) return wanted
  return choices[0]?.value ?? null
}

/** Days a fund's document stays « Nouveau » after `core` published it (PAR-50). */
export const FRESH_DAYS = 30

/**
 * « Nouveau » (D0 `DocumentRow` `fresh`): published in the last 30 days and not opened yet by
 * the adviser (`core`'s download log, #327).
 */
export function isFresh(doc: { publishedAt?: string | null; openedByMe?: boolean }, now: Date) {
  if (!doc.publishedAt || doc.openedByMe) return false
  const at = new Date(doc.publishedAt).getTime()
  if (Number.isNaN(at) || at > now.getTime()) return false
  return now.getTime() - at < FRESH_DAYS * 86_400_000
}

/**
 * The line under a client's document: its kind when the title does not already say it, and its
 * day when `core` dates it (a personal document carries no date yet, #139).
 */
export function clientDocMeta(
  d: Pick<Document, 'title' | 'category' | 'publishedAt'>,
  locale: Locale,
) {
  const kind = sayMaybe(`partner.document.category.${d.category}`, locale)
  return [kind && kind !== d.title ? kind : null, d.publishedAt ? day(d.publishedAt, locale) : null]
    .filter(Boolean)
    .join(' · ')
}
