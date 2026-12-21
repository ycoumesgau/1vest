import { randomUUID } from 'node:crypto'
import { countryOf } from '@1vest/places'
import { and, asc, eq, gt, gte, lt, sql } from 'drizzle-orm'
import { authorize, type Rights } from '../access/authorize'
import type { Database } from '../db/client'
import * as t from '../db/schema'
import { capReached, DOCUMENT_READ, dailyCap, UPLOAD_PREPARED } from '../demo/caps'
import { ACCEPTED_TYPES, checkUpload, MAX_UPLOAD_BYTES, type Storage } from '../documents/storage'
import { isDay } from '../files/fields'
import { atomically, forbidden, invalid, notFound, type Outcome, ok } from '../outcome'
import { bandBounds } from '../subscriptions/concentration'
import { ReadingUnavailable, type Scan } from '../subscriptions/paper-reading'
import { DEFAULT_LISTS, type ReceivedLists, receivedLists } from '../subscriptions/received-reading'
import { record, type Tx, type Writer } from '../write'

/**
 * PAR-22 « Déposer un document existant » and PAR-23 « Vérification du préremplissage » (partner
 * PRD; D2 v153): an adviser drops a form already filled for another fund, or the firm's own client
 * information form, before the client exists. The automatic reading proposes the client's fields,
 * each with the page it was read on and how clearly; the adviser accepts, corrects or leaves each
 * one empty, and nothing is saved without that (foundations 11.1, rule 3). The document « is not
 * stored and is deleted automatically »: its bytes go to a key of the firm, are read once, and are
 * removed whatever the reading's outcome; an upload never read in time is removed at the next
 * prepare or reading, anyone's. The timeline keeps that a reading happened, never a value read.
 */

/** Where a document dropped to pre-fill waits for its reading: the firm's, then the adviser's. */
export const PREFILL_PREFIX = 'prefill/'
/** An upload is read within this time, or it is abandoned, and removed. */
export const PREFILL_WINDOW_MS = 15 * 60_000
/** Abandoned uploads removed per call, the oldest first; the next call takes the rest. */
const SWEEP_BATCH = 50
/**
 * How long a signed upload URL stays usable (Supabase: « Signed upload URLs … are valid for 2
 * hours », storage uploads FAQ): a key removed before then can be uploaded to again with it.
 */
export const PREFILL_URL_LIFETIME_MS = 2 * 60 * 60_000
/** The line that says an upload never read was removed, so that no sweep takes it again. */
export const PREFILL_REMOVED = 'document.prefill_removed'

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/

/**
 * What PAR-23 reads, as the screen's fields: the client's identity, contact and profession, and
 * the situation a client form gives (yearly income, net wealth and financial assets as their
 * bands, the origins of the wealth), for PAR-24's step 4.
 */
export const PREFILL_FIELDS = [
  'civility',
  'lastName',
  'firstNames',
  'birthDate',
  'birthPlace',
  'birthCountry',
  'nationality',
  'profession',
  'address',
  'email',
  'mobilePhone',
  'incomeBand',
  'netWealthBand',
  'financialAssetsBand',
  'sourceOfFunds',
] as const
export type PrefillField = (typeof PREFILL_FIELDS)[number]
/** The lists the situation is read in: the bands of the file's parameters, the origins. */
export type PrefillLists = Pick<ReceivedLists, 'bands' | 'origins'>

export type PrefillAddress = {
  line1: string | null
  line2: string | null
  postalCode: string | null
  city: string | null
  /** ISO 3166-1 alpha-2. */
  country: string | null
}

/** One value read: the page, from 1, it was read on, and whether it read clearly. */
export type Read<T> = { value: T; page: number | null; clear: boolean | null } | null

