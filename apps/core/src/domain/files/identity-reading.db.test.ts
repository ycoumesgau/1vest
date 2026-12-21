import { and, eq } from 'drizzle-orm'
import { afterAll, beforeAll, describe, expect, it } from 'vitest'
import * as t from '../db/schema'
import { DOCUMENT_READ } from '../demo/caps'
import { memoryStorage } from '../documents/storage'
import { CLIENT_HOLDER, type Kit, openKit, refusal, value } from '../test-kit'
import { PROOF_CATEGORY } from './address-reading'
import { IDENTITY_CATEGORY, type IdentityRead, readIdentity } from './identity-reading'

/**
 * « Identité », a new piece dropped first (D1 v228 `MiseAJourRevue`, « Nous y lisons vos
 * informations : vous n'avez plus qu'à les vérifier »): the engine reads its front, the fields
 * are proposed as the block holds them, and nothing read is kept. The share, the holder and the
 * file's status are those of every piece read (`address-reading.db.test.ts`).
 */
let kit: Kit
beforeAll(async () => {
  kit = await openKit()
  // An update open on her file: where a piece is read.
  await kit.db
    .update(t.investorFile)
    .set({ status: 'update_due' })
    .where(and(eq(t.investorFile.holderId, CLIENT_HOLDER), eq(t.investorFile.isCurrent, 'yes')))
}, 180_000)
afterAll(async () => kit?.close())

const storage = memoryStorage()
let read: IdentityRead
let calls = 0
const engine = {
  identity: async () => {
    calls += 1
    return read
  },
}

const fileOf = async () => {
  const [file] = await kit.db
    .select()
    .from(t.investorFile)
    .where(and(eq(t.investorFile.holderId, CLIENT_HOLDER), eq(t.investorFile.isCurrent, 'yes')))
  if (!file) throw new Error('no file')
  return file
}
async function piece(category = IDENTITY_CATEGORY) {
  const id = await kit.personalDocument(CLIENT_HOLDER, category)
  const [doc] = await kit.db.select().from(t.document).where(eq(t.document.id, id))
  await storage.write(doc?.storageKey as string, Buffer.from('%PDF-1.7\n'))
  return id
}

describe('the reading of a new identity piece', () => {
  it('proposes its fields as the block holds them, and keeps nothing it read', async () => {
    const file = await fileOf()
    const client = await kit.client()
    const documentId = await piece()
    read = {
      type: 'identity_card',
      number: ' DEMO00099 ',
      issuedOn: '2026-11-02',
      expiresOn: '2036-11-01',
      issuingCountry: 'fr',
      civility: 'Mme',
      lastName: 'MORVAN',
      firstNames: 'Élise Anne',
      birthDate: '1984-04-03',
      birthPlace: 'Rennes',
      birthCountry: 'FR',
      nationality: 'FR',
    }
    expect(
      value(await readIdentity(kit.db, client, storage, engine, file.id, { documentId })),
    ).toEqual({
      documentId,
      ...read,
      number: 'DEMO00099',
      issuingCountry: 'FR',
      sides: null,
      read: 12,
    })
    // The face it shows, where the engine says it (D2 v184 `PAR-26-aide` 18 b); never a field.
    read = { ...read, sides: 'back' }
    expect(
      value(await readIdentity(kit.db, client, storage, engine, file.id, { documentId })),
    ).toMatchObject({ sides: 'back', read: 12 })
    read = { ...read, sides: 'side' }
    expect(
      value(await readIdentity(kit.db, client, storage, engine, file.id, { documentId })).sides,
    ).toBe(null)
    read = { ...read, sides: null }
    // An unknown type or civility, a day that is none, a country that does not exist: not proposed.
    read = {
      ...read,
      type: 'driving_licence',
      civility: 'Mlle',
      expiresOn: '2036-02-30',
      birthDate: '1984-02-31',
      nationality: 'XX',
    }
    expect(
      value(await readIdentity(kit.db, client, storage, engine, file.id, { documentId })),
    ).toMatchObject({
      type: null,
      civility: null,
      expiresOn: null,
      birthDate: null,
      nationality: null,
      read: 7,
    })
    const lines = await kit.db
      .select()
      .from(t.timelineEvent)
      .where(and(eq(t.timelineEvent.subjectId, file.id), eq(t.timelineEvent.action, DOCUMENT_READ)))
    expect(lines.every((l) => l.visibleToClient === 'no')).toBe(true)
    expect(JSON.stringify(lines).includes('MORVAN')).toBe(false)
  })

  it('reads an identity piece only, never a proof of address', async () => {
    const file = await fileOf()
    const before = calls
    const documentId = await piece(PROOF_CATEGORY)
    expect(
      refusal(
        await readIdentity(kit.db, await kit.client(), storage, engine, file.id, { documentId }),
      ),
    ).toMatchObject({ status: 400, fields: { documentId: 'unknown_document' } })
    expect(calls).toBe(before)
  })
})
