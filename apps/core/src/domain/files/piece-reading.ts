import { and, desc, eq, inArray, isNotNull, sql } from 'drizzle-orm'
import { authorize } from '../access/authorize'
import type { Action } from '../access/policy'
import type { Database } from '../db/client'
import * as t from '../db/schema'
import { capReached, DOCUMENT_READ, dailyCap } from '../demo/caps'
import { parisDay } from '../documents/received'
import type { Storage } from '../documents/storage'
import { atomically, forbidden, notFound, type Outcome, ok, wrongStatus } from '../outcome'
import { ReadingUnavailable, type Scan, scanOf } from '../subscriptions/paper-reading'
import { record, type Tx, type Writer, write } from '../write'
import { addMonths, effectiveExpiry } from './fields'
import { fileSettings, type Validity, type ValidityRow } from './parameters'
import { providerOf, type RefusalReason } from './refusal'

/**
 * The automatic reading of a piece the back office decides (D3 v123, BO-41 « Lecture
 * automatique »; « pièce d'abord », the owner, 28 and 30 November 2026): the engine of the paper
 * form (Mistral) reads the piece; the item's kind, the holder's file and BO-94 say whether it
 * holds. It proposes to accept or to refuse, with the reason of the refusal panel, the rule it
 * applied and what it read. A person decides (foundations 11.1, point 3).
 */
export const PIECE_TYPES = [
  'identity_card',
  'passport',
  'residence_permit',
  'driving_licence',
  'utility_bill',
  'phone_bill',
  'tax_notice',
  'rent_receipt',
  'home_insurance',
  'host_attestation',
  'bank_statement',
  'bank_details',
  'company_register_extract',
  'other',
] as const
export type PieceType = (typeof PIECE_TYPES)[number]

export type PieceRead = {
  /** Whether the piece can be read whole; null when the engine cannot say. */
  legible: boolean | null
  /** Whether every page and signature the piece needs is there; null when it cannot say. */
  complete: boolean | null
  type: PieceType | null
  /** The name the piece is in: a person's first and last names, or a company's name. */
  name: string | null
  birthDate: string | null
  /** ISO 3166-1 alpha-2 of the State that issued an identity document. */
  issuingCountry: string | null
  issuedOn: string | null
  expiresOn: string | null
  /** The day a proof is dated (a bill, a notice, a statement). */
  documentDate: string | null
  /** The year of the income a tax notice is for, as printed on it. */
  incomeYear?: number | null
  /** The postal code of the address a proof of address gives. */
  postalCode: string | null
}

export type PieceEngine = { piece(scan: Scan): Promise<PieceRead> }

/** The staff-only line of a reading: its proposal and what it read of the piece, never a name. */
export const PIECE_READ = 'requirement.read'

/** What the reading may say it read (BO-41): the piece's type and days, never a name, a date of
 * birth or an address, which stay in the answer to the person who asked. */
export type PieceFacts = Pick<
  PieceRead,
  'type' | 'issuedOn' | 'expiresOn' | 'documentDate' | 'incomeYear'
>

export type PieceProposal = {
  /** `null`: no proposal; the piece could not be read or dated (BO-41), or the engine failed. */
  decision: 'accept' | 'reject' | null
  reason: RefusalReason | null
  /** The rule applied: `legibility`, `completeness`, `expected_type`, `holder_name`,
   * `birth_date`, `address`, `validity`, `proof_months`, `latest_notice`, `conform`; with no
   * proposal, `unread`
   * (`missing` says what) or `unavailable` (the engine failed). */
  rule: string
  /** A piece that holds for an update but would not for a new file (BO-41, INV-42). */
  warning: 'expired' | 'too_old' | null
  /** What an `unread` reading lacked: `legibility`, `type`, `date`. */
  missing: ('legibility' | 'type' | 'date')[]
  facts: PieceFacts | null
}

