import type { Locale, MessageKey } from '@1vest/i18n'
import { t as text } from '@1vest/i18n'
import { and, asc, eq, gt, inArray, isNull, lte, or, type SQL } from 'drizzle-orm'
import { authorize, holderScope, type Rights, redactFile } from '../access/authorize'
import type { GrantRole } from '../access/policy'
import type { Database } from '../db/client'
import * as t from '../db/schema'
import { parisDay } from '../documents/received'
import { invalid, notFound, type Outcome, ok } from '../outcome'
import { listPositions } from '../reads/positions'
import { type Flow, ratio, yearlyReturnBp } from '../reads/returns'
import { type Cell, workbook, XLSX_TYPE } from '../register/xlsx'
import { SIMULATED_NAV_SOURCE } from '../seed/institutional'
import type { Status } from '../subscriptions/machine'
import { clientUsers, signingRule } from '../subscriptions/people'
import type { Tx } from '../write'
import { commitmentMissingOf } from './commitment'
import { type HistoryPoint, historyOf } from './history'
import { contactOf, namesOf, type OnevestContact } from './tunnel'

/**
 * A client group as its team reads it (investor PRD INV-70 « Vue du groupe », INV-24
 * « Engagements », INV-10's « Portefeuille du groupe »; D1 v236 `Groupe`, `Engagements`,
 * `AccueilInstit`): the entities the reader may see, each with its file, its commitments and
 * the people who reach it; the complete figures of foundations 4.4 by entity and fund, by
 * entity and for the group; the commitments still to sign; « Votre contact 1vest ».
 *
 * The figures follow foundations 4.4 « Up to today, from the last NAV »: each line takes the
 * flows up to today and its value rolled forward from its class's last NAV, as `listPositions`
 * takes them. « Appelé » is the capital calls of that line up to today (paid in too while the
 * class has no NAV, though no position holds them), so that called, paid in and the multiples
 * speak of the same day; « Non appelé »
 * is the commitment less it. Amounts are added level by level, ratios computed again from the
 * sums, and the net IRR on the dated flows of the level taken together (4.4, « Sums »).
 */

export type GroupFigures = {
  committed: number
  called: number
  uncalled: number
  paidIn: number
  distributed: number
  /**
   * Null while no fund of the level has communicated a value (D1 v257 `GroupeSansValeur`, #647:
   * « Non communiquée », never 0,00 €); otherwise the sum of those that have, `unvalued` naming
   * the others (« 1 412 000 €, sans 1vest Scale-up Fund IV »).
   */
  value: number | null
  /** The funds of the level that have not communicated a value yet: none once each has. */
  unvalued: { id: string; name: string }[]
  dpi: number | null
  /** Null too while a fund of the level has no value: they wait for all (D1 v257). */
  rvpi: number | null
  tvpi: number | null
  /**
   * Net IRR to date in basis points; null under twelve months from the level's first payment, or
   * while a fund of the level has no value.
   */
  yearlyReturnBp: number | null
}

export type GroupLine = GroupFigures & {
  holderId: string
  fund: { id: string; name: string; shortName: string | null }
  /** The date of the NAV the line is taken at; null while its class has none. */
  figuresAt: string | null
  /**
   * The NAV it is taken at is simulated (source `simulated`: a simulated institutional fund,
   * rule 9), which the screen and the spreadsheet mark.
   */
  simulated: boolean
  /**
   * The calls its « Appelé » holds and the distributions its « Distribué » holds (INV-21 for an
   * entity, D1 v257 `PositionInstit`: « 3 appels payés », « 1 distribution reçue »).
   */
  calls: number
  distributions: number
  /**
   * The day (Paris) its latest commitment was confirmed, signed and accepted; null for units held
   * without one. The head of a line with nothing called says it (D1 v260 `PositionInstitEtats`:
   * « Engagement confirmé le … »).
   */
  confirmedAt: string | null
}

/**
 * A commitment of the tunnel not yet confirmed (D1 v257 `GroupeEngagementEtats`, #644):
 * `to_complete` once the order is approved while its commitment still lacks a document opened or
 * a group of declarations (phase 3: nobody can sign yet, so no « 0 signature sur 2 »), with what
 * it lacks; `to_sign` once it is complete (« À signer : 1 signature sur 2 »); `to_accept` once
 * signed, until 1vest confirms it.
 */
