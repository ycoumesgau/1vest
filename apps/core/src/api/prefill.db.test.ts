import { and, desc, eq, sql } from 'drizzle-orm'
import { afterAll, afterEach, beforeAll, describe, expect, it, vi } from 'vitest'
import { type ClientFormRead, PREFILL_REMOVED } from '../domain/clients/prefill'
import * as t from '../domain/db/schema'
import { DOCUMENT_READ } from '../domain/demo/caps'
import { setLimit } from '../domain/demo/limit-testing'
import { memoryStorage } from '../domain/documents/storage'
import { seedId } from '../domain/seed/ids'
import { ReadingUnavailable } from '../domain/subscriptions/paper-reading'
import { useStorage } from './domain'
import { useClientFormEngine } from './prefill'
import { openRoutes, type RouteKit } from './route-kit'

/**
 * PAR-22 « Déposer un document existant » and PAR-23 (D2 v153): a document dropped before the
 * client exists, read once, removed whatever happens; the fields kept say they were the
 * reading's proposal (foundations 11.1, rule 3).
 */
const storage = memoryStorage()
const PDF = Buffer.from('%PDF-1.7\n% demonstration\n')
let kit: RouteKit
let adviser: string
let other: string
let colleague: string
let client: string

const at = <T>(value: T, page: number, clear = true) => ({ value, page, clear })
const READ: ClientFormRead = {
  civility: at('M.', 1),
  lastName: at('ROUVIÈRE', 1),
  firstNames: at('Étienne', 1),
  birthDate: at('1981-07-22', 1, false),
  birthPlace: at('Annecy', 1),
  birthCountry: at('FR', 1),
  nationality: at('FR', 1),
  profession: at('Chirurgien-dentiste', 1),
  address: at(
    { line1: "8 rue de l'Exemple", line2: null, postalCode: '69001', city: 'Lyon', country: 'FR' },
    2,
  ),
  email: at('demo.mailbox+prefill@example.test', 2),
  mobilePhone: null,
  pageCount: 4,
  pages: [
    { page: 1, title: 'Identité' },
    { page: 2, title: 'Coordonnées' },
  ],
}
let reads: ClientFormRead | 'fail' = READ
const engine = {
  async clientForm() {
    if (reads === 'fail') throw new ReadingUnavailable()
    return reads
  },
}

beforeAll(async () => {
  kit = await openRoutes()
  vi.stubEnv('DEMO_MAILBOX', 'demo.mailbox@example.test')
  useStorage(storage)
  useClientFormEngine(engine)
  adviser = await kit.signIn('cgp-conseillere', 'partner')
  other = await kit.signIn('cgp-lormel', 'partner')
  colleague = await kit.signIn('cgp-admin', 'partner')
  client = await kit.signIn('client1', 'investor')
}, 240_000)
afterAll(async () => {
  useStorage(undefined)
  useClientFormEngine(undefined)
  await kit?.close()
})
afterEach(() => {
  reads = READ
  useClientFormEngine(engine)
  vi.useRealTimers()
})

const prepare = (token: string, body: Record<string, unknown> = {}) =>
  kit.call(
    'POST',
    '[audience]/clients/prefill/uploads',
    { audience: 'partner' },
    { token, body: { mimeType: 'application/pdf', sizeBytes: PDF.length, ...body } },
  )
const read = (token: string, key: string) =>
  kit.call(
    'POST',
    '[audience]/clients/prefill/readings',
    { audience: 'partner' },
    {
      token,
      body: { key },
    },
  )
/** How many uploads were prepared. */
const prepares = async () =>
  (
    await kit.db
      .select({ id: t.timelineEvent.id })
      .from(t.timelineEvent)
      .where(eq(t.timelineEvent.action, 'document.upload_prepared'))
  ).length
