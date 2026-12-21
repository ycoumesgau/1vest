import { createHash, randomUUID } from 'node:crypto'
import { and, asc, desc, eq, inArray, isNull, lte, ne, sql } from 'drizzle-orm'
import { authorize, type Rights } from '../access/authorize'
import { digest, newCode, seal } from '../auth/secrets'
import { personaOf } from '../auth/signIn'
import { entityPages, representatives } from '../contact/entity'
import type { Database } from '../db/client'
import * as t from '../db/schema'
import { visible } from '../demo/visitors'
import type { Storage } from '../documents/storage'
import type { RegisterRow } from '../files/registers'
import { askedOutside, DEMO_PROVIDER, type ScreeningProvider } from '../files/screening'
import { type InvestorFile, lock, SUBMITTABLE, submitLocked } from '../files/service'
import { approvedUpdate, openUpdate, sentUpdate } from '../files/update'
import {
  atomically,
  forbidden,
  gateClosed,
  invalid,
  notFound,
  type Outcome,
  ok,
  tooMany,
  wrongStatus,
} from '../outcome'
import {
  CODE_VALID_MINUTES,
  CODES_PER_ORDER_PER_HOUR,
  type Confirmation,
  checkConfirmation,
  consumeConfirmation,
  maskAddress,
  spendCodes,
} from '../signing/service'
import { staffUsers } from '../subscriptions/people'
import { notify, record, type Tx, type Writer } from '../write'
import { BLOCK_SECTION, blockVersions, extractView, sectionBefore } from './company-before'
import { ownersDeclaration, renderOwnersDeclaration } from './company-owners-form'
import { currentFile, reach } from './entity-file'
import { entityPersons } from './entity-persons'
import { getEntityTax } from './entity-tax'
import { renderTaxForm } from './entity-tax-form'
import { ACTION_CARD, CARDS, type Card } from './entity-update'
import {
  openReportTask,
  REGISTRY_CORRECTED,
  REGISTRY_REPORTED,
  REGISTRY_RETAINED,
  REPORT_LINES,
} from './registry-reports'

/**
 * A firm's company's file, as its legal representative confirms and signs it (#1247, D1 (suite)
 * v64 `SocieteDossier`), and as the adviser who prepared it answers his reports (D2 v212
 * `PAR-societe-signalement`). The file is INV-61's (`entity-file.ts`), its five sections the
 * update's cards (`CARDS`); what the representative and the adviser do on it are lines on the
 * file's timeline, as INV-71's « C'est toujours exact » (`entity_update.section_confirmed`), so
 * no table is added: a section's state is read from its lines, in order.
 *
 * - The representative confirms each section, or reports a value of it to the adviser, never to
 *   1vest (« Signaler une erreur à … »).
 * - The adviser corrects the section (its ordinary writes) or answers without correcting, or passes
 *   a register's value to 1vest; « Renvoyer » sends what was corrected or answered back at once.
 * - Once every section is confirmed and both documents read, one code (or Face ID) signs the
 *   beneficial owners' declaration and the tax self-certification and submits the file. The
 *   signature binds the company once 1vest accepted his powers (D1 3, the core on #1247).
 * - An update the adviser prepared on an approved file (PAR-26-aide 20 b) shows its changed
 *   sections only, confirmed together with a box and a code; one touching the tax
 *   self-certification or the beneficial owners is signed instead.
 */

export const COMPANY_SECTIONS = CARDS
export type CompanySection = Card

export const SECTION_CONFIRMED = 'company_file.section_confirmed'
export const SECTION_REPORTED = 'company_file.section_reported'
export const REPORT_ANSWERED = 'company_file.report_answered'
export const REPORT_RESENT = 'company_file.report_resent'
export const REPORT_TRANSMITTED = 'company_file.report_transmitted'
export const DOCUMENT_READ = 'company_file.document_read'
export const DOCUMENT_SIGNED = 'company_file.document_signed'
export const UPDATE_CONFIRMED = 'company_file.update_confirmed'

export const COMPANY_DOCUMENTS = [
  'beneficial_owners_declaration',
  'tax_self_certification',
] as const
export type CompanyDocument = (typeof COMPANY_DOCUMENTS)[number]

/** The section each document is signed for: an update touching one of them is signed (D1 5). */
const DOCUMENT_SECTION: Record<CompanyDocument, CompanySection> = {
  beneficial_owners_declaration: 'ownership',
  tax_self_certification: 'tax',
}

/** What a report or an answer holds at most (« Ce qui est exact », « Votre réponse »). */
export const REPORT_MAX = 1000
/** What the code is sealed for: never a person's INV-48 confirmation nor INV-65's form. */
export const COMPANY_ACT = 'company_file'

const LINES = [
  SECTION_CONFIRMED,
  SECTION_REPORTED,
  REPORT_ANSWERED,
  REPORT_RESENT,
  REPORT_TRANSMITTED,
  DOCUMENT_READ,
  DOCUMENT_SIGNED,
  UPDATE_CONFIRMED,
  REGISTRY_RETAINED,
  REGISTRY_CORRECTED,
] as const

const UUID = /^[0-9a-f-]{36}$/i
const FIELD = /^[a-z][a-z0-9_.]{0,59}$/
const isSection = (v: unknown): v is CompanySection =>
  typeof v === 'string' && (COMPANY_SECTIONS as readonly string[]).includes(v)
const isDocument = (v: unknown): v is CompanyDocument =>
  typeof v === 'string' && (COMPANY_DOCUMENTS as readonly string[]).includes(v)
const str = (v: unknown) => (typeof v === 'string' ? v : null)

type Name = { userId: string | null; name: string }

/** A section as the representative sees it (D1 2 a to 2 e, 5 b). */
export type CompanySectionView = {
  key: CompanySection
  /**
   * `to_confirm` (« À confirmer », « Corrigé, à confirmer » with `corrected`, or with the
   * adviser's `answer`), `confirmed`, `reported` (« Erreur signalée »), `checking` (« En
   * vérification chez 1vest »), `unchanged` (an update's section it does not touch).
   */
  state: 'to_confirm' | 'confirmed' | 'reported' | 'checking' | 'unchanged'
  confirmedAt: Date | null
  report: { field: string; text: string; at: Date; documentId: string | null } | null
  /** Sent back by the adviser: corrected (before and after are the blocks') or answered. */
  corrected: { at: Date; by: Name } | null
  answer: { text: string; at: Date; by: Name } | null
  transmittedAt: Date | null
  /**
   * 1vest's answer to a value passed on (D2 v212 5): the register's value kept with its words,
   * or corrected; the section is to confirm again.
   */
  onevest: { outcome: 'retained' | 'corrected'; text: string | null; at: Date } | null
  /**
   * When the adviser last changed it after it reached the representative: in an update (« Saisi
   * par … le … »), or a section he had confirmed, to confirm again; null otherwise.
   */
  changedAt: Date | null
  changedBy: Name | null
  /**
   * « Avant » (D1 2 d, 5 b): the blocks of the section as they stood before it came back to him,
   * at his report (a correction) or at the update's opening (`approved`: « validé par 1vest
   * le … »), who saved that version and when, and each top-level value of a block that differs
   * from now. Null when nothing came back changed.
   */
  before?: SectionBefore | null
}

export type SectionBefore = {
  at: Date
  by: Name | null
  approved: boolean
  changes: { kind: string; field: string; before: unknown; after: unknown }[]
}

/** A section as the adviser sees it (D2 v212 2 to 5): what he has done since the report. */
export type AdviserSectionView = CompanySectionView & {
  /** Since the report, not sent back yet: changed by the adviser, or answered. */
  pending: 'corrected' | 'answered' | null
  /** When he last did so (« Corrigé par vous le … », D2 v212 3). */
  pendingAt: Date | null
  /** Who did: the panel says « par vous » to that adviser only. */
  pendingBy: Name | null
  /**
   * The answer kept until « Renvoyer » (D2 v219 1): its text, quoted in the block and reopened by
   * « Modifier la réponse »; a correction made since withdraws it.
   */
  pendingText: string | null
}

export type CompanyReview = {
  holderId: string
  fileId: string
  name: string
  registrationNumber: string | null
  status: InvestorFile['status']
  sentAt: Date | null
  approvedAt: Date | null
  preparedBy: Name | null
  signer: {
    personId: string
    name: string
    role: 'legal_representative' | 'authorised_signatory'
    /** When 1vest accepted his powers; null while they are to accept (the narrow rule). */
    powersAcceptedAt: Date | null
    /**
     * His office in the company, as the identity block's register officers give it (`president`,
     * `chief_executive`, `manager`…): « au titre de la présidence » (D1 (suite) v64 1 a, 3 a).
     */
    office: string | null
  }
  /**
   * The register of beneficial owners against the owners declared (D1 2 a « Conforme au registre
   * des bénéficiaires effectifs, consulté par 1vest le … »): the latest consultation stored at a
   * sending, else the simulated register read now. Null for a company the register does not hold.
   */
  beneficialOwners: {
    consultedAt: Date
    same: boolean
    names: string[]
    /** A difference's two sides (D1 (suite) v70 5 a): the register's people, then the file's. */
    registered: { name: string; percentageBp: number | null }[]
    /** `civility` says « seul » or « seule » for one person declared (5 a); null when unknown. */
    declared: { name: string; percentageBp: number | null; civility: string | null }[]
  } | null
  /** An update the adviser prepared on the approved file: when it opened. */
  /** `approvedAt`: the approval it started from (« Inchangé depuis le … », 6 a). */
  update: { openedAt: Date; signs: boolean; approvedAt: Date | null } | null
  /** The update the last approval closed: when, and what it changed (D1 (suite) v70 6 c). */
  updateApproved: { at: Date; sections: CompanySection[] } | null
  sections: CompanySectionView[]
  documents: { key: CompanyDocument; version: string; readAt: Date | null }[]
  signed: { at: Date; method: 'email_code' | 'face_id' } | null
  /**
   * The register extract on the identity block (« Lu sur l'extrait du registre du … », D1 2 a;
   * « Extrait Kbis du … », 5 b): its day, its piece, the values kept as read, how it came, how it
   * compared with the register, and the one it replaces (« Avant »).
   */
  extract: CompanyExtractView | null
  /** Why « Signer pour la société » (or « Confirmer avec un code ») is locked; null: open. */
  lock: 'sections' | 'reports' | 'documents' | 'status' | null
}

