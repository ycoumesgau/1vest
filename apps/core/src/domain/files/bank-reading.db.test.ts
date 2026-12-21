import { and, eq, ne } from 'drizzle-orm'
import { afterAll, beforeAll, describe, expect, it } from 'vitest'
import * as t from '../db/schema'
import { CAPS, DOCUMENT_READ } from '../demo/caps'
import { setLimit } from '../demo/limit-testing'
import { memoryStorage } from '../documents/storage'
import { seedId } from '../seed/ids'
import { ReadingUnavailable } from '../subscriptions/paper-reading'
import { CLIENT_HOLDER, type Kit, openKit, PEOPLE, refusal, TEST_SECRET, value } from '../test-kit'
import { changeBankAccount, requestBankAccountCode } from './bank-account'
import { RIB_CATEGORY, RIB_PROPOSED, type RibRead, readRib } from './bank-reading'

/**
 * « Coordonnées bancaires », the RIB dropped first (« Pièce d'abord »): the engine reads it, the
 * account is proposed as the block holds it, the reading counts in the day's share, and the
 * change of account keeps, field by field, what it kept of the reading.
 */
let kit: Kit
beforeAll(async () => {
  kit = await openKit()
}, 180_000)
afterAll(async () => kit?.close())

const storage = memoryStorage()
const IBAN = 'FR29 0000 0000 0000 0000 0001 234'
let read: RibRead = { iban: null, bic: null, accountHolder: null }
let calls = 0
const engine = {
  rib: async () => {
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
/** A RIB of this holder, its bytes stored. */
async function rib(holderId = CLIENT_HOLDER, category = RIB_CATEGORY) {
  const id = await kit.personalDocument(holderId, category)
  const [doc] = await kit.db.select().from(t.document).where(eq(t.document.id, id))
  await storage.write(doc?.storageKey as string, Buffer.from('%PDF-1.7\n'))
  return id
}
const lines = async (fileId: string, action: string) =>
  kit.db
    .select()
    .from(t.timelineEvent)
    .where(and(eq(t.timelineEvent.subjectId, fileId), eq(t.timelineEvent.action, action)))

describe('the reading of a RIB', () => {
  it('proposes the account as the block holds it, never a misread IBAN, and logs no account', async () => {
    const file = await fileOf()
    const client = await kit.client()
    const documentId = await rib()
    read = {
      iban: 'fr29 0000 0000 0000 0000 0001 234',
      bic: 'bnpa fr pp xxx',
      accountHolder: ' Camille Vasseur ',
    }
    const proposed = value(await readRib(kit.db, client, storage, engine, file.id, { documentId }))
    expect(proposed).toEqual({
      documentId,
      iban: 'FR2900000000000000000001234',
      bic: 'BNPAFRPPXXX',
      accountHolder: 'Camille Vasseur',
      read: 3,
    })
    // A digit misread breaks the IBAN's check: nothing is proposed for it, nor a BIC too short.
    read = { iban: 'FR29 0000 0000 0000 0000 0001 235', bic: 'BNPAFR', accountHolder: null }
    expect(
      value(await readRib(kit.db, client, storage, engine, file.id, { documentId })),
    ).toMatchObject({ iban: null, bic: null, accountHolder: null, read: 0 })
    // Each reading counts in the day's share; the proposal's line keeps digests, not the account.
    expect((await lines(file.id, DOCUMENT_READ)).length).toBe(2)
    const proposals = await lines(file.id, RIB_PROPOSED)
    expect(proposals.length).toBe(2)
    expect(proposals.every((p) => p.visibleToClient === 'no')).toBe(true)
    expect(JSON.stringify(proposals).includes('0001234')).toBe(false)
    expect(JSON.stringify(proposals).includes('Vasseur')).toBe(false)
    // The piece keeps its latest reading that read something, for BO-21's line 9 (#218): the
    // first one, the misread one after it read nothing; and no other piece, of hers or another's.
    const keptOf = async (id: string) =>
      (await kit.db.select().from(t.document).where(eq(t.document.id, id)))[0]?.ribRead ?? null
    const first = { accountHolder: 'Camille Vasseur', iban: 'FR2900000000000000000001234' }
    expect(await keptOf(documentId)).toEqual(first)
    const hers = await rib()
    const other = await rib(seedId('holder', 'client-ravier'))
    read = { iban: IBAN, bic: null, accountHolder: 'C. Vasseur' }
    value(await readRib(kit.db, client, storage, engine, file.id, { documentId }))
    expect(await keptOf(documentId)).toEqual({
      accountHolder: 'C. Vasseur',
      iban: 'FR2900000000000000000001234',
    })
    expect([await keptOf(hers), await keptOf(other)]).toEqual([null, null])
  })

  it('reads only a RIB of the holder, on a current file open or approved, within the day’s share', async () => {
    const file = await fileOf()
    const client = await kit.client()
    const before = calls
    // Another category, another holder's RIB, a deleted one: not a RIB of this file.
    const other = await rib(CLIENT_HOLDER, 'suitability_report')
    const [another] = await kit.db
      .select({ id: t.holder.id })
      .from(t.holder)
      .where(ne(t.holder.id, CLIENT_HOLDER))
      .limit(1)
    const theirs = await rib(another?.id)
    const deleted = await rib()
    await kit.db.update(t.document).set({ deletedAt: new Date() }).where(eq(t.document.id, deleted))
    for (const documentId of [other, theirs, deleted, 'not-an-id']) {
      expect(
        refusal(await readRib(kit.db, client, storage, engine, file.id, { documentId })),
      ).toMatchObject({ status: 400, fields: { documentId: 'unknown_document' } })
    }
    for (const documentId of [undefined, ' ']) {
      expect(
        refusal(await readRib(kit.db, client, storage, engine, file.id, { documentId })),
      ).toMatchObject({ status: 400, fields: { documentId: 'required' } })
    }
    // Who may not fill the file reads nothing of it (sales does not read the file at all).
    expect(
      refusal(
        await readRib(kit.db, await kit.as(PEOPLE.sales, 'backoffice'), storage, engine, file.id, {
          documentId: await rib(),
        }),
      ),
    ).toMatchObject({ status: 404 })
    // A file in review is not written: no reading.
    const documentId = await rib()
    await kit.db
      .update(t.investorFile)
      .set({ status: 'in_review' })
      .where(eq(t.investorFile.id, file.id))
    try {
      expect(
        refusal(await readRib(kit.db, client, storage, engine, file.id, { documentId })),
      ).toMatchObject({ status: 409 })
    } finally {
      await kit.db
        .update(t.investorFile)
        .set({ status: 'approved' })
        .where(eq(t.investorFile.id, file.id))
    }
    // The day's share used up: 429, the engine not called.
    await setLimit(kit.db, CAPS.readings.parameter, 0)
    try {
      expect(
        refusal(await readRib(kit.db, client, storage, engine, file.id, { documentId })),
      ).toMatchObject({ status: 429, error: 'daily_cap', feature: 'readings' })
    } finally {
      await setLimit(kit.db, CAPS.readings.parameter, null)
    }
    expect(calls).toBe(before)
    // Without an engine, the route answers 503.
    await expect(readRib(kit.db, client, storage, null, file.id, { documentId })).rejects.toThrow(
      ReadingUnavailable,
    )
  })

  it('the change of account says which fields it kept as read and which it corrected', async () => {
    const file = await fileOf()
    const client = await kit.client()
    const documentId = await rib()
    read = { iban: IBAN, bic: 'BNPAFRPPXXX', accountHolder: 'Camille Vasseur' }
    value(await readRib(kit.db, client, storage, engine, file.id, { documentId }))
    const sent = value(await requestBankAccountCode(kit.db, client, file.id, TEST_SECRET))
    value(
      await changeBankAccount(
        kit.db,
        client,
        file.id,
        // The IBAN as read, spaced otherwise; the BIC corrected.
        {
          iban: IBAN.replace(/ /g, ''),
          bic: 'BNPAFRPP',
          accountHolder: 'Camille Vasseur',
          documentId,
        },
        sent.code,
        TEST_SECRET,
      ),
    )
    const [changed] = (await lines(file.id, 'file.bank_account_changed')).slice(-1)
    expect((changed?.after as { reading?: unknown } | undefined)?.reading).toEqual({
      documentId,
      fields: { iban: 'read', bic: 'corrected', accountHolder: 'read' },
      accepted: false,
    })
  })
})
