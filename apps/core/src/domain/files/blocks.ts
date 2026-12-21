import { and, eq, inArray, isNull, lt, ne, sql } from 'drizzle-orm'
import { authorize, NOT_ENTERED_BY_STAFF, type Rights } from '../access/authorize'
import { STAFF_RIGHTS } from '../access/policy'
import { prefillReadBy } from '../clients/prefill-read'
import type { Database } from '../db/client'
import * as t from '../db/schema'
import { DOCUMENT_READ } from '../demo/caps'
import { CORRESPONDENCE, HELD_SOURCES, publishHeld } from '../documents/held'
import { AID_BLOCK_CATEGORIES } from '../documents/service'
import {
  type CompanyExtract,
  parseExtract,
  REGISTRY_CATEGORY,
  withExtract,
} from '../institutional/company-extract'
import { mergeIdentity, parseAnswers } from '../institutional/entity-identity-rules'
import { mergeTax, parseTaxAnswers, registerCountryOf } from '../institutional/entity-tax-rules'
import {
  atomically,
  forbidden,
  invalid,
  notFound,
  type Outcome,
  ok,
  otherCompany,
  wrongStatus,
} from '../outcome'
import { accountChanged } from '../payments/account'
import { accountIn } from '../payments/mandate'
import { clientUsers, holderPlace } from '../subscriptions/people'
import { REASON_MAX } from '../work/tasks'
import { closeTasks, notify, record, type Tx, type Writer } from '../write'
import { awaitingCode } from './awaits-code'
import {
  completeBlock,
  documentsOf,
  entityOrigins,
  FIELDS,
  isDay,
  isPersonKind,
  parisDay,
  parseBlock,
} from './fields'
import { fileSettings } from './parameters'
import { checkRegistry, comparedExtract, fileFacts, spendLookup } from './registry-check'
import {
  ACCOUNT_TASK,
  DECLARABLE,
  holderInPerson,
  openChange,
  openUpdate,
  residenceOf,
  selfCertified,
} from './update'

export { ACCOUNT_TASK } from './update'
/**
 * The blocks of an investor file (foundations, `file_block`): each kind is versioned, a change
 * writes a new row and supersedes the last. Who entered it is its source; declarative data
 * entered on the holder's behalf is confirmed by the holder afterwards (7.4, rule 1). Compliance
 * validates the blocks when it approves the file.
 */
export type FileBlock = typeof t.fileBlock.$inferSelect
export type BlockKind = (typeof t.fileBlockKind.enumValues)[number]

/** Where a block may change: before the review, while information is asked, at an update. */
export const OPEN_TO_HOLDER = ['draft', 'info_requested', 'update_due'] as const
/**
 * The back office also corrects during the review, and enters what reached it on a person's
 * approved file (D3 BO-21-saisir-envoye): the file keeps its approval, the new version waits on
 * the holder's confirmation (line 12 of the order's check), and on compliance's next review; an
 * account, on her code and the middle office's task (`bank-account.ts`, D3 v133).
 */
// A restricted file too: the back office may enter the update on the holder's behalf (8.4, rule 2).
const OPEN_TO_STAFF = [
  ...OPEN_TO_HOLDER,
  'submitted',
  'in_review',
  'approved',
  'restricted',
] as const
/** Blocks the holder declares, as opposed to documents or registry data. */
const DECLARATIVE: readonly BlockKind[] = [
  'identity',
  'contact',
  'wealth_and_source_of_funds',
  'suitability',
  'tax_residence',
  'pep_status',
]
const MAX_BLOCK_BYTES = 16 * 1024
/** Where what the back office enters reached it (D3 BO-21-saisir-envoye): never the app. */
const RECEIVED_BY = ['email', 'post', 'phone'] as const
/** D3 v127 « Saisir pour le compte de », by phone: whom the back office called. */
export const CALLEES = ['client', 'adviser'] as const
const HOUR = /^([01]\d|2[0-3]):[0-5]\d$/
const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i
const parisHour = (at: Date) =>
  at.toLocaleTimeString('sv-SE', { timeZone: 'Europe/Paris', hour: '2-digit', minute: '2-digit' })

/** Who enters a block, by the writer's audience (an adviser's is `adviser_on_behalf`, #1245). */
export const sourceOf = (w: Writer) =>
  w.rights.audience === 'investor'
    ? ('holder' as const)
    : w.rights.audience === 'partner'
      ? ('adviser_on_behalf' as const)
      : w.source === 'post'
        ? ('backoffice_from_post' as const)
        : w.source === 'phone'
          ? ('backoffice_from_phone' as const)
          : ('backoffice_from_email' as const)

/**
 * The blocks the back office may enter for a person holder now (D3 BO-21-saisir-envoye, « Ce que
 * vous saisissez »): its staff roles fill a file, the file is open to staff, the PEP block left
 * out (BO-31). Empty for any other session.
 */