/** The types each kind of item takes; a kind not named here is not held to a type. */
const EXPECTED: Record<string, readonly PieceType[]> = {
  identity_document: ['identity_card', 'passport', 'residence_permit'],
  second_identity_document: ['identity_card', 'passport', 'residence_permit', 'driving_licence'],
  proof_of_address: [
    'utility_bill',
    'phone_bill',
    'tax_notice',
    'rent_receipt',
    'home_insurance',
    'host_attestation',
  ],
  bank_statement_header: ['bank_statement', 'bank_details'],
  company_register_extract: ['company_register_extract'],
}
const IDENTITY = ['identity_document', 'second_identity_document']

export type PieceContext = {
  /** The names the holder goes by: a person's last and birth names, or a company's name. */
  names: string[]
  birthDate: string | null
  /** The postal code of the file's address (its contact block). */
  postalCode: string | null
  /** The day the piece was submitted: its age is measured then (BO-41, INV-42 rule 2). */
  submittedOn: string
  proofMonths: number
  idCardExtension: boolean
  /** BO-94 « Validité des pièces »: the other dated pieces' months, each row's reason. */
  validity: Validity
  /** No earlier version of the holder's file was approved: a new file is held whole. */
  newFile: boolean
}

const words = (text: string) =>
  text
    .normalize('NFD')
    .replace(/[̀-ͯ]/g, '')
    .toLowerCase()
    .split(/[^a-z0-9]+/)
    .filter(Boolean)

/** Whether a name read is the holder's: every word of one of its names is in it. */
export function sameHolder(read: string, names: readonly string[]): boolean {
  const seen = new Set(words(read))
  return names.some((n) => {
    const w = words(n)
    return w.length > 0 && w.every((x) => seen.has(x))
  })
}

const postal = (v: string) => v.replace(/\s+/g, '').toUpperCase()

/**
 * What a reading proposes for an item of this kind, in the panel's order of reasons. A refusal
 * is proposed from what was read; an acceptance only when the piece was read legible, of a known
 * type and dated as its kind needs (BO-41: « a piece the reading cannot date or read gets no
 * proposal »).
 */
export function proposeFor(kind: string, read: PieceRead, ctx: PieceContext): PieceProposal {
  const facts: PieceFacts = {
    type: read.type,
    issuedOn: read.issuedOn,
    expiresOn: read.expiresOn,
    documentDate: read.documentDate,
    ...(read.incomeYear ? { incomeYear: read.incomeYear } : {}),
  }
  const refuse = (reason: RefusalReason, rule: string): PieceProposal => ({
    decision: 'reject',
    reason,
    rule,
    warning: null,
    missing: [],
    facts,
  })
  if (read.legible === false) return refuse('illegible', 'legibility')
  if (read.complete === false) return refuse('incomplete', 'completeness')
  const expected = EXPECTED[kind]
  if (expected && read.type && !expected.includes(read.type)) {
    return refuse('wrong_type', 'expected_type')
  }
  if (read.name && ctx.names.length > 0 && !sameHolder(read.name, ctx.names)) {
    return refuse('wrong_person', 'holder_name')
  }
  if (read.birthDate && ctx.birthDate && read.birthDate !== ctx.birthDate) {
    return refuse('declaration_mismatch', 'birth_date')
  }
  // INV-42, rule 3: the proof gives the address the file declares.
  if (
    kind === 'proof_of_address' &&
    read.postalCode &&
    ctx.postalCode &&
    postal(read.postalCode) !== postal(ctx.postalCode)
  ) {
    return refuse('declaration_mismatch', 'address')
  }
  const identity = IDENTITY.includes(kind)
  // A tax notice is the latest received whatever the day it is dated (INV-42, rule 2): the one of
  // the previous year's income, or of the year before until 30 September, while this year's are
  // sent over the summer (D3 v191 `BO-94-validite`). Read by the year of the income printed on it;
  // without it, no proposal. Every other dated piece is held to its row of « Validité des
  // pièces » (BO-94): home insurance and a register extract their own months, every other proof
  // of address the bills' (`file.proof_max_months`).
  const row: ValidityRow | null =
    kind === 'company_register_extract'
      ? 'company_register_extract'
      : kind !== 'proof_of_address' || read.type === 'tax_notice'
        ? null
        : read.type === 'home_insurance'
          ? 'home_insurance'
          : 'bills'
  const dated = row !== null
  const notice = kind === 'proof_of_address' && read.type === 'tax_notice'
  const months =
    row === 'home_insurance'
      ? ctx.validity.homeInsuranceMonths
      : row === 'company_register_extract'
        ? ctx.validity.registerExtractMonths
        : ctx.proofMonths
  const missing: PieceProposal['missing'] = []
  if (read.legible !== true) missing.push('legibility')
  if (expected && !read.type) missing.push('type')
  if (
    (identity && !read.expiresOn) ||
    (dated && !read.documentDate) ||
    // A year of income not yet taxed on the day it was dropped is a misread: no proposal.
    (notice && (!read.incomeYear || read.incomeYear >= Number(ctx.submittedOn.slice(0, 4))))
  ) {
    missing.push('date')
  }
  if (missing.length > 0) {
    return { decision: null, reason: null, rule: 'unread', warning: null, missing, facts }
  }
  let warning: PieceProposal['warning'] = null
  if (identity) {
    const end = effectiveExpiry(
      {
        type: read.type,
        issuingCountry: read.issuingCountry,
        issuedOn: read.issuedOn,
        expiresOn: read.expiresOn,
      },
      ctx.birthDate,
      ctx.idCardExtension,
    )
    if (end && end < ctx.submittedOn) {
      if (ctx.newFile) return refuse(ctx.validity.reasons.identity, 'validity')
      warning = 'expired'
    }
  }
  let rule = warning ? 'validity' : 'conform'
  if (row && read.documentDate) {
    if (addMonths(read.documentDate, months) < ctx.submittedOn) {
      if (ctx.newFile) return refuse(ctx.validity.reasons[row], 'proof_months')
      warning = 'too_old'
      rule = 'proof_months'
    }
  }
  if (notice && read.incomeYear && !latestNotice(read.incomeYear, ctx.submittedOn)) {
    if (ctx.newFile) return refuse(ctx.validity.reasons.tax_notice, 'latest_notice')
    warning = 'too_old'
    rule = 'latest_notice'
  }
  return {
    decision: 'accept',
    reason: null,
    rule,
    warning,
    missing: [],
    facts,
  }
}

