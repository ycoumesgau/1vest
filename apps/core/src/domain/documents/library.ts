import { createHash, randomUUID } from 'node:crypto'
import { and, desc, eq, gte, ilike, inArray, isNull, lt, or, type SQL, sql } from 'drizzle-orm'
import { authorize, type Rights } from '../access/authorize'
import { readsFundReport } from '../access/report-readers'
import type { Database } from '../db/client'
import * as t from '../db/schema'
import { capReached, DOCUMENT_READ, dailyCap, UPLOAD_PREPARED } from '../demo/caps'
import { isDay } from '../files/fields'
import { atomically, invalid, notFound, type Outcome, ok, wrongStatus } from '../outcome'
import { holderNames } from '../reads'
import { ReadingUnavailable, type Scan } from '../subscriptions/paper-reading'
import { adviserUsers, clientUsers, holderPlace } from '../subscriptions/people'
import { notify, record, type Tx, type Writer } from '../write'
import { listedHere, mayDrop } from './library-access'
import {
  CATALOGUE_CATEGORIES,
  CATEGORY_ALIASES,
  GENERIC_CATEGORIES,
  LIBRARY_CATEGORIES,
  type LibraryCategory,
  PERSONAL_CATEGORIES,
  REPORT_CATEGORIES,
} from './library-categories'
import { pageCountOf } from './pages'
import { ACCEPTED_TYPES, type AcceptedType, MAX_UPLOAD_BYTES, type Storage } from './storage'

/**
 * BO-70 « Documents » (back-office PRD; D3 v160): the library of the funds' and the holders'
 * documents, and « Déposer un document », one file at a time. The file comes first: it goes to a
 * key of the library, the automatic reading proposes what it is and what it attaches to, a person
 * checks every field, sees who will read it, and publishes. Nothing is visible to a client or a
 * firm before « Publier » (foundations 10): a document row exists only once published, since a
 * document needs its attachment. A KYC piece is never here: it stays in the investor's file.
 */

/** Where a file dropped in the library waits for its publication. */
export const LIBRARY_PREFIX = 'library/'
const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i
const TITLE_MAX = 200
const FILE_NAME_MAX = 200

/** The library's code of a filed category. */
const libraryCodeOf = (category: string): string =>
  (Object.entries(CATEGORY_ALIASES) as [string, readonly string[]][]).find(([, codes]) =>
    codes.includes(category),
  )?.[0] ?? category
export type LibraryClass = 'generic' | 'personal'

export const classOf = (category: string): LibraryClass | null =>
  (GENERIC_CATEGORIES as readonly string[]).includes(category)
    ? 'generic'
    : (PERSONAL_CATEGORIES as readonly string[]).includes(category)
      ? 'personal'
      : null

/** The visibility a published document of the library takes. */
export const visibilityOf = (category: string) =>
  (CATALOGUE_CATEGORIES as readonly string[]).includes(category)
    ? ('catalogue' as const)
    : (REPORT_CATEGORIES as readonly string[]).includes(category)
      ? ('fund_holders' as const)
      : ('holder' as const)

// ---------------------------------------------------------------------------------------------
// The automatic reading

/** One value read: as written, the page it was read on (from 1), and whether it read clearly. */
export type Read<T> = { value: T; page: number | null; clear: boolean | null } | null

/** What the engine reads of a document dropped in the library, as written. */
export type LibraryRead = {
  category: Read<LibraryCategory>
  title: Read<string>
  fund: Read<string>
  isin: Read<string>
  holder: Read<string>
  subscriptionReference: Read<string>
  periodEnd: Read<string>
  language: Read<'fr' | 'en'>
  pageCount: number | null
}
/**
 * Reads a document; `fileName`, when given (BO-71's files), is read as a hint beside the content
 * (back-office PRD, BO-71: « d'après le nom du fichier et son contenu »).
 */
export type LibraryEngine = { library(scan: Scan & { fileName?: string }): Promise<LibraryRead> }

/** A value proposed (D0 ProposedField): the page it was read on, and how clearly. */
export type Proposed<T> = { value: T; page: number | null; confidence: 'clear' | 'uncertain' }

/** What the reading proposes for one file, matched against the data. */
export type LibraryProposal = {
  class: Proposed<LibraryClass> | null
  category: Proposed<LibraryCategory> | null
  title: Proposed<string> | null
  fundId: Proposed<string> | null
  shareClassId: Proposed<string> | null
  holderId: Proposed<string> | null
  subscriptionId: Proposed<string> | null
  periodEnd: Proposed<string> | null
  language: Proposed<'fr' | 'en'> | null
  /** A holder's name read but matching none, or several (BO-71: « lu en partie : « Hervou » »). */
  holderPartial: string | null
  pageCount: number | null
}

const fold = (s: string) =>
  s
    .normalize('NFD')
    .replace(/\p{M}/gu, '')
    .toLocaleLowerCase('fr')
    .replace(/[^\p{L}\p{N}]+/gu, ' ')
    .trim()
const confidenceOf = (r: { clear: boolean | null }) =>
  r.clear === true ? ('clear' as const) : ('uncertain' as const)
const proposed = <T>(r: Read<unknown>, value: T | null): Proposed<T> | null =>
  r && value !== null ? { value, page: r.page, confidence: confidenceOf(r) } : null

/**
 * What is read, matched to the data: an ISIN gives its share class and fund; a fund named as the
 * data writes it gives the fund; a subscription's reference gives it and its holder; a holder's
 * name gives the holder only when exactly one bears it. Nothing is guessed past that.
 */
