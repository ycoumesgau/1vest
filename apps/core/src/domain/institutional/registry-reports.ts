import { and, asc, desc, eq, inArray, isNull } from 'drizzle-orm'
import { authorize } from '../access/authorize'
import type { Database } from '../db/client'
import * as t from '../db/schema'
import { atomically, forbidden, invalid, notFound, type Outcome, ok, wrongStatus } from '../outcome'
import { closeTasks, openTask, record, type Tx, type Writer } from '../write'
import { UUID } from './entity-identity-rules'
import { TEXT_MAX } from './limits'
import { reportCards } from './person-report-card'

/**
 * A report of an error of the register (INV-62 « Signaler une erreur », D1 v269), and what
 * compliance does with it in BO-42 « 3. Registres » (D3 v219 `BO-42-signalement-etats`, #1078):
 * « Corriger à la main » keeps the register's value and stores the value retained beside it, on a
 * piece; « Le registre fait foi » keeps the register and answers the team; « Demander une pièce »
 * opens a BO-24 request tied to the report, which stays open. The report and each gesture are
 * timeline rows (the report's id is its row's): the public register is never changed. One task
 * per file carries every report, and closes itself with the last one closed (core decision 1 of
 * D3 v219).
 */

/** The register's lines a report may name (`IdentiteEntiteEtats`, « Signaler une erreur »). */
export const REPORT_LINES = [
  'legal_name',
  'legal_form',
  'siren',
  'registered_on',
  'registered_office',
  'activity',
  'share_capital',
  'officers',
  'other',
] as const
export type ReportLine = (typeof REPORT_LINES)[number]
/**
 * What a report on a person's card names (INV-64, (suite) v31 10 c « Quelle information ? »,
 * #1095), and the card's fields a correction may set (D3 v221 state 3: the named field of the
 * identity, the piece's number or end of validity, the function's title).
 */
export const PERSON_INFOS = ['identity', 'document', 'function', 'other'] as const
export type PersonInfo = (typeof PERSON_INFOS)[number]
export const PERSON_FIELDS = [
  'last_name',
  'first_names',
  'birth_date',
  'birth_place',
  'birth_country',
  'nationality',
  'id_number',
  'id_expires_on',
  'entity_function',
] as const
export type PersonField = (typeof PERSON_FIELDS)[number]
/**
 * The fields each information covers: « Identité »'s five of « Quelle donnée ? » (D1 (suite) v47),
 * « Autre » every field (D3 v221 state 6).
 */
export const FIELDS_OF: Record<PersonInfo, readonly PersonField[]> = {
  identity: ['last_name', 'first_names', 'birth_date', 'birth_place', 'nationality'],
  document: ['id_number', 'id_expires_on'],
  function: ['entity_function'],
  other: PERSON_FIELDS,
}
/**
 * « Corriger à la main » on a person's card, as the timeline keeps it: the field and the piece,
 * never the values (as a piece's reading, `PERSON_IDENTITY_SAVED`). The value retained and what
 * the card read before are the file's own (`file_person.identity.retained`), erased with it.
 */
export type PersonCorrection = { field: PersonField; documentId: string }
/** A value 1vest retained on a card, beside what the card read before it. */
export type Retained = { value: string; before: string | null }
export const REGISTRY_REPORTED = 'entity_file.registry_error_reported'
export const REGISTRY_CORRECTED = 'entity_file.registry_line_corrected'
export const REGISTRY_RETAINED = 'entity_file.registry_retained'
export const REGISTRY_PIECE_REQUESTED = 'entity_file.registry_piece_requested'
/** Compliance's task for a file's reports: check the register's lines, ask a piece if needed. */
export const REGISTRY_TASK = 'check_registry_report'

/** The statuses in which compliance acts on a report, as on a point of the registers. */
const REVIEWED = ['in_review', 'info_requested'] as const
/** A company file with its representative, still to sign or confirm (`SUBMITTABLE`). */
const HELD = ['draft', 'update_due', 'restricted'] as const

/**
 * What a report on a link of the graph names (INV-63, D1 (suite) v50 11 c « Qu'est-ce qui est
 * inexact ? »; D3 v232 2): the person or entity, the nature, the percentage, or that the link does
 * not exist.
 */
