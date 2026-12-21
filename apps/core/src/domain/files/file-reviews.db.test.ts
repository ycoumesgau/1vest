import { randomUUID } from 'node:crypto'
import { and, eq, isNull, or, sql } from 'drizzle-orm'
import { afterAll, beforeAll, describe, expect, it } from 'vitest'
import * as t from '../db/schema'
import type { InvitationConfig } from '../invitations/service'
import { getFile } from '../reads'
import { getFileReviews, reviewBucket } from '../reads/file-reviews'
import { getUpdatesDue } from '../reads/updates-due'
import { seedId } from '../seed/ids'
import { CLIENT_HOLDER, type Kit, openKit, PEOPLE, refusal, TEST_SECRET, value } from '../test-kit'
import { launchCampaign } from './campaign'
import { updateClientContact } from './contact'
import { getClientContact } from './contact-read'
import { inviteForUpdate, remindFileReview, resendClientInvitation } from './remind'
import { decideRestriction } from './reviews'

const CONFIG: InvitationConfig = {
  secret: TEST_SECRET,
  investorUrl: 'https://investor.example.test',
  mailbox: 'demo.mailbox@example.test',
}

/**
 * Lot 9 (S-E): BO-45 « Revues et mises à jour » and its campaign, PAR-26 « Mises à jour à
 * obtenir », and the reminders spaced by 48 hours per person (D3 v145 `BO-45-revues`, D2 v153
 * `PAR-26`).
 */
let kit: Kit
const SP = seedId('holder', 'company-santerre-participations')
const OLIVIER = seedId('person', 'client-olivier-santerre')
const OLIVIER_HOLDER = seedId('holder', 'client-olivier-santerre')
const NOW = new Date('2026-12-01T09:00:00.000Z')

const fileOf = async (holderId: string) => {
  const [file] = await kit.db
    .select()
    .from(t.investorFile)
    .where(and(eq(t.investorFile.holderId, holderId), eq(t.investorFile.isCurrent, 'yes')))
  return file as NonNullable<typeof file>
}

/** The accounts that sign for a holder: the grants a reminder reaches. */
const signatories = async (holderId: string) =>
  (
    await kit.db
      .select({ userId: t.accessGrant.userId })
      .from(t.accessGrant)
      .innerJoin(t.appUser, eq(t.appUser.id, t.accessGrant.userId))
      .where(and(eq(t.accessGrant.holderId, holderId), eq(t.accessGrant.role, 'signatory')))
  ).map((g) => g.userId)

beforeAll(async () => {
  kit = await openKit()
  // Olivier Santerre signs for the company in the app: the reminders reach him (N12).
  await kit.db.insert(t.accessGrant).values({
    userId: PEOPLE.client,
    scope: 'holder',
    holderId: SP,
    role: 'signatory',
    startsAt: new Date('2026-01-01T00:00:00Z'),
  })
}, 180_000)
afterAll(async () => kit?.close())

describe('BO-45, the files kept up to date', () => {
  it('counts the approved files by next review and lists their escalation', async () => {
    const compliance = await kit.as(PEOPLE.compliance, 'backoffice', NOW)
    const page = value(await getFileReviews(kit.db, compliance.rights, NOW))
    const sp = page.files.find((f) => f.holderId === SP)
    // Santerre Participations: restricted by compliance on 25/11 after three reminders.
    expect(sp).toMatchObject({
      status: 'restricted',
      bucket: 'overdue',
      reminders: { count: 3, lastAt: '2026-11-18T08:30:00.000Z' },
      restriction: { byUserId: seedId('user', 'staff-compliance') },
      firm: { name: 'Hélianthe Patrimoine' },
    })
    expect(sp?.restriction?.reason).toBe('Revue du dossier sans réponse après trois relances.')
    expect(sp?.positions.some((p) => p.fundShortName !== null)).toBe(true)
    const { overdue, within30Days, within90Days, later } = page.byReviewDate
    expect(overdue + within30Days + within90Days + later).toBe(page.files.length)
    expect(page.upToDate.total).toBe(page.files.length)
    expect(page.upToDate.count).toBeLessThanOrEqual(later)
    // The seed as BO-45 reads it on 01/12/2026: Santerre Participations late; Margaux Delorme's
    // update in review and Florent Vételay's review within 30 days; Thibault Lescure's update
    // open under his review day, so 16 files up to date of 20.
    expect(page.byReviewDate).toEqual({ overdue: 1, within30Days: 2, within90Days: 0, later: 17 })
    expect(page.upToDate).toEqual({ count: 16, total: 20 })
    expect(overdue).toBeGreaterThanOrEqual(1)
    // A file never approved (no review date) is not one to keep up to date.
    expect(page.files.every((f) => f.nextReviewAt !== null)).toBe(true)
    const contact = page.byBlock.find((b) => b.kind === 'contact')
    expect((contact?.upToDate ?? 0) > 0).toBe(true)
  })

  it('is read by the roles that read files only', async () => {
    const middle = await kit.as(PEOPLE.middle, 'backoffice', NOW)
    expect(refusal(await getFileReviews(kit.db, middle.rights, NOW))).toBe('ok')
    for (const [who, audience] of [
      [PEOPLE.sales, 'backoffice'],
      [PEOPLE.admin, 'backoffice'],
      [PEOPLE.adviser, 'partner'],
      [PEOPLE.client, 'investor'],
    ] as const) {
      const w = await kit.as(who, audience, NOW)
      expect(refusal(await getFileReviews(kit.db, w.rights, NOW))).toMatchObject({ status: 404 })
    }
  })
})

describe('PAR-26, the updates to obtain', () => {
  it('lists the firm’s due files with their reminders and whom « Relancer » reaches', async () => {
    const julien = await kit.as(PEOPLE.adviser, 'partner', NOW)
    const page = value(await getUpdatesDue(kit.db, julien.rights, { scope: 'firm', now: NOW }))
    const sp = page.clients.find((c) => c.holderId === SP)
    expect(sp).toMatchObject({
      status: 'restricted',
      what: 'review',
      dueOn: '2026-10-02',
      bucket: 'overdue',
      client: { personId: OLIVIER, name: 'Olivier Santerre' },
      reminders: { count: 3 },
      remind: { to: { personId: OLIVIER }, reachable: true, nextAt: null, call: null },
    })
    // The day compliance restricted it, never its reason, who decided, nor a step of its own.
    const restriction = (sp as { restriction?: Record<string, unknown> } | undefined)?.restriction
    expect(Object.keys(restriction ?? {})).toEqual(['at'])
    for (const field of ['restrictionProposedAt', 'complianceReviewAt']) {
      expect(sp !== undefined && field in sp).toBe(false)
    }
    expect(page.overdue).toBe(page.clients.filter((c) => c.bucket === 'overdue').length)
    // One subscriber's line, for PAR-21.
    const one = value(await getUpdatesDue(kit.db, julien.rights, { holderId: SP, now: NOW }))
    expect(one.clients.map((c) => c.holderId)).toEqual([SP])
  })

  it('names whom to call when nobody can be reminded in the app', async () => {
    const julien = await kit.as(PEOPLE.adviser, 'partner', NOW)
    await kit.db
      .update(t.accessGrant)
      .set({ revokedAt: new Date('2026-11-30T00:00:00Z') })
      .where(and(eq(t.accessGrant.holderId, SP), eq(t.accessGrant.userId, PEOPLE.client)))
    try {
      const page = value(await getUpdatesDue(kit.db, julien.rights, { holderId: SP, now: NOW }))
      expect(page.clients[0]?.remind).toMatchObject({ reachable: false })
      expect(page.clients[0]?.remind?.call).not.toBeNull()
    } finally {
      await kit.db
        .update(t.accessGrant)
        .set({ revokedAt: null })
        .where(and(eq(t.accessGrant.holderId, SP), eq(t.accessGrant.userId, PEOPLE.client)))
    }
  })

  it('keeps an update opened ahead or sent by the client, by the date its line shows', async () => {
    const julien = await kit.as(PEOPLE.adviser, 'partner', NOW)
    const holderId = seedId('holder', 'client-ravier')
    const file = await fileOf(holderId)
    // Opened by a campaign ten months ahead of its review (BO-45): listed, never « Dépassée ».
    await kit.db
      .update(t.investorFile)
      .set({ status: 'update_due', escalationState: 'none', nextReviewAt: '2027-10-01' })
      .where(eq(t.investorFile.id, file.id))
    await kit.db.insert(t.timelineEvent).values({
      subjectType: 'investor_file',
      subjectId: file.id,
      holderId,
      action: 'file.update_due',
      source: 'in_app',
      actorUserId: PEOPLE.compliance,
      occurredAt: new Date('2026-11-20T10:00:00Z'),
      before: { status: 'approved', escalation: 'none' },
      after: { status: 'update_due', escalation: 'none', campaign: true },
    })
    try {
      const line = async () =>
        value(await getUpdatesDue(kit.db, julien.rights, { holderId, now: NOW })).clients[0]
      expect(await line()).toMatchObject({ dueOn: '2027-10-01', bucket: 'within90Days' })
      // The client's civility and the adviser's own (« Madame Ravier », « Vous avez été prévenu »).
      const page = value(await getUpdatesDue(kit.db, julien.rights, { holderId, now: NOW }))
      expect(page.me).toEqual({ civility: 'M.' })
      expect(page.clients[0]?.civility).toBe('Mme')
      // Sent to the client before this update opened, or a piece refused then: an earlier cycle's,
      // not this line's.
      const [piece] = await kit.db
        .insert(t.requirement)
        .values({
          investorFileId: file.id,
          kind: 'proof_of_address',
          status: 'rejected',
          rejectionReason: 'Justificatif de plus de trois mois',
          decidedAt: new Date('2026-11-10T10:00:00Z'),
        })
        .returning()
      await kit.db
        .update(t.investorFile)
        .set({ sentToHolderAt: new Date('2026-11-10T10:00:00Z'), sentBy: PEOPLE.adviser })
        .where(eq(t.investorFile.id, file.id))
      expect(await line()).toMatchObject({ sentToHolder: null, refused: null })
      // In this update: « À confirmer par le client », and the refusal with its reason.
      await kit.db
        .update(t.requirement)
        .set({ decidedAt: new Date('2026-11-21T10:00:00Z') })
        .where(eq(t.requirement.id, piece?.id ?? ''))
      await kit.db
        .update(t.investorFile)
        .set({ sentToHolderAt: new Date('2026-11-22T10:00:00Z') })
        .where(eq(t.investorFile.id, file.id))
      expect(await line()).toMatchObject({
        sentToHolder: { at: '2026-11-22T10:00:00.000Z', byMe: true },
        refused: { at: '2026-11-21T10:00:00.000Z', reason: 'Justificatif de plus de trois mois' },
      })
      // Sent by a colleague: not « Envoyée par vous ».
      await kit.db
        .update(t.investorFile)
        .set({ sentBy: PEOPLE.compliance })
        .where(eq(t.investorFile.id, file.id))
      expect((await line())?.sentToHolder?.byMe).toBe(false)
      // Sent by the client, in review: the line stays until 1vest decides (D2 v173).
      await kit.db
        .update(t.investorFile)
        .set({ status: 'in_review' })
        .where(eq(t.investorFile.id, file.id))
      await kit.db.insert(t.timelineEvent).values({
        subjectType: 'investor_file',
        subjectId: file.id,
        holderId,
        action: 'file.confirmed_by_holder',
        source: 'in_app',
        actorUserId: PEOPLE.client,
        occurredAt: new Date('2026-11-25T10:00:00Z'),
        before: { status: 'update_due' },
        after: { status: 'in_review' },
      })
      expect(await line()).toMatchObject({
        status: 'in_review',
        bucket: 'within90Days',
        update: { sentAt: '2026-11-25T10:00:00.000Z' },
        // Sent: no longer « À confirmer par le client », nor its refused piece to provide.
        sentToHolder: null,
        refused: null,
      })
      // Sent and its date passed: in 1vest's hands, never « Dépassée » (as BO-45).
      await kit.db
        .update(t.investorFile)
        .set({ nextReviewAt: '2026-11-01' })
        .where(eq(t.investorFile.id, file.id))
      expect(await line()).toMatchObject({
        status: 'in_review',
        dueOn: '2026-11-01',
        bucket: 'within30Days',
      })
    } finally {
      await kit.db
        .delete(t.requirement)
        .where(
          and(
            eq(t.requirement.investorFileId, file.id),
            eq(t.requirement.rejectionReason, 'Justificatif de plus de trois mois'),
          ),
        )
      // The timeline is append-only: the file back to approved closes what the lines opened.
      await kit.db
        .update(t.investorFile)
        .set({
          status: file.status,
          escalationState: file.escalationState,
          nextReviewAt: file.nextReviewAt,
          sentToHolderAt: file.sentToHolderAt,
          sentBy: file.sentBy,
        })
        .where(eq(t.investorFile.id, file.id))
    }
  })

  it('counts a declared change by its answer date, not the review date already passed', async () => {
    const julien = await kit.as(PEOPLE.adviser, 'partner', NOW)
    const holderId = seedId('holder', 'client-ravier')
    const file = await fileOf(holderId)
    await kit.db
      .update(t.investorFile)
      .set({ status: 'update_due', escalationState: 'none', nextReviewAt: '2026-06-01' })
      .where(eq(t.investorFile.id, file.id))
    // A new tax residence declared on 1 December: 60 days to answer (8.4, rule 3; INV-106).
    await kit.db.insert(t.timelineEvent).values({
      subjectType: 'investor_file',
      subjectId: file.id,
      holderId,
      action: 'file.change_declared',
      source: 'in_app',
      actorUserId: PEOPLE.client,
      occurredAt: new Date('2026-12-01T08:00:00Z'),
      before: { status: 'approved', residenceCountry: 'FR' },
      after: { status: 'update_due', residenceCountry: 'BE', declaredOn: '2026-12-01' },
    })
    try {
      const page = value(await getUpdatesDue(kit.db, julien.rights, { holderId, now: NOW }))
      expect(page.clients[0]).toMatchObject({
        what: 'tax_residence',
        dueOn: '2027-01-30',
        bucket: 'within90Days',
      })
    } finally {
      await kit.db
        .update(t.investorFile)
        .set({
          status: file.status,
          escalationState: file.escalationState,
          nextReviewAt: file.nextReviewAt,
        })
        .where(eq(t.investorFile.id, file.id))
    }
  })

  it('is the firm’s own, and the partner audience’s', async () => {
    const lormel = await kit.as(seedId('user', 'other-adviser'), 'partner', NOW)
    const theirs = value(await getUpdatesDue(kit.db, lormel.rights, { scope: 'firm', now: NOW }))
    expect(theirs.clients.some((c) => c.holderId === SP)).toBe(false)
    expect(
      refusal(await getUpdatesDue(kit.db, lormel.rights, { holderId: SP, now: NOW })),
    ).toMatchObject({ status: 404 })
    const client = await kit.as(PEOPLE.client, 'investor', NOW)
    expect(refusal(await getUpdatesDue(kit.db, client.rights, { now: NOW }))).toMatchObject({
      status: 404,
    })
  })
})