export function staffEnters(
  rights: Rights,
  file: { status: string },
  holderType: string | null | undefined,
): BlockKind[] {
  if (rights.audience !== 'backoffice' || holderType !== 'person') return []
  if (!rights.staffRoles.some((role) => STAFF_RIGHTS[role].includes('file.fill'))) return []
  if (!(OPEN_TO_STAFF as readonly string[]).includes(file.status)) return []
  return (Object.keys(FIELDS) as BlockKind[]).filter((k) => !NOT_ENTERED_BY_STAFF.includes(k))
}

/** Two contact blocks the same but for the phone, keys in any order. */
const samePhoneAside = (data: Record<string, unknown>, prior: Record<string, unknown> | null) => {
  if (!prior) return false
  const plain = (v: unknown): unknown =>
    Array.isArray(v)
      ? v.map(plain)
      : isPlainObject(v)
        ? Object.fromEntries(
            Object.keys(v)
              .sort()
              .map((k) => [k, plain(v[k])]),
          )
        : v
  const { phone: _new, ...rest } = data
  const { phone: _old, ...was } = prior
  return JSON.stringify(plain(rest)) === JSON.stringify(plain(was))
}

const isPlainObject = (v: unknown): v is Record<string, unknown> =>
  typeof v === 'object' && v !== null && !Array.isArray(v)