export const LINK_INEXACT = ['who', 'nature', 'percent', 'missing'] as const
export type LinkInexact = (typeof LINK_INEXACT)[number]
/** A link as a correction of its report tells it, before and after. */
export type ToldLink = {
  from: string | null
  type: string | null
  percentBp: number | null
}
/**
 * What compliance did with a link reported (D3 v232 2 bis): corrected (the fields retained) or
 * removed, on the timeline row that closed the report.
 */
export type LinkOutcome = {
  linkId: string
  removed: boolean
  before: ToldLink
  after: ToldLink | null
  documentId: string | null
  /**
   * The link was declared by the team, not yet decided (D3 v238): the gesture decided the
   * declaration too, accepted as corrected (`after`) or refused, back with the team to correct.
   */
  declared?: boolean
  refused?: boolean
}

/** A value retained by hand: the capital in cents, any other line in words. */
export type Correction = { line: ReportLine; value: string | number; documentId: string }

export type RegistryReport = {
  /** The report's timeline row. */
  id: string
  /** The register's lines named; empty for a report on a person's card. */
  lines: ReportLine[]
  /**
   * A report on a person's card (#1095): the person, the information the team chose, and the
   * field when one is named; null for a report of the register.
   */
  person: { id: string; name: string | null; info: PersonInfo; field: PersonField | null } | null
  /**
   * A report on a link of the graph (INV-63, D3 v232 2): the link, what is inexact, and the page
   * of the piece joined; null for a report of the register or a person's card.
   */
  link: { id: string; inexact: LinkInexact[]; page: number | null } | null
  /** « Corrigé par 1vest le … », « Retiré par 1vest le … »: a link report's closing. */
  linkOutcome: LinkOutcome | null
  /** What is exact, according to the team, as typed. */
  text: string
  /** The piece joined, if any. */
  document: { id: string; title: string } | null
  by: { id: string | null; name: string | null; role: string | null }
  at: Date
  state: 'open' | 'corrected' | 'retained'
  /** The latest piece asked from the report (« Pièce demandée le … »), and its request's state. */
  request: {
    id: string
    status: string
    subject: string
    at: Date
    by: { id: string; name: string | null }
    /** The item it asks and whether a piece was given on it since (« 1 pièce à fournir » goes). */
    requirementKind: string | null
    /** The file's item it asks, where the piece is dropped (D1 (suite) v62 21 d). */
    itemId: string | null
    given: boolean
  } | null
  corrections: (Correction & { documentTitle: string | null })[]
  /**
   * « Corriger à la main » on a person's card: the field, on which piece, and the value retained
   * with what the card read before, while the card keeps it (null once a newer reading of the
   * person's piece replaced it, or the file's identity was erased).
   */
  personCorrection:
    | (PersonCorrection & {
        documentTitle: string | null
        value: string | null
        before: string | null
      })
    | null
  /** « Le registre fait foi »: the answer the team reads. */
  answer: string | null
  /**
   * « Laisser non renseigné » (D3 v225 4 and 5): the value kept on a card that held nothing of
   * the information; the team reads « Laissé non renseigné par 1vest le … ».
   */
  leftEmpty: boolean
  /** « Accepter tel quel » (D3 v238): a declared link kept, its declaration accepted. */
  accepted: boolean
  /**
   * A value of a firm's company file its representative reported and the adviser passed on
   * (« Transmettre à 1vest », #1247, D2 v212 5): the file's section; null otherwise.
   */
  section: string | null
  closed: { by: string | null; name: string | null; at: Date } | null
}

type Row = {
  id: string
  action: string
  after: Record<string, unknown> | null
  reason: string | null
  by: string | null
  at: Date
}

async function rowsOf(db: Database | Tx, fileId: string): Promise<Row[]> {
  return db
    .select({
      id: t.timelineEvent.id,
      action: t.timelineEvent.action,
      after: t.timelineEvent.after,
      reason: t.timelineEvent.reason,
      by: t.timelineEvent.actorUserId,
      at: t.timelineEvent.occurredAt,
    })
    .from(t.timelineEvent)
    .where(
      and(
        eq(t.timelineEvent.subjectType, 'investor_file'),
        eq(t.timelineEvent.subjectId, fileId),
        inArray(t.timelineEvent.action, [
          REGISTRY_REPORTED,
          REGISTRY_CORRECTED,
          REGISTRY_RETAINED,
          REGISTRY_PIECE_REQUESTED,
        ]),
      ),
    )
    .orderBy(asc(t.timelineEvent.seq))
}

