import { t as text } from '@1vest/i18n'
import { and, desc, eq, inArray, isNull, or } from 'drizzle-orm'
import type { Rights } from '../access/authorize'
import { createContactRequest } from '../contact/service'
import type { Database } from '../db/client'
import * as t from '../db/schema'
import { type Storage, StorageUnavailable } from '../documents/storage'
import { type RibEngine, readRib } from '../files/bank-reading'
import { sourceOf } from '../files/blocks'
import { bicOf, compactIban, ibanValid } from '../files/fields'
import {
  atomically,
  forbidden,
  invalid,
  notFound,
  type Outcome,
  ok,
  Refused,
  wrongStatus,
} from '../outcome'
import { ReadingUnavailable } from '../subscriptions/paper-reading'
import { record, type Tx, type Writer } from '../write'
import {
  currentFile,
  type EntityFileSection,
  type FileOf,
  getEntityFile,
  orderOf,
  reach,
} from './entity-file'
import { TEAM_OPEN } from './entity-update'
import {
  ACCOUNT_SAVED,
  type Account,
  type AccountData,
  DECIDED,
  FUNDS_EVIDENCE,
  FUNDS_KEY,
  FUNDS_RIB,
  FUNDS_SAVED,
  FUNDS_TEXT_MAX,
  type FundsMissing,
  fundsAnswersOf,
  fundsStateOf,
  noteFundsWithdrawn,
  ORIGINS,
  type Origin,
  type Payer,
  type PayerProblem,
} from './funds-pending'

/**
 * INV-66 « Origine des fonds et compte » (investor PRD 10, D1 v269 `OrigineFonds`,
 * `OrigineFondsEtats`, (suite) v29 22 to 25, v46 `OrigineFondsEtatsRestants`): where the money of
 * this commitment comes from, its details and its evidence; the entity's account, its RIB first,
 * read then accepted field by field (as INV-45); and, when another entity of the group pays, which
 * one and why, from the graph's entities whose links are validated. The answers are the
 * commitment's (`subscription.answers.funds`, no migration); the account is the entity's file's
 * (`bank_details`); the evidence and the RIB are the section's items.
 */

const CALLBACK_MESSAGES = [
  text('inv.eo.callback.message', 'fr'),
  text('inv.eo.callback.message', 'en'),
]
const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i
/** The order's statuses while its entity file is prepared (as `sendSection`). */
const PREPARING = ['vehicle_selected', 'kyb_in_progress']

export type FundsPiece = {
  itemId: string
  status: string
  /** `pages`: its page count where stored (« acte-de-vente.pdf, 6 pages », D1 (suite) v64 2 a). */
  document: { id: string; name: string; receivedAt: Date; pages: number | null } | null
}

export type EntityFunds = {
  subscriptionId: string | null
  fileId: string
  status: string
  savedAt: Date | null
  answeredBy: { name: string; you: boolean } | null
  answers: {
    origin: Origin | null
    explanation: string | null
    otherPayer: { entityId: string | null; reason: string | null } | null
  }
  evidence: FundsPiece | null
  rib: FundsPiece | null
  account: Account
  payers: Payer[]
  /** 24 a (`none`), 24 b (`not_validated`), else `listed`. */
  payersState: 'none' | 'not_validated' | 'listed'
  payerProblem: PayerProblem | null
  missing: FundsMissing[]
  /** « Demande de rappel envoyée le … », for an account outside the EU and the EEA (23 b). */
  callback: { at: Date } | null
  legalName: string
  section: EntityFileSection
  can: {
    /** Change the answers and the account: a member who may fill, the file open to the team. */
    fill: boolean
    /** And the section's items not decided by 1vest. */
    edit: boolean
    callback: boolean
  }
}