/**
 * Whether a tax notice of this income year is the latest one received on `day` (`YYYY-MM-DD`):
 * the previous year's income, or the year before's until 30 September (D3 v191).
 */
export function latestNotice(incomeYear: number, day: string): boolean {
  const year = Number(day.slice(0, 4))
  return incomeYear >= year - 1 || (incomeYear === year - 2 && day.slice(5) <= '09-30')
}

const ISO_DAY = /^\d{4}-\d{2}-\d{2}$/
const dayOrNull = (v: unknown) => (typeof v === 'string' && ISO_DAY.test(v) ? v : null)
const yearOrNull = (v: unknown) =>
  Number.isInteger(v) && (v as number) >= 1990 && (v as number) <= 2100 ? (v as number) : null

/** What an engine gave, kept to the shapes above. */
function bounded(read: PieceRead): PieceRead {
  return {
    legible: typeof read.legible === 'boolean' ? read.legible : null,
    complete: typeof read.complete === 'boolean' ? read.complete : null,
    type: (PIECE_TYPES as readonly string[]).includes(read.type ?? '') ? read.type : null,
    name: typeof read.name === 'string' ? read.name.trim().slice(0, 120) || null : null,
    birthDate: dayOrNull(read.birthDate),
    issuingCountry:
      typeof read.issuingCountry === 'string' &&
      /^[A-Z]{2}$/.test(read.issuingCountry.trim().toUpperCase())
        ? read.issuingCountry.trim().toUpperCase()
        : null,
    issuedOn: dayOrNull(read.issuedOn),
    expiresOn: dayOrNull(read.expiresOn),
    documentDate: dayOrNull(read.documentDate),
    incomeYear: yearOrNull(read.incomeYear),
    postalCode:
      typeof read.postalCode === 'string' ? read.postalCode.trim().slice(0, 20) || null : null,
  }
}

