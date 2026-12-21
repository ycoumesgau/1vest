import { and, eq, inArray } from 'drizzle-orm'
import { afterAll, beforeAll, describe, expect, it } from 'vitest'
import * as t from '../db/schema'
import { answerRequest } from '../requests/service'
import { seedId } from '../seed/ids'
import {
  CLIENT_HOLDER,
  type Kit,
  openKit,
  PEOPLE,
  refusal,
  submitByHolder,
  value,
} from '../test-kit'
import { confirmUnchanged } from './reviews'
import { approveFile, decideRequirement, requestFileInfo } from './service'

/**
 * An approved file that returns to review is approved again from the start (foundations 6.3 and
 * 8.1): the approvals of the earlier review do not count for the new one. At the enhanced level
 * two compliance users approve again; at the standard level whoever approved before may approve
 * the update.
 */
let kit: Kit
const FILE = seedId('investor_file', 'client-1')
const compliance2 = () => kit.as(PEOPLE.compliance2, 'backoffice')

const file = async () => {
  const [row] = await kit.db.select().from(t.investorFile).where(eq(t.investorFile.id, FILE))
  return row as typeof t.investorFile.$inferSelect
}
/** The file as approved in an earlier review, now due for its update. */
const dueForUpdate = (vigilanceLevel: 'standard' | 'enhanced') =>
  kit.db
    .update(t.investorFile)
    .set({
      status: 'update_due',
      vigilanceLevel,
      approvedBy: PEOPLE.compliance,
      approvedAt: new Date('2024-01-10T09:00:00Z'),
      secondLookBy: vigilanceLevel === 'enhanced' ? PEOPLE.compliance2 : null,
      secondLookAt: vigilanceLevel === 'enhanced' ? new Date('2024-01-11T09:00:00Z') : null,
    })
    .where(eq(t.investorFile.id, FILE))
async function waiveOpenItems() {
  const open = await kit.db
    .select({ id: t.requirement.id, status: t.requirement.status })
    .from(t.requirement)
    .where(
      and(
        eq(t.requirement.investorFileId, FILE),
        inArray(t.requirement.status, ['requested', 'received']),
      ),
    )
  // An item her file's pieces already answer (#920: the seed files them) is accepted; the rest
  // is waived.
  for (const r of open)
    value(
      r.status === 'received'
        ? await decideRequirement(kit.db, await kit.compliance(), r.id, 'accept')
        : await decideRequirement(kit.db, await kit.compliance(), r.id, 'waive', 'Reçu'),
    )
}

beforeAll(async () => {
  kit = await openKit()
}, 180_000)
afterAll(async () => kit?.close())

describe('the review of an update', () => {
  it('starts with no approval, when the holder submits changes', async () => {
    await dueForUpdate('enhanced')
    value(await submitByHolder(kit.db, await kit.client(), FILE))
    const reviewed = await file()
    expect(reviewed.status).toBe('in_review')
    expect([reviewed.approvedBy, reviewed.approvedAt]).toEqual([null, null])
    expect([reviewed.secondLookBy, reviewed.secondLookAt]).toEqual([null, null])
  })

  it('starts with no approval, when the holder confirms nothing has changed', async () => {
    await dueForUpdate('enhanced')
    value(await confirmUnchanged(kit.db, await kit.client(), FILE))
    const reviewed = await file()
    expect(reviewed.status).toBe('in_review')
    expect([reviewed.approvedBy, reviewed.secondLookBy]).toEqual([null, null])
  })

  it('starts with no approval, when the update comes after a restriction', async () => {
    await dueForUpdate('enhanced')
    await kit.db
      .update(t.investorFile)
      .set({ status: 'restricted' })
      .where(eq(t.investorFile.id, FILE))
    value(await submitByHolder(kit.db, await kit.client(), FILE))
    const reviewed = await file()
    expect(reviewed.status).toBe('in_review')
    expect([reviewed.approvedBy, reviewed.secondLookBy]).toEqual([null, null])
  })

  it('at the enhanced level, needs two compliance users again', async () => {
    await dueForUpdate('enhanced')
    value(await confirmUnchanged(kit.db, await kit.client(), FILE))
    await waiveOpenItems()
    // The second-look user of the earlier review, alone: a first approval, not the approval.
    // The grid proposes standard: the enhanced level kept says why (BO-41, principle 4).
    const first = value(
      await approveFile(kit.db, await compliance2(), FILE, { reason: 'Renforcée maintenue' }),
    )
    expect(first.status).toBe('in_review')
    expect(first.approvedBy).toBe(PEOPLE.compliance2)
    // The same user cannot do both.
    expect(refusal(await approveFile(kit.db, await compliance2(), FILE))).toMatchObject({
      status: 403,
    })
    const second = value(await approveFile(kit.db, await kit.compliance(), FILE))
    expect(second.status).toBe('approved')
    expect(second.secondLookBy).toBe(PEOPLE.compliance)
  })

  it('at the standard level, the user who approved before approves the update', async () => {
    await dueForUpdate('standard')
    value(await submitByHolder(kit.db, await kit.client(), FILE))
    await waiveOpenItems()
    // A reader of the holder does not read the file: it is not told of its approval (N4).
    const viewer = '00000000-0000-4000-8000-000000000002'
    await kit.db.insert(t.appUser).values({
      id: viewer,
      email: 'viewer-file@example.test',
      audience: 'investor',
      displayName: 'Lecteur de démonstration',
    })
    await kit.db.insert(t.accessGrant).values({
      userId: viewer,
      scope: 'holder',
      holderId: CLIENT_HOLDER,
      role: 'viewer',
      startsAt: new Date(Date.now() - 60_000),
    })
    const approved = value(await approveFile(kit.db, await kit.compliance(), FILE))
    expect(approved.status).toBe('approved')
    expect(approved.approvedBy).toBe(PEOPLE.compliance)
    expect(approved.approvedAt?.getTime()).toBeGreaterThan(Date.parse('2026-01-01'))
    const told = async (userId: string) =>
      (
        await kit.db
          .select({ code: t.notification.code })
          .from(t.notification)
          .where(
            and(eq(t.notification.subjectId, FILE), eq(t.notification.recipientUserId, userId)),
          )
      ).map((n) => n.code)
    expect((await told(PEOPLE.client)).includes('N4')).toBe(true)
    expect(await told(viewer)).toEqual([])
  })
})