export type PendingCommitment = {
  subscriptionId: string
  fund: { id: string; name: string }
  amount: number | null
  currency: string
  state: 'to_complete' | 'to_sign' | 'to_accept'
  /**
   * What the commitment lacks before its signatures, in the words of phase 3 (« 2 documents du
   * fonds à ouvrir et 1 groupe de déclarations à accepter », « la part et le montant de
   * l'engagement à confirmer », D1 v258 `GroupeEngagementCas`): set for `to_complete` only, null
   * otherwise. With no amount, `amount` is null too, and nothing is counted.
   */
  missing: {
    documents: number
    declarations: number
    shareClass: boolean
    amount: boolean
    /** 1vest's amount, not confirmed by the team yet (#721 point 26). */
    amountConfirmation: boolean
  } | null
  signatures: {
    needed: number
    done: number
    /** When the reader signed, if they did (« Vous avez signé le 15/12/2026 »). */
    yoursAt: Date | null
    /**
     * The reader is a signatory still to sign (« Votre signature et celle d'Aurélie Montclar sont
     * attendues », D1 v258).
     */
    youLeft: boolean
    /**
     * The other signatories still to sign, by name, the reader aside (« Il reste la signature
     * d'Aurélie Montclar »).
     */
    left: string[]
    /** The last signature's date (« 2 signatures sur 2, la dernière le 16/12/2026 »). */
    lastAt: Date | null
    /**
     * Who gave that signature (« signé par vous le 16/12/2026 », « signé par Aurélie Montclar le
     * … », D1 v258); null for none, or for a form signed on paper, which is nobody's in the app.
     */
    lastBy: { name: string; you: boolean } | null
  }
}

export type GroupEntity = {
  holderId: string
  name: string
  legalForm: string | null
  /**
   * The company number; `siren` when it has a SIREN's nine digits, printed « SIREN (fictif) »
   * (D1 `Groupe`): every entity is invented (rule 9). Another number (a foreign register's) is not.
   */
  registration: { number: string; siren: boolean } | null
  city: string | null
  /**
   * The current file's status, when 1vest approved it (once approved, as `redactFile` gives
   * it) and its next review, for a session the policy allows `file.status` (#643). Null
   * otherwise.
   */
  file: { status: string; approvedAt: Date | null; nextReviewAt: string | null } | null
  /** Commitments confirmed by 1vest (« Un engagement compte une fois signé et accepté »). */
  committed: number
  pending: PendingCommitment[]
  /** At the last NAV of each fund, in euros: « Aucune part émise » when nothing is held. */
  value: number
  unitsHeld: boolean
  /** The people with a right in force that reaches it: on the group, on it or on its orders. */
  people: number
}

export type GroupView = {
  group: { id: string; name: string }
  /**
   * The reader's grant on the group itself, if any: who sees every entity (« Vous voyez tout le
   * groupe parce que vous êtes administrateur de l'équipe »); null for a right on an entity.
   */
  reader: { groupRole: GrantRole | null }
  /** The first and last dates of the NAVs the figures are taken at; null with no NAV. */
  figuresAt: { from: string; to: string } | null
  /**
   * The day of the read: the sums of a line with no value are taken to it (« sommes au
   * 15/01/2027, valeurs au 30/09/2026 », D1 v257 `GroupeSansValeur`).
   */
  today: string
  entities: GroupEntity[]
  /** The lines the filters keep (entity, fund), and their totals by entity and for the group. */
  lines: GroupLine[]
  byEntity: (GroupFigures & { holderId: string })[]
  total: GroupFigures
  /** A line kept is taken at a simulated NAV. */
  simulated: boolean
  /**
   * « Valeur des parts et montants payés » (D1 v286, #721 point 23): the lines kept, at each
   * quarter end from the last one before their first flow, and at the latest NAV date of a line
   * with a value (else the day of the read). See `history.ts`.
   */
  history: HistoryPoint[]
  /** The investor audience only: the account owner of the group (INV-70). */
  contact: OnevestContact | null
}

export type GroupQuery = { holder?: string | null; fund?: string | null; today?: string }

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/

const SIREN = /^\d{9}$/

/**
 * A company number as the card prints it (« SIREN (fictif) 900 000 025 »): every entity of the
 * demonstration is invented (rule 9), so a SIREN's nine digits are always printed « (fictif) »,
 * whatever their key, since a number a CRM invents can pass it. Another number (a foreign
 * register's) is printed as it is.
 */
function registrationOf(number: string): NonNullable<GroupEntity['registration']> {
  return { number, siren: SIREN.test(number.replace(/\s/g, '')) }
}

/** The entry fee of an order, as the positions count it (foundations 4.4, issue #74). */
const feeOf = (sub: { amount: number | null; entryFeeBp: number | null } | undefined) =>
  sub?.amount && sub.entryFeeBp ? Math.round((sub.amount * sub.entryFeeBp) / 10_000) : 0

type Parts = {
  committed: number
  called: number
  /** A line's commitment less its calls; at the entity's and the group's level, their sum. */
  uncalled: number
  paidIn: number
  distributed: number
  value: number
  flows: Flow[]
  /** A line of the level has a value (one communicated, or 0 with nothing called). */
  valued: boolean
  /** A line of the level has a value communicated by its fund, dated by its NAV. */
  dated: boolean
  /** The funds of the level's lines with none (fund ids, repeated across entities). */
  unvalued: string[]
}

