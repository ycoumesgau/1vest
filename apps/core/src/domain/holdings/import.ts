import { randomUUID } from 'node:crypto'
import { and, asc, desc, eq, inArray, isNull, sql } from 'drizzle-orm'
import type { Executor } from '../auth/signIn'
import type { Database } from '../db/client'
import * as t from '../db/schema'
import { CAPS, capReached, DOCUMENT_READ, dailyCap } from '../demo/caps'
import { limitOf } from '../demo/limit-value'
import type { Storage } from '../documents/storage'
import { atomically, invalid, notFound, type Outcome, ok, wrongStatus } from '../outcome'
import { parisDay } from '../payments/calendar'
import { type Scan, scanOf } from '../subscriptions/paper-reading'
import { record, type Writer, write } from '../write'
import {
  additions,
  BASES,
  type Basis,
  HOLDING_CORRECTED,
  HOLDING_DELETED,
  lastCorrections,
  manages,
  UUID,
  validDay,
} from './holdings'

/**
 * BO-63 « Importer un fichier » (D3 v151, `BO-63-import`, `BO-63-import-etats`; #437 step 2c,
 * #533): a fund's published report, read by the automatic reading into the lines of its
 * portfolio table, checked by a person, then kept in place of the lines of its date. Nothing is
 * kept without that person (« rien n'est gardé sans vous »); what the report does not print stays
 * empty (rule 9).
 *
 * No table of its own (#437: « do not create another »): the reading lives in the fund's
 * timeline, staff only, as BO-41's reading of a piece does. Its start is the readings' cap line
 * (`DOCUMENT_READ`, `{ readingId, documentId }`); its result `fund_holding.read`; its end
 * `fund_holding.imported` or `fund_holding.import_abandoned`, each naming the reading.
 */

/** What the reading gives of one line of the table, each value as printed, or null. */
export type ReadHolding = {
  name: string
  sector: string | null
  country: string | null
  weightBp: number | null
  /** The few words on the activity, in French as printed. */
  activity: string | null
  page: number | null
  pageLast: number | null
  /** A value read without certainty (« Lecture incertaine, à vérifier »), or null. */
  doubt: 'weight_chart' | 'name' | 'weight' | 'sector' | 'country' | 'activity' | null
}

/**
 * What the reading gives of a report: its date, the basis of its weights with the page and the
 * words that say it (D3 v158), and its lines.
 */
export type ReportRead = {
  asOf: string | null
  basis: Basis | null
  basisPage: number | null
  basisText: string | null
  lines: ReadHolding[]
}

export type HoldingsEngine = { report(scan: Scan): Promise<ReportRead> }

export const IMPORT_READ = 'fund_holding.read'
export const IMPORT_KEPT = 'fund_holding.imported'
export const IMPORT_ABANDONED = 'fund_holding.import_abandoned'

/** A reading not answered for this long is no longer running: it reads as nothing read. */
export const IMPORT_RUNNING_MS = 3 * 60_000

/** The documents « Choisir le document » offers: a fund's reports (« Les rapports publiés »). */
export const REPORT_KINDS = ['annual_report', 'periodic_report'] as const

type Started = { readingId: string; documentId: string; at: Date }
type Result = {
  readingId: string
  documentId: string
  asOf: string | null
  basis: Basis | null
  basisPage?: number | null
  basisText?: string | null
  lines: ReadHolding[]
  outcome: 'read' | 'empty' | 'unavailable'
}

/**
 * The basis a reading gives, with where it is read; null when it gives none, or none with its
 * page and words (a reading logged before they were asked for): the person then chooses it.
 */
function readBasis(r: Result) {
  return r.basis && r.basisPage && r.basisText
    ? { basis: r.basis, page: r.basisPage, text: r.basisText }
    : null
}

