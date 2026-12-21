import { AsyncLocalStorage } from 'node:async_hooks'
import { sql } from 'drizzle-orm'

/**
 * The request's visitor and run (`docs/adr/2026-12-07-guided-journeys.md`): what the portal said
 * of the browser (`x-visitor`, believed only with `PORTAL_KEY`) and the journey run it plays, once
 * `core` has checked that the visitor holds it. Every transaction opened while a request runs
 * copies them into `app.visitor` and `app.run`, transaction-local, where the marked columns'
 * defaults and the outbox's trigger read them. No access function reads them: a mark is no right.
 */
export type VisitorContext = {
  visitor: string | null
  run: string | null
  /** « Afficher les dossiers des autres visiteurs » (DL-13): the display filter is off. */
  others: boolean
  /**
   * The visitors who share a run with this one (its starter, those who joined it by its link):
   * their files are this visitor's too in a list (PRD 50, 6.3). Read once per request.
   */
  companions?: readonly string[]
}

const store = new AsyncLocalStorage<VisitorContext>()

/** The context of the running request; none outside one (a script, the seed, a test). */
export const currentVisitor = (): VisitorContext | undefined => store.getStore()

/** Runs `fn` with this request's visitor and run. */
export const withVisitor = <T>(context: VisitorContext, fn: () => Promise<T>): Promise<T> =>
  store.run(context, fn)

export const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/

type Executor = { execute: (query: ReturnType<typeof sql>) => Promise<unknown> }

/**
 * Copies the request's context into the transaction. A value that is not a UUID is never set, so
 * the columns' cast cannot fail on a write; with no context nothing is set and every mark is null.
 */
export async function applyVisitor(tx: Executor, context = currentVisitor()): Promise<void> {
  const visitor = context?.visitor && UUID.test(context.visitor) ? context.visitor : null
  const run = context?.run && UUID.test(context.run) ? context.run : null
  if (!visitor && !run) return
  await tx.execute(
    sql`SELECT set_config('app.visitor', ${visitor ?? ''}, true), set_config('app.run', ${run ?? ''}, true)`,
  )
}