describe('the reminders, at most once in 48 hours per person', () => {
  it('waits 48 hours after the last, whoever sent it', async () => {
    const julien = await kit.as(PEOPLE.adviser, 'partner', NOW)
    expect(value(await remindFileReview(kit.db, julien, SP, CONFIG))).toMatchObject({ sent: true })
    const later = new Date(NOW.getTime() + 47 * 3_600_000)
    const soon = await kit.as(PEOPLE.adviser, 'partner', later)
    expect(value(await remindFileReview(kit.db, soon, SP, CONFIG))).toEqual({
      sent: false,
      nextAt: '2026-12-03T09:00:00.000Z',
    })
    // A campaign within the same 48 hours skips the file, and says from when.
    const compliance = await kit.as(PEOPLE.compliance, 'backoffice', later)
    const sp = await fileOf(SP)
    expect(value(await launchCampaign(kit.db, compliance, [sp.id]))).toEqual({
      opened: [],
      reminded: [],
      skipped: [{ fileId: sp.id, reason: 'reminded_recently', nextAt: '2026-12-03T09:00:00.000Z' }],
    })
    const after = await kit.as(PEOPLE.adviser, 'partner', new Date(NOW.getTime() + 48 * 3_600_000))
    expect(value(await remindFileReview(kit.db, after, SP, CONFIG))).toMatchObject({ sent: true })
  })

  it('counts a reminder of another file addressed to the same person', async () => {
    const at = new Date('2026-12-10T09:00:00.000Z')
    // Olivier Santerre's own file, reminded to him that morning (a line written as the
    // schedule, the campaigns and the advisers write it: with whom it went to).
    const own = await fileOf(seedId('holder', 'client-olivier-santerre'))
    await kit.db.insert(t.timelineEvent).values({
      subjectType: 'investor_file',
      subjectId: own.id,
      holderId: own.holderId,
      action: 'file.reminded',
      source: 'in_app',
      actorUserId: PEOPLE.adviser,
      occurredAt: at,
      after: { to: OLIVIER },
    })
    const julien = await kit.as(PEOPLE.adviser, 'partner', new Date(at.getTime() + 3_600_000))
    expect(value(await remindFileReview(kit.db, julien, SP, CONFIG))).toEqual({
      sent: false,
      nextAt: '2026-12-12T09:00:00.000Z',
    })
  })
})

describe('BO-45 for the middle office', () => {
  it('reads no vigilance level and no politically-exposed-person block', async () => {
    const middle = await kit.as(PEOPLE.middle, 'backoffice', NOW)
    const page = value(await getFileReviews(kit.db, middle.rights, NOW))
    expect(page.files.length).toBeGreaterThan(0)
    expect(page.files.filter((f) => f.vigilanceLevel !== null)).toEqual([])
    expect(page.byBlock.some((b) => b.kind === 'pep_status')).toBe(false)
    const compliance = await kit.as(PEOPLE.compliance, 'backoffice', NOW)
    const full = value(await getFileReviews(kit.db, compliance.rights, NOW))
    expect(full.files.some((f) => f.vigilanceLevel !== null)).toBe(true)
    expect(full.byBlock.some((b) => b.kind === 'pep_status')).toBe(true)
  })
})

describe('BO-45, how an update opened', () => {
  it('names the identity document whose end opened it: the seed’s Thibault Lescure', async () => {
    // His passport ended on 23/11/2026; the night opened his update, Julien Abadie reminded him
    // once (seed, `ageBlocks`). Not restricted, its review day kept: the bucket is its review's.
    const holderId = seedId('holder', 'client-lescure')
    const compliance = await kit.as(PEOPLE.compliance, 'backoffice', NOW)
    const page = value(await getFileReviews(kit.db, compliance.rights, NOW))
    const row = page.files.find((f) => f.holderId === holderId)
    expect(row).toMatchObject({
      status: 'update_due',
      escalationState: 'investor_reminded',
      nextReviewAt: '2029-03-12',
      bucket: 'later',
      openedEarly: false,
      endingBlock: { kind: 'identity', validUntil: '2026-11-23' },
      update: { since: '2026-11-24T02:15:00.000Z', sentAt: null },
      reminders: { count: 1, lastAt: '2026-11-26T08:40:00.000Z' },
      restriction: null,
    })
    // He is reminded at an account of his own, signatory of his file.
    const [reminded] = await kit.db
      .select({ after: t.timelineEvent.after })
      .from(t.timelineEvent)
      .where(
        and(eq(t.timelineEvent.holderId, holderId), eq(t.timelineEvent.action, 'file.reminded')),
      )
    const users = (reminded?.after as { users?: string[] } | undefined)?.users ?? []
    expect(users).toEqual([seedId('user', 'client-lescure')])
    expect(await signatories(holderId)).toEqual(users)
    // An update open is not up to date, whatever its review day.
    expect(page.upToDate.count).toBe(
      page.files.filter((f) => f.status === 'approved' && f.bucket === 'later').length,
    )
    expect(page.byBlock.find((b) => b.kind === 'identity')?.updateExpected).toBeGreaterThan(0)
  })

  it('reads the seed’s update sent and waiting for validation, and a review within 30 days', async () => {
    const compliance = await kit.as(PEOPLE.compliance, 'backoffice', NOW)
    const page = value(await getFileReviews(kit.db, compliance.rights, NOW))
    // Margaux Delorme sent hers with her code on 01/12/2026: in review, never late.
    expect(page.files.find((f) => f.holderId === seedId('holder', 'client-delorme'))).toMatchObject(
      {
        status: 'in_review',
        bucket: 'within30Days',
        update: { since: '2026-11-20T02:15:00.000Z', sentAt: '2026-12-01T18:20:00.000Z' },
      },
    )
    expect(
      page.byBlock.find((b) => b.kind === 'wealth_and_source_of_funds')?.pendingValidation,
    ).toBeGreaterThan(0)
    // BO-41 « Ce qui a changé »: her income band before and after, one block to validate.
    const delorme = await fileOf(seedId('holder', 'client-delorme'))
    // Sent by her, signatory at an account of her own; in compliance's queue.
    expect(await signatories(delorme.holderId)).toEqual([seedId('user', 'client-delorme')])
    const queued = await kit.db
      .select({ role: t.task.role, status: t.task.status })
      .from(t.task)
      .where(and(eq(t.task.investorFileId, delorme.id), eq(t.task.kind, 'review_file')))
    expect(queued).toEqual([{ role: 'compliance', status: 'open' }])
    const wealth = value(await getFile(kit.db, compliance.rights, delorme.id)).blocks.filter(
      (b) => b.kind === 'wealth_and_source_of_funds',
    ) as { status: string; data: { incomeBand?: string }; previous?: { incomeBand?: string } }[]
    expect(wealth.map((b) => [b.status, b.data.incomeBand, b.previous?.incomeBand])).toEqual([
      ['pending_validation', '150k_to_300k', '100k_to_150k'],
    ])
    // Florent Vételay's review falls due on 29/12/2026.
    expect(page.files.find((f) => f.holderId === seedId('holder', 'client-vetelay'))).toMatchObject(
      {
        status: 'approved',
        bucket: 'within30Days',
        nextReviewAt: '2026-12-29',
      },
    )
  })
})