async function pieceOf(
  db: Database | Tx,
  of: FileOf,
  fileId: string,
  kind: string,
): Promise<FundsPiece | null> {
  const order = orderOf(of)
  // Outside any order, INV-66 is the account alone (#1176): no statement of origin.
  if (!order && kind === FUNDS_EVIDENCE) return null
  const [item] = await db
    .select({
      id: t.requirement.id,
      status: t.requirement.status,
      documentId: t.requirement.documentId,
    })
    .from(t.requirement)
    .where(
      and(
        eq(t.requirement.kind, kind),
        order
          ? or(eq(t.requirement.subscriptionId, order), eq(t.requirement.investorFileId, fileId))
          : eq(t.requirement.investorFileId, fileId),
      ),
    )
    .orderBy(desc(t.requirement.createdAt))
    .limit(1)
  if (!item) return null
  const [doc] = item.documentId
    ? await db
        .select({
          id: t.document.id,
          name: t.document.title,
          at: t.document.createdAt,
          pages: t.document.pageCount,
        })
        .from(t.document)
        .where(and(eq(t.document.id, item.documentId), isNull(t.document.deletedAt)))
    : []
  return {
    itemId: item.id,
    status: item.status,
    document: doc
      ? { id: doc.id, name: doc.name, receivedAt: doc.at, pages: doc.pages ?? null }
      : null,
  }
}

/** `GET /v1/investor/subscriptions/{id}/entity-file/funds`: INV-66 as its reader may act. */
export async function getEntityFunds(
  db: Database,
  rights: Rights,
  of: FileOf,
  now = new Date(),
): Promise<Outcome<EntityFunds>> {
  const read = await getEntityFile(db, rights, of, now)
  if (!read.ok) return read
  const fileRead = read.value
  const section = fileRead.sections.find((s) => s.key === 'funds_and_account')
  if (!fileRead.fileId || !fileRead.status || !section) return notFound()
  const file = { id: fileRead.fileId, holderId: fileRead.holderId }
  const s = await fundsStateOf(db, file, orderOf(of), now)
  const [author] = s.answers.by
    ? await db
        .select({ name: t.appUser.displayName })
        .from(t.appUser)
        .where(eq(t.appUser.id, s.answers.by))
    : []
  const [callback] = await db
    .select({ at: t.contactRequest.createdAt })
    .from(t.contactRequest)
    .where(
      and(
        eq(t.contactRequest.holderId, file.holderId),
        eq(t.contactRequest.subject, 'entity_file'),
        inArray(t.contactRequest.message, CALLBACK_MESSAGES),
      ),
    )
    .orderBy(desc(t.contactRequest.createdAt))
    .limit(1)
  const open = TEAM_OPEN.includes(fileRead.status)
  const fill = fileRead.canFill && open
  const decided = section.items.length > 0 && section.items.every((i) => DECIDED.includes(i.status))
  return ok({
    subscriptionId: orderOf(of),
    fileId: file.id,
    status: fileRead.status,
    savedAt: s.answers.at ? new Date(s.answers.at) : null,
    answeredBy:
      author && s.answers.by ? { name: author.name, you: s.answers.by === rights.userId } : null,
    answers: {
      origin: s.answers.origin,
      explanation: s.answers.explanation,
      otherPayer: s.answers.otherPayer,
    },
    evidence: await pieceOf(db, of, file.id, FUNDS_EVIDENCE),
    rib: await pieceOf(db, of, file.id, FUNDS_RIB),
    account: s.account,
    payers: s.payers,
    payersState: s.payersState,
    payerProblem: s.payerProblem,
    missing: s.missing,
    callback: callback ? { at: callback.at } : null,
    legalName: s.legalName,
    section,
    can: {
      fill,
      edit: fill && !decided,
      callback: fill && s.account.outside !== null && !callback,
    },
  })
}

/**
 * The caller's file of the order, with `file.fill` asked, the order still being prepared. An outside
 * adviser of the order acts on its items, never on the answers (#721 point 28.8): the box « Les
 * fonds viendront d'une autre entité du groupe », not offered in adviser mode (PRD 10), has then no
 * adviser here; the adviser mode is PAR-24's, the partner's portal.
 */
async function filling(db: Database, w: Writer, of: FileOf) {
  const reached = await reach(db, w.rights, of)
  if (!reached.ok) return reached
  const known = await currentFile(db, reached.value.holderId)
  if (!known) return notFound()
  const read = await getEntityFile(db, w.rights, of, w.now)
  if (!read.ok) return read
  if (!read.value.canFill) return forbidden()
  return ok({ file: known, holderId: reached.value.holderId })
}

