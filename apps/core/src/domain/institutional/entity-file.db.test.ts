import { and, eq, inArray, isNull } from 'drizzle-orm'
import { afterAll, beforeAll, describe, expect, it } from 'vitest'
import { loadRights } from '../access/authorize'
import type { Audience } from '../auth/signIn'
import { connect } from '../db/client'
import * as t from '../db/schema'
import { createEmptyDatabase, runMigrations } from '../db/testing'
import { prepareUpload, registerUpload } from '../documents/service'
import { memoryStorage } from '../documents/storage'
import { saveBlock } from '../files/blocks'
import { parisDay } from '../files/fields'
import { assignRequirement } from '../files/requirements'
import { decideRequirement, requestFileInfo, startReview, submitFile } from '../files/service'
import { CHANGE_RULE, SELF_CERTIFICATION } from '../files/update'
import type { Outcome } from '../outcome'
import { getFile, timeline } from '../reads'
import { seed } from '../seed'
import { shareClassId } from '../seed/funds'
import { seedId } from '../seed/ids'
import { act, createInstitutional } from '../subscriptions/service'
import { answerFunds, completeOwnership, startLinkTo } from '../test-kit'
import { writer } from '../write'
import {
  assignItem,
  getEntityFile,
  itemMessages,
  postItemMessage,
  requestWaiver,
  SECTIONS,
  sendRefusalOf,
  sendSection,
} from './entity-file'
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
/** INV-62's answers, every one given (D1 v248 « section envoyée pour revue »). */
const ANSWERS = {
  purpose: 'Détenir et gérer les participations du groupe familial Montclar.',
  businessCountries: 'France',
  regulated: 'no',
  listed: 'no',
  balanceSheet: 'above',
  turnover: 'below',
  equity: 'below',
}
const SAS = seedId('holder', 'montclar-sas')
const SAS_FILE = seedId('investor_file', 'montclar-sas')
const SCALE_UP_IV = seedId('fund', 'onevest-scale-up-fund-iv')
/** An outside adviser: an account whose only right is the subscription (D1 v252, #598). */
const ADVISER = '00000000-0000-4000-8000-0000000000ad'
const HUGUES = 'montclar-hugues'
/** A viewer of the entity: reads it, fills nothing (#721 point 28.1). */
const VIEWER = '00000000-0000-4000-8000-0000000000ae'
const viewerRights = () =>
  loadRights(conn.db, { sessionId: 'test', userId: VIEWER, audience: 'investor' })

let subId = ''
const file = async (key: string) =>
  value(await getEntityFile(conn.db, await rightsOf(key, 'investor'), subId))
/**
 * A beneficial owner the team added with no link in the graph ((suite) v34 2), or taken off: the
 * ownership section and the file owe the link while she is on it.
 */
const OWED = '00000000-0000-4000-8000-00000000c0de'
const owedLink = async (on: boolean) => {
  if (on) {
    await conn.db
      .insert(t.person)
      .values({
        id: OWED,
        firstNames: 'Sacha',
        lastName: 'Delorme',
        birthDate: '1984-02-11',
        birthPlace: 'Lyon',
        nationalities: ['FR'],
      })
      .onConflictDoNothing()
    await conn.db.delete(t.filePerson).where(eq(t.filePerson.personId, OWED))
    await conn.db.insert(t.filePerson).values({
      investorFileId: SAS_FILE,
      personId: OWED,
      roles: ['owner'],
      addedAt: new Date('2026-12-14T09:00:00Z'),
      // Whole but for its link: the card owes nothing to « Personnes » (`peoplePending`).
      publicFunction: { isPep: false, closeToPep: false },
      address: { line1: '3 rue Vauban', postalCode: '69006', city: 'Lyon', country: 'FR' },
      idDocument: {
        type: 'passport',
        number: 'DEMO00199',
        expiresOn: '2031-01-01',
        documentId: '00000000-0000-4000-8000-00000000d0c1',
      },
    })
  } else
    await conn.db
      .update(t.filePerson)
      .set({ removedAt: new Date('2026-12-14T09:30:00Z') })
      .where(eq(t.filePerson.personId, OWED))
}
const item = async (kind: string) =>
  (await file(HUGUES)).sections.flatMap((s) => s.items).find((i) => i.kind === kind)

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
  await conn.db.insert(t.appUser).values({
    id: ADVISER,
    email: 'demo.mailbox+conseil-externe@example.test',
    displayName: 'Lionel Faverolle',
    audience: 'investor',
    locale: 'fr',
  })
  await conn.db.insert(t.accessGrant).values({
    userId: ADVISER,
    scope: 'subscription',
    subscriptionId: sub.id,
    role: 'preparer',
    startsAt: new Date('2026-01-01'),
    endsAt: new Date('2027-03-31T22:00:00Z'),
  })
  await conn.db.insert(t.appUser).values({
    id: VIEWER,
    email: 'demo.mailbox+lecteur-sas@example.test',
    displayName: 'Inès Varnier',
    audience: 'investor',
    locale: 'fr',
  })
  await conn.db.insert(t.accessGrant).values({
    userId: VIEWER,
    scope: 'holder',
    holderId: SAS,
    role: 'viewer',
    startsAt: new Date('2026-01-01'),
  })
}, 180_000)

afterAll(async () => {
  await conn?.pool.end()
  await database?.drop()
})

