import { and, desc, eq, inArray, isNull, lte, notInArray, or, sql } from 'drizzle-orm'
import { FILE_REMINDER, type FileReminderText, fileReminderText } from '../../email/file-reminder'
import { authorize } from '../access/authorize'
import type { Database } from '../db/client'
import * as t from '../db/schema'
import { parisDay } from '../documents/received'
import { reportOpen } from '../institutional/company-review'
import {
  addressRefusal,
  type InvitationConfig,
  inviteHolderIfNone,
  resendInvitation,
  signatoryGranted,
} from '../invitations/service'
import {
  atomically,
  forbidden,
  gateClosed,
  invalid,
  notFound,
  type Outcome,
  ok,
  wrongStatus,
} from '../outcome'
import { NOT_ON_BEHALF } from '../subscriptions/checks'
import { clientUsers, holderPlace } from '../subscriptions/people'
import { notify, record, type Tx, type Writer } from '../write'
import { contactLock, setClientContact } from './contact'
import { openInvitation } from './open-invitation'
import { NOTE_MAX } from './sending'
import { signatoryOf } from './signatory'

export { openInvitation, signatoryOf }

/** The statuses a file review waits in, for its signatory (foundations 8.4). */
export const WAITING = ['update_due', 'restricted'] as const
/** PAR-26: « Une relance par client au plus toutes les 48 heures », per person reminded. */
export const REMIND_EVERY_MS = 48 * 3_600_000

/**
 * When the person a file's reminder goes to may be reminded again (PAR-26, PAR-21: at most once
 * in 48 hours per person reminded): 48 hours after the latest reminder of this file, whoever sent
 * it (the schedule's, an adviser's, a campaign's) or the file's sending for confirmation, or of
 * any file addressed to the same person. Null when it may be sent now.
 */
export async function nextReminderAt(
  db: Pick<Database, 'select'> | Tx,
  fileId: string,
  personId: string | null,
  now: Date,
): Promise<Date | null> {
  const [last] = await db
    .select({ at: t.timelineEvent.occurredAt })
    .from(t.timelineEvent)
    .where(
      and(
        eq(t.timelineEvent.subjectType, 'investor_file'),
        // The file sent for confirmation from « Aider le client » counts as a reminder too
        // (D2 v173 `PAR-26-suite` state 1: « Possible à partir du … » after « Envoyé à … »).
        inArray(t.timelineEvent.action, ['file.reminded', 'file.sent_to_holder']),
        personId
          ? or(
              eq(t.timelineEvent.subjectId, fileId),
              sql`${t.timelineEvent.after}->>'to' = ${personId}`,
            )
          : eq(t.timelineEvent.subjectId, fileId),
      ),
    )
    .orderBy(desc(t.timelineEvent.occurredAt))
    .limit(1)
  if (!last) return null
  const next = new Date(last.at.getTime() + REMIND_EVERY_MS)
  return next.getTime() > now.getTime() ? next : null
}

/**
 * `POST /v1/partner/holders/{id}/file/reminders` (D2 v148 PAR-21-foyer, « Relancer Olivier
 * Santerre » in « Ce qui est attendu »; D2 PAR-26 « Relancer »): an adviser of the holder's firm
 * reminds its signatory that the file's review is due, by the same notice as the schedule's
 * reminder (N12, its own e-mail `file.reminder`: no amount, no holding). The timeline keeps it as `file.reminded`,
 * with whom it is addressed to and the accounts it reached (none when the signatory has no
 * account yet: the reminder is kept, as the schedule's are). At most once in 48 hours per person
 * reminded (PAR-26): a reminder sooner answers `sent: false` and when the next one may go.
 *
 * A client invited and never signed in (D2 v173 `PAR-26-suite`, « Invitation jamais ouverte »):
 * « Renvoyer l'invitation à … » takes the place of « Relancer », under the same rule. Their open
 * invitation is sent again (`invitation: true` on the line, `resent` in the answer).
 */
export async function remindFileReview(
  db: Database,
  w: Writer,
  holderId: string,
  config: InvitationConfig,
): Promise<Outcome<Reminded>> {
  if (w.rights.audience !== 'partner') return notFound()
  const [current] = await db
    .select({ id: t.investorFile.id })
    .from(t.investorFile)
    .where(and(eq(t.investorFile.holderId, holderId), eq(t.investorFile.isCurrent, 'yes')))
  if (!current) return notFound()
  const decision = await authorize(db, w.rights, 'file.fill', {
    kind: 'investor_file',
    id: current.id,
  })
  if (!decision.allowed) return decision.status === 404 ? notFound() : forbidden()
  return atomically<Reminded>(db, (tx) => remindInTx(tx, w, holderId, current.id, config))
}