export type CompanyExtractView = {
  on: string
  documentId: string | null
  title: string | null
  readFields: string[]
  source: string | null
  receivedOn: string | null
  compared: string | null
  replaces: { on: string; legalName: string | null } | null
  /** Where it differs from the national register (D1 (suite) v70 4 a); null: nothing to say. */
  differs: {
    consultedAt: Date
    fields: { field: 'legalName' | 'president'; read: string; register: string }[]
    agree: ('legalName' | 'president')[]
  } | null
}

type Line = {
  id: string
  reason: string | null
  action: string
  after: Record<string, unknown>
  at: Date
  actor: string | null
  audience: string | null
}

type Reached = {
  holderId: string
  file: InvestorFile
  name: string
  registrationNumber: string | null
  organisationId: string
}

async function company(db: Database | Tx, holderId: string) {
  if (!UUID.test(holderId)) return null
  const [h] = await db
    .select({
      type: t.holder.type,
      firm: t.holder.adviserFirmId,
      group: t.holder.clientGroupId,
      organisationId: t.holder.organisationId,
      name: t.organisation.legalName,
      registrationNumber: t.organisation.registrationNumber,
    })
    .from(t.holder)
    .innerJoin(t.organisation, eq(t.organisation.id, t.holder.organisationId))
    .where(eq(t.holder.id, holderId))
  // A firm's company outside any client group: an LP entity's team is BO-34's (INV-61).
  if (h?.type !== 'legal_entity' || !h.firm || h.group || !h.organisationId) return null
  return { ...h, organisationId: h.organisationId }
}

/**
 * Who signs for the company, as `sendEntityFileToHolder` sent him the file: the signatory whose
 * powers 1vest accepted, the legal representative first, else the register's representative
 * while the file was never approved (`registerRepresentative`). Only once the file was sent.
 */
async function signerOf(db: Database | Tx, holderId: string, organisationId: string, now: Date) {
  const { signatoryOf } = await import('../files/signatory')
  const s = await signatoryOf(db, holderId, now)
  if (!s || s.role === 'self') return null
  const [validated] = await db
    .select({ at: t.relationship.validatedAt })
    .from(t.relationship)
    .where(
      and(
        eq(t.relationship.fromPersonId, s.personId),
        eq(t.relationship.toOrganisationId, organisationId),
        eq(t.relationship.type, s.role),
        eq(t.relationship.status, 'validated'),
        isNull(t.relationship.removedAt),
      ),
    )
    .orderBy(asc(t.relationship.validatedAt))
    .limit(1)
  return { ...s, role: s.role, powersAcceptedAt: validated?.at ?? null }
}

/** The representative in person: his own session, the investor app, the company's signer. */
async function representative(
  db: Database | Tx,
  w: Pick<Writer, 'rights' | 'onBehalfOfHolderId' | 'now'>,
  holderId: string,
): Promise<Outcome<Reached & { signer: NonNullable<Awaited<ReturnType<typeof signerOf>>> }>> {
  if (w.rights.audience !== 'investor' || w.onBehalfOfHolderId) return notFound()
  const c = await company(db, holderId)
  if (!c) return notFound()
  const reached = await reach(db as Database, w.rights, { holder: holderId })
  if (!reached.ok) return notFound()
  const file = await currentFile(db, holderId)
  if (!file?.sentToHolderAt) return notFound()
  const read = await authorize(db as Database, w.rights, 'file.read', {
    kind: 'investor_file',
    id: file.id,
  })
  if (!read.allowed) return notFound()
  const [me] = await db
    .select({ personId: t.appUser.personId })
    .from(t.appUser)
    .where(eq(t.appUser.id, w.rights.userId))
  const signer = await signerOf(db, holderId, c.organisationId, w.now)
  // Another member of the company's people reads nothing here: the file is its signer's.
  if (!me?.personId || signer?.personId !== me.personId) return notFound()
  return ok({
    holderId,
    file,
    name: c.name,
    registrationNumber: c.registrationNumber,
    organisationId: c.organisationId,
    signer,
  })
}

async function linesOf(db: Database | Tx, fileId: string): Promise<Line[]> {
  const rows = await db
    .select({
      id: t.timelineEvent.id,
      reason: t.timelineEvent.reason,
      action: t.timelineEvent.action,
      after: t.timelineEvent.after,
      at: t.timelineEvent.occurredAt,
      actor: t.timelineEvent.actorUserId,
      audience: t.appUser.audience,
    })
    .from(t.timelineEvent)
    .leftJoin(t.appUser, eq(t.appUser.id, t.timelineEvent.actorUserId))
    .where(
      and(
        eq(t.timelineEvent.subjectType, 'investor_file'),
        eq(t.timelineEvent.subjectId, fileId),
        inArray(t.timelineEvent.action, [
          ...LINES,
          ...Object.keys(ACTION_CARD),
          'file.block_saved',
          'file.confirmed_by_holder',
        ]),
      ),
    )
    .orderBy(asc(t.timelineEvent.seq))
  return rows.map((r) => ({ ...r, after: (r.after ?? {}) as Record<string, unknown> }))
}

/**
 * The section a write changes, or null: the adviser's line on the file, or the back office's. A
 * report of the register changes nothing (it is the adviser's « Transmettre à 1vest »).
 */
function changedSection(l: Line): CompanySection | null {
  if (l.audience !== 'partner' && l.audience !== 'backoffice') return null
  if (l.action === REGISTRY_REPORTED) return null
  if (l.action === 'file.block_saved') return BLOCK_SECTION[String(l.after.kind)] ?? null
  return (ACTION_CARD[l.action] as CompanySection | undefined) ?? null
}

async function names(db: Database | Tx, ids: (string | null)[]) {
  const known = [...new Set(ids.filter((i): i is string => Boolean(i)))]
  if (!known.length) return new Map<string, string>()
  const rows = await db
    .select({
      id: t.appUser.id,
      first: t.person.firstNames,
      last: t.person.lastName,
      display: t.appUser.displayName,
    })
    .from(t.appUser)
    .leftJoin(t.person, eq(t.person.id, t.appUser.personId))
    .where(inArray(t.appUser.id, known))
  // An adviser's or staff's account names no person: its display name (« Julien Abadie »).
  return new Map(
    rows.map((r) => [r.id, [r.first, r.last].filter(Boolean).join(' ') || r.display || '']),
  )
}

/**
 * The sections' states from the file's lines, from `since` (an update's opening) on. The adviser's
 * correction or answer reaches the representative only with « Renvoyer » (`REPORT_RESENT`); until
 * then the section stays reported, and `pending` says what the adviser has done.
 */