/**
 * The order and the file locked, the order being prepared, the file open to the team; outside any
 * order (#1176), the file alone.
 */
async function lockedFor(tx: Tx, of: FileOf, fileId: string) {
  const order = orderOf(of)
  const [sub] = order
    ? await tx.select().from(t.subscription).where(eq(t.subscription.id, order)).for('update')
    : [null]
  if (order && !sub) throw new Refused(notFound())
  if (sub && !PREPARING.includes(sub.status)) throw new Refused(wrongStatus(sub.status))
  const [file] = await tx
    .select()
    .from(t.investorFile)
    .where(eq(t.investorFile.id, fileId))
    .for('update')
  if (file?.isCurrent !== 'yes') throw new Refused(notFound())
  if (!TEAM_OPEN.includes(file.status)) throw new Refused(wrongStatus(file.status))
  return { sub, file }
}

const textOf = (v: unknown, key: string) => {
  if (v === undefined || v === null || v === '') return { value: null }
  if (typeof v !== 'string') return { refused: { [key]: 'invalid' } }
  const value = v.trim()
  if (value.length > FUNDS_TEXT_MAX) return { refused: { [key]: 'too_long' } }
  return { value: value || null }
}

/**
 * `PUT …/entity-file/funds` `{ answers }`: the answers of this commitment as the page holds them,
 * whole. The entity that pays is one of the graph's whose links are validated, or the one already
 * declared (kept while its link waits, v46 2 b); unchecking the box erases the entity and the
 * reason (v269). Accepted by 1vest, the section takes no change.
 */
export async function saveEntityFunds(
  db: Database,
  w: Writer,
  of: FileOf,
  input: unknown,
): Promise<Outcome<EntityFunds>> {
  // The origin of funds is a commitment's: none outside an order (#1176).
  if (!orderOf(of)) return notFound()
  const found = await filling(db, w, of)
  if (!found.ok) return found
  const answers = input as Record<string, unknown> | null | undefined
  if (!answers || typeof answers !== 'object' || Array.isArray(answers))
    return invalid({ answers: 'required' })
  if (
    answers.origin !== undefined &&
    answers.origin !== null &&
    !(ORIGINS as readonly unknown[]).includes(answers.origin)
  )
    return invalid({ origin: 'invalid' })
  const explanation = textOf(answers.explanation, 'explanation')
  if ('refused' in explanation) return invalid(explanation.refused as Record<string, string>)
  const payerIn = answers.otherPayer as Record<string, unknown> | null | undefined
  if (
    payerIn !== undefined &&
    payerIn !== null &&
    (typeof payerIn !== 'object' || Array.isArray(payerIn))
  )
    return invalid({ otherPayer: 'invalid' })
  const reason = textOf(payerIn?.reason, 'reason')
  if ('refused' in reason) return invalid(reason.refused as Record<string, string>)
  const entityId = payerIn?.entityId
  if (
    entityId !== undefined &&
    entityId !== null &&
    (typeof entityId !== 'string' || !UUID.test(entityId))
  )
    return invalid({ entityId: 'invalid' })
  const done = await atomically(db, async (tx) => {
    const { sub, file } = await lockedFor(tx, of, found.value.file.id)
    if (!sub) return notFound()
    const s = await fundsStateOf(tx, file, orderOf(of), w.now)
    const decided = [s.evidence, s.rib].every((i) => i && DECIDED.includes(i.status))
    if (decided) return wrongStatus('accepted')
    const before = s.answers
    const chosen = typeof entityId === 'string' ? entityId.toLowerCase() : null
    if (
      chosen &&
      chosen !== before.otherPayer?.entityId &&
      !s.payers.some((p) => p.id === chosen && p.validated)
    )
      return invalid({ entityId: 'not_in_graph' })
    const next = {
      origin: (answers.origin as Origin | null | undefined) ?? null,
      explanation: explanation.value,
      otherPayer: payerIn ? { entityId: chosen, reason: reason.value } : null,
    }
    const same =
      next.origin === before.origin &&
      next.explanation === before.explanation &&
      JSON.stringify(next.otherPayer) === JSON.stringify(before.otherPayer)
    if (same) return ok(null)
    // The section « à revoir » says why in BO-41's history before this save corrects the payer.
    await noteFundsWithdrawn(tx, w, file, sub.id, s)
    await tx
      .update(t.subscription)
      .set({
        answers: {
          ...(sub.answers as Record<string, unknown>),
          [FUNDS_KEY]: { ...next, by: w.rights.userId, at: w.now.toISOString() },
        },
        updatedAt: w.now,
      })
      .where(eq(t.subscription.id, sub.id))
    await record(tx, w, {
      subjectType: 'subscription',
      subjectId: sub.id,
      holderId: file.holderId,
      action: FUNDS_SAVED,
      // What changed, never the texts: the timeline keeps forever.
      after: {
        origin: next.origin,
        explanation: next.explanation !== null,
        otherPayer: next.otherPayer ? { entityId: next.otherPayer.entityId } : null,
      },
    })
    return ok(null)
  })
  if (!done.ok) return done
  return getEntityFunds(db, w.rights, of, w.now)
}

