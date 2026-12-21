import { createHash, randomUUID } from 'node:crypto'
import { and, asc, desc, eq, gt, gte, inArray, isNull, lte, notInArray, or, sql } from 'drizzle-orm'
import type { Rights } from '../access/authorize'
import { authorize } from '../access/authorize'
import type { Database } from '../db/client'
import * as t from '../db/schema'
import { capReached, DOCUMENT_READ, dailyCap, UPLOAD_PREPARED } from '../demo/caps'
import { parisDay } from '../documents/received'
import { ACCEPTED_TYPES, checkUpload, MAX_UPLOAD_BYTES, type Storage } from '../documents/storage'
import { householdOfOne } from '../households/one'
import { atomically, forbidden, invalid, notFound, type Outcome, ok, wrongStatus } from '../outcome'
import { ReadingUnavailable, type Scan } from '../subscriptions/paper-reading'
import { record, type Tx, type Writer } from '../write'
import { type Entitlement, heldOn, type Movement, quarterOf } from './compute'
import { preparedByFirm } from './service'

/**
 * BO-85 « Attributions » (back-office PRD, BO-85; D3 v145 `BO-85-attributions` and
 * `BO-85-changement`): which firm is entitled to which units, day by day. An attribution is born
 * of an advised subscription (or of the seed); it changes only here, on the client's written
 * instruction, from its effective day and never before the end of the last quarter issued, so a
 * statement already issued never changes (foundations 4.5). Rows are append-only: a change
 * closes the open rows on the day before it takes effect and writes the next ones
 * (`distribution_attribution_close_only`, migration 0026). The middle office's right,
 * `attribution.change`.
 *
 * « À attribuer » holds what no firm carries yet though it is no direct client's own: units
 * brought by a transfer that no attribution names, and holdings whose firm no longer has an
 * agreement in force. « Attribuer » and « Sans cabinet » settle them; a transfer settled either
 * way is no longer an anomaly of BO-84's preview (`resolvedTransfers`).
 */

/** The timeline's lines of BO-85, staff's only, on the holder. */
export const ATTRIBUTION_CHANGED = 'distribution_attribution.changed'
/** A transfer's units given to a firm. */
export const TRANSFER_ASSIGNED = 'distribution_attribution.assigned'
/** A transfer's units kept with no firm: no retrocession is due on them. */
export const TRANSFER_WITHOUT_FIRM = 'distribution_attribution.without_firm'
/** The client became another firm's, or a direct one (`clientFollows`): staff's line only. */
export const FIRM_CHANGED = 'holder.firm_changed'
/** The states of an order that no longer brings units to come. */
const SETTLED = ['units_issued', 'commitment_confirmed', 'rejected', 'cancelled'] as const
/** The category of the client's written instruction, filed for the holder, staff's only. */
export const INSTRUCTION_CATEGORY = 'adviser_change_instruction'
/** The longest reason, as BO-84's refusals. */
export const ATTRIBUTION_REASON_MAX = 300
const TITLE_MAX = 200
const KEY_PREFIX = 'attributions/'
const DAY = /^\d{4}-\d{2}-\d{2}$/
const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i

const ms = (d: string) => Date.parse(`${d}T00:00:00Z`)
const iso = (n: number) => new Date(n).toISOString().slice(0, 10)
const dayAfter = (d: string) => iso(ms(d) + 86_400_000)
const dayBefore = (d: string) => iso(ms(d) - 86_400_000)
const isDay = (v: unknown): v is string =>
  typeof v === 'string' && DAY.test(v) && !Number.isNaN(ms(v)) && iso(ms(v)) === v

async function mayAttribute(db: Database | Tx, rights: Rights) {
  const decision = await authorize(db, rights, 'attribution.change', { kind: 'house' })
  return decision.allowed ? null : decision.status === 404 ? notFound() : forbidden()
}

export type ClassLabel = {
  shareClassId: string
  fundName: string
  fundShortName: string
  classCode: string
  unitDecimals: number
}

export type FirmRef = { id: string; name: string }

/** A row of « À attribuer ». */
export type ToAttribute = {
  /** `transfer`: units brought by a transfer no firm carries; `agreement_ended`: their firm's. */
  kind: 'transfer' | 'agreement_ended'
  holderId: string
  holderName: string
  class: ClassLabel
  /** Still held today, in the class's smallest fraction. */
  unitsScaled: number
  since: string
  /** The transfer's operation (`transfer`). */
  operationId: string | null
  /** The firm whose agreement ended, and its last day (`agreement_ended`). */
  firm: (FirmRef & { endedOn: string | null }) | null
  /**
   * Who gave a transfer's units, when the ledger names it (D3 v172 « Donation de Maurice Castel,
   * client d'… »): how, the giver's name and civility, and the firm whose client the giver is
   * (null: a direct client).
   */
  from: TransferGiver | null
}

export type TransferGiver = {
  kind: 'donation' | 'succession' | 'sale'
  name: string
  civility: string | null
  firm: FirmRef | null
}

/** A row of « Changements de cabinet ». */
export type ChangeRow = {
  holderId: string
  holderName: string
  class: ClassLabel
  /** Null: « Sans cabinet ». */
  firm: FirmRef | null
  before: FirmRef | null
  /**
   * What the line came from: a change on the client's instruction, a transfer given to a firm
   * (« Avant : sans cabinet, reçue par transfert »), or « Sans cabinet » on a firm whose
   * agreement ended (« Avant : …, convention terminée », « Motif seul »).
   */
  origin: 'change' | 'transfer' | 'agreement_ended'
  effectiveOn: string
  by: string | null
  byUserId: string | null
  documentId: string | null
  /** The day the client signed the instruction, as it was read or typed. */
  instructionOn: string | null
}

/** A holding a firm carries today: what the dialog's « Détention » offers. */
export type Holding = {
  holderId: string
  holderName: string
  class: ClassLabel
  firm: FirmRef
  unitsScaled: number
  since: string
}

/** A firm and the days its agreement opens each class (« Nouveau cabinet »). */
export type FirmChoice = FirmRef & {
  classes: { shareClassId: string; startsOn: string; endsOn: string | null }[]
}

export type AttributionsView = {
  asOf: string
  /** The first day a change may take effect: the day after the last quarter issued. */
  earliestOn: string | null
  toAttribute: ToAttribute[]
  changes: ChangeRow[]
  holdings: Holding[]
  firms: FirmChoice[]
}

export type HistoryRow = {
  firm: FirmRef
  startsOn: string
  endsOn: string | null
  reason: (typeof t.attributionReason.enumValues)[number]
  instructionOn: string | null
  /** The reason typed by the middle office when it wrote the line, and who did. */
  note: string | null
  by: string | null
}

export type AttributionHistory = {
  holderId: string
  holderName: string
  class: ClassLabel
  rows: HistoryRow[]
  /**
   * « Sans cabinet » after them: from the day after the last row ended, or a transfer's units
   * kept with no firm from the day of the transfer, with the reason and who gave it.
   */
  withoutFirm: { from: string; note: string | null; by: string | null } | null
  /** The quarter of the last change, and the days each firm held the units in it. */
  split: { year: number; q: number; firms: (FirmRef & { days: number })[] } | null
}

/**
 * The days of [start, end] that one firm's stretches cover, each day once: two rows of one firm
 * that overlap (two subscriptions, a change on top of a subscription) never count a day twice.
 */
export function daysCovered(
  stretches: readonly { startsOn: string; endsOn: string | null }[],
  start: string,
  end: string,
): number {
  const spans = stretches
    .map((s) => ({
      a: s.startsOn > start ? s.startsOn : start,
      b: s.endsOn && s.endsOn < end ? s.endsOn : end,
    }))
    .filter((s) => s.a <= s.b)
    .sort((x, y) => x.a.localeCompare(y.a))
  let total = 0
  let upTo: string | null = null
  for (const s of spans) {
    const from: string = upTo && s.a <= upTo ? dayAfter(upTo) : s.a
    if (from > s.b) continue
    total += Math.round((ms(s.b) - ms(from)) / 86_400_000) + 1
    upTo = s.b
  }
  return total
}