export type ClientFormRead = {
  civility: Read<string>
  lastName: Read<string>
  firstNames: Read<string>
  birthDate: Read<string>
  birthPlace: Read<string>
  birthCountry: Read<string>
  nationality: Read<string>
  profession: Read<string>
  address: Read<PrefillAddress>
  email: Read<string>
  mobilePhone: Read<string>
  /**
   * The situation (D2 v208 `PAR-23-situation`): each amount as written and as figures (a range
   * has both ends), the origins as the file's codes and as written. None on older engines.
   */
  income?: Read<Amount>
  netWealth?: Read<Amount>
  financialAssets?: Read<Amount>
  origins?: Read<{ codes: string[] | null; written: string | null }>
  pageCount: number | null
  /** Each page's own heading (« Identité », « Coordonnées »), as written; null when it has none. */
  pages: { page: number; title: string | null }[]
}
/** An amount read: its figures in euros (one, or a range's two ends) and the words it was read in. */
export type Amount = {
  from: number | null
  to: number | null
  written: string | null
  /** Written by hand (« 420 000 €, manuscrit », D2 v208 `PAR-23-situation`). */
  handwritten?: boolean | null
  /** Only a low end is written (« Plus de 200 000 € »), held in `from`. */
  above?: boolean | null
}

export type ClientFormEngine = {
  clientForm(scan: Scan, lists: PrefillLists): Promise<ClientFormRead>
}

/**
 * A value proposed to PAR-23: its page and confidence (D0 ProposedField, « Lecture nette »), and,
 * for a bracket or the origins, what the page said (« 180 000 € »), shown and never kept.
 */
export type Proposed<T> = {
  value: T
  page: number | null
  confidence: 'clear' | 'uncertain'
  written?: string
  /** An amount written by hand on the form: the tag says « manuscrit ». */
  handwritten?: true
}

export type PrefillReading = {
  readingId: string
  pageCount: number | null
  /** Every page of the document, its heading and the fields read on it, none for a page that gave nothing. */
  pages: { page: number; title: string | null; fields: PrefillField[] }[]
  fields: {
    [K in PrefillField]: Proposed<
      K extends 'address' ? PrefillAddress : K extends 'sourceOfFunds' ? string[] : string
    > | null
  }
}

/** The firm the adviser creates the client in: theirs, or the one they name among theirs. */
function firmOf(rights: Rights, adviserFirmId: unknown): Outcome<string> {
  if (rights.audience !== 'partner' || rights.firms.length === 0) return forbidden()
  const named = typeof adviserFirmId === 'string' && adviserFirmId !== '' ? adviserFirmId : null
  const firm = named
    ? rights.firms.find((f) => f.adviserFirmId === named)
    : rights.firms.length === 1
      ? rights.firms[0]
      : undefined
  if (!firm) return named ? notFound() : invalid({ adviserFirmId: 'required' })
  return ok(firm.adviserFirmId)
}

const keyOf = (firmId: string, userId: string) => `${PREFILL_PREFIX}${firmId}/${userId}/`

/**
 * Step 1, `POST /v1/partner/clients/prefill/uploads`: a signed URL under the firm's and the
 * adviser's own prefix, for an adviser who may create a client in the firm. It spends the day's
 * uploads as any upload does, and removes the adviser's uploads never read in time.
 */
export async function preparePrefillUpload(
  db: Database,
  w: Writer,
  storage: Storage,
  input: { mimeType: string; sizeBytes: number; adviserFirmId?: unknown },
): Promise<Outcome<{ key: string; url: string; token: string }>> {
  const firm = firmOf(w.rights, input.adviserFirmId)
  if (!firm.ok) return firm
  const decision = await authorize(db, w.rights, 'client.create', {
    kind: 'adviser_firm',
    id: firm.value,
  })
  if (!decision.allowed) return decision.status === 404 ? notFound() : forbidden()
  if (!(input.mimeType in ACCEPTED_TYPES)) return invalid({ mimeType: 'not_accepted' })
  if (
    !Number.isInteger(input.sizeBytes) ||
    input.sizeBytes <= 0 ||
    input.sizeBytes > MAX_UPLOAD_BYTES
  ) {
    return invalid({ sizeBytes: 'too_large' })
  }
  await sweep(db, w, storage)
  const prepared = await atomically(db, async (tx) => {
    if (await capReached(tx as unknown as Database, w.rights.userId, 'uploads', w.now)) {
      return dailyCap('uploads')
    }
    const key = `${keyOf(firm.value, w.rights.userId)}${randomUUID()}`
    await record(tx, w, {
      subjectType: 'adviser_firm',
      subjectId: firm.value,
      action: UPLOAD_PREPARED,
      after: { mimeType: input.mimeType, sizeBytes: input.sizeBytes, prefillKey: key },
      staffOnly: true,
    })
    return ok(key)
  })
  if (!prepared.ok) return prepared
  return ok({ key: prepared.value, ...(await storage.signedUploadUrl(prepared.value)) })
}