const reportOf = (r: Row) => (r.after as { reportId?: unknown } | null)?.reportId

/**
 * The reports of a file still open: no correction and no register retained after them. With
 * `blocks: 'registers'`, block 3's only: a report on a link of the graph is block 1's (D3 v232 2).
 */
export async function openReports(
  db: Database | Tx,
  fileId: string,
  blocks: 'all' | 'registers' = 'all',
): Promise<string[]> {
  const rows = await rowsOf(db, fileId)
  const closed = new Set(
    rows
      .filter((r) => r.action === REGISTRY_CORRECTED || r.action === REGISTRY_RETAINED)
      .map(reportOf),
  )
  return rows
    .filter(
      (r) =>
        r.action === REGISTRY_REPORTED &&
        !closed.has(r.id) &&
        (blocks === 'all' || !(r.after as { link?: unknown } | null)?.link),
    )
    .map((r) => r.id)
}

/** The task of a file's reports, opened once: a second report joins the one open. */
export async function openReportTask(tx: Tx, w: Writer, fileId: string) {
  const [open] = await tx
    .select({ id: t.task.id })
    .from(t.task)
    .where(
      and(
        eq(t.task.investorFileId, fileId),
        eq(t.task.kind, REGISTRY_TASK),
        eq(t.task.status, 'open'),
      ),
    )
  if (!open)
    await openTask(tx, w, { kind: REGISTRY_TASK, role: 'compliance', investorFileId: fileId })
}

/**
 * Every report of a holder, file version after version, oldest first: the team keeps reading
 * what 1vest did with a line after a new version of the file (« Corrigé par 1vest le … »).
 */
export async function holderReports(db: Database | Tx, holderId: string) {
  const files = await db
    .select({ id: t.investorFile.id })
    .from(t.investorFile)
    .where(eq(t.investorFile.holderId, holderId))
    .orderBy(asc(t.investorFile.version))
  const all: RegistryReport[] = []
  for (const f of files) all.push(...(await registryReportsOf(db, f.id)))
  return all
}

