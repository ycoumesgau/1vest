import { and, desc, eq, isNull } from 'drizzle-orm'
import { afterAll, beforeAll, expect, it } from 'vitest'
import * as t from '../domain/db/schema'
import { parisDay } from '../domain/files/fields'
import { ACCOUNT_TASK, approvalBefore, UPDATE_CANCELLED } from '../domain/files/update'
import { seedId } from '../domain/seed/ids'
import { openRoutes, type RouteKit } from './route-kit'

/**
 * The way out of an update the holder opened herself (#974, D1 suite v16 `MiseAJourOuverte`; ADR
 * file-update): « Annuler la modification » discards what changed and approves the file again as
 * it was, sending nothing; once the review date has come it is no longer offered, the answer date
 * is owed, « Annuler mes changements » puts the block back and « Tout est exact » answers.
 */
const HOLDER = seedId('holder', 'client-1')
const FILE = seedId('investor_file', 'client-1')

let kit: RouteKit
let client: string
let adviser: string
let other: string

beforeAll(async () => {
  kit = await openRoutes()
  client = await kit.signIn('client1', 'investor')
  adviser = await kit.signIn('cgp-conseillere', 'partner')
  other = await kit.signIn('lp-montclar-comptable', 'investor')
}, 240_000)
afterAll(async () => kit?.close())

const action = (action: string, body: object = {}, token = client, audience = 'investor') =>
  kit.call(
    'POST',
    '[audience]/files/[id]/actions/[action]',
    { audience, id: FILE, action },
    { token, body },
  )
const read = async () =>
  (
    await kit.call(
      'GET',
      '[audience]/files/[id]',
      { audience: 'investor', id: FILE },
      { token: client },
    )
  ).body.update as Record<string, unknown> | null
const fileRow = async () =>
  (
    await kit.db
      .select({
        status: t.investorFile.status,
        nextReviewAt: t.investorFile.nextReviewAt,
        approvedAt: t.investorFile.approvedAt,
      })
      .from(t.investorFile)
      .where(eq(t.investorFile.id, FILE))
  )[0]
const current = async (kind: (typeof t.fileBlockKind.enumValues)[number], file = FILE) =>
  (
    await kit.db
      .select()
      .from(t.fileBlock)
      .where(
        and(
          eq(t.fileBlock.investorFileId, file),
          eq(t.fileBlock.kind, kind),
          isNull(t.fileBlock.supersededAt),
        ),
      )
  )[0]
const save = (kind: string, data: unknown) =>
  kit.call(
    'PUT',
    '[audience]/files/[id]/blocks/[kind]',
    { audience: 'investor', id: FILE, kind },
    { token: client, body: { data } },
  )
const lines = (action: string) =>
  kit.db
    .select({ before: t.timelineEvent.before, after: t.timelineEvent.after })
    .from(t.timelineEvent)
    .where(and(eq(t.timelineEvent.subjectId, FILE), eq(t.timelineEvent.action, action)))
    .orderBy(desc(t.timelineEvent.seq))
// What leaves for anyone: an e-mail or push queued, a notice in an app.
const sent = async () =>
  (await kit.db.select({ id: t.outboxMessage.id }).from(t.outboxMessage)).length +
  (await kit.db.select({ id: t.notification.id }).from(t.notification)).length
const situation = { block: 'wealth_and_source_of_funds' }
const day = (offset: number) => parisDay(new Date(Date.now() + offset * 86_400_000))