/**
 * The prefill keys whose object may still be stored, oldest first: prepared at least `since` ago,
 * with no removal line; and once the signed URL has expired, with no removal line written after
 * it (the URL could upload the key again until then). Only keys of the prefill shape.
 */
function pending(db: Database, now: Date, since: number, limit: number) {
  const lifetime = sql.raw(`interval '${PREFILL_URL_LIFETIME_MS / 1000} seconds'`)
  return db
    .select({
      key: sql<string>`${t.timelineEvent.after}->>'prefillKey'`,
      firmId: t.timelineEvent.subjectId,
    })
    .from(t.timelineEvent)
    .where(
      and(
        eq(t.timelineEvent.action, UPLOAD_PREPARED),
        sql`${t.timelineEvent.after}->>'prefillKey' like ${`${PREFILL_PREFIX}%`}`,
        // Strictly past the window: a key at its very bound is still the reading's.
        lt(t.timelineEvent.occurredAt, new Date(now.getTime() - since)),
        sql`not exists (
          select 1 from ${t.timelineEvent} r
          where r.action = ${PREFILL_REMOVED}
            and r.after->>'prefillKey' = ${t.timelineEvent.after}->>'prefillKey'
            and (r.occurred_at >= ${t.timelineEvent.occurredAt} + ${lifetime}
              or ${t.timelineEvent.occurredAt} > ${new Date(now.getTime() - PREFILL_URL_LIFETIME_MS)})
        )`,
      ),
    )
    .orderBy(asc(t.timelineEvent.occurredAt))
    .limit(limit)
}

/**
 * Every prefill key past its window whose object may still be stored, whoever prepared it: an
 * upload never read, one the store refused to remove after its reading, or one whose signed URL
 * outlived its removal. Removed, as the screen promises, at each prepare and each reading, since
 * core runs no scheduled job. Each one removed gets its line, so that the next sweep goes on to
 * the others. The line's source is `system`: its actor only ran the request that swept.
 */
async function sweep(db: Database, w: Writer, storage: Storage) {
  const rows = await pending(db, w.now, PREFILL_WINDOW_MS, SWEEP_BATCH)
  if (rows.length === 0) return
  // Removing is idempotent; a key the store refuses now is left for the next sweep.
  const removed = (
    await Promise.all(
      rows.map((r) =>
        storage.remove(r.key).then(
          () => r,
          () => null,
        ),
      ),
    )
  ).filter((r) => r !== null)
  if (removed.length === 0) return
  await atomically(db, async (tx) => {
    for (const r of removed) {
      await record(
        tx as Tx,
        { ...w, source: 'system' },
        {
          subjectType: 'adviser_firm',
          subjectId: r.firmId,
          action: PREFILL_REMOVED,
          after: { prefillKey: r.key },
          staffOnly: true,
        },
      )
    }
    return ok(null)
  })
}

/**
 * BO-94's reset and checkpoints empty the timeline the sweep reads: the keys that may still be
 * stored are taken before, and removed once the new state stands (`removePrefillKeys`).
 */
export async function prefillKeysToRemove(db: Database, now: Date): Promise<string[]> {
  // With the keys whose signed URL still works, removed already or not: the reset leaves nothing
  // that would find them if they were uploaded again before it.
  const live = await db
    .select({ key: sql<string>`${t.timelineEvent.after}->>'prefillKey'` })
    .from(t.timelineEvent)
    .where(
      and(
        eq(t.timelineEvent.action, UPLOAD_PREPARED),
        sql`${t.timelineEvent.after}->>'prefillKey' like ${`${PREFILL_PREFIX}%`}`,
        gt(t.timelineEvent.occurredAt, new Date(now.getTime() - PREFILL_URL_LIFETIME_MS)),
      ),
    )
  const keys = [...(await pending(db, now, 0, 10_000)), ...live].map((r) => r.key)
  return [...new Set(keys)]
}
export async function removePrefillKeys(storage: Storage | null, keys: string[]) {
  if (!storage) return
  await Promise.all(keys.map((k) => storage.remove(k).catch(() => undefined)))
}

