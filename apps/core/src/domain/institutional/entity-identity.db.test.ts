import { and, eq, inArray, isNull } from 'drizzle-orm'
import { afterAll, beforeAll, describe, expect, it } from 'vitest'
import { loadRights } from '../access/authorize'
import type { Audience } from '../auth/signIn'
import { connect } from '../db/client'
import * as t from '../db/schema'
import { createEmptyDatabase, runMigrations } from '../db/testing'
import { DOCUMENT_READ } from '../demo/caps'
import { memoryStorage } from '../documents/storage'
import { saveBlock } from '../files/blocks'
import { decideRequirement, submitFile } from '../files/service'
import type { Outcome } from '../outcome'
import { seed } from '../seed'
import { shareClassId } from '../seed/funds'
import { seedId } from '../seed/ids'
import { ReadingUnavailable } from '../subscriptions/paper-reading'
import { act, createInstitutional } from '../subscriptions/service'
import { completeOwnership, startLinkTo } from '../test-kit'
import { writer } from '../write'
import {
  ACCOUNTS_READ,
  type AccountsEngine,
  type AccountsRead,
  proposalOf,
  readEntityAccounts,
} from './entity-accounts'
import { getEntityFile, sendSection } from './entity-file'
import {
  getEntityIdentity,
  REGISTRY_REPORTED,
  REGISTRY_TASK,
  reportRegistryError,
  saveEntityIdentity,
} from './entity-identity'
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
const DONE = {
  purpose: 'Détenir et gérer les participations du groupe familial Montclar.',
  businessCountries: 'France',
  regulated: 'no',
  listed: 'no',
  balanceSheet: 'above',
  turnover: 'below',
  equity: 'below',
}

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
  // INV-64's cards of the officers complete (their pieces written), so that the sends here meet
  // only the gates they test (`peoplePending`, `entity-people.db.test.ts`).
  await conn.db
    .update(t.filePerson)
    .set({
      idDocument: {
        type: 'passport',
        number: 'DEMO00100',
        expiresOn: '2031-01-01',
        documentId: '00000000-0000-4000-8000-00000000d0c1',
      },
    })
    .where(
      inArray(t.filePerson.personId, [
        seedId('person', 'montclar-hugues'),
        seedId('person', 'montclar-aurelie'),
      ]),
    )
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

