import { randomUUID } from 'node:crypto'
import { and, desc, eq, inArray, isNull, sql } from 'drizzle-orm'
import { afterAll, beforeAll, describe, expect, it } from 'vitest'
import { authorize, holderScope, loadRights } from '../access/authorize'
import { unseal } from '../auth/secrets'
import { type AuthConfig, requestCode, verifyCode } from '../auth/signIn'
import { addFirmCompany } from '../clients/firm-companies'
import * as t from '../db/schema'
import { prepareUpload, registerUpload } from '../documents/service'
import { memoryStorage } from '../documents/storage'
import { registerRepresentative } from '../files/early-signatory'
import { refusePower } from '../files/powers'
import { SHAREABLE_REASONS_DEFAULT } from '../files/refusal-texts'
import { rejectFile } from '../files/service'
import { signatoryOf } from '../files/signatory'
import { accept, type InvitationConfig } from '../invitations/service'
import { invitationState, signatoryRefusal } from '../invitations/state'
import { listDocuments } from '../reads'
import { listBook, listPositions } from '../reads/positions'
import { seedId } from '../seed/ids'
import { createDraft } from '../subscriptions/service'
import { startOptions } from '../subscriptions/start-options'
import { type Kit, openKit, refusal, value } from '../test-kit'
import { type Writer, writer } from '../write'
import {
  assignItem,
  getEntityFile,
  itemMessages,
  postItemMessage,
  requestWaiver,
  sendSection,
} from './entity-file'
import { openEntityFile, sendEntityFileToHolder } from './entity-file-adviser'
import { syncPowers } from './entity-people'
import { getEntityRegister } from './entity-register'
import { saveEntityTax } from './entity-tax'

/**
 * A firm's company file from the adviser's side (#1245 point b): INV-61's routes by the holder,
 * the items made by an explicit open, no section sent to 1vest, and the whole file sent to the
 * company's legal representative, whose holder-scope grant is written in that send and reaches
 * that company alone.
 */
let kit: Kit
beforeAll(async () => {
  kit = await openKit()
}, 180_000)
afterAll(async () => kit?.close())

const user = (key: string) => seedId('user', key)
const LESCURE = seedId('holder', 'client-lescure')
const LESCURE_PERSON = seedId('person', 'client-lescure')
const SANTERRE_SAS = seedId('holder', 'company-santerre-participations')
/** Thibault Lescure's own investor account, the seed's: the company's president. */
let REPRESENTATIVE: string

const julien = () => kit.as(user('adviser'), 'partner')
const outsider = () => kit.as(user('other-adviser'), 'partner')

const CONFIG: InvitationConfig = {
  secret: 'a-test-secret-of-at-least-thirty-two-characters',
  investorUrl: 'https://investor.example.test',
  mailbox: 'demo.mailbox@example.test',
}
const send = (w: Writer) => sendEntityFileToHolder(kit.db, w, CONFIG, company.holderId)

let company: { holderId: string; fileId: string }
const of = () => ({ holder: company.holderId })

const requirements = async () =>
  (
    await kit.db
      .select({ n: sql<number>`count(*)::int` })
      .from(t.requirement)
      .where(eq(t.requirement.investorFileId, company.fileId))
  )[0]?.n ?? 0

const grantsOn = (holderId: string) =>
  kit.db
    .select()
    .from(t.accessGrant)
    .where(and(eq(t.accessGrant.holderId, holderId), isNull(t.accessGrant.revokedAt)))

const lines = (action: string) =>
  kit.db
    .select()
    .from(t.timelineEvent)
    .where(and(eq(t.timelineEvent.holderId, company.holderId), eq(t.timelineEvent.action, action)))

const account = (disabledAt: Date | null) =>
  kit.db.update(t.appUser).set({ disabledAt }).where(eq(t.appUser.id, REPRESENTATIVE))

