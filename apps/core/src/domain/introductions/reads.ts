import { and, asc, desc, eq, inArray, isNotNull, lte, ne, sql } from 'drizzle-orm'
import { introductionText } from '../../email/introduction'
import type { Rights } from '../access/authorize'
import type { Database } from '../db/client'
import * as t from '../db/schema'
import { visible, visibleHolder } from '../demo/visitors'
import { invitationState } from '../invitations/state'
import { shownAddress } from '../outbox/mailbox'
import { heldByCreatedAccount } from '../outbox/outside'
import { notFound, ok } from '../outcome'
import { parisDay } from '../payments/calendar'
import { ADVISER_CIVILITY } from '../seed/introductions'
import { TERMINAL } from '../subscriptions/machine'
import { firmAdvisers, firmsInForce, type Introduction, ownHolder } from './service'

/**
 * The reads of « Être mis en relation » (#253), one per audience: sales reads the whole request
 * (D3 BO-25-relation and its states); the firm it was proposed to reads her name and e-mail
 * address only (D2 PAR-20-relation); the client reads her own requests and the invitation that
 * answers one (D1).
 */
const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i

type Who = { id: string; name: string | null } | null
const genderOf = (civility: string | null | undefined) =>
  civility === 'Mme' ? ('female' as const) : civility === 'M.' ? ('male' as const) : null

/**
 * Her civility: the person's, else the one she gave in her file before 1vest checked it. A
 * direct sign-up has none on the person until her file is approved, and the firm's and sales'
 * screens then spoke of her in the masculine (#709).
 */
async function civilityOf(db: Database, holderId: string, known: string | null | undefined) {
  if (known) return known
  const [block] = await db
    .select({ data: t.fileBlock.data })
    .from(t.fileBlock)
    .innerJoin(t.investorFile, eq(t.investorFile.id, t.fileBlock.investorFileId))
    .where(and(eq(t.investorFile.holderId, holderId), eq(t.fileBlock.kind, 'identity')))
    .orderBy(desc(t.fileBlock.version))
    .limit(1)
  const civility = (block?.data as { civility?: unknown } | undefined)?.civility
  return civility === 'Mme' || civility === 'M.' ? civility : null
}

async function names(db: Database, ids: (string | null)[]) {
  const wanted = [...new Set(ids.filter((id): id is string => Boolean(id)))]
  if (wanted.length === 0) return new Map<string, string>()
  const rows = await db
    .select({ id: t.appUser.id, name: t.appUser.displayName })
    .from(t.appUser)
    .where(inArray(t.appUser.id, wanted))
  return new Map(rows.map((r) => [r.id, r.name]))
}

/** The latest e-mail of a template to the client about a request, from the outbox. */
async function emailOf(
  db: Database,
  id: string,
  template: 'introduction.proposed' | 'introduction.closed',
) {
  const [row] = await db
    .select()
    .from(t.outboxMessage)
    .where(
      and(
        eq(t.outboxMessage.template, template),
        sql`${t.outboxMessage.params}->>'introductionId' = ${id}`,
      ),
    )
    .orderBy(desc(t.outboxMessage.createdAt))
    .limit(1)
  if (!row) return null
  const locale = row.params.locale === 'en' ? 'en' : 'fr'
  return { row, ...introductionText(template, locale, row.params) }
}

const STEPS: Record<string, string> = {
  'holder.adviser_requested': 'requested',
  'task.taken': 'taken',
  'introduction.proposed': 'proposed',
  'introduction.invited': 'invited',
  'introduction.accepted': 'accepted',
  'introduction.declined': 'declined',
  'introduction.closed': 'closed',
}

