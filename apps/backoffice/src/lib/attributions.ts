import { formatNumber } from '@1vest/ui'
import type { Words } from './formats'

/**
 * BO-85 « Attributions » (D3 v145 `BO-85-attributions`, `BO-85-changement`): the shapes `core`
 * serves the middle office (`GET /v1/backoffice/attributions`, `…/history`), and what the page
 * says of them. Pure: the page, its dialog and their tests read the same sentences.
 */

export type ClassLabel = {
  shareClassId: string
  fundName: string
  fundShortName: string
  classCode: string
  unitDecimals: number
}
export type FirmRef = { id: string; name: string }

export type ToAttribute = {
  kind: 'transfer' | 'agreement_ended'
  holderId: string
  holderName: string
  class: ClassLabel
  unitsScaled: number
  since: string
  operationId: string | null
  firm: (FirmRef & { endedOn: string | null }) | null
  /** Who gave a transfer's units, when the ledger names it; `firm` null: a direct client. */
  from: {
    kind: 'donation' | 'succession' | 'sale'
    name: string
    civility: string | null
    firm: FirmRef | null
  } | null
}

export type ChangeRow = {
  holderId: string
  holderName: string
  class: ClassLabel
  firm: FirmRef | null
  before: FirmRef | null
  /** A change on instruction, a transfer given to a firm, « Sans cabinet » after an agreement. */
  origin: 'change' | 'transfer' | 'agreement_ended'
  effectiveOn: string
  by: string | null
  byUserId: string | null
  documentId: string | null
  instructionOn: string | null
}

export type Holding = {
  holderId: string
  holderName: string
  class: ClassLabel
  firm: FirmRef
  unitsScaled: number
  since: string
}

export type FirmChoice = FirmRef & {
  classes: { shareClassId: string; startsOn: string; endsOn: string | null }[]
}

export type AttributionsView = {
  asOf: string
  earliestOn: string | null
  toAttribute: ToAttribute[]
  changes: ChangeRow[]
  holdings: Holding[]
  firms: FirmChoice[]
}

export type AttributionHistory = {
  holderId: string
  holderName: string
  class: ClassLabel
  rows: {
    firm: FirmRef
    startsOn: string
    endsOn: string | null
    reason: 'subscription' | 'adviser_change' | 'transfer' | 'conversion' | 'manual'
    instructionOn: string | null
    /** The reason the middle office typed, and who did. */
    note: string | null
    by: string | null
  }[]
  /** « Sans cabinet » after the rows, or a transfer's units kept with no firm. */
  withoutFirm: { from: string; note: string | null; by: string | null } | null
  split: { year: number; q: number; firms: (FirmRef & { days: number })[] } | null
}

/** What the reading proposes from the client's instruction (`…/instruction-reading`). */
export type InstructionProposal = {
  holding: { holderId: string; shareClassId: string; firmId: string | null } | null
  firmId: string | null
  effectiveOn: string | null
  signedOn: string | null
  reason: string | null
  page: number | null
  filled: number
}

/** « 82,5 »: the units a holding carries, with the decimals its class allows, none trailing. */
export function unitsOf(scaled: number, decimals: number, locale: Words['locale']) {
  let shown = 0
  for (let d = decimals; d > 0; d--) {
    if (scaled % 10 ** (decimals - d + 1) !== 0) {
      shown = d
      break
    }
  }
  return formatNumber(scaled / 10 ** decimals, locale, shown)
}

/** « 1vest Capital Europe 3, part A ». */
export const classLong = (c: ClassLabel, w: Pick<Words, 'say'>) =>
  w.say('bo.attrib.class.long', { fund: c.fundName, code: c.classCode })

/** « VCE 3, part A ». */
export const classShort = (c: ClassLabel, w: Pick<Words, 'say'>) =>
  w.say('bo.attrib.class.long', { fund: c.fundShortName, code: c.classCode })

/** The address of a holding's history: `?detention={holder}.{class}`. */
export const holdingKey = (holderId: string, shareClassId: string) => `${holderId}.${shareClassId}`

