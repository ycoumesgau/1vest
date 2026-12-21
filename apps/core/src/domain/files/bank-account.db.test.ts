import { and, eq, inArray, isNull, ne } from 'drizzle-orm'
import { afterAll, beforeAll, describe, expect, it } from 'vitest'
import * as t from '../db/schema'
import { getFile } from '../reads'
import { shareClassId } from '../seed/funds'
import { CLIENT_HOLDER, type Kit, openKit, PEOPLE, refusal, TEST_SECRET, value } from '../test-kit'
import { changeBankAccount, requestBankAccountCode } from './bank-account'
import { RIB_CATEGORY } from './bank-reading'
import { confirmFile } from './confirmation'

/**
 * INV-101 « Coordonnées bancaires » (D1 frames.md 6, change of bank account): on an approved
 * file, the holder changes the account, the RIB filed first, confirmed by a code; the block reads
 * « En cours de contrôle » and the debit planned waits for a new mandate.
 */
let kit: Kit
beforeAll(async () => {
  kit = await openKit()
}, 180_000)
afterAll(async () => kit?.close())

const VCE3_A = shareClassId('onevest-capital-europe-3', 'A')
/** Another account, visibly fictitious (zeros) with its check digits. */
const OTHER_IBAN = 'FR29 0000 0000 0000 0000 0001 234'
const fileOf = async () => {
  const [file] = await kit.db
    .select()
    .from(t.investorFile)
    .where(and(eq(t.investorFile.holderId, CLIENT_HOLDER), eq(t.investorFile.isCurrent, 'yes')))
  if (!file) throw new Error('no file')
  return file
}
const accountBlock = async (fileId: string) => {
  const [block] = await kit.db
    .select()
    .from(t.fileBlock)
    .where(
      and(
        eq(t.fileBlock.investorFileId, fileId),
        eq(t.fileBlock.kind, 'bank_details'),
        isNull(t.fileBlock.supersededAt),
      ),
    )
  return block
}
const newAccount = async () => ({
  iban: OTHER_IBAN,
  bic: 'BNPAFRPPXXX',
  accountHolder: 'Camille Vasseur',
  documentId: await kit.personalDocument(CLIENT_HOLDER, RIB_CATEGORY),
})
/** An order of client 1 paid by direct debit, its mandate signed with the form: a debit is planned. */
async function debitPlanned() {
  const signed = await kit.advisedToSigned({
    shareClassId: VCE3_A,
    amount: 2_500_000,
    answers: { paymentMethod: 'direct_debit' },
  })
  const approved = value(await kit.check(await kit.middle(), signed.id))
  return approved
}

