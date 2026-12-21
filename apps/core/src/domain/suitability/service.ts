import { and, desc, eq, gte, inArray, isNull, sql } from 'drizzle-orm'
import { authorize } from '../access/authorize'
import type { Database } from '../db/client'
import * as t from '../db/schema'
import { type Storage, StorageUnavailable } from '../documents/storage'
import { fundAt } from '../funds/as-of'
import {
  atomically,
  forbidden,
  invalid,
  notFound,
  type Outcome,
  ok,
  Refused,
  wrongStatus,
} from '../outcome'
import { record, type Tx, type Writer } from '../write'
import {
  type Answers,
  asksE3,
  assess,
  COMMON,
  criteriaOf,
  invalidAnswers,
  KNOWLEDGE,
  kept,
  MAX_ATTEMPTS,
  missedQuestions,
  PER_PROFILE,
  type Profile,
  QUESTIONS,
  questionsOf,
  type Regime,
  SUSTAINABILITY,
  validAnswer,
} from './appropriateness'
import { ownHolder, preferencesNow, sustainabilityAnswers } from './preferences'
import { distributes, issueStatement } from './statement'
import { sustainabilityOf } from './sustainability'

/**
 * The line of each save of the test's draft, one per answer given: staff's, on the order's own
 * history; a holder's history leaves it out (BO-31, `reads/history.ts`).
 */
export const DRAFT_SAVED = 'suitability.draft_saved'

export type Suitability = typeof t.suitability.$inferSelect

/** INV-46: a result is valid for a set period (parameter, two years by default [P]). */
export const VALIDITY_PARAMETER = 'suitability.validity_years'
/** INV-46: one second attempt only (parameter). */
export const ATTEMPTS_PARAMETER = 'suitability.max_attempts'
/** INV-46, house choice [P][V]: refuse an ELTIF order below this score; none by default. */
export const REFUSAL_PARAMETER = 'suitability.eltif_refuse_below'
const OPEN_TO_TEST = ['draft', 'awaiting_investor'] as const
/** An ELTIF's statement needs the bucket; any other test does not. Rolls the result back. */
const bucket = (storage: Storage | null) => {
  if (!storage) throw new StorageUnavailable()
  return storage
}

async function parameter(tx: Tx | Database, key: string): Promise<unknown> {
  const [row] = await tx
    .select({ value: t.parameter.value })
    .from(t.parameter)
    .where(eq(t.parameter.key, key))
  return row?.value
}
const maxAttempts = async (tx: Tx | Database) => {
  const v = await parameter(tx, ATTEMPTS_PARAMETER)
  return typeof v === 'number' && v >= 1 ? v : MAX_ATTEMPTS
}

/** The holder's valid results for one liquidity profile, newest first, whatever the order. */
async function validResults(tx: Tx | Database, holderId: string, profile: string, today: string) {
  return tx
    .select()
    .from(t.suitability)
    .where(
      and(
        eq(t.suitability.holderId, holderId),
        eq(t.suitability.type, 'appropriateness_test'),
        eq(t.suitability.liquidityProfile, profile),
        gte(t.suitability.validUntil, today),
      ),
    )
    .orderBy(desc(t.suitability.doneAt))
}

/**
 * The blocked results in a row, newest first, for the holder and the profile: a run as long as
 * the attempts allowed closes the direct channel for that profile while it is valid (INV-47),
 * whichever order it was taken for, a deleted draft's included.
 */
const blockedRun = (rows: Suitability[]) => {
  let n = 0
  for (const r of rows) {
    if (r.result !== 'blocked') break
    n++
  }
  return n
}

/** What a second attempt keeps from the blocked one: all but the knowledge questions. */
const KEPT_AFTER_BLOCK = [
  ...QUESTIONS.filter((q) => !(KNOWLEDGE as readonly string[]).includes(q)),
  ...SUSTAINABILITY,
]

/**
 * A gap the holder has not adapted her preferences to: the order does not go on (#35, rule 4).
 * Never on a refused result: nothing goes on there, and nothing is to adapt.
 */
