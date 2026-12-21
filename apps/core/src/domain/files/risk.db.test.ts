import { and, desc, eq, isNull } from 'drizzle-orm'
import { afterAll, beforeAll, describe, expect, it } from 'vitest'
import * as t from '../db/schema'
import { getFile, timeline } from '../reads/index'
import { seedId } from '../seed/ids'
import { CLIENT_HOLDER, type Kit, openKit, PEOPLE, value } from '../test-kit'
import { record } from '../write'
import { saveBlock } from './blocks'
import { getRisk, RISK_COUNTRIES_DEFAULT, RISK_COUNTRIES_PARAMETER, type RiskRead } from './risk'
import { approveFile, decideRequirement, escalateFile, escalation, NO_APPROVAL } from './service'

/**
 * BO-41 « Risque » and « Décision » (back-office PRD, BO-41; D3 v150 `BO-41-decision`, v181
 * `BO-41-mise-a-jour-decision`): the grid's factors read from the file, the level it proposes,
 * the level compliance keeps with its reason, « Escalader ».
 */
const refusal = <T>(o: { ok: true; value: T } | { ok: false; status: number }) =>
  o.ok ? 200 : o.status
let kit: Kit
let fileId: string
const at = new Date('2026-11-12T10:00:00Z')

beforeAll(async () => {
  kit = await openKit()
  const [file] = await kit.db
    .select({ id: t.investorFile.id })
    .from(t.investorFile)
    .where(and(eq(t.investorFile.holderId, CLIENT_HOLDER), eq(t.investorFile.isCurrent, 'yes')))
  fileId = file?.id as string
}, 180_000)
afterAll(async () => kit?.close())

const block = async (kind: (typeof t.fileBlockKind.enumValues)[number]) => {
  const [row] = await kit.db
    .select()
    .from(t.fileBlock)
    .where(
      and(
        eq(t.fileBlock.investorFileId, fileId),
        eq(t.fileBlock.kind, kind),
        isNull(t.fileBlock.supersededAt),
      ),
    )
  return row as typeof t.fileBlock.$inferSelect
}
const risk = async (who = PEOPLE.compliance) =>
  getRisk(kit.db, (await kit.as(who, 'backoffice', at)).rights, fileId)
const grid = async () => value(await risk()) as RiskRead
const factor = (r: Pick<RiskRead, 'factors'>, code: string) =>
  r.factors.find((f) => f.code === code) as RiskRead['factors'][number]
const setParameter = async (key: string, v: unknown) =>
  kit.db
    .insert(t.parameter)
    .values({ key, value: v })
    .onConflictDoUpdate({ target: t.parameter.key, set: { value: v } })
const reviewing = () =>
  kit.db
    .update(t.investorFile)
    .set({
      status: 'in_review',
      approvedBy: null,
      approvedAt: null,
      secondLookBy: null,
      secondLookAt: null,
      vigilanceLevel: 'standard',
    })
    .where(eq(t.investorFile.id, fileId))

