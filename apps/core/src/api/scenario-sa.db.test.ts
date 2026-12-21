import { randomUUID } from 'node:crypto'
import path from 'node:path'
import { and, desc, eq, gt, inArray, isNull } from 'drizzle-orm'
import { afterAll, beforeAll, describe, expect, it, vi } from 'vitest'
import { STAFF_EMAIL_OFF, staffCategoryOf } from '../domain/account/categories'
import { unseal } from '../domain/auth/secrets'
import { CODES_PER_IP_PER_HOUR } from '../domain/auth/signIn'
import { connect } from '../domain/db/client'
import * as t from '../domain/db/schema'
import { createEmptyDatabase, runMigrations } from '../domain/db/testing'
import { memoryStorage } from '../domain/documents/storage'
import { verifyRegister } from '../domain/register'
import { XLSX_TYPE } from '../domain/register/xlsx'
import { seed } from '../domain/seed'
import { shareClassId } from '../domain/seed/funds'
import { seedId } from '../domain/seed/ids'
import { CLIENT_1_ORDERS } from '../domain/seed/people'
import { aliasAddress, mailbox } from '../domain/seed/personas'
import { CONFIRMED_ON_THE_CARD } from '../domain/subscriptions/checks'
import { closeDatabase } from './context'
import { useStorage } from './domain'

/** Next's `after`, watched: the outbox's delivery is scheduled by it (email ADR, "When"). */
const scheduled = vi.hoisted(() => vi.fn())
vi.mock('next/server', () => ({ after: scheduled }))

/**
 * Scenario S-A through the API, with no screen (brief, "Done when"): the adviser starts a VCE 3
 * subscription for an existing client, the client completes and signs, the two gates are
 * passed, a payment is simulated and matched, centralisation issues the units, and each party
 * was notified at each step. Every call goes through a route, with a session opened by a code.
 */

const env = { DEMO_MAILBOX: 'demo.mailbox@example.test' }
const box = mailbox(env)
const secret = 's'.repeat(40)
const portals = {
  INVESTOR_URL: 'https://investor.example.test',
  PARTNER_URL: 'https://partner.example.test',
  BACKOFFICE_URL: 'https://backoffice.example.test',
}
const CLIENT = seedId('user', 'client-1')
const ADVISER = seedId('user', 'adviser')
const MIDDLE = seedId('user', 'staff-middle-office')
const HOLDER = seedId('holder', 'client-1')
const VCE3_A = shareClassId('onevest-capital-europe-3', 'A')

type Audience = 'investor' | 'partner' | 'backoffice'
type Json = Record<string, unknown>

let database: Awaited<ReturnType<typeof createEmptyDatabase>>
let conn: ReturnType<typeof connect>
const storage = memoryStorage()

beforeAll(async () => {
  database = await createEmptyDatabase()
  const migrated = runMigrations(database.url)
  if (migrated.status !== 0) throw new Error(`migration failed:\n${migrated.output}`)
  conn = connect(database.url)
  await seed(conn.db, env)
  vi.stubEnv('DATABASE_URL', database.url)
  vi.stubEnv('AUTH_SECRET', secret)
  for (const [k, v] of Object.entries(portals)) vi.stubEnv(k, v)
  useStorage(storage)
}, 180_000)

afterAll(async () => {
  useStorage(undefined)
  vi.unstubAllEnvs()
  await closeDatabase()
  await conn?.pool.end()
  await database?.drop()
})

/** Loads the route module of a path under `src/app/v1`. */
const routeOf = (route: string) =>
  import(/* @vite-ignore */ path.join(import.meta.dirname, '../app/v1', route, 'route.ts'))

async function call(
  method: string,
  path: string,
  params: Record<string, string>,
  options: { token?: string; body?: unknown; query?: string; ip?: string } = {},
): Promise<{ status: number; body: Json }> {
  const module = (await routeOf(path)) as Record<
    string,
    (r: Request, c: unknown) => Promise<Response>
  >
  const handler = module[method]
  if (!handler) throw new Error(`no ${method} on ${path}`)
  const headers: Record<string, string> = {
    'x-forwarded-for': options.ip ?? `198.51.100.${randomUUID()}`,
  }
  if (options.token) headers.authorization = `Bearer ${options.token}`
  if (options.body !== undefined) headers['content-type'] = 'application/json'
  const request = new Request(`http://core.test/v1/${path}${options.query ?? ''}`, {
    method,
    headers,
    body: options.body === undefined ? undefined : JSON.stringify(options.body),
  })
  const response = await handler(request, { params: Promise.resolve(params) })
  const text = await response.text()
  return { status: response.status, body: text ? (JSON.parse(text) as Json) : {} }
}