const adaptationOwed = (row: Suitability, fundId: string) => {
  if (row.result === 'blocked') return false
  const s = sustainabilityOf(row, fundId)
  return Boolean(s && s.gaps.length > 0 && !s.adaptedAt)
}

/**
 * An ELTIF refused to the holder by the house's score (D1 TestEltifRefuse), on any order of the
 * fund while that test is valid: no other attempt is offered, and the fund is not offered to her
 * in the direct channel (INV-46). An ELTIF's « blocked » comes from the house's rule alone.
 */
async function refusedByHouse(
  tx: Tx | Database,
  isEltif: boolean,
  holderId: string,
  fundId: string,
  today: string,
) {
  if (!isEltif) return false
  // The fund its statement assesses (every ELTIF result has one), which a deleted draft keeps.
  const [latest] = await tx
    .select({ result: t.suitability.result })
    .from(t.suitability)
    .innerJoin(t.document, eq(t.document.id, t.suitability.reportDocumentId))
    .where(
      and(
        eq(t.suitability.holderId, holderId),
        eq(t.suitability.type, 'appropriateness_test'),
        eq(t.document.fundId, fundId),
        gte(t.suitability.validUntil, today),
      ),
    )
    .orderBy(desc(t.suitability.doneAt))
    .limit(1)
  return latest?.result === 'blocked'
}

/**
 * INV-46 and INV-47: the test and its acceptance are the holder's own, never another user's on
 * their behalf. A person holder acts through the user who is that person; a legal entity, through
 * one who signs for it.
 */
async function actsAsHolder(db: Database, w: Writer, subscriptionId: string): Promise<boolean> {
  const [row] = await db
    .select({ type: t.holder.type, personId: t.holder.personId })
    .from(t.subscription)
    .innerJoin(t.holder, eq(t.holder.id, t.subscription.holderId))
    .where(eq(t.subscription.id, subscriptionId))
  if (!row) return false
  if (row.type === 'legal_entity') {
    const target = { kind: 'subscription', id: subscriptionId } as const
    return (await authorize(db, w.rights, 'subscription.sign', target)).allowed
  }
  const [user] = await db
    .select({ personId: t.appUser.personId })
    .from(t.appUser)
    .where(eq(t.appUser.id, w.rights.userId))
  return Boolean(user?.personId) && user?.personId === row.personId
}

async function orderOf(tx: Tx, subscriptionId: string) {
  const [sub] = await tx
    .select()
    .from(t.subscription)
    .where(eq(t.subscription.id, subscriptionId))
    .for('update')
  if (!sub) throw new Refused(notFound())
  const [current] = await tx.select().from(t.fund).where(eq(t.fund.id, sub.fundId))
  if (!current) throw new Refused(notFound())
  // BO-61: the order's regime and liquidity profile as they stood when it was opened.
  return { sub, fund: await fundAt(tx, current, sub.createdAt) }
}

/**
 * The investor answers the test for a direct order (8.3, INV-46). Never on behalf (7.4, rule 5).
 * The answers asked once (knowledge common to both profiles, experience, O2, O3) are taken from
 * the holder's latest valid test that was not blocked, when left out; K1 and K5 from the latest
 * of this liquidity profile; O1 is asked for each order. Every attempt is stored and kept, a
 * deleted draft's too; the attempts are counted per holder and profile, not per order.
 */
