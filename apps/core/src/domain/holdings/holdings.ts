import { and, asc, desc, eq, inArray, isNull, sql } from 'drizzle-orm'
import { authorize, type Rights } from '../access/authorize'
import type { Executor } from '../auth/signIn'
import type { Database } from '../db/client'
import * as t from '../db/schema'
import { atomically, invalid, notFound, type Outcome, ok, wrongStatus } from '../outcome'
import { parisDay } from '../payments/calendar'
import { record, type Writer } from '../write'
import { basesRead, importOf, keptReports, readingsOf } from './import'
import { translationStates } from './translation'

/**
 * BO-63 « Participations du fonds » (#437, step 2): the look-through data of a fund, as its
 * latest report publishes it, read and corrected by hand by the middle office and the
 * administrator (`fund.manage`, as BO-61). Each correction writes one staff-only timeline line
 * with what the fields were and what they became, and its author (« Une correction est tracée
 * dans le journal d'audit avec son auteur »). Only published values: what a report does not
 * publish stays empty (AGENTS.md rule 9).
 */

export const HOLDING_CORRECTED = 'fund_holding.corrected'

export type Holding = typeof t.fundHolding.$inferSelect
/** A transaction of `atomically`. */
export type Tx = Parameters<Parameters<Database['transaction']>[0]>[0]

const DATE = /^\d{4}-\d{2}-\d{2}$/
export const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i
/** « Quelques mots, repris du document publié. 120 caractères au plus. » */
export const ACTIVITY_MAX = 120
/** The English is a translation of at most 120 characters of French: a little more room. */
const ACTIVITY_EN_MAX = 200

const text = (max: number) => (v: unknown) =>
  typeof v === 'string' && v.trim() !== '' && v.trim().length <= max
const nullable = (check: (v: unknown) => boolean) => (v: unknown) => v === null || check(v)
export const validDay = (d: string) => {
  const at = new Date(`${d}T00:00:00Z`)
  return !Number.isNaN(at.getTime()) && at.toISOString().slice(0, 10) === d
}

/** The fields « Corriger » sets, each with its check. The basis of a weight is the report's. */
const FIELDS: Record<string, (v: unknown) => boolean> = {
  name: text(120),
  weightBp: (v) =>
    v === null || (Number.isInteger(v) && (v as number) >= 0 && (v as number) <= 10_000),
  sector: nullable(text(80)),
  country: nullable(text(60)),
  activity: (v) => {
    if (v === null) return true
    if (typeof v !== 'object' || Array.isArray(v)) return false
    const a = v as Record<string, unknown>
    if (Object.keys(a).some((k) => k !== 'fr' && k !== 'en')) return false
    // The French, and the English when a person writes it: an English left empty is the
    // machine's to translate (#533). The lengths hold for a new text only (`fitsActivity`).
    return (
      text(Number.MAX_SAFE_INTEGER)(a.fr) &&
      (a.en === undefined || a.en === null || typeof a.en === 'string')
    )
  },
  asOf: (v) => typeof v === 'string' && DATE.test(v) && validDay(v),
  sourceDocumentId: (v) => v === null || (typeof v === 'string' && UUID.test(v)),
  sourcePage: (v) =>
    v === null || (Number.isInteger(v) && (v as number) >= 1 && (v as number) <= 2000),
  /** « 3 et 4 », « 3-4 » (D3 v152): the last page, after the first. */
  sourcePageLast: (v) =>
    v === null || (Number.isInteger(v) && (v as number) >= 2 && (v as number) <= 2000),
}

/** The bases a report gives a weight (`holding_weight_basis`), named on an addition (D3 v152). */
export const BASES = ['nav', 'portfolio_value', 'portfolio_cost'] as const
export type Basis = (typeof BASES)[number]

/** A last page only after a first one, as the table's check holds it. */
const pagesFit = (first: unknown, last: unknown) =>
  last === null || last === undefined || (typeof first === 'number' && (last as number) > first)

/**
 * The caps of « Activité » hold for what a person writes, not for a text published longer and
 * kept as it was (45 of the seed's French activities are longer than 120 characters).
 */
const fitsActivity = (a: Activity, was: unknown) => {
  const before = (was ?? null) as Activity | null
  return (
    (a.fr === before?.fr || a.fr.length <= ACTIVITY_MAX) &&
    (a.en === undefined || a.en === before?.en || a.en.length <= ACTIVITY_EN_MAX)
  )
}