/**
 * The day a holding whose firm's agreement ended closes on, with « Sans cabinet »: the later of
 * the agreement's end, the last quarter issued (an issued statement never changes) and the row's
 * own first day.
 */
export function closingDay(agreementEnd: string | null, lastIssued: string | null, start: string) {
  return [agreementEnd ?? start, lastIssued ?? start, start].sort().at(-1) as string
}

/**
 * Whether a row already carries a transfer's units: one with no subscription, from the
 * transfer's day, of its units (`seed/remuneration.ts`). Such a transfer is never given again.
 */
export function carriesTransfer(
  rows: readonly {
    holderId: string
    shareClassId: string
    subscriptionId: string | null
    startsOn: string
    unitsScaled: number
  }[],
  op: { holderId: string; shareClassId: string; valueDate: string; unitsScaled: number },
) {
  return rows.some(
    (a) =>
      a.holderId === op.holderId &&
      a.shareClassId === op.shareClassId &&
      a.subscriptionId === null &&
      a.startsOn === op.valueDate &&
      a.unitsScaled === op.unitsScaled,
  )
}

/** The last day of the last quarter issued (BO-84), or null when none was. */
export async function lastIssuedEnd(db: Database | Tx): Promise<string | null> {
  const [row] = await db
    .select({ end: sql<string | null>`max(${t.retroRun.periodEnd})::text` })
    .from(t.retroRun)
    .where(eq(t.retroRun.status, 'issued'))
  return row?.end ?? null
}

/** The transfers « Attribuer » or « Sans cabinet » settled: no longer to attribute. */
export async function resolvedTransfers(db: Database | Tx): Promise<Set<string>> {
  const rows = await db
    .select({ id: sql<string | null>`${t.timelineEvent.after}->>'operationId'` })
    .from(t.timelineEvent)
    .where(
      and(
        eq(t.timelineEvent.subjectType, 'holder'),
        inArray(t.timelineEvent.action, [TRANSFER_ASSIGNED, TRANSFER_WITHOUT_FIRM]),
      ),
    )
  return new Set(rows.map((r) => r.id).filter((x): x is string => !!x))
}

async function holderNames(db: Database | Tx, ids: readonly string[]) {
  const names = new Map<string, string>()
  if (ids.length === 0) return names
  const rows = await db
    .select({
      id: t.holder.id,
      firstNames: t.person.firstNames,
      lastName: t.person.lastName,
      legalName: t.organisation.legalName,
    })
    .from(t.holder)
    .leftJoin(t.person, eq(t.person.id, t.holder.personId))
    .leftJoin(t.organisation, eq(t.organisation.id, t.holder.organisationId))
    .where(inArray(t.holder.id, [...ids]))
  for (const r of rows)
    names.set(r.id, r.lastName ? `${r.firstNames ?? ''} ${r.lastName}`.trim() : (r.legalName ?? ''))
  return names
}

/** A transfer's givers: name, civility and the firm whose client each is today. */
async function giversOf(db: Database | Tx, ids: readonly string[]) {
  const givers = new Map<string, { name: string; civility: string | null; firmId: string | null }>()
  if (ids.length === 0) return givers
  const names = await holderNames(db, ids)
  const rows = await db
    .select({
      id: t.holder.id,
      civility: t.person.civility,
      firmId: t.holder.adviserFirmId,
    })
    .from(t.holder)
    .leftJoin(t.person, eq(t.person.id, t.holder.personId))
    .where(inArray(t.holder.id, [...new Set(ids)]))
  for (const r of rows)
    givers.set(r.id, { name: names.get(r.id) ?? '', civility: r.civility, firmId: r.firmId })
  return givers
}

async function classLabels(db: Database | Tx, ids: readonly string[]) {
  const rows =
    ids.length === 0
      ? []
      : await db
          .select({
            shareClassId: t.shareClass.id,
            classCode: t.shareClass.code,
            unitDecimals: t.shareClass.unitDecimals,
            fundName: t.fund.name,
            fundShortName: t.fund.shortName,
          })
          .from(t.shareClass)
          .innerJoin(t.fund, eq(t.fund.id, t.shareClass.fundId))
          .where(inArray(t.shareClass.id, [...ids]))
  return new Map(
    rows.map((r) => [r.shareClassId, { ...r, fundShortName: r.fundShortName ?? r.fundName }]),
  )
}

async function firmNames(db: Database | Tx, ids: readonly string[]) {
  const rows =
    ids.length === 0
      ? []
      : await db
          .select({ id: t.organisation.id, name: t.organisation.legalName })
          .from(t.organisation)
          .where(inArray(t.organisation.id, [...ids]))
  return new Map(rows.map((r) => [r.id, { id: r.id, name: r.name }]))
}

const attributionCols = {
  id: t.distributionAttribution.id,
  holderId: t.distributionAttribution.holderId,
  shareClassId: t.distributionAttribution.shareClassId,
  adviserFirmId: t.distributionAttribution.adviserFirmId,
  subscriptionId: t.distributionAttribution.subscriptionId,
  unitsScaled: t.distributionAttribution.unitsScaled,
  amount: t.distributionAttribution.amount,
  startsOn: t.distributionAttribution.startsOn,
  endsOn: t.distributionAttribution.endsOn,
  reason: t.distributionAttribution.reason,
  evidenceDocumentId: t.distributionAttribution.evidenceDocumentId,
  authorUserId: t.distributionAttribution.authorUserId,
}
type Row = {
  id: string
  holderId: string
  shareClassId: string
  adviserFirmId: string
  subscriptionId: string | null
  unitsScaled: number
  amount: number
  startsOn: string
  endsOn: string | null
  reason: (typeof t.attributionReason.enumValues)[number]
  evidenceDocumentId: string | null
  authorUserId: string | null
}

async function movementsOf(db: Database | Tx, holderIds: readonly string[]) {
  if (holderIds.length === 0) return []
  return db
    .select({
      id: t.operation.id,
      holderId: t.operation.holderId,
      shareClassId: t.operation.shareClassId,
      type: t.operation.type,
      unitsScaled: t.operation.unitsScaled,
      amount: t.operation.amount,
      valueDate: t.operation.valueDate,
      byFirm: preparedByFirm,
    })
    .from(t.operation)
    .leftJoin(t.redemptionRequest, eq(t.redemptionRequest.operationId, t.operation.id))
    .where(inArray(t.operation.holderId, [...holderIds]))
}
type Move = Awaited<ReturnType<typeof movementsOf>>[number]

const entitlementOf = (r: Row): Entitlement => ({
  holderId: r.holderId,
  shareClassId: r.shareClassId,
  adviserFirmId: r.adviserFirmId,
  unitsScaled: r.unitsScaled,
  amount: r.amount,
  startsOn: r.startsOn,
  endsOn: r.endsOn,
})

/**
 * What each of `rows` (and a transfer's pseudo-row) still carries on `day`: the computation's
 * own walk of the ledger (`compute.ts`), so a change carries what the run would have counted.
 */
function carried(
  all: readonly Row[],
  moves: readonly Move[],
  holderId: string,
  shareClassId: string,
  day: string,
  extra: Entitlement[] = [],
) {
  const mine = all.filter((r) => r.holderId === holderId && r.shareClassId === shareClassId)
  const ents = mine.map(entitlementOf)
  const byRow = new Map(mine.map((r, i) => [r.id, ents[i] as Entitlement]))
  const movements: Movement[] = moves
    .filter((m) => m.holderId === holderId && m.shareClassId === shareClassId)
    .map((m) => ({ ...m, byFirm: m.byFirm ?? false }))
  const held = heldOn([...ents, ...extra], movements, day)
  return {
    row: (id: string) => held.get(byRow.get(id) as Entitlement) ?? { units: 0, cost: 0 },
    extra: (e: Entitlement) => held.get(e) ?? { units: 0, cost: 0 },
  }
}

/** The firms whose terms are in force on `day`. */
async function firmsInForce(db: Database | Tx, day: string) {
  const rows = await db
    .select({ firmId: t.distributionTerms.adviserFirmId })
    .from(t.distributionTerms)
    .where(
      and(
        eq(t.distributionTerms.status, 'in_force'),
        lte(t.distributionTerms.startsOn, day),
        or(isNull(t.distributionTerms.endsOn), gte(t.distributionTerms.endsOn, day)),
      ),
    )
  return new Set(rows.map((r) => r.firmId))
}