export async function takeTest(
  db: Database,
  w: Writer,
  subscriptionId: string,
  given: Answers,
  storage: Storage | null,
): Promise<Outcome<Suitability & { reasons: string[]; missed: string[] }>> {
  const decision = await authorize(db, w.rights, 'subscription.fill', {
    kind: 'subscription',
    id: subscriptionId,
  })
  if (!decision.allowed) return decision.status === 404 ? notFound() : forbidden()
  if (w.rights.audience !== 'investor' || w.onBehalfOfHolderId) return forbidden()
  if (!(await actsAsHolder(db, w, subscriptionId))) return forbidden()
  return atomically(db, async (tx) => {
    const { sub, fund } = await orderOf(tx, subscriptionId)
    if (sub.channel !== 'direct') return wrongStatus(sub.channel)
    if (!(OPEN_TO_TEST as readonly string[]).includes(sub.status)) return wrongStatus(sub.status)
    const holderId = sub.holderId as string
    const today = w.now.toISOString().slice(0, 10)
    const profile = fund.fundType as Profile
    // The house's refusal first: the screen it opens is not the one of no attempt left.
    if (await refusedByHouse(tx, fund.isEltif, holderId, fund.id, today)) {
      return wrongStatus('house_refusal')
    }
    const regime: Regime = fund.isEltif ? 'eltif_suitability' : 'appropriateness'
    const at = await standing(tx, sub.id, holderId, profile, today)
    const { allowed } = at
    if (at.attemptsLeft === 0) return wrongStatus('no_attempt_left')
    const attempt = at.attempt
    const given2: Answers = { ...given }
    // Her preferences, when kept from an earlier test, are kept whole: S2 and its details follow
    // S1 (#35, rule 5).
    if ('S1' in at.reused) for (const k of SUSTAINABILITY) delete given2[k]
    for (const [k, v] of Object.entries(at.reused)) {
      const target = given2 as Record<string, unknown>
      if (target[k] === undefined) target[k] = v
    }
    // Sustainability is an ELTIF's alone, S2 follows « Oui », a detail its criterion (#35).
    const answers = kept(given2, regime)
    // E3 is not asked of someone with no unlisted investment, and not kept (D1 v203).
    if (!asksE3(answers)) delete answers.E3
    const fields = invalidAnswers(answers, regime)
    if (Object.keys(fields).length > 0) return invalid(fields)
    const refuseBelow = await parameter(tx, REFUSAL_PARAMETER)
    const outcome = assess({
      answers,
      profile,
      regime,
      attempt,
      fundDistributes: await distributes(tx, fund.id),
      lifeYears: fund.horizonYears,
      refuseBelow: typeof refuseBelow === 'number' ? refuseBelow : null,
      maxAttempts: allowed,
    })
    const validity = await parameter(tx, VALIDITY_PARAMETER)
    const years = typeof validity === 'number' ? validity : 2
    const until = new Date(w.now)
    until.setUTCFullYear(until.getUTCFullYear() + years)
    const [row] = await tx
      .insert(t.suitability)
      .values({
        holderId,
        type: 'appropriateness_test',
        liquidityProfile: profile,
        answers,
        result: outcome.result,
        score: outcome.score,
        attempt,
        doneBy: w.rights.userId,
        doneAt: w.now,
        validUntil: until.toISOString().slice(0, 10),
        subscriptionId: sub.id,
      })
      .returning()
    let result = row as Suitability
    // An ELTIF's result, suitable or not, comes with its suitability statement (30(1)); a house
    // refusal states the assessment too (30(1): after any assessment).
    const statementId = fund.isEltif ? await issueStatement(tx, w, bucket(storage), result) : null
    if (statementId) result = { ...result, reportDocumentId: statementId }
    // The timeline names the result, never the answers.
    await record(tx, w, {
      subjectType: 'subscription',
      subjectId: sub.id,
      holderId,
      action: 'suitability.test_taken',
      after: {
        result: outcome.result,
        attempt,
        regime: fund.isEltif ? 'eltif' : 'standard',
        statementId,
      },
    })
    // « Voir le résultat »: the answers are the attempt's now, the draft goes.
    await tx.delete(t.appropriatenessDraft).where(eq(t.appropriatenessDraft.subscriptionId, sub.id))
    return ok({ ...result, reasons: outcome.reasons, missed: missedQuestions(answers, profile) })
  })
}