export async function matchRead(db: Database | Tx, read: LibraryRead): Promise<LibraryProposal> {
  let fundId: Proposed<string> | null = null
  let shareClassId: Proposed<string> | null = null
  const isin = read.isin?.value?.replace(/\s+/g, '').toUpperCase()
  if (read.isin && isin && /^[A-Z]{2}[A-Z0-9]{9}\d$/.test(isin)) {
    const [cls] = await db
      .select({ id: t.shareClass.id, fundId: t.shareClass.fundId })
      .from(t.shareClass)
      .where(eq(t.shareClass.isin, isin))
    if (cls) {
      shareClassId = proposed(read.isin, cls.id)
      fundId = proposed(read.isin, cls.fundId)
    }
  }
  if (!fundId && read.fund?.value) {
    const wanted = fold(read.fund.value)
    const funds = await db
      .select({ id: t.fund.id, name: t.fund.name, shortName: t.fund.shortName })
      .from(t.fund)
    const hits = funds.filter((f) => fold(f.name) === wanted || fold(f.shortName) === wanted)
    if (hits.length === 1) fundId = proposed(read.fund, (hits[0] as { id: string }).id)
  }
  let holderId: Proposed<string> | null = null
  let subscriptionId: Proposed<string> | null = null
  const reference = read.subscriptionReference?.value?.replace(/\s+/g, '').toUpperCase()
  if (read.subscriptionReference && reference) {
    const [sub] = await db
      .select({ id: t.subscription.id, holderId: t.subscription.holderId })
      .from(t.subscription)
      .where(and(eq(t.subscription.reference, reference), staffReadable))
    if (sub?.holderId) {
      subscriptionId = proposed(read.subscriptionReference, sub.id)
      holderId = proposed(read.subscriptionReference, sub.holderId)
    }
  }
  let holderPartial: string | null = null
  if (!holderId && read.holder?.value) {
    const wanted = fold(read.holder.value)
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
    const named = rows.map((r) => ({
      id: r.id,
      name: fold(r.legalName ?? [r.firstNames, r.lastName].filter(Boolean).join(' ')),
      reversed: fold([r.lastName, r.firstNames].filter(Boolean).join(' ')),
    }))
    const hits = named.filter((h) => h.name === wanted || h.reversed === wanted)
    if (hits.length === 1) holderId = proposed(read.holder, (hits[0] as { id: string }).id)
    else holderPartial = read.holder.value.trim().slice(0, 80) || null
  }
  const category = read.category?.value && classOf(read.category.value) ? read.category : null
  const klass: LibraryClass | null = holderId
    ? 'personal'
    : category
      ? classOf(category.value as string)
      : fundId
        ? 'generic'
        : null
  // The class is read where the attachment was: the order's reference, the holder's name, else
  // the category, else the fund.
  const classRead = holderId
    ? subscriptionId
      ? read.subscriptionReference
      : read.holder
    : category
      ? category
      : (read.isin ?? read.fund)
  const periodEnd =
    read.periodEnd?.value && isDay(read.periodEnd.value) ? read.periodEnd.value : null
  const title = read.title?.value?.trim().replace(/\s+/g, ' ').slice(0, TITLE_MAX) || null
  const language =
    read.language?.value === 'fr' || read.language?.value === 'en' ? read.language.value : null
  return {
    class: proposed(classRead ?? null, klass),
    // A category of the other class than the attachment read is not proposed.
    category:
      category && klass && classOf(category.value as string) === klass
        ? proposed(category, category.value as LibraryCategory)
        : null,
    title: proposed(read.title, title),
    fundId: klass === 'personal' ? null : fundId,
    shareClassId: klass === 'personal' ? null : shareClassId,
    holderId,
    subscriptionId,
    periodEnd: proposed(read.periodEnd, periodEnd),
    language: proposed(read.language, language),
    holderPartial,
    pageCount: read.pageCount,
  }
}

// ---------------------------------------------------------------------------------------------
// The single upload

export { withdrawnFromLibrary } from './library-access'
export {
  CATALOGUE_CATEGORIES,
  CATEGORY_ALIASES,
  GENERIC_CATEGORIES,
  LIBRARY_CATEGORIES,
  type LibraryCategory,
  mayDrop,
  PERSONAL_CATEGORIES,
  REPORT_CATEGORIES,
}

const keyOf = (id: string) => `${LIBRARY_PREFIX}${id}`

/**
 * Step 1, `POST /v1/backoffice/documents/library/uploads`: a signed URL under the library's
 * prefix, spending the day's uploads as every single upload does.
 */
export async function prepareLibraryUpload(
  db: Database,
  w: Writer,
  storage: Storage,
  input: { mimeType: string; sizeBytes: number },
): Promise<Outcome<{ key: string; url: string; token: string }>> {
  if (!(await mayDrop(db, w.rights))) return notFound()
  if (input.mimeType !== 'application/pdf') return invalid({ mimeType: 'not_accepted' })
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
      after: { mimeType: input.mimeType, sizeBytes: input.sizeBytes, libraryKey: keyOf(id) },
      staffOnly: true,
    })
    return ok(keyOf(id))
  })
  if (!prepared.ok) return prepared
  return ok({ key: prepared.value, ...(await storage.signedUploadUrl(prepared.value)) })
}

