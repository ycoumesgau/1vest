import { and, desc, eq, inArray, isNull } from 'drizzle-orm'
import { afterAll, beforeAll, describe, expect, it } from 'vitest'
import * as t from '../db/schema'
import { seedId } from '../seed/ids'
import { type Kit, openKit, PEOPLE, refusal, user, value } from '../test-kit'
import { record } from '../write'
import { actOnOwnershipLink, getEntityOwnership } from './entity-ownership'
import { EDIT_CANCELLED, EDIT_SAVED, EDIT_STARTED } from './entity-update-edit'
import {
  cancelEntityEdit,
  confirmEntityCard,
  getEntityUpdate,
  openEntityUpdate,
  requestEntityUpdateCode,
  saveEntityEdit,
  startEntityEdit,
} from './entity-update-service'
import { ACCOUNT_SAVED } from './funds-pending'

/**
 * INV-71, a card of the update changed from its section (D1 (suite) v61 4 a-f): « Modifier »
 * keeps the section as it stands, what is written there makes the card « Modification en
 * cours », « Enregistrer » makes it « Modifié », « Annuler la modification » puts the section back.
 * SC Montclar Patrimoine's file, its update opened by Hugues Montclar.
 */
let kit: Kit
beforeAll(async () => {
  kit = await openKit()
}, 180_000)
afterAll(async () => kit?.close())

const SC = seedId('holder', 'montclar-sc')
const HUGUES = user('montclar-hugues')
const NADEGE = user('montclar-nadege')
const hugues = (now?: Date) => kit.as(HUGUES, 'investor', now)

async function scFile() {
  const [file] = await kit.db
    .select()
    .from(t.investorFile)
    .where(and(eq(t.investorFile.holderId, SC), eq(t.investorFile.isCurrent, 'yes')))
  if (!file) throw new Error('no file')
  return file
}

async function scOrganisation() {
  const [h] = await kit.db
    .select({ organisationId: t.holder.organisationId })
    .from(t.holder)
    .where(eq(t.holder.id, SC))
  if (!h?.organisationId) throw new Error('no organisation')
  return h.organisationId
}

const read = async () =>
  value(await getEntityUpdate(kit.db, await kit.rights(HUGUES, 'investor'), SC))
const cardOf = async (key: string) => {
  const card = (await read()).cards.find((c) => c.key === key)
  if (!card) throw new Error(`no card ${key}`)
  return card
}

async function currentBlock(kind: 'bank_details' | 'tax_residence') {
  const file = await scFile()
  const [b] = await kit.db
    .select()
    .from(t.fileBlock)
    .where(
      and(
        eq(t.fileBlock.investorFileId, file.id),
        eq(t.fileBlock.kind, kind),
        isNull(t.fileBlock.supersededAt),
      ),
    )
    .orderBy(desc(t.fileBlock.version))
  return b ?? null
}

/** The team writes a new account in « Compte de l'entité », as `setEntityAccount` does. */
async function writeAccount(iban: string) {
  const file = await scFile()
  const now = await currentBlock('bank_details')
  const w = await hugues()
  await kit.db.transaction(async (tx) => {
    if (now)
      await tx.update(t.fileBlock).set({ supersededAt: w.now }).where(eq(t.fileBlock.id, now.id))
    await tx.insert(t.fileBlock).values({
      investorFileId: file.id,
      kind: 'bank_details',
      version: (now?.version ?? 0) + 1,
      data: { ...((now?.data as Record<string, unknown>) ?? {}), iban },
      status: 'pending_validation',
      source: 'holder',
      enteredBy: HUGUES,
      createdAt: w.now,
    })
    await record(tx, w, {
      subjectType: 'investor_file',
      subjectId: file.id,
      holderId: SC,
      action: ACCOUNT_SAVED,
      after: { kind: 'bank_details', what: 'typed' },
    })
  })
}

const NEW_IBAN = 'FR7630006000011234567890189'

