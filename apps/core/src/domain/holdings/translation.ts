import { and, desc, eq, inArray } from 'drizzle-orm'
import type { Executor } from '../auth/signIn'
import type { Database } from '../db/client'
import * as t from '../db/schema'
import { capReached } from '../demo/caps'
import { atomically, notFound, type Outcome, ok, wrongStatus } from '../outcome'
import { record, type Writer, write } from '../write'
import { type Activity, HOLDING_CORRECTED, type Holding, manages, UUID } from './holdings'

/**
 * BO-63's machine translation of a holding's activity, French to English (D3 v145 « IA ·
 * Traduction automatique du français, refaite tant que vous ne la réécrivez pas », v151 state 5;
 * #437 step 2c, #489, #533). A line whose English is not a person's and is missing is translated
 * after the write that left it so (an addition, a correction of the French, a kept import), under
 * the day's cap of translations. Each call is logged, staff only, in the same transaction as the
 * English it saves: that line is what the cap counts. A line without its English is kept as it
 * is: the English views show the French.
 */
export type Translator = { translate(french: string): Promise<string> }

export const HOLDING_TRANSLATED = 'fund_holding.translated'

/**
 * A translation not answered for this long after its French was written has failed: the
 * function that runs it after the answer lives 300 seconds at most (`maxDuration`).
 */
export const TRANSLATION_RUNNING_MS = 5 * 60_000

/**
 * How many lines of one write are translated at once: a kept report's 60 lines take 10 rounds of
 * 20 s at most (`TRANSLATION_TIMEOUT_MS`), inside the function's 300 s.
 */
export const TRANSLATIONS_AT_ONCE = 6

type Outcomes = 'done' | 'failed' | 'capped'

/** Whether a line waits for the machine's English. */
const waits = (h: Pick<Holding, 'activity' | 'activityEnByHand'>) =>
  Boolean(h.activity && h.activity.en === undefined && !h.activityEnByHand)

/**
 * Translates one line's French, if it still waits for its English. The call runs outside the
 * transaction; the English is saved only if the French it translates is still the line's and
 * nobody wrote the English meanwhile. Answers what happened.
 */
export async function translateHolding(
  db: Database,
  w: Writer,
  translator: Translator | null,
  id: string,
): Promise<Outcomes | 'nothing'> {
  const [row] = await db.select().from(t.fundHolding).where(eq(t.fundHolding.id, id))
  if (!row || !waits(row) || !row.activity) return 'nothing'
  const french = row.activity.fr
  const log = (outcome: Outcomes) =>
    write(db, (tx) =>
      record(tx, w, {
        subjectType: 'fund_holding',
        subjectId: id,
        action: HOLDING_TRANSLATED,
        after: { outcome, fr: french },
        staffOnly: true,
      }),
    )
  if (!translator) {
    await log('failed')
    return 'failed'
  }
  if (await capReached(db, w.rights.userId, 'translations', w.now)) {
    await log('capped')
    return 'capped'
  }
  let english: string
  try {
    english = await translator.translate(french)
  } catch (e) {
    console.error('translation failed', e instanceof Error ? e.name : 'unknown')
    await log('failed')
    return 'failed'
  }
  await write(db, async (tx) => {
    const [now] = await tx
      .select()
      .from(t.fundHolding)
      .where(eq(t.fundHolding.id, id))
      .for('update')
    const still = now && waits(now) && now.activity?.fr === french
    if (still) {
      await tx
        .update(t.fundHolding)
        .set({ activity: { fr: french, en: english } })
        .where(eq(t.fundHolding.id, id))
    }
    await record(tx, w, {
      subjectType: 'fund_holding',
      subjectId: id,
      action: HOLDING_TRANSLATED,
      // A translation of a French changed meanwhile is spent, not saved.
      after: still ? { outcome: 'done', fr: french, en: english } : { outcome: 'done', fr: french },
      staffOnly: true,
    })
  })
  return 'done'
}

/**
 * Translates each of these lines (a kept import's), a few at once, each call logged at its own
 * time, so that every line has its answer inside `TRANSLATION_RUNNING_MS`.
 */
export async function translateHoldings(
  db: Database,
  w: Writer,
  translator: Translator | null,
  ids: string[],
): Promise<void> {
  const queue = [...ids]
  const next = async (): Promise<void> => {
    const id = queue.shift()
    if (id === undefined) return
    await translateHolding(db, { ...w, now: new Date() }, translator, id)
    await next()
  }
  await Promise.all(Array.from({ length: Math.min(TRANSLATIONS_AT_ONCE, ids.length) }, next))
}

/**
 * The state of « Activité, en anglais » for the lines waiting for their English (D3 v151, 5):
 * `running` until a call for the line's French is logged, for `TRANSLATION_RUNNING_MS` at most
 * after the French was written; `failed` after a call that failed or was capped, or past it.
 */
export async function translationStates(
  db: Executor,
  rows: Pick<Holding, 'id' | 'activity' | 'activityEnByHand' | 'createdAt'>[],
  now = new Date(),
): Promise<Map<string, 'running' | 'failed'>> {
  const open = rows.filter(waits)
  const states = new Map<string, 'running' | 'failed'>()
  if (open.length === 0) return states
  const lines = await db
    .select({
      id: t.timelineEvent.subjectId,
      action: t.timelineEvent.action,
      after: t.timelineEvent.after,
      at: t.timelineEvent.occurredAt,
    })
    .from(t.timelineEvent)
    .where(
      and(
        eq(t.timelineEvent.subjectType, 'fund_holding'),
        inArray(
          t.timelineEvent.subjectId,
          open.map((r) => r.id),
        ),
        inArray(t.timelineEvent.action, [HOLDING_TRANSLATED, HOLDING_CORRECTED]),
      ),
    )
    .orderBy(desc(t.timelineEvent.seq))
  for (const r of open) {
    // The latest of a call for the line's French and the correction that wrote its activity
    // decides: a call since the French was written has not given its English.
    const last = lines.find(
      (l) =>
        l.id === r.id &&
        (l.action === HOLDING_TRANSLATED
          ? (l.after as { fr?: string } | null)?.fr === r.activity?.fr
          : Object.hasOwn(l.after ?? {}, 'activity')),
    )
    const since = new Date(last?.at ?? r.createdAt).getTime()
    const failed =
      last?.action === HOLDING_TRANSLATED || now.getTime() - since >= TRANSLATION_RUNNING_MS
    states.set(r.id, failed ? 'failed' : 'running')
  }
  return states
}

/**
 * « Réessayer la traduction »: the line's French translated now, in the request, under the cap;
 * 409 when the English is a person's or already there, or the line has no French. Answers the
 * outcome; the panel reads the line again.
 */
export async function retryTranslation(
  db: Database,
  w: Writer,
  translator: Translator | null,
  id: string,
): Promise<Outcome<{ id: string; outcome: Outcomes }>> {
  if (!UUID.test(id) || !(await manages(db, w.rights))) return notFound()
  const checked = await atomically(db, async (tx) => {
    const [row] = await tx.select().from(t.fundHolding).where(eq(t.fundHolding.id, id))
    if (!row) return notFound()
    if (!row.activity) return wrongStatus('no_activity')
    if (row.activityEnByHand) return wrongStatus('by_hand')
    if ((row.activity as Activity).en !== undefined) return wrongStatus('translated')
    return ok(null)
  })
  if (!checked.ok) return checked
  const outcome = await translateHolding(db, w, translator, id)
  return ok({ id, outcome: outcome === 'nothing' ? 'done' : outcome })
}