/** « Suivi »: the request's steps, oldest first, from its history and its tasks'. */
async function stepsOf(db: Database, id: string) {
  const tasks = db
    .select({ id: t.task.id })
    .from(t.task)
    .where(eq(t.task.adviserIntroductionId, id))
  const rows = await db
    .select({
      action: t.timelineEvent.action,
      at: t.timelineEvent.occurredAt,
      by: t.timelineEvent.actorUserId,
      name: t.appUser.displayName,
    })
    .from(t.timelineEvent)
    .leftJoin(t.appUser, eq(t.appUser.id, t.timelineEvent.actorUserId))
    .where(
      sql`((${t.timelineEvent.subjectType} = 'adviser_introduction' AND ${t.timelineEvent.subjectId} = ${id})
        OR (${t.timelineEvent.subjectType} = 'task' AND ${t.timelineEvent.action} = 'task.taken'
          AND ${t.timelineEvent.subjectId} IN ${tasks}))`,
    )
    .orderBy(asc(t.timelineEvent.occurredAt), asc(t.timelineEvent.id))
  return rows.flatMap((r) =>
    STEPS[r.action]
      ? [
          {
            kind: STEPS[r.action] as string,
            at: r.at,
            by: r.by ? ({ id: r.by, name: r.name ?? null } satisfies Who) : null,
          },
        ]
      : [],
  )
}

async function load(db: Database, id: string) {
  if (!UUID.test(id)) return null
  const [row] = await db
    .select()
    .from(t.adviserIntroduction)
    .where(eq(t.adviserIntroduction.id, id))
  return row ?? null
}

/**
 * BO-25-relation and its states, for sales: the client (her address masked when her account was
 * created by the direct sign-up, guards ADR), the fund viewed, the firms whose agreement in force
 * opens the class with their advisers, her orders in progress placed directly, the proposal (kept
 * once she declined it), the closure and the e-mails she was sent, and the follow-up.
 */