describe('INV-71 a card changed from its section', () => {
  let before: { id: string; data: unknown } | null = null

  it('opens the update, then the change of a card, for the team alone', async () => {
    const file = await scFile()
    await kit.db
      .update(t.filePerson)
      .set({ idDocument: null })
      .where(eq(t.filePerson.investorFileId, file.id))
    value(await openEntityUpdate(kit.db, await hugues(), SC))
    // Outside the group: as a missing entity; a reader who may not fill the file: 403.
    expect(
      refusal(await startEntityEdit(kit.db, await kit.client(), SC, 'funds_and_account')),
    ).toMatchObject({ status: 404 })
    expect(
      refusal(
        await startEntityEdit(kit.db, await kit.as(NADEGE, 'investor'), SC, 'funds_and_account'),
      ),
    ).toMatchObject({ status: 403 })
    expect(refusal(await startEntityEdit(kit.db, await hugues(), SC, 'nothing'))).toMatchObject({
      status: 404,
    })
    const bank = await currentBlock('bank_details')
    before = bank ? { id: bank.id, data: bank.data } : null
    const opened = value(await startEntityEdit(kit.db, await hugues(), SC, 'funds_and_account'))
    const card = opened.cards.find((c) => c.key === 'funds_and_account')
    // Opened, nothing changed yet: the card is as it was (4 b), its change named.
    expect(card).toMatchObject({ state: 'to_confirm', edit: { byYou: true, changes: [] } })
    // « Reprendre »: the change already open is answered as it is, one line only.
    value(await startEntityEdit(kit.db, await hugues(), SC, 'funds_and_account'))
    const lines = await kit.db
      .select({ id: t.timelineEvent.id })
      .from(t.timelineEvent)
      .where(and(eq(t.timelineEvent.holderId, SC), eq(t.timelineEvent.action, EDIT_STARTED)))
    expect(lines).toHaveLength(1)
  })

  it('saves nothing unchanged (4 b)', async () => {
    expect(
      refusal(await saveEntityEdit(kit.db, await hugues(), SC, 'funds_and_account')),
    ).toMatchObject({ status: 409, gate: 'nothing_changed' })
    // A card without a change open has nothing to save nor to cancel.
    expect(refusal(await saveEntityEdit(kit.db, await hugues(), SC, 'tax'))).toMatchObject({
      status: 409,
      gate: 'no_change',
    })
    expect(refusal(await cancelEntityEdit(kit.db, await hugues(), SC, 'tax'))).toMatchObject({
      status: 409,
      gate: 'no_change',
    })
  })

  it('is in progress once its section changed, shows the account as it was, holds the send (4 e)', async () => {
    await writeAccount(NEW_IBAN)
    const card = await cardOf('funds_and_account')
    expect(card.state).toBe('in_progress')
    expect(card.edit?.changes).toEqual([
      { kind: 'field', block: 'bank_details', field: 'iban', readOnNew: false },
    ])
    // The card shows the account 1vest knows until the change is saved (« avec le compte actuel »).
    const was = ((before?.data ?? {}) as { iban?: string }).iban ?? null
    expect(card.summary).toEqual({ card: 'funds_and_account', iban: was })
    // Confirmed as it stands while changed: refused; the update cannot go.
    expect(
      refusal(await confirmEntityCard(kit.db, await hugues(), SC, 'funds_and_account')),
    ).toMatchObject({ status: 409, gate: 'in_progress' })
    for (const key of ['identity', 'ownership', 'people', 'tax'])
      value(await confirmEntityCard(kit.db, await hugues(), SC, key))
    expect((await read()).canSend).toBe(false)
    expect(
      refusal(await requestEntityUpdateCode(kit.db, await hugues(), SC, 'test-secret')),
    ).toMatchObject({ status: 409, gate: 'cards_to_confirm' })
  })

  it('cancels the change: the account back as it was, the card as before (4 f)', async () => {
    const done = value(await cancelEntityEdit(kit.db, await hugues(), SC, 'funds_and_account'))
    const card = done.cards.find((c) => c.key === 'funds_and_account')
    // The write inside the cancelled change is not a change of the card.
    expect(card).toMatchObject({ state: 'to_confirm', edit: null })
    const now = await currentBlock('bank_details')
    expect(now?.data).toEqual(before?.data)
    expect(now?.id).not.toBe(before?.id)
    const [line] = await kit.db
      .select({ after: t.timelineEvent.after })
      .from(t.timelineEvent)
      .where(and(eq(t.timelineEvent.holderId, SC), eq(t.timelineEvent.action, EDIT_CANCELLED)))
    expect(line?.after).toEqual({ section: 'funds_and_account' })
  })

  it('saves a change: the card « Modifié », the update free to go (4 d)', async () => {
    value(await startEntityEdit(kit.db, await hugues(), SC, 'funds_and_account'))
    await writeAccount(NEW_IBAN)
    const saved = value(await saveEntityEdit(kit.db, await hugues(), SC, 'funds_and_account'))
    const card = saved.cards.find((c) => c.key === 'funds_and_account')
    expect(card).toMatchObject({
      state: 'changed',
      byYou: true,
      edit: null,
      summary: { card: 'funds_and_account', iban: NEW_IBAN },
    })
    expect(saved.canSend).toBe(true)
    const [line] = await kit.db
      .select({ after: t.timelineEvent.after })
      .from(t.timelineEvent)
      .where(and(eq(t.timelineEvent.holderId, SC), eq(t.timelineEvent.action, EDIT_SAVED)))
    expect(line?.after).toEqual({ section: 'funds_and_account', changes: 1 })
    // A cancel after the save has nothing left to undo.
    expect(
      refusal(await cancelEntityEdit(kit.db, await hugues(), SC, 'funds_and_account')),
    ).toMatchObject({ status: 409, gate: 'no_change' })
  })

  it('puts the people back: names, cards, a person added and a power given', async () => {
    const file = await scFile()
    const org = await scOrganisation()
    // Hugues Montclar's card on the file, as the team wrote it before the update.
    const [kept] = await kit.db
      .insert(t.filePerson)
      .values({
        investorFileId: file.id,
        personId: seedId('person', 'montclar-hugues'),
        entityFunction: 'Gérant',
        addedBy: HUGUES,
        addedAt: new Date('2026-11-01T09:00:00.000Z'),
      })
      .onConflictDoUpdate({
        target: [t.filePerson.investorFileId, t.filePerson.personId],
        // Added by the team: its name is the team's to correct (point 9).
        set: {
          entityFunction: 'Gérant',
          addedBy: HUGUES,
          addedAt: new Date('2026-11-01T09:00:00.000Z'),
        },
      })
      .returning()
    if (!kept) throw new Error('no person on the file')
    const [name] = await kit.db.select().from(t.person).where(eq(t.person.id, kept.personId))
    value(await startEntityEdit(kit.db, await hugues(), SC, 'people'))
    // The team corrects a name, the person's function, adds a person with a power.
    await kit.db
      .update(t.person)
      .set({ lastName: 'Autrement' })
      .where(eq(t.person.id, kept.personId))
    await kit.db
      .update(t.filePerson)
      .set({ entityFunction: 'Gérante' })
      .where(eq(t.filePerson.id, kept.id))
    const [added] = await kit.db
      .insert(t.person)
      .values({ firstNames: 'Inès', lastName: 'Ajoutée' })
      .returning({ id: t.person.id })
    if (!added) throw new Error('no person')
    await kit.db.insert(t.filePerson).values({
      investorFileId: file.id,
      personId: added.id,
      addedBy: HUGUES,
      addedAt: new Date(),
      roles: ['signatory'],
    })
    await kit.db.insert(t.relationship).values({
      fromPersonId: added.id,
      toOrganisationId: org,
      type: 'authorised_signatory',
      status: 'proposed',
      proposedBy: 'client',
    })
    const card = await cardOf('people')
    expect(card.state).toBe('in_progress')
    expect(card.edit?.changes).toEqual(
      expect.arrayContaining([
        { kind: 'person', how: 'added', name: 'Inès Ajoutée' },
        { kind: 'person', how: 'changed', name: `${name?.firstNames} Autrement` },
      ]),
    )
    // A person added says it whole: her power given is not named again (v67 1 b).
    expect(card.edit?.changes.some((c) => c.kind === 'powers')).toBe(false)
    value(await cancelEntityEdit(kit.db, await hugues(), SC, 'people'))
    const [back] = await kit.db.select().from(t.person).where(eq(t.person.id, kept.personId))
    expect(back?.lastName).toBe(name?.lastName)
    const persons = await kit.db
      .select()
      .from(t.filePerson)
      .where(eq(t.filePerson.investorFileId, file.id))
    expect(persons.some((p) => p.personId === added.id)).toBe(false)
    expect(persons.find((p) => p.id === kept.id)?.entityFunction).toBe(kept.entityFunction)
    const powers = await kit.db
      .select()
      .from(t.relationship)
      .where(eq(t.relationship.fromPersonId, added.id))
    expect(powers).toHaveLength(0)
    expect((await cardOf('people')).state).toBe('confirmed')
  })

  it('puts the graph back: a link added goes; the signature rule returns with « Personnes »', async () => {
    const org = await scOrganisation()
    const [rule] = await kit.db
      .select({ rule: t.holder.signatureRule, limit: t.holder.signatureLimit })
      .from(t.holder)
      .where(eq(t.holder.id, SC))
    value(await startEntityEdit(kit.db, await hugues(), SC, 'ownership'))
    // The rule is written from « Personnes » (`people/rule`): its card holds it.
    value(await startEntityEdit(kit.db, await hugues(), SC, 'people'))
    const [owner] = await kit.db
      .insert(t.person)
      .values({ firstNames: 'Paul', lastName: 'Déclaré' })
      .returning({ id: t.person.id })
    if (!owner) throw new Error('no person')
    await kit.db.insert(t.relationship).values({
      fromPersonId: owner.id,
      toOrganisationId: org,
      type: 'owns_capital',
      percentageBp: 2500,
      status: 'declared',
      proposedBy: 'client',
      declaredBy: HUGUES,
      declaredAt: new Date(),
    })
    // A power given to someone the card does not add: « pouvoirs de … » (v67 1 b).
    await kit.db.insert(t.relationship).values({
      fromPersonId: owner.id,
      toOrganisationId: org,
      type: 'authorised_signatory',
      status: 'proposed',
      proposedBy: 'client',
    })
    await kit.db
      .update(t.holder)
      .set({ signatureRule: 'two_of_n', signatureLimit: null })
      .where(eq(t.holder.id, SC))
    const card = await cardOf('ownership')
    expect(card.state).toBe('in_progress')
    expect(card.edit?.changes).toEqual([{ kind: 'link', how: 'added', name: 'Paul Déclaré' }])
    expect((await cardOf('people')).edit?.changes).toEqual([
      { kind: 'powers', name: 'Paul Déclaré' },
      { kind: 'rule' },
    ])
    value(await cancelEntityEdit(kit.db, await hugues(), SC, 'ownership'))
    value(await cancelEntityEdit(kit.db, await hugues(), SC, 'people'))
    const links = await kit.db
      .select()
      .from(t.relationship)
      .where(eq(t.relationship.fromPersonId, owner.id))
    expect(links).toHaveLength(0)
    const [after] = await kit.db
      .select({ rule: t.holder.signatureRule, limit: t.holder.signatureLimit })
      .from(t.holder)
      .where(eq(t.holder.id, SC))
    expect(after).toEqual(rule)
  })

  it('names each link changed by whoever holds it: changed, removed, its proof replaced (v67 1 d)', async () => {
    const org = await scOrganisation()
    const people = await kit.db
      .insert(t.person)
      .values([
        { firstNames: 'Léa', lastName: 'Avant' },
        { firstNames: 'Marc', lastName: 'Retiré' },
        { firstNames: 'Nina', lastName: 'Pièce' },
      ])
      .returning({ id: t.person.id })
    const declared = (personId: string | undefined) => ({
      fromPersonId: personId,
      toOrganisationId: org,
      type: 'owns_capital' as const,
      percentageBp: 1000,
      status: 'declared' as const,
      proposedBy: 'client',
      declaredBy: HUGUES,
      declaredAt: new Date(),
    })
    const links = await kit.db
      .insert(t.relationship)
      .values(people.map((p) => declared(p.id)))
      .returning({ id: t.relationship.id })
    const [doc] = await kit.db.select({ id: t.document.id }).from(t.document).limit(1)
    value(await startEntityEdit(kit.db, await hugues(), SC, 'ownership'))
    const [changed, removed, proved] = links.map((l) => l.id)
    if (!changed || !removed || !proved || !doc) throw new Error('no links')
    await kit.db
      .update(t.relationship)
      .set({ percentageBp: 1500 })
      .where(eq(t.relationship.id, changed))
    await kit.db
      .update(t.relationship)
      .set({ removedAt: new Date() })
      .where(eq(t.relationship.id, removed))
    await kit.db
      .update(t.relationship)
      .set({ sourceDocumentId: doc.id })
      .where(eq(t.relationship.id, proved))
    expect(new Set((await cardOf('ownership')).edit?.changes)).toEqual(
      new Set([
        { kind: 'link', how: 'changed', name: 'Léa Avant' },
        { kind: 'link', how: 'removed', name: 'Marc Retiré' },
        { kind: 'link', how: 'piece', name: 'Nina Pièce' },
      ]),
    )
    value(await cancelEntityEdit(kit.db, await hugues(), SC, 'ownership'))
    await kit.db
      .delete(t.relationship)
      .where(inArray(t.relationship.id, [changed, removed, proved]))
  })

  it('puts back a link the team discarded, the graph read as before', async () => {
    const org = await scOrganisation()
    const [owner] = await kit.db
      .insert(t.person)
      .values({ firstNames: 'Lise', lastName: 'Lue' })
      .returning({ id: t.person.id })
    if (!owner) throw new Error('no person')
    const [proposed] = await kit.db
      .insert(t.relationship)
      .values({
        fromPersonId: owner.id,
        toOrganisationId: org,
        type: 'owns_capital',
        percentageBp: 1500,
        status: 'proposed',
        proposedBy: 'reading',
      })
      .returning({ id: t.relationship.id })
    if (!proposed) throw new Error('no link')
    const linkOf = async () =>
      value(await getEntityOwnership(kit.db, (await hugues()).rights, { holder: SC })).links.find(
        (l) => l.id === proposed.id,
      )
    const before = await linkOf()
    expect(before?.state).toBe('proposed')
    const cardBefore = (await cardOf('ownership')).state
    value(await startEntityEdit(kit.db, await hugues(), SC, 'ownership'))
    value(
      await actOnOwnershipLink(kit.db, await hugues(), { holder: SC }, proposed.id, 'discard', {
        reason: 'Pas un associé',
      }),
    )
    expect((await linkOf())?.state).not.toBe('proposed')
    expect((await cardOf('ownership')).state).toBe('in_progress')
    value(await cancelEntityEdit(kit.db, await hugues(), SC, 'ownership'))
    expect(await linkOf()).toEqual(before)
    expect((await cardOf('ownership')).state).toBe(cardBefore)
  })

  it('opens a change on an update past its delay (restricted, #1224)', async () => {
    const file = await scFile()
    await kit.db
      .update(t.investorFile)
      .set({ status: 'restricted' })
      .where(eq(t.investorFile.id, file.id))
    const opened = value(await startEntityEdit(kit.db, await hugues(), SC, 'tax'))
    expect(opened.cards.find((c) => c.key === 'tax')?.edit).toMatchObject({ changes: [] })
    // The back office does not change the team's update.
    expect(refusal(await startEntityEdit(kit.db, await kit.middle(), SC, 'tax'))).toMatchObject({
      status: 404,
    })
  })
})