/** The caller's own library key, prepared by them and not yet published: its id, or null. */
async function ownKey(db: Database | Tx, w: Writer, key: unknown): Promise<string | null> {
  if (typeof key !== 'string' || !key.startsWith(LIBRARY_PREFIX)) return null
  const id = key.slice(LIBRARY_PREFIX.length)
  if (!UUID.test(id)) return null
  const [prepared] = await db
    .select({ id: t.timelineEvent.id })
    .from(t.timelineEvent)
    .where(
      and(
        eq(t.timelineEvent.action, UPLOAD_PREPARED),
        eq(t.timelineEvent.subjectId, id),
        eq(t.timelineEvent.actorUserId, w.rights.userId),
        sql`${t.timelineEvent.after}->>'libraryKey' = ${key}`,
      ),
    )
    .limit(1)
  return prepared ? id : null
}

/** A PDF by its first bytes, within the size: what the library publishes. */
const isPdf = (bytes: Buffer) =>
  bytes.length > 0 &&
  bytes.length <= MAX_UPLOAD_BYTES &&
  ACCEPTED_TYPES['application/pdf'].every((b, i) => bytes[i] === b)

/** A PDF whose bytes name an encryption dictionary: its readers could not open it. */
export const isLocked = (bytes: Buffer) => /\/Encrypt\b/.test(bytes.toString('latin1'))

/**
 * Step 2, `POST /v1/backoffice/documents/library/readings`: the file read, its proposal matched
 * to the data. One share of the day's readings is spent before the engine is called, as every
 * reading (`2026-11-29-demo-guards.md`); the proposal's attachment is kept on that line, so that
 * the publication can say whether it was accepted (foundations 11.1, rule 3). Throws
 * `ReadingUnavailable` with no engine or when it cannot read.
 */
export async function readLibraryUpload(
  db: Database,
  w: Writer,
  storage: Storage,
  engine: LibraryEngine | null,
  input: { key: unknown },
): Promise<Outcome<LibraryProposal & { holder: HolderChoice | null }>> {
  if (!(await mayDrop(db, w.rights))) return notFound()
  const id = await ownKey(db, w, input.key)
  if (!id) return invalid({ key: 'not_yours' })
  const [published] = await db
    .select({ id: t.document.id })
    .from(t.document)
    .where(eq(t.document.id, id))
  if (published) return wrongStatus('published')
  const bytes = await storage.read(input.key as string)
  if (!bytes) return invalid({ key: 'nothing_uploaded' })
  if (!isPdf(bytes)) return invalid({ file: 'content' })
  if (isLocked(bytes)) return invalid({ file: 'locked' })
  if (!engine) throw new ReadingUnavailable()
  const spent = await atomically(db, async (tx) => {
    if (await capReached(tx as unknown as Database, w.rights.userId, 'readings', w.now)) {
      return dailyCap('readings')
    }
    await record(tx, w, {
      subjectType: 'document',
      subjectId: id,
      action: DOCUMENT_READ,
      after: { libraryKey: input.key },
      staffOnly: true,
    })
    return ok(null)
  })
  if (!spent.ok) return spent
  const read = await engine.library({ bytes, mimeType: 'application/pdf' })
  // The pages are counted from the file, never taken from the reading, which sees eight at most.
  const proposal = {
    ...(await matchRead(db, read)),
    pageCount: pageCountOf(bytes, 'application/pdf'),
  }
  await atomically(db, async (tx) => {
    await record(tx, w, {
      subjectType: 'document',
      subjectId: id,
      action: LIBRARY_PROPOSED,
      after: { libraryKey: input.key, proposed: attachmentOf(proposal) },
      staffOnly: true,
    })
    return ok(null)
  })
  // The holder proposed, as its field shows it: its name and its subscriptions to choose from.
  const [holder] = proposal.holderId ? await holderChoices(db, [proposal.holderId.value]) : []
  return ok({ ...proposal, holder: holder ?? null })
}

/** The line that keeps what a reading proposed, ids and codes only, never a value read. */
export const LIBRARY_PROPOSED = 'document.library_proposed'

export type Attachment = {
  class: string | null
  category: string | null
  fundId: string | null
  shareClassId: string | null
  holderId: string | null
  subscriptionId: string | null
  periodEnd: string | null
  language: string | null
}
export const attachmentOf = (p: LibraryProposal): Attachment => ({
  class: p.class?.value ?? null,
  category: p.category?.value ?? null,
  fundId: p.fundId?.value ?? null,
  shareClassId: p.shareClassId?.value ?? null,
  holderId: p.holderId?.value ?? null,
  subscriptionId: p.subscriptionId?.value ?? null,
  periodEnd: p.periodEnd?.value ?? null,
  language: p.language?.value ?? null,
})

/** What « Publier le document » sends. */
export type LibraryInput = {
  key?: unknown
  fileName?: unknown
  category?: unknown
  title?: unknown
  fundId?: unknown
  shareClassId?: unknown
  holderId?: unknown
  subscriptionId?: unknown
  periodEnd?: unknown
  language?: unknown
}

/** The input checked: what a document of the library is, with its attachment. */
export type LibraryTarget = {
  class: LibraryClass
  category: LibraryCategory
  title: string
  fundId: string | null
  shareClassId: string | null
  holderId: string | null
  subscriptionId: string | null
  periodEnd: string | null
  language: 'fr' | 'en'
}

const optionalId = (v: unknown) => (v === undefined || v === null || v === '' ? null : v)

/**
 * The fields checked against the data, and the session's right on the attachment: a fund's
 * document is `fund.manage`'s (#583), a holder's `document.upload`'s on the holder.
 */
