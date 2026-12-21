import type { Say } from './formats'

/**
 * BO-70 « Documents » (D3 v160): what `core` serves of the library and of « Déposer un
 * document », and the words the list and the panel build from it. No session here: the page,
 * the panel and the tests load it alike.
 */

/** The categories a document of the library takes, generic then personal (`core`'s order). */
export const GENERIC_CATEGORIES = [
  'kid',
  'regulation',
  'brochure',
  'tax_note',
  'sfdr',
  'annual_report',
  'periodic_report',
] as const
export const PERSONAL_CATEGORIES = [
  'tax',
  'signed_form',
  'transaction_confirmation',
  'statement',
  'capital_call_notice',
  'distribution_notice',
] as const
export type LibraryCategory =
  | (typeof GENERIC_CATEGORIES)[number]
  | (typeof PERSONAL_CATEGORIES)[number]
export type LibraryClass = 'generic' | 'personal'

const CATALOGUE: readonly string[] = ['kid', 'regulation', 'brochure', 'tax_note', 'sfdr']

export const classOf = (category: string): LibraryClass | null =>
  (GENERIC_CATEGORIES as readonly string[]).includes(category)
    ? 'generic'
    : (PERSONAL_CATEGORIES as readonly string[]).includes(category)
      ? 'personal'
      : null

export const isCatalogue = (category: string) => CATALOGUE.includes(category)

/** One line of `GET /v1/backoffice/documents/library`. */
export type LibraryLine = {
  id: string
  class: LibraryClass
  category: string
  title: string
  fileName: string | null
  fund: { id: string; name: string } | null
  shareClass: { id: string; code: string } | null
  holder: { id: string; name: string } | null
  subscription: { id: string; reference: string } | null
  firm: string | null
  periodEnd: string | null
  language: 'fr' | 'en'
  visibility: string
  publishedAt: string
  publishedBy: string | null
  publishedByMe: boolean
  /** Published by a bulk deposit (« Sarah B., dépôt en masse », D3 v202 `BO-71-etats` 10). */
  viaDeposit?: boolean
  /** « Retiré » (D3 v202 #865): when, by whom and why; null while it is published. */
  withdrawn?: { at: string; by: string | null; reason: string | null } | null
}

/** A field the reading proposed: its value, its page, how clearly it read. */
export type Proposed<T> = { value: T; page: number | null; confidence: 'clear' | 'uncertain' }

/** A holder as « Porteur » offers it, with its subscriptions. */
export type HolderChoice = {
  id: string
  name: string
  subscriptions: { id: string; reference: string; fund: string; shareClass: string }[]
}

/** What `core` answers a reading: each field proposed, or null. */
export type LibraryProposal = {
  class: Proposed<LibraryClass> | null
  category: Proposed<LibraryCategory> | null
  title: Proposed<string> | null
  fundId: Proposed<string> | null
  shareClassId: Proposed<string> | null
  holderId: Proposed<string> | null
  subscriptionId: Proposed<string> | null
  periodEnd: Proposed<string> | null
  language: Proposed<'fr' | 'en'> | null
  holderPartial: string | null
  pageCount: number | null
  /** The holder proposed, for its field. */
  holder: HolderChoice | null
}

/** « Qui verra ce document », for the fields as they stand. */
export type LibraryAudience =
  | { kind: 'catalogue'; fund: string; shareClass: string | null }
  | {
      kind: 'report'
      fund: string
      shareClass: string | null
      holders: number
      advisers: number
      notified: number
    }
  | {
      kind: 'personal'
      holder: string
      civility: string | null
      firm: string | null
      advisers: number
      notified: number
    }

/** What « Publier le document » sends. */
export type LibraryEntry = {
  key: string
  fileName: string
  category: string
  title: string
  fundId: string | null
  shareClassId: string | null
  holderId: string | null
  subscriptionId: string | null
  periodEnd: string | null
  language: 'fr' | 'en'
}

