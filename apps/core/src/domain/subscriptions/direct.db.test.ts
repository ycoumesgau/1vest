import { randomUUID } from 'node:crypto'
import { and, eq, ne } from 'drizzle-orm'
import { afterAll, beforeAll, describe, expect, it } from 'vitest'
import { authorize } from '../access/authorize'
import * as t from '../db/schema'
import { memoryStorage } from '../documents/storage'
import { refusePayer, rejectPayment, simulateIncoming } from '../payments/service'
import { shareClassId } from '../seed/funds'
import type { Answers } from '../suitability/appropriateness'
import {
  ATTEMPTS_PARAMETER,
  acknowledgeResult as acknowledge,
  appropriatenessOf,
  REFUSAL_PARAMETER,
  saveTestDraft,
  takeTest as take,
} from '../suitability/service'
import { CLIENT_HOLDER, type Kit, openKit, PEOPLE, refusal, value } from '../test-kit'
import type { Writer } from '../write'
import { getChecks } from './checks'
import {
  acceptDeclarations,
  act,
  availableActions,
  createDraft,
  DECLARATION_GROUPS,
  deleteDraft,
  fill,
  openKid,
} from './service'

/**
 * The direct channel (foundations 6.1, 8.3): the appropriateness test inside
 * `awaiting_investor`, never on behalf; an ELTIF's withdrawal after funding, with the refund;
 * and the payment's states of 6.4, received, rejected, matched.
 */
let kit: Kit
const VCE3_A = shareClassId('onevest-capital-europe-3', 'A')
const EPIC_A1 = shareClassId('vyc-onevest-yield-credit', 'A1')
const AE26_A = shareClassId('onevest-momentum-europe-2026', 'A')
const VFC3_A = shareClassId('onevest-founders-club-3', 'A')
const EPSO_A1 = shareClassId('vyo-onevest-yield-opportunities', 'A1')
const DIRECT = randomUUID()
const HOLDER = randomUUID()
let investor: () => Promise<Writer>
/** The bucket of the ELTIF's suitability statements (`statement.db.test.ts` reads them). */
const storage = memoryStorage()
const takeTest = (db: Kit['db'], w: Writer, id: string, answers: Answers) =>
  take(db, w, id, answers, storage)
const acknowledgeResult = (db: Kit['db'], w: Writer, id: string) => acknowledge(db, w, id, storage)

/** Every knowledge answer right for a closed-ended fund, some experience, can stay invested. */
const GOOD = {
  K1: 'b',
  K2: 'c',
  K3: 'a',
  K4: 'b',
  K5: 'c',
  E1: ['shares', 'funds'],
  E2: '1_2',
  E3: '5k_20k',
  E4: 'no',
  O1: 'yes',
  O2: 'limited',
  O3: 'long_term_growth',
  // #35: no sustainability preference; an ELTIF's test asks it, another fund's drops it.
  S1: 'no',
}

/** The same for an evergreen fund (VCE 3): K1 and K5 have their own version (INV-46). */
const GOOD_EVERGREEN = { ...GOOD, K1: 'c', K5: 'a' }

/** A direct investor: no firm, no group, an approved file. */
async function directInvestor(userId: string, holderId: string, n: number) {
  const personId = randomUUID()
  await kit.db.insert(t.person).values({
    id: personId,
    firstNames: 'Camille',
    lastName: `Démo-Direct-${n}`,
    nationalities: ['FR'],
  })
  await kit.db.insert(t.appUser).values({
    id: userId,
    email: `demo.mailbox+direct${n}@example.test`,
    audience: 'investor',
    displayName: `Camille Démo-Direct-${n}`,
    personId,
  })
  await kit.db
    .insert(t.holder)
    .values({ id: holderId, type: 'person', personId, channelOfOrigin: 'direct' })
  await kit.db.insert(t.accessGrant).values({
    userId,
    scope: 'holder',
    holderId,
    role: 'signatory',
    startsAt: new Date('2026-01-01'),
  })
  await kit.db.insert(t.investorFile).values({
    holderId,
    version: 1,
    isCurrent: 'yes',
    status: 'approved',
    vigilanceLevel: 'standard',
    approvedBy: PEOPLE.compliance,
    approvedAt: new Date('2026-01-10'),
    nextReviewAt: '2029-01-10',
  })
}

beforeAll(async () => {
  kit = await openKit()
  await directInvestor(DIRECT, HOLDER, 1)
  investor = () => kit.as(DIRECT, 'investor')
}, 180_000)
afterAll(async () => kit?.close())

/** Another payer goes back once compliance refused it (#897, D3 v205 `BO-80-payeur-etats`). */
async function sendBack(paymentId: string, reason: string) {
  const [p] = await kit.db
    .select({ status: t.payment.status, why: t.payment.mismatchReason })
    .from(t.payment)
    .where(eq(t.payment.id, paymentId))
  if (p?.status === 'mismatch' && p.why === 'payer') {
    value(await refusePayer(kit.db, await kit.compliance(), paymentId, 'Payeur non justifié'))
  }
  return rejectPayment(kit.db, await kit.middle(), paymentId, reason)
}

async function directDraft(
  shareClass: string,
  amount = 2_500_000,
  as = investor,
  holderId = HOLDER,
) {
  return value(
    await createDraft(kit.db, await as(), {
      holderId,
      shareClassId: shareClass,
      amount,
    }),
  )
}