/** A line's activity: the French, and the English once translated or written (#533). */
export type Activity = { fr: string; en?: string }

/**
 * Who wrote the English of a corrected activity (D3 v145, « refaite tant que vous ne la réécrivez
 * pas »; #533). An English that differs from the line's is a person's. The same English is the
 * person's if it was; if it was the machine's and the French changed, it no longer translates
 * the French and goes, for the machine to translate again. An English left empty is the
 * machine's.
 */
function whoseEnglish(
  a: Activity | null,
  was: Activity | null,
  wasByHand: boolean,
): { activity: Activity | null; byHand: boolean } {
  if (!a) return { activity: null, byHand: false }
  if (a.en === undefined) return { activity: { fr: a.fr }, byHand: false }
  if (a.en !== was?.en) return { activity: a, byHand: true }
  if (wasByHand) return { activity: a, byHand: true }
  return a.fr === was?.fr
    ? { activity: a, byHand: false }
    : { activity: { fr: a.fr }, byHand: false }
}

/** Whether a field's new value is the one the line holds (an activity's keys in any order). */
const same = (key: string, was: unknown, v: unknown) => {
  if (key === 'activity' && was && v) {
    const a = was as Activity
    const b = v as Activity
    return a.fr === b.fr && a.en === b.en
  }
  return JSON.stringify(was ?? null) === JSON.stringify(v ?? null)
}

const trimmed = (key: string, v: unknown): unknown => {
  if (typeof v === 'string') return v.trim()
  if (key === 'activity' && v && typeof v === 'object') {
    const a = v as { fr: string; en?: string | null }
    const en = a.en?.trim()
    return en ? { fr: a.fr.trim(), en } : { fr: a.fr.trim() }
  }
  return v
}

export async function manages(db: Executor, rights: Rights) {
  return (await authorize(db, rights, 'fund.manage', { kind: 'house' })).allowed
}

/**
 * The documents of a fund a source may name: its generic documents, not deleted, each with the
 * end of the period it reports on (BO-63's caption: « rapport périodique au 30/06/2026 »).
 */
export async function fundDocuments(db: Executor, fundId: string) {
  return db
    .select({
      id: t.document.id,
      title: t.document.title,
      category: t.document.category,
      periodEnd: t.document.periodEnd,
    })
    .from(t.document)
    .where(
      and(
        eq(t.document.fundId, fundId),
        eq(t.document.class, 'generic'),
        isNull(t.document.deletedAt),
      ),
    )
    .orderBy(asc(t.document.category), asc(t.document.title))
}

type Mark = { at: string; by: string | null }

/** The last correction of each line: when, and by whom (the timeline's author). */
export const lastCorrections = (db: Executor, ids: string[]) =>
  lastMarks(db, ids, HOLDING_CORRECTED)

/**
 * Each line added by hand (D3 v154): when, and by whom. A line with no such mark was imported
 * from its report (the seed's lines are), and is never deleted.
 */
export const additions = (db: Executor, ids: string[]) => lastMarks(db, ids, HOLDING_ADDED)

/**
 * Who wrote each English a person wrote (D3 v157, 5: « Écrit par Sarah B. le 01/12/2026 »): the
 * latest correction or addition that set it, for the lines whose English is a person's.
 */
async function englishWriters(db: Executor, ids: string[]) {
  if (ids.length === 0) return new Map<string, Mark>()
  const rows = await db
    .select({
      subjectId: t.timelineEvent.subjectId,
      at: t.timelineEvent.occurredAt,
      by: t.appUser.displayName,
    })
    .from(t.timelineEvent)
    .leftJoin(t.appUser, eq(t.appUser.id, t.timelineEvent.actorUserId))
    .where(
      and(
        eq(t.timelineEvent.subjectType, 'fund_holding'),
        inArray(t.timelineEvent.action, [HOLDING_CORRECTED, HOLDING_ADDED]),
        inArray(t.timelineEvent.subjectId, ids),
        // The line that made the English a person's, or a later one that rewrote it: the flag is
        // logged only when it changes, the English each time a person writes it.
        sql`(${t.timelineEvent.after} ->> 'activityEnByHand' = 'true' OR (${t.timelineEvent.after} -> 'activity' ->> 'en' IS NOT NULL AND ${t.timelineEvent.after} -> 'activity' ->> 'en' IS DISTINCT FROM ${t.timelineEvent.before} -> 'activity' ->> 'en'))`,
      ),
    )
    .orderBy(desc(t.timelineEvent.seq))
  const last = new Map<string, Mark>()
  for (const r of rows) {
    if (!last.has(r.subjectId))
      last.set(r.subjectId, { at: new Date(r.at).toISOString(), by: r.by })
  }
  return last
}

