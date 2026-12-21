import { and, eq, inArray, isNull, ne, notInArray, or, sql } from 'drizzle-orm'
import type { Database } from '../db/client'
import * as t from '../db/schema'
import type { Storage } from '../documents/storage'
import { accountBornOfSignUp } from '../outbox/outside'
import { atomically, forbidden, notFound, type Outcome, ok, Refused, wrongStatus } from '../outcome'
import { lockRegister } from '../register/lock'
import { cancelRefusal } from '../subscriptions/machine'
import { actLocked } from '../subscriptions/service'
import { record, type Tx, type Writer, write } from '../write'
import { isDemoProfile } from './demo-profile'

/** What an erased account's names and texts read: a mark, never a value of the person. */
export const ERASED = '—'

/**
 * The sign-in address an erased account keeps: unique as the index needs, never deliverable
 * (`.invalid`, RFC 2606), and no longer the person's. Migration 0080's guard knows its form.
 */
export const erasedAddress = (userId: string) => `erased-${userId}@erased.invalid`

/** Statuses an order leaves at its end: nothing to cancel. */
const ENDED = ['rejected', 'cancelled', 'units_issued'] as const

/** What « Supprimer mon compte » shows before the click (INV-103, D1 suite v39 and v42). */
export type ErasureView = {
  /** `open`: the button; `demo`: a shared profile; `linked`: tied to another account. */
  state: 'open' | 'demo' | 'linked'
  /** Its orders in progress: one not yet signed is cancelled, a signed one kept. */
  orders: (
    | { fate: 'cancelled'; startedAt: Date }
    | { fate: 'kept'; signedAt: Date }
    | { fate: 'held'; startedAt: Date }
  )[]
}

/** An order the erasure keeps, emptied: signed, or one its holder may no longer cancel. */
const keptAtErasure = (
  sub: Parameters<typeof cancelRefusal>[0] & { signedAt: Date | null },
  now: Date,
) => Boolean(sub.signedAt) || cancelRefusal(sub, 'investor', now) !== null

/** INV-103's box: whether the button shows, and the dialog's lines on orders in progress. */
export async function erasureView(db: Database, w: Writer): Promise<Outcome<ErasureView>> {
  if (w.onBehalfOfHolderId || w.rights.audience !== 'investor') return forbidden()
  if (!(await accountBornOfSignUp(db, w.rights.userId))) {
    const demo = await isDemoProfile(db, w.rights.userId)
    return ok({ state: demo ? 'demo' : 'linked', orders: [] })
  }
  return db.transaction(async (tx) => {
    await lockRegister(tx)
    const [user] = await tx
      .select({ personId: t.appUser.personId })
      .from(t.appUser)
      .where(eq(t.appUser.id, w.rights.userId))
    const holders = await ownHolders(tx, w.rights.userId, user?.personId ?? null)
    if (holders === null) return ok({ state: 'linked' as const, orders: [] })
    const open =
      holders.length === 0
        ? []
        : await tx
            .select({
              signedAt: t.subscription.signedAt,
              createdAt: t.subscription.createdAt,
              status: t.subscription.status,
              channel: t.subscription.channel,
              withdrawalEndsAt: t.subscription.withdrawalEndsAt,
            })
            .from(t.subscription)
            .where(
              and(
                inArray(t.subscription.holderId, holders),
                notInArray(t.subscription.status, [...ENDED]),
              ),
            )
            .orderBy(t.subscription.createdAt)
    return ok({
      state: 'open' as const,
      // The erasure's own rule (`cancelOpenOrders`): what it may not cancel, it keeps.
      orders: open.map((o) =>
        o.signedAt
          ? { fate: 'kept' as const, signedAt: o.signedAt }
          : keptAtErasure(o, w.now)
            ? { fate: 'held' as const, startedAt: o.createdAt }
            : { fate: 'cancelled' as const, startedAt: o.createdAt },
      ),
    })
  })
}

