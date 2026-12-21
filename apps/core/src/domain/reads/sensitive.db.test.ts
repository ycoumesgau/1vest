import { and, eq, inArray, isNull } from 'drizzle-orm'
import { afterAll, beforeAll, describe, expect, it } from 'vitest'
import * as t from '../db/schema'
import { listOrderRequirements } from '../files/requirements'
import type { ScreeningProvider } from '../files/screening'
import { approveFile, decideHit, decideRequirement } from '../files/service'
import { shareClassId } from '../seed/funds'
import { seedId } from '../seed/ids'
import { type Kit, openKit, PEOPLE, submitByHolder, value } from '../test-kit'
import { getFile, shownSavedBlock, timeline } from './index'

/**
 * What only compliance reads of an investor file (back-office PRD, client page: "The vigilance
 * level, the risk reasons and the screening results are visible to compliance only. Other roles
 * see « Dossier validé » or not."): the level itself, and the fields and lines that tell it. A
 * second look exists only at the enhanced level; the screening lines of the file's history name
 * the hits; the rule that asked an item names the level. Not hidden, as specified (#20): the
 * next review date, and the items asked at the enhanced level only, which the middle office
 * decides.
 */
let kit: Kit
const FILE = seedId('investor_file', 'client-1')
const VCE3_A = shareClassId('onevest-capital-europe-3', 'A')
const hit = (entity: string): ScreeningProvider => ({
  name: 'test',
  match: async () => [
    { providerEntityId: entity, name: 'Homonyme', scoreBp: 8100, topics: ['role.pep'] },
  ],
})
const HIT = hit('Q-test')
// A second entity: one already raised on the subject is not raised again.
const HIT_2 = hit('Q-test-2')
const COMPLIANCE_ONLY_LINES = [
  'file.screened',
  'screening.cleared',
  'screening.confirmed',
  'file.vigilance_raised',
  'file.first_approval',
  'file.review_reopened',
]

const readers = async () => ({
  client: await kit.rights(PEOPLE.client, 'investor'),
  adviser: await kit.rights(PEOPLE.adviser, 'partner'),
  middle: await kit.rights(PEOPLE.middle, 'backoffice'),
  compliance: await kit.rights(PEOPLE.compliance, 'backoffice'),
})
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