const none = (): Parts => ({
  committed: 0,
  called: 0,
  uncalled: 0,
  paidIn: 0,
  distributed: 0,
  value: 0,
  flows: [],
  valued: false,
  dated: false,
  unvalued: [],
})

const add = (a: Parts, b: Parts): Parts => ({
  committed: a.committed + b.committed,
  called: a.called + b.called,
  uncalled: a.uncalled + b.uncalled,
  paidIn: a.paidIn + b.paidIn,
  distributed: a.distributed + b.distributed,
  value: a.value + b.value,
  flows: [...a.flows, ...b.flows],
  valued: a.valued || b.valued,
  dated: a.dated || b.dated,
  unvalued: [...a.unvalued, ...b.unvalued],
})

/**
 * The figures of a level (4.4). A value not communicated is no value (D1 v257
 * `GroupeSansValeur`): with none, `value` is null; with some, the sum of those communicated and
 * the funds left out; RVPI, TVPI and the net IRR wait for every fund's. DPI does not depend on
 * one.
 */
const figuresOf = (
  p: Parts,
  today: string,
  fundOf: (id: string) => { id: string; name: string },
): GroupFigures => {
  const unvalued = [...new Set(p.unvalued)].map(fundOf)
  const all = p.valued && unvalued.length === 0
  return {
    committed: p.committed,
    called: p.called,
    uncalled: p.uncalled,
    paidIn: p.paidIn,
    distributed: p.distributed,
    // With a fund waiting, the others' value only once one of them has communicated one: a sum of
    // nothing called is no value to show « sans » the fund that waits (never 0,00 €, D1 v257).
    value: p.valued && (unvalued.length === 0 || p.dated) ? p.value : null,
    unvalued,
    dpi: ratio(p.distributed, p.paidIn),
    rvpi: all ? ratio(p.value, p.paidIn) : null,
    tvpi: all ? ratio(p.value + p.distributed, p.paidIn) : null,
    yearlyReturnBp: all ? yearlyReturnBp(p.flows, today) : null,
  }
}

/** The signatures of a subscription in phase 4, as its gate counts them (`gatePassed`). */
export async function signaturesOf(
  db: Database,
  sub: typeof t.subscription.$inferSelect,
  readerId: string,
  now: Date,
): Promise<PendingCommitment['signatures']> {
  // Who counts and how many, as the gate reads the entity's rule (`signingRule`).
  const { needed, counting: signatories } = await signingRule(db, sub, now)
  const rows = await db
    .select({ user: t.signature.signatoryUserId, at: t.signature.signedAt })
    .from(t.signature)
    .where(
      and(eq(t.signature.subscriptionId, sub.id), eq(t.signature.subject, 'subscription_form')),
    )
  // A signature on paper, entered by the back office, is the whole form's, as the gate counts it.
  // Once the order is signed, the gate has passed: every signature it counted stays counted,
  // whoever's right has ended since (« 2 signatures sur 2, la dernière le … »).
  const paper = rows.some((r) => r.user === null)
  const passed = paper || sub.status === 'signed' || sub.status === 'commitment_confirmed'
  const signed = new Set(rows.flatMap((r) => (r.user ? [r.user] : [])))
  const counts = (r: { user: string | null }) =>
    passed || (r.user !== null && signatories.includes(r.user))
  const done = passed ? needed : [...signed].filter((u) => signatories.includes(u)).length
  const yours = rows.find((r) => r.user === readerId)
  // The last signature the count holds: one whose signatory's right ended no longer counts.
  const last = rows.filter(counts).sort((a, b) => b.at.getTime() - a.at.getTime())[0]
  const [lastName] = last?.user ? await namesOf(db, [last.user]) : []
  return {
    needed,
    done: Math.min(done, needed),
    yoursAt: yours?.at ?? null,
    youLeft: !passed && signatories.includes(readerId) && !signed.has(readerId),
    lastAt: last?.at ?? null,
    lastBy:
      last?.user && lastName !== undefined ? { name: lastName, you: last.user === readerId } : null,
    left: passed
      ? []
      : await namesOf(
          db,
          signatories.filter((u) => !signed.has(u) && u !== readerId),
        ),
  }
}

/**
 * `GET /v1/{audience}/client-groups/{id}`: the group as the session reads it. The investor
 * audience reads the entities its grants reach (a grant on one subscription reaches none: such a
 * reader sees neither the figures nor the calendar, foundations 4.4), and 404 when it reaches
 * none. Only the investor audience reads it in step 2b: the back office's group (BO-32) comes
 * with step 4, a firm reads no client group.
 */
