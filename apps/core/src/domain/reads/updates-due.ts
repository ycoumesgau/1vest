import { and, desc, eq, gte, inArray, isNull } from 'drizzle-orm'
import { authorize, holderScope, type Rights } from '../access/authorize'
import type { Database } from '../db/client'
import * as t from '../db/schema'
import { visible } from '../demo/visitors'
import { contactLock } from '../files/contact'
import { heldUntil, nextReminderAt, openInvitation, signatoryOf } from '../files/remind'
import { signatoryGranted } from '../invitations/service'
import { signatoryRefusal } from '../invitations/state'
import { notFound, ok } from '../outcome'
import { ADVISER_CIVILITY } from '../seed/introductions'
import { clientUsers, holderPlace } from '../subscriptions/people'
import type { Tx } from '../write'
import { holderNames, updateRead } from '.'
import { type DashboardScope, defaultScope, dueFiles, mineOf } from './dashboard'
import { type EscalationFacts, escalationFacts } from './file-reviews'

/**
 * PAR-26 « Mises à jour à obtenir » (D2 v173 `PAR-26`, `PAR-26-etats`, `PAR-26-suite`; partner PRD PAR-26;
 * foundations 8.4), partner audience: the clients whose file falls due within 90 days or is
 * already due, the same files as PAR-10's « Clients à mettre à jour » counts (`dueFiles`), each
 * with what is due and by when, the reminders sent since its update opened, its escalation, and
 * whom « Relancer » reaches and from when, or whom to call when nobody can be reminded.
 *
 * `holder` narrows it to one subscriber (PAR-21's line in « Ce qui est attendu »).
 */