export function sectionStates(
  lines: Line[],
  named: Map<string, string>,
  since: Date | null,
): AdviserSectionView[] {
  const by = (id: string | null): Name => ({ userId: id, name: (id && named.get(id)) || '' })
  const views = new Map<CompanySection, AdviserSectionView>(
    COMPANY_SECTIONS.map((key) => [
      key,
      {
        key,
        state: since ? 'unchanged' : 'to_confirm',
        confirmedAt: null,
        report: null,
        corrected: null,
        answer: null,
        transmittedAt: null,
        onevest: null,
        changedAt: null,
        changedBy: null,
        pending: null,
        pendingAt: null,
        pendingBy: null,
        pendingText: null,
      },
    ]),
  )
  const staged = new Map<CompanySection, { kind: 'corrected' | 'answered'; l: Line }>()
  // The register's report each section under check waits on (its row's id).
  const checking = new Map<string, CompanySection>()
  for (const l of lines) {
    if (since && l.at.getTime() < since.getTime()) continue
    const section = isSection(l.after.section) ? l.after.section : null
    const v = section ? views.get(section) : undefined
    if (l.action === SECTION_CONFIRMED && v) {
      v.state = 'confirmed'
      v.confirmedAt = l.at
    } else if (l.action === SECTION_REPORTED && v && section) {
      v.state = 'reported'
      v.report = {
        field: String(l.after.field ?? ''),
        text: String(l.after.text ?? ''),
        at: l.at,
        documentId: str(l.after.documentId),
      }
      v.corrected = null
      v.answer = null
      v.confirmedAt = null
      v.transmittedAt = null
      v.onevest = null
      v.pending = null
      v.pendingAt = null
      v.pendingBy = null
      v.pendingText = null
      staged.delete(section)
    } else if (l.action === REPORT_TRANSMITTED && v && section) {
      v.state = 'checking'
      v.transmittedAt = l.at
      const reportId = str(l.after.reportId)
      if (reportId) checking.set(reportId, section)
    } else if (l.action === REGISTRY_RETAINED || l.action === REGISTRY_CORRECTED) {
      // 1vest answered the value passed on: the section is to confirm again, with its answer
      // and the adviser's correction made meanwhile, if any (D2 v212 5).
      const reportId = str(l.after.reportId)
      const s2 = reportId ? checking.get(reportId) : undefined
      const sv = s2 ? views.get(s2) : undefined
      if (!sv || !s2 || !reportId) continue
      checking.delete(reportId)
      const st = staged.get(s2)
      sv.state = 'to_confirm'
      sv.confirmedAt = null
      sv.pending = null
      sv.pendingAt = null
      sv.pendingBy = null
      sv.pendingText = null
      sv.onevest = {
        outcome: l.action === REGISTRY_RETAINED ? 'retained' : 'corrected',
        text: l.reason,
        at: l.at,
      }
      if (st?.kind === 'corrected') sv.corrected = { at: st.l.at, by: by(st.l.actor) }
      staged.delete(s2)
    } else if (l.action === REPORT_ANSWERED && v && section && v.report) {
      staged.set(section, { kind: 'answered', l })
      v.pending = 'answered'
      v.pendingAt = l.at
      v.pendingBy = by(l.actor)
      v.pendingText = String(l.after.text ?? '')
    } else if (l.action === REPORT_RESENT) {
      const sent = Array.isArray(l.after.sections) ? l.after.sections.filter(isSection) : []
      for (const s of sent) {
        const sv = views.get(s)
        if (!sv) continue
        const st = staged.get(s)
        sv.state = 'to_confirm'
        sv.confirmedAt = null
        sv.transmittedAt = null
        sv.pending = null
        sv.pendingAt = null
        sv.pendingBy = null
        sv.pendingText = null
        if (st?.kind === 'answered')
          sv.answer = { text: String(st.l.after.text ?? ''), at: st.l.at, by: by(st.l.actor) }
        else sv.corrected = { at: l.at, by: by(l.actor) }
        staged.delete(s)
      }
    } else {
      const changed = changedSection(l)
      const cv = changed ? views.get(changed) : undefined
      if (!cv || !changed) continue
      if (since) {
        // An update's section the adviser changed: to confirm, with when and by whom.
        if (cv.state === 'unchanged' || cv.state === 'confirmed') cv.state = 'to_confirm'
        cv.changedAt = l.at
        cv.changedBy = by(l.actor)
      } else if (cv.state === 'confirmed') {
        // A section he confirmed, changed since: what he signs is shown to him again.
        cv.state = 'to_confirm'
        cv.confirmedAt = null
        cv.changedAt = l.at
        cv.changedBy = by(l.actor)
      }
      // A correction of a reported section waits for « Renvoyer »; it withdraws an answer kept
      // (D2 v219 1: « Votre réponse sera retirée »).
      if (cv.report && (cv.state === 'reported' || cv.state === 'checking')) {
        staged.set(changed, { kind: 'corrected', l })
        cv.pending = 'corrected'
        cv.pendingAt = l.at
        cv.pendingBy = by(l.actor)
        cv.pendingText = null
      }
    }
  }
  return COMPANY_SECTIONS.map((k) => views.get(k) as AdviserSectionView)
}

/** The documents' contents: their versions change when what they print does. */
async function documentInputs(db: Database | Tx, w: Pick<Writer, 'rights' | 'now'>, r: Reached) {
  const tax = await getEntityTax(db as Database, w.rights, { holder: r.holderId }, w.now)
  const owners = await ownersDeclaration(db, r.holderId, w.now)
  const taxView = tax.ok
    ? {
        residences: tax.value.residences,
        answers: tax.value.answers,
        taxStatus: tax.value.taxStatus,
        controlling: tax.value.controlling,
      }
    : null
  const version = (v: unknown) =>
    createHash('sha256').update(JSON.stringify(v)).digest('hex').slice(0, 32)
  return {
    tax: taxView,
    owners,
    versions: {
      beneficial_owners_declaration: version({ owners, name: r.name }),
      tax_self_certification: version({ taxView, name: r.name }),
    } as Record<CompanyDocument, string>,
  }
}

/** The signer's office as the current identity block's register officers give it. */
function officeOf(
  versions: { kind: string; data: unknown; supersededAt: Date | null }[],
  personId: string,
) {
  const identity = versions.find((v) => v.kind === 'identity' && v.supersededAt === null)
  const raw = (identity?.data as Record<string, unknown> | undefined)?.officers
  if (!Array.isArray(raw)) return null
  const o = raw.find(
    (x): x is { personId: string; role: string } =>
      Boolean(x) &&
      typeof x === 'object' &&
      (x as { personId?: unknown }).personId === personId &&
      typeof (x as { role?: unknown }).role === 'string',
  )
  return o?.role ?? null
}

/**
 * Where a section's « Avant » stands (D1 2 d, 5 b; D1 (suite) v70 2 a): corrected after his
 * report, by the adviser or by 1vest, as it stood then; changed in an update, as 1vest
 * approved it (`approved`). Null: no « Avant ». Pure.
 */
export function beforeFrom(
  s: Pick<CompanySectionView, 'corrected' | 'onevest' | 'report' | 'changedAt'>,
  since: Date | null,
) {
  const fixed = Boolean(s.corrected || s.onevest?.outcome === 'corrected')
  const at = fixed && s.report ? s.report.at : since && s.changedAt ? since : null
  return at ? { at, approved: !fixed } : null
}

/** The latest approval of a file before a moment: the one an update started from. */
async function approvalBefore(db: Database | Tx, fileId: string, at: Date) {
  const [line] = await db
    .select({ at: t.timelineEvent.occurredAt })
    .from(t.timelineEvent)
    .where(
      and(
        eq(t.timelineEvent.subjectType, 'investor_file'),
        eq(t.timelineEvent.subjectId, fileId),
        // An approval, never a cancelled update's return to `approved` (`UPDATE_CANCELLED`).
        eq(t.timelineEvent.action, 'file.approved'),
        lte(t.timelineEvent.occurredAt, at),
      ),
    )
    .orderBy(desc(t.timelineEvent.occurredAt))
    .limit(1)
  return line?.at ?? null
}

/** The beneficial owners' row of the registers (`files/registers.ts`), as the review shows it. */
async function beneficialOwnersOf(db: Database | Tx, now: Date, r: Reached) {
  const { latestCheck, previewRegisters } = await import('../files/registers')
  const stored = await latestCheck(db, r.file.id)
  const check = stored
    ? { consultedAt: stored.consultedAt, found: stored.found, rows: stored.rows as RegisterRow[] }
    : await previewRegisters(db, now, { id: r.file.id, holderId: r.holderId })
  if (!check?.found) return null
  const row = check.rows.find((x) => x.element === 'beneficial_owners')
  if (!row) return null
  const named = (v: RegisterRow['registered']) =>
    Array.isArray(v)
      ? v.flatMap((p) => ('name' in p && p.name ? [{ personId: p.personId, name: p.name }] : []))
      : []
  const listed = named(row.registered)
  const names = listed.map((p) => p.name)
  const same = row.result === 'same'
  if (same) return { consultedAt: check.consultedAt, same, names, registered: [], declared: [] }
  // A difference (D1 (suite) v70 5 a): each side's people, with the share of the capital it gives.
  const declared = named(row.declared)
  const ids = [...listed, ...declared].map((p) => p.personId)
  const shares = ids.length
    ? await db
        .select({
          personId: t.registerBeneficialOwner.personId,
          bp: t.registerBeneficialOwner.percentageBp,
        })
        .from(t.registerBeneficialOwner)
        .where(
          and(
            eq(t.registerBeneficialOwner.organisationId, r.organisationId),
            inArray(t.registerBeneficialOwner.personId, ids),
          ),
        )
    : []
  const [block] = await db
    .select({ data: t.fileBlock.data })
    .from(t.fileBlock)
    .where(
      and(
        eq(t.fileBlock.investorFileId, r.file.id),
        eq(t.fileBlock.kind, 'beneficial_owners'),
        isNull(t.fileBlock.supersededAt),
      ),
    )
    .orderBy(desc(t.fileBlock.createdAt))
    .limit(1)
  const held = (block?.data as { owners?: unknown } | undefined)?.owners
  const owners = (Array.isArray(held) ? held : []) as {
    personId?: unknown
    percentageBp?: unknown
  }[]
  const bpOf = (n: unknown) => (Number.isInteger(n) ? (n as number) : null)
  const civilities = declared.length
    ? await db
        .select({ id: t.person.id, civility: t.person.civility })
        .from(t.person)
        .where(
          inArray(
            t.person.id,
            declared.map((p) => p.personId),
          ),
        )
    : []
  return {
    consultedAt: check.consultedAt,
    same,
    names,
    registered: listed.map((p) => ({
      name: p.name,
      percentageBp: bpOf(shares.find((x) => x.personId === p.personId)?.bp),
    })),
    declared: declared.map((p) => ({
      name: p.name,
      percentageBp: bpOf(owners.find((o) => o.personId === p.personId)?.percentageBp),
      civility: civilities.find((c) => c.id === p.personId)?.civility ?? null,
    })),
  }
}