/** The fund's latest reading, with its result and whether it ended. */
async function latestReading(db: Executor, fundId: string) {
  const rows = await db
    .select({
      action: t.timelineEvent.action,
      after: t.timelineEvent.after,
      at: t.timelineEvent.occurredAt,
    })
    .from(t.timelineEvent)
    .where(
      and(
        eq(t.timelineEvent.subjectType, 'fund'),
        eq(t.timelineEvent.subjectId, fundId),
        inArray(t.timelineEvent.action, [
          DOCUMENT_READ,
          IMPORT_READ,
          IMPORT_KEPT,
          IMPORT_ABANDONED,
        ]),
      ),
    )
    .orderBy(desc(t.timelineEvent.seq))
    .limit(50)
  const start = rows.find((r) => r.action === DOCUMENT_READ)
  if (!start) return null
  const started = { ...(start.after as Omit<Started, 'at'>), at: start.at }
  const of = (action: string) =>
    rows.find(
      (r) =>
        r.action === action &&
        (r.after as { readingId?: string } | null)?.readingId === started.readingId,
    )
  const result = of(IMPORT_READ)
  return {
    started,
    result: result ? (result.after as Result) : null,
    ended: Boolean(of(IMPORT_KEPT) ?? of(IMPORT_ABANDONED)),
  }
}

/** The reports of a fund, each with its period and whether it is a PDF. */
async function reports(db: Executor, fundId: string) {
  return db
    .select({
      id: t.document.id,
      title: t.document.title,
      category: t.document.category,
      periodEnd: t.document.periodEnd,
      mimeType: t.document.mimeType,
    })
    .from(t.document)
    .where(
      and(
        eq(t.document.fundId, fundId),
        eq(t.document.class, 'generic'),
        inArray(t.document.category, [...REPORT_KINDS]),
        isNull(t.document.deletedAt),
      ),
    )
}

async function latestDate(db: Executor, fundId: string): Promise<string | null> {
  const [latest] = await db
    .select({ asOf: sql<string | null>`max(${t.fundHolding.asOf})` })
    .from(t.fundHolding)
    .where(eq(t.fundHolding.fundId, fundId))
  return latest?.asOf ?? null
}

/**
 * « Lire le document »: a report of this fund, not older than its lines (« Plus ancien que les
 * lignes actuelles … : ne s'importe pas »), under the day's cap of readings. One reading at a
 * time for a fund. Answers the reading's id; the reading runs after the answer (`runImport`).
 */
export async function startImport(
  db: Database,
  w: Writer,
  fundId: string,
  input: Record<string, unknown>,
): Promise<Outcome<{ id: string; documentId: string }>> {
  if (!UUID.test(fundId) || !(await manages(db, w.rights))) return notFound()
  const documentId = input.documentId
  if (Object.keys(input).some((k) => k !== 'documentId'))
    return invalid(
      Object.fromEntries(
        Object.keys(input)
          .filter((k) => k !== 'documentId')
          .map((k) => [k, 'unknown']),
      ),
    )
  if (documentId === undefined || documentId === null) return invalid({ documentId: 'required' })
  if (typeof documentId !== 'string' || !UUID.test(documentId))
    return invalid({ documentId: 'invalid' })
  return atomically(db, async (tx) => {
    // One reading at a time for a fund: its row is the lock.
    const [fund] = await tx
      .select({ id: t.fund.id })
      .from(t.fund)
      .where(eq(t.fund.id, fundId))
      .for('update')
    if (!fund) return notFound()
    const doc = (await reports(tx, fundId)).find((d) => d.id === documentId)
    if (!doc) return invalid({ documentId: 'not_of_fund' })
    if (doc.mimeType !== 'application/pdf') return invalid({ documentId: 'not_pdf' })
    const latest = await latestDate(tx, fundId)
    if (latest && doc.periodEnd && doc.periodEnd < latest)
      return invalid({ documentId: 'before_report' })
    const running = await latestReading(tx, fundId)
    if (
      running &&
      !running.ended &&
      !running.result &&
      w.now.getTime() - running.started.at.getTime() < IMPORT_RUNNING_MS
    )
      return wrongStatus('reading')
    if (await capReached(tx as unknown as Database, w.rights.userId, 'readings', w.now))
      return dailyCap('readings')
    const readingId = randomUUID()
    await record(tx, w, {
      subjectType: 'fund',
      subjectId: fundId,
      action: DOCUMENT_READ,
      after: { readingId, documentId },
      staffOnly: true,
    })
    return ok({ id: readingId, documentId })
  })
}