/**
 * The reminder itself, in the caller's transaction (« Relancer », and « Rappeler à … de signer »
 * of the fiscal residence's drawer, D2 v184 `PAR-26-aide` 19 c): the file locked, the 48 hours
 * checked, the line written and each account told. The caller holds the right.
 */
export async function remindInTx(
  tx: Tx,
  w: Writer,
  holderId: string,
  fileId: string,
  config: InvitationConfig,
): Promise<Outcome<Reminded>> {
  const [file] = await tx
    .select({
      id: t.investorFile.id,
      status: t.investorFile.status,
      escalationState: t.investorFile.escalationState,
    })
    .from(t.investorFile)
    .where(eq(t.investorFile.id, fileId))
    .for('update')
  if (!file) return notFound()
  // A file due (`update_due`, `restricted`), or approved with its review or a block falling due
  // within 90 days, as PAR-26 lists it (« Demande visible par le client »).
  if (
    !(WAITING as readonly string[]).includes(file.status) &&
    !(await dueSoon(tx, file.id, w.now))
  ) {
    return wrongStatus(file.status)
  }
  // A company's representative reported a value to the adviser: his reminders wait for the
  // adviser's answer (D2 v212 6, #1247).
  if (await reportOpen(tx, file.id)) return gateClosed('report_open')
  const to = await signatoryOf(tx, holderId, w.now)
  if (!to) return wrongStatus('no_signatory')
  const users = await clientUsers(
    tx,
    await holderPlace(tx, holderId),
    ['preparer', 'signatory'],
    w.now,
  )
  // Locked: BO-23's « Renvoyer » of the same invitation waits for this one, or this one finds
  // it revoked by BO-23 meanwhile, and reads again the link BO-23 sent instead (its 48 hours).
  const open =
    users.length === 0
      ? ((await openInvitation(tx, holderId, w.now, true)) ??
        (await openInvitation(tx, holderId, w.now, true)))
      : null
  // Sent again only under the Contact block's own locks, as `POST holders/{id}/invitation/resend`
  // takes them (#856, `docs/adr/2026-12-06-client-contact.md`: « by the same 48 hours and the
  // same locks »): a signatory grant, a person with an account of their own, or another firm's
  // client is never invited again by a reminder. The reminder itself is kept, as one to a holder
  // with no account is (and the fiscal residence's drawer, which reminds in the same
  // transaction, is not refused for it); the line offers « Appeler » instead (`updates-due`).
  const [holder] = open
    ? await tx
        .select({ firm: t.holder.adviserFirmId })
        .from(t.holder)
        .where(eq(t.holder.id, holderId))
    : []
  const invitation =
    open && !(await contactLock(tx, holderId, to, holder?.firm ?? null, w.now)) ? open : null
  // At most once in 48 hours per person reminded, whoever sent the last one; an invitation sent
  // or sent again (PAR-22, BO-23) counts as one.
  const next = heldUntil(await nextReminderAt(tx, file.id, to.personId, w.now), invitation, w.now)
  if (next) return ok({ sent: false, nextAt: next.toISOString() })
  if (invitation) await resendInvitation(tx, w, config, invitation)
  const escalation = await markReminded(tx, file)
  await record(tx, w, {
    subjectType: 'investor_file',
    subjectId: file.id,
    holderId,
    action: 'file.reminded',
    before: { status: file.status, escalation: file.escalationState },
    after: {
      status: file.status,
      escalation,
      to: to.personId,
      toName: to.name,
      users,
      ...(invitation ? { invitation: true } : {}),
    },
  })
  const email = await remindEach(tx, w, users, file.id, to.personId)
  return ok({
    sent: true,
    nextAt: new Date(w.now.getTime() + REMIND_EVERY_MS).toISOString(),
    ...(invitation ? { resent: true } : {}),
    ...(email ? { email } : {}),
  })
}

/** What « Relancer » answers: sent or held, and the e-mail the client reads (`PAR-26-etats` 1). */
export type Reminded = {
  sent: boolean
  nextAt: string
  resent?: boolean
  /** The adviser's reminder as the person reminded reads it; none when no e-mail went to them. */
  email?: FileReminderText
}