async function view(
  db: Database | Tx,
  w: Pick<Writer, 'rights' | 'now'>,
  r: Reached & { signer: NonNullable<Awaited<ReturnType<typeof signerOf>>> },
): Promise<CompanyReview> {
  const lines = await linesOf(db, r.file.id)
  const open = await openUpdate(db, r.file)
  // An update he confirmed, in 1vest's review: still read from its opening (D1 (suite) v70 6 a).
  // Its sending clears the approval (`submitLocked`): the update says the one it started from.
  const sent = open ? null : await sentUpdate(db, r.file)
  const since = (r.file.approvedAt && open ? open.since : null) ?? sent?.since ?? null
  const approvedBefore = since ? await approvalBefore(db, r.file.id, since) : null
  const closed = await approvedUpdate(db, r.file)
  const versions = await blockVersions(db, r.file.id)
  const named = await names(db, [
    ...lines.map((l) => l.actor),
    r.file.sentBy,
    ...versions.map((v) => v.enteredBy),
  ])
  const name = (id: string | null) => (id ? { userId: id, name: named.get(id) ?? '' } : null)
  const sections = sectionStates(lines, named, since).map(
    ({ pending: _, pendingAt: __, pendingBy: ___, pendingText: ____, ...s }) => {
      if (s.state !== 'to_confirm') return { ...s, before: null }
      const from = beforeFrom(s, since)
      return {
        ...s,
        before: from ? sectionBefore(versions, s.key, from.at, name, from.approved) : null,
      }
    },
  )
  const inputs = await documentInputs(db, w, r)
  const fromNow = (l: Line) => !since || l.at.getTime() >= since.getTime()
  const documents = COMPANY_DOCUMENTS.map((key) => {
    const read = [...lines]
      .reverse()
      .find(
        (l) =>
          l.action === DOCUMENT_READ &&
          l.after.document === key &&
          l.after.version === inputs.versions[key] &&
          l.actor === w.rights.userId &&
          fromNow(l),
      )
    return { key, version: inputs.versions[key], readAt: read?.at ?? null }
  })
  const signedLine = [...lines]
    .reverse()
    .find(
      (l) =>
        (l.action === 'file.confirmed_by_holder' || l.action === UPDATE_CONFIRMED) && fromNow(l),
    )
  const signed = signedLine
    ? {
        at: signedLine.at,
        method: (signedLine.after.method === 'face_id' ? 'face_id' : 'email_code') as
          | 'email_code'
          | 'face_id',
      }
    : null
  const changed = sections.filter((s) => s.changedAt !== null).map((s) => s.key)
  const signs = since
    ? changed.some((s) => (Object.values(DOCUMENT_SECTION) as string[]).includes(s))
    : true
  const shown = since ? sections.filter((s) => s.state !== 'unchanged') : sections
  const needed = since
    ? documents.filter((d) => changed.includes(DOCUMENT_SECTION[d.key]))
    : documents
  const lockOf = (): CompanyReview['lock'] => {
    if (!(SUBMITTABLE as readonly string[]).includes(r.file.status)) return 'status'
    if (since && changed.length === 0) return 'status'
    if (shown.some((s) => s.state === 'reported' || s.state === 'checking')) return 'reports'
    // An update's change is confirmed with its box (5 b), the file's sections one by one (2 e).
    if (!since && shown.some((s) => s.state !== 'confirmed')) return 'sections'
    if (signs && needed.some((d) => !d.readAt)) return 'documents'
    return null
  }
  return {
    holderId: r.holderId,
    fileId: r.file.id,
    name: r.name,
    registrationNumber: r.registrationNumber,
    status: r.file.status,
    sentAt: r.file.sentToHolderAt,
    approvedAt: r.file.approvedAt,
    preparedBy: r.file.sentBy
      ? { userId: r.file.sentBy, name: named.get(r.file.sentBy) ?? '' }
      : null,
    signer: {
      personId: r.signer.personId,
      name: r.signer.name,
      role: r.signer.role as 'legal_representative' | 'authorised_signatory',
      powersAcceptedAt: r.signer.powersAcceptedAt,
      office: officeOf(versions, r.signer.personId),
    },
    beneficialOwners: await beneficialOwnersOf(db, w.now, r),
    update: since ? { openedAt: since, signs, approvedAt: approvedBefore } : null,
    updateApproved: closed
      ? {
          at: r.file.approvedAt as Date,
          sections: sectionStates(lines, named, closed.since)
            .filter((s) => s.changedAt !== null)
            .map((s) => s.key),
        }
      : null,
    sections,
    documents,
    signed,
    extract: await extractView(db, versions, r.file.id),
    lock: lockOf(),
  }
}

/** `GET /v1/investor/holders/{id}/company-file`: the company's file, to its representative. */
export async function getCompanyReview(
  db: Database,
  w: Writer,
  holderId: string,
): Promise<Outcome<CompanyReview>> {
  const r = await representative(db, w, holderId)
  if (!r.ok) return r
  return ok(await view(db, w, r.value))
}

/** The adviser's side (D2 v212): his firm's company, the file he may fill. */
async function adviserReached(db: Database | Tx, w: Writer, holderId: string) {
  if (w.rights.audience !== 'partner') return notFound()
  const c = await company(db, holderId)
  if (!c) return notFound()
  const reached = await reach(db as Database, w.rights, { holder: holderId })
  if (!reached.ok) return reached
  const file = await currentFile(db, holderId)
  if (!file) return notFound()
  const fill = await authorize(db as Database, w.rights, 'file.fill', {
    kind: 'investor_file',
    id: file.id,
  })
  if (!fill.allowed) return forbidden()
  return ok({ ...c, holderId, file })
}

export type AdviserCompanyReview = {
  holderId: string
  fileId: string
  /** The company's name, and who signs for it (« au titre de la présidence », D2 v212 1). */
  company: string
  /**
   * `clientId`: his own client record in the company's firm, under which its file's steps open
   * (« Corriger », PAR-26-aide 20 a); null when he is none of the firm's clients.
   */
  signer: { name: string; office: string | null; clientId: string | null } | null
  /**
   * The household that holds the company in its firm, if any: where its steps open when its
   * signer is none of the firm's clients (D2 v219 3, « Clients › Foyer … › société › étape »).
   */
  householdId: string | null
  /** The file's status: with its representative while a draft sent to him (`sentAt`). */
  status: InvestorFile['status']
  sentAt: Date | null
  /** The last « Renvoyer » (« Renvoyé le … », D2 v212 3 b, v220 4). */
  resentAt: Date | null
  /**
   * What the last « Renvoyer » sent (D2 v220 4): « Renvoyé à … : 1 bloc corrigé, 1 réponse sans
   * correction » on the toast, and PAR-21's line « … après votre réponse » when answers only left.
   */
  resentWhat: { corrected: number; answered: number } | null
  /**
   * Whether the open reports are the caller's to answer (D2 v212 6): he prepared and sent the
   * file, or, that adviser gone, he is the client's lead adviser. Another adviser of the firm reads.
   */
  mine: boolean
  /**
   * `before` (3, `iv-compare`): a reported section corrected since, as it stood at the report;
   * null otherwise.
   */
  sections: (AdviserSectionView & { before: SectionBefore | null })[]
  /**
   * « Renvoyer à … » opens once every reported section is corrected or answered (D2 2); a section
   * under 1vest's check is not sent back: 1vest's answer returns it to the representative.
   */
  canResend: boolean
  reported: number
  /** The extract the identity's values were read on (« Lu sur l'extrait du registre du … »). */
  extract: CompanyExtractView | null
}

/**
 * What a « Renvoyer » line says it sent: its sections, the answered among them. Null for a line
 * written before the answers were counted, as the history names no count for it.
 */
export function resentWhatOf(after: unknown): { corrected: number; answered: number } | null {
  const a = (after ?? {}) as { sections?: unknown; answered?: unknown }
  if (!Array.isArray(a.sections) || !Array.isArray(a.answered)) return null
  return {
    corrected: Math.max(0, a.sections.length - a.answered.length),
    answered: a.answered.length,
  }
}

/** The person's own client record in the company's firm, if any. */
async function clientOf(db: Database, companyId: string, personId: string) {
  const [c] = await db
    .select({ firm: t.holder.adviserFirmId })
    .from(t.holder)
    .where(eq(t.holder.id, companyId))
  if (!c?.firm) return null
  const [own] = await db
    .select({ id: t.holder.id })
    .from(t.holder)
    .where(
      and(
        eq(t.holder.type, 'person'),
        eq(t.holder.personId, personId),
        eq(t.holder.adviserFirmId, c.firm),
      ),
    )
    // The first made, as `addresseeOf` takes the client's lead adviser.
    .orderBy(asc(t.holder.createdAt), asc(t.holder.id))
    .limit(1)
  return own?.id ?? null
}

