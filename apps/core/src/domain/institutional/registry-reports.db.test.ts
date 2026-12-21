import { and, eq } from 'drizzle-orm'
import { afterAll, beforeAll, describe, expect, it } from 'vitest'
import { loadRights } from '../access/authorize'
import type { Audience } from '../auth/signIn'
import { connect } from '../db/client'
import * as t from '../db/schema'
import { createEmptyDatabase, runMigrations } from '../db/testing'
import { approveFile, requestFileInfo } from '../files/service'
import type { Outcome } from '../outcome'
import { seed } from '../seed'
import { shareClassId } from '../seed/funds'
import { seedId } from '../seed/ids'
import { act, createInstitutional } from '../subscriptions/service'
import { startLinkTo } from '../test-kit'
import { writer } from '../write'
import { getEntityIdentity, REGISTRY_TASK, reportRegistryError } from './entity-identity'
import {
  correctRegistryReport,
  REPORT_LINES,
  registryReportsOf,
  retainRegistry,
} from './registry-reports'
import { chooseVehicle } from './vehicle'

const env = { DEMO_MAILBOX: 'demo.mailbox@example.test' }
let database: Awaited<ReturnType<typeof createEmptyDatabase>>
let conn: ReturnType<typeof connect>

const user = (key: string) => seedId('user', key)
const rightsOf = (key: string, audience: Audience) =>
  loadRights(conn.db, { sessionId: 'test', userId: user(key), audience })
const as = async (key: string, audience: Audience) => writer(await rightsOf(key, audience))
const value = <T>(outcome: Outcome<T>): T => {
  if (!outcome.ok) throw new Error(`refused: ${JSON.stringify(outcome)}`)
  return outcome.value
}
const GROUP = seedId('organisation', 'montclar-group')
const SAS = seedId('holder', 'montclar-sas')
const SAS_FILE = seedId('investor_file', 'montclar-sas')
const SCALE_UP_IV = seedId('fund', 'onevest-scale-up-fund-iv')
const HUGUES = 'montclar-hugues'
/** A viewer of the entity: reads it, fills nothing (#721 point 28.1). */
const VIEWER = '00000000-0000-4000-8000-0000000000ae'
/** An outside adviser with a grant on the subscription alone. */
const ADVISER = '00000000-0000-4000-8000-0000000000ad'

let subId = ''

/** A document of `holder`'s, as the portals' uploads leave one. */
const documentOf = async (holder: string, over: Partial<typeof t.document.$inferInsert> = {}) => {
  const [doc] = await conn.db
    .insert(t.document)
    .values({
      class: 'personal',
      category: 'elective_professional_evidence',
      title: 'Document de démonstration',
      storageKey: `test/inv62-${Math.random()}.pdf`,
      mimeType: 'application/pdf',
      sizeBytes: 1,
      sha256: '0'.repeat(64),
      source: 'test',
      holderId: holder,
      visibility: 'holder',
      ...over,
    })
    .returning({ id: t.document.id })
  return doc?.id as string
}
/** An item of the SAS's file resting on `documentId`, in `status`. */
const itemOn = async (documentId: string, status: 'accepted' | 'received' | 'rejected') => {
  await conn.db.insert(t.requirement).values({
    investorFileId: SAS_FILE,
    kind: 'kbis',
    status,
    documentId,
    ...(status === 'rejected' ? { rejectionReason: 'Illisible.' } : {}),
  })
}
const hugues = () => as(HUGUES, 'investor')
const identity = async (key = HUGUES) =>
  value(await getEntityIdentity(conn.db, await rightsOf(key, 'investor'), subId))
const viewer = async () =>
  writer(await loadRights(conn.db, { sessionId: 'test', userId: VIEWER, audience: 'investor' }))
const adviser = async () =>
  writer(await loadRights(conn.db, { sessionId: 'test', userId: ADVISER, audience: 'investor' }))