describe('what tells the vigilance level of a file', () => {
  it('the second look is read by compliance only', async () => {
    await kit.db
      .update(t.investorFile)
      .set({
        status: 'approved',
        vigilanceLevel: 'enhanced',
        approvedBy: PEOPLE.compliance,
        secondLookBy: PEOPLE.compliance2,
        secondLookAt: new Date(),
      })
      .where(eq(t.investorFile.id, FILE))
    const r = await readers()
    for (const rights of [r.client, r.adviser, r.middle]) {
      const read = value(await getFile(kit.db, rights, FILE)) as Record<string, unknown>
      expect(
        ['secondLookBy', 'secondLookAt', 'vigilanceLevel'].filter((f) => f in read),
        rights.audience,
      ).toEqual([])
      expect(read.status).toBe('approved')
    }
    const read = value(await getFile(kit.db, r.compliance, FILE)) as Record<string, unknown>
    expect(read.secondLookBy).toBe(PEOPLE.compliance2)
    expect(read.vigilanceLevel).toBe('enhanced')
  })

  it('the rule that asked an item of an order is read by compliance only', async () => {
    const order = await kit.advisedToSigned({ shareClassId: VCE3_A, amount: 2_500_000 })
    const rule = async (userId: string) =>
      value(
        await listOrderRequirements(kit.db, await kit.rights(userId, 'backoffice'), order.id),
      ).map((i) => i.ruleCode)
    expect((await rule(PEOPLE.compliance)).includes('order.enhanced')).toBe(true)
    expect(await rule(PEOPLE.middle)).toEqual((await rule(PEOPLE.middle)).map(() => null))
    expect((await rule(PEOPLE.middle)).length).toBeGreaterThan(0)
    expect(await rule(PEOPLE.sales)).toEqual((await rule(PEOPLE.sales)).map(() => null))
    expect((await rule(PEOPLE.sales)).length).toBeGreaterThan(0)
  })

  it('the screening lines of the history are read by compliance only', async () => {
    // A review at the enhanced level, with a possible match confirmed, a first approval, then
    // a match confirmed on the approved file, which reopens its review.
    await kit.db
      .update(t.investorFile)
      .set({
        status: 'update_due',
        vigilanceLevel: 'standard',
        approvedBy: null,
        secondLookBy: null,
        secondLookAt: null,
      })
      .where(eq(t.investorFile.id, FILE))
    value(await submitByHolder(kit.db, await kit.client(), FILE, HIT))
    const pending = () =>
      kit.db
        .select({ id: t.screeningHit.id })
        .from(t.screeningHit)
        .innerJoin(t.screeningRun, eq(t.screeningRun.id, t.screeningHit.runId))
        .where(and(eq(t.screeningRun.investorFileId, FILE), eq(t.screeningHit.decision, 'pending')))
    // A first possible match, cleared as a namesake; then a second run, its match confirmed.
    for (const hit of await pending()) {
      value(await decideHit(kit.db, await kit.compliance(), hit.id, 'cleared', 'Homonyme'))
    }
    await kit.db
      .update(t.investorFile)
      .set({ status: 'update_due' })
      .where(eq(t.investorFile.id, FILE))
    value(await submitByHolder(kit.db, await kit.client(), FILE, HIT_2))
    for (const hit of await pending()) {
      value(
        await decideHit(
          kit.db,
          await kit.compliance(),
          hit.id,
          'confirmed',
          'Mandat public confirmé',
        ),
      )
    }
    await waiveOpenItems()
    value(await approveFile(kit.db, await kit.compliance(), FILE))
    // Between the two approvals the file is still in review: the first one, which exists only
    // at the enhanced level, is read by compliance alone.
    for (const rights of [await readers()].flatMap((r) => [r.client, r.adviser, r.middle])) {
      const read = value(await getFile(kit.db, rights, FILE)) as Record<string, unknown>
      expect(read.status).toBe('in_review')
      expect(
        ['approvedBy', 'approvedAt'].filter((f) => f in read),
        rights.audience,
      ).toEqual([])
    }
    const between = value(await getFile(kit.db, (await readers()).compliance, FILE))
    expect((between as Record<string, unknown>).approvedBy).toBe(PEOPLE.compliance)
    value(await approveFile(kit.db, await kit.as(PEOPLE.compliance2, 'backoffice'), FILE))
    // Once approved, who approved is read with the file: the user of the history's line
    // `file.approved`, so that the two never differ at the enhanced level.
    const approved = value(await getFile(kit.db, (await readers()).middle, FILE))
    expect((approved as Record<string, unknown>).approvedBy).toBe(PEOPLE.compliance2)
    // Who approved stays read while the approval stands: restricted, or due for an update.
    for (const status of ['restricted', 'update_due'] as const) {
      await kit.db.update(t.investorFile).set({ status }).where(eq(t.investorFile.id, FILE))
      const later = value(await getFile(kit.db, (await readers()).middle, FILE))
      expect((later as Record<string, unknown>).approvedBy, status).toBe(PEOPLE.compliance2)
    }
    // A new run on the approved file, its hit confirmed: the review reopens.
    value(await submitByHolder(kit.db, await kit.client(), FILE, hit('Q-test-3')))
    await kit.db
      .update(t.investorFile)
      .set({ status: 'approved' })
      .where(eq(t.investorFile.id, FILE))
    for (const hit of await pending()) {
      value(await decideHit(kit.db, await kit.compliance(), hit.id, 'confirmed', 'Second mandat'))
    }
    const r = await readers()
    const subject = { kind: 'investor_file' as const, id: FILE }
    const all = value(await timeline(kit.db, r.compliance, subject))
    for (const action of COMPLIANCE_ONLY_LINES) {
      expect(
        all.some((l) => l.action === action),
        `compliance reads ${action}`,
      ).toBe(true)
    }
    const middle = value(await timeline(kit.db, r.middle, subject))
    expect(middle.filter((l) => COMPLIANCE_ONLY_LINES.includes(l.action))).toEqual([])
    // The rest of the history, as before.
    expect(middle.some((l) => l.action === 'file.update_submitted')).toBe(true)
    expect(middle.some((l) => l.action === 'file.approved')).toBe(true)
    for (const rights of [r.client, r.adviser]) {
      const lines = value(await timeline(kit.db, rights, subject))
      expect(lines.filter((l) => COMPLIANCE_ONLY_LINES.includes(l.action))).toEqual([])
    }
  })
})

