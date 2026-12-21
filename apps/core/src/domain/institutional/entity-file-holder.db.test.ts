// An LP entity's file outside any order (#1176, INV-71 « Entités »): the same services as under an
// order, reached by the entity (`holders/{id}/entity-file`), with the rights checked on it.
import { and, desc, eq, gte, sql } from 'drizzle-orm'
import { afterAll, beforeAll, describe, expect, it } from 'vitest'
import { loadRights } from '../access/authorize'
import type { Audience } from '../auth/signIn'
import { connect } from '../db/client'
import * as t from '../db/schema'
import { createEmptyDatabase, runMigrations } from '../db/testing'
import type { Outcome } from '../outcome'
import { seed } from '../seed'
import { shareClassId } from '../seed/funds'
import { seedId } from '../seed/ids'
import { createInstitutional } from '../subscriptions/service'
import { writer } from '../write'
import { getEntityFile, sendSection, theFiles } from './entity-file'
import { getEntityFunds, saveEntityFunds, withdrawFundsPiece } from './entity-funds'
import { addOwnershipLink, getEntityOwnership } from './entity-ownership'
import { getEntityPeople } from './entity-people'
import { saveSignatureRule } from './entity-rule'
import { fundsPending } from './funds-pending'

const env = { DEMO_MAILBOX: 'demo.mailbox@example.test' }
let database: Awaited<ReturnType<typeof createEmptyDatabase>>
let conn: ReturnType<typeof connect>

const user = (key: string) => seedId('user', key)
const rightsOf = (id: string, audience: Audience = 'investor') =>
  loadRights(conn.db, { sessionId: 'test', userId: id, audience })
const value = <T>(outcome: Outcome<T>): T => {
  if (!outcome.ok) throw new Error(`refused: ${JSON.stringify(outcome)}`)
  return outcome.value
}
const GROUP = seedId('organisation', 'montclar-group')
const SAS = seedId('holder', 'montclar-sas')
const SAS_FILE = seedId('investor_file', 'montclar-sas')
const OF = { holder: SAS }
const HUGUES = user('montclar-hugues')
/** An outside adviser: his only right is an order of the entity (#721 point 28.8). */
const ADVISER = '00000000-0000-4000-8000-0000000001ad'
/** A viewer of the entity: reads it, fills nothing. */
const VIEWER = '00000000-0000-4000-8000-0000000001ae'
const TAX = '00000000-0000-4000-8000-0000000001a1'
const RIB = '00000000-0000-4000-8000-0000000001a2'
const EVIDENCE = '00000000-0000-4000-8000-0000000001a3'

beforeAll(async () => {
  database = await createEmptyDatabase()
  const migrated = runMigrations(database.url)
  if (migrated.status !== 0) throw new Error(`migration failed:\n${migrated.output}`)
  conn = connect(database.url)
  await seed(conn.db, env)
  // The entity's file and three of its items, as INV-71 opens it: no order anywhere.
  await conn.db.insert(t.requirement).values([
    {
      id: TAX,
      investorFileId: SAS_FILE,
      kind: 'tax_self_certification',
      ruleCode: 'entity.every',
      status: 'requested',
      createdAt: new Date('2026-12-10T09:00:00Z'),
      updatedAt: new Date('2026-12-10T09:00:00Z'),
    },
    {
      id: RIB,
      investorFileId: SAS_FILE,
      kind: 'bank_statement_header',
      ruleCode: 'entity.every',
      status: 'requested',
      createdAt: new Date('2026-12-10T09:00:00Z'),
      updatedAt: new Date('2026-12-10T09:00:00Z'),
    },
    {
      id: EVIDENCE,
      investorFileId: SAS_FILE,
      kind: 'source_of_funds_statement',
      ruleCode: 'entity.every',
      status: 'requested',
      createdAt: new Date('2026-12-10T09:00:00Z'),
      updatedAt: new Date('2026-12-10T09:00:00Z'),
    },
  ])
  const sales = writer(await rightsOf(user('staff-sales'), 'backoffice'))
  const sub = value(
    await createInstitutional(conn.db, sales, {
      clientGroupId: GROUP,
      fundId: seedId('fund', 'onevest-scale-up-fund-iv'),
      shareClassId: shareClassId('onevest-scale-up-fund-iv', 'I'),
      amount: 500_000_000,
    }),
  )
  await conn.db.insert(t.appUser).values([
    {
      id: ADVISER,
      email: 'demo.mailbox+conseil-externe-2@example.test',
      displayName: 'Lionel Faverolle',
      audience: 'investor',
      locale: 'fr',
    },
    {
      id: VIEWER,
      email: 'demo.mailbox+lecteur-sas-2@example.test',
      displayName: 'Inès Varnier',
      audience: 'investor',
      locale: 'fr',
    },
  ])
  await conn.db.insert(t.accessGrant).values([
    {
      userId: ADVISER,
      scope: 'subscription',
      subscriptionId: sub.id,
      role: 'preparer',
      startsAt: new Date('2026-01-01'),
    },
    {
      userId: VIEWER,
      scope: 'holder',
      holderId: SAS,
      role: 'viewer',
      startsAt: new Date('2026-01-01'),
    },
  ])
}, 180_000)