beforeAll(async () => {
  const [rep] = await kit.db
    .select({ id: t.appUser.id })
    .from(t.appUser)
    .where(and(eq(t.appUser.personId, LESCURE_PERSON), eq(t.appUser.audience, 'investor')))
  REPRESENTATIVE = rep?.id as string
  company = value(
    await addFirmCompany(kit.db, await julien(), LESCURE, {
      company: { registration: '900000074' },
      entityKind: 'holding',
    }),
  )
})

describe("#1245 b: the adviser reaches the firm's company file by the holder", () => {
  it('reads it for the firm, refuses another firm, the investor side and the back office (404)', async () => {
    const read = value(await getEntityFile(kit.db, (await julien()).rights, of()))
    expect(read).toBeTruthy()
    for (const w of [await outsider(), await kit.client(), await kit.middle()]) {
      expect(refusal(await getEntityFile(kit.db, w.rights, of()))).toMatchObject({ status: 404 })
    }
  })

  it('makes the items only when opened, once, and never by a read', async () => {
    await getEntityFile(kit.db, (await julien()).rights, of())
    expect(await requirements()).toBe(0)
    const opened = value(await openEntityFile(kit.db, await julien(), company.holderId))
    expect(opened.fileId).toBe(company.fileId)
    const made = await requirements()
    expect(made > 0).toBe(true)
    value(await openEntityFile(kit.db, await julien(), company.holderId))
    expect(await requirements()).toBe(made)
    expect(refusal(await openEntityFile(kit.db, await outsider(), company.holderId))).toMatchObject(
      { status: 404 },
    )
  })

  it('names no one to sign before the adviser sent the file', async () => {
    expect(await signatoryOf(kit.db, company.holderId, new Date())).toBeNull()
  })

  it('refuses to open an approved company file (409)', async () => {
    expect(refusal(await openEntityFile(kit.db, await julien(), SANTERRE_SAS))).toMatchObject({
      status: 409,
    })
  })

  it('sends no section to 1vest (403)', async () => {
    expect(refusal(await sendSection(kit.db, await julien(), of(), 'identity'))).toMatchObject({
      status: 403,
    })
  })

  it("enters the answers on the client's behalf", async () => {
    value(await saveEntityTax(kit.db, await julien(), of(), { financialInstitution: 'no' }))
    const [block] = await kit.db
      .select()
      .from(t.fileBlock)
      .where(
        and(eq(t.fileBlock.investorFileId, company.fileId), eq(t.fileBlock.kind, 'tax_residence')),
      )
      .orderBy(desc(t.fileBlock.createdAt))
      .limit(1)
    expect(block?.source).toBe('adviser_on_behalf')
  })
})

