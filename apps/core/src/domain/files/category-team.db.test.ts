import { randomUUID } from 'node:crypto'
import { and, eq, isNull, ne } from 'drizzle-orm'
import { afterAll, beforeAll, beforeEach, describe, expect, it } from 'vitest'
import * as t from '../db/schema'
import { restoreCheckpoint } from '../demo/checkpoints'
import { MONTCLAR } from '../demo/montclar'
import { getEntityIdentity } from '../institutional/entity-identity'
import { SECTION_SENT } from '../institutional/identity-pending'
import { getFile } from '../reads'
import { type Kit, openKit, PEOPLE, TEST_SECRET, value } from '../test-kit'
import { RETAINED, retainCategory } from './category'
import { categoryTeamOf } from './category-team'

/**
 * BO-42 « 5. Catégorie d'investisseur », the answers the team sent on INV-62 (D3 v219
 * `BO-42-categorie-etats`, #1078 part 2), on Corbélie Participations SAS's file in review.
 */
let kit: Kit
const env = {
  DEMO_MAILBOX: 'demo.mailbox@example.test',
  AUTH_SECRET: TEST_SECRET,
  DEMO_PRESENTER_CODE: 'presenter-code-of-the-test',
}
const FILE = MONTCLAR.file
let seeded: Record<string, unknown>
let seededAt: Date

const blockWhere = and(
  eq(t.fileBlock.investorFileId, FILE),
  eq(t.fileBlock.kind, 'identity'),
  isNull(t.fileBlock.supersededAt),
)
const setAnswers = async (answers: Record<string, unknown>) =>
  kit.db
    .update(t.fileBlock)
    .set({ data: { ...seeded, answers } })
    .where(blockWhere)
const setFileStatus = async (status: (typeof t.investorFileStatus.enumValues)[number]) =>
  kit.db.update(t.investorFile).set({ status }).where(eq(t.investorFile.id, FILE))
const SEEDED_ANSWERS = {
  purpose: 'Détenir et gérer les participations du groupe familial Montclar.',
  businessCountries: 'France',
  regulated: 'no',
  listed: 'no',
  balanceSheet: 'above',
  turnover: 'below',
  equity: 'below',
}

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
  const [row] = await kit.db
    .select({ data: t.fileBlock.data, at: t.fileBlock.createdAt })
    .from(t.fileBlock)
    .where(blockWhere)
  seeded = row?.data as Record<string, unknown>
  seededAt = row?.at as Date
}, 180_000)
afterAll(async () => kit?.close())
beforeEach(async () => {
  await setAnswers(SEEDED_ANSWERS)
  await setFileStatus('in_review')
})

const team = async () =>
  value(await getFile(kit.db, await kit.rights(PEOPLE.compliance, 'backoffice'), FILE)).review
    ?.category?.team

// First, while no section is sent yet (the checkpoint holds none): who saved the answers.
describe('the sender of a request decided, without a sending (#1133)', () => {
  it('is named only if the team saved the answers', async () => {
    await setAnswers({
      ...SEEDED_ANSWERS,
      categoryRequest: { text: 'Nous investissons depuis 2018.', documentIds: [] },
    })
    value(
      await retainCategory(kit.db, await kit.as(PEOPLE.compliance, 'backoffice'), FILE, {
        value: 'retail',
      }),
    )
    await setFileStatus('approved')
    const [sub] = await kit.db
      .select({ id: t.subscription.id })
      .from(t.subscription)
      .where(eq(t.subscription.holderId, MONTCLAR.holder))
    const decided = async () =>
      value(
        await getEntityIdentity(
          kit.db,
          await kit.rights(MONTCLAR.preparer, 'investor'),
          sub?.id as string,
        ),
      ).categoryDecision
    expect(await decided()).toMatchObject({ request: 'refused', sentBy: 'Paul Estève' })
    // Entered by the back office, the answers name no one to the team.
    const [{ source }] = (await kit.db
      .select({ source: t.fileBlock.source })
      .from(t.fileBlock)
      .where(blockWhere)) as [{ source: (typeof t.entrySource.enumValues)[number] }]
    await kit.db.update(t.fileBlock).set({ source: 'backoffice_from_email' }).where(blockWhere)
    expect(await decided()).toMatchObject({ request: 'refused', sentBy: null, sentAt: null })
    await kit.db.update(t.fileBlock).set({ source }).where(blockWhere)
  })
})