/**
 * « Enregistré à » (D1 Test, investor PRD 1.3 [D]): the holder saves her answers as she chooses
 * them, before « Voir le résultat ». Partial `{ answers }`: a key per question, at one of its
 * codes (E1 a list), `null` clearing one; a question or a value unknown is refused by name. Her
 * own, on an order still open to the test, as the test itself.
 */
export async function saveTestDraft(
  db: Database,
  w: Writer,
  subscriptionId: string,
  input: { answers?: unknown },
): Promise<Outcome<{ answers: Record<string, unknown>; savedAt: Date }>> {
  const decision = await authorize(db, w.rights, 'subscription.fill', {
    kind: 'subscription',
    id: subscriptionId,
  })
  if (!decision.allowed) return decision.status === 404 ? notFound() : forbidden()
  if (w.rights.audience !== 'investor' || w.onBehalfOfHolderId) return forbidden()
  if (!(await actsAsHolder(db, w, subscriptionId))) return forbidden()
  const given = input.answers
  if (
    typeof given !== 'object' ||
    given === null ||
    Array.isArray(given) ||
    Object.keys(given).length === 0
  ) {
    return invalid({ answers: 'required' })
  }
  const fields: Record<string, string> = {}
  for (const [k, v] of Object.entries(given)) {
    if (!([...QUESTIONS, ...SUSTAINABILITY] as readonly string[]).includes(k)) fields[k] = 'unknown'
    else if (v !== null && !validAnswer(k, v)) fields[k] = 'invalid'
  }
  if (Object.keys(fields).length > 0) return invalid(fields)
  return atomically(db, async (tx) => {
    const { sub, fund } = await orderOf(tx, subscriptionId)
    if (sub.channel !== 'direct') return wrongStatus(sub.channel)
    if (!(OPEN_TO_TEST as readonly string[]).includes(sub.status)) return wrongStatus(sub.status)
    const holderId = sub.holderId as string
    const today = w.now.toISOString().slice(0, 10)
    if (await refusedByHouse(tx, fund.isEltif, holderId, fund.id, today)) {
      return wrongStatus('house_refusal')
    }
    const at = await standing(tx, sub.id, holderId, fund.fundType as Profile, today)
    if (at.attemptsLeft === 0) return wrongStatus('no_attempt_left')
    const [before] = await tx
      .select({ answers: t.appropriatenessDraft.answers })
      .from(t.appropriatenessDraft)
      .where(eq(t.appropriatenessDraft.subscriptionId, sub.id))
    const answers: Record<string, unknown> = { ...(before?.answers ?? {}) }
    for (const [k, v] of Object.entries(given)) {
      if (v === null) delete answers[k]
      else answers[k] = v
    }
    await tx
      .insert(t.appropriatenessDraft)
      .values({ subscriptionId: sub.id, answers, savedBy: w.rights.userId, savedAt: w.now })
      .onConflictDoUpdate({
        target: t.appropriatenessDraft.subscriptionId,
        set: { answers, savedBy: w.rights.userId, savedAt: w.now },
      })
    // Staff's line, naming the questions saved, never the answers.
    await record(tx, w, {
      subjectType: 'subscription',
      subjectId: sub.id,
      holderId,
      action: DRAFT_SAVED,
      after: { questions: Object.keys(given) },
      staffOnly: true,
    })
    return ok({ answers, savedAt: w.now })
  })
}

/**
 * Where the holder stands for a liquidity profile and an order (INV-46): the attempts allowed,
 * taken on the order and blocked in a row for the profile, the next attempt's number, and the
 * answers reused from earlier tests. Reused from the latest valid test that was not blocked: the
 * common answers from any profile, K1 and K5 from this profile only; a value no longer one of
 * its question's codes is asked again.
 */