describe('a change of bank account on an approved file', () => {
  it('warns of the debit planned, then, with the code, saves the account and suspends it', async () => {
    const order = await debitPlanned()
    const file = await fileOf()
    expect(file.status).toBe('approved')
    const client = await kit.client()
    const read = value(await getFile(kit.db, client.rights, file.id))
    expect(read.plannedDebit).toMatchObject({
      subscriptionId: order.id,
      amount: expect.any(Number),
      fundName: '1vest Capital Europe 3',
    })
    expect(/^\d{4}-\d{2}-\d{2}$/.test(read.plannedDebit?.date ?? '')).toBe(true)
    // The next one: a debit planned a day earlier, on the same order, is the one shown.
    const day = read.plannedDebit?.date as string
    const earlier = new Date(`${day}T12:00:00Z`)
    earlier.setUTCDate(earlier.getUTCDate() - 1)
    const [first] = await kit.db
      .insert(t.payment)
      .values({
        subscriptionId: order.id,
        direction: 'incoming',
        expectedAmount: 1_234_500,
        method: 'direct_debit',
        reference: `TEST-EARLIER-${order.id.slice(0, 8)}`,
        plannedOn: earlier.toISOString().slice(0, 10),
      })
      .returning({ id: t.payment.id })
    try {
      expect(value(await getFile(kit.db, client.rights, file.id)).plannedDebit).toMatchObject({
        amount: 1_234_500,
        date: earlier.toISOString().slice(0, 10),
      })
    } finally {
      await kit.db.delete(t.payment).where(eq(t.payment.id, first?.id as string))
    }
    // The facts atop the file: her identity card ends before the review; her adviser attested.
    expect(read.nextUpdate).toEqual({ dueOn: '2027-02-14', reason: 'identity' })
    // The latest attestation that stands: the order's own, newer than the seed's.
    expect(read.suitability).toMatchObject({
      type: 'adviser_attestation',
      by: { name: 'Julien Abadie', firm: 'Hélianthe Patrimoine' },
      subscription: { id: order.id, fundName: '1vest Capital Europe 3' },
    })
    // Her move to another firm leaves the attestation with the firm of the adviser who made it.
    const [{ firmId, householdId } = { firmId: null, householdId: null }] = await kit.db
      .select({ firmId: t.holder.adviserFirmId, householdId: t.holder.householdId })
      .from(t.holder)
      .where(eq(t.holder.id, CLIENT_HOLDER))
    const [elsewhere] = await kit.db
      .select({ id: t.firmMembership.adviserFirmId })
      .from(t.firmMembership)
      .where(ne(t.firmMembership.adviserFirmId, firmId as string))
      .limit(1)
    await kit.db
      .update(t.holder)
      // Her household is the first firm's: she leaves it with the firm.
      .set({ adviserFirmId: elsewhere?.id as string, householdId: null })
      .where(eq(t.holder.id, CLIENT_HOLDER))
    try {
      expect(value(await getFile(kit.db, client.rights, file.id)).suitability?.by).toEqual({
        name: 'Julien Abadie',
        firm: 'Hélianthe Patrimoine',
      })
    } finally {
      await kit.db
        .update(t.holder)
        .set({ adviserFirmId: firmId, householdId })
        .where(eq(t.holder.id, CLIENT_HOLDER))
    }
    // A newer test that blocked, or one past its end, does not stand.
    const later = new Date(Date.now() + 60_000)
    const extra = await kit.db
      .insert(t.suitability)
      .values([
        { holderId: CLIENT_HOLDER, type: 'appropriateness_test', result: 'blocked', doneAt: later },
        {
          holderId: CLIENT_HOLDER,
          type: 'appropriateness_test',
          result: 'appropriate',
          doneAt: later,
          validUntil: '2026-01-01',
        },
      ])
      .returning({ id: t.suitability.id })
    try {
      expect(value(await getFile(kit.db, client.rights, file.id)).suitability?.type).toBe(
        'adviser_attestation',
      )
    } finally {
      await kit.db.delete(t.suitability).where(
        inArray(
          t.suitability.id,
          extra.map((e) => e.id),
        ),
      )
    }
    // The debit of an order her firm does not read (made alone, not shown, #253): not its warning.
    const [{ channel } = { channel: 'advised' as const }] = await kit.db
      .select({ channel: t.subscription.channel })
      .from(t.subscription)
      .where(eq(t.subscription.id, order.id))
    await kit.db
      .update(t.subscription)
      .set({ channel: 'direct' })
      .where(eq(t.subscription.id, order.id))
    try {
      const adviser = await kit.adviser()
      const seen = value(await getFile(kit.db, adviser.rights, file.id))
      expect(seen.plannedDebit).toBe(null)
      // Nor the order its suitability was for: the attestation stands, the order is not named.
      expect(seen.suitability).toMatchObject({ type: 'adviser_attestation', subscription: null })
      const own = value(await getFile(kit.db, client.rights, file.id))
      expect(own.plannedDebit).not.toBe(null)
      expect(own.suitability?.subscription?.id).toBe(order.id)
    } finally {
      await kit.db.update(t.subscription).set({ channel }).where(eq(t.subscription.id, order.id))
    }

    const sent = value(await requestBankAccountCode(kit.db, client, file.id, TEST_SECRET))
    expect(sent.to.includes('•')).toBe(true)
    // The e-mail says what the code confirms (`email/compose.test.ts`), never the account.
    const [mail] = await kit.db
      .select()
      .from(t.outboxMessage)
      .where(eq(t.outboxMessage.recipientUserId, PEOPLE.client))
      .orderBy(t.outboxMessage.createdAt)
      .then((rows) => rows.slice(-1))
    expect(mail?.params).toMatchObject({ mode: 'bank_account' })

    const account = await newAccount()
    const former = (await accountBlock(file.id))?.data as { iban: string }
    // A wrong code counts an attempt and changes nothing.
    expect(
      refusal(await changeBankAccount(kit.db, client, file.id, account, '000000', TEST_SECRET)),
    ).toMatchObject({ status: 400, fields: { code: 'invalid' } })
    expect((await accountBlock(file.id))?.data).not.toMatchObject({ iban: OTHER_IBAN })

    const changed = value(
      await changeBankAccount(kit.db, client, file.id, account, sent.code, TEST_SECRET),
    )
    expect(changed.block).toMatchObject({
      kind: 'bank_details',
      status: 'pending_validation',
      source: 'holder',
    })
    expect(changed.suspended).toEqual([
      {
        subscriptionId: order.id,
        reference: order.reference,
        fundName: '1vest Capital Europe 3',
      },
    ])
    // The file keeps its approval; the mandate ended; nothing is planned any more.
    expect((await fileOf()).status).toBe('approved')
    const [mandate] = await kit.db
      .select()
      .from(t.mandate)
      .where(eq(t.mandate.subscriptionId, order.id))
    expect(mandate?.endedAs).toBe('account_changed')
    const after = value(await getFile(kit.db, client.rights, file.id))
    expect(after.plannedDebit).toBe(null)
    // « remplace FR76 … »: the account it replaces, read again after a reload.
    expect(after.blocks.find((b) => b.kind === 'bank_details')).toMatchObject({
      status: 'pending_validation',
      replacesIban: former.iban,
    })
    expect(typeof former.iban === 'string' && former.iban !== OTHER_IBAN).toBe(true)
    const actions = (
      await kit.db.select().from(t.timelineEvent).where(eq(t.timelineEvent.subjectId, file.id))
    ).map((e) => e.action)
    expect(actions.includes('file.bank_account_changed')).toBe(true)
    // The code is used once.
    expect(
      refusal(await changeBankAccount(kit.db, client, file.id, account, sent.code, TEST_SECRET)),
    ).toMatchObject({ status: 400 })
  })

  it('is the holder’s own, on an approved file, with the four fields and a RIB of theirs', async () => {
    const file = await fileOf()
    const client = await kit.client()
    const account = await newAccount()
    for (const w of [
      await kit.adviser(),
      await kit.middle(),
      { ...client, onBehalfOfHolderId: CLIENT_HOLDER },
    ]) {
      expect(refusal(await requestBankAccountCode(kit.db, w, file.id, TEST_SECRET))).toMatchObject({
        status: 403,
      })
      expect(
        refusal(await changeBankAccount(kit.db, w, file.id, account, '123456', TEST_SECRET)),
      ).toMatchObject({ status: 403 })
    }
    // Each field is required, before a code is checked.
    const sent = value(await requestBankAccountCode(kit.db, client, file.id, TEST_SECRET))
    expect(
      refusal(
        await changeBankAccount(
          kit.db,
          client,
          file.id,
          { iban: OTHER_IBAN },
          sent.code,
          TEST_SECRET,
        ),
      ),
    ).toMatchObject({
      status: 400,
      fields: { bic: 'required', accountHolder: 'required', documentId: 'required' },
    })
    // An IBAN that fails its check: refused before the code, which stays unused.
    expect(
      refusal(
        await changeBankAccount(
          kit.db,
          client,
          file.id,
          { ...account, iban: 'FR00 0000 0000 0000 0000 0001 234' },
          sent.code,
          TEST_SECRET,
        ),
      ),
    ).toMatchObject({ status: 400, fields: { iban: 'iban_check' } })
    // A RIB that is not theirs, another holder's or deleted: refused, the code left unused.
    const [another] = await kit.db
      .select({ id: t.holder.id })
      .from(t.holder)
      .where(ne(t.holder.id, CLIENT_HOLDER))
      .limit(1)
    expect(
      refusal(
        await changeBankAccount(
          kit.db,
          client,
          file.id,
          { ...account, documentId: await kit.personalDocument(another?.id, 'bank_details') },
          sent.code,
          TEST_SECRET,
        ),
      ),
    ).toMatchObject({ status: 400, fields: { documentId: 'unknown_document' } })
    const theirs = await kit.personalDocument(CLIENT_HOLDER)
    await kit.db.update(t.document).set({ deletedAt: new Date() }).where(eq(t.document.id, theirs))
    expect(
      refusal(
        await changeBankAccount(
          kit.db,
          client,
          file.id,
          { ...account, documentId: theirs },
          sent.code,
          TEST_SECRET,
        ),
      ),
    ).toMatchObject({ status: 400, fields: { documentId: 'unknown_document' } })
    const [code] = await kit.db
      .select()
      .from(t.signatureCode)
      .where(eq(t.signatureCode.investorFileId, file.id))
      .orderBy(t.signatureCode.createdAt)
      .then((rows) => rows.slice(-1))
    expect(code?.usedAt).toBe(null)
    // While the file is open to her, the account is a block like the others, not this change.
    await kit.db
      .update(t.investorFile)
      .set({ status: 'update_due' })
      .where(eq(t.investorFile.id, file.id))
    try {
      expect(
        refusal(await requestBankAccountCode(kit.db, client, file.id, TEST_SECRET)),
      ).toMatchObject({
        status: 409,
      })
      expect(
        refusal(await changeBankAccount(kit.db, client, file.id, account, sent.code, TEST_SECRET)),
      ).toMatchObject({ status: 409 })
      // A code sent for the account never confirms the file, though the file's status moved.
      expect(
        refusal(await confirmFile(kit.db, client, file.id, { code: sent.code }, TEST_SECRET)),
      ).toMatchObject({ status: 400, fields: { code: 'invalid' } })
    } finally {
      await kit.db
        .update(t.investorFile)
        .set({ status: 'approved' })
        .where(eq(t.investorFile.id, file.id))
    }
    // An approved file no longer current: no code.
    await kit.db
      .update(t.investorFile)
      .set({ isCurrent: null })
      .where(eq(t.investorFile.id, file.id))
    try {
      expect(
        refusal(await requestBankAccountCode(kit.db, client, file.id, TEST_SECRET)),
      ).toMatchObject({ status: 409 })
    } finally {
      await kit.db
        .update(t.investorFile)
        .set({ isCurrent: 'yes' })
        .where(eq(t.investorFile.id, file.id))
    }
  })

  it('« Renvoyer le code » ends the earlier one, five codes an hour at most', async () => {
    const file = await fileOf()
    const client = await kit.client()
    const codes = () =>
      kit.db
        .select()
        .from(t.signatureCode)
        .where(eq(t.signatureCode.investorFileId, file.id))
        .orderBy(t.signatureCode.createdAt)
    const mails = async () =>
      (
        await kit.db
          .select({ id: t.outboxMessage.id })
          .from(t.outboxMessage)
          .where(eq(t.outboxMessage.recipientUserId, PEOPLE.client))
      ).length
    let refused: unknown = null
    for (let i = 0; i < 6 && !refused; i++) {
      const before = (await codes()).slice(-1)[0]
      const asked = await requestBankAccountCode(kit.db, client, file.id, TEST_SECRET)
      if (!asked.ok) {
        refused = asked
        break
      }
      // The code before, unused, ends with the new one.
      if (before && !before.usedAt) {
        const [ended] = (await codes()).filter((c) => c.id === before.id)
        expect((ended?.expiresAt.getTime() ?? Infinity) <= Date.now()).toBe(true)
      }
    }
    expect(refused).toMatchObject({ status: 429 })
    const sent = await mails()
    expect(
      refusal(await requestBankAccountCode(kit.db, client, file.id, TEST_SECRET)),
    ).toMatchObject({ status: 429 })
    expect(await mails()).toBe(sent)
  })
})