describe('BO-45, a campaign', () => {
  it('opens an approved file’s update ahead of its date, and skips a file in no update', async () => {
    const compliance = await kit.as(PEOPLE.compliance, 'backoffice', NOW)
    const client1 = await fileOf(CLIENT_HOLDER)
    // An update the holder sent, in review: the campaign leaves it as it is.
    const received = await fileOf(seedId('holder', 'client-marqueze'))
    await kit.db
      .update(t.investorFile)
      .set({ status: 'in_review' })
      .where(eq(t.investorFile.id, received.id))
    expect(client1.status).toBe('approved')
    const report = value(await launchCampaign(kit.db, compliance, [client1.id, received.id]))
    expect(report.opened).toEqual([client1.id])
    expect(report.skipped).toEqual([{ fileId: received.id, reason: 'wrong_status' }])
    expect(
      await kit.db.select().from(t.notification).where(eq(t.notification.subjectId, received.id)),
    ).toEqual([])
    await kit.db
      .update(t.investorFile)
      .set({ status: received.status })
      .where(eq(t.investorFile.id, received.id))
    const opened = await fileOf(CLIENT_HOLDER)
    // « Passe à « Relance envoyée » » (`BO-45-campagne`): the schedule sends no second reminder.
    expect(opened).toMatchObject({
      status: 'update_due',
      escalationState: 'investor_reminded',
      nextReviewAt: client1.nextReviewAt,
    })
    const [line] = await kit.db
      .select({ after: t.timelineEvent.after, actor: t.timelineEvent.actorUserId })
      .from(t.timelineEvent)
      .where(
        and(
          eq(t.timelineEvent.subjectId, client1.id),
          eq(t.timelineEvent.action, 'file.update_due'),
        ),
      )
    expect(line).toMatchObject({ actor: PEOPLE.compliance, after: { campaign: true } })
    // Its request is the person's reminder (D3 v172 « Passe à « Relance envoyée » »): kept with
    // whom it went to, and BO-45 reads it, with the update opened ahead of its review day.
    const reminded = await kit.db
      .select({ after: t.timelineEvent.after })
      .from(t.timelineEvent)
      .where(
        and(eq(t.timelineEvent.subjectId, client1.id), eq(t.timelineEvent.action, 'file.reminded')),
      )
    expect(reminded.map((r) => (r.after as { campaign?: boolean }).campaign)).toEqual([true])
    const page = value(await getFileReviews(kit.db, compliance.rights, NOW))
    const row = page.files.find((f) => f.fileId === client1.id)
    expect(row).toMatchObject({
      status: 'update_due',
      openedEarly: true,
      reminders: { count: 1 },
      nextReminderAt: '2026-12-03T09:00:00.000Z',
    })
    // Launched again within 48 hours, it leaves the file aside and says from when.
    const again = value(await launchCampaign(kit.db, compliance, [client1.id]))
    expect(again.skipped).toEqual([
      { fileId: client1.id, reason: 'reminded_recently', nextAt: '2026-12-03T09:00:00.000Z' },
    ])
    const notices = await kit.db
      .select({ id: t.notification.id })
      .from(t.notification)
      .where(and(eq(t.notification.subjectId, client1.id), eq(t.notification.code, 'N11')))
    expect(notices.length).toBeGreaterThan(0)
  })

  it('leaves an approved file closed when its person was reminded within 48 hours', async () => {
    const at = new Date('2026-12-20T09:00:00.000Z')
    const barthes = await fileOf(seedId('holder', 'client-barthes'))
    expect(barthes.status).toBe('approved')
    const [holder] = await kit.db
      .select({ personId: t.holder.personId })
      .from(t.holder)
      .where(eq(t.holder.id, barthes.holderId))
    // Reminded an hour before by its adviser, ahead of its review day.
    await kit.db.insert(t.timelineEvent).values({
      subjectType: 'investor_file',
      subjectId: barthes.id,
      holderId: barthes.holderId,
      action: 'file.reminded',
      source: 'in_app',
      actorUserId: PEOPLE.adviser,
      occurredAt: new Date(at.getTime() - 3_600_000),
      after: { to: holder?.personId },
    })
    const compliance = await kit.as(PEOPLE.compliance, 'backoffice', at)
    expect(value(await launchCampaign(kit.db, compliance, [barthes.id]))).toEqual({
      opened: [],
      reminded: [],
      skipped: [
        { fileId: barthes.id, reason: 'reminded_recently', nextAt: '2026-12-22T08:00:00.000Z' },
      ],
    })
    expect((await fileOf(barthes.holderId)).status).toBe('approved')
  })

  it('reminds a file already due and moves it to « Relance envoyée »', async () => {
    const at = new Date('2026-12-24T09:00:00.000Z')
    const castagnet = await fileOf(seedId('holder', 'client-castagnet'))
    await kit.db
      .update(t.investorFile)
      .set({ status: 'update_due', escalationState: 'none' })
      .where(eq(t.investorFile.id, castagnet.id))
    const compliance = await kit.as(PEOPLE.compliance, 'backoffice', at)
    const report = value(await launchCampaign(kit.db, compliance, [castagnet.id]))
    expect(report).toMatchObject({ opened: [], reminded: [castagnet.id], skipped: [] })
    expect((await fileOf(castagnet.holderId)).escalationState).toBe('investor_reminded')
    // Kept as a reminder with whom it went to (its N12 reaches the holder's accounts, if any).
    const [line] = await kit.db
      .select({ after: t.timelineEvent.after })
      .from(t.timelineEvent)
      .where(
        and(
          eq(t.timelineEvent.subjectId, castagnet.id),
          eq(t.timelineEvent.action, 'file.reminded'),
        ),
      )
    expect(line?.after).toMatchObject({ campaign: true, escalation: 'investor_reminded' })
    expect(typeof (line?.after as { to?: unknown } | undefined)?.to).toBe('string')
    await kit.db
      .update(t.investorFile)
      .set({ status: castagnet.status, escalationState: castagnet.escalationState })
      .where(eq(t.investorFile.id, castagnet.id))
  })

  it('leaves an escalation further on as it is', async () => {
    const at = new Date('2026-12-28T09:00:00.000Z')
    const castagnet = await fileOf(seedId('holder', 'client-castagnet'))
    await kit.db
      .update(t.investorFile)
      .set({ status: 'update_due', escalationState: 'compliance_review' })
      .where(eq(t.investorFile.id, castagnet.id))
    const compliance = await kit.as(PEOPLE.compliance, 'backoffice', at)
    expect(value(await launchCampaign(kit.db, compliance, [castagnet.id])).reminded).toEqual([
      castagnet.id,
    ])
    expect((await fileOf(castagnet.holderId)).escalationState).toBe('compliance_review')
    await kit.db
      .update(t.investorFile)
      .set({ status: castagnet.status, escalationState: castagnet.escalationState })
      .where(eq(t.investorFile.id, castagnet.id))
  })

  it('is compliance’s, on a list of files', async () => {
    const client1 = await fileOf(CLIENT_HOLDER)
    const middle = await kit.as(PEOPLE.middle, 'backoffice', NOW)
    expect(refusal(await launchCampaign(kit.db, middle, [client1.id]))).toMatchObject({
      status: 403,
    })
    const julien = await kit.as(PEOPLE.adviser, 'partner', NOW)
    expect(refusal(await launchCampaign(kit.db, julien, [client1.id]))).not.toBe('ok')
    const compliance = await kit.as(PEOPLE.compliance, 'backoffice', NOW)
    for (const body of [[], 'x', [1], ['not-a-uuid'], undefined]) {
      expect(refusal(await launchCampaign(kit.db, compliance, body))).toMatchObject({
        status: 400,
      })
    }
  })
})

describe('BO-45, the buckets and the restriction lifted', () => {
  it('buckets a file by the day its row shows: its review, or its declared change’s answer', () => {
    const now = new Date('2026-12-01T09:00:00.000Z')
    expect(reviewBucket({ status: 'approved', dueOn: '2028-04-28' }, now)).toBe('later')
    // An update open ahead of a far review day (a campaign, an identity document that ended)
    // stays under that day, as D3 v172 lists Bastien Lemaire in « Tous » only.
    expect(reviewBucket({ status: 'update_due', dueOn: '2028-04-28' }, now)).toBe('later')
    expect(reviewBucket({ status: 'update_due', dueOn: '2026-12-20' }, now)).toBe('within30Days')
    expect(reviewBucket({ status: 'approved', dueOn: '2027-02-14' }, now)).toBe('within90Days')
    // An update the holder sent leaves « En retard », however late its review day.
    expect(reviewBucket({ status: 'in_review', dueOn: '2026-10-01' }, now)).toBe('within30Days')
    expect(reviewBucket({ status: 'restricted', dueOn: '2026-10-01' }, now)).toBe('overdue')
  })

  it('reads a restriction lifted, by whom, while the update is still due', async () => {
    const compliance = await kit.as(PEOPLE.compliance, 'backoffice', NOW)
    const sp = await fileOf(SP)
    expect(
      value(await decideRestriction(kit.db, compliance, sp.id, 'lift', 'Appel du client.')),
    ).toBeTruthy()
    const page = value(await getFileReviews(kit.db, compliance.rights, NOW))
    const row = page.files.find((f) => f.fileId === sp.id)
    expect(row).toMatchObject({
      status: 'update_due',
      restriction: null,
      restrictionLifted: { byUserId: PEOPLE.compliance, reason: 'Appel du client.' },
      complianceReviewAt: null,
    })
    expect(row?.reminders.dates.length).toBe(row?.reminders.count)
    // The share up to date counts approved files only.
    expect(page.upToDate.count).toBe(
      page.files.filter((f) => f.status === 'approved' && f.bucket === 'later').length,
    )
  })
})

