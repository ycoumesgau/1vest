import { randomUUID } from 'node:crypto'
import { and, asc, desc, eq, gte, inArray, isNull, lte, or, sql } from 'drizzle-orm'
import { authorize, type Rights } from '../access/authorize'
import { preferenceOf } from '../account/categories'
import { digest, newToken } from '../auth/secrets'
import { normaliseEmail, personaOf } from '../auth/signIn'
import type { Database } from '../db/client'
import * as t from '../db/schema'
import { forRetailJourneys } from '../funds/eligibility'
import { householdOfOne } from '../households/one'
import { INVITATION_VALID_DAYS, type InvitationConfig } from '../invitations/service'
import { invitationState } from '../invitations/state'
import {
  atomically,
  gateClosed,
  invalid,
  notFound,
  type Outcome,
  ok,
  wrongStatus,
} from '../outcome'
import { parisDay } from '../payments/calendar'
import { adviserUsers, holderPlace } from '../subscriptions/people'
import { ADVISER_REQUEST_TASK, dueAtOf, taskDelays } from '../work/delays'
import { notify, openTask, record, type Tx, type Writer } from '../write'
import { fundNames, messageProblem } from './message'

/**
 * « Être mis en relation » (issues #245 and #253; the owner's cards of 2026-11-30, 05:23 and
 * 07:14 UTC). The journey:
 *
 * 1. A direct client asks from the page of a fund sold with an adviser only: a sales task
 *    « Proposer un conseiller », due from BO-94's delays. A second press finds the first.
 * 2. Sales proposes a partner firm whose agreement in force opens the share class, and one of
 *    its advisers, with a message to the client (no amount, no fund name), or closes the request
 *    with a reason kept from her, an optional note and an optional e-mail to her.
 * 3. The firm is told; before her consent it reads her name and e-mail address only.
 * 4. Its adviser invites her to accept that the firm advises her: an invitation to her existing
 *    account, answered in her space (no link by e-mail: an invitation never leaves the demo
 *    mailbox, and her address may be outside it). Resent and revoked as other invitations.
 * 5. She accepts, and the holder becomes the firm's client, its adviser her referent; or she
 *    declines, and the request goes back to the sales queue.
 *
 * No adviser is ever chosen by the application.
 */
export type Introduction = typeof t.adviserIntroduction.$inferSelect

/** The longest message or note, as the other free texts. */
export const TEXT_MAX = 2000

export const CLOSE_REASONS = t.introductionClosedReason.enumValues

/** The statuses in which the sales task is open: a new request, or one she declined. */
const IN_QUEUE: readonly Introduction['status'][] = ['requested', 'declined']

const days = (n: number) => n * 86_400_000
const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i
const text = (v: unknown) => (typeof v === 'string' && v.trim() ? v.trim() : null)
const isSales = (rights: Rights) =>
  rights.audience === 'backoffice' && rights.staffRoles.includes('sales')

/**
 * The holder an investor session is in person: a person holder its user is a signatory of, the
 * user's own person. Never another account with a grant on it.
 */
export async function ownHolder(db: Pick<Tx, 'select'>, rights: Rights) {
  if (rights.audience !== 'investor') return null
  const ids = rights.grants
    .filter((g) => g.scope === 'holder' && g.role === 'signatory')
    .map((g) => g.targetId)
  if (ids.length === 0) return null
  const [row] = await db
    .select({
      id: t.holder.id,
      adviserFirmId: t.holder.adviserFirmId,
      email: t.appUser.email,
    })
    .from(t.holder)
    .innerJoin(t.appUser, eq(t.appUser.personId, t.holder.personId))
    .where(
      and(inArray(t.holder.id, ids), eq(t.holder.type, 'person'), eq(t.appUser.id, rights.userId)),
    )
    .orderBy(asc(t.holder.createdAt))
    .limit(1)
  return row ?? null
}

/**
 * The firms whose agreement in force on `day` opens a share class; for a request from no fund
 * (`null`), the firms with any agreement in force.
 */
export async function firmsInForce(
  db: Pick<Tx, 'select'>,
  shareClassId: string | null,
  day: string,
) {
  return db
    .select({
      id: t.organisation.id,
      name: t.organisation.legalName,
      address: t.organisation.address,
      since: sql<string>`min(${t.distributionAgreement.startsOn})`,
    })
    .from(t.distributionAgreement)
    .innerJoin(t.organisation, eq(t.organisation.id, t.distributionAgreement.adviserFirmId))
    .where(
      and(
        shareClassId ? eq(t.distributionAgreement.shareClassId, shareClassId) : undefined,
        lte(t.distributionAgreement.startsOn, day),
        or(isNull(t.distributionAgreement.endsOn), gte(t.distributionAgreement.endsOn, day)),
      ),
    )
    .groupBy(t.organisation.id, t.organisation.legalName, t.organisation.address)
    .orderBy(asc(t.organisation.legalName))
}

