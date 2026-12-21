import { and, asc, desc, eq, inArray, isNull, lt, ne, sql } from 'drizzle-orm'
import { authorize, type Rights } from '../access/authorize'
import type { Database } from '../db/client'
import type { Address } from '../db/schema'
import * as t from '../db/schema'
import { saveBlock } from '../files/blocks'
import { type MifidClass, RETAINED, type RequestOutcome, requestOf } from '../files/category'
import { atomically, forbidden, invalid, notFound, type Outcome, ok, wrongStatus } from '../outcome'
import { staffUsers } from '../subscriptions/people'
import { notify, record, type Writer } from '../write'
import {
  currentFile,
  type EntityFileSection,
  type FileOf,
  getEntityFile,
  orderOf,
  reach,
  TEXT_MAX,
} from './entity-file'
import {
  type AccountsProposal,
  type AnswerKey,
  accountsOf,
  answersOf,
  type IdentityAnswers,
  missingOf,
  type Proposal,
  proposalOf,
  type SizeKey,
  sizesOf,
  UUID,
} from './entity-identity-rules'
import { type EntityNature, natureOf } from './entity-nature'
import { TEAM_OPEN } from './entity-update'
import { SECTION_SENT } from './identity-pending'
import {
  holderReports,
  type LineOutcome,
  lineOutcomes,
  openReportTask,
  REGISTRY_REPORTED,
  REPORT_LINES,
  type ReportLine,
} from './registry-reports'

/**
 * INV-62 « Identité de l'entité » (investor PRD 10, D1 v269 `IdentiteEntite`, v248
 * `IdentiteEntiteEtats`): a section of INV-61's file. What the public register holds of the
 * entity, read only, with « Signaler une erreur »; what it does not say, answered by the team and
 * saved as typed (`files/blocks.ts`, the `identity` block's `answers`); the size thresholds the
 * accounts propose; the category the answers propose, which 1vest decides; the section's pieces;
 * and why « Envoyer pour revue » waits (« Encore 1 réponse : pays d'activité »).
 */

export { REGISTRY_REPORTED, REGISTRY_TASK, REPORT_LINES, type ReportLine } from './registry-reports'

export type RegistryOfficerLine = {
  name: string
  role: string
  civility: string | null
}

export type EntityIdentity = {
  subscriptionId: string | null
  fileId: string
  /** The investor file's status: the answers change while it is open to the team. */
  status: (typeof t.investorFileStatus.enumValues)[number]
  /** When the answers were last saved (« Enregistré à 15:30 »). */
  savedAt: Date | null
  /** What the public register holds, read only. */
  registry: {
    legalName: string | null
    legalForm: string | null
    registrationNumber: string | null
    registeredOn: string | null
    address: Address | null
    activityCode: string | null
    /** In cents. */
    shareCapital: number | null
    officers: RegistryOfficerLine[]
    /** « Registre national des entreprises, consulté le 23/11/2026 »; null for a typed entity. */
    consultedOn: Date | null
    /** The lines reported, each with the day of its latest report (« Erreur signalée le … »). */
    reported: Partial<Record<ReportLine, Date>>
    /**
     * What became of each line reported, which the team reads in place of « Erreur signalée le
     * … » (D3 v219 state 6): corrected by 1vest with the value retained, a piece asked, or the
     * register retained with 1vest's answer.
     */
    outcomes: Partial<Record<ReportLine, LineOutcome>>
  }
  answers: IdentityAnswers
  /** Who saved the answers last (« Saisi par vous »); null when none was typed. */
  answeredBy: { name: string; you: boolean } | null
  /** The thresholds as they stand, answered or proposed, and the accounts' proposal. */
  sizes: Record<SizeKey, 'below' | 'above' | null>
  accounts: AccountsProposal | null
  /** What the bar names still to answer, in order. */
  missing: AnswerKey[]
  /** The category proposed, 1vest's to decide; null until it can be computed. */
  proposal: Proposal | null
  /** The request's pieces, by name (« Justificatifs »). */
  requestPieces: { id: string; name: string }[]
  /**
   * 1vest's answer to the request to be treated as professional, once 1vest has answered the
   * file (D1 (suite) v47 `CategorieDemandeDecidee`, #1133): the class retained, the request
   * refused or accepted, the refusal's reason if any, the day; and who sent the request, when.
   * Never the name of whoever decided. Null without a request, or while the review runs.
   */
  categoryDecision: {
    value: MifidClass
    request: RequestOutcome
    reason: string | null
    at: Date
    sentBy: string | null
    sentAt: Date | null
  } | null
  /** INV-61's section: its items, its state and why it cannot be sent. */
  section: EntityFileSection
  /** « Nature de l'entité » and, for a fund, its type (#1298, D1 (suite) v68). */
  nature: EntityNature
  can: {
    /** Change the answers: a member who may fill, the file open to the team. */
    fill: boolean
    /** « Signaler une erreur »: the same reader. */
    report: boolean
  }
}