async function toSigned(id: string, at?: Date) {
  value(await fill(kit.db, await investor(), id, { answers: { paymentMethod: 'transfer' } }))
  value(await act(kit.db, await investor(), id, 'complete'))
  // At the time of the signature: the KID opened and the declarations accepted before it.
  const w = at ? await kit.as(DIRECT, 'investor', at) : await investor()
  value(await openKid(kit.db, w, id, '2026-02'))
  value(await acceptDeclarations(kit.db, w, id, DECLARATION_GROUPS))
  return value(await kit.sign(w, id))
}

describe('a fund subscribed through an adviser only (INV-31, issue 238)', () => {
  it('opens no draft from the investor portal or as a direct order; the adviser opens one', async () => {
    const draft = (as: () => Promise<Writer>, holderId: string) =>
      as().then((w) =>
        createDraft(kit.db, w, { holderId, shareClassId: EPSO_A1, amount: 2_500_000 }),
      )
    const direct = await draft(investor, HOLDER)
    const advisedClient = await draft(() => kit.as(PEOPLE.client, 'investor'), CLIENT_HOLDER)
    // Nor as a direct order by the middle office (7.4), for a holder without an adviser.
    const byMiddleOffice = await draft(kit.middle, HOLDER)
    for (const refused of [direct, advisedClient, byMiddleOffice]) {
      expect(refusal(refused)).toMatchObject({
        status: 400,
        fields: { shareClassId: 'adviser_only' },
      })
    }
    // Hélianthe's agreement does not open VYO (D2 v137): its adviser opens one once it does.
    const adviser = () => kit.as(PEOPLE.adviser, 'partner')
    expect(refusal(await draft(adviser, CLIENT_HOLDER))).toMatchObject({
      status: 400,
      fields: { shareClassId: 'not_in_agreement' },
    })
    const firm = (await adviser()).rights.firms[0]?.adviserFirmId
    const id = randomUUID()
    await kit.db.insert(t.distributionAgreement).values({
      id,
      adviserFirmId: firm as string,
      shareClassId: EPSO_A1,
      startsOn: '2024-01-01',
    })
    try {
      expect(value(await draft(adviser, CLIENT_HOLDER)).channel).toBe('advised')
    } finally {
      await kit.db.delete(t.distributionAgreement).where(eq(t.distributionAgreement.id, id))
    }
  })
})