/** A new version of the account's block carrying `data` (pending review), and its line. */
async function writeAccount(
  tx: Tx,
  w: Writer,
  file: { id: string; holderId: string },
  data: AccountData,
  what: string,
) {
  const [current] = await tx
    .select()
    .from(t.fileBlock)
    .where(
      and(
        eq(t.fileBlock.investorFileId, file.id),
        eq(t.fileBlock.kind, 'bank_details'),
        isNull(t.fileBlock.supersededAt),
      ),
    )
    .orderBy(desc(t.fileBlock.version))
    .limit(1)
  if (current) {
    await tx.update(t.fileBlock).set({ supersededAt: w.now }).where(eq(t.fileBlock.id, current.id))
  }
  await tx.insert(t.fileBlock).values({
    investorFileId: file.id,
    kind: 'bank_details',
    version: (current?.version ?? 0) + 1,
    data: data as Record<string, unknown>,
    validUntil: null,
    status: 'pending_validation',
    // An adviser's account is entered on the client's behalf (#1245).
    source: sourceOf(w),
    enteredBy: w.rights.userId,
    createdAt: w.now,
  })
  // The line names the gesture, never the account (the timeline keeps forever).
  await record(tx, w, {
    subjectType: 'investor_file',
    subjectId: file.id,
    holderId: file.holderId,
    action: ACCOUNT_SAVED,
    after: { kind: 'bank_details', what },
  })
}

async function accountData(tx: Tx | Database, fileId: string): Promise<AccountData> {
  const [b] = await tx
    .select({ data: t.fileBlock.data })
    .from(t.fileBlock)
    .where(
      and(
        eq(t.fileBlock.investorFileId, fileId),
        eq(t.fileBlock.kind, 'bank_details'),
        isNull(t.fileBlock.supersededAt),
      ),
    )
    .orderBy(desc(t.fileBlock.version))
    .limit(1)
  return (b?.data ?? {}) as AccountData
}

/**
 * `POST …/entity-file/funds/rib` `{ documentId }`: the RIB just filed on its item becomes the
 * account's, then is read (« Pièce d'abord », v269); what the reading proposes stays the RIB's
 * (`document.ribRead`) and is accepted field by field (`setEntityAccount`). A reading that reads
 * nothing, or none to be had (the engine off, the day's share spent), leaves the fields to type
 * (23 a). A new RIB takes the place of the old: the values accepted go with it (25 d).
 */