/** A firm's active members, advisers and firm administrators alike, by name. */
export async function firmAdvisers(db: Pick<Tx, 'select'>, firmIds: string[]) {
  if (firmIds.length === 0) return []
  return db
    .select({
      firmId: t.firmMembership.adviserFirmId,
      id: t.appUser.id,
      name: t.appUser.displayName,
    })
    .from(t.firmMembership)
    .innerJoin(t.appUser, eq(t.appUser.id, t.firmMembership.userId))
    .where(
      and(
        inArray(t.firmMembership.adviserFirmId, firmIds),
        isNull(t.firmMembership.revokedAt),
        isNull(t.appUser.disabledAt),
      ),
    )
    .orderBy(asc(t.appUser.displayName))
}

async function lock(tx: Tx, id: string) {
  if (!UUID.test(id)) return undefined
  const [row] = await tx
    .select()
    .from(t.adviserIntroduction)
    .where(eq(t.adviserIntroduction.id, id))
    .for('update')
  return row
}

/** The sales task of a request, due from BO-94's delays (`work.task_delays`). */
async function queue(tx: Tx, w: Writer, introductionId: string) {
  const delay = (await taskDelays(tx))[ADVISER_REQUEST_TASK]
  await openTask(tx, w, {
    kind: ADVISER_REQUEST_TASK,
    role: delay?.role ?? 'sales',
    adviserIntroductionId: introductionId,
    dueAt: dueAtOf(w.now, delay?.delay ?? 2),
  })
}

/** Whether the holder has a firm already: no request of hers is proposed or invited then. */
async function advised(tx: Tx, holderId: string) {
  const [row] = await tx
    .select({ firm: t.holder.adviserFirmId })
    .from(t.holder)
    .where(eq(t.holder.id, holderId))
  return Boolean(row?.firm)
}

async function closeQueue(tx: Tx, w: Writer, introductionId: string) {
  await tx
    .update(t.task)
    .set({ status: 'done', doneBy: w.rights.userId, doneAt: w.now })
    .where(and(eq(t.task.adviserIntroductionId, introductionId), eq(t.task.status, 'open')))
}

/** The person behind the request: her user, for the e-mails and notices she gets. */
async function clientOf(tx: Pick<Tx, 'select'>, row: Introduction) {
  const [client] = await tx
    .select({
      userId: t.appUser.id,
      email: t.appUser.email,
      locale: t.appUser.locale,
      firstNames: t.person.firstNames,
      lastName: t.person.lastName,
      civility: t.person.civility,
    })
    .from(t.appUser)
    .leftJoin(t.person, eq(t.person.id, t.appUser.personId))
    .where(eq(t.appUser.id, row.requestedBy))
  return client
}

/** An e-mail to the client about her request (`email/introduction.ts` renders it). */
async function emailClient(
  tx: Tx,
  w: Writer,
  row: Introduction,
  template: 'introduction.proposed' | 'introduction.invited' | 'introduction.closed',
  params: Record<string, string>,
) {
  const client = await clientOf(tx, row)
  if (!client) return
  await tx.insert(t.outboxMessage).values({
    channel: 'email',
    recipientUserId: client.userId,
    recipientAddress: client.email,
    template,
    persona: personaOf(client.email),
    sendingApp: 'investor',
    params: {
      locale: client.locale,
      firstName: client.firstNames ?? '',
      introductionId: row.id,
      sentAt: w.now.toISOString(),
      ...params,
    },
    createdAt: w.now,
  })
}

type Requested = { id: string; to: string; at: Date; created: boolean }

/**
 * « Être mis en relation » (#245): the session's own request, from a fund sold with an adviser
 * only, or from « Mon conseiller » with no fund (INV-102, `fundId` absent or null). 201 with the
 * request and the address the team will write to; 200 with the same one while it is open (from
 * no fund, any open request of hers). Refused (409 `gate`) on a fund subscribed directly
 * (`direct_fund`) and for a client who already has an adviser (`has_adviser`).
 */
