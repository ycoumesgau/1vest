import { and, count, desc, eq, isNull } from 'drizzle-orm'
import { afterAll, beforeAll, describe, expect, it } from 'vitest'
import * as t from '../db/schema'
import { accountOf } from '../payments/mandate'
import { getFile } from '../reads'
import { shareClassId } from '../seed/funds'
import { getChecks } from '../subscriptions/checks'
import { CLIENT_HOLDER, type Kit, openKit, refusal, TEST_SECRET, user, value } from '../test-kit'
import { bankAccountReview, refuseBankAccount, validateBankAccount } from './account-review'
import { changeBankAccount, confirmEnteredAccount, requestBankAccountCode } from './bank-account'
import { RIB_CATEGORY } from './bank-reading'
import { ACCOUNT_TASK, confirmBlock, saveBlock } from './blocks'
import { confirmUnchanged } from './reviews'

/**
 * D3 v133 BO-21-saisir-banque: « Un changement de compte est sensible : {nom} le confirme avec un
 * code dans son espace, puis la tâche « Valider le compte bancaire » s'ouvre au middle office ».
 * An account the back office enters on her approved file is hers once she confirms it by code,
 * as her own change (INV-45, rule 5): the task opens, the mandate on the former account ends.
 */
let kit: Kit
beforeAll(async () => {
  kit = await openKit()
}, 180_000)
afterAll(async () => kit?.close())

const VCE3_A = shareClassId('onevest-capital-europe-3', 'A')
/** Another account, visibly fictitious (zeros), with its check digits. */
const ENTERED_IBAN = 'FR69 0000 0000 0000 0000 0000 999'
const fileOf = async () => {
  const [file] = await kit.db
    .select()
    .from(t.investorFile)
    .where(and(eq(t.investorFile.holderId, CLIENT_HOLDER), eq(t.investorFile.isCurrent, 'yes')))
  if (!file) throw new Error('no file')
  return file
}
const accountBlock = async (fileId: string) =>
  (
    await kit.db
      .select()
      .from(t.fileBlock)
      .where(
        and(
          eq(t.fileBlock.investorFileId, fileId),
          eq(t.fileBlock.kind, 'bank_details'),
          isNull(t.fileBlock.supersededAt),
        ),
      )
  )[0]
const notices = async (code: string, fileId: string) =>
  (
    await kit.db
      .select({ n: count() })
      .from(t.notification)
      .where(and(eq(t.notification.code, code), eq(t.notification.subjectId, fileId)))
  )[0]?.n ?? 0
const openTasks = async (fileId: string) =>
  (
    await kit.db
      .select({ n: count() })
      .from(t.task)
      .where(
        and(
          eq(t.task.investorFileId, fileId),
          eq(t.task.kind, ACCOUNT_TASK),
          eq(t.task.status, 'open'),
        ),
      )
  )[0]?.n ?? 0