describe("#1245: the following firm provides the file's items, and asks no waiver", () => {
  const PNG = Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a])
  const storage = memoryStorage()
  const item = async (status = 'requested') => {
    const [r] = await kit.db
      .select()
      .from(t.requirement)
      .where(
        and(
          eq(t.requirement.investorFileId, company.fileId),
          eq(t.requirement.status, status as 'requested'),
        ),
      )
      .limit(1)
    return r as typeof t.requirement.$inferSelect
  }

  it("uploads a piece for an item, as the adviser on the client's behalf", async () => {
    value(await openEntityFile(kit.db, await julien(), company.holderId))
    const asked = await item()
    const w = await julien()
    const ready = value(
      await prepareUpload(kit.db, w, storage, {
        holderId: company.holderId,
        investorFileId: company.fileId,
        mimeType: 'image/png',
        sizeBytes: 8,
      }),
    )
    await storage.write?.(ready.key, PNG)
    value(
      await registerUpload(kit.db, w, storage, {
        holderId: company.holderId,
        investorFileId: company.fileId,
        requirementId: asked.id,
        key: ready.key,
        category: 'company_registration',
        title: 'extrait-kbis.png',
        mimeType: 'image/png',
      }),
    )
    const [after] = await kit.db
      .select({ status: t.requirement.status })
      .from(t.requirement)
      .where(eq(t.requirement.id, asked.id))
    expect(after?.status).toBe('received')
  })

  it("reads an item's thread and writes in it, never another firm (404)", async () => {
    const asked = await item()
    expect(value(await itemMessages(kit.db, (await julien()).rights, asked.id)).canWrite).toBe(
      false,
    )
    // No request open on it yet: the thread is closed, not the item (409, not 403 or 404).
    expect(
      refusal(await postItemMessage(kit.db, await julien(), asked.id, 'Bonjour')),
    ).toMatchObject({ status: 409 })
    expect(refusal(await itemMessages(kit.db, (await outsider()).rights, asked.id))).toMatchObject({
      status: 404,
    })
  })

  it("reaches no item of an older file, of a person's file or of a group's entity (404)", async () => {
    const julienRights = (await julien()).rights
    // An older file of the company, with an item.
    const OLD = randomUUID()
    await kit.db.insert(t.investorFile).values({ id: OLD, holderId: company.holderId, version: 0 })
    const [older] = await kit.db
      .insert(t.requirement)
      .values({ investorFileId: OLD, kind: 'company_registration' })
      .returning()
    // A person's file the firm follows: Thibault Lescure's own.
    const [own] = await kit.db
      .select({ id: t.investorFile.id })
      .from(t.investorFile)
      .where(and(eq(t.investorFile.holderId, LESCURE), eq(t.investorFile.isCurrent, 'yes')))
    const [personal] = await kit.db
      .insert(t.requirement)
      .values({ investorFileId: own?.id as string, kind: 'identity_document' })
      .returning()
    for (const id of [older?.id, personal?.id] as string[]) {
      expect(refusal(await itemMessages(kit.db, julienRights, id)), id).toMatchObject({
        status: 404,
      })
      expect(refusal(await postItemMessage(kit.db, await julien(), id, 'Bonjour'))).toMatchObject({
        status: 404,
      })
    }
    // The company put in a client group: its items are the team's (INV-61), not the firm's.
    const asked = await item()
    await kit.db
      .update(t.holder)
      .set({ clientGroupId: seedId('organisation', 'lp2-group') })
      .where(eq(t.holder.id, company.holderId))
    const inGroup = refusal(await itemMessages(kit.db, julienRights, asked.id))
    await kit.db
      .update(t.holder)
      .set({ clientGroupId: null })
      .where(eq(t.holder.id, company.holderId))
    expect(inGroup).toMatchObject({ status: 404 })
    await kit.db
      .delete(t.requirement)
      .where(inArray(t.requirement.id, [older?.id, personal?.id] as string[]))
    await kit.db.delete(t.investorFile).where(eq(t.investorFile.id, OLD))
  })

  it("asks no waiver and gives no item to a member: the team's (403, and not offered)", async () => {
    const asked = await item()
    expect(
      refusal(await requestWaiver(kit.db, await julien(), asked.id, 'Non applicable')),
    ).toMatchObject({ status: 403 })
    expect(
      refusal(await assignItem(kit.db, await julien(), asked.id, user('adviser'))),
    ).toMatchObject({ status: 403 })
    const read = value(await getEntityFile(kit.db, (await julien()).rights, of()))
    const can = read.sections.flatMap((s) => s.items.map((i) => i.can))
    expect(can.some((c) => c.waive || c.assign)).toBe(false)
    expect(can.some((c) => c.provide)).toBe(true)
  })
})