async function standing(
  tx: Tx | Database,
  subscriptionId: string,
  holderId: string,
  profile: Profile,
  today: string,
) {
  const allowed = await maxAttempts(tx)
  const tries = await tx
    .select()
    .from(t.suitability)
    .where(
      and(
        eq(t.suitability.subscriptionId, subscriptionId),
        eq(t.suitability.type, 'appropriateness_test'),
      ),
    )
    .orderBy(desc(t.suitability.doneAt))
  const results = await validResults(tx, holderId, profile, today)
  const run = blockedRun(results)
  const [earlier] = await tx
    .select()
    .from(t.suitability)
    .where(
      and(
        eq(t.suitability.holderId, holderId),
        eq(t.suitability.type, 'appropriateness_test'),
        inArray(t.suitability.result, ['appropriate', 'warning']),
        gte(t.suitability.validUntil, today),
      ),
    )
    .orderBy(desc(t.suitability.doneAt))
    .limit(1)
  const sameProfile = results.find((r) => r.result !== 'blocked')
  const reused: Record<string, unknown> = {}
  const take = (keys: readonly string[], from?: Suitability) => {
    const stored = (from?.answers ?? {}) as Record<string, unknown>
    for (const k of keys) if (validAnswer(k, stored[k])) reused[k] = stored[k]
  }
  take(COMMON, earlier)
  take(PER_PROFILE, sameProfile)
  // #35, rule 5: her sustainability preferences, from the latest valid test that asked them
  // (an ELTIF's), or as she changed them since from her file (#1110), reused for her next ELTIF
  // orders. A test of another regime asks none.
  const preferring = await preferencesNow(tx, holderId, today)
  if (preferring) take(SUSTAINABILITY, { answers: preferring.answers } as Suitability)
  // D1 TestSecondEssai (« Répondre une seconde fois », on the same order): after a blocked
  // attempt of this order, only the five knowledge questions are asked again; her experience
  // and objectives are kept from it. A new order asks O1 again, as any order (INV-46).
  if (tries[0]?.result === 'blocked') take(KEPT_AFTER_BLOCK, tries[0])
  // An earlier « 0 » on E2 left E3 unasked: it stays so while E2 is reused.
  if (reused.E2 === '0') reused.E3 = undefined
  const done = Math.max(tries.length, run)
  return {
    allowed,
    blocked: run >= allowed,
    attemptsLeft: Math.max(0, allowed - done),
    attempt: done + 1,
    reused,
  }
}

/**
 * INV-46 and INV-47, the test of a direct order as its screens read it (D1 Test,
 * TestSecondEssai, TestResultat): the regime and the profile; the questions to ask this time,
 * those not reused from an earlier valid test, E3 among them unless E2 is reused as « 0 »; the
 * attempts left and whether the holder is blocked for the profile; and the order's latest
 * attempt with its answers and the knowledge questions it missed (never the key). The holder's
 * own, as the test: anyone else is told the order does not exist.
 */
