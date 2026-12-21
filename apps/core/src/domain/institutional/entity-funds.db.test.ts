import { and, eq, inArray, ne } from 'drizzle-orm'
import { afterAll, beforeAll, describe, expect, it } from 'vitest'
import { loadRights } from '../access/authorize'
import type { Audience } from '../auth/signIn'
import { connect } from '../db/client'
import * as t from '../db/schema'
import { createEmptyDatabase, runMigrations } from '../db/testing'
import { prepareUpload, registerUpload } from '../documents/service'
import { memoryStorage } from '../documents/storage'
import type { RibRead } from '../files/bank-reading'
import { decideRequirement } from '../files/service'
import type { Outcome } from '../outcome'
import { getFile, timeline } from '../reads'
import { seed } from '../seed'
import { shareClassId } from '../seed/funds'
import { seedId } from '../seed/ids'
import { act, createInstitutional } from '../subscriptions/service'
import { startLinkTo } from '../test-kit'
import { writer } from '../write'
import { getEntityFile, sendSection } from './entity-file'
import {
  getEntityFunds,
  readEntityRib,
  requestFundsCallback,
  saveEntityFunds,
  setEntityAccount,
  withdrawFundsPiece,
} from './entity-funds'
import { FUNDS_RETURNED, FUNDS_SAVED, FUNDS_WITHDRAWN, fundsPending } from './funds-pending'
import { chooseVehicle } from './vehicle'

/**
 * INV-66 « Origine des fonds et compte » (D1 v269 `OrigineFonds`, (suite) v29 22 to 25, v46
 * `OrigineFondsEtatsRestants`): the answers of the commitment, the entity's account RIB first,
 * the entity of the group that pays, and what each holds of the section and of the file.
 */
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
const HUGUES_P = seedId('person', 'montclar-hugues')
/** A viewer of the entity: reads it, fills nothing (#721 point 28.1). */
const VIEWER = '00000000-0000-4000-8000-0000000000ae'
/** An outside adviser whose only right is the order (« mode conseiller », #721 28.8). */
const ADVISER = '00000000-0000-4000-8000-0000000000ad'
const FICTIVE = 'FR0000000000000000000000000'
/** A Swiss IBAN that passes its check: outside the EU and the EEA (23 b). */
const SWISS = 'CH9300762011623852957'

let subId = ''
let sasOrg = ''
let sasName = ''
let scOrg = ''
const storage = memoryStorage()
let read: RibRead = { iban: null, bic: null, accountHolder: null }
const engine = { rib: async () => read }

const hugues = () => as(HUGUES, 'investor')
const funds = async (key = HUGUES) =>
  value(await getEntityFunds(conn.db, await rightsOf(key, 'investor'), subId))
const save = async (answers: unknown) => saveEntityFunds(conn.db, await hugues(), subId, answers)
const viewer = async () =>
  writer(await loadRights(conn.db, { sessionId: 'test', userId: VIEWER, audience: 'investor' }))

/** A piece filed on the section's item, as `piece-actions.ts` files it. */
async function file(itemId: string, category: string, title: string) {
  const w = await hugues()
  const [item] = await conn.db.select().from(t.requirement).where(eq(t.requirement.id, itemId))
  const place = item?.investorFileId
    ? { investorFileId: item.investorFileId }
    : { subscriptionId: item?.subscriptionId as string }
  const prepared = value(
    await prepareUpload(conn.db, w, storage, {
      holderId: SAS,
      ...place,
      requirementId: itemId,
      mimeType: 'application/pdf',
      sizeBytes: 26,
    }),
  )
  await storage.write?.(prepared.key, Buffer.from('%PDF-1.7\n% demonstration\n'))
  return value(
    await registerUpload(conn.db, w, storage, {
      holderId: SAS,
      ...place,
      requirementId: itemId,
      key: prepared.key,
      category,
      title,
      mimeType: 'application/pdf',
    }),
  ).id
}