export async function saveBlock(
  db: Database,
  w: Writer,
  fileId: string,
  input: {
    kind: BlockKind
    data: Record<string, unknown>
    validUntil?: string | null
    /** The back office's: the day what it enters was received, a Paris day (BO-21). */
    receivedAt?: string | null
    /** The back office's: why it enters it for the holder, on the line, staff's only. */
    reason?: string | null
    /** The back office's, by phone only (D3 v127): whom it called, `client` or `adviser`. */
    callee?: string | null
    /** The back office's, by phone only (D3 v127): the hour of the call, `HH:MM` in Paris. */
    calledAt?: string | null
    /**
     * The back office's, by e-mail or post: the piece received the entry rests on, held until
     * now and published with the save, one N10 (`documents/held.ts`).
     */
    documentId?: string | null
    /**
     * #335: the piece whose automatic reading this save accepts (« Pièce d'abord », INV-106).
     * The block names it, and this user read it: the line's source is then
     * `ai_proposal_accepted` (foundations 11.1, rule 3).
     */
    readingOf?: string | null
    /**
     * With `readingOf`, when only some values were accepted as read (PAR-23, D2 v208
     * `PAR-23-situation-etats` state 3): their names, kept on the line so that PAR-24 marks
     * each « Lu sur le document déposé »; the line is then the person's own, not the reading's.
     */
    readFields?: string[] | null
  },
  /**
   * INV-101: the holder changes the account of an approved file, confirmed by a code. The file
   * keeps its approval and the new version waits for review; `confirmed` uses the code inside
   * the write (`files/bank-account.ts`).
   */
  approved?: { confirmed: (tx: Tx) => Promise<void> },
  /**
   * INV-65: an entity's tax answers are saved by their section only (`entity-tax.ts`), which
   * checks the section under the file's lock before the write and settles its form after it, in
   * the same transaction. Without it, the generic route refuses the block.
   */
  entityTax?: {
    before: (tx: Tx) => Promise<Outcome<never> | null>
    after: (tx: Tx) => Promise<void>
  },
): Promise<Outcome<FileBlock>> {
  const decision = await authorize(db, w.rights, 'file.fill', { kind: 'investor_file', id: fileId })
  if (!decision.allowed) return decision.status === 404 ? notFound() : forbidden()
  if (!(t.fileBlockKind.enumValues as readonly string[]).includes(input.kind)) {
    return invalid({ kind: 'unknown' })
  }
  // The PEP block is entered by the holder and the adviser only (owner, 30 November 2026; BO-31).
  if (w.rights.audience === 'backoffice' && NOT_ENTERED_BY_STAFF.includes(input.kind)) {
    return forbidden()
  }
  // D3 BO-21-saisir-envoye: what the back office enters for the holder came by e-mail, post or
  // phone, on a day, for a reason; all three go on the line of the save.
  const staff = w.rights.audience === 'backoffice'
  const reason = staff ? (input.reason?.trim() ?? '') : ''
  if (staff) {
    const refused: Record<string, string> = {}
    if (!(RECEIVED_BY as readonly string[]).includes(w.source)) refused.source = 'required'
    const day = input.receivedAt ?? null
    if (day === null) refused.receivedAt = 'required'
    else if (!isDay(day)) refused.receivedAt = 'invalid'
    else if (day > parisDay(w.now)) refused.receivedAt = 'future'
    if (!reason) refused.reason = 'required'
    else if (reason.length > REASON_MAX) refused.reason = 'too_long'
    // Both optional; a call is said of a phone call only, an hour not to come.
    const { callee, calledAt } = input
    if (callee != null) {
      if (w.source !== 'phone') refused.callee = 'phone_only'
      else if (!(CALLEES as readonly string[]).includes(callee)) refused.callee = 'invalid'
    }
    if (calledAt != null) {
      if (w.source !== 'phone') refused.calledAt = 'phone_only'
      else if (!HOUR.test(calledAt)) refused.calledAt = 'invalid'
      else if (day === parisDay(w.now) && calledAt > parisHour(w.now)) refused.calledAt = 'future'
    }
    const { documentId } = input
    if (documentId != null) {
      if (!(HELD_SOURCES as readonly string[]).includes(w.source)) {
        refused.documentId = 'email_or_post_only'
      } else if (!UUID.test(documentId)) refused.documentId = 'unknown'
    }
    if (Object.keys(refused).length > 0) return invalid(refused)
  }
  if (!isPlainObject(input.data) || Object.keys(input.data).length === 0) {
    return invalid({ data: 'required' })
  }
  if (JSON.stringify(input.data).length > MAX_BLOCK_BYTES) return invalid({ data: 'too_large' })

  if (input.validUntil && Number.isNaN(Date.parse(input.validUntil))) {
    return invalid({ validUntil: 'invalid' })
  }
  const readingOf = input.readingOf?.toLowerCase() ?? null
  // The names only of values this save holds, never what they say.
  const readFields =
    readingOf !== null && Array.isArray(input.readFields)
      ? [...new Set(input.readFields.filter((f) => typeof f === 'string' && f in input.data))]
      : null
  const source = sourceOf(w)
  return atomically(db, async (tx) => {
    // The pieces a person's block names; an entity's names none yet.
    let carried: string[] = []
    let extracted = false
    // D3 v137 BO-21-saisir-identite-recto: a card's other face, received apart and held too.
    let otherFace: { path: string; id: string } | null = null
    const [file] = await tx
      .select()
      .from(t.investorFile)
      .where(eq(t.investorFile.id, fileId))
      .for('update')
    if (!file) return notFound()
    // A person's block has its fields (`fields.ts`); an entity's waits for the entity steps (S-C).
    const [holder] = await tx
      .select({ type: t.holder.type, email: t.person.email, firmId: t.holder.adviserFirmId })
      .from(t.holder)
      .leftJoin(t.person, eq(t.person.id, t.holder.personId))
      .where(eq(t.holder.id, file.holderId))
    // D1 v228 `ProfilCoordonnees`, « Mon numéro de téléphone seulement »: on an approved file,
    // the holder changes the phone of the contact block, nothing else, with no proof; the file
    // keeps its approval and the block its status.
    const phoneOnly =
      !staff &&
      !approved &&
      source === 'holder' &&
      input.kind === 'contact' &&
      file.status === 'approved' &&
      file.isCurrent === 'yes' &&
      holder?.type === 'person' &&
      // The holder in person, never an account with a grant or an adviser on her behalf.
      !w.onBehalfOfHolderId &&
      (await holderInPerson(tx, fileId, w.rights.userId))
    const open: readonly string[] = staff
      ? OPEN_TO_STAFF.filter((s) => s !== 'approved' || holder?.type === 'person')
      : (approved && input.kind === 'bank_details' && file.isCurrent === 'yes') || phoneOnly
        ? ['approved']
        : // A restricted file is still updated by its holder: the update lifts what it holds (8.4).
          [...OPEN_TO_HOLDER, 'restricted']
    if (!open.includes(file.status)) return wrongStatus(file.status)
    if (approved) await approved.confirmed(tx)
    let data = input.data
    let validUntil = input.validUntil ?? null
    let prior: Record<string, unknown> | null = null
    if (holder?.type === 'person' && isPersonKind(input.kind)) {
      // BO-94's lists and rules (`parameters.ts`), read with the write.
      const settings = await fileSettings(tx)
      const shape = parseBlock(input.kind, input.data, {
        bands: settings.bands,
        sectors: settings.sectors.codes,
      })
      if ('refused' in shape) return invalid(shape.refused)
      // A block names its documents by id: only the holder's own, not deleted. A piece held for
      // an entry (`held.ts`) only when it is the one this save publishes: else she would be
      // asked about a piece she cannot open.
      const named = documentsOf(shape.data)
      otherFace = staff && input.kind === 'identity' ? otherFaceOf(named, input.documentId) : null
      if (named.length > 0) {
        const owned = await tx
          .select({
            id: t.document.id,
            visibility: t.document.visibility,
            uploadedBy: t.document.uploadedBy,
            publishedAt: t.document.publishedAt,
            category: t.document.category,
            investorFileId: t.document.investorFileId,
          })
          .from(t.document)
          .where(
            and(
              inArray(
                t.document.id,
                named.map((d) => d.id),
              ),
              eq(t.document.holderId, file.holderId),
              isNull(t.document.deletedAt),
            ),
          )
          // A withdrawal of the adviser's waits for this save, or this save for it.
          .for('update')
        // « Aider le client » (D2 v184 `PAR-26-aide`): the adviser's piece dropped in the drawer,
        // kept from the holder until now, joins her file with the block that names it.
        const unsent = (o: (typeof owned)[number]) =>
          w.rights.audience === 'partner' &&
          o.visibility === 'staff_only' &&
          o.publishedAt === null &&
          o.uploadedBy === w.rights.userId &&
          o.investorFileId === fileId &&
          (AID_BLOCK_CATEGORIES as readonly string[]).includes(o.category)
        const unknown = named.filter(
          (d) =>
            !owned.some(
              (o) =>
                o.id === d.id &&
                (o.visibility !== 'staff_only' ||
                  unsent(o) ||
                  (staff && input.documentId === d.id) ||
                  (otherFace?.path === d.path && otherFace.id === d.id)),
            ),
        )
        if (unknown.length > 0) {
          return invalid(Object.fromEntries(unknown.map((d) => [d.path, 'unknown_document'])))
        }
        const joining = owned.filter(unsent).map((o) => o.id)
        if (joining.length > 0) {
          await tx
            .update(t.document)
            .set({ visibility: 'holder', publishedAt: w.now })
            .where(and(inArray(t.document.id, joining), isNull(t.document.deletedAt)))
        }
      }
      carried = named.map((d) => d.id.toLowerCase())
      const [previous] = await tx
        .select({ data: t.fileBlock.data })
        .from(t.fileBlock)
        .where(
          and(
            eq(t.fileBlock.investorFileId, fileId),
            eq(t.fileBlock.kind, input.kind),
            isNull(t.fileBlock.supersededAt),
          ),
        )
      const made = completeBlock(input.kind, shape.data, {
        previous: previous?.data ?? null,
        onBehalf: source !== 'holder',
        email: holder.email ?? null,
        birthDate: typeof shape.data.birthDate === 'string' ? shape.data.birthDate : null,
        today: parisDay(w.now),
        idCardExtension: settings.idCardExtension,
      })
      if ('refused' in made) return invalid(made.refused)
      prior = (previous?.data as Record<string, unknown> | undefined) ?? null
      data = made.data
      if (phoneOnly && !samePhoneAside(data, prior)) return invalid({ data: 'phone_only' })
      // The identity document drives the update requests: the block lasts until its end.
      const doc = data.idDocument as { effectiveExpiresOn?: string } | undefined
      if (input.kind === 'identity' && doc?.effectiveExpiresOn) validUntil = doc.effectiveExpiresOn
    } else if (holder && holder.type !== 'person' && input.kind === 'wealth_and_source_of_funds') {
      // INV-66 for an entity: its origins are codes core knows (#721 point 25.1).
      const checked = entityOrigins(input.data)
      if ('refused' in checked) return invalid(checked.refused)
      data = checked.data
    } else if (holder && holder.type !== 'person' && input.kind === 'identity') {
      // INV-62 for an entity: its answers only; the register's facts, its kind and its accounts
      // stay as the block held them (`entity-identity-rules.ts`). The adviser's « Aider le
      // client » also enters a new register extract (D2 v184 `PAR-26-aide` 20 a), alone or with
      // the answers.
      const extracting = w.rights.audience === 'partner' && 'registryExtract' in input.data
      const others = Object.keys(input.data).filter(
        (k) => k !== 'answers' && !(extracting && k === 'registryExtract'),
      )
      if (others.length > 0) return invalid(Object.fromEntries(others.map((k) => [k, 'read_only'])))
      let extract: CompanyExtract | null = null
      let takeName = false
      if (extracting) {
        const e = parseExtract(input.data.registryExtract, parisDay(w.now))
        if ('refused' in e) return invalid(e.refused)
        extract = e.extract
        // Compared with the register and the file (D2 v216 `PAR-26-kbis`): another company's
        // number is the only refusal (422); a gap left in place goes to compliance with the file,
        // journaled for it, and a register that did not answer is compared again later.
        const facts = await fileFacts(tx, fileId, w.now)
        // A real number other than the file's spends one of the day's register searches.
        const refused = facts
          ? await spendLookup(
              tx,
              w,
              { id: fileId, holderId: file.holderId, registrationNumber: facts.registrationNumber },
              extract.registrationNumber ?? null,
            )
          : null
        if (refused) return refused
        const note = facts
          ? await checkRegistry(tx as unknown as Database, facts, extract, w.now)
          : null
        const other = note?.lines.find((l) => l.kind === 'other_company')
        if (other?.kind === 'other_company') return otherCompany(other.read, other.company)
        if (note) {
          extract = comparedExtract(extract, note, parisDay(w.now), w.rights.userId)
          takeName = note.lines.some((l) => l.kind === 'file_differs' && l.field === 'legalName')
          // A gap, or a comparison that found none: the latest line says this piece's state (v70 4 a).
          if (note.lines.some((l) => l.kind !== 'file_differs') || note.compared.length > 0) {
            await record(tx, w, {
              subjectType: 'investor_file',
              subjectId: fileId,
              holderId: file.holderId,
              action: 'file.registry_compared',
              after: { documentId: extract.documentId, lines: note.lines, compared: note.compared },
              staffOnly: true,
            })
          }
        }
        // Its piece: the holder's register extract, not deleted; an adviser's unsent one joins
        // the file with this save (as a person's identity piece, above), else it is refused.
        const [piece] = await tx
          .select({
            id: t.document.id,
            visibility: t.document.visibility,
            uploadedBy: t.document.uploadedBy,
            publishedAt: t.document.publishedAt,
            investorFileId: t.document.investorFileId,
          })
          .from(t.document)
          .where(
            and(
              eq(t.document.id, extract.documentId),
              eq(t.document.holderId, file.holderId),
              eq(t.document.category, REGISTRY_CATEGORY),
              isNull(t.document.deletedAt),
            ),
          )
          .for('update')
        const unsent =
          !!piece &&
          piece.visibility === 'staff_only' &&
          piece.publishedAt === null &&
          piece.uploadedBy === w.rights.userId &&
          piece.investorFileId === fileId
        if (!piece || (piece.visibility === 'staff_only' && !unsent)) {
          return invalid({ 'registryExtract.documentId': 'unknown_document' })
        }
        if (unsent) {
          await tx
            .update(t.document)
            .set({ visibility: 'holder', publishedAt: w.now })
            .where(eq(t.document.id, piece.id))
        }
        carried = [piece.id]
        extracted = true
      }
      const parsed =
        input.data.answers === undefined && extracting ? null : parseAnswers(input.data.answers)
      if (parsed && 'refused' in parsed) return invalid(parsed.refused)
      // « Demander à être traité en professionnel »: its pieces, the holder's own, not deleted,
      // and not kept from the holder.
      const asked = parsed?.answers.categoryRequest?.documentIds ?? []
      if (asked.length > 0) {
        const owned = await tx
          .select({ id: t.document.id })
          .from(t.document)
          .where(
            and(
              inArray(t.document.id, asked),
              eq(t.document.holderId, file.holderId),
              isNull(t.document.deletedAt),
              ne(t.document.visibility, 'staff_only'),
            ),
          )
        if (owned.length !== asked.length) {
          return invalid({ 'categoryRequest.documentIds': 'unknown_document' })
        }
      }
      const [previous] = await tx
        .select({ data: t.fileBlock.data })
        .from(t.fileBlock)
        .where(
          and(
            eq(t.fileBlock.investorFileId, fileId),
            eq(t.fileBlock.kind, 'identity'),
            isNull(t.fileBlock.supersededAt),
          ),
        )
      const answered = parsed ? mergeIdentity(previous?.data, parsed.answers) : previous?.data
      data = extract ? withExtract(answered, extract, takeName) : (answered ?? {})
    } else if (holder && holder.type !== 'person' && input.kind === 'tax_residence') {
      // INV-65 for an entity: its answers only; the status confirmed, the form sent and the keys
      // INV-68's summary reads stay as the block held them (`entity-tax-rules.ts`), written by the
      // section's own gestures (`entity-tax.ts`).
      if (!entityTax) return invalid({ kind: 'section_only' })
      const refused = await entityTax.before(tx)
      if (refused) return refused
      const others = Object.keys(input.data).filter((k) => k !== 'answers')
      if (others.length > 0) return invalid(Object.fromEntries(others.map((k) => [k, 'read_only'])))
      const parsed = parseTaxAnswers(input.data.answers)
      if ('refused' in parsed) return invalid(parsed.refused)
      const current = async (kind: 'identity' | 'tax_residence') => {
        const [row] = await tx
          .select({ data: t.fileBlock.data })
          .from(t.fileBlock)
          .where(
            and(
              eq(t.fileBlock.investorFileId, fileId),
              eq(t.fileBlock.kind, kind),
              isNull(t.fileBlock.supersededAt),
            ),
          )
        return (row?.data as Record<string, unknown> | undefined) ?? null
      }
      const previous = await current('tax_residence')
      data = mergeTax(
        previous,
        parsed.answers,
        registerCountryOf(await current('identity'), previous),
      )
    }
    const [current] = await tx
      .update(t.fileBlock)
      .set({ supersededAt: w.now })
      .where(
        and(
          eq(t.fileBlock.investorFileId, fileId),
          eq(t.fileBlock.kind, input.kind),
          isNull(t.fileBlock.supersededAt),
        ),
      )
      .returning({ version: t.fileBlock.version, status: t.fileBlock.status })
    const [block] = await tx
      .insert(t.fileBlock)
      .values({
        investorFileId: fileId,
        kind: input.kind,
        version: (current?.version ?? 0) + 1,
        data,
        validUntil,
        status: phoneOnly ? (current?.status ?? 'pending_validation') : 'pending_validation',
        source,
        enteredBy: w.rights.userId,
        confirmedByHolderAt: source === 'holder' ? w.now : null,
        createdAt: w.now,
      })
      .returning()
    // A reading accepted (#335; foundations 11.1, rule 3): of a piece the block carries, or of the
    // piece received the back office's save publishes, read by this user (`readPiece`,
    // `piece-reading.ts`; `readReceived`); the line's source then says so, `after.source` the
    // channel.
    const readable =
      staff && input.documentId != null ? [...carried, input.documentId.toLowerCase()] : carried
    const [read] =
      readingOf !== null && readable.includes(readingOf)
        ? await tx
            .select({ id: t.timelineEvent.id })
            .from(t.timelineEvent)
            .where(
              and(
                eq(t.timelineEvent.action, DOCUMENT_READ),
                eq(t.timelineEvent.actorUserId, w.rights.userId),
                sql`${readingOf} in (${t.timelineEvent.after}->>'pieceDocumentId', ${t.timelineEvent.after}->>'receivedDocumentId')`,
              ),
            )
            .limit(1)
        : readingOf !== null &&
            holder?.firmId != null &&
            (await prefillReadBy(tx, w.rights.userId, readingOf, holder.firmId))
          ? // PAR-23: the document read before the client existed, never filed (`clients/prefill.ts`),
            // in the client's own firm.
            [{ id: readingOf }]
          : []
    if (readingOf !== null && !read) return invalid({ readingOf: 'unknown' })
    // Every value as read: the reading's proposal accepted; some only: the person's, the names
    // of those read kept on the line.
    const accepted = Boolean(read) && readFields === null
    const partly = Boolean(read) && readFields !== null && readFields.length > 0
    // The timeline names the block, never its content.
    await record(tx, accepted ? { ...w, source: 'ai_proposal_accepted' } : w, {
      subjectType: 'investor_file',
      subjectId: fileId,
      holderId: file.holderId,
      action: 'file.block_saved',
      after: {
        kind: input.kind,
        version: block?.version,
        source,
        ...(partly ? { readFields } : {}),
        // A register extract dropped by the adviser (« Extrait du registre déposé », D2 v219 4).
        ...(extracted ? { extract: true } : {}),
        ...(staff ? { receivedAt: input.receivedAt } : {}),
        ...(staff && input.callee != null ? { callee: input.callee } : {}),
        ...(staff && input.calledAt != null ? { calledAt: input.calledAt } : {}),
        ...(staff && input.documentId != null ? { documentId: input.documentId } : {}),
        // An account the back office enters on her approved file is hers once she confirms it
        // by code, whatever the file becomes meanwhile (`awaitsCode`).
        ...(staff && input.kind === 'bank_details' && accountIn(data) && changesAccount(file)
          ? { byCode: true }
          : {}),
      },
      ...(staff ? { reason } : {}),
    })
    // INV-106: the holder's new tax block, certified, is the self-certification a declared
    // change of residence asks (8.4, rule 3).
    if (input.kind === 'tax_residence' && source === 'holder') {
      await selfCertified(tx, w, file, data)
    }
    // A new country of residence, entered by the holder or on their behalf, opens the update as
    // a declaration does (8.4: « a change of tax residence »).
    const moved = residenceOf(data)
    const from = residenceOf(prior)
    // In the investor portal, the holder in person, as `declareChange` holds it: a preparer
    // or another account with a grant saves the address without declaring a change.
    if (
      input.kind === 'contact' &&
      file.isCurrent === 'yes' &&
      DECLARABLE.includes(file.status) &&
      holder?.type === 'person' &&
      from !== null &&
      moved !== null &&
      moved !== from &&
      (w.rights.audience !== 'investor' ||
        (!w.onBehalfOfHolderId && (await holderInPerson(tx, fileId, w.rights.userId))))
    ) {
      await openChange(tx, w, file, from, moved)
    }
    // The piece the entry rests on reaches the holder now, and only now, with its one N10
    // (foundations 10). A second save of the same letter (another block) names it again,
    // published already: nothing more.
    if (staff && input.documentId != null) {
      // Its staff line carries the entry's reason, and its day when the filing gave none (#385).
      const entry = { reason, receivedAt: input.receivedAt ?? null }
      // The save comes as its piece came: an e-mail's entry by e-mail, a letter's by post. Only
      // a piece `publishHeld` takes is checked; any other is `unknown` below.
      const [piece] = await tx
        .select({ source: t.document.source })
        .from(t.document)
        .where(heldPiece(input.documentId, file.holderId))
      if (piece && piece.source !== w.source) return invalid({ documentId: 'other_source' })
      if (!(await publishHeld(tx, w, file.holderId, input.documentId, { entry }))) {
        return invalid({ documentId: 'unknown' })
      }
      // The card's other face, when it is a piece still held, came by the same channel and is
      // published with the entry; one published already, or the holder's or her firm's, is
      // carried as it is.
      if (otherFace) {
        const [face] = await tx
          .select({ source: t.document.source })
          .from(t.document)
          .where(
            and(heldPiece(otherFace.id, file.holderId), eq(t.document.visibility, 'staff_only')),
          )
        if (face && face.source !== w.source) return invalid({ [otherFace.path]: 'other_source' })
        if (face && !(await publishHeld(tx, w, file.holderId, otherFace.id, { entry }))) {
          return invalid({ [otherFace.path]: 'unknown_document' })
        }
      }
    }
    // A mandate names one account: on another, the debits not yet collected wait for a new
    // one. From the holder's own change; one entered for them waits for their confirmation.
    // An account not whole yet (saved as typed, PRD 1.3) names none: `accountChanged` holds it.
    if (input.kind === 'bank_details' && file.isCurrent === 'yes' && source === 'holder') {
      await accountChanged(tx, w, file.holderId, accountIn(data))
    }
    // An account the back office enters supersedes the one the middle office was to review
    // (BO-41-compte): nothing is left for that task.
    if (input.kind === 'bank_details' && staff) {
      await closeTasks(tx, w, { investorFileId: fileId, kind: ACCOUNT_TASK })
    }
    // An account the back office enters waits for the holder's confirmation, by code on an
    // approved file (D3 v133 BO-21-saisir-banque): she is told, as for declarative data.
    if (
      source !== 'holder' &&
      (DECLARATIVE.includes(input.kind) ||
        (staff &&
          input.kind === 'bank_details' &&
          accountIn(data) !== null &&
          changesAccount(file)))
    ) {
      const place = await holderPlace(tx, file.holderId)
      await notify(tx, w, await clientUsers(tx, place, ['preparer', 'signatory']), {
        code: 'N16',
        subjectType: 'investor_file',
        subjectId: fileId,
        target: '/file',
      })
    }
    if (entityTax && holder && holder.type !== 'person' && input.kind === 'tax_residence') {
      await entityTax.after(tx)
    }
    return ok(block as FileBlock)
  })
}