it('« Annuler la modification » puts back what changed, approves the file as it was, sends nothing', async () => {
  const before = await fileRow()
  expect(before?.status).toBe('approved')
  // A situation with its own end, which a save in the update does not carry.
  await kit.db
    .update(t.fileBlock)
    .set({ validUntil: '2028-03-12' })
    .where(eq(t.fileBlock.id, (await current('wealth_and_source_of_funds'))?.id as string))
  const wealth = await current('wealth_and_source_of_funds')
  const contact = await current('contact')
  // Nothing open: nothing to cancel.
  expect((await action('cancel_update')).status).toBe(409)

  expect((await action('open_update', situation)).status).toBe(200)
  expect(await read()).toMatchObject({ edit: situation.block, answerBy: null, cancellable: true })

  // She changes her situation in place, then her phone on its page, inside the update.
  const changed = { ...(wealth?.data as object), profession: 'Cheffe de projet' }
  expect((await save('wealth_and_source_of_funds', changed)).status).toBe(200)
  const phone = { ...(contact?.data as object), phone: '+33 6 00 00 00 42' }
  expect((await save('contact', phone)).status).toBe(200)
  expect((await current('contact'))?.data).toMatchObject({ phone: '+33600000042' })
  // Her read names each part she changed, the field that differs, and the version it replaced.
  const update = (await read()) as { changes?: Record<string, unknown>[] }
  expect(update.changes).toEqual([
    {
      kind: 'wealth_and_source_of_funds',
      savedAt: (await current('wealth_and_source_of_funds'))?.createdAt.toISOString(),
      source: 'holder',
      fields: ['profession'],
      was: { createdAt: wealth?.createdAt.toISOString(), source: wealth?.source },
    },
    {
      kind: 'contact',
      savedAt: (await current('contact'))?.createdAt.toISOString(),
      source: 'holder',
      fields: ['phone'],
      was: { createdAt: contact?.createdAt.toISOString(), source: contact?.source },
    },
  ])

  // Never on her behalf, nor by an adviser.
  expect((await action('cancel_update', {}, adviser, 'partner')).status).toBe(403)
  // Nor by an investor who sees her file without being her (a signatory's grant).
  const grantId = seedId('access_grant', 'cancel-other-person')
  await kit.db.insert(t.accessGrant).values({
    id: grantId,
    userId: seedId('user', 'montclar-nadege'),
    scope: 'holder',
    holderId: HOLDER,
    role: 'signatory',
    startsAt: new Date('2026-01-01T00:00:00Z'),
  })
  try {
    expect((await action('cancel_update', {}, other)).status).toBe(403)
    // And her read does not offer it to her.
    const theirs = await kit.call(
      'GET',
      '[audience]/files/[id]',
      { audience: 'investor', id: FILE },
      { token: other },
    )
    expect((theirs.body.update as { cancellable?: boolean } | null)?.cancellable ?? false).toBe(
      false,
    )
    expect((theirs.body.update as { changes?: unknown } | null)?.changes).toBeUndefined()
  } finally {
    await kit.db.delete(t.accessGrant).where(eq(t.accessGrant.id, grantId))
  }
  // Nor on a file that is no longer her current one.
  await kit.db.update(t.investorFile).set({ isCurrent: null }).where(eq(t.investorFile.id, FILE))
  try {
    expect((await action('cancel_update')).status).toBe(409)
  } finally {
    await kit.db.update(t.investorFile).set({ isCurrent: 'yes' }).where(eq(t.investorFile.id, FILE))
  }
  // An account the middle office was to review, closed by the opening, is asked again.
  await kit.db
    .update(t.fileBlock)
    .set({ status: 'pending_validation', source: 'holder' })
    .where(eq(t.fileBlock.id, (await current('bank_details'))?.id as string))
  const sentBefore = await sent()
  const done = await action('cancel_update')
  expect([done.status, done.body.status]).toEqual([200, 'approved'])

  // Each block is back as it was: its content, its status, its own date.
  for (const [kind, was] of [
    ['wealth_and_source_of_funds', wealth],
    ['contact', contact],
  ] as const) {
    const now = await current(kind)
    expect(now?.data).toEqual(was?.data)
    expect(now?.status).toBe(was?.status)
    expect(now?.createdAt.getTime()).toBe(was?.createdAt.getTime())
    expect(now?.confirmedByHolderAt?.getTime()).toBe(was?.confirmedByHolderAt?.getTime())
    expect(now?.validatedAt?.getTime()).toBe(was?.validatedAt?.getTime())
    expect(now?.validatedBy).toBe(was?.validatedBy)
    // Whoever gave it: the adviser's entry stays the adviser's, never her declaration.
    expect([now?.source, now?.enteredBy, now?.validUntil]).toEqual([
      was?.source,
      was?.enteredBy,
      was?.validUntil,
    ])
    expect(now?.version).toBeGreaterThan(was?.version as number)
  }
  // The file keeps its review date and its approval; no update is left.
  expect(await fileRow()).toEqual(before)
  expect(await read()).toBeNull()
  // One line, nothing sent to anyone: no e-mail, no notice.
  const [line] = await lines(UPDATE_CANCELLED)
  expect(line?.after).toMatchObject({
    status: 'approved',
    edit: situation.block,
    restored: ['contact', 'wealth_and_source_of_funds'],
  })
  expect(await sent()).toBe(sentBefore)
  const tasks = await kit.db
    .select({ id: t.task.id })
    .from(t.task)
    .where(
      and(
        eq(t.task.investorFileId, FILE),
        eq(t.task.kind, ACCOUNT_TASK),
        eq(t.task.status, 'open'),
      ),
    )
  expect(tasks.length).toBe(1)
  // The cancellation is no approval by compliance: BO-41's « Dossier validé le » is not it.
  const approved = await approvalBefore(kit.db, FILE, new Date())
  expect(approved?.getTime() ?? 0).toBeLessThan(Date.now() - 60_000)
  // Twice: the file is approved, nothing to cancel.
  expect((await action('cancel_update')).status).toBe(409)
})