/** `GET /v1/partner/holders/{id}/company-file/reports`: the reports, as the adviser answers them. */
export async function getCompanyReports(
  db: Database,
  w: Writer,
  holderId: string,
): Promise<Outcome<AdviserCompanyReview>> {
  const a = await adviserReached(db, w, holderId)
  if (!a.ok) return a
  const file = a.value.file
  const lines = await linesOf(db, file.id)
  const open = await openUpdate(db, file)
  const since = file.approvedAt && open ? open.since : null
  const versions = await blockVersions(db, file.id)
  const named = await names(db, [...lines.map((l) => l.actor), ...versions.map((v) => v.enteredBy)])
  const name = (id: string | null) => (id ? { userId: id, name: named.get(id) ?? '' } : null)
  const sections = sectionStates(lines, named, since).map((s) => ({
    ...s,
    // What he corrected since the report, against the section as it stood then (D2 v212 3).
    before:
      s.state === 'reported' && s.pending === 'corrected' && s.report
        ? sectionBefore(versions, s.key, s.report.at, name, false)
        : null,
  }))
  const signer = await signerOf(db, holderId, a.value.organisationId, w.now)
  const resent = [...lines].reverse().find((l) => l.action === REPORT_RESENT)
  const reported = sections.filter((s) => s.state === 'reported')
  const to = await addresseeOf(db, holderId, file)
  const [held] = await db
    .select({ householdId: t.holder.householdId })
    .from(t.holder)
    .where(eq(t.holder.id, holderId))
  return ok({
    holderId,
    fileId: file.id,
    company: a.value.name,
    householdId: held?.householdId ?? null,
    signer: signer
      ? {
          name: signer.name,
          office: officeOf(versions, signer.personId),
          clientId: await clientOf(db, holderId, signer.personId),
        }
      : null,
    status: file.status,
    sentAt: file.sentToHolderAt,
    resentAt: resent?.at ?? null,
    resentWhat: resent ? resentWhatOf(resent.after) : null,
    mine: to.userId === w.rights.userId,
    sections,
    reported: reported.length,
    canResend: reported.length > 0 && reported.every((s) => s.pending !== null),
    extract: await extractView(db, versions, file.id),
  })
}

/** A company's file with reports the caller answers (D2 v212 1): « Erreur signalée par … ». */
export type CompanyReportLine = {
  holderId: string
  fileId: string
  company: string
  /** Who reported: the company's signer. */
  by: string
  sections: CompanySection[]
  /** The first open report. */
  at: Date
  /** The adviser's page that holds the company's line, where its panel opens (D2 v217). */
  page: string | null
  /**
   * Who answers it (D2 v219 5): the adviser who prepared the file, else the referent; `mine`
   * when that is the caller.
   */
  assignee: { userId: string | null; name: string; mine: boolean }
}

/**
 * `?scope=` of `GET company-reports`: `mine` or `firm`, none for the caller's default; anything
 * else is refused (`invalid`), never read as the firm's.
 */
export function reportScope(value: string | null): { scope?: 'mine' | 'firm' } | null {
  if (value === null) return {}
  return value === 'mine' || value === 'firm' ? { scope: value } : null
}

/**
 * `GET /v1/partner/company-reports`: the firm's companies whose file holds a report the caller
 * answers (D2 v212 1, 6; v219 2, 5): PAR-26's « Erreurs signalées dans un dossier de société »,
 * the home's « Ce qui attend … » and the menu's count, in the caller's scope. A report already corrected or answered stays his until « Renvoyer »; one
 * passed to 1vest is 1vest's. Only holders he reads, only files with their representative.
 */
export async function listCompanyReports(
  db: Database,
  rights: Rights,
  input: { scope?: 'mine' | 'firm'; now?: Date } = {},
): Promise<CompanyReportLine[]> {
  const now = input.now ?? new Date()
  const firms = rights.firms.map((f) => f.adviserFirmId)
  if (rights.audience !== 'partner' || firms.length === 0) return []
  // PAR-10's scope (D2 v219 5, « Ce qui attend le cabinet »): the firm's reports, each with whom
  // it waits on; else the caller's own.
  // (`reads/dashboard`'s default: a firm head sees the firm.)
  const scope = input.scope ?? (rights.firms.some((m) => m.role === 'firm_admin') ? 'firm' : 'mine')
  const candidates = await db
    .selectDistinct({ holderId: t.timelineEvent.holderId })
    .from(t.timelineEvent)
    .innerJoin(t.holder, eq(t.holder.id, t.timelineEvent.holderId))
    .where(
      and(
        eq(t.timelineEvent.subjectType, 'investor_file'),
        eq(t.timelineEvent.action, SECTION_REPORTED),
        eq(t.holder.type, 'legal_entity'),
        inArray(t.holder.adviserFirmId, firms),
        // A guided journey's display filter (PRD 6.2), as the dashboard and PAR-26 apply it.
        visible([t.holder.visitorId]),
      ),
    )
  const found: CompanyReportLine[] = []
  for (const { holderId } of candidates) {
    if (!holderId) continue
    const read = await authorize(db, rights, 'holder.read', { kind: 'holder', id: holderId })
    if (!read.allowed) continue
    const c = await company(db, holderId)
    const file = await currentFile(db, holderId)
    if (!c || !file?.sentToHolderAt || !(SUBMITTABLE as readonly string[]).includes(file.status))
      continue
    const lines = await linesOf(db, file.id)
    const open = await openUpdate(db, file)
    const since = file.approvedAt && open ? open.since : null
    const reported = sectionStates(lines, new Map(), since).filter((s) => s.state === 'reported')
    if (reported.length === 0) continue
    const to = await addresseeOf(db, holderId, file)
    if (scope === 'mine' && to.userId !== rights.userId) continue
    const signer = await signerOf(db, holderId, c.organisationId, now)
    const assignee = to.userId ? ((await names(db, [to.userId])).get(to.userId) ?? '') : ''
    found.push({
      holderId,
      fileId: file.id,
      company: c.name,
      by: signer?.name ?? '',
      sections: reported.map((s) => s.key),
      at: new Date(Math.min(...reported.map((s) => s.report?.at.getTime() ?? now.getTime()))),
      page: to.page,
      assignee: { userId: to.userId, name: assignee, mine: to.userId === rights.userId },
    })
  }
  return found.sort((x, y) => x.at.getTime() - y.at.getTime())
}

/** `POST …/company-file/sections/{section}/confirm` (« Confirmer », D1 2 a). */
export async function confirmCompanySection(
  db: Database,
  w: Writer,
  holderId: string,
  section: unknown,
): Promise<Outcome<CompanyReview>> {
  if (!isSection(section)) return notFound()
  const r = await representative(db, w, holderId)
  if (!r.ok) return r
  return atomically(db, async (tx) => {
    const file = await lock(tx, r.value.file.id)
    const reached = { ...r.value, file }
    if (!(SUBMITTABLE as readonly string[]).includes(file.status)) return wrongStatus(file.status)
    const before = await view(tx, w, reached)
    // An update is confirmed whole, with its box (D1 5 b): not section by section.
    if (before.update) return wrongStatus('update')
    const s = before.sections.find((x) => x.key === section)
    if (s?.state !== 'to_confirm') return wrongStatus(s?.state ?? 'unknown')
    await record(tx, w, {
      subjectType: 'investor_file',
      subjectId: file.id,
      holderId,
      action: SECTION_CONFIRMED,
      after: { section },
    })
    return ok(await view(tx, w, reached))
  })
}

/**
 * The adviser the report goes to (D2 v212 6): who prepared and sent the file, while a member of the
 * company's firm; else the client's lead adviser (the referent of the representative's own holder
 * in the firm, else the company's).
 */
async function addresseeOf(tx: Database | Tx, holderId: string, file: InvestorFile) {
  const [h] = await tx
    .select({ firm: t.holder.adviserFirmId, referent: t.holder.referentAdviserId })
    .from(t.holder)
    .where(eq(t.holder.id, holderId))
  if (!h?.firm) return { userId: null, page: null }
  const member = async (userId: string | null) => {
    if (!userId) return null
    const [m] = await tx
      .select({ userId: t.firmMembership.userId })
      .from(t.firmMembership)
      .where(
        and(
          eq(t.firmMembership.userId, userId),
          eq(t.firmMembership.adviserFirmId, h.firm as string),
          isNull(t.firmMembership.revokedAt),
        ),
      )
    return m?.userId ?? null
  }
  // The client's lead adviser: the referent of a representative's own holder in the firm.
  const persons = [...((await representatives(tx, [holderId])).get(holderId) ?? [])]
  const [own] = persons.length
    ? await tx
        .select({ referent: t.holder.referentAdviserId })
        .from(t.holder)
        .where(
          and(
            eq(t.holder.type, 'person'),
            inArray(t.holder.personId, persons),
            eq(t.holder.adviserFirmId, h.firm),
          ),
        )
        .orderBy(t.holder.createdAt, t.holder.id)
    : []
  const userId =
    (await member(file.sentBy)) ??
    (await member(own?.referent ?? null)) ??
    (await member(h.referent)) ??
    null
  // The adviser's page that holds the company's line (D2 v217, #1307), where its file opens.
  const page = (await entityPages(tx, [holderId])).get(holderId) ?? null
  return { userId, page }
}

/**
 * `POST …/company-file/reports` (« Signaler une erreur à … », D1 2 b): the section, the value
 * (`field`, its label's key), what is exact, and a piece of the representative's, optional. A
 * line on the file the adviser reads, his notification (names only, foundations 12), and the
 * reminders held until he answers.
 */
