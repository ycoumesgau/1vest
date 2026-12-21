import { and, desc, eq } from 'drizzle-orm'
import { afterAll, beforeAll, describe, expect, it } from 'vitest'
import * as t from '../db/schema'
import { memoryStorage } from '../documents/storage'
import { CLIENT_HOLDER, type Kit, openKit, PEOPLE, refusal, value } from '../test-kit'
import { type AddressRead, PROOF_CATEGORY, readAddress } from './address-reading'
import { saveBlock } from './blocks'
import { IDENTITY_CATEGORY, type IdentityRead, readIdentity } from './identity-reading'

/**
 * #335, foundations 11.1, rule 3: a reading she accepted is recorded as such. « Pièce d'abord »
 * (INV-106): her proof read, the address proposed, her « Enregistrer » names the piece read
 * (`readingOf`) and the line of the save says `ai_proposal_accepted`.
 */
let kit: Kit
beforeAll(async () => {
  kit = await openKit()
  // An update open on her file: where a piece is read and the block saved.
  await kit.db
    .update(t.investorFile)
    .set({ status: 'update_due' })
    .where(and(eq(t.investorFile.holderId, CLIENT_HOLDER), eq(t.investorFile.isCurrent, 'yes')))
}, 180_000)
afterAll(async () => kit?.close())

const storage = memoryStorage()
const READ: AddressRead = {
  type: 'energy_bill',
  date: '2026-11-20',
  line1: '12 rue des Lilas',
  line2: null,
  postalCode: '69003',
  city: 'Lyon',
  country: 'FR',
}
const engine = { address: async () => READ }

const fileId = async () => {
  const [file] = await kit.db
    .select({ id: t.investorFile.id })
    .from(t.investorFile)
    .where(and(eq(t.investorFile.holderId, CLIENT_HOLDER), eq(t.investorFile.isCurrent, 'yes')))
  return file?.id as string
}
async function proof() {
  const id = await kit.personalDocument(CLIENT_HOLDER, PROOF_CATEGORY)
  const [doc] = await kit.db.select().from(t.document).where(eq(t.document.id, id))
  await storage.write(doc?.storageKey as string, Buffer.from('%PDF-1.7\n'))
  return id
}
const contact = (documentId: string) => ({
  address: { line1: READ.line1, postalCode: READ.postalCode, city: READ.city, country: 'FR' },
  proof: { type: READ.type, date: READ.date, documentId },
})
const lastSource = async (id: string) =>
  (
    await kit.db
      .select({ source: t.timelineEvent.source })
      .from(t.timelineEvent)
      .where(and(eq(t.timelineEvent.subjectId, id), eq(t.timelineEvent.action, 'file.block_saved')))
      .orderBy(desc(t.timelineEvent.seq))
      .limit(1)
  )[0]?.source

describe('a reading accepted at the save', () => {
  it('says ai_proposal_accepted of the piece she read and the block carries, nothing else', async () => {
    const id = await fileId()
    const client = await kit.client()
    const save = (documentId: string, readingOf?: string) =>
      saveBlock(kit.db, client, id, {
        kind: 'contact',
        data: contact(documentId),
        ...(readingOf ? { readingOf } : {}),
      })
    const read = await proof()
    value(await readAddress(kit.db, client, storage, engine, id, { documentId: read }))
    // Accepted: the piece she read is the one the block carries.
    value(await save(read, read))
    expect(await lastSource(id)).toBe('ai_proposal_accepted')
    // Without `readingOf`, a save is hers as typed.
    value(await save(read))
    expect(await lastSource(id)).toBe('in_app')
    // A piece never read, a piece read but not carried, a malformed id: refused, nothing saved.
    const unread = await proof()
    const other = await proof()
    value(await readAddress(kit.db, client, storage, engine, id, { documentId: other }))
    for (const [carried, named] of [
      [unread, unread],
      [read, other],
      [read, '-'.repeat(36)],
    ] as const) {
      expect(refusal(await save(carried, named))).toMatchObject({
        status: 400,
        fields: { readingOf: 'unknown' },
      })
    }
    expect(await lastSource(id)).toBe('in_app')
    // A line of hers that names the piece but is no reading.
    const named = await proof()
    await kit.db.insert(t.timelineEvent).values({
      subjectType: 'investor_file',
      subjectId: id,
      holderId: CLIENT_HOLDER,
      actorUserId: client.rights.userId,
      source: 'in_app',
      action: 'document.added',
      after: { pieceDocumentId: named },
    })
    expect(refusal(await save(named, named))).toMatchObject({ fields: { readingOf: 'unknown' } })
    // Read by her adviser, not by her: her save accepted no proposal she saw.
    const adviser = await kit.as(PEOPLE.adviser, 'partner')
    const theirs = await proof()
    value(await readAddress(kit.db, adviser, storage, engine, id, { documentId: theirs }))
    expect(refusal(await save(theirs, theirs))).toMatchObject({
      fields: { readingOf: 'unknown' },
    })
  })

  it('takes a reading of a piece the block carries only', async () => {
    const id = await fileId()
    const read = await proof()
    const client = await kit.client()
    value(await readAddress(kit.db, client, storage, engine, id, { documentId: read }))
    expect(
      refusal(
        await saveBlock(kit.db, client, id, {
          kind: 'bank_details',
          data: { iban: 'FR0000000000000000000000000', accountHolder: 'Camille Vasseur' },
          readingOf: read,
        }),
      ),
    ).toMatchObject({ fields: { readingOf: 'unknown' } })
  })

  it('takes the identity piece she read, as « Pièce d’abord » proposes it', async () => {
    const id = await fileId()
    const client = await kit.client()
    const piece = await kit.personalDocument(CLIENT_HOLDER, IDENTITY_CATEGORY)
    const [doc] = await kit.db.select().from(t.document).where(eq(t.document.id, piece))
    await storage.write(doc?.storageKey as string, Buffer.from('%PDF-1.7\n'))
    const identity: IdentityRead = {
      type: 'identity_card',
      number: 'X4RTBPFW4',
      issuedOn: '2021-03-15',
      expiresOn: '2031-03-14',
      issuingCountry: 'FR',
      civility: null,
      lastName: null,
      firstNames: null,
      birthDate: null,
      birthPlace: null,
      birthCountry: null,
      nationality: null,
    }
    value(
      await readIdentity(kit.db, client, storage, { identity: async () => identity }, id, {
        documentId: piece,
      }),
    )
    value(
      await saveBlock(kit.db, client, id, {
        kind: 'identity',
        data: {
          idDocument: {
            type: 'identity_card',
            number: 'X4RTBPFW4',
            issuedOn: '2021-03-15',
            expiresOn: '2031-03-14',
            issuingCountry: 'FR',
            documentId: piece,
          },
        },
        readingOf: piece,
      }),
    )
    expect(await lastSource(id)).toBe('ai_proposal_accepted')
  })
})