/** SC Montclar Patrimoine owning the SAS, its link `status`; none when null. */
async function scLink(status: 'validated' | 'proposed' | null) {
  await conn.db
    .delete(t.relationship)
    .where(
      and(
        eq(t.relationship.toOrganisationId, sasOrg),
        eq(t.relationship.fromOrganisationId, scOrg),
      ),
    )
  if (status)
    await conn.db.insert(t.relationship).values({
      fromOrganisationId: scOrg,
      toOrganisationId: sasOrg,
      type: 'owns_capital',
      percentageBp: 8000,
      status,
      startsOn: '2014-05-14',
    })
}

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
  value(
    await chooseVehicle(conn.db, await hugues(), subId, { holderId: SAS, entityKind: 'holding' }),
  )
  const [h] = await conn.db
    .select({ org: t.holder.organisationId, name: t.organisation.legalName })
    .from(t.holder)
    .innerJoin(t.organisation, eq(t.organisation.id, t.holder.organisationId))
    .where(eq(t.holder.id, SAS))
  sasOrg = h?.org as string
  sasName = h?.name as string
  const [sc] = await conn.db
    .select({ id: t.organisation.id })
    .from(t.organisation)
    .where(eq(t.organisation.legalName, 'SC Montclar Patrimoine'))
  scOrg = sc?.id as string
  // Only Hugues owns the SAS to begin with: no other entity in the graph (24 a).
  await conn.db.delete(t.relationship).where(eq(t.relationship.toOrganisationId, sasOrg))
  await conn.db.insert(t.relationship).values({
    fromPersonId: HUGUES_P,
    toOrganisationId: sasOrg,
    type: 'owns_capital',
    percentageBp: 2000,
    status: 'validated',
    startsOn: '2014-05-14',
  })
}, 180_000)

afterAll(async () => {
  await conn?.pool.end()
  await database?.drop()
})

describe('INV-66, the answers of the commitment', () => {
  it('reads what is owed, to a member who may fill; a viewer reads and changes nothing', async () => {
    const view = await funds()
    expect(scOrg).not.toBe('')
    expect(view.answers).toEqual({ origin: null, explanation: null, otherPayer: null })
    expect(view.missing).toEqual(['origin', 'explanation', 'evidence', 'rib'])
    expect(view.account.mode).toBe('none')
    expect(view.payersState).toBe('none')
    expect(view.evidence?.status).toBe('requested')
    expect(view.rib?.status).toBe('requested')
    expect(view.can).toEqual({ fill: true, edit: true, callback: false })
    expect((await funds('montclar-hugues')).legalName).toBe(sasName)
    const read = value(
      await getEntityFunds(
        conn.db,
        await loadRights(conn.db, { sessionId: 'test', userId: VIEWER, audience: 'investor' }),
        subId,
      ),
    )
    expect(read.can.fill).toBe(false)
    expect(await saveEntityFunds(conn.db, await viewer(), subId, { origin: 'loan' })).toMatchObject(
      { ok: false, status: 403 },
    )
  })

  it('saves the answers whole, refuses what is not one, and keeps no text on the timeline', async () => {
    expect(await save({ origin: 'lottery' })).toMatchObject({
      ok: false,
      status: 400,
      fields: { origin: 'invalid' },
    })
    expect(await save({ origin: 'loan', explanation: 'x'.repeat(2001) })).toMatchObject({
      ok: false,
      fields: { explanation: 'too_long' },
    })
    expect(await save(null)).toMatchObject({ ok: false, fields: { answers: 'required' } })
    const saved = value(
      await save({
        origin: 'subsidiary_dividends',
        explanation: ' Dividendes versés en 2026 par les sociétés du groupe. ',
      }),
    )
    expect(saved.answers).toEqual({
      origin: 'subsidiary_dividends',
      explanation: 'Dividendes versés en 2026 par les sociétés du groupe.',
      otherPayer: null,
    })
    expect(saved.answeredBy).toMatchObject({ you: true })
    expect(saved.missing).toEqual(['evidence', 'rib'])
    const lines = await conn.db
      .select()
      .from(t.timelineEvent)
      .where(and(eq(t.timelineEvent.subjectId, subId), eq(t.timelineEvent.action, FUNDS_SAVED)))
    expect(lines.length).toBe(1)
    expect(JSON.stringify(lines).includes('Dividendes')).toBe(false)
    // The same answers again write nothing.
    value(
      await save({
        origin: 'subsidiary_dividends',
        explanation: 'Dividendes versés en 2026 par les sociétés du groupe.',
      }),
    )
    expect(
      (
        await conn.db
          .select()
          .from(t.timelineEvent)
          .where(and(eq(t.timelineEvent.subjectId, subId), eq(t.timelineEvent.action, FUNDS_SAVED)))
      ).length,
    ).toBe(1)
  })
})

