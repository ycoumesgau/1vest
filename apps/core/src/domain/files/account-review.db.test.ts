import { and, eq, inArray, isNull } from 'drizzle-orm'
import { afterAll, beforeAll, describe, expect, it } from 'vitest'
import * as t from '../db/schema'
import { payByTransfer } from '../payments/service'
import { getFile, timeline } from '../reads'
import { shareClassId } from '../seed/funds'
import { CLIENT_HOLDER, type Kit, openKit, PEOPLE, refusal, TEST_SECRET, value } from '../test-kit'
import { writer } from '../write'
import {
  ACCOUNT_REFUSED,
  bankAccountReview,
  refuseBankAccount,
  validateBankAccount,
} from './account-review'
import { ACCOUNT_TASK, changeBankAccount, requestBankAccountCode } from './bank-account'
import { RIB_CATEGORY } from './bank-reading'
import { saveBlock } from './blocks'
import { confirmUnchanged, runFileSchedule } from './reviews'

/**
 * « Valider le compte bancaire » (INV-45, rule 5; D3 v119 BO-10-compte-bancaire, BO-41-compte):
 * an account the holder changed on her approved file waits for the middle office, which
 * validates it when its five checks pass, or refuses it with a reason she reads, the former
 * account hers again and the orders that waited for a mandate turned to the transfer (N18).
 * And « Rien n'a changé » on an approved file confirms only what is the holder's to confirm.
 */
let kit: Kit
beforeAll(async () => {
  kit = await openKit()
})
afterAll(async () => kit?.close())

const VCE3_A = shareClassId('onevest-capital-europe-3', 'A')
/** Other accounts, visibly fictitious (zeros) with their check digits. */
const OTHER_IBAN = 'FR29 0000 0000 0000 0000 0001 234'
const THIRD_IBAN = 'FR05 0000 0000 0000 0000 0002 345'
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
  if (!block) throw new Error('no account')
  return block
}
const account = async (iban: string) => ({
  iban,
  bic: 'BNPAFRPPXXX',
  accountHolder: 'Camille Vasseur',
  documentId: await kit.personalDocument(CLIENT_HOLDER, RIB_CATEGORY),
})
/** The holder changes her account with the code sent to her. */
async function change(fileId: string, iban: string) {
  const client = await kit.client()
  const sent = value(await requestBankAccountCode(kit.db, client, fileId, TEST_SECRET))
  return value(
    await changeBankAccount(kit.db, client, fileId, await account(iban), sent.code, TEST_SECRET),
  )
}
const tasks = async (fileId: string, status: 'open' | 'done') =>
  kit.db
    .select({ role: t.task.role, doneBy: t.task.doneBy })
    .from(t.task)
    .where(
      and(
        eq(t.task.investorFileId, fileId),
        eq(t.task.kind, ACCOUNT_TASK),
        eq(t.task.status, status),
      ),
    )
const compact = (iban: string) => iban.replace(/\s+/g, '')
/** Refused as unknown or forbidden to the session. */
const shut = (r: ReturnType<typeof refusal>) => r !== 'ok' && [403, 404].includes(r.status)
/** An order of client 1 paid by direct debit, its mandate signed: a debit is planned. */
async function debitPlanned() {
  const signed = await kit.advisedToSigned({
    shareClassId: VCE3_A,
    amount: 2_500_000,
    answers: { paymentMethod: 'direct_debit' },
  })
  return value(await kit.check(await kit.middle(), signed.id))
}
const mandateOf = async (subscriptionId: string) => {
  const [mandate] = await kit.db
    .select()
    .from(t.mandate)
    .where(eq(t.mandate.subscriptionId, subscriptionId))
    .orderBy(t.mandate.createdAt)
    .then((rows) => rows.slice(-1))
  return mandate
}