export async function reportCompanySection(
  db: Database,
  w: Writer,
  holderId: string,
  input: Record<string, unknown>,
): Promise<Outcome<CompanyReview>> {
  const r = await representative(db, w, holderId)
  if (!r.ok) return r
  const fields: Record<string, string> = {}
  if (!isSection(input.section)) fields.section = 'invalid'
  if (typeof input.field !== 'string' || !FIELD.test(input.field)) fields.field = 'invalid'
  const text = typeof input.text === 'string' ? input.text.trim() : ''
  if (!text) fields.text = 'required'
  else if (text.length > REPORT_MAX) fields.text = 'too_long'
  const documentId = input.documentId ?? null
  if (documentId !== null && (typeof documentId !== 'string' || !UUID.test(documentId)))
    fields.documentId = 'invalid'
  if (Object.keys(fields).length) return invalid(fields)
  if (typeof documentId === 'string') {
    // His own piece, dropped on this company's file: nothing of another holder's.
    const [doc] = await db
      .select({ id: t.document.id })
      .from(t.document)
      .where(
        and(
          eq(t.document.id, documentId),
          eq(t.document.holderId, holderId),
          eq(t.document.uploadedBy, w.rights.userId),
        ),
      )
    if (!doc) return invalid({ documentId: 'unknown' })
  }
  const section = input.section as CompanySection
  return atomically(db, async (tx) => {
    const file = await lock(tx, r.value.file.id)
    const reached = { ...r.value, file }
    if (!(SUBMITTABLE as readonly string[]).includes(file.status)) return wrongStatus(file.status)
    const before = await view(tx, w, reached)
    const s = before.sections.find((x) => x.key === section)
    if (!s || (s.state !== 'to_confirm' && s.state !== 'confirmed')) {
      return wrongStatus(s?.state ?? 'unknown')
    }
    await record(tx, w, {
      subjectType: 'investor_file',
      subjectId: file.id,
      holderId,
      action: SECTION_REPORTED,
      after: { section, field: input.field, text, documentId },
    })
    const to = await addresseeOf(tx, holderId, file)
    if (to.userId) {
      await notify(tx, w, [to.userId], {
        code: 'COMPANY_FILE_REPORTED',
        subjectType: 'investor_file',
        subjectId: file.id,
        // « Voir et corriger » (D2 v212 1): the page's panel on the company.
        target: to.page ? `${to.page}?signalement=${holderId}` : '/clients',
        params: { client: r.value.signer.name, company: r.value.name },
      })
    }
    return ok(await view(tx, w, reached))
  })
}

/** `POST …/company-file/documents/{document}/read`: read in the viewer, as it stands (D1 3 b). */
export async function readCompanyDocument(
  db: Database,
  w: Writer,
  holderId: string,
  document: unknown,
  version?: unknown,
): Promise<Outcome<CompanyReview>> {
  if (!isDocument(document)) return notFound()
  const r = await representative(db, w, holderId)
  if (!r.ok) return r
  const inputs = await documentInputs(db, w, r.value)
  // The version the viewer showed: a document the file changed since is not the one he read.
  if (version !== undefined && version !== inputs.versions[document])
    return invalid({ version: 'changed' })
  // Read once a version: the viewer opened again writes nothing more.
  const already = (await view(db, w, r.value)).documents.some(
    (d) => d.key === document && d.version === inputs.versions[document] && d.readAt,
  )
  if (already) return ok(await view(db, w, r.value))
  return atomically(db, async (tx) => {
    await record(tx, w, {
      subjectType: 'investor_file',
      subjectId: r.value.file.id,
      holderId,
      action: DOCUMENT_READ,
      after: { document, version: inputs.versions[document] },
      staffOnly: true,
    })
    return ok(await view(tx, w, r.value))
  })
}

async function localeOf(db: Database | Tx, userId: string) {
  const [u] = await db
    .select({ locale: t.appUser.locale })
    .from(t.appUser)
    .where(eq(t.appUser.id, userId))
  return u?.locale === 'en' ? ('en' as const) : ('fr' as const)
}

async function render(
  document: CompanyDocument,
  r: Reached,
  inputs: Awaited<ReturnType<typeof documentInputs>>,
  locale: 'fr' | 'en',
  at: Date,
  signed: { name: string; at: Date; role?: 'legal_representative' | 'authorised_signatory' } | null,
) {
  if (document === 'tax_self_certification') {
    if (!inputs.tax) return null
    return renderTaxForm({ entity: r.name, view: inputs.tax, locale, at, signed })
  }
  return renderOwnersDeclaration({ entity: r.name, owners: inputs.owners, locale, at, signed })
}

/**
 * `GET …/company-file/documents/{document}`: the document as it stands, or as it was signed (the
 * piece itself, never a new rendering), for the kit's viewer.
 */
export async function companyDocumentPdf(
  db: Database,
  w: Writer,
  holderId: string,
  document: unknown,
  storage?: Storage | null,
): Promise<Outcome<{ bytes: Uint8Array; title: string }>> {
  if (!isDocument(document)) return notFound()
  const r = await representative(db, w, holderId)
  if (!r.ok) return r
  if (storage) {
    const [signed] = await db
      .select({ storageKey: t.document.storageKey, title: t.document.title })
      .from(t.document)
      .where(
        and(
          eq(t.document.holderId, holderId),
          eq(t.document.investorFileId, r.value.file.id),
          eq(t.document.category, document),
          eq(t.document.source, 'generated'),
        ),
      )
      .orderBy(sql`${t.document.createdAt} desc`)
      .limit(1)
    const bytes = signed?.storageKey ? await storage.read(signed.storageKey) : null
    const current = await view(db, w, r.value)
    if (signed && bytes && current.signed)
      return ok({ bytes: new Uint8Array(bytes), title: signed.title })
  }
  const inputs = await documentInputs(db, w, r.value)
  const out = await render(
    document,
    r.value,
    inputs,
    await localeOf(db, w.rights.userId),
    w.now,
    null,
  )
  if (!out) return wrongStatus('tax_unanswered')
  return ok({ bytes: out.bytes, title: out.title })
}

/** `POST …/company-file/code`: the code, by e-mail, once the signature is open (D1 3 b, 5 b). */
export async function requestCompanyCode(
  db: Database,
  w: Writer,
  holderId: string,
  secret: string,
): Promise<Outcome<{ to: string; expiresAt: Date; code: string }>> {
  const r = await representative(db, w, holderId)
  if (!r.ok) return r
  const current = await view(db, w, r.value)
  if (current.lock) return gateClosed(current.lock)
  const file = r.value.file
  return atomically(db, async (tx) => {
    const [asked] = await tx
      .select({ n: sql<number>`count(*)::int` })
      .from(t.signatureCode)
      .where(
        and(
          eq(t.signatureCode.investorFileId, file.id),
          eq(t.signatureCode.userId, w.rights.userId),
          sql`${t.signatureCode.createdAt} > ${new Date(w.now.getTime() - 3_600_000)}`,
        ),
      )
    if ((asked?.n ?? 0) >= CODES_PER_ORDER_PER_HOUR) return tooMany()
    const [user] = await tx
      .select({ email: t.appUser.email, locale: t.appUser.locale })
      .from(t.appUser)
      .where(eq(t.appUser.id, w.rights.userId))
    if (!user) return notFound()
    const id = randomUUID()
    const code = newCode()
    const expiresAt = new Date(w.now.getTime() + CODE_VALID_MINUTES * 60_000)
    await spendCodes(tx, w.now, { investorFileId: file.id }, 'file', w.rights.userId)
    await tx.insert(t.signatureCode).values({
      id,
      investorFileId: file.id,
      userId: w.rights.userId,
      purpose: 'file',
      codeHash: digest(secret, 'code', `${COMPANY_ACT}:${id}:${code}`),
      expiresAt,
      createdAt: w.now,
    })
    await tx.insert(t.outboxMessage).values({
      channel: 'email',
      recipientUserId: w.rights.userId,
      recipientAddress: user.email,
      template: 'signature-code',
      persona: personaOf(user.email),
      sendingApp: 'investor',
      params: {
        locale: user.locale,
        requestedAt: w.now.toISOString(),
        validMinutes: String(CODE_VALID_MINUTES),
        mode: 'file',
        sealed: seal(secret, { code }),
      },
      createdAt: w.now,
    })
    await record(tx, w, {
      subjectType: 'investor_file',
      subjectId: file.id,
      holderId,
      action: 'file.confirmation_code_sent',
      after: { expiresAt: expiresAt.toISOString() },
      staffOnly: true,
    })
    return ok({ to: maskAddress(user.email), expiresAt, code })
  })
}

/**
 * `POST …/company-file/sign` (« Signer pour la société », D1 3; « Confirmer avec un code », 5 b):
 * checks the code (a wrong one counts an attempt) or Face ID, then, in one transaction, files each
 * document signed as it stands with its own signature row and line, and submits the file (an
 * update goes to review). An update that touches neither document is confirmed, not signed.
 */