/**
 * N12 to each account of the client, its e-mail worded for the person who holds it (D2 v173
 * `PAR-26-etats` state 1: « Bonjour Madame Ravier, … à la demande de votre conseiller, Julien
 * Abadie. »): one notice per account, as each greets its own person. Answers the e-mail the
 * person reminded reads on their own account, as it was queued, for the adviser's preview: none
 * when they have no account or turned the reminders' e-mails off. Another account's is never
 * shown, as the adviser sees no preparer of the client (`contact-read.ts`).
 */
async function remindEach(
  tx: Tx,
  w: Writer,
  users: readonly string[],
  fileId: string,
  reminded: string,
): Promise<FileReminderText | null> {
  if (users.length === 0) return null
  const [adviser] = await tx
    .select({ name: t.appUser.displayName })
    .from(t.appUser)
    .where(eq(t.appUser.id, w.rights.userId))
  const people = await tx
    .select({
      id: t.appUser.id,
      personId: t.appUser.personId,
      civility: t.person.civility,
      lastName: t.person.lastName,
    })
    .from(t.appUser)
    .leftJoin(t.person, eq(t.person.id, t.appUser.personId))
    .where(inArray(t.appUser.id, [...users]))
  let shown: FileReminderText | null = null
  for (const user of users) {
    const person = people.find((p) => p.id === user)
    const params = {
      civility: person?.civility ?? '',
      lastName: person?.lastName ?? '',
      adviser: adviser?.name ?? '',
    }
    const created = await notify(tx, w, [user], {
      code: 'N12',
      subjectType: 'investor_file',
      subjectId: fileId,
      target: '/file/update',
      template: { name: FILE_REMINDER, params },
    })
    if (shown || created.length === 0 || person?.personId !== reminded) continue
    const [row] = await tx
      .select({ params: t.outboxMessage.params })
      .from(t.outboxMessage)
      .where(
        and(
          inArray(t.outboxMessage.notificationId, created),
          eq(t.outboxMessage.channel, 'email'),
          eq(t.outboxMessage.template, FILE_REMINDER),
        ),
      )
      .limit(1)
    if (row) shown = fileReminderText(row.params.locale === 'en' ? 'en' : 'fr', row.params)
  }
  return shown
}

/**
 * When the open invitation of a holder may be sent again (PAR-21's « Contact » block, D2 v178
 * state 15 a, by PAR-26's rule): 48 hours after it was sent or sent again, or after the latest
 * reminder to the same person. Null when it may go now.
 */
export async function resendAt(
  db: Pick<Database, 'select'> | Tx,
  holderId: string,
  invitation: { createdAt: Date },
  now: Date,
): Promise<Date | null> {
  const [file] = await db
    .select({ id: t.investorFile.id })
    .from(t.investorFile)
    .where(and(eq(t.investorFile.holderId, holderId), eq(t.investorFile.isCurrent, 'yes')))
  const to = await signatoryOf(db, holderId, now)
  const last = file ? await nextReminderAt(db, file.id, to?.personId ?? null, now) : null
  return heldUntil(last, invitation, now)
}

/**
 * `POST /v1/partner/holders/{id}/invitation/resend` (D2 v178 `PAR-26-suite` state 15 a,
 * « Renvoyer l'invitation » in PAR-21's « Contact » block): the client's open invitation is sent
 * again, whether or not an update is due, by the right to fill their file and PAR-26's 48 hours
 * (`sent: false` and when it may go). None open: `not_invited`; while the block is not the
 * adviser's to edit (`contactLock`: `has_account`, `own_account`, `held_elsewhere`), refused.
 */