export async function appropriatenessOf(db: Database, w: Writer, subscriptionId: string) {
  const decision = await authorize(db, w.rights, 'subscription.read', {
    kind: 'subscription',
    id: subscriptionId,
  })
  if (!decision.allowed || w.rights.audience !== 'investor') return notFound()
  if (!(await actsAsHolder(db, w, subscriptionId))) return notFound()
  // A read, outside any transaction: no register lock, which every write takes.
  const [sub] = await db.select().from(t.subscription).where(eq(t.subscription.id, subscriptionId))
  if (!sub?.holderId) return notFound()
  const [current] = await db.select().from(t.fund).where(eq(t.fund.id, sub.fundId))
  if (!current) return notFound()
  if (sub.channel !== 'direct') return wrongStatus(sub.channel)
  const fund = await fundAt(db, current, sub.createdAt)
  const profile = fund.fundType as Profile
  const regime: Regime = fund.isEltif ? 'eltif_suitability' : 'appropriateness'
  const today = w.now.toISOString().slice(0, 10)
  const at = await standing(db, sub.id, sub.holderId, profile, today)
  const latest = await latestTest(db, sub.id)
  const [draft] = await db
    .select()
    .from(t.appropriatenessDraft)
    .where(eq(t.appropriatenessDraft.subscriptionId, sub.id))
  const refused = await refusedByHouse(db, fund.isEltif, sub.holderId, fund.id, today)
  const attemptsLeft = refused ? 0 : at.attemptsLeft
  let attempt = null
  if (latest) {
    const answers = (latest.answers ?? {}) as Answers
    // The reasons of the result stored, not of today's parameters: an ELTIF's « blocked » is
    // the house's refusal even after compliance lifts its score, and « final » says that no
    // other attempt is offered now.
    const outcome = assess({
      answers,
      profile,
      regime,
      attempt: latest.attempt,
      fundDistributes: await distributes(db, fund.id),
      lifeYears: fund.horizonYears,
      refuseBelow:
        regime === 'eltif_suitability' && latest.result === 'blocked'
          ? Number.POSITIVE_INFINITY
          : null,
      maxAttempts: attemptsLeft === 0 ? 1 : Number.POSITIVE_INFINITY,
    })
    attempt = {
      attempt: latest.attempt,
      result: latest.result,
      score: latest.score,
      reasons: outcome.reasons,
      doneAt: latest.doneAt,
      validUntil: latest.validUntil,
      warningAcknowledgedAt: latest.warningAcknowledgedAt,
      reportDocumentId: latest.reportDocumentId,
      answers,
      missed: missedQuestions(answers, profile),
      /** #35: her preferences, the criteria the fund does not meet, and her adaptation. */
      sustainability: sustainabilityOf(latest, fund.id),
    }
  }
  return ok({
    regime,
    profile,
    // S2 follows S1: preferences kept from an earlier test are asked neither (#35, rule 5).
    ask: questionsOf(regime).filter((q) => !(q in at.reused) && !(q === 'S2' && 'S1' in at.reused)),
    attemptsLeft,
    blocked: at.blocked || refused,
    /** TestEltifRefuse rather than TestBloque: the house refused the fund to her. */
    houseRefusal: refused,
    /** « Enregistré à »: her answers saved before « Voir le résultat », hers alone. */
    draft: draft ? { answers: draft.answers, savedAt: draft.savedAt } : null,
    latest: attempt,
  })
}

/**
 * The investor acknowledges a warning (appropriateness) or gives the express consent of an ELTIF
 * found not suitable (ELTIF Regulation, 30(1)), and, where the fund does not meet her
 * sustainability preferences, adapts them for this order alone (#35, rule 4: `sustainability`,
 * required then, with the consent when there is one). Never on behalf.
 */
export async function acknowledgeResult(
  db: Database,
  w: Writer,
  subscriptionId: string,
  storage: Storage | null,
  input: { sustainability?: boolean } = {},
): Promise<Outcome<Suitability>> {
  const decision = await authorize(db, w.rights, 'subscription.fill', {
    kind: 'subscription',
    id: subscriptionId,
  })
  if (!decision.allowed) return decision.status === 404 ? notFound() : forbidden()
  if (w.rights.audience !== 'investor' || w.onBehalfOfHolderId) return forbidden()
  if (!(await actsAsHolder(db, w, subscriptionId))) return forbidden()
  return atomically(db, async (tx) => {
    const { sub, fund } = await orderOf(tx, subscriptionId)
    if (!(OPEN_TO_TEST as readonly string[]).includes(sub.status)) return wrongStatus(sub.status)
    const latest = await latestTest(tx, sub.id)
    if (!latest) return wrongStatus('no_test')
    const consent = latest.result === 'warning' && !latest.warningAcknowledgedAt
    const adapt = fund.isEltif && adaptationOwed(latest, fund.id)
    // Nothing left to give: a result appropriate with no gap, a consent already recorded.
    if (!consent && !adapt) {
      return wrongStatus(latest.result === 'warning' ? 'acknowledged' : latest.result)
    }
    // Both boxes at once (D1 (suite) v35, state 4 a): the adaptation is never implied.
    if (adapt && input.sustainability !== true) return invalid({ sustainability: 'required' })
    const [after] = await tx
      .update(t.suitability)
      .set({
        ...(consent ? { warningAcknowledgedAt: w.now } : {}),
        ...(adapt ? { sustainabilityAdaptedAt: w.now } : {}),
      })
      .where(
        and(
          eq(t.suitability.id, latest.id),
          consent
            ? isNull(t.suitability.warningAcknowledgedAt)
            : isNull(t.suitability.sustainabilityAdaptedAt),
        ),
      )
      .returning()
    // A second consent in flight lost the race: this one is already recorded.
    if (!after) return wrongStatus('acknowledged')
    let result: Suitability = after
    // An ELTIF's consent, or her adaptation, completes its statement: generated again with it,
    // the first kept.
    const statementId = fund.isEltif
      ? await issueStatement(tx, w, bucket(storage), result, Boolean(result.warningAcknowledgedAt))
      : null
    if (statementId) result = { ...result, reportDocumentId: statementId }
    if (consent) {
      await record(tx, w, {
        subjectType: 'subscription',
        subjectId: sub.id,
        holderId: sub.holderId,
        action: 'suitability.warning_acknowledged',
        after: { attempt: latest.attempt, statementId },
      })
    }
    if (adapt) {
      // The criteria, never her answers' detail.
      await record(tx, w, {
        subjectType: 'subscription',
        subjectId: sub.id,
        holderId: sub.holderId,
        action: 'suitability.sustainability_adapted',
        after: {
          attempt: latest.attempt,
          criteria: sustainabilityOf(latest, fund.id)?.gaps ?? [],
          statementId,
        },
      })
    }
    return ok(result)
  })
}