describe('the appropriateness test', () => {
  it('is required before a direct order goes on, and never answered on behalf', async () => {
    const draft = await directDraft(VCE3_A)
    expect(draft.channel).toBe('direct')
    // The amount of a direct order is the investor's own (INV-52; #192 is the advised channel).
    expect(
      value(await fill(kit.db, await investor(), draft.id, { amount: 3_000_000 })).amount,
    ).toBe(3_000_000)
    expect(refusal(await act(kit.db, await investor(), draft.id, 'complete'))).toMatchObject({
      fields: { appropriateness: 'required' },
    })
    // The draft is the investor's alone; past it, the middle office still never answers.
    expect(
      refusal(await takeTest(kit.db, await kit.middle(), draft.id, GOOD_EVERGREEN)),
    ).toMatchObject({
      status: 404,
    })
    expect(refusal(await takeTest(kit.db, await investor(), draft.id, { K1: 'b' }))).toMatchObject({
      error: 'invalid',
    })
    const passed = value(await takeTest(kit.db, await investor(), draft.id, GOOD_EVERGREEN))
    expect([passed.result, passed.score, passed.attempt]).toEqual(['appropriate', 5, 1])
    const [line] = await kit.db
      .select()
      .from(t.timelineEvent)
      .where(
        and(
          eq(t.timelineEvent.subjectId, draft.id),
          eq(t.timelineEvent.action, 'suitability.test_taken'),
        ),
      )
    // The timeline names the result, never the answers.
    expect(JSON.stringify(line?.after).includes('K1')).toBe(false)
    expect(value(await act(kit.db, await investor(), draft.id, 'complete')).status).toBe(
      'awaiting_signature',
    )
  })

  it('reuses the answers of the profile, and warns; a warning goes on once acknowledged', async () => {
    // Only O1 is asked again for a fund of the same profile: the rest comes from the test passed.
    const again = await directDraft(VCE3_A)
    const reused = value(await takeTest(kit.db, await investor(), again.id, { O1: 'yes' }))
    expect([reused.result, reused.score]).toEqual(['appropriate', 5])
    const warned = await directDraft(VCE3_A)
    const result = value(
      await takeTest(kit.db, await investor(), warned.id, { K1: 'a', K5: 'c', O1: 'yes' }),
    )
    expect([result.result, result.score]).toEqual(['warning', 3])
    expect(refusal(await act(kit.db, await investor(), warned.id, 'complete'))).toMatchObject({
      fields: { appropriateness: 'acknowledgement_required' },
    })
    value(await acknowledgeResult(kit.db, await investor(), warned.id))
    expect(value(await act(kit.db, await investor(), warned.id, 'complete')).status).toBe(
      'awaiting_signature',
    )
  })

  it('blocks after a second low score, for the holder and the profile, whatever the order (INV-47)', async () => {
    const user = randomUUID()
    const holder = randomUUID()
    await directInvestor(user, holder, 2)
    const as = () => kit.as(user, 'investor')
    const first = await directDraft(VCE3_A, 2_500_000, as, holder)
    const low = { ...GOOD_EVERGREEN, K1: 'a', K2: 'a', K3: 'b' }
    expect(value(await takeTest(kit.db, await as(), first.id, low)).result).toBe('blocked')
    // Answering a second time on the order asks the five knowledge questions only, her
    // experience and objectives kept (D1 TestSecondEssai).
    expect(value(await appropriatenessOf(kit.db, await as(), first.id)).ask).toEqual([
      'K1',
      'K2',
      'K3',
      'K4',
      'K5',
    ])
    // A new draft gives no fresh attempt: the second one is the last; a new order asks every
    // question again, O1 among them (INV-46).
    const second = await directDraft(VCE3_A, 2_500_000, as, holder)
    expect(value(await appropriatenessOf(kit.db, await as(), second.id)).ask.length).toBe(12)
    const last = value(await takeTest(kit.db, await as(), second.id, low))
    expect([last.result, last.attempt]).toEqual(['blocked', 2])
    expect(refusal(await takeTest(kit.db, await as(), second.id, GOOD_EVERGREEN))).toMatchObject({
      current: 'no_attempt_left',
    })
    // Nor saves an answer for an attempt she no longer has.
    expect(
      refusal(await saveTestDraft(kit.db, await as(), second.id, { answers: { K1: 'a' } })),
    ).toMatchObject({ current: 'no_attempt_left' })
    // Its screen reads the attempt as the last one, until compliance allows another.
    const final = async () =>
      value(await appropriatenessOf(kit.db, await as(), second.id)).latest?.reasons.includes(
        'final',
      )
    expect(await final()).toBe(true)
    await kit.db
      .insert(t.parameter)
      .values({ key: ATTEMPTS_PARAMETER, value: 3 })
      .onConflictDoUpdate({ target: t.parameter.key, set: { value: 3 } })
    try {
      expect(await final()).toBe(false)
    } finally {
      await kit.db.delete(t.parameter).where(eq(t.parameter.key, ATTEMPTS_PARAMETER))
    }
    // Deleting the drafts erases no attempt (every attempt is stored).
    value(await deleteDraft(kit.db, await as(), first.id))
    value(await deleteDraft(kit.db, await as(), second.id))
    const kept = await kit.db
      .select({ id: t.suitability.id })
      .from(t.suitability)
      .where(eq(t.suitability.holderId, holder))
    expect(kept.length).toBe(2)
    const third = await directDraft(VCE3_A, 2_500_000, as, holder)
    expect(refusal(await takeTest(kit.db, await as(), third.id, GOOD_EVERGREEN))).toMatchObject({
      current: 'no_attempt_left',
    })
    expect(refusal(await act(kit.db, await as(), third.id, 'complete'))).toMatchObject({
      fields: { appropriateness: 'blocked' },
    })
    // Its screen reads the holder blocked for the profile, with no attempt left (INV-47).
    expect(value(await appropriatenessOf(kit.db, await as(), third.id))).toMatchObject({
      blocked: true,
      attemptsLeft: 0,
      latest: null,
    })
    // Still none, never fewer, when compliance lowers the attempts allowed below those taken.
    await kit.db
      .insert(t.parameter)
      .values({ key: ATTEMPTS_PARAMETER, value: 1 })
      .onConflictDoUpdate({ target: t.parameter.key, set: { value: 1 } })
    try {
      expect(value(await appropriatenessOf(kit.db, await as(), third.id)).attemptsLeft).toBe(0)
    } finally {
      await kit.db.delete(t.parameter).where(eq(t.parameter.key, ATTEMPTS_PARAMETER))
    }
    // A low score on another fund is not the house's refusal of an ELTIF: VYC, of the same
    // profile, is closed by the attempts, not by the house.
    const eltif = await directDraft(EPIC_A1, 2_500_000, as, holder)
    expect(refusal(await takeTest(kit.db, await as(), eltif.id, GOOD_EVERGREEN))).toMatchObject({
      current: 'no_attempt_left',
    })
    // The other profile stays open.
    const closed = await directDraft(AE26_A, 2_500_000, as, holder)
    expect(value(await takeTest(kit.db, await as(), closed.id, GOOD)).attempt).toBe(1)
  })

  it('is read by its screens: what to ask, the attempts left, the latest attempt and what it missed', async () => {
    const user = randomUUID()
    const holder = randomUUID()
    await directInvestor(user, holder, 6)
    const as = () => kit.as(user, 'investor')
    const first = await directDraft(VCE3_A, 2_500_000, as, holder)
    const ALL = ['K1', 'K2', 'K3', 'K4', 'K5', 'E1', 'E2', 'E3', 'E4', 'O1', 'O2', 'O3']
    expect(value(await appropriatenessOf(kit.db, await as(), first.id))).toEqual({
      regime: 'appropriateness',
      profile: 'evergreen',
      ask: ALL,
      attemptsLeft: 2,
      blocked: false,
      houseRefusal: false,
      draft: null,
      latest: null,
    })
    // Hers alone: the middle office and another investor are told the order does not exist.
    for (const w of [await kit.middle(), await investor()]) {
      expect(refusal(await appropriatenessOf(kit.db, w, first.id))).toMatchObject({ status: 404 })
    }
    // No unlisted investment (E2 « 0 »): E3 is not asked, and not kept (D1 v203).
    const answers = { ...GOOD_EVERGREEN, K1: 'a', K2: 'a', E2: '0', E3: 'over_50k' }
    const taken = value(await takeTest(kit.db, await as(), first.id, answers))
    expect([taken.result, taken.missed]).toEqual(['warning', ['K1', 'K2']])
    const read = value(await appropriatenessOf(kit.db, await as(), first.id))
    expect(read.attemptsLeft).toBe(1)
    expect(read.latest).toMatchObject({
      attempt: 1,
      result: 'warning',
      score: 3,
      missed: ['K1', 'K2'],
      warningAcknowledgedAt: null,
    })
    expect(read.latest?.reasons.includes('knowledge_partial')).toBe(true)
    // The key never leaves core: the attempt reads these fields and her own answers, E3 dropped.
    expect(Object.keys(read.latest ?? {}).sort()).toEqual(
      [
        'answers',
        'attempt',
        'doneAt',
        'missed',
        'reasons',
        'reportDocumentId',
        'result',
        'score',
        'sustainability',
        'validUntil',
        'warningAcknowledgedAt',
      ].sort(),
    )
    // S1 too: sustainability is an ELTIF's question alone (#35).
    const { E3: _dropped, S1: _notAsked, ...kept } = answers
    expect(read.latest?.answers).toEqual(kept)
    expect(Object.keys(read).sort()).toEqual(
      [
        'ask',
        'attemptsLeft',
        'blocked',
        'draft',
        'houseRefusal',
        'latest',
        'profile',
        'regime',
      ].sort(),
    )
    // A new order of the same profile asks O1 only; of the other profile, K1, K5 and O1.
    const same = await directDraft(VCE3_A, 2_500_000, as, holder)
    expect(value(await appropriatenessOf(kit.db, await as(), same.id)).ask).toEqual(['O1'])
    // An answer stored in a code no longer asked (E3's earlier bands) is asked again.
    const [stored] = await kit.db
      .select({ id: t.suitability.id, answers: t.suitability.answers })
      .from(t.suitability)
      .where(eq(t.suitability.subscriptionId, first.id))
    await kit.db
      .update(t.suitability)
      .set({ answers: { ...stored?.answers, E2: '1_2', E3: '10k_50k' } })
      .where(eq(t.suitability.id, stored?.id as string))
    expect(value(await appropriatenessOf(kit.db, await as(), same.id)).ask).toEqual(['E3', 'O1'])
    await kit.db
      .update(t.suitability)
      .set({ answers: stored?.answers })
      .where(eq(t.suitability.id, stored?.id as string))
    const other = await directDraft(AE26_A, 2_500_000, as, holder)
    expect(value(await appropriatenessOf(kit.db, await as(), other.id))).toMatchObject({
      profile: 'closed_ended',
      ask: ['K1', 'K5', 'O1'],
    })
    // Someone with unlisted investments answers E3, in D1's bands.
    expect(
      refusal(
        await takeTest(kit.db, await as(), other.id, { K1: 'b', K5: 'c', O1: 'yes', E2: '1_2' }),
      ),
    ).toMatchObject({ fields: { E3: 'required' } })
    expect(
      value(
        await takeTest(kit.db, await as(), other.id, {
          K1: 'b',
          K5: 'c',
          O1: 'yes',
          E2: '1_2',
          E3: 'over_50k',
        }),
      ).result,
    ).toBe('appropriate')
    // Hers alone, out of draft too: staff, who read the order, and someone who reads her holder
    // are told its test does not exist.
    value(await fill(kit.db, await as(), other.id, { answers: { paymentMethod: 'transfer' } }))
    value(await act(kit.db, await as(), other.id, 'complete'))
    const staff = await kit.middle()
    const staffReads = await authorize(kit.db, staff.rights, 'subscription.read', {
      kind: 'subscription',
      id: other.id,
    })
    expect(staffReads.allowed).toBe(true)
    expect(refusal(await appropriatenessOf(kit.db, staff, other.id))).toMatchObject({
      status: 404,
    })
    const viewer = randomUUID()
    await directInvestor(viewer, randomUUID(), 7)
    await kit.db.insert(t.accessGrant).values({
      userId: viewer,
      scope: 'holder',
      holderId: holder,
      role: 'viewer',
      startsAt: new Date('2026-01-01'),
    })
    const reader = await kit.as(viewer, 'investor')
    // She can read the order itself; its test is hers.
    const reads = await authorize(kit.db, reader.rights, 'subscription.read', {
      kind: 'subscription',
      id: other.id,
    })
    expect(reads.allowed).toBe(true)
    expect(refusal(await appropriatenessOf(kit.db, reader, other.id))).toMatchObject({
      status: 404,
    })
  })

  it('reads the last attempt as final when none is left, whichever order took the one before', async () => {
    const user = randomUUID()
    const holder = randomUUID()
    await directInvestor(user, holder, 8)
    const as = () => kit.as(user, 'investor')
    const low = { ...GOOD_EVERGREEN, K1: 'a', K2: 'a', K3: 'b' }
    const a = await directDraft(VCE3_A, 2_500_000, as, holder)
    const b = await directDraft(VCE3_A, 2_500_000, as, holder)
    expect(value(await takeTest(kit.db, await as(), a.id, low)).result).toBe('blocked')
    expect(value(await takeTest(kit.db, await as(), b.id, GOOD_EVERGREEN)).result).toBe(
      'appropriate',
    )
    const again = value(await takeTest(kit.db, await as(), a.id, low))
    expect([again.attempt, again.reasons.includes('final')]).toEqual([2, true])
    const read = value(await appropriatenessOf(kit.db, await as(), a.id))
    expect([read.attemptsLeft, read.latest?.reasons.includes('final')]).toEqual([0, true])
  })

  it('saves her answers as she chooses them, until « Voir le résultat » (D1 Test, PRD 1.3)', async () => {
    const user = randomUUID()
    const holder = randomUUID()
    await directInvestor(user, holder, 9)
    const as = () => kit.as(user, 'investor')
    const order = await directDraft(VCE3_A, 2_500_000, as, holder)
    const w = await as()
    const saved = value(
      await saveTestDraft(kit.db, w, order.id, { answers: { K1: 'a', E1: ['shares'] } }),
    )
    expect(saved).toEqual({ answers: { K1: 'a', E1: ['shares'] }, savedAt: w.now })
    // A change, and an answer cleared.
    const next = value(
      await saveTestDraft(kit.db, await as(), order.id, { answers: { K1: null, K2: 'b' } }),
    )
    expect(next.answers).toEqual({ E1: ['shares'], K2: 'b' })
    expect(value(await appropriatenessOf(kit.db, await as(), order.id)).draft).toEqual(next)
    // A question or a value unknown is refused by name, and nothing is saved.
    for (const [answers, fields] of [
      [
        { Z9: 'a', K3: 'z' },
        { Z9: 'unknown', K3: 'invalid' },
      ],
      [{ E1: [] }, { E1: 'invalid' }],
      ['K1', { answers: 'required' }],
      [{}, { answers: 'required' }],
    ] as const) {
      expect(refusal(await saveTestDraft(kit.db, await as(), order.id, { answers }))).toEqual({
        ok: false,
        status: 400,
        error: 'invalid',
        fields,
      })
    }
    // Hers alone: the middle office and another investor save nothing.
    expect(
      refusal(await saveTestDraft(kit.db, await kit.middle(), order.id, { answers: { K1: 'a' } })),
    ).toMatchObject({ status: 404 })
    expect(
      refusal(await saveTestDraft(kit.db, await investor(), order.id, { answers: { K1: 'a' } })),
    ).toMatchObject({ status: 404 })
    // Her history holds a staff line naming the questions saved, never the answers.
    const lines = await kit.db
      .select({ after: t.timelineEvent.after, visible: t.timelineEvent.visibleToClient })
      .from(t.timelineEvent)
      .where(
        and(
          eq(t.timelineEvent.subjectId, order.id),
          eq(t.timelineEvent.action, 'suitability.draft_saved'),
        ),
      )
    expect(lines).toEqual([
      { after: { questions: ['K1', 'E1'] }, visible: 'no' },
      { after: { questions: ['K1', 'K2'] }, visible: 'no' },
    ])
    // « Voir le résultat »: the attempt takes the answers, the draft goes.
    value(await takeTest(kit.db, await as(), order.id, GOOD_EVERGREEN))
    expect(value(await appropriatenessOf(kit.db, await as(), order.id)).draft).toBeNull()
    // Deleting the order's draft takes its test's draft with it.
    const other = await directDraft(VCE3_A, 2_500_000, as, holder)
    value(await saveTestDraft(kit.db, await as(), other.id, { answers: { O1: 'yes' } }))
    value(await deleteDraft(kit.db, await as(), other.id))
    const left = await kit.db
      .select({ id: t.appropriatenessDraft.subscriptionId })
      .from(t.appropriatenessDraft)
      .where(eq(t.appropriatenessDraft.subscriptionId, other.id))
    expect(left).toEqual([])
  })

  it('is not read for an advised order, which has no test of its own', async () => {
    const [advised] = await kit.db
      .select({ id: t.subscription.id })
      .from(t.subscription)
      .where(
        and(
          eq(t.subscription.holderId, CLIENT_HOLDER),
          eq(t.subscription.channel, 'advised'),
          ne(t.subscription.status, 'draft'),
        ),
      )
      .limit(1)
    const client = await kit.as(PEOPLE.client, 'investor')
    expect(refusal(await appropriatenessOf(kit.db, client, advised?.id as string))).toMatchObject({
      status: 409,
    })
    // Nor saves the test of an advised order she completes: her adviser assesses it.
    const [was] = await kit.db
      .select({ status: t.subscription.status })
      .from(t.subscription)
      .where(eq(t.subscription.id, advised?.id as string))
    await kit.db
      .update(t.subscription)
      .set({ status: 'awaiting_investor' })
      .where(eq(t.subscription.id, advised?.id as string))
    const saved = await saveTestDraft(kit.db, await kit.client(), advised?.id as string, {
      answers: { K1: 'a' },
    })
    await kit.db
      .update(t.subscription)
      .set({ status: was?.status })
      .where(eq(t.subscription.id, advised?.id as string))
    expect(refusal(saved)).toMatchObject({ status: 409, current: 'advised' })
  })

  it('refuses an ELTIF order below the house score, when compliance sets one (INV-46)', async () => {
    await kit.db
      .insert(t.parameter)
      .values({ key: REFUSAL_PARAMETER, value: 4 })
      .onConflictDoUpdate({ target: t.parameter.key, set: { value: 4 } })
    const draft = await directDraft(EPIC_A1)
    const outcome = value(
      await takeTest(kit.db, await investor(), draft.id, { ...GOOD, K1: 'a', K2: 'a' }),
    )
    expect([outcome.result, outcome.reasons.includes('house_refusal')]).toEqual(['blocked', true])
    await kit.db.delete(t.parameter).where(eq(t.parameter.key, REFUSAL_PARAMETER))
    // Read after compliance lifted the score: still the house's refusal, not a « not suitable »,
    // and the order closed, with no other attempt (D1 TestEltifRefuse).
    const read = value(await appropriatenessOf(kit.db, await investor(), draft.id))
    expect([read.latest?.result, read.latest?.reasons.includes('house_refusal')]).toEqual([
      'blocked',
      true,
    ])
    expect([read.blocked, read.attemptsLeft, read.houseRefusal]).toEqual([true, 0, true])
    expect(refusal(await takeTest(kit.db, await investor(), draft.id, GOOD))).toMatchObject({
      current: 'house_refusal',
    })
    // Nor saves an answer of it.
    expect(
      refusal(await saveTestDraft(kit.db, await investor(), draft.id, { answers: { K1: 'a' } })),
    ).toMatchObject({ current: 'house_refusal' })
    // Nor on a new order of the fund while the refusal is valid, the refused draft deleted.
    value(await deleteDraft(kit.db, await investor(), draft.id))
    const again = await directDraft(EPIC_A1)
    const fresh = value(await appropriatenessOf(kit.db, await investor(), again.id))
    expect([fresh.blocked, fresh.attemptsLeft, fresh.latest, fresh.houseRefusal]).toEqual([
      true,
      0,
      null,
      true,
    ])
    expect(refusal(await takeTest(kit.db, await investor(), again.id, GOOD))).toMatchObject({
      current: 'house_refusal',
    })
    // The refusal holds for the fund it assessed only: read as another fund's, it closes nothing.
    const [statement] = await kit.db
      .select({ id: t.document.id, fundId: t.document.fundId })
      .from(t.document)
      .innerJoin(t.suitability, eq(t.suitability.reportDocumentId, t.document.id))
      .where(and(eq(t.suitability.holderId, HOLDER), eq(t.suitability.result, 'blocked')))
    const [elsewhere] = await kit.db
      .select({ id: t.fund.id })
      .from(t.fund)
      .where(ne(t.fund.id, statement?.fundId as string))
      .limit(1)
    await kit.db
      .update(t.document)
      .set({ fundId: elsewhere?.id })
      .where(eq(t.document.id, statement?.id as string))
    expect(value(await appropriatenessOf(kit.db, await investor(), again.id)).blocked).toBe(false)
    await kit.db
      .update(t.document)
      .set({ fundId: statement?.fundId })
      .where(eq(t.document.id, statement?.id as string))
    // Once the refused test is no longer valid, the fund is offered again (the tests below).
    await kit.db
      .update(t.suitability)
      .set({ validUntil: '2026-01-01' })
      .where(and(eq(t.suitability.holderId, HOLDER), eq(t.suitability.result, 'blocked')))
    expect(value(await appropriatenessOf(kit.db, await investor(), again.id)).blocked).toBe(false)
  })
})