/** The latest data of one block of the holder's file. */
async function blockOf(db: Database, fileId: string | null, kind: 'identity' | 'contact') {
  if (!fileId) return {}
  const [block] = await db
    .select({ data: t.fileBlock.data })
    .from(t.fileBlock)
    .where(and(eq(t.fileBlock.investorFileId, fileId), eq(t.fileBlock.kind, kind)))
    .orderBy(desc(t.fileBlock.version))
    .limit(1)
  return (block?.data ?? {}) as Record<string, unknown>
}

/** The holder's names, date of birth and address, the piece's day, and whether the file is new. */
async function contextOf(
  db: Database,
  item: typeof t.requirement.$inferSelect,
  holderId: string,
  documentId: string,
): Promise<PieceContext> {
  const [holder] = await db
    .select({
      lastName: t.person.lastName,
      legalName: t.organisation.legalName,
    })
    .from(t.holder)
    .leftJoin(t.person, eq(t.person.id, t.holder.personId))
    .leftJoin(t.organisation, eq(t.organisation.id, t.holder.organisationId))
    .where(eq(t.holder.id, holderId))
  const files = await db
    .select({ id: t.investorFile.id, isCurrent: t.investorFile.isCurrent })
    .from(t.investorFile)
    .where(eq(t.investorFile.holderId, holderId))
  const fileId =
    item.investorFileId ?? files.find((f) => f.isCurrent === 'yes')?.id ?? files[0]?.id ?? null
  const identity = await blockOf(db, fileId, 'identity')
  const contact = await blockOf(db, fileId, 'contact')
  const address = (contact.address ?? {}) as Record<string, unknown>
  const names = [
    holder?.legalName,
    holder?.lastName,
    typeof identity.lastName === 'string' ? identity.lastName : null,
    typeof identity.birthName === 'string' ? identity.birthName : null,
  ].filter((n): n is string => typeof n === 'string' && n.trim() !== '')
  const [approved] = await db
    .select({ id: t.investorFile.id })
    .from(t.investorFile)
    .where(and(eq(t.investorFile.holderId, holderId), isNotNull(t.investorFile.approvedAt)))
    .limit(1)
  const [piece] = await db
    .select({ at: t.document.createdAt })
    .from(t.document)
    .where(eq(t.document.id, documentId))
  const settings = await fileSettings(db)
  return {
    names: [...new Set(names)],
    birthDate: dayOrNull(identity.birthDate),
    postalCode: typeof address.postalCode === 'string' ? address.postalCode : null,
    submittedOn: parisDay(piece?.at ?? new Date()),
    proofMonths: settings.proofMonths,
    idCardExtension: settings.idCardExtension,
    validity: settings.validity,
    newFile: !approved,
  }
}

/** The holder of an item: its file's, or its order's. */
export async function holderOfItem(db: Database, item: typeof t.requirement.$inferSelect) {
  const [owner] = item.investorFileId
    ? await db
        .select({ id: t.investorFile.holderId })
        .from(t.investorFile)
        .where(eq(t.investorFile.id, item.investorFileId))
    : await db
        .select({ id: t.subscription.holderId })
        .from(t.subscription)
        .where(eq(t.subscription.id, item.subscriptionId as string))
  return owner?.id ?? null
}

const WAITING = ['received', 'in_review']

/**
 * One reading of an item's piece: a share of the day's readings spent, counted and written under
 * the register's lock before the engine is called, so that a burst cannot pass the cap (as
 * `spendReading`); then the engine, then the staff-only line of what it proposes. An engine that
 * fails leaves a line that says so, and is thrown.
 */