describe('#1245 b: « Envoyer à … », the whole file to the legal representative', () => {
  it('invites a representative with no account by E2, granting nothing', async () => {
    await account(new Date('2026-12-01T00:00:00Z'))
    value(await send(await julien()))
    expect(await grantsOn(company.holderId)).toEqual([])
    expect((await lines('file.sent_to_holder')).length).toBe(1)
    const invited = await kit.db
      .select()
      .from(t.invitation)
      .where(
        and(
          eq(t.invitation.holderId, company.holderId),
          eq(t.invitation.kind, 'client_by_adviser'),
        ),
      )
    expect(invited.map((i) => [i.grantRole, i.payload.personId, i.payload.role])).toEqual([
      ['signatory', LESCURE_PERSON, 'legal_representative'],
    ])
    // Rule 9: the demo mailbox or a created account's address only.
    expect(invited[0]?.email.endsWith('@example.test')).toBe(true)
    // Sent again: the invitation that stands is not doubled.
    value(await send(await julien()))
    expect(
      (await kit.db.select().from(t.invitation).where(eq(t.invitation.holderId, company.holderId)))
        .length,
    ).toBe(1)
    await account(null)
  })

  it('refuses another firm (404)', async () => {
    expect(refusal(await send(await outsider()))).toMatchObject({ status: 404 })
  })

  it('grants the representative this company alone, in the send, and tells them', async () => {
    // No grant before the send: the representative reaches nothing of the company.
    const before = await kit.as(REPRESENTATIVE, 'investor')
    expect(refusal(await getEntityFile(kit.db, before.rights, of()))).toMatchObject({
      status: 404,
    })
    const sentBefore = (await lines('file.sent_to_holder')).length

    const sent = value(await send(await julien()))
    expect(sent.fileId).toBe(company.fileId)
    const grants = await grantsOn(company.holderId)
    expect(grants.map((g) => [g.userId, g.scope, g.role, g.grantedBy])).toEqual([
      [REPRESENTATIVE, 'holder', 'signatory', user('adviser')],
    ])
    expect((await lines('file.sent_to_holder')).length).toBe(sentBefore + 1)
    expect((await lines('team.right_changed')).length).toBe(1)
    const told = await kit.db
      .select()
      .from(t.notification)
      .where(
        and(
          eq(t.notification.recipientUserId, REPRESENTATIVE),
          eq(t.notification.subjectId, company.fileId),
        ),
      )
    expect(told.length).toBe(1)
    const [file] = await kit.db
      .select()
      .from(t.investorFile)
      .where(eq(t.investorFile.id, company.fileId))
    expect(file?.status).toBe('draft')
    expect(file?.sentToHolderAt instanceof Date).toBe(true)

    // Sent again: no second grant.
    value(await send(await julien()))
    expect((await grantsOn(company.holderId)).length).toBe(1)
    expect((await lines('team.right_changed')).length).toBe(1)
  })

  it('the grant reaches that company and no other', async () => {
    const rep = await kit.as(REPRESENTATIVE, 'investor')
    value(await getEntityFile(kit.db, rep.rights, of()))
    expect(
      refusal(await getEntityFile(kit.db, rep.rights, { holder: SANTERRE_SAS })),
    ).toMatchObject({ status: 404 })
    expect(refusal(await getEntityFile(kit.db, rep.rights, { holder: LESCURE }))).toMatchObject({
      status: 404,
    })
    // The register of beneficial owners stays the adviser's (step 2's comparison, #1245).
    expect(refusal(await getEntityRegister(kit.db, rep.rights, of()))).toMatchObject({
      status: 404,
    })
    value(await getEntityRegister(kit.db, (await julien()).rights, of()))
  })
})

