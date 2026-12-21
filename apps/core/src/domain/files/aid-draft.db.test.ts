import { randomUUID } from 'node:crypto'
import { and, eq, isNull } from 'drizzle-orm'
import { afterAll, beforeAll, describe, expect, it } from 'vitest'
import * as t from '../db/schema'
import { deleteDocument, registerUpload } from '../documents/service'
import { listDocuments } from '../reads'
import { getUpdatesDue } from '../reads/updates-due'
import {
  CLIENT_HOLDER,
  type Kit,
  openKit,
  PEOPLE,
  refusal,
  TEST_SECRET,
  user,
  value,
} from '../test-kit'
import { dropAidDraft, getAidDraft, saveAidDraft } from './aid-draft'
import { saveBlock } from './blocks'
import { IDENTITY_CATEGORY, readIdentity } from './identity-reading'
import { RESIDENCE_CATEGORY } from './residence-reading'
import { sendToHolder } from './sending'

/**
 * « Aider le client » after the deposit (D2 v184 `PAR-26-aide`): the piece the adviser drops in
 * the drawer stays out of the holder's file until the drawer sends; « Enregistrer » keeps the
 * drawer as a draft of the adviser's, which the holder never reads, and the sending spends it.
 */
let kit: Kit
let fileId: string
const at = new Date('2026-12-02T09:00:00Z')
const PDF = Buffer.from('%PDF-1.7\n% demonstration\n')
const INVITATION = {
  secret: TEST_SECRET,
  investorUrl: 'https://investor.example.test',
  mailbox: 'demo.mailbox@example.test',
}

beforeAll(async () => {
  kit = await openKit()
  const [file] = await kit.db
    .update(t.investorFile)
    .set({ status: 'update_due' })
    .where(and(eq(t.investorFile.holderId, CLIENT_HOLDER), eq(t.investorFile.isCurrent, 'yes')))
    .returning({ id: t.investorFile.id })
  fileId = file?.id as string
}, 180_000)
afterAll(async () => kit?.close())

const adviser = () => kit.as(PEOPLE.adviser, 'partner', at)
const drop = async (
  input: {
    unsent?: boolean
    category?: string
    requirementId?: string
    investorFileId?: string
  } = {},
) => {
  const key = `holders/${CLIENT_HOLDER}/${randomUUID()}`
  await kit.storage.write?.(key, PDF)
  return registerUpload(kit.db, await adviser(), kit.storage, {
    holderId: CLIENT_HOLDER,
    investorFileId: fileId,
    key,
    category: IDENTITY_CATEGORY,
    title: 'cni-recto.pdf',
    mimeType: 'application/pdf',
    unsent: true,
    ...input,
  })
}
const doc = async (id: string) =>
  (await kit.db.select().from(t.document).where(eq(t.document.id, id)))[0]
const holderLists = async (id: string) =>
  value(await listDocuments(kit.db, (await kit.client()).rights, CLIENT_HOLDER)).some(
    (d) => d.id === id,
  )