afterAll(async () => {
  await conn?.pool.end()
  await database?.drop()
})

describe('an LP entity’s file outside any order (#1176)', () => {
  it('is read by a member of the entity’s group, with no order and the account alone', async () => {
    const read = value(await getEntityFile(conn.db, await rightsOf(HUGUES), OF))
    expect(read.subscriptionId).toBeNull()
    expect(read.holderId).toBe(SAS)
    expect(read.fileId).toBe(SAS_FILE)
    expect(read.canFill).toBe(true)
    expect(read.servedFor).toBeNull()
    // INV-66 outside an order: the account; the statement of origin is a commitment's.
    const funds = read.sections.find((s) => s.key === 'funds_and_account')
    expect(funds?.items.map((i) => i.kind)).toEqual(['bank_statement_header'])
    // A viewer reads it, fills nothing.
    const viewed = value(await getEntityFile(conn.db, await rightsOf(VIEWER), OF))
    expect(viewed.canFill).toBe(false)
    expect(viewed.sections.flatMap((s) => s.items).some((i) => i.can.provide)).toBe(false)
  })

  it('answers 404 to anyone else, as for an unknown entity (no oracle)', async () => {
    const missing = { ok: false, status: 404 }
    // The outside adviser's grant is on an order: he reads the file by that order only.
    expect(await getEntityFile(conn.db, await rightsOf(ADVISER), OF)).toMatchObject(missing)
    // Another client, the back office on the investor's route, an unknown entity.
    expect(await getEntityFile(conn.db, await rightsOf(user('client-delorme')), OF)).toMatchObject(
      missing,
    )
    expect(
      await getEntityFile(conn.db, await rightsOf(user('staff-compliance'), 'backoffice'), OF),
    ).toMatchObject(missing)
    expect(
      await getEntityFile(conn.db, await rightsOf(HUGUES), {
        holder: '00000000-0000-4000-8000-00000000dead',
      }),
    ).toMatchObject(missing)
    // A person's own holder, which she reads: not an LP entity, no INV-61.
    expect(
      await getEntityFile(conn.db, await rightsOf(user('client-delorme')), {
        holder: seedId('holder', 'client-delorme'),
      }),
    ).toMatchObject(missing)
    // Its writes too.
    expect(await sendSection(conn.db, writer(await rightsOf(ADVISER)), OF, 'tax')).toMatchObject(
      missing,
    )
    // A member of another LP group, reading and writing; the back office, writing.
    const quercine = await rightsOf(user('lp2-admin'))
    expect(quercine.userId).toBe(user('lp2-admin'))
    expect(await getEntityFile(conn.db, quercine, OF)).toMatchObject(missing)
    expect(await sendSection(conn.db, writer(quercine), OF, 'tax')).toMatchObject(missing)
    expect(
      await sendSection(
        conn.db,
        writer(await rightsOf(user('staff-compliance'), 'backoffice')),
        OF,
        'tax',
      ),
    ).toMatchObject(missing)
  })

  it('opens INV-63 by the entity too: its members read the graph, no one else (#1233)', async () => {
    const graph = value(await getEntityOwnership(conn.db, await rightsOf(HUGUES), OF))
    expect(graph.subject).toBeTruthy()
    const missing = { ok: false, status: 404 }
    expect(await getEntityOwnership(conn.db, await rightsOf(ADVISER), OF)).toMatchObject(missing)
    const quercine = await rightsOf(user('lp2-admin'))
    expect(await getEntityOwnership(conn.db, quercine, OF)).toMatchObject(missing)
    expect(await addOwnershipLink(conn.db, writer(quercine), OF, {})).toMatchObject(missing)
  })

  it('sends a section on the entity’s own timeline, with no order to start', async () => {
    // A viewer may not send.
    expect(await sendSection(conn.db, writer(await rightsOf(VIEWER)), OF, 'tax')).toMatchObject({
      ok: false,
      status: 403,
    })
    // The form given on paper (as an upload files it).
    await conn.db.update(t.requirement).set({ status: 'received' }).where(eq(t.requirement.id, TAX))
    const after = value(await sendSection(conn.db, writer(await rightsOf(HUGUES)), OF, 'tax'))
    const tax = after.sections.find((s) => s.key === 'tax')
    expect(tax?.state).toBe('in_review')
    expect(tax && 'sentAt' in tax && tax.sentAt).toBeInstanceOf(Date)
    expect(after.subscriptionId).toBeNull()
    const lines = await conn.db
      .select({
        subjectType: t.timelineEvent.subjectType,
        subjectId: t.timelineEvent.subjectId,
        after: t.timelineEvent.after,
      })
      .from(t.timelineEvent)
      .where(
        and(
          eq(t.timelineEvent.holderId, SAS),
          eq(t.timelineEvent.action, 'entity_file.section_sent'),
        ),
      )
    expect(lines).toEqual([
      {
        subjectType: 'investor_file',
        subjectId: SAS_FILE,
        after: { section: 'tax', items: 1, first: false },
      },
    ])
    // Compliance has the piece to decide.
    const tasks = await conn.db
      .select({ id: t.task.id })
      .from(t.task)
      .where(and(eq(t.task.investorFileId, SAS_FILE), eq(t.task.kind, 'requirement_received')))
    expect(tasks.length > 0).toBe(true)
  })

  it('keeps INV-66 to the account: no origin of funds, no statement, no commitment to compare', async () => {
    const hugues = writer(await rightsOf(HUGUES))
    const funds = value(await getEntityFunds(conn.db, await rightsOf(HUGUES), OF))
    expect(funds.subscriptionId).toBeNull()
    expect(funds.evidence).toBeNull()
    expect(funds.rib?.itemId).toBe(RIB)
    expect(funds.missing.includes('origin')).toBe(false)
    expect(funds.missing.includes('evidence')).toBe(false)
    // The answers of a commitment have no place here.
    expect(
      await saveEntityFunds(conn.db, hugues, OF, { origin: 'retained_earnings' }),
    ).toMatchObject({ ok: false, status: 404 })
    expect(await withdrawFundsPiece(conn.db, hugues, OF, 'evidence')).toMatchObject({
      ok: false,
      status: 404,
    })
    // INV-64's signature rule: no commitment, so its limit is not compared with one; saved on
    // the powers' item of the file, with the entity's own proof.
    const people = value(await getEntityPeople(conn.db, await rightsOf(HUGUES), OF))
    expect(people.rule.commitment).toBeNull()
    await conn.db.insert(t.requirement).values({
      investorFileId: SAS_FILE,
      kind: 'signatory_powers',
      ruleCode: 'entity.every',
      status: 'requested',
      createdAt: new Date('2026-12-10T09:00:00Z'),
      updatedAt: new Date('2026-12-10T09:00:00Z'),
    })
    const [proof] = await conn.db
      .insert(t.document)
      .values({
        class: 'kyc',
        holderId: SAS,
        investorFileId: SAS_FILE,
        category: 'signatory_powers',
        title: 'Délégation de démonstration',
        storageKey: `test/powers-${Math.random()}.pdf`,
        mimeType: 'application/pdf',
        sizeBytes: 1,
        sha256: '0'.repeat(64),
        visibility: 'holder',
        source: 'demo',
      })
      .returning({ id: t.document.id })
    const ruled = await saveSignatureRule(conn.db, hugues, OF, {
      kind: 'delegation',
      people: [seedId('person', 'montclar-hugues')],
      limit: 1,
      proof: { kind: 'delegation', documentId: proof?.id },
    })
    expect(ruled).toMatchObject({ ok: true, value: { kind: 'delegation' } })
    const [held] = await conn.db
      .select({ limit: t.holder.signatureLimit })
      .from(t.holder)
      .where(eq(t.holder.id, SAS))
    expect(held?.limit).toBe(1)
  })

  it('reads only its own entity’s sends, never another holder’s (tenancy)', async () => {
    const taxOf = async () =>
      value(await getEntityFile(conn.db, await rightsOf(HUGUES), OF)).sections.find(
        (s) => s.key === 'tax',
      )
    const before = await taxOf()
    expect(before?.state).toBe('in_review')
    // Another holder's send of « tax » since this file was made: not this file's, nor its date.
    await conn.db.insert(t.timelineEvent).values({
      subjectType: 'investor_file',
      subjectId: seedId('investor_file', 'client-delorme'),
      holderId: seedId('holder', 'client-delorme'),
      actorUserId: user('client-delorme'),
      source: 'in_app',
      action: 'entity_file.section_sent',
      after: { section: 'tax', items: 0, first: false },
      occurredAt: new Date(Date.now() + 3_600_000),
    })
    const after = await taxOf()
    const at = (s: typeof after) => (s && 'sentAt' in s ? s.sentAt?.toISOString() : null)
    expect(at(after)).toBe(at(before))
  })

  it('holds INV-66 on its RIB, then sends the account alone on the entity’s timeline', async () => {
    const hugues = writer(await rightsOf(HUGUES))
    const funds = () =>
      getEntityFile(conn.db, hugues.rights, OF).then(
        (o) => value(o).sections.find((s) => s.key === 'funds_and_account') ?? null,
      )
    expect((await funds())?.sendRefusal).toBe('items_missing')
    expect(await sendSection(conn.db, hugues, OF, 'funds_and_account')).toMatchObject({
      ok: false,
    })
    // The RIB given, its account the entity's, as INV-66 writes it.
    const [org] = await conn.db
      .select({ name: t.organisation.legalName })
      .from(t.holder)
      .innerJoin(t.organisation, eq(t.organisation.id, t.holder.organisationId))
      .where(eq(t.holder.id, SAS))
    const [doc] = await conn.db
      .insert(t.document)
      .values({
        class: 'kyc',
        holderId: SAS,
        investorFileId: SAS_FILE,
        category: 'bank_statement_header',
        title: 'RIB de démonstration',
        storageKey: `test/rib-${Math.random()}.pdf`,
        mimeType: 'application/pdf',
        sizeBytes: 1,
        sha256: '0'.repeat(64),
        visibility: 'holder',
        source: 'demo',
      })
      .returning({ id: t.document.id })
    await conn.db
      .update(t.requirement)
      .set({ status: 'received', documentId: doc?.id })
      .where(eq(t.requirement.id, RIB))
    // Received, its account not yet given: owed (`accountPending`).
    expect(await sendSection(conn.db, hugues, OF, 'funds_and_account')).toMatchObject({
      ok: false,
    })
    const [last] = await conn.db
      .select({ version: t.fileBlock.version })
      .from(t.fileBlock)
      .where(and(eq(t.fileBlock.investorFileId, SAS_FILE), eq(t.fileBlock.kind, 'bank_details')))
      .orderBy(desc(t.fileBlock.version))
      .limit(1)
    await conn.db.insert(t.fileBlock).values({
      investorFileId: SAS_FILE,
      kind: 'bank_details',
      version: (last?.version ?? 0) + 1,
      data: {
        documentId: doc?.id,
        iban: 'FR0000000000000000000000000',
        accountHolder: org?.name,
      },
      status: 'pending_validation',
      source: 'holder',
      createdAt: new Date(),
    })
    // Another holder's send of its account, and this entity's own before its current file:
    // neither is this file's (`accountPending`).
    const [own] = await conn.db.select().from(t.investorFile).where(eq(t.investorFile.id, SAS_FILE))
    await conn.db.insert(t.timelineEvent).values([
      {
        subjectType: 'investor_file',
        subjectId: seedId('investor_file', 'client-delorme'),
        holderId: seedId('holder', 'client-delorme'),
        actorUserId: user('client-delorme'),
        source: 'in_app',
        action: 'entity_file.section_sent',
        after: { section: 'funds_and_account', items: 1, first: false },
        occurredAt: new Date(Date.now() + 3_600_000),
      },
      {
        subjectType: 'investor_file',
        subjectId: SAS_FILE,
        holderId: SAS,
        actorUserId: HUGUES,
        source: 'in_app',
        action: 'entity_file.section_sent',
        after: { section: 'funds_and_account', items: 1, first: false },
        occurredAt: new Date((own?.createdAt ?? new Date()).getTime() - 86_400_000),
      },
    ])
    expect(
      await fundsPending(conn.db, own as typeof t.investorFile.$inferSelect, null, new Date()),
    ).toMatchObject({ sent: false, unsent: true })
    // Given and not sent: « Envoyer pour revue » (`unsent`).
    expect((await funds())?.canSend).toBe(true)
    value(await sendSection(conn.db, hugues, OF, 'funds_and_account'))
    expect((await funds())?.state).toBe('in_review')
    const lines = await conn.db
      .select({ subjectType: t.timelineEvent.subjectType, after: t.timelineEvent.after })
      .from(t.timelineEvent)
      .where(
        and(
          eq(t.timelineEvent.holderId, SAS),
          eq(t.timelineEvent.action, 'entity_file.section_sent'),
          sql`${t.timelineEvent.after}->>'section' = 'funds_and_account'`,
          gte(t.timelineEvent.occurredAt, own?.createdAt as Date),
        ),
      )
    expect(lines).toEqual([
      {
        subjectType: 'investor_file',
        after: { section: 'funds_and_account', items: 1, first: false },
      },
    ])
    // Sent, nothing new to send: the section is not offered again.
    expect((await funds())?.canSend).toBe(false)
  })

  it('shows and sends the statement of origin with an order only', () => {
    const rows = [{ kind: 'source_of_funds_statement' }, { kind: 'bank_statement_header' }]
    expect(theFiles(rows, null).map((r) => r.kind)).toEqual(['bank_statement_header'])
    expect(theFiles(rows, { id: 'order' })).toEqual(rows)
  })

  it('dates a section by this file’s sends only, never one made before it', async () => {
    const taxOf = async () =>
      value(await getEntityFile(conn.db, await rightsOf(HUGUES), OF)).sections.find(
        (s) => s.key === 'tax',
      )
    const at = (s: Awaited<ReturnType<typeof taxOf>>) =>
      s && 'sentAt' in s ? s.sentAt?.toISOString() : null
    const before = at(await taxOf())
    expect(before).toBeTruthy()
    const [own] = await conn.db
      .select({ createdAt: t.investorFile.createdAt })
      .from(t.investorFile)
      .where(eq(t.investorFile.id, SAS_FILE))
    await conn.db.insert(t.timelineEvent).values({
      subjectType: 'investor_file',
      subjectId: SAS_FILE,
      holderId: SAS,
      actorUserId: HUGUES,
      source: 'in_app',
      action: 'entity_file.section_sent',
      after: { section: 'tax', items: 1, first: false },
      occurredAt: new Date((own?.createdAt ?? new Date()).getTime() - 86_400_000),
    })
    expect(at(await taxOf())).toBe(before)
  })

  it('sends nothing from a file 1vest refused or approved, outside an order', async () => {
    const hugues = writer(await rightsOf(HUGUES))
    const [was] = await conn.db
      .select({ status: t.investorFile.status })
      .from(t.investorFile)
      .where(eq(t.investorFile.id, SAS_FILE))
    await conn.db.update(t.requirement).set({ status: 'received' }).where(eq(t.requirement.id, TAX))
    for (const status of ['rejected', 'approved'] as const) {
      await conn.db.update(t.investorFile).set({ status }).where(eq(t.investorFile.id, SAS_FILE))
      expect(await sendSection(conn.db, hugues, OF, 'tax')).toMatchObject({
        ok: false,
        status: 409,
      })
    }
    const [tax] = await conn.db
      .select({ status: t.requirement.status })
      .from(t.requirement)
      .where(eq(t.requirement.id, TAX))
    expect(tax?.status).toBe('received')
    await conn.db
      .update(t.investorFile)
      .set({ status: was?.status ?? 'draft' })
      .where(eq(t.investorFile.id, SAS_FILE))
  })
})