/**
 * The statuses in which 1vest has answered the file: an element asked (the team prepares again,
 * as INV-62 shows it), or the review concluded. Its category decision is then the team's to read;
 * never while the file is with 1vest for the first time (« la décision arrive avec la revue »).
 */
const ANSWERED = ['info_requested', 'approved', 'update_due', 'restricted', 'rejected'] as const

/**
 * The latest category decision of this file's review that answered a request (#1133), as the
 * team reads it: no decider. Read once 1vest has answered the file, the decision arriving with it.
 */
async function categoryDecisionOf(
  db: Database,
  file: { id: string; holderId: string; status: string },
): Promise<EntityIdentity['categoryDecision']> {
  if (!(ANSWERED as readonly string[]).includes(file.status)) return null
  const [row] = await db
    .select({
      seq: t.timelineEvent.seq,
      after: t.timelineEvent.after,
      reason: t.timelineEvent.reason,
      at: t.timelineEvent.occurredAt,
    })
    .from(t.timelineEvent)
    .where(
      and(
        eq(t.timelineEvent.holderId, file.holderId),
        eq(t.timelineEvent.subjectId, file.id),
        eq(t.timelineEvent.action, RETAINED),
      ),
    )
    .orderBy(desc(t.timelineEvent.seq))
    .limit(1)
  const request = requestOf(row?.after)
  const value = (row?.after as { mifidClass?: MifidClass } | null)?.mifidClass
  if (!row || !request || !value) return null
  // Who sent the request, and when: the identity's last sending before the decision, whatever
  // the team saved since; without one (a file submitted whole), who on the team saved them.
  const [sent] = await db
    .select({ by: t.appUser.displayName, at: t.timelineEvent.occurredAt })
    .from(t.timelineEvent)
    .leftJoin(t.appUser, eq(t.appUser.id, t.timelineEvent.actorUserId))
    .where(
      and(
        eq(t.timelineEvent.holderId, file.holderId),
        eq(t.timelineEvent.action, SECTION_SENT),
        sql`${t.timelineEvent.after}->>'section' = 'identity'`,
        lt(t.timelineEvent.seq, row.seq),
      ),
    )
    .orderBy(desc(t.timelineEvent.seq))
    .limit(1)
  const [saved] = sent
    ? []
    : await db
        .select({ by: t.appUser.displayName, at: t.fileBlock.createdAt })
        .from(t.fileBlock)
        .leftJoin(t.appUser, eq(t.appUser.id, t.fileBlock.enteredBy))
        .where(
          and(
            eq(t.fileBlock.investorFileId, file.id),
            eq(t.fileBlock.kind, 'identity'),
            isNull(t.fileBlock.supersededAt),
            // The team's own entry only: a staff member's name never reaches the team.
            inArray(t.fileBlock.source, ['holder', 'adviser_on_behalf']),
          ),
        )
  const from = sent ?? saved
  return {
    value,
    request,
    reason: request === 'refused' ? row.reason : null,
    at: row.at,
    sentBy: from?.by ?? null,
    sentAt: from?.at ?? null,
  }
}

async function identityBlock(db: Database, fileId: string) {
  const [block] = await db
    .select()
    .from(t.fileBlock)
    .where(
      and(
        eq(t.fileBlock.investorFileId, fileId),
        eq(t.fileBlock.kind, 'identity'),
        isNull(t.fileBlock.supersededAt),
      ),
    )
  return block ?? null
}