/** The keys the sweep removed (its lines' source is `system`). */
const swept = async () =>
  (
    await kit.db
      .select({ key: sql<string>`${t.timelineEvent.after}->>'prefillKey'` })
      .from(t.timelineEvent)
      .where(and(eq(t.timelineEvent.action, PREFILL_REMOVED), eq(t.timelineEvent.source, 'system')))
  ).map((r) => r.key)
/** The sources of the removal lines of one key. */
const removals = async (key: string) =>
  (
    await kit.db
      .select({ source: t.timelineEvent.source })
      .from(t.timelineEvent)
      .where(
        and(
          eq(t.timelineEvent.action, PREFILL_REMOVED),
          sql`${t.timelineEvent.after}->>'prefillKey' = ${key}`,
        ),
      )
  ).map((r) => r.source)
/** An upload sent: its key, the bytes in the store. */
async function uploaded(token = adviser) {
  const prepared = await prepare(token)
  expect(prepared.status, JSON.stringify(prepared.body)).toBe(201)
  const key = prepared.body.key as string
  await storage.write(key, PDF)
  return key
}

describe('a document read to pre-fill a new client', () => {
  it('is read once under the adviser’s own key, then removed; the timeline keeps no value', async () => {
    const key = await uploaded()
    expect(key).toMatch(/^prefill\/[0-9a-f-]{36}\/[0-9a-f-]{36}\/[0-9a-f-]{36}$/)
    const answer = await read(adviser, key)
    expect(answer.status, JSON.stringify(answer.body)).toBe(200)
    expect(storage.objects.has(key)).toBe(false)
    // Its removal is written once the store confirms it, so that no sweep takes it again.
    expect(await removals(key)).toEqual(['in_app'])
    const fields = answer.body.fields as Record<string, unknown>
    expect(fields.lastName).toEqual({ value: 'Rouvière', page: 1, confidence: 'clear' })
    expect(fields.birthDate).toEqual({ value: '1981-07-22', page: 1, confidence: 'uncertain' })
    expect(fields.mobilePhone).toBe(null)
    expect(answer.body.pages).toEqual([
      {
        page: 1,
        title: 'Identité',
        fields: [
          'civility',
          'lastName',
          'firstNames',
          'birthDate',
          'birthPlace',
          'birthCountry',
          'nationality',
          'profession',
        ],
      },
      { page: 2, title: 'Coordonnées', fields: ['address', 'email'] },
      { page: 3, title: null, fields: [] },
      { page: 4, title: null, fields: [] },
    ])
    const [line] = await kit.db
      .select({ after: t.timelineEvent.after, visible: t.timelineEvent.visibleToClient })
      .from(t.timelineEvent)
      .where(eq(t.timelineEvent.action, DOCUMENT_READ))
      .orderBy(desc(t.timelineEvent.occurredAt))
      .limit(1)
    expect(Object.keys(line?.after ?? {}).sort()).toEqual(['prefillKey', 'prefillReadingId'])
    expect([line?.after?.prefillReadingId, line?.visible]).toEqual([answer.body.readingId, 'no'])
    // Read once: the same key again is refused, and its removal is not written twice.
    expect((await read(adviser, key)).body.fields).toEqual({ key: 'expired' })
    expect(await removals(key)).toEqual(['in_app'])
  })

  it('is refused to another adviser, to another audience, and with no key', async () => {
    const key = await uploaded()
    expect((await read(other, key)).body.fields).toEqual({ key: 'not_yours' })
    expect((await read(adviser, '')).body.fields).toEqual({ key: 'required' })
    expect(storage.objects.has(key)).toBe(true)
    const investor = await kit.call(
      'POST',
      '[audience]/clients/prefill/uploads',
      { audience: 'investor' },
      { token: client, body: { mimeType: 'application/pdf', sizeBytes: 10 } },
    )
    expect(investor.status).toBe(403)
    expect((await prepare(adviser, { mimeType: 'text/html' })).body.fields).toEqual({
      mimeType: 'not_accepted',
    })
  })

  it('is removed when it cannot be read, when nothing reads, and when its bytes are not a PDF', async () => {
    reads = Object.fromEntries(
      Object.keys(READ).map((k) => [k, k === 'pages' ? [] : null]),
    ) as unknown as ClientFormRead
    const blank = await uploaded()
    const unreadable = await read(adviser, blank)
    expect([unreadable.status, unreadable.body.fields]).toEqual([400, { file: 'unreadable' }])
    expect(storage.objects.has(blank)).toBe(false)
    reads = 'fail'
    const failing = await uploaded()
    expect((await read(adviser, failing)).status).toBe(503)
    expect(storage.objects.has(failing)).toBe(false)
    useClientFormEngine(null)
    const none = await uploaded()
    expect((await read(adviser, none)).status).toBe(503)
    expect(storage.objects.has(none)).toBe(false)
    useClientFormEngine(engine)
    const prepared = await prepare(adviser)
    const html = prepared.body.key as string
    await storage.write(html, Buffer.from('<html>'))
    expect((await read(adviser, html)).body.fields).toEqual({ file: 'content' })
    expect(storage.objects.has(html)).toBe(false)
  })

  it('never read in time is removed at the next upload or reading, anyone’s, once', async () => {
    vi.useFakeTimers({ toFake: ['Date'] })
    vi.setSystemTime(new Date('2026-12-06T10:00:00Z'))
    const abandoned = await uploaded(other)
    const left = await uploaded()
    vi.setSystemTime(new Date('2026-12-06T10:16:00Z'))
    // Another firm's adviser prepares: both abandoned uploads go, the new one stays.
    const next = await uploaded()
    expect([abandoned, left, next].map((k) => storage.objects.has(k))).toEqual([false, false, true])
    expect((await swept()).sort()).toEqual([abandoned, left].sort())
    expect((await read(other, abandoned)).body.fields).toEqual({ key: 'expired' })
    // A reading sweeps too, and a key removed once is never taken again.
    vi.setSystemTime(new Date('2026-12-06T10:40:00Z'))
    const fresh = await uploaded(other)
    expect(storage.objects.has(next)).toBe(false)
    expect((await read(other, fresh)).status).toBe(200)
    expect((await swept()).sort()).toEqual([abandoned, left, next].sort())
  })

  it('refused by the store after its reading, is removed by a later sweep', async () => {
    vi.useFakeTimers({ toFake: ['Date'] })
    vi.setSystemTime(new Date('2026-12-06T12:00:00Z'))
    const key = await uploaded()
    const remove = storage.remove
    storage.remove = async () => {
      throw new Error('storage: remove 500')
    }
    try {
      const answer = await read(adviser, key)
      expect(answer.status).toBe(200)
    } finally {
      storage.remove = remove
    }
    expect([storage.objects.has(key), (await removals(key)).length]).toEqual([true, 0])
    vi.setSystemTime(new Date('2026-12-06T12:16:00Z'))
    await uploaded()
    expect([storage.objects.has(key), await removals(key)]).toEqual([false, ['system']])
  })

  it('is refused past the day’s uploads, too large, or under another firm of the key', async () => {
    await setLimit(kit.db, 'demo.uploads_per_day', 0)
    try {
      const before = await prepares()
      const capped = await prepare(adviser)
      expect([capped.status, capped.body]).toEqual([
        429,
        { error: 'daily_cap', feature: 'uploads' },
      ])
      expect(await prepares()).toBe(before)
    } finally {
      await setLimit(kit.db, 'demo.uploads_per_day', null)
    }
    const big = await prepare(adviser, { sizeBytes: 20 * 1024 * 1024 + 1 })
    expect(big.status).toBe(400)
    // The adviser's own user under a firm they do not belong to: not theirs.
    const elsewhere = `prefill/${seedId('organisation', 'firm-lormel')}/${seedId('user', 'adviser')}/${crypto.randomUUID()}`
    expect((await read(adviser, elsewhere)).body.fields).toEqual({ key: 'not_yours' })
  })

  it('never prepared, is answered expired with no line and nothing removed', async () => {
    const key = (await uploaded()).replace(/[0-9a-f-]{36}$/, crypto.randomUUID())
    const remove = storage.remove
    let removes = 0
    storage.remove = async (k) => {
      if (k === key) removes += 1
      return remove(k)
    }
    try {
      expect((await read(adviser, key)).body.fields).toEqual({ key: 'expired' })
    } finally {
      storage.remove = remove
    }
    expect([removes, await removals(key)]).toEqual([0, []])
  })

  it('uploaded again by its URL after its removal, is removed once the URL has expired', async () => {
    vi.useFakeTimers({ toFake: ['Date'] })
    vi.setSystemTime(new Date('2026-12-06T15:00:00Z'))
    const key = await uploaded()
    expect((await read(adviser, key)).status).toBe(200)
    // The signed URL still works for two hours: the same bytes sent again.
    await storage.write(key, PDF)
    vi.setSystemTime(new Date('2026-12-06T16:30:00Z'))
    await uploaded()
    expect(storage.objects.has(key)).toBe(true)
    vi.setSystemTime(new Date('2026-12-06T17:01:00Z'))
    await uploaded()
    expect([storage.objects.has(key), await removals(key)]).toEqual([false, ['in_app', 'system']])
  })

  it('is removed when the day’s readings are spent, before the engine is called', async () => {
    const key = await uploaded()
    let called = false
    useClientFormEngine({
      async clientForm() {
        called = true
        return READ
      },
    })
    await setLimit(kit.db, 'demo.readings_per_day', 0)
    try {
      const refused = await read(adviser, key)
      expect([refused.status, refused.body, called]).toEqual([
        429,
        { error: 'daily_cap', feature: 'readings' },
        false,
      ])
      expect(storage.objects.has(key)).toBe(false)
    } finally {
      await setLimit(kit.db, 'demo.readings_per_day', null)
    }
  })
})