export async function introductionForStaff(
  db: Database,
  rights: Rights,
  id: string,
  mailbox?: string,
) {
  if (rights.audience !== 'backoffice' || !rights.staffRoles.includes('sales')) return notFound()
  const row = await load(db, id)
  if (!row) return notFound()
  const [client] = await db
    .select({
      firstNames: t.person.firstNames,
      lastName: t.person.lastName,
      civility: t.person.civility,
      email: t.appUser.email,
    })
    .from(t.holder)
    .leftJoin(t.person, eq(t.person.id, t.holder.personId))
    .leftJoin(t.appUser, eq(t.appUser.id, row.requestedBy))
    .where(eq(t.holder.id, row.holderId))
  // A request from « Mon conseiller » names no fund: any firm with an agreement in force.
  const [fund] = row.fundId
    ? await db
        .select({ id: t.fund.id, name: t.fund.name, shortName: t.fund.shortName })
        .from(t.fund)
        .where(eq(t.fund.id, row.fundId))
    : []
  const [shareClass] = row.shareClassId
    ? await db
        .select({ id: t.shareClass.id, code: t.shareClass.code })
        .from(t.shareClass)
        .where(eq(t.shareClass.id, row.shareClassId))
    : []
  const inForce = await firmsInForce(db, row.shareClassId, parisDay(new Date()))
  const members = await firmAdvisers(
    db,
    inForce.map((f) => f.id),
  )
  const counts = new Map(
    inForce.length === 0
      ? []
      : (
          await db
            .select({ firmId: t.holder.adviserFirmId, n: sql<number>`count(*)::int` })
            .from(t.holder)
            .where(
              inArray(
                t.holder.adviserFirmId,
                inForce.map((f) => f.id),
              ),
            )
            .groupBy(t.holder.adviserFirmId)
        ).map((c) => [c.firmId, c.n]),
  )
  const direct = await db
    .select({
      id: t.subscription.id,
      reference: t.subscription.reference,
      fundShortName: t.fund.shortName,
      shareClassCode: t.shareClass.code,
      amount: t.subscription.amount,
      currency: t.subscription.currency,
    })
    .from(t.subscription)
    .innerJoin(t.fund, eq(t.fund.id, t.subscription.fundId))
    .leftJoin(t.shareClass, eq(t.shareClass.id, t.subscription.shareClassId))
    .where(
      and(
        eq(t.subscription.holderId, row.holderId),
        eq(t.subscription.channel, 'direct'),
        sql`${t.subscription.status} NOT IN ${[...TERMINAL, 'draft']}`,
      ),
    )
    .orderBy(asc(t.subscription.createdAt))
  const [task] = await db
    .select({ dueAt: t.task.dueAt })
    .from(t.task)
    .where(and(eq(t.task.adviserIntroductionId, row.id), eq(t.task.status, 'open')))
    .orderBy(desc(t.task.createdAt))
    .limit(1)
  const who = await names(db, [row.proposedBy, row.closedBy, row.adviserUserId])
  const [proposedFirm] = row.adviserFirmId
    ? await db
        .select({ name: t.organisation.legalName, address: t.organisation.address })
        .from(t.organisation)
        .where(eq(t.organisation.id, row.adviserFirmId))
    : []
  const proposed = row.adviserFirmId ? await emailOf(db, row.id, 'introduction.proposed') : null
  const closed = row.closedAt ? await emailOf(db, row.id, 'introduction.closed') : null
  const created = await heldByCreatedAccount(db, row.holderId)
  const email = client?.email ?? null
  return ok({
    id: row.id,
    status: row.status,
    requestedAt: row.requestedAt,
    dueAt: task?.dueAt ?? null,
    holder: {
      id: row.holderId,
      name: [client?.firstNames, client?.lastName].filter(Boolean).join(' '),
      firstName: client?.firstNames ?? null,
      email: email
        ? created
          ? shownAddress(email, undefined)
          : shownAddress(email, mailbox)
        : null,
      gender: genderOf(await civilityOf(db, row.holderId, client?.civility)),
    },
    fund: fund ?? null,
    shareClass: shareClass ?? null,
    firms: inForce.map((f) => ({
      id: f.id,
      name: f.name,
      city: f.address?.city ?? null,
      clientCount: counts.get(f.id) ?? 0,
      agreementSince: f.since,
      advisers: members
        .filter((m) => m.firmId === f.id)
        .map((m) => ({ id: m.id, name: m.name, gender: genderOf(ADVISER_CIVILITY.get(m.id)) })),
    })),
    directSubscriptions: direct,
    proposal:
      row.adviserFirmId && row.adviserUserId && row.proposedAt
        ? {
            firmId: row.adviserFirmId,
            firmName: proposedFirm?.name ?? null,
            firmCity: proposedFirm?.address?.city ?? null,
            adviserId: row.adviserUserId,
            adviserName: who.get(row.adviserUserId) ?? null,
            // « Il suit son dossier » (D3 v173 `BO-25-relation-acceptee`).
            adviserGender: genderOf(ADVISER_CIVILITY.get(row.adviserUserId)),
            by: row.proposedBy
              ? { id: row.proposedBy, name: who.get(row.proposedBy) ?? null }
              : null,
            at: row.proposedAt,
            email: proposed ? { subject: proposed.subject, message: proposed.message } : null,
          }
        : null,
    closure:
      row.closedReason && row.closedAt
        ? {
            reason: row.closedReason,
            note: row.closedNote,
            by: row.closedBy ? { id: row.closedBy, name: who.get(row.closedBy) ?? null } : null,
            at: row.closedAt,
            toldClient: Boolean(closed),
            // Sent once the outbox has delivered it; null while it waits.
            email: closed
              ? { subject: closed.subject, message: closed.message, sentAt: closed.row.sentAt }
              : null,
          }
        : null,
    timeline: await stepsOf(db, row.id),
  })
}

/** The partner's word for the state of a request's invitation (D2 PAR-20-relation-etats). */
async function invitationOf(db: Database, row: Introduction) {
  if (!row.invitationId) return null
  const [invitation] = await db
    .select()
    .from(t.invitation)
    .where(eq(t.invitation.id, row.invitationId))
  if (!invitation) return null
  const state = await invitationState(db, invitation, new Date())
  const declined = row.status === 'declined'
  const status = declined
    ? 'declined'
    : state === 'open'
      ? 'pending'
      : state === 'taken'
        ? 'accepted'
        : state === 'expired'
          ? 'expired'
          : 'revoked'
  const by = await names(db, [invitation.invitedBy])
  return {
    invitation,
    view: {
      id: invitation.id,
      status,
      sentAt: invitation.createdAt,
      sentBy: by.get(invitation.invitedBy) ?? null,
      answeredAt: invitation.acceptedAt ?? (declined ? invitation.revokedAt : null),
    },
  }
}