async function run(
  db: Database,
  w: Writer,
  storage: Storage,
  engine: PieceEngine,
  item: typeof t.requirement.$inferSelect & { documentId: string },
  holderId: string,
): Promise<Outcome<{ documentId: string; read: PieceRead; proposal: PieceProposal }>> {
  const documentId = item.documentId
  const spent = await atomically(db, async (tx) => {
    if (await capReached(tx as unknown as Database, w.rights.userId, 'readings', w.now)) {
      return dailyCap('readings')
    }
    await record(tx, w, {
      subjectType: 'requirement',
      subjectId: item.id,
      holderId,
      action: DOCUMENT_READ,
      after: { pieceDocumentId: documentId },
      staffOnly: true,
    })
    return ok(null)
  })
  if (!spent.ok) return spent
  const line = (proposal: PieceProposal) =>
    write(db, (tx) =>
      record(tx, w, {
        subjectType: 'requirement',
        subjectId: item.id,
        holderId,
        action: PIECE_READ,
        after: { documentId, ...proposal },
        staffOnly: true,
      }),
    )
  let read: PieceRead
  try {
    read = bounded(await engine.piece(await scanOf(db, storage, documentId)))
  } catch (e) {
    await line({
      decision: null,
      reason: null,
      rule: 'unavailable',
      warning: null,
      missing: [],
      facts: null,
    })
    throw e
  }
  const proposal = proposeFor(item.kind, read, await contextOf(db, item, holderId, documentId))
  await line(proposal)
  return ok({ documentId, read, proposal })
}

/**
 * `POST /v1/backoffice/requirements/{id}/reading`: the piece of an item waiting for its decision,
 * read again at the request of whoever decides it, under the day's cap of readings. Answers what
 * was read and what it proposes.
 */
export async function readPiece(
  db: Database,
  w: Writer,
  storage: Storage,
  engine: PieceEngine | null,
  requirementId: string,
): Promise<Outcome<{ documentId: string; read: PieceRead; proposal: PieceProposal }>> {
  const [item] = await db.select().from(t.requirement).where(eq(t.requirement.id, requirementId))
  if (!item) return notFound()
  const on = item.investorFileId
    ? { kind: 'investor_file' as const, id: item.investorFileId }
    : { kind: 'subscription' as const, id: item.subscriptionId as string }
  const right: Action = item.investorFileId ? 'file.decide' : 'subscription.check'
  const allowed = await authorize(db, w.rights, right, on)
  if (!allowed.allowed) return allowed.status === 404 ? notFound() : forbidden()
  if (!item.documentId || !WAITING.includes(item.status)) return wrongStatus(item.status)
  const holderId = await holderOfItem(db, item)
  if (!holderId) return notFound()
  if (!engine) throw new ReadingUnavailable()
  return run(db, w, storage, engine, { ...item, documentId: item.documentId }, holderId)
}

/**
 * BO-41: the piece dropped on an item is read once it is filed, after the answer to its upload,
 * under the uploader's share of the day's readings; nothing when no engine reads, past the cap,
 * or when the item has moved on. Never thrown: the item says what became of it.
 */
export async function readPieceOnUpload(
  db: Database,
  w: Writer,
  storage: Storage,
  engine: PieceEngine | null,
  requirementId: string,
  documentId: string,
): Promise<void> {
  if (!engine) return
  const [item] = await db.select().from(t.requirement).where(eq(t.requirement.id, requirementId))
  if (!item || item.documentId !== documentId || !WAITING.includes(item.status)) return
  const holderId = await holderOfItem(db, item)
  if (!holderId) return
  try {
    await run(db, w, storage, engine, { ...item, documentId }, holderId)
  } catch (e) {
    // The line `unavailable` says it on the item; the server's log says why.
    console.error('piece reading failed', e instanceof Error ? e.name : 'unknown')
  }
}

/**
 * BO-41, the owner's answer to #711 (7 December 2026): the pieces of a file deposited in its
 * journey (INV-41, INV-42, INV-45, or by the adviser in PAR-24) land on its items when it is
 * sent, not by an upload on the item; they are read then, after the answer to the sending, under
 * the sender's share of the day's readings, as a piece dropped on its item is. Each piece waiting
 * for its decision that no reading has yet spent a share on; one after the other. Never thrown.
 */