/**
 * « Supprimer mon compte » (Google Play's account deletion; #1105): the caller's own account,
 * born of the sign-up, erased at once and for good, as the owner chose on 14 December 2026
 * (« Effacement immédiat, journal gardé »; `docs/adr/2026-12-14-account-erasure.md`).
 *
 * Only an account whose person stands in its own direct holder alone, which an adviser's firm may
 * follow since (the owner, 14 December 2026: « Oui, effacer dans tous les cas »). One tied to
 * another tenant, by an invitation it took (an LP team, a colleague), a right on another holder or
 * team, its person on another holder or file, or a link in another party's graph, answers 409
 * `linked_account`: erasing it would take from that tenant what is theirs. A demo profile, or an
 * account born of an invitation, answers 409 `not_own_account`.
 *
 * In one transaction: each order the client may still cancel is cancelled; the person's
 * identity, the file's content, what the journeys took (answers, payer, custodian, mandate), the
 * pieces' names and readings, the texts the account wrote and its conversations with the
 * assistant are erased; its sessions, devices, codes and feeds end; its address leaves every
 * message, sent or not, the invitation it took and its guided run; the account is closed. The
 * audit log (the chained register) keeps its rows as written. The stored files go once the
 * transaction commits, a file another row still names excepted; what the store refuses is
 * written on the log, for staff.
 */
export async function eraseOwnAccount(
  db: Database,
  w: Writer,
  storage: Storage | null,
): Promise<Outcome<{ erasedAt: Date }>> {
  if (w.onBehalfOfHolderId || w.rights.audience !== 'investor') return forbidden()
  if (!(await accountBornOfSignUp(db, w.rights.userId))) return wrongStatus('not_own_account')
  const erased = await atomically<{ erasedAt: Date; keys: string[] }>(db, async (tx) => {
    const [user] = await tx
      .select({
        id: t.appUser.id,
        email: t.appUser.email,
        personId: t.appUser.personId,
        disabledAt: t.appUser.disabledAt,
      })
      .from(t.appUser)
      .where(eq(t.appUser.id, w.rights.userId))
      .for('update')
    if (!user) return notFound()
    if (user.disabledAt) return wrongStatus('closed')
    const holders = await ownHolders(tx, user.id, user.personId)
    if (holders === null) return wrongStatus('linked_account')
    await cancelOpenOrders(tx, w, holders)
    const keys = await eraseContent(tx, w, user.id, user.personId, holders)
    await endAccess(tx, w, user.id, user.email)
    await tx
      .update(t.appUser)
      .set({
        email: erasedAddress(user.id),
        displayName: ERASED,
        authSubject: null,
        contactPhone: null,
        contactEmail: null,
        disabledAt: w.now,
        updatedAt: w.now,
      })
      .where(eq(t.appUser.id, user.id))
    await record(tx, w, {
      subjectType: 'user',
      subjectId: user.id,
      action: 'user.account_erased',
      // The stored files to remove after the commit: found again here if the process stops.
      after: { holders: holders.length, keys },
      staffOnly: true,
    })
    return ok({ erasedAt: w.now, keys })
  })
  if (!erased.ok) return erased
  const { keys } = erased.value
  const left = storage
    ? (
        await Promise.all(
          keys.map((k) =>
            storage.remove(k).then(
              () => null,
              () => k,
            ),
          ),
        )
      ).filter((k): k is string => k !== null)
    : keys
  // A file the store kept is written down for staff, its key with it: nothing names it else.
  if (left.length > 0) {
    await write(db, (tx) =>
      record(tx, w, {
        subjectType: 'user',
        subjectId: w.rights.userId,
        action: 'user.account_erase_files_left',
        after: { keys: left },
        staffOnly: true,
      }),
    )
  }
  return ok({ erasedAt: erased.value.erasedAt })
}

/**
 * The holders the account's person holds alone, on the direct channel (INV-05's own holder, a firm
 * following it or not); null when the account or its person is tied to another tenant.
 */