describe('PAR-26, a client invited who never signed in', () => {
  it('reaches them by their invitation, sent again under the same 48 hours', async () => {
    const at = new Date('2026-12-20T09:00:00.000Z')
    const julien = await kit.as(PEOPLE.adviser, 'partner', at)
    // Nobody signs in for the company: the person's only way in is the invitation.
    await kit.db
      .update(t.accessGrant)
      .set({ revokedAt: new Date('2026-12-19T00:00:00Z') })
      .where(and(eq(t.accessGrant.holderId, SP), eq(t.accessGrant.userId, PEOPLE.client)))
    const [sent] = await kit.db
      .insert(t.invitation)
      .values({
        kind: 'client_by_adviser',
        email: 'olivier.santerre@exemple-demo.fr',
        tokenHash: 'audit-token-hash',
        invitedBy: PEOPLE.adviser,
        holderId: SP,
        expiresAt: new Date('2026-12-01T00:00:00Z'),
        createdAt: new Date('2026-11-18T09:00:00Z'),
      })
      .returning()
    try {
      const page = value(await getUpdatesDue(kit.db, julien.rights, { holderId: SP, now: at }))
      expect(page.clients[0]).toMatchObject({
        invitation: { sentAt: '2026-11-18T09:00:00.000Z' },
        remind: { reachable: true },
      })
      const answer = value(await remindFileReview(kit.db, julien, SP, CONFIG))
      expect(answer).toMatchObject({ sent: true, resent: true })
      const rows = await kit.db
        .select({ id: t.invitation.id, revokedAt: t.invitation.revokedAt })
        .from(t.invitation)
        .where(eq(t.invitation.holderId, SP))
      // The expired link revoked, a new one issued.
      expect(rows.find((r) => r.id === sent?.id)?.revokedAt !== null).toBe(true)
      expect(rows.filter((r) => r.revokedAt === null).length).toBe(1)
      // Within 48 hours, nothing is sent again.
      expect(value(await remindFileReview(kit.db, julien, SP, CONFIG))).toMatchObject({
        sent: false,
      })
    } finally {
      await kit.db
        .update(t.invitation)
        .set({ revokedAt: at })
        .where(and(eq(t.invitation.holderId, SP)))
      await kit.db
        .update(t.accessGrant)
        .set({ revokedAt: null })
        .where(and(eq(t.accessGrant.holderId, SP), eq(t.accessGrant.userId, PEOPLE.client)))
    }
  })

  it('sends no invitation again under the Contact block’s locks (#856)', async () => {
    const at = new Date('2026-12-24T09:00:00.000Z')
    const day = (n: number) => new Date(at.getTime() + n * 86_400_000)
    const [sent] = await kit.db
      .insert(t.invitation)
      .values({
        kind: 'client_by_adviser',
        email: 'olivier.santerre@exemple-demo.fr',
        tokenHash: 'audit-token-locks',
        invitedBy: PEOPLE.adviser,
        holderId: SP,
        expiresAt: new Date('2027-01-31T00:00:00Z'),
        createdAt: new Date('2026-12-01T09:00:00Z'),
      })
      .returning()
    const line = async (now: Date) =>
      value(
        await getUpdatesDue(kit.db, (await kit.as(PEOPLE.adviser, 'partner', now)).rights, {
          holderId: SP,
          now,
        }),
      ).clients[0]
    const remind = async (now: Date) =>
      value(
        await remindFileReview(kit.db, await kit.as(PEOPLE.adviser, 'partner', now), SP, CONFIG),
      )
    const open = async () =>
      (
        await kit.db
          .select({ revokedAt: t.invitation.revokedAt })
          .from(t.invitation)
          .where(eq(t.invitation.id, sent?.id as string))
      )[0]?.revokedAt === null
    let account: { id: string }[] = []
    let links: { id: string }[] = []
    try {
      // A signatory grant whose account cannot sign in today: the contact read counts it as an
      // account, so the line offers « Appeler », not « Renvoyer », and a reminder (the fiscal
      // residence's drawer's) is kept without sending the invitation again.
      await kit.db
        .update(t.appUser)
        .set({ disabledAt: new Date('2026-12-23T00:00:00Z') })
        .where(eq(t.appUser.id, PEOPLE.client))
      expect(await line(at)).toMatchObject({ invitation: null, remind: { reachable: false } })
      const kept = await remind(at)
      expect([kept.sent, kept.resent]).toEqual([true, undefined])
      expect(await open()).toBe(true)
      await kit.db
        .update(t.appUser)
        .set({ disabledAt: null })
        .where(eq(t.appUser.id, PEOPLE.client))
      // Nobody signs in for the company, but its signatory has an account of his own.
      await kit.db
        .update(t.accessGrant)
        .set({ revokedAt: new Date('2026-12-23T00:00:00Z') })
        .where(and(eq(t.accessGrant.holderId, SP), eq(t.accessGrant.userId, PEOPLE.client)))
      account = await kit.db
        .insert(t.appUser)
        .values({
          email: 'demo.mailbox+o-s-locks@example.test',
          personId: OLIVIER,
          audience: 'investor',
          displayName: 'Olivier Santerre',
        })
        .returning({ id: t.appUser.id })
      expect(await line(day(3))).toMatchObject({ invitation: null, remind: { reachable: false } })
      expect((await remind(day(3))).resent).toBe(undefined)
      expect(await open()).toBe(true)
      await kit.db.delete(t.appUser).where(eq(t.appUser.id, account[0]?.id as string))
      account = []
      // He signs for another firm's client too: his invitation is not this firm's to send.
      const [lp] = await kit.db
        .select({ organisationId: t.holder.organisationId })
        .from(t.holder)
        .where(eq(t.holder.id, seedId('holder', 'lp2-vie')))
      links = await kit.db
        .insert(t.relationship)
        .values({
          fromPersonId: OLIVIER,
          toOrganisationId: lp?.organisationId as string,
          type: 'authorised_signatory',
          status: 'validated',
        })
        .returning({ id: t.relationship.id })
      expect(await line(day(6))).toMatchObject({ invitation: null, remind: { reachable: false } })
      expect((await remind(day(6))).resent).toBe(undefined)
      expect(await open()).toBe(true)
      for (const l of links) await kit.db.delete(t.relationship).where(eq(t.relationship.id, l.id))
      links = []
      // None of them: the same invitation goes again, as before.
      expect(await line(day(9))).toMatchObject({ remind: { reachable: true } })
      expect(await remind(day(9))).toMatchObject({ sent: true, resent: true })
      expect(await open()).toBe(false)
    } finally {
      await kit.db
        .update(t.appUser)
        .set({ disabledAt: null })
        .where(eq(t.appUser.id, PEOPLE.client))
      for (const a of account) await kit.db.delete(t.appUser).where(eq(t.appUser.id, a.id))
      for (const l of links) await kit.db.delete(t.relationship).where(eq(t.relationship.id, l.id))
      await kit.db
        .update(t.invitation)
        .set({ revokedAt: at })
        .where(and(eq(t.invitation.holderId, SP), isNull(t.invitation.revokedAt)))
      await kit.db
        .update(t.accessGrant)
        .set({ revokedAt: null })
        .where(and(eq(t.accessGrant.holderId, SP), eq(t.accessGrant.userId, PEOPLE.client)))
    }
  })

  it('sends no invitation again to a client who signs in, and holds one sent within 48 hours', async () => {
    const invite = (createdAt: Date) =>
      kit.db
        .insert(t.invitation)
        .values({
          kind: 'client_by_adviser',
          email: 'olivier.santerre@exemple-demo.fr',
          tokenHash: `audit-token-${createdAt.getTime()}`,
          invitedBy: PEOPLE.adviser,
          holderId: SP,
          expiresAt: new Date(createdAt.getTime() + 30 * 86_400_000),
          createdAt,
        })
        .returning()
    // An account and an invitation never taken: a reminder, the invitation left as it is.
    const first = new Date('2027-01-05T09:00:00.000Z')
    const [untaken] = await invite(new Date('2026-12-21T09:00:00Z'))
    try {
      const julien = await kit.as(PEOPLE.adviser, 'partner', first)
      const answer = value(await remindFileReview(kit.db, julien, SP, CONFIG))
      // The account on the company is Camille Vasseur's, who signs in for it, not Olivier Santerre
      // reminded: her e-mail goes in her own words, and the adviser is shown none of it.
      expect(answer).toEqual({ sent: true, nextAt: '2027-01-07T09:00:00.000Z' })
      const mails = await kit.db
        .select({ template: t.outboxMessage.template, params: t.outboxMessage.params })
        .from(t.outboxMessage)
        .where(and(eq(t.outboxMessage.channel, 'email'), eq(t.outboxMessage.createdAt, first)))
      expect(mails.map((m) => m.template)).toEqual(['file.reminder'])
      expect(mails[0]?.params).toMatchObject({
        civility: 'Mme',
        lastName: 'Vasseur',
        adviser: 'Julien Abadie',
        code: 'N12',
      })
      const [row] = await kit.db
        .select({ revokedAt: t.invitation.revokedAt })
        .from(t.invitation)
        .where(eq(t.invitation.id, untaken?.id ?? ''))
      expect(row?.revokedAt).toBe(null)
      // No account, an invitation sent (PAR-22, BO-23) an hour ago: held until its 48 hours.
      await kit.db
        .update(t.accessGrant)
        .set({ revokedAt: new Date('2027-01-09T00:00:00Z') })
        .where(and(eq(t.accessGrant.holderId, SP), eq(t.accessGrant.userId, PEOPLE.client)))
      const then = new Date('2027-01-10T09:00:00.000Z')
      await invite(new Date('2027-01-10T08:00:00Z'))
      const later = await kit.as(PEOPLE.adviser, 'partner', then)
      expect(value(await remindFileReview(kit.db, later, SP, CONFIG))).toEqual({
        sent: false,
        nextAt: '2027-01-12T08:00:00.000Z',
      })
      const page = value(await getUpdatesDue(kit.db, later.rights, { holderId: SP, now: then }))
      expect(page.clients[0]?.remind?.nextAt).toBe('2027-01-12T08:00:00.000Z')
    } finally {
      await kit.db
        .update(t.invitation)
        .set({ revokedAt: first })
        .where(and(eq(t.invitation.holderId, SP)))
      await kit.db
        .update(t.accessGrant)
        .set({ revokedAt: null })
        .where(and(eq(t.accessGrant.holderId, SP), eq(t.accessGrant.userId, PEOPLE.client)))
    }
  })

  it('never sends again an invitation taken, nor one of another kind', async () => {
    const at = new Date('2027-01-20T09:00:00.000Z')
    const julien = await kit.as(PEOPLE.adviser, 'partner', at)
    await kit.db
      .update(t.accessGrant)
      .set({ revokedAt: new Date('2027-01-19T00:00:00Z') })
      .where(and(eq(t.accessGrant.holderId, SP), eq(t.accessGrant.userId, PEOPLE.client)))
    const base = {
      email: 'olivier.santerre@exemple-demo.fr',
      invitedBy: PEOPLE.adviser,
      holderId: SP,
      expiresAt: new Date('2027-02-20T00:00:00Z'),
      createdAt: new Date('2027-01-01T09:00:00Z'),
    }
    // Taken, the account since closed: its signatory link is not minted again.
    await kit.db.insert(t.invitation).values({
      ...base,
      kind: 'client_by_adviser',
      tokenHash: 'audit-token-taken',
      acceptedAt: new Date('2027-01-02T09:00:00Z'),
    })
    // An LP team's invitation of the same holder: not the adviser's to send.
    await kit.db
      .insert(t.invitation)
      .values({ ...base, kind: 'lp_by_sales', tokenHash: 'audit-token-lp' })
    try {
      const page = value(await getUpdatesDue(kit.db, julien.rights, { holderId: SP, now: at }))
      expect(page.clients[0]?.invitation).toBe(null)
      const answer = value(await remindFileReview(kit.db, julien, SP, CONFIG))
      expect(answer.resent).toBe(undefined)
      const open = await kit.db
        .select({ id: t.invitation.id })
        .from(t.invitation)
        .where(and(eq(t.invitation.holderId, SP), isNull(t.invitation.revokedAt)))
      expect(open.length).toBe(2)
    } finally {
      await kit.db
        .update(t.invitation)
        .set({ revokedAt: at })
        .where(and(eq(t.invitation.holderId, SP)))
      await kit.db
        .update(t.accessGrant)
        .set({ revokedAt: null })
        .where(and(eq(t.accessGrant.holderId, SP), eq(t.accessGrant.userId, PEOPLE.client)))
    }
  })

  it('leaves one link open when BO-23 sends the same invitation again meanwhile', async () => {
    const at = new Date('2027-02-01T09:00:00.000Z')
    const julien = await kit.as(PEOPLE.adviser, 'partner', at)
    await kit.db
      .update(t.accessGrant)
      .set({ revokedAt: new Date('2027-01-31T00:00:00Z') })
      .where(and(eq(t.accessGrant.holderId, SP), eq(t.accessGrant.userId, PEOPLE.client)))
    const values = {
      kind: 'client_by_adviser' as const,
      email: 'olivier.santerre@exemple-demo.fr',
      invitedBy: PEOPLE.adviser,
      holderId: SP,
      expiresAt: new Date('2027-03-01T00:00:00Z'),
    }
    const [first] = await kit.db
      .insert(t.invitation)
      .values({
        ...values,
        tokenHash: 'audit-token-x',
        createdAt: new Date('2027-01-10T09:00:00Z'),
      })
      .returning()
    // BO-23's « Renvoyer », held open: the row locked, revoked, a new link issued.
    let release = () => {}
    const gate = new Promise<void>((done) => {
      release = done
    })
    let holding = () => {}
    const held = new Promise<void>((done) => {
      holding = done
    })
    const bo23 = kit.db.transaction(async (tx) => {
      await tx
        .select({ id: t.invitation.id })
        .from(t.invitation)
        .where(eq(t.invitation.id, first?.id ?? ''))
        .for('update')
      await tx
        .update(t.invitation)
        .set({ revokedAt: at })
        .where(eq(t.invitation.id, first?.id ?? ''))
      await tx.insert(t.invitation).values({ ...values, tokenHash: 'audit-token-y', createdAt: at })
      holding()
      await gate
    })
    try {
      await held
      const reminding = remindFileReview(kit.db, julien, SP, CONFIG)
      // The reminder waits on BO-23's lock before BO-23 commits.
      for (let i = 0; i < 100; i++) {
        const waiting = await kit.db.execute<{ n: number }>(
          sql`select count(*)::int as n from pg_stat_activity where wait_event_type = 'Lock' and datname = current_database()`,
        )
        if ((waiting.rows[0]?.n ?? 0) > 0) break
        await new Promise((done) => setTimeout(done, 50))
      }
      release()
      await bo23
      // BO-23's link just sent holds the reminder: nothing more goes, one link stays open.
      expect(value(await reminding)).toEqual({ sent: false, nextAt: '2027-02-03T09:00:00.000Z' })
      const open = await kit.db
        .select({ id: t.invitation.id })
        .from(t.invitation)
        .where(and(eq(t.invitation.holderId, SP), isNull(t.invitation.revokedAt)))
      expect(open.length).toBe(1)
    } finally {
      release()
      await bo23.catch(() => {})
      await kit.db
        .update(t.invitation)
        .set({ revokedAt: at })
        .where(and(eq(t.invitation.holderId, SP)))
      await kit.db
        .update(t.accessGrant)
        .set({ revokedAt: null })
        .where(and(eq(t.accessGrant.holderId, SP), eq(t.accessGrant.userId, PEOPLE.client)))
    }
  })
})