export async function readEntityRib(
  db: Database,
  w: Writer,
  storage: Storage,
  engine: RibEngine | null,
  of: FileOf,
  input: { documentId?: unknown },
): Promise<Outcome<EntityFunds>> {
  const found = await filling(db, w, of)
  if (!found.ok) return found
  const fileId = found.value.file.id
  const documentId =
    typeof input.documentId === 'string' && UUID.test(input.documentId)
      ? input.documentId.toLowerCase()
      : null
  if (!documentId) return invalid({ documentId: 'required' })
  // The RIB is the item's own, as it was just filed: nothing else is read as the account.
  const rib = await pieceOf(db, of, fileId, FUNDS_RIB)
  if (!rib || rib.document?.id !== documentId || DECIDED.includes(rib.status))
    return invalid({ documentId: 'unknown_document' })
  const placed = await atomically(db, async (tx) => {
    const { file } = await lockedFor(tx, of, fileId)
    // Already the account's RIB: read once (a reload, a second click).
    if ((await accountData(tx, file.id)).documentId === documentId) return ok(false)
    await writeAccount(
      tx,
      w,
      file,
      { documentId, source: 'client_upload', receivedOn: w.now.toISOString().slice(0, 10) },
      'rib_filed',
    )
    return ok(true)
  })
  if (!placed.ok) return placed
  if (placed.value) {
    try {
      // Its refusals (the day's share spent) leave the fields to type, as no reading does.
      await readRib(db, w, storage, engine, fileId, { documentId })
    } catch (e) {
      if (!(e instanceof ReadingUnavailable) && !(e instanceof StorageUnavailable)) throw e
    }
  }
  return getEntityFunds(db, w.rights, of, w.now)
}

const FIELDS = ['iban', 'accountHolder'] as const
type Field = (typeof FIELDS)[number]

/**
 * `PUT …/entity-file/funds/account`: « Accepter » a field read (`{ accept }`), « Annuler » it
 * (`{ cancel }`), or, the RIB not read, the IBAN and the holder typed as on it (`{ iban,
 * accountHolder }`, 23 a). A name that is not the entity's is never accepted (23 c).
 */
export async function setEntityAccount(
  db: Database,
  w: Writer,
  of: FileOf,
  input: Record<string, unknown>,
): Promise<Outcome<EntityFunds>> {
  const found = await filling(db, w, of)
  if (!found.ok) return found
  const done = await atomically(db, async (tx) => {
    const { file } = await lockedFor(tx, of, found.value.file.id)
    const s = await fundsStateOf(tx, file, orderOf(of), w.now)
    if (!s.account.documentId) return invalid({ documentId: 'required' })
    if (s.rib && DECIDED.includes(s.rib.status)) return wrongStatus(s.rib.status)
    const data = await accountData(tx, file.id)
    const field = (v: unknown) => FIELDS.find((f) => f === v) as Field | undefined
    if (input.accept !== undefined || input.cancel !== undefined) {
      const accept = field(input.accept)
      const cancel = field(input.cancel)
      if (!accept && !cancel) return invalid({ field: 'invalid' })
      if (s.account.mode !== 'read') return invalid({ field: 'not_read' })
      if (accept) {
        const value = s.account.proposed?.[accept]
        if (!value) return invalid({ [accept]: 'not_read' })
        if (accept === 'iban' && !ibanValid(value)) return invalid({ iban: 'iban_check' })
        if (accept === 'accountHolder' && s.account.otherHolder)
          return invalid({ accountHolder: 'not_the_entity' })
        if (data[accept] === value) return ok(null)
        const next: AccountData = { ...data, [accept]: value }
        if (accept === 'iban') {
          const bic = s.account.proposed?.bic
          if (bic) next.bic = bic
          else delete next.bic
        }
        await writeAccount(tx, w, file, next, `accept_${accept}`)
      } else if (cancel) {
        if (data[cancel] === undefined) return ok(null)
        const { [cancel]: _gone, ...rest } = data
        if (cancel === 'iban') delete rest.bic
        await writeAccount(tx, w, file, rest, `cancel_${cancel}`)
      }
      return ok(null)
    }
    // Typed, the RIB not read (23 a): an IBAN that passes its check, a holder.
    if (s.account.mode !== 'unread') return invalid({ field: 'read' })
    const fields: Record<string, string> = {}
    const next: AccountData = {
      documentId: data.documentId,
      source: data.source,
      receivedOn: data.receivedOn,
    }
    if (input.iban !== undefined && input.iban !== null && input.iban !== '') {
      if (typeof input.iban !== 'string' || !ibanValid(input.iban)) fields.iban = 'iban_check'
      else {
        next.iban = compactIban(input.iban)
        const bic = bicOf(next.iban)
        if (bic) next.bic = bic
      }
    }
    if (input.accountHolder !== undefined && input.accountHolder !== null) {
      if (typeof input.accountHolder !== 'string' || input.accountHolder.length > 200)
        fields.accountHolder = 'invalid'
      else if (input.accountHolder.trim()) next.accountHolder = input.accountHolder.trim()
    }
    if (Object.keys(fields).length > 0) return invalid(fields)
    if (next.iban === data.iban && next.accountHolder === data.accountHolder) return ok(null)
    await writeAccount(tx, w, file, next, 'typed')
    return ok(null)
  })
  if (!done.ok) return done
  return getEntityFunds(db, w.rights, of, w.now)
}