export async function latestTest(tx: Tx | Database, subscriptionId: string) {
  const [row] = await tx
    .select()
    .from(t.suitability)
    .where(
      and(
        eq(t.suitability.subscriptionId, subscriptionId),
        eq(t.suitability.type, 'appropriateness_test'),
      ),
    )
    .orderBy(desc(t.suitability.attempt))
    .limit(1)
  return row
}

/**
 * The direct order goes on only with the test passed: appropriate, or a warning acknowledged.
 * Blocked refers the investor to an adviser (8.3); a holder blocked for the profile on another
 * order is blocked on this one before any test.
 */
export async function testPassed(
  tx: Tx,
  subscriptionId: string,
  now = new Date(),
): Promise<string | null> {
  const latest = await latestTest(tx, subscriptionId)
  if (!latest) {
    const [row] = await tx
      .select({ holderId: t.subscription.holderId, profile: t.fund.fundType })
      .from(t.subscription)
      .innerJoin(t.fund, eq(t.fund.id, t.subscription.fundId))
      .where(eq(t.subscription.id, subscriptionId))
    if (!row?.holderId) return 'required'
    const today = now.toISOString().slice(0, 10)
    const run = blockedRun(await validResults(tx, row.holderId, row.profile, today))
    return run >= (await maxAttempts(tx)) ? 'blocked' : 'required'
  }
  if (latest.result === 'blocked') return 'blocked'
  if (latest.result === 'warning' && !latest.warningAcknowledgedAt)
    return 'acknowledgement_required'
  // #35, rule 4: a fund that does not meet her preferences goes on once she adapts them.
  const [order] = await tx
    .select({ fundId: t.subscription.fundId })
    .from(t.subscription)
    .where(eq(t.subscription.id, subscriptionId))
  if (order && adaptationOwed(latest, order.fundId)) return 'sustainability_adaptation_required'
  return null
}

/** #1110: her preferences changed from her file, and the open orders that took them. */
export const PREFERENCES_CHANGED = 'suitability.preferences_changed'

/**
 * « Enregistrer mes préférences » (D1 (suite) v37 `DurabiliteSuite`, B2 to B5): questions 13 and
 * 13 bis answered again from « Mon dossier investisseur », while an ELTIF assessment holds. No
 * code: answers to the questionnaire, recorded with their date and time, by the holder in person
 * (never on behalf). The assessment's result and validity do not change. Her next ELTIF orders
 * read them; an ELTIF order of hers still at its test (not yet signed) takes them at once: its
 * gaps are read again, an adaptation given for the old ones no longer holds, and its statement
 * is issued again, the first kept. An order past its test keeps its statement.
 */