const FIRM_STATUSES = ['proposed', 'invited', 'accepted', 'declined'] as const

/** The firms of a partner session that may invite (`client.create`). */
const invitingFirms = (rights: Rights) =>
  rights.audience === 'partner' ? rights.firms.map((m) => m.adviserFirmId) : []

async function firmViewOf(db: Database, row: Introduction) {
  const [person] = await db
    .select({
      civility: t.person.civility,
      firstNames: t.person.firstNames,
      lastName: t.person.lastName,
      email: t.appUser.email,
    })
    .from(t.holder)
    .innerJoin(t.person, eq(t.person.id, t.holder.personId))
    .innerJoin(t.appUser, eq(t.appUser.id, row.requestedBy))
    .where(eq(t.holder.id, row.holderId))
  const proposed = await emailOf(db, row.id, 'introduction.proposed')
  const adviser = await names(db, [row.adviserUserId])
  return {
    id: row.id,
    status: row.status,
    // Before her consent the firm reads her name and her e-mail address only (#253, D2
    // PAR-20-relation): no fund, amount or file, no id of her holder. Her holder is named once
    // she accepted, for « Ouvrir sa fiche ».
    holderId: row.status === 'accepted' ? row.holderId : null,
    person: person
      ? { ...person, civility: await civilityOf(db, row.holderId, person.civility) }
      : null,
    requestedAt: row.requestedAt,
    proposedAt: row.proposedAt,
    // « Ce que 1vest lui a écrit » (D2 v124, PAR-20-relation): what sales wrote to her when
    // proposing this firm, held by rule 9 (no amount, holding or fund name).
    proposalMessage: proposed?.message ?? null,
    adviser: row.adviserUserId
      ? { id: row.adviserUserId, name: adviser.get(row.adviserUserId) ?? null }
      : null,
    invitation: (await invitationOf(db, row))?.view ?? null,
  }
}

/**
 * The requests proposed to the session's firms that wait on them for an invitation: the menu's
 * « Clients » counts them until the invitation leaves (D2 PAR-20-relation).
 */
export async function introductionsToInvite(db: Database, rights: Rights) {
  const firms = invitingFirms(rights)
  if (firms.length === 0) return []
  return db
    .select({ id: t.adviserIntroduction.id, proposedAt: t.adviserIntroduction.proposedAt })
    .from(t.adviserIntroduction)
    .where(
      and(
        inArray(t.adviserIntroduction.adviserFirmId, firms),
        eq(t.adviserIntroduction.status, 'proposed'),
        visible([t.adviserIntroduction.visitorId]),
        visibleHolder(t.adviserIntroduction.holderId),
      ),
    )
}

/** PAR-20-relation: the requests 1vest proposed to the session's firms, newest first. */
export async function introductionsForFirm(db: Database, rights: Rights) {
  const firms = invitingFirms(rights)
  if (firms.length === 0) return ok([])
  const rows = await db
    .select()
    .from(t.adviserIntroduction)
    .where(
      and(
        inArray(t.adviserIntroduction.adviserFirmId, firms),
        inArray(t.adviserIntroduction.status, [...FIRM_STATUSES]),
        // The display filter of the guided journeys (PRD 50, 6.2).
        visible([t.adviserIntroduction.visitorId]),
        visibleHolder(t.adviserIntroduction.holderId),
      ),
    )
    .orderBy(desc(t.adviserIntroduction.proposedAt))
  return ok(await Promise.all(rows.map((row) => firmViewOf(db, row))))
}

export async function introductionForFirm(db: Database, rights: Rights, id: string) {
  const row = await load(db, id)
  if (
    !row?.adviserFirmId ||
    !invitingFirms(rights).includes(row.adviserFirmId) ||
    !(FIRM_STATUSES as readonly string[]).includes(row.status)
  ) {
    return notFound()
  }
  return ok(await firmViewOf(db, row))
}

/**
 * The adviser of an invitation as the client reads him or her: name, gender for the agreement,
 * and the contact the adviser shows clients (PAR-80), the sign-in address otherwise.
 */
