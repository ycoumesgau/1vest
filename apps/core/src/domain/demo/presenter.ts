import { timingSafeEqual } from 'node:crypto'
import { and, eq, gte, sql } from 'drizzle-orm'
import { digest } from '../auth/secrets'
import type { Database } from '../db/client'
import * as t from '../db/schema'
import { invalid, type Outcome, ok, tooMany } from '../outcome'
import { lockRegister } from '../register/lock'

/**
 * The presenter's code (DL-15, PRD 50 6.5; owner, 7 December 2026: « Ça évite que quelqu'un
 * supprime les comptes de tout le monde sans faire exprès »). The full reset and the three
 * checkpoints of BO-94 ask for it; the administrator's other gestures stay open as before. The
 * code is `DEMO_PRESENTER_CODE`, a secret of the deployment platform: without it, or shorter than
 * twelve characters, nothing is reset. Three wrong codes from one browser's mark lock that browser
 * for 15 minutes (D0 v120 `PresenterCode`: « Il vous reste 2 essais », « Réessayez dans 15
 * minutes »); ten from one network address lock that address, so that one visitor of a room
 * cannot lock the presenter out; a caller with no mark has three. The attempts survive a reset,
 * and are counted under a lock, so that a burst gets no more.
 */
export const PRESENTER_ATTEMPTS = 3
export const PRESENTER_ATTEMPTS_PER_ADDRESS = 10
export const PRESENTER_LOCK_MINUTES = 15
const MIN_LENGTH = 12

export type PresenterCaller = { visitor: string | null; ip: string }

const same = (a: string, b: string) => {
  const left = Buffer.from(a)
  const right = Buffer.from(b)
  return left.length === right.length && timingSafeEqual(left, right)
}

/** Whether the deployment holds a presenter's code at all. */
export const presenterCodeSet = (env: Record<string, string | undefined>) =>
  (env.DEMO_PRESENTER_CODE ?? '').trim().length >= MIN_LENGTH

/**
 * Checks a code: ok, 400 `{ code: 'wrong', left }` with the attempts left, 400 `{ code:
 * 'not_set' }` when the deployment has none, or 429 once the lock holds. A wrong code is written
 * at once, outside the reset's transaction, so that a refused reset still counts it.
 */
export async function checkPresenter(
  db: Database,
  caller: PresenterCaller,
  code: unknown,
  env: Record<string, string | undefined> = process.env,
  now = new Date(),
): Promise<Outcome<true>> {
  if (!presenterCodeSet(env)) return invalid({ code: 'not_set' })
  const secret = env.AUTH_SECRET ?? ''
  const ipHash = digest(secret, 'ip', caller.ip)
  const since = new Date(now.getTime() - PRESENTER_LOCK_MINUTES * 60_000)
  const mark = caller.visitor
  return db.transaction(async (tx) => {
    await lockRegister(tx)
    await tx.execute(sql`SELECT pg_advisory_xact_lock(hashtext('app.presenter_attempt'))`)
    const count = async (where: ReturnType<typeof eq>) => {
      const [row] = await tx
        .select({ n: sql<number>`count(*)::int` })
        .from(t.presenterAttempt)
        .where(and(where, gte(t.presenterAttempt.createdAt, since)))
      return row?.n ?? 0
    }
    // The attempts left: the browser's, and the address's, whichever is fewer.
    const left = async () => {
      const byAddress = (await count(eq(t.presenterAttempt.ipHash, ipHash))) as number
      if (!mark) return PRESENTER_ATTEMPTS - byAddress
      const byMark = await count(eq(t.presenterAttempt.visitorId, mark))
      return Math.min(PRESENTER_ATTEMPTS - byMark, PRESENTER_ATTEMPTS_PER_ADDRESS - byAddress)
    }
    if ((await left()) <= 0) return tooMany()
    const expected = (env.DEMO_PRESENTER_CODE ?? '').trim()
    if (typeof code === 'string' && same(code.trim(), expected)) return ok(true as const)
    await tx.insert(t.presenterAttempt).values({ visitorId: mark, ipHash, createdAt: now })
    const remaining = await left()
    return remaining <= 0 ? tooMany() : invalid({ code: 'wrong', left: String(remaining) })
  })
}