export async function changePreferences(
  db: Database,
  w: Writer,
  holderId: string,
  input: Answers,
  storage: Storage | null,
): Promise<Outcome<{ recordedAt: Date; orders: string[] }>> {
  const decision = await authorize(db, w.rights, 'holder.read', { kind: 'holder', id: holderId })
  if (!decision.allowed) return decision.status === 404 ? notFound() : forbidden()
  if (w.rights.audience !== 'investor' || w.onBehalfOfHolderId) return forbidden()
  if (!(await ownHolder(db, w.rights.userId, holderId))) return forbidden()
  const today = w.now.toISOString().slice(0, 10)
  return atomically(db, async (tx) => {
    const now = await preferencesNow(tx, holderId, today)
    if (!now) return wrongStatus('no_assessment')
    // « Non » erases the criteria (B3); a detail of a criterion not chosen is dropped.
    const answers = sustainabilityAnswers(kept(sustainabilityAnswers(input), 'eltif_suitability'))
    const fields = Object.fromEntries(
      Object.entries(invalidAnswers(answers, 'eltif_suitability')).filter(([k]) =>
        (SUSTAINABILITY as readonly string[]).includes(k),
      ),
    )
    if (Object.keys(fields).length > 0) return invalid(fields)
    await tx.insert(t.sustainabilityPreference).values({
      holderId,
      answers,
      recordedBy: w.rights.userId,
      recordedAt: w.now,
    })
    // Her ELTIF orders still at their test: their latest result takes the new preferences.
    const open = await tx
      .select({ id: t.subscription.id, createdAt: t.subscription.createdAt, fund: t.fund })
      .from(t.subscription)
      .innerJoin(t.fund, eq(t.fund.id, t.subscription.fundId))
      .where(
        and(
          eq(t.subscription.holderId, holderId),
          eq(t.subscription.channel, 'direct'),
          inArray(t.subscription.status, [...OPEN_TO_TEST]),
        ),
      )
    const orders: string[] = []
    for (const { id, createdAt, fund } of open) {
      // An ELTIF as the order was opened, as its test and its result read it.
      if (!(await fundAt(tx, fund, createdAt)).isEltif) continue
      const latest = await latestTest(tx, id)
      if (!latest || latest.result === 'blocked') continue
      if (latest.validUntil && latest.validUntil < today) continue
      // A test that never asked 13 (before #35) is not given it.
      if (latest.answers?.S1 === undefined) continue
      const rest = Object.fromEntries(
        Object.entries(latest.answers ?? {}).filter(
          ([k]) => !(SUSTAINABILITY as readonly string[]).includes(k),
        ),
      )
      const [after] = await tx
        .update(t.suitability)
        .set({ answers: { ...rest, ...answers }, sustainabilityAdaptedAt: null })
        .where(eq(t.suitability.id, latest.id))
        .returning()
      if (!after) continue
      const statementId = await issueStatement(
        tx,
        w,
        bucket(storage),
        after,
        Boolean(after.warningAcknowledgedAt),
      )
      // The order's own line: its result issued again, the criteria only.
      await record(tx, w, {
        subjectType: 'subscription',
        subjectId: id,
        holderId,
        action: PREFERENCES_CHANGED,
        before: { criteria: criteriaOf(latest.answers ?? {}) },
        after: { criteria: criteriaOf(answers), statementId },
      })
      orders.push(id)
    }
    // The criteria, never her shares or topics.
    await record(tx, w, {
      subjectType: 'holder',
      subjectId: holderId,
      holderId,
      action: PREFERENCES_CHANGED,
      before: { criteria: criteriaOf(now.answers) },
      after: { criteria: criteriaOf(answers), orders },
    })
    return ok({ recordedAt: w.now, orders })
  })
}