/**
 * The reading itself, after the answer: the report read into lines, and the result logged, staff
 * only. An engine that fails, or a report with no table, gives no line (« Aucune participation
 * lue dans ce document »).
 */
export async function runImport(
  db: Database,
  w: Writer,
  storage: Storage,
  engine: HoldingsEngine | null,
  fundId: string,
  reading: { id: string; documentId: string },
): Promise<void> {
  let read: ReportRead | null = null
  try {
    if (engine) read = await engine.report(await scanOf(db, storage, reading.documentId))
  } catch (e) {
    // The result `unavailable` says it on BO-63; the server's log says why.
    console.error('report reading failed', e instanceof Error ? e.name : 'unknown')
  }
  const result: Result = {
    readingId: reading.id,
    documentId: reading.documentId,
    asOf: read?.asOf ?? null,
    basis: read?.basis ?? null,
    basisPage: read?.basisPage ?? null,
    basisText: read?.basisText ?? null,
    lines: read?.lines ?? [],
    outcome: !read ? 'unavailable' : read.lines.length > 0 ? 'read' : 'empty',
  }
  await write(db, (tx) =>
    record(tx, w, {
      subjectType: 'fund',
      subjectId: fundId,
      action: IMPORT_READ,
      after: result,
      staffOnly: true,
    }),
  )
}

/** What keeping a reading replaces at its date (« Ces lignes remplacent les 8 lignes au … »). */
type Replaced = {
  count: number
  /** When the replaced lines were imported, the latest; null when all were added by hand. */
  importedAt: string | null
  corrected: number
  /** The imported lines corrected by hand, by name, in the table's order (D3 v157, 1). */
  correctedNames: string[]
  added: number
  /**
   * The lines corrected or added by hand, by name, in the table's order: the banner names three of
   * them, then « et N autres », once more than three were (D3 v159, 7).
   */
  retouchedNames: string[]
  /** The report the replaced lines were imported from, when they all were from one. */
  documentId: string | null
}

export type ServedImport =
  | { id: string; documentId: string; state: 'reading'; startedAt: string }
  | {
      id: string
      documentId: string
      state: 'empty'
      startedAt: string
    }
  | {
      id: string
      documentId: string
      state: 'read'
      startedAt: string
      asOf: string | null
      /** The basis read, with its page and words (« Lu page 3 du document », D3 v158), or null. */
      basis: { basis: Basis; page: number; text: string } | null
      lines: ReadHolding[]
      replaces: Replaced
    }

/** The date a reading's lines take: the table's, or else the report's period. */
async function dateOf(db: Executor, result: Result): Promise<string | null> {
  // A reading logged before its date was checked is held to a real day here too.
  if (result.asOf) return validDay(result.asOf) ? result.asOf : null
  const [doc] = await db
    .select({ periodEnd: t.document.periodEnd })
    .from(t.document)
    .where(eq(t.document.id, result.documentId))
  return doc?.periodEnd ?? null
}

async function replaced(db: Executor, fundId: string, asOf: string | null): Promise<Replaced> {
  if (!asOf)
    return {
      count: 0,
      importedAt: null,
      corrected: 0,
      correctedNames: [],
      added: 0,
      retouchedNames: [],
      documentId: null,
    }
  const rows = await db
    .select({
      id: t.fundHolding.id,
      name: t.fundHolding.name,
      createdAt: t.fundHolding.createdAt,
      documentId: t.fundHolding.sourceDocumentId,
    })
    .from(t.fundHolding)
    .where(and(eq(t.fundHolding.fundId, fundId), eq(t.fundHolding.asOf, asOf)))
    .orderBy(sql`${t.fundHolding.position} ASC NULLS LAST`, asc(t.fundHolding.name))
  const ids = rows.map((r) => r.id)
  const added = await additions(db, ids)
  const corrected = await lastCorrections(db, ids)
  const imported = rows.filter((r) => !added.has(r.id))
  const sources = new Set(imported.map((r) => r.documentId))
  const latest = imported.reduce<Date | null>(
    (m, r) => (m && m > new Date(r.createdAt) ? m : new Date(r.createdAt)),
    null,
  )
  return {
    count: rows.length,
    importedAt: latest ? latest.toISOString() : null,
    corrected: imported.filter((r) => corrected.has(r.id)).length,
    correctedNames: imported.filter((r) => corrected.has(r.id)).map((r) => r.name),
    added: added.size,
    retouchedNames: rows.filter((r) => added.has(r.id) || corrected.has(r.id)).map((r) => r.name),
    documentId: sources.size === 1 ? ([...sources][0] ?? null) : null,
  }
}