export async function checkTarget(
  db: Database | Tx,
  rights: Rights,
  input: LibraryInput,
): Promise<Outcome<LibraryTarget>> {
  const category = typeof input.category === 'string' ? input.category : ''
  const klass = classOf(category)
  if (!klass) return invalid({ category: category ? 'unknown' : 'required' })
  const title = typeof input.title === 'string' ? input.title.trim().replace(/\s+/g, ' ') : ''
  if (!title) return invalid({ title: 'required' })
  if (title.length > TITLE_MAX) return invalid({ title: 'too_long' })
  const periodEnd = optionalId(input.periodEnd)
  if (periodEnd !== null && !(typeof periodEnd === 'string' && isDay(periodEnd))) {
    return invalid({ periodEnd: 'invalid' })
  }
  const language = input.language ?? 'fr'
  if (language !== 'fr' && language !== 'en') return invalid({ language: 'invalid' })
  const base = { category: category as LibraryCategory, title, periodEnd, language } as const
  if (klass === 'generic') {
    if (optionalId(input.holderId) !== null || optionalId(input.subscriptionId) !== null) {
      return invalid({ holderId: 'generic' })
    }
    const fundId = optionalId(input.fundId)
    if (fundId === null) return invalid({ fundId: 'required' })
    if (typeof fundId !== 'string' || !UUID.test(fundId)) return invalid({ fundId: 'unknown' })
    if (!(await authorize(db as Database, rights, 'fund.manage', { kind: 'house' })).allowed) {
      return notFound()
    }
    const [fund] = await db.select({ id: t.fund.id }).from(t.fund).where(eq(t.fund.id, fundId))
    if (!fund) return invalid({ fundId: 'unknown' })
    const shareClassId = optionalId(input.shareClassId)
    if (shareClassId !== null) {
      if (typeof shareClassId !== 'string' || !UUID.test(shareClassId)) {
        return invalid({ shareClassId: 'not_the_funds' })
      }
      const [cls] = await db
        .select({ id: t.shareClass.id, status: t.shareClass.status })
        .from(t.shareClass)
        .where(and(eq(t.shareClass.id, shareClassId), eq(t.shareClass.fundId, fundId)))
      if (!cls) return invalid({ shareClassId: 'not_the_funds' })
      // A class still in draft is not published: its documents are filed from the fund's sheet,
      // where they stay with the staff until the class is (#583).
      if (cls.status === 'draft') return invalid({ shareClassId: 'draft' })
    } else if (category === 'kid') {
      // A KID is a class's (PRIIPs): one with no class would be seen by no holder rightly.
      return invalid({ shareClassId: 'required' })
    }
    return ok({
      ...base,
      class: 'generic',
      fundId,
      shareClassId: shareClassId as string | null,
      holderId: null,
      subscriptionId: null,
    })
  }
  if (optionalId(input.fundId) !== null || optionalId(input.shareClassId) !== null) {
    return invalid({ fundId: 'personal' })
  }
  const holderId = optionalId(input.holderId)
  if (holderId === null) return invalid({ holderId: 'required' })
  if (typeof holderId !== 'string' || !UUID.test(holderId)) return invalid({ holderId: 'unknown' })
  const decision = await authorize(db as Database, rights, 'document.upload', {
    kind: 'holder',
    id: holderId,
  })
  if (!decision.allowed)
    return invalid({ holderId: decision.status === 404 ? 'unknown' : 'not_allowed' })
  const subscriptionId = optionalId(input.subscriptionId)
  if (subscriptionId !== null) {
    if (typeof subscriptionId !== 'string' || !UUID.test(subscriptionId)) {
      return invalid({ subscriptionId: 'not_the_holders' })
    }
    const [sub] = await db
      .select({ id: t.subscription.id })
      .from(t.subscription)
      .where(
        and(
          eq(t.subscription.id, subscriptionId),
          eq(t.subscription.holderId, holderId),
          staffReadable,
        ),
      )
    if (!sub) return invalid({ subscriptionId: 'not_the_holders' })
  }
  return ok({
    ...base,
    class: 'personal',
    fundId: null,
    shareClassId: null,
    holderId,
    subscriptionId: subscriptionId as string | null,
  })
}

// ---------------------------------------------------------------------------------------------
// Who will read it

/**
 * The holders of a fund (`authorize`'s rule): units of it, or a commitment to it. For a firm,
 * the units it reads (#253): a holder whose units all came from direct orders she does not show
 * it brings no adviser.
 */
async function fundHolderIds(
  db: Database | Tx,
  fundId: string,
  shareClassId: string | null,
  firm = false,
): Promise<string[]> {
  // The read's own rule (`authorize`), so that the count is what the holders will read (#868).
  const rows = await db
    .selectDistinct({ id: t.holder.id })
    .from(t.holder)
    .where(readsFundReport(t.holder.id, fundId, shareClassId, firm))
  return rows.map((r) => r.id)
}

/**
 * The firm that reads a holder's document: hers, but for a document of a direct order she does
 * not show it (#253, as `authorize` reads it).
 */
async function readingFirm(
  db: Database | Tx,
  holderId: string,
  subscriptionId: string | null,
): Promise<string | null> {
  const [h] = await db
    .select({ firm: t.holder.adviserFirmId, shown: t.holder.directOrdersShown })
    .from(t.holder)
    .where(eq(t.holder.id, holderId))
  if (!h?.firm) return null
  if (!subscriptionId || h.shown) return h.firm
  const [sub] = await db
    .select({ channel: t.subscription.channel })
    .from(t.subscription)
    .where(eq(t.subscription.id, subscriptionId))
  return sub?.channel === 'direct' ? null : h.firm
}