/** Whether the firm's agreement opens the class on `day`, its terms in force. */
async function opens(db: Database | Tx, firmId: string, shareClassId: string, day: string) {
  if (!(await firmsInForce(db, day)).has(firmId)) return false
  const [row] = await db
    .select({ id: t.distributionAgreement.id })
    .from(t.distributionAgreement)
    .where(
      and(
        eq(t.distributionAgreement.adviserFirmId, firmId),
        eq(t.distributionAgreement.shareClassId, shareClassId),
        lte(t.distributionAgreement.startsOn, day),
        or(isNull(t.distributionAgreement.endsOn), gte(t.distributionAgreement.endsOn, day)),
      ),
    )
    .limit(1)
  return !!row
}

/** The classes a retrocession rule covers: only their holdings matter here. */
async function ruledClasses(db: Database | Tx) {
  const rows = await db
    .select({ id: t.shareClassRetroRule.shareClassId })
    .from(t.shareClassRetroRule)
  return new Set(rows.map((r) => r.id))
}

/**
 * `GET /v1/backoffice/attributions` (BO-85): « À attribuer », « Changements de cabinet », and
 * what the dialog offers: the holdings a firm carries today and the firms that may take one.
 */
export async function getAttributions(
  db: Database,
  rights: Rights,
  now = new Date(),
): Promise<Outcome<AttributionsView>> {
  const refused = await mayAttribute(db, rights)
  if (refused) return refused
  const today = parisDay(now)
  const ruled = await ruledClasses(db)
  const rows = (await db
    .select(attributionCols)
    .from(t.distributionAttribution)
    .orderBy(asc(t.distributionAttribution.startsOn))) as Row[]
  const transfers = (
    await db
      .select({
        id: t.operation.id,
        holderId: t.operation.holderId,
        shareClassId: t.operation.shareClassId,
        unitsScaled: t.operation.unitsScaled,
        amount: t.operation.amount,
        valueDate: t.operation.valueDate,
        transferKind: t.operation.transferKind,
        giverId: t.operation.counterpartyHolderId,
      })
      .from(t.operation)
      .where(and(eq(t.operation.type, 'transfer'), lte(t.operation.valueDate, today)))
  ).filter((o) => ruled.has(o.shareClassId) && o.unitsScaled > 0)
  const resolved = await resolvedTransfers(db)
  const loose = transfers.filter((o) => !resolved.has(o.id) && !carriesTransfer(rows, o))
  const open = rows.filter(
    (r) => ruled.has(r.shareClassId) && r.startsOn <= today && (!r.endsOn || r.endsOn >= today),
  )
  const holderIds = [...new Set([...open, ...loose].map((x) => x.holderId))]
  const moves = await movementsOf(db, holderIds)
  const inForce = await firmsInForce(db, today)
  const terms = await db
    .select({
      firmId: t.distributionTerms.adviserFirmId,
      endsOn: t.distributionTerms.endsOn,
      status: t.distributionTerms.status,
    })
    .from(t.distributionTerms)
  const endedOn = (firmId: string) =>
    terms
      .filter((x) => x.firmId === firmId && x.endsOn)
      .map((x) => x.endsOn as string)
      .sort()
      .at(-1) ?? null

  const toAttribute: ToAttribute[] = []
  // A transfer's giver, by its row, named once the names are read.
  const gaveIt = new Map<ToAttribute, { kind: TransferGiver['kind']; holderId: string }>()
  for (const o of loose) {
    const pseudo: Entitlement = {
      holderId: o.holderId,
      shareClassId: o.shareClassId,
      adviserFirmId: `none:${o.id}`,
      unitsScaled: o.unitsScaled,
      amount: o.amount,
      startsOn: o.valueDate,
      endsOn: null,
    }
    const units = Math.round(
      carried(rows, moves, o.holderId, o.shareClassId, today, [pseudo]).extra(pseudo).units,
    )
    if (units <= 0) continue
    const row: ToAttribute = {
      kind: 'transfer',
      holderId: o.holderId,
      holderName: '',
      class: { shareClassId: o.shareClassId } as ClassLabel,
      unitsScaled: units,
      since: o.valueDate,
      operationId: o.id,
      firm: null,
      from: null,
    }
    toAttribute.push(row)
    if (o.transferKind && o.giverId) gaveIt.set(row, { kind: o.transferKind, holderId: o.giverId })
  }
  // Holdings a firm carries today, by holder, class and firm.
  const groups = new Map<string, Row[]>()
  for (const r of open) {
    const key = `${r.holderId}|${r.shareClassId}|${r.adviserFirmId}`
    groups.set(key, [...(groups.get(key) ?? []), r])
  }
  const holdings: Holding[] = []
  for (const group of groups.values()) {
    const first = group[0] as Row
    const held = carried(rows, moves, first.holderId, first.shareClassId, today)
    const units = Math.round(group.reduce((s, r) => s + held.row(r.id).units, 0))
    if (units <= 0) continue
    const since = group.map((r) => r.startsOn).sort()[0] as string
    holdings.push({
      holderId: first.holderId,
      holderName: '',
      class: { shareClassId: first.shareClassId } as ClassLabel,
      firm: { id: first.adviserFirmId, name: '' },
      unitsScaled: units,
      since,
    })
    if (!inForce.has(first.adviserFirmId)) {
      const ended = endedOn(first.adviserFirmId)
      const after = ended ? dayAfter(ended) : since
      toAttribute.push({
        kind: 'agreement_ended',
        holderId: first.holderId,
        holderName: '',
        class: { shareClassId: first.shareClassId } as ClassLabel,
        unitsScaled: units,
        since: after > since ? after : since,
        operationId: null,
        firm: { id: first.adviserFirmId, name: '', endedOn: ended },
        from: null,
      })
    }
  }

  // « Changements de cabinet »: a row a change wrote, or the seed's, after another firm's; a
  // transfer given to a firm; and a holding closed with no firm after it (D3 v172 state 11).
  const events = await db
    .select({
      action: t.timelineEvent.action,
      after: t.timelineEvent.after,
      actor: t.appUser.displayName,
      actorId: t.timelineEvent.actorUserId,
    })
    .from(t.timelineEvent)
    .leftJoin(t.appUser, eq(t.appUser.id, t.timelineEvent.actorUserId))
    .where(
      and(
        eq(t.timelineEvent.subjectType, 'holder'),
        inArray(t.timelineEvent.action, [
          ATTRIBUTION_CHANGED,
          TRANSFER_ASSIGNED,
          TRANSFER_WITHOUT_FIRM,
        ]),
      ),
    )
    .orderBy(desc(t.timelineEvent.occurredAt))
  type Changed = {
    holderId?: string
    shareClassId?: string
    operationId?: string | null
    fromFirmId?: string | null
    toFirmId?: string | null
    effectiveOn?: string
    documentId?: string | null
    instructionOn?: string | null
    rowIds?: string[]
  }
  const changed = events.map((e) => ({
    ...(e.after as Changed),
    action: e.action,
    by: e.actor ?? null,
    byUserId: e.actorId ?? null,
  }))
  const changes: ChangeRow[] = []
  const authors = [...new Set(rows.map((r) => r.authorUserId).filter((x): x is string => !!x))]
  const users =
    authors.length === 0
      ? []
      : await db
          .select({ id: t.appUser.id, name: t.appUser.displayName })
          .from(t.appUser)
          .where(inArray(t.appUser.id, authors))
  const userName = new Map(users.map((u) => [u.id, u.name]))
  const assigned = new Set(
    changed.filter((e) => e.action === TRANSFER_ASSIGNED).flatMap((e) => e.rowIds ?? []),
  )
  for (const r of rows) {
    const transfer = r.reason === 'transfer' && assigned.has(r.id)
    if (r.reason !== 'adviser_change' && !transfer) continue
    const before = transfer
      ? null
      : rows.find(
          (p) =>
            p.holderId === r.holderId &&
            p.shareClassId === r.shareClassId &&
            p.adviserFirmId !== r.adviserFirmId &&
            p.endsOn === dayBefore(r.startsOn),
        )
    if (before === undefined) continue
    // One line per holding and day, whatever the number of rows it moved.
    if (
      changes.some(
        (c) =>
          c.holderId === r.holderId &&
          c.class.shareClassId === r.shareClassId &&
          c.effectiveOn === r.startsOn &&
          c.firm?.id === r.adviserFirmId,
      )
    )
      continue
    const event = changed.find((e) => e.rowIds?.includes(r.id))
    changes.push({
      holderId: r.holderId,
      holderName: '',
      class: { shareClassId: r.shareClassId } as ClassLabel,
      firm: { id: r.adviserFirmId, name: '' },
      before: before ? { id: before.adviserFirmId, name: '' } : null,
      origin: transfer ? 'transfer' : 'change',
      effectiveOn: r.startsOn,
      by: r.authorUserId ? (userName.get(r.authorUserId) ?? null) : null,
      byUserId: r.authorUserId,
      documentId: r.evidenceDocumentId,
      instructionOn: event?.instructionOn ?? null,
    })
  }
  for (const e of changed) {
    // A transfer's units kept with no firm: its line, « Motif seul » (D3 v172 `BO-85-etats` 11).
    if (e.action === TRANSFER_WITHOUT_FIRM && e.holderId && e.shareClassId && e.effectiveOn) {
      changes.push({
        holderId: e.holderId,
        holderName: '',
        class: { shareClassId: e.shareClassId } as ClassLabel,
        firm: null,
        before: null,
        origin: 'transfer',
        effectiveOn: e.effectiveOn,
        by: e.by,
        byUserId: e.byUserId,
        documentId: null,
        instructionOn: null,
      })
      continue
    }
    if (e.action !== ATTRIBUTION_CHANGED) continue
    if (e.toFirmId !== null || !e.holderId || !e.shareClassId || !e.effectiveOn) continue
    changes.push({
      holderId: e.holderId,
      holderName: '',
      class: { shareClassId: e.shareClassId } as ClassLabel,
      firm: null,
      before: e.fromFirmId ? { id: e.fromFirmId, name: '' } : null,
      // Without an instruction: « Sans cabinet » on a firm whose agreement ended.
      origin: e.documentId ? 'change' : 'agreement_ended',
      effectiveOn: e.effectiveOn,
      by: e.by,
      byUserId: e.byUserId,
      documentId: e.documentId ?? null,
      instructionOn: e.instructionOn ?? null,
    })
  }
  changes.sort((a, b) => b.effectiveOn.localeCompare(a.effectiveOn))

  // The firms that may take a holding: terms in force, with each class their agreement opens.
  const agreements =
    inForce.size === 0
      ? []
      : await db
          .select({
            firmId: t.distributionAgreement.adviserFirmId,
            shareClassId: t.distributionAgreement.shareClassId,
            startsOn: t.distributionAgreement.startsOn,
            endsOn: t.distributionAgreement.endsOn,
          })
          .from(t.distributionAgreement)
          .where(inArray(t.distributionAgreement.adviserFirmId, [...inForce]))

  // Names, once.
  const names = await holderNames(db, [
    ...new Set([...toAttribute, ...changes, ...holdings].map((x) => x.holderId)),
  ])
  const givers = await giversOf(
    db,
    [...gaveIt.values()].map((g) => g.holderId),
  )
  const classIds = [
    ...new Set([...toAttribute, ...changes, ...holdings].map((x) => x.class.shareClassId)),
  ]
  const labels = await classLabels(db, classIds)
  const firmIds = [
    ...new Set([
      ...inForce,
      ...holdings.map((h) => h.firm.id),
      ...toAttribute.flatMap((x) => (x.firm ? [x.firm.id] : [])),
      ...[...givers.values()].flatMap((g) => (g.firmId ? [g.firmId] : [])),
      ...changes.flatMap((c) => [c.firm?.id, c.before?.id].filter((x): x is string => !!x)),
    ]),
  ]
  const firms = await firmNames(db, firmIds)
  const label = (id: string) => labels.get(id) as ClassLabel
  const firmName = (id: string) => firms.get(id)?.name ?? ''
  const byName = <T extends { holderName: string }>(a: T, b: T) =>
    a.holderName.localeCompare(b.holderName, 'fr', { sensitivity: 'base' })
  for (const x of [...toAttribute, ...changes, ...holdings]) {
    x.holderName = names.get(x.holderId) ?? ''
    x.class = label(x.class.shareClassId)
  }
  for (const h of holdings) h.firm.name = firmName(h.firm.id)
  for (const x of toAttribute) {
    if (x.firm) x.firm.name = firmName(x.firm.id)
    const gave = gaveIt.get(x)
    const giver = gave && givers.get(gave.holderId)
    if (gave && giver)
      x.from = {
        kind: gave.kind,
        name: giver.name,
        civility: giver.civility,
        firm: giver.firmId ? { id: giver.firmId, name: firmName(giver.firmId) } : null,
      }
  }
  for (const c of changes) {
    if (c.firm) c.firm.name = firmName(c.firm.id)
    if (c.before) c.before.name = firmName(c.before.id)
  }
  const last = await lastIssuedEnd(db)
  return ok({
    asOf: now.toISOString(),
    earliestOn: last ? dayAfter(last) : null,
    toAttribute: toAttribute.sort((a, b) => a.since.localeCompare(b.since) || byName(a, b)),
    changes,
    holdings: holdings.sort(byName),
    firms: [...inForce]
      .map((id) => ({
        id,
        name: firmName(id),
        classes: agreements
          .filter((a) => a.firmId === id)
          .map(({ shareClassId, startsOn, endsOn }) => ({ shareClassId, startsOn, endsOn })),
      }))
      .sort((a, b) => a.name.localeCompare(b.name, 'fr', { sensitivity: 'base' })),
  })
}