export function parseHoldingKey(key: string | undefined) {
  const [holderId, shareClassId, ...rest] = (key ?? '').split('.')
  if (!holderId || !shareClassId || rest.length > 0) return null
  return { holderId, shareClassId }
}

/**
 * A line of « À attribuer », by its address (`?attribuer=` or `?sans=`): a transfer by its
 * operation, a holding whose agreement ended by its holder, class and firm.
 */
export const rowKey = (x: ToAttribute) =>
  x.operationId
    ? `t.${x.operationId}`
    : `c.${x.holderId}.${x.class.shareClassId}.${x.firm?.id ?? ''}`

export const rowOf = (view: AttributionsView, key: string | undefined) =>
  key ? (view.toAttribute.find((x) => rowKey(x) === key) ?? null) : null

const DAY = 86_400_000
const time = (day: string) => Date.parse(`${day}T00:00:00Z`)
const iso = (at: number) => new Date(at).toISOString().slice(0, 10)

/**
 * The quarter a change shares (D3 v145 `BO-85-changement`: « 46 jours pour chaque cabinet »):
 * the days the firm it leaves keeps, up to the day before, and the days the new one takes from
 * the effective day to the quarter's end. Null for a day that is not one.
 */
export function shareOf(effectiveOn: string): { before: number; after: number } | null {
  if (!/^\d{4}-\d{2}-\d{2}$/.test(effectiveOn) || Number.isNaN(time(effectiveOn))) return null
  const [y, m] = effectiveOn.split('-').map(Number) as [number, number]
  const first = Math.floor((m - 1) / 3) * 3
  const start = Date.UTC(y, first, 1)
  const end = Date.UTC(y, first + 3, 1) - DAY
  const at = time(effectiveOn)
  return { before: Math.round((at - start) / DAY), after: Math.round((end - at) / DAY) + 1 }
}

/** The firms whose agreement opens the class on that day (`FirmChoice.classes`). */
export const firmsOpening = (firms: FirmChoice[], shareClassId: string, day: string | null) =>
  firms.filter((f) =>
    f.classes.some(
      (c) =>
        c.shareClassId === shareClassId &&
        (!day || (c.startsOn <= day && (c.endsOn === null || c.endsOn >= day))),
    ),
  )

/** The later of two days, either missing. */
export const laterOf = (a: string | null, b: string | null) =>
  a === null ? b : b === null ? a : a > b ? a : b

/** The day before a Paris day. */
export const dayBefore = (day: string) => iso(time(day) - DAY)

/** The day after a Paris day. */
export const dayAfter = (day: string) => iso(time(day) + DAY)

/** The first day of a quarter (`2026-07-01`), from any day in it. */
export function quarterStart(day: string) {
  const [y, m] = day.split('-').map(Number) as [number, number]
  return `${y}-${String(Math.floor((m - 1) / 3) * 3 + 1).padStart(2, '0')}-01`
}

/**
 * The effective day « Attribuer » proposes (D3 v172 `BO-85-attribuer`): the line's own day (the
 * transfer's, or the day after the agreement ended), or, when its quarter is already issued, the
 * first day of the first open quarter. `moved` says the second.
 */
export function proposedDay(row: Pick<ToAttribute, 'since'>, earliestOn: string | null) {
  const day = laterOf(row.since, earliestOn) ?? row.since
  return { day, moved: day !== row.since }
}

/**
 * The day « Sans cabinet » starts on a line, as `core` closes it: a transfer from its own day; a
 * holding whose agreement ended from the day after the agreement (D3 v172 `BO-85-sans-cabinet`),
 * or after the last quarter issued, or after the row's own first day when it began later.
 */
export function withoutFirmFrom(row: ToAttribute, earliestOn: string | null) {
  if (row.kind === 'transfer' || !row.firm?.endedOn) return { day: row.since, moved: false }
  const after = dayAfter(row.firm.endedOn)
  if (row.since > after) return { day: dayAfter(row.since), moved: true }
  const day = laterOf(after, earliestOn) ?? after
  return { day, moved: day !== after }
}