/**
 * The caller's own key, prepared by them, removed now; its line written once the store confirms,
 * and only for its first removal. A key never prepared is left alone: nothing was stored under
 * it, and no line is owed. A store that refuses leaves the key to the sweep. It never throws:
 * what the reading answers does not depend on it.
 */
async function removeNow(db: Database, w: Writer, storage: Storage, key: string, firmId: string) {
  try {
    const [prepared] = await db
      .select({
        removed: sql<boolean>`exists (
          select 1 from ${t.timelineEvent} r
          where r.action = ${PREFILL_REMOVED} and r.after->>'prefillKey' = ${key}
        )`,
      })
      .from(t.timelineEvent)
      .where(
        and(
          eq(t.timelineEvent.action, UPLOAD_PREPARED),
          eq(t.timelineEvent.actorUserId, w.rights.userId),
          sql`${t.timelineEvent.after}->>'prefillKey' = ${key}`,
        ),
      )
      .limit(1)
    if (!prepared) return
    await storage.remove(key)
    if (prepared.removed) return
    await atomically(db, async (tx) => {
      await record(tx as Tx, w, {
        subjectType: 'adviser_firm',
        subjectId: firmId,
        action: PREFILL_REMOVED,
        after: { prefillKey: key },
        staffOnly: true,
      })
      return ok(null)
    })
  } catch {
    // Left to the sweep.
  }
}

/** A line of text read, trimmed and bounded as the file's fields are. */
const line = (v: unknown, max: number) =>
  typeof v === 'string' ? v.trim().replace(/\s+/g, ' ').slice(0, max) || null : null
const countryIn = (v: unknown) => {
  const iso = typeof v === 'string' ? v.trim().toUpperCase() : null
  return iso && countryOf(iso) ? iso : null
}
const EMAIL = /^[^\s@]+@[^\s@]+\.[^\s@]+$/
/**
 * A name a form writes in capitals (« ROUVIÈRE », as French forms often do) is proposed as names
 * are written (« Rouvière », D2 PAR-23); one already in mixed case is kept as written.
 */