/**
 * `GET /v1/backoffice/attributions/history?holderId=&shareClassId=` (« Historique d'une
 * détention »): the firms that held the units, in order, and the quarter of the last change
 * shared between them, to the day.
 */
export async function getAttributionHistory(
  db: Database,
  rights: Rights,
  input: { holderId?: unknown; shareClassId?: unknown },
): Promise<Outcome<AttributionHistory>> {
  const refused = await mayAttribute(db, rights)
  if (refused) return refused
  const holderId = typeof input.holderId === 'string' ? input.holderId : ''
  const shareClassId = typeof input.shareClassId === 'string' ? input.shareClassId : ''
  if (!UUID.test(holderId)) return invalid({ holderId: 'invalid' })
  if (!UUID.test(shareClassId)) return invalid({ shareClassId: 'invalid' })
  const rows = (await db
    .select(attributionCols)
    .from(t.distributionAttribution)
    .where(
      and(
        eq(t.distributionAttribution.holderId, holderId),
        eq(t.distributionAttribution.shareClassId, shareClassId),
      ),
    )
    .orderBy(asc(t.distributionAttribution.startsOn))) as Row[]
  const names = await holderNames(db, [holderId])
  if (!names.has(holderId)) return notFound()
  const label = (await classLabels(db, [shareClassId])).get(shareClassId)
  if (!label) return notFound()
  type Said = {
    shareClassId?: string
    rowIds?: string[]
    closedIds?: string[]
    toFirmId?: string | null
    effectiveOn?: string
    instructionOn?: string | null
  }
  const events = (
    await db
      .select({
        action: t.timelineEvent.action,
        after: t.timelineEvent.after,
        note: t.timelineEvent.reason,
        by: t.appUser.displayName,
      })
      .from(t.timelineEvent)
      .leftJoin(t.appUser, eq(t.appUser.id, t.timelineEvent.actorUserId))
      .where(
        and(
          eq(t.timelineEvent.subjectType, 'holder'),
          eq(t.timelineEvent.subjectId, holderId),
          inArray(t.timelineEvent.action, [
            ATTRIBUTION_CHANGED,
            TRANSFER_ASSIGNED,
            TRANSFER_WITHOUT_FIRM,
          ]),
        ),
      )
      .orderBy(asc(t.timelineEvent.occurredAt))
  )
    .map((e) => ({ ...e, after: (e.after ?? {}) as Said }))
    .filter((e) => e.after.shareClassId === shareClassId)
  const startedBy = (rowId: string) => events.find((e) => e.after.rowIds?.includes(rowId))
  // One line per firm and stretch: the rows of one change merged.
  const merged: (HistoryRow & { firmId: string })[] = []
  for (const r of rows) {
    const same = merged.find(
      (m) => m.firmId === r.adviserFirmId && m.startsOn === r.startsOn && m.endsOn === r.endsOn,
    )
    if (same) continue
    merged.push({
      firmId: r.adviserFirmId,
      firm: { id: r.adviserFirmId, name: '' },
      startsOn: r.startsOn,
      endsOn: r.endsOn,
      reason: r.reason,
      instructionOn: startedBy(r.id)?.after.instructionOn ?? null,
      note: startedBy(r.id)?.note ?? null,
      by: startedBy(r.id)?.by ?? null,
    })
  }
  // The line « Sans cabinet » that follows: a holding closed with no firm, or a transfer kept.
  let withoutFirm: AttributionHistory['withoutFirm'] = null
  const lastRow = merged.at(-1)
  if (lastRow?.endsOn && !rows.some((r) => r.endsOn === null)) {
    const closed = rows.filter((r) => r.endsOn === lastRow.endsOn).map((r) => r.id)
    const e = events.find(
      (x) => x.after.toFirmId === null && x.after.closedIds?.some((id) => closed.includes(id)),
    )
    withoutFirm = { from: dayAfter(lastRow.endsOn), note: e?.note ?? null, by: e?.by ?? null }
  } else if (rows.length === 0) {
    const e = [...events]
      .reverse()
      .find((x) => x.action === TRANSFER_WITHOUT_FIRM && x.after.effectiveOn)
    if (e) withoutFirm = { from: e.after.effectiveOn as string, note: e.note, by: e.by }
  }
  const firms = await firmNames(db, [...new Set(merged.map((m) => m.firmId))])
  for (const m of merged) m.firm.name = firms.get(m.firmId)?.name ?? ''
  let split: AttributionHistory['split'] = null
  const lastChange = [...merged].reverse().find((m) => m.reason === 'adviser_change')
  if (lastChange) {
    const q = quarterOf(lastChange.startsOn)
    const days = new Map<string, number>()
    for (const firmId of new Set(merged.map((m) => m.firmId)))
      days.set(
        firmId,
        daysCovered(
          merged.filter((m) => m.firmId === firmId),
          q.start,
          q.end,
        ),
      )
    for (const [id, n] of days) if (n === 0) days.delete(id)
    if (days.size > 1)
      split = {
        year: q.year,
        q: q.q,
        firms: [...days].map(([id, n]) => ({ id, name: firms.get(id)?.name ?? '', days: n })),
      }
  }
  return ok({
    holderId,
    holderName: names.get(holderId) ?? '',
    class: label,
    rows: merged.map(({ firmId: _f, ...m }) => m),
    withoutFirm,
    split,
  })
}