async function ownHolders(
  tx: Tx,
  userId: string,
  personId: string | null,
): Promise<string[] | null> {
  // An invitation it took (an LP team, a firm's colleague) ties it to another tenant; a firm's
  // introduction does not: a client the firm follows is erased too (the owner, 14 December 2026).
  const [took] = await tx
    .select({ id: t.invitation.id })
    .from(t.invitation)
    .where(
      and(eq(t.invitation.acceptedBy, userId), ne(t.invitation.kind, 'client_by_introduction')),
    )
    .limit(1)
  if (took) return null
  if (!personId) return (await grantsElsewhere(tx, userId, [])) ? null : []
  const held = await tx
    .select({ id: t.holder.id, channel: t.holder.channelOfOrigin })
    .from(t.holder)
    .where(eq(t.holder.personId, personId))
  // Born of the sign-up, its holder is direct; a firm may follow it since (an introduction).
  if (held.some((h) => h.channel !== 'direct')) return null
  const ids = held.map((h) => h.id)
  const [elsewhere] = await tx
    .select({ n: sql<number>`count(*)::int` })
    .from(t.holderParty)
    .where(
      and(
        eq(t.holderParty.personId, personId),
        ids.length > 0 ? notInArray(t.holderParty.holderId, ids) : sql`true`,
      ),
    )
  if ((elsewhere?.n ?? 0) > 0) return null
  const [onFiles] = await tx
    .select({ n: sql<number>`count(*)::int` })
    .from(t.filePerson)
    .innerJoin(t.investorFile, eq(t.investorFile.id, t.filePerson.investorFileId))
    .where(
      and(
        eq(t.filePerson.personId, personId),
        ids.length > 0 ? notInArray(t.investorFile.holderId, ids) : sql`true`,
      ),
    )
  if ((onFiles?.n ?? 0) > 0) return null
  // A link in another party's graph: ownership, control, a register. The household its firm
  // keeps it in stays, its person erased.
  for (const [table, column] of [
    [t.relationship, t.relationship.fromPersonId],
    [t.registerBeneficialOwner, t.registerBeneficialOwner.personId],
    [t.beneficialOwnerDecision, t.beneficialOwnerDecision.personId],
  ] as const) {
    const [linked] = await tx
      .select({ n: sql<number>`1` })
      .from(table)
      .where(eq(column, personId))
      .limit(1)
    if (linked) return null
  }
  if (await grantsElsewhere(tx, userId, ids)) return null
  return ids
}

/** A live right of the account on anything but its own holders and their orders. */
async function grantsElsewhere(tx: Tx, userId: string, holders: string[]): Promise<boolean> {
  const own =
    holders.length > 0
      ? or(
          inArray(t.accessGrant.holderId, holders),
          inArray(
            t.accessGrant.subscriptionId,
            tx
              .select({ id: t.subscription.id })
              .from(t.subscription)
              .where(inArray(t.subscription.holderId, holders)),
          ),
        )
      : sql`false`
  const [other] = await tx
    .select({ id: t.accessGrant.id })
    .from(t.accessGrant)
    .where(
      and(
        eq(t.accessGrant.userId, userId),
        isNull(t.accessGrant.revokedAt),
        sql`NOT coalesce(${own}, false)`,
      ),
    )
    .limit(1)
  return Boolean(other)
}

/**
 * Each order not yet signed is cancelled, as the client may (the rule `availableActions` reads,
 * #897), a payment received refunded with it; a signed one stays, on a holder whose person is
 * erased (D1 suite v42: « n'est pas retirée »), and so does one the service refuses for its own
 * reason.
 */
async function cancelOpenOrders(tx: Tx, w: Writer, holders: string[]) {
  if (holders.length === 0) return
  const open = await tx
    .select()
    .from(t.subscription)
    .where(
      and(inArray(t.subscription.holderId, holders), notInArray(t.subscription.status, [...ENDED])),
    )
    .for('update')
  for (const sub of open) {
    if (keptAtErasure(sub, w.now)) continue
    try {
      // A savepoint: a refusal leaves the erasure whole. The chain's lock is held already.
      await tx.transaction(async (sp) => {
        await lockRegister(sp)
        await actLocked(sp, w, sub, 'cancel')
      })
    } catch (e) {
      if (!(e instanceof Refused)) throw e
    }
  }
}