export async function requestIntroduction(
  db: Database,
  w: Writer,
  input: { fundId?: unknown },
): Promise<Outcome<Requested>> {
  if (w.rights.audience !== 'investor') return Promise.resolve(notFound())
  const fundId = input.fundId ?? null
  if (fundId !== null && (typeof fundId !== 'string' || !UUID.test(fundId))) {
    return Promise.resolve(invalid({ fundId: 'invalid' }))
  }
  return atomically<Requested>(db, async (tx) => {
    const own = await ownHolder(tx, w.rights)
    if (!own) return notFound()
    // The holder's row first: two presses at once find one request.
    const [held] = await tx
      .select({ adviserFirmId: t.holder.adviserFirmId })
      .from(t.holder)
      .where(eq(t.holder.id, own.id))
      .for('update')
    let shareClassId: string | null = null
    if (fundId !== null) {
      const [fund] = await tx.select().from(t.fund).where(eq(t.fund.id, fundId))
      if (!fund) return notFound()
      if (!fund.adviserOnly) return gateClosed('direct_fund')
    }
    if (held?.adviserFirmId) return gateClosed('has_adviser')
    const [open] = await tx
      .select()
      .from(t.adviserIntroduction)
      .where(
        and(
          eq(t.adviserIntroduction.holderId, own.id),
          fundId !== null ? eq(t.adviserIntroduction.fundId, fundId) : undefined,
          sql`${t.adviserIntroduction.status} NOT IN ('accepted', 'closed')`,
        ),
      )
      .orderBy(desc(t.adviserIntroduction.requestedAt))
      .limit(1)
    if (open) return ok({ id: open.id, to: own.email, at: open.requestedAt, created: false })
    if (fundId !== null) {
      // The fund's first retail class: the one its page presents to a retail client.
      const [shareClass] = (
        await tx
          .select({
            id: t.shareClass.id,
            subscriberKinds: t.shareClass.subscriberKinds,
            professionalOnly: t.shareClass.professionalOnly,
            holdingRoutes: t.shareClass.holdingRoutes,
            inKindOnly: t.shareClass.inKindOnly,
          })
          .from(t.shareClass)
          .where(
            and(
              eq(t.shareClass.fundId, fundId),
              // A draft of BO-61 is no class the page presents; the adviser's order goes advised.
              eq(t.shareClass.status, 'published'),
              sql`'advised' = ANY(${t.shareClass.channels})`,
            ),
          )
          .orderBy(asc(t.shareClass.code))
      ).filter(forRetailJourneys)
      if (!shareClass) return notFound()
      shareClassId = shareClass.id
    }
    const [row] = await tx
      .insert(t.adviserIntroduction)
      .values({
        holderId: own.id,
        fundId,
        shareClassId,
        requestedBy: w.rights.userId,
        requestedAt: w.now,
        createdAt: w.now,
        updatedAt: w.now,
      })
      .returning()
    const created = row as Introduction
    await record(tx, w, {
      subjectType: 'adviser_introduction',
      subjectId: created.id,
      holderId: own.id,
      action: 'holder.adviser_requested',
      after: { fundId, shareClassId },
    })
    await queue(tx, w, created.id)
    return ok({ id: created.id, to: own.email, at: created.requestedAt, created: true })
  })
}

/**
 * « Proposer ce conseiller » (BO-25-relation): sales picks a firm whose agreement in force opens
 * the class, and one of its advisers, and writes to the client. The firm is told (in the app and
 * by an e-mail that names no client); the task closes. Once she declined, another firm only: the
 * one she declined is refused.
 */
export async function proposeIntroduction(
  db: Database,
  w: Writer,
  id: string,
  input: { adviserFirmId?: unknown; adviserUserId?: unknown; message?: unknown },
): Promise<Outcome<Introduction>> {
  if (!isSales(w.rights)) return Promise.resolve(notFound())
  const fields: Record<string, string> = {}
  if (typeof input.adviserFirmId !== 'string' || !UUID.test(input.adviserFirmId)) {
    fields.adviserFirmId = 'required'
  }
  if (typeof input.adviserUserId !== 'string' || !UUID.test(input.adviserUserId)) {
    fields.adviserUserId = 'required'
  }
  const message = text(input.message)
  if (!message) fields.message = 'required'
  else if (message.length > TEXT_MAX) fields.message = 'invalid'
  else {
    const problem = messageProblem(message, await fundNames(db))
    if (problem) fields.message = problem
  }
  if (Object.keys(fields).length > 0) return Promise.resolve(invalid(fields))
  const firmId = input.adviserFirmId as string
  const adviserId = input.adviserUserId as string
  return atomically(db, async (tx) => {
    const row = await lock(tx, id)
    if (!row) return notFound()
    if (!IN_QUEUE.includes(row.status)) return wrongStatus(row.status)
    if (await advised(tx, row.holderId)) return gateClosed('has_adviser')
    if (row.status === 'declined' && row.adviserFirmId === firmId) {
      return invalid({ adviserFirmId: 'declined' })
    }
    const firms = await firmsInForce(tx, row.shareClassId, parisDay(w.now))
    if (!firms.some((f) => f.id === firmId)) return invalid({ adviserFirmId: 'no_agreement' })
    const advisers = await firmAdvisers(tx, [firmId])
    if (!advisers.some((a) => a.id === adviserId)) return invalid({ adviserUserId: 'not_in_firm' })
    const [after] = await tx
      .update(t.adviserIntroduction)
      .set({
        status: 'proposed',
        adviserFirmId: firmId,
        adviserUserId: adviserId,
        proposedBy: w.rights.userId,
        proposedAt: w.now,
        invitationId: null,
        updatedAt: w.now,
      })
      .where(eq(t.adviserIntroduction.id, row.id))
      .returning()
    await record(tx, w, {
      subjectType: 'adviser_introduction',
      subjectId: row.id,
      holderId: row.holderId,
      action: 'introduction.proposed',
      after: { adviserFirmId: firmId, adviserUserId: adviserId },
    })
    await closeQueue(tx, w, row.id)
    await emailClient(tx, w, row, 'introduction.proposed', { message: message as string })
    await notify(tx, w, [adviserId], {
      code: 'INTRO_PROPOSED',
      subjectType: 'adviser_introduction',
      subjectId: row.id,
      target: `/clients/relations/${row.id}`,
    })
    return ok(after as Introduction)
  })
}