export async function readFilePieces(
  db: Database,
  w: Writer,
  storage: Storage,
  engine: PieceEngine | null,
  fileId: string,
): Promise<void> {
  if (!engine) return
  const items = await db
    .select({ id: t.requirement.id, documentId: t.requirement.documentId })
    .from(t.requirement)
    .where(
      and(
        eq(t.requirement.investorFileId, fileId),
        inArray(t.requirement.status, ['received', 'in_review']),
        isNotNull(t.requirement.documentId),
      ),
    )
  if (items.length === 0) return
  const spent = await db
    .select({ id: t.timelineEvent.subjectId, after: t.timelineEvent.after })
    .from(t.timelineEvent)
    .where(
      and(
        eq(t.timelineEvent.subjectType, 'requirement'),
        eq(t.timelineEvent.action, DOCUMENT_READ),
        inArray(
          t.timelineEvent.subjectId,
          items.map((i) => i.id),
        ),
      ),
    )
  for (const item of items) {
    const read = spent.some(
      (l) =>
        l.id === item.id &&
        (l.after as { pieceDocumentId?: string } | null)?.pieceDocumentId === item.documentId,
    )
    if (read) continue
    await readPieceOnUpload(db, w, storage, engine, item.id, item.documentId as string)
  }
}

/** A reading spent and not answered for this long is no longer running. */
export const RUNNING_MS = 2 * 60_000

export type ServedReading =
  | ({ state: 'proposed' | 'unread' | 'unavailable'; at: Date } & PieceProposal)
  | { state: 'running'; at: Date }

/**
 * The latest reading of each item's current piece, for the back office's reads (BO-41): its
 * proposal, or that it could not read, or that it is running.
 */
export async function readingsOf(
  db: Database,
  items: readonly Pick<typeof t.requirement.$inferSelect, 'id' | 'documentId'>[],
  now = new Date(),
): Promise<Map<string, ServedReading>> {
  const ids = items.filter((i) => i.documentId).map((i) => i.id)
  if (ids.length === 0) return new Map()
  const lines = await db
    .select({
      id: t.timelineEvent.subjectId,
      action: t.timelineEvent.action,
      after: t.timelineEvent.after,
      at: t.timelineEvent.occurredAt,
    })
    .from(t.timelineEvent)
    .where(
      and(
        eq(t.timelineEvent.subjectType, 'requirement'),
        inArray(t.timelineEvent.action, [PIECE_READ, DOCUMENT_READ]),
        inArray(t.timelineEvent.subjectId, ids),
      ),
    )
    .orderBy(desc(t.timelineEvent.seq))
  const found = new Map<string, ServedReading>()
  for (const item of items) {
    const line = lines.find((l) => {
      const after = (l.after ?? {}) as { documentId?: string; pieceDocumentId?: string }
      return (
        l.id === item.id &&
        (l.action === PIECE_READ ? after.documentId : after.pieceDocumentId) === item.documentId
      )
    })
    if (!line) continue
    if (line.action === DOCUMENT_READ) {
      if (now.getTime() - line.at.getTime() < RUNNING_MS) {
        found.set(item.id, { state: 'running', at: line.at })
      }
      continue
    }
    const { decision, reason, rule, warning, missing, facts } = line.after as PieceProposal
    found.set(item.id, {
      state: decision ? 'proposed' : rule === 'unavailable' ? 'unavailable' : 'unread',
      decision,
      reason,
      rule,
      warning,
      missing: missing ?? [],
      facts: facts ?? null,
      at: line.at,
    })
  }
  return found
}

/**
 * What the back office reads beside each item (D3 v123): the reading of its piece, and to whom a
 * refusal of a piece waiting would go (the panel's wording differs). Empty for anyone else.
 */
export async function staffItems(
  db: Database,
  audience: string,
  items: readonly (typeof t.requirement.$inferSelect)[],
  holderId: string,
): Promise<Map<string, StaffItem>> {
  const found = new Map<string, StaffItem>()
  if (audience !== 'backoffice') return found
  const readings = await readingsOf(db, items)
  const pieces = await piecesOf(db, items)
  const waivers = await waiversOf(db, items)
  for (const r of items) {
    const to = WAITING.includes(r.status)
      ? await providerOf(db as unknown as Tx, r, holderId)
      : null
    found.set(r.id, {
      reading: readings.get(r.id) ?? null,
      refusalTo: to?.role ?? null,
      piece: (r.documentId && pieces.get(r.documentId)) || null,
      waiver: waivers.get(r.id) ?? null,
    })
  }
  return found
}