describe("#1245: the register's representative before compliance decided his powers", () => {
  const link = async () => {
    const [h] = await kit.db
      .select({ org: t.holder.organisationId })
      .from(t.holder)
      .where(eq(t.holder.id, company.holderId))
    const [r] = await kit.db
      .select()
      .from(t.relationship)
      .where(
        and(
          eq(t.relationship.toOrganisationId, h?.org as string),
          eq(t.relationship.type, 'legal_representative'),
        ),
      )
    return r as typeof t.relationship.$inferSelect
  }
  const email = async () =>
    (
      await kit.db
        .select({ email: t.person.email })
        .from(t.person)
        .where(eq(t.person.id, LESCURE_PERSON))
    )[0]?.email as string
  const refusalNow = async () =>
    signatoryRefusal(kit.db, LESCURE_PERSON, company.holderId, await email(), new Date())

  it('reads the company as its file alone until his powers are accepted (404, then allowed)', async () => {
    const options = value(await startOptions(kit.db, (await julien()).rights, company.holderId))
    const first = options.classes.find((c) => c.refused === null)
    const draft = value(
      await createDraft(kit.db, await julien(), {
        holderId: company.holderId,
        shareClassId: first?.shareClassId as string,
      }),
    )
    await kit.db
      .update(t.subscription)
      .set({ status: 'awaiting_signature' })
      .where(eq(t.subscription.id, draft.id))
    const rep = (await kit.as(REPRESENTATIVE, 'investor')).rights
    const target = { kind: 'subscription', id: draft.id } as const
    const onCompany = { kind: 'holder', id: company.holderId } as const
    const gone = { allowed: false, status: 404 }
    // The core on #1245, strict reading: the company's file, its items and its pieces; anything
    // else is not found, as for a stranger (the company itself, its orders, holdings, documents).
    for (const action of [
      'subscription.read',
      'subscription.sign',
      'subscription.cancel',
      'subscription.fill',
    ] as const) {
      expect(await authorize(kit.db, rep, action, target), action).toEqual(gone)
    }
    for (const action of [
      'holder.read',
      'subscription.create',
      'redemption.request',
      'consultation.vote',
    ] as const) {
      expect(await authorize(kit.db, rep, action, onCompany), action).toEqual(gone)
    }
    expect(refusal(await listPositions(kit.db, rep, company.holderId))).toMatchObject({
      status: 404,
    })
    // Nor through « Titulaire : Tout » of Portefeuille, his own book beside it.
    expect(refusal(await listBook(kit.db, rep, [company.holderId]))).toMatchObject({ status: 404 })
    expect(refusal(await listDocuments(kit.db, rep, company.holderId))).toMatchObject({
      status: 404,
    })
    const onFile = { kind: 'investor_file', id: company.fileId } as const
    for (const action of ['file.read', 'file.status', 'file.fill', 'request.answer'] as const) {
      expect((await authorize(kit.db, rep, action, onFile)).allowed, action).toBe(true)
    }
    // His pieces go by `file.fill` on the file; nothing attaches to the company's library or orders.
    expect(await authorize(kit.db, rep, 'document.upload', onCompany)).toEqual(gone)
    expect(await authorize(kit.db, rep, 'document.upload', target)).toEqual(gone)
    expect(await authorize(kit.db, rep, 'request.answer', target)).toEqual(gone)
    // Lists follow: the company is in none of his holder lists, but those of his file.
    const listed = async (action: 'holder.read' | 'file.read') =>
      (
        await kit.db
          .select({ id: t.holder.id })
          .from(t.holder)
          .where(and(eq(t.holder.id, company.holderId), holderScope(rep, action)))
      ).length
    expect([await listed('holder.read'), await listed('file.read')]).toEqual([0, 1])
    expect((await getEntityFile(kit.db, rep, of(), new Date())).ok).toBe(true)

    // Compliance accepts his powers: the ordinary signatory's rights, on the next request.
    const staff = (await kit.middle()).rights.userId
    await kit.db
      .update(t.relationship)
      .set({ status: 'validated', validatedBy: staff, validatedAt: new Date() })
      .where(eq(t.relationship.id, (await link()).id))
    const after = (await kit.as(REPRESENTATIVE, 'investor')).rights
    expect(await authorize(kit.db, after, 'subscription.sign', target)).toEqual({ allowed: true })
    expect((await authorize(kit.db, after, 'holder.read', onCompany)).allowed).toBe(true)
    expect((await listPositions(kit.db, after, company.holderId)).ok).toBe(true)
    expect((await listBook(kit.db, after, [company.holderId])).ok).toBe(true)
    expect((await listDocuments(kit.db, after, company.holderId)).ok).toBe(true)
    await kit.db
      .update(t.relationship)
      .set({ status: 'proposed', validatedBy: null, validatedAt: null })
      .where(eq(t.relationship.id, (await link()).id))
  })

  it('stops passing once the company was approved once', async () => {
    expect(await refusalNow()).toBeNull()
    await kit.db
      .update(t.investorFile)
      .set({ approvedAt: new Date('2026-12-14T09:00:00Z') })
      .where(eq(t.investorFile.id, company.fileId))
    expect(await refusalNow()).toBe('powers_not_accepted')
    await kit.db
      .update(t.investorFile)
      .set({ approvedAt: null })
      .where(eq(t.investorFile.id, company.fileId))
  })

  it('is never an LP entity, nor a person the add did not record from the register', async () => {
    const montclar = seedId('holder', 'montclar-sas')
    expect(await registerRepresentative(kit.db, montclar, new Date())).toBeNull()
    await kit.db
      .delete(t.holderParty)
      .where(
        and(
          eq(t.holderParty.holderId, company.holderId),
          eq(t.holderParty.personId, LESCURE_PERSON),
        ),
      )
    expect(await refusalNow()).toBe('powers_not_accepted')
    await kit.db.insert(t.holderParty).values({
      holderId: company.holderId,
      personId: LESCURE_PERSON,
      role: 'legal_representative',
    })
    expect(await refusalNow()).toBeNull()
  })

  it('is never a link a reading or the team proposed', async () => {
    const l = await link()
    for (const proposedBy of ['reading', 'client']) {
      await kit.db.update(t.relationship).set({ proposedBy }).where(eq(t.relationship.id, l.id))
      expect(await refusalNow()).toBe('powers_not_accepted')
    }
    // Nor an authorised signatory, even the register's.
    await kit.db
      .update(t.relationship)
      .set({ proposedBy: null, type: 'authorised_signatory' })
      .where(eq(t.relationship.id, l.id))
    expect(await refusalNow()).toBe('powers_not_accepted')
    await kit.db
      .update(t.relationship)
      .set({ type: 'legal_representative' })
      .where(eq(t.relationship.id, l.id))
    await kit.db.update(t.relationship).set({ proposedBy: null }).where(eq(t.relationship.id, l.id))
    expect(await refusalNow()).toBeNull()
  })

  it('refuses the send to an account that is not his address, granting nothing more', async () => {
    const [mine] = await kit.db
      .select({ email: t.appUser.email })
      .from(t.appUser)
      .where(eq(t.appUser.id, REPRESENTATIVE))
    await kit.db
      .update(t.appUser)
      .set({ email: 'someone.else@example.test' })
      .where(eq(t.appUser.id, REPRESENTATIVE))
    const grants = (await grantsOn(company.holderId)).length
    expect(refusal(await send(await julien()))).toMatchObject({
      status: 409,
      current: 'not_this_person',
    })
    expect((await grantsOn(company.holderId)).length).toBe(grants)
    await kit.db
      .update(t.appUser)
      .set({ email: mine?.email as string })
      .where(eq(t.appUser.id, REPRESENTATIVE))
  })

  it('loses the grant, and E2 closes, when compliance refuses his power', async () => {
    const [invitation] = await kit.db
      .select()
      .from(t.invitation)
      .where(eq(t.invitation.holderId, company.holderId))
    const row = invitation as typeof t.invitation.$inferSelect
    expect(await invitationState(kit.db, row, new Date())).toBe('open')
    expect((await grantsOn(company.holderId)).length).toBe(1)
    await kit.db
      .update(t.investorFile)
      .set({ status: 'in_review' })
      .where(eq(t.investorFile.id, company.fileId))
    value(
      await refusePower(kit.db, await kit.compliance(), company.fileId, {
        linkId: (await link()).id,
        reason: 'Pouvoirs non établis',
      }),
    )
    expect(await grantsOn(company.holderId)).toEqual([])
    expect((await lines('team.right_ended')).length).toBe(1)
    expect(await invitationState(kit.db, row, new Date())).toBe('closed')
    const rep = await kit.as(REPRESENTATIVE, 'investor')
    expect(refusal(await getEntityFile(kit.db, rep.rights, of()))).toMatchObject({ status: 404 })
  })
  it('loses the grant when his representative role is dropped from the file', async () => {
    const l = await link()
    await kit.db
      .update(t.relationship)
      .set({ status: 'proposed', validatedBy: null, validatedAt: null })
      .where(eq(t.relationship.id, l.id))
    await kit.db
      .update(t.investorFile)
      .set({ status: 'draft' })
      .where(eq(t.investorFile.id, company.fileId))
    value(await send(await julien()))
    expect((await grantsOn(company.holderId)).length).toBe(1)
    const w = await julien()
    await kit.db.transaction((tx) => syncPowers(tx, w, company.holderId, LESCURE_PERSON, []))
    expect(await grantsOn(company.holderId)).toEqual([])
  })
  it('ends with a refused file: the grant revoked, the narrow rule closed', async () => {
    // The register's link again, as the add wrote it.
    const [h] = await kit.db
      .select({ org: t.holder.organisationId })
      .from(t.holder)
      .where(eq(t.holder.id, company.holderId))
    await kit.db.insert(t.relationship).values({
      fromPersonId: LESCURE_PERSON,
      toOrganisationId: h?.org as string,
      type: 'legal_representative',
      startsOn: '2019-05-03',
      status: 'proposed',
    })
    value(await send(await julien()))
    expect((await grantsOn(company.holderId)).length).toBe(1)
    await kit.db
      .update(t.investorFile)
      .set({ status: 'in_review' })
      .where(eq(t.investorFile.id, company.fileId))
    value(
      await rejectFile(kit.db, await kit.compliance(), company.fileId, {
        reason: 'Dossier incomplet',
        sharedReason: SHAREABLE_REASONS_DEFAULT[0]?.en as string,
      }),
    )
    expect(await grantsOn(company.holderId)).toEqual([])
    expect(await refusalNow()).toBe('powers_not_accepted')
  })
})