export async function getGroup(
  db: Database,
  rights: Rights,
  groupId: string,
  query: GroupQuery = {},
  now: Date = new Date(),
): Promise<Outcome<GroupView>> {
  if (rights.audience !== 'investor' || !UUID.test(groupId)) return notFound()
  const fields: Record<string, string> = {}
  if (query.holder && !UUID.test(query.holder)) fields.holder = 'invalid'
  if (query.fund && !UUID.test(query.fund)) fields.fund = 'invalid'
  if (Object.keys(fields).length > 0) return invalid(fields)
  const today = query.today ?? parisDay(now)
  const [group] = await db
    .select({ id: t.organisation.id, name: t.organisation.legalName })
    .from(t.organisation)
    .where(and(eq(t.organisation.id, groupId), eq(t.organisation.kind, 'client_group')))
  if (!group) return notFound()
  const holders = await db
    .select({
      id: t.holder.id,
      name: t.organisation.legalName,
      legalForm: t.organisation.legalForm,
      number: t.organisation.registrationNumber,
      address: t.organisation.address,
    })
    .from(t.holder)
    .innerJoin(t.organisation, eq(t.organisation.id, t.holder.organisationId))
    .where(and(eq(t.holder.clientGroupId, groupId), holderScope(rights)))
    .orderBy(asc(t.organisation.legalName))
  const groupGrants = rights.grants.filter(
    (g) => g.scope === 'client_group' && g.targetId === groupId,
  )
  if (holders.length === 0 && groupGrants.length === 0) return notFound()
  if (query.holder && !holders.some((h) => h.id === query.holder)) {
    return invalid({ holder: 'invalid' })
  }
  const ids = holders.map((h) => h.id)

  // The positions of each entity, read with the session's rights, at their last NAV.
  const reads = new Map<string, Extract<Awaited<ReturnType<typeof listPositions>>, { ok: true }>>()
  for (const id of ids) {
    const read = await listPositions(db, rights, id, { today })
    if (read.ok) reads.set(id, read)
  }
  const subIds = [...reads.values()].flatMap((r) =>
    r.value.positions.flatMap((p) =>
      p.operations.flatMap((o) =>
        o.type === 'subscription' && o.subscriptionId ? [o.subscriptionId] : [],
      ),
    ),
  )
  const fees = new Map(
    (subIds.length === 0
      ? []
      : await db
          .select({
            id: t.subscription.id,
            amount: t.subscription.amount,
            entryFeeBp: t.subscription.entryFeeBp,
          })
          .from(t.subscription)
          .where(inArray(t.subscription.id, subIds))
    ).map((s) => [s.id, s]),
  )
  // A call of a class with no NAV issues no units and opens no position (#596): its amount is
  // called and paid in all the same.
  const calls =
    ids.length === 0
      ? []
      : await db
          .select({
            holderId: t.operation.holderId,
            shareClassId: t.operation.shareClassId,
            fundId: t.shareClass.fundId,
            amount: t.operation.amount,
            valueDate: t.operation.valueDate,
          })
          .from(t.operation)
          .innerJoin(t.shareClass, eq(t.shareClass.id, t.operation.shareClassId))
          .where(
            and(
              inArray(t.operation.holderId, ids),
              eq(t.operation.type, 'capital_call'),
              // The figures are in euros, as the positions' totals.
              eq(t.shareClass.currency, 'EUR'),
            ),
          )
  const commitments =
    ids.length === 0
      ? []
      : await db
          .select({
            holderId: t.commitment.holderId,
            fundId: t.commitment.fundId,
            amount: t.commitment.committedAmount,
            createdAt: t.commitment.createdAt,
          })
          .from(t.commitment)
          .where(and(inArray(t.commitment.holderId, ids), eq(t.commitment.currency, 'EUR')))
  const funds = new Map<string, GroupLine['fund']>()
  const fundIds = [
    ...new Set([
      ...commitments.map((c) => c.fundId),
      ...calls.map((c) => c.fundId),
      ...[...reads.values()].flatMap((r) => r.value.positions.map((p) => p.fund.id)),
    ]),
  ]
  if (fundIds.length > 0) {
    for (const f of await db
      .select({ id: t.fund.id, name: t.fund.name, shortName: t.fund.shortName })
      .from(t.fund)
      .where(inArray(t.fund.id, fundIds))) {
      funds.set(f.id, f)
    }
  }

  // The source of each NAV the positions are taken at: a simulated one is marked (rule 9).
  const classIds = [...reads.values()].flatMap((r) => r.value.positions.map((p) => p.shareClass.id))
  const simulatedNavs = new Set(
    (classIds.length === 0
      ? []
      : await db
          .select({ shareClassId: t.nav.shareClassId, date: t.nav.date })
          .from(t.nav)
          .where(and(inArray(t.nav.shareClassId, classIds), eq(t.nav.source, SIMULATED_NAV_SOURCE)))
    ).map((n) => `${n.shareClassId}:${n.date}`),
  )

  // One line per entity and fund: its positions in euros, its calls, its commitments.
  const lines = new Map<
    string,
    {
      holderId: string
      fundId: string
      at: string | null
      simulated: boolean
      /** A class of the line has no NAV yet: the line has no value communicated (#647). */
      noValue: boolean
      calls: number
      distributions: number
      confirmedAt: string | null
      parts: Parts
    }
  >()
  const lineOf = (holderId: string, fundId: string) => {
    const key = `${holderId}:${fundId}`
    let line = lines.get(key)
    if (!line) {
      line = {
        holderId,
        fundId,
        at: null,
        simulated: false,
        noValue: false,
        calls: 0,
        distributions: 0,
        confirmedAt: null,
        parts: none(),
      }
      lines.set(key, line)
    }
    return line
  }
  const classDates = new Map<string, string | null>()
  for (const [holderId, read] of reads) {
    for (const p of read.value.positions) {
      if (p.currency !== 'EUR') continue
      classDates.set(`${holderId}:${p.shareClass.id}`, p.figuresAt)
      const line = lineOf(holderId, p.fund.id)
      if (p.figuresAt && (!line.at || p.figuresAt > line.at)) line.at = p.figuresAt
      if (!p.figuresAt) line.noValue = true
      if (p.figuresAt && simulatedNavs.has(`${p.shareClass.id}:${p.figuresAt}`)) {
        line.simulated = true
      }
      // Every flow up to today, as `listPositions` counts them (foundations 4.4).
      const counted = p.operations.filter((o) => o.valueDate <= today)
      // The positions' own flows (`listPositions`): money paid in goes out, a subscription with
      // its fee; a distribution and a redemption come back; the value closes on its own day.
      const flows: Flow[] = counted.flatMap((o) =>
        o.type === 'subscription'
          ? [
              {
                on: o.valueDate,
                amount: -(
                  o.amount + feeOf(o.subscriptionId ? fees.get(o.subscriptionId) : undefined)
                ),
              },
            ]
          : o.type === 'capital_call'
            ? [{ on: o.valueDate, amount: -o.amount }]
            : (o.type === 'distribution' || o.type === 'redemption') && !o.unpaid
              ? [{ on: o.valueDate, amount: o.amount }]
              : [],
      )
      if (p.valueOn && p.value > 0) flows.push({ on: p.valueOn, amount: p.value })
      // « Distribué » holds the redemptions too (4.4): its count holds them as it does.
      line.distributions += counted.filter(
        (o) => (o.type === 'distribution' || o.type === 'redemption') && !o.unpaid,
      ).length
      line.parts = add(line.parts, {
        committed: 0,
        called: 0,
        uncalled: 0,
        paidIn: p.paidIn,
        distributed: p.distributed + p.redeemed,
        value: p.value,
        flows,
        valued: false,
        dated: false,
        unvalued: [],
      })
    }
  }
  for (const c of calls) {
    const key = `${c.holderId}:${c.shareClassId}`
    if (c.valueDate > today) continue
    const line = lineOf(c.holderId, c.fundId)
    const parts = line.parts
    parts.called += c.amount
    line.calls += 1
    // A call of a class the entity holds no unit of (no NAV yet, #596) is in no position: it is
    // paid in all the same (4.4, « Paid in »), and money out among the level's flows. The line
    // has no value communicated (#647).
    if (!classDates.has(key)) {
      line.noValue = true
      parts.paidIn += c.amount
      parts.flows.push({ on: c.valueDate, amount: -c.amount })
    }
  }
  for (const c of commitments) {
    const line = lineOf(c.holderId, c.fundId)
    line.parts.committed += c.amount
    // A commitment row is written when it is confirmed (`confirm_commitment`).
    const day = parisDay(c.createdAt)
    if (!line.confirmedAt || day > line.confirmedAt) line.confirmedAt = day
  }

  const kept = [...lines.values()].filter(
    (l) =>
      (!query.holder || l.holderId === query.holder) && (!query.fund || l.fundId === query.fund),
  )
  const byHolder = new Map<string, Parts>()
  let total = none()
  for (const l of kept) {
    // « Non appelé » is a line's, then added level by level as the other amounts (ADR).
    l.parts.uncalled = Math.max(l.parts.committed - l.parts.called, 0)
    // A line has a value once each of its classes has a NAV; until then « Non communiquée »
    // (D1 v257 `GroupeSansValeur`), and it is left out of its levels' value. A commitment with
    // nothing called yet has nothing to value: it waits for none (0, not « Non communiquée »).
    l.parts.valued = !l.noValue && (l.at !== null || l.parts.called === 0)
    l.parts.dated = l.parts.valued && l.at !== null
    l.parts.unvalued = l.parts.valued ? [] : [l.fundId]
    // A line without a value adds none to its levels, not even its classes that have one.
    const counted = l.parts.valued ? l.parts : { ...l.parts, value: 0 }
    byHolder.set(l.holderId, add(byHolder.get(l.holderId) ?? none(), counted))
    total = add(total, counted)
  }
  const keptBy = new Map(kept.map((l) => [`${l.holderId}:${l.fundId}`, l]))
  const historyPositions = [...reads].flatMap(([holderId, read]) =>
    read.value.positions.flatMap((p) => {
      const line = keptBy.get(`${holderId}:${p.fund.id}`)
      if (!line || p.currency !== 'EUR') return []
      return [
        {
          valued: line.parts.valued,
          unitDecimals: p.shareClass.unitDecimals,
          navHistory: p.navHistory,
          operations: p.operations,
        },
      ]
    }),
  )
  const historyCalls = calls.filter(
    (c) =>
      keptBy.has(`${c.holderId}:${c.fundId}`) && !classDates.has(`${c.holderId}:${c.shareClassId}`),
  )
  const latest = kept
    .flatMap((l) => (l.parts.valued && l.at ? [l.at] : []))
    .sort()
    .at(-1)
  const history = historyOf(
    historyPositions,
    historyCalls,
    (id) => feeOf(id ? fees.get(id) : undefined),
    latest ?? today,
  )
  const order = new Map(ids.map((id, i) => [id, i]))
  const fundName = (id: string) => funds.get(id)?.name ?? ''
  const fundOf = (id: string) => ({ id, name: fundName(id) })
  const shownLines: GroupLine[] = kept
    .sort(
      (a, b) =>
        (order.get(a.holderId) ?? 0) - (order.get(b.holderId) ?? 0) ||
        fundName(a.fundId).localeCompare(fundName(b.fundId), 'fr'),
    )
    .map((l) => ({
      holderId: l.holderId,
      fund: funds.get(l.fundId) ?? { id: l.fundId, name: '', shortName: null },
      figuresAt: l.at,
      simulated: l.simulated,
      calls: l.calls,
      distributions: l.distributions,
      confirmedAt: l.confirmedAt,
      ...figuresOf(l.parts, today, fundOf),
    }))
  const dates = shownLines.flatMap((l) => (l.figuresAt ? [l.figuresAt] : [])).sort()

  // Each entity: its file, its commitments still to sign, the people who reach it.
  const files =
    ids.length === 0
      ? []
      : await db
          .select()
          .from(t.investorFile)
          .where(and(inArray(t.investorFile.holderId, ids), eq(t.investorFile.isCurrent, 'yes')))
  const open =
    ids.length === 0
      ? []
      : await db
          .select()
          .from(t.subscription)
          .where(
            and(
              inArray(t.subscription.holderId, ids),
              eq(t.subscription.channel, 'institutional'),
              inArray(t.subscription.status, ['compliance_approved', 'signed'] as Status[]),
            ),
          )
          .orderBy(asc(t.subscription.createdAt))
  const pendingBy = new Map<string, PendingCommitment[]>()
  for (const sub of open) {
    // An order approved whose commitment is still incomplete is « à compléter avant signature »
    // (D1 v257, #644): phase 3, before any signature opens; the same test as the signing gate.
    const holderId = sub.holderId as string
    const lacks = sub.status === 'signed' ? [] : await commitmentMissingOf(db, sub)
    const [fund] = await db
      .select({ id: t.fund.id, name: t.fund.name })
      .from(t.fund)
      .where(eq(t.fund.id, sub.fundId))
    const item: PendingCommitment = {
      subscriptionId: sub.id,
      fund: fund ?? { id: sub.fundId, name: '' },
      // Null while not yet set (« montant à confirmer »): nothing is written or counted.
      amount: sub.amount,
      currency: sub.currency,
      state: sub.status === 'signed' ? 'to_accept' : lacks.length > 0 ? 'to_complete' : 'to_sign',
      missing:
        lacks.length > 0
          ? {
              documents: lacks.filter((m) => m.startsWith('opened:')).length,
              declarations: lacks.filter((m) => m.startsWith('declaration:')).length,
              shareClass: lacks.includes('share_class'),
              amount: lacks.includes('amount'),
              amountConfirmation: lacks.includes('amount_confirmation'),
            }
          : null,
      signatures: await signaturesOf(db, sub, rights.userId, now),
    }
    pendingBy.set(holderId, [...(pendingBy.get(holderId) ?? []), item])
  }
  const people = await peopleOf(db, groupId, ids, now)
  // A file's status and dates, as D1 `Groupe` prints them on the card, to a session the policy
  // allows `file.status` (every role that reads the file, and the team administrator, #643);
  // nothing of the file itself is in this read. The approval date once approved (`redactFile`).
  const fileOf = new Map<string, GroupEntity['file']>()
  for (const f of files) {
    const read = await authorize(db, rights, 'file.status', { kind: 'investor_file', id: f.id })
    if (!read.allowed) continue
    const shown = redactFile(rights, f)
    fileOf.set(f.holderId, {
      status: f.status,
      approvedAt: shown.approvedAt ?? null,
      nextReviewAt: f.nextReviewAt,
    })
  }

  const entities: GroupEntity[] = holders.map((h) => {
    const read = reads.get(h.id)
    const held = read?.value.positions.filter((p) => p.unitsScaled > 0) ?? []
    return {
      holderId: h.id,
      name: h.name,
      legalForm: h.legalForm,
      registration: h.number ? registrationOf(h.number) : null,
      city: h.address?.city ?? null,
      file: fileOf.get(h.id) ?? null,
      committed: commitments.filter((c) => c.holderId === h.id).reduce((n, c) => n + c.amount, 0),
      pending: pendingBy.get(h.id) ?? [],
      value: read?.value.totals.value ?? 0,
      unitsHeld: held.length > 0,
      people: people.get(h.id) ?? 0,
    }
  })

  const groupRoles: GrantRole[] = ['team_admin', 'signatory', 'preparer', 'viewer']
  return ok({
    group,
    reader: {
      groupRole: groupRoles.find((r) => groupGrants.some((g) => g.role === r)) ?? null,
    },
    figuresAt: dates.length > 0 ? { from: dates[0] as string, to: dates.at(-1) as string } : null,
    today,
    entities,
    lines: shownLines,
    byEntity: ids
      .filter((id) => byHolder.has(id))
      .map((id) => ({ holderId: id, ...figuresOf(byHolder.get(id) as Parts, today, fundOf) })),
    total: figuresOf(total, today, fundOf),
    simulated: shownLines.some((l) => l.simulated),
    history,
    contact: await contactOf(db, groupId),
  })
}