/**
 * « Clore sans suite » (BO-25-relation-clore): a reason of five, kept in her history and never
 * shown to her, an optional note for colleagues, and, when asked, an e-mail to her that holds
 * neither the reason nor the fund. A closed request never reopens.
 */
export async function closeIntroduction(
  db: Database,
  w: Writer,
  id: string,
  input: { reason?: unknown; note?: unknown; tellClient?: unknown },
): Promise<Outcome<Introduction>> {
  if (!isSales(w.rights)) return Promise.resolve(notFound())
  const fields: Record<string, string> = {}
  if (input.reason === undefined || input.reason === null || input.reason === '') {
    fields.reason = 'required'
  } else if (!(CLOSE_REASONS as readonly unknown[]).includes(input.reason)) {
    fields.reason = 'invalid'
  }
  if (input.note != null && (typeof input.note !== 'string' || input.note.length > TEXT_MAX)) {
    fields.note = 'invalid'
  }
  if (input.tellClient !== undefined && typeof input.tellClient !== 'boolean') {
    fields.tellClient = 'invalid'
  }
  if (Object.keys(fields).length > 0) return Promise.resolve(invalid(fields))
  const reason = input.reason as Introduction['closedReason'] & string
  const note = text(input.note)
  return atomically(db, async (tx) => {
    const row = await lock(tx, id)
    if (!row) return notFound()
    if (!IN_QUEUE.includes(row.status)) return wrongStatus(row.status)
    const [after] = await tx
      .update(t.adviserIntroduction)
      .set({
        status: 'closed',
        closedReason: reason,
        closedNote: note,
        closedBy: w.rights.userId,
        closedAt: w.now,
        updatedAt: w.now,
      })
      .where(eq(t.adviserIntroduction.id, row.id))
      .returning()
    await record(tx, w, {
      subjectType: 'adviser_introduction',
      subjectId: row.id,
      holderId: row.holderId,
      action: 'introduction.closed',
      after: { reason, toldClient: input.tellClient === true },
      staffOnly: true,
    })
    await closeQueue(tx, w, row.id)
    if (input.tellClient === true) await emailClient(tx, w, row, 'introduction.closed', {})
    return ok(after as Introduction)
  })
}

/** Whether the session is of the firm a request was proposed to, with the right to invite. */
async function ofFirm(db: Pick<Tx, 'select'>, rights: Rights, row: Introduction) {
  if (rights.audience !== 'partner' || !row.adviserFirmId) return false
  if (!['proposed', 'invited', 'accepted', 'declined'].includes(row.status)) return false
  return (
    await authorize(db as Database, rights, 'client.create', {
      kind: 'adviser_firm',
      id: row.adviserFirmId,
    })
  ).allowed
}

/** The invitation that answers a request, and its token's digest (never sent: no link). */
async function issueInvitation(
  tx: Tx,
  w: Writer,
  config: Pick<InvitationConfig, 'secret'>,
  row: Introduction,
  spec: { email: string; referentAdviserId: string; message: string; locale: 'fr' | 'en' },
  invitedBy: string,
) {
  const [invitation] = await tx
    .insert(t.invitation)
    .values({
      kind: 'client_by_introduction',
      email: spec.email,
      tokenHash: digest(config.secret, 'invitation', `${newToken()}${randomUUID()}`),
      invitedBy,
      holderId: row.holderId,
      grantRole: null,
      payload: {
        introductionId: row.id,
        referentAdviserId: spec.referentAdviserId,
        message: spec.message,
        locale: spec.locale,
      },
      expiresAt: new Date(w.now.getTime() + days(INVITATION_VALID_DAYS)),
      createdAt: w.now,
    })
    .returning()
  const issued = invitation as typeof t.invitation.$inferSelect
  await record(tx, w, {
    subjectType: 'invitation',
    subjectId: issued.id,
    holderId: row.holderId,
    action: 'invitation.sent',
    after: { kind: 'client_by_introduction', holderId: row.holderId, subscriptionId: null },
  })
  // D1 v236 `InvitationCabinetArrivee`: an e-mail that names the adviser and the firm (no link
  // to the invitation, no message, no fund); the notice says the same in her space.
  const [adviser] = await tx
    .select({ name: t.appUser.displayName })
    .from(t.appUser)
    .where(eq(t.appUser.id, spec.referentAdviserId))
  const [firm] = row.adviserFirmId
    ? await tx
        .select({ name: t.organisation.legalName })
        .from(t.organisation)
        .where(eq(t.organisation.id, row.adviserFirmId))
    : []
  const client = await clientOf(tx, row)
  // Her switch « Demandes de nos équipes », e-mail, as the notice it stands for would read it.
  const [switchedOff] = await tx
    .select({ id: t.notificationPreference.userId })
    .from(t.notificationPreference)
    .where(
      and(
        eq(t.notificationPreference.userId, row.requestedBy),
        eq(t.notificationPreference.category, preferenceOf('request') ?? 'request'),
        eq(t.notificationPreference.channel, 'email'),
        eq(t.notificationPreference.enabled, false),
      ),
    )
  if (!switchedOff)
    await emailClient(tx, w, row, 'introduction.invited', {
      adviser: adviser?.name ?? '',
      firm: firm?.name ?? '',
      civility: client?.civility ?? '',
      lastName: client?.lastName ?? '',
    })
  await notify(tx, w, [row.requestedBy], {
    code: 'INTRO_INVITED',
    subjectType: 'invitation',
    subjectId: issued.id,
    target: '/conseiller',
  })
  return issued
}