describe('the grid of a person’s file', () => {
  it('reads the five factors of the PRD, compliance only', async () => {
    const r = await grid()
    expect(r.factors.map((f) => f.code)).toEqual([
      'pep',
      'screening',
      'country',
      'sector',
      'payer_amount',
    ])
    expect(r.factors.map((f) => f.effect)).toEqual([
      'enhanced',
      'enhanced_escalation',
      'enhanced',
      'one_up',
      'one_up',
    ])
    expect(r.proposed).toBe('standard')
    expect(r.before).toBeNull()
    expect(Object.keys(r.nextReview).sort()).toEqual(['enhanced', 'simplified', 'standard'])
    expect(factor(r, 'country').origin).toMatchObject({ kind: 'country', residence: 'FR' })
    // « Jamais montré au client »: not the middle office's, nor the adviser's, nor hers.
    expect(refusal(await risk(PEOPLE.middle))).toBe(404)
    const adviser = await kit.as(PEOPLE.adviser, 'partner', at)
    expect(refusal(await getRisk(kit.db, adviser.rights, fileId))).toBe(404)
  })

  it('raises the sector at risk one level, and a country on the list to enhanced', async () => {
    const wealth = await block('wealth_and_source_of_funds')
    const sector = (s: unknown) =>
      kit.db
        .update(t.fileBlock)
        .set({ data: { ...wealth.data, sector: s } })
        .where(eq(t.fileBlock.id, wealth.id))
    await sector('gambling')
    let r = await grid()
    expect([factor(r, 'sector').raised, r.proposed]).toEqual([true, 'enhanced'])
    await sector(wealth.data.sector)
    expect((await grid()).proposed).toBe('standard')
    // BO-94's list, not the default's: France on it raises her residence.
    await setParameter(RISK_COUNTRIES_PARAMETER, ['FR'])
    r = await grid()
    expect([factor(r, 'country').raised, r.proposed, r.escalation]).toEqual([
      true,
      'enhanced',
      false,
    ])
    // A list BO-94's check refuses is never read: the default stands.
    await setParameter(RISK_COUNTRIES_PARAMETER, ['fr'])
    expect(factor(await grid(), 'country').raised).toBe(false)
    await setParameter(RISK_COUNTRIES_PARAMETER, [...RISK_COUNTRIES_DEFAULT])
  })
})

describe('« Montant hors de proportion »', () => {
  it('weighs her orders that stand, not one refused or cancelled', async () => {
    const [order] = await kit.db
      .select({
        id: t.subscription.id,
        amount: t.subscription.amount,
        status: t.subscription.status,
        signedAt: t.subscription.signedAt,
      })
      .from(t.subscription)
      .where(eq(t.subscription.holderId, CLIENT_HOLDER))
      .limit(1)
    expect(order !== undefined).toBe(true)
    const set = (v: Partial<typeof t.subscription.$inferInsert>) =>
      kit.db
        .update(t.subscription)
        .set(v)
        .where(eq(t.subscription.id, order?.id as string))
    // A bounded band declared (« over_1m » has no top): 100 000 to 300 000 €.
    const wealth = await block('wealth_and_source_of_funds')
    const band = (b: unknown) =>
      kit.db
        .update(t.fileBlock)
        .set({ data: { ...wealth.data, netWealthBand: b } })
        .where(eq(t.fileBlock.id, wealth.id))
    await band('100k_to_300k')
    // Signed, far above any band of declared wealth: ten billion euros, in cents.
    await set({ amount: 1_000_000_000_000, signedAt: new Date('2026-11-09T10:00:00Z') })
    expect(factor(await grid(), 'payer_amount').raised).toBe(true)
    await set({ status: 'rejected' })
    expect(factor(await grid(), 'payer_amount').raised).toBe(false)
    await set({ status: 'cancelled' })
    expect(factor(await grid(), 'payer_amount').raised).toBe(false)
    await set({ amount: order?.amount, status: order?.status, signedAt: order?.signedAt })
    await band(wealth.data.netWealthBand)
  })
})