/**
 * `POST …/entity-file/funds/withdraw` `{ piece }`: « Retirer » the evidence or the RIB while 1vest has not
 * accepted it (v29 25 b, c): the document leaves the section, its item is asked again, and the
 * RIB's account goes with it.
 */
export async function withdrawFundsPiece(
  db: Database,
  w: Writer,
  of: FileOf,
  piece: string,
): Promise<Outcome<EntityFunds>> {
  const kind = piece === 'evidence' ? FUNDS_EVIDENCE : piece === 'rib' ? FUNDS_RIB : null
  if (!kind || (kind === FUNDS_EVIDENCE && !orderOf(of))) return notFound()
  const found = await filling(db, w, of)
  if (!found.ok) return found
  const done = await atomically(db, async (tx) => {
    const { file } = await lockedFor(tx, of, found.value.file.id)
    const item = await pieceOf(tx, of, file.id, kind)
    if (!item?.document) return invalid({ piece: 'none' })
    if (DECIDED.includes(item.status)) return wrongStatus(item.status)
    await tx
      .update(t.document)
      .set({ deletedAt: w.now })
      .where(and(eq(t.document.id, item.document.id), isNull(t.document.deletedAt)))
    await tx
      .update(t.requirement)
      .set({ status: 'requested', documentId: null, updatedAt: w.now })
      .where(eq(t.requirement.id, item.itemId))
    const order = orderOf(of)
    await record(tx, w, {
      ...(order
        ? { subjectType: 'subscription', subjectId: order }
        : { subjectType: 'investor_file', subjectId: file.id }),
      holderId: file.holderId,
      action: 'entity_file.funds_piece_withdrawn',
      after: { kind, documentId: item.document.id },
    })
    if (kind === FUNDS_RIB) await writeAccount(tx, w, file, {}, 'rib_withdrawn')
    return ok(null)
  })
  if (!done.ok) return done
  return getEntityFunds(db, w.rights, of, w.now)
}

/**
 * `POST …/entity-file/funds/callback`: « Demander un rappel » for an account outside the EU and
 * the EEA (23 b): INV-105's request to the team's 1vest contact, a fixed message; asked once.
 */
export async function requestFundsCallback(
  db: Database,
  w: Writer,
  of: FileOf,
): Promise<Outcome<EntityFunds>> {
  const found = await filling(db, w, of)
  if (!found.ok) return found
  const { file, holderId } = found.value
  if (!TEAM_OPEN.includes(file.status)) return wrongStatus(file.status)
  const s = await fundsStateOf(db, file, orderOf(of), w.now)
  if (!s.account.outside) return invalid({ account: 'not_outside' })
  const [asked] = await db
    .select({ id: t.contactRequest.id })
    .from(t.contactRequest)
    .where(
      and(
        eq(t.contactRequest.holderId, holderId),
        eq(t.contactRequest.subject, 'entity_file'),
        inArray(t.contactRequest.message, CALLBACK_MESSAGES),
      ),
    )
    .limit(1)
  if (!asked) {
    const [user] = await db
      .select({ locale: t.appUser.locale })
      .from(t.appUser)
      .where(eq(t.appUser.id, w.rights.userId))
    const made = await createContactRequest(db, w, null, {
      subject: 'entity_file',
      onBehalfOf: holderId,
      message: text('inv.eo.callback.message', user?.locale === 'en' ? 'en' : 'fr'),
    })
    if (!made.ok) return made
  }
  return getEntityFunds(db, w.rights, of, w.now)
}