/** The users a published document notifies, and how many holders it reaches. */
export async function readersOf(
  db: Database | Tx,
  target: Pick<
    LibraryTarget,
    'category' | 'fundId' | 'shareClassId' | 'holderId' | 'subscriptionId'
  >,
): Promise<{ holders: string[]; clients: string[]; advisers: string[] }> {
  const visibility = visibilityOf(target.category)
  if (visibility === 'catalogue') return { holders: [], clients: [], advisers: [] }
  const holders =
    visibility === 'holder'
      ? [target.holderId as string]
      : await fundHolderIds(db, target.fundId as string, target.shareClassId)
  const followed = new Set(
    visibility === 'holder'
      ? holders
      : await fundHolderIds(db, target.fundId as string, target.shareClassId, true),
  )
  const clients = new Set<string>()
  const advisers = new Set<string>()
  for (const holderId of holders) {
    const place = await holderPlace(
      db as Tx,
      holderId,
      visibility === 'holder' ? target.subscriptionId : null,
    )
    for (const u of await clientUsers(db as Tx, place)) clients.add(u)
    if (!followed.has(holderId)) continue
    const firm =
      visibility === 'holder'
        ? await readingFirm(db, holderId, target.subscriptionId)
        : place.adviserFirmId
    if (!firm) continue
    for (const u of await adviserUsers(db as Tx, {
      ...place,
      adviserFirmId: firm,
      adviserUserId: null,
    }))
      advisers.add(u)
  }
  return { holders, clients: [...clients], advisers: [...advisers] }
}

/**
 * « Qui verra ce document » (D3 v160): for the catalogue, whoever can see the fund, with no
 * notice; for a report, its holders, their advisers and how many users the notice reaches; for a
 * personal document, its holder, its firm (none for a direct client) and its users. The numbers
 * are the publication's, computed again when it is made.
 */
export async function libraryAudience(
  db: Database,
  rights: Rights,
  input: LibraryInput,
): Promise<
  Outcome<
    | { kind: 'catalogue'; fund: string; shareClass: string | null }
    | {
        kind: 'report'
        fund: string
        shareClass: string | null
        holders: number
        advisers: number
        notified: number
      }
    | {
        kind: 'personal'
        holder: string
        /** The person's « M. » or « Mme », for « qui le suivent »; null for an entity. */
        civility: string | null
        firm: string | null
        advisers: number
        notified: number
      }
  >
> {
  if (!(await mayDrop(db, rights))) return notFound()
  // The audience needs only the category and the attachment: a title not typed yet is no matter.
  const checked = await checkTarget(db, rights, { ...input, title: 'x' })
  if (!checked.ok) return checked
  const target = checked.value
  const visibility = visibilityOf(target.category)
  if (target.class === 'generic') {
    const [fund] = await db
      .select({ name: t.fund.name })
      .from(t.fund)
      .where(eq(t.fund.id, target.fundId as string))
    const [cls] = target.shareClassId
      ? await db
          .select({ code: t.shareClass.code })
          .from(t.shareClass)
          .where(eq(t.shareClass.id, target.shareClassId))
      : [undefined]
    const names = { fund: fund?.name ?? '', shareClass: cls?.code ?? null }
    if (visibility === 'catalogue') return ok({ kind: 'catalogue', ...names })
    const readers = await readersOf(db, target)
    return ok({
      kind: 'report',
      fund: names.fund,
      // The holders who will read it: the class's alone when it names one (#868).
      shareClass: names.shareClass,
      holders: readers.holders.length,
      advisers: readers.advisers.length,
      notified: new Set([...readers.clients, ...readers.advisers]).size,
    })
  }
  const holderId = target.holderId as string
  const names = await holderNames(db, [holderId])
  const firmId = await readingFirm(db, holderId, target.subscriptionId)
  const [holder] = await db
    .select({ firm: t.organisation.legalName, civility: t.person.civility })
    .from(t.holder)
    .leftJoin(t.organisation, firmId ? eq(t.organisation.id, firmId) : sql`false`)
    .leftJoin(t.person, eq(t.person.id, t.holder.personId))
    .where(eq(t.holder.id, holderId))
  const readers = await readersOf(db, target)
  return ok({
    kind: 'personal',
    holder: names.get(holderId) ?? '',
    civility: holder?.civility ?? null,
    firm: holder?.firm ?? null,
    advisers: readers.advisers.length,
    notified: new Set([...readers.clients, ...readers.advisers]).size,
  })
}

// ---------------------------------------------------------------------------------------------
// The publication

/**
 * Step 3, « Publier le document » (`POST /v1/backoffice/documents/library`): the file checked,
 * the document filed with the visibility of its category and published now, its line written,
 * and N10 (« Un nouveau document est disponible », never its name; foundations 10, 12) sent to
 * the users who read it, but for a catalogue document (D3 v160 state 5). The line says whether
 * the attachment is the one the reading proposed (`ai_proposal_accepted`) or the person's.
 */
export async function publishLibraryDocument(
  db: Database,
  w: Writer,
  storage: Storage,
  input: LibraryInput,
): Promise<
  Outcome<{ document: typeof t.document.$inferSelect; notified: number; holders: number }>