describe('INV-66, the entity that pays', () => {
  const answers = {
    origin: 'subsidiary_dividends',
    explanation: 'Dividendes versés en 2026 par les sociétés du groupe.',
  }

  it('lists only the entities whose links are validated (24 a, 24 b), and takes no other', async () => {
    // Checked, no entity chosen: « Encore 1 réponse : entité qui paiera » (24 a).
    const none = value(await save({ ...answers, otherPayer: { entityId: null, reason: null } }))
    expect(none.missing).toEqual(['evidence', 'rib', 'payer', 'payer_reason'])
    await scLink('proposed')
    const proposed = await funds()
    expect(proposed.payersState).toBe('not_validated')
    expect(
      await save({ ...answers, otherPayer: { entityId: scOrg, reason: 'Actionnaire à 80 %.' } }),
    ).toMatchObject({ ok: false, status: 400, fields: { entityId: 'not_in_graph' } })
    await scLink('validated')
    expect((await funds()).payers).toEqual([
      { id: scOrg, name: 'SC Montclar Patrimoine', validated: true },
    ])
    expect(
      await save({
        ...answers,
        otherPayer: { entityId: '00000000-0000-4000-8000-00000000ffff', reason: 'x' },
      }),
    ).toMatchObject({ ok: false, fields: { entityId: 'not_in_graph' } })
    const chosen = value(
      await save({ ...answers, otherPayer: { entityId: scOrg, reason: 'Actionnaire à 80 %.' } }),
    )
    expect(chosen.missing).toEqual(['evidence', 'rib'])
    expect(chosen.payerProblem).toBeNull()
  })

  it('lists no legal representative as a payer (the graph proper)', async () => {
    const [other] = await conn.db
      .select({ id: t.organisation.id })
      .from(t.organisation)
      .where(and(ne(t.organisation.id, sasOrg), ne(t.organisation.id, scOrg)))
      .limit(1)
    const otherId = other?.id as string
    const [rep] = await conn.db
      .insert(t.relationship)
      .values({
        fromOrganisationId: otherId,
        toOrganisationId: sasOrg,
        type: 'legal_representative',
        status: 'validated',
        startsOn: '2014-05-14',
      })
      .returning({ id: t.relationship.id })
    expect((await funds()).payers.some((p) => p.id === otherId)).toBe(false)
    await conn.db.delete(t.relationship).where(eq(t.relationship.id, rep?.id as string))
  })

  it('says « à revoir » when its link is no longer validated, or it left the graph (v46 2)', async () => {
    await scLink('proposed')
    const unvalidated = await funds()
    expect(unvalidated.payerProblem).toMatchObject({
      kind: 'unvalidated',
      entityId: scOrg,
      name: 'SC Montclar Patrimoine',
    })
    const [file0] = await conn.db
      .select()
      .from(t.investorFile)
      .where(eq(t.investorFile.id, SAS_FILE))
    expect((await fundsPending(conn.db, file0 as never, subId, new Date())).toReview).toBe(true)
    const section = value(
      await getEntityFile(conn.db, await rightsOf(HUGUES, 'investor'), subId),
    ).sections.find((s) => s.key === 'funds_and_account')
    expect(section?.state).toBe('open')
    // The declared one is kept while it waits (2 b): saving the page again is not refused.
    value(
      await save({ ...answers, otherPayer: { entityId: scOrg, reason: 'Actionnaire à 80 %.' } }),
    )
    await scLink(null)
    expect((await funds()).payerProblem).toMatchObject({ kind: 'left', entityId: scOrg })
    // Unchecking the box settles it.
    const unchecked = value(await save(answers))
    expect(unchecked.payerProblem).toBeNull()
    expect(unchecked.answers.otherPayer).toBeNull()
    await scLink('validated')
  })

  it('takes no answer from the outside adviser, who acts on the items alone (#721 28.8)', async () => {
    const adviserRights = await loadRights(conn.db, {
      sessionId: 'test',
      userId: ADVISER,
      audience: 'investor',
    })
    const view = value(await getEntityFunds(conn.db, adviserRights, subId))
    expect(view.can).toMatchObject({ fill: false, edit: false, callback: false })
    expect(
      await saveEntityFunds(conn.db, writer(adviserRights), subId, {
        ...answers,
        otherPayer: { entityId: scOrg, reason: 'Actionnaire à 80 %.' },
      }),
    ).toMatchObject({ ok: false, status: 403 })
    expect((await funds()).answers.otherPayer).toBeNull()
  })
})