export async function signCompanyFile(
  db: Database,
  w: Writer,
  storage: Storage | null,
  holderId: string,
  how: Confirmation & { confirmed?: unknown },
  secret: string,
  provider?: ScreeningProvider,
): Promise<Outcome<CompanyReview>> {
  const r = await representative(db, w, holderId)
  if (!r.ok) return r
  const pre = await view(db, w, r.value)
  if (pre.lock) return gateClosed(pre.lock)
  // The update's box (« Je confirme ce changement … »), or the signature's.
  if (how.confirmed !== true) return invalid({ confirmed: 'required' })
  const signing = pre.update ? pre.update.signs : true
  if (signing && !storage) return invalid({ storage: 'unavailable' })
  const checked = await checkConfirmation(
    db,
    w,
    { investorFileId: r.value.file.id },
    'file',
    how,
    secret,
    how.method === 'face_id' ? 'signature' : COMPANY_ACT,
  )
  if (!checked.ok) return checked
  const inputs = await documentInputs(db, w, r.value)
  const locale = await localeOf(db, w.rights.userId)
  const method = how.method === 'face_id' ? ('face_id' as const) : ('email_code' as const)
  const changed = pre.sections.filter((s) => s.changedAt).map((s) => s.key)
  const docs = signing
    ? COMPANY_DOCUMENTS.filter((d) => !pre.update || changed.includes(DOCUMENT_SECTION[d]))
    : []
  return askedOutside(provider ?? DEMO_PROVIDER, (asked) =>
    atomically(db, async (tx) => {
      const file = await lock(tx, r.value.file.id)
      const reached = { ...r.value, file }
      const now = await view(tx, w, reached)
      if (now.lock) return gateClosed(now.lock)
      // What was read is what is signed: a document changed since is read again.
      if (now.documents.some((d, i) => d.version !== pre.documents[i]?.version)) {
        return wrongStatus('changed')
      }
      await consumeConfirmation(tx, checked.value, w.now)
      for (const d of docs) {
        const out = await render(d, reached, inputs, locale, w.now, {
          name: r.value.signer.name,
          at: w.now,
          role: r.value.signer.role as 'legal_representative' | 'authorised_signatory',
        })
        if (!out || !storage) return wrongStatus('tax_unanswered')
        const documentId = randomUUID()
        const storageKey = `holders/${holderId}/${documentId}`
        await storage.write(storageKey, Buffer.from(out.bytes), 'application/pdf')
        await tx.insert(t.document).values({
          id: documentId,
          class: 'personal',
          category: d,
          title: out.title,
          holderId,
          investorFileId: file.id,
          language: locale,
          visibility: 'holder',
          storageKey,
          mimeType: 'application/pdf',
          sizeBytes: out.bytes.length,
          sha256: createHash('sha256').update(out.bytes).digest('hex'),
          pageCount: out.pages,
          source: 'generated',
          publishedAt: w.now,
          createdAt: w.now,
        })
        await tx.insert(t.signature).values({
          investorFileId: file.id,
          subject: d,
          signatoryUserId: w.rights.userId,
          signatoryPersonId: r.value.signer.personId,
          method,
          deviceId: method === 'face_id' ? (how.deviceId ?? null) : null,
          documentFingerprint: inputs.versions[d],
          signedAt: w.now,
        })
        // The file's item takes the signed piece, for 1vest's review.
        await tx
          .update(t.requirement)
          .set({
            status: 'received',
            documentId,
            decidedBy: null,
            decidedAt: null,
            updatedAt: w.now,
          })
          .where(
            and(
              eq(t.requirement.investorFileId, file.id),
              eq(t.requirement.kind, d),
              ne(t.requirement.status, 'expired'),
              ne(t.requirement.status, 'waived'),
            ),
          )
        await record(tx, w, {
          subjectType: 'investor_file',
          subjectId: file.id,
          holderId,
          action: DOCUMENT_SIGNED,
          after: {
            document: d,
            documentId,
            method,
            // Binding once 1vest accepted the signer's powers (the core on #1247).
            powersAccepted: r.value.signer.powersAcceptedAt !== null,
          },
        })
        await record(tx, w, {
          subjectType: 'document',
          subjectId: documentId,
          holderId,
          action: 'document.added',
          after: { category: d, investorFileId: file.id },
        })
      }
      const submitted = await submitLocked(tx, w, file, asked, 'company_review')
      if (!submitted.ok) return submitted
      // The holder's act, as a person's or an entity's (`files/update.ts` reads an update as sent
      // by it); an update confirmed with its box alone is said so too (D1 5 b).
      await record(tx, w, {
        subjectType: 'investor_file',
        subjectId: file.id,
        holderId,
        action: 'file.confirmed_by_holder',
        after: { method, signed: docs },
      })
      if (pre.update && !signing) {
        await record(tx, w, {
          subjectType: 'investor_file',
          subjectId: file.id,
          holderId,
          action: UPDATE_CONFIRMED,
          after: { method, sections: changed },
        })
      }
      const after = await lock(tx, file.id)
      return ok(await view(tx, w, { ...reached, file: after }))
    }),
  )
}

/**
 * `POST /v1/partner/holders/{id}/company-file/reports/{section}/answer` (« Répondre sans
 * corriger », D2 v212 4): a text, required; nothing changes in the file. It reaches the
 * representative with « Renvoyer ».
 */
export async function answerCompanyReport(
  db: Database,
  w: Writer,
  holderId: string,
  section: unknown,
  input: Record<string, unknown>,
): Promise<Outcome<AdviserCompanyReview>> {
  if (!isSection(section)) return notFound()
  const text = typeof input.text === 'string' ? input.text.trim() : ''
  if (!text) return invalid({ text: 'required' })
  if (text.length > REPORT_MAX) return invalid({ text: 'too_long' })
  const a = await adviserReached(db, w, holderId)
  if (!a.ok) return a
  const done = await atomically(db, async (tx) => {
    const file = await lock(tx, a.value.file.id)
    // Only a file with its representative: never a submitted or approved one (nor before its send).
    if (!(SUBMITTABLE as readonly string[]).includes(file.status) || !file.sentToHolderAt)
      return wrongStatus(file.status)
    const lines = await linesOf(tx, file.id)
    const open = await openUpdate(tx, file)
    const since = file.approvedAt && open ? open.since : null
    const s = sectionStates(lines, new Map(), since).find((x) => x.key === section)
    if (s?.state !== 'reported') return wrongStatus(s?.state ?? 'unknown')
    // Corrected, the block leaves with its correction (D2 v219 1): no answer over it.
    if (s.pending === 'corrected') return wrongStatus('corrected')
    await record(tx, w, {
      subjectType: 'investor_file',
      subjectId: file.id,
      holderId,
      action: REPORT_ANSWERED,
      after: { section, text },
    })
    return ok(null)
  })
  if (!done.ok) return done
  return getCompanyReports(db, w, holderId)
}

/**
 * `POST …/company-file/reports/resend` (« Renvoyer à … », D2 v212 3): every reported section
 * corrected or answered goes back at once; the representative confirms those again, his other
 * confirmations kept, and is told; his reminders resume. A section under 1vest's check is
 * 1vest's to send back, by its answer (`sectionStates`).
 */
export async function resendCompanyFile(
  db: Database,
  w: Writer,
  holderId: string,
): Promise<Outcome<AdviserCompanyReview>> {
  const a = await adviserReached(db, w, holderId)
  if (!a.ok) return a
  const done = await atomically(db, async (tx) => {
    const file = await lock(tx, a.value.file.id)
    // Only a file with its representative: never a submitted or approved one (nor before its send).
    if (!(SUBMITTABLE as readonly string[]).includes(file.status) || !file.sentToHolderAt)
      return wrongStatus(file.status)
    const lines = await linesOf(tx, file.id)
    const open = await openUpdate(tx, file)
    const since = file.approvedAt && open ? open.since : null
    const states = sectionStates(lines, new Map(), since)
    const reported = states.filter((s) => s.state === 'reported')
    if (reported.length && reported.some((s) => s.pending === null)) {
      return gateClosed('reports_open')
    }
    const sent = states.filter((s) => s.state === 'reported' && s.pending !== null)
    if (!sent.length) return gateClosed('nothing_to_send')
    await record(tx, w, {
      subjectType: 'investor_file',
      subjectId: file.id,
      holderId,
      action: REPORT_RESENT,
      // What left (D2 v219 4, « 1 bloc corrigé », « 1 réponse sans correction »).
      after: {
        sections: sent.map((s) => s.key),
        answered: sent.filter((s) => s.pending === 'answered').map((s) => s.key),
      },
    })
    const c = await company(tx, holderId)
    const signer = c ? await signerOf(tx, holderId, c.organisationId, w.now) : null
    const answers = sent.every((s) => s.pending === 'answered')
    if (signer && c) {
      const adviser = answers ? (await names(tx, [w.rights.userId])).get(w.rights.userId) : null
      const users = await tx
        .select({ id: t.appUser.id })
        .from(t.appUser)
        .where(
          and(
            eq(t.appUser.personId, signer.personId),
            eq(t.appUser.audience, 'investor'),
            isNull(t.appUser.disabledAt),
          ),
        )
      await notify(
        tx,
        w,
        users.map((u) => u.id),
        {
          // Answers alone (3 c): « … a répondu à votre signalement »; any correction: to confirm again.
          code: answers ? 'COMPANY_FILE_ANSWERED' : 'COMPANY_FILE_CORRECTED',
          subjectType: 'investor_file',
          subjectId: file.id,
          target: `/profil/societes/${holderId}`,
          // « Julien Abadie a répondu à votre signalement » (v70 3 a), on the in-app line only.
          params: adviser ? { company: c.name, adviser } : { company: c.name },
        },
      )
    }
    return ok(null)
  })
  if (!done.ok) return done
  return getCompanyReports(db, w, holderId)
}

/** The sections whose values the register gives, which a report of the register may name. */
const REGISTER_SECTIONS: readonly CompanySection[] = ['identity', 'people']