/**
 * BO-41's waiver boxes (D3 v210 `BO-42-dispense-etats` 2 and 6, #1000), read from the item's
 * latest changes of status: a waiver asked and waiting; asked, then given; asked, then refused
 * and the item asked again. Anything since (a piece sent, the item asked for another reason)
 * ends the story: null.
 */
async function waiversOf(
  db: Database,
  items: readonly Pick<typeof t.requirement.$inferSelect, 'id'>[],
) {
  const found = new Map<string, NonNullable<StaffItem['waiver']>>()
  if (items.length === 0) return found
  const rows = await db
    .select({
      id: t.timelineEvent.subjectId,
      action: t.timelineEvent.action,
      at: t.timelineEvent.occurredAt,
      byId: t.timelineEvent.actorUserId,
      by: t.appUser.displayName,
      reason: t.timelineEvent.reason,
    })
    .from(t.timelineEvent)
    .leftJoin(t.appUser, eq(t.appUser.id, t.timelineEvent.actorUserId))
    .where(
      and(
        eq(t.timelineEvent.subjectType, 'requirement'),
        inArray(
          t.timelineEvent.subjectId,
          items.map((i) => i.id),
        ),
        // A change of status only: a message in the item's thread changes none.
        sql`${t.timelineEvent.after} ->> 'status' IS NOT NULL`,
      ),
    )
    .orderBy(desc(t.timelineEvent.seq))
  const latest = new Map<string, WaiverStep[]>()
  for (const r of rows) {
    if (!r.id) continue
    const steps = latest.get(r.id) ?? []
    if (steps.length < 2)
      steps.push({ action: r.action, at: r.at, byId: r.byId, by: r.by ?? null, text: r.reason })
    latest.set(r.id, steps)
  }
  const step = ({ action: _, ...rest }: WaiverStep) => rest
  for (const [id, [last, before]] of latest) {
    if (!last) continue
    if (last.action === WAIVER_ASKED) found.set(id, { asked: step(last), refused: null })
    else if (last.action === WAIVER_REFUSED && before?.action === WAIVER_ASKED)
      found.set(id, { asked: step(before), refused: step(last) })
    else if (last.action === WAIVED && before?.action === WAIVER_ASKED)
      found.set(id, { asked: step(before), refused: null })
  }
  return found
}

const WAIVER_ASKED = 'requirement.waiver_requested'
const WAIVER_REFUSED = 'requirement.waiver_refused'
const WAIVED = 'requirement.waived'
type ServedStep = Omit<WaiverStep, 'action'>
type WaiverStep = {
  action: string
  at: Date
  byId: string | null
  by: string | null
  text: string | null
}

type StaffItem = {
  reading: ServedReading | null
  refusalTo: string | null
  /** BO-41 « Déposée » (D3 v172): when the item's piece was added, and from which side. */
  piece: { addedAt: Date; addedBy: 'investor' | 'partner' | 'staff' | null } | null
  /** The latest waiver the team asked (#1000), and the refusal that answered it; or null. */
  waiver: { asked: ServedStep; refused: ServedStep | null } | null
}

const SIDES = { investor: 'investor', partner: 'partner', backoffice: 'staff' } as const

/** When each piece was added, and by whom: the holder's side, the adviser's or 1vest's. */
async function piecesOf(
  db: Database,
  items: readonly Pick<typeof t.requirement.$inferSelect, 'documentId'>[],
) {
  const ids = items.map((i) => i.documentId).filter((d): d is string => d !== null)
  if (ids.length === 0) return new Map<string, NonNullable<StaffItem['piece']>>()
  const rows = await db
    .select({ id: t.document.id, at: t.document.createdAt, audience: t.appUser.audience })
    .from(t.document)
    .leftJoin(t.appUser, eq(t.appUser.id, t.document.uploadedBy))
    .where(inArray(t.document.id, ids))
  return new Map(
    rows.map((r) => [r.id, { addedAt: r.at, addedBy: r.audience ? SIDES[r.audience] : null }]),
  )
}