/**
 * `POST /v1/backoffice/attributions/uploads` `{ mimeType, sizeBytes }`: a signed URL for the
 * client's instruction, under a key of BO-85's own; each counts in the day's uploads (#160).
 */
export async function prepareInstructionUpload(
  db: Database,
  w: Writer,
  storage: Storage,
  input: { mimeType: string; sizeBytes: number },
): Promise<Outcome<{ key: string; url: string; token: string }>> {
  const refused = await mayAttribute(db, w.rights)
  if (refused) return refused
  if (!(input.mimeType in ACCEPTED_TYPES)) return invalid({ mimeType: 'not_accepted' })
  if (
    !Number.isInteger(input.sizeBytes) ||
    input.sizeBytes <= 0 ||
    input.sizeBytes > MAX_UPLOAD_BYTES
  ) {
    return invalid({ sizeBytes: 'too_large' })
  }
  const prepared = await atomically(db, async (tx) => {
    if (await capReached(tx as unknown as Database, w.rights.userId, 'uploads', w.now)) {
      return dailyCap('uploads')
    }
    const id = randomUUID()
    await record(tx, w, {
      subjectType: 'document',
      subjectId: id,
      action: UPLOAD_PREPARED,
      after: { mimeType: input.mimeType, sizeBytes: input.sizeBytes, purpose: 'attribution' },
      staffOnly: true,
    })
    return ok(`${KEY_PREFIX}${id}`)
  })
  if (!prepared.ok) return prepared
  return ok({ key: prepared.value, ...(await storage.signedUploadUrl(prepared.value)) })
}

/** What the engine reads on a client's instruction to change the firm of a holding. */
export type InstructionRead = {
  /** The client, as the instruction names them. */
  holderName: string | null
  /** The fund and the share class, as written. */
  fund: string | null
  classCode: string | null
  /** The firm the client joins, as written; null when none is named. */
  newFirm: string | null
  /** The firm the client leaves, as written. */
  formerFirm: string | null
  effectiveOn: string | null
  signedOn: string | null
  /** One sentence on why, in French, drawn from the instruction. */
  reason: string | null
  /** The page the instruction is written on, from 1; null when unsure. */
  page?: number | null
}
export type InstructionEngine = { instruction(scan: Scan): Promise<InstructionRead> }

/** What BO-85's dialog proposes from the reading, each field null when nothing matched. */
export type InstructionProposal = {
  holding: { holderId: string; shareClassId: string; firmId: string | null } | null
  /** A firm in force, or null when none matched. */
  firmId: string | null
  effectiveOn: string | null
  signedOn: string | null
  reason: string | null
  /** The page they were read on (« Reconnue page 1 »), null when the engine is unsure. */
  page: number | null
  /** How many of the four fields (holding, firm, day, reason) were filled. */
  filled: number
}

const fold = (s: string) =>
  s
    .normalize('NFD')
    .replace(/[̀-ͯ]/g, '')
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, ' ')
    .trim()
const firmFold = (s: string) => fold(s).replace(/^cabinet /, '')

/**
 * `POST /v1/backoffice/attributions/instruction-reading` `{ key, mimeType }`: the instruction
 * dropped, read by the automatic reading, and matched with the holdings and the firms; counts a
 * reading of the day (#160). Nothing is filed before « Enregistrer le changement ».
 */
export async function readInstruction(
  db: Database,
  w: Writer,
  storage: Storage,
  engine: InstructionEngine | null,
  input: { key?: unknown; mimeType?: unknown },
): Promise<Outcome<InstructionProposal>> {
  const refused = await mayAttribute(db, w.rights)
  if (refused) return refused
  const dropped = await droppedBytes(storage, input)
  if (!dropped.ok) return dropped
  if (!engine) throw new ReadingUnavailable()
  const counted = await atomically(db, async (tx) => {
    if (await capReached(tx as unknown as Database, w.rights.userId, 'readings', w.now)) {
      return dailyCap('readings')
    }
    await record(tx, w, {
      subjectType: 'document',
      subjectId: dropped.value.id,
      action: DOCUMENT_READ,
      after: { purpose: 'attribution' },
      staffOnly: true,
    })
    return ok(null)
  })
  if (!counted.ok) return counted
  const raw = await engine.instruction({
    bytes: dropped.value.bytes,
    mimeType: dropped.value.mimeType,
  })
  const view = await getAttributions(db, w.rights, w.now)
  if (!view.ok) return view
  const { holdings, toAttribute, firms } = view.value
  // The holding: the client's name first, then the fund and the class when they hold several.
  const who = raw.holderName ? fold(raw.holderName) : ''
  const candidates = [
    ...holdings.map((h) => ({ ...h, firmId: h.firm.id as string | null })),
    ...toAttribute
      .filter((x) => x.kind === 'transfer')
      .map((x) => ({ ...x, firmId: null as string | null })),
  ].filter((h) => {
    if (!who) return false
    const name = fold(h.holderName)
    return name === who || name.split(' ').reverse().join(' ') === who
  })
  const fundText = fold(`${raw.fund ?? ''} ${raw.classCode ?? ''}`)
  const byFund = candidates.filter((h) => {
    if (!raw.fund) return true
    const f = fold(h.class.fundName)
    const s = fold(h.class.fundShortName)
    const fundMatches = fundText.includes(s) || fundText.includes(f) || f.includes(fold(raw.fund))
    const code = raw.classCode ? fold(raw.classCode) === fold(h.class.classCode) : true
    return fundMatches && code
  })
  const former = raw.formerFirm ? firmFold(raw.formerFirm) : ''
  const pool = byFund.length > 0 ? byFund : candidates
  const narrowed =
    pool.length > 1 && former
      ? pool.filter((h) => {
          const name = h.firmId ? firmFold(firms.find((f) => f.id === h.firmId)?.name ?? '') : ''
          return name && (name.includes(former) || former.includes(name))
        })
      : pool
  const one = narrowed.length === 1 ? narrowed[0] : null
  const holding = one
    ? { holderId: one.holderId, shareClassId: one.class.shareClassId, firmId: one.firmId }
    : null
  const named = raw.newFirm ? firmFold(raw.newFirm) : ''
  const firmMatches = named
    ? firms.filter((f) => {
        const n = firmFold(f.name)
        return n === named || n.includes(named) || named.includes(n)
      })
    : []
  const firmId = firmMatches.length === 1 ? (firmMatches[0]?.id ?? null) : null
  const effectiveOn = isDay(raw.effectiveOn) ? raw.effectiveOn : null
  const signedOn = isDay(raw.signedOn) ? raw.signedOn : null
  const reason = raw.reason?.trim().slice(0, ATTRIBUTION_REASON_MAX) || null
  return ok({
    holding,
    firmId,
    effectiveOn,
    signedOn,
    reason,
    page: raw.page ?? null,
    filled: [holding, firmId, effectiveOn, reason].filter((x) => x !== null).length,
  })
}