/**
 * PAR-20-relation: the firm's adviser invites her to accept that the firm advises her, naming
 * her referent adviser among the firm's own, with a message (no amount, no fund name).
 */
export async function inviteFromIntroduction(
  db: Database,
  w: Writer,
  config: Pick<InvitationConfig, 'secret'>,
  id: string,
  input: { referentAdviserId?: unknown; message?: unknown; locale?: unknown },
): Promise<Outcome<{ invitationId: string }>> {
  if (w.rights.audience !== 'partner') return Promise.resolve(notFound())
  const fields: Record<string, string> = {}
  if (typeof input.referentAdviserId !== 'string' || !UUID.test(input.referentAdviserId)) {
    fields.referentAdviserId = 'required'
  }
  const message = text(input.message)
  if (!message) fields.message = 'required'
  else if (message.length > TEXT_MAX) fields.message = 'invalid'
  else {
    const problem = messageProblem(message, await fundNames(db))
    if (problem) fields.message = problem
  }
  if (input.locale !== undefined && input.locale !== 'fr' && input.locale !== 'en') {
    fields.locale = 'invalid'
  }
  if (Object.keys(fields).length > 0) return Promise.resolve(invalid(fields))
  return atomically(db, async (tx) => {
    const row = await lock(tx, id)
    if (!row || !(await ofFirm(tx, w.rights, row))) return notFound()
    if (row.status !== 'proposed') return wrongStatus(row.status)
    if (await advised(tx, row.holderId)) return gateClosed('has_adviser')
    const referent = input.referentAdviserId as string
    const members = await firmAdvisers(tx, [row.adviserFirmId as string])
    if (!members.some((m) => m.id === referent)) {
      return invalid({ referentAdviserId: 'not_in_firm' })
    }
    const client = await clientOf(tx, row)
    if (!client) return notFound()
    const locale = input.locale === 'en' ? 'en' : input.locale === 'fr' ? 'fr' : client.locale
    const invitation = await issueInvitation(
      tx,
      w,
      config,
      row,
      { email: client.email, referentAdviserId: referent, message: message as string, locale },
      w.rights.userId,
    )
    await tx
      .update(t.adviserIntroduction)
      .set({ status: 'invited', invitationId: invitation.id, updatedAt: w.now })
      .where(eq(t.adviserIntroduction.id, row.id))
    await record(tx, w, {
      subjectType: 'adviser_introduction',
      subjectId: row.id,
      holderId: row.holderId,
      action: 'introduction.invited',
      after: { invitationId: invitation.id, referentAdviserId: referent },
    })
    return ok({ invitationId: invitation.id })
  })
}

/** The request an invitation of the kind answers, locked. */
async function introductionOf(tx: Tx, invitation: typeof t.invitation.$inferSelect) {
  const introductionId = invitation.payload.introductionId
  if (typeof introductionId !== 'string') return undefined
  const row = await lock(tx, introductionId)
  return row && row.invitationId === invitation.id ? row : undefined
}

/**
 * BO-23 on an invitation of a request: sent again (a new invitation, the old one ended, the
 * request pointing to the new one) or revoked (the request back to « proposed », so that the
 * firm may invite again), by the firm the request was proposed to.
 */
export async function manageIntroductionInvitation(
  tx: Tx,
  w: Writer,
  config: Pick<InvitationConfig, 'secret'>,
  invitation: typeof t.invitation.$inferSelect,
  action: 'resend' | 'revoke',
): Promise<Outcome<typeof t.invitation.$inferSelect>> {
  const row = await introductionOf(tx, invitation)
  if (!row || !(await ofFirm(tx, w.rights, row))) return notFound()
  // Only while the request waits on it: not once she declined or asked for another adviser.
  if (row.status !== 'invited') return wrongStatus(row.status)
  const state = await invitationState(tx, invitation, w.now)
  if (state === 'taken' || state === 'revoked' || state === 'closed') return wrongStatus(state)
  await tx.update(t.invitation).set({ revokedAt: w.now }).where(eq(t.invitation.id, invitation.id))
  await record(tx, w, {
    subjectType: 'invitation',
    subjectId: invitation.id,
    holderId: row.holderId,
    action: action === 'revoke' ? 'invitation.revoked' : 'invitation.resent',
  })
  if (action === 'revoke') {
    await tx
      .update(t.adviserIntroduction)
      .set({ status: 'proposed', invitationId: null, updatedAt: w.now })
      .where(eq(t.adviserIntroduction.id, row.id))
    return ok({ ...invitation, revokedAt: w.now })
  }
  const payload = invitation.payload
  const next = await issueInvitation(
    tx,
    w,
    config,
    row,
    {
      email: invitation.email,
      referentAdviserId: String(payload.referentAdviserId),
      message: String(payload.message ?? ''),
      locale: payload.locale === 'en' ? 'en' : 'fr',
    },
    invitation.invitedBy,
  )
  await tx
    .update(t.adviserIntroduction)
    .set({ invitationId: next.id, updatedAt: w.now })
    .where(eq(t.adviserIntroduction.id, row.id))
  return ok(next)
}