describe('#1245: the narrow rule from end to end, by the invitation the send issues', () => {
  const LESTRADE = seedId('holder', 'client-lestrade')
  const LESTRADE_PERSON = seedId('person', 'client-lestrade')
  const ADDRESS = 'demo.mailbox+lestrade-patrimoine@example.test'
  const AUTH: AuthConfig = {
    secret: CONFIG.secret,
    portalUrls: {
      investor: CONFIG.investorUrl,
      partner: 'https://partner.example.test',
      backoffice: 'https://backoffice.example.test',
    },
    mailbox: CONFIG.mailbox,
  }
  let held: { holderId: string; fileId: string }
  let formerEmail: string | null
  let formerAccount: string

  beforeAll(async () => {
    held = value(
      await addFirmCompany(kit.db, await julien(), LESTRADE, {
        company: { registration: '900000082' },
        entityKind: 'holding',
      }),
    )
    // Capucine Lestrade with no account yet, at an address of her own (the demo mailbox's).
    const [p] = await kit.db
      .select({ email: t.person.email })
      .from(t.person)
      .where(eq(t.person.id, LESTRADE_PERSON))
    formerEmail = p?.email ?? null
    await kit.db.update(t.person).set({ email: ADDRESS }).where(eq(t.person.id, LESTRADE_PERSON))
    const [a] = await kit.db
      .select({ id: t.appUser.id })
      .from(t.appUser)
      .where(and(eq(t.appUser.personId, LESTRADE_PERSON), eq(t.appUser.audience, 'investor')))
    formerAccount = a?.id as string
    await kit.db
      .update(t.appUser)
      .set({ disabledAt: new Date('2026-12-01T00:00:00Z') })
      .where(eq(t.appUser.id, formerAccount))
  })
  afterAll(async () => {
    await kit.db
      .update(t.person)
      .set({ email: formerEmail })
      .where(eq(t.person.id, LESTRADE_PERSON))
    await kit.db.update(t.appUser).set({ disabledAt: null }).where(eq(t.appUser.id, formerAccount))
  })

  it('is accepted by a new account through the same accept, which reads the company as its file alone', async () => {
    value(await sendEntityFileToHolder(kit.db, await julien(), CONFIG, held.holderId))
    expect(await grantsOn(held.holderId)).toEqual([])
    const [mail] = await kit.db
      .select()
      .from(t.outboxMessage)
      .where(
        and(
          eq(t.outboxMessage.recipientAddress, ADDRESS),
          sql`${t.outboxMessage.template} like 'invitation.%'`,
        ),
      )
      .orderBy(desc(t.outboxMessage.createdAt))
      .limit(1)
    const { link } = unseal(CONFIG.secret, mail?.params.sealed as string) as { link: string }
    const token = new URL(link).searchParams.get('token') as string

    expect(
      await requestCode(kit.db, AUTH, {
        audience: 'investor',
        email: ADDRESS,
        ip: '198.51.100.245',
        invitation: token,
      }),
    ).toEqual({ status: 'sent' })
    const [code] = await kit.db
      .select()
      .from(t.outboxMessage)
      .where(
        and(
          eq(t.outboxMessage.recipientAddress, ADDRESS),
          eq(t.outboxMessage.template, 'sign-in.investor'),
        ),
      )
      .orderBy(desc(t.outboxMessage.createdAt))
      .limit(1)
    const opened = await verifyCode(kit.db, AUTH, {
      audience: 'investor',
      email: ADDRESS,
      code: (unseal(CONFIG.secret, code?.params.sealed as string) as { code: string }).code,
    })
    if (opened.status !== 'opened') throw new Error(opened.status)
    expect(opened.userId).not.toBe(formerAccount)
    const session = () =>
      loadRights(kit.db, { sessionId: 'test', userId: opened.userId, audience: 'investor' })
    value(await accept(kit.db, writer(await session()), CONFIG, { token }))

    // The same accept wrote the holder's signatory grant, under the narrow rule.
    expect((await grantsOn(held.holderId)).map((g) => [g.userId, g.role])).toEqual([
      [opened.userId, 'signatory'],
    ])
    const rights = await session()
    expect(rights.grants.find((g) => g.targetId === held.holderId)?.early).toBe(true)
    expect((await getEntityFile(kit.db, rights, { holder: held.holderId })).ok).toBe(true)
    expect(
      (await authorize(kit.db, rights, 'file.fill', { kind: 'investor_file', id: held.fileId }))
        .allowed,
    ).toBe(true)
    const onCompany = { kind: 'holder', id: held.holderId } as const
    for (const action of ['holder.read', 'subscription.create', 'consultation.vote'] as const) {
      expect(await authorize(kit.db, rights, action, onCompany), action).toEqual({
        allowed: false,
        status: 404,
      })
    }
    expect(refusal(await listPositions(kit.db, rights, held.holderId))).toMatchObject({
      status: 404,
    })
    expect(refusal(await listDocuments(kit.db, rights, held.holderId))).toMatchObject({
      status: 404,
    })
    // Her own holding is not reached by the company's grant either.
    expect(
      await authorize(kit.db, rights, 'holder.read', { kind: 'holder', id: LESTRADE }),
    ).toEqual({ allowed: false, status: 404 })
  })
})