/**
 * The people a right in force reaches each entity by: on the group, on the entity, or on one of
 * its subscriptions (D1 `Groupe`, « 4 personnes y ont accès »). A disabled user counts for none.
 */
async function peopleOf(
  db: Database,
  groupId: string,
  holderIds: string[],
  now: Date,
): Promise<Map<string, number>> {
  if (holderIds.length === 0) return new Map()
  const inForce: SQL[] = [
    isNull(t.accessGrant.revokedAt),
    lte(t.accessGrant.startsAt, now),
    or(isNull(t.accessGrant.endsAt), gt(t.accessGrant.endsAt, now)) as SQL,
    isNull(t.appUser.disabledAt),
  ]
  const onGroup = await db
    .selectDistinct({ userId: t.accessGrant.userId })
    .from(t.accessGrant)
    .innerJoin(t.appUser, eq(t.appUser.id, t.accessGrant.userId))
    .where(and(eq(t.accessGrant.clientGroupId, groupId), ...inForce))
  const onHolder = await db
    .selectDistinct({ userId: t.accessGrant.userId, holderId: t.accessGrant.holderId })
    .from(t.accessGrant)
    .innerJoin(t.appUser, eq(t.appUser.id, t.accessGrant.userId))
    .where(and(inArray(t.accessGrant.holderId, holderIds), ...inForce))
  const onOrder = await db
    .selectDistinct({ userId: t.accessGrant.userId, holderId: t.subscription.holderId })
    .from(t.accessGrant)
    .innerJoin(t.appUser, eq(t.appUser.id, t.accessGrant.userId))
    .innerJoin(t.subscription, eq(t.subscription.id, t.accessGrant.subscriptionId))
    .where(and(inArray(t.subscription.holderId, holderIds), ...inForce))
  const counts = new Map<string, number>()
  for (const id of holderIds) {
    const users = new Set([
      ...onGroup.map((r) => r.userId),
      ...onHolder.filter((r) => r.holderId === id).map((r) => r.userId),
      ...onOrder.filter((r) => r.holderId === id).map((r) => r.userId),
    ])
    counts.set(id, users.size)
  }
  return counts
}