export async function resendClientInvitation(
  db: Database,
  w: Writer,
  holderId: string,
  config: InvitationConfig,
): Promise<Outcome<{ sent: boolean; nextAt: string | null }>> {
  if (w.rights.audience !== 'partner') return notFound()
  const [current] = await db
    .select({ id: t.investorFile.id })
    .from(t.investorFile)
    .where(and(eq(t.investorFile.holderId, holderId), eq(t.investorFile.isCurrent, 'yes')))
  if (!current) return notFound()
  const decision = await authorize(db, w.rights, 'file.fill', {
    kind: 'investor_file',
    id: current.id,
  })
  if (!decision.allowed) return decision.status === 404 ? notFound() : forbidden()
  return atomically<{ sent: boolean; nextAt: string | null }>(db, async (tx) => {
    // The file's row, as « Relancer » and « Inviter » lock it: one of them at a time.
    await tx
      .select({ id: t.investorFile.id })
      .from(t.investorFile)
      .where(eq(t.investorFile.id, current.id))
      .for('update')
    const invitation = await openInvitation(tx, holderId, w.now, true)
    if (!invitation) return wrongStatus('not_invited')
    // Sent again only while the block offers it: the contact's own rule (`contactLock`), so a
    // client who signs in, or a person with an account of their own, is never invited again.
    const signer = await signatoryOf(tx, holderId, w.now)
    if (!signer) return wrongStatus('no_signatory')
    const [holder] = await tx
      .select({ firm: t.holder.adviserFirmId })
      .from(t.holder)
      .where(eq(t.holder.id, holderId))
    const locked = await contactLock(tx, holderId, signer, holder?.firm ?? null, w.now)
    if (locked) return wrongStatus(locked)
    const next = await resendAt(tx, holderId, invitation, w.now)
    if (next) return ok({ sent: false, nextAt: next.toISOString() })
    await resendInvitation(tx, w, config, invitation)
    return ok({ sent: true, nextAt: null })
  })
}

/**
 * `POST /v1/partner/holders/{id}/invitation` (D2 v175 `PAR-26-suite` state 10, « Inviter … »; D2
 * v181 state 17): a client the adviser entered (PAR-22 « Remplir pour le client ») and never
 * invited, or whose invitation a new e-mail cancelled, with an e-mail in their file, is invited
 * to their space by E2, with the adviser's message (PAR-22 · États state 2's dialog). Whether
 * anything is due or not (state 17: PAR-21's « Contact » block offers it for any file; PAR-26
 * lists only the files to update), by the right to fill the file (`file.fill`). Nothing is sent
 * when the client has a signatory (`has_account`), an invitation open (`invited`), no e-mail
 * (`no_email`), or an address no invitation may go to (`invalid`). The line
 * then reads « Invitation jamais ouverte », and « Renvoyer l'invitation » waits 48 hours.
 */
export async function inviteForUpdate(
  db: Database,
  w: Writer,
  holderId: string,
  input: { message?: unknown; locale?: unknown; email?: unknown },
  config: InvitationConfig,
): Promise<Outcome<{ invitationId: string }>> {
  if (w.rights.audience !== 'partner') return notFound()
  if (
    input.message != null &&
    (typeof input.message !== 'string' || input.message.length > NOTE_MAX)
  ) {
    return invalid({ message: 'invalid' })
  }
  const locale = input.locale == null ? 'fr' : input.locale
  if (locale !== 'fr' && locale !== 'en') return invalid({ locale: 'fr|en' })
  const message = typeof input.message === 'string' ? input.message.trim() || null : null
  const [current] = await db
    .select({ id: t.investorFile.id })
    .from(t.investorFile)
    .where(and(eq(t.investorFile.holderId, holderId), eq(t.investorFile.isCurrent, 'yes')))
  if (!current) return notFound()
  const decision = await authorize(db, w.rights, 'file.fill', {
    kind: 'investor_file',
    id: current.id,
  })
  if (!decision.allowed) return decision.status === 404 ? notFound() : forbidden()
  return atomically<{ invitationId: string }>(db, async (tx) => {
    const [file] = await tx
      .select({ id: t.investorFile.id, status: t.investorFile.status })
      .from(t.investorFile)
      .where(eq(t.investorFile.id, current.id))
      .for('update')
    if (!file) return notFound()
    if (!(await invitationCase(tx, { ...file, sentToHolderAt: null }, w.now))) {
      return wrongStatus(file.status)
    }
    const users = await clientUsers(
      tx,
      await holderPlace(tx, holderId),
      ['preparer', 'signatory'],
      w.now,
    )
    if (users.length > 0 || (await signatoryGranted(tx, holderId))) {
      return wrongStatus('has_account')
    }
    // An invitation open, even expired, is sent again by « Renvoyer l'invitation », never doubled.
    // Its row is locked as BO-23's « Renvoyer » locks it, so the two never leave two links open.
    if (await openInvitation(tx, holderId, w.now, true)) return wrongStatus('invited')
    // The dialog's « E-mail du client », corrected there, is saved to the file first (D2 v177
    // state 10), by the same rules as « Ajouter son e-mail ».
    if (input.email != null) {
      const saved = await setClientContact(tx, w, holderId, { email: input.email }, config)
      if (!saved.ok) return saved
    }
    // The client in person, or the person who signs for the company (D2 v177 state 14).
    const signer = await signatoryOf(tx, holderId, w.now)
    const [person] = signer
      ? await tx
          .select({ email: t.person.email })
          .from(t.person)
          .where(eq(t.person.id, signer.personId))
      : []
    if (!person?.email) return wrongStatus('no_email')
    // An address no invitation may go to is said now, not after « Invitation envoyée ».
    const refused = addressRefusal(config, person.email)
    if (refused) return refused
    const invitationId = await inviteHolderIfNone(tx, w, config, holderId, { message, locale })
    return invitationId ? ok({ invitationId }) : wrongStatus('not_invited')
  })
}