describe('a direct order opened by the middle office (7.4, rule 1; issue #30)', () => {
  const noticesOf = (id: string) =>
    kit.db
      .select({ code: t.notification.code, to: t.notification.recipientUserId })
      .from(t.notification)
      .where(eq(t.notification.subjectId, id))
  const actionsOf = async (id: string, userId: string, audience: 'investor' | 'backoffice') => {
    const [sub] = await kit.db.select().from(t.subscription).where(eq(t.subscription.id, id))
    if (!sub) throw new Error('no subscription')
    return availableActions(kit.db, await kit.rights(userId, audience), sub)
  }

  it('is handed to the investor by the middle office, then follows the direct path', async () => {
    const user = randomUUID()
    const holder = randomUUID()
    await directInvestor(user, holder, 3)
    const holderWriter = () => kit.as(user, 'investor')
    const draft = await directDraft(VCE3_A, 2_500_000, kit.middle, holder)
    expect([draft.channel, draft.status]).toEqual(['direct', 'draft'])
    // The test is the holder's, who does not read a draft staff started: the middle office
    // cannot complete the order itself.
    expect(refusal(await act(kit.db, await kit.middle(), draft.id, 'complete'))).toMatchObject({
      fields: { appropriateness: 'required' },
    })
    expect(
      refusal(await takeTest(kit.db, await holderWriter(), draft.id, GOOD_EVERGREEN)),
    ).toMatchObject({ status: 404 })
    // The hand-over is offered to the middle office, and to it alone: an adviser has no right
    // on a holder with no adviser.
    expect(
      (await actionsOf(draft.id, PEOPLE.middle, 'backoffice')).includes('send_to_client'),
    ).toBe(true)
    expect(
      refusal(await act(kit.db, await kit.adviser(), draft.id, 'send_to_client')),
    ).toMatchObject({ status: 404 })
    // Among the staff, who all read a draft staff started, the right to fill the order decides:
    // sales, compliance and an administrator are neither offered the hand-over nor allowed it.
    for (const staff of [PEOPLE.sales, PEOPLE.compliance, PEOPLE.admin]) {
      expect((await actionsOf(draft.id, staff, 'backoffice')).includes('send_to_client')).toBe(
        false,
      )
      expect(
        refusal(await act(kit.db, await kit.as(staff, 'backoffice'), draft.id, 'send_to_client')),
      ).toMatchObject({ status: 403 })
    }
    const handed = value(await act(kit.db, await kit.middle(), draft.id, 'send_to_client'))
    // Opened by the middle office, a direct order's amount is still the investor's (INV-52).
    value(await fill(kit.db, await holderWriter(), draft.id, { amount: 3_000_000 }))
    expect([handed.status, handed.ownerRole]).toEqual(['awaiting_investor', 'investor'])
    // N1 goes to the holder, as for an order an adviser prepared; the line is the hand-over's,
    // with no reason: this is the path, not a forced step.
    expect(await noticesOf(draft.id)).toEqual([{ code: 'N1', to: user }])
    const [line] = await kit.db
      .select()
      .from(t.timelineEvent)
      .where(
        and(
          eq(t.timelineEvent.subjectId, draft.id),
          eq(t.timelineEvent.action, 'subscription.send_to_client'),
        ),
      )
    expect([line?.actorUserId, line?.reason, line?.after]).toEqual([
      PEOPLE.middle,
      null,
      { status: 'awaiting_investor', ownerRole: 'investor' },
    ])
    // Past the draft the middle office still never answers the test (7.4, rule 5).
    expect(
      refusal(await takeTest(kit.db, await kit.middle(), draft.id, GOOD_EVERGREEN)),
    ).toMatchObject({ status: 403 })
    expect(refusal(await act(kit.db, await holderWriter(), draft.id, 'complete'))).toMatchObject({
      fields: { appropriateness: 'required' },
    })
    value(await takeTest(kit.db, await holderWriter(), draft.id, GOOD_EVERGREEN))
    expect(value(await act(kit.db, await holderWriter(), draft.id, 'complete')).status).toBe(
      'awaiting_signature',
    )
    // Out of draft, her answers are no longer saved.
    expect(
      refusal(
        await saveTestDraft(kit.db, await holderWriter(), draft.id, { answers: { K1: 'a' } }),
      ),
    ).toMatchObject({ status: 409, current: 'awaiting_signature' })
  })

  it('is never handed over by an investor, whose own draft the middle office does not hand either', async () => {
    const user = randomUUID()
    const holder = randomUUID()
    await directInvestor(user, holder, 4)
    const holderWriter = () => kit.as(user, 'investor')
    const own = await directDraft(VCE3_A, 2_500_000, holderWriter, holder)
    expect((await actionsOf(own.id, user, 'investor')).includes('send_to_client')).toBe(false)
    expect(
      refusal(await act(kit.db, await holderWriter(), own.id, 'send_to_client')),
    ).toMatchObject({ status: 403 })
    // A draft is its initiator's alone (7.1): the middle office does not see this one.
    expect(refusal(await act(kit.db, await kit.middle(), own.id, 'send_to_client'))).toMatchObject({
      status: 404,
    })
    expect(
      (await kit.db.select().from(t.subscription).where(eq(t.subscription.id, own.id)))[0]?.status,
    ).toBe('draft')
  })

  it('keeps the forced step, with its reason, for the cases off the path (7.4, rule 2)', async () => {
    const user = randomUUID()
    const holder = randomUUID()
    await directInvestor(user, holder, 5)
    const draft = await directDraft(VCE3_A, 2_500_000, kit.middle, holder)
    const forced = value(
      await act(kit.db, await kit.middle(), draft.id, 'take_over', {
        to: 'awaiting_investor',
        reason: 'Ordre reçu sur papier',
      }),
    )
    expect(forced.status).toBe('awaiting_investor')
    // Once with the investor, the hand-over has nothing left to hand.
    expect(
      refusal(await act(kit.db, await kit.middle(), draft.id, 'send_to_client')),
    ).toMatchObject({ error: 'wrong_status' })
  })
})