> {
  if (!(await mayDrop(db, w.rights))) return notFound()
  const id = await ownKey(db, w, input.key)
  if (!id) return invalid({ key: 'not_yours' })
  const checked = await checkTarget(db, w.rights, input)
  if (!checked.ok) return checked
  const target = checked.value
  const fileName =
    typeof input.fileName === 'string'
      ? input.fileName.trim().slice(0, FILE_NAME_MAX) || null
      : null
  const bytes = await storage.read(input.key as string)
  if (!bytes) return invalid({ key: 'nothing_uploaded' })
  if (!isPdf(bytes)) return invalid({ file: 'content' })
  if (isLocked(bytes)) return invalid({ file: 'locked' })
  const [proposal] = await db
    .select({ after: t.timelineEvent.after })
    .from(t.timelineEvent)
    .where(
      and(
        eq(t.timelineEvent.action, LIBRARY_PROPOSED),
        eq(t.timelineEvent.subjectId, id),
        eq(t.timelineEvent.actorUserId, w.rights.userId),
      ),
    )
    .orderBy(desc(t.timelineEvent.occurredAt))
    .limit(1)
  const read = (proposal?.after as { proposed?: Attachment } | null)?.proposed
  const accepted =
    read !== undefined &&
    read.class === target.class &&
    read.category === target.category &&
    read.fundId === target.fundId &&
    read.shareClassId === target.shareClassId &&
    read.holderId === target.holderId &&
    read.subscriptionId === target.subscriptionId
  return atomically(db, async (tx) => {
    const [taken] = await tx
      .select({ id: t.document.id })
      .from(t.document)
      .where(eq(t.document.id, id))
    if (taken) return wrongStatus('published')
    return ok(
      await fileLibraryDocument(tx, w, {
        id,
        key: input.key as string,
        target,
        bytes,
        mimeType: 'application/pdf',
        fileName,
        accepted,
      }),
    )
  })
}

/**
 * A document of the library filed and published in an open transaction (BO-70's « Publier »,
 * BO-71's « Publier n documents »): its row with the visibility of its category, its line,
 * saying whether the attachment is the one the reading proposed (`ai_proposal_accepted`) or the
 * person's, and N10 to its readers but for a catalogue document.
 */
export async function fileLibraryDocument(
  tx: Tx,
  w: Writer,
  input: {
    id: string
    key: string
    target: LibraryTarget
    bytes: Buffer
    mimeType: AcceptedType
    fileName: string | null
    accepted: boolean
  },
): Promise<{ document: typeof t.document.$inferSelect; notified: number; holders: number }> {
  const { id, target, bytes, fileName, accepted } = input
  const visibility = visibilityOf(target.category)
  const [doc] = await tx
    .insert(t.document)
    .values({
      id,
      class: target.class,
      category: target.category,
      title: target.title,
      fundId: target.fundId,
      shareClassId: target.shareClassId,
      holderId: target.holderId,
      subscriptionId: target.subscriptionId,
      periodEnd: target.periodEnd,
      language: target.language,
      visibility,
      storageKey: input.key,
      fileName,
      mimeType: input.mimeType,
      sizeBytes: bytes.length,
      pageCount: pageCountOf(bytes, input.mimeType),
      sha256: createHash('sha256').update(bytes).digest('hex'),
      source: 'in_app',
      uploadedBy: w.rights.userId,
      publishedAt: w.now,
      createdAt: w.now,
    })
    .returning()
  await record(tx, accepted ? { ...w, source: 'ai_proposal_accepted' } : w, {
    subjectType: 'document',
    subjectId: id,
    holderId: target.holderId,
    action: LIBRARY_PUBLISHED,
    after: {
      class: target.class,
      category: target.category,
      fundId: target.fundId,
      shareClassId: target.shareClassId,
      subscriptionId: target.subscriptionId,
      visibility,
    },
    // A holder's document is told in their history; a fund's stays the staff's line.
    staffOnly: target.class === 'generic',
  })
  const readers = await readersOf(tx, target)
  const recipients = [...new Set([...readers.clients, ...readers.advisers])]
  await notify(tx, w, recipients, {
    code: 'N10',
    subjectType: 'document',
    subjectId: id,
    target: '/documents',
  })
  return {
    document: doc as typeof t.document.$inferSelect,
    notified: recipients.filter((u) => u !== w.rights.userId).length,
    holders: readers.holders.length,
  }
}

/** The line of a document published from the library (BO-70; BO-71 with its batch). */
export const LIBRARY_PUBLISHED = 'document.published'

// ---------------------------------------------------------------------------------------------
// The library

export type LibraryFilters = {
  class?: unknown
  category?: unknown
  fundId?: unknown
  holder?: unknown
  published?: unknown
  /** « État » (D3 v202 `BO-70-retrait-etats` 9): `published` by default, `withdrawn`, `all`. */
  state?: unknown
}

export type LibraryLine = {
  id: string
  class: LibraryClass
  category: string
  title: string
  fileName: string | null
  fund: { id: string; name: string } | null
  shareClass: { id: string; code: string } | null
  holder: { id: string; name: string } | null
  subscription: { id: string; reference: string } | null
  /** A personal document's firm, which reads it (read only); null for a direct client. */
  firm: string | null
  periodEnd: string | null
  language: 'fr' | 'en'
  visibility: string
  publishedAt: string
  publishedBy: string | null
  /** The caller published it (« Sarah B. (vous) », D3 v160 state 4). */
  publishedByMe: boolean
  /** Published by a bulk deposit (« Sarah B., dépôt en masse », D3 v160 and v202). */
  viaDeposit: boolean
  /** « Retiré » (D3 v202 #865): when, by whom and why; null while it is published. */
  withdrawn: { at: string; by: string | null; reason: string | null } | null
}

/**
 * « Publié » (D3 v202 `BO-70-retrait-etats` 8): a window back from now, or a calendar year in
 * Paris (`year`, `last_year`), for the yearly documents. Under « Retirés », the withdrawal's date.
 */
const PUBLISHED_WINDOWS = ['30d', '3m', '12m', 'year', 'last_year'] as const

/** The first instant of a year in Paris, where 1 January is always at UTC+1. */
const parisYear = (year: number) => new Date(Date.UTC(year, 0, 1) - 3_600_000)