describe('a piece dropped in « Aider le client »', () => {
  it('stays out of the holder’s file until the block naming it is saved, then joins it', async () => {
    const id = value(await drop()).id
    expect([(await doc(id))?.visibility, (await doc(id))?.publishedAt]).toEqual([
      'staff_only',
      null,
    ])
    expect(await holderLists(id)).toBe(false)
    // Nor can she have it read by its id (the reading answers what it read).
    expect(
      refusal(
        await readIdentity(kit.db, await kit.client(), kit.storage, null, fileId, {
          documentId: id,
        }),
      ),
    ).toMatchObject({ status: 400, fields: { documentId: 'unknown_document' } })
    // « Envoyer »: the block names it, and it joins her file in the same save.
    const julien = await adviser()
    const [identity] = await kit.db
      .select()
      .from(t.fileBlock)
      .where(and(eq(t.fileBlock.investorFileId, fileId), eq(t.fileBlock.kind, 'identity')))
    const data = structuredClone(identity?.data ?? {}) as Record<string, Record<string, unknown>>
    data.idDocument = { ...(data.idDocument ?? {}), type: 'passport', documentId: id }
    delete data.idDocument.backDocumentId
    // Another piece dropped and not named stays out.
    const other = value(await drop()).id
    value(await saveBlock(kit.db, julien, fileId, { kind: 'identity', data }))
    expect((await doc(id))?.visibility).toBe('holder')
    expect((await doc(other))?.visibility).toBe('staff_only')
    value(await sendToHolder(kit.db, julien, fileId, {}, INVITATION))
    expect(await holderLists(id)).toBe(true)
    // The sending withdraws what the adviser dropped and did not send: never the holder's.
    expect((await doc(other))?.deletedAt instanceof Date).toBe(true)
    expect(await holderLists(other)).toBe(false)
    // Joined, it is no longer the adviser's to withdraw.
    expect((await deleteDocument(kit.db, julien, id, '')).ok).toBe(false)
    expect((await doc(id))?.deletedAt).toBe(null)
  })

  it('answers no request, and is filed on a file', async () => {
    const [requirement] = await kit.db
      .select({ id: t.requirement.id })
      .from(t.requirement)
      .where(eq(t.requirement.investorFileId, fileId))
      .limit(1)
    expect(refusal(await drop({ requirementId: requirement?.id ?? randomUUID() }))).toMatchObject({
      status: 400,
      fields: { requirementId: 'not_for_an_unsent_piece' },
    })
    expect(refusal(await drop({ investorFileId: undefined }))).toMatchObject({
      status: 400,
      fields: { investorFileId: 'required' },
    })
  })

  it('joins only the file it was dropped on', async () => {
    const id = value(await drop()).id
    // Moved, as by its row, to another file of the holder's (here: a new one, not current).
    const [another] = await kit.db
      .insert(t.investorFile)
      .values({ holderId: CLIENT_HOLDER, version: 99, status: 'draft' })
      .returning({ id: t.investorFile.id })
    await kit.db
      .update(t.document)
      .set({ investorFileId: another?.id })
      .where(eq(t.document.id, id))
    const [identity] = await kit.db
      .select()
      .from(t.fileBlock)
      .where(
        and(
          eq(t.fileBlock.investorFileId, fileId),
          eq(t.fileBlock.kind, 'identity'),
          isNull(t.fileBlock.supersededAt),
        ),
      )
    const data = structuredClone(identity?.data ?? {}) as Record<string, Record<string, unknown>>
    data.idDocument = { ...(data.idDocument ?? {}), type: 'passport', documentId: id }
    delete data.idDocument.backDocumentId
    expect(
      refusal(await saveBlock(kit.db, await adviser(), fileId, { kind: 'identity', data })),
    ).toMatchObject({ status: 400, fields: { 'idDocument.documentId': 'unknown_document' } })
    expect((await doc(id))?.visibility).toBe('staff_only')
  })

  it('is never named in a block when it is a proof of residence (19 c joins it, not a block)', async () => {
    const id = value(await drop({ category: 'residence_proof' })).id
    const [identity] = await kit.db
      .select()
      .from(t.fileBlock)
      .where(
        and(
          eq(t.fileBlock.investorFileId, fileId),
          eq(t.fileBlock.kind, 'identity'),
          isNull(t.fileBlock.supersededAt),
        ),
      )
    const data = structuredClone(identity?.data ?? {}) as Record<string, Record<string, unknown>>
    data.idDocument = { ...(data.idDocument ?? {}), type: 'passport', documentId: id }
    delete data.idDocument.backDocumentId
    expect(
      refusal(await saveBlock(kit.db, await adviser(), fileId, { kind: 'identity', data })),
    ).toMatchObject({ status: 400, fields: { 'idDocument.documentId': 'unknown_document' } })
    expect([(await doc(id))?.visibility, await holderLists(id)]).toEqual(['staff_only', false])
  })

  it('is the adviser’s own and the drawer’s kinds only', async () => {
    expect(refusal(await drop({ category: 'proof_of_address' }))).toMatchObject({
      status: 400,
      fields: { category: 'not_for_an_unsent_piece' },
    })
    const key = `holders/${CLIENT_HOLDER}/${randomUUID()}`
    await kit.storage.write?.(key, PDF)
    expect(
      refusal(
        await registerUpload(kit.db, await kit.client(), kit.storage, {
          holderId: CLIENT_HOLDER,
          investorFileId: fileId,
          key,
          category: IDENTITY_CATEGORY,
          title: 'cni.pdf',
          mimeType: 'application/pdf',
          unsent: true,
        }),
      ),
    ).toMatchObject({ status: 403 })
  })

  it('is withdrawn by the adviser who dropped it, never once it has joined the file', async () => {
    const id = value(await drop()).id
    // Not the holder's to remove, nor the staff's without a reason.
    expect(refusal(await deleteDocument(kit.db, await kit.client(), id, ''))).toMatchObject({
      status: 404,
    })
    value(await deleteDocument(kit.db, await adviser(), id, ''))
    expect((await doc(id))?.deletedAt instanceof Date).toBe(true)
    const [line] = await kit.db
      .select()
      .from(t.timelineEvent)
      .where(and(eq(t.timelineEvent.subjectId, id), eq(t.timelineEvent.action, 'document.deleted')))
    expect(line?.visibleToClient).toBe('no')
  })
})