async function droppedBytes(
  storage: Storage,
  input: { key?: unknown; mimeType?: unknown },
): Promise<Outcome<{ id: string; key: string; bytes: Buffer; mimeType: string }>> {
  const key = typeof input.key === 'string' ? input.key : ''
  const id = key.slice(KEY_PREFIX.length)
  if (!key.startsWith(KEY_PREFIX) || !UUID.test(id)) return invalid({ key: 'not_an_instruction' })
  const mimeType = typeof input.mimeType === 'string' ? input.mimeType : ''
  const bytes = await storage.read(key)
  if (!bytes) return invalid({ key: 'nothing_uploaded' })
  const check = checkUpload(bytes, mimeType)
  if (check !== 'ok') return invalid({ file: check })
  return ok({ id: id.toLowerCase(), key, bytes, mimeType })
}

export type ChangeInput = {
  holderId?: unknown
  shareClassId?: unknown
  /** The firm the holding leaves, when the holder's class is carried by several. */
  fromFirmId?: unknown
  /** « Attribuer » on a transfer of « À attribuer ». */
  operationId?: unknown
  /** The firm it joins; null for « Sans cabinet ». */
  firmId?: unknown
  effectiveOn?: unknown
  reason?: unknown
  /** The instruction dropped (`prepareInstructionUpload`). */
  key?: unknown
  mimeType?: unknown
  title?: unknown
  instructionOn?: unknown
}

export type ChangeResult = {
  holderId: string
  shareClassId: string
  firmId: string | null
  effectiveOn: string
  documentId: string
  /** The rows closed and written. */
  closed: string[]
  written: string[]
  /** Whether the client became the new firm's: the firm she left carries none of her units. */
  clientFollows: boolean
}

/**
 * The client follows her last holding (the owner's choice, 05/12/2026; partner PRD: the former
 * firm keeps only its statements). When the firm she leaves carries no open row of hers, she is
 * the new firm's client from the day the change is recorded, her instruction signed: her firm,
 * no referent until its head names one (PAR-60), her direct orders hidden again (#253), and she
 * leaves her household for one of her own at the new firm. The old household's history says she
 * left; her own file's activity, read by the new firm, says nothing of the old one. Her direct
 * orders' switch and her referent go as when any client changes firm (#253, PAR-60). « Sans
 * cabinet » on her last holding makes her a direct client, in no household; a transfer given to a
 * firm makes a direct holder its client. She moves when the change is recorded, her instruction
 * signed: the effective day cuts the remuneration only, which the former firm keeps in its
 * statements up to the day before.
 */
async function clientFollows(
  tx: Tx,
  w: Writer,
  holderId: string,
  from: string | null,
  to: string | null,
) {
  if (from === null && to === null) return false
  const [still] =
    from === null
      ? []
      : await tx
          .select({ id: t.distributionAttribution.id })
          .from(t.distributionAttribution)
          .where(
            and(
              eq(t.distributionAttribution.holderId, holderId),
              eq(t.distributionAttribution.adviserFirmId, from),
              isNull(t.distributionAttribution.endsOn),
            ),
          )
          .limit(1)
  if (still) return false
  // An order the former firm advised and that is not settled yet is a holding to come: its units,
  // once issued, are that firm's (`payments/centralisation.ts`), so she stays its client till then.
  const [pending] =
    from === null
      ? []
      : await tx
          .select({ id: t.subscription.id })
          .from(t.subscription)
          .where(
            and(
              eq(t.subscription.holderId, holderId),
              eq(t.subscription.adviserFirmId, from),
              eq(t.subscription.channel, 'advised'),
              notInArray(t.subscription.status, [...SETTLED]),
            ),
          )
          .limit(1)
  if (pending) return false
  const [h] = await tx
    .select({
      personId: t.holder.personId,
      householdId: t.holder.householdId,
      shown: t.holder.directOrdersShown,
    })
    .from(t.holder)
    .where(eq(t.holder.id, holderId))
  if (!h) return false
  await tx
    .update(t.holder)
    .set({
      adviserFirmId: to,
      referentAdviserId: null,
      householdId: null,
      directOrdersShown: false,
      updatedAt: w.now,
    })
    .where(eq(t.holder.id, holderId))
  if (h.householdId) await leaveOldHousehold(tx, w, h.householdId, h.personId, holderId)
  // A client of a firm is in a household, of one by default (foundations 4.5); a direct one in
  // none.
  if (to) await householdOfOne(tx, w, to, holderId)
  // The day she joined it: the new firm reads her switch's lines from then on (#253).
  await record(tx, w, {
    subjectType: 'holder',
    subjectId: holderId,
    holderId,
    action: FIRM_CHANGED,
    before: { firmId: from },
    after: { firmId: to },
    staffOnly: true,
  })
  if (h.shown)
    await record(tx, w, {
      subjectType: 'holder',
      subjectId: holderId,
      holderId,
      action: 'holder.direct_orders_hidden',
      before: { directOrdersShown: true },
      after: { directOrdersShown: false, firmChanged: true },
    })
  return true
}

/**
 * The person's membership of the household she leaves ends today, unless another holder of hers
 * stays in it; a main contact who leaves hands over to the member who joined first.
 */
async function leaveOldHousehold(
  tx: Tx,
  w: Writer,
  householdId: string,
  personId: string | null,
  holderId: string,
) {
  const today = parisDay(w.now)
  let ended = false
  if (personId) {
    const [another] = await tx
      .select({ id: t.holder.id })
      .from(t.holder)
      .where(and(eq(t.holder.householdId, householdId), eq(t.holder.personId, personId)))
      .limit(1)
    if (!another) {
      const gone = await tx
        .update(t.householdMember)
        .set({ endedOn: today })
        .where(
          and(
            eq(t.householdMember.householdId, householdId),
            eq(t.householdMember.personId, personId),
            isNull(t.householdMember.endedOn),
          ),
        )
        .returning({ id: t.householdMember.id })
      ended = gone.length > 0
    }
  }
  const [hh] = await tx
    .select({ main: t.household.mainContactPersonId })
    .from(t.household)
    .where(eq(t.household.id, householdId))
    .for('update')
  if (ended && personId && hh?.main === personId) {
    const [next] = await tx
      .select({ personId: t.householdMember.personId })
      .from(t.householdMember)
      .where(and(eq(t.householdMember.householdId, householdId), isNull(t.householdMember.endedOn)))
      .orderBy(asc(t.householdMember.startedOn), asc(t.householdMember.createdAt))
      .limit(1)
    const newMain = next?.personId ?? null
    await tx
      .update(t.household)
      .set({ mainContactPersonId: newMain, updatedAt: w.now })
      .where(eq(t.household.id, householdId))
    await record(tx, w, {
      subjectType: 'household',
      subjectId: householdId,
      action: 'household.main_contact_changed',
      before: { personId },
      after: { personId: newMain },
    })
  }
  await record(tx, w, {
    subjectType: 'household',
    subjectId: householdId,
    action: 'household.member_left',
    after: { personId, to: null, holders: [holderId], reviews: [], firmChanged: true },
  })
}