describe('« Rien n’a changé » on an approved file', () => {
  it('leaves an account the back office entered unconfirmed, and its mandates in force', async () => {
    const order = await debitPlanned()
    const file = await fileOf()
    const former = await accountBlock(file.id)
    // BO-21: the back office enters a new account received by e-mail; it waits for her.
    const middle = writer((await kit.middle()).rights, { source: 'email' })
    const entered = value(
      await saveBlock(kit.db, middle, file.id, {
        kind: 'bank_details',
        data: await account(OTHER_IBAN),
        receivedAt: '2026-11-02',
        reason: 'Reçu par e-mail.',
      }),
    )
    expect([entered.status, entered.source]).toEqual([
      'pending_validation',
      'backoffice_from_email',
    ])
    expect((await mandateOf(order.id))?.endedAt).toBe(null)

    const again = value(await confirmUnchanged(kit.db, await kit.client(), file.id))
    expect(again.status).toBe('approved')
    const [after] = await kit.db.select().from(t.fileBlock).where(eq(t.fileBlock.id, entered.id))
    expect(after?.confirmedByHolderAt).toBe(null)
    // Her own blocks are reconfirmed; the mandate on her account stays in force.
    const [identity] = await kit.db
      .select({ at: t.fileBlock.confirmedByHolderAt })
      .from(t.fileBlock)
      .where(
        and(
          eq(t.fileBlock.investorFileId, file.id),
          eq(t.fileBlock.kind, 'identity'),
          isNull(t.fileBlock.supersededAt),
        ),
      )
    expect(identity?.at instanceof Date).toBe(true)
    expect((await mandateOf(order.id))?.endedAt).toBe(null)
    // Validated since (as compliance's approval does), it is still not hers to confirm here:
    // `confirmBlock` is its path, which ends the mandates on another account.
    await kit.db
      .update(t.fileBlock)
      .set({ status: 'up_to_date' })
      .where(eq(t.fileBlock.id, entered.id))
    value(await confirmUnchanged(kit.db, await kit.client(), file.id))
    const [validated] = await kit.db
      .select({ at: t.fileBlock.confirmedByHolderAt })
      .from(t.fileBlock)
      .where(eq(t.fileBlock.id, entered.id))
    expect(validated?.at).toBe(null)

    // An approved file no longer current: nothing to confirm.
    await kit.db
      .update(t.investorFile)
      .set({ isCurrent: null })
      .where(eq(t.investorFile.id, file.id))
    try {
      expect(refusal(await confirmUnchanged(kit.db, await kit.client(), file.id))).toMatchObject({
        error: 'wrong_status',
      })
    } finally {
      await kit.db
        .update(t.investorFile)
        .set({ isCurrent: 'yes' })
        .where(eq(t.investorFile.id, file.id))
    }
    // The block the back office entered is withdrawn; the account she had is current again.
    await kit.db.delete(t.fileBlock).where(eq(t.fileBlock.id, entered.id))
    await kit.db
      .update(t.fileBlock)
      .set({ supersededAt: null })
      .where(eq(t.fileBlock.id, former.id))
  })

  it('on an approved file, the holder saves no block but her account, by its own path', async () => {
    const file = await fileOf()
    const noop = { confirmed: async () => {} }
    expect(
      refusal(
        await saveBlock(
          kit.db,
          await kit.client(),
          file.id,
          { kind: 'contact', data: { phone: '+33 6 00 00 00 00' } },
          noop,
        ),
      ),
    ).toMatchObject({ error: 'wrong_status', current: 'approved' })
  })
})