/** Erases what names or describes the person; answers the stored files' keys to remove. */
async function eraseContent(
  tx: Tx,
  w: Writer,
  userId: string,
  personId: string | null,
  holders: string[],
): Promise<string[]> {
  if (personId) {
    await tx
      .update(t.person)
      .set({
        civility: null,
        firstNames: ERASED,
        lastName: ERASED,
        birthName: null,
        birthDate: null,
        birthPlace: null,
        birthCountry: null,
        nationalities: [],
        taxResidences: [],
        address: null,
        phone: null,
        email: null,
        isPep: false,
        salesforceId: null,
        updatedAt: w.now,
      })
      .where(eq(t.person.id, personId))
  }
  const keys: string[] = []
  if (holders.length > 0) keys.push(...(await eraseHolders(tx, holders)))
  const contacts = await tx
    .select({ key: t.contactRequest.attachmentKey })
    .from(t.contactRequest)
    .where(eq(t.contactRequest.userId, userId))
  keys.push(...contacts.map((c) => c.key).filter((k): k is string => Boolean(k)))
  await tx
    .update(t.contactRequest)
    .set({
      message: ERASED,
      attachmentKey: null,
      attachmentName: null,
      attachmentMime: null,
      attachmentSize: null,
      attachmentSha256: null,
    })
    .where(eq(t.contactRequest.userId, userId))
  await tx
    .update(t.requestMessage)
    .set({ body: ERASED })
    .where(eq(t.requestMessage.authorUserId, userId))
  // The pieces sent from the phone and not yet filed.
  const captures = await tx
    .select({ key: t.captureLink.uploadKey })
    .from(t.captureLink)
    .where(eq(t.captureLink.userId, userId))
  keys.push(...captures.map((c) => c.key).filter((k): k is string => Boolean(k)))
  await tx.update(t.captureLink).set({ uploadKey: null }).where(eq(t.captureLink.userId, userId))
  const deposits = tx
    .select({ id: t.documentDeposit.id })
    .from(t.documentDeposit)
    .where(eq(t.documentDeposit.ownerUserId, userId))
  await tx
    .update(t.documentDepositFile)
    .set({ fileName: ERASED, proposal: null, assignment: null })
    .where(inArray(t.documentDepositFile.depositId, deposits))
  // The conversations with the assistant: their messages and what they proposed.
  const conversations = tx
    .select({ id: t.aiConversation.id })
    .from(t.aiConversation)
    .where(eq(t.aiConversation.userId, userId))
  await tx
    .delete(t.pinnedView)
    .where(or(eq(t.pinnedView.userId, userId), inArray(t.pinnedView.conversationId, conversations)))
  await tx
    .delete(t.aiProposal)
    .where(or(eq(t.aiProposal.userId, userId), inArray(t.aiProposal.conversationId, conversations)))
  // Her reports of Claire's answers (#1106) hold an answer about her: erased with her.
  await tx.delete(t.aiReport).where(eq(t.aiReport.userId, userId))
  await tx.delete(t.aiMessage).where(inArray(t.aiMessage.conversationId, conversations))
  await tx.delete(t.aiConversation).where(eq(t.aiConversation.userId, userId))
  // The one-time banners of INV-63 this account saw (D1 (suite) v62): its own marks, gone with it.
  await tx.delete(t.ownershipAnswerSeen).where(eq(t.ownershipAnswerSeen.userId, userId))
  await tx
    .update(t.notification)
    .set({ params: {} })
    .where(eq(t.notification.recipientUserId, userId))
  return unshared(tx, keys, holders)
}

/** The account's own holders: their file, orders, payments, mandates and pieces. */
async function eraseHolders(tx: Tx, holders: string[]): Promise<string[]> {
  const files = tx
    .select({ id: t.investorFile.id })
    .from(t.investorFile)
    .where(inArray(t.investorFile.holderId, holders))
  await tx.update(t.fileBlock).set({ data: {} }).where(inArray(t.fileBlock.investorFileId, files))
  await tx
    .update(t.filePerson)
    .set({
      identity: {},
      idDocument: null,
      publicFunction: null,
      address: null,
      entityFunction: null,
      sources: {},
    })
    .where(inArray(t.filePerson.investorFileId, files))
  await tx.delete(t.aidDraft).where(inArray(t.aidDraft.investorFileId, files))
  const orders = tx
    .select({ id: t.subscription.id })
    .from(t.subscription)
    .where(inArray(t.subscription.holderId, holders))
  await tx
    .delete(t.appropriatenessDraft)
    .where(inArray(t.appropriatenessDraft.subscriptionId, orders))
  await tx
    .update(t.subscription)
    .set({ answers: {}, custodian: null })
    .where(inArray(t.subscription.holderId, holders))
  await tx
    .update(t.suitability)
    .set({ answers: null })
    .where(inArray(t.suitability.holderId, holders))
  // #1110: her sustainability preferences changed from her file, answers as the test's are.
  await tx
    .delete(t.sustainabilityPreference)
    .where(inArray(t.sustainabilityPreference.holderId, holders))
  await tx
    .update(t.payment)
    .set({ payerName: null, payerIban: null })
    .where(
      or(
        inArray(t.payment.subscriptionId, orders),
        // A redemption's or a distribution's payment to the holder.
        inArray(
          t.payment.operationId,
          tx
            .select({ id: t.operation.id })
            .from(t.operation)
            .where(inArray(t.operation.holderId, holders)),
        ),
        inArray(
          t.payment.entitlementId,
          tx
            .select({ id: t.eventEntitlement.id })
            .from(t.eventEntitlement)
            .where(inArray(t.eventEntitlement.holderId, holders)),
        ),
      ),
    )
  await tx
    .update(t.mandate)
    .set({ accountHolder: ERASED, accountIban: ERASED })
    .where(inArray(t.mandate.holderId, holders))
  // The pieces of the holders' own: their names and readings go, their bytes after the commit.
  const documents = await tx
    .update(t.document)
    .set({ title: ERASED, fileName: ERASED, ribRead: null, textByPage: null })
    .where(inArray(t.document.holderId, holders))
    .returning({ key: t.document.storageKey })
  return documents.map((d) => d.key)
}

