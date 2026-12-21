import { callCore, caller } from '@1vest/portal/server'
import { isoDay } from './days'

/**
 * BO-63 « Participations du fonds » (#437, step 2), from the portal's server with the caller's
 * session: the lines of a fund's latest report as `core` gives them, and the bodies of
 * « Corriger » and « Ajouter une participation ». `core` decides every right and every rule.
 */
export type HoldingLine = {
  id: string
  name: string
  weightBp: number | null
  weightBasis: string | null
  amount: number | null
  sector: string | null
  country: string | null
  /** The English, once translated or written (absent while the machine translates it). */
  activity: { fr: string; en?: string } | null
  /** A person wrote the English; else it is the machine's (« IA », D3 v152). */
  activityEnByHand: boolean
  /** Who wrote that English, and when (« Écrit par … le … », D3 v157, 5); null otherwise. */
  activityEnBy: { at: string; by: string | null } | null
  /** The machine translating the English, or failed to (D3 v151, 5); null otherwise. */
  translation: 'running' | 'failed' | null
  isCodeName: boolean
  asOf: string
  sourceDocumentId: string | null
  sourcePage: number | null
  /** The last page when the line reads across several (« p. 3-4 », D3 v152). */
  sourcePageLast: number | null
  position: number | null
  importedAt: string
  corrected: { at: string; by: string | null } | null
  /** Added by hand (D3 v154: « Ajoutée à la main le … par … »); null for an imported line. */
  added: { at: string; by: string | null } | null
}

export type Basis = 'nav' | 'portfolio_value' | 'portfolio_cost'

export type FundHoldings = {
  fund: { id: string; name: string; shortName: string }
  asOf: string | null
  items: HoldingLine[]
  /** `periodEnd`: the end of the period a document reports on, for the caption's date. */
  documents: {
    id: string
    title: string
    category: string
    periodEnd: string | null
    /** « Déjà importé le … » (D3 v151): when its lines were last kept. */
    keptAt: string | null
  }[]
  /**
   * Each date the fund's lines hold, newest first, with its weights' basis (D3 v152) and the one
   * its report gave, for a date whose weights were cleared (D3 v157).
   */
  reports: { asOf: string; basis: Basis | null; basisRead: Basis | null }[]
  countries: string[]
  /** The account's automatic readings of the day (D3 v157, 4). */
  readings: { cap: number; reached: boolean }
  /** The import waiting for a person (D3 v151), or null. */
  import: HoldingsImport | null
}

/** One line the automatic reading gives of a report's table (D3 v151), each value as printed. */
export type ReadLine = {
  name: string
  sector: string | null
  country: string | null
  weightBp: number | null
  activity: string | null
  page: number | null
  pageLast: number | null
  doubt: 'weight_chart' | 'name' | 'weight' | 'sector' | 'country' | 'activity' | null
}

export type HoldingsImport =
  | { id: string; documentId: string; state: 'reading' | 'empty'; startedAt: string }
  | {
      id: string
      documentId: string
      state: 'read'
      startedAt: string
      asOf: string | null
      /** The basis read, with the page and the words that say it (D3 v158), or null. */
      basis: { basis: Basis; page: number; text: string } | null
      lines: ReadLine[]
      /** What keeping replaces at that date (« Ces lignes remplacent les 8 lignes au … »). */
      replaces: {
        count: number
        importedAt: string | null
        corrected: number
        /** The imported lines corrected by hand, by name, in the table's order (D3 v157, 1). */
        correctedNames: string[]
        /** The lines corrected or added by hand, by name, in the table's order (D3 v159, 7). */
        retouchedNames: string[]
        added: number
        /** The report the replaced lines came from, when one (« depuis le même document »). */
        documentId: string | null
      }
    }

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/

/** The fund's lines, or null when `core` refuses them (another role, an unknown fund). */
export async function fundHoldings(fundId: string): Promise<FundHoldings | null> {
  if (!UUID.test(fundId)) return null
  const who = await caller()
  const response = await callCore(`backoffice/funds/${fundId}/holdings`, who)
  if (response.status !== 200) return null
  return (await response.json()) as FundHoldings
}

export { isoDay }

/** « 18,5 » from 1850 basis points: one decimal at least, two when published so. */
export function percentOf(bp: number, locale: 'fr' | 'en' = 'fr') {
  return new Intl.NumberFormat(locale === 'en' ? 'en-GB' : 'fr-FR', {
    minimumFractionDigits: 1,
    maximumFractionDigits: 2,
  }).format(bp / 100)
}

/** Basis points from what was typed (« 11,0 », « 11.05 », « 9 »); null if empty, NaN if not a number. */
export function basisPoints(typed: string): number | null {
  const v = typed.replace(/\s|%/g, '').replace(',', '.')
  if (v === '') return null
  if (!/^\d{1,3}(\.\d{1,2})?$/.test(v)) return Number.NaN
  return Math.round(Number(v) * 100)
}

/**
 * The pages typed in « Page » (D3 v152: « la page, ou les pages »): « 3 », « 3 et 4 », « 3-4 »,
 * « 3 à 4 ». Null when empty; the text itself when it is no page, for `core` to refuse.
 */
export function pages(typed: string): { first: number | string | null; last: number | null } {
  const v = typed.trim()
  if (v === '') return { first: null, last: null }
  const m = /^(\d{1,4})(?:\s*(-|–|et|à|and|to)\s*(\d{1,4}))?$/i.exec(v)
  if (!m) return { first: v, last: null }
  const first = Number(m[1])
  const last = m[3] === undefined ? null : Number(m[3])
  // « 3 et 5 » names two pages, not the one between them: a range is only what follows.
  if (last !== null && /^(et|and)$/i.test(m[2] ?? '') && last !== first + 1)
    return { first: v, last: null }
  return { first, last: last === first ? null : last }
}

/** « 3 » or « 3-4 », as a line's pages are written in the table and the panel. */
export const pagesOf = (first: number | null, last: number | null) =>
  first === null ? '' : last === null ? String(first) : `${first}-${last}`

/**
 * The body of « Enregistrer » or « Ajouter la participation » from the panel's fields, each as
 * `core` takes it: an activity in both languages or none, a weight in basis points, a page as a
 * number. A field left as it was is still sent; `core` logs only what changes. The activity is
 * the exception: when the panel says what it gave (`activityWas`) and neither language differs,
 * it is left out, for `core` reads a sent activity as a new French to translate (#533).
 */
export function holdingBody(field: (name: string) => string): Record<string, unknown> {
  const fr = field('activityFr')
  const en = field('activityEn')
  const weight = basisPoints(field('weight'))
  const page = pages(field('page'))
  const basis = field('basis')
  const kept =
    field('activityWas') === '1' && fr === field('activityFrWas') && en === field('activityEnWas')
  return {
    name: field('name'),
    weightBp: weight === null ? null : Number.isNaN(weight) ? field('weight') : weight,
    sector: field('sector') || null,
    country: field('country') || null,
    ...(kept ? {} : { activity: fr === '' && en === '' ? null : { fr, en } }),
    asOf: isoDay(field('asOf')) ?? field('asOf'),
    sourceDocumentId: field('document') || null,
    sourcePage: page.first,
    sourcePageLast: page.last,
    // « Ajouter » asks it on a date the fund has no line at yet; « Corriger » on a date added by
    // hand (D3 v154).
    ...(basis ? { basis } : {}),
  }
}