/** The latest timeline line of an action on each of these lines, with its author. */
async function lastMarks(db: Executor, ids: string[], action: string) {
  if (ids.length === 0) return new Map<string, Mark>()
  const rows = await db
    .select({
      subjectId: t.timelineEvent.subjectId,
      at: t.timelineEvent.occurredAt,
      by: t.appUser.displayName,
    })
    .from(t.timelineEvent)
    .leftJoin(t.appUser, eq(t.appUser.id, t.timelineEvent.actorUserId))
    .where(
      and(
        eq(t.timelineEvent.subjectType, 'fund_holding'),
        eq(t.timelineEvent.action, action),
        inArray(t.timelineEvent.subjectId, ids),
      ),
    )
    .orderBy(desc(t.timelineEvent.seq))
  const last = new Map<string, Mark>()
  for (const r of rows) {
    if (!last.has(r.subjectId))
      last.set(r.subjectId, { at: new Date(r.at).toISOString(), by: r.by })
  }
  return last
}

const shown = (
  h: Holding,
  corrected: Mark | null,
  added: Mark | null = null,
  translation: 'running' | 'failed' | null = null,
  englishBy: Mark | null = null,
) => ({
  id: h.id,
  name: h.name,
  weightBp: h.weightBp,
  weightBasis: h.weightBasis,
  amount: h.amount,
  sector: h.sector,
  country: h.country,
  activity: h.activity,
  /** A person wrote the English; else it is the machine's (« IA », D3 v145). */
  activityEnByHand: h.activityEnByHand,
  /** Who wrote that English, and when (« Écrit par … le … », D3 v157, 5); null for the machine's. */
  activityEnBy: h.activityEnByHand ? englishBy : null,
  /** The English the machine is translating, or failed to (D3 v151, 5); null otherwise. */
  translation,
  isCodeName: h.isCodeName,
  asOf: h.asOf,
  sourceDocumentId: h.sourceDocumentId,
  sourcePage: h.sourcePage,
  sourcePageLast: h.sourcePageLast,
  position: h.position,
  importedAt: new Date(h.createdAt).toISOString(),
  corrected,
  /** Added by hand (« Ajoutée à la main le … par … », D3 v154), null for an imported line. */
  added,
})

export type ShownHolding = ReturnType<typeof shown>

/**
 * BO-63's table: the lines of the fund's latest report, in its table's order, with the
 * documents a source may name and the countries the lines already use (« Pays » offers them).
 */