describe('an ELTIF order', () => {
  it('may be withdrawn for two weeks after signing, even funded, and the payment is refunded', async () => {
    const draft = await directDraft(EPIC_A1)
    // Not suitable (no loss bearable): the investor goes on after an express consent (30(1)).
    expect(
      value(await takeTest(kit.db, await investor(), draft.id, { ...GOOD_EVERGREEN, O2: 'none' }))
        .result,
    ).toBe('warning')
    value(await acknowledgeResult(kit.db, await investor(), draft.id))
    const signed = await toSigned(draft.id)
    expect(signed.withdrawalEndsAt instanceof Date).toBe(true)
    // BO-21, line 7: the result, its express consent and its suitability statement; without the
    // statement the line blocks.
    const line7 = async () =>
      value(await getChecks(kit.db, (await kit.middle()).rights, draft.id)).lines.find(
        (l) => l.n === 7,
      )
    const evidence = await line7()
    expect([evidence?.result, evidence?.code, evidence?.params.result]).toEqual([
      'ok',
      'eltif',
      'warning',
    ])
    const [test] = await kit.db
      .select()
      .from(t.suitability)
      .where(eq(t.suitability.subscriptionId, draft.id))
    expect(evidence?.params.statement).toBe(test?.reportDocumentId)
    await kit.db
      .update(t.suitability)
      .set({ reportDocumentId: null })
      .where(eq(t.suitability.subscriptionId, draft.id))
    expect([(await line7())?.result, (await line7())?.code]).toEqual(['block', 'eltif_missing'])
    await kit.db
      .update(t.suitability)
      .set({ reportDocumentId: test?.reportDocumentId })
      .where(eq(t.suitability.subscriptionId, draft.id))
    expect(value(await kit.check(await kit.middle(), draft.id)).status).toBe('approved')
    value(await simulateIncoming(kit.db, await kit.middle(), draft.id, 'exact'))
    const cancelled = value(
      await act(kit.db, await investor(), draft.id, 'cancel', { reason: 'Je me rétracte' }),
    )
    expect(cancelled.status).toBe('cancelled')
    const payments = await kit.db
      .select({ status: t.payment.status })
      .from(t.payment)
      .where(eq(t.payment.subscriptionId, draft.id))
    expect(payments.map((p) => p.status)).toEqual(['refunded'])
  })

  it('on a closed-ended ELTIF (VFC 3), runs the suitability with its statement, and its two weeks end with the subscription period', async () => {
    // VFC 3's rules: approved as an ELTIF on 10 April 2025; article 9.1, a request sent during
    // the subscription period and within two weeks of subscribing (#619).
    const draft = await directDraft(VFC3_A)
    expect(value(await appropriatenessOf(kit.db, await investor(), draft.id))).toMatchObject({
      regime: 'eltif_suitability',
      profile: 'closed_ended',
    })
    expect(value(await takeTest(kit.db, await investor(), draft.id, GOOD)).result).toBe(
      'appropriate',
    )
    const [test] = await kit.db
      .select()
      .from(t.suitability)
      .where(eq(t.suitability.subscriptionId, draft.id))
    expect(typeof test?.reportDocumentId).toBe('string')
    const signed = await toSigned(draft.id)
    const days = (signed.withdrawalEndsAt as Date).getTime() - (signed.signedAt as Date).getTime()
    expect(days).toBe(14 * 86_400_000)
    const lines = value(await getChecks(kit.db, (await kit.middle()).rights, draft.id)).lines
    expect(lines.filter((l) => l.n === 7 || l.n === 14).map((l) => l.code)).toEqual([
      'eltif',
      'eltif',
    ])
    // An order the seed wrote signed with no end of its own (QFC's, of 2021) reads its days from
    // its signature, not « a period runs from the signature ».
    await kit.db
      .update(t.subscription)
      .set({ withdrawalEndsAt: null })
      .where(eq(t.subscription.id, draft.id))
    const seeded = value(await getChecks(kit.db, (await kit.middle()).rights, draft.id)).lines
    const line14 = seeded.find((l) => l.n === 14)
    expect([line14?.code, line14?.params.until]).toEqual([
      'eltif',
      (signed.withdrawalEndsAt as Date).toISOString(),
    ])
    // Signed in the last days of the period (the seed ends it on 30 April 2027): the right ends
    // with the period, at midnight in Paris, not 14 days later.
    const late = await directDraft(VFC3_A)
    value(await takeTest(kit.db, await investor(), late.id, GOOD))
    const lateSigned = await toSigned(late.id, new Date('2027-04-25T10:00:00.000Z'))
    expect(lateSigned.withdrawalEndsAt?.toISOString()).toBe('2027-04-30T22:00:00.000Z')
  })

  it('cannot be cancelled once funded after the two weeks', async () => {
    const draft = await directDraft(EPIC_A1)
    value(await takeTest(kit.db, await investor(), draft.id, GOOD_EVERGREEN))
    const signed = await toSigned(draft.id, new Date(Date.now() - 20 * 86_400_000))
    expect(signed.withdrawalEndsAt instanceof Date).toBe(true)
    value(await kit.check(await kit.middle(), draft.id))
    value(await simulateIncoming(kit.db, await kit.middle(), draft.id, 'exact'))
    expect(
      refusal(await act(kit.db, await investor(), draft.id, 'cancel', { reason: 'Trop tard' })),
    ).toMatchObject({ error: 'wrong_status', current: 'funded' })
  })
})