/**
 * `POST /v1/backoffice/attributions/changes` (« Enregistrer le changement »): the client's
 * written instruction filed for the holder, staff's only, and the holding moved to another firm
 * or to none from its effective day, in one transaction with its timeline line (rule 7). The
 * rows the old firm held are closed on the day before; the new firm's carry the units and cost
 * they still carried that day. With `operationId`, a transfer of « À attribuer » is given to a
 * firm from that day. Refused: an effective day inside a quarter already issued
 * (`effectiveOn: issued_period`), before the holding's own start (`before_start`), the same firm
 * (`same_firm`), a firm whose agreement does not open the class that day (`not_open`), no
 * instruction or reason.
 */
export async function changeAttribution(
  db: Database,
  w: Writer,
  storage: Storage,
  input: ChangeInput,
): Promise<Outcome<ChangeResult>> {
  const refused = await mayAttribute(db, w.rights)
  if (refused) return refused
  const holderId = typeof input.holderId === 'string' ? input.holderId.toLowerCase() : ''
  const shareClassId =
    typeof input.shareClassId === 'string' ? input.shareClassId.toLowerCase() : ''
  if (!UUID.test(holderId)) return invalid({ holderId: 'required' })
  if (!UUID.test(shareClassId)) return invalid({ shareClassId: 'required' })
  // Ids lower-cased, as the database writes them: the transfer's id is what `resolvedTransfers`
  // compares, so another spelling of it would give the transfer twice.
  const operationId =
    typeof input.operationId === 'string' && input.operationId
      ? input.operationId.toLowerCase()
      : null
  if (operationId !== null && !UUID.test(operationId)) return invalid({ operationId: 'invalid' })
  const fromFirmId =
    typeof input.fromFirmId === 'string' && input.fromFirmId ? input.fromFirmId.toLowerCase() : null
  if (input.firmId !== null && typeof input.firmId !== 'string')
    return invalid({ firmId: 'required' })
  const firmId = typeof input.firmId === 'string' ? input.firmId.toLowerCase() : null
  if (firmId !== null && !UUID.test(firmId)) return invalid({ firmId: 'invalid' })
  if (operationId && firmId === null) return invalid({ firmId: 'required' })
  if (!isDay(input.effectiveOn)) return invalid({ effectiveOn: 'invalid' })
  const effectiveOn = input.effectiveOn
  const reason = typeof input.reason === 'string' ? input.reason.trim() : ''
  if (!reason) return invalid({ reason: 'required' })
  if (reason.length > ATTRIBUTION_REASON_MAX) return invalid({ reason: 'too_long' })
  const instructionOn =
    input.instructionOn === undefined || input.instructionOn === null || input.instructionOn === ''
      ? null
      : input.instructionOn
  if (instructionOn !== null && !isDay(instructionOn)) return invalid({ instructionOn: 'invalid' })
  if (instructionOn !== null && instructionOn > parisDay(w.now))
    return invalid({ instructionOn: 'future' })
  if (input.key === undefined || input.key === null || input.key === '')
    return invalid({ key: 'required' })
  const dropped = await droppedBytes(storage, input)
  if (!dropped.ok) return dropped
  const title =
    typeof input.title === 'string' && input.title.trim()
      ? input.title.trim().slice(0, TITLE_MAX)
      : INSTRUCTION_CATEGORY

  return atomically(db, async (tx) => {
    // The holder's row, locked: two changes of one client at once give one firm.
    const [holder] = await tx
      .select({ id: t.holder.id, adviserFirmId: t.holder.adviserFirmId })
      .from(t.holder)
      .where(eq(t.holder.id, holderId))
      .for('update')
    if (!holder) return notFound()
    const [taken] = await tx
      .select({ id: t.document.id })
      .from(t.document)
      .where(eq(t.document.id, dropped.value.id))
    if (taken) return invalid({ key: 'already_filed' })
    // Every row of the holder's class, locked: the computation of what each still carries.
    const rows = (await tx
      .select(attributionCols)
      .from(t.distributionAttribution)
      .where(
        and(
          eq(t.distributionAttribution.holderId, holderId),
          eq(t.distributionAttribution.shareClassId, shareClassId),
        ),
      )
      .for('update')) as Row[]
    // Read once the rows are locked, in the transaction: a quarter issued meanwhile is seen.
    const last = await lastIssuedEnd(tx)
    if (last && effectiveOn <= last) return invalid({ effectiveOn: 'issued_period' })
    if (firmId && !(await opens(tx, firmId, shareClassId, effectiveOn)))
      return invalid({ firmId: 'not_open' })
    const moves = await movementsOf(tx, [holderId])
    const before = dayBefore(effectiveOn)
    const write: (typeof t.distributionAttribution.$inferInsert)[] = []
    let closing: Row[] = []
    let fromFirm: string | null = null
    if (operationId) {
      const [op] = await tx
        .select()
        .from(t.operation)
        .where(
          and(
            eq(t.operation.id, operationId),
            eq(t.operation.holderId, holderId),
            eq(t.operation.shareClassId, shareClassId),
            eq(t.operation.type, 'transfer'),
          ),
        )
      if (!op) return notFound()
      if ((await resolvedTransfers(tx)).has(op.id) || carriesTransfer(rows, op))
        return wrongStatus('attributed')
      if (effectiveOn < op.valueDate) return invalid({ effectiveOn: 'before_start' })
      const pseudo: Entitlement = {
        holderId,
        shareClassId,
        adviserFirmId: `none:${op.id}`,
        unitsScaled: op.unitsScaled,
        amount: op.amount,
        startsOn: op.valueDate,
        endsOn: null,
      }
      const held =
        effectiveOn === op.valueDate
          ? { units: op.unitsScaled, cost: op.amount }
          : carried(rows, moves, holderId, shareClassId, before, [pseudo]).extra(pseudo)
      const units = Math.round(held.units)
      if (units <= 0) return wrongStatus('nothing_held')
      write.push({
        id: randomUUID(),
        holderId,
        shareClassId,
        adviserFirmId: firmId as string,
        subscriptionId: null,
        unitsScaled: units,
        amount: Math.max(0, Math.round(held.cost)),
        startsOn: effectiveOn,
        reason: 'transfer',
        evidenceDocumentId: dropped.value.id,
        authorUserId: w.rights.userId,
      })
    } else {
      const open = rows.filter((r) => !r.endsOn || r.endsOn >= effectiveOn)
      const firms = [...new Set(open.map((r) => r.adviserFirmId))]
      fromFirm = fromFirmId ?? (firms.length === 1 ? (firms[0] as string) : null)
      if (firms.length === 0) return wrongStatus('no_firm')
      if (!fromFirm || !firms.includes(fromFirm)) return invalid({ fromFirmId: 'required' })
      if (fromFirm === firmId) return invalid({ firmId: 'same_firm' })
      closing = open.filter((r) => r.adviserFirmId === fromFirm)
      if (closing.some((r) => r.startsOn >= effectiveOn))
        return invalid({ effectiveOn: 'before_start' })
      // Rows that end later than the day before: closed then; one already closed later is not
      // reopened, so a holding with a set end is changed before it.
      if (closing.some((r) => r.endsOn !== null)) return wrongStatus('already_ending')
      const held = carried(rows, moves, holderId, shareClassId, before)
      for (const r of closing) {
        const h = held.row(r.id)
        const units = Math.round(h.units)
        if (firmId && units > 0)
          write.push({
            id: randomUUID(),
            holderId,
            shareClassId,
            adviserFirmId: firmId,
            subscriptionId: null,
            unitsScaled: units,
            amount: Math.max(0, Math.round(h.cost)),
            startsOn: effectiveOn,
            reason: 'adviser_change',
            evidenceDocumentId: dropped.value.id,
            authorUserId: w.rights.userId,
          })
      }
      if (firmId && write.length === 0) return wrongStatus('nothing_held')
    }
    // The instruction, filed for the holder, staff's only: the evidence of the change.
    await tx.insert(t.document).values({
      id: dropped.value.id,
      class: 'personal',
      category: INSTRUCTION_CATEGORY,
      title,
      holderId,
      visibility: 'staff_only',
      storageKey: dropped.value.key,
      mimeType: dropped.value.mimeType,
      sizeBytes: dropped.value.bytes.length,
      sha256: createHash('sha256').update(dropped.value.bytes).digest('hex'),
      source: 'in_app',
      uploadedBy: w.rights.userId,
      publishedAt: null,
      createdAt: w.now,
    })
    for (const r of closing) {
      await tx
        .update(t.distributionAttribution)
        .set({ endsOn: before })
        .where(eq(t.distributionAttribution.id, r.id))
    }
    if (write.length > 0) await tx.insert(t.distributionAttribution).values(write)
    const written = write.map((x) => x.id as string)
    // The client follows her last holding (the owner, 05/12/2026): once the firm she leaves
    // carries none of her units, she is the new firm's client.
    // A transfer given to a firm too: a direct holder, or one whose firm carries none of her
    // units any more, is that firm's client, as a firm is never paid on a client it cannot read.
    const follows =
      holder.adviserFirmId !== firmId
        ? await clientFollows(tx, w, holderId, holder.adviserFirmId, firmId)
        : false
    await record(tx, w, {
      subjectType: 'holder',
      subjectId: holderId,
      holderId,
      action: operationId ? TRANSFER_ASSIGNED : ATTRIBUTION_CHANGED,
      before: fromFirm ? { firmId: fromFirm } : null,
      after: {
        holderId,
        shareClassId,
        operationId,
        fromFirmId: fromFirm,
        toFirmId: firmId,
        effectiveOn,
        documentId: dropped.value.id,
        instructionOn,
        rowIds: written,
        closedIds: closing.map((r) => r.id),
        clientFollows: follows,
      },
      reason,
      staffOnly: true,
    })
    return ok({
      holderId,
      shareClassId,
      firmId,
      effectiveOn,
      documentId: dropped.value.id,
      closed: closing.map((r) => r.id),
      written,
      clientFollows: follows,
    })
  })
}