/** A file's reports, oldest first, with what compliance did with each. */
export async function registryReportsOf(
  db: Database | Tx,
  fileId: string,
): Promise<RegistryReport[]> {
  const rows = await rowsOf(db, fileId)
  const reports = rows.filter((r) => r.action === REGISTRY_REPORTED)
  if (reports.length === 0) return []
  const userIds = [...new Set(rows.map((r) => r.by).filter((id): id is string => id !== null))]
  const users = userIds.length
    ? await db
        .select({ id: t.appUser.id, name: t.appUser.displayName })
        .from(t.appUser)
        .where(inArray(t.appUser.id, userIds))
    : []
  const nameOf = (id: string | null) => users.find((u) => u.id === id)?.name ?? null
  const [file] = await db
    .select({ holderId: t.investorFile.holderId })
    .from(t.investorFile)
    .where(eq(t.investorFile.id, fileId))
  // The team's role of each reporter on the entity (« préparateur de l'équipe »), latest grant.
  const reporters = [...new Set(reports.map((r) => r.by).filter((id): id is string => !!id))]
  const grants =
    file && reporters.length
      ? await db
          .select({ userId: t.accessGrant.userId, role: t.accessGrant.role })
          .from(t.accessGrant)
          .where(
            and(
              inArray(t.accessGrant.userId, reporters),
              eq(t.accessGrant.holderId, file.holderId),
            ),
          )
          .orderBy(desc(t.accessGrant.startsAt))
      : []
  const docIds = new Set<string>()
  for (const r of rows) {
    const after = r.after as {
      documentId?: unknown
      corrections?: unknown
      person?: { documentId?: unknown }
    } | null
    if (typeof after?.documentId === 'string') docIds.add(after.documentId)
    if (typeof after?.person?.documentId === 'string') docIds.add(after.person.documentId)
    if (Array.isArray(after?.corrections))
      for (const c of after.corrections as { documentId?: unknown }[])
        if (typeof c.documentId === 'string') docIds.add(c.documentId)
  }
  const docs = docIds.size
    ? await db
        .select({ id: t.document.id, title: t.document.title })
        .from(t.document)
        .where(and(inArray(t.document.id, [...docIds]), isNull(t.document.deletedAt)))
    : []
  const titleOf = (id: string) => docs.find((d) => d.id === id)?.title ?? null
  const requestIds = rows
    .filter((r) => r.action === REGISTRY_PIECE_REQUESTED)
    .map((r) => (r.after as { requestId?: unknown } | null)?.requestId)
    .filter((id): id is string => typeof id === 'string')
  const requests = requestIds.length
    ? await db
        .select({
          id: t.request.id,
          status: t.request.status,
          subject: t.request.subject,
          at: t.request.createdAt,
          byId: t.request.createdBy,
          byName: t.appUser.displayName,
          kind: t.requirement.kind,
          itemId: t.request.requirementId,
          itemStatus: t.requirement.status,
        })
        .from(t.request)
        .leftJoin(t.appUser, eq(t.appUser.id, t.request.createdBy))
        .leftJoin(t.requirement, eq(t.requirement.id, t.request.requirementId))
        .where(inArray(t.request.id, requestIds))
    : []
  const personIds = [
    ...new Set(
      reports
        .map((r) => (r.after as { person?: { id?: unknown } } | null)?.person?.id)
        .filter((id): id is string => typeof id === 'string'),
    ),
  ]
  const persons = personIds.length
    ? await db
        .select({ id: t.person.id, first: t.person.firstNames, last: t.person.lastName })
        .from(t.person)
        .where(inArray(t.person.id, personIds))
    : []
  // The pieces given for each person on this file: a request on a person is answered by hers
  // alone (the people's item is shared, and goes `received` on any person's piece).
  const given = personIds.length
    ? await db
        .select({ personId: t.document.personId, at: t.document.createdAt })
        .from(t.document)
        .where(
          and(
            eq(t.document.investorFileId, fileId),
            inArray(t.document.personId, personIds),
            isNull(t.document.deletedAt),
          ),
        )
    : []
  // The values 1vest retained on this file's cards.
  const cards = personIds.length
    ? await db
        .select({ personId: t.filePerson.personId, identity: t.filePerson.identity })
        .from(t.filePerson)
        .where(
          and(eq(t.filePerson.investorFileId, fileId), inArray(t.filePerson.personId, personIds)),
        )
    : []
  const retainedOf = (personId: string, field: PersonField): Retained | null =>
    cards.find((c) => c.personId === personId)?.identity?.retained?.[field] ?? null
  return reports.map((report) => {
    const after = (report.after ?? {}) as {
      lines?: unknown
      documentId?: unknown
      person?: { id?: unknown; info?: unknown; field?: unknown }
      link?: { id?: unknown; inexact?: unknown; page?: unknown }
      section?: unknown
    }
    const reportedLink =
      after.link && typeof after.link.id === 'string' && Array.isArray(after.link.inexact)
        ? {
            id: after.link.id,
            inexact: (after.link.inexact as unknown[]).filter((x): x is LinkInexact =>
              (LINK_INEXACT as readonly unknown[]).includes(x),
            ),
            page:
              typeof after.link.page === 'number' && Number.isInteger(after.link.page)
                ? after.link.page
                : null,
          }
        : null
    const who = after.person
    const named = persons.find((p) => p.id === who?.id)
    const person =
      who && typeof who.id === 'string' && (PERSON_INFOS as readonly unknown[]).includes(who.info)
        ? {
            id: who.id,
            name: named ? `${named.first} ${named.last}` : null,
            info: who.info as PersonInfo,
            field: (PERSON_FIELDS as readonly unknown[]).includes(who.field)
              ? (who.field as PersonField)
              : null,
          }
        : null
    const lines = (Array.isArray(after.lines) ? after.lines : []).filter((l): l is ReportLine =>
      (REPORT_LINES as readonly unknown[]).includes(l),
    )
    const mine = rows.filter((r) => reportOf(r) === report.id)
    const closing = mine.find(
      (r) => r.action === REGISTRY_CORRECTED || r.action === REGISTRY_RETAINED,
    )
    const asked = mine.filter((r) => r.action === REGISTRY_PIECE_REQUESTED).at(-1)
    const askedId = (asked?.after as { requestId?: unknown } | null)?.requestId
    const asking = requests.find((q) => q.id === askedId)
    const request = asking
      ? {
          id: asking.id,
          status: asking.status,
          subject: asking.subject,
          at: asking.at,
          by: { id: asking.byId, name: asking.byName },
          requirementKind: asking.kind,
          itemId: asking.itemId,
          given: person
            ? given.some((g) => g.personId === person.id && g.at > asking.at)
            : !!asking.itemStatus && !['requested', 'expired'].includes(asking.itemStatus),
        }
      : null
    const corrections =
      closing?.action === REGISTRY_CORRECTED
        ? ((closing.after as { corrections?: Correction[] } | null)?.corrections ?? []).map(
            (c) => ({ ...c, documentTitle: titleOf(c.documentId) }),
          )
        : []
    const documentId = typeof after.documentId === 'string' ? after.documentId : null
    const title = documentId ? titleOf(documentId) : null
    const fixed =
      closing?.action === REGISTRY_CORRECTED
        ? (closing.after as { person?: PersonCorrection } | null)?.person
        : undefined
    const linkClosing =
      closing?.action === REGISTRY_CORRECTED
        ? (closing.after as { link?: LinkOutcome } | null)?.link
        : undefined
    return {
      id: report.id,
      lines,
      person,
      link: reportedLink,
      linkOutcome: reportedLink && linkClosing ? linkClosing : null,
      text: report.reason ?? '',
      document: documentId && title ? { id: documentId, title } : null,
      by: {
        id: report.by,
        name: nameOf(report.by),
        role: grants.find((g) => g.userId === report.by)?.role ?? null,
      },
      at: report.at,
      state: !closing ? 'open' : closing.action === REGISTRY_CORRECTED ? 'corrected' : 'retained',
      request,
      corrections,
      personCorrection:
        fixed && person
          ? (() => {
              const kept = retainedOf(person.id, fixed.field)
              return {
                field: fixed.field,
                documentId: fixed.documentId,
                documentTitle: titleOf(fixed.documentId),
                value: kept?.value ?? null,
                before: kept?.before ?? null,
              }
            })()
          : null,
      answer: closing?.action === REGISTRY_RETAINED ? closing.reason : null,
      leftEmpty:
        closing?.action === REGISTRY_RETAINED &&
        (closing.after as { empty?: unknown } | null)?.empty === true,
      accepted:
        closing?.action === REGISTRY_RETAINED &&
        (closing.after as { accepted?: unknown } | null)?.accepted === true,
      section: typeof after.section === 'string' ? after.section : null,
      closed: closing ? { by: closing.by, name: nameOf(closing.by), at: closing.at } : null,
    }
  })
}