/**
 * The keys no row outside the erasure still names: a notice copied to every holder shares the
 * fund's object (`events/service.ts`), which stays.
 */
async function unshared(tx: Tx, keys: string[], holders: string[]): Promise<string[]> {
  const unique = [...new Set(keys)]
  if (unique.length === 0) return []
  const named = await tx
    .select({ key: t.document.storageKey })
    .from(t.document)
    .where(
      and(
        inArray(t.document.storageKey, unique),
        holders.length > 0
          ? or(isNull(t.document.holderId), notInArray(t.document.holderId, holders))
          : sql`true`,
      ),
    )
  const kept = new Set(named.map((r) => r.key))
  return unique.filter((k) => !kept.has(k))
}

/**
 * The account's ways in end: sessions, devices and their Face ID keys, codes, address changes,
 * feeds, preferences. A message not yet sent is dropped; a sent one keeps its row, its address
 * replaced, the sign-up's first code included, which no account named yet (migration 0080: the
 * outbox's guard lets only this change through, under `app.erase` and `app.erase_address`).
 */
async function endAccess(tx: Tx, w: Writer, userId: string, email: string) {
  // Every address the account held: the current one, and those its own messages went to
  // before an address change (INV-100), the sign-up's first code being sent to the first one;
  // never an address it asked for and did not confirm, which may be someone else's.
  const before = await tx
    .selectDistinct({ address: sql<string>`lower(${t.outboxMessage.recipientAddress})` })
    .from(t.outboxMessage)
    .where(eq(t.outboxMessage.recipientUserId, userId))
  const unconfirmed = await tx
    .select({ address: sql<string>`lower(${t.emailChange.email})` })
    .from(t.emailChange)
    .where(and(eq(t.emailChange.userId, userId), isNull(t.emailChange.usedAt)))
  const asked = new Set(unconfirmed.map((u) => u.address))
  const held = [
    ...new Set([email.toLowerCase(), ...before.map((b) => b.address).filter((a) => !asked.has(a))]),
  ].filter((a) => a !== '' && !/\s/.test(a))
  await tx
    .update(t.session)
    .set({ revokedAt: w.now, userAgent: null })
    .where(eq(t.session.userId, userId))
  await tx
    .update(t.device)
    .set({
      pushToken: null,
      signingKey: null,
      biometricsEnabled: false,
      label: null,
      revokedAt: w.now,
    })
    .where(eq(t.device.userId, userId))
  await tx
    .update(t.accessGrant)
    .set({ revokedAt: w.now })
    .where(and(eq(t.accessGrant.userId, userId), isNull(t.accessGrant.revokedAt)))
  await tx.delete(t.signInCode).where(eq(t.signInCode.userId, userId))
  await tx.delete(t.emailChange).where(eq(t.emailChange.userId, userId))
  await tx.delete(t.notificationPreference).where(eq(t.notificationPreference.userId, userId))
  await tx
    .update(t.calendarFeed)
    .set({ revokedAt: w.now })
    .where(and(eq(t.calendarFeed.userId, userId), isNull(t.calendarFeed.revokedAt)))
  await tx
    .update(t.invitation)
    .set({ email: erasedAddress(userId), payload: {} })
    .where(eq(t.invitation.acceptedBy, userId))
  await tx
    .update(t.journeyRun)
    .set({ clientEmail: erasedAddress(userId) })
    .where(inArray(sql`lower(${t.journeyRun.clientEmail})`, held))
  const theirs = or(
    eq(t.outboxMessage.recipientUserId, userId),
    and(
      isNull(t.outboxMessage.recipientUserId),
      inArray(sql`lower(${t.outboxMessage.recipientAddress})`, held),
    ),
  )
  await tx.delete(t.outboxMessage).where(and(theirs, ne(t.outboxMessage.status, 'sent')))
  await tx.execute(sql`SELECT set_config('app.erase', ${userId}, true)`)
  await tx.execute(sql`SELECT set_config('app.erase_address', ${held.join(' ')}, true)`)
  await tx
    .update(t.outboxMessage)
    .set({ recipientAddress: erasedAddress(userId), params: {} })
    .where(theirs)
}
