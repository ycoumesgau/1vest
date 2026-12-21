import { eq, inArray } from 'drizzle-orm'
import { authorize } from '../access/authorize'
import type { Database } from '../db/client'
import * as t from '../db/schema'
import { atomically, forbidden, invalid, notFound, type Outcome, ok } from '../outcome'
import { clientUsers, holderPlace } from '../subscriptions/people'
import { closeTasks, notify, record, type Tx, type Writer } from '../write'
import { ACCOUNT_TASK } from './blocks'
import { markReminded, nextReminderAt, signatoryOf, WAITING } from './remind'

/** At most this many files in one campaign (the page lists the demo's files, a few dozen). */
export const CAMPAIGN_MAX = 200

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/

export type CampaignSkip = 'not_current' | 'wrong_status' | 'reminded_recently' | 'no_signatory'

export type CampaignReport = {
  /** Approved files whose update opened now, ahead of their review date. */
  opened: string[]
  /** Files already due whose holder was reminded now. */
  reminded: string[]
  skipped: { fileId: string; reason: CampaignSkip; nextAt?: string }[]
}

const holderTeam = async (tx: Tx, holderId: string, now: Date) =>
  clientUsers(tx, await holderPlace(tx, holderId), ['preparer', 'signatory'], now)

/**
 * BO-45 « Lancer une campagne pour la sélection » (D3 v145 `BO-45-revues`: « Une campagne envoie
 * la demande de mise à jour aux investisseurs choisis »; back-office PRD BO-45; foundations 8.4):
 * compliance sends the update request to the files it chose.
 *
 * - An approved file's update opens now, as at its review date (`update_due`, its escalation at
 *   « Relance envoyée »): its review date is kept, so the escalation still counts from it, and the holder's
 *   card and notice (N11) appear, ahead of the date. An account awaiting the middle office is
 *   reviewed with the update, as at a review date. The request is the person's reminder
 *   (`file.reminded`, no second notice): the 48 hours hold it as they hold any other.
 * - A file already due (`update_due`, `restricted`) gets a reminder (N12, e-mail E9), kept as
 *   `file.reminded` with whom it went to, unless its person was reminded within 48 hours
 *   (PAR-26's rule, the schedule's and the advisers' reminders counted). Its escalation moves to
 *   « Relance envoyée » (`investor_reminded`) unless it is already further on.
 * - Any other file (in review, a draft, refused) is left as it is and named in `skipped`.
 *
 * Compliance's right (`file.decide`, as « Décider une restriction »), checked on every file: one
 * file the session may not decide refuses the whole campaign. Each line carries `campaign: true`.
 */
export async function launchCampaign(
  db: Database,
  w: Writer,
  fileIds: unknown,
): Promise<Outcome<CampaignReport>> {
  if (
    !Array.isArray(fileIds) ||
    fileIds.length === 0 ||
    fileIds.length > CAMPAIGN_MAX ||
    !fileIds.every((id) => typeof id === 'string' && UUID.test(id))
  ) {
    return invalid({ fileIds: 'list' })
  }
  const ids = [...new Set(fileIds as string[])]
  for (const id of ids) {
    const decision = await authorize(db, w.rights, 'file.decide', { kind: 'investor_file', id })
    if (!decision.allowed) return decision.status === 404 ? notFound() : forbidden()
  }
  return atomically<CampaignReport>(db, async (tx) => {
    const report: CampaignReport = { opened: [], reminded: [], skipped: [] }
    const files = await tx
      .select()
      .from(t.investorFile)
      .where(inArray(t.investorFile.id, ids))
      .orderBy(t.investorFile.id)
      .for('update')
    for (const file of files) {
      if (file.isCurrent !== 'yes') {
        report.skipped.push({ fileId: file.id, reason: 'not_current' })
        continue
      }
      const notice = (code: 'N11' | 'N12') => ({
        code,
        subjectType: 'investor_file',
        subjectId: file.id,
        target: '/file/update',
      })
      if (file.status === 'approved') {
        // The request a campaign opens is the person's reminder: 48 hours apart, as any other.
        const to = await signatoryOf(tx, file.holderId, w.now)
        const early = to ? await nextReminderAt(tx, file.id, to.personId, w.now) : null
        if (early) {
          report.skipped.push({
            fileId: file.id,
            reason: 'reminded_recently',
            nextAt: early.toISOString(),
          })
          continue
        }
        // Its request is its first reminder (D3 v172 `BO-45-campagne`: « Passe à « Relance
        // envoyée » »): the schedule sends no second one, its next step is the adviser's.
        const escalation = to ? 'investor_reminded' : 'none'
        await tx
          .update(t.investorFile)
          .set({ status: 'update_due', escalationState: escalation })
          .where(eq(t.investorFile.id, file.id))
        await record(tx, w, {
          subjectType: 'investor_file',
          subjectId: file.id,
          holderId: file.holderId,
          action: 'file.update_due',
          before: { status: file.status, escalation: file.escalationState },
          after: { status: 'update_due', escalation, campaign: true },
        })
        await closeTasks(tx, w, { investorFileId: file.id, kind: ACCOUNT_TASK })
        const users = await holderTeam(tx, file.holderId, w.now)
        await notify(tx, w, users, notice('N11'))
        // Whom the request went to, kept with it as a reminder; its notice is N11's.
        if (to) {
          await record(tx, w, {
            subjectType: 'investor_file',
            subjectId: file.id,
            holderId: file.holderId,
            action: 'file.reminded',
            before: { status: file.status },
            after: {
              status: 'update_due',
              to: to.personId,
              toName: to.name,
              users,
              campaign: true,
              opened: true,
            },
          })
        }
        report.opened.push(file.id)
        continue
      }
      if (!(WAITING as readonly string[]).includes(file.status)) {
        report.skipped.push({ fileId: file.id, reason: 'wrong_status' })
        continue
      }
      const to = await signatoryOf(tx, file.holderId, w.now)
      if (!to) {
        report.skipped.push({ fileId: file.id, reason: 'no_signatory' })
        continue
      }
      const next = await nextReminderAt(tx, file.id, to.personId, w.now)
      if (next) {
        report.skipped.push({
          fileId: file.id,
          reason: 'reminded_recently',
          nextAt: next.toISOString(),
        })
        continue
      }
      const users = await holderTeam(tx, file.holderId, w.now)
      // « Passe à « Relance envoyée » … s'il n'est pas déjà plus loin » (`BO-45-campagne`).
      const escalation = await markReminded(tx, file)
      await record(tx, w, {
        subjectType: 'investor_file',
        subjectId: file.id,
        holderId: file.holderId,
        action: 'file.reminded',
        before: { status: file.status, escalation: file.escalationState },
        after: {
          status: file.status,
          escalation,
          to: to.personId,
          toName: to.name,
          users,
          campaign: true,
        },
      })
      await notify(tx, w, users, notice('N12'))
      report.reminded.push(file.id)
    }
    // A file asked for and not found is not in the list read: say so rather than drop it.
    const found = new Set(files.map((f) => f.id))
    for (const id of ids) {
      if (!found.has(id)) report.skipped.push({ fileId: id, reason: 'not_current' })
    }
    return ok(report)
  })
}