/** Opens a session through the two sign-in routes, reading the code as the sender would. */
async function signIn(alias: string, audience: Audience): Promise<string> {
  const email = aliasAddress(alias, box)
  expect(
    (await call('POST', 'auth/[audience]/code', { audience }, { body: { email } })).status,
  ).toBe(202)
  const [row] = await conn.db
    .select()
    .from(t.outboxMessage)
    .where(
      and(
        eq(t.outboxMessage.recipientAddress, email),
        eq(t.outboxMessage.template, `sign-in.${audience}`),
      ),
    )
    .orderBy(desc(t.outboxMessage.createdAt))
    .limit(1)
  const { code } = unseal(secret, row?.params.sealed as string) as { code: string }
  const opened = await call(
    'POST',
    'auth/[audience]/session',
    { audience },
    { body: { email, code } },
  )
  expect(opened.status).toBe(201)
  return opened.body.token as string
}

const isEmailOff = (category: string | null) =>
  category !== null && (STAFF_EMAIL_OFF as readonly string[]).includes(category)

/** The notices each party received since the last look: what "notified at each step" means. */
let seen = new Date(0)
/**
 * Rule 7, its transactional half: the subscription's last change has its timeline row in the
 * same transaction (the same `xmin`), and every notice of the step was written with a timeline
 * row and its e-mail, in one transaction too.
 */
async function sameTransaction(id: string) {
  const q = async (text: string, values: unknown[]) =>
    (await conn.pool.query(text, values)).rows as { x: string; n?: number }[]
  const [sub] = await q('SELECT xmin::text AS x FROM app.subscription WHERE id = $1', [id])
  const lines = await q('SELECT xmin::text AS x FROM app.timeline_event WHERE subject_id = $1', [
    id,
  ])
  expect(
    lines.some((l) => l.x === sub?.x),
    'timeline row of the change',
  ).toBe(true)
  const notes = (await q(
    `SELECT n.xmin::text AS x, n.code, u.audience,
            count(o.id) FILTER (WHERE o.xmin = n.xmin)::int AS n, count(o.id)::int AS total
       FROM app.notification n
       JOIN app."user" u ON u.id = n.recipient_user_id
       LEFT JOIN app.outbox_message o ON o.notification_id = n.id
      WHERE n.created_at > $1 GROUP BY n.id, n.xmin, n.code, u.audience`,
    [seen],
  )) as { x: string; n: number; total: number; code: string; audience: string }[]
  const all = await q('SELECT DISTINCT xmin::text AS x FROM app.timeline_event', [])
  const timed = new Set(all.map((l) => l.x))
  for (const note of notes) {
    expect(timed.has(note.x), 'notice written with a timeline row').toBe(true)
    // D3 v238: a staff member's answers and operations stay in the space until e-mail is on.
    const quiet = note.audience === 'backoffice' && isEmailOff(staffCategoryOf(note.code))
    expect(note.total, 'an e-mail, in the same transaction').toBe(note.n)
    expect(note.n, 'notice written with its e-mail').toBe(quiet ? 0 : 1)
  }
}

async function noticesSince(subjectIds: string[]) {
  await sameTransaction(subjectIds[0] as string)
  const rows = await conn.db
    .select({
      to: t.notification.recipientUserId,
      code: t.notification.code,
      at: t.notification.createdAt,
    })
    .from(t.notification)
    .where(and(inArray(t.notification.subjectId, subjectIds), gt(t.notification.createdAt, seen)))
    .orderBy(t.notification.createdAt)
  seen = rows.at(-1)?.at ?? seen
  const by = (user: string) => rows.filter((r) => r.to === user).map((r) => r.code)
  return { client: by(CLIENT), adviser: by(ADVISER), middle: by(MIDDLE) }
}