export async function fundHoldings(db: Executor, rights: Rights, fundId: string) {
  if (!UUID.test(fundId) || !(await manages(db, rights))) return notFound()
  const [fund] = await db
    .select({ id: t.fund.id, name: t.fund.name, shortName: t.fund.shortName })
    .from(t.fund)
    .where(eq(t.fund.id, fundId))
  if (!fund) return notFound()
  const [last] = await db
    .select({ asOf: t.fundHolding.asOf })
    .from(t.fundHolding)
    .where(eq(t.fundHolding.fundId, fundId))
    .orderBy(desc(t.fundHolding.asOf))
    .limit(1)
  const rows = last
    ? await db
        .select()
        .from(t.fundHolding)
        .where(and(eq(t.fundHolding.fundId, fundId), eq(t.fundHolding.asOf, last.asOf)))
        .orderBy(sql`${t.fundHolding.position} ASC NULLS LAST`, asc(t.fundHolding.name))
    : []
  const ids = rows.map((r) => r.id)
  const corrected = await lastCorrections(db, ids)
  const added = await additions(db, ids)
  const translations = await translationStates(db, rows)
  const english = await englishWriters(
    db,
    rows.filter((r) => r.activityEnByHand).map((r) => r.id),
  )
  const kept = await keptReports(db, fundId)
  const documents = (await fundDocuments(db, fundId)).map((d) => ({
    ...d,
    /** « Déjà importé le … » (D3 v151): when its lines were last kept, or null. */
    keptAt: kept.get(d.id) ?? null,
  }))
  const read = await basesRead(db, fundId)
  /** The basis each date's report gave (`basisRead`), for a date whose weights were cleared. */
  const reports = (await reportBases(db, fundId)).map((r) => ({
    ...r,
    basisRead: read.get(r.asOf) ?? null,
  }))
  const countries = await db
    .selectDistinct({ country: t.fundHolding.country })
    .from(t.fundHolding)
    .where(sql`${t.fundHolding.country} IS NOT NULL`)
    .orderBy(asc(t.fundHolding.country))
  return ok({
    fund,
    asOf: last?.asOf ?? null,
    items: rows.map((r) =>
      shown(
        r,
        corrected.get(r.id) ?? null,
        added.get(r.id) ?? null,
        translations.get(r.id) ?? null,
        english.get(r.id) ?? null,
      ),
    ),
    documents,
    /** The import waiting for a person (D3 v151), or null. */
    import: await importOf(db, fundId),
    /** The day's readings of this account (D3 v157, 4). */
    readings: await readingsOf(db, rights.userId),
    reports,
    countries: countries.map((c) => c.country as string),
  })
}

/**
 * Each date the fund's lines hold, newest first, with the basis most of its weights take: an
 * addition on one of them takes that basis, and asks it only on a new date (D3 v152).
 */
async function reportBases(db: Executor, fundId: string) {
  const rows = await db
    .select({
      asOf: t.fundHolding.asOf,
      basis: t.fundHolding.weightBasis,
      n: sql<number>`count(*)::int`,
    })
    .from(t.fundHolding)
    .where(eq(t.fundHolding.fundId, fundId))
    .groupBy(t.fundHolding.asOf, t.fundHolding.weightBasis)
    .orderBy(desc(t.fundHolding.asOf), desc(sql`count(*)`), asc(t.fundHolding.weightBasis))
  const by = new Map<string, Basis | null>()
  for (const r of rows) {
    const known = by.get(r.asOf)
    if (known === undefined || (known === null && r.basis)) by.set(r.asOf, r.basis)
  }
  return [...by].map(([asOf, basis]) => ({ asOf, basis }))
}

/**
 * The basis most of a date's weights take, a tie going to the first code in order (as
 * `reportBases` gives it); null when no line of that date has one.
 */
export async function dateBasis(db: Executor, fundId: string, asOf: string): Promise<Basis | null> {
  const [basis] = await db
    .select({ basis: t.fundHolding.weightBasis })
    .from(t.fundHolding)
    .where(
      and(
        eq(t.fundHolding.fundId, fundId),
        eq(t.fundHolding.asOf, asOf),
        sql`${t.fundHolding.weightBasis} IS NOT NULL`,
      ),
    )
    .groupBy(t.fundHolding.weightBasis)
    .orderBy(desc(sql`count(*)`), asc(t.fundHolding.weightBasis))
    .limit(1)
  return basis?.basis ?? null
}

/**
 * BO-63 « Corriger » then « Enregistrer »: the fields that change, checked as the table's
 * constraints would, then logged. A weight takes the basis of its report's other lines when the
 * line had none; a code-named line keeps no activity (only its code name is published).
 *
 * `basis` (D3 v154, « Le poids est une part de »): for every weighted line of the date in one
 * write, each logged, only on a date whose every line was added by hand (409 `imported` when an
 * imported date's weighted line would move: a report's basis is the document's). A basis that
 * moves no weighted line changes nothing; at a date with none, it is the first (D3 v155).
 */