async function adviserForClient(db: Database, id: string) {
  if (!UUID.test(id)) return { name: null, gender: null, email: null, phone: null }
  const [row] = await db
    .select({
      name: t.appUser.displayName,
      email: sql<string>`coalesce(${t.appUser.contactEmail}, ${t.appUser.email})`,
      phone: t.appUser.contactPhone,
    })
    .from(t.appUser)
    .where(eq(t.appUser.id, id))
  return {
    name: row?.name ?? null,
    gender: genderOf(ADVISER_CIVILITY.get(id)),
    email: row?.email ?? null,
    phone: row?.phone ?? null,
  }
}

/**
 * The latest invitation a firm sent on a request, kept after a revocation (which unlinks it from
 * the request), and how it ended for her: D1 `InvitationCabinetEtats`.
 */
async function lastInvitationOf(db: Database, row: Introduction) {
  const [invitation] = await db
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
  if (!invitation) return null
  const state = await invitationState(db, invitation, new Date())
  // A declined invitation is revoked in the table: its history says it was her answer, also
  // once sales proposed another firm on the request.
  const [line] =
    state === 'revoked'
      ? await db
          .select({ id: t.timelineEvent.id })
          .from(t.timelineEvent)
          .where(
            and(
              eq(t.timelineEvent.subjectId, invitation.id),
              eq(t.timelineEvent.action, 'invitation.declined'),
            ),
          )
          .limit(1)
      : []
  const declined = line !== undefined
  const status = declined
    ? 'declined'
    : state === 'open'
      ? 'pending'
      : state === 'taken'
        ? 'accepted'
        : state === 'expired'
          ? 'expired'
          : 'revoked'
  return { invitation, status }
}

/**
 * The client's requests, newest first: the fund, the address the team writes to, and while an
 * adviser's invitation is open, the firm, her referent and his or her message, to accept or
 * decline in her space. A closed request says so, never why. `lastInvitation`: the latest
 * invitation a firm sent on the request, open or ended, and how it ended (D1
 * `InvitationCabinetEtats`: accepted, declined, expired, or withdrawn by the adviser), with
 * when she answered it.
 */
export async function introductionsForClient(db: Database, rights: Rights) {
  const own = await ownHolder(db, rights)
  if (!own) return ok([])
  const rows = await db
    .select({ row: t.adviserIntroduction, fund: t.fund })
    .from(t.adviserIntroduction)
    .leftJoin(t.fund, eq(t.fund.id, t.adviserIntroduction.fundId))
    .where(eq(t.adviserIntroduction.holderId, own.id))
    .orderBy(desc(t.adviserIntroduction.requestedAt))
  const out = []
  for (const { row, fund } of rows) {
    const last = await lastInvitationOf(db, row)
    let lastInvitation = null
    if (last) {
      const { invitation: found, status } = last
      const referent = String(found.payload.referentAdviserId ?? '')
      // The firm that sent it: the request's while it points to it. After a revocation or a
      // decline, sales may have proposed another firm since: the firm proposed last before the
      // invitation was sent, from the request's history (an adviser may belong to two firms).
      const [proposed] =
        row.invitationId === found.id
          ? []
          : await db
              .select({ after: t.timelineEvent.after })
              .from(t.timelineEvent)
              .where(
                and(
                  eq(t.timelineEvent.subjectType, 'adviser_introduction'),
                  eq(t.timelineEvent.subjectId, row.id),
                  eq(t.timelineEvent.action, 'introduction.proposed'),
                  lte(t.timelineEvent.occurredAt, found.createdAt),
                ),
              )
              .orderBy(desc(t.timelineEvent.occurredAt), desc(t.timelineEvent.id))
              .limit(1)
      const sentBy = proposed?.after?.adviserFirmId
      const firmId = typeof sentBy === 'string' ? sentBy : row.adviserFirmId
      const [firm] = firmId
        ? await db
            .select({ name: t.organisation.legalName, address: t.organisation.address })
            .from(t.organisation)
            .where(eq(t.organisation.id, firmId))
        : []
      lastInvitation = {
        id: found.id,
        status,
        firm: { name: firm?.name ?? null, city: firm?.address?.city ?? null },
        adviser: await adviserForClient(db, referent),
        message: typeof found.payload.message === 'string' ? found.payload.message : null,
        sentAt: found.createdAt,
        expiresAt: found.expiresAt,
        answeredAt:
          status === 'accepted'
            ? found.acceptedAt
            : status === 'declined' || status === 'revoked'
              ? found.revokedAt
              : null,
      }
    }
    const open = lastInvitation?.status === 'pending' ? lastInvitation : null
    out.push({
      id: row.id,
      status: row.status,
      fund: fund ? { id: fund.id, name: fund.name, shortName: fund.shortName } : null,
      requestedAt: row.requestedAt,
      to: own.email,
      invitation: open
        ? {
            id: open.id,
            firm: open.firm,
            adviser: { name: open.adviser.name, gender: open.adviser.gender },
            message: open.message,
            sentAt: open.sentAt,
            expiresAt: open.expiresAt,
          }
        : null,
      lastInvitation,
    })
  }
  return ok(out)
}