/**
 * `POST …/company-file/reports/{section}/transmit` (« Transmettre à 1vest », D2 v212 5): a
 * register's value the representative reports goes to 1vest as INV-62's report of the register
 * (« Signaler une erreur du registre », filled with his words and his proof, which the adviser may
 * change), with compliance's task. The section reads « En vérification chez 1vest » and the
 * signature waits until compliance closes the report (`registry-reports.ts`): the value kept, or
 * corrected; a piece it asks goes to the adviser.
 */
export async function transmitCompanyReport(
  db: Database,
  w: Writer,
  holderId: string,
  section: unknown,
  input: { lines?: unknown; text?: unknown; documentId?: unknown } = {},
): Promise<Outcome<AdviserCompanyReview>> {
  if (!isSection(section)) return notFound()
  const a = await adviserReached(db, w, holderId)
  if (!a.ok) return a
  const refused: Record<string, string> = {}
  const lines = Array.isArray(input.lines) ? [...new Set(input.lines)] : []
  if (!REGISTER_SECTIONS.includes(section)) refused.section = 'not_from_register'
  if (lines.length === 0) refused.lines = 'required'
  else if (!lines.every((l) => (REPORT_LINES as readonly unknown[]).includes(l)))
    refused.lines = 'unknown_choice'
  const typed = typeof input.text === 'string' ? input.text.trim() : null
  if (typed !== null && (!typed || typed.length > REPORT_MAX)) refused.text = 'invalid'
  if (
    input.documentId != null &&
    (typeof input.documentId !== 'string' || !UUID.test(input.documentId))
  )
    refused.documentId = 'invalid'
  if (Object.keys(refused).length) return invalid(refused)
  const done = await atomically(db, async (tx) => {
    const file = await lock(tx, a.value.file.id)
    if (!(SUBMITTABLE as readonly string[]).includes(file.status)) return wrongStatus(file.status)
    const lns = await linesOf(tx, file.id)
    const open = await openUpdate(tx, file)
    const since = file.approvedAt && open ? open.since : null
    const s = sectionStates(lns, new Map(), since).find((x) => x.key === section)
    if (s?.state !== 'reported' || !s.report) return wrongStatus(s?.state ?? 'unknown')
    // His words and his proof, unless the adviser changed them in the dialog.
    const text = typed ?? s.report.text
    const documentId =
      typeof input.documentId === 'string' ? input.documentId.toLowerCase() : s.report.documentId
    if (documentId) {
      const [doc] = await tx
        .select({ id: t.document.id })
        .from(t.document)
        .where(
          and(
            eq(t.document.id, documentId),
            eq(t.document.holderId, holderId),
            isNull(t.document.deletedAt),
            ne(t.document.visibility, 'staff_only'),
          ),
        )
      if (!doc) return invalid({ documentId: 'unknown_document' })
    }
    await record(tx, w, {
      subjectType: 'investor_file',
      subjectId: file.id,
      holderId,
      action: REGISTRY_REPORTED,
      after: { lines, documentId, section },
      reason: text,
    })
    // The report's id is its row's (`registry-reports.ts`), just written.
    const [report] = await tx
      .select({ id: t.timelineEvent.id })
      .from(t.timelineEvent)
      .where(
        and(
          eq(t.timelineEvent.subjectType, 'investor_file'),
          eq(t.timelineEvent.subjectId, file.id),
          eq(t.timelineEvent.action, REGISTRY_REPORTED),
        ),
      )
      .orderBy(desc(t.timelineEvent.seq))
      .limit(1)
    await record(tx, w, {
      subjectType: 'investor_file',
      subjectId: file.id,
      holderId,
      action: REPORT_TRANSMITTED,
      after: { section, reportId: report?.id ?? null },
    })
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
  return getCompanyReports(db, w, holderId)
}

/** One of the representative's companies (« Vos sociétés », D1 1 b; the home's line, 1 a). */
export type MyCompany = {
  holderId: string
  name: string
  fileId: string
  /**
   * `to_sign` (« À confirmer et signer »), `correction` (a correction to confirm), `update` (an
   * update to confirm), `in_review` (« En revue »), `up_to_date` (« À jour »).
   */
  state: 'to_sign' | 'correction' | 'update' | 'in_review' | 'up_to_date'
  preparedBy: string | null
  sentAt: Date | null
  approvedAt: Date | null
  /** When 1vest accepted his powers: his company's orders and units open to him from then on. */
  powersAcceptedAt: Date | null
  role: 'legal_representative' | 'authorised_signatory'
  /** His office (« vous en avez la présidence », D1 (suite) v64 1 b), as on the review. */
  office: string | null
  /** The update's changed sections, in order (« Extrait Kbis, saisi par … »). */
  changed: { section: CompanySection; at: Date; by: string }[]
  /**
   * What the profile's line says of the file (D1 (suite) v70 1 a to 2 a): the blocks corrected
   * since his report, to confirm again (who and when, the latest); answered without a change; the
   * values 1vest checks on the register; and when he signed, or confirmed an update.
   */
  corrected: { by: string; at: Date; blocks: number } | null
  answered: { by: string; at: Date; blocks: number; onevest: boolean } | null
  checking: number
  signedAt: Date | null
  updated: boolean
}

/** The latest of a list of dated facts, and how many there are; null for none. */
function latestOf<T extends { at: Date }>(list: T[]) {
  const last = [...list].sort((a, b) => a.at.getTime() - b.at.getTime()).at(-1)
  return last ? { last, count: list.length } : null
}

/** The profile's facts of the sections (`MyCompany`): corrected, answered, in 1vest's check. */
export function facts(
  sections: Pick<CompanySectionView, 'state' | 'corrected' | 'answer' | 'onevest'>[],
): Pick<MyCompany, 'corrected' | 'answered' | 'checking'> {
  const open = sections.filter((s) => s.state === 'to_confirm')
  const corrected = latestOf(
    open.flatMap((s) =>
      s.corrected
        ? [{ by: s.corrected.by.name, at: s.corrected.at }]
        : s.onevest?.outcome === 'corrected'
          ? [{ by: '', at: s.onevest.at }]
          : [],
    ),
  )
  const answered = latestOf(
    open.flatMap((s) =>
      s.corrected || s.onevest?.outcome === 'corrected'
        ? []
        : s.answer
          ? [{ by: s.answer.by.name, at: s.answer.at, onevest: false }]
          : s.onevest
            ? [{ by: '', at: s.onevest.at, onevest: true }]
            : [],
    ),
  )
  return {
    corrected: corrected && {
      by: corrected.last.by,
      at: corrected.last.at,
      blocks: corrected.count,
    },
    answered: answered && {
      by: answered.last.by,
      at: answered.last.at,
      blocks: answered.count,
      onevest: answered.last.onevest,
    },
    checking: sections.filter((s) => s.state === 'checking').length,
  }
}

/** `GET /v1/investor/companies`: the firm's companies whose file names the caller their signer. */
export async function myCompanies(db: Database, w: Writer): Promise<Outcome<MyCompany[]>> {
  if (w.rights.audience !== 'investor' || w.onBehalfOfHolderId) return ok([])
  const holderIds = [
    ...new Set(
      w.rights.grants
        .filter((g) => g.scope === 'holder' && g.targetId)
        .map((g) => g.targetId as string),
    ),
  ]
  const out: MyCompany[] = []
  for (const holderId of holderIds) {
    const r = await representative(db, w, holderId)
    if (!r.ok) continue
    const v = await view(db, w, r.value)
    const changed = v.update
      ? v.sections.flatMap((s) => {
          if (!s.changedAt) return []
          return [{ section: s.key, at: s.changedAt, by: s.changedBy?.name ?? '' }]
        })
      : []
    const open = (SUBMITTABLE as readonly string[]).includes(v.status)
    const state: MyCompany['state'] = !open
      ? v.status === 'approved'
        ? 'up_to_date'
        : 'in_review'
      : v.update
        ? changed.length
          ? 'update'
          : 'up_to_date'
        : // A section sent back to him (corrected, answered, answered by 1vest, changed) still
          // to confirm: « Confirmer la correction … ».
          v.sections.some(
              (s) =>
                s.state === 'to_confirm' && (s.corrected || s.answer || s.onevest || s.changedAt),
            )
          ? 'correction'
          : 'to_sign'
    out.push({
      holderId,
      name: v.name,
      fileId: v.fileId,
      state,
      preparedBy: v.preparedBy?.name ?? null,
      sentAt: v.sentAt,
      approvedAt: v.approvedAt,
      powersAcceptedAt: v.signer.powersAcceptedAt,
      role: v.signer.role,
      office: v.signer.office,
      changed,
      ...facts(v.sections),
      signedAt: v.signed?.at ?? null,
      updated: Boolean(v.update),
    })
  }
  return ok(out.sort((a, b) => a.name.localeCompare(b.name, 'fr')))
}

/** Whether a report waits on the adviser: the representative's reminders are held (D2 v212 6). */
export async function reportOpen(db: Database | Tx, fileId: string): Promise<boolean> {
  const [file] = await db.select().from(t.investorFile).where(eq(t.investorFile.id, fileId))
  // Only a file still with its representative, and from the update's opening on, as the views
  // count it: a report left by an earlier review holds nothing now.
  if (!file || !(SUBMITTABLE as readonly string[]).includes(file.status) || !file.sentToHolderAt)
    return false
  const open = await openUpdate(db, file)
  const since = file.approvedAt && open ? open.since : null
  const lines = await linesOf(db, fileId)
  return sectionStates(lines, new Map(), since).some((s) => s.state === 'reported')
}

export { entityPersons }