describe("a created account's contact (issue #160, point 8)", () => {
  it('shows staff nothing before the « @ » of an outside address, nor the phone but two digits', async () => {
    const MAILBOX = 'demo.mailbox@example.test'
    const [block] = await kit.db
      .select()
      .from(t.fileBlock)
      .where(and(eq(t.fileBlock.investorFileId, FILE), eq(t.fileBlock.kind, 'contact')))
    if (!block) throw new Error('no contact block')
    const contact = (read: Record<string, unknown>) =>
      (read.blocks as { kind: string; data: Record<string, unknown> }[]).find(
        (b) => b.kind === 'contact',
      )?.data
    const r = await readers()
    // The demo's own persona, invented: in clear for staff.
    const persona = contact(value(await getFile(kit.db, r.middle, FILE, MAILBOX)))
    expect(String(persona?.email).startsWith('demo.mailbox+')).toBe(true)
    await kit.db
      .update(t.fileBlock)
      .set({ data: { ...block.data, email: 'jane.roe@example.org', phone: '+33 6 12 34 56 78' } })
      .where(eq(t.fileBlock.id, block.id))
    try {
      for (const staff of [r.middle, r.compliance]) {
        const shown = contact(value(await getFile(kit.db, staff, FILE, MAILBOX)))
        expect([shown?.email, shown?.phone]).toEqual(['•••@example.org', '•••78'])
      }
      // The account's owner reads their own details.
      const own = contact(value(await getFile(kit.db, r.client, FILE, MAILBOX)))
      expect([own?.email, own?.phone]).toEqual(['jane.roe@example.org', '+33 6 12 34 56 78'])
      // A block just written is answered as the read shows it.
      const [written] = await kit.db.select().from(t.fileBlock).where(eq(t.fileBlock.id, block.id))
      if (!written) throw new Error('no contact block')
      const answered = (await shownSavedBlock(kit.db, r.middle, written, MAILBOX)).data
      expect([answered.email, answered.phone]).toEqual(['•••@example.org', '•••78'])
      expect((await shownSavedBlock(kit.db, r.client, written, MAILBOX)).data.phone).toBe(
        '+33 6 12 34 56 78',
      )
    } finally {
      await kit.db.update(t.fileBlock).set({ data: block.data }).where(eq(t.fileBlock.id, block.id))
    }
  })

  // Last of the file: the client is marked born of the sign-up for good (the timeline is append-only).
  it('masks the phone of an account born of the sign-up, even at a demo alias', async () => {
    const MAILBOX = 'demo.mailbox@example.test'
    const [block] = await kit.db
      .select()
      .from(t.fileBlock)
      .where(and(eq(t.fileBlock.investorFileId, FILE), eq(t.fileBlock.kind, 'contact')))
    if (!block) throw new Error('no contact block')
    const contact = (read: Record<string, unknown>) =>
      (read.blocks as { kind: string; data: Record<string, unknown> }[]).find(
        (b) => b.kind === 'contact',
      )?.data
    const r = await readers()
    await kit.db
      .update(t.fileBlock)
      .set({ data: { ...block.data, phone: '+33 6 12 34 56 78' } })
      .where(eq(t.fileBlock.id, block.id))
    try {
      const before = contact(value(await getFile(kit.db, r.middle, FILE, MAILBOX)))
      expect(before?.phone).toBe('+33 6 12 34 56 78')
      await kit.db.insert(t.timelineEvent).values({
        subjectType: 'user',
        subjectId: PEOPLE.client,
        actorUserId: PEOPLE.client,
        source: 'in_app',
        action: 'auth.account_created',
        after: { by: 'sign_up' },
        visibleToClient: 'no',
        occurredAt: new Date(),
      })
      const alias = (block.data as Record<string, unknown>).email
      for (const staff of [r.middle, r.compliance]) {
        const shown = contact(value(await getFile(kit.db, staff, FILE, MAILBOX)))
        expect([shown?.email, shown?.phone]).toEqual([alias, '•••78'])
      }
      // By either tie: the holder's own person, or a live grant on it.
      const phoneShown = async () =>
        contact(value(await getFile(kit.db, r.middle, FILE, MAILBOX)))?.phone
      const revoked = await kit.db
        .update(t.accessGrant)
        .set({ revokedAt: new Date() })
        .where(and(eq(t.accessGrant.userId, PEOPLE.client), isNull(t.accessGrant.revokedAt)))
        .returning({ id: t.accessGrant.id })
      try {
        expect([revoked.length > 0, await phoneShown()]).toEqual([true, '•••78'])
      } finally {
        await kit.db
          .update(t.accessGrant)
          .set({ revokedAt: null })
          .where(
            inArray(
              t.accessGrant.id,
              revoked.map((g) => g.id),
            ),
          )
      }
      const [user] = await kit.db
        .select({ personId: t.appUser.personId })
        .from(t.appUser)
        .where(eq(t.appUser.id, PEOPLE.client))
      await kit.db.update(t.appUser).set({ personId: null }).where(eq(t.appUser.id, PEOPLE.client))
      try {
        expect(await phoneShown()).toBe('•••78')
      } finally {
        await kit.db
          .update(t.appUser)
          .set({ personId: user?.personId ?? null })
          .where(eq(t.appUser.id, PEOPLE.client))
      }
      const own = contact(value(await getFile(kit.db, r.client, FILE, MAILBOX)))
      expect(own?.phone).toBe('+33 6 12 34 56 78')
    } finally {
      await kit.db.update(t.fileBlock).set({ data: block.data }).where(eq(t.fileBlock.id, block.id))
    }
  })
})