/**
 * The fund's import waiting for a person, for BO-63's reads: the reading running, its lines
 * read, or nothing read; null when none waits (none started, or the last one kept or
 * abandoned).
 */
export async function importOf(
  db: Executor,
  fundId: string,
  now = new Date(),
): Promise<ServedImport | null> {
  const last = await latestReading(db, fundId)
  if (!last || last.ended) return null
  const base = {
    id: last.started.readingId,
    documentId: last.started.documentId,
    startedAt: last.started.at.toISOString(),
  }
  if (!last.result) {
    return now.getTime() - last.started.at.getTime() < IMPORT_RUNNING_MS
      ? { ...base, state: 'reading' }
      : { ...base, state: 'empty' }
  }
  if (last.result.outcome !== 'read') return { ...base, state: 'empty' }
  const asOf = await dateOf(db, last.result)
  return {
    ...base,
    state: 'read',
    asOf,
    basis: readBasis(last.result),
    lines: last.result.lines,
    replaces: await replaced(db, fundId, asOf),
  }
}

/**
 * When each report's lines were last imported (« Déjà importé le 25/11/2026 »): kept from a
 * reading, or held by the fund from the report (the seed's, BO-94's reset), as « Ces lignes
 * remplacent … Importées le … depuis le même document » reads them.
 */
export async function keptReports(db: Executor, fundId: string): Promise<Map<string, string>> {
  const rows = await db
    .select({ after: t.timelineEvent.after, at: t.timelineEvent.occurredAt })
    .from(t.timelineEvent)
    .where(
      and(
        eq(t.timelineEvent.subjectType, 'fund'),
        eq(t.timelineEvent.subjectId, fundId),
        eq(t.timelineEvent.action, IMPORT_KEPT),
      ),
    )
    .orderBy(desc(t.timelineEvent.seq))
  const kept = new Map<string, string>()
  const later = (id: string, at: Date) => {
    const was = kept.get(id)
    if (!was || new Date(was) < at) kept.set(id, at.toISOString())
  }
  for (const r of rows) {
    const id = (r.after as { documentId?: string } | null)?.documentId
    if (id) later(id, new Date(r.at))
  }
  const held = await db
    .select({
      id: t.fundHolding.id,
      documentId: t.fundHolding.sourceDocumentId,
      createdAt: t.fundHolding.createdAt,
    })
    .from(t.fundHolding)
    .where(eq(t.fundHolding.fundId, fundId))
  const added = await additions(
    db,
    held.map((h) => h.id),
  )
  for (const h of held)
    if (h.documentId && !added.has(h.id)) later(h.documentId, new Date(h.createdAt))
  return kept
}

/**
 * The day's readings of this account (D3 v157, 4: « Votre compte a fait les 30 lectures
 * automatiques permises par jour »): the cap, as the CMS sets it or its default, and whether it
 * is reached, as « Lire le document » would find it.
 */
export async function readingsOf(db: Executor, userId: string, now = new Date()) {
  const cap = await limitOf(db, CAPS.readings)
  return { cap, reached: await capReached(db as Database, userId, 'readings', now) }
}

/**
 * The basis each date's report gave, for a date whose weights were all cleared (D3 v157,
 * `BO-63-base-etats` 2: « Le rapport importé dit « L'actif net » : choisi d'avance »). A date
 * imported through « Garder » since step 2f takes what its latest reading read (`basisRead`),
 * none when that reading read none. Another date (the seed's, or one kept before step 2f, whose
 * keep logged no basis): the latest basis cleared from the weight of a line imported at it, never
 * one a person gave: a line added by hand, or whose basis a correction set, says nothing of it.
 */