export async function getUpdatesDue(
  db: Database,
  rights: Rights,
  input: { scope?: DashboardScope; holderId?: string; now?: Date } = {},
) {
  if (rights.audience !== 'partner' || rights.firms.length === 0) return notFound()
  const now = input.now ?? new Date()
  const scope = input.scope ?? defaultScope(rights)
  let holderIds: string[]
  if (input.holderId) {
    const read = await authorize(db, rights, 'holder.read', {
      kind: 'holder',
      id: input.holderId,
    })
    if (!read.allowed) return notFound()
    holderIds = [input.holderId]
  } else {
    const readable = holderScope(rights, 'holder.read')
    const rows = await db
      .select({ id: t.holder.id })
      .from(t.holder)
      .where(
        and(
          scope === 'firm' ? readable : and(readable, mineOf(rights)),
          // The display filter of the guided journeys (PRD 50, 6.2).
          visible([t.holder.visitorId]),
        ),
      )
    holderIds = rows.map((h) => h.id)
  }
  const due = await dueFiles(db, rights, holderIds, now)
  const names = await holderNames(
    db,
    due.clients.map((c) => c.holderId),
  )
  const files = await Promise.all(
    due.clients.map(async (c) => {
      const [file] = await db
        .select({
          id: t.investorFile.id,
          status: t.investorFile.status,
          nextReviewAt: t.investorFile.nextReviewAt,
          escalationState: t.investorFile.escalationState,
          sentToHolderAt: t.investorFile.sentToHolderAt,
          sentBy: t.investorFile.sentBy,
        })
        .from(t.investorFile)
        .where(eq(t.investorFile.id, c.fileId))
      return {
        due: c,
        file: file as NonNullable<typeof file>,
        update: file ? await updateRead(db, file) : null,
      }
    }),
  )
  const facts = await escalationFacts(
    db,
    files.map((f) => ({
      id: f.file.id,
      status: f.file.status,
      since: f.update ? new Date(f.update.since) : null,
    })),
  )
  const rows = []
  for (const { due: c, file, update } of files) {
    const [holder] = await db
      .select({
        type: t.holder.type,
        personId: t.holder.personId,
        firm: t.organisation.legalName,
        firmId: t.holder.adviserFirmId,
        referent: t.holder.referentAdviserId,
      })
      .from(t.holder)
      .leftJoin(t.organisation, eq(t.organisation.id, t.holder.adviserFirmId))
      .where(eq(t.holder.id, c.holderId))
    const to = await signatoryOf(db, c.holderId, now)
    const person = to
      ? (
          await db
            .select({ phone: t.person.phone, email: t.person.email })
            .from(t.person)
            .where(eq(t.person.id, to.personId))
        )[0]
      : undefined
    // The client of the line: the subscriber in person, or the person who signs for the
    // company, in their household when the firm grouped one (« Olivier Santerre — Pour
    // Santerre Participations SAS »).
    const clientPersonId = holder?.personId ?? to?.personId ?? null
    // Their civility genders the line (« Envoyée par la cliente », « Appelez-la »).
    const [clientPerson] = clientPersonId
      ? await db
          .select({ civility: t.person.civility, lastName: t.person.lastName })
          .from(t.person)
          .where(eq(t.person.id, clientPersonId))
      : []
    const [member] = clientPersonId
      ? await db
          .select({ householdId: t.householdMember.householdId, name: t.household.name })
          .from(t.householdMember)
          .innerJoin(t.household, eq(t.household.id, t.householdMember.householdId))
          .where(
            and(eq(t.householdMember.personId, clientPersonId), isNull(t.householdMember.endedOn)),
          )
          .limit(1)
      : []
    // A declared change asks its own item, by its own day (`dueFiles`; 8.4, rule 3; INV-106).
    const change = update?.change ?? null
    // Whom « Relancer » reaches: their accounts in the app, and the last reminder's e-mail.
    const users = await clientUsers(
      db as unknown as Tx,
      await holderPlace(db as unknown as Tx, c.holderId),
      ['preparer', 'signatory'],
      now,
    )
    const [lastMail] = await db
      .select({ status: t.outboxMessage.status, at: t.outboxMessage.createdAt })
      .from(t.outboxMessage)
      .innerJoin(t.notification, eq(t.notification.id, t.outboxMessage.notificationId))
      .where(
        and(
          eq(t.notification.subjectType, 'investor_file'),
          eq(t.notification.subjectId, file.id),
          eq(t.notification.code, 'N12'),
          eq(t.outboxMessage.channel, 'email'),
        ),
      )
      .orderBy(desc(t.outboxMessage.createdAt))
      .limit(1)
    const undelivered = lastMail?.status === 'failed' ? lastMail.at.toISOString() : null
    // A client invited who never signed in: « Renvoyer l'invitation à … » (D2 v173 PAR-26-suite),
    // as the contact read counts it (`contact-read.ts`): a signatory grant is an account, even
    // with no user able to sign in today. Sent again only while PAR-21's « Contact » block offers
    // it (`contactLock`, #856): a person with an account of their own, or another firm's client,
    // is called instead (state 4).
    const active = users.length > 0 || (await signatoryGranted(db, c.holderId))
    const open = active ? null : await openInvitation(db, c.holderId, now)
    const invitation =
      open &&
      to &&
      !(await contactLock(db as unknown as Tx, c.holderId, to, holder?.firmId ?? null, now))
        ? open
        : null
    const reachable = !!to && (users.length > 0 || !!invitation) && !undelivered
    // Entered by the adviser and never invited (D2 v175 `PAR-26-suite` states 10 and 11): with an
    // e-mail in their file, « Inviter … »; with none, « Appeler … » and « Ajouter son e-mail ».
    // By `inviteForUpdate`'s rule: no signatory, even one whose account cannot sign in today.
    // A company's: the person who signs for it, invited for the company (D2 v177 state 14).
    // A company's person at an address E2 may not reach for it (another account of theirs holds
    // their person: `signatoryRefusal`) is not offered « Inviter », which would send nothing.
    const mayInvite =
      !!to &&
      (to.role === 'self' ||
        !person?.email ||
        (await signatoryRefusal(db, to.personId, c.holderId, person.email, now)) === null)
    const notInvited =
      users.length === 0 &&
      !open &&
      holder &&
      to &&
      mayInvite &&
      !(await signatoryGranted(db, c.holderId))
        ? {
            email: person?.email ?? null,
            lastName: clientPerson?.lastName ?? null,
            // « Représentant légal pas encore invité », « Inviter Olivier Santerre pour Santerre
            // Participations SAS »: the company and the right in which they sign for it.
            for:
              to.role === 'self' ? null : { company: names.get(c.holderId) ?? null, role: to.role },
            // The proposed message signs with the client's firm, as the invitation page names it.
            firm: holder.firm ?? null,
            // « Saisi par vous », « Saisi par Nadia Ferrand » (D2 v177 state 12).
            enteredBy: await adviserOf(
              db,
              await enteredByOf(db, c.holderId, holder.referent),
              rights,
            ),
          }
        : null
    const since = update ? new Date(update.since) : null
    // « À confirmer par le client »: the adviser sent the file for confirmation in this update.
    const sentToHolder =
      since && file.sentToHolderAt && file.sentToHolderAt >= since && !update?.sentAt
        ? { at: file.sentToHolderAt.toISOString(), byMe: file.sentBy === rights.userId }
        : null
    // « Refusée par 1vest le … : motif »: a piece of this update refused, the line back to
    // its first step (D2 v173 state 2, last line).
    const [refusedItem] =
      since && !update?.sentAt
        ? await db
            .select({ at: t.requirement.decidedAt, reason: t.requirement.rejectionReason })
            .from(t.requirement)
            .where(
              and(
                eq(t.requirement.investorFileId, file.id),
                eq(t.requirement.status, 'rejected'),
                gte(t.requirement.decidedAt, since),
              ),
            )
            .orderBy(desc(t.requirement.decidedAt))
            .limit(1)
        : []
    // « Brouillon enregistré par vous le … » (D2 v184 `PAR-26-aide` 18 f): the drawer saved for
    // later, the adviser's; the holder reads nothing of it.
    const [draft] =
      rights.audience === 'partner'
        ? await db
            .select({ at: t.aidDraft.savedAt, by: t.aidDraft.savedBy })
            .from(t.aidDraft)
            .where(eq(t.aidDraft.investorFileId, file.id))
            .orderBy(desc(t.aidDraft.savedAt))
            .limit(1)
        : []
    // « Justificatif déposé par vous le … ; rappel envoyé », « Rappel envoyé par vous le … » (D2
    // v184 `PAR-26-aide` 19 c): on a declared change, what an adviser of the firm last did for
    // it, the proof joined (with its reminder or alone, 19 d) or a reminder sent.
    const helped =
      rights.audience === 'partner' && since && change?.kind === 'country'
        ? await helpedOn(db, file.id, since, rights)
        : null
    const next = to
      ? heldUntil(await nextReminderAt(db, file.id, to.personId, now), invitation, now)
      : null
    rows.push({
      holderId: c.holderId,
      holderName: names.get(c.holderId) ?? null,
      holderType: holder?.type ?? null,
      client: clientPersonId
        ? {
            personId: clientPersonId,
            name: holder?.personId ? (names.get(c.holderId) ?? null) : (to?.name ?? null),
          }
        : null,
      household: member ? { id: member.householdId, name: member.name } : null,
      // « Suivi par vous », « Suivie par Nadia Ferrand » under the name (D2 v177 state 12).
      followedBy: await adviserOf(db, holder?.referent ?? null, rights),
      fileId: file.id,
      status: file.status,
      escalationState: file.escalationState,
      civility: clientPerson?.civility ?? null,
      update,
      sentToHolder,
      // « par vous » for the reader, the adviser's name for another of the firm (as `enteredBy`).
      draft: draft
        ? {
            at: draft.at.toISOString(),
            byMe: draft.by === rights.userId,
            name: (await adviserOf(db, draft.by, rights))?.name ?? null,
          }
        : null,
      invitation: invitation ? { sentAt: invitation.createdAt.toISOString() } : null,
      ...(helped ? { helped } : {}),
      notInvited,
      refused: refusedItem?.at
        ? { at: refusedItem.at.toISOString(), reason: refusedItem.reason ?? null }
        : null,
      what: c.what,
      dueOn: c.dueOn,
      bucket: c.bucket,
      change,
      ...partnerFacts(facts.get(file.id)),
      remind: to
        ? {
            to,
            reachable,
            nextAt: next?.toISOString() ?? null,
            undeliveredAt: undelivered,
            // When nobody can be reminded, the adviser calls (PAR-26 state 4).
            call: reachable ? null : { phone: person?.phone ?? null, email: person?.email ?? null },
          }
        : null,
    })
  }
  // The adviser's own civility genders « Vous avez été prévenue » (D2 v173 state 2).
  // An adviser's account has no person: their gender is the seed's, as E2 and BO-26 read it.
  const [me] = await db
    .select({ civility: t.person.civility })
    .from(t.appUser)
    .leftJoin(t.person, eq(t.person.id, t.appUser.personId))
    .where(eq(t.appUser.id, rights.userId))
  return ok({
    scope: input.holderId ? null : scope,
    me: { civility: me?.civility ?? ADVISER_CIVILITY.get(rights.userId) ?? null },
    asOf: now.toISOString(),
    overdue: due.overdue,
    within30Days: due.within30Days,
    within90Days: due.within90Days,
    clients: rows,
  })
}

