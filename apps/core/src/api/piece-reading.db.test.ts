import { and, count, desc, eq, inArray } from 'drizzle-orm'
import { afterAll, beforeAll, expect, it } from 'vitest'
import { loadRights } from '../domain/access/authorize'
import * as t from '../domain/db/schema'
import { DOCUMENT_READ } from '../domain/demo/caps'
import { setLimit } from '../domain/demo/limit-testing'
import { memoryStorage } from '../domain/documents/storage'
import { PIECE_READ, type PieceRead, readFilePieces } from '../domain/files/piece-reading'
import { shareClassId } from '../domain/seed/funds'
import { seedId } from '../domain/seed/ids'
import { ReadingUnavailable } from '../domain/subscriptions/paper-reading'
import { act, createDraft } from '../domain/subscriptions/service'
import { CLIENT_HOLDER, PEOPLE, value } from '../domain/test-kit'
import { writer } from '../domain/write'
import { type ReadingEngine, useLater, usePaperEngine, useStorage } from './domain'
import { openRoutes, type RouteKit } from './route-kit'

/**
 * The automatic reading of a piece (D3 v123, BO-41 « Lecture automatique »): once a piece lands on
 * an item, and again at the request of whoever decides it (`POST requirements/{id}/reading`);
 * what it proposes, served beside the item to the back office alone, and an acceptance of it
 * recorded as such (`docs/adr/2026-11-30-piece-refusal.md`).
 */
const storage = memoryStorage()
const PDF = Buffer.from('%PDF-1.7\n% demonstration\n')
const FILE = seedId('investor_file', 'client-1')
let kit: RouteKit
let compliance: string
let middle: string
let adviser: string
let client: string
let calls = 0
const MARTIN: PieceRead = {
  legible: true,
  complete: true,
  type: 'passport',
  name: 'Paul Martin',
  birthDate: null,
  issuingCountry: 'FR',
  issuedOn: '2020-01-10',
  expiresOn: '2030-01-09',
  documentDate: null,
  postalCode: null,
}
let read: PieceRead = MARTIN
let gate: Promise<void> | null = null
const fail = async () => {
  throw new Error('not here')
}
const engine: ReadingEngine = {
  form: fail,
  mandate: fail,
  evidence: fail,
  received: fail,
  rib: fail,
  invoice: fail,
  agreement: fail,
  instruction: fail,
  teamRequest: fail,
  kid: fail,
  accounts: fail,
  ownership: fail,
  address: fail,
  identity: fail,
  residence: fail,
  registry: fail,
  piece: async () => {
    calls += 1
    if (gate) await gate
    return read
  },
}

type Item = { id: string; reading: Record<string, unknown> | null; refusalTo: unknown }

async function newDocument(on: { investorFileId?: string; subscriptionId?: string }) {
  const id = crypto.randomUUID()
  const key = `holders/${CLIENT_HOLDER}/${id}`
  await storage.write(key, PDF)
  await kit.db.insert(t.document).values({
    id,
    class: on.investorFileId ? 'kyc' : 'personal',
    visibility: 'holder',
    source: 'in_app',
    holderId: CLIENT_HOLDER,
    investorFileId: on.investorFileId ?? null,
    subscriptionId: on.subscriptionId ?? null,
    category: 'identity',
    title: 'Passeport',
    storageKey: key,
    mimeType: 'application/pdf',
    sizeBytes: PDF.length,
    sha256: 'a'.repeat(64),
    uploadedBy: PEOPLE.client,
  })
  return id
}

/** An identity document item of the client's file, or of an order, with a piece received. */
async function waiting(
  status: 'received' | 'in_review' | 'requested' = 'received',
  on: { investorFileId?: string; subscriptionId?: string } = { investorFileId: FILE },
) {
  const documentId = await newDocument(on)
  const [item] = await kit.db
    .insert(t.requirement)
    .values({
      investorFileId: on.investorFileId ?? null,
      subscriptionId: on.subscriptionId ?? null,
      kind: 'identity_document',
      addresseeUserId: PEOPLE.client,
      status,
      documentId,
    })
    .returning()
  return { id: item?.id as string, documentId }
}

/** An order of the client, sent to her by her adviser. */
async function order() {
  const w = writer(
    await loadRights(kit.db, { sessionId: 'test', userId: PEOPLE.adviser, audience: 'partner' }),
  )
  const draft = value(
    await createDraft(kit.db, w, {
      holderId: CLIENT_HOLDER,
      shareClassId: shareClassId('onevest-capital-europe-3', 'A'),
      amount: 2_000_000,
      entryFeeBp: 0,
    }),
  )
  value(await act(kit.db, w, draft.id, 'send_to_client'))
  return draft.id
}