export async function correctHolding(
  db: Database,
  w: Writer,
  id: string,
  input: Record<string, unknown>,
): Promise<Outcome<ShownHolding>> {
  if (!UUID.test(id) || !(await manages(db, w.rights))) return notFound()
  const fields: Record<string, string> = {}
  const values: Record<string, unknown> = {}
  const { basis: named, ...rest } = input
  for (const [key, v] of Object.entries(rest)) {
    const check = Object.hasOwn(FIELDS, key) ? FIELDS[key] : undefined
    if (!check) fields[key] = 'unknown'
    else if (!check(v)) fields[key] = 'invalid'
    else values[key] = trimmed(key, v)
  }
  if (named !== undefined && !BASES.includes(named as Basis)) fields.basis = 'invalid'
  if (Object.keys(input).length === 0) fields.body = 'empty'
  if (Object.keys(fields).length > 0) return invalid(fields)
  return atomically(db, async (tx) => {
    const [row] = await tx
      .select()
      .from(t.fundHolding)
      .where(eq(t.fundHolding.id, id))
      .for('update')
    if (!row) return notFound()
    if (named !== undefined && named !== row.weightBasis) {
      const rebased = await rebase(tx, w, row, named as Basis)
      if (rebased) return rebased
      if (row.weightBasis !== null) row.weightBasis = named as Basis
    }
    if (row.isCodeName && values.activity) return invalid({ activity: 'code_name' })
    const first = Object.hasOwn(values, 'sourcePage') ? values.sourcePage : row.sourcePage
    const lastPage = Object.hasOwn(values, 'sourcePageLast')
      ? values.sourcePageLast
      : row.sourcePageLast
    if (!pagesFit(first, lastPage)) return invalid({ sourcePageLast: 'invalid' })
    if (values.activity && !fitsActivity(values.activity as Activity, row.activity))
      return invalid({ activity: 'invalid' })
    if (Object.hasOwn(values, 'activity')) {
      const { activity, byHand } = whoseEnglish(
        values.activity as Activity | null,
        row.activity,
        row.activityEnByHand,
      )
      values.activity = activity
      values.activityEnByHand = byHand
    }
    const weight = Object.hasOwn(values, 'weightBp')
      ? (values.weightBp as number | null)
      : row.weightBp
    if (weight !== null && row.weightBasis === null) {
      // A date whose lines have no weight asks for its basis at its first weighted line.
      const basis = (await dateBasis(tx, row.fundId, row.asOf)) ?? (named as Basis | undefined)
      if (!basis) return invalid({ weightBp: 'basis_unknown' })
      values.weightBasis = basis
    }
    if (weight === null && Object.hasOwn(values, 'weightBp')) values.weightBasis = null
    // A line stays in a report of its fund: its date is one the fund's lines already hold, never
    // a new one, which would move it out of the report BO-63 and INV-22 show.
    if (typeof values.asOf === 'string' && values.asOf !== row.asOf) {
      const [held] = await tx
        .select({ n: sql<number>`1` })
        .from(t.fundHolding)
        .where(and(eq(t.fundHolding.fundId, row.fundId), eq(t.fundHolding.asOf, values.asOf)))
        .limit(1)
      if (!held) return invalid({ asOf: 'not_a_report' })
      // Nor a date whose weights are a share of something else: the line's weight would be read
      // on the other basis (an estimate on a cost, or none on a value).
      const target = await dateBasis(tx, row.fundId, values.asOf)
      const own = (values.weightBasis as Basis | null | undefined) ?? row.weightBasis
      if (target && own && weight !== null && own !== target)
        return invalid({ asOf: 'other_basis' })
      // Nor out of the latest report, which BO-63 and INV-22 show alone.
      const [latest] = await tx
        .select({ asOf: sql<string | null>`max(${t.fundHolding.asOf})` })
        .from(t.fundHolding)
        .where(eq(t.fundHolding.fundId, row.fundId))
      if (latest?.asOf && values.asOf < latest.asOf) return invalid({ asOf: 'before_report' })
    }
    // A published line keeps its source: a form that cannot show it (a document since deleted)
    // must not clear it on the way.
    if (values.sourceDocumentId === null && row.sourceDocumentId !== null)
      return invalid({ sourceDocumentId: 'required' })
    if (typeof values.sourceDocumentId === 'string') {
      const docs = await fundDocuments(tx, row.fundId)
      if (!docs.some((d) => d.id === values.sourceDocumentId))
        return invalid({ sourceDocumentId: 'not_of_fund' })
    }
    const before: Record<string, unknown> = {}
    const after: Record<string, unknown> = {}
    for (const [key, v] of Object.entries(values)) {
      const was = (row as Record<string, unknown>)[key]
      if (same(key, was, v)) continue
      before[key] = was ?? null
      after[key] = v
    }
    const added = (await additions(tx, [id])).get(id) ?? null
    const last = (await lastCorrections(tx, [id])).get(id) ?? null
    if (Object.keys(after).length === 0)
      return ok(shown(row, last, added, null, (await englishWriters(tx, [id])).get(id) ?? null))
    const [saved] = await tx
      .update(t.fundHolding)
      .set(after as Partial<Holding>)
      .where(eq(t.fundHolding.id, id))
      .returning()
    await record(tx, w, {
      subjectType: 'fund_holding',
      subjectId: id,
      action: HOLDING_CORRECTED,
      before,
      after,
      staffOnly: true,
    })
    return ok(
      shown(
        saved as Holding,
        (await lastCorrections(tx, [id])).get(id) ?? null,
        added,
        (await translationStates(tx, [saved as Holding], w.now)).get(id) ?? null,
        (await englishWriters(tx, [id])).get(id) ?? null,
      ),
    )
  })
}