describe('the middle office reviews an account changed on an approved file', () => {
  it('shows both accounts and five checks, then validates it: up to date, task closed', async () => {
    const file = await fileOf()
    const formerIban = ((await accountBlock(file.id)).data as { iban: string }).iban
    const order = await debitPlanned()
    // Nothing to review yet.
    expect(
      refusal(await bankAccountReview(kit.db, (await kit.middle()).rights, file.id)),
    ).toMatchObject({ error: 'wrong_status', current: 'up_to_date' })
    // She changes it twice before the review: « il remplace » names the validated one.
    await change(file.id, THIRD_IBAN)
    const changed = await change(file.id, OTHER_IBAN)
    expect(changed.block.status).toBe('pending_validation')
    expect(await tasks(file.id, 'open')).toEqual([{ role: 'middle_office', doneBy: null }])

    const middle = await kit.middle()
    const review = value(await bankAccountReview(kit.db, middle.rights, file.id))
    expect(review.account).toMatchObject({
      iban: compact(OTHER_IBAN),
      status: 'pending_validation',
    })
    expect(review.former).toMatchObject({ iban: formerIban, status: 'up_to_date' })
    expect(
      value(await getFile(kit.db, (await kit.client()).rights, file.id)).blocks.find(
        (b) => b.kind === 'bank_details',
      ),
    ).toMatchObject({ replacesIban: formerIban })
    expect(review.confirmedBy).toBe('email_code')
    expect(review.checks).toEqual({
      holder_name: 'ok',
      iban_valid: 'ok',
      sepa: 'ok',
      iban_unique: 'ok',
      confirmed_by_code: 'ok',
    })
    expect(review.validable).toBe(true)
    expect(review.waiting.map((o) => o.subscriptionId).includes(order.id)).toBe(true)

    // Only the middle office: not the holder, her adviser, compliance alone, nor sales.
    for (const w of [
      await kit.client(),
      await kit.adviser(),
      await kit.compliance(),
      await kit.as(PEOPLE.sales, 'backoffice'),
    ]) {
      expect(shut(refusal(await validateBankAccount(kit.db, w, file.id, { version: 1 })))).toBe(
        true,
      )
      expect(shut(refusal(await bankAccountReview(kit.db, w.rights, file.id)))).toBe(true)
    }

    // The version reviewed is named: none, or an earlier one, decides nothing.
    const version = review.account?.version as number
    expect(refusal(await validateBankAccount(kit.db, middle, file.id, {}))).toMatchObject({
      status: 400,
      fields: { version: 'required' },
    })
    expect(
      refusal(await validateBankAccount(kit.db, middle, file.id, { version: version - 1 })),
    ).toMatchObject({ error: 'wrong_status', current: 'superseded' })
    const validated = value(await validateBankAccount(kit.db, middle, file.id, { version }))
    expect(validated).toMatchObject({ status: 'up_to_date', validatedBy: PEOPLE.middle })
    expect((await accountBlock(file.id)).id).toBe(changed.block.id)
    expect(await tasks(file.id, 'open')).toEqual([])
    // The first change's task closed with the second; the last, by the middle office.
    expect((await tasks(file.id, 'done')).filter((d) => d.doneBy === PEOPLE.middle).length).toBe(1)
    const actions = (
      await kit.db.select().from(t.timelineEvent).where(eq(t.timelineEvent.subjectId, file.id))
    ).map((e) => e.action)
    expect(actions.includes('file.bank_account_validated')).toBe(true)
    // Done once.
    expect(refusal(await validateBankAccount(kit.db, middle, file.id, { version }))).toMatchObject({
      error: 'wrong_status',
    })
  })

  it('refuses to validate an account another holder already gives', async () => {
    const file = await fileOf()
    const [elsewhere] = await kit.db
      .select({ id: t.fileBlock.id, data: t.fileBlock.data })
      .from(t.fileBlock)
      .innerJoin(t.investorFile, eq(t.investorFile.id, t.fileBlock.investorFileId))
      .where(
        and(
          eq(t.fileBlock.kind, 'bank_details'),
          isNull(t.fileBlock.supersededAt),
          eq(t.investorFile.isCurrent, 'yes'),
          eq(t.investorFile.holderId, CLIENT_HOLDER),
        ),
      )
    const [other] = await kit.db
      .select({ id: t.fileBlock.id, data: t.fileBlock.data })
      .from(t.fileBlock)
      .innerJoin(t.investorFile, eq(t.investorFile.id, t.fileBlock.investorFileId))
      .where(
        and(
          eq(t.fileBlock.kind, 'bank_details'),
          isNull(t.fileBlock.supersededAt),
          eq(t.investorFile.isCurrent, 'yes'),
        ),
      )
      .then((rows) => rows.filter((r) => r.id !== elsewhere?.id))
    // Another holder's current account given the IBAN she is about to give.
    await kit.db
      .update(t.fileBlock)
      .set({ data: { ...(other?.data ?? {}), iban: 'fr05 0000 0000 0000 0000 0002 345' } })
      .where(eq(t.fileBlock.id, other?.id as string))
    try {
      await change(file.id, THIRD_IBAN)
      const middle = await kit.middle()
      const review = value(await bankAccountReview(kit.db, middle.rights, file.id))
      expect([review.checks.iban_unique, review.validable]).toEqual(['review', false])
      expect(
        refusal(
          await validateBankAccount(kit.db, middle, file.id, {
            version: review.account?.version,
          }),
        ),
      ).toMatchObject({
        status: 400,
        fields: { checks: 'iban_unique' },
      })
      expect((await accountBlock(file.id)).status).toBe('pending_validation')
    } finally {
      await kit.db
        .update(t.fileBlock)
        .set({ data: other?.data ?? {} })
        .where(eq(t.fileBlock.id, other?.id as string))
    }
  })

  it('refuses it: the former account is hers again, the waiting order turns to the transfer', async () => {
    const file = await fileOf()
    const pending = await accountBlock(file.id)
    expect(pending.status).toBe('pending_validation')
    const middle = await kit.middle()
    // Both reasons are required, each a thousand characters at most.
    expect(refusal(await refuseBankAccount(kit.db, middle, file.id, {}))).toMatchObject({
      status: 400,
      fields: { version: 'required', reason: 'required', sharedReason: 'required' },
    })
    const version = pending.version
    expect(
      refusal(
        await refuseBankAccount(kit.db, middle, file.id, {
          version,
          reason: 'x'.repeat(1001),
          sharedReason: 'Le RIB ne porte pas votre nom.',
        }),
      ),
    ).toMatchObject({ fields: { reason: 'too_long' } })
    expect(
      refusal(
        await refuseBankAccount(kit.db, middle, file.id, {
          version,
          reason: 'Nom différent.',
          sharedReason: 'x'.repeat(1001),
        }),
      ),
    ).toMatchObject({ fields: { sharedReason: 'too_long' } })
    expect(
      refusal(
        await refuseBankAccount(kit.db, middle, file.id, {
          version: version - 1,
          reason: 'a',
          sharedReason: 'b',
        }),
      ),
    ).toMatchObject({ error: 'wrong_status', current: 'superseded' })
    for (const w of [await kit.client(), await kit.adviser(), await kit.compliance()]) {
      expect(
        shut(
          refusal(
            await refuseBankAccount(kit.db, w, file.id, {
              version,
              reason: 'a',
              sharedReason: 'b',
            }),
          ),
        ),
      ).toBe(true)
    }
    // The orders whose mandate a change ended wait for an account: BO-41-compte lists them.
    const listed = value(await bankAccountReview(kit.db, middle.rights, file.id)).waiting
    expect(listed.length > 1).toBe(true)
    // One of them she already moved to the transfer herself: the refusal leaves it as it is.
    const [moved, ...waiting] = listed
    value(await payByTransfer(kit.db, await kit.client(), moved?.subscriptionId as string))
    const methodLines = async (id: string) =>
      (
        await kit.db
          .select({ id: t.timelineEvent.id })
          .from(t.timelineEvent)
          .where(
            and(
              eq(t.timelineEvent.subjectId, id),
              eq(t.timelineEvent.action, 'subscription.payment_method_changed'),
            ),
          )
      ).length
    const movedLines = await methodLines(moved?.subscriptionId as string)
    // An order signed by debit while the account was under review: its first mandate names it.
    const fresh = await debitPlanned()
    const onReviewed = await mandateOf(fresh.id)
    expect([onReviewed?.endedAt, onReviewed?.accountIban]).toEqual([null, compact(THIRD_IBAN)])

    const refused = value(
      await refuseBankAccount(kit.db, middle, file.id, {
        version,
        reason: 'IBAN déjà déclaré par un autre investisseur.',
        sharedReason: 'Ce compte ne peut pas être retenu. Merci de nous en indiquer un autre.',
      }),
    )
    // The validated account before it, restored as a new version.
    const current = await accountBlock(file.id)
    expect(refused.block?.id).toBe(current.id)
    expect([current.status, current.version > pending.version]).toEqual(['up_to_date', true])
    expect((current.data as { iban: string }).iban).toBe(compact(OTHER_IBAN))
    expect(await tasks(file.id, 'open')).toEqual([])
    // Each: by transfer now, the holder and the adviser told (N18); the mandate on the refused
    // account ended first. The order she had moved is not turned again.
    expect(refused.turned).toBe(waiting.length + 1)
    expect((await mandateOf(fresh.id))?.endedAs).toBe('account_changed')
    expect(await methodLines(moved?.subscriptionId as string)).toBe(movedLines)
    const turned = await kit.db
      .select({ answers: t.subscription.answers })
      .from(t.subscription)
      .where(inArray(t.subscription.id, [...waiting.map((o) => o.subscriptionId), fresh.id]))
    expect(
      turned.every((o) => (o.answers as { paymentMethod?: string }).paymentMethod === 'transfer'),
    ).toBe(true)
    const told = await kit.db
      .select({ to: t.notification.recipientUserId })
      .from(t.notification)
      .where(eq(t.notification.code, 'N18'))
    expect(told.some((n) => n.to === PEOPLE.client)).toBe(true)
    expect(told.some((n) => n.to === PEOPLE.adviser)).toBe(true)
    // She reads the reason meant for her, never the internal one.
    const lines = value(
      await timeline(kit.db, (await kit.client()).rights, { kind: 'investor_file', id: file.id }),
    )
    const shown = lines.find((l) => l.action === ACCOUNT_REFUSED)
    expect(shown?.reason).toBe(
      'Ce compte ne peut pas être retenu. Merci de nous en indiquer un autre.',
    )
    expect(lines.some((l) => l.reason?.includes('autre investisseur'))).toBe(false)
    expect(lines.some((l) => l.action === 'file.bank_account_changed')).toBe(false)
    const staff = value(
      await timeline(kit.db, middle.rights, { kind: 'investor_file', id: file.id }),
    )
    expect(
      staff.some(
        (l) =>
          l.action === 'file.bank_account_refused_internal' &&
          l.reason === 'IBAN déjà déclaré par un autre investisseur.',
      ),
    ).toBe(true)
    // Nothing waits any more.
    expect(
      refusal(
        await refuseBankAccount(kit.db, middle, file.id, {
          version,
          reason: 'a',
          sharedReason: 'b',
        }),
      ),
    ).toMatchObject({
      error: 'wrong_status',
    })
  })

  it('closes its task when nothing is left to review: an account entered over it, an update due', async () => {
    const file = await fileOf()
    await change(file.id, THIRD_IBAN)
    expect((await tasks(file.id, 'open')).length).toBe(1)
    // BO-21: the back office enters another account over hers; BO-41 has nothing to review.
    const middle = writer((await kit.middle()).rights, { source: 'email' })
    value(
      await saveBlock(kit.db, middle, file.id, {
        kind: 'bank_details',
        data: await account(OTHER_IBAN),
        receivedAt: '2026-11-02',
        reason: 'Reçu par e-mail.',
      }),
    )
    expect(await tasks(file.id, 'open')).toEqual([])
    // Her own change again, then the file's review falls due: the update reviews the account.
    await change(file.id, THIRD_IBAN)
    expect((await tasks(file.id, 'open')).length).toBe(1)
    const today = new Date().toISOString().slice(0, 10)
    await kit.db
      .update(t.investorFile)
      .set({ nextReviewAt: today })
      .where(eq(t.investorFile.id, file.id))
    const provider = { name: 'opensanctions' as const, match: async () => [] }
    value(await runFileSchedule(kit.db, await kit.as(PEOPLE.admin, 'backoffice'), provider))
    expect((await fileOf()).status).toBe('update_due')
    expect(await tasks(file.id, 'open')).toEqual([])
  })
})