const reading = (token: string, audience: string, id: string) =>
  kit.call('POST', '[audience]/requirements/[id]/reading', { audience, id }, { token, body: {} })
const decide = (id: string, action: string, body: Record<string, unknown>) =>
  kit.call(
    'POST',
    '[audience]/requirements/[id]/actions/[action]',
    { audience: 'backoffice', id, action },
    { token: compliance, body },
  )
const itemOf = async (token: string, audience: string, id: string) =>
  (
    (await kit.call('GET', '[audience]/files/[id]', { audience, id: FILE }, { token })).body as {
      requirements: Item[]
    }
  ).requirements.find((r) => r.id === id)
const sourceOf = async (item: string, action: string) =>
  (
    await kit.db
      .select({ source: t.timelineEvent.source })
      .from(t.timelineEvent)
      .where(and(eq(t.timelineEvent.subjectId, item), eq(t.timelineEvent.action, action)))
      .orderBy(desc(t.timelineEvent.seq))
      .limit(1)
  )[0]?.source

beforeAll(async () => {
  kit = await openRoutes()
  useStorage(storage)
  compliance = await kit.signIn('bo-compliance', 'backoffice')
  middle = await kit.signIn('bo-middle', 'backoffice')
  adviser = await kit.signIn('cgp-conseillere', 'partner')
  client = await kit.signIn('client1', 'investor')
}, 240_000)
afterAll(async () => {
  usePaperEngine(undefined)
  useStorage(undefined)
  useLater(undefined)
  await kit?.close()
})

it('answers 503 while no engine reads', async () => {
  usePaperEngine(null)
  const { id } = await waiting()
  const answered = await reading(compliance, 'backoffice', id)
  expect([answered.status, answered.body]).toEqual([503, { error: 'reading_unavailable' }])
})

it('reads a piece once it lands on an item, after the answer, and serves it to staff alone', async () => {
  usePaperEngine(engine)
  read = MARTIN
  const tasks: (() => Promise<void>)[] = []
  useLater((task) => {
    tasks.push(task)
  })
  try {
    const [item] = await kit.db
      .insert(t.requirement)
      .values({ investorFileId: FILE, kind: 'identity_document', addresseeUserId: PEOPLE.client })
      .returning()
    const id = item?.id as string
    const prepared = await kit.call(
      'POST',
      '[audience]/documents/uploads',
      { audience: 'investor' },
      {
        token: client,
        body: {
          holderId: CLIENT_HOLDER,
          investorFileId: FILE,
          mimeType: 'application/pdf',
          sizeBytes: PDF.length,
        },
      },
    )
    const key = (prepared.body as { key: string }).key
    await storage.write(key, PDF)
    const before = calls
    const filed = await kit.call(
      'POST',
      '[audience]/documents',
      { audience: 'investor' },
      {
        token: client,
        body: {
          holderId: CLIENT_HOLDER,
          investorFileId: FILE,
          requirementId: id,
          key,
          category: 'identity',
          title: 'Passeport',
          mimeType: 'application/pdf',
        },
      },
    )
    expect(filed.status).toBe(201)
    // Not before the answer: after it.
    expect([calls, tasks.length]).toEqual([before, 1])
    let release = () => {}
    gate = new Promise<void>((done) => {
      release = done
    })
    const running = tasks[0]?.()
    while (calls === before) await new Promise((r) => setTimeout(r, 10))
    expect((await itemOf(compliance, 'backoffice', id))?.reading).toMatchObject({
      state: 'running',
    })
    release()
    await running
    gate = null
    // Counted in the uploader's share of the day's readings.
    const [spent] = await kit.db
      .select({ actor: t.timelineEvent.actorUserId })
      .from(t.timelineEvent)
      .where(and(eq(t.timelineEvent.subjectId, id), eq(t.timelineEvent.action, DOCUMENT_READ)))
    expect(spent?.actor).toBe(PEOPLE.client)
    expect((await itemOf(compliance, 'backoffice', id))?.reading).toMatchObject({
      state: 'proposed',
      decision: 'reject',
      reason: 'wrong_person',
      rule: 'holder_name',
    })
    const mine = (await itemOf(client, 'investor', id)) as Record<string, unknown>
    expect('reading' in mine || 'refusalTo' in mine).toBe(false)
  } finally {
    useLater(undefined)
    gate = null
  }
})