/** `GET /v1/investor/subscriptions/{id}/entity-file/identity`: INV-62 as its reader may act. */
export async function getEntityIdentity(
  db: Database,
  rights: Rights,
  of: FileOf,
  now = new Date(),
): Promise<Outcome<EntityIdentity>> {
  const read = await getEntityFile(db, rights, of, now)
  if (!read.ok) return read
  const fileRead = read.value
  const section = fileRead.sections.find((s) => s.key === 'identity')
  if (!fileRead.fileId || !fileRead.status || !section) return notFound()
  const block = await identityBlock(db, fileRead.fileId)
  const data = (block?.data as Record<string, unknown> | undefined) ?? {}
  const answers = answersOf(data)
  const accounts = accountsOf(data)
  const [registered] = await db
    .select({ at: t.fileBlock.createdAt })
    .from(t.fileBlock)
    .where(
      and(
        eq(t.fileBlock.investorFileId, fileRead.fileId),
        eq(t.fileBlock.kind, 'identity'),
        eq(t.fileBlock.source, 'registry'),
      ),
    )
    .orderBy(desc(t.fileBlock.version))
    .limit(1)
  const [org] = await db
    .select({ address: t.organisation.address })
    .from(t.holder)
    .innerJoin(t.organisation, eq(t.organisation.id, t.holder.organisationId))
    .where(eq(t.holder.id, fileRead.holderId))
  const rawOfficers = Array.isArray(data.officers) ? (data.officers as unknown[]) : []
  const officerRows = rawOfficers.flatMap((o) =>
    o && typeof o === 'object' && typeof (o as { personId?: unknown }).personId === 'string'
      ? [o as { personId: string; role?: unknown }]
      : [],
  )
  const people = officerRows.length
    ? await db
        .select({
          id: t.person.id,
          first: t.person.firstNames,
          last: t.person.lastName,
          civility: t.person.civility,
        })
        .from(t.person)
        .where(
          inArray(
            t.person.id,
            officerRows.map((o) => o.personId),
          ),
        )
    : []
  const officers = officerRows.flatMap((o) => {
    const p = people.find((x) => x.id === o.personId)
    return p
      ? [
          {
            name: `${p.first} ${p.last}`,
            role: typeof o.role === 'string' ? o.role : 'other',
            civility: p.civility,
          },
        ]
      : []
  })
  const reports = await db
    .select({ after: t.timelineEvent.after, at: t.timelineEvent.occurredAt })
    .from(t.timelineEvent)
    .where(
      and(
        eq(t.timelineEvent.holderId, fileRead.holderId),
        eq(t.timelineEvent.action, REGISTRY_REPORTED),
      ),
    )
    .orderBy(asc(t.timelineEvent.seq))
  const reported: Partial<Record<ReportLine, Date>> = {}
  for (const r of reports) {
    const lines = (r.after as { lines?: unknown } | null)?.lines
    if (!Array.isArray(lines)) continue
    for (const l of lines)
      if ((REPORT_LINES as readonly unknown[]).includes(l)) reported[l as ReportLine] = r.at
  }
  const typed = block && block.source !== 'registry' && Object.keys(answers).length > 0
  const [author] =
    typed && block.enteredBy
      ? await db
          .select({ name: t.appUser.displayName })
          .from(t.appUser)
          .where(eq(t.appUser.id, block.enteredBy))
      : []
  const requestIds = answers.categoryRequest?.documentIds ?? []
  const pieces = requestIds.length
    ? await db
        .select({ id: t.document.id, name: t.document.title })
        .from(t.document)
        .where(
          and(
            inArray(t.document.id, requestIds),
            eq(t.document.holderId, fileRead.holderId),
            isNull(t.document.deletedAt),
            ne(t.document.visibility, 'staff_only'),
          ),
        )
    : []
  const open = TEAM_OPEN.includes(fileRead.status)
  const fill = fileRead.canFill && open
  const text = (k: string) => (typeof data[k] === 'string' ? (data[k] as string) : null)
  return ok({
    subscriptionId: orderOf(of),
    fileId: fileRead.fileId,
    status: fileRead.status,
    savedAt: typed ? block.createdAt : null,
    registry: {
      legalName: text('legalName'),
      legalForm: text('legalForm'),
      registrationNumber: text('registrationNumber'),
      registeredOn: text('registeredOn'),
      address: org?.address ?? null,
      activityCode: text('activityCode'),
      shareCapital: typeof data.shareCapital === 'number' ? data.shareCapital : null,
      officers,
      consultedOn: registered?.at ?? null,
      reported,
      outcomes: lineOutcomes(await holderReports(db, fileRead.holderId)),
    },
    answers,
    answeredBy:
      typed && block.enteredBy && author
        ? { name: author.name, you: block.enteredBy === rights.userId }
        : null,
    sizes: sizesOf(answers, accounts),
    accounts,
    missing: missingOf(answers, accounts),
    proposal: proposalOf(answers, accounts),
    requestPieces: requestIds.flatMap((id) => {
      const p = pieces.find((x) => x.id === id)
      return p ? [{ id: p.id, name: p.name }] : []
    }),
    categoryDecision: await categoryDecisionOf(db, {
      id: fileRead.fileId,
      holderId: fileRead.holderId,
      status: fileRead.status,
    }),
    section,
    nature: await natureOf(db, {
      fileId: fileRead.fileId,
      holderId: fileRead.holderId,
      data,
      userId: rights.userId,
      fills: fill,
    }),
    can: { fill, report: fill },
  })
}