beforeAll(async () => {
  database = await createEmptyDatabase()
  const migrated = runMigrations(database.url)
  if (migrated.status !== 0) throw new Error(`migration failed:\n${migrated.output}`)
  conn = connect(database.url)
  await seed(conn.db, env)
  const sales = await as('staff-sales', 'backoffice')
  const sub = value(
    await createInstitutional(conn.db, sales, {
      clientGroupId: GROUP,
      fundId: SCALE_UP_IV,
      shareClassId: shareClassId('onevest-scale-up-fund-iv', 'I'),
      amount: 500_000_000,
    }),
  )
  subId = sub.id
  value(await act(conn.db, sales, sub.id, 'invite', startLinkTo('contact-montclar')))
  for (const [id, email, name] of [
    [VIEWER, 'demo.mailbox+lecteur-sas@example.test', 'Inès Varnier'],
    [ADVISER, 'demo.mailbox+conseil-externe@example.test', 'Lionel Faverolle'],
  ] as const) {
    await conn.db
      .insert(t.appUser)
      .values({ id, email, displayName: name, audience: 'investor', locale: 'fr' })
  }
  await conn.db.insert(t.accessGrant).values([
    {
      userId: VIEWER,
      scope: 'holder',
      holderId: SAS,
      role: 'viewer',
      startsAt: new Date('2026-01-01'),
    },
    {
      userId: ADVISER,
      scope: 'subscription',
      subscriptionId: sub.id,
      role: 'preparer',
      startsAt: new Date('2026-01-01'),
      endsAt: new Date('2027-03-31T22:00:00Z'),
    },
  ])
  value(
    await chooseVehicle(conn.db, await hugues(), subId, { holderId: SAS, entityKind: 'holding' }),
  )
}, 180_000)

afterAll(async () => {
  await conn?.pool.end()
  await database?.drop()
})

const compliance = () => as('staff-compliance', 'backoffice')
const tasks = () =>
  conn.db
    .select({ status: t.task.status })
    .from(t.task)
    .where(and(eq(t.task.kind, REGISTRY_TASK), eq(t.task.investorFileId, SAS_FILE)))
const reports = () => registryReportsOf(conn.db, SAS_FILE)