/**
 * The latest of an adviser's proof of residence joined and an adviser's reminder, since the
 * update opened: when, by the reader or a colleague (named), and whether the proof went with a
 * reminder. Only a member of the reader's firms is an adviser here: the schedule's and a
 * campaign's reminders, written by staff, are never named to an adviser (« 1vest »,
 * `2026-12-06-helping-the-client.md`), and leave the adviser's own line as it was.
 */
async function helpedOn(db: Database, fileId: string, since: Date, rights: Rights) {
  const firms = rights.firms.map((m) => m.adviserFirmId)
  const [last] = await db
    .select({
      action: t.timelineEvent.action,
      at: t.timelineEvent.occurredAt,
      by: t.timelineEvent.actorUserId,
      after: t.timelineEvent.after,
    })
    .from(t.timelineEvent)
    .innerJoin(
      t.firmMembership,
      and(
        eq(t.firmMembership.userId, t.timelineEvent.actorUserId),
        inArray(t.firmMembership.adviserFirmId, firms),
      ),
    )
    .where(
      and(
        eq(t.timelineEvent.subjectType, 'investor_file'),
        eq(t.timelineEvent.subjectId, fileId),
        inArray(t.timelineEvent.action, ['file.residence_proof_joined', 'file.reminded']),
        gte(t.timelineEvent.occurredAt, since),
      ),
    )
    .orderBy(desc(t.timelineEvent.seq))
    .limit(1)
  if (!last?.by) return null
  const adviser = await adviserOf(db, last.by, rights)
  if (!adviser) return null
  const proof = last.action === 'file.residence_proof_joined'
  return {
    kind: proof
      ? (last.after as { reminded?: unknown } | null)?.reminded === true
        ? ('proof_reminder' as const)
        : ('proof' as const)
      : ('reminder' as const),
    at: last.at.toISOString(),
    byMe: adviser.me,
    name: adviser.name,
  }
}