/**
 * `POST /v1/investor/subscriptions/{id}/entity-file/identity/report` (`IdentiteEntiteEtats`,
 * « Signaler une erreur du registre »): a member who may fill names the register's lines that are
 * wrong, says what is right, and may join a piece. The register's value stays on screen; the line
 * reads « Erreur signalée le … », and compliance gets a task to check it.
 */
export async function reportRegistryError(
  db: Database,
  w: Writer,
  of: FileOf,
  input: { lines?: unknown; text?: unknown; documentId?: unknown },
  now = w.now,
): Promise<Outcome<EntityIdentity>> {
  const reached = await reach(db, w.rights, of)
  if (!reached.ok) return reached
  const { holderId } = reached.value
  const known = await currentFile(db, holderId)
  if (!known) return notFound()
  const fill = await authorize(db, w.rights, 'file.fill', { kind: 'investor_file', id: known.id })
  if (!fill.allowed) return forbidden()
  const refused: Record<string, string> = {}
  const lines = Array.isArray(input.lines) ? [...new Set(input.lines)] : []
  if (lines.length === 0) refused.lines = 'required'
  else if (!lines.every((l) => (REPORT_LINES as readonly unknown[]).includes(l)))
    refused.lines = 'unknown_choice'
  const text = typeof input.text === 'string' ? input.text.trim() : ''
  if (!text) refused.text = 'required'
  else if (text.length > TEXT_MAX) refused.text = 'too_long'
  // Lower-cased as the database answers it, so that the report finds its piece again.
  const documentId =
    input.documentId === undefined || input.documentId === null
      ? null
      : typeof input.documentId === 'string'
        ? input.documentId.toLowerCase()
        : input.documentId
  if (documentId !== null && (typeof documentId !== 'string' || !UUID.test(documentId)))
    refused.documentId = 'invalid'
  if (Object.keys(refused).length > 0) return invalid(refused)
  const done = await atomically(db, async (tx) => {
    const [file] = await tx
      .select()
      .from(t.investorFile)
      .where(eq(t.investorFile.id, known.id))
      .for('update')
    if (file?.isCurrent !== 'yes') return notFound()
    if (!TEAM_OPEN.includes(file.status)) return wrongStatus(file.status)
    if (documentId) {
      const [doc] = await tx
        .select({ id: t.document.id })
        .from(t.document)
        .where(
          and(
            eq(t.document.id, documentId as string),
            eq(t.document.holderId, holderId),
            isNull(t.document.deletedAt),
            ne(t.document.visibility, 'staff_only'),
          ),
        )
      if (!doc) return invalid({ documentId: 'unknown_document' })
    }
    // The timeline names the lines and the piece; what is right is the report's reason.
    await record(tx, w, {
      subjectType: 'investor_file',
      subjectId: file.id,
      holderId,
      action: REGISTRY_REPORTED,
      after: { lines, documentId },
      reason: text,
    })
    // One task per file, carrying all its reports (D3 v219, core decision 1).
    await openReportTask(tx, w, file.id)
    await notify(tx, w, await staffUsers(tx, 'compliance'), {
      code: 'TASK',
      subjectType: 'investor_file',
      subjectId: file.id,
      target: `/conformite/entites/${file.id}`,
    })
    return ok(null)
  })
  if (!done.ok) return done
  return getEntityIdentity(db, w.rights, of, now)
}

/**
 * `PUT /v1/investor/subscriptions/{id}/entity-file/identity`: the answers saved as typed, through
 * the block's one write path (`saveBlock`, which keeps the register's facts and checks them).
 */
export async function saveEntityIdentity(
  db: Database,
  w: Writer,
  of: FileOf,
  answers: unknown,
): Promise<Outcome<EntityIdentity>> {
  const reached = await reach(db, w.rights, of)
  if (!reached.ok) return reached
  const known = await currentFile(db, reached.value.holderId)
  if (!known) return notFound()
  // A reader of the entity is told no, as `sendSection` tells him: he reads the section.
  const fill = await authorize(db, w.rights, 'file.fill', { kind: 'investor_file', id: known.id })
  if (!fill.allowed) return forbidden()
  if (answers === undefined) return invalid({ answers: 'required' })
  const saved = await saveBlock(db, w, known.id, {
    kind: 'identity',
    data: { answers: answers as Record<string, unknown> },
  })
  if (!saved.ok) return saved
  return getEntityIdentity(db, w.rights, of, w.now)
}
