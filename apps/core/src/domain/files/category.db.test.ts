import { randomUUID } from 'node:crypto'
import { and, eq, inArray } from 'drizzle-orm'
import { afterAll, beforeAll, describe, expect, it } from 'vitest'
import * as t from '../db/schema'
import { restoreCheckpoint } from '../demo/checkpoints'
import { MONTCLAR } from '../demo/montclar'
import { getFile, timeline } from '../reads'
import { seedId } from '../seed/ids'
import { type Kit, openKit, PEOPLE, refusal, TEST_SECRET, value } from '../test-kit'
import { REASON_MAX } from '../work/tasks'
import { confirmRegulatedStatus, retainCategory, setAsideRegulatedStatus } from './category'
import { addLink, confirmBeneficialOwner } from './ownership'
import { approveFile } from './service'

/**
 * BO-42 « 5. Catégorie d'investisseur » and the review's head (#889; D3 v174 `BO-42-entite`, v186
 * `BO-42-statut-fia-etats`), on Corbélie Participations SAS's file in review.
 */
let kit: Kit
const env = {
  DEMO_MAILBOX: 'demo.mailbox@example.test',
  AUTH_SECRET: TEST_SECRET,
  DEMO_PRESENTER_CODE: 'presenter-code-of-the-test',
}
const FILE = MONTCLAR.file

beforeAll(async () => {
  kit = await openKit()
  value(
    await restoreCheckpoint(
      kit.db,
      await kit.as(PEOPLE.admin, 'backoffice'),
      'institutional_in_progress',
      { confirm: 'institutional_in_progress', code: env.DEMO_PRESENTER_CODE },
      env,
      kit.storage,
    ),
  )
}, 180_000)
afterAll(async () => kit?.close())

const read = async (userId: string, audience: 'backoffice' | 'investor' = 'backoffice') =>
  value(await getFile(kit.db, await kit.rights(userId, audience), FILE))

const holderRow = async () =>
  (
    await kit.db
      .select({
        mifidClass: t.holder.mifidClass,
        mifidCategory: t.holder.mifidCategory,
        organisationId: t.holder.organisationId,
      })
      .from(t.holder)
      .where(eq(t.holder.id, MONTCLAR.holder))
  )[0]

const setStatus = async (status: string | null, declared: string | null = null) => {
  const h = await holderRow()
  await kit.db
    .update(t.organisation)
    .set({ regulatedStatus: status, declaredRegulatedStatus: declared })
    .where(eq(t.organisation.id, h?.organisationId as string))
}
const orgRow = async () =>
  (
    await kit.db
      .select({
        regulated: t.organisation.regulatedStatus,
        declared: t.organisation.declaredRegulatedStatus,
      })
      .from(t.organisation)
      .where(eq(t.organisation.id, (await holderRow())?.organisationId as string))
  )[0]

const CATEGORY_KINDS = [
  'annual_accounts',
  'proof_of_authorisation',
  'proof_of_listing',
  'fund_rules',
  'fund_and_manager_authorisation',
]

const lines = async (action: string) =>
  kit.db
    .select({
      reason: t.timelineEvent.reason,
      after: t.timelineEvent.after,
      before: t.timelineEvent.before,
    })
    .from(t.timelineEvent)
    .where(and(eq(t.timelineEvent.holderId, MONTCLAR.holder), eq(t.timelineEvent.action, action)))

