import { and, eq, inArray, isNull, notInArray } from 'drizzle-orm'
import { afterAll, beforeAll, describe, expect, it } from 'vitest'
import * as t from '../db/schema'
import { deleteDocument } from '../documents/service'
import { seedId } from '../seed/ids'
import { type Kit, openKit, PEOPLE, refusal, user, value } from '../test-kit'
import { confirmTaxStatus, getEntityTax } from './entity-tax'
import {
  cancelEntityEdit,
  confirmEntityCard,
  getEntityUpdate,
  openEntityUpdate,
  saveEntityEdit,
  startEntityEdit,
} from './entity-update-service'
import { FUNDS_EVIDENCE, FUNDS_RIB } from './funds-pending'

/**
 * INV-71's « Modifier » on a file 1vest approved (D1 (suite) v61 4): the section it accepted
 * opens to the team, a cancel or a confirmation gives 1vest's decision back, and a cancel puts
 * back only what the team wrote, never another entity's links nor 1vest's own.
 * SC Montclar Patrimoine's file, approved, its funds' items accepted.
 */
let kit: Kit
beforeAll(async () => {
  kit = await openKit()
}, 180_000)
afterAll(async () => kit?.close())

const SC = seedId('holder', 'montclar-sc')
const VIE = seedId('holder', 'lp2-vie')
const HUGUES = user('montclar-hugues')
const hugues = () => kit.as(HUGUES, 'investor')
const DECIDED_AT = new Date('2026-11-20T10:00:00.000Z')

async function scFile() {
  const [file] = await kit.db
    .select()
    .from(t.investorFile)
    .where(and(eq(t.investorFile.holderId, SC), eq(t.investorFile.isCurrent, 'yes')))
  if (!file) throw new Error('no file')
  return file
}

async function organisationOf(holderId: string) {
  const [h] = await kit.db
    .select({ organisationId: t.holder.organisationId })
    .from(t.holder)
    .where(eq(t.holder.id, holderId))
  if (!h?.organisationId) throw new Error(`no organisation for ${holderId}`)
  return h.organisationId
}

const fundsItems = async () =>
  (
    await kit.db
      .select()
      .from(t.requirement)
      .where(eq(t.requirement.investorFileId, (await scFile()).id))
  )
    .filter((r) => r.kind === FUNDS_EVIDENCE || r.kind === FUNDS_RIB)
    .map((r) => ({ kind: r.kind, status: r.status, decidedBy: r.decidedBy, at: r.decidedAt }))
    .sort((a, b) => a.kind.localeCompare(b.kind))

const ACCEPTED = [FUNDS_RIB, FUNDS_EVIDENCE]
  .sort()
  .map((kind) => ({ kind, status: 'accepted', decidedBy: PEOPLE.compliance, at: DECIDED_AT }))

const read = async () =>
  value(await getEntityUpdate(kit.db, await kit.rights(HUGUES, 'investor'), SC))
const cardOf = async (key: string) => {
  const card = (await read()).cards.find((c) => c.key === key)
  if (!card) throw new Error(`no card ${key}`)
  return card
}