it('proposes for whoever decides the item, keeps no name, and records a confirmed proposal', async () => {
  usePaperEngine(engine)
  read = { ...MARTIN, issuingCountry: 'fr', name: `  ${'Paul Martin '.repeat(20)}` }
  const { id, documentId } = await waiting()
  // Compliance decides a file's items; nobody else reads its pieces this way, not even her adviser.
  const before = calls
  expect((await reading(adviser, 'partner', id)).status).toBe(403)
  expect((await reading(client, 'investor', id)).status).toBe(403)
  expect((await reading(middle, 'backoffice', id)).status).toBe(403)
  expect(calls).toBe(before)
  const answered = await reading(compliance, 'backoffice', id)
  expect(answered.status).toBe(200)
  const facts = {
    type: 'passport',
    issuedOn: '2020-01-10',
    expiresOn: '2030-01-09',
    documentDate: null,
  }
  const proposal = {
    decision: 'reject',
    reason: 'wrong_person',
    rule: 'holder_name',
    warning: null,
    missing: [],
    facts,
  }
  // What it read, kept to its shapes: a country in capitals, a name of 120 characters at most.
  const body = answered.body as { documentId: string; read: PieceRead; proposal: unknown }
  expect(body.documentId).toBe(documentId)
  expect(body.read.issuingCountry).toBe('FR')
  expect(body.read.name?.length).toBe(120)
  expect(body.proposal).toEqual(proposal)
  const [line] = await kit.db
    .select({ after: t.timelineEvent.after, client: t.timelineEvent.visibleToClient })
    .from(t.timelineEvent)
    .where(and(eq(t.timelineEvent.subjectId, id), eq(t.timelineEvent.action, PIECE_READ)))
  expect(line?.client).toBe('no')
  expect(line?.after).toEqual({ documentId, ...proposal })
  expect(JSON.stringify(line?.after).includes('Martin')).toBe(false)
  expect(await itemOf(compliance, 'backoffice', id)).toMatchObject({
    reading: { state: 'proposed', ...proposal },
    refusalTo: 'investor',
  })

  // The refusal it proposed, confirmed as it was: recorded as an accepted proposal.
  expect((await decide(id, 'reject', { reason: 'wrong_person' })).status).toBe(200)
  expect(await sourceOf(id, 'requirement.rejected')).toBe('ai_proposal_accepted')
  // A decision other than the one proposed is the reviewer's own.
  const other = await waiting()
  expect((await reading(compliance, 'backoffice', other.id)).status).toBe(200)
  expect((await decide(other.id, 'accept', {})).status).toBe(200)
  expect(await sourceOf(other.id, 'requirement.accepted')).toBe('in_app')
  const third = await waiting()
  expect((await reading(compliance, 'backoffice', third.id)).status).toBe(200)
  expect((await decide(third.id, 'reject', { reason: 'illegible' })).status).toBe(200)
  expect(await sourceOf(third.id, 'requirement.rejected')).toBe('in_app')

  // A new piece on the item: the reading of the one before is not its.
  const next = await newDocument({ investorFileId: FILE })
  await kit.db
    .update(t.requirement)
    .set({ documentId: next, status: 'received' })
    .where(eq(t.requirement.id, id))
  expect((await itemOf(compliance, 'backoffice', id))?.reading).toBe(null)
})

it('says so when the engine fails, and proposes nothing it could not read', async () => {
  usePaperEngine({
    ...engine,
    piece: async () => {
      throw new ReadingUnavailable()
    },
  })
  const failed = await waiting()
  expect((await reading(compliance, 'backoffice', failed.id)).status).toBe(503)
  expect((await itemOf(compliance, 'backoffice', failed.id))?.reading).toMatchObject({
    state: 'unavailable',
    decision: null,
  })
  usePaperEngine(engine)
  read = { ...MARTIN, name: null, legible: null }
  const unread = await waiting()
  expect((await reading(compliance, 'backoffice', unread.id)).status).toBe(200)
  expect((await itemOf(compliance, 'backoffice', unread.id))?.reading).toMatchObject({
    state: 'unread',
    decision: null,
    missing: ['legibility'],
  })
})