/**
 * Once she has a firm, her other open requests have nothing left to ask [P]: each closes with
 * the reason `other`, by her (the closure's `by` is her account), its task done and its
 * invitation revoked, so that no other firm reads her any more. No e-mail: she chose herself.
 */
async function closeOthers(tx: Tx, w: Writer, holderId: string, acceptedId: string) {
  const others = await tx
    .select()
    .from(t.adviserIntroduction)
    .where(
      and(
        eq(t.adviserIntroduction.holderId, holderId),
        sql`${t.adviserIntroduction.status} NOT IN ('accepted', 'closed')`,
        sql`${t.adviserIntroduction.id} <> ${acceptedId}`,
      ),
    )
    .for('update')
  for (const other of others) {
    if (other.invitationId) {
      await tx
        .update(t.invitation)
        .set({ revokedAt: w.now })
        .where(
          and(
            eq(t.invitation.id, other.invitationId),
            isNull(t.invitation.acceptedAt),
            isNull(t.invitation.revokedAt),
          ),
        )
    }
    await tx
      .update(t.adviserIntroduction)
      .set({
        status: 'closed',
        closedReason: 'other',
        closedNote: null,
        closedBy: w.rights.userId,
        closedAt: w.now,
        updatedAt: w.now,
      })
      .where(eq(t.adviserIntroduction.id, other.id))
    await record(tx, w, {
      subjectType: 'adviser_introduction',
      subjectId: other.id,
      holderId,
      action: 'introduction.closed',
      after: { reason: 'other', toldClient: false, byAcceptanceOf: acceptedId },
      staffOnly: true,
    })
    await closeQueue(tx, w, other.id)
  }
}

/** Her open invitation of the kind, by its id: her own address, her own holder. */
async function herInvitation(tx: Tx, w: Writer, invitationId: string) {
  if (w.rights.audience !== 'investor' || !UUID.test(invitationId)) return null
  const [invitation] = await tx
    .select()
    .from(t.invitation)
    .where(and(eq(t.invitation.id, invitationId), eq(t.invitation.kind, 'client_by_introduction')))
    .for('update')
  if (!invitation) return null
  const own = await ownHolder(tx, w.rights)
  if (!own || own.id !== invitation.holderId) return null
  if (normaliseEmail(own.email) !== normaliseEmail(invitation.email)) return null
  return { invitation, own }
}

/**
 * She accepts in her space: the holder becomes the firm's client, the adviser named her referent,
 * and her file opens to the firm as any client's. Her direct orders stay hidden from it until she
 * shows them (`holder.direct_orders_shown`, reset here; issue #253). The firm is told in the app.
 */
export async function acceptIntroduction(
  db: Database,
  w: Writer,
  invitationId: string,
): Promise<Outcome<{ invitationId: string; adviserFirmId: string }>> {
  return atomically(db, async (tx) => {
    const found = await herInvitation(tx, w, invitationId)
    if (!found) return notFound()
    const { invitation, own } = found
    const state = await invitationState(tx, invitation, w.now)
    if (state !== 'open') return wrongStatus(state)
    const row = await introductionOf(tx, invitation)
    if (row?.status !== 'invited' || !row.adviserFirmId) return notFound()
    // The holder's row, locked before the gate: two acceptances at once give one firm.
    const [was] = await tx
      .select({ shown: t.holder.directOrdersShown, adviserFirmId: t.holder.adviserFirmId })
      .from(t.holder)
      .where(eq(t.holder.id, own.id))
      .for('update')
    if (was?.adviserFirmId) return gateClosed('has_adviser')
    const referent = String(invitation.payload.referentAdviserId)
    // A referent who left the firm since: the firm alone, no referent.
    const stays = (await firmAdvisers(tx, [row.adviserFirmId])).some((m) => m.id === referent)
    await tx
      .update(t.holder)
      .set({
        adviserFirmId: row.adviserFirmId,
        referentAdviserId: stays ? referent : null,
        // A new firm reads none of her direct orders until she shows them to it (#253).
        directOrdersShown: false,
        updatedAt: w.now,
      })
      .where(eq(t.holder.id, own.id))
    // A client of the firm is in a household, of one by default (foundations 4.5).
    await householdOfOne(tx, w, row.adviserFirmId, own.id)
    // The switch goes off with the new firm, and her history says so (#253).
    if (was?.shown) {
      await record(tx, w, {
        subjectType: 'holder',
        subjectId: own.id,
        holderId: own.id,
        action: 'holder.direct_orders_hidden',
        before: { directOrdersShown: true },
        // Not her withdrawal: the new firm's activity leaves it out (D2 v133).
        after: { directOrdersShown: false, firmChanged: true },
      })
    }
    await tx
      .update(t.invitation)
      .set({ acceptedAt: w.now, acceptedBy: w.rights.userId })
      .where(eq(t.invitation.id, invitation.id))
    await tx
      .update(t.adviserIntroduction)
      .set({ status: 'accepted', updatedAt: w.now })
      .where(eq(t.adviserIntroduction.id, row.id))
    await record(tx, w, {
      subjectType: 'invitation',
      subjectId: invitation.id,
      holderId: own.id,
      action: 'invitation.accepted',
      after: {
        kind: invitation.kind,
        choice: null,
        name: null,
        position: null,
        handedOverTo: null,
        // One shape of the line (#611): joining a firm grants no role of a client's.
        roles: [],
      },
    })
    await record(tx, w, {
      subjectType: 'adviser_introduction',
      subjectId: row.id,
      holderId: own.id,
      action: 'introduction.accepted',
      after: { adviserFirmId: row.adviserFirmId, referentAdviserId: stays ? referent : null },
    })
    await closeOthers(tx, w, own.id, row.id)
    await notify(tx, w, [invitation.invitedBy, ...(stays ? [referent] : [])], {
      code: 'INTRO_ANSWERED',
      subjectType: 'adviser_introduction',
      subjectId: row.id,
      target: `/clients/relations/${row.id}`,
    })
    return ok({ invitationId: invitation.id, adviserFirmId: row.adviserFirmId })
  })
}