export async function basesRead(db: Executor, fundId: string): Promise<Map<string, Basis>> {
  const read = new Map<string, Basis>()
  const decided = new Set<string>()
  const kept = await db
    .select({ after: t.timelineEvent.after })
    .from(t.timelineEvent)
    .where(
      and(
        eq(t.timelineEvent.subjectType, 'fund'),
        eq(t.timelineEvent.subjectId, fundId),
        eq(t.timelineEvent.action, IMPORT_KEPT),
      ),
    )
    .orderBy(desc(t.timelineEvent.seq))
  for (const k of kept) {
    const after = (k.after ?? {}) as { asOf?: string; basis?: string | null; basisRead?: string }
    // A keep logged before step 2f holds no basis: its date is read from its cleared weights.
    const logged = Object.hasOwn(after, 'basisRead') || Object.hasOwn(after, 'basis')
    if (!after.asOf || !logged || decided.has(after.asOf)) continue
    decided.add(after.asOf)
    const basis = Object.hasOwn(after, 'basisRead') ? after.basisRead : after.basis
    if (BASES.includes(basis as Basis)) read.set(after.asOf, basis as Basis)
  }
  const held = await db
    .select({ id: t.fundHolding.id, asOf: t.fundHolding.asOf })
    .from(t.fundHolding)
    .where(eq(t.fundHolding.fundId, fundId))
  const added = await additions(
    db,
    held.map((h) => h.id),
  )
  const imported = held.filter((h) => !added.has(h.id) && !decided.has(h.asOf))
  if (imported.length === 0) return read
  const dates = new Map(imported.map((h) => [h.id, h.asOf]))
  const changes = await db
    .select({
      id: t.timelineEvent.subjectId,
      before: t.timelineEvent.before,
      after: t.timelineEvent.after,
    })
    .from(t.timelineEvent)
    .where(
      and(
        eq(t.timelineEvent.subjectType, 'fund_holding'),
        eq(t.timelineEvent.action, HOLDING_CORRECTED),
        inArray(t.timelineEvent.subjectId, [...dates.keys()]),
        sql`(${t.timelineEvent.before} ->> 'weightBasis' IS NOT NULL OR ${t.timelineEvent.after} ->> 'weightBasis' IS NOT NULL)`,
      ),
    )
    .orderBy(desc(t.timelineEvent.seq))
  const given = new Set(
    changes
      .filter((c) => (c.after as { weightBasis?: string } | null)?.weightBasis)
      .map((c) => c.id),
  )
  for (const c of changes) {
    const asOf = dates.get(c.id)
    const basis = (c.before as { weightBasis?: string } | null)?.weightBasis
    if (!asOf || given.has(c.id) || read.has(asOf)) continue
    if (BASES.includes(basis as Basis)) read.set(asOf, basis as Basis)
  }
  return read
}

/**
 * The reading a person keeps or abandons must be the fund's latest: an older reading of the
 * fund is `superseded` (409, #533), an unknown one null (404).
 */
async function waiting(tx: Executor, fundId: string, readingId: string) {
  const last = await latestReading(tx, fundId)
  if (last && last.started.readingId === readingId) return last
  const [older] = await tx
    .select({ id: t.timelineEvent.id })
    .from(t.timelineEvent)
    .where(
      and(
        eq(t.timelineEvent.subjectType, 'fund'),
        eq(t.timelineEvent.subjectId, fundId),
        eq(t.timelineEvent.action, DOCUMENT_READ),
        sql`${t.timelineEvent.after} ->> 'readingId' = ${readingId}`,
      ),
    )
    .limit(1)
  return older ? ('superseded' as const) : null
}

/**
 * « Garder les N lignes »: the lines read replace every line of their date, in the report's
 * order, from the report and its pages, in one transaction; each line replaced is logged with
 * what it held, and the import once. Answers the lines' ids, for their translation.
 *
 * The person checks the basis as the lines (D3 v158, #533): the `basis` they send is kept, else
 * the one read; weights with neither are not kept (rule 9).
 */