/** A piece of the holder's filed by the back office as it came (`held.ts`), not deleted. */
const heldPiece = (id: string, holderId: string) =>
  and(
    eq(t.document.id, id),
    eq(t.document.holderId, holderId),
    eq(t.document.category, CORRESPONDENCE),
    inArray(t.document.source, [...HELD_SOURCES]),
    isNull(t.document.deletedAt),
  )

/**
 * The identity block's other face when the piece received is one of its two (D3 v137
 * BO-21-saisir-identite-recto: « l'autre face rejoint la même pièce »), else null.
 */
function otherFaceOf(named: { path: string; id: string }[], received: string | null | undefined) {
  if (received == null) return null
  const face = (path: string) => named.find((d) => d.path === path)
  const [front, back] = [face('idDocument.documentId'), face('idDocument.backDocumentId')]
  if (front?.id === received && back && back.id !== received) return back
  if (back?.id === received && front && front.id !== received) return front
  return null
}

/**
 * The holder confirms declarative data entered on its behalf, or, during an update (INV-106),
 * a block not confirmed since the update opened (« Confirmer », 8.4 rule 1). Never on behalf.
 */
export async function confirmBlock(
  db: Database,
  w: Writer,
  blockId: string,
  /**
   * An account entered for the holder of an approved file is a change of account: confirmed by
   * its code only (INV-45, rule 5; D3 v133 BO-21-saisir-banque), which `confirmEnteredAccount`
   * checks and spends here, in the confirmation's write.
   */
  account?: { confirmed: (tx: Tx) => Promise<void> },
): Promise<Outcome<FileBlock>> {
  const [block] = await db.select().from(t.fileBlock).where(eq(t.fileBlock.id, blockId))
  if (!block) return notFound()
  const decision = await authorize(db, w.rights, 'file.fill', {
    kind: 'investor_file',
    id: block.investorFileId,
  })
  if (!decision.allowed) return decision.status === 404 ? notFound() : forbidden()
  if (w.rights.audience !== 'investor' || w.onBehalfOfHolderId) return forbidden()
  if (block.supersededAt) return wrongStatus('confirmed')
  // Confirmed before: only an update opened since asks it again.
  let before: Date | null = null
  if (block.confirmedByHolderAt) {
    const [file] = await db
      .select({ id: t.investorFile.id, status: t.investorFile.status })
      .from(t.investorFile)
      .where(eq(t.investorFile.id, block.investorFileId))
    const update = file ? await openUpdate(db, file) : null
    if (!update || block.confirmedByHolderAt.getTime() >= update.since.getTime()) {
      return wrongStatus('confirmed')
    }
    before = update.since
    // The holder in person confirms again, never a preparer or another account (8.4, rule 2).
    if (!(await holderInPerson(db, block.investorFileId, w.rights.userId))) return forbidden()
  }
  // An account the back office entered on her approved file is the holder's to confirm in
  // person, by her code, never a preparer's nor another account's (D3 v133 BO-21-saisir-banque).
  const byCode = !before && (await awaitingCode(db, block.id))
  if (byCode && !(await holderInPerson(db, block.investorFileId, w.rights.userId))) {
    return forbidden()
  }
  return atomically(db, async (tx) => {
    // A change of account locks its file first, as a save does.
    if (account) {
      await tx
        .select({ id: t.investorFile.id })
        .from(t.investorFile)
        .where(eq(t.investorFile.id, block.investorFileId))
        .for('update')
    }
    const [after] = await tx
      .update(t.fileBlock)
      .set({ confirmedByHolderAt: w.now })
      .where(
        and(
          eq(t.fileBlock.id, blockId),
          before
            ? lt(t.fileBlock.confirmedByHolderAt, before)
            : isNull(t.fileBlock.confirmedByHolderAt),
          isNull(t.fileBlock.supersededAt),
        ),
      )
      .returning()
    if (!after) return wrongStatus('confirmed')
    const [file] = await tx
      .select({
        holderId: t.investorFile.holderId,
        isCurrent: t.investorFile.isCurrent,
        status: t.investorFile.status,
        vigilanceLevel: t.investorFile.vigilanceLevel,
      })
      .from(t.investorFile)
      .where(eq(t.investorFile.id, block.investorFileId))
    if (byCode) {
      // A file no longer current changes no account: nothing is confirmed, the code is kept.
      if (file?.isCurrent !== 'yes') return wrongStatus(file?.status ?? 'missing')
      if (!account) return invalid({ code: 'required' })
      await account.confirmed(tx)
    } else if (account) {
      return wrongStatus(file?.status ?? 'missing')
    }
    await record(tx, w, {
      subjectType: 'investor_file',
      subjectId: block.investorFileId,
      holderId: file?.holderId ?? null,
      action: 'file.block_confirmed',
      after: { kind: block.kind, version: block.version },
    })
    // Confirmed unchanged during an update, at low or standard risk, the block is up to date
    // again, unless its own date says otherwise (investor PRD 1.2; 8.4, rule 5).
    let confirmed = after
    if (before && file?.vigilanceLevel !== 'enhanced' && UNDUE(after, w.now)) {
      const [fresh] = await tx
        .update(t.fileBlock)
        .set({ status: 'up_to_date' })
        .where(eq(t.fileBlock.id, blockId))
        .returning()
      confirmed = fresh ?? after
    }
    // An account entered on the holder's behalf is theirs from this confirmation.
    // A block reconfirmed at an update was the holder's already: nothing changes hands.
    if (block.kind === 'bank_details' && file?.isCurrent === 'yes' && !before) {
      await accountChanged(tx, w, file.holderId, accountIn(block.data))
    }
    return ok(confirmed)
  })
}

/** The files where a new account is a change of account, confirmed by code (`bank-account.ts`). */
export const CHANGES_ON = ['approved'] as const
/** A block the back office entered (BO-21), by whichever channel. */
export const enteredByStaff = (block: { source: string }) => block.source.startsWith('backoffice_')
/** Whether an account the back office enters on this file is confirmed by the holder's code. */
export const changesAccount = (file?: { status: string; isCurrent: string | null } | null) =>
  Boolean(
    file && file.isCurrent === 'yes' && (CHANGES_ON as readonly string[]).includes(file.status),
  )

/** A block aged by the schedule whose own date is not within the due-soon window. */
const UNDUE = (block: { status: string; validUntil: string | null }, now: Date) => {
  if (block.status !== 'due_soon' && block.status !== 'overdue') return false
  const soon = new Date(now.getTime() + DUE_SOON_DAYS * 86_400_000).toISOString().slice(0, 10)
  return block.validUntil === null || block.validUntil > soon
}
/** How far ahead a block is « due soon » (the schedule's window, `reviews.ts`). */
const DUE_SOON_DAYS = 90