describe('« Payeur différent » and the nationality', () => {
  it('raises a payment received from another payer', async () => {
    const [order] = await kit.db
      .select({ id: t.subscription.id, signedAt: t.subscription.signedAt })
      .from(t.subscription)
      .where(eq(t.subscription.holderId, CLIENT_HOLDER))
      .limit(1)
    await kit.db
      .update(t.subscription)
      .set({ signedAt: new Date('2026-11-09T10:00:00Z') })
      .where(eq(t.subscription.id, order?.id as string))
    expect(factor(await grid(), 'payer_amount').raised).toBe(false)
    const [paid] = await kit.db
      .insert(t.payment)
      .values({
        subscriptionId: order?.id,
        direction: 'incoming',
        expectedAmount: 100,
        receivedAmount: 100,
        method: 'transfer',
        reference: 'RISK-TEST-PAYER',
        status: 'received',
        mismatchReason: 'payer',
        receivedAt: new Date('2026-11-10T10:00:00Z'),
      })
      .returning()
    expect(factor(await grid(), 'payer_amount').raised).toBe(true)
    await kit.db.delete(t.payment).where(eq(t.payment.id, paid?.id as string))
    await kit.db
      .update(t.subscription)
      .set({ signedAt: order?.signedAt ?? null })
      .where(eq(t.subscription.id, order?.id as string))
  })

  it('raises a nationality on the list, her residence apart', async () => {
    const identity = await block('identity')
    await kit.db
      .update(t.fileBlock)
      .set({ data: { ...identity.data, nationalities: ['FR', 'IR'] } })
      .where(eq(t.fileBlock.id, identity.id))
    expect(factor(await grid(), 'country').raised).toBe(true)
    await kit.db
      .update(t.fileBlock)
      .set({ data: identity.data })
      .where(eq(t.fileBlock.id, identity.id))
    expect(factor(await grid(), 'country').raised).toBe(false)
  })
})