describe('INV-66, the account of the entity, RIB first', () => {
  it('reads the RIB filed, then each field is accepted; the holder must be the entity (23 c)', async () => {
    const view = await funds()
    const ribId = await file(view.rib?.itemId as string, 'bank_statement_header', 'rib.pdf')
    read = { iban: FICTIVE, bic: null, accountHolder: 'SC Montclar Patrimoine' }
    const other = value(
      await readEntityRib(conn.db, await hugues(), storage, engine, subId, { documentId: ribId }),
    )
    expect(other.account).toMatchObject({
      documentId: ribId,
      mode: 'read',
      proposed: { iban: FICTIVE, accountHolder: 'SC Montclar Patrimoine' },
      fictitious: true,
      otherHolder: 'SC Montclar Patrimoine',
      complete: false,
    })
    expect(other.missing.includes('rib_replace')).toBe(true)
    value(await setEntityAccount(conn.db, await hugues(), subId, { accept: 'iban' }))
    expect(
      await setEntityAccount(conn.db, await hugues(), subId, { accept: 'accountHolder' }),
    ).toMatchObject({ ok: false, status: 400, fields: { accountHolder: 'not_the_entity' } })
    // A typed account is refused while the RIB was read.
    expect(
      await setEntityAccount(conn.db, await hugues(), subId, { iban: FICTIVE, accountHolder: 'x' }),
    ).toMatchObject({ ok: false, fields: { field: 'read' } })
    // A new RIB takes the place of the old: its values go with it (25 d).
    const view2 = await funds()
    const second = await file(view2.rib?.itemId as string, 'bank_statement_header', 'rib-2.pdf')
    read = { iban: FICTIVE, bic: null, accountHolder: sasName }
    const again = value(
      await readEntityRib(conn.db, await hugues(), storage, engine, subId, { documentId: second }),
    )
    expect(again.account).toMatchObject({ documentId: second, iban: null, otherHolder: null })
    value(await setEntityAccount(conn.db, await hugues(), subId, { accept: 'iban' }))
    const done = value(
      await setEntityAccount(conn.db, await hugues(), subId, { accept: 'accountHolder' }),
    )
    expect(done.account).toMatchObject({
      iban: FICTIVE,
      accountHolder: sasName,
      accepted: { iban: true, accountHolder: true },
      complete: true,
    })
    expect(done.missing).toEqual(['evidence'])
    // « Annuler » takes a field back.
    const cancelled = value(
      await setEntityAccount(conn.db, await hugues(), subId, { cancel: 'iban' }),
    )
    expect(cancelled.account.accepted.iban).toBe(false)
    expect(cancelled.missing).toEqual(['evidence', 'rib'])
    value(await setEntityAccount(conn.db, await hugues(), subId, { accept: 'iban' }))
    // The account is the entity's file's, never written as text on the timeline.
    const lines = await conn.db
      .select()
      .from(t.timelineEvent)
      .where(eq(t.timelineEvent.subjectId, SAS_FILE))
    expect(JSON.stringify(lines).includes(sasName)).toBe(false)
  })

  it('leaves the fields to type when nothing is read (23 a), an IBAN that passes its check', async () => {
    const view = await funds()
    const ribId = await file(view.rib?.itemId as string, 'bank_statement_header', 'scan.jpg.pdf')
    const unread = value(
      await readEntityRib(conn.db, await hugues(), storage, null, subId, { documentId: ribId }),
    )
    expect(unread.account).toMatchObject({ mode: 'unread', iban: null, accountHolder: null })
    expect(
      await setEntityAccount(conn.db, await hugues(), subId, {
        iban: 'FR76 3000 6000 0112 3456 7890 188',
        accountHolder: sasName,
      }),
    ).toMatchObject({ ok: false, status: 400, fields: { iban: 'iban_check' } })
    const typed = value(
      await setEntityAccount(conn.db, await hugues(), subId, {
        iban: SWISS,
        accountHolder: sasName,
      }),
    )
    // Outside the EU and the EEA, it is kept, and a callback may be asked once (23 b).
    expect(typed.account).toMatchObject({ outside: 'CH', complete: true, bic: null })
    expect(typed.can.callback).toBe(true)
    const asked = value(await requestFundsCallback(conn.db, await hugues(), subId))
    expect(asked.callback).not.toBeNull()
    expect(asked.can.callback).toBe(false)
    value(await requestFundsCallback(conn.db, await hugues(), subId))
    const requests = await conn.db
      .select()
      .from(t.contactRequest)
      .where(and(eq(t.contactRequest.holderId, SAS), eq(t.contactRequest.subject, 'entity_file')))
    expect(requests.length).toBe(1)
  })

  it('withdraws the RIB with its account, and the evidence, while 1vest has not accepted them', async () => {
    const view = await funds()
    expect(await withdrawFundsPiece(conn.db, await hugues(), subId, 'other')).toMatchObject({
      ok: false,
      status: 404,
    })
    const gone = value(await withdrawFundsPiece(conn.db, await hugues(), subId, 'rib'))
    expect(gone.rib?.status).toBe('requested')
    expect(gone.rib?.document).toBeNull()
    expect(gone.account.mode).toBe('none')
    expect(view.rib?.document).not.toBeNull()
    expect(await withdrawFundsPiece(conn.db, await hugues(), subId, 'evidence')).toMatchObject({
      ok: false,
      fields: { piece: 'none' },
    })
  })
})