describe('PAR-26, a client entered by the adviser and never invited (D2 v175 states 10, 11)', () => {
  it('offers « Inviter … » with an e-mail, sends E2 once, then waits as an invitation', async () => {
    const at = new Date('2027-03-01T09:00:00.000Z')
    const julien = await kit.as(PEOPLE.adviser, 'partner', at)
    const holderId = seedId('holder', 'client-ravier')
    const file = await fileOf(holderId)
    const [holder] = await kit.db
      .select({ personId: t.holder.personId })
      .from(t.holder)
      .where(eq(t.holder.id, holderId))
    const [person] = await kit.db
      .select({ email: t.person.email })
      .from(t.person)
      .where(eq(t.person.id, holder?.personId ?? ''))
    const invite = () =>
      inviteForUpdate(
        kit.db,
        julien,
        holderId,
        { message: 'Bonjour Madame Ravier, une information est à mettre à jour.' },
        CONFIG,
      )
    let grants: { id: string }[] = []
    try {
      await kit.db
        .update(t.investorFile)
        .set({ status: 'update_due' })
        .where(eq(t.investorFile.id, file.id))
      // Nobody signs in for her, no invitation: entered by the adviser.
      grants = await kit.db
        .update(t.accessGrant)
        .set({ revokedAt: new Date('2027-02-28T00:00:00Z') })
        .where(and(eq(t.accessGrant.holderId, holderId), isNull(t.accessGrant.revokedAt)))
        .returning({ id: t.accessGrant.id })
      await kit.db
        .update(t.invitation)
        .set({ revokedAt: new Date('2027-02-28T00:00:00Z') })
        .where(and(eq(t.invitation.holderId, holderId), isNull(t.invitation.revokedAt)))
      const line = async () =>
        value(await getUpdatesDue(kit.db, julien.rights, { holderId, now: at })).clients[0]
      expect(await line()).toMatchObject({
        invitation: null,
        notInvited: { email: person?.email, lastName: 'Ravier', firm: 'Hélianthe Patrimoine' },
        remind: { reachable: false },
      })
      // A file in 1vest's hands asks nothing of her, yet PAR-21 invites her all the same, with
      // the text for nothing due (D2 v181 17; the write is tested in its own describe).
      await kit.db
        .update(t.investorFile)
        .set({ status: 'in_review' })
        .where(eq(t.investorFile.id, file.id))
      expect(value(await getClientContact(kit.db, julien.rights, holderId, at)).invite).toBe('open')
      // A signatory whose access ended still counts: neither « Inviter » nor an invitation.
      const [ended] = await kit.db
        .insert(t.accessGrant)
        .values({
          userId: PEOPLE.client,
          scope: 'holder',
          holderId,
          role: 'signatory',
          startsAt: new Date('2026-01-01T00:00:00Z'),
          endsAt: new Date('2027-01-01T00:00:00Z'),
        })
        .returning({ id: t.accessGrant.id })
      await kit.db
        .update(t.investorFile)
        .set({ status: 'update_due' })
        .where(eq(t.investorFile.id, file.id))
      expect(await line()).toMatchObject({ notInvited: null })
      expect(refusal(await invite())).toMatchObject({ status: 409, current: 'has_account' })
      await kit.db
        .update(t.accessGrant)
        .set({ revokedAt: at })
        .where(eq(t.accessGrant.id, ended?.id ?? ''))
      // An approved file falling due within 90 days is reminded, and invited, as PAR-26 lists it.
      await kit.db
        .update(t.investorFile)
        .set({ status: 'approved', nextReviewAt: '2027-04-15' })
        .where(eq(t.investorFile.id, file.id))
      expect(typeof value(await invite()).invitationId).toBe('string')
      // Invited: « Invitation jamais ouverte », « Renvoyer l'invitation » held 48 hours.
      expect(await line()).toMatchObject({
        invitation: { sentAt: at.toISOString() },
        notInvited: null,
        remind: { reachable: true, nextAt: '2027-03-03T09:00:00.000Z' },
      })
      expect(refusal(await invite())).toMatchObject({ status: 409, current: 'invited' })
      // No e-mail in her file: nothing can be sent, « Appeler … » (state 11).
      await kit.db
        .update(t.invitation)
        .set({ revokedAt: at })
        .where(and(eq(t.invitation.holderId, holderId), isNull(t.invitation.revokedAt)))
      await kit.db
        .update(t.person)
        .set({ email: null })
        .where(eq(t.person.id, holder?.personId ?? ''))
      expect(await line()).toMatchObject({ notInvited: { email: null } })
      expect(refusal(await invite())).toMatchObject({ status: 409, current: 'no_email' })
      // Another firm's adviser reaches nothing.
      const other = await kit.as(seedId('user', 'other-adviser'), 'partner', at)
      expect(refusal(await inviteForUpdate(kit.db, other, holderId, {}, CONFIG))).toMatchObject({
        status: 404,
      })
    } finally {
      await kit.db
        .update(t.person)
        .set({ email: person?.email ?? null })
        .where(eq(t.person.id, holder?.personId ?? ''))
      await kit.db
        .update(t.invitation)
        .set({ revokedAt: at })
        .where(and(eq(t.invitation.holderId, holderId), isNull(t.invitation.revokedAt)))
      for (const g of grants) {
        await kit.db
          .update(t.accessGrant)
          .set({ revokedAt: null })
          .where(eq(t.accessGrant.id, g.id))
      }
      await kit.db
        .update(t.investorFile)
        .set({ status: file.status, nextReviewAt: file.nextReviewAt })
        .where(eq(t.investorFile.id, file.id))
    }
  })

  it('invites the legal representative of a company with nobody to sign in for it (D2 v177 state 14)', async () => {
    const at = new Date('2027-03-01T09:00:00.000Z')
    const julien = await kit.as(PEOPLE.adviser, 'partner', at)
    const file = await fileOf(SP)
    const [company] = await kit.db
      .select({ group: t.holder.clientGroupId })
      .from(t.holder)
      .where(eq(t.holder.id, SP))
    const scope = company?.group
      ? or(eq(t.accessGrant.holderId, SP), eq(t.accessGrant.clientGroupId, company.group))
      : eq(t.accessGrant.holderId, SP)
    const [before] = await kit.db
      .select({ email: t.person.email, phone: t.person.phone })
      .from(t.person)
      .where(eq(t.person.id, OLIVIER))
    let grants: { id: string }[] = []
    let invitations: { id: string }[] = []
    let accounts: { id: string }[] = []
    let others: { id: string }[] = []
    let links: { id: string }[] = []
    try {
      grants = await kit.db
        .update(t.accessGrant)
        .set({ revokedAt: new Date('2027-02-28T00:00:00Z') })
        .where(and(scope, isNull(t.accessGrant.revokedAt)))
        .returning({ id: t.accessGrant.id })
      invitations = await kit.db
        .update(t.invitation)
        .set({ revokedAt: new Date('2027-02-28T00:00:00Z') })
        .where(and(eq(t.invitation.holderId, SP), isNull(t.invitation.revokedAt)))
        .returning({ id: t.invitation.id })
      await kit.db
        .update(t.investorFile)
        .set({ status: 'update_due' })
        .where(eq(t.investorFile.id, file.id))
      const line = async () =>
        value(await getUpdatesDue(kit.db, julien.rights, { holderId: SP, now: at })).clients[0]
      // « Représentant légal pas encore invité »: Olivier Santerre, for the company.
      const first = await line()
      expect(first?.holderName).toMatch(/^Santerre Participations/)
      expect(first?.notInvited).toMatchObject({
        email: before?.email,
        lastName: 'Santerre',
        for: { company: first?.holderName, role: 'legal_representative' },
      })
      // The adviser's firm, which signs the invitation's message (not the company itself).
      const [firmName] = await kit.db
        .select({ name: t.organisation.legalName })
        .from(t.holder)
        .innerJoin(t.organisation, eq(t.organisation.id, t.holder.adviserFirmId))
        .where(eq(t.holder.id, SP))
      // PAR-21's « Contact » block, on the company's file: his, for the company, his to edit.
      expect(value(await getClientContact(kit.db, julien.rights, SP, at))).toMatchObject({
        person: {
          name: 'Olivier Santerre',
          lastName: 'Santerre',
          email: before?.email,
          holderId: OLIVIER_HOLDER,
        },
        for: { role: 'legal_representative', legalForm: 'SAS' },
        pending: null,
        space: 'not_invited',
        resendAt: null,
        account: false,
        editable: true,
        // Its update due: « Inviter » proposes the update's text (D2 v181 17), signed by the firm.
        invite: 'update',
        firm: firmName?.name,
      })
      const mailbox = (alias: string) => `demo.mailbox+${alias}@example.test`
      // Without an account, as the frame supposes: his address is corrected and he is invited,
      // for the company, by the same E2 (his person, his role, the company's name).
      const sent = value(
        await inviteForUpdate(kit.db, julien, SP, { email: mailbox('o-santerre') }, CONFIG),
      )
      const [row] = await kit.db
        .select({ email: t.invitation.email, payload: t.invitation.payload })
        .from(t.invitation)
        .where(eq(t.invitation.id, sent.invitationId))
      expect(row?.email).toBe(mailbox('o-santerre'))
      expect(row?.payload).toMatchObject({
        personId: OLIVIER,
        role: 'legal_representative',
        company: first?.holderName,
      })
      expect((await line())?.notInvited).toBe(null)
      expect((await line())?.invitation).not.toBe(null)
      // The same address in other letters is no change: the invitation stands (16 a's banner).
      value(
        await updateClientContact(
          kit.db,
          julien,
          SP,
          { email: mailbox('o-santerre').toUpperCase() },
          CONFIG,
        ),
      )
      expect(value(await getClientContact(kit.db, julien.rights, SP, at))).toMatchObject({
        person: { email: mailbox('o-santerre') },
        space: 'invited',
      })
      expect(value(await getClientContact(kit.db, julien.rights, SP, at))).toMatchObject({
        space: 'invited',
        invitedAt: at.toISOString(),
        // « Renvoyer l'invitation », 48 hours after it went (D2 v178 state 15 a).
        resendAt: '2027-03-03T09:00:00.000Z',
        editable: true,
      })
      expect(value(await resendClientInvitation(kit.db, julien, SP, CONFIG))).toEqual({
        sent: false,
        nextAt: '2027-03-03T09:00:00.000Z',
      })
      const later = await kit.as(PEOPLE.adviser, 'partner', new Date('2027-03-03T09:00:00.000Z'))
      expect(value(await resendClientInvitation(kit.db, later, SP, CONFIG))).toEqual({
        sent: true,
        nextAt: null,
      })
      const [resent] = await kit.db
        .select({ id: t.invitation.id })
        .from(t.invitation)
        .where(and(eq(t.invitation.holderId, SP), isNull(t.invitation.revokedAt)))
      expect(resent?.id === sent.invitationId).toBe(false)
      sent.invitationId = resent?.id as string
      // His own invitation as a client went to the same address, and another firm's too.
      const [firm] = await kit.db
        .select({ id: t.holder.adviserFirmId })
        .from(t.holder)
        .where(eq(t.holder.id, SP))
      const [elsewhere] = await kit.db
        .select({ id: t.holder.id })
        .from(t.holder)
        .where(sql`${t.holder.adviserFirmId} is distinct from ${firm?.id ?? null}`)
        .limit(1)
      others = await kit.db
        .insert(t.invitation)
        .values(
          [OLIVIER_HOLDER, elsewhere?.id as string].map((holderId) => ({
            kind: 'client_by_adviser' as const,
            email: mailbox('o-santerre'),
            tokenHash: randomUUID(),
            invitedBy: PEOPLE.adviser,
            holderId,
            grantRole: 'signatory' as const,
            expiresAt: new Date('2027-04-01T00:00:00Z'),
          })),
        )
        .returning({ id: t.invitation.id })
      // His address corrected again: the invitations that went to the old one are taken back,
      // the company's and his own, but not another firm's.
      value(await updateClientContact(kit.db, julien, SP, { email: mailbox('o-s-2') }, CONFIG))
      const revokedAt = async (id: string) =>
        (
          await kit.db
            .select({ revokedAt: t.invitation.revokedAt })
            .from(t.invitation)
            .where(eq(t.invitation.id, id))
        )[0]?.revokedAt ?? null
      expect(await revokedAt(sent.invitationId)).toEqual(at)
      expect(await revokedAt(others[0]?.id as string)).toEqual(at)
      expect(await revokedAt(others[1]?.id as string)).toBe(null)
      // Once he signs in for himself, his address is his to change (INV-100), the company's
      // invitation still offered: taking it adds the company to his account.
      accounts = await kit.db
        .insert(t.appUser)
        .values({
          email: mailbox('o-s-2'),
          personId: OLIVIER,
          audience: 'investor',
          displayName: 'Olivier Santerre',
        })
        .returning({ id: t.appUser.id })
      expect(
        refusal(await updateClientContact(kit.db, julien, SP, { email: mailbox('o-s-3') }, CONFIG)),
      ).toMatchObject({ status: 409, current: 'own_account' })
      // His own account: the block is read only, as the write refuses, and the lock line says why;
      // the company's invitation, to his file's address, is closed by it (BO-34 rule 2).
      expect(value(await getClientContact(kit.db, julien.rights, SP, at))).toMatchObject({
        space: 'not_invited',
        account: true,
        editable: false,
      })
      expect((await line())?.notInvited).toMatchObject({ email: mailbox('o-s-2') })
      // His account at another address (changed in his space): no « Inviter », which would send
      // nothing, the link going to his file's address only.
      await kit.db
        .update(t.appUser)
        .set({ email: mailbox('o-s-compte') })
        .where(eq(t.appUser.id, accounts[0]?.id as string))
      expect((await line())?.notInvited).toBe(null)
      await kit.db.delete(t.appUser).where(eq(t.appUser.id, accounts[0]?.id as string))
      accounts = []
      // Signing for another firm's client too (an institutional entity here): his address is
      // not this firm's to write.
      const [lp] = await kit.db
        .select({ organisationId: t.holder.organisationId })
        .from(t.holder)
        .where(eq(t.holder.id, seedId('holder', 'lp2-vie')))
      links = await kit.db
        .insert(t.relationship)
        .values({
          fromPersonId: OLIVIER,
          toOrganisationId: lp?.organisationId as string,
          type: 'authorised_signatory',
          status: 'validated',
        })
        .returning({ id: t.relationship.id })
      expect(
        refusal(await updateClientContact(kit.db, julien, SP, { email: mailbox('o-s-4') }, CONFIG)),
      ).toMatchObject({ status: 409, current: 'held_elsewhere' })
      // The block reads the write's rule: not this firm's to edit, though nobody signs in for it.
      expect(value(await getClientContact(kit.db, julien.rights, SP, at))).toMatchObject({
        account: false,
        editable: false,
      })
    } finally {
      await kit.db
        .update(t.person)
        .set({ email: before?.email ?? null, phone: before?.phone ?? null })
        .where(eq(t.person.id, OLIVIER))
      await kit.db
        .update(t.invitation)
        .set({ revokedAt: at })
        .where(and(eq(t.invitation.holderId, SP), isNull(t.invitation.revokedAt)))
      for (const a of accounts) await kit.db.delete(t.appUser).where(eq(t.appUser.id, a.id))
      for (const o of others) await kit.db.delete(t.invitation).where(eq(t.invitation.id, o.id))
      for (const l of links) await kit.db.delete(t.relationship).where(eq(t.relationship.id, l.id))
      for (const g of grants) {
        await kit.db
          .update(t.accessGrant)
          .set({ revokedAt: null })
          .where(eq(t.accessGrant.id, g.id))
      }
      for (const i of invitations) {
        await kit.db.update(t.invitation).set({ revokedAt: null }).where(eq(t.invitation.id, i.id))
      }
      await kit.db
        .update(t.investorFile)
        .set({ status: file.status })
        .where(eq(t.investorFile.id, file.id))
    }
  })

  it('names who the company’s file designates while 1vest has yet to validate them (D2 v178 15 d)', async () => {
    const julien = await kit.as(PEOPLE.adviser, 'partner', NOW)
    const [company] = await kit.db
      .select({ organisationId: t.holder.organisationId })
      .from(t.holder)
      .where(eq(t.holder.id, SP))
    const reps = and(
      eq(t.relationship.toOrganisationId, company?.organisationId as string),
      eq(t.relationship.type, 'legal_representative'),
      eq(t.relationship.status, 'validated'),
    )
    const links = await kit.db
      .update(t.relationship)
      .set({ status: 'proposed' })
      .where(reps)
      .returning({ id: t.relationship.id })
    try {
      expect(links.length > 0).toBe(true)
      expect(value(await getClientContact(kit.db, julien.rights, SP, NOW))).toMatchObject({
        person: null,
        pending: { name: 'Olivier Santerre', civility: 'M.' },
        account: false,
        editable: false,
      })
    } finally {
      for (const l of links) {
        await kit.db
          .update(t.relationship)
          .set({ status: 'validated' })
          .where(eq(t.relationship.id, l.id))
      }
    }
  })

  it('invites no client who signs in', async () => {
    const at = new Date('2027-03-01T09:00:00.000Z')
    const julien = await kit.as(PEOPLE.adviser, 'partner', at)
    const file = await fileOf(CLIENT_HOLDER)
    await kit.db
      .update(t.investorFile)
      .set({ status: 'update_due' })
      .where(eq(t.investorFile.id, file.id))
    try {
      expect(
        refusal(await inviteForUpdate(kit.db, julien, CLIENT_HOLDER, {}, CONFIG)),
      ).toMatchObject({ status: 409, current: 'has_account' })
      const line = value(
        await getUpdatesDue(kit.db, julien.rights, { holderId: CLIENT_HOLDER, now: at }),
      ).clients[0]
      expect(line?.notInvited).toBe(null)
    } finally {
      await kit.db
        .update(t.investorFile)
        .set({ status: file.status })
        .where(eq(t.investorFile.id, file.id))
    }
  })
})