/**
 * She declines in her space: the invitation ends, the request goes back to the sales queue with
 * a new task, and the proposal stays as made, so that sales sees the firm she declined (D3 v99
 * BO-25-relation-refusee). The firm is told in the app.
 */
export async function declineIntroduction(
  db: Database,
  w: Writer,
  invitationId: string,
): Promise<Outcome<{ invitationId: string }>> {
  return atomically(db, async (tx) => {
    const found = await herInvitation(tx, w, invitationId)
    if (!found) return notFound()
    const { invitation, own } = found
    const state = await invitationState(tx, invitation, w.now)
    if (state !== 'open') return wrongStatus(state)
    const row = await introductionOf(tx, invitation)
    if (row?.status !== 'invited') return notFound()
    await tx
      .update(t.invitation)
      .set({ revokedAt: w.now })
      .where(eq(t.invitation.id, invitation.id))
    await tx
      .update(t.adviserIntroduction)
      .set({ status: 'declined', updatedAt: w.now })
      .where(eq(t.adviserIntroduction.id, row.id))
    await record(tx, w, {
      subjectType: 'invitation',
      subjectId: invitation.id,
      holderId: own.id,
      action: 'invitation.declined',
    })
    await record(tx, w, {
      subjectType: 'adviser_introduction',
      subjectId: row.id,
      holderId: own.id,
      action: 'introduction.declined',
      after: { adviserFirmId: row.adviserFirmId },
    })
    await queue(tx, w, row.id)
    await notify(tx, w, [invitation.invitedBy], {
      code: 'INTRO_ANSWERED',
      subjectType: 'adviser_introduction',
      subjectId: row.id,
      target: `/clients/relations/${row.id}`,
    })
    return ok({ invitationId: invitation.id })
  })
}

/**
 * « Demander un autre conseiller » (D1 v236 `InvitationCabinetEtats`: « envoie une nouvelle
 * demande de mise en relation au back-office »), on her request whose firm's invitation ended
 * without her: expired unanswered, or withdrawn by the firm. That request closes (reason
 * `other`, by her, its task done, a staff-only line, no e-mail: she chose herself, as when she
 * accepts another firm) and a new one opens on the same fund, with its sales task; the firm that
 * invited her reads it no more. Where sales already holds her request (she declined, nothing
 * proposed yet, or another open request), nothing changes; a request closed by sales opens a
 * new one, as « Être mis en relation » does. Answered with the request sales now holds.
 */