describe('INV-71 « Modifier » on a section 1vest accepted', () => {
  it('opens no change on a file whose update is not open', async () => {
    const file = await scFile()
    await kit.db
      .update(t.investorFile)
      .set({ status: 'approved' })
      .where(eq(t.investorFile.id, file.id))
    await kit.db.insert(t.requirement).values(
      [FUNDS_EVIDENCE, FUNDS_RIB].map((kind) => ({
        investorFileId: file.id,
        kind,
        status: 'accepted' as const,
        decidedBy: PEOPLE.compliance,
        decidedAt: DECIDED_AT,
      })),
    )
    expect(
      refusal(await startEntityEdit(kit.db, await hugues(), SC, 'funds_and_account')),
    ).toMatchObject({
      status: 409,
      error: 'wrong_status',
    })
    expect(await kit.db.select().from(t.entityUpdateEdit)).toEqual([])
  })

  it('reopens the accepted items, which a cancel gives back decided as they were', async () => {
    const file = await scFile()
    await kit.db.insert(t.requirement).values({
      investorFileId: file.id,
      kind: 'tax_self_certification',
      status: 'accepted',
      decidedBy: PEOPLE.compliance,
      decidedAt: DECIDED_AT,
    })
    value(await openEntityUpdate(kit.db, await hugues(), SC))
    const taxEdit = async () =>
      value(await getEntityTax(kit.db, await kit.rights(HUGUES, 'investor'), { holder: SC })).can
        .edit
    // Accepted, the section is read, not changed (`saveEntityTax`).
    expect(await taxEdit()).toBe(false)
    value(await startEntityEdit(kit.db, await hugues(), SC, 'tax'))
    expect(await taxEdit()).toBe(true)
    value(await startEntityEdit(kit.db, await hugues(), SC, 'funds_and_account'))
    expect((await fundsItems()).map((i) => [i.status, i.decidedBy])).toEqual([
      ['received', null],
      ['received', null],
    ])
    // Reopened, nothing is changed yet: the cards are not in progress.
    expect((await cardOf('funds_and_account')).state).toBe('to_confirm')
    expect((await cardOf('tax')).state).toBe('to_confirm')
    value(await cancelEntityEdit(kit.db, await hugues(), SC, 'funds_and_account'))
    value(await cancelEntityEdit(kit.db, await hugues(), SC, 'tax'))
    expect(await fundsItems()).toEqual(ACCEPTED)
    expect(await taxEdit()).toBe(false)
  })

  it('takes away the pieces the team filed during a change cancelled (4 f)', async () => {
    const file = await scFile()
    value(await startEntityEdit(kit.db, await hugues(), SC, 'funds_and_account'))
    const piece = async (personId: string | null) => {
      const [doc] = await kit.db
        .insert(t.document)
        .values({
          class: 'kyc',
          category: personId ? 'identity_document' : 'bank_statement_header',
          title: 'Pièce de la modification',
          holderId: SC,
          investorFileId: file.id,
          personId,
          visibility: 'staff_only',
          storageKey: `test/${personId ?? 'rib'}-${Date.now()}`,
          mimeType: 'application/pdf',
          sizeBytes: 1,
          sha256: '0'.repeat(64),
          source: 'in_app',
          uploadedBy: HUGUES,
        })
        .returning({ id: t.document.id })
      if (!doc) throw new Error('no document')
      return doc.id
    }
    const rib = await piece(null)
    await kit.db
      .update(t.requirement)
      .set({ documentId: rib })
      .where(and(eq(t.requirement.investorFileId, file.id), eq(t.requirement.kind, FUNDS_RIB)))
    expect((await cardOf('funds_and_account')).state).toBe('in_progress')
    value(await cancelEntityEdit(kit.db, await hugues(), SC, 'funds_and_account'))
    const gone = async (id: string) =>
      (
        await kit.db
          .select({ deletedAt: t.document.deletedAt })
          .from(t.document)
          .where(eq(t.document.id, id))
      )[0]?.deletedAt !== null
    expect(await gone(rib)).toBe(true)
    expect(await fundsItems()).toEqual(ACCEPTED)
    // A person's piece, on « Personnes ».
    const [person] = await kit.db
      .insert(t.filePerson)
      .values({ investorFileId: file.id, personId: seedId('person', 'montclar-hugues') })
      .onConflictDoNothing()
      .returning({ personId: t.filePerson.personId })
    if (!person) throw new Error('no person on the file')
    value(await startEntityEdit(kit.db, await hugues(), SC, 'people'))
    const id = await piece(person.personId)
    // Meanwhile the register gives the person, whom the team did not add, another name: a row
    // other files share, never the team's to put back.
    await kit.db
      .update(t.person)
      .set({ lastName: 'Montclar-Registre' })
      .where(eq(t.person.id, person.personId))
    expect((await cardOf('people')).state).toBe('in_progress')
    value(await cancelEntityEdit(kit.db, await hugues(), SC, 'people'))
    expect(await gone(id)).toBe(true)
    const [named] = await kit.db
      .select({ lastName: t.person.lastName })
      .from(t.person)
      .where(eq(t.person.id, person.personId))
    expect(named?.lastName).toBe('Montclar-Registre')
    expect((await cardOf('people')).state).toBe('to_confirm')
  })

  it('gives the decision back when the card is confirmed after a change that changed nothing', async () => {
    value(await startEntityEdit(kit.db, await hugues(), SC, 'funds_and_account'))
    expect((await fundsItems())[0]?.status).toBe('received')
    value(await confirmEntityCard(kit.db, await hugues(), SC, 'funds_and_account'))
    expect(await fundsItems()).toEqual(ACCEPTED)
    expect((await cardOf('funds_and_account')).state).toBe('confirmed')
    expect(
      await kit.db
        .select({ id: t.entityUpdateEdit.id })
        .from(t.entityUpdateEdit)
        .where(isNull(t.entityUpdateEdit.closedAt)),
    ).toEqual([])
  })

  it('reads no change on « Personnes » and « Détention et contrôle » opened and left as they are', async () => {
    for (const card of ['people', 'ownership', 'identity', 'tax']) {
      value(await startEntityEdit(kit.db, await hugues(), SC, card))
      const now = await cardOf(card)
      expect([card, now.state, now.edit?.changes]).toEqual([card, 'to_confirm', []])
      value(await cancelEntityEdit(kit.db, await hugues(), SC, card))
    }
  })

  it('closes a change an earlier update left open, and opens its own', async () => {
    const file = await scFile()
    const { userId } = await kit.rights(HUGUES, 'investor')
    const [left] = await kit.db
      .insert(t.entityUpdateEdit)
      .values({
        investorFileId: file.id,
        card: 'identity',
        startedBy: userId,
        startedAt: DECIDED_AT,
        snapshot: {},
      })
      .returning({ id: t.entityUpdateEdit.id })
    value(await startEntityEdit(kit.db, await hugues(), SC, 'identity'))
    const open = await kit.db
      .select({ id: t.entityUpdateEdit.id })
      .from(t.entityUpdateEdit)
      .where(isNull(t.entityUpdateEdit.closedAt))
    expect(open.length).toBe(1)
    expect(open.some((e) => e.id === left?.id)).toBe(false)
    value(await cancelEntityEdit(kit.db, await hugues(), SC, 'identity'))
  })

  it('refuses « Enregistrer » while the section owes an item, then gives the decisions back', async () => {
    const file = await scFile()
    const [statutes] = await kit.db
      .insert(t.requirement)
      .values({
        investorFileId: file.id,
        kind: 'articles_of_association',
        status: 'accepted',
        decidedBy: PEOPLE.compliance,
        decidedAt: DECIDED_AT,
      })
      .returning({ id: t.requirement.id })
    value(await startEntityEdit(kit.db, await hugues(), SC, 'identity'))
    const [item] = await kit.db
      .insert(t.requirement)
      .values({ investorFileId: file.id, kind: 'registration_extract', status: 'requested' })
      .returning({ id: t.requirement.id })
    // A change the save would keep: the edit's own block, a new version of the identity.
    const [block] = await kit.db
      .select()
      .from(t.fileBlock)
      .where(
        and(
          eq(t.fileBlock.investorFileId, file.id),
          eq(t.fileBlock.kind, 'identity'),
          isNull(t.fileBlock.supersededAt),
        ),
      )
    if (block) {
      await kit.db
        .update(t.fileBlock)
        .set({ supersededAt: new Date() })
        .where(eq(t.fileBlock.id, block.id))
      await kit.db.insert(t.fileBlock).values({
        investorFileId: file.id,
        kind: 'identity',
        version: block.version + 1,
        data: { ...(block.data as Record<string, unknown>), purpose: 'Une autre activité' },
        status: 'pending_validation',
        source: 'holder',
        enteredBy: HUGUES,
      })
    }
    expect((await cardOf('identity')).state).toBe('in_progress')
    expect(refusal(await saveEntityEdit(kit.db, await hugues(), SC, 'identity'))).toMatchObject({
      status: 409,
      gate: 'answers_missing',
    })
    if (item) await kit.db.delete(t.requirement).where(eq(t.requirement.id, item.id))
    value(await saveEntityEdit(kit.db, await hugues(), SC, 'identity'))
    expect((await cardOf('identity')).state).toBe('changed')
    // The statutes, their piece the same, take 1vest's decision back; the change goes for review.
    const [after] = await kit.db
      .select({
        status: t.requirement.status,
        by: t.requirement.decidedBy,
        at: t.requirement.decidedAt,
      })
      .from(t.requirement)
      .where(eq(t.requirement.id, statutes?.id ?? ''))
    expect(after).toEqual({ status: 'accepted', by: PEOPLE.compliance, at: DECIDED_AT })
  })

  it("puts back the team's own links alone: another entity's and 1vest's stay", async () => {
    const sc = await organisationOf(SC)
    const vie = await organisationOf(VIE)
    const holders = (
      await kit.db.select({ organisationId: t.holder.organisationId }).from(t.holder)
    ).flatMap((h) => (h.organisationId ? [h.organisationId] : []))
    const [outside] = await kit.db
      .select({ id: t.organisation.id })
      .from(t.organisation)
      .where(notInArray(t.organisation.id, holders))
      .limit(1)
    if (!outside) throw new Error('no organisation outside the holders')
    // Quercine Vie holds 30 % of the SC; an owner of Quercine Vie is Quercine Vie's own file's.
    const [held] = await kit.db
      .insert(t.relationship)
      .values({
        fromOrganisationId: vie,
        toOrganisationId: sc,
        type: 'owns_capital',
        percentageBp: 3000,
        status: 'proposed',
        proposedBy: 'reading',
      })
      .returning({ id: t.relationship.id })
    const [above] = await kit.db
      .insert(t.relationship)
      .values({
        fromOrganisationId: outside.id,
        toOrganisationId: vie,
        type: 'owns_capital',
        percentageBp: 5000,
        status: 'proposed',
        proposedBy: 'reading',
      })
      .returning({ id: t.relationship.id })
    value(await startEntityEdit(kit.db, await hugues(), SC, 'ownership'))
    // 1vest decides on the SC's link and on Quercine Vie's, and the staff adds one to the SC:
    // none is the team's.
    await kit.db
      .update(t.relationship)
      .set({ status: 'validated', validatedBy: PEOPLE.compliance, validatedAt: new Date() })
      .where(inArray(t.relationship.id, [held?.id ?? '', above?.id ?? '']))
    const [staff] = await kit.db
      .insert(t.relationship)
      .values({
        fromOrganisationId: outside.id,
        toOrganisationId: sc,
        type: 'owns_capital',
        percentageBp: 1000,
        status: 'proposed',
        proposedBy: 'staff',
      })
      .returning({ id: t.relationship.id })
    // Quercine Vie's own team declares an owner of Quercine Vie: its file's, not the SC's.
    const [theirs] = await kit.db
      .insert(t.relationship)
      .values({
        fromOrganisationId: outside.id,
        toOrganisationId: vie,
        type: 'owns_capital',
        percentageBp: 2000,
        status: 'declared',
        proposedBy: 'client',
        declaredBy: PEOPLE.client,
        declaredAt: new Date(),
      })
      .returning({ id: t.relationship.id })
    expect((await cardOf('ownership')).state).toBe('to_confirm')
    value(await cancelEntityEdit(kit.db, await hugues(), SC, 'ownership'))
    const kept = await kit.db
      .select({ id: t.relationship.id, status: t.relationship.status })
      .from(t.relationship)
    expect(kept).toEqual(
      expect.arrayContaining([
        { id: held?.id, status: 'validated' },
        { id: above?.id, status: 'validated' },
        { id: staff?.id, status: 'proposed' },
        { id: theirs?.id, status: 'declared' },
      ]),
    )
  })

  it("leaves the staff's own gestures: a piece it withdrew, a piece it filed (BO-70)", async () => {
    const file = await scFile()
    const doc = async (by: string) => {
      const [d] = await kit.db
        .insert(t.document)
        .values({
          class: 'kyc',
          category: 'bank_statement_header',
          title: 'RIB',
          holderId: SC,
          investorFileId: file.id,
          visibility: 'staff_only',
          storageKey: `test/staff-${by}-${Date.now()}`,
          mimeType: 'application/pdf',
          sizeBytes: 1,
          sha256: '0'.repeat(64),
          source: 'in_app',
          uploadedBy: by,
        })
        .returning({ id: t.document.id })
      if (!d) throw new Error('no document')
      return d.id
    }
    const rib = (
      await kit.db
        .select()
        .from(t.requirement)
        .where(and(eq(t.requirement.investorFileId, file.id), eq(t.requirement.kind, FUNDS_RIB)))
    )[0]
    if (!rib) throw new Error('no RIB item')
    const first = await doc(HUGUES)
    await kit.db
      .update(t.requirement)
      .set({ documentId: first })
      .where(eq(t.requirement.id, rib.id))
    value(await startEntityEdit(kit.db, await hugues(), SC, 'funds_and_account'))
    // The middle office withdraws the RIB filed by mistake, then files the right one.
    value(await deleteDocument(kit.db, await kit.middle(), first, 'Déposé par erreur'))
    const staff = await doc(PEOPLE.middle)
    await kit.db
      .update(t.requirement)
      .set({ documentId: staff })
      .where(eq(t.requirement.id, rib.id))
    value(await cancelEntityEdit(kit.db, await hugues(), SC, 'funds_and_account'))
    const [withdrawn] = await kit.db
      .select({ deletedAt: t.document.deletedAt })
      .from(t.document)
      .where(eq(t.document.id, first))
    expect(withdrawn?.deletedAt).not.toBeNull()
    const [kept] = await kit.db
      .select({ documentId: t.requirement.documentId, deletedAt: t.document.deletedAt })
      .from(t.requirement)
      .innerJoin(t.document, eq(t.document.id, t.requirement.documentId))
      .where(eq(t.requirement.id, rib.id))
    expect(kept).toEqual({ documentId: staff, deletedAt: null })
  })

  it('keeps the people reviewed again when a person changed, their piece the same', async () => {
    const file = await scFile()
    const [item] = await kit.db
      .insert(t.requirement)
      .values({
        investorFileId: file.id,
        kind: 'people_identity_documents',
        status: 'accepted',
        decidedBy: PEOPLE.compliance,
        decidedAt: DECIDED_AT,
      })
      .returning({ id: t.requirement.id })
    value(await startEntityEdit(kit.db, await hugues(), SC, 'people'))
    await kit.db
      .update(t.filePerson)
      .set({ entityFunction: 'Gérant associé' })
      .where(eq(t.filePerson.investorFileId, file.id))
    expect((await cardOf('people')).state).toBe('in_progress')
    value(await saveEntityEdit(kit.db, await hugues(), SC, 'people'))
    const [after] = await kit.db
      .select({ status: t.requirement.status, by: t.requirement.decidedBy })
      .from(t.requirement)
      .where(eq(t.requirement.id, item?.id ?? ''))
    expect(after).toEqual({ status: 'received', by: null })
  })

  it('names an IBAN read on the new RIB as read there (4 a)', async () => {
    const file = await scFile()
    value(await startEntityEdit(kit.db, await hugues(), SC, 'funds_and_account'))
    const [rib] = await kit.db
      .insert(t.document)
      .values({
        class: 'kyc',
        category: 'bank_statement_header',
        title: 'RIB',
        holderId: SC,
        investorFileId: file.id,
        visibility: 'staff_only',
        storageKey: `test/rib-read-${Date.now()}`,
        mimeType: 'application/pdf',
        sizeBytes: 1,
        sha256: '0'.repeat(64),
        source: 'in_app',
        uploadedBy: HUGUES,
        // As the reading gives it, spaced.
        ribRead: {
          iban: 'FR76 3000 6000 0112 3456 7890 189',
          accountHolder: 'SC Montclar Patrimoine',
        },
      })
      .returning({ id: t.document.id })
    const [now] = await kit.db
      .select()
      .from(t.fileBlock)
      .where(
        and(
          eq(t.fileBlock.investorFileId, file.id),
          eq(t.fileBlock.kind, 'bank_details'),
          isNull(t.fileBlock.supersededAt),
        ),
      )
    if (now)
      await kit.db
        .update(t.fileBlock)
        .set({ supersededAt: new Date() })
        .where(eq(t.fileBlock.id, now.id))
    // « Accepter » the IBAN read: the block keeps it compacted, with the RIB's id.
    await kit.db.insert(t.fileBlock).values({
      investorFileId: file.id,
      kind: 'bank_details',
      version: (now?.version ?? 0) + 1,
      data: {
        ...((now?.data as Record<string, unknown>) ?? {}),
        documentId: rib?.id,
        iban: 'FR7630006000011234567890189',
      },
      status: 'pending_validation',
      source: 'holder',
      enteredBy: HUGUES,
    })
    expect((await cardOf('funds_and_account')).edit?.changes).toEqual([
      { kind: 'field', block: 'bank_details', field: 'iban', readOnNew: true },
    ])
    value(await cancelEntityEdit(kit.db, await hugues(), SC, 'funds_and_account'))
  })

  it('lets the team write in its overdue file from the update (`restricted`, #1224 point 1)', async () => {
    const file = await scFile()
    await kit.db
      .update(t.investorFile)
      .set({ status: 'restricted' })
      .where(eq(t.investorFile.id, file.id))
    value(await startEntityEdit(kit.db, await hugues(), SC, 'tax'))
    // The tax section's write, behind its file gate (`TEAM_OPEN`).
    value(await confirmTaxStatus(kit.db, await hugues(), { holder: SC }, false))
    value(await cancelEntityEdit(kit.db, await hugues(), SC, 'tax'))
  })
})