describe('PAR-26, the e-mail of a client with no account (D2 v177 states 12 and 13)', () => {
  it('reads the block as the write refuses it: a client with an account of her own (D2 v178 15 b)', async () => {
    const at = new Date('2027-03-01T09:00:00.000Z')
    const julien = await kit.as(PEOPLE.adviser, 'partner', at)
    const holderId = seedId('holder', 'client-ravier')
    const [holder] = await kit.db
      .select({ personId: t.holder.personId })
      .from(t.holder)
      .where(eq(t.holder.id, holderId))
    const grants = await kit.db
      .update(t.accessGrant)
      .set({ revokedAt: new Date('2027-02-28T00:00:00Z') })
      .where(and(eq(t.accessGrant.holderId, holderId), isNull(t.accessGrant.revokedAt)))
      .returning({ id: t.accessGrant.id })
    const [own] = await kit.db
      .insert(t.appUser)
      .values({
        email: 'demo.mailbox+ravier-own@example.test',
        personId: holder?.personId as string,
        audience: 'investor',
        displayName: 'Albane Ravier',
      })
      .returning({ id: t.appUser.id })
    const file = await fileOf(holderId)
    let left: { id: string } | undefined
    let grant: { id: string } | undefined
    try {
      expect(
        refusal(
          await updateClientContact(kit.db, julien, holderId, { phone: '+33600000047' }, CONFIG),
        ),
      ).toMatchObject({ status: 409, current: 'own_account' })
      expect(value(await getClientContact(kit.db, julien.rights, holderId, at))).toMatchObject({
        space: 'not_invited',
        account: true,
        editable: false,
      })
      // An invitation left open: the block hides « Renvoyer », and the server refuses it too.
      ;[left] = await kit.db
        .insert(t.invitation)
        .values({
          kind: 'client_by_adviser',
          email: 'demo.mailbox+ravier-left@example.test',
          tokenHash: `ravier-left-${Date.now()}`,
          invitedBy: seedId('user', 'adviser-admin'),
          holderId,
          expiresAt: new Date('2027-04-01T00:00:00Z'),
        })
        .returning({ id: t.invitation.id })
      expect(value(await getClientContact(kit.db, julien.rights, holderId, at))).toMatchObject({
        space: 'invited',
        editable: false,
      })
      expect(refusal(await resendClientInvitation(kit.db, julien, holderId, CONFIG))).toMatchObject(
        {
          status: 409,
          current: 'own_account',
        },
      )
      // Her account disabled, its signatory grant not revoked: she still counts as signing in,
      // for the read, « Inviter » and the resend alike.
      await kit.db
        .update(t.appUser)
        .set({ disabledAt: at })
        .where(eq(t.appUser.id, own?.id as string))
      ;[grant] = await kit.db
        .insert(t.accessGrant)
        .values({
          userId: own?.id as string,
          scope: 'holder',
          holderId,
          role: 'signatory',
          startsAt: new Date(Date.now() - 60_000),
        })
        .returning({ id: t.accessGrant.id })
      expect(value(await getClientContact(kit.db, julien.rights, holderId, at))).toMatchObject({
        space: 'active',
        account: true,
        editable: false,
      })
      expect(refusal(await resendClientInvitation(kit.db, julien, holderId, CONFIG))).toMatchObject(
        {
          status: 409,
          current: 'has_account',
        },
      )
      await kit.db
        .update(t.accessGrant)
        .set({ revokedAt: at })
        .where(eq(t.accessGrant.id, grant?.id as string))
      expect(value(await getClientContact(kit.db, julien.rights, holderId, at)).editable).toBe(true)
      // No current file: nothing for the adviser to fill, so nothing to edit (`file.fill`).
      await kit.db
        .update(t.investorFile)
        .set({ isCurrent: null })
        .where(eq(t.investorFile.id, file.id))
      expect(value(await getClientContact(kit.db, julien.rights, holderId, at))).toMatchObject({
        account: false,
        editable: false,
        invite: null,
      })
    } finally {
      await kit.db
        .update(t.investorFile)
        .set({ isCurrent: 'yes' })
        .where(eq(t.investorFile.id, file.id))
      if (grant) {
        await kit.db
          .update(t.accessGrant)
          .set({ revokedAt: at })
          .where(eq(t.accessGrant.id, grant.id))
      }
      if (left) {
        await kit.db.update(t.invitation).set({ revokedAt: at }).where(eq(t.invitation.id, left.id))
      }
      await kit.db
        .update(t.appUser)
        .set({ disabledAt: at })
        .where(eq(t.appUser.id, own?.id as string))
      for (const g of grants) {
        await kit.db
          .update(t.accessGrant)
          .set({ revokedAt: null })
          .where(eq(t.accessGrant.id, g.id))
      }
    }
  })

  it('adds and corrects it, takes back an invitation sent to the old one, and says who entered her', async () => {
    const at = new Date('2027-03-01T09:00:00.000Z')
    const julien = await kit.as(PEOPLE.adviser, 'partner', at)
    const holderId = seedId('holder', 'client-ravier')
    const file = await fileOf(holderId)
    const [holder] = await kit.db
      .select({ personId: t.holder.personId })
      .from(t.holder)
      .where(eq(t.holder.id, holderId))
    const personId = holder?.personId ?? ''
    const [before] = await kit.db
      .select({ email: t.person.email, phone: t.person.phone })
      .from(t.person)
      .where(eq(t.person.id, personId))
    const [lescure] = await kit.db
      .select({ email: t.person.email })
      .from(t.person)
      .innerJoin(t.holder, eq(t.holder.personId, t.person.id))
      .where(eq(t.holder.id, seedId('holder', 'client-lescure')))
    // A client of another firm, with an address of the demo mailbox the guards would let pass.
    const [ravierFirm] = await kit.db
      .select({ firm: t.holder.adviserFirmId })
      .from(t.holder)
      .where(eq(t.holder.id, holderId))
    const [elsewhere] = await kit.db
      .select({ email: t.person.email })
      .from(t.person)
      .innerJoin(t.holder, eq(t.holder.personId, t.person.id))
      .where(
        and(
          sql`${t.holder.adviserFirmId} <> ${ravierFirm?.firm}`,
          sql`${t.person.email} like 'demo.mailbox+%'`,
        ),
      )
      .limit(1)
    const [nadiaAccount] = await kit.db
      .select({ email: t.appUser.email })
      .from(t.appUser)
      .where(eq(t.appUser.id, seedId('user', 'adviser-admin')))
    const grants = await kit.db
      .update(t.accessGrant)
      .set({ revokedAt: new Date('2027-02-28T00:00:00Z') })
      .where(and(eq(t.accessGrant.holderId, holderId), isNull(t.accessGrant.revokedAt)))
      .returning({ id: t.accessGrant.id })
    await kit.db
      .update(t.investorFile)
      .set({ status: 'update_due' })
      .where(eq(t.investorFile.id, file.id))
    const save = (w: typeof julien, body: { email?: unknown; phone?: unknown }) =>
      updateClientContact(kit.db, w, holderId, body, CONFIG)
    const mailbox = (alias: string) => `demo.mailbox+${alias}@example.test`
    try {
      // The line says who entered her and who follows her: Julien, then Nadia reads it.
      const line = async (w: typeof julien, scope: 'mine' | 'firm' = 'mine') =>
        value(await getUpdatesDue(kit.db, w.rights, { holderId, now: at, scope })).clients[0]
      expect(await line(julien)).toMatchObject({
        followedBy: { me: true },
        notInvited: { enteredBy: { me: true } },
      })
      const nadia = await kit.as(seedId('user', 'adviser-admin'), 'partner', at)
      expect(await line(nadia, 'firm')).toMatchObject({
        followedBy: { me: false, name: 'Julien Abadie' },
        notInvited: { enteredBy: { me: false, name: 'Julien Abadie' } },
      })
      // Refused: malformed, another client's of the firm (named), anyone else's (not named).
      expect(refusal(await save(julien, { email: 'albane.ravier' }))).toMatchObject({
        status: 400,
        fields: { email: 'format' },
      })
      expect(refusal(await save(julien, { phone: '06 12' }))).toMatchObject({
        status: 400,
        fields: { phone: 'international_format' },
      })
      expect(refusal(await save(julien, { email: lescure?.email?.toUpperCase() }))).toMatchObject({
        status: 409,
        error: 'taken',
        fields: { email: 'Thibault Lescure' },
      })
      // Another firm's client: refused, and named to no one (no firm learns another's clients).
      expect(elsewhere?.email).toMatch(/^demo\.mailbox\+/)
      expect(refusal(await save(julien, { email: elsewhere?.email }))).toEqual({
        ok: false,
        status: 400,
        error: 'invalid',
        fields: { email: 'unusable' },
      })
      expect(refusal(await save(julien, { email: nadiaAccount?.email }))).toMatchObject({
        status: 400,
        fields: { email: 'unusable' },
      })
      expect(refusal(await save(julien, { email: 'a.ravier@ailleurs.example' }))).toMatchObject({
        status: 400,
        fields: { email: 'unusable' },
      })
      // An invitation open went to her old address: a new one takes it back.
      await kit.db
        .update(t.invitation)
        .set({ revokedAt: at })
        .where(and(eq(t.invitation.holderId, holderId), isNull(t.invitation.revokedAt)))
      const invited = value(
        await inviteForUpdate(kit.db, julien, holderId, { message: null }, CONFIG),
      ).invitationId
      const saved = await save(julien, {
        email: mailbox('albane-ravier-2'),
        phone: '+33 6 00 00 00 47',
      })
      expect(value(saved)).toEqual({ email: mailbox('albane-ravier-2'), phone: '+33600000047' })
      // The timeline names the fields, never their values (one write path, rule 7).
      const events = await kit.db
        .select({ after: t.timelineEvent.after })
        .from(t.timelineEvent)
        .where(
          and(
            eq(t.timelineEvent.subjectId, holderId),
            eq(t.timelineEvent.action, 'holder.contact_changed'),
          ),
        )
      expect(events.map((e) => e.after)).toEqual([
        { fields: ['email', 'phone'], by: 'adviser_on_behalf' },
      ])
      const [taken] = await kit.db
        .select({ revokedAt: t.invitation.revokedAt })
        .from(t.invitation)
        .where(eq(t.invitation.id, invited))
      expect(taken?.revokedAt).toEqual(at)
      expect(await line(julien)).toMatchObject({
        invitation: null,
        notInvited: { email: mailbox('albane-ravier-2') },
      })
      // The dialog of « Inviter » corrects it too, by the same rules, then invites at it.
      expect(
        refusal(await inviteForUpdate(kit.db, julien, holderId, { email: 'albane' }, CONFIG)),
      ).toMatchObject({ status: 400, fields: { email: 'format' } })
      const sent = value(
        await inviteForUpdate(
          kit.db,
          julien,
          holderId,
          { email: mailbox('albane-ravier-3') },
          CONFIG,
        ),
      )
      const [row] = await kit.db
        .select({ email: t.invitation.email })
        .from(t.invitation)
        .where(eq(t.invitation.id, sent.invitationId))
      expect(row?.email).toBe(mailbox('albane-ravier-3'))
      // Entered by Nadia (PAR-22's `holder.created`), followed by Julien.
      await kit.db.insert(t.timelineEvent).values({
        subjectType: 'holder',
        subjectId: holderId,
        actorUserId: seedId('user', 'adviser-admin'),
        source: 'in_app',
        action: 'holder.created',
        after: {},
        visibleToClient: 'no',
        occurredAt: at,
      })
      await kit.db
        .update(t.invitation)
        .set({ revokedAt: at })
        .where(and(eq(t.invitation.holderId, holderId), isNull(t.invitation.revokedAt)))
      expect(await line(julien)).toMatchObject({
        followedBy: { me: true },
        notInvited: { enteredBy: { me: false, name: 'Nadia Ferrand' } },
      })
      // Another firm's adviser, and the middle office, reach nothing.
      const other = await kit.as(seedId('user', 'other-adviser'), 'partner', at)
      expect(refusal(await save(other, { email: mailbox('x') }))).toMatchObject({ status: 404 })
      const middle = await kit.as(PEOPLE.middle, 'backoffice', at)
      expect(refusal(await save(middle, { email: mailbox('x') }))).toMatchObject({ status: 404 })
      // Who only views her file has no account in the sense of the line: she stays « Inviter … »
      // and her address is the adviser's to correct; who prepares it signs in (INV-100).
      for (const role of ['viewer', 'preparer'] as const) {
        const [grant] = await kit.db
          .insert(t.accessGrant)
          .values({ userId: PEOPLE.client, scope: 'holder', holderId, role, startsAt: NOW })
          .returning({ id: t.accessGrant.id })
        try {
          const answer = await save(julien, { phone: '+33 6 00 00 00 48' })
          if (role === 'viewer') {
            expect(value(answer)).toMatchObject({ phone: '+33600000048' })
            expect((await line(julien))?.notInvited).not.toBeNull()
          } else {
            expect(refusal(answer)).toMatchObject({ status: 409, current: 'has_account' })
          }
        } finally {
          await kit.db.delete(t.accessGrant).where(eq(t.accessGrant.id, grant?.id ?? ''))
        }
      }
      // Once she signs in, only she changes it (INV-100).
      for (const g of grants) {
        await kit.db
          .update(t.accessGrant)
          .set({ revokedAt: null })
          .where(eq(t.accessGrant.id, g.id))
      }
      if (grants.length > 0) {
        expect(refusal(await save(julien, { email: mailbox('x') }))).toMatchObject({
          status: 409,
          current: 'has_account',
        })
      }
      expect(
        refusal(
          await updateClientContact(kit.db, julien, CLIENT_HOLDER, { email: mailbox('y') }, CONFIG),
        ),
      ).toMatchObject({ status: 409, current: 'has_account' })
    } finally {
      await kit.db
        .update(t.person)
        .set({ email: before?.email ?? null, phone: before?.phone ?? null })
        .where(eq(t.person.id, personId))
      await kit.db
        .update(t.invitation)
        .set({ revokedAt: at })
        .where(and(eq(t.invitation.holderId, holderId), isNull(t.invitation.revokedAt)))
      for (const g of grants) {
        await kit.db
          .update(t.accessGrant)
          .set({ revokedAt: null })
          .where(eq(t.accessGrant.id, g.id))
      }
      await kit.db
        .update(t.investorFile)
        .set({ status: file.status })
        .where(eq(t.investorFile.id, file.id))
    }
  })
})