/**
 * `POST /v1/backoffice/attributions/without-firm` `{ operationId | holderId, shareClassId,
 * fromFirmId, reason }` (« Sans cabinet » on a row of « À attribuer »): a transfer's units kept
 * with no firm, or a holding whose firm's agreement ended closed on the later of that end and
 * the last quarter issued. No retrocession is due on them; they leave « À attribuer » and BO-84's
 * anomalies.
 */
export async function keepWithoutFirm(
  db: Database,
  w: Writer,
  input: {
    operationId?: unknown
    holderId?: unknown
    shareClassId?: unknown
    fromFirmId?: unknown
    reason?: unknown
  },
): Promise<Outcome<{ holderId: string; shareClassId: string; endsOn: string | null }>> {
  const refused = await mayAttribute(db, w.rights)
  if (refused) return refused
  const reason = typeof input.reason === 'string' ? input.reason.trim() : ''
  if (!reason) return invalid({ reason: 'required' })
  if (reason.length > ATTRIBUTION_REASON_MAX) return invalid({ reason: 'too_long' })
  const operationId = typeof input.operationId === 'string' ? input.operationId : null
  if (operationId) {
    if (!UUID.test(operationId)) return invalid({ operationId: 'invalid' })
    return atomically(db, async (tx) => {
      const [op] = await tx
        .select()
        .from(t.operation)
        .where(
          and(
            eq(t.operation.id, operationId),
            eq(t.operation.type, 'transfer'),
            // A giver's line (units leaving) is never settled: it brought nothing in.
            gt(t.operation.unitsScaled, 0),
          ),
        )
      if (!op) return notFound()
      const carriers = (await tx
        .select(attributionCols)
        .from(t.distributionAttribution)
        .where(
          and(
            eq(t.distributionAttribution.holderId, op.holderId),
            eq(t.distributionAttribution.shareClassId, op.shareClassId),
          ),
        )) as Row[]
      if ((await resolvedTransfers(tx)).has(op.id) || carriesTransfer(carriers, op))
        return wrongStatus('attributed')
      await record(tx, w, {
        subjectType: 'holder',
        subjectId: op.holderId,
        holderId: op.holderId,
        action: TRANSFER_WITHOUT_FIRM,
        after: {
          operationId: op.id,
          holderId: op.holderId,
          shareClassId: op.shareClassId,
          effectiveOn: op.valueDate,
        },
        reason,
        staffOnly: true,
      })
      return ok({ holderId: op.holderId, shareClassId: op.shareClassId, endsOn: null })
    })
  }
  const holderId = typeof input.holderId === 'string' ? input.holderId.toLowerCase() : ''
  const shareClassId =
    typeof input.shareClassId === 'string' ? input.shareClassId.toLowerCase() : ''
  const fromFirmId = typeof input.fromFirmId === 'string' ? input.fromFirmId.toLowerCase() : ''
  if (!UUID.test(holderId)) return invalid({ holderId: 'required' })
  if (!UUID.test(shareClassId)) return invalid({ shareClassId: 'required' })
  if (!UUID.test(fromFirmId)) return invalid({ fromFirmId: 'required' })
  const today = parisDay(w.now)
  // Only a holding whose firm no longer has an agreement in force: any other leaves its firm by
  // a change, on the client's instruction.
  if ((await firmsInForce(db, today)).has(fromFirmId)) return wrongStatus('agreement_in_force')
  return atomically(db, async (tx) => {
    const open = (await tx
      .select(attributionCols)
      .from(t.distributionAttribution)
      .where(
        and(
          eq(t.distributionAttribution.holderId, holderId),
          eq(t.distributionAttribution.shareClassId, shareClassId),
          eq(t.distributionAttribution.adviserFirmId, fromFirmId),
          isNull(t.distributionAttribution.endsOn),
        ),
      )
      .for('update')) as Row[]
    if (open.length === 0) return notFound()
    // Read once the rows are locked: a quarter issued meanwhile is seen.
    // The last end that has come: a suspended agreement's end still ahead closes nothing early.
    const [terms] = await tx
      .select({ endsOn: sql<string | null>`max(${t.distributionTerms.endsOn})::text` })
      .from(t.distributionTerms)
      .where(
        and(
          eq(t.distributionTerms.adviserFirmId, fromFirmId),
          lte(t.distributionTerms.endsOn, today),
        ),
      )
    const last = await lastIssuedEnd(tx)
    const ids: string[] = []
    let endsOn = ''
    for (const r of open) {
      // The later of the agreement's end, the last quarter issued and the row's own first day.
      const closes = closingDay(terms?.endsOn ?? null, last, r.startsOn)
      await tx
        .update(t.distributionAttribution)
        .set({ endsOn: closes })
        .where(eq(t.distributionAttribution.id, r.id))
      ids.push(r.id)
      // The line's day: the last of them, whatever order the rows came in.
      if (closes > endsOn) endsOn = closes
    }
    await record(tx, w, {
      subjectType: 'holder',
      subjectId: holderId,
      holderId,
      action: ATTRIBUTION_CHANGED,
      before: { firmId: fromFirmId },
      after: {
        holderId,
        shareClassId,
        operationId: null,
        fromFirmId,
        toFirmId: null,
        effectiveOn: dayAfter(endsOn),
        documentId: null,
        instructionOn: null,
        rowIds: [],
        closedIds: ids,
      },
      reason,
      staffOnly: true,
    })
    return ok({ holderId, shareClassId, endsOn })
  })
}

/** An instruction where nothing was read: what a fake engine of the tests answers. */
export const NO_INSTRUCTION: InstructionRead = {
  holderName: null,
  fund: null,
  classCode: null,
  newFirm: null,
  formerFirm: null,
  effectiveOn: null,
  signedOn: null,
  reason: null,
}