export async function askAnotherAdviser(
  db: Database,
  w: Writer,
  id: string,
): Promise<Outcome<{ id: string; to: string }>> {
  if (w.rights.audience !== 'investor') return notFound()
  const own = await ownHolder(db, w.rights)
  const [found] = UUID.test(id)
    ? await db.select().from(t.adviserIntroduction).where(eq(t.adviserIntroduction.id, id))
    : []
  if (!own || !found || found.holderId !== own.id) return notFound()
  if (found.status === 'accepted') return wrongStatus(found.status)
  if (found.status === 'closed') {
    // Closed by sales, or by her before: a new request, or the open one she has.
    return requested(await requestIntroduction(db, w, { fundId: found.fundId }))
  }
  const ended = await atomically<{ id: string } | 'open' | 'held'>(db, async (tx) => {
    const row = await lock(tx, id)
    if (!row || row.holderId !== own.id) return notFound()
    if (row.status === 'requested' || row.status === 'declined') return ok('held' as const)
    if (row.status !== 'invited' && row.status !== 'proposed') return wrongStatus(row.status)
    if (await advised(tx, row.holderId)) return gateClosed('has_adviser')
    const [last] = await tx
      .select()
      .from(t.invitation)
      .where(
        and(
          eq(t.invitation.kind, 'client_by_introduction'),
          eq(t.invitation.holderId, row.holderId),
          sql`${t.invitation.payload}->>'introductionId' = ${row.id}`,
        ),
      )
      .orderBy(desc(t.invitation.createdAt))
      .limit(1)
    if (!last) return ok('held' as const)
    const state = await invitationState(tx, last, w.now)
    if (state === 'open') return ok('open' as const)
    // Her own decline revokes it too: then sales holds the request already (it proposed again).
    const [declined] = await tx
      .select({ id: t.timelineEvent.id })
      .from(t.timelineEvent)
      .where(
        and(
          eq(t.timelineEvent.subjectId, last.id),
          eq(t.timelineEvent.action, 'invitation.declined'),
        ),
      )
      .limit(1)
    // Only the current proposal's invitation: expired while the request points to it, or
    // withdrawn by the firm proposed now (sent after its proposal, and not her decline).
    const current =
      (row.status === 'invited' && row.invitationId === last.id && state === 'expired') ||
      (row.status === 'proposed' &&
        row.invitationId === null &&
        state === 'revoked' &&
        !declined &&
        row.proposedAt !== null &&
        last.createdAt >= row.proposedAt)
    if (!current) return ok('held' as const)
    await tx
      .update(t.adviserIntroduction)
      .set({
        status: 'closed',
        closedReason: 'other',
        closedNote: null,
        closedBy: w.rights.userId,
        closedAt: w.now,
        updatedAt: w.now,
      })
      .where(eq(t.adviserIntroduction.id, row.id))
    await record(tx, w, {
      subjectType: 'adviser_introduction',
      subjectId: row.id,
      holderId: row.holderId,
      action: 'introduction.closed',
      after: { reason: 'other', toldClient: false, anotherAdviser: state },
      staffOnly: true,
    })
    await closeQueue(tx, w, row.id)
    return ok({ id: row.id })
  })
  if (!ended.ok) return ended
  if (ended.value === 'open') return wrongStatus('invited')
  if (ended.value === 'held') return ok({ id: found.id, to: own.email })
  return requested(await requestIntroduction(db, w, { fundId: found.fundId }))
}

/** `requestIntroduction`'s answer as « Demander un autre conseiller » gives it. */
const requested = (outcome: Outcome<Requested>): Outcome<{ id: string; to: string }> =>
  outcome.ok ? ok({ id: outcome.value.id, to: outcome.value.to }) : outcome

/**
 * « Montrer mes souscriptions directes à mon conseiller » (D1 v189, D2 v124; the owner's card of
 * 2026-11-30, 08:11 UTC): her own switch, on her own holder, off by default. On, her firm reads
 * her direct orders and their documents, read only (`access/authorize.ts`); off, none of them.
 * The firm is never told of a direct order, and no retrocession is attributed for one. Each
 * change is a line of her history, and told to her firm's adviser (D1 v219). Answered with the
 * switch as it now stands.
 */
export async function showDirectOrders(
  db: Database,
  w: Writer,
  holderId: string,
  input: { shown?: unknown },
): Promise<Outcome<{ holderId: string; directOrdersShown: boolean }>> {
  if (w.rights.audience !== 'investor') return Promise.resolve(notFound())
  if (typeof input.shown !== 'boolean') return Promise.resolve(invalid({ shown: 'required' }))
  const shown = input.shown
  return atomically(db, async (tx) => {
    const own = await ownHolder(tx, w.rights)
    if (!own || own.id !== holderId) return notFound()
    const [before] = await tx
      .select({ shown: t.holder.directOrdersShown })
      .from(t.holder)
      .where(eq(t.holder.id, own.id))
      .for('update')
    if (!before) return notFound()
    if (before.shown === shown) return ok({ holderId: own.id, directOrdersShown: shown })
    await tx
      .update(t.holder)
      .set({ directOrdersShown: shown, updatedAt: w.now })
      .where(eq(t.holder.id, own.id))
    await record(tx, w, {
      subjectType: 'holder',
      subjectId: own.id,
      holderId: own.id,
      action: shown ? 'holder.direct_orders_shown' : 'holder.direct_orders_hidden',
      before: { directOrdersShown: before.shown },
      after: { directOrdersShown: shown },
    })
    // D1 v219 « votre cabinet en est informé »: her firm's adviser, if she has one.
    await notify(tx, w, await adviserUsers(tx, await holderPlace(tx, own.id)), {
      code: shown ? 'DIRECT_ORDERS_SHOWN' : 'DIRECT_ORDERS_HIDDEN',
      subjectType: 'holder',
      subjectId: own.id,
      target: `/clients/${own.id}`,
    })
    return ok({ holderId: own.id, directOrdersShown: shown })
  })
}