describe('the payment', () => {
  it('is received, then rejected when another entity paid, and a new one is expected', async () => {
    const draft = await directDraft(VCE3_A)
    value(await takeTest(kit.db, await investor(), draft.id, GOOD_EVERGREEN))
    await toSigned(draft.id)
    value(await kit.check(await kit.middle(), draft.id))
    const mismatch = value(
      await simulateIncoming(kit.db, await kit.middle(), draft.id, 'other_payer'),
    )
    expect(mismatch.status).toBe('mismatch')
    const lines = await kit.db
      .select({ action: t.timelineEvent.action })
      .from(t.timelineEvent)
      .where(eq(t.timelineEvent.subjectId, mismatch.id))
      .orderBy(t.timelineEvent.occurredAt)
    expect(lines.map((l) => l.action)).toEqual([
      'payment.expected',
      'payment.received',
      'payment.mismatch',
    ])
    expect(refusal(await rejectPayment(kit.db, await kit.middle(), mismatch.id, ''))).toMatchObject(
      {
        fields: { reason: 'required' },
      },
    )
    expect(
      refusal(await rejectPayment(kit.db, await investor(), mismatch.id, 'Non')),
    ).toMatchObject({ error: 'forbidden' })
    expect(value(await sendBack(mismatch.id, 'Payeur tiers')).status).toBe('rejected')
    const after = value(await simulateIncoming(kit.db, await kit.middle(), draft.id, 'exact'))
    expect([after.status, after.reference.endsWith('-2')]).toEqual(['matched', true])
    const [sub] = await kit.db
      .select({ status: t.subscription.status })
      .from(t.subscription)
      .where(eq(t.subscription.id, draft.id))
    expect(sub?.status).toBe('funded')
  })
})