describe('the fields kept from it', () => {
  it('create the client as the reading’s proposal accepted, a mobile left empty, then its file', async () => {
    const key = await uploaded()
    const readingId = (await read(adviser, key)).body.readingId as string
    const body = {
      entryMode: 'upload',
      civility: 'M.',
      firstNames: 'Étienne',
      lastName: 'Rouvière-Prefill',
      birthDate: '1981-07-22',
      email: 'demo.mailbox+prefill@example.test',
      mobilePhone: '',
    }
    const create = (extra: Record<string, unknown>) =>
      kit.call(
        'POST',
        '[audience]/clients',
        { audience: 'partner' },
        {
          token: adviser,
          body: { ...body, ...extra },
        },
      )
    // A reading named with another mode, or one this adviser did not make: refused.
    expect(
      (await create({ entryMode: 'type', mobilePhone: '+33600000000', readingOf: readingId })).body
        .fields,
    ).toEqual({ readingOf: 'not_this_mode' })
    expect((await create({ readingOf: crypto.randomUUID() })).body.fields).toEqual({
      readingOf: 'unknown',
    })
    // Another adviser's reading, or this adviser's reading in another of their firms: unknown.
    const theirs = (await read(other, await uploaded(other))).body.readingId as string
    expect((await create({ readingOf: theirs })).body.fields).toEqual({ readingOf: 'unknown' })
    const lormel = seedId('organisation', 'firm-lormel')
    const [joined] = await kit.db
      .insert(t.firmMembership)
      .values({ userId: seedId('user', 'adviser'), adviserFirmId: lormel, role: 'adviser' })
      .returning({ id: t.firmMembership.id })
    try {
      const elsewhere = await create({ readingOf: readingId, adviserFirmId: lormel })
      expect(elsewhere.body.fields).toEqual({ readingOf: 'unknown' })
      // Nor on a block of a client of that other firm.
      const there = await create({
        adviserFirmId: lormel,
        lastName: 'Rouvière-Lormel',
        email: 'demo.mailbox+prefill-lormel@example.test',
      })
      expect(there.status, JSON.stringify(there.body)).toBe(201)
      const block = await kit.call(
        'PUT',
        '[audience]/files/[id]/blocks/[kind]',
        {
          audience: 'partner',
          id: there.body.fileId as string,
          kind: 'wealth_and_source_of_funds',
        },
        { token: adviser, body: { data: { profession: 'x' }, readingOf: readingId } },
      )
      expect([block.status, block.body.fields]).toEqual([400, { readingOf: 'unknown' }])
    } finally {
      await kit.db.delete(t.firmMembership).where(eq(t.firmMembership.id, joined?.id as string))
    }
    // A colleague of the same firm cannot name this adviser's reading.
    const byColleague = await kit.call(
      'POST',
      '[audience]/clients',
      { audience: 'partner' },
      { token: colleague, body: { ...body, readingOf: readingId } },
    )
    expect(byColleague.body.fields).toEqual({ readingOf: 'unknown' })
    // Typed, the mobile stays required (PAR-22).
    expect((await create({ entryMode: 'type' })).body.fields).toEqual({
      mobilePhone: 'international_format',
    })
    const created = await create({ readingOf: readingId })
    expect(created.status, JSON.stringify(created.body)).toBe(201)
    const { holderId, fileId } = created.body as { holderId: string; fileId: string }
    const [born] = await kit.db
      .select({ source: t.timelineEvent.source })
      .from(t.timelineEvent)
      .where(
        and(eq(t.timelineEvent.action, 'holder.created'), eq(t.timelineEvent.subjectId, holderId)),
      )
    expect(born?.source).toBe('ai_proposal_accepted')
    // Dropped, but none of its values accepted as read: the adviser's own.
    const typedOnly = await create({
      lastName: 'Rouvière-Saisi',
      email: 'demo.mailbox+prefill-typed@example.test',
    })
    expect(typedOnly.status, JSON.stringify(typedOnly.body)).toBe(201)
    const [own] = await kit.db
      .select({ source: t.timelineEvent.source })
      .from(t.timelineEvent)
      .where(
        and(
          eq(t.timelineEvent.action, 'holder.created'),
          eq(t.timelineEvent.subjectId, typedOnly.body.holderId as string),
        ),
      )
    expect(own?.source).toBe('in_app')
    const [person] = await kit.db
      .select({ phone: t.person.phone })
      .from(t.person)
      .innerJoin(t.holder, eq(t.holder.personId, t.person.id))
      .where(eq(t.holder.id, holderId))
    expect(person?.phone).toBe(null)
    const saved = await kit.call(
      'PUT',
      '[audience]/files/[id]/blocks/[kind]',
      { audience: 'partner', id: fileId, kind: 'wealth_and_source_of_funds' },
      {
        token: adviser,
        body: { data: { profession: 'Chirurgien-dentiste' }, readingOf: readingId },
      },
    )
    expect(saved.status, JSON.stringify(saved.body)).toBe(200)
    const [line] = await kit.db
      .select({ source: t.timelineEvent.source })
      .from(t.timelineEvent)
      .where(
        and(
          eq(t.timelineEvent.action, 'file.block_saved'),
          eq(t.timelineEvent.subjectId, fileId),
          sql`${t.timelineEvent.after}->>'kind' = 'wealth_and_source_of_funds'`,
        ),
      )
    expect(line?.source).toBe('ai_proposal_accepted')
    // PAR-24-situation marks the version the reading gave, and no later one (D2 v208 state 3).
    const wealth = async () =>
      (
        (
          await kit.call(
            'GET',
            '[audience]/files/[id]',
            { audience: 'partner', id: fileId },
            { token: adviser },
          )
        ).body as { blocks: { kind: string; fromReading?: boolean }[] }
      ).blocks.find((b) => b.kind === 'wealth_and_source_of_funds')?.fromReading
    expect(await wealth()).toBe(true)
    // Another file's first version, typed, is not marked for this one's.
    const typedFile = typedOnly.body.fileId as string
    const typedSave = await kit.call(
      'PUT',
      '[audience]/files/[id]/blocks/[kind]',
      { audience: 'partner', id: typedFile, kind: 'wealth_and_source_of_funds' },
      { token: adviser, body: { data: { profession: 'Pharmacienne' } } },
    )
    expect(typedSave.status, JSON.stringify(typedSave.body)).toBe(200)
    const typedBlock = (
      (
        await kit.call(
          'GET',
          '[audience]/files/[id]',
          { audience: 'partner', id: typedFile },
          { token: adviser },
        )
      ).body as { blocks: { kind: string; version: number; fromReading?: boolean }[] }
    ).blocks.find((b) => b.kind === 'wealth_and_source_of_funds')
    expect([typedBlock?.version, typedBlock?.fromReading]).toEqual([1, false])
    // A colleague who can open the file cannot claim this reading for a block.
    const colleagueBlock = await kit.call(
      'PUT',
      '[audience]/files/[id]/blocks/[kind]',
      { audience: 'partner', id: fileId, kind: 'wealth_and_source_of_funds' },
      { token: colleague, body: { data: { profession: 'x' }, readingOf: readingId } },
    )
    expect([colleagueBlock.status, colleagueBlock.body.fields]).toEqual([
      400,
      { readingOf: 'unknown' },
    ])
    // Another adviser cannot claim this reading for a block.
    expect(
      (
        await kit.call(
          'PUT',
          '[audience]/files/[id]/blocks/[kind]',
          { audience: 'partner', id: fileId, kind: 'wealth_and_source_of_funds' },
          { token: other, body: { data: { profession: 'x' }, readingOf: readingId } },
        )
      ).status,
    ).not.toBe(200)
    const retyped = await kit.call(
      'PUT',
      '[audience]/files/[id]/blocks/[kind]',
      { audience: 'partner', id: fileId, kind: 'wealth_and_source_of_funds' },
      { token: adviser, body: { data: { profession: 'Orthodontiste' } } },
    )
    expect(retyped.status, JSON.stringify(retyped.body)).toBe(200)
    expect(await wealth()).toBe(false)
    // Some values only accepted as read: the line is the adviser's, the names of those read kept.
    const partly = await kit.call(
      'PUT',
      '[audience]/files/[id]/blocks/[kind]',
      { audience: 'partner', id: fileId, kind: 'wealth_and_source_of_funds' },
      {
        token: adviser,
        body: {
          data: { profession: 'Orthodontiste', incomeBand: '150k_to_300k' },
          readingOf: readingId,
          readFields: ['incomeBand', 'notHeld', 3],
        },
      },
    )
    expect(partly.status, JSON.stringify(partly.body)).toBe(200)
    const file = (
      await kit.call(
        'GET',
        '[audience]/files/[id]',
        { audience: 'partner', id: fileId },
        { token: adviser },
      )
    ).body as { blocks: { kind: string; fromReading?: boolean; readFields?: string[] }[] }
    const block = file.blocks.find((b) => b.kind === 'wealth_and_source_of_funds')
    expect([block?.fromReading, block?.readFields]).toEqual([false, ['incomeBand']])
    const [last] = await kit.db
      .select({ source: t.timelineEvent.source })
      .from(t.timelineEvent)
      .where(
        and(
          eq(t.timelineEvent.action, 'file.block_saved'),
          eq(t.timelineEvent.subjectId, fileId),
          sql`${t.timelineEvent.after}->>'readFields' is not null`,
        ),
      )
    expect(last?.source).toBe('in_app')
  })
})