describe('INV-62 « Identité de l’entité »', () => {
  it('serves the register’s facts read only, nothing answered, nothing to propose yet', async () => {
    const read = await identity()
    expect(read.fileId).toBe(SAS_FILE)
    expect(read.registry).toMatchObject({
      legalName: 'Corbélie Participations SAS',
      legalForm: 'Société par actions simplifiée',
      registrationNumber: '900000017',
      registeredOn: '2014-05-14',
      activityCode: '64.20Z',
      shareCapital: 200_000_000,
      reported: {},
    })
    expect(read.registry.officers.map((o) => [o.name, o.role])).toEqual([
      ['Hugues Montclar', 'president'],
      ['Aurélie Montclar', 'chief_executive'],
    ])
    expect(read.registry.consultedOn instanceof Date).toBe(true)
    expect(read.registry.address?.city).toBe('Lyon')
    expect(read.answers).toEqual({})
    expect(read.answeredBy).toBe(null)
    expect(read.savedAt).toBe(null)
    expect(read.missing.slice(0, 3)).toEqual(['purpose', 'businessCountries', 'regulated'])
    expect(read.proposal).toBe(null)
    expect(read.can).toEqual({ fill: true, report: true })
    expect(read.section.key).toBe('identity')
  })

  it('saves the answers as typed, never the register’s facts, and says who typed them', async () => {
    const saved = value(
      await saveEntityIdentity(conn.db, await hugues(), subId, {
        purpose: DONE.purpose,
        regulated: 'no',
      }),
    )
    expect(saved.answers).toEqual({ purpose: DONE.purpose, regulated: 'no' })
    expect(saved.answeredBy).toEqual({ name: 'Hugues Montclar', you: true })
    expect(saved.savedAt instanceof Date).toBe(true)
    expect(saved.registry.legalName).toBe('Corbélie Participations SAS')
    expect(saved.missing[0]).toBe('businessCountries')
    // Through the block's own route too: the register's lines are not the team's.
    expect(
      await saveBlock(conn.db, await hugues(), SAS_FILE, {
        kind: 'identity',
        data: { legalName: 'Autre nom', answers: {} },
      }),
    ).toMatchObject({ ok: false, status: 400, fields: { legalName: 'read_only' } })
    expect(
      await saveEntityIdentity(conn.db, await hugues(), subId, { ...DONE, lei: 'ABC' }),
    ).toMatchObject({ ok: false, status: 400, fields: { lei: 'invalid' } })
    // A request's pieces are the holder's own, not deleted, and not kept from them.
    for (const piece of [
      await documentOf(seedId('holder', 'montclar-sc')),
      await documentOf(SAS, { deletedAt: new Date() }),
      await documentOf(SAS, { visibility: 'staff_only' }),
    ]) {
      expect(
        await saveEntityIdentity(conn.db, await hugues(), subId, {
          ...DONE,
          categoryRequest: { text: 'Expérience du capital-investissement.', documentIds: [piece] },
        }),
      ).toMatchObject({
        ok: false,
        status: 400,
        fields: { 'categoryRequest.documentIds': 'unknown_document' },
      })
    }
    // Another reader sees who typed them, by name.
    expect(
      value(await getEntityIdentity(conn.db, (await viewer()).rights, subId)).answeredBy,
    ).toEqual({
      name: 'Hugues Montclar',
      you: false,
    })
    // The kind INV-60 declared stays on the block, and the register's facts.
    const kinds = await conn.db
      .select({ data: t.fileBlock.data, superseded: t.fileBlock.supersededAt })
      .from(t.fileBlock)
      .where(and(eq(t.fileBlock.investorFileId, SAS_FILE), eq(t.fileBlock.kind, 'identity')))
    const live = kinds.find((k) => k.superseded === null)?.data as Record<string, unknown>
    expect(live.entityKind).toBe('holding')
    expect(live.legalName).toBe('Corbélie Participations SAS')
  })

  it('lets a viewer and the outside adviser read it, and neither write', async () => {
    expect((await identity()).can.fill).toBe(true)
    const read = value(await getEntityIdentity(conn.db, (await viewer()).rights, subId))
    expect(read.can).toEqual({ fill: false, report: false })
    expect(await saveEntityIdentity(conn.db, await viewer(), subId, DONE)).toMatchObject({
      ok: false,
      status: 403,
    })
    expect(
      await reportRegistryError(conn.db, await viewer(), subId, { lines: ['officers'], text: 'x' }),
    ).toMatchObject({ ok: false, status: 403 })
    expect(value(await getEntityIdentity(conn.db, (await adviser()).rights, subId)).can.fill).toBe(
      false,
    )
    expect(await saveEntityIdentity(conn.db, await adviser(), subId, DONE)).toMatchObject({
      ok: false,
    })
    // Staff read the back office's views, never this one.
    expect(
      await getEntityIdentity(conn.db, await rightsOf('staff-compliance', 'backoffice'), subId),
    ).toMatchObject({ ok: false, status: 404 })
  })

  it('reports an error of the register: the line is marked, compliance gets a task', async () => {
    expect(
      await reportRegistryError(conn.db, await hugues(), subId, { lines: [], text: '' }),
    ).toMatchObject({ ok: false, status: 400, fields: { lines: 'required', text: 'required' } })
    expect(
      await reportRegistryError(conn.db, await hugues(), subId, {
        lines: ['nickname'],
        text: 'x',
      }),
    ).toMatchObject({ ok: false, status: 400, fields: { lines: 'unknown_choice' } })
    const elsewhere = await documentOf(seedId('holder', 'montclar-sc'))
    for (const [documentId, error] of [
      [elsewhere, 'unknown_document'],
      ['not-a-uuid', 'invalid'],
    ]) {
      expect(
        await reportRegistryError(conn.db, await hugues(), subId, {
          lines: ['officers'],
          text: 'x',
          documentId,
        }),
      ).toMatchObject({ ok: false, status: 400, fields: { documentId: error } })
    }
    const text =
      'Aurélie Montclar est directrice générale depuis le 02/09/2026 ; le registre n’est pas encore à jour.'
    const read = value(
      await reportRegistryError(conn.db, await hugues(), subId, { lines: ['officers'], text }),
    )
    expect(Object.keys(read.registry.reported)).toEqual(['officers'])
    const [line] = await conn.db
      .select({ reason: t.timelineEvent.reason, after: t.timelineEvent.after })
      .from(t.timelineEvent)
      .where(eq(t.timelineEvent.action, REGISTRY_REPORTED))
    expect(line?.reason).toBe(text)
    expect(line?.after).toEqual({ lines: ['officers'], documentId: null })
    const tasks = await conn.db
      .select({ role: t.task.role, status: t.task.status })
      .from(t.task)
      .where(and(eq(t.task.kind, REGISTRY_TASK), eq(t.task.investorFileId, SAS_FILE)))
    expect(tasks).toEqual([{ role: 'compliance', status: 'open' }])
    // The register's nine lines (#1078): its form, SIREN and day of registration too.
    const more = value(
      await reportRegistryError(conn.db, await hugues(), subId, {
        lines: ['legal_form', 'siren', 'registered_on'],
        text: 'Le SIREN a changé.',
      }),
    )
    expect(Object.keys(more.registry.reported).sort()).toEqual(
      ['legal_form', 'officers', 'registered_on', 'siren'].sort(),
    )
  })

  it('holds the section while an answer is owed, sends it once answered, and again after a change', async () => {
    // Every piece of the section given, as uploads file them.
    const items = (await identity()).section.items
    for (const i of items.filter((x) => x.status === 'requested' || x.status === 'refused')) {
      await conn.db
        .update(t.requirement)
        .set({ status: 'received' })
        .where(eq(t.requirement.id, i.id))
    }
    const owed = await identity()
    expect(owed.section.sendRefusal).toBe('answers_missing')
    // Nor does the file's own submit pass while an answer is owed.
    expect(await submitFile(conn.db, await hugues(), SAS_FILE)).toMatchObject({
      ok: false,
      status: 409,
      gate: 'answers_missing',
    })
    expect(owed.section.canSend).toBe(false)
    expect(await sendSection(conn.db, await hugues(), subId, 'identity')).toEqual({
      ok: false,
      status: 409,
      error: 'gate',
      gate: 'answers_missing',
    })
    const done = value(await saveEntityIdentity(conn.db, await hugues(), subId, DONE))
    expect(done.missing).toEqual([])
    expect(done.proposal).toEqual({
      category: 'retail',
      basis: 'none',
      reached: ['balanceSheet'],
    })
    expect(done.section.canSend).toBe(true)
    value(await sendSection(conn.db, await hugues(), subId, 'identity'))
    const sent = await identity()
    expect(sent.section.state).toBe('in_review')
    expect(sent.section.sendRefusal).toBe('already_in_review')
    // « Vous pouvez encore modifier une réponse : la revue de la section reprend alors. »
    value(
      await saveEntityIdentity(conn.db, await hugues(), subId, {
        ...DONE,
        businessCountries: 'France, Belgique',
      }),
    )
    const changed = await identity()
    expect(changed.section.sendRefusal).toBe(null)
    expect(changed.section.canSend).toBe(true)
    value(await sendSection(conn.db, await hugues(), subId, 'identity'))
    expect((await identity()).section.sendRefusal).toBe('already_in_review')
    // An answer cleared after the send holds the section again.
    value(await saveEntityIdentity(conn.db, await hugues(), subId, { ...DONE, purpose: '' }))
    expect((await identity()).section.sendRefusal).toBe('answers_missing')
    value(await saveEntityIdentity(conn.db, await hugues(), subId, DONE))
    value(await sendSection(conn.db, await hugues(), subId, 'identity'))
    // A block written after the send without its own line (as the seed writes) reads its time.
    const before = await conn.db
      .select({ version: t.fileBlock.version, data: t.fileBlock.data })
      .from(t.fileBlock)
      .where(
        and(
          eq(t.fileBlock.investorFileId, SAS_FILE),
          eq(t.fileBlock.kind, 'identity'),
          isNull(t.fileBlock.supersededAt),
        ),
      )
    await conn.db
      .update(t.fileBlock)
      .set({ supersededAt: new Date() })
      .where(and(eq(t.fileBlock.investorFileId, SAS_FILE), eq(t.fileBlock.kind, 'identity')))
    await conn.db.insert(t.fileBlock).values({
      investorFileId: SAS_FILE,
      kind: 'identity',
      version: (before[0]?.version ?? 0) + 1,
      data: { ...(before[0]?.data as object), answers: { ...DONE, businessCountries: 'France' } },
      source: 'holder',
    })
    expect((await identity()).section.sendRefusal).toBe(null)
    value(await sendSection(conn.db, await hugues(), subId, 'identity'))
  })

  it('submits nothing while the answers changed since the section went (#721 28.11)', async () => {
    const compliance = await as('staff-compliance', 'backoffice')
    const status = async () =>
      (
        await conn.db
          .select({ status: t.investorFile.status })
          .from(t.investorFile)
          .where(eq(t.investorFile.id, SAS_FILE))
      )[0]?.status
    // The entity's graph known to the end (INV-63), so that only the answers hold the file.
    await completeOwnership(conn.db, seedId('organisation', 'montclar-sas'))
    // Every other item sent, one left received: compliance's acceptance would settle the file.
    const file = value(await getEntityFile(conn.db, await rightsOf(HUGUES, 'investor'), subId))
    const all = file.sections.flatMap((s) => s.items)
    const last = all.find((i) => i.section !== 'identity') as (typeof all)[number]
    // And one more, in another section, received too: its send must not carry the answers.
    const other = all.find(
      (i) => i.section !== 'identity' && i.section !== last.section,
    ) as (typeof all)[number]
    for (const i of all) {
      await conn.db
        .update(t.requirement)
        .set({ status: i.id === last.id || i.id === other.id ? 'received' : 'in_review' })
        .where(eq(t.requirement.id, i.id))
    }
    // The answers changed since the identity section went: the acceptance submits nothing.
    value(await saveEntityIdentity(conn.db, await hugues(), subId, { ...DONE, lei: undefined }))
    value(
      await saveEntityIdentity(conn.db, await hugues(), subId, {
        ...DONE,
        businessCountries: 'France, Suisse',
      }),
    )
    // Another section's send carries none of them: the identity section stays to send.
    value(await sendSection(conn.db, await hugues(), subId, other.section))
    expect((await identity()).section.sendRefusal).toBe(null)
    expect(await status()).toBe('draft')
    value(await decideRequirement(conn.db, compliance, last.id, 'accept'))
    expect(await status()).toBe('draft')
    // Their send then settles it.
    value(await sendSection(conn.db, await hugues(), subId, 'identity'))
    expect(await status()).toBe('submitted')
    // Submitted, the answers are closed to the team, and the page says so before the click.
    expect((await identity()).can.fill).toBe(false)
    expect(await saveEntityIdentity(conn.db, await hugues(), subId, DONE)).toMatchObject({
      ok: false,
      status: 409,
    })
    // An answer cleared after the submission (a later write of the block) neither holds nor
    // reopens the section: a submitted file owes the team nothing (`OPEN_TO_HOLDER`).
    const versions = await conn.db
      .select({ version: t.fileBlock.version })
      .from(t.fileBlock)
      .where(and(eq(t.fileBlock.investorFileId, SAS_FILE), eq(t.fileBlock.kind, 'identity')))
    await conn.db
      .update(t.fileBlock)
      .set({ supersededAt: new Date() })
      .where(and(eq(t.fileBlock.investorFileId, SAS_FILE), eq(t.fileBlock.kind, 'identity')))
    await conn.db.insert(t.fileBlock).values({
      investorFileId: SAS_FILE,
      kind: 'identity',
      version: Math.max(...versions.map((v) => v.version)) + 1,
      data: { answers: { ...DONE, purpose: '' } },
      source: 'holder',
    })
    // Nor can the register be reported on, once the file went.
    expect(
      await reportRegistryError(conn.db, await hugues(), subId, { lines: ['officers'], text: 'x' }),
    ).toMatchObject({ ok: false, status: 409 })
    const read = value(await getEntityFile(conn.db, await rightsOf(HUGUES, 'investor'), subId))
    expect(read.sections.find((x) => x.key === 'identity')?.sendRefusal).toBe('already_in_review')
    expect(await sendSection(conn.db, await hugues(), subId, 'identity')).toMatchObject({
      ok: false,
      gate: 'already_in_review',
    })
  })
})