/** What the team reads of each line it reported: the latest report's outcome (D3 v219 state 6). */
export type LineOutcome =
  | { state: 'reported'; at: Date }
  | { state: 'requested'; at: Date; requestId: string }
  | { state: 'corrected'; at: Date; value: string | number }
  | { state: 'retained'; at: Date; answer: string }

export function lineOutcomes(reports: RegistryReport[]): Partial<Record<ReportLine, LineOutcome>> {
  const out: Partial<Record<ReportLine, LineOutcome>> = {}
  for (const r of reports) {
    for (const line of r.lines) {
      if (r.state === 'corrected' && r.closed) {
        const c = r.corrections.find((x) => x.line === line)
        out[line] = c
          ? { state: 'corrected', at: r.closed.at, value: c.value }
          : { state: 'reported', at: r.at }
      } else if (r.state === 'retained' && r.closed) {
        out[line] = { state: 'retained', at: r.closed.at, answer: r.answer ?? '' }
      } else if (r.request) {
        out[line] = { state: 'requested', at: r.request.at, requestId: r.request.id }
      } else {
        out[line] = { state: 'reported', at: r.at }
      }
    }
  }
  return out
}

/** The file locked, in review, and the report open on it; else the refusal. */
export async function openOn(
  tx: Tx,
  fileId: string,
  reportId: string,
): Promise<Outcome<{ file: typeof t.investorFile.$inferSelect; report: RegistryReport }>> {
  const [file] = await tx
    .select()
    .from(t.investorFile)
    .where(eq(t.investorFile.id, fileId))
    .for('update')
  if (!file) return notFound()
  const report = (await registryReportsOf(tx, fileId)).find((r) => r.id === reportId)
  // A company file's report reaches compliance while its representative still holds the file
  // (#1247, D2 v212 5): his signature waits for the answer, so it cannot wait for the review.
  const held = report?.section != null && (HELD as readonly string[]).includes(file.status)
  if (!(REVIEWED as readonly string[]).includes(file.status) && !held)
    return wrongStatus(file.status)
  if (!report) return notFound()
  if (report.state !== 'open') return invalid({ report: 'closed' })
  return ok({ file, report })
}