describe('the level kept, and « Escalader »', () => {
  it('asks a reason for a level other than the proposed one, and the review follows it', async () => {
    await reviewing()
    const compliance = await kit.as(PEOPLE.compliance, 'backoffice', at)
    const unknown = await approveFile(kit.db, compliance, fileId, { level: 'lowest' })
    expect(unknown.ok ? null : (unknown as { fields?: unknown }).fields).toEqual({
      level: 'unknown',
    })
    const none = await approveFile(kit.db, compliance, fileId, { level: 'simplified' })
    expect(none.ok ? null : (none as { fields?: unknown }).fields).toEqual({ reason: 'required' })
    const blank = await approveFile(kit.db, compliance, fileId, {
      level: 'simplified',
      reason: '   ',
    })
    expect(refusal(blank)).toBe(400)
    // Refused, nothing changed: the level held stands.
    const [held] = await kit.db
      .select({ v: t.investorFile.vigilanceLevel, s: t.investorFile.status })
      .from(t.investorFile)
      .where(eq(t.investorFile.id, fileId))
    expect(held).toEqual({ v: 'standard', s: 'in_review' })
    const approved = value(
      await approveFile(kit.db, compliance, fileId, {
        level: 'simplified',
        reason: 'Client connu de longue date, patrimoine documenté',
      }),
    )
    expect(approved.status).toBe('approved')
    expect(approved.vigilanceLevel).toBe('simplified')
    // The seed's periods (BO-94): five years simplified, three standard, one enhanced.
    expect(approved.nextReviewAt).toBe('2031-11-12')
    const [line] = await kit.db
      .select()
      .from(t.timelineEvent)
      .where(
        and(
          eq(t.timelineEvent.subjectId, fileId),
          eq(t.timelineEvent.action, 'file.vigilance_kept'),
        ),
      )
      .orderBy(desc(t.timelineEvent.occurredAt))
    expect([line?.after, line?.before, line?.reason, line?.visibleToClient]).toEqual([
      { vigilance: 'simplified', proposed: 'standard' },
      { vigilance: 'standard' },
      'Client connu de longue date, patrimoine documenté',
      'no',
    ])
  })

  it('keeps the proposed level without a reason, and enhanced waits for a second look', async () => {
    await reviewing()
    const compliance = await kit.as(PEOPLE.compliance, 'backoffice', at)
    const keptLines = async () =>
      (
        await kit.db
          .select({ id: t.timelineEvent.id })
          .from(t.timelineEvent)
          .where(
            and(
              eq(t.timelineEvent.subjectId, fileId),
              eq(t.timelineEvent.action, 'file.vigilance_kept'),
            ),
          )
      ).length
    const before = await keptLines()
    const kept = value(await approveFile(kit.db, compliance, fileId, { level: 'standard' }))
    expect([kept.status, kept.vigilanceLevel]).toEqual(['approved', 'standard'])
    // The level held and the grid's: nothing kept apart, no line.
    expect(await keptLines()).toBe(before)
    await reviewing()
    const first = value(
      await approveFile(kit.db, compliance, fileId, {
        level: 'enhanced',
        reason: 'Fonds d’origine à documenter',
      }),
    )
    expect([first.status, first.vigilanceLevel, Boolean(first.approvedBy)]).toEqual([
      'in_review',
      'enhanced',
      true,
    ])
    // The second look confirms the level kept: what it sends is not read.
    const second = await kit.as(PEOPLE.compliance2, 'backoffice', at)
    const done = value(await approveFile(kit.db, second, fileId, { level: 'simplified' }))
    expect([done.status, done.vigilanceLevel, done.nextReviewAt]).toEqual([
      'approved',
      'enhanced',
      '2027-11-12',
    ])
  })

  it('records the escalation once per review, compliance only, and leaves the decision open', async () => {
    await reviewing()
    const compliance = await kit.as(PEOPLE.compliance, 'backoffice', at)
    const middle = await kit.as(PEOPLE.middle, 'backoffice', at)
    expect(refusal(await escalateFile(kit.db, middle, fileId))).toBe(403)
    expect(await escalation(kit.db, fileId)).toBeNull()
    expect(value(await escalateFile(kit.db, compliance, fileId)).status).toBe('in_review')
    expect(await escalation(kit.db, fileId)).toMatchObject({ by: PEOPLE.compliance })
    expect(refusal(await escalateFile(kit.db, compliance, fileId))).toBe(409)
    const [line] = await kit.db
      .select()
      .from(t.timelineEvent)
      .where(
        and(eq(t.timelineEvent.subjectId, fileId), eq(t.timelineEvent.action, 'file.escalated')),
      )
    expect(line?.visibleToClient).toBe('no')
    // The decision stays open: an approval after it closes the review, and its escalation.
    value(await approveFile(kit.db, compliance, fileId, { level: 'standard' }))
    expect(await escalation(kit.db, fileId)).toBeNull()
    expect(refusal(await escalateFile(kit.db, compliance, fileId))).toBe(409)
  })

  it('reads the level kept and the escalation to compliance only (auth ADR)', async () => {
    const subject = { kind: 'investor_file' as const, id: fileId }
    const lines = async (who: string) =>
      value(await timeline(kit.db, await kit.rights(who, 'backoffice'), subject)).map(
        (l) => l.action,
      )
    const all = await lines(PEOPLE.compliance)
    expect(['file.vigilance_kept', 'file.escalated'].every((a) => all.includes(a))).toBe(true)
    const middle = await lines(PEOPLE.middle)
    expect(middle.some((a) => a === 'file.vigilance_kept' || a === 'file.escalated')).toBe(false)
  })

  it('ties the reason to the grid’s proposal, not to the file’s level', async () => {
    // Her residence on the list: the grid proposes enhanced, the file holds standard.
    await setParameter(RISK_COUNTRIES_PARAMETER, ['FR'])
    await reviewing()
    const compliance = await kit.as(PEOPLE.compliance, 'backoffice', at)
    const same = await approveFile(kit.db, compliance, fileId, { level: 'standard' })
    expect(same.ok ? null : (same as { fields?: unknown }).fields).toEqual({ reason: 'required' })
    const none = await approveFile(kit.db, compliance, fileId)
    expect(none.ok ? null : (none as { fields?: unknown }).fields).toEqual({ reason: 'required' })
    await setParameter(RISK_COUNTRIES_PARAMETER, [...RISK_COUNTRIES_DEFAULT])
  })

  it('reads no grid for an entity’s file, BO-42’s', async () => {
    const entity = seedId('investor_file', 'lp3-entity')
    const read = await getRisk(
      kit.db,
      (await kit.as(PEOPLE.compliance, 'backoffice', at)).rights,
      entity,
    )
    expect(refusal(read)).toBe(404)
  })

  it('gives a file that holds no level the grid’s, sent none', async () => {
    await reviewing()
    await kit.db
      .update(t.investorFile)
      .set({ vigilanceLevel: null })
      .where(eq(t.investorFile.id, fileId))
    const compliance = await kit.as(PEOPLE.compliance, 'backoffice', at)
    const done = value(await approveFile(kit.db, compliance, fileId))
    expect([done.status, done.vigilanceLevel]).toEqual(['approved', 'standard'])
  })

  it('asks a second person to keep a level below an enhanced proposal (principle 5)', async () => {
    await setParameter(RISK_COUNTRIES_PARAMETER, ['FR'])
    await reviewing()
    const compliance = await kit.as(PEOPLE.compliance, 'backoffice', at)
    const first = value(
      await approveFile(kit.db, compliance, fileId, {
        level: 'standard',
        reason: 'Résidence ancienne, patrimoine documenté',
      }),
    )
    expect([first.status, first.vigilanceLevel, first.approvedBy]).toEqual([
      'in_review',
      'standard',
      PEOPLE.compliance,
    ])
    expect(refusal(await approveFile(kit.db, compliance, fileId))).toBe(403)
    const second = await kit.as(PEOPLE.compliance2, 'backoffice', at)
    const done = value(await approveFile(kit.db, second, fileId))
    expect([done.status, done.vigilanceLevel, done.secondLookBy]).toEqual([
      'approved',
      'standard',
      PEOPLE.compliance2,
    ])
    await setParameter(RISK_COUNTRIES_PARAMETER, [...RISK_COUNTRIES_DEFAULT])
  })

  it('holds the file’s level, sent no level, to the same rule', async () => {
    await reviewing()
    await kit.db
      .update(t.investorFile)
      .set({ vigilanceLevel: 'simplified' })
      .where(eq(t.investorFile.id, fileId))
    const compliance = await kit.as(PEOPLE.compliance, 'backoffice', at)
    const none = await approveFile(kit.db, compliance, fileId)
    expect(none.ok ? null : (none as { fields?: unknown }).fields).toEqual({ reason: 'required' })
    await reviewing()
    const kept = value(await approveFile(kit.db, compliance, fileId))
    expect([kept.status, kept.vigilanceLevel]).toEqual(['approved', 'standard'])
  })
})