const label = (key: string, locale: Locale) => text(key as MessageKey, locale)

/**
 * « Exporter les chiffres dans un fichier de tableur » (D1 `Groupe`, `Engagements`): the table
 * of the screen as a spreadsheet, its filters applied: each entity and fund, each entity's
 * total, the group's total, the date of the figures. Amounts in euros, ratios as numbers, the
 * net IRR in percent; empty where the screen says « Trop récent pour être calculé ».
 */
export async function exportGroup(
  db: Database,
  rights: Rights,
  groupId: string,
  query: GroupQuery,
  locale: Locale,
  now: Date = new Date(),
): Promise<Outcome<{ bytes: Buffer; type: string; filename: string }>> {
  const read = await getGroup(db, rights, groupId, query, now)
  if (!read.ok) return read
  const view = read.value
  const names = new Map(view.entities.map((e) => [e.holderId, e.name]))
  const euros = (minor: number) => minor / 100
  // Each line at the date of its own NAV; a total at the dates of its lines.
  const row = (entity: string, fund: string, f: GroupFigures, at: string | null): Cell[] => [
    entity,
    fund,
    euros(f.committed),
    euros(f.called),
    euros(f.uncalled),
    euros(f.distributed),
    // A value not communicated is no value: the cell stays empty (D1 v257 `GroupeSansValeur`).
    f.value === null ? null : euros(f.value),
    f.dpi,
    f.rvpi,
    f.tvpi,
    f.yearlyReturnBp === null ? null : f.yearlyReturnBp / 100,
    at,
  ]
  const header = [
    'entity',
    'fund',
    'committed',
    'called',
    'uncalled',
    'distributed',
    'value',
    'dpi',
    'rvpi',
    'tvpi',
    'irr',
    'at',
  ].map((c) => label(`group.figures.column.${c}`, locale))
  const totalLabel = label('group.figures.total', locale)
  const span = (dates: (string | null)[]) => {
    const known = dates.flatMap((d) => (d ? [d] : [])).sort()
    if (known.length === 0) return null
    const [first, last] = [known[0] as string, known.at(-1) as string]
    return first === last ? first : `${first} – ${last}`
  }
  const rows: Cell[][] = []
  for (const e of view.byEntity) {
    const name = names.get(e.holderId) ?? ''
    const own = view.lines.filter((x) => x.holderId === e.holderId)
    for (const l of own) rows.push(row(name, l.fund.name, l, l.figuresAt))
    rows.push(row(name, totalLabel, e, span(own.map((l) => l.figuresAt))))
  }
  rows.push(
    row(
      label('group.figures.group_total', locale),
      '',
      view.total,
      span(view.lines.map((l) => l.figuresAt)),
    ),
  )
  // Under the table, as D1 `Groupe` and `Engagements` print under theirs: the basis of the
  // figures, « à date », the past-performance line (brand guide R2, foundations 4.4) and, rule 9,
  // the mark of a simulated fund's NAVs.
  const day = (d: string) => d.split('-').reverse().join('/')
  const net = basisOf(view, locale, day)
  const simulated = simulatedFunds(view)
  const notes: Cell[][] = [
    [],
    [net],
    // « à date » leans on a value: not said before the first one (D1 v257).
    ...(view.total.value === null ? [] : [[label('group.figures.note.to_date', locale)]]),
    [label('ui.line.r2', locale)],
    // One sentence per simulated fund, as the screens print them (D1 v261).
    ...simulated.map((fund) => [
      label('group.figures.simulated', locale).replace('{{fund}}', fund),
    ]),
  ]
  return ok({
    bytes: workbook([
      { name: label('group.figures.sheet', locale), rows: [header, ...rows, ...notes] },
    ]),
    type: XLSX_TYPE,
    filename: `${label('group.figures.file', locale)}-${parisDay(now)}.xlsx`,
  })
}