/**
 * What the adviser reads of a file's escalation (PAR-26, D2 v173 « Étape »): the reminders, the
 * day they were told, and the day compliance restricted new operations or lifted it. Never
 * compliance's reasons, who decided, a restriction only proposed, nor the day its review began:
 * staff lines (`linesOf` serves the adviser no reason of `file.restricted`).
 */
export function partnerFacts(facts: EscalationFacts | undefined) {
  if (!facts) return {}
  return {
    reminders: facts.reminders,
    adviserToldAt: facts.adviserToldAt,
    restriction: facts.restriction ? { at: facts.restriction.at } : null,
    restrictionLifted: facts.restrictionLifted ? { at: facts.restrictionLifted.at } : null,
  }
}

/**
 * Who entered a client: the adviser who created them (`holder.created`, PAR-22), or, for a client
 * the seed wrote without that row, the adviser who follows them.
 */
async function enteredByOf(db: Database, holderId: string, referent: string | null) {
  const [created] = await db
    .select({ actor: t.timelineEvent.actorUserId })
    .from(t.timelineEvent)
    .where(
      and(
        eq(t.timelineEvent.subjectType, 'holder'),
        eq(t.timelineEvent.subjectId, holderId),
        eq(t.timelineEvent.action, 'holder.created'),
      ),
    )
    .limit(1)
  return created?.actor ?? referent
}

/** An adviser as a line names them: the reader themself, or a colleague by name. */
async function adviserOf(db: Database, userId: string | null, rights: Rights) {
  if (!userId) return null
  if (userId === rights.userId) return { me: true, name: null }
  const [user] = await db
    .select({ name: t.appUser.displayName })
    .from(t.appUser)
    .where(eq(t.appUser.id, userId))
  return { me: false, name: user?.name ?? null }
}
