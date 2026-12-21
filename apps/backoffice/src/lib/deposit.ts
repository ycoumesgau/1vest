import type { Say } from './formats'
import {
  categoryLabel,
  classOf,
  type HolderChoice,
  type LibraryAudience,
  type LibraryProposal,
  periodLabel,
} from './library'

/**
 * BO-71 « Dépôt en masse » (D3 v145 `BO-71-depot`, `-affectation`, `-publication`): what `core`
 * serves of a deposit, and the words its three steps build from it. No session here: the page,
 * its client parts and the tests load it alike.
 */

export type Confidence = 'clear' | 'fair' | 'uncertain'

/** The fields « Accepter » sends for a file, as BO-70's « Publier » takes them. */
export type DepositFields = {
  category: string
  title: string
  fundId: string | null
  shareClassId: string | null
  holderId: string | null
  subscriptionId: string | null
  periodEnd: string | null
  language: 'fr' | 'en'
}

export type DepositFile = {
  id: string
  fileName: string
  mimeType: string
  sizeBytes: number
  pageCount: number | null
  state: 'expected' | 'sent' | 'read' | 'unread' | 'removed' | 'published'
  proposal: LibraryProposal | null
  confidence: Confidence | null
  assignment: (DepositFields & { class: 'generic' | 'personal' }) | null
  accepted: boolean
  asProposed: boolean | null
}

export type Deposit = {
  id: string
  status: 'open' | 'published' | 'cancelled'
  createdAt: string
  files: DepositFile[]
  /** The day's caps the caller has reached (D3 v202 `BO-71-etats` 3 and 6). */
  capped?: { files: boolean; readings: boolean }
}

export type DepositAudience = { id: string; audience: LibraryAudience }

/** The files of the deposit, the removed ones aside. */
export const kept = (d: Deposit) => d.files.filter((f) => f.state !== 'removed')

/** Step 1 is done when every kept file is sent, at least one. */
export const allSent = (files: DepositFile[]) =>
  files.length > 0 && files.every((f) => f.state !== 'expected')

/** Step 2 is done when every kept file is accepted, at least one. */
export const allAccepted = (files: DepositFile[]) =>
  files.length > 0 && files.every((f) => f.accepted)

/**
 * A line of counts, « 3 envoyés, 4 refusés », « 7 affectés, 1 retiré »: each part with its count,
 * the ones at zero left out (`.one` and `.many` keys where the word agrees with the number).
 */
export function countsSaid(parts: [key: string, n: number, agrees?: boolean][], say: Say) {
  return parts
    .filter(([, n]) => n > 0)
    .map(([key, n, agrees = true]) =>
      agrees ? say(`${key}.${n === 1 ? 'one' : 'many'}`, { n }) : say(key, { n }),
    )
    .join(say('bo.dep.count.sep'))
}

/** « 1 fichier », « 8 fichiers ». */
export const filesSaid = (n: number, say: Say) =>
  say(n === 1 ? 'bo.dep.files.one' : 'bo.dep.files.many', { n })

/** The files still to look at: not accepted, and not a clear reading with its target. */
export const toCheck = (files: DepositFile[], say: Say) =>
  files.filter((f) => !f.accepted && !isClear(f, say))

/** A clear reading that names its target: « Accepter les lectures nettes » takes it (390 px). */
export const isClear = (f: DepositFile, say: Say) =>
  f.state === 'read' && f.confidence === 'clear' && hasTarget(fieldsOf(f.proposal, say))

/**
 * The step the address asks for, as far as the deposit allows it: step 2 once every file is sent,
 * step 3 once every file kept is accepted; otherwise the furthest step open.
 */
export function stepOf(asked: string | undefined, deposit: Deposit | null): 1 | 2 | 3 {
  if (!deposit) return 1
  const files = kept(deposit)
  const reach = !allSent(files) ? 1 : !allAccepted(files) ? 2 : 3
  const wanted = asked === '3' ? 3 : asked === '2' ? 2 : asked === '1' ? 1 : reach
  return Math.min(wanted, reach) as 1 | 2 | 3
}

/** « 3 pages », « 1 page »; nothing when not counted. */
export const pagesSaid = (n: number | null, say: Say) =>
  n === null ? '' : say(n === 1 ? 'bo.dep.pages.one' : 'bo.dep.pages.many', { n })