/** `GET funds/{id}`'s `adviserRequest` (#245): the session's open request on the fund, or null. */
export async function openRequestOn(db: Database, rights: Rights, fundId: string) {
  const own = await ownHolder(db, rights)
  if (!own) return null
  const [row] = await db
    .select({ at: t.adviserIntroduction.requestedAt })
    .from(t.adviserIntroduction)
    .where(
      and(
        eq(t.adviserIntroduction.holderId, own.id),
        eq(t.adviserIntroduction.fundId, fundId),
        ne(t.adviserIntroduction.status, 'accepted'),
        ne(t.adviserIntroduction.status, 'closed'),
        isNotNull(t.adviserIntroduction.requestedAt),
      ),
    )
  return row ? { at: row.at, to: own.email } : null
}

/** The history's line of each status past the proposal: its day is the line's. */
const STATUS_EVENT: Partial<Record<Introduction['status'], string>> = {
  invited: 'introduction.invited',
  accepted: 'introduction.accepted',
  declined: 'introduction.declined',
}

/**
 * `GET holders/{id}`'s `adviserRequest`, for the back office (BO-31's header « Conseiller », D3
 * v137): her latest request « Être mis en relation » (latest by `requestedAt`, then id), the day
 * of its current status (`statusAt`), and the adviser and firm proposed, or null.
 */
export async function latestRequestOf(db: Database, holderId: string) {
  const [row] = await db
    .select({
      id: t.adviserIntroduction.id,
      status: t.adviserIntroduction.status,
      requestedAt: t.adviserIntroduction.requestedAt,
      proposedAt: t.adviserIntroduction.proposedAt,
      closedAt: t.adviserIntroduction.closedAt,
      adviserUserId: t.adviserIntroduction.adviserUserId,
      firmName: t.organisation.legalName,
    })
    .from(t.adviserIntroduction)
    .leftJoin(t.organisation, eq(t.organisation.id, t.adviserIntroduction.adviserFirmId))
    .where(eq(t.adviserIntroduction.holderId, holderId))
    .orderBy(desc(t.adviserIntroduction.requestedAt), desc(t.adviserIntroduction.id))
    .limit(1)
  if (!row) return null
  const action = STATUS_EVENT[row.status]
  const [event] = action
    ? await db
        .select({ at: t.timelineEvent.occurredAt })
        .from(t.timelineEvent)
        .where(
          and(
            eq(t.timelineEvent.subjectType, 'adviser_introduction'),
            eq(t.timelineEvent.subjectId, row.id),
            eq(t.timelineEvent.action, action),
          ),
        )
        .orderBy(desc(t.timelineEvent.occurredAt), desc(t.timelineEvent.id))
        .limit(1)
    : []
  const statusAt =
    row.status === 'requested'
      ? row.requestedAt
      : row.status === 'proposed'
        ? row.proposedAt
        : row.status === 'closed'
          ? row.closedAt
          : (event?.at ?? null)
  const adviser = await names(db, [row.adviserUserId])
  return {
    id: row.id,
    status: row.status,
    requestedAt: row.requestedAt,
    proposedAt: row.proposedAt,
    statusAt,
    adviserName: row.adviserUserId ? (adviser.get(row.adviserUserId) ?? null) : null,
    firmName: row.firmName ?? null,
  }
}