describe('an account the back office enters on an approved file', () => {
  it('tells her, waits for her code, then opens the review and ends the former mandate', async () => {
    const signed = await kit.advisedToSigned({
      shareClassId: VCE3_A,
      amount: 2_500_000,
      answers: { paymentMethod: 'direct_debit' },
    })
    value(await kit.check(await kit.middle(), signed.id))
    const file = await fileOf()
    expect(file.status).toBe('approved')
    const told = await notices('N16', file.id)
    const middle = { ...(await kit.middle()), source: 'email' as const }
    value(
      await saveBlock(kit.db, middle, file.id, {
        kind: 'bank_details',
        data: {
          iban: 'FR29 0000 0000 0000 0000 0001 234',
          bic: 'BNPAFRPPXXX',
          accountHolder: 'Camille Vasseur',
        },
        receivedAt: new Date().toISOString().slice(0, 10),
        reason: 'Nouveau compte donné par e-mail.',
      }),
    )
    // She is told, as for declarative data entered for her.
    expect((await notices('N16', file.id)) > told).toBe(true)
    const entered = await accountBlock(file.id)
    expect(entered?.confirmedByHolderAt).toBe(null)
    const client = await kit.client()
    // Without its code, nothing is confirmed; the mandate still stands.
    expect(refusal(await confirmBlock(kit.db, client, entered?.id as string))).toMatchObject({
      status: 400,
      fields: { code: 'required' },
    })
    expect(
      refusal(
        await confirmEnteredAccount(kit.db, client, entered?.id as string, undefined, TEST_SECRET),
      ),
    ).toMatchObject({ fields: { code: 'required' } })
    expect(
      refusal(
        await confirmEnteredAccount(kit.db, client, entered?.id as string, '000000', TEST_SECRET),
      ),
    ).toMatchObject({ status: 400, fields: { code: 'invalid' } })
    const mandate = async () =>
      (await kit.db.select().from(t.mandate).where(eq(t.mandate.subscriptionId, signed.id)))[0]
    expect((await accountBlock(file.id))?.confirmedByHolderAt).toBe(null)
    expect((await mandate())?.endedAs ?? null).toBe(null)
    expect(await openTasks(file.id)).toBe(0)
    // With it: hers, reviewed by the middle office, the former mandate ended.
    const sent = value(await requestBankAccountCode(kit.db, client, file.id, TEST_SECRET))
    value(
      await confirmEnteredAccount(kit.db, client, entered?.id as string, sent.code, TEST_SECRET),
    )
    expect((await accountBlock(file.id))?.confirmedByHolderAt === null).toBe(false)
    expect((await mandate())?.endedAs).toBe('account_changed')
    expect(await openTasks(file.id)).toBe(1)
    const [line] = await kit.db
      .select({ after: t.timelineEvent.after, client: t.timelineEvent.visibleToClient })
      .from(t.timelineEvent)
      .where(
        and(
          eq(t.timelineEvent.subjectId, file.id),
          eq(t.timelineEvent.action, 'file.bank_account_changed'),
        ),
      )
      .orderBy(desc(t.timelineEvent.seq))
      .limit(1)
    expect([line?.client, line?.after]).toEqual([
      'no',
      { method: 'email_code', entered: true, blockId: entered?.id, reading: null },
    ])
    // The middle office reviews it as her own change, and validates it.
    const staff = await kit.middle()
    const review = value(await bankAccountReview(kit.db, staff.rights, file.id))
    expect([review.confirmedBy, review.checks.confirmed_by_code]).toEqual(['email_code', 'ok'])
    value(
      await validateBankAccount(kit.db, staff, file.id, {
        version: (await accountBlock(file.id))?.version,
      }),
    )
    expect([(await accountBlock(file.id))?.status, await openTasks(file.id)]).toEqual([
      'up_to_date',
      0,
    ])
    // The code is spent, and the account confirmed: nothing more to confirm with it.
    const [code] = await kit.db
      .select({ usedAt: t.signatureCode.usedAt })
      .from(t.signatureCode)
      .where(eq(t.signatureCode.investorFileId, file.id))
      .orderBy(desc(t.signatureCode.createdAt))
      .limit(1)
    expect(code?.usedAt instanceof Date).toBe(true)
    expect(
      refusal(
        await confirmEnteredAccount(kit.db, client, entered?.id as string, sent.code, TEST_SECRET),
      ),
    ).toMatchObject({ status: 409, error: 'wrong_status' })
  })

  it('is not confirmed by « Tout est exact »; a debit signed meanwhile is on her own account', async () => {
    const file = await fileOf()
    const hers = (await accountBlock(file.id))?.data as { iban: string }
    const middle = { ...(await kit.middle()), source: 'post' as const }
    value(
      await saveBlock(kit.db, middle, file.id, {
        kind: 'bank_details',
        data: { iban: ENTERED_IBAN, bic: 'BNPAFRPPXXX', accountHolder: 'Camille Vasseur' },
        receivedAt: new Date().toISOString().slice(0, 10),
        reason: 'Nouveau compte donné par courrier.',
      }),
    )
    // She signs an order by debit meanwhile: it goes through, on the account she confirmed.
    const signed = await kit.advisedToSigned({
      shareClassId: VCE3_A,
      amount: 2_500_000,
      answers: { paymentMethod: 'direct_debit' },
    })
    const entered = await accountBlock(file.id)
    expect(entered?.confirmedByHolderAt).toBe(null)
    const mandate = async () =>
      (await kit.db.select().from(t.mandate).where(eq(t.mandate.subscriptionId, signed.id)))[0]
    expect((await mandate())?.accountIban.replace(/\s/g, '')).toBe(hers.iban.replace(/\s/g, ''))
    // Nor does the order's check wait for it: line 12 counts no account awaiting her code.
    const twelve = value(
      await getChecks(kit.db, (await kit.middle()).rights, signed.id),
    ).lines.find((l) => l.n === 12)
    expect(twelve?.result === 'block').toBe(false)
    // Neither a preparer nor her adviser on her behalf confirms it, with a code or without.
    const other = user('lp2-admin')
    const [grant] = await kit.db
      .insert(t.accessGrant)
      .values({
        userId: other,
        scope: 'holder',
        holderId: CLIENT_HOLDER,
        role: 'preparer',
        startsAt: new Date(),
      })
      .returning({ id: t.accessGrant.id })
    try {
      const preparer = await kit.as(other, 'investor')
      const adviser = { ...(await kit.adviser()), onBehalfOfHolderId: CLIENT_HOLDER }
      for (const w of [preparer, adviser]) {
        for (const code of [undefined, '123456']) {
          expect(
            refusal(
              await confirmEnteredAccount(kit.db, w, entered?.id as string, code, TEST_SECRET),
            ),
          ).toMatchObject({ status: 403 })
        }
      }
    } finally {
      await kit.db.delete(t.accessGrant).where(eq(t.accessGrant.id, grant?.id as string))
    }
    // Validated meanwhile at compliance's review: her code asks no second review, and ends the
    // mandate signed on her former account.
    await kit.db
      .update(t.fileBlock)
      .set({ status: 'up_to_date' })
      .where(eq(t.fileBlock.id, entered?.id as string))
    const client = await kit.client()
    const sent = value(await requestBankAccountCode(kit.db, client, file.id, TEST_SECRET))
    value(
      await confirmEnteredAccount(kit.db, client, entered?.id as string, sent.code, TEST_SECRET),
    )
    expect([await openTasks(file.id), (await mandate())?.endedAs]).toEqual([0, 'account_changed'])
  })

  it('awaits her code still once an update opened, and no confirmation of the update takes it', async () => {
    const file = await fileOf()
    expect(file.status).toBe('approved')
    const hers = (await accountOf(kit.db, CLIENT_HOLDER))?.iban
    const middle = { ...(await kit.middle()), source: 'phone' as const }
    value(
      await saveBlock(kit.db, middle, file.id, {
        kind: 'bank_details',
        data: {
          iban: 'FR29 0000 0000 0000 0000 0001 234',
          bic: 'BNPAFRPPXXX',
          accountHolder: 'Camille Vasseur',
        },
        receivedAt: new Date().toISOString().slice(0, 10),
        reason: 'Nouveau compte donné au téléphone.',
      }),
    )
    const entered = await accountBlock(file.id)
    const client = await kit.client()
    const awaits = async () =>
      value(await getFile(kit.db, client.rights, file.id)).blocks.find((b) => b.id === entered?.id)
        ?.awaitsCode
    expect(await awaits()).toBe(true)
    // Its review date reached, the file awaits its update, as the schedule turns it.
    await kit.db
      .update(t.investorFile)
      .set({ status: 'update_due' })
      .where(eq(t.investorFile.id, file.id))
    // No mandate names it, no confirmation without its code takes it.
    expect((await accountOf(kit.db, CLIENT_HOLDER))?.iban).toBe(hers)
    expect(refusal(await confirmBlock(kit.db, client, entered?.id as string))).toMatchObject({
      status: 400,
      fields: { code: 'required' },
    })
    value(await confirmUnchanged(kit.db, client, file.id))
    expect([(await accountBlock(file.id))?.confirmedByHolderAt, await awaits()]).toEqual([
      null,
      true,
    ])
    expect((await accountOf(kit.db, CLIENT_HOLDER))?.iban).toBe(hers)
    // Her code, asked on the file as it now stands, makes it hers.
    const sent = value(await requestBankAccountCode(kit.db, client, file.id, TEST_SECRET))
    value(
      await confirmEnteredAccount(kit.db, client, entered?.id as string, sent.code, TEST_SECRET),
    )
    expect([
      (await accountOf(kit.db, CLIENT_HOLDER))?.iban.replace(/\s/g, ''),
      await awaits(),
    ]).toEqual(['FR2900000000000000000001234', false])
  })

  it('refuses an account with a blocking point at her code; entered during an update, asks none', async () => {
    const file = await fileOf()
    const setStatus = (status: 'approved' | 'update_due') =>
      kit.db.update(t.investorFile).set({ status }).where(eq(t.investorFile.id, file.id))
    await setStatus('approved')
    const client = await kit.client()
    const enter = async (iban: string, source: 'email' | 'post') =>
      value(
        await saveBlock(kit.db, { ...(await kit.middle()), source }, file.id, {
          kind: 'bank_details',
          data: { iban, bic: 'BNPAFRPPXXX', accountHolder: 'Camille Vasseur' },
          receivedAt: new Date().toISOString().slice(0, 10),
          reason: 'Nouveau compte reçu.',
        }),
      )
    // Its check digits wrong: as her own change, refused before an attempt is counted.
    await enter('FR00 0000 0000 0000 0000 0001 234', 'email')
    const wrong = await accountBlock(file.id)
    const sent = value(await requestBankAccountCode(kit.db, client, file.id, TEST_SECRET))
    expect(
      refusal(
        await confirmEnteredAccount(kit.db, client, wrong?.id as string, sent.code, TEST_SECRET),
      ),
    ).toMatchObject({ status: 400, fields: { iban: expect.any(String) } })
    expect((await accountBlock(file.id))?.confirmedByHolderAt).toBe(null)
    // During an update compliance reviews: no N16, no code, a preparer may confirm it as before.
    await setStatus('update_due')
    const told = await notices('N16', file.id)
    await enter(ENTERED_IBAN, 'post')
    expect(await notices('N16', file.id)).toBe(told)
    const entered = await accountBlock(file.id)
    const other = user('lp2-admin')
    const [grant] = await kit.db
      .insert(t.accessGrant)
      .values({
        userId: other,
        scope: 'holder',
        holderId: CLIENT_HOLDER,
        role: 'preparer',
        startsAt: new Date(),
      })
      .returning({ id: t.accessGrant.id })
    try {
      value(await confirmBlock(kit.db, await kit.as(other, 'investor'), entered?.id as string))
    } finally {
      await kit.db.delete(t.accessGrant).where(eq(t.accessGrant.id, grant?.id as string))
    }
    expect((await accountBlock(file.id))?.confirmedByHolderAt === null).toBe(false)
  })

  it('is never brought back by the refusal of her own change, never having been hers', async () => {
    const file = await fileOf()
    await kit.db
      .update(t.investorFile)
      .set({ status: 'approved' })
      .where(eq(t.investorFile.id, file.id))
    await kit.db
      .update(t.fileBlock)
      .set({ status: 'up_to_date' })
      .where(eq(t.fileBlock.id, (await accountBlock(file.id))?.id as string))
    const hers = (await accountBlock(file.id))?.data as { iban: string }
    const middle = { ...(await kit.middle()), source: 'email' as const }
    value(
      await saveBlock(kit.db, middle, file.id, {
        kind: 'bank_details',
        data: {
          iban: 'FR29 0000 0000 0000 0000 0001 234',
          bic: 'BNPAFRPPXXX',
          accountHolder: 'Camille Vasseur',
        },
        receivedAt: new Date().toISOString().slice(0, 10),
        reason: 'Nouveau compte donné par e-mail.',
      }),
    )
    // Validated at a review meanwhile, still not confirmed by her code.
    await kit.db
      .update(t.fileBlock)
      .set({ status: 'up_to_date' })
      .where(eq(t.fileBlock.id, (await accountBlock(file.id))?.id as string))
    // She changes it herself, and the middle office refuses her change.
    const client = await kit.client()
    const sent = value(await requestBankAccountCode(kit.db, client, file.id, TEST_SECRET))
    const changed = value(
      await changeBankAccount(
        kit.db,
        client,
        file.id,
        {
          iban: 'FR30 0000 0000 0000 0000 0005 678',
          bic: 'BNPAFRPPXXX',
          accountHolder: 'Camille Vasseur',
          documentId: await kit.personalDocument(CLIENT_HOLDER, RIB_CATEGORY),
        },
        sent.code,
        TEST_SECRET,
      ),
    )
    value(
      await refuseBankAccount(kit.db, await kit.middle(), file.id, {
        version: changed.block.version,
        reason: 'RIB illisible.',
        sharedReason: 'Le RIB envoyé est illisible.',
      }),
    )
    // Her account before is hers again, not the one she never confirmed.
    const back = await accountBlock(file.id)
    expect([
      (back?.data as { iban?: string } | undefined)?.iban,
      (await accountOf(kit.db, CLIENT_HOLDER))?.iban,
    ]).toEqual([hers.iban, hers.iban])
  })
})