describe('a piece another person dropped in the drawer', () => {
  it('is neither named in a block nor withdrawn by this adviser', async () => {
    const id = value(await drop()).id
    // Dropped by someone else (a colleague of the firm, here a member of staff by its row).
    await kit.db.update(t.document).set({ uploadedBy: PEOPLE.middle }).where(eq(t.document.id, id))
    const julien = await adviser()
    const [identity] = await kit.db
      .select()
      .from(t.fileBlock)
      .where(and(eq(t.fileBlock.investorFileId, fileId), eq(t.fileBlock.kind, 'identity')))
    const data = structuredClone(identity?.data ?? {}) as Record<string, Record<string, unknown>>
    data.idDocument = { ...(data.idDocument ?? {}), type: 'passport', documentId: id }
    delete data.idDocument.backDocumentId
    expect(
      refusal(await saveBlock(kit.db, julien, fileId, { kind: 'identity', data })),
    ).toMatchObject({ status: 400, fields: { 'idDocument.documentId': 'unknown_document' } })
    expect((await doc(id))?.visibility).toBe('staff_only')
    expect(refusal(await deleteDocument(kit.db, julien, id, ''))).toMatchObject({ status: 404 })
    expect((await doc(id))?.deletedAt).toBe(null)
  })
})

describe('the adviser’s draft of the drawer', () => {
  it('is saved, read and dropped by the adviser, and the holder reads nothing of it', async () => {
    const julien = await adviser()
    expect(refusal(await getAidDraft(kit.db, julien, fileId, 'identity'))).toMatchObject({
      status: 404,
    })
    const data = { front: { documentId: randomUUID(), name: 'cni-recto.jpg' }, number: 'X1' }
    const saved = value(await saveAidDraft(kit.db, julien, fileId, 'identity', data))
    expect([saved.data, saved.savedBy.me, saved.savedAt]).toEqual([data, true, at.toISOString()])
    expect(value(await getAidDraft(kit.db, julien, fileId, 'identity')).data).toEqual(data)
    // The row's small line (« Brouillon enregistré par vous le … »).
    const line = value(await getUpdatesDue(kit.db, julien.rights, { now: at })).clients.find(
      (l) => l.fileId === fileId,
    )
    expect(line?.draft).toEqual({ at: at.toISOString(), byMe: true, name: null })
    // Kept by another of the firm: the line names them (« Brouillon enregistré par … »).
    await kit.db
      .update(t.aidDraft)
      .set({ savedBy: PEOPLE.middle })
      .where(eq(t.aidDraft.investorFileId, fileId))
    const [middle] = await kit.db
      .select({ name: t.appUser.displayName })
      .from(t.appUser)
      .where(eq(t.appUser.id, PEOPLE.middle))
    const theirs = value(await getUpdatesDue(kit.db, julien.rights, { now: at })).clients.find(
      (l) => l.fileId === fileId,
    )
    expect(theirs?.draft).toEqual({ at: at.toISOString(), byMe: false, name: middle?.name })
    expect(Boolean(middle?.name)).toBe(true)
    await kit.db
      .update(t.aidDraft)
      .set({ savedBy: PEOPLE.adviser })
      .where(eq(t.aidDraft.investorFileId, fileId))
    // The holder, the staff: nothing.
    for (const who of [await kit.client(), await kit.as(PEOPLE.middle, 'backoffice', at)]) {
      expect(refusal(await getAidDraft(kit.db, who, fileId, 'identity'))).toMatchObject({
        status: 404,
      })
      expect(refusal(await saveAidDraft(kit.db, who, fileId, 'identity', data))).toMatchObject({
        status: 404,
      })
    }
    // Another firm's adviser: nothing, and the draft stays as it was (tenant isolation).
    const lormel = await kit.as(user('other-adviser'), 'partner', at)
    expect(refusal(await getAidDraft(kit.db, lormel, fileId, 'identity'))).toMatchObject({
      status: 404,
    })
    expect(
      refusal(await saveAidDraft(kit.db, lormel, fileId, 'identity', { number: 'Z9' })),
    ).toMatchObject({ status: 404 })
    expect(refusal(await dropAidDraft(kit.db, lormel, fileId, 'identity'))).toMatchObject({
      status: 404,
    })
    expect(value(await getAidDraft(kit.db, julien, fileId, 'identity')).data).toEqual(data)
    // A kind no drawer keeps, a draft that is not an object or too long.
    expect(refusal(await saveAidDraft(kit.db, julien, fileId, 'bank', data))).toMatchObject({
      status: 404,
    })
    expect(refusal(await saveAidDraft(kit.db, julien, fileId, 'identity', [1]))).toMatchObject({
      fields: { data: 'object' },
    })
    expect(
      refusal(await saveAidDraft(kit.db, julien, fileId, 'identity', { x: 'a'.repeat(17_000) })),
    ).toMatchObject({ fields: { data: 'too_long' } })
    expect(value(await dropAidDraft(kit.db, julien, fileId, 'identity')).dropped).toBe(true)
    expect(refusal(await getAidDraft(kit.db, julien, fileId, 'identity'))).toMatchObject({
      status: 404,
    })
  })

  it('is spent when the file is sent, with the pieces it held and that are not sent', async () => {
    const julien = await adviser()
    const colleague = (id: string) =>
      kit.db.update(t.document).set({ uploadedBy: PEOPLE.middle }).where(eq(t.document.id, id))
    // On another file of the holder's (here a new one): never this sending's.
    const [another] = await kit.db
      .insert(t.investorFile)
      .values({ holderId: CLIENT_HOLDER, version: 98, status: 'draft' })
      .returning({ id: t.investorFile.id })
    const elsewhere = (id: string) =>
      kit.db.update(t.document).set({ investorFileId: another?.id }).where(eq(t.document.id, id))
    // A colleague's draft: its piece goes with it, though not the sender's.
    const held = value(await drop()).id
    await colleague(held)
    // A colleague's piece no draft holds: theirs, it stays.
    const theirs = value(await drop()).id
    await colleague(theirs)
    // The sender's own, and one the draft names, on another file: they stay.
    const mineElsewhere = value(await drop()).id
    await elsewhere(mineElsewhere)
    const namedElsewhere = value(await drop()).id
    await colleague(namedElsewhere)
    await elsewhere(namedElsewhere)
    value(
      await saveAidDraft(kit.db, julien, fileId, 'identity', {
        front: { documentId: held, name: 'cni-recto.pdf' },
        back: { documentId: namedElsewhere, name: 'cni-verso.pdf' },
        number: 'X2',
      }),
    )
    // Every drawer of the file is spent: the residence drawer's draft and proof too (19 a).
    const proof = value(await drop({ category: RESIDENCE_CATEGORY })).id
    value(await saveAidDraft(kit.db, julien, fileId, 'residence', { proof: { documentId: proof } }))
    value(await sendToHolder(kit.db, julien, fileId, {}, INVITATION))
    expect(refusal(await getAidDraft(kit.db, julien, fileId, 'identity'))).toMatchObject({
      status: 404,
    })
    expect(refusal(await getAidDraft(kit.db, julien, fileId, 'residence'))).toMatchObject({
      status: 404,
    })
    expect((await doc(proof))?.deletedAt instanceof Date).toBe(true)
    expect((await doc(held))?.deletedAt instanceof Date).toBe(true)
    for (const id of [theirs, mineElsewhere, namedElsewhere]) {
      expect((await doc(id))?.deletedAt).toBe(null)
    }
    // The middle office's sending withdraws no adviser's piece.
    value(
      await sendToHolder(
        kit.db,
        await kit.as(PEOPLE.middle, 'backoffice', at),
        fileId,
        {},
        INVITATION,
      ),
    )
    expect((await doc(theirs))?.deletedAt).toBe(null)
  })

  it('is read by the adviser who dropped it, not by a colleague', async () => {
    const id = value(await drop()).id
    await kit.db.update(t.document).set({ uploadedBy: PEOPLE.middle }).where(eq(t.document.id, id))
    expect(
      refusal(
        await readIdentity(kit.db, await adviser(), kit.storage, null, fileId, { documentId: id }),
      ),
    ).toMatchObject({ status: 400, fields: { documentId: 'unknown_document' } })
  })

  it('saves the drawer’s block with the sending, or nothing of it', async () => {
    const julien = await adviser()
    const id = value(await drop()).id
    const [identity] = await kit.db
      .select()
      .from(t.fileBlock)
      .where(
        and(
          eq(t.fileBlock.investorFileId, fileId),
          eq(t.fileBlock.kind, 'identity'),
          isNull(t.fileBlock.supersededAt),
        ),
      )
    const data = structuredClone(identity?.data ?? {}) as Record<string, Record<string, unknown>>
    data.idDocument = { ...(data.idDocument ?? {}), type: 'passport', documentId: id }
    delete data.idDocument.backDocumentId
    const block = { kind: 'identity', data }
    // The sending refused after the block (a file that may not be sent now): nothing stays.
    await kit.db
      .update(t.investorFile)
      .set({ status: 'info_requested' })
      .where(eq(t.investorFile.id, fileId))
    expect(
      refusal(await sendToHolder(kit.db, julien, fileId, { block }, INVITATION)),
    ).toMatchObject({ status: 409 })
    expect([(await doc(id))?.visibility, await holderLists(id)]).toEqual(['staff_only', false])
    const [still] = await kit.db
      .select({ id: t.fileBlock.id })
      .from(t.fileBlock)
      .where(
        and(
          eq(t.fileBlock.investorFileId, fileId),
          eq(t.fileBlock.kind, 'identity'),
          isNull(t.fileBlock.supersededAt),
        ),
      )
    expect(still?.id).toBe(identity?.id)
    // Sent: the block and its piece, together.
    await kit.db
      .update(t.investorFile)
      .set({ status: 'update_due' })
      .where(eq(t.investorFile.id, fileId))
    value(await sendToHolder(kit.db, julien, fileId, { block }, INVITATION))
    expect(await holderLists(id)).toBe(true)
    // A kind no drawer writes, the residence drawer's included (only she certifies): refused.
    expect(
      refusal(
        await sendToHolder(
          kit.db,
          julien,
          fileId,
          { block: { kind: 'residence', data } },
          INVITATION,
        ),
      ),
    ).toMatchObject({ status: 400, fields: { block: 'invalid' } })
    expect(
      refusal(
        await sendToHolder(
          kit.db,
          julien,
          fileId,
          { block: { kind: 'bank_account', data } },
          INVITATION,
        ),
      ),
    ).toMatchObject({ status: 400, fields: { block: 'invalid' } })
    // The block is the drawer's: the staff do not pass one with a sending.
    expect(
      refusal(
        await sendToHolder(
          kit.db,
          await kit.as(PEOPLE.middle, 'backoffice', at),
          fileId,
          { block },
          INVITATION,
        ),
      ),
    ).toMatchObject({ status: 400, fields: { block: 'invalid' } })
  })
})