/** « Lecture nette », « correcte », « incertaine, à vérifier », and its bars (1 to 3). */
export const confidenceSaid = (c: Confidence, say: Say) => ({
  text: say(`bo.dep.conf.${c}`),
  bars: c === 'clear' ? 3 : c === 'fair' ? 2 : 1,
})

/** The fields a proposal gives « Accepter »: what was read, its title or the category's name. */
export function fieldsOf(p: LibraryProposal | null, say: Say): DepositFields | null {
  const category = p?.category?.value
  if (!p || !category) return null
  const generic = classOf(category) === 'generic'
  return {
    category,
    title: p.title?.value ?? say(`bo.lib.cat.${category}`),
    fundId: generic ? (p.fundId?.value ?? null) : null,
    shareClassId: generic ? (p.shareClassId?.value ?? null) : null,
    holderId: generic ? null : (p.holderId?.value ?? null),
    subscriptionId: generic ? null : (p.subscriptionId?.value ?? null),
    periodEnd: p.periodEnd?.value ?? null,
    language: p.language?.value ?? 'fr',
  }
}

/** Whether a proposal names what a file is attached to: a fund, or a holder. */
export const hasTarget = (f: DepositFields | null) =>
  f !== null && (classOf(f.category) === 'generic' ? f.fundId !== null : f.holderId !== null)

export type Names = {
  fund: (id: string) => string | null
  /** The class's code, « A ». */
  shareClass: (id: string) => string | null
  holder: (id: string) => HolderChoice | null
}

/** The names of the funds, their classes and the holders a deposit's lines may name. */
export function namesOf(
  funds: { id: string; name: string; classes: { id: string; code: string }[] }[],
  holders: HolderChoice[],
): Names {
  return {
    fund: (id) => funds.find((f) => f.id === id)?.name ?? null,
    shareClass: (id) => funds.flatMap((f) => f.classes).find((c) => c.id === id)?.code ?? null,
    holder: (id) => holders.find((h) => h.id === id) ?? null,
  }
}

/** « Rattaché à »: « 1vest Capital Europe 3, part A », « Gaspard Lemarié, SOUS-… ». */
export function targetSaid(f: DepositFields, names: Names, say: Say): string {
  if (classOf(f.category) === 'generic') {
    const fund = f.fundId ? (names.fund(f.fundId) ?? '') : ''
    const share = f.shareClassId ? names.shareClass(f.shareClassId) : null
    return share ? say('bo.dep.fund_class', { fund, share }) : fund
  }
  if (!f.holderId) return ''
  const holder = names.holder(f.holderId)
  const reference = holder?.subscriptions.find((s) => s.id === f.subscriptionId)?.reference
  return reference
    ? say('bo.dep.holder_ref', { holder: holder?.name ?? '', reference })
    : (holder?.name ?? '')
}

/**
 * The line's proposal as `BO-71-affectation` writes it: « Personnel, relevé de portefeuille »,
 * then « Gaspard Lemarié. Période : 3e trimestre 2026 » or « 1vest Capital Europe 3,
 * part A. Période : au 30/06/2026 ».
 */
export function proposalSaid(
  f: DepositFields,
  names: Names,
  say: Say,
): { main: string; sub: string } {
  const generic = classOf(f.category) === 'generic'
  const kind = say(generic ? 'bo.lib.class.generic' : 'bo.lib.class.personal')
  const category = categoryLabel(f.category, f.periodEnd, say)
  const main = say('bo.dep.proposal', {
    kind,
    category: category.charAt(0).toLocaleLowerCase('fr') + category.slice(1),
  })
  const target = targetSaid(f, names, say)
  // A half-yearly report is dated « au 30/06/2026 » here (`BO-71-affectation`), not by its half.
  const halfYear =
    f.category === 'periodic_report' && /^\d{4}-(06-30|12-31)$/.test(f.periodEnd ?? '')
  const period = halfYear
    ? say('bo.dep.period.at', { date: (f.periodEnd as string).split('-').reverse().join('/') })
    : periodLabel(f.category, f.periodEnd, say)
  const sub = period ? say('bo.dep.with_period', { target, period }) : target
  return { main, sub }
}