export function windowOf(code: unknown, now: Date): { from: Date; until: Date | null } | null {
  const days = (n: number) => ({ from: new Date(now.getTime() - n * 86_400_000), until: null })
  const year = new Date(now.getTime() + 3_600_000).getUTCFullYear()
  if (code === '30d') return days(30)
  if (code === '3m') return days(91)
  if (code === '12m') return days(365)
  if (code === 'year') return { from: parisYear(year), until: null }
  if (code === 'last_year') return { from: parisYear(year - 1), until: parisYear(year) }
  return null
}

/**
 * `GET /v1/backoffice/documents/library`: the published documents of the funds and the holders,
 * generic and personal together, the newest first, with the filters of D3 v160 (class,
 * category, fund, a holder's name or a subscription's reference, publication window) and « État »
 * (D3 v202 #865: the published by default, the withdrawn, or both). Never a KYC piece or a firm's
 * own file. For a staff session that reads documents.
 */
export async function library(
  db: Database,
  rights: Rights,
  filters: LibraryFilters,
  now: Date,
): Promise<Outcome<{ lines: LibraryLine[]; total: number }>> {
  if (rights.audience !== 'backoffice') return notFound()
  if (!(await mayDrop(db, rights))) return notFound()
  const state =
    filters.state === 'withdrawn' || filters.state === 'all' ? filters.state : 'published'
  const where: SQL[] = listedHere()
  if (state === 'published') where.push(isNull(t.document.deletedAt))
  if (state === 'withdrawn') where.push(sql`${t.document.deletedAt} IS NOT NULL`)
  if (filters.class === 'generic' || filters.class === 'personal') {
    where.push(eq(t.document.class, filters.class))
  }
  if (typeof filters.category === 'string' && filters.category) {
    const aliases = CATEGORY_ALIASES[filters.category as LibraryCategory] ?? []
    where.push(inArray(t.document.category, [filters.category, ...aliases]))
  }
  if (typeof filters.fundId === 'string' && UUID.test(filters.fundId)) {
    where.push(
      or(
        eq(t.document.fundId, filters.fundId),
        sql`EXISTS (SELECT 1 FROM app.subscription s WHERE s.id = ${t.document.subscriptionId}
              AND s.fund_id = ${filters.fundId})`,
      ) as SQL,
    )
  }
  const window = PUBLISHED_WINDOWS.some((c) => c === filters.published)
    ? windowOf(filters.published, now)
    : null
  if (window) {
    // Under « Retirés », the same list reads the withdrawal's date (state 8).
    const day = state === 'withdrawn' ? t.document.deletedAt : t.document.publishedAt
    where.push(gte(day, window.from))
    if (window.until) where.push(lt(day, window.until))
  }
  const holder = typeof filters.holder === 'string' ? filters.holder.trim().slice(0, 80) : ''
  if (holder) {
    const like = `%${holder.replace(/[%_\\]/g, '\\$&')}%`
    where.push(
      or(
        sql`EXISTS (SELECT 1 FROM app.holder h
              LEFT JOIN app.person p ON p.id = h.person_id
              LEFT JOIN app.organisation o ON o.id = h.organisation_id
              WHERE h.id = ${t.document.holderId}
                AND coalesce(o.legal_name, p.first_names || ' ' || p.last_name) ILIKE ${like})`,
        sql`EXISTS (SELECT 1 FROM app.subscription s WHERE s.id = ${t.document.subscriptionId}
              AND s.reference ILIKE ${like})`,
      ) as SQL,
    )
  }
  const rows = await db
    .select({
      doc: t.document,
      fundName: t.fund.name,
      classCode: t.shareClass.code,
      reference: t.subscription.reference,
      direct: sql<boolean>`${t.subscription.channel} IS NOT DISTINCT FROM 'direct'`,
      publisher: t.appUser.displayName,
      viaDeposit: sql<boolean>`EXISTS (SELECT 1 FROM app.document_deposit_file f
        WHERE f.document_id = ${t.document.id})`,
      // The withdrawal's line: who and why (`deleteDocument`, its last one).
      withdrawal: sql<{ by: string | null; reason: string | null } | null>`(
        SELECT json_build_object('by', u.display_name, 'reason', e.reason)
        FROM ${t.timelineEvent} e LEFT JOIN ${t.appUser} u ON u.id = e.actor_user_id
        WHERE ${t.document.deletedAt} IS NOT NULL AND e.subject_type = 'document'
          AND e.subject_id = ${t.document.id} AND e.action = 'document.deleted'
        ORDER BY e.occurred_at DESC LIMIT 1)`,
    })
    .from(t.document)
    .leftJoin(t.fund, eq(t.fund.id, t.document.fundId))
    .leftJoin(t.shareClass, eq(t.shareClass.id, t.document.shareClassId))
    .leftJoin(t.subscription, eq(t.subscription.id, t.document.subscriptionId))
    .leftJoin(t.appUser, eq(t.appUser.id, t.document.uploadedBy))
    .where(and(...where))
    .orderBy(
      // « Du plus récent retrait au plus ancien » under « Retirés » (state 6).
      ...(state === 'withdrawn' ? [desc(t.document.deletedAt)] : []),
      desc(t.document.publishedAt),
      desc(t.document.createdAt),
    )
    .limit(200)
  const holderIds = [...new Set(rows.map((r) => r.doc.holderId).filter((x): x is string => !!x))]
  const names = await holderNames(db, holderIds)
  const firms = new Map<string, { firm: string | null; shown: boolean }>()
  if (holderIds.length) {
    const fr = await db
      .select({
        id: t.holder.id,
        firm: t.organisation.legalName,
        shown: t.holder.directOrdersShown,
      })
      .from(t.holder)
      .leftJoin(t.organisation, eq(t.organisation.id, t.holder.adviserFirmId))
      .where(inArray(t.holder.id, holderIds))
    for (const f of fr) firms.set(f.id, { firm: f.firm ?? null, shown: f.shown })
  }
  // A direct order's document is its firm's only while she shows it her direct orders (#253).
  const firmOfLine = (holderId: string | null, direct: boolean) => {
    const f = holderId ? firms.get(holderId) : undefined
    return f && (!direct || f.shown) ? f.firm : null
  }
  const lines: LibraryLine[] = rows.map(
    ({ doc, fundName, classCode, reference, direct, publisher, viaDeposit, withdrawal }) => ({
      id: doc.id,
      class: doc.class as LibraryClass,
      category: libraryCodeOf(doc.category),
      title: doc.title,
      fileName: doc.fileName ?? null,
      fund: doc.fundId ? { id: doc.fundId, name: fundName ?? '' } : null,
      shareClass: doc.shareClassId ? { id: doc.shareClassId, code: classCode ?? '' } : null,
      holder: doc.holderId ? { id: doc.holderId, name: names.get(doc.holderId) ?? '' } : null,
      subscription: doc.subscriptionId
        ? { id: doc.subscriptionId, reference: reference ?? '' }
        : null,
      firm: firmOfLine(doc.holderId, direct),
      periodEnd: doc.periodEnd ?? null,
      language: doc.language as 'fr' | 'en',
      visibility: doc.visibility,
      publishedAt: (doc.publishedAt as Date).toISOString(),
      publishedBy: publisher ?? null,
      publishedByMe: doc.uploadedBy === rights.userId,
      viaDeposit: Boolean(viaDeposit),
      withdrawn: doc.deletedAt
        ? {
            at: doc.deletedAt.toISOString(),
            by: withdrawal?.by ?? null,
            reason: withdrawal?.reason ?? null,
          }
        : null,
    }),
  )
  return ok({ lines, total: lines.length })
}

