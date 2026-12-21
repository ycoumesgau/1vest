import { and, desc, eq, gt, gte, isNotNull, or, sql } from 'drizzle-orm'
import { authorize, type Rights } from '../access/authorize'
import type { Database } from '../db/client'
import * as t from '../db/schema'
import type { Tx } from '../write'
import { type Answers, type Preferences, preferencesOf, SUSTAINABILITY } from './appropriateness'

type Suitability = typeof t.suitability.$inferSelect

/** Her answers to 13 and 13 bis alone. */
export const sustainabilityAnswers = (a: Record<string, unknown> | null | undefined): Answers => {
  const out: Record<string, unknown> = {}
  for (const k of SUSTAINABILITY) if (a && a[k] !== undefined) out[k] = a[k]
  return out as Answers
}

/**
 * #1110: the sustainability preferences that hold for her next ELTIF orders. They come with
 * the latest ELTIF assessment still valid and not blocking (the latest test that asked 13), and
 * are what she changed since from her file, the latest change first. Without such an
 * assessment, none: the next test asks them again (D1 (suite) v37, B1).
 */
export async function preferencesNow(
  db: Tx | Pick<Database, 'select'>,
  holderId: string,
  today: string,
): Promise<{
  test: Suitability
  answers: Answers
  answeredAt: Date
  changedAt: Date | null
} | null> {
  const [test] = await db
    .select()
    .from(t.suitability)
    .where(
      and(
        eq(t.suitability.holderId, holderId),
        eq(t.suitability.type, 'appropriateness_test'),
        // A warning holds once she accepted it; before, it is no assessment of hers yet.
        or(
          eq(t.suitability.result, 'appropriate'),
          and(eq(t.suitability.result, 'warning'), isNotNull(t.suitability.warningAcknowledgedAt)),
        ),
        gte(t.suitability.validUntil, today),
        sql`${t.suitability.answers} ? 'S1'`,
      ),
    )
    .orderBy(desc(t.suitability.doneAt))
    .limit(1)
  if (!test) return null
  const [change] = await db
    .select()
    .from(t.sustainabilityPreference)
    .where(
      and(
        eq(t.sustainabilityPreference.holderId, holderId),
        gt(t.sustainabilityPreference.recordedAt, test.doneAt),
      ),
    )
    .orderBy(desc(t.sustainabilityPreference.recordedAt))
    .limit(1)
  return change
    ? {
        test,
        answers: sustainabilityAnswers(change.answers),
        answeredAt: test.doneAt,
        changedAt: change.recordedAt,
      }
    : {
        test,
        answers: sustainabilityAnswers(test.answers),
        answeredAt: test.doneAt,
        changedAt: null,
      }
}

/**
 * « Évaluation de l'adéquation, ELTIF » of « Mon dossier investisseur » (D1 (suite) v37, B1,
 * B5): the assessment that holds, its result, the fund it was made for (named only to a session
 * that reads that order), its validity, and her preferences with when she answered or last
 * changed them. Null without a valid ELTIF assessment: no card, no « Modifier mes préférences ».
 */
export type EltifAssessment = {
  doneAt: Date
  validUntil: string | null
  result: 'appropriate' | 'warning'
  fundName: string | null
  preferences: Preferences | null
  answeredAt: Date
  changedAt: Date | null
}

/**
 * Her own file: a natural person's, hers. An entity's file, or a file she only sees, shows no
 * card and takes no change, so no « Modifier mes préférences » ends in a refusal.
 */
export async function ownHolder(
  db: Pick<Database, 'select'>,
  userId: string,
  holderId: string,
): Promise<boolean> {
  const [own] = await db
    .select({ id: t.holder.id })
    .from(t.holder)
    .innerJoin(t.appUser, eq(t.appUser.personId, t.holder.personId))
    .where(and(eq(t.holder.id, holderId), eq(t.appUser.id, userId)))
  // An entity's holder has no person: the join leaves it out.
  return Boolean(own)
}

export async function eltifAssessment(
  db: Pick<Database, 'select'>,
  rights: Rights,
  holderId: string,
  today: string,
): Promise<EltifAssessment | null> {
  if (!(await ownHolder(db, rights.userId, holderId))) return null
  const now = await preferencesNow(db, holderId, today)
  if (!now) return null
  const { test } = now
  const [order] = test.subscriptionId
    ? await db
        .select({ fundName: t.fund.name })
        .from(t.subscription)
        .innerJoin(t.fund, eq(t.fund.id, t.subscription.fundId))
        .where(eq(t.subscription.id, test.subscriptionId))
    : []
  const readable =
    order && test.subscriptionId
      ? (
          await authorize(db as Database, rights, 'subscription.read', {
            kind: 'subscription',
            id: test.subscriptionId,
          })
        ).allowed
      : false
  return {
    doneAt: test.doneAt,
    validUntil: test.validUntil,
    result: test.result as 'appropriate' | 'warning',
    fundName: readable && order ? order.fundName : null,
    preferences: preferencesOf(now.answers),
    answeredAt: now.answeredAt,
    changedAt: now.changedAt,
  }
}