/**
 * The basis of a date whose lines were all added by hand, changed on every weighted line of it
 * (D3 v154: « Changer la base change celle de toutes les lignes de cette date »). A date with a
 * line imported from its report keeps the document's basis: 409 `imported` when a weighted line
 * would move; a basis that moves none changes nothing.
 */
async function rebase(tx: Tx, w: Writer, row: Holding, basis: Basis) {
  const lines = await tx
    .select()
    .from(t.fundHolding)
    .where(and(eq(t.fundHolding.fundId, row.fundId), eq(t.fundHolding.asOf, row.asOf)))
    .for('update')
  const added = await additions(
    tx,
    lines.map((l) => l.id),
  )
  // A date with no weighted line has no basis to change: the basis sent is the first one, for
  // the weight given with it (D3 v155, #521), whoever added its lines.
  const moved = lines.filter((l) => l.weightBp !== null && l.weightBasis !== basis)
  if (moved.length === 0) return null
  if (lines.some((l) => !added.has(l.id))) return wrongStatus('imported')
  await tx
    .update(t.fundHolding)
    .set({ weightBasis: basis })
    .where(
      inArray(
        t.fundHolding.id,
        moved.map((l) => l.id),
      ),
    )
  for (const l of moved)
    await record(tx, w, {
      subjectType: 'fund_holding',
      subjectId: l.id,
      action: HOLDING_CORRECTED,
      before: { weightBasis: l.weightBasis },
      after: { weightBasis: basis },
      staffOnly: true,
    })
  return null
}

export const HOLDING_DELETED = 'fund_holding.deleted'

/**
 * BO-63 « Supprimer la ligne » (D3 v154): a line added by hand, never one imported from its
 * report (409 `imported`: it is corrected, or replaced by importing the report again). The
 * timeline keeps what the line held, staff only, in the same transaction. When it was the last
 * line of its date, the date goes with its basis, and BO-63 and INV-22 read the previous date
 * that has lines. Nothing is sent.
 */
export async function deleteHolding(
  db: Database,
  w: Writer,
  id: string,
): Promise<Outcome<{ id: string; fundId: string; asOf: string }>> {
  if (!UUID.test(id) || !(await manages(db, w.rights))) return notFound()
  return atomically(db, async (tx) => {
    const [row] = await tx
      .select()
      .from(t.fundHolding)
      .where(eq(t.fundHolding.id, id))
      .for('update')
    if (!row) return notFound()
    if (!(await additions(tx, [id])).has(id)) return wrongStatus('imported')
    await tx.delete(t.fundHolding).where(eq(t.fundHolding.id, id))
    const { id: _, createdAt: __, ...held } = row
    await record(tx, w, {
      subjectType: 'fund_holding',
      subjectId: id,
      action: HOLDING_DELETED,
      before: held,
      staffOnly: true,
    })
    return ok({ id, fundId: row.fundId, asOf: row.asOf })
  })
}

export const HOLDING_ADDED = 'fund_holding.added'

/**
 * BO-63 « Ajouter une participation » (D3 v151, `BO-63-ajouter`): a line entered by hand from a
 * published document. The company, the date and the source document are required; the weight
 * is not (D3 v155, #521), and a line without one has no basis. It goes after the report's lines
 * of its date, and is logged with what it holds.
 */