describe('the team’s answers in block 5 (D3 v219 `BO-42-categorie-etats`)', () => {
  it('reads the thresholds the team ticked, who sent them, and proposes from the size', async () => {
    expect(await team()).toMatchObject({
      sentBy: 'Paul Estève',
      regulated: 'no',
      listed: 'no',
      sizes: { balanceSheet: 'above', turnover: 'below', equity: 'below' },
      reached: 1,
      kind: 'holding',
      proposal: { category: 'retail', basis: 'none' },
      request: null,
    })
    await setAnswers({ ...SEEDED_ANSWERS, equity: 'above' })
    expect(await team()).toMatchObject({
      reached: 2,
      proposal: { category: 'per_se_professional', basis: 'size' },
    })
  })

  it('reads a « Oui » no status backs as « À vérifier », never as « Non »', async () => {
    await setAnswers({
      ...SEEDED_ANSWERS,
      regulated: 'yes',
      regulator: 'Autorité des marchés financiers',
      authorisation: 'GP-00-000',
    })
    expect(await team()).toMatchObject({
      regulated: 'yes',
      regulator: 'Autorité des marchés financiers',
      authorisation: 'GP-00-000',
      proposal: { category: 'to_check', basis: 'regulated' },
    })
    const file = { id: FILE, holderId: MONTCLAR.holder, status: 'in_review' }
    // A status the rules read proposes « par nature »; one set aside leaves the size alone.
    expect(
      (await categoryTeamOf(kit.db, file, { regulated: true, declared: true, company: null }))
        ?.proposal,
    ).toEqual({ category: 'per_se_professional', basis: 'regulated' })
    expect(
      (await categoryTeamOf(kit.db, file, { regulated: false, declared: true, company: null }))
        ?.proposal,
    ).toEqual({ category: 'retail', basis: 'none' })
  })

  it('reads the request to be treated as professional, its pieces the holder’s own', async () => {
    const [mine] = await kit.db
      .select({ id: t.document.id, title: t.document.title })
      .from(t.document)
      .where(and(eq(t.document.holderId, MONTCLAR.holder), isNull(t.document.deletedAt)))
      .limit(1)
    const [elsewhere] = await kit.db
      .select({ id: t.document.id, holderId: t.document.holderId })
      .from(t.document)
      .limit(50)
      .then((rows) => rows.filter((r) => r.holderId !== MONTCLAR.holder))
    await setAnswers({
      ...SEEDED_ANSWERS,
      categoryRequest: {
        text: 'Nous investissons depuis 2018 dans des fonds de capital-investissement.',
        documentIds: [mine?.id, elsewhere?.id, randomUUID()],
      },
    })
    expect((await team())?.request).toEqual({
      text: 'Nous investissons depuis 2018 dans des fonds de capital-investissement.',
      documents: [{ id: mine?.id, title: mine?.title }],
    })
  })

  it('waits for the sending while the answers may change, then names who sent them', async () => {
    await setFileStatus('info_requested')
    expect(await team()).toBeNull()
    // Hugues Montclar sends; Paul Estève saved the answers last.
    const [hugues] = await kit.db
      .select({ id: t.appUser.id })
      .from(t.appUser)
      .where(eq(t.appUser.displayName, 'Hugues Montclar'))
    const sent = (holderId: string, section: string, by = hugues?.id as string) =>
      kit.db.insert(t.timelineEvent).values({
        subjectType: 'holder',
        subjectId: holderId,
        holderId,
        actorUserId: by,
        source: 'in_app',
        action: SECTION_SENT,
        after: { section, items: 0, first: false },
      })
    // Another section's sending, or another holder's, sends nothing of these answers.
    await sent(MONTCLAR.holder, 'ownership')
    const [other] = await kit.db
      .select({ id: t.holder.id })
      .from(t.holder)
      .where(ne(t.holder.id, MONTCLAR.holder))
      .limit(1)
    await sent(other?.id as string, 'identity')
    expect(await team()).toBeNull()
    await sent(MONTCLAR.holder, 'identity')
    expect((await team())?.sentBy).toBe('Hugues Montclar')
    // In review, a later sending of another section, or of another holder, names no one here.
    await setFileStatus('in_review')
    await sent(MONTCLAR.holder, 'ownership', PEOPLE.compliance)
    await sent(other?.id as string, 'identity', PEOPLE.compliance)
    expect((await team())?.sentBy).toBe('Hugues Montclar')
    await setFileStatus('info_requested')
    // Saved again since, the answers wait for the next sending.
    await kit.db
      .update(t.fileBlock)
      .set({ createdAt: new Date(Date.now() + 60_000) })
      .where(blockWhere)
    expect(await team()).toBeNull()
    await kit.db.update(t.fileBlock).set({ createdAt: seededAt }).where(blockWhere)
  })

  it('reads nothing of a file whose identity holds no answer', async () => {
    await setAnswers({})
    expect(await team()).toBeNull()
  })
})