/** The attachment of a set of fields, as `core` reads it for « Qui verra ». */
export const attachmentOf = (
  e: Omit<LibraryEntry, 'key' | 'fileName' | 'title' | 'periodEnd' | 'language'>,
) =>
  classOf(e.category) === 'generic'
    ? { category: e.category, fundId: e.fundId, shareClassId: e.shareClassId }
    : { category: e.category, holderId: e.holderId, subscriptionId: e.subscriptionId }

// ---------------------------------------------------------------------------------------------
// Periods

const LAST_DAY = (y: number, m: number) => new Date(Date.UTC(y, m, 0)).getUTCDate()
const pad = (n: number) => String(n).padStart(2, '0')
const iso = (y: number, m: number, d: number) => `${y}-${pad(m)}-${pad(d)}`
const ofIso = (day: string) => {
  const [y, m, d] = day.split('-').map(Number) as [number, number, number]
  return { y, m, d }
}
const quarterEnd = (m: number, d: number, y: number) => m % 3 === 0 && d === LAST_DAY(y, m)

/**
 * « Période » as the list and the panel say it (D3 v160): a financial year for an annual report
 * (« Exercice 2025 »), a half-year or a quarter for a periodic report, a quarter for a
 * statement, a year for a tax certificate, a month for a key information document, the day for
 * the others. The year of « Exercice » is the year the period ends.
 */
export function periodLabel(category: string, day: string | null, say: Say): string {
  if (!day) return ''
  const { y, m, d } = ofIso(day)
  const date = `${pad(d)}/${pad(m)}/${y}`
  const last = d === LAST_DAY(y, m)
  if (category === 'annual_report' && m === 12 && last) return say('bo.lib.period.year', { y })
  if (category === 'periodic_report' && (m === 6 || m === 12) && last)
    return say(m === 6 ? 'bo.lib.period.h1' : 'bo.lib.period.h2', { y })
  if ((category === 'periodic_report' || category === 'statement') && quarterEnd(m, d, y))
    return say(`bo.lib.period.q${m / 3}`, { y })
  if (category === 'tax') return String(y)
  if (category === 'kid') return `${pad(m)}/${y}`
  return date
}

/** « Rapport semestriel » or « trimestriel », as the list says a periodic report it can date. */
export function categoryLabel(category: string, day: string | null, say: Say): string {
  if (category === 'periodic_report' && day) {
    const { y, m, d } = ofIso(day)
    if ((m === 6 || m === 12) && d === LAST_DAY(y, m)) return say('bo.lib.cat.half_yearly')
    if (quarterEnd(m, d, y)) return say('bo.lib.cat.quarterly')
  }
  return say(`bo.lib.cat.${category}`) || category
}

const ORDINAL =
  '(?:1(?:er|re|st)?|premier|first|2(?:e|nd|ème)?|deuxième|second|3(?:e|rd|ème)?|troisième|third|4(?:e|th|ème)?|quatrième|fourth)'
const rank = (word: string): number => {
  const w = word.toLowerCase()
  if (/^(1|premier|first)/.test(w)) return 1
  if (/^(2|deuxi|second)/.test(w)) return 2
  if (/^(3|troisi|third)/.test(w)) return 3
  return 4
}

/**
 * The day a typed « Période » stands for: a day (31/12/2025, 2025-12-31), a month (02/2026: its
 * last day), a year or a financial year (2025, « Exercice 2025 », FY 2025: its 31 December), a
 * half-year (« 1er semestre 2026 », H1 2026) or a quarter (« 3e trimestre 2026 », Q3 2026): its
 * last day. Empty: `null`; not a period: `undefined`.
 */