/** After a report closed: the file's task closes with the last one (core decision 1). */
export async function closeIfLast(tx: Tx, w: Writer, fileId: string) {
  if ((await openReports(tx, fileId)).length === 0)
    await closeTasks(tx, w, { investorFileId: fileId, kind: REGISTRY_TASK })
}

export async function decide(db: Database, w: Writer, fileId: string) {
  const decision = await authorize(db, w.rights, 'file.decide', {
    kind: 'investor_file',
    id: fileId,
  })
  return decision.allowed ? null : decision.status === 404 ? notFound() : forbidden()
}

export const reportIdOf = (raw: unknown) =>
  typeof raw === 'string' && UUID.test(raw) ? raw.toLowerCase() : null

/** The capital, the only line in money: whole cents, positive, below a thousand billion euros. */
const CENTS_MAX = 100_000_000_000_000
export const VALUE_MAX = 300

/**
 * `POST /v1/backoffice/files/{id}/registry-reports/{reportId}/correct` (« Corriger à la main »):
 * one value per line reported, each on a piece, the report's own or a piece of the file accepted.
 * The register's value stays as it is; the retained one is stored beside it with who and when.
 */
export async function correctRegistryReport(
  db: Database,
  w: Writer,
  fileId: string,
  input: { reportId?: unknown; corrections?: unknown },
): Promise<Outcome<RegistryReport>> {
  const refusal = await decide(db, w, fileId)
  if (refusal) return refusal
  const reportId = reportIdOf(input.reportId)
  if (!reportId) return invalid({ reportId: 'required' })
  if (!Array.isArray(input.corrections) || input.corrections.length === 0)
    return invalid({ corrections: 'required' })
  // One correction per line a report may name, at most.
  if (input.corrections.length > REPORT_LINES.length) return invalid({ corrections: 'too_many' })
  return atomically(db, async (tx) => {
    const found = await openOn(tx, fileId, reportId)
    if (!found.ok) return found
    const { file, report } = found.value
    // A person's card is corrected field by field (`correctPersonReport`), a link in block 1.
    if (report.person) return invalid({ reportId: 'person_report' })
    if (report.link) return invalid({ reportId: 'link_report' })
    const refused: Record<string, string> = {}
    const given = new Map<ReportLine, Correction>()
    for (const raw of input.corrections as unknown[]) {
      const c = (raw ?? {}) as Record<string, unknown>
      const line = report.lines.find((l) => l === c.line)
      if (!line) {
        refused.corrections = 'unknown_line'
        continue
      }
      if (given.has(line)) {
        refused[`corrections.${line}`] = 'twice'
        continue
      }
      let value: string | number | null = null
      if (line === 'share_capital') {
        if (Number.isInteger(c.value) && (c.value as number) > 0 && (c.value as number) < CENTS_MAX)
          value = c.value as number
        else refused[`corrections.${line}.value`] = 'invalid'
      } else if (typeof c.value === 'string' && c.value.trim()) {
        if (c.value.trim().length > VALUE_MAX) refused[`corrections.${line}.value`] = 'too_long'
        else value = c.value.trim()
      } else refused[`corrections.${line}.value`] = 'required'
      const documentId = reportIdOf(c.documentId)
      if (!documentId) refused[`corrections.${line}.documentId`] = 'required'
      if (value !== null && documentId) given.set(line, { line, value, documentId })
    }
    for (const line of report.lines)
      if (
        !given.has(line) &&
        !Object.keys(refused).some((k) => k.startsWith(`corrections.${line}`))
      )
        refused[`corrections.${line}`] = 'required'
    if (Object.keys(refused).length > 0) return invalid(refused)
    // A piece the report joined, or one of the file's items accepted (« Sur quelle pièce »).
    const pieces = await piecesFor(tx, file.id, file.holderId, report)
    for (const c of given.values())
      if (!pieces.includes(c.documentId)) refused[`corrections.${c.line}.documentId`] = 'unknown'
    if (Object.keys(refused).length > 0) return invalid(refused)
    await record(tx, w, {
      subjectType: 'investor_file',
      subjectId: file.id,
      holderId: file.holderId,
      action: REGISTRY_CORRECTED,
      after: { reportId, corrections: [...given.values()] },
    })
    await closeIfLast(tx, w, file.id)
    const after = (await registryReportsOf(tx, file.id)).find((r) => r.id === reportId)
    return ok(after as RegistryReport)
  })
}

