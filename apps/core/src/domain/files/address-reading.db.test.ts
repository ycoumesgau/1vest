import { and, eq, ne } from 'drizzle-orm'
import { afterAll, beforeAll, describe, expect, it } from 'vitest'
import * as t from '../db/schema'
import { CAPS, DOCUMENT_READ } from '../demo/caps'
import { setLimit } from '../demo/limit-testing'
import { memoryStorage } from '../documents/storage'
import { ReadingUnavailable } from '../subscriptions/paper-reading'
import { CLIENT_HOLDER, type Kit, openKit, PEOPLE, refusal, value } from '../test-kit'
import { type AddressRead, PROOF_CATEGORY, readAddress } from './address-reading'

/**
 * « Coordonnées », the proof of address dropped first (D1 v228 `MiseAJour`, « Nous y lisons
 * votre nouvelle adresse »): the engine reads it, the address is proposed as the block holds
 * it, and the reading counts in the day's share. Nothing read is kept on the timeline.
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
const NONE: AddressRead = {
  type: null,
  date: null,
  line1: null,
  line2: null,
  postalCode: null,
  city: null,
  country: null,
}
let read: AddressRead = NONE
let calls = 0
const engine = {
  address: async () => {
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
async function proof(holderId = CLIENT_HOLDER, category = PROOF_CATEGORY) {
  const id = await kit.personalDocument(holderId, category)
  const [doc] = await kit.db.select().from(t.document).where(eq(t.document.id, id))
  await storage.write(doc?.storageKey as string, Buffer.from('%PDF-1.7\n'))
  return id
}

describe('the reading of a proof of address', () => {
  it('proposes the address as the block holds it, and keeps nothing it read', async () => {
    const file = await fileOf()
    const client = await kit.client()
    const documentId = await proof()
    read = {
      type: 'energy_bill',
      date: '2026-11-20',
      line1: ' Rue du Bailli 27 ',
      line2: null,
      postalCode: '1050',
      city: 'Ixelles',
      country: 'be',
    }
    expect(
      value(await readAddress(kit.db, client, storage, engine, file.id, { documentId })),
    ).toEqual({
      documentId,
      type: 'energy_bill',
      date: '2026-11-20',
      line1: 'Rue du Bailli 27',
      line2: null,
      postalCode: '1050',
      city: 'Ixelles',
      country: 'BE',
      read: 6,
    })
    // An unknown type, a day that is none, a country that does not exist: not proposed.
    read = { ...read, type: 'payslip', date: '2026-02-30', country: 'XX' }
    expect(
      value(await readAddress(kit.db, client, storage, engine, file.id, { documentId })),
    ).toMatchObject({ type: null, date: null, country: null, read: 3 })
    const lines = await kit.db
      .select()
      .from(t.timelineEvent)
      .where(and(eq(t.timelineEvent.subjectId, file.id), eq(t.timelineEvent.action, DOCUMENT_READ)))
    expect(lines.length).toBe(2)
    expect(lines.every((l) => l.visibleToClient === 'no')).toBe(true)
    expect(JSON.stringify(lines).includes('Bailli')).toBe(false)
  })

  it('reads only a proof of the holder, on a current file open to its blocks, within the day’s share', async () => {
    const file = await fileOf()
    const client = await kit.client()
    read = NONE
    const before = calls
    const other = await proof(CLIENT_HOLDER, 'bank_statement_header')
    const [another] = await kit.db
      .select({ id: t.holder.id })
      .from(t.holder)
      .where(ne(t.holder.id, CLIENT_HOLDER))
      .limit(1)
    const theirs = await proof(another?.id)
    const deleted = await proof()
    await kit.db.update(t.document).set({ deletedAt: new Date() }).where(eq(t.document.id, deleted))
    for (const documentId of [other, theirs, deleted, 'not-an-id']) {
      expect(
        refusal(await readAddress(kit.db, client, storage, engine, file.id, { documentId })),
      ).toMatchObject({ status: 400, fields: { documentId: 'unknown_document' } })
    }
    expect(refusal(await readAddress(kit.db, client, storage, engine, file.id, {}))).toMatchObject({
      status: 400,
      fields: { documentId: 'required' },
    })
    expect(
      refusal(
        await readAddress(
          kit.db,
          await kit.as(PEOPLE.sales, 'backoffice'),
          storage,
          engine,
          file.id,
          { documentId: await proof() },
        ),
      ),
    ).toMatchObject({ status: 404 })
    const documentId = await proof()
    // In review, or approved (her phone alone is saved there): nothing to read for.
    for (const status of ['in_review', 'approved'] as const) {
      await kit.db.update(t.investorFile).set({ status }).where(eq(t.investorFile.id, file.id))
      try {
        expect(
          refusal(await readAddress(kit.db, client, storage, engine, file.id, { documentId })),
        ).toMatchObject({ status: 409 })
      } finally {
        await kit.db
          .update(t.investorFile)
          .set({ status: 'update_due' })
          .where(eq(t.investorFile.id, file.id))
      }
    }
    await expect(
      readAddress(kit.db, client, storage, null, file.id, { documentId }),
    ).rejects.toBeInstanceOf(ReadingUnavailable)
    expect(calls).toBe(before)
    await setLimit(kit.db, CAPS.readings.parameter, 0)
    expect(
      refusal(await readAddress(kit.db, client, storage, engine, file.id, { documentId })),
    ).toMatchObject({ status: 429 })
    expect(calls).toBe(before)
  })
})