describe('the grid of an update, before and after', () => {
  it('reads the approved file beside the update, and says what changed', async () => {
    // After this file's earlier approvals (at `at`), before the update opens.
    const approvedAt = new Date('2026-11-30T10:00:00Z')
    await kit.db
      .update(t.investorFile)
      .set({ status: 'update_due', approvedAt })
      .where(eq(t.investorFile.id, fileId))
    const line = async (
      action: string,
      before: Record<string, unknown>,
      after: Record<string, unknown>,
      when: Date,
    ) => {
      const w = await kit.as(PEOPLE.client, 'investor', when)
      await kit.db.transaction((tx) =>
        record(tx, w, {
          subjectType: 'investor_file',
          subjectId: fileId,
          holderId: CLIENT_HOLDER,
          action,
          before,
          after,
        }),
      )
    }
    // The approval the history keeps: the update's submission clears the columns (8.1).
    await line('file.approved', { status: 'in_review' }, { status: 'approved' }, approvedAt)
    await line('file.update_due', { status: 'approved' }, { status: 'update_due' }, new Date())
    const contact = await block('contact')
    const address = contact.data.address as Record<string, unknown>
    // The blocks' dates are the database's: the update opens now, after the seed.
    const client = await kit.as(PEOPLE.client, 'investor', new Date())
    value(
      await saveBlock(kit.db, client, fileId, {
        kind: 'contact',
        data: {
          ...contact.data,
          address: {
            ...address,
            line1: '12 rue Royale',
            postalCode: '1000',
            city: 'Bruxelles',
            country: 'BE',
          },
        },
      }),
    )
    await line(
      'file.confirmed_by_holder',
      { status: 'update_due' },
      { status: 'submitted' },
      new Date(Date.now() + 1000),
    )
    await kit.db
      .update(t.investorFile)
      .set({ status: 'in_review', ...NO_APPROVAL })
      .where(eq(t.investorFile.id, fileId))
    let r = await grid()
    expect(r.before?.asOf).toBe(approvedAt.toISOString())
    // « Dossier validé le » reads the same date: the columns were cleared at the submission.
    const read = value(
      await getFile(kit.db, (await kit.as(PEOPLE.compliance, 'backoffice', at)).rights, fileId),
    ) as { update?: { approvedAt?: string | null } | null }
    expect(read.update?.approvedAt).toBe(approvedAt.toISOString())
    expect(factor(r.before as Pick<RiskRead, 'factors'>, 'country').origin).toMatchObject({
      residence: 'FR',
    })
    expect(factor(r, 'country').origin).toMatchObject({ residence: 'BE' })
    expect([factor(r, 'country').changed, factor(r, 'sector').changed]).toEqual([true, false])
    // Belgium on BO-94's list: the update raises her country, the approved file did not.
    await setParameter(RISK_COUNTRIES_PARAMETER, ['BE'])
    r = await grid()
    expect([
      factor(r.before as Pick<RiskRead, 'factors'>, 'country').raised,
      factor(r, 'country').raised,
    ]).toEqual([false, true])
    expect([r.before?.proposed, r.proposed]).toEqual(['standard', 'enhanced'])
    await setParameter(RISK_COUNTRIES_PARAMETER, [...RISK_COUNTRIES_DEFAULT])

    // A match screened before the approval and confirmed after it: still to decide in « Avant ».
    const [holder] = await kit.db
      .select({ personId: t.holder.personId })
      .from(t.holder)
      .where(eq(t.holder.id, CLIENT_HOLDER))
    const [run] = await kit.db
      .insert(t.screeningRun)
      .values({
        personId: holder?.personId,
        investorFileId: fileId,
        provider: 'simulated',
        trigger: 'file_submitted',
        ranAt: new Date('2026-11-29T10:00:00Z'),
        hitCount: 1,
      })
      .returning()
    await kit.db.insert(t.screeningHit).values({
      runId: run?.id as string,
      providerEntityId: 'Q-risk-test',
      name: 'Homonyme',
      scoreBp: 8600,
      decision: 'confirmed',
      reason: 'Même mandat',
      decidedBy: PEOPLE.compliance,
      decidedAt: new Date('2026-12-01T10:00:00Z'),
    })
    r = await grid()
    const was = factor(r.before as Pick<RiskRead, 'factors'>, 'screening')
    expect([was.raised, factor(r, 'screening').raised, factor(r, 'screening').changed]).toEqual([
      false,
      true,
      true,
    ])
    // The update's own first approval, at the enhanced level: « Avant » keeps its date.
    const open = await kit.db
      .select({ id: t.requirement.id })
      .from(t.requirement)
      .where(and(eq(t.requirement.investorFileId, fileId), eq(t.requirement.status, 'requested')))
    for (const q of open) {
      value(await decideRequirement(kit.db, await kit.compliance(), q.id, 'waive', 'Reçu'))
    }
    const compliance = await kit.as(PEOPLE.compliance, 'backoffice', new Date())
    const first = value(await approveFile(kit.db, compliance, fileId, { level: 'enhanced' }))
    expect([first.status, Boolean(first.approvedAt)]).toEqual(['in_review', true])
    expect((await grid()).before?.asOf).toBe(approvedAt.toISOString())
  })
})