describe('a request of compliance on an approved file (S-A, step 9)', () => {
  it('reopens its review: approved again from the start once answered', async () => {
    await kit.db
      .update(t.investorFile)
      .set({
        status: 'approved',
        vigilanceLevel: 'standard',
        approvedBy: PEOPLE.compliance,
        approvedAt: new Date('2026-10-01T09:00:00Z'),
      })
      .where(eq(t.investorFile.id, FILE))
    const asked = value(
      await requestFileInfo(kit.db, await kit.compliance(), FILE, {
        subject: 'Justificatif de domicile de moins de trois mois',
      }),
    )
    expect([asked.status, asked.approvedBy, asked.approvedAt]).toEqual([
      'info_requested',
      null,
      null,
    ])
    const lines = (
      await kit.db
        .select({ action: t.timelineEvent.action, client: t.timelineEvent.visibleToClient })
        .from(t.timelineEvent)
        .where(eq(t.timelineEvent.subjectId, FILE))
        .orderBy(t.timelineEvent.seq)
    ).map((l) => [l.action, l.client])
    // The reopening is staff's, as a reopening by a match (auth ADR); the holder reads the request.
    expect(lines.slice(-2)).toEqual([
      ['file.review_reopened', 'no'],
      ['file.info_requested', 'yes'],
    ])
    const tasks = await kit.db
      .select({ kind: t.task.kind })
      .from(t.task)
      .where(and(eq(t.task.investorFileId, FILE), eq(t.task.status, 'open')))
    expect(tasks.some((x) => x.kind === 'review_file')).toBe(true)
    // The holder answers: the file is back in review, and compliance approves it again.
    const [request] = await kit.db
      .select({ id: t.request.id })
      .from(t.request)
      .where(and(eq(t.request.investorFileId, FILE), eq(t.request.status, 'open')))
    value(
      await answerRequest(kit.db, await kit.client(), request?.id as string, {
        body: 'Voici le justificatif.',
      }),
    )
    expect((await file()).status).toBe('in_review')
    await waiveOpenItems()
    const again = value(await approveFile(kit.db, await kit.compliance(), FILE))
    expect([again.status, again.approvedBy]).toEqual(['approved', PEOPLE.compliance])
    expect(again.approvedAt?.getTime()).toBeGreaterThan(Date.parse('2026-11-01'))
  })

  it('reopens a file approved whose update is due', async () => {
    await dueForUpdate('standard')
    const asked = value(
      await requestFileInfo(kit.db, await kit.compliance(), FILE, { subject: 'Pièce' }),
    )
    expect([asked.status, asked.approvedBy]).toEqual(['info_requested', null])
  })

  it('is still refused on a file that is not under review or approved', async () => {
    for (const status of ['draft', 'submitted', 'restricted'] as const) {
      await kit.db.update(t.investorFile).set({ status }).where(eq(t.investorFile.id, FILE))
      expect(
        refusal(await requestFileInfo(kit.db, await kit.compliance(), FILE, { subject: 'Pièce' })),
      ).toMatchObject({ error: 'wrong_status', current: status })
    }
  })
})