describe('INV-61 « Dossier de l’entité » (#721 point 28)', () => {
  it('is read by no one before the entity is chosen; the choice asks the file’s items', async () => {
    expect((await getEntityFile(conn.db, await rightsOf(HUGUES, 'investor'), subId)).ok).toBe(false)
    // INV-60's « Continuer »: the entity and its kind, then the items of that kind (B2: never
    // the kind the block held before the choice).
    value(
      await chooseVehicle(conn.db, await as(HUGUES, 'investor'), subId, {
        holderId: SAS,
        entityKind: 'holding',
      }),
    )
    const read = await file(HUGUES)
    expect(read.kind).toBe('holding')
    expect(read.sections.map((s) => s.key)).toEqual([...SECTIONS])
    expect(read.fileId).toBe(SAS_FILE)
    expect(read.status).toBe('draft')
    expect(read.canFill).toBe(true)
    // PRD 10.2's first line: ten items for every entity, each in its section.
    expect(read.totals.total).toBeGreaterThanOrEqual(10)
    const kinds = (key: string) =>
      read.sections.find((s) => s.key === key)?.items.map((i) => i.kind) ?? []
    expect(kinds('ownership').includes('ownership_chart')).toBe(true)
    // A holding's own item, asked from the kind chosen, never from the block's before the choice
    // (none declared: read as operating).
    expect(kinds('ownership').includes('share_register')).toBe(true)
    expect(kinds('people').includes('signatory_powers')).toBe(true)
    expect(kinds('identity').includes('registration_extract')).toBe(true)
    expect(kinds('tax')).toEqual(['tax_self_certification'])
    expect(kinds('funds_and_account').includes('bank_statement_header')).toBe(true)
    // Nothing given yet: every section open, nothing to send. The tax section's one item is the
    // form INV-65's answers make, so it says the answers first (D1 v269 `Fiscalite`).
    for (const s of read.sections) {
      expect(s.state).toBe('open')
      expect(s.sendRefusal).toBe(s.key === 'tax' ? 'answers_missing' : 'items_missing')
    }
    const chart = read.sections[0]?.items.find((i) => i.kind === 'ownership_chart')
    expect(chart?.status).toBe('requested')
    expect(chart?.can).toEqual({
      provide: true,
      replace: false,
      assign: true,
      waive: true,
      write: false,
    })
    // Due after the queue's default (7 days), from its creation day in Paris.
    const [row] = await conn.db
      .select({ createdAt: t.requirement.createdAt })
      .from(t.requirement)
      .where(eq(t.requirement.id, chart?.id as string))
    const due = new Date(`${parisDay(row?.createdAt as Date)}T00:00:00Z`)
    due.setUTCDate(due.getUTCDate() + 7)
    expect(chart?.dueOn).toBe(due.toISOString().slice(0, 10))
    expect(read.totals.toProvideMine).toBe(read.totals.toProvide)
  })

  it('names the team: the administrator by his office, the outside adviser until his end', async () => {
    const read = await file(HUGUES)
    const hugues = read.team.find((m) => m.userId === user(HUGUES))
    expect(hugues).toMatchObject({ role: 'team_admin', officer: 'president', you: true })
    // He also prepares for the group, so he fills it, without signing; the adviser holds only
    // his order's grant.
    expect(hugues?.fills).toBe(true)
    expect(hugues?.signs).toBe(false)
    const adviser = read.team.find((m) => m.userId === ADVISER)
    expect(adviser?.role).toBe('outside_adviser')
    expect(adviser?.fills).toBe(false)
    expect(adviser?.signs).toBe(false)
    expect(adviser?.until?.toISOString()).toBe('2027-03-31T22:00:00.000Z')
    // A reader of another entity only is on no file of this one; a viewer is on none either.
    expect(read.team.some((m) => m.userId === user('montclar-nadege'))).toBe(false)
    expect(read.team.some((m) => m.userId === VIEWER)).toBe(false)
  })

  it('serves the outside adviser the items of his order’s entity, and nobody outside the entity', async () => {
    const read = await file('montclar-hugues')
    const asAdviser = value(
      await getEntityFile(
        conn.db,
        await loadRights(conn.db, {
          sessionId: 'test',
          userId: ADVISER,
          audience: 'investor',
        }),
        subId,
      ),
    )
    // #721 point 28.8: he provides, assigns and asks a waiver on every item still owed; he writes
    // in no thread and sends no section, which stay the file's (`file.fill`).
    expect(asAdviser.canFill).toBe(false)
    const items = asAdviser.sections.flatMap((s) => s.items)
    expect(items.every((i) => i.status !== 'requested' || (i.can.provide && i.can.waive))).toBe(
      true,
    )
    expect(items.every((i) => i.can.assign)).toBe(true)
    expect(items.some((i) => i.can.write)).toBe(false)
    expect(asAdviser.sections.every((s) => s.sendRefusal === 'not_allowed')).toBe(true)
    expect(asAdviser.totals.toProvideMine).toBe(asAdviser.totals.toProvide)
    expect(asAdviser.totals.total).toBe(read.totals.total)
    // A viewer reads the file, every right false.
    const asViewer = value(await getEntityFile(conn.db, await viewerRights(), subId))
    expect(asViewer.canFill).toBe(false)
    expect(
      asViewer.sections.flatMap((s) => s.items).every((i) => Object.values(i.can).every((c) => !c)),
    ).toBe(true)
    // Nadège Fournel reads the SC, not the SAS: 404, as for a stranger and the back office.
    for (const [key, audience] of [
      ['montclar-nadege', 'investor'],
      ['lp2-admin', 'investor'],
      ['staff-compliance', 'backoffice'],
    ] as const) {
      const refused = await getEntityFile(conn.db, await rightsOf(key, audience), subId)
      expect(refused).toEqual({ ok: false, status: 404 })
    }
  })

  it('sends a section once every item is given; the first starts the KYB, the file stays open', async () => {
    const tax = await item('tax_self_certification')
    const hugues = await as(HUGUES, 'investor')
    // INV-65's form not signed: its answers, not a piece, are what is owed.
    expect(await sendSection(conn.db, hugues, subId, 'tax')).toEqual({
      ok: false,
      status: 409,
      error: 'gate',
      gate: 'answers_missing',
    })
    // The form given on paper, as an upload files it (`registerUpload`): nothing typed since.
    await conn.db
      .update(t.requirement)
      .set({ status: 'received' })
      .where(eq(t.requirement.id, tax?.id as string))
    const given = (await file(HUGUES)).sections.find((s) => s.key === 'tax')
    expect(given?.canSend).toBe(true)
    // « Remplacer » until 1vest reviews it ((suite) v29 point 1); nothing to provide any more.
    expect(given?.items[0]?.can.replace).toBe(true)
    expect(given?.items[0]?.can.provide).toBe(false)
    // Still a draft: no « Dossier envoyé à 1vest le … ».
    expect((await file(HUGUES)).submittedAt).toBeNull()
    // A declared change's self-certification is certified in the file, never replaced by a file
    // (`documents` refuses it): no « Remplacer » (#897).
    const [rule] = await conn.db
      .select({ kind: t.requirement.kind, ruleCode: t.requirement.ruleCode })
      .from(t.requirement)
      .where(eq(t.requirement.id, tax?.id as string))
    expect(rule?.kind).toBe(SELF_CERTIFICATION)
    await conn.db
      .update(t.requirement)
      .set({ ruleCode: CHANGE_RULE })
      .where(eq(t.requirement.id, tax?.id as string))
    const certified = (await file(HUGUES)).sections.find((s) => s.key === 'tax')?.items[0]
    expect(certified?.can.replace).toBe(false)
    await conn.db
      .update(t.requirement)
      .set({ ruleCode: rule?.ruleCode ?? null })
      .where(eq(t.requirement.id, tax?.id as string))
    const after = value(await sendSection(conn.db, await as(HUGUES, 'investor'), subId, 'tax'))
    const section = after.sections.find((s) => s.key === 'tax')
    expect(section?.state).toBe('in_review')
    expect(section?.items[0]?.status).toBe('in_review')
    // Sent for review, it is replaced until 1vest accepts it ((suite) v29 point 1).
    expect(section?.items[0]?.can.replace).toBe(true)
    // #721 point 28.11: the file stays a draft, its other blocks open; compliance gets a task.
    expect(after.status).toBe('draft')
    const [sub] = await conn.db.select().from(t.subscription).where(eq(t.subscription.id, subId))
    expect(sub?.status).toBe('kyb_in_progress')
    const tasks = await conn.db
      .select({ kind: t.task.kind })
      .from(t.task)
      .where(and(eq(t.task.investorFileId, SAS_FILE), eq(t.task.kind, 'requirement_received')))
    expect(tasks.length > 0).toBe(true)
    const lines = await conn.db
      .select({ action: t.timelineEvent.action, after: t.timelineEvent.after })
      .from(t.timelineEvent)
      .where(
        and(
          eq(t.timelineEvent.subjectId, subId),
          eq(t.timelineEvent.action, 'entity_file.section_sent'),
        ),
      )
    expect(lines).toEqual([
      { action: 'entity_file.section_sent', after: { section: 'tax', items: 1, first: true } },
    ])
    // Sent again with nothing new: refused, as the read says before the click.
    expect(section?.sendRefusal).toBe('already_in_review')
    expect(await sendSection(conn.db, await as(HUGUES, 'investor'), subId, 'tax')).toEqual({
      ok: false,
      status: 409,
      error: 'gate',
      gate: 'already_in_review',
    })
    // An unknown section, or one sent by the outside adviser, is refused.
    expect((await sendSection(conn.db, await as(HUGUES, 'investor'), subId, 'other')).ok).toBe(
      false,
    )
    const adviser = writer(
      await loadRights(conn.db, { sessionId: 'test', userId: ADVISER, audience: 'investor' }),
    )
    // 403 before any gate: the adviser may not fill the entity's file.
    expect(await sendSection(conn.db, adviser, subId, 'tax')).toMatchObject({
      ok: false,
      status: 403,
    })
    // Replaced while in review ((suite) v29 point 1, over 6.3): received again, the section
    // goes again, and its review restarts with the send.
    const sentItem = section?.items[0]?.id as string
    const storage = memoryStorage()
    // The file gone whole: its pieces in review are 1vest's, never replaced ((suite) v29
    // state 3).
    const [prior] = await conn.db
      .select({ status: t.investorFile.status })
      .from(t.investorFile)
      .where(eq(t.investorFile.id, SAS_FILE))
    await conn.db
      .update(t.investorFile)
      .set({ status: 'submitted' })
      .where(eq(t.investorFile.id, SAS_FILE))
    const whole = (await file(HUGUES)).sections.find((s) => s.key === 'tax')
    expect(whole?.items[0]?.can.replace).toBe(false)
    const early = value(
      await prepareUpload(conn.db, hugues, storage, {
        holderId: SAS,
        investorFileId: SAS_FILE,
        requirementId: sentItem,
        mimeType: 'application/pdf',
        sizeBytes: 26,
      }),
    )
    await storage.write?.(early.key, Buffer.from('%PDF-1.7\n% demonstration\n'))
    expect(
      await registerUpload(conn.db, hugues, storage, {
        holderId: SAS,
        investorFileId: SAS_FILE,
        requirementId: sentItem,
        key: early.key,
        category: 'tax_self_certification',
        title: 'autocertification.pdf',
        mimeType: 'application/pdf',
      }),
    ).toMatchObject({ ok: false, status: 400, fields: { requirementId: 'unknown_or_decided' } })
    await conn.db
      .update(t.investorFile)
      .set({ status: prior?.status ?? 'draft' })
      .where(eq(t.investorFile.id, SAS_FILE))
    const ready = value(
      await prepareUpload(conn.db, hugues, storage, {
        holderId: SAS,
        investorFileId: SAS_FILE,
        requirementId: sentItem,
        mimeType: 'application/pdf',
        sizeBytes: 26,
      }),
    )
    await storage.write?.(ready.key, Buffer.from('%PDF-1.7\n% demonstration\n'))
    const replaced = value(
      await registerUpload(conn.db, hugues, storage, {
        holderId: SAS,
        investorFileId: SAS_FILE,
        requirementId: sentItem,
        key: ready.key,
        category: 'tax_self_certification',
        title: 'autocertification.pdf',
        mimeType: 'application/pdf',
      }),
    )
    const [again] = await conn.db
      .select({ status: t.requirement.status, documentId: t.requirement.documentId })
      .from(t.requirement)
      .where(eq(t.requirement.id, sentItem))
    expect(again).toEqual({ status: 'received', documentId: replaced.id })
    const reopened = (await file(HUGUES)).sections.find((s) => s.key === 'tax')
    expect(reopened?.canSend).toBe(true)
    const resent = value(await sendSection(conn.db, hugues, subId, 'tax'))
    expect(resent.sections.find((s) => s.key === 'tax')?.items[0]?.status).toBe('in_review')
  })

  it('asks a waiver with a reason; compliance refuses it with a message, which opens the thread', async () => {
    const clause = await item('annual_accounts')
    const id = clause?.id as string
    const hugues = () => as(HUGUES, 'investor')
    expect(await requestWaiver(conn.db, await hugues(), id, '  ')).toEqual({
      ok: false,
      status: 400,
      error: 'invalid',
      fields: { reason: 'required' },
    })
    value(await requestWaiver(conn.db, await hugues(), id, 'Société créée cette année.'))
    const asked = await item('annual_accounts')
    expect(asked?.status).toBe('waiver_requested')
    expect(asked?.can.waive).toBe(false)
    // « Votre motif : « … » », and the reason is the first message of its thread (#723 pt 22.2).
    expect(asked?.waiverAsked?.reason).toBe('Société créée cette année.')
    // Who asked it: « Votre motif » to him, his name to anyone else (v20 state 2).
    expect(asked?.waiverAsked?.by).toEqual({ name: expect.any(String), you: true })
    const seen = value(await getEntityFile(conn.db, await viewerRights(), subId))
      .sections.flatMap((x) => x.items)
      .find((i) => i.id === id)
    expect(seen?.waiverAsked?.by?.you).toBe(false)
    expect(asked?.waiverRefused).toBe(null)
    expect(asked?.messages).toBe(1)
    // BO-41 « Aucune pièce : dispense demandée » (D3 v210, #1000): who asked it, when, why.
    const staffItem = async () =>
      value(
        await getFile(conn.db, await rightsOf('staff-compliance', 'backoffice'), SAS_FILE),
      ).requirements.find((r) => r.id === id) as { waiver?: unknown } | undefined
    // Compliance's notification opens BO-41's « Pièces », the waiver chosen (D3 v210 1).
    const [notice] = await conn.db
      .select({ target: t.notification.target })
      .from(t.notification)
      .where(eq(t.notification.subjectId, id))
    expect(notice?.target).toBe(`/conformite/dossiers/${SAS_FILE}?onglet=pieces&piece=${id}`)
    expect((await staffItem())?.waiver).toEqual({
      asked: {
        at: expect.any(Date),
        byId: user(HUGUES),
        by: expect.any(String),
        text: 'Société créée cette année.',
      },
      refused: null,
    })
    // Asked once: a second ask waits on compliance.
    expect((await requestWaiver(conn.db, await hugues(), id, 'Encore')).ok).toBe(false)
    const [task] = await conn.db
      .select({ kind: t.task.kind, role: t.task.role, status: t.task.status })
      .from(t.task)
      .where(and(eq(t.task.investorFileId, SAS_FILE), eq(t.task.kind, 'decide_waiver_request')))
    expect(task).toEqual({ kind: 'decide_waiver_request', role: 'compliance', status: 'open' })
    // Compliance refuses the waiver: the item is asked again, with the message in its thread.
    const compliance = await as('staff-compliance', 'backoffice')
    value(
      await decideRequirement(conn.db, compliance, id, 'reject', 'other', {
        message: 'Les comptes du premier exercice sont attendus.',
      }),
    )
    const again = await item('annual_accounts')
    expect(again?.status).toBe('requested')
    // « Dispense refusée. » with 1vest's message; the reason asked stays in the thread.
    expect(again?.waiverAsked).toBe(null)
    expect(again?.waiverRefused?.message).toBe('Les comptes du premier exercice sont attendus.')
    expect(again?.messages).toBe(2)
    // BO-41 « Pièce demandée de nouveau » (D3 v210 6): the refusal that answered the ask.
    expect((await staffItem())?.waiver).toMatchObject({
      asked: { text: 'Société créée cette année.' },
      refused: {
        byId: user('staff-compliance'),
        text: 'Les comptes du premier exercice sont attendus.',
      },
    })
    // Its « Historique » tells the waiver to the back office, never to the team.
    const told = async (key: string, audience: Audience) =>
      value(
        await timeline(conn.db, await rightsOf(key, audience), {
          kind: 'investor_file',
          id: SAS_FILE,
        }),
      )
        .map((l) => l.action)
        .filter((a) => a.startsWith('requirement.waive'))
    expect(await told('staff-compliance', 'backoffice')).toEqual([
      'requirement.waiver_requested',
      'requirement.waiver_refused',
    ])
    expect(await told(HUGUES, 'investor')).toEqual([])
    // Another file's history never tells these: its own items only.
    expect(
      value(
        await timeline(conn.db, await rightsOf('staff-compliance', 'backoffice'), {
          kind: 'investor_file',
          id: seedId('investor_file', 'client-1'),
        }),
      ).filter((l) => l.action.startsWith('requirement.waive')),
    ).toEqual([])
    expect(again?.can.write).toBe(true)
    const [done] = await conn.db
      .select({ status: t.task.status })
      .from(t.task)
      .where(and(eq(t.task.investorFileId, SAS_FILE), eq(t.task.kind, 'decide_waiver_request')))
    expect(done?.status).toBe('done')
    const thread = value(await itemMessages(conn.db, await rightsOf(HUGUES, 'investor'), id))
    expect(thread.canWrite).toBe(true)
    expect(thread.messages.map((m) => [m.body, m.author.onevest, m.waiver])).toEqual([
      ['Société créée cette année.', false, true],
      ['Les comptes du premier exercice sont attendus.', true, false],
    ])
    value(await postItemMessage(conn.db, await hugues(), id, 'Ils seront prêts en mars.'))
    const both = value(await itemMessages(conn.db, await rightsOf(HUGUES, 'investor'), id))
    expect(both.messages.map((m) => m.author.you)).toEqual([true, false, true])
    // Still asked again after the team wrote: the refusal is still said.
    expect((await item('annual_accounts'))?.waiverRefused?.message).toBeTruthy()
    // Waived the second time: the item and the task end.
    value(await requestWaiver(conn.db, await hugues(), id, 'Société créée cette année.'))
    // A reason over 2 000 characters is refused (D3 v210 state 3).
    expect(
      await decideRequirement(conn.db, compliance, id, 'waive', 'x'.repeat(2001)),
    ).toMatchObject({ ok: false, status: 400, fields: { reason: 'too_long' } })
    value(await decideRequirement(conn.db, compliance, id, 'waive', 'Création récente'))
    expect((await item('annual_accounts'))?.status).toBe('waived')
    // « Pièce dispensée »: the second ask, the one the waiver answered, never the refusal before.
    expect((await staffItem())?.waiver).toMatchObject({
      asked: { text: 'Société créée cette année.', byId: user(HUGUES) },
      refused: null,
    })
  })

  it('tells compliance of a waiver, holds its task while another waits, refuses what has no piece', async () => {
    const owed = (await file(HUGUES)).sections
      .flatMap((s) => s.items)
      .filter((i) => i.status === 'requested' && i.kind !== 'ownership_chart')
    const [a, b] = [owed[0]?.id as string, owed[1]?.id as string]
    const hugues = await as(HUGUES, 'investor')
    value(await requestWaiver(conn.db, hugues, a, 'Sans objet pour une SAS.'))
    value(await requestWaiver(conn.db, hugues, b, 'Sans objet pour une SAS.'))
    // The compliance notice is written with the line, in the same transaction (rule 7).
    const notices = await conn.db
      .select({ code: t.notification.code })
      .from(t.notification)
      .where(eq(t.notification.subjectId, a))
    expect(notices.some((n) => n.code === 'TASK')).toBe(true)
    // Nothing to accept on a waiver asked; a refusal needs its message.
    const compliance = await as('staff-compliance', 'backoffice')
    expect(await decideRequirement(conn.db, compliance, a, 'accept')).toMatchObject({
      ok: false,
      status: 409,
    })
    expect(
      await decideRequirement(conn.db, compliance, a, 'reject', 'illegible', {}),
    ).toMatchObject({
      ok: false,
      status: 400,
    })
    // One waiver decided: the task waits for the other.
    value(await decideRequirement(conn.db, compliance, a, 'waive', 'Sans objet'))
    const open = async () =>
      (
        await conn.db
          .select({ status: t.task.status })
          .from(t.task)
          .where(and(eq(t.task.investorFileId, SAS_FILE), eq(t.task.kind, 'decide_waiver_request')))
      ).map((x) => x.status)
    expect((await open()).includes('open')).toBe(true)
    value(await decideRequirement(conn.db, compliance, b, 'waive', 'Sans objet'))
    expect((await open()).includes('open')).toBe(false)
    // A waiver asked keeps its reason: the database refuses one without.
    await expect(
      conn.db
        .update(t.requirement)
        .set({ status: 'waiver_requested', waiverRequestReason: null })
        .where(eq(t.requirement.id, a)),
    ).rejects.toThrow()
  })

  it('serves an item to nobody outside the entity, and its writes to nobody who may not fill', async () => {
    const chart = (await item('ownership_chart'))?.id as string
    const stranger = await as('lp2-admin', 'investor')
    const strangerRights = await rightsOf('lp2-admin', 'investor')
    const notFound = { ok: false, status: 404 }
    expect(await itemMessages(conn.db, strangerRights, chart)).toEqual(notFound)
    expect(await postItemMessage(conn.db, stranger, chart, 'Bonjour')).toEqual(notFound)
    expect(await requestWaiver(conn.db, stranger, chart, 'Motif')).toEqual(notFound)
    expect(await assignItem(conn.db, stranger, chart, user('lp2-admin'))).toEqual(notFound)
    const viewer = writer(await viewerRights())
    const forbidden = { ok: false, status: 403 }
    expect(await postItemMessage(conn.db, viewer, chart, 'Bonjour')).toMatchObject(forbidden)
    expect(await requestWaiver(conn.db, viewer, chart, 'Motif')).toMatchObject(forbidden)
    expect(await assignItem(conn.db, viewer, chart, user(HUGUES))).toMatchObject(forbidden)
    expect(await sendSection(conn.db, viewer, subId, 'ownership')).toMatchObject(forbidden)
  })

  it('waives only what is still to provide; a refused piece is replaced, never accepted by a waiver', async () => {
    const hugues = await as(HUGUES, 'investor')
    const compliance = await as('staff-compliance', 'backoffice')
    const owed = (await file(HUGUES)).sections
      .flatMap((s) => s.items)
      .filter((i) => i.status === 'requested' && i.kind !== 'ownership_chart')
    const refused = owed[0]?.id as string
    const [doc] = await conn.db.select({ id: t.document.id }).from(t.document).limit(1)
    await conn.db
      .update(t.requirement)
      .set({ status: 'rejected', documentId: doc?.id, rejectionCode: 'illegible' })
      .where(eq(t.requirement.id, refused))
    expect((await item(owed[0]?.kind as string))?.can.waive).toBe(false)
    expect(await requestWaiver(conn.db, hugues, refused, 'Sans objet')).toMatchObject({
      ok: false,
      status: 409,
    })
    // A waiver asked over a piece (as an older row could hold one): never accepted.
    await conn.db
      .update(t.requirement)
      .set({ status: 'waiver_requested', waiverRequestReason: 'Sans objet' })
      .where(eq(t.requirement.id, refused))
    expect(await decideRequirement(conn.db, compliance, refused, 'accept')).toMatchObject({
      ok: false,
      status: 409,
    })
    // Its refusal asks it again with no piece on it.
    value(
      await decideRequirement(conn.db, compliance, refused, 'reject', 'other', {
        message: 'La pièce est attendue.',
      }),
    )
    const [again] = await conn.db
      .select({ status: t.requirement.status, documentId: t.requirement.documentId })
      .from(t.requirement)
      .where(eq(t.requirement.id, refused))
    expect(again).toEqual({ status: 'requested', documentId: null })
  })

  it('lets compliance refuse a waiver on an order’s item, and no staff ask one as the team', async () => {
    const [orderItem] = await conn.db
      .insert(t.requirement)
      .values({
        subscriptionId: subId,
        kind: 'funds_origin_evidence',
        status: 'waiver_requested',
        waiverRequestReason: 'Fonds propres de la société.',
      })
      .returning()
    const compliance = await as('staff-compliance', 'backoffice')
    value(
      await decideRequirement(conn.db, compliance, orderItem?.id as string, 'reject', 'other', {
        message: 'Le justificatif est attendu.',
      }),
    )
    const chart = (await item('ownership_chart'))?.id as string
    expect(
      await requestWaiver(conn.db, await as('staff-middle-office', 'backoffice'), chart, 'Motif'),
    ).toEqual({ ok: false, status: 404 })
  })

  it('keeps these writes to an LP entity: a company outside any group is not reached', async () => {
    const [company] = await conn.db
      .select({ holderId: t.holder.id, fileId: t.investorFile.id })
      .from(t.holder)
      .innerJoin(t.investorFile, eq(t.investorFile.holderId, t.holder.id))
      .where(and(eq(t.holder.type, 'legal_entity'), isNull(t.holder.clientGroupId)))
      .limit(1)
    const [asked] = await conn.db
      .insert(t.requirement)
      .values({ investorFileId: company?.fileId, kind: 'annual_accounts', status: 'requested' })
      .returning()
    await conn.db.insert(t.accessGrant).values({
      userId: VIEWER,
      scope: 'holder',
      holderId: company?.holderId,
      role: 'preparer',
      startsAt: new Date('2026-01-01'),
    })
    expect(
      await requestWaiver(conn.db, writer(await viewerRights()), asked?.id as string, 'Motif'),
    ).toEqual({ ok: false, status: 404 })
  })

  it('says why a section cannot go before the click', () => {
    expect(sendRefusalOf([], true)).toBe('nothing_to_send')
    expect(sendRefusalOf([{ status: 'waiver_requested' }], true)).toBe('waiver_pending')
    expect(sendRefusalOf([{ status: 'received' }, { status: 'waiver_requested' }], true)).toBe(
      'waiver_pending',
    )
    expect(sendRefusalOf([{ status: 'received' }, { status: 'requested' }], true)).toBe(
      'items_missing',
    )
    expect(sendRefusalOf([{ status: 'received' }, { status: 'waived' }], true)).toBeNull()
    expect(sendRefusalOf([{ status: 'in_review' }], true)).toBe('already_in_review')
    expect(sendRefusalOf([{ status: 'accepted' }, { status: 'waived' }], true)).toBe(
      'nothing_to_send',
    )
    expect(sendRefusalOf([{ status: 'received' }], false)).toBe('not_allowed')
  })

  it('writes in a thread only where 1vest asked something', async () => {
    const chart = await item('ownership_chart')
    expect(
      await postItemMessage(conn.db, await as(HUGUES, 'investor'), chart?.id as string, 'Bonjour'),
    ).toEqual({ ok: false, status: 409, error: 'gate', gate: 'no_thread' })
  })

  it('assigns an item to the team that may fill it, never to another', async () => {
    const chart = await item('ownership_chart')
    const hugues = await as(HUGUES, 'investor')
    const notOnTeam = { ok: false, status: 409, error: 'gate', gate: 'not_on_team' }
    // Neither a reader of the entity, nor a reader of another entity of the group, nor a stranger.
    for (const id of [VIEWER, user('montclar-nadege'), user('lp2-admin')])
      expect(await assignItem(conn.db, hugues, chart?.id as string, id)).toEqual(notOnTeam)
    // The outside adviser of the order is on it (#721 point 28.8).
    value(await assignItem(conn.db, hugues, chart?.id as string, ADVISER))
    expect((await item('ownership_chart'))?.addressee).toMatchObject({
      userId: ADVISER,
      role: 'outside_adviser',
    })
    value(await assignItem(conn.db, hugues, chart?.id as string, user(HUGUES)))
    const mine = await item('ownership_chart')
    expect(mine?.addressee).toMatchObject({ userId: user(HUGUES), you: true })
    // Whoever the read says fills the file, « Attribuer » offers, and the write accepts (28.12).
    const fillers = (await file(HUGUES)).team.filter((m) => m.fills)
    expect(fillers.length > 0).toBe(true)
    for (const m of fillers) value(await assignItem(conn.db, hugues, chart?.id as string, m.userId))
  })

  it('lets the outside adviser act on his order’s entity items while his grant lasts (#721 28.8)', async () => {
    const adviserRights = await loadRights(conn.db, {
      sessionId: 'test',
      userId: ADVISER,
      audience: 'investor',
    })
    const adviser = writer(adviserRights)
    const owed = (await file(HUGUES)).sections
      .flatMap((s) => s.items)
      .filter((i) => i.status === 'requested' && i.on === 'file')
    const [first, second] = owed
    // He gives an item to the team, as the PATCH of the back office's list does too.
    value(await assignItem(conn.db, adviser, first?.id as string, user(HUGUES)))
    value(await assignRequirement(conn.db, adviser, first?.id as string, ADVISER))
    // He asks a waiver, with a reason.
    value(await requestWaiver(conn.db, adviser, second?.id as string, 'Sans objet pour la SAS.'))
    // He reads an item's thread, and writes in none.
    const thread = value(await itemMessages(conn.db, adviserRights, first?.id as string))
    expect(thread.canWrite).toBe(false)
    expect(await postItemMessage(conn.db, adviser, first?.id as string, 'Bonjour')).toMatchObject({
      ok: false,
      status: 403,
    })
    // He uploads a piece for an item of the file, and nothing else to the file.
    const storage = memoryStorage()
    const prepared = await prepareUpload(conn.db, adviser, storage, {
      holderId: SAS,
      investorFileId: SAS_FILE,
      requirementId: first?.id as string,
      mimeType: 'application/pdf',
      sizeBytes: 1000,
    })
    expect(prepared.ok).toBe(true)
    expect(
      await prepareUpload(conn.db, adviser, storage, {
        holderId: SAS,
        investorFileId: SAS_FILE,
        mimeType: 'application/pdf',
        sizeBytes: 1000,
      }),
    ).toMatchObject({ ok: false, status: 404 })
    // A reader of the order alone acts on nothing, and his grant ended, the adviser neither.
    await conn.db
      .update(t.accessGrant)
      .set({ role: 'viewer' })
      .where(eq(t.accessGrant.userId, ADVISER))
    const reader = await loadRights(conn.db, {
      sessionId: 'test',
      userId: ADVISER,
      audience: 'investor',
    })
    // He reads the thread the page counts, with no field.
    expect(value(await itemMessages(conn.db, reader, first?.id as string)).canWrite).toBe(false)
    expect(
      (await getEntityFile(conn.db, reader, subId)).ok &&
        value(await getEntityFile(conn.db, reader, subId))
          .sections.flatMap((s) => s.items)
          .every((i) => Object.values(i.can).every((c) => !c)),
    ).toBe(true)
    await conn.db
      .update(t.accessGrant)
      .set({ role: 'preparer', endsAt: new Date('2026-01-02') })
      .where(eq(t.accessGrant.userId, ADVISER))
    const ended = writer(
      await loadRights(conn.db, { sessionId: 'test', userId: ADVISER, audience: 'investor' }),
    )
    expect(await requestWaiver(conn.db, ended, first?.id as string, 'Motif')).toEqual({
      ok: false,
      status: 404,
    })
    // An ended adviser is no addressee either.
    expect(
      await assignItem(conn.db, await as(HUGUES, 'investor'), first?.id as string, ADVISER),
    ).toEqual({ ok: false, status: 409, error: 'gate', gate: 'not_on_team' })
    await conn.db
      .update(t.accessGrant)
      .set({ endsAt: new Date('2027-03-31T22:00:00Z') })
      .where(eq(t.accessGrant.userId, ADVISER))
  })

  it('sends nothing once the order has left phase 2', async () => {
    const [before] = await conn.db
      .select({ status: t.subscription.status })
      .from(t.subscription)
      .where(eq(t.subscription.id, subId))
    await conn.db
      .update(t.subscription)
      .set({ status: 'cancelled' })
      .where(eq(t.subscription.id, subId))
    expect(await sendSection(conn.db, await as(HUGUES, 'investor'), subId, 'people')).toMatchObject(
      {
        ok: false,
        status: 409,
        error: 'wrong_status',
      },
    )
    await conn.db
      .update(t.subscription)
      .set({ status: before?.status })
      .where(eq(t.subscription.id, subId))
  })

  it('refuses a decision whose item changed while it waited for it (a waiver asked meanwhile)', async () => {
    // An order's item received, which the middle office decides under `subscription.check`.
    const orderItem = (await file(HUGUES)).sections
      .flatMap((x) => x.items)
      .find((i) => i.on === 'order' && i.status !== 'waiver_requested')
    const rid = orderItem?.id as string
    await conn.db.update(t.requirement).set({ status: 'received' }).where(eq(t.requirement.id, rid))
    const other = connect(database.url)
    const client = await other.pool.connect()
    try {
      // The team's waiver, asked while the row is held: the decision waits for it, then must not
      // refuse a waiver under the middle office's right.
      await client.query('BEGIN')
      await client.query('SELECT id FROM app.requirement WHERE id = $1 FOR UPDATE', [rid])
      const middle = await as('staff-middle-office', 'backoffice')
      const deciding = decideRequirement(conn.db, middle, rid, 'reject', 'other', {
        message: 'Pièce illisible.',
      })
      await new Promise((r) => setTimeout(r, 300))
      await client.query(
        "UPDATE app.requirement SET status = 'waiver_requested', waiver_request_reason = 'Sans objet.' WHERE id = $1",
        [rid],
      )
      await client.query('COMMIT')
      expect(await deciding).toMatchObject({ ok: false, status: 409, error: 'wrong_status' })
    } finally {
      client.release()
      await other.pool.end()
    }
    expect((await item(orderItem?.kind as string))?.status).toBe('waiver_requested')
  })

  it('submits the file with the send, or the waiver, that leaves nothing to provide nor to send (#721 28.11)', async () => {
    const hugues = () => as(HUGUES, 'investor')
    const compliance = await as('staff-compliance', 'backoffice')
    const sections = async () => (await file(HUGUES)).sections
    const fileStatus = async () =>
      (
        await conn.db
          .select({ status: t.investorFile.status })
          .from(t.investorFile)
          .where(eq(t.investorFile.id, SAS_FILE))
      )[0]?.status
    await completeOwnership(conn.db, seedId('organisation', 'montclar-sas'))
    const items = (await sections()).flatMap((x) => x.items)
    // One piece still owed the team asks waived; every other is given, as uploads file them.
    const waiving = items.find((i) => i.status === 'requested')
    expect(Boolean(waiving)).toBe(true)
    for (const i of items) {
      if (i.id !== waiving?.id && ['requested', 'refused'].includes(i.status)) {
        await conn.db
          .update(t.requirement)
          .set({ status: 'received' })
          .where(eq(t.requirement.id, i.id))
      }
      if (i.status === 'waiver_requested') {
        await conn.db
          .update(t.requirement)
          .set({ status: 'waived', waivedReason: 'Test' })
          .where(eq(t.requirement.id, i.id))
      }
    }
    // INV-62's answers, given: the identity section goes like any other.
    value(
      await saveBlock(conn.db, await hugues(), SAS_FILE, {
        kind: 'identity',
        data: { answers: ANSWERS },
      }),
    )
    // And INV-66's, with the entity's account.
    await answerFunds(conn.db, subId)
    value(await requestWaiver(conn.db, await hugues(), waiving?.id as string, 'Sans objet ici.'))
    const owed = (await sections()).filter((x) => x.canSend).map((x) => x.key)
    expect(owed.length > 1).toBe(true)
    expect(owed.includes(waiving?.section as (typeof owed)[number])).toBe(false)
    // The last section sent is not the people's, which holds its own send (`peoplePending`), nor
    // the ownership's, which holds its own while a link is owed (`ownershipPending`).
    const lastAt = owed.map((k) => k !== 'people' && k !== 'ownership').lastIndexOf(true)
    const last = owed.splice(lastAt, 1)[0] as (typeof owed)[number]
    for (const key of owed) {
      expect(value(await sendSection(conn.db, await hugues(), subId, key)).status).toBe('draft')
    }
    // The waiver granted while a section is left to send: still a draft.
    value(await decideRequirement(conn.db, compliance, waiving?.id as string, 'waive', 'Accordée'))
    expect(await fileStatus()).toBe('draft')
    // A card owing a part (Hugues Montclar's piece no longer written) holds the file a draft,
    // whichever section goes last (INV-64).
    const hugh = seedId('person', 'montclar-hugues')
    const [onFile] = await conn.db
      .select({ idDocument: t.filePerson.idDocument })
      .from(t.filePerson)
      .where(eq(t.filePerson.personId, hugh))
    const lastItems = ((await sections()).find((x) => x.key === last)?.items ?? []).map((i) => ({
      id: i.id,
      status: i.status,
    }))
    await conn.db
      .update(t.filePerson)
      .set({ idDocument: null })
      .where(eq(t.filePerson.personId, hugh))
    expect(value(await sendSection(conn.db, await hugues(), subId, last)).status).toBe('draft')
    // Nor does the file's own submit pass while a card owes a part.
    expect(await submitFile(conn.db, await hugues(), SAS_FILE)).toMatchObject({
      ok: false,
      status: 409,
      gate: 'answers_missing',
    })
    await conn.db
      .update(t.filePerson)
      .set({ idDocument: onFile?.idDocument ?? null })
      .where(eq(t.filePerson.personId, hugh))
    // A beneficial owner the team added with no link holds it too ((suite) v34 2): the file's
    // submit, and the last send's.
    await owedLink(true)
    expect(await submitFile(conn.db, await hugues(), SAS_FILE)).toMatchObject({
      ok: false,
      status: 409,
      gate: 'answers_missing',
    })
    for (const i of lastItems) {
      await conn.db
        .update(t.requirement)
        .set({ status: 'received' })
        .where(eq(t.requirement.id, i.id))
    }
    expect(value(await sendSection(conn.db, await hugues(), subId, last)).status).toBe('draft')
    await owedLink(false)
    for (const i of lastItems) {
      await conn.db
        .update(t.requirement)
        .set({ status: 'received' })
        .where(eq(t.requirement.id, i.id))
    }
    // The last send submits it, dated on its page ((suite) v29 point 3).
    const whole = value(await sendSection(conn.db, await hugues(), subId, last))
    expect(whole.status).toBe('submitted')
    expect(whole.submittedAt instanceof Date).toBe(true)
    // Every section sent, a waiver still asked: granting it submits the file, nothing else would.
    await conn.db
      .update(t.investorFile)
      .set({ status: 'draft' })
      .where(eq(t.investorFile.id, SAS_FILE))
    const sent = (await sections()).flatMap((x) => x.items).find((i) => i.status === 'in_review')
    await conn.db
      .update(t.requirement)
      .set({ status: 'waiver_requested', waiverRequestReason: 'Sans objet ici.' })
      .where(eq(t.requirement.id, sent?.id as string))
    // A card owing a part holds the submission the waiver would have made; the file's own
    // submit then sends it once the card is whole.
    await conn.db
      .update(t.filePerson)
      .set({ idDocument: null })
      .where(eq(t.filePerson.personId, hugh))
    value(await decideRequirement(conn.db, compliance, sent?.id as string, 'waive', 'Accordée'))
    expect(await fileStatus()).toBe('draft')
    await conn.db
      .update(t.filePerson)
      .set({ idDocument: onFile?.idDocument ?? null })
      .where(eq(t.filePerson.personId, hugh))
    // So does a link owed: the waiver granted settles nothing while it is.
    await conn.db
      .update(t.requirement)
      .set({ status: 'waiver_requested', waiverRequestReason: 'Sans objet ici.' })
      .where(eq(t.requirement.id, sent?.id as string))
    await owedLink(true)
    value(await decideRequirement(conn.db, compliance, sent?.id as string, 'waive', 'Accordée'))
    expect(await fileStatus()).toBe('draft')
    await owedLink(false)
    // Nor while an answer of the commitment's origin of funds is owed (INV-66).
    const [own] = await conn.db
      .select({ answers: t.subscription.answers })
      .from(t.subscription)
      .where(eq(t.subscription.id, subId))
    const answers = own?.answers as Record<string, Record<string, unknown>>
    await conn.db
      .update(t.subscription)
      .set({ answers: { ...answers, funds: { ...answers.funds, explanation: null } } })
      .where(eq(t.subscription.id, subId))
    expect(await submitFile(conn.db, await hugues(), SAS_FILE)).toMatchObject({
      ok: false,
      status: 409,
      gate: 'answers_missing',
    })
    await conn.db.update(t.subscription).set({ answers }).where(eq(t.subscription.id, subId))
    value(await submitFile(conn.db, await hugues(), SAS_FILE))
    expect(await fileStatus()).toBe('submitted')
    // A piece received, not yet sent with its section, which 1vest accepts all the same: that
    // settles the file too.
    await conn.db
      .update(t.investorFile)
      .set({ status: 'draft' })
      .where(eq(t.investorFile.id, SAS_FILE))
    const unsent = (await sections())
      .flatMap((x) => x.items)
      .find((i) => i.status === 'in_review' && i.on === 'file')
    await conn.db
      .update(t.requirement)
      .set({ status: 'received' })
      .where(eq(t.requirement.id, unsent?.id as string))
    value(await decideRequirement(conn.db, compliance, unsent?.id as string, 'accept'))
    expect(await fileStatus()).toBe('submitted')
  })

  it('dates an item compliance asks on its request’s day (#969)', async () => {
    const chart = await item('ownership_chart')
    // Within the year ahead the parameter allows (BO-24, D3 v209 state 3).
    const due = new Date(Date.now() + 30 * 86_400_000).toISOString().slice(0, 10)
    const compliance = await as('staff-compliance', 'backoffice')
    // Once submitted by its last section (above): compliance opens the review, then asks.
    value(await startReview(conn.db, compliance, SAS_FILE))
    // The chart sent, then refused: compliance asks for it again by a request.
    await conn.db
      .update(t.requirement)
      .set({ status: 'rejected', rejectionReason: 'Non signé' })
      .where(eq(t.requirement.id, chart?.id as string))
    value(
      await requestFileInfo(conn.db, compliance, SAS_FILE, {
        subject: 'Organigramme signé',
        addresseeUserId: user(HUGUES),
        requirementId: chart?.id as string,
        dueOn: due,
      }),
    )
    const asked = await item('ownership_chart')
    expect(asked?.dueOn).toBe(due)
    expect(asked?.can.write).toBe(true)
    // The outside adviser reads the thread, and writes in it no more than elsewhere (28.8).
    const asAdviser = value(
      await getEntityFile(
        conn.db,
        await loadRights(conn.db, { sessionId: 'test', userId: ADVISER, audience: 'investor' }),
        subId,
      ),
    )
    const his = asAdviser.sections.flatMap((s) => s.items).find((i) => i.id === chart?.id)
    expect(his?.can.write).toBe(false)
    expect(his?.can.assign).toBe(true)
  })

  it('dates the file’s latest sending while 1vest holds it ((suite) v29 point 3)', async () => {
    const at = (days: number) => new Date(Date.UTC(2026, 10, 20 + days, 9))
    const event = (action: string, occurredAt: Date) =>
      conn.db.insert(t.timelineEvent).values({
        subjectType: 'investor_file',
        subjectId: SAS_FILE,
        actorUserId: user(HUGUES),
        source: 'in_app',
        action,
        occurredAt,
        visibleToClient: 'yes',
      })
    await conn.db
      .update(t.investorFile)
      .set({ status: 'in_review' })
      .where(eq(t.investorFile.id, SAS_FILE))
    // Answers given after 1vest's request send it back: their day, not the first submission's.
    await event('file.submitted', at(400))
    await event('file.info_received', at(402))
    expect((await file(HUGUES)).submittedAt?.toISOString()).toBe(at(402).toISOString())
    // Sent back by the team, then submitted again: the latest.
    await event('file.update_submitted', at(405))
    expect((await file(HUGUES)).submittedAt?.toISOString()).toBe(at(405).toISOString())
    // A review 1vest reopened itself is no sending: no day.
    await event('file.review_reopened', at(406))
    expect((await file(HUGUES)).submittedAt).toBeNull()
    // Sent back to the team: nothing sent then.
    await event('file.submitted', at(407))
    await conn.db
      .update(t.investorFile)
      .set({ status: 'info_requested' })
      .where(eq(t.investorFile.id, SAS_FILE))
    expect((await file(HUGUES)).submittedAt).toBeNull()
  })

  it('names the earlier order a validated file served, and none before it is validated', async () => {
    expect((await file(HUGUES)).servedFor).toBe(null)
    const [sub] = await conn.db.select().from(t.subscription).where(eq(t.subscription.id, subId))
    if (!sub) throw new Error('the order is missing')
    const approvedAt = new Date()
    const earlier = crypto.randomUUID()
    await conn.db.insert(t.subscription).values({
      ...sub,
      id: earlier,
      reference: `T-${earlier.slice(0, 8)}`,
      status: 'vehicle_selected',
      createdAt: new Date(approvedAt.getTime() - 86_400_000),
      updatedAt: undefined,
    })
    await conn.db
      .update(t.investorFile)
      .set({ status: 'approved', approvedAt })
      .where(eq(t.investorFile.id, SAS_FILE))
    // Sent, then validated: no longer « envoyé le … » ((suite) v29 point 3).
    expect((await file(HUGUES)).submittedAt).toBeNull()
    // An earlier order still before the entity's review served nothing; once past it, it did.
    expect((await file(HUGUES)).servedFor).toBe(null)
    await conn.db
      .update(t.subscription)
      .set({ status: 'commitment_confirmed' })
      .where(eq(t.subscription.id, earlier))
    expect((await file(HUGUES)).servedFor).toEqual({ fund: expect.stringContaining('Scale-up') })
    // Another order's fund is the entity's members' only: not the reader of this order alone.
    const adviser = await loadRights(conn.db, {
      sessionId: 'test',
      userId: ADVISER,
      audience: 'investor',
    })
    expect(value(await getEntityFile(conn.db, adviser, subId)).servedFor).toBe(null)
  })
})