describe('INV-66 in the section and the file', () => {
  it('holds the section on an answer owed, then sends it; a change opens it again', async () => {
    const view = await funds()
    const pv = await file(view.evidence?.itemId as string, 'source_of_funds_statement', 'pv.pdf')
    // A document that is not the RIB item's own is never read into the account.
    expect(
      await readEntityRib(conn.db, await hugues(), storage, engine, subId, { documentId: pv }),
    ).toMatchObject({ ok: false, fields: { documentId: 'unknown_document' } })
    const ribId = await file(view.rib?.itemId as string, 'bank_statement_header', 'rib-3.pdf')
    read = { iban: FICTIVE, bic: null, accountHolder: sasName }
    value(
      await readEntityRib(conn.db, await hugues(), storage, engine, subId, { documentId: ribId }),
    )
    // Every item provided, the explanation erased: an answer is owed.
    value(await save({ origin: 'loan', explanation: null }))
    const section = async () =>
      value(await getEntityFile(conn.db, await rightsOf(HUGUES, 'investor'), subId)).sections.find(
        (s) => s.key === 'funds_and_account',
      )
    const items = (await section())?.items ?? []
    // The section's other items, provided as INV-61 provides them.
    for (const i of items.filter((i) => i.status === 'requested'))
      await file(i.id, i.kind, `${i.kind}.pdf`)
    expect((await section())?.sendRefusal).toBe('answers_missing')
    expect(await sendSection(conn.db, await hugues(), subId, 'funds_and_account')).toMatchObject({
      ok: false,
      status: 409,
    })
    // The account read but not accepted holds it too.
    value(
      await save({
        origin: 'loan',
        explanation: 'Prêt bancaire de 2026.',
        otherPayer: { entityId: scOrg, reason: 'Actionnaire à 80 %.' },
      }),
    )
    expect((await section())?.sendRefusal).toBe('answers_missing')
    value(await setEntityAccount(conn.db, await hugues(), subId, { accept: 'iban' }))
    value(await setEntityAccount(conn.db, await hugues(), subId, { accept: 'accountHolder' }))
    expect((await section())?.sendRefusal).toBeNull()
    value(await sendSection(conn.db, await hugues(), subId, 'funds_and_account'))
    expect((await section())?.sendRefusal).toBe('already_in_review')
    expect((await section())?.state).not.toBe('open')
    // Its declared payer's link no longer validated: the sent section is « à revoir » (v46 2).
    await scLink('proposed')
    expect((await section())?.state).toBe('open')
    // Its review withdrawn until the next send: compliance reads its pieces held, decides none.
    const compliance = await as('staff-compliance', 'backoffice')
    const [evidenceItem] = await conn.db
      .select({ id: t.requirement.id })
      .from(t.requirement)
      .where(
        and(
          eq(t.requirement.investorFileId, SAS_FILE),
          eq(t.requirement.kind, 'source_of_funds_statement'),
        ),
      )
    const held = value(await getFile(conn.db, compliance.rights, SAS_FILE)).requirements.find(
      (r) => r.id === evidenceItem?.id,
    )
    expect(held).toMatchObject({ held: 'section_to_review' })
    // Why, as BO-41 says it (D3 v227 « Motif : … », #1192): the payer's link, since when.
    expect((held as { heldReason?: unknown } | undefined)?.heldReason).toMatchObject({
      kind: 'unvalidated',
      payer: expect.any(String),
      entity: expect.any(String),
      at: expect.any(Date),
    })
    expect(
      await decideRequirement(conn.db, compliance, evidenceItem?.id as string, 'accept'),
    ).toMatchObject({ ok: false, status: 409 })
    await scLink('validated')
    expect(
      value(await getFile(conn.db, compliance.rights, SAS_FILE)).requirements.find(
        (r) => r.id === evidenceItem?.id,
      ),
    ).not.toHaveProperty('held')
    // Answers changed since the send: the section is to send again.
    value(await save({ origin: 'loan', explanation: 'Prêt bancaire signé en 2026.' }))
    expect((await section())?.sendRefusal).toBeNull()
    const [row] = await conn.db
      .select({ status: t.requirement.status })
      .from(t.requirement)
      .where(
        and(
          eq(t.requirement.investorFileId, SAS_FILE),
          inArray(t.requirement.kind, ['source_of_funds_statement']),
        ),
      )
    expect(row?.status).toBe('in_review')
    // Held until that send: compliance decides nothing the LP has not sent again.
    const heldOf = async () =>
      value(await getFile(conn.db, compliance.rights, SAS_FILE)).requirements.find(
        (r) => r.id === evidenceItem?.id,
      )?.held
    expect(await heldOf()).toBe('section_to_review')
    // Waiting only for a change not sent yet: held, with no reason to name.
    expect(
      (
        value(await getFile(conn.db, compliance.rights, SAS_FILE)).requirements.find(
          (r) => r.id === evidenceItem?.id,
        ) as { heldReason?: unknown } | undefined
      )?.heldReason,
    ).toBeNull()
    value(await sendSection(conn.db, await hugues(), subId, 'funds_and_account'))
    expect(await heldOf()).toBeUndefined()

    // BO-41 « Au renvoi de la section » (D3 v227 4, #1192): the RIB accepted, then the payer's
    // link no longer validated; the client corrects the section and sends it again.
    const sectionItems = async () =>
      conn.db
        .select({ id: t.requirement.id, kind: t.requirement.kind, status: t.requirement.status })
        .from(t.requirement)
        .where(
          and(
            eq(t.requirement.investorFileId, SAS_FILE),
            inArray(t.requirement.kind, [
              'source_of_funds_statement',
              'bank_statement_header',
              'beneficial_owners_wealth_origin_evidence',
              'funds_origin_evidence',
            ]),
          ),
        )
    const ribItem = (await sectionItems()).find((i) => i.kind === 'bank_statement_header')
    value(
      await save({
        origin: 'loan',
        explanation: 'Prêt bancaire signé en 2026.',
        otherPayer: { entityId: scOrg, reason: 'Actionnaire à 80 %.' },
      }),
    )
    value(await sendSection(conn.db, await hugues(), subId, 'funds_and_account'))
    value(await decideRequirement(conn.db, compliance, ribItem?.id as string, 'accept'))
    // A piece compliance waived is a decision with no piece: neither held nor back to check.
    const [waivedItem] = await conn.db
      .insert(t.requirement)
      .values({
        investorFileId: SAS_FILE,
        kind: 'funds_origin_evidence',
        status: 'waived',
        waivedReason: 'Sans objet.',
      })
      .returning({ id: t.requirement.id })
    const lines = async (key: string, audience: Audience) =>
      value(
        await timeline(conn.db, await rightsOf(key, audience), {
          kind: 'investor_file',
          id: SAS_FILE,
        }),
      ).filter((l) => l.action === FUNDS_WITHDRAWN || l.action === FUNDS_RETURNED)
    const before = (await lines('staff-compliance', 'backoffice')).length
    await scLink('proposed')
    // Held, then back: the pieces received, in review or accepted; never one owed or waived.
    const heldCount = (await sectionItems()).filter((i) =>
      ['received', 'in_review', 'accepted'].includes(i.status),
    ).length
    expect(heldCount).toBeGreaterThan(0)
    expect(
      (await sectionItems()).some((i) => !['received', 'in_review', 'accepted'].includes(i.status)),
    ).toBe(true)
    // The first save while the payer does not stand says why, once per send, with the reason's day.
    value(
      await save({
        origin: 'loan',
        explanation: 'Prêt bancaire signé en 2026, remboursable en 2031.',
        otherPayer: { entityId: scOrg, reason: 'Actionnaire à 80 %.' },
      }),
    )
    value(
      await save({
        origin: 'loan',
        explanation: 'Prêt bancaire signé en 2026, remboursable en 2032.',
        otherPayer: { entityId: scOrg, reason: 'Actionnaire à 80 %.' },
      }),
    )
    const withdrawn = (await lines('staff-compliance', 'backoffice')).slice(before)
    expect(withdrawn.map((l) => l.action)).toEqual([FUNDS_WITHDRAWN])
    expect(withdrawn[0]?.after).toMatchObject({
      section: 'funds_and_account',
      order: subId,
      kind: 'unvalidated',
      payer: expect.any(String),
      entity: sasName,
      since: expect.any(String),
      items: heldCount,
    })
    expect(withdrawn[0]?.actorUserId).toBe(user(HUGUES))
    // Sent again: every piece is back to review, the accepted RIB too, and says since when.
    await scLink('validated')
    value(await sendSection(conn.db, await hugues(), subId, 'funds_and_account'))
    expect((await sectionItems()).find((i) => i.id === ribItem?.id)?.status).toBe('in_review')
    const after = (await lines('staff-compliance', 'backoffice')).slice(before)
    expect(after.map((l) => l.action)).toEqual([FUNDS_WITHDRAWN, FUNDS_RETURNED])
    const inReview = (await sectionItems()).filter((i) => i.status === 'in_review')
    expect(after[1]?.after).toMatchObject({
      order: subId,
      items: inReview.length,
      reopened: [ribItem?.id],
    })
    // The two lines count the same pieces: withdrawn, then back.
    expect(inReview.length).toBe(heldCount)
    const [reopened] = await conn.db
      .select({ by: t.requirement.decidedBy, at: t.requirement.decidedAt })
      .from(t.requirement)
      .where(eq(t.requirement.id, ribItem?.id as string))
    expect(reopened).toEqual({ by: null, at: null })
    const served = value(await getFile(conn.db, compliance.rights, SAS_FILE)).requirements
    const rib = served.find((r) => r.id === ribItem?.id) as { returnedAt?: Date } | undefined
    expect(rib?.returnedAt).toEqual(expect.any(Date))
    expect(rib).not.toHaveProperty('held')
    // Staff's only: the entity's team reads neither line.
    expect(await lines(HUGUES, 'investor')).toEqual([])
    // Back to review a second time: a second line, held again, no longer « renvoyée ».
    await scLink('proposed')
    value(
      await save({
        origin: 'loan',
        explanation: 'Prêt bancaire signé en 2026, remboursable en 2034.',
        otherPayer: { entityId: scOrg, reason: 'Actionnaire à 80 %.' },
      }),
    )
    const again = (await lines('staff-compliance', 'backoffice')).slice(before)
    expect(again.map((l) => l.action)).toEqual([FUNDS_WITHDRAWN, FUNDS_RETURNED, FUNDS_WITHDRAWN])
    const heldAgain = value(await getFile(conn.db, compliance.rights, SAS_FILE)).requirements
    expect(heldAgain.filter((r) => 'held' in r).length).toBe(heldCount)
    expect(heldAgain.filter((r) => 'returnedAt' in r)).toEqual([])
    expect(heldAgain.find((r) => r.id === waivedItem?.id)).not.toHaveProperty('held')
    await scLink('validated')
    value(await sendSection(conn.db, await hugues(), subId, 'funds_and_account'))
    expect((await sectionItems()).find((i) => i.id === waivedItem?.id)?.status).toBe('waived')
    // Decided, the piece no longer says it was sent again.
    value(await decideRequirement(conn.db, compliance, ribItem?.id as string, 'accept'))
    const decided = value(await getFile(conn.db, compliance.rights, SAS_FILE)).requirements
    expect(decided.find((r) => r.id === ribItem?.id)).not.toHaveProperty('returnedAt')
    // A piece replaced and sent on its own afterwards: the section's latest send is no return.
    value(await withdrawFundsPiece(conn.db, await hugues(), subId, 'evidence'))
    const evidence = (await sectionItems()).find((i) => i.kind === 'source_of_funds_statement')
    await file(evidence?.id as string, 'source_of_funds_statement', 'pv-2.pdf')
    value(await sendSection(conn.db, await hugues(), subId, 'funds_and_account'))
    const resent = value(await getFile(conn.db, compliance.rights, SAS_FILE)).requirements
    expect(resent.filter((r) => r.status === 'in_review').length).toBeGreaterThan(0)
    expect(resent.filter((r) => 'returnedAt' in r)).toEqual([])
  })
})