describe('PAR-21, « Inviter … » whatever is due (D2 v181 state 17)', () => {
  it('proposes the text the file calls for, and invites when nothing is due', async () => {
    const at = new Date('2027-03-01T09:00:00.000Z')
    const julien = await kit.as(PEOPLE.adviser, 'partner', at)
    const holderId = seedId('holder', 'client-ravier')
    const file = await fileOf(holderId)
    const [kept] = await kit.db
      .select({
        status: t.investorFile.status,
        next: t.investorFile.nextReviewAt,
        sentAt: t.investorFile.sentToHolderAt,
        sentBy: t.investorFile.sentBy,
      })
      .from(t.investorFile)
      .where(eq(t.investorFile.id, file.id))
    const current = and(eq(t.fileBlock.investorFileId, file.id), isNull(t.fileBlock.supersededAt))
    const blocks = await kit.db
      .select({
        id: t.fileBlock.id,
        validUntil: t.fileBlock.validUntil,
        source: t.fileBlock.source,
      })
      .from(t.fileBlock)
      .where(current)
    expect(blocks.length).toBeGreaterThan(0)
    const grants = await kit.db
      .update(t.accessGrant)
      .set({ revokedAt: new Date('2027-02-28T00:00:00Z') })
      .where(and(eq(t.accessGrant.holderId, holderId), isNull(t.accessGrant.revokedAt)))
      .returning({ id: t.accessGrant.id })
    // Her invitations still open are set aside, and given back after.
    const open = await kit.db
      .update(t.invitation)
      .set({ revokedAt: at })
      .where(and(eq(t.invitation.holderId, holderId), isNull(t.invitation.revokedAt)))
      .returning({ id: t.invitation.id })
    const set = (v: Partial<typeof t.investorFile.$inferInsert>) =>
      kit.db.update(t.investorFile).set(v).where(eq(t.investorFile.id, file.id))
    const invite = async () =>
      value(await getClientContact(kit.db, julien.rights, holderId, at)).invite
    try {
      // Approved, its review and every block far off: nothing due, the 17 b text.
      await set({
        status: 'approved',
        nextReviewAt: '2031-01-01',
        sentToHolderAt: null,
        sentBy: null,
      })
      await kit.db.update(t.fileBlock).set({ validUntil: '2031-01-01' }).where(current)
      expect(await invite()).toBe('open')
      // A block falling due within 90 days, as PAR-26 counts it: an update.
      await kit.db
        .update(t.fileBlock)
        .set({ validUntil: '2027-04-15' })
        .where(eq(t.fileBlock.id, blocks[0]?.id as string))
      expect(await invite()).toBe('update')
      await kit.db.update(t.fileBlock).set({ validUntil: '2031-01-01' }).where(current)
      for (const status of ['update_due', 'restricted', 'info_requested'] as const) {
        await set({ status })
        expect(await invite()).toBe('update')
      }
      for (const status of ['submitted', 'in_review'] as const) {
        await set({ status })
        expect(await invite()).toBe('open')
      }
      // A file compliance rejected: no space to open for it, and the write refuses it too.
      await set({ status: 'rejected' })
      expect(await invite()).toBe(null)
      expect(refusal(await inviteForUpdate(kit.db, julien, holderId, {}, CONFIG))).toMatchObject({
        status: 409,
        current: 'rejected',
      })
      // A draft only the client fills (PAR-22 « Inviter le client à remplir »), then one the
      // adviser filled, or sent, for the client to confirm.
      await set({ status: 'draft' })
      await kit.db.update(t.fileBlock).set({ source: 'holder' }).where(current)
      expect(await invite()).toBe('fill')
      // What the platform read (a registry, the screening) is no one's entry for her.
      await kit.db
        .update(t.fileBlock)
        .set({ source: 'registry' })
        .where(eq(t.fileBlock.id, blocks[0]?.id as string))
      await kit.db
        .update(t.fileBlock)
        .set({ source: 'screening' })
        .where(eq(t.fileBlock.id, blocks[1]?.id as string))
      expect(await invite()).toBe('fill')
      await kit.db
        .update(t.fileBlock)
        .set({ source: 'adviser_on_behalf' })
        .where(eq(t.fileBlock.id, blocks[0]?.id as string))
      expect(await invite()).toBe('confirm')
      await kit.db.update(t.fileBlock).set({ source: 'holder' }).where(current)
      await set({ sentToHolderAt: at, sentBy: PEOPLE.adviser })
      expect(await invite()).toBe('confirm')
      // Nothing due: the invitation goes all the same, and the block then reads it.
      await set({ status: 'approved', sentToHolderAt: null, sentBy: null })
      const sent = value(
        await inviteForUpdate(kit.db, julien, holderId, { message: 'Bonjour' }, CONFIG),
      )
      expect(typeof sent.invitationId).toBe('string')
      expect(value(await getClientContact(kit.db, julien.rights, holderId, at))).toMatchObject({
        space: 'invited',
        invite: 'open',
      })
      expect(refusal(await inviteForUpdate(kit.db, julien, holderId, {}, CONFIG))).toMatchObject({
        status: 409,
        current: 'invited',
      })
      // « Modifier » saved as it opened: her phone sent back without its spaces is no change,
      // neither written nor recorded.
      const [me] = await kit.db
        .select({ email: t.person.email, phone: t.person.phone })
        .from(t.person)
        .innerJoin(t.holder, eq(t.holder.personId, t.person.id))
        .where(eq(t.holder.id, holderId))
      expect(me?.phone?.includes(' ')).toBe(true)
      const changes = () =>
        kit.db
          .select({ id: t.timelineEvent.id })
          .from(t.timelineEvent)
          .where(
            and(
              eq(t.timelineEvent.subjectId, holderId),
              eq(t.timelineEvent.action, 'holder.contact_changed'),
            ),
          )
      const before = (await changes()).length
      const phone = me?.phone?.replace(/\s/g, '') ?? ''
      expect(
        value(
          await updateClientContact(kit.db, julien, holderId, { email: me?.email, phone }, CONFIG),
        ),
      ).toEqual({ email: me?.email, phone: me?.phone })
      expect((await changes()).length).toBe(before)
    } finally {
      await kit.db
        .update(t.invitation)
        .set({ revokedAt: at })
        .where(and(eq(t.invitation.holderId, holderId), isNull(t.invitation.revokedAt)))
      for (const i of open) {
        await kit.db.update(t.invitation).set({ revokedAt: null }).where(eq(t.invitation.id, i.id))
      }
      for (const b of blocks) {
        await kit.db
          .update(t.fileBlock)
          .set({ validUntil: b.validUntil, source: b.source })
          .where(eq(t.fileBlock.id, b.id))
      }
      await set({
        status: kept?.status ?? 'approved',
        nextReviewAt: kept?.next ?? null,
        sentToHolderAt: kept?.sentAt ?? null,
        sentBy: kept?.sentBy ?? null,
      })
      for (const g of grants) {
        await kit.db
          .update(t.accessGrant)
          .set({ revokedAt: null })
          .where(eq(t.accessGrant.id, g.id))
      }
    }
  })
})