export async function keepImport(
  db: Database,
  w: Writer,
  fundId: string,
  readingId: string,
  input: Record<string, unknown> = {},
  options: { today?: string } = {},
): Promise<Outcome<{ kept: number; asOf: string; ids: string[] }>> {
  if (!UUID.test(fundId) || !UUID.test(readingId) || !(await manages(db, w.rights)))
    return notFound()
  const { basis: named, ...rest } = input
  const fields: Record<string, string> = Object.fromEntries(
    Object.keys(rest).map((k) => [k, 'unknown']),
  )
  if (named !== undefined && named !== null && !BASES.includes(named as Basis))
    fields.basis = 'invalid'
  if (Object.keys(fields).length > 0) return invalid(fields)
  const chosen = (named ?? null) as Basis | null
  return atomically(db, async (tx) => {
    const [fund] = await tx
      .select({ id: t.fund.id })
      .from(t.fund)
      .where(eq(t.fund.id, fundId))
      .for('update')
    if (!fund) return notFound()
    const last = await waiting(tx, fundId, readingId)
    if (!last) return notFound()
    if (last === 'superseded') return wrongStatus('superseded')
    if (last.ended) return wrongStatus('ended')
    const read = last.result
    if (read?.outcome !== 'read') return wrongStatus('unread')
    const asOf = await dateOf(tx, read)
    if (!asOf) return invalid({ asOf: 'unknown' })
    const latest = await latestDate(tx, fundId)
    if (latest && asOf < latest) return invalid({ asOf: 'before_report' })
    if (asOf > (options.today ?? parisDay(w.now))) return invalid({ asOf: 'future' })
    const weighted = read.lines.some((l) => l.weightBp !== null)
    // The basis the person checked, or else the one read, never another date's (D3 v158): weights
    // that say nothing of their basis are not kept. Without a weight, no basis is kept.
    const basisRead = readBasis(read)?.basis ?? null
    const basis = weighted ? (chosen ?? basisRead) : null
    if (weighted && !basis) return invalid({ basis: 'unknown' })
    const gone = await tx
      .delete(t.fundHolding)
      .where(and(eq(t.fundHolding.fundId, fundId), eq(t.fundHolding.asOf, asOf)))
      .returning()
    for (const row of gone) {
      const { id, createdAt: _, ...held } = row
      await record(tx, w, {
        subjectType: 'fund_holding',
        subjectId: id,
        action: HOLDING_DELETED,
        before: held,
        reason: 'import',
        staffOnly: true,
      })
    }
    const made = await tx
      .insert(t.fundHolding)
      .values(
        read.lines.map((l, i) => ({
          fundId,
          name: l.name,
          weightBp: l.weightBp,
          weightBasis: l.weightBp === null ? null : basis,
          sector: l.sector,
          country: l.country,
          activity: l.activity ? { fr: l.activity } : null,
          asOf,
          sourceDocumentId: read.documentId,
          sourcePage: l.page,
          sourcePageLast: l.pageLast,
          position: i + 1,
        })),
      )
      .returning({ id: t.fundHolding.id })
    await record(tx, w, {
      subjectType: 'fund',
      subjectId: fundId,
      action: IMPORT_KEPT,
      after: {
        readingId,
        documentId: read.documentId,
        asOf,
        kept: made.length,
        replaced: gone.map((g) => g.id),
        basis,
        basisRead,
        ...(basis && basis !== basisRead ? { basisBy: 'person' } : {}),
      },
      staffOnly: true,
    })
    return ok({ kept: made.length, asOf, ids: made.map((m) => m.id) })
  })
}

/** « Abandonner l'import »: the lines read are dropped; the lines of the fund do not change. */
export async function abandonImport(
  db: Database,
  w: Writer,
  fundId: string,
  readingId: string,
): Promise<Outcome<null>> {
  if (!UUID.test(fundId) || !UUID.test(readingId) || !(await manages(db, w.rights)))
    return notFound()
  return atomically(db, async (tx) => {
    const last = await waiting(tx, fundId, readingId)
    if (!last) return notFound()
    if (last === 'superseded') return wrongStatus('superseded')
    if (last.ended) return wrongStatus('ended')
    await record(tx, w, {
      subjectType: 'fund',
      subjectId: fundId,
      action: IMPORT_ABANDONED,
      after: { readingId, documentId: last.started.documentId },
      staffOnly: true,
    })
    return ok(null)
  })
}