describe('BO-42 « 3. Registres », a report of the register (D3 v219, #1078)', () => {
  let pv = ''
  let first = ''
  let second = ''

  it('carries every report of a file on one task, each with the team’s words and piece', async () => {
    pv = await documentOf(SAS, { title: 'Procès-verbal de l’assemblée du 15/10/2026' })
    value(
      await reportRegistryError(conn.db, await hugues(), subId, {
        lines: ['share_capital', 'officers'],
        text: 'Le capital a été porté à 2 500 000 € par l’assemblée du 15/10/2026.',
        // Typed in capitals, still found again as the database answers it.
        documentId: pv.toUpperCase(),
      }),
    )
    value(
      await reportRegistryError(conn.db, await hugues(), subId, {
        lines: ['activity'],
        text: 'L’activité est la gestion de participations.',
      }),
    )
    expect(await tasks()).toEqual([{ status: 'open' }])
    const all = await reports()
    expect(all.map((r) => [r.lines, r.state, r.document?.title ?? null])).toEqual([
      [['share_capital', 'officers'], 'open', 'Procès-verbal de l’assemblée du 15/10/2026'],
      [['activity'], 'open', null],
    ])
    expect(all[0]?.by.name).toBe('Hugues Montclar')
    first = all[0]?.id as string
    second = all[1]?.id as string
  })

  it('acts only in review, for compliance, and holds the approval while a report is open', async () => {
    expect(
      await retainRegistry(conn.db, await compliance(), SAS_FILE, { reportId: first, answer: 'x' }),
    ).toMatchObject({ ok: false, status: 409 })
    await conn.db
      .update(t.investorFile)
      .set({ status: 'in_review' })
      .where(eq(t.investorFile.id, SAS_FILE))
    const refused = await retainRegistry(conn.db, await hugues(), SAS_FILE, {
      reportId: first,
      answer: 'x',
    })
    expect(refused.ok).toBe(false)
    // Another staff role reads none of it, and decides nothing (`file.decide`).
    expect(
      await retainRegistry(conn.db, await as('staff-middle-office', 'backoffice'), SAS_FILE, {
        reportId: first,
        answer: 'x',
      }),
    ).toMatchObject({ ok: false, status: 403 })
    expect(await approveFile(conn.db, await compliance(), SAS_FILE)).toMatchObject({
      ok: false,
      fields: { register: 'gaps_open' },
    })
  })

  it('refuses a correction short of a line, out of bounds, or on a piece not of the file', async () => {
    const as_ = await compliance()
    const go = (corrections: unknown) =>
      correctRegistryReport(conn.db, as_, SAS_FILE, { reportId: first, corrections })
    expect(await go([{ line: 'share_capital', value: 250_000_000, documentId: pv }])).toMatchObject(
      { ok: false, fields: { 'corrections.officers': 'required' } },
    )
    expect(
      await go([
        { line: 'share_capital', value: '2 500 000', documentId: pv },
        { line: 'officers', value: 'Aurélie Montclar, directrice générale', documentId: pv },
      ]),
    ).toMatchObject({ ok: false, fields: { 'corrections.share_capital.value': 'invalid' } })
    // A thousand billion euros and more: no capital, refused under its field.
    expect(
      await go([
        { line: 'share_capital', value: 100_000_000_000_000, documentId: pv },
        { line: 'officers', value: 'Aurélie Montclar, directrice générale', documentId: pv },
      ]),
    ).toMatchObject({ ok: false, fields: { 'corrections.share_capital.value': 'invalid' } })
    expect(
      await go([
        { line: 'activity', value: 'x', documentId: pv },
        { line: 'share_capital', value: 250_000_000, documentId: pv },
      ]),
    ).toMatchObject({ ok: false, fields: { corrections: 'unknown_line' } })
    const elsewhere = await documentOf(seedId('holder', 'montclar-sc'))
    expect(
      await go([
        { line: 'share_capital', value: 250_000_000, documentId: elsewhere },
        { line: 'officers', value: 'Aurélie Montclar', documentId: pv },
      ]),
    ).toMatchObject({ ok: false, fields: { 'corrections.share_capital.documentId': 'unknown' } })
    // An item of the file not accepted (received, refused) is no ground for a value.
    const received = await documentOf(SAS, { title: 'Extrait reçu, pas encore vérifié' })
    await itemOn(received, 'received')
    const refusedPiece = await documentOf(SAS, { title: 'Extrait refusé' })
    await itemOn(refusedPiece, 'rejected')
    for (const documentId of [received, refusedPiece])
      expect(
        await go([
          { line: 'share_capital', value: 250_000_000, documentId },
          { line: 'officers', value: 'Aurélie Montclar', documentId: pv },
        ]),
      ).toMatchObject({ ok: false, fields: { 'corrections.share_capital.documentId': 'unknown' } })
    expect(
      await go([
        { line: 'share_capital', value: 250_000_000, documentId: pv },
        { line: 'officers', value: 'x'.repeat(301), documentId: pv },
      ]),
    ).toMatchObject({ ok: false, fields: { 'corrections.officers.value': 'too_long' } })
    expect(
      await go([
        { line: 'share_capital', value: 250_000_000, documentId: pv },
        { line: 'share_capital', value: 250_000_000, documentId: pv },
      ]),
    ).toMatchObject({ ok: false, fields: { 'corrections.share_capital': 'twice' } })
    expect(
      await go(
        Array.from({ length: REPORT_LINES.length + 1 }, () => ({
          line: 'officers',
          value: 'x',
          documentId: pv,
        })),
      ),
    ).toMatchObject({ ok: false, fields: { corrections: 'too_many' } })
    // A report of another file is none of this one's.
    expect(
      await correctRegistryReport(conn.db, as_, seedId('investor_file', 'montclar-sc'), {
        reportId: first,
        corrections: [{ line: 'share_capital', value: 250_000_000, documentId: pv }],
      }),
    ).toMatchObject({ ok: false })
    expect(
      await retainRegistry(conn.db, as_, SAS_FILE, { reportId: first, answer: ' ' }),
    ).toMatchObject({ ok: false, fields: { answer: 'required' } })
    expect(
      await retainRegistry(conn.db, as_, SAS_FILE, { reportId: first, answer: 'x'.repeat(2001) }),
    ).toMatchObject({ ok: false, fields: { answer: 'too_long' } })
    expect((await reports()).every((r) => r.state === 'open')).toBe(true)
  })

  it('corrects by hand: the value retained on its piece, the register kept, the task still open', async () => {
    // An accepted item of the file is a ground too, the back office's own upload included.
    const kbis = await documentOf(SAS, { title: 'Extrait Kbis', visibility: 'staff_only' })
    await itemOn(kbis, 'accepted')
    const done = value(
      await correctRegistryReport(conn.db, await compliance(), SAS_FILE, {
        reportId: first,
        corrections: [
          { line: 'share_capital', value: 250_000_000, documentId: pv },
          { line: 'officers', value: 'Aurélie Montclar, directrice générale', documentId: kbis },
        ],
      }),
    )
    expect(done.state).toBe('corrected')
    expect(done.corrections.map((c) => [c.line, c.value, c.documentTitle])).toEqual([
      ['share_capital', 250_000_000, 'Procès-verbal de l’assemblée du 15/10/2026'],
      ['officers', 'Aurélie Montclar, directrice générale', 'Extrait Kbis'],
    ])
    expect(
      await retainRegistry(conn.db, await compliance(), SAS_FILE, { reportId: first, answer: 'x' }),
    ).toMatchObject({ ok: false, fields: { report: 'closed' } })
    expect(
      await correctRegistryReport(conn.db, await compliance(), SAS_FILE, {
        reportId: first,
        corrections: [{ line: 'share_capital', value: 1, documentId: pv }],
      }),
    ).toMatchObject({ ok: false, fields: { report: 'closed' } })
    // The other report waits: one task for the file, open.
    expect(await tasks()).toEqual([{ status: 'open' }])
  })

  it('asks a piece from a report, which stays open; retaining the register closes the task', async () => {
    value(
      await requestFileInfo(conn.db, await compliance(), SAS_FILE, {
        subject: '3. Registres, Activité',
        registryReportId: second,
      }),
    )
    // Asked of the team that sent it, never of an adviser.
    expect(
      await requestFileInfo(conn.db, await compliance(), SAS_FILE, {
        subject: 'x',
        addressee: 'adviser',
        registryReportId: second,
      }),
    ).toMatchObject({ ok: false, fields: { addressee: 'team_only' } })
    const asked = (await reports()).find((r) => r.id === second)
    expect(asked?.state).toBe('open')
    expect((await identity()).registry.outcomes.activity).toMatchObject({
      state: 'requested',
      requestId: asked?.request?.id,
    })
    expect(asked?.request?.subject).toBe('3. Registres, Activité')
    expect(await tasks()).toEqual([{ status: 'open' }])
    expect(
      await requestFileInfo(conn.db, await compliance(), SAS_FILE, {
        subject: 'x',
        registryReportId: first,
      }),
    ).toMatchObject({ ok: false, fields: { registryReportId: 'unknown' } })
    const answer =
      'Tant que l’augmentation de capital n’est pas inscrite, nous retenons le registre.'
    const kept = value(
      await retainRegistry(conn.db, await compliance(), SAS_FILE, { reportId: second, answer }),
    )
    expect([kept.state, kept.answer]).toEqual(['retained', answer])
    expect(await tasks()).toEqual([{ status: 'done' }])
    // Every report closed, the registers hold the approval no more.
    const approval = await approveFile(conn.db, await compliance(), SAS_FILE)
    expect(
      approval.ok ? null : (approval as { fields?: Record<string, string> }).fields?.register,
    ).toBeUndefined()
  })

  it('tells the team what became of each line it reported', async () => {
    const read = await identity()
    expect(read.registry.outcomes.share_capital).toMatchObject({
      state: 'corrected',
      value: 250_000_000,
    })
    expect(read.registry.outcomes.activity).toMatchObject({ state: 'retained' })
  })
})