/**
 * The pieces a correction may rest on: the report's own, and the file's items accepted; for a
 * report on a person's card, none of another person's (D3 v221 « Sur quelle pièce »).
 */
export async function piecesFor(
  db: Database | Tx,
  fileId: string,
  holderId: string,
  report: Pick<RegistryReport, 'document'> & { person?: { id: string } | null },
): Promise<string[]> {
  const accepted = await db
    .select({ id: t.document.id, personId: t.document.personId })
    .from(t.requirement)
    .innerJoin(t.document, eq(t.document.id, t.requirement.documentId))
    .where(
      and(
        eq(t.requirement.investorFileId, fileId),
        eq(t.requirement.status, 'accepted'),
        eq(t.document.holderId, holderId),
        isNull(t.document.deletedAt),
      ),
    )
  const own = report.person
    ? accepted.filter((d) => !d.personId || d.personId === report.person?.id)
    : accepted
  return [...new Set([...(report.document ? [report.document.id] : []), ...own.map((d) => d.id)])]
}

/**
 * `POST /v1/backoffice/files/{id}/registry-reports/{reportId}/retain` (« Le registre fait foi »):
 * the register is kept, with an answer the team reads (required, 2,000 characters at most).
 */
export async function retainRegistry(
  db: Database,
  w: Writer,
  fileId: string,
  input: { reportId?: unknown; answer?: unknown },
): Promise<Outcome<RegistryReport>> {
  const refusal = await decide(db, w, fileId)
  if (refusal) return refusal
  const reportId = reportIdOf(input.reportId)
  if (!reportId) return invalid({ reportId: 'required' })
  const answer = typeof input.answer === 'string' ? input.answer.trim() : ''
  if (!answer) return invalid({ answer: 'required' })
  if (answer.length > TEXT_MAX) return invalid({ answer: 'too_long' })
  return atomically(db, async (tx) => {
    const found = await openOn(tx, fileId, reportId)
    if (!found.ok) return found
    const { file, report } = found.value
    // A declared link is kept by « Accepter tel quel », which decides it too (D3 v238).
    if (report.link) {
      const [row] = await tx
        .select({ status: t.relationship.status })
        .from(t.relationship)
        .where(eq(t.relationship.id, report.link.id))
      if (row?.status === 'declared') return invalid({ reportId: 'declared_link' })
    }
    // On a person's card that holds nothing of the information, the gesture is « Laisser non
    // renseigné » (D3 v225 4 and 5): `core` reads the card itself, never the caller's word.
    const card =
      report.person && report.person.info !== 'other'
        ? (await reportCards(tx, file, [report], w.now)).get(reportId)
        : undefined
    const empty = !!card && card.fields.length > 0 && card.fields.every((f) => f.value === null)
    await record(tx, w, {
      subjectType: 'investor_file',
      subjectId: file.id,
      holderId: file.holderId,
      action: REGISTRY_RETAINED,
      after: empty ? { reportId, empty: true } : { reportId },
      reason: answer,
    })
    await closeIfLast(tx, w, file.id)
    const after = (await registryReportsOf(tx, file.id)).find((r) => r.id === reportId)
    return ok(after as RegistryReport)
  })
}

/**
 * « Demander une pièce » from a report: inside `requestFileInfo`'s transaction, the report open
 * on the file, the request tied to it by a timeline row. The report and the task stay open.
 */
export async function reportForRequest(tx: Tx, fileId: string, reportId: unknown) {
  const id = reportIdOf(reportId)
  if (!id) return null
  return (await openReports(tx, fileId)).includes(id) ? id : null
}

/**
 * A company file's report its adviser passed on (#1247): its piece is asked of the adviser, who
 * provides it (D1 suite v64 4 a), while the representative still holds the file.
 */
export async function companyReport(tx: Tx, fileId: string, reportId: unknown) {
  const id = reportIdOf(reportId)
  if (!id) return false
  return (await registryReportsOf(tx, fileId)).some((r) => r.id === id && r.section !== null)
}

export async function tieRequest(
  tx: Tx,
  w: Writer,
  file: { id: string; holderId: string },
  reportId: string,
  requestId: string,
) {
  await record(tx, w, {
    subjectType: 'investor_file',
    subjectId: file.id,
    holderId: file.holderId,
    action: REGISTRY_PIECE_REQUESTED,
    after: { reportId, requestId },
  })
}