describe('the answer to the request to be treated as professional (#1133, D3 v223, D1 (suite) v47)', () => {
  const REQUEST = {
    text: 'Nous investissons depuis 2018 dans des fonds de capital-investissement.',
    documentIds: [],
  }
  const compliance = () => kit.as(PEOPLE.compliance, 'backoffice')
  const retain = async (input: { value?: unknown; reason?: unknown }) =>
    retainCategory(kit.db, await compliance(), FILE, input)
  const refusal = (o: { ok: boolean }) => (o.ok ? null : o)
  const subscriptionId = async () => {
    const [sub] = await kit.db
      .select({ id: t.subscription.id })
      .from(t.subscription)
      .where(eq(t.subscription.holderId, MONTCLAR.holder))
    return sub?.id as string
  }
  /** What the team reads on INV-62, as Paul Estève, who prepares the file. */
  const decided = async () =>
    value(
      await getEntityIdentity(
        kit.db,
        await kit.rights(MONTCLAR.preparer, 'investor'),
        await subscriptionId(),
      ),
    ).categoryDecision

  it('refuses the request with « Non professionnel », its reason optional, read once concluded', async () => {
    await setAnswers({ ...SEEDED_ANSWERS, categoryRequest: REQUEST })
    const kept = value(
      await retain({ value: 'retail', reason: '  Les seuils ne sont pas atteints.  ' }),
    )
    expect(kept.retained).toMatchObject({
      value: 'retail',
      request: 'refused',
      reason: 'Les seuils ne sont pas atteints.',
    })
    expect(kept.retained?.by).toBe(PEOPLE.compliance)
    // In review, the team reads nothing yet: the decision arrives with the file's review.
    expect(await decided()).toBeNull()
    await setFileStatus('submitted')
    expect(await decided()).toBeNull()
    // 1vest asks for an element: the team prepares again, and reads the decision.
    await setFileStatus('info_requested')
    // Sent again after the decision, by someone else: the request is the one sent before.
    await kit.db.insert(t.timelineEvent).values({
      subjectType: 'holder',
      subjectId: MONTCLAR.holder,
      holderId: MONTCLAR.holder,
      actorUserId: PEOPLE.compliance,
      source: 'in_app',
      action: SECTION_SENT,
      after: { section: 'identity', items: 0, first: false },
    })
    // Saved again since its sending, the request still names who sent it, and when.
    await kit.db
      .update(t.fileBlock)
      .set({ createdAt: new Date(Date.now() + 60_000) })
      .where(blockWhere)
    expect(await decided()).toMatchObject({
      value: 'retail',
      request: 'refused',
      sentBy: 'Hugues Montclar',
      sentAt: expect.any(Date),
    })
    await kit.db.update(t.fileBlock).set({ createdAt: seededAt }).where(blockWhere)
    await setFileStatus('approved')
    const read = await decided()
    expect(read).toEqual({
      value: 'retail',
      request: 'refused',
      reason: 'Les seuils ne sont pas atteints.',
      at: expect.any(Date),
      // Who sent the identity last, as block 5 names them (the test above sent as Hugues).
      sentBy: 'Hugues Montclar',
      sentAt: expect.any(Date),
    })
    // Never the name of whoever decided.
    expect(Object.keys(read ?? {}).includes('by')).toBe(false)
    // Without a reason, none is read, never an empty one.
    await setFileStatus('in_review')
    expect(value(await retain({ value: 'retail', reason: '   ' })).retained).toMatchObject({
      request: 'refused',
      reason: null,
    })
    await setFileStatus('rejected')
    expect(await decided()).toMatchObject({ request: 'refused', reason: null })
  })

  it('accepts it with a professional class, which takes no reason; « Modifier » replaces, the history keeps', async () => {
    await setAnswers({ ...SEEDED_ANSWERS, categoryRequest: REQUEST })
    expect(
      refusal(await retain({ value: 'elective_professional', reason: 'Accordé.' })),
    ).toMatchObject({ status: 400, fields: { reason: 'not_a_refusal' } })
    const before = await kit.db
      .select({ seq: t.timelineEvent.seq })
      .from(t.timelineEvent)
      .where(eq(t.timelineEvent.action, RETAINED))
    expect(value(await retain({ value: 'retail', reason: 'Refusé.' })).retained).toMatchObject({
      request: 'refused',
    })
    const kept = value(await retain({ value: 'elective_professional' }))
    expect(kept.retained).toMatchObject({
      value: 'elective_professional',
      request: 'accepted',
      reason: null,
    })
    const after = await kit.db
      .select({ reason: t.timelineEvent.reason, after: t.timelineEvent.after })
      .from(t.timelineEvent)
      .where(eq(t.timelineEvent.action, RETAINED))
    expect(after.length).toBe(before.length + 2)
    expect(after.some((r) => r.reason === 'Refusé.')).toBe(true)
    await setFileStatus('update_due')
    expect(await decided()).toMatchObject({
      value: 'elective_professional',
      request: 'accepted',
      reason: null,
    })
  })

  it('accepts the request with « Professionnel par nature » too, with no reason', async () => {
    await setAnswers({ ...SEEDED_ANSWERS, categoryRequest: REQUEST })
    expect(refusal(await retain({ value: 'per_se_professional', reason: 'Motif.' }))).toMatchObject(
      { status: 400, fields: { reason: 'not_a_refusal' } },
    )
    expect(value(await retain({ value: 'per_se_professional' })).retained).toMatchObject({
      value: 'per_se_professional',
      request: 'accepted',
      reason: null,
    })
    await setFileStatus('info_requested')
    expect(await decided()).toMatchObject({ value: 'per_se_professional', request: 'accepted' })
  })

  it('answers no request where the team asked none, and takes no reason then', async () => {
    expect(refusal(await retain({ value: 'retail', reason: 'Motif.' }))).toMatchObject({
      status: 400,
      fields: { reason: 'not_a_refusal' },
    })
    await setAnswers({ ...SEEDED_ANSWERS, categoryRequest: REQUEST })
    expect(refusal(await retain({ value: 'retail', reason: 'x'.repeat(2001) }))).toMatchObject({
      status: 400,
      fields: { reason: 'too_long' },
    })
    expect(refusal(await retain({ value: 'retail', reason: 42 }))).toMatchObject({
      status: 400,
      fields: { reason: 'invalid' },
    })
    value(await retain({ value: 'retail', reason: 'x'.repeat(2000) }))
    await setAnswers(SEEDED_ANSWERS)
    expect(value(await retain({ value: 'retail' })).retained).toMatchObject({
      request: null,
      reason: null,
    })
    await setFileStatus('approved')
    expect(await decided()).toBeNull()
  })

  it('reads only this file’s decision', async () => {
    await setAnswers({ ...SEEDED_ANSWERS, categoryRequest: REQUEST })
    value(await retain({ value: 'retail', reason: 'Refusé.' }))
    // A later decision of another file of the holder's is not this review's answer.
    await kit.db.insert(t.timelineEvent).values({
      subjectType: 'investor_file',
      subjectId: randomUUID(),
      holderId: MONTCLAR.holder,
      actorUserId: PEOPLE.compliance,
      source: 'in_app',
      action: RETAINED,
      after: { mifidClass: 'elective_professional', request: 'accepted' },
    })
    await setFileStatus('approved')
    expect(await decided()).toMatchObject({
      value: 'retail',
      request: 'refused',
      reason: 'Refusé.',
    })
    // Block 5 reads no request outcome from another file's decision either.
    const read = value(
      await getFile(kit.db, await kit.rights(PEOPLE.compliance, 'backoffice'), FILE),
    ).review?.category?.retained
    expect(read).toMatchObject({ request: null, reason: null })
  })
})