describe('scenario S-A through the routes', () => {
  it('runs from the adviser’s draft to the units in the portfolio, each party notified', async () => {
    const adviser = await signIn('cgp-conseillere', 'partner')
    const client = await signIn('client1', 'investor')
    const middle = await signIn('bo-middle', 'backoffice')
    const as = { partner: adviser, investor: client, backoffice: middle }
    const action = (audience: Audience, id: string, name: string, body: Json = {}) =>
      call(
        'POST',
        '[audience]/subscriptions/[id]/actions/[action]',
        { audience, id, action: name },
        {
          token: as[audience],
          body,
        },
      )
    const read = async (audience: Audience, id: string) => {
      const r = await call(
        'GET',
        '[audience]/subscriptions/[id]',
        { audience, id },
        { token: as[audience] },
      )
      expect(r.status).toBe(200)
      return r.body
    }

    // 0. What the adviser reads before: the dashboard, the client's positions, the catalogue.
    const board = await call(
      'GET',
      '[audience]/dashboard',
      { audience: 'partner' },
      { token: adviser },
    )
    expect(board.status).toBe(200)
    // Only the seed's units issued in the last 30 days (Florent Vételay's order of 27/11/2026,
    // while the clock is within 30 days of it): the scenario's order adds to them below.
    const seeded = (board.body.pipeline as Json[]).find((p) => p.status === 'units_issued')
    expect((board.body.pipeline as Json[]).every((p) => p.status === 'units_issued')).toBe(true)
    const before = await call(
      'GET',
      '[audience]/holders/[id]/positions',
      { audience: 'partner', id: HOLDER },
      { token: adviser },
    )
    expect((before.body.positions as Json[]).length).toBe(6)
    const catalogue = await call(
      'GET',
      '[audience]/funds',
      { audience: 'partner' },
      { token: adviser },
    )
    const vce3 = (catalogue.body.items as Json[]).find((f) =>
      (f.shareClasses as Json[]).some((c) => c.id === VCE3_A),
    )
    expect(vce3?.openForSubscription).toBe(true)
    const fund = await call(
      'GET',
      '[audience]/funds/[id]',
      { audience: 'partner', id: vce3?.id as string },
      { token: adviser },
    )
    expect(fund.status).toBe(200)
    // INV-31 (#1272): what the client subscribed in the fund in all, a class's maximum's basis;
    // the adviser's read of the fund does not carry it.
    const inFund = async () =>
      (
        await call(
          'GET',
          '[audience]/funds/[id]',
          { audience: 'investor', id: vce3?.id as string },
          { token: client },
        )
      ).body.subscribedInFund as number
    const subscribedBefore = await inFund()
    expect(subscribedBefore > 0).toBe(true)
    expect('subscribedInFund' in fund.body).toBe(false)
    // PAR-20 and PAR-21: the firm's clients, her history and her orders.
    const clients = await call(
      'GET',
      '[audience]/holders',
      { audience: 'partner' },
      { token: adviser, query: `?q=vasseur&fundId=${vce3?.id}` },
    )
    expect((clients.body.items as Json[]).map((c) => c.id)).toEqual([HOLDER])
    const history = await call(
      'GET',
      '[audience]/holders/[id]/timeline',
      { audience: 'partner', id: HOLDER },
      { token: adviser },
    )
    expect(history.status).toBe(200)
    const hers = await call(
      'GET',
      '[audience]/subscriptions',
      { audience: 'partner' },
      { token: adviser, query: `?holderId=${HOLDER}` },
    )
    expect((hers.body.items as Json[]).map((o) => o.holderName)).toEqual(
      CLIENT_1_ORDERS.map(() => 'Camille Vasseur'),
    )
    // The query is checked: a scope, a date, a boolean, a known value, an id, or 400.
    for (const [path, query, field] of [
      ['[audience]/dashboard', '?scope=all', 'scope'],
      ['[audience]/dashboard', '?since=yesterday', 'since'],
      // `Date` alone would read « 1 » as a day of 2001.
      ['[audience]/dashboard', '?since=1', 'since'],
      ['[audience]/dashboard', '?since=2026-11-28', 'since'],
      ['[audience]/funds', '?open=no', 'open'],
      ['[audience]/holders', '?scope=all', 'scope'],
      ['[audience]/holders', '?awaiting=colleague', 'awaiting'],
      ['[audience]/holders', '?fileStatus=open', 'fileStatus'],
      ['[audience]/holders', '?referentId=julien', 'referentId'],
      ['[audience]/holders', '?fundId=1', 'fundId'],
      ['[audience]/holders', `?q=${'a'.repeat(101)}`, 'q'],
      ['[audience]/subscriptions', '?holderId=camille', 'holderId'],
    ] as const) {
      const bad = await call('GET', path, { audience: 'partner' }, { token: adviser, query })
      expect([bad.status, Object.keys((bad.body.fields as Json) ?? {})]).toEqual([400, [field]])
    }
    const wider = await call(
      'GET',
      '[audience]/funds',
      { audience: 'partner' },
      { token: adviser, query: '?open=false&limit=100' },
    )
    expect((wider.body.items as Json[]).length).toBeGreaterThan(
      (catalogue.body.items as Json[]).length,
    )
    const firm = await call(
      'GET',
      '[audience]/dashboard',
      { audience: 'partner' },
      { token: adviser, query: '?scope=firm' },
    )
    expect(firm.body.scope).toBe('firm')
    // The dashboard is the partner portal's.
    expect(
      (await call('GET', '[audience]/dashboard', { audience: 'investor' }, { token: client }))
        .status,
    ).toBe(404)

    // 1. The adviser opens the draft and hands it to the client.
    const created = await call(
      'POST',
      '[audience]/subscriptions',
      { audience: 'partner' },
      {
        token: adviser,
        body: { holderId: HOLDER, shareClassId: VCE3_A, amount: 2_500_000, entryFeeBp: 300 },
      },
    )
    expect(created.status).toBe(201)
    const id = created.body.id as string
    expect(created.body.status).toBe('draft')
    const ids = [id]
    // A session of another audience on the partner path is refused.
    expect(
      (
        await call(
          'GET',
          '[audience]/subscriptions/[id]',
          { audience: 'partner', id },
          { token: client },
        )
      ).status,
    ).toBe(401)
    // The client does not see the adviser's draft: only her past orders.
    expect(
      (
        (await call('GET', '[audience]/subscriptions', { audience: 'investor' }, { token: client }))
          .body.items as { id: string }[]
      )
        .map((s) => s.id)
        .sort(),
    ).toEqual([...CLIENT_1_ORDERS].sort())
    expect((await read('partner', id)).actions).toContain('send_to_client')
    expect((await action('partner', id, 'send_to_client')).status).toBe(200)
    expect(await noticesSince(ids)).toEqual({ client: ['N1'], adviser: [], middle: [] })

    // 2. The client sees it as theirs, completes it.
    const home = await call(
      'GET',
      '[audience]/subscriptions',
      { audience: 'investor' },
      { token: client },
    )
    const owned = await call(
      'GET',
      '[audience]/subscriptions',
      { audience: 'investor' },
      { token: client, query: '?owned=true' },
    )
    // Her list holds the new order beside her past ones; the ones she owns, only the new one.
    expect((home.body.items as Json[]).map((s) => s.id).sort()).toEqual(
      [id, ...CLIENT_1_ORDERS].sort(),
    )
    expect((owned.body.items as Json[]).map((s) => [s.id, s.statusKey])).toEqual([
      [id, 'status.investor.awaiting_investor'],
    ])
    const filled = await call(
      'PATCH',
      '[audience]/subscriptions/[id]',
      { audience: 'investor', id },
      { token: client, body: { answers: { paymentMethod: 'transfer' } } },
    )
    expect(filled.status).toBe(200)
    expect((await action('investor', id, 'complete')).status).toBe(200)
    expect(await noticesSince(ids)).toEqual({ client: [], adviser: ['OWNER'], middle: [] })
    expect((await read('partner', id)).statusKey).toBe('status.partner.awaiting_adviser')
    const mine = (audience: Audience) =>
      call(
        'GET',
        '[audience]/subscriptions',
        { audience },
        { token: as[audience], query: '?owned=true' },
      )
    expect((await mine('investor')).body.items).toEqual([])
    expect(((await mine('partner')).body.items as Json[]).map((s) => s.id)).toEqual([id])

    // 3. The adviser files the suitability report and attests.
    const upload = await call(
      'POST',
      '[audience]/documents/uploads',
      { audience: 'partner' },
      {
        token: adviser,
        body: { holderId: HOLDER, subscriptionId: id, mimeType: 'application/pdf', sizeBytes: 20 },
      },
    )
    expect(upload.status).toBe(201)
    await storage.write?.(upload.body.key as string, Buffer.from('%PDF-1.7\n% report\n'))
    const report = await call(
      'POST',
      '[audience]/documents',
      { audience: 'partner' },
      {
        token: adviser,
        body: {
          holderId: HOLDER,
          subscriptionId: id,
          key: upload.body.key,
          category: 'suitability_report',
          title: 'Rapport d’adéquation',
          mimeType: 'application/pdf',
        },
      },
    )
    expect(report.status).toBe(201)
    ids.push(report.body.id as string)
    expect(
      (await action('partner', id, 'attest', { reportDocumentId: report.body.id })).status,
    ).toBe(200)
    const step3 = await noticesSince(ids)
    // N10 says a document is available, N5 that the order is ready to sign.
    expect(step3).toEqual({ client: ['N10', 'N5'], adviser: [], middle: [] })

    // 4. The client opens the KID, accepts the declarations, signs.
    expect(
      (
        await call(
          'POST',
          '[audience]/subscriptions/[id]/kid',
          { audience: 'investor', id },
          { token: client, body: { version: '2026-02' } },
        )
      ).status,
    ).toBe(200)
    const groups = ['risks', 'documents', 'fees', 'tax', 'source_of_funds', 'advice']
    expect(
      (
        await call(
          'POST',
          '[audience]/subscriptions/[id]/declarations',
          { audience: 'investor', id },
          { token: client, body: { groups } },
        )
      ).status,
    ).toBe(200)
    // INV-50 « Tout est exact »: what the adviser entered for her, she confirmed at her file's
    // review (D1 `InfosAJourFin`: « Vos informations, confirmées le 12/03/2026 · À jour »), so the
    // portal has no block left to confirm (`confirmedByAllCorrect`), and `core` refuses a second
    // confirmation with no update open (BO-21, line 12).
    const entered = await conn.db
      .select({ id: t.fileBlock.id, confirmedAt: t.fileBlock.confirmedByHolderAt })
      .from(t.fileBlock)
      .innerJoin(t.investorFile, eq(t.investorFile.id, t.fileBlock.investorFileId))
      .where(
        and(
          eq(t.investorFile.holderId, HOLDER),
          eq(t.investorFile.isCurrent, 'yes'),
          eq(t.fileBlock.source, 'adviser_on_behalf'),
          isNull(t.fileBlock.supersededAt),
          inArray(t.fileBlock.kind, [...CONFIRMED_ON_THE_CARD]),
        ),
      )
    // The five blocks the adviser entered; Camille declared her PEP status and her beneficial
    // owner herself (D1 v171: « Déclaré par vous »).
    expect(entered.length).toBe(5)
    for (const block of entered) {
      expect(block.confirmedAt?.toISOString()).toBe('2026-03-12T09:00:00.000Z')
      const confirmed = await call(
        'POST',
        '[audience]/blocks/[id]/confirm',
        { audience: 'investor', id: block.id },
        { token: client, body: {} },
      )
      expect(confirmed.status).toBe(409)
    }
    // INV-52: 25,000 € is 2.5 % of the top of Camille's band, so no alert to accept; and VCE 3's
    // next dealing, Thursday at noon, Paris time.
    const order = await call(
      'GET',
      '[audience]/subscriptions/[id]',
      { audience: 'investor', id },
      { token: client },
    )
    expect(order.body.concentration).toMatchObject({ over: false, base: 100_000_000 })
    expect(order.body.dealing).toMatchObject({ rule: { weekday: 4, time: '12:00' } })
    const accept = await call(
      'POST',
      '[audience]/subscriptions/[id]/concentration',
      { audience: 'investor', id },
      { token: client, body: { amount: 2_500_000 } },
    )
    expect([accept.status, accept.body.fields]).toEqual([400, { concentration: 'not_over' }])
    // The adviser may not sign for the client (7.4, rule 5).
    expect((await action('partner', id, 'sign')).status).toBe(403)
    // INV-54: no code while a document is unread; each is read to its last page, the form opened
    // as a PDF; the code comes by e-mail and is never answered; a wrong code is refused.
    const codeFor = (purpose: string) =>
      call(
        'POST',
        '[audience]/subscriptions/[id]/signature-code',
        { audience: 'investor', id },
        { token: client, body: { purpose } },
      )
    expect([(await codeFor('sign')).status, (await codeFor('sign')).body]).toEqual([
      409,
      { error: 'gate', gate: 'documents_read' },
    ])
    const readings = await call(
      'GET',
      '[audience]/subscriptions/[id]/readings',
      { audience: 'investor', id },
      { token: client },
    )
    const documents = readings.body.documents as {
      category: string
      version: string
      pages: number
    }[]
    expect(documents.map((d) => d.category)).toContain('subscription_form')
    const formModule = (await routeOf('[audience]/subscriptions/[id]/form')) as Record<
      string,
      (r: Request, c: unknown) => Promise<Response>
    >
    const form = await formModule.GET?.(
      new Request(`http://core.test/v1/investor/subscriptions/${id}/form`, {
        headers: { authorization: `Bearer ${client}`, 'x-forwarded-for': '198.51.100.10' },
      }),
      { params: Promise.resolve({ audience: 'investor', id }) },
    )
    expect([form?.status, form?.headers.get('content-type')]).toEqual([200, 'application/pdf'])
    expect(
      Buffer.from((await form?.arrayBuffer()) ?? new ArrayBuffer(0))
        .subarray(0, 5)
        .toString(),
    ).toBe('%PDF-')
    for (const doc of documents) {
      const done = await call(
        'POST',
        '[audience]/subscriptions/[id]/readings',
        { audience: 'investor', id },
        {
          token: client,
          body: { category: doc.category, version: doc.version, page: doc.pages, done: true },
        },
      )
      expect(done.status, doc.category).toBe(200)
    }
    const sent = await codeFor('sign')
    expect(sent.status).toBe(201)
    expect(Object.keys(sent.body).sort()).toEqual(['expiresAt', 'to'])
    const [codeRow] = await conn.db
      .select()
      .from(t.outboxMessage)
      .where(eq(t.outboxMessage.template, 'signature-code'))
      .orderBy(desc(t.outboxMessage.createdAt))
      .limit(1)
    const { code } = unseal(secret, codeRow?.params.sealed as string) as { code: string }
    const wrong = code === '000000' ? '111111' : '000000'
    // Without the bucket the signature is refused and the code kept: the form must be filed.
    useStorage(undefined)
    const noBucket = await action('investor', id, 'sign', { method: 'email_code', code })
    useStorage(storage)
    expect([noBucket.status, noBucket.body]).toEqual([503, { error: 'storage_unavailable' }])
    const refused = await action('investor', id, 'sign', { method: 'email_code', code: wrong })
    expect([refused.status, refused.body.fields]).toEqual([400, { code: 'invalid' }])
    const signed = await action('investor', id, 'sign', { method: 'email_code', code })
    expect(signed.status).toBe(200)
    // The signed form is filed in « Mes documents ».
    const [filed] = await conn.db
      .select({ visibility: t.document.visibility, key: t.document.storageKey })
      .from(t.document)
      .where(and(eq(t.document.subscriptionId, id), eq(t.document.category, 'subscription_form')))
    expect(filed?.visibility).toBe('holder')
    expect(storage.objects.has(filed?.key as string)).toBe(true)
    expect(signed.body.status).toBe('under_review')
    // Signed and not issued, it counts toward a maximum (INV-31, #1272).
    expect(await inFund()).toBe(subscribedBefore + 2_500_000)
    expect(await noticesSince(ids)).toEqual({ client: [], adviser: [], middle: ['OWNER'] })
    const queue = await call(
      'GET',
      '[audience]/tasks',
      { audience: 'backoffice' },
      { token: middle },
    )
    expect((queue.body as unknown as Json[]).some((task) => task.subscriptionId === id)).toBe(true)

    // 5. The middle office checks: the file is approved, so both gates pass.
    const bo = await read('backoffice', id)
    expect(bo.statusKey).toBe('status.backoffice.under_review')
    // BO-21's header: the file gate as the middle office reads it; the client is not told it.
    expect(bo.fileGate).toBe('passed')
    expect('fileGate' in (await read('investor', id))).toBe(false)
    expect(bo.actions).toContain('check')
    // BO-21: the fourteen lines, staff only; « Valider » waits for line 9, the bank account, to
    // be looked at, then the middle office marks it seen with a comment.
    const checksOf = (audience: string, token: string) =>
      call('GET', '[audience]/subscriptions/[id]/checks', { audience, id }, { token })
    expect((await checksOf('investor', client)).status).toBe(404)
    const control = (await checksOf('backoffice', middle)).body.lines as Json[]
    expect(control.filter((l) => l.result !== 'ok').map((l) => [l.n, l.result])).toEqual([
      [9, 'look'],
      [14, 'info'],
    ])
    expect((await action('backoffice', id, 'check')).body).toEqual({
      error: 'gate',
      gate: 'checks',
    })
    const notText = await call(
      'POST',
      '[audience]/subscriptions/[id]/checks/[line]/seen',
      { audience: 'backoffice', id, line: '9' },
      { token: middle, body: { comment: 42 } },
    )
    expect([notText.status, notText.body.fields]).toEqual([400, { comment: 'invalid' }])
    const seen = await call(
      'POST',
      '[audience]/subscriptions/[id]/checks/[line]/seen',
      { audience: 'backoffice', id, line: '9' },
      { token: middle, body: { comment: 'RIB à son nom, même IBAN que le dossier.' } },
    )
    expect([seen.status, (seen.body.seen as Json).comment]).toEqual([
      200,
      'RIB à son nom, même IBAN que le dossier.',
    ])
    const checked = await action('backoffice', id, 'check')
    expect(checked.body.status).toBe('approved')
    expect(await noticesSince(ids)).toEqual({ client: ['N6'], adviser: ['N6'], middle: [] })
    const instructions = (await read('investor', id)).payment as Json
    expect(instructions.status).toBe('expected')
    expect(String(instructions.reference).startsWith('DEMO-')).toBe(true)
    // « Télécharger le RIB » (#1264, D0 v107): the awaited transfer's details, as a PDF named
    // after the order; the adviser who reads the order gets it too, another investor does not.
    const ribModule = (await routeOf('[audience]/subscriptions/[id]/rib')) as Record<
      string,
      (r: Request, c: unknown) => Promise<Response>
    >
    const rib = (token: string, audience: string) =>
      ribModule.GET?.(
        new Request(`http://core.test/v1/${audience}/subscriptions/${id}/rib`, {
          headers: { authorization: `Bearer ${token}`, 'x-forwarded-for': '198.51.100.11' },
        }),
        { params: Promise.resolve({ audience, id }) },
      )
    const pdf = await rib(client, 'investor')
    expect([pdf?.status, pdf?.headers.get('content-type')]).toEqual([200, 'application/pdf'])
    expect(pdf?.headers.get('content-disposition')).toMatch(
      /^attachment; filename="onevest-rib-souscription-SOUS-[\w-]+\.pdf"$/,
    )
    expect(
      Buffer.from((await pdf?.arrayBuffer()) ?? new ArrayBuffer(0))
        .subarray(0, 5)
        .toString(),
    ).toBe('%PDF-')
    expect((await rib(adviser, 'partner'))?.status).toBe(200)
    expect((await rib(await signIn('lp2-admin', 'investor'), 'investor'))?.status).toBe(404)

    // 6. The simulated transfer arrives and is matched: sent as it arrives, with the payer's name
    // the middle office typed (BO-80), the holder's as the file writes it (seeded `exact`, BO-94).
    const simulate = (body: Json) =>
      call(
        'POST',
        '[audience]/subscriptions/[id]/payment/simulate',
        { audience: 'backoffice', id },
        { token: middle, body },
      )
    const noName = await simulate({ payerName: ' ' })
    expect([noName.status, noName.body.fields]).toEqual([400, { payerName: 'invalid' }])
    const paid = await simulate({ payerName: 'Camille Vasseur' })
    expect(paid.status).toBe(201)
    expect(paid.body.status).toBe('matched')
    // Paid, no transfer is awaited: no bank details to send (D0 v107, « tant que le paiement est
    // attendu »).
    expect((await rib(client, 'investor'))?.status).toBe(404)
    expect(await noticesSince(ids)).toEqual({ client: ['N7'], adviser: ['N7'], middle: [] })

    // 7. Centralisation issues the units at the NAV of the cut-off, after its preview (BO-81).
    const previewOf = (token: string, audience: string, query: string) =>
      call('GET', '[audience]/centralisations/preview', { audience }, { token, query })
    const preview = await previewOf(
      middle,
      'backoffice',
      `?shareClassId=${VCE3_A}&cutOffDate=2026-11-13`,
    )
    expect(preview.status).toBe(200)
    expect((preview.body.lines as Json[]).find((l) => l.subscriptionId === id)?.state).toBe('ready')
    for (const [query, field] of [
      ['?shareClassId=x&cutOffDate=2026-11-13', 'shareClassId'],
      [`?shareClassId=${VCE3_A}&cutOffDate=2026-02-30`, 'cutOffDate'],
    ] as const) {
      const bad = await previewOf(middle, 'backoffice', query)
      expect([bad.status, Object.keys((bad.body.fields as Json) ?? {})]).toEqual([400, [field]])
    }
    // Refused as the run is, before its query is read.
    expect((await previewOf(adviser, 'partner', '?shareClassId=x')).status).toBe(404)
    const impossible = await call(
      'POST',
      '[audience]/centralisations',
      { audience: 'backoffice' },
      { token: middle, body: { shareClassId: VCE3_A, cutOffDate: '2026-02-30' } },
    )
    expect(impossible.status).toBe(400)
    // Lot 8: the units issued on an advised order are the firm's from the cut-off, in a row of
    // their own beside the holder's earlier ones (`distribution_attribution`, open point 24 b).
    // Without the store, nothing is issued: each order issued gets its notice there (#919).
    useStorage(undefined)
    const unstored = await call(
      'POST',
      '[audience]/centralisations',
      { audience: 'backoffice' },
      { token: middle, body: { shareClassId: VCE3_A, cutOffDate: '2026-11-13' } },
    )
    useStorage(storage)
    expect([unstored.status, unstored.body]).toEqual([503, { error: 'storage_unavailable' }])
    const run = await call(
      'POST',
      '[audience]/centralisations',
      { audience: 'backoffice' },
      { token: middle, body: { shareClassId: VCE3_A, cutOffDate: '2026-11-13' } },
    )
    expect(run.status).toBe(201)
    const [advised] = await conn.db
      .select({ firm: t.subscription.adviserFirmId, amount: t.subscription.amount })
      .from(t.subscription)
      .where(eq(t.subscription.id, id))
    expect(advised?.firm).toBeTruthy()
    expect(
      await conn.db
        .select({
          holder: t.distributionAttribution.holderId,
          shareClass: t.distributionAttribution.shareClassId,
          firm: t.distributionAttribution.adviserFirmId,
          units: t.distributionAttribution.unitsScaled,
          amount: t.distributionAttribution.amount,
          startsOn: t.distributionAttribution.startsOn,
          reason: t.distributionAttribution.reason,
        })
        .from(t.distributionAttribution)
        .where(eq(t.distributionAttribution.subscriptionId, id)),
    ).toEqual([
      {
        holder: HOLDER,
        shareClass: VCE3_A,
        firm: advised?.firm,
        // 25,000 € at 158.51 €: 157.718 units.
        units: 157_718,
        amount: advised?.amount,
        startsOn: '2026-11-13',
        reason: 'subscription',
      },
    ])
    expect(await noticesSince(ids)).toEqual({ client: ['N9'], adviser: ['N9'], middle: [] })
    const runs = await call(
      'GET',
      '[audience]/centralisations',
      { audience: 'backoffice' },
      { token: middle },
    )
    expect((runs.body.items as Json[])[0]?.id).toBe(run.body.centralisationId)
    // BO-94's last restore is the administrator's to read.
    expect(
      (await call('GET', '[audience]/demo', { audience: 'backoffice' }, { token: middle })).status,
    ).toBe(404)
    expect((await read('investor', id)).statusKey).toBe('status.investor.units_issued')
    expect((await read('partner', id)).statusKey).toBe('status.partner.units_issued')

    // The units are in the portfolio: 25,000 € at 158.51 € make 157.718 more units.
    const [position] = await conn.db
      .select({ units: t.position.unitsScaled })
      .from(t.position)
      .where(and(eq(t.position.holderId, HOLDER), eq(t.position.shareClassId, VCE3_A)))
    expect(Number(position?.units)).toBeGreaterThan(157_718)

    // The client reads the new units in their positions, with the order's entry fee, and the
    // adviser's dashboard tells the units issued.
    const after = await call(
      'GET',
      '[audience]/holders/[id]/positions',
      { audience: 'investor', id: HOLDER },
      { token: client },
    )
    const line = (after.body.positions as Json[]).find((p) => (p.shareClass as Json).id === VCE3_A)
    expect(line?.unitsScaled).toBe(position?.units)
    // The past order's 1 500,62 € (D2 v126) and the new order's 750 €, each read on the order
    // that issued it.
    expect(line?.entryFees).toBe(150_062 + 75_000)
    expect(((line?.operations ?? []) as Json[]).map((o) => o.subscriptionId)).toEqual([
      CLIENT_1_ORDERS[0],
      id,
    ])
    const issued = await call(
      'GET',
      '[audience]/dashboard',
      { audience: 'partner' },
      { token: adviser },
    )
    expect(issued.body.pipeline).toEqual([
      {
        status: 'units_issued',
        count: 1 + Number(seeded?.count ?? 0),
        amount: 2_500_000 + Number(seeded?.amount ?? 0),
        currency: 'EUR',
      },
    ])
    expect(
      (issued.body.activity as Json[]).some(
        (a) => a.action === 'subscription.units_issued' && a.subjectId === id,
      ),
    ).toBe(true)

    // Every notice went to the outbox too, and the client's timeline holds no staff-only line.
    const lines = await call(
      'GET',
      '[audience]/subscriptions/[id]/timeline',
      { audience: 'investor', id },
      { token: client },
    )
    const actions = (lines.body as unknown as Json[]).map((l) => l.action)
    expect(actions.at(0)).toBe('subscription.created')
    expect(actions.at(-1)).toBe('subscription.units_issued')
    const notices = await conn.db
      .select({ id: t.notification.id })
      .from(t.notification)
      .where(
        and(eq(t.notification.recipientUserId, CLIENT), inArray(t.notification.subjectId, ids)),
      )
    const mails = await conn.db
      .select({ id: t.outboxMessage.id })
      .from(t.outboxMessage)
      .where(and(eq(t.outboxMessage.recipientUserId, CLIENT), eq(t.outboxMessage.channel, 'email')))
    // The sign-in e-mail and the code that signed are the client's two more.
    expect(mails.length).toBe(notices.length + 2)
  })

  it('leaves the register intact after the scenario, and exports it to compliance, not the middle office', async () => {
    // Foundations 8.5, point 3: the check after S-A, every write of the scenario chained.
    const { n } = (await conn.pool.query('SELECT count(*)::int AS n FROM app.timeline_event'))
      .rows[0] as { n: number }
    expect(n).toBeGreaterThan(10)
    expect(await verifyRegister(conn.db)).toMatchObject({ entries: n, lastSeq: n, broken: null })

    // A back-office user who does not read the audit log is answered as if there were none.
    const middle = await signIn('bo-middle', 'backoffice')
    expect(
      (
        await call(
          'GET',
          '[audience]/register/export',
          { audience: 'backoffice' },
          { token: middle },
        )
      ).status,
    ).toBe(404)
    const compliance = await signIn('bo-compliance', 'backoffice')
    const module = (await routeOf('[audience]/register/export')) as Record<
      string,
      (r: Request, c: unknown) => Promise<Response>
    >
    const response = await module.GET?.(
      new Request('http://core.test/v1/backoffice/register/export', {
        headers: { authorization: `Bearer ${compliance}`, 'x-forwarded-for': '198.51.100.9' },
      }),
      { params: Promise.resolve({ audience: 'backoffice' }) },
    )
    expect(response?.status).toBe(200)
    expect(response?.headers.get('content-type')).toBe(XLSX_TYPE)
    expect(response?.headers.get('content-disposition')).toMatch(/^attachment; filename="registre-/)
    const bytes = Buffer.from((await response?.arrayBuffer()) ?? new ArrayBuffer(0))
    expect(bytes.subarray(0, 2).toString()).toBe('PK')
    const after = await verifyRegister(conn.db)
    expect(after.broken).toBeNull()
    expect(bytes.includes(Buffer.from(after.lastHash ?? '-'))).toBe(true)
  })

  it('schedules the delivery after a write and a code request, never after a read', async () => {
    scheduled.mockClear()
    const token = await signIn('client1', 'investor')
    const afterCode = scheduled.mock.calls.length
    await call('GET', '[audience]/subscriptions', { audience: 'investor' }, { token })
    const afterRead = scheduled.mock.calls.length
    await call('POST', '[audience]/subscriptions', { audience: 'investor' }, { token, body: {} })
    const afterWrite = scheduled.mock.calls.length
    expect([afterCode, afterRead, afterWrite]).toEqual([1, 1, 2])
  })

  it('schedules nothing for a code request refused for too many requests', async () => {
    const ip = '203.0.113.77'
    const ask = (n: number) =>
      call(
        'POST',
        'auth/[audience]/code',
        { audience: 'investor' },
        { ip, body: { email: `nobody-${n}@example.test` } },
      )
    for (let n = 0; n < CODES_PER_IP_PER_HOUR; n++) await ask(n)
    scheduled.mockClear()
    const refused = await ask(CODES_PER_IP_PER_HOUR)
    expect([refused.status, scheduled.mock.calls.length]).toEqual([429, 0])
  })
})