it('is refused once a change of residence is declared, or another account given', async () => {
  expect((await action('open_update', situation)).status).toBe(200)
  // Another account in it: its mandates ended at the save, no cancel undoes that.
  const bank = await current('bank_details')
  await kit.db
    .update(t.fileBlock)
    .set({ supersededAt: new Date() })
    .where(eq(t.fileBlock.id, bank?.id as string))
  const [other] = await kit.db
    .insert(t.fileBlock)
    .values({
      investorFileId: FILE,
      kind: 'bank_details',
      version: (bank?.version as number) + 1,
      data: { ...(bank?.data as object), iban: 'FR76 3000 6000 0112 3456 7890 189' },
      status: 'pending_validation',
      source: 'holder',
      createdAt: new Date(),
    })
    .returning({ id: t.fileBlock.id })
  // What stays, said where « Rien à changer finalement ? » was (#1003, D1 suite v19).
  expect(await read()).toMatchObject({ cancellable: false, kept: 'account' })
  expect((await action('cancel_update')).body).toEqual({ error: 'gate', gate: 'account_changed' })
  // A mandate that save ended: « …et les mandats de prélèvement liés ».
  const [order] = await kit.db
    .select({ id: t.subscription.id })
    .from(t.subscription)
    .where(eq(t.subscription.holderId, HOLDER))
    .limit(1)
  const [signed] = await kit.db
    .insert(t.signature)
    .values({
      subscriptionId: order?.id,
      subject: 'mandate',
      method: 'email_code',
      documentFingerprint: 'test-981',
      signedAt: new Date(),
    })
    .returning({ id: t.signature.id })
  const ended = {
    reference: 'DEMO-TEST-1003',
    subscriptionId: order?.id as string,
    holderId: HOLDER,
    creditorId: 'FR00ZZZ000000',
    accountIban: 'FR76 3000 6000 0112 3456 7890 189',
    accountHolder: 'Démonstration',
    signatureId: signed?.id as string,
    signedAt: new Date(),
    endedAt: new Date(Date.now() - 86_400_000 * 400),
    endedAs: 'account_changed',
  }
  // Ended in it, but as its order ended: not this account's doing.
  await kit.db.insert(t.mandate).values({
    ...ended,
    reference: 'DEMO-TEST-1003-B',
    endedAt: new Date(),
    endedAs: 'order_ended',
  })
  expect(await read()).toMatchObject({ kept: 'account' })
  // Ended as the account changed, before the update opened: not this account either.
  await kit.db.insert(t.mandate).values(ended)
  expect(await read()).toMatchObject({ kept: 'account' })
  await kit.db
    .update(t.mandate)
    .set({ endedAt: new Date() })
    .where(eq(t.mandate.reference, ended.reference))
  expect(await read()).toMatchObject({ kept: 'account_mandates' })
  // Her former account saved again: the other one's save ended its mandates all the same.
  await kit.db
    .update(t.fileBlock)
    .set({ supersededAt: new Date() })
    .where(eq(t.fileBlock.id, other?.id as string))
  await kit.db.insert(t.fileBlock).values({
    ...(bank as typeof t.fileBlock.$inferInsert),
    id: undefined,
    version: (bank?.version as number) + 2,
    supersededAt: null,
    createdAt: new Date(),
  })
  expect(await read()).toMatchObject({ cancellable: false })
  expect((await action('cancel_update')).body).toEqual({ error: 'gate', gate: 'account_changed' })

  // A new country declared in it is a fact of its own (8.4, rule 3).
  expect((await action('declare_change', { residenceCountry: 'BE' })).status).toBe(200)
  expect(await read()).toMatchObject({ cancellable: false, kept: 'residence' })
  expect((await action('cancel_update')).body).toEqual({ error: 'gate', gate: 'change_declared' })
  expect((await fileRow())?.status).toBe('update_due')
})