it('reads an order’s item for the middle office, and serves it on the order to staff alone', async () => {
  usePaperEngine(engine)
  read = MARTIN
  const subscriptionId = await order()
  const { id } = await waiting('received', { subscriptionId })
  const before = calls
  expect((await reading(adviser, 'partner', id)).status).toBe(403)
  expect([403, 404].includes((await reading(client, 'investor', id)).status)).toBe(true)
  expect(calls).toBe(before)
  expect((await reading(middle, 'backoffice', id)).status).toBe(200)
  const items = async (token: string, audience: string) =>
    (
      (
        await kit.call(
          'GET',
          '[audience]/subscriptions/[id]/requirements',
          { audience, id: subscriptionId },
          { token },
        )
      ).body as unknown as Item[]
    ).find((r) => r.id === id)
  expect(await items(middle, 'backoffice')).toMatchObject({
    reading: { state: 'proposed', reason: 'wrong_person' },
    refusalTo: 'investor',
  })
  const theirs = (await items(adviser, 'partner')) as Record<string, unknown>
  expect('reading' in theirs || 'refusalTo' in theirs).toBe(false)
})

it('reads only a piece waiting for its decision', async () => {
  usePaperEngine(engine)
  const before = calls
  const { id } = await waiting('requested')
  expect((await reading(compliance, 'backoffice', id)).body).toMatchObject({
    error: 'wrong_status',
    status: 'requested',
  })
  await kit.db.update(t.requirement).set({ status: 'in_review' }).where(eq(t.requirement.id, id))
  expect((await reading(compliance, 'backoffice', id)).status).toBe(200)
  expect(calls).toBe(before + 1)
})

it('counts a reading in the day’s cap, even in a burst, before the engine reads', async () => {
  usePaperEngine(engine)
  const { id } = await waiting()
  const [{ used } = { used: 0 }] = await kit.db
    .select({ used: count() })
    .from(t.timelineEvent)
    .where(
      and(
        eq(t.timelineEvent.action, DOCUMENT_READ),
        eq(t.timelineEvent.actorUserId, PEOPLE.compliance),
      ),
    )
  const cap = (n: number) => setLimit(kit.db, 'demo.readings_per_day', n)
  try {
    await cap(used)
    const before = calls
    const refused = await reading(compliance, 'backoffice', id)
    expect([refused.status, refused.body]).toEqual([
      429,
      { error: 'daily_cap', feature: 'readings' },
    ])
    expect(calls).toBe(before)
    // One share left, six at once: one reads.
    await cap(used + 1)
    const burst = await Promise.all(
      Array.from({ length: 6 }, () => reading(compliance, 'backoffice', id)),
    )
    expect(burst.filter((r) => r.status === 200)).toHaveLength(1)
    expect(calls).toBe(before + 1)
  } finally {
    await setLimit(kit.db, 'demo.readings_per_day', null)
  }
  expect((await reading(compliance, 'backoffice', id)).status).toBe(200)
})

it('reads, once a file is sent, each piece waiting on its items that no reading spent a share on (#711)', async () => {
  usePaperEngine(engine)
  read = MARTIN
  // Only this test's items wait on the file.
  await kit.db
    .update(t.requirement)
    .set({ status: 'waived', waivedReason: 'test' })
    .where(
      and(
        eq(t.requirement.investorFileId, FILE),
        inArray(t.requirement.status, ['received', 'in_review']),
      ),
    )
  const fresh = await waiting('received')
  const reviewed = await waiting('in_review')
  const asked = await waiting('requested')
  const already = await waiting('received')
  expect((await reading(compliance, 'backoffice', already.id)).status).toBe(200)
  const w = writer(
    await loadRights(kit.db, { sessionId: 'test', userId: PEOPLE.client, audience: 'investor' }),
  )
  const lines = async (id: string) =>
    (
      await kit.db
        .select({ by: t.timelineEvent.actorUserId })
        .from(t.timelineEvent)
        .where(and(eq(t.timelineEvent.subjectId, id), eq(t.timelineEvent.action, DOCUMENT_READ)))
    ).map((l) => l.by)
  const before = calls
  await readFilePieces(kit.db, w, storage, engine, FILE)
  expect(calls).toBe(before + 2)
  // Under the share of whoever sent the file; the piece read before, and one asked, untouched.
  expect(await lines(fresh.id)).toEqual([PEOPLE.client])
  expect(await lines(reviewed.id)).toEqual([PEOPLE.client])
  expect(await lines(already.id)).toEqual([PEOPLE.compliance])
  expect(await lines(asked.id)).toEqual([])
  // Sent again, nothing left to read.
  await readFilePieces(kit.db, w, storage, engine, FILE)
  expect(calls).toBe(before + 2)
  // No engine, no reading.
  const replaced = await newDocument({ investorFileId: FILE })
  await kit.db
    .update(t.requirement)
    .set({ documentId: replaced })
    .where(eq(t.requirement.id, fresh.id))
  await readFilePieces(kit.db, w, storage, null, FILE)
  const readOn = async () =>
    (
      await kit.db
        .select({ after: t.timelineEvent.after })
        .from(t.timelineEvent)
        .where(
          and(eq(t.timelineEvent.subjectId, fresh.id), eq(t.timelineEvent.action, DOCUMENT_READ)),
        )
    ).some((l) => (l.after as { pieceDocumentId?: string }).pieceDocumentId === replaced)
  expect(await readOn()).toBe(false)
  // Its item on another piece (one the holder replaced before sending again): that one is read.
  await readFilePieces(kit.db, w, storage, engine, FILE)
  expect(calls).toBe(before + 3)
  expect(await readOn()).toBe(true)
})