describe('The annual accounts read on their line (D1 (suite) v29 point 1, frame 1f)', () => {
  const READ: AccountsRead = {
    year: 2025,
    currency: 'EUR',
    balanceSheet: 25_400_000,
    turnover: 12_000_000,
    equity: 2_000_000,
  }
  const engineOf = (read: AccountsRead): AccountsEngine => ({ accounts: async () => read })

  it('proposes the three thresholds from the figures read, in euros, at or above each', () => {
    const today = new Date('2026-12-13T10:00:00Z')
    expect(proposalOf(READ, today)).toEqual({
      year: 2025,
      balanceSheet: 'above',
      turnover: 'below',
      equity: 'above',
    })
    // INV-65's questions 2 and 3: the financial income against the operating income, the
    // investments held against the balance sheet total; more than half, « Oui ».
    expect(
      proposalOf(
        {
          ...READ,
          operatingIncome: 400_000,
          financialIncome: 1_600_000,
          financialAssets: 9_000_000,
        },
        today,
      ),
    ).toMatchObject({ investmentIncome: 'yes', investmentAssets: 'no' })
    expect(
      proposalOf(
        {
          ...READ,
          operatingIncome: 3_000_000,
          financialIncome: 1_000_000,
          financialAssets: 20_000_000,
        },
        today,
      ),
    ).toMatchObject({ investmentIncome: 'no', investmentAssets: 'yes' })
    expect(proposalOf(READ, today)).not.toHaveProperty('investmentIncome')
    // In another currency, without a year, a year to come, or with no figure: nothing.
    expect(proposalOf({ ...READ, currency: 'USD' }, today)).toBe(null)
    expect(proposalOf({ ...READ, year: null }, today)).toBe(null)
    expect(proposalOf({ ...READ, year: 2027 }, today)).toBe(null)
    expect(proposalOf({ ...READ, year: 1999 }, today)).toBe(null)
    // The year just closed, or this one: proposed.
    expect(proposalOf({ ...READ, year: 2026 }, today)?.year).toBe(2026)
    expect(proposalOf({ ...READ, balanceSheet: null, turnover: null, equity: null }, today)).toBe(
      null,
    )
    // A figure not read is not proposed.
    expect(proposalOf({ ...READ, turnover: null }, today)).toEqual({
      year: 2025,
      balanceSheet: 'above',
      equity: 'above',
    })
  })

  it('reads the piece filed on its item and writes the proposal, the answers kept', async () => {
    // The file open to the team again, its accounts filed on their item.
    await conn.db
      .update(t.investorFile)
      .set({ status: 'draft' })
      .where(eq(t.investorFile.id, SAS_FILE))
    const storage = memoryStorage()
    const key = `holders/${SAS}/comptes-annuels-2025.pdf`
    await storage.write?.(key, Buffer.from('%PDF-1.7\n% demonstration\n'))
    const documentId = await documentOf(SAS, { category: 'annual_accounts', storageKey: key })
    const file = value(await getEntityFile(conn.db, await rightsOf(HUGUES, 'investor'), subId))
    const accounts = file.sections.flatMap((x) => x.items).find((i) => i.kind === 'annual_accounts')
    const other = file.sections.flatMap((x) => x.items).find((i) => i.kind !== 'annual_accounts')
    await conn.db
      .update(t.requirement)
      .set({ status: 'received', documentId })
      .where(eq(t.requirement.id, accounts?.id as string))
    // The block as the register wrote it: the proposal is the holder's, the register keeps its day.
    await conn.db
      .update(t.fileBlock)
      .set({
        source: 'registry',
        status: 'up_to_date',
        createdAt: new Date('2026-11-23T10:00:00Z'),
      })
      .where(
        and(
          eq(t.fileBlock.investorFileId, SAS_FILE),
          eq(t.fileBlock.kind, 'identity'),
          isNull(t.fileBlock.supersededAt),
        ),
      )
    const before = await identity()
    const requirementId = accounts?.id as string
    // Who may only read, an unknown item, an item of another kind: refused.
    expect(
      await readEntityAccounts(conn.db, await viewer(), storage, engineOf(READ), subId, {
        requirementId,
      }),
    ).toMatchObject({ ok: false, status: 403 })
    // Another entity's accounts, received: not this file's item.
    const [theirs] = await conn.db
      .insert(t.requirement)
      .values({
        investorFileId: seedId('investor_file', 'montclar-sc'),
        kind: 'annual_accounts',
        status: 'received',
        documentId,
      })
      .returning({ id: t.requirement.id })
    for (const id of [crypto.randomUUID(), other?.id, theirs?.id, 'not-a-uuid']) {
      expect(
        await readEntityAccounts(conn.db, await hugues(), storage, engineOf(READ), subId, {
          requirementId: id,
        }),
      ).toMatchObject({ ok: false, status: 404 })
    }
    // No engine: the route says 503.
    await expect(
      readEntityAccounts(conn.db, await hugues(), storage, null, subId, { requirementId }),
    ).rejects.toBeInstanceOf(ReadingUnavailable)
    // In dollars: read, counted, nothing proposed.
    const dollars = value(
      await readEntityAccounts(
        conn.db,
        await hugues(),
        storage,
        engineOf({ ...READ, currency: 'USD' }),
        subId,
        { requirementId },
      ),
    )
    expect(dollars.accounts).toEqual(before.accounts)
    const read = value(
      await readEntityAccounts(conn.db, await hugues(), storage, engineOf(READ), subId, {
        requirementId,
      }),
    )
    expect(read.accounts).toEqual({
      year: 2025,
      balanceSheet: 'above',
      turnover: 'below',
      equity: 'above',
    })
    // The answers stay, with their author; the register keeps its day; the block waits for review.
    expect(read.answers).toEqual(before.answers)
    expect(read.answeredBy).toEqual(before.answeredBy)
    const [now] = await conn.db
      .select({ status: t.fileBlock.status })
      .from(t.fileBlock)
      .where(
        and(
          eq(t.fileBlock.investorFileId, SAS_FILE),
          eq(t.fileBlock.kind, 'identity'),
          isNull(t.fileBlock.supersededAt),
        ),
      )
    expect(now?.status).toBe('pending_validation')
    expect(read.registry.consultedOn?.toISOString()).toBe(
      before.registry.consultedOn?.toISOString(),
    )
    const lines = await conn.db
      .select({ action: t.timelineEvent.action, after: t.timelineEvent.after })
      .from(t.timelineEvent)
      .where(eq(t.timelineEvent.subjectId, SAS_FILE))
    const proposed = lines.filter((l) => l.action === ACCOUNTS_READ)
    expect(proposed.length).toBe(1)
    // Its year and the piece, never the figures.
    expect(proposed[0]?.after).toMatchObject({ kind: 'identity', year: 2025, documentId })
    expect(JSON.stringify(proposed[0]?.after).includes('25400000')).toBe(false)
    // Each reading spent a share of the day's.
    const spent = lines.filter(
      (l) =>
        l.action === DOCUMENT_READ &&
        (l.after as { pieceDocumentId?: string } | null)?.pieceDocumentId === documentId,
    )
    expect(spent.length).toBe(2)
    // Replaced, or the file sent, while the engine read: nothing proposed from what it read.
    const proposedNow = async () =>
      (
        await conn.db
          .select({ id: t.timelineEvent.id })
          .from(t.timelineEvent)
          .where(
            and(eq(t.timelineEvent.subjectId, SAS_FILE), eq(t.timelineEvent.action, ACCOUNTS_READ)),
          )
      ).length
    const replacedMeanwhile: AccountsEngine = {
      accounts: async () => {
        await conn.db
          .update(t.requirement)
          .set({ documentId: null, status: 'requested' })
          .where(eq(t.requirement.id, requirementId))
        return READ
      },
    }
    value(
      await readEntityAccounts(conn.db, await hugues(), storage, replacedMeanwhile, subId, {
        requirementId,
      }),
    )
    expect(await proposedNow()).toBe(1)
    await conn.db
      .update(t.requirement)
      .set({ status: 'received', documentId })
      .where(eq(t.requirement.id, requirementId))
    const sentMeanwhile: AccountsEngine = {
      accounts: async () => {
        await conn.db
          .update(t.investorFile)
          .set({ status: 'submitted' })
          .where(eq(t.investorFile.id, SAS_FILE))
        return READ
      },
    }
    value(
      await readEntityAccounts(conn.db, await hugues(), storage, sentMeanwhile, subId, {
        requirementId,
      }),
    )
    expect(await proposedNow()).toBe(1)
    await conn.db
      .update(t.investorFile)
      .set({ status: 'draft' })
      .where(eq(t.investorFile.id, SAS_FILE))
    // Accepted, the piece is read no more.
    await conn.db
      .update(t.requirement)
      .set({ status: 'accepted' })
      .where(eq(t.requirement.id, requirementId))
    expect(
      await readEntityAccounts(conn.db, await hugues(), storage, engineOf(READ), subId, {
        requirementId,
      }),
    ).toMatchObject({ ok: false, status: 409 })
  })
})