describe('the review of an entity’s file: its head and its investor category', () => {
  it('gives compliance the group, the preparer and block 5, with its open items', async () => {
    const review = (await read(PEOPLE.compliance)).review
    expect(review?.clientGroup?.name).toBe('Groupe Montclar')
    expect(review?.preparedBy.map((p) => p.name)).toEqual(['Hugues Montclar', 'Paul Estève'])
    expect(typeof review?.preparedBy[0]?.since).toBe('string')
    expect(review?.category).toMatchObject({
      requested: 'retail',
      proposed: 'retail',
      proposedBasis: { regulated: false, listed: false },
      regulatedStatus: null,
      retained: null,
    })
    // Blocks 1 and 2 (#889): Bastien Montclar’s proposed link and Aurélie Montclar to decide;
    // block 4: Aurélie Montclar's powers.
    expect(review?.open).toEqual({ registers: 1, category: 1, ownership: 2, powers: 1 })
  })

  it('dates the preparer from a grant in force on this entity, never an ended or another one', async () => {
    const since = (await read(PEOPLE.compliance)).review?.preparedBy[0]?.since
    const [grant] = await kit.db
      .select()
      .from(t.accessGrant)
      .where(
        and(eq(t.accessGrant.role, 'preparer'), eq(t.accessGrant.clientGroupId, MONTCLAR.group)),
      )
    expect(grant !== undefined).toBe(true)
    const { id: _id, ...base } = grant as typeof t.accessGrant.$inferSelect
    const early = new Date('2026-01-02T00:00:00.000Z')
    const ids = (
      await kit.db
        .insert(t.accessGrant)
        .values([
          // Ended on 30/06/2026.
          { ...base, startsAt: early, endsAt: new Date('2026-06-30T00:00:00.000Z') },
          // Revoked.
          { ...base, startsAt: early, revokedAt: new Date('2026-03-01T00:00:00.000Z') },
          // On another group.
          {
            ...base,
            startsAt: early,
            clientGroupId: seedId('organisation', 'brisenac-group'),
          },
        ])
        .returning({ id: t.accessGrant.id })
    ).map((r) => r.id)
    expect((await read(PEOPLE.compliance)).review?.preparedBy[0]?.since).toBe(since)
    await kit.db.delete(t.accessGrant).where(inArray(t.accessGrant.id, ids))
  })

  it('counts nothing to do on block 5 outside the review', async () => {
    await kit.db
      .update(t.investorFile)
      .set({ status: 'approved' })
      .where(eq(t.investorFile.id, FILE))
    expect((await read(PEOPLE.compliance)).review?.open.category).toBe(0)
    await kit.db
      .update(t.investorFile)
      .set({ status: 'in_review' })
      .where(eq(t.investorFile.id, FILE))
    expect((await read(PEOPLE.compliance)).review?.open.category).toBe(1)
  })

  it('seeds an AIF in its own group, its status declared and still to confirm', async () => {
    const brisenac = value(
      await getFile(
        kit.db,
        await kit.rights(PEOPLE.compliance, 'backoffice'),
        seedId('investor_file', 'brisenac-fpci'),
      ),
    )
    const review = 'review' in brisenac ? brisenac.review : null
    expect(review?.clientGroup?.name).toBe('Brisenac Gestion')
    expect(review?.category).toMatchObject({
      requested: 'per_se_professional',
      proposed: 'per_se_professional',
      regulatedStatus: { value: 'aif', decision: 'to_confirm', fixed: false },
      retained: null,
    })
    expect(review?.open.category).toBe(2)
    // In compliance's queue, as every file in review.
    const queued = await kit.db
      .select({ id: t.task.id })
      .from(t.task)
      .where(
        and(
          eq(t.task.investorFileId, seedId('investor_file', 'brisenac-fpci')),
          eq(t.task.kind, 'review_file'),
        ),
      )
    expect(queued.length).toBe(1)
  })

  it('keeps a declaration to the AIF status alone', async () => {
    const h = await holderRow()
    await expect(
      kit.db
        .update(t.organisation)
        .set({ declaredRegulatedStatus: 'insurer' })
        .where(eq(t.organisation.id, h?.organisationId as string)),
    ).rejects.toThrow()
  })

  it('is compliance’s alone: the middle office and the preparer read none of it', async () => {
    expect('review' in (await read(PEOPLE.middle))).toBe(false)
    expect('review' in (await read(MONTCLAR.preparer, 'investor'))).toBe(false)
    const middle = await kit.middle()
    expect(refusal(await retainCategory(kit.db, middle, FILE, { value: 'retail' }))).toMatchObject({
      status: 403,
    })
    expect(
      refusal(await setAsideRegulatedStatus(kit.db, middle, FILE, { reason: 'Non' })),
    ).toMatchObject({ status: 403 })
    expect((await holderRow())?.mifidClass).toBeNull()
  })

  it('retains a class, and the category the rules read follows it', async () => {
    const w = await kit.compliance()
    // Asked professional, with no regulated status: professional on request.
    await kit.db
      .update(t.holder)
      .set({ mifidCategory: 'professional' })
      .where(eq(t.holder.id, MONTCLAR.holder))
    expect((await read(PEOPLE.compliance)).review?.category?.requested).toBe(
      'elective_professional',
    )
    expect(refusal(await retainCategory(kit.db, w, FILE, { value: 'professional' }))).toMatchObject(
      { status: 400 },
    )
    const kept = value(await retainCategory(kit.db, w, FILE, { value: 'per_se_professional' }))
    expect(kept.retained?.value).toBe('per_se_professional')
    expect(await holderRow()).toMatchObject({
      mifidClass: 'per_se_professional',
      mifidCategory: 'professional',
    })
    value(await retainCategory(kit.db, w, FILE, { value: 'retail' }))
    expect(await holderRow()).toMatchObject({ mifidClass: 'retail', mifidCategory: 'retail' })
    const rows = await lines('file.category_retained')
    expect(rows.map((r) => (r.after as { mifidClass: string }).mifidClass)).toEqual([
      'per_se_professional',
      'retail',
    ])
    const review = (await read(PEOPLE.compliance)).review
    expect(review?.category?.retained).toMatchObject({ value: 'retail', by: PEOPLE.compliance })
    // What the file asked stays what it asked, whatever is retained.
    expect(review?.category?.requested).toBe('elective_professional')
    expect(review?.open.category).toBe(0)
    // A class and a category that disagree are refused by the database itself.
    await expect(
      kit.db
        .update(t.holder)
        .set({ mifidCategory: 'professional' })
        .where(eq(t.holder.id, MONTCLAR.holder)),
    ).rejects.toThrow()
  })

  it('confirms a declared regulated status, or sets it aside with a reason', async () => {
    const w = await kit.compliance()
    expect(refusal(await confirmRegulatedStatus(kit.db, w, FILE, { reason: '' }))).toMatchObject({
      status: 400,
    })
    await setStatus(null, 'aif')
    // A piece of block 5 that holds a document: the fund rules, as v186 draws them.
    const [doc] = await kit.db.select({ id: t.document.id }).from(t.document).limit(1)
    await kit.db.insert(t.requirement).values({
      investorFileId: FILE,
      kind: 'fund_rules',
      status: 'accepted',
      documentId: doc?.id,
    })
    let category = (await read(PEOPLE.compliance)).review?.category
    expect(category?.regulatedStatus).toMatchObject({
      value: 'aif',
      decision: 'to_confirm',
      fixed: false,
    })
    expect(category?.proposed).toBe('per_se_professional')
    expect((await read(PEOPLE.compliance)).review?.open.category).toBe(1)

    expect(refusal(await setAsideRegulatedStatus(kit.db, w, FILE, { reason: ' ' }))).toMatchObject({
      status: 400,
    })
    expect(
      refusal(
        await setAsideRegulatedStatus(kit.db, w, FILE, { reason: 'x'.repeat(REASON_MAX + 1) }),
      ),
    ).toMatchObject({ status: 400 })
    category = value(
      await setAsideRegulatedStatus(kit.db, w, FILE, {
        reason: 'L’attestation ne porte pas sur ce fonds.',
      }),
    )
    expect(category.regulatedStatus).toMatchObject({
      value: 'aif',
      decision: 'not_retained',
      reason: 'L’attestation ne porte pas sur ce fonds.',
    })
    // Not retained, the entity is any other legal person: no status the rules read, and the
    // declaration kept.
    expect(category.proposed).toBe('elective_professional')
    expect(await orgRow()).toEqual({ regulated: null, declared: 'aif' })
    expect(
      refusal(await setAsideRegulatedStatus(kit.db, w, FILE, { reason: 'Encore' })),
    ).toMatchObject({ status: 400, fields: { regulatedStatus: 'set_aside' } })

    // « Modifier », then confirmed: the status it was declared with comes back.
    category = value(await confirmRegulatedStatus(kit.db, w, FILE, { reason: 'Règlement lu' }))
    expect(category.regulatedStatus).toMatchObject({
      value: 'aif',
      decision: 'confirmed',
      decidedBy: PEOPLE.compliance,
    })
    expect(category.proposed).toBe('per_se_professional')
    expect(await orgRow()).toEqual({ regulated: 'aif', declared: 'aif' })
    expect(refusal(await confirmRegulatedStatus(kit.db, w, FILE, {}))).toMatchObject({
      status: 400,
      fields: { regulatedStatus: 'confirmed' },
    })
    expect((await lines('file.regulated_status_set_aside'))[0]?.before).toEqual({
      regulatedStatus: null,
    })
    expect((await lines('file.regulated_status_confirmed')).length).toBe(1)
    // Each decision names the pieces it rests on: the file's category pieces that hold one.
    const held = (
      await kit.db
        .select({ documentId: t.requirement.documentId, kind: t.requirement.kind })
        .from(t.requirement)
        .where(eq(t.requirement.investorFileId, FILE))
    )
      .filter((r) => r.documentId !== null && CATEGORY_KINDS.includes(r.kind))
      .map((r) => r.documentId)
    expect(held.length > 0).toBe(true)
    for (const action of ['file.regulated_status_confirmed', 'file.regulated_status_set_aside']) {
      const after = (await lines(action))[0]?.after as { documentIds?: string[] } | null
      expect([...(after?.documentIds ?? [])].sort()).toEqual([...held].sort())
    }
    expect([...(category.regulatedStatus?.documentIds ?? [])].sort()).toEqual([...held].sort())
    await setStatus(null)
  })

  it('shows an insurer’s status read-only, confirmed, and decides nothing on it', async () => {
    const w = await kit.compliance()
    await setStatus('insurer')
    const review = (await read(PEOPLE.compliance)).review
    expect(review?.category?.regulatedStatus).toMatchObject({
      value: 'insurer',
      decision: 'confirmed',
      fixed: true,
    })
    expect(review?.category?.proposed).toBe('per_se_professional')
    for (const outcome of [
      await confirmRegulatedStatus(kit.db, w, FILE, {}),
      await setAsideRegulatedStatus(kit.db, w, FILE, { reason: 'Non' }),
    ]) {
      expect(refusal(outcome)).toMatchObject({
        status: 400,
        fields: { regulatedStatus: 'none_declared' },
      })
    }
    expect(await orgRow()).toEqual({ regulated: 'insurer', declared: null })
    await setStatus(null)
  })
  it('shows its decisions in compliance’s history alone', async () => {
    const lines = [
      'file.category_retained',
      'file.regulated_status_confirmed',
      'file.regulated_status_set_aside',
    ]
    const subject = { kind: 'investor_file' as const, id: FILE }
    const history = async (userId: string, audience: 'backoffice' | 'investor') =>
      value(await timeline(kit.db, await kit.rights(userId, audience), subject)).map(
        (l) => l.action,
      )
    const compliance = await history(PEOPLE.compliance, 'backoffice')
    expect(lines.map((a) => compliance.includes(a))).toEqual([true, true, true])
    for (const [userId, audience] of [
      [PEOPLE.middle, 'backoffice'],
      [MONTCLAR.preparer, 'investor'],
    ] as const) {
      const seen = await history(userId, audience)
      expect(lines.filter((a) => seen.includes(a))).toEqual([])
    }
  })

  it('decides only on an entity’s file in review', async () => {
    const w = await kit.compliance()
    await setStatus(null, 'aif')
    expect(
      refusal(
        await confirmRegulatedStatus(kit.db, w, FILE, { reason: 'x'.repeat(REASON_MAX + 1) }),
      ),
    ).toMatchObject({ status: 400 })
    const [{ status }] = (await kit.db
      .select({ status: t.investorFile.status })
      .from(t.investorFile)
      .where(eq(t.investorFile.id, FILE))) as [{ status: string }]
    await kit.db
      .update(t.investorFile)
      .set({ status: 'approved' })
      .where(eq(t.investorFile.id, FILE))
    for (const outcome of [
      await retainCategory(kit.db, w, FILE, { value: 'retail' }),
      await confirmRegulatedStatus(kit.db, w, FILE, {}),
      await setAsideRegulatedStatus(kit.db, w, FILE, { reason: 'Non' }),
    ]) {
      expect(refusal(outcome)).toMatchObject({ status: 409 })
    }
    await kit.db
      .update(t.investorFile)
      .set({ status: status as 'in_review' })
      .where(eq(t.investorFile.id, FILE))
    await setStatus(null)
    // A person's file has no block 5, and no decision on it.
    const [person] = await kit.db
      .select({ id: t.investorFile.id, status: t.investorFile.status })
      .from(t.investorFile)
      .innerJoin(t.holder, eq(t.holder.id, t.investorFile.holderId))
      .where(eq(t.holder.type, 'person'))
      .limit(1)
    await kit.db
      .update(t.investorFile)
      .set({ status: 'in_review' })
      .where(eq(t.investorFile.id, person?.id as string))
    const theirs = value(
      await getFile(
        kit.db,
        await kit.rights(PEOPLE.compliance, 'backoffice'),
        person?.id as string,
      ),
    )
    expect('review' in theirs ? theirs.review : 'absent').toBeNull()
    expect(
      refusal(await retainCategory(kit.db, w, person?.id as string, { value: 'retail' })),
    ).toMatchObject({ status: 400, fields: { holder: 'not_an_entity' } })
    await kit.db
      .update(t.investorFile)
      .set({ status: person?.status as 'in_review' })
      .where(eq(t.investorFile.id, person?.id as string))
  })

  it('is not approved while block 5 has an open item (#889)', async () => {
    const w = await kit.compliance()
    await kit.db
      .update(t.holder)
      .set({ mifidClass: null, mifidCategory: 'retail' })
      .where(eq(t.holder.id, MONTCLAR.holder))
    expect(refusal(await approveFile(kit.db, w, FILE))).toMatchObject({
      status: 400,
      fields: { category: 'open' },
    })
    // A declared status still to confirm keeps it open, a class retained or not.
    value(await retainCategory(kit.db, w, FILE, { value: 'retail' }))
    await setStatus(null, 'aif')
    expect(refusal(await approveFile(kit.db, w, FILE))).toMatchObject({
      fields: { category: 'open' },
    })
    // Closed: the next gate speaks (the registers'), never the category.
    await setStatus(null)
    const next = await approveFile(kit.db, w, FILE)
    expect(!next.ok && 'fields' in next && 'category' in next.fields).toBe(false)
    await kit.db
      .update(t.holder)
      .set({ mifidClass: null, mifidCategory: 'retail' })
      .where(eq(t.holder.id, MONTCLAR.holder))
  })

  it('approves an entity’s file once block 5 is closed (#889)', async () => {
    const w = await kit.compliance()
    const BRISENAC = seedId('investor_file', 'brisenac-fpci')
    expect(refusal(await approveFile(kit.db, w, BRISENAC))).toMatchObject({
      fields: { category: 'open' },
    })
    value(await confirmRegulatedStatus(kit.db, w, BRISENAC, { reason: 'Règlement lu' }))
    value(await retainCategory(kit.db, w, BRISENAC, { value: 'per_se_professional' }))
    // Block 4 (#1054): with no one to sign, the rule is not met; a legal representative compliance
    // adds in block 1 on one of the holder's documents is accepted there (D3 v216 state 10).
    expect(refusal(await approveFile(kit.db, w, BRISENAC))).toMatchObject({
      status: 409,
      gate: 'signature_rule_unmet',
    })
    const [file] = await kit.db
      .select({ holderId: t.investorFile.holderId })
      .from(t.investorFile)
      .where(eq(t.investorFile.id, BRISENAC))
    // A Kbis of the holder, copied from another holder's (the seed files none for Brisenac).
    const [kbis] = await kit.db
      .select()
      .from(t.document)
      .where(eq(t.document.holderId, MONTCLAR.holder))
      .limit(1)
    if (!kbis) throw new Error('no document to copy')
    const [doc] = await kit.db
      .insert(t.document)
      .values({
        ...kbis,
        id: randomUUID(),
        holderId: file?.holderId as string,
        investorFileId: BRISENAC,
        storageKey: `${kbis.storageKey}-brisenac`,
      })
      .returning({ id: t.document.id })
    const graph = value(
      await addLink(kit.db, w, BRISENAC, {
        newPerson: { firstNames: 'Lucien', lastName: 'Brisenac' },
        to: seedId('organisation', 'brisenac-fpci'),
        type: 'legal_representative',
        sourceDocumentId: doc?.id,
      }),
    )
    // No holder above 25 %: the representative is block 2's candidate by default, decided too.
    for (const o of graph.beneficialOwners.filter((b) => b.decision === 'candidate')) {
      value(await confirmBeneficialOwner(kit.db, w, BRISENAC, { personId: o.personId }))
    }
    const approved = await approveFile(kit.db, w, BRISENAC)
    expect(approved.ok).toBe(true)
  })
})