it('reads them under the share of the back office that sends a file it received by post (#711)', async () => {
  usePaperEngine(engine)
  read = MARTIN
  const tasks: (() => Promise<void>)[] = []
  useLater((task) => {
    tasks.push(task)
  })
  try {
    await kit.db
      .update(t.requirement)
      .set({ status: 'waived', waivedReason: 'test' })
      .where(
        and(
          eq(t.requirement.investorFileId, FILE),
          inArray(t.requirement.status, ['received', 'in_review']),
        ),
      )
    await kit.db
      .update(t.investorFile)
      .set({ status: 'update_due' })
      .where(eq(t.investorFile.id, FILE))
    const sent = await waiting('received')
    const submitted = await kit.call(
      'POST',
      '[audience]/files/[id]/actions/[action]',
      { audience: 'backoffice', id: FILE, action: 'submit' },
      { token: middle, body: { source: 'post' } },
    )
    expect(submitted.status, JSON.stringify(submitted.body)).toBe(200)
    const before = calls
    for (const task of tasks.splice(0)) await task()
    expect(calls).toBe(before + 1)
    const [line] = await kit.db
      .select({ by: t.timelineEvent.actorUserId })
      .from(t.timelineEvent)
      .where(and(eq(t.timelineEvent.subjectId, sent.id), eq(t.timelineEvent.action, DOCUMENT_READ)))
    expect(line?.by).toBe(PEOPLE.middle)
  } finally {
    useLater(undefined)
  }
})

it('reads what a file’s pieces still wait for when compliance takes its review, not another task (#711)', async () => {
  usePaperEngine(engine)
  read = MARTIN
  const tasks: (() => Promise<void>)[] = []
  useLater((task) => {
    tasks.push(task)
  })
  try {
    await kit.db
      .update(t.requirement)
      .set({ status: 'waived', waivedReason: 'test' })
      .where(
        and(
          eq(t.requirement.investorFileId, FILE),
          inArray(t.requirement.status, ['received', 'in_review']),
        ),
      )
    const sent = await waiting('received')
    const open = async (kind: string, role: 'compliance' | 'middle_office') =>
      (
        await kit.db
          .insert(t.task)
          .values({ kind, role, investorFileId: FILE })
          .returning({ id: t.task.id })
      )[0]?.id as string
    const take = (token: string, id: string) =>
      kit.call('POST', '[audience]/tasks/[id]/take', { audience: 'backoffice', id }, { token })
    // Another task of the file, or the middle office's review: nothing read.
    expect((await take(compliance, await open('second_look', 'compliance'))).status).toBe(200)
    expect((await take(middle, await open('review_file', 'middle_office'))).status).toBe(200)
    expect(tasks).toHaveLength(0)
    const before = calls
    expect((await take(compliance, await open('review_file', 'compliance'))).status).toBe(200)
    for (const task of tasks.splice(0)) await task()
    expect(calls).toBe(before + 1)
    const [line] = await kit.db
      .select({ by: t.timelineEvent.actorUserId })
      .from(t.timelineEvent)
      .where(and(eq(t.timelineEvent.subjectId, sent.id), eq(t.timelineEvent.action, DOCUMENT_READ)))
    expect(line?.by).toBe(PEOPLE.compliance)
  } finally {
    useLater(undefined)
  }
})