const nameCase = (v: string | null) =>
  v && v === v.toLocaleUpperCase('fr') && v !== v.toLocaleLowerCase('fr')
    ? v
        .toLocaleLowerCase('fr')
        .replace(
          /(^|[\s'’-])(\p{L})/gu,
          (_, sep: string, ch: string) => sep + ch.toLocaleUpperCase('fr'),
        )
    : v

/** One value as PAR-23 proposes it, or none when the reading gave nothing usable. */
function proposed<T>(
  read: Read<unknown>,
  check: (v: unknown) => T | null,
  pageCount: number | null,
): Proposed<T> | null {
  if (!read) return null
  const value = check(read.value)
  if (value === null) return null
  const page =
    typeof read.page === 'number' &&
    Number.isInteger(read.page) &&
    read.page >= 1 &&
    (pageCount === null || read.page <= pageCount)
      ? read.page
      : null
  return { value, page, confidence: read.clear === true ? 'clear' : 'uncertain' }
}

/** A bracket's bounds in euros, read as BO-94 reads them (`bandBounds`), the lower included. */
function boundsOf(code: string): [number, number] | null {
  const b = bandBounds(code)
  return b === null
    ? null
    : [b.low / 100, b.high === null ? Number.POSITIVE_INFINITY : b.high / 100]
}

/** The bracket of a list an amount falls in: an exact bound goes to the bracket above. */
export function bracketOf(amount: number, list: readonly string[]): string | null {
  return (
    list.find((code) => {
      const b = boundsOf(code)
      return b !== null && amount >= b[0] && amount < b[1]
    }) ?? null
  )
}

/** What a reading proposes: known civilities, real days, known countries, an e-mail's shape. */
export function proposedFields(
  read: ClientFormRead,
  lists: PrefillLists = DEFAULT_LISTS,
): PrefillReading['fields'] {
  const n = read.pageCount
  // An amount goes to its bracket, a range to the one that holds both ends, else nowhere.
  const band = (list: readonly string[]) => (v: unknown) => {
    const a = v as Partial<Amount> | null
    const figure = (n: unknown) =>
      typeof n === 'number' && Number.isFinite(n) && n >= 0 ? n : null
    const from = figure(a?.from)
    const to = figure(a?.to)
    // « Plus de 200 000 € », a low end alone: only an open bracket starting at or below it holds
    // every amount it may be.
    if (a?.above === true) {
      const at = from === null ? null : bracketOf(from, list)
      return at !== null && boundsOf(at)?.[1] === Number.POSITIVE_INFINITY ? at : null
    }
    // « Moins de 25 000 € » is [0, 25 000); a range's high end is its own (« de 50 000 à
    // 150 000 € »), so it does not reach the bracket that starts there.
    if (from === null && to === null) return null
    const low = from === null ? 0 : to === null ? from : Math.min(from, to)
    const high = to === null ? (from as number) : from === null ? to : Math.max(from, to)
    const top = to === null || high === low ? high : high - 0.01
    const at = bracketOf(low, list)
    return at !== null && at === bracketOf(Math.max(low, top), list) ? at : null
  }
  const withWords = <T>(p: Proposed<T> | null, r: Read<unknown> | undefined) => {
    const v = r?.value as { written?: unknown; handwritten?: unknown } | null
    const words = line(v?.written, 120)
    // A figure written by hand is never a clean reading (D2 v208 `PAR-23-situation`).
    if (!p || !words) return p
    return v?.handwritten === true
      ? { ...p, written: words, handwritten: true as const, confidence: 'uncertain' as const }
      : { ...p, written: words }
  }
  const text = (max: number) => (v: unknown) => line(v, max)
  const address = proposed<PrefillAddress>(
    read.address,
    (v) => {
      if (!v || typeof v !== 'object') return null
      const a = v as Record<string, unknown>
      const out = {
        line1: line(a.line1, 200),
        line2: line(a.line2, 200),
        postalCode: line(a.postalCode, 20),
        city: line(a.city, 100),
        country: countryIn(a.country),
      }
      return out.line1 || out.postalCode || out.city ? out : null
    },
    n,
  )
  return {
    civility: proposed(read.civility, (v) => (v === 'M.' || v === 'Mme' ? v : null), n),
    lastName: proposed(read.lastName, (v) => nameCase(line(v, 100)), n),
    firstNames: proposed(read.firstNames, (v) => nameCase(line(v, 200)), n),
    birthDate: proposed(read.birthDate, (v) => (typeof v === 'string' && isDay(v) ? v : null), n),
    birthPlace: proposed(read.birthPlace, text(100), n),
    birthCountry: proposed(read.birthCountry, countryIn, n),
    nationality: proposed(read.nationality, countryIn, n),
    profession: proposed(read.profession, text(100), n),
    address,
    email: proposed(
      read.email,
      (v) => {
        const e = line(v, 254)?.toLowerCase() ?? null
        return e && EMAIL.test(e) ? e : null
      },
      n,
    ),
    mobilePhone: proposed(read.mobilePhone, text(40), n),
    incomeBand: withWords(proposed(read.income ?? null, band(lists.bands.income), n), read.income),
    netWealthBand: withWords(
      proposed(read.netWealth ?? null, band(lists.bands.netWealth), n),
      read.netWealth,
    ),
    financialAssetsBand: withWords(
      proposed(read.financialAssets ?? null, band(lists.bands.financialAssets), n),
      read.financialAssets,
    ),
    // Each origin once; a word that answers none of the file's is « Autre » (D2 v208, rules).
    sourceOfFunds: withWords(
      proposed(
        read.origins ?? null,
        (v) => {
          const codes = (v as { codes?: unknown } | null)?.codes
          if (!Array.isArray(codes)) return null
          const mapped = codes
            .filter((o): o is string => typeof o === 'string' && o.trim() !== '')
            .map((o) => (lists.origins.includes(o) ? o : 'other'))
          const known = lists.origins.filter((o) => mapped.includes(o))
          return known.length > 0 ? known : null
        },
        n,
      ),
      read.origins,
    ),
  }
}

/** Every page, its heading, and the fields read on it (« Pages 3 et 4 : rien de lisible »). */
function pagesOf(read: ClientFormRead, fields: PrefillReading['fields']): PrefillReading['pages'] {
  const count = read.pageCount && read.pageCount > 0 ? Math.min(read.pageCount, 50) : null
  const seen = Object.values(fields).flatMap((f) => (f?.page ? [f.page] : []))
  const last = count ?? (seen.length > 0 ? Math.max(...seen) : 0)
  return Array.from({ length: last }, (_, i) => {
    const page = i + 1
    return {
      page,
      title: line(read.pages.find((p) => p.page === page)?.title, 60),
      fields: PREFILL_FIELDS.filter((f) => fields[f]?.page === page),
    }
  })
}

/**
 * Step 2, `POST /v1/partner/clients/prefill/readings` `{ key }`: the document read, then removed
 * whatever happens. The day's readings are spent before the engine is called. A document that
 * gives nothing is said unreadable (D2 PAR-23 · États, state 2: « Il a été supprimé »).
 */
export async function readPrefill(
  db: Database,
  w: Writer,
  storage: Storage,
  engine: ClientFormEngine | null,
  input: { key?: unknown },
): Promise<Outcome<PrefillReading>> {
  if (w.rights.audience !== 'partner' || w.rights.firms.length === 0) return forbidden()
  const key = typeof input.key === 'string' ? input.key : ''
  const [firmId, userId, id] = key.startsWith(PREFILL_PREFIX)
    ? key.slice(PREFILL_PREFIX.length).split('/')
    : []
  const mine =
    userId === w.rights.userId &&
    w.rights.firms.some((f) => f.adviserFirmId === firmId) &&
    typeof id === 'string' &&
    UUID.test(id) &&
    key === `${keyOf(firmId as string, userId)}${id}`
  if (!mine) return invalid({ key: key === '' ? 'required' : 'not_yours' })
  await sweep(db, w, storage)
  if (!engine) {
    // Nothing reads: the document is not kept waiting for an engine.
    await removeNow(db, w, storage, key, firmId as string)
    throw new ReadingUnavailable()
  }
  const readingId = randomUUID()
  // The upload this adviser prepared within the window, never read yet: read once, under a lock.
  const spent = await atomically(db, async (tx) => {
    await (tx as Tx).execute(sql`select pg_advisory_xact_lock(hashtext(${key}))`)
    const [prepared] = await tx
      .select({ mimeType: sql<string>`${t.timelineEvent.after}->>'mimeType'` })
      .from(t.timelineEvent)
      .where(
        and(
          eq(t.timelineEvent.action, UPLOAD_PREPARED),
          eq(t.timelineEvent.actorUserId, w.rights.userId),
          sql`${t.timelineEvent.after}->>'prefillKey' = ${key}`,
          gte(t.timelineEvent.occurredAt, new Date(w.now.getTime() - PREFILL_WINDOW_MS)),
        ),
      )
      .limit(1)
    const [done] = await tx
      .select({ id: t.timelineEvent.id })
      .from(t.timelineEvent)
      .where(
        and(
          eq(t.timelineEvent.action, DOCUMENT_READ),
          eq(t.timelineEvent.actorUserId, w.rights.userId),
          sql`${t.timelineEvent.after}->>'prefillKey' = ${key}`,
        ),
      )
      .limit(1)
    if (!prepared || done) return invalid({ key: 'expired' })
    if (await capReached(tx as unknown as Database, w.rights.userId, 'readings', w.now)) {
      return dailyCap('readings')
    }
    await record(tx as Tx, w, {
      subjectType: 'adviser_firm',
      subjectId: firmId as string,
      action: DOCUMENT_READ,
      after: { prefillKey: key, prefillReadingId: readingId },
      staffOnly: true,
    })
    return ok(prepared.mimeType)
  })
  if (!spent.ok) {
    // A key past its window or already read is removed too: nothing waits for it.
    await removeNow(db, w, storage, key, firmId as string)
    return spent
  }
  try {
    const bytes = await storage.read(key)
    if (!bytes) return invalid({ key: 'not_uploaded' })
    if (checkUpload(bytes, spent.value) !== 'ok') return invalid({ file: 'content' })
    const lists = await receivedLists(db)
    const read = await engine.clientForm({ bytes, mimeType: spent.value }, lists)
    const fields = proposedFields(read, lists)
    if (PREFILL_FIELDS.every((f) => fields[f] === null)) return invalid({ file: 'unreadable' })
    return ok({
      readingId,
      pageCount: read.pageCount && read.pageCount > 0 ? read.pageCount : null,
      pages: pagesOf(read, fields),
      fields,
    })
  } finally {
    await removeNow(db, w, storage, key, firmId as string)
  }
}