/**
 * The holders the single upload's « Porteur » offers, with their subscriptions: every one
 * (`HOLDERS_MAX` at most), or those a name or a reference finds (eight at most).
 */
export async function libraryHolders(
  db: Database,
  rights: Rights,
  query: unknown,
): Promise<Outcome<HolderChoice[]>> {
  if (!(await mayDrop(db, rights))) return notFound()
  const q = typeof query === 'string' ? query.trim().slice(0, 80) : ''
  if (!q) {
    const every = await db.select({ id: t.holder.id }).from(t.holder).limit(HOLDERS_MAX)
    const all = await holderChoices(
      db,
      every.map((h) => h.id),
    )
    return ok(all.sort((a, b) => a.name.localeCompare(b.name, 'fr')))
  }
  if (q.length < 2) return ok([])
  const like = `%${q.replace(/[%_\\]/g, '\\$&')}%`
  const hits = await db
    .selectDistinct({ id: t.holder.id })
    .from(t.holder)
    .leftJoin(t.person, eq(t.person.id, t.holder.personId))
    .leftJoin(t.organisation, eq(t.organisation.id, t.holder.organisationId))
    .leftJoin(t.subscription, eq(t.subscription.holderId, t.holder.id))
    .where(
      or(
        ilike(
          sql`coalesce(${t.organisation.legalName}, ${t.person.firstNames} || ' ' || ${t.person.lastName})`,
          like,
        ),
        and(ilike(t.subscription.reference, like), staffReadable),
      ),
    )
    .limit(8)
  const choices = await holderChoices(
    db,
    hits.map((h) => h.id),
  )
  return ok(choices.sort((a, b) => a.name.localeCompare(b.name, 'fr')))
}

/**
 * A subscription the staff may read: not a draft, or a draft a member of the staff started (a
 * draft is its initiator's alone, foundations 7.1, as `authorize` reads it).
 */
const staffReadable = sql`(${t.subscription.status} <> 'draft' OR EXISTS (SELECT 1 FROM app."user" u
  WHERE u.id = ${t.subscription.initiatorUserId} AND u.audience = 'backoffice'))`

/** The most holders « Porteur » lists whole; the demonstration has a few dozen. */
const HOLDERS_MAX = 500

/** A holder as the fields offer it: its name and its subscriptions, with fund and class. */
export type HolderChoice = {
  id: string
  name: string
  subscriptions: { id: string; reference: string; fund: string; shareClass: string }[]
}

export async function holderChoices(db: Database, ids: string[]): Promise<HolderChoice[]> {
  if (!ids.length) return []
  const names = await holderNames(db, ids)
  const subs = await db
    .select({
      id: t.subscription.id,
      holderId: t.subscription.holderId,
      reference: t.subscription.reference,
      fund: sql<string>`coalesce(${t.fund.shortName}, ${t.fund.name})`,
      shareClass: t.shareClass.code,
    })
    .from(t.subscription)
    .innerJoin(t.fund, eq(t.fund.id, t.subscription.fundId))
    .innerJoin(t.shareClass, eq(t.shareClass.id, t.subscription.shareClassId))
    .where(and(inArray(t.subscription.holderId, ids), staffReadable))
    .orderBy(t.subscription.reference)
  return ids.map((id) => ({
    id,
    name: names.get(id) ?? '',
    subscriptions: subs
      .filter((s) => s.holderId === id)
      .map((s) => ({ id: s.id, reference: s.reference, fund: s.fund, shareClass: s.shareClass })),
  }))
}