/**
 * When the next reminder may go: the later of the last reminder's 48 hours and the open
 * invitation's (sent or sent again within 48 hours), or null when it may go now.
 */
export function heldUntil(
  next: Date | null,
  invitation: { createdAt: Date } | null,
  now: Date,
): Date | null {
  const invited = invitation ? new Date(invitation.createdAt.getTime() + REMIND_EVERY_MS) : null
  const held = [next, invited].filter((d): d is Date => !!d && d > now)
  return held.length ? new Date(Math.max(...held.map((d) => d.getTime()))) : null
}

/**
 * A reminder of a file in its update moves its escalation to « Relance envoyée »
 * (`investor_reminded`) when it was at none (D3 v172 `BO-45-campagne`: « s'il n'est pas déjà plus
 * loin »), so the schedule sends no second one: its next step is the adviser's. An approved
 * file, reminded ahead of its review, has no escalation yet. Returns the escalation after.
 */
export async function markReminded(
  tx: Tx,
  file: { id: string; status: string; escalationState: string },
): Promise<string> {
  if (file.escalationState !== 'none' || !(WAITING as readonly string[]).includes(file.status))
    return file.escalationState
  await tx
    .update(t.investorFile)
    .set({ escalationState: 'investor_reminded' })
    .where(eq(t.investorFile.id, file.id))
  return 'investor_reminded'
}

/**
 * Which text « Inviter … » proposes for this file (D2 v181 `PAR-26-suite` 17, « le texte proposé
 * suit le dossier »), the first that applies: a draft only the client fills (`fill`, PAR-22
 * « Inviter le client à remplir »); a draft the adviser or the back office filled or sent, for
 * the client to confirm (`confirm`); something to update, an update due, information asked or a
 * review or block falling due within 90 days, as PAR-26 lists it (`update`); nothing due (`open`).
 * None for a file compliance rejected: the client is not invited to it.
 */
export async function invitationCase(
  db: Tx,
  file: { id: string; status: string; sentToHolderAt: Date | null },
  now: Date,
): Promise<'fill' | 'confirm' | 'update' | 'open' | null> {
  // A file compliance refused: no space to open for it (as before D2 v181, which draws none).
  if (file.status === 'rejected') return null
  if (file.status === 'draft') {
    if (file.sentToHolderAt) return 'confirm'
    const [entered] = await db
      .select({ id: t.fileBlock.id })
      .from(t.fileBlock)
      .where(
        and(
          eq(t.fileBlock.investorFileId, file.id),
          isNull(t.fileBlock.supersededAt),
          // Entered for the client rather than by them, as the order's check counts it.
          notInArray(t.fileBlock.source, NOT_ON_BEHALF as Source[]),
        ),
      )
      .limit(1)
    return entered ? 'confirm' : 'fill'
  }
  if (([...WAITING, 'info_requested'] as string[]).includes(file.status)) return 'update'
  return (await dueSoon(db, file.id, now)) ? 'update' : 'open'
}

type Source = (typeof t.entrySource.enumValues)[number]

/** PAR-26's window: the review, or a current block's end of validity, within 90 days. */
async function dueSoon(tx: Tx, fileId: string, now: Date) {
  // The 90th day as PAR-26 and BO-45 count it, in Paris.
  const until = parisDay(new Date(now.getTime() + 90 * 86_400_000))
  const [file] = await tx
    .select({ status: t.investorFile.status, next: t.investorFile.nextReviewAt })
    .from(t.investorFile)
    .where(eq(t.investorFile.id, fileId))
  if (file?.status !== 'approved') return false
  if (file.next && file.next <= until) return true
  const [block] = await tx
    .select({ id: t.fileBlock.id })
    .from(t.fileBlock)
    .where(
      and(
        eq(t.fileBlock.investorFileId, fileId),
        isNull(t.fileBlock.supersededAt),
        lte(t.fileBlock.validUntil, until),
      ),
    )
    .limit(1)
  return !!block
}