/**
 * The funds the sheet shows at a simulated NAV, once each, in the sheet's order (by entity, then
 * its lines): one sentence each under the table, the form D1 v261 gives the screens (rule 9).
 */
export function simulatedFunds(view: Pick<GroupView, 'byEntity' | 'lines'>): string[] {
  const funds = new Set<string>()
  for (const e of view.byEntity) {
    for (const l of view.lines) if (l.holderId === e.holderId && l.simulated) funds.add(l.fund.name)
  }
  return [...funds]
}

/**
 * The basis of the figures under the table (D1 v236 `Groupe`, `Engagements`; v257
 * `GroupeSansValeur`), the screen's and the spreadsheet's: the date of the NAVs, or, before any
 * value, the day of the sums and what waits for the first value; with a fund of the level
 * without one, the date of the others' and what that fund's leaves out.
 */
export function basisOf(
  view: Pick<GroupView, 'figuresAt' | 'today' | 'total'>,
  locale: Locale,
  day: (d: string) => string,
): string {
  const dates = view.figuresAt
  const say = (key: string, values: Record<string, string>) =>
    Object.entries(values).reduce((s, [k, v]) => s.replaceAll(`{{${k}}}`, v), label(key, locale))
  const missing = view.total.unvalued
  if (view.total.value === null && missing.length > 0) {
    return say('group.figures.note.no_value', { date: day(view.today) })
  }
  if (missing.length > 0 && dates) {
    const values =
      dates.from === dates.to
        ? say('group.figures.note.values_one', { date: day(dates.from) })
        : say('group.figures.note.values_span', { from: day(dates.from), to: day(dates.to) })
    const funds = missing.map((f) => f.name).join(', ')
    return `${values} ${say(
      missing.length === 1 ? 'group.figures.note.missing.one' : 'group.figures.note.missing.many',
      { funds },
    )}`
  }
  return !dates
    ? label('group.figures.note.net_none', locale)
    : dates.from === dates.to
      ? say('group.figures.note.net_one', { date: day(dates.from) })
      : say('group.figures.note.net_span', { from: day(dates.from), to: day(dates.to) })
}