it('once the review date has come: the answer date is owed, « Annuler mes changements », then « Tout est exact »', async () => {
  // A fresh update opened for her situation, on a file approved again.
  await kit.db.update(t.investorFile).set({ status: 'approved' }).where(eq(t.investorFile.id, FILE))
  expect((await action('open_update', situation)).status).toBe(200)
  const wealth = await current('wealth_and_source_of_funds')
  const changed = { ...(wealth?.data as object), profession: 'Directrice financière' }
  expect((await save('wealth_and_source_of_funds', changed)).status).toBe(200)
  // Before its review date, « Annuler la modification » is the way out, not this.
  expect((await action('discard_block', { kind: 'wealth_and_source_of_funds' })).body).toEqual({
    error: 'gate',
    gate: 'review_not_due',
  })
  // And only for the block she opened it for.
  expect((await action('discard_block', { kind: 'contact' })).body).toMatchObject({
    fields: { kind: 'not_opened_for' },
  })

  // The review date comes during it: today is that day.
  await kit.db
    .update(t.investorFile)
    .set({ nextReviewAt: day(0) })
    .where(eq(t.investorFile.id, FILE))
  expect(await read()).toMatchObject({
    edit: situation.block,
    answerBy: expect.any(String),
    cancellable: false,
  })
  expect((await action('cancel_update')).body).toEqual({ error: 'gate', gate: 'review_due' })
  // Her changes kept, « Tout est exact » does not answer it.
  expect((await action('confirm_unchanged')).body).toEqual({
    error: 'gate',
    gate: 'holder_confirmation',
  })

  // « Annuler mes changements »: the block back as it was, to confirm as the rest.
  expect(
    (await action('discard_block', { kind: 'wealth_and_source_of_funds' }, adviser, 'partner'))
      .status,
  ).toBe(403)
  const back = await action('discard_block', { kind: 'wealth_and_source_of_funds' })
  expect(back.status).toBe(200)
  const now = await current('wealth_and_source_of_funds')
  expect(now?.data).toEqual(wealth?.data)
  expect(now?.createdAt.getTime()).toBe(wealth?.createdAt.getTime())
  const [discarded] = await lines('file.block_discarded')
  expect(discarded?.after).toMatchObject({ kind: 'wealth_and_source_of_funds' })
  // Nothing left to discard.
  expect((await action('discard_block', { kind: 'wealth_and_source_of_funds' })).body).toEqual({
    error: 'gate',
    gate: 'unchanged',
  })

  // Nothing changed now: « Tout est exact » answers the review (8.4, rule 1).
  const exact = await action('confirm_unchanged')
  expect(exact.status).toBe(200)
  const after = await fileRow()
  expect(after?.status).not.toBe('update_due')
})

it('is refused on an update she did not open to change a block, and once sent', async () => {
  await kit.db
    .update(t.investorFile)
    .set({ status: 'approved', nextReviewAt: day(200) })
    .where(eq(t.investorFile.id, FILE))
  // Opened for a new identity document: not this way out (D1 draws it for « Modifier »).
  expect((await action('renew_identity')).status).toBe(200)
  expect(await read()).toMatchObject({ edit: null, cancellable: false })
  expect((await action('cancel_update')).body).toEqual({
    error: 'gate',
    gate: 'not_opened_to_edit',
  })
  // Sent: nothing is left to cancel.
  await kit.db.update(t.investorFile).set({ status: 'approved' }).where(eq(t.investorFile.id, FILE))
  expect((await action('open_update', situation)).status).toBe(200)
  await kit.db
    .update(t.investorFile)
    .set({ status: 'submitted' })
    .where(eq(t.investorFile.id, FILE))
  const refused = await action('cancel_update')
  expect([refused.status, refused.body.error]).toEqual([409, 'wrong_status'])
  expect((await fileRow())?.status).toBe('submitted')
})

it('asks no review of an account the back office entered and she has not confirmed', async () => {
  await kit.db
    .update(t.investorFile)
    .set({ status: 'approved', nextReviewAt: day(200) })
    .where(eq(t.investorFile.id, FILE))
  await kit.db
    .update(t.task)
    .set({ status: 'done' })
    .where(and(eq(t.task.investorFileId, FILE), eq(t.task.kind, ACCOUNT_TASK)))
  await kit.db
    .update(t.fileBlock)
    .set({
      status: 'pending_validation',
      source: 'backoffice_from_email',
      confirmedByHolderAt: null,
    })
    .where(eq(t.fileBlock.id, (await current('bank_details'))?.id as string))
  expect((await action('open_update', situation)).status).toBe(200)
  expect((await action('cancel_update')).status).toBe(200)
  // Awaiting her code, it is not the middle office's yet (BO-41-compte would refuse it).
  const open = await kit.db
    .select({ id: t.task.id })
    .from(t.task)
    .where(
      and(
        eq(t.task.investorFileId, FILE),
        eq(t.task.kind, ACCOUNT_TASK),
        eq(t.task.status, 'open'),
      ),
    )
  expect(open.length).toBe(0)
})