export function dayOfPeriod(text: string): string | null | undefined {
  const t = text.trim().replace(/\s+/g, ' ').toLowerCase()
  if (!t) return null
  const valid = (y: number, m: number, d: number) =>
    y >= 1900 && y <= 2100 && m >= 1 && m <= 12 && d >= 1 && d <= LAST_DAY(y, m)
  let r = t.match(/^(\d{1,2})[/.-](\d{1,2})[/.-](\d{4})$/)
  if (r) {
    const [d, m, y] = [Number(r[1]), Number(r[2]), Number(r[3])]
    return valid(y, m, d) ? iso(y, m, d) : undefined
  }
  r = t.match(/^(\d{4})-(\d{2})-(\d{2})$/)
  if (r) {
    const [y, m, d] = [Number(r[1]), Number(r[2]), Number(r[3])]
    return valid(y, m, d) ? iso(y, m, d) : undefined
  }
  r = t.match(/^(\d{1,2})[/.-](\d{4})$/)
  if (r) {
    const [m, y] = [Number(r[1]), Number(r[2])]
    return valid(y, m, 1) ? iso(y, m, LAST_DAY(y, m)) : undefined
  }
  r = t.match(/^(?:exercice |fy |financial year )?(\d{4})$/)
  if (r) {
    const y = Number(r[1])
    return valid(y, 12, 31) ? iso(y, 12, 31) : undefined
  }
  r =
    t.match(new RegExp(`^(${ORDINAL}) semestre (\\d{4})$`)) ??
    t.match(/^h([12]) (\d{4})$/) ??
    t.match(new RegExp(`^(${ORDINAL}) half(?:-year)? (\\d{4})$`))
  if (r) {
    const n = rank(r[1] as string)
    const y = Number(r[2])
    if (n > 2 || !valid(y, 12, 31)) return undefined
    return n === 1 ? iso(y, 6, 30) : iso(y, 12, 31)
  }
  r =
    t.match(new RegExp(`^(${ORDINAL}) trimestre (\\d{4})$`)) ??
    t.match(/^[qt]([1-4]) (\d{4})$/) ??
    t.match(new RegExp(`^(${ORDINAL}) quarter (\\d{4})$`))
  if (r) {
    const m = rank(r[1] as string) * 3
    const y = Number(r[2])
    return valid(y, m, 1) ? iso(y, m, LAST_DAY(y, m)) : undefined
  }
  return undefined
}

// ---------------------------------------------------------------------------------------------
// The list's words

/** « de 1vest Capital Europe 3 », « de Mercure Croissance »: French elides before a vowel. */
export const ofName = (name: string, say: Say) =>
  say(/^[aeiouyhàâéèêëîïôöùûü]/i.test(name) ? 'bo.lib.of.elided' : 'bo.lib.of', { name })

/** « Visible par » (D3 v160): the catalogue, the fund's holders, the holder and their firm. */
export function visibleBy(line: Pick<LibraryLine, 'visibility' | 'firm'>, say: Say): string {
  if (line.visibility === 'catalogue') return say('bo.lib.visible.catalogue')
  if (line.visibility === 'fund_holders') return say('bo.lib.visible.fund_holders')
  return say(line.firm ? 'bo.lib.visible.holder_firm' : 'bo.lib.visible.holder')
}

/** « Rattaché à »: the fund and its class, or the holder and its subscription. */
export function attachedTo(line: LibraryLine, say: Say): { main: string; sub: string | null } {
  if (line.class === 'generic')
    return {
      main: line.fund?.name ?? '',
      sub: line.shareClass
        ? say('bo.lib.share_class', { code: line.shareClass.code })
        : say('bo.lib.all_classes'),
    }
  return { main: line.holder?.name ?? '', sub: line.subscription?.reference ?? null }
}

/** The filters of the list, as the address carries them. */
export type LibraryFilters = {
  classe: '' | LibraryClass
  categorie: string
  fonds: string
  porteur: string
  publie: '' | Window
  /** « État » (D3 v202 #865): published by default, `retires`, `tous`. */
  etat?: '' | 'retires' | 'tous'
}

/** « Publié » (D3 v202 `BO-70-retrait-etats` 8), in the list's order. */
export const WINDOWS = ['30d', '3m', '12m', 'year', 'last_year'] as const
export type Window = (typeof WINDOWS)[number]