export async function addHolding(
  db: Database,
  w: Writer,
  fundId: string,
  input: Record<string, unknown>,
  options: { today?: string } = {},
): Promise<Outcome<ShownHolding>> {
  if (!UUID.test(fundId) || !(await manages(db, w.rights))) return notFound()
  const fields: Record<string, string> = {}
  const values: Record<string, unknown> = {}
  const { basis: named, ...rest } = input
  for (const [key, v] of Object.entries(rest)) {
    const check = Object.hasOwn(FIELDS, key) ? FIELDS[key] : undefined
    if (!check) fields[key] = 'unknown'
    else if (!check(v)) fields[key] = 'invalid'
    else values[key] = trimmed(key, v)
  }
  if (named !== undefined && named !== null && !BASES.includes(named as Basis))
    fields.basis = 'invalid'
  if (values.activity && !fitsActivity(values.activity as Activity, null))
    fields.activity = 'invalid'
  // An English given with the line is a person's; none, the machine's to translate (#533).
  if (values.activity) values.activityEnByHand = (values.activity as Activity).en !== undefined
  if (!fields.sourcePageLast && !pagesFit(values.sourcePage, values.sourcePageLast))
    fields.sourcePageLast = 'invalid'
  // The weight is optional (D3 v155, #521): a report can name a company without one.
  for (const key of ['name', 'asOf', 'sourceDocumentId']) {
    if (!fields[key] && (values[key] === undefined || values[key] === null))
      fields[key] = 'required'
  }
  if (Object.keys(fields).length > 0) return invalid(fields)
  return atomically(db, async (tx) => {
    const [fund] = await tx.select({ id: t.fund.id }).from(t.fund).where(eq(t.fund.id, fundId))
    if (!fund) return notFound()
    const docs = await fundDocuments(tx, fundId)
    if (!docs.some((d) => d.id === values.sourceDocumentId))
      return invalid({ sourceDocumentId: 'not_of_fund' })
    // Never before the latest report, which BO-63 and INV-22 show alone; never after today: a
    // first line at a new date makes that date the report every holder's INV-22 reads.
    const [latest] = await tx
      .select({ asOf: sql<string | null>`max(${t.fundHolding.asOf})` })
      .from(t.fundHolding)
      .where(eq(t.fundHolding.fundId, fundId))
    if (latest?.asOf && (values.asOf as string) < latest.asOf)
      return invalid({ asOf: 'before_report' })
    if ((values.asOf as string) > (options.today ?? parisDay(new Date())))
      return invalid({ asOf: 'future' })
    // A weighted line takes its date's basis, or else the one the panel names; a date whose
    // lines have no weight has none, and asks for it at its first weighted line. A line without
    // a weight has no basis, and a basis sent with it is ignored.
    const weighted = values.weightBp !== undefined && values.weightBp !== null
    const basis = weighted ? await dateBasis(tx, fundId, values.asOf as string) : null
    const weightBasis = weighted ? (basis ?? (named as Basis | null | undefined) ?? null) : null
    if (weighted && !weightBasis) return invalid({ weightBp: 'basis_unknown' })
    if (basis && named && named !== basis) return invalid({ basis: 'mismatch' })
    const [last] = await tx
      .select({ n: sql<number | null>`max(${t.fundHolding.position})` })
      .from(t.fundHolding)
      .where(and(eq(t.fundHolding.fundId, fundId), eq(t.fundHolding.asOf, values.asOf as string)))
    const [made] = await tx
      .insert(t.fundHolding)
      .values({
        ...(values as Partial<Holding>),
        fundId,
        name: values.name as string,
        asOf: values.asOf as string,
        weightBasis,
        position: (last?.n ?? 0) + 1,
      })
      .returning()
    if (!made) return notFound()
    await record(tx, w, {
      subjectType: 'fund_holding',
      subjectId: made.id,
      action: HOLDING_ADDED,
      after: { ...values, weightBasis },
      staffOnly: true,
    })
    return ok(
      shown(
        made,
        null,
        (await additions(tx, [made.id])).get(made.id) ?? null,
        (await translationStates(tx, [made], w.now)).get(made.id) ?? null,
        (await englishWriters(tx, [made.id])).get(made.id) ?? null,
      ),
    )
  })
}