/** « Personnels, « Attestation fiscale », porteur « Lemarié ». » (D3 v160 state 1). */
export function filtersSaid(f: LibraryFilters, fundName: string | null, say: Say): string {
  const parts: string[] = []
  if (f.classe) parts.push(say(`bo.lib.filter.class.${f.classe}`))
  if (f.categorie)
    parts.push(say('bo.lib.empty.quoted', { v: say(`bo.lib.cat.${f.categorie}`) || f.categorie }))
  if (fundName) parts.push(fundName)
  if (f.porteur) parts.push(say('bo.lib.empty.holder', { v: f.porteur }))
  if (f.etat === 'retires') {
    parts.push(say(f.publie ? `bo.wd.empty.withdrawn.${f.publie}` : 'bo.wd.empty.state.withdrawn'))
  } else {
    if (f.etat === 'tous') parts.push(say('bo.wd.empty.state.all'))
    if (f.publie)
      parts.push(
        say(
          f.publie === '30d' || f.publie === '12m'
            ? `bo.lib.empty.published.${f.publie}`
            : `bo.wd.empty.published.${f.publie}`,
        ),
      )
  }
  return parts.length ? `${parts.join(', ')}.` : ''
}

// ---------------------------------------------------------------------------------------------
// The reading's box

type ReadField =
  | 'class'
  | 'category'
  | 'fund'
  | 'shareClass'
  | 'title'
  | 'holder'
  | 'subscription'
  | 'period'
  | 'date'
  | 'language'

/** A list said as French and English say it: « a, b et c ». */
const listed = (items: string[], and: string) =>
  items.length <= 1 ? (items[0] ?? '') : `${items.slice(0, -1).join(', ')}${and}${items.at(-1)}`

/**
 * « Lecture automatique : 6 champs remplis » and what it says under it (D3 v160
 * `BO-70-depot-generique`, `-depot-personnel`): the fields the reading filled, in the panel's
 * order, the page they come from, and what the attachment rests on.
 */
export function readingSaid(
  p: LibraryProposal,
  say: Say,
): { count: number; title: string; text: string } | null {
  const personal = p.class?.value === 'personal' || (!p.class && !!p.holderId)
  const fields: [ReadField, Proposed<unknown> | null][] = personal
    ? [
        ['class', p.class],
        ['category', p.category],
        ['title', p.title],
        ['holder', p.holderId],
        ['subscription', p.subscriptionId],
        ['date', p.periodEnd],
        ['language', p.language],
      ]
    : [
        ['class', p.class],
        ['category', p.category],
        ['fund', p.fundId],
        ['shareClass', p.shareClassId],
        ['title', p.title],
        ['period', p.periodEnd],
        ['language', p.language],
      ]
  const filled = fields.filter((f): f is [ReadField, Proposed<unknown>] => f[1] !== null)
  if (filled.length === 0) return null
  const names = filled.map(([name]) => say(`bo.lib.read.field.${name}`))
  const first = names[0] as string
  names[0] = `${first.charAt(0).toUpperCase()}${first.slice(1)}`
  const fieldsText = listed(names, say('bo.lib.read.and'))
  const pages = [...new Set(filled.map(([, f]) => f.page).filter((n): n is number => n !== null))]
  const one = filled.length === 1
  const from =
    pages.length === 0
      ? say(one ? 'bo.lib.read.from.document.one' : 'bo.lib.read.from.document', {
          fields: fieldsText,
        })
      : pages.length === 1
        ? say(one ? 'bo.lib.read.from.page.one' : 'bo.lib.read.from.page', {
            fields: fieldsText,
            page: pages[0] as number,
          })
        : say('bo.lib.read.from.pages', {
            fields: fieldsText,
            pages: listed(pages.sort((a, b) => a - b).map(String), say('bo.lib.read.and')),
          })
  const then = personal
    ? p.subscriptionId
      ? ` ${say('bo.lib.read.by_reference')}`
      : ''
    : // A KID is one class's: never « vaut pour toutes les parts » (D3 v203 state 7).
      p.fundId && !p.shareClassId && p.category?.value !== 'kid'
      ? ` ${say('bo.lib.read.no_class')}`
      : ''
  return {
    count: filled.length,
    title: one ? say('bo.lib.read.title.one') : say('bo.lib.read.title.many', { n: filled.length }),
    text: `${from}${then}`,
  }
}
