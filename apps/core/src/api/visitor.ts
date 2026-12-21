import { isDemoProfile } from '../domain/account/demo-profile'
import type { Database } from '../domain/db/client'
import { UUID, type VisitorContext, withVisitor } from '../domain/db/context'
import { accountMark } from '../domain/demo/account-mark'
import { companionsOf, holdsOpenRun } from '../domain/demo/runs'
import { database, fromPortal } from './context'

/**
 * The browser's visitor mark and journey run, as a portal's server forwards them
 * (`docs/adr/2026-12-07-guided-journeys.md`): `x-visitor`, `x-journey-run` and, for the switch
 * « Afficher les dossiers des autres visiteurs », `x-visitor-others: 1`. Believed only with the
 * portals' key, as `x-client-ip` is; a run is kept only when the visitor holds it and it is in
 * progress. Nothing here is a right.
 */
export function markOf(
  request: Request,
  env: Record<string, string | undefined> = process.env,
): string | null {
  if (!fromPortal(request, env)) return null
  const mark = request.headers.get('x-visitor')?.trim().toLowerCase() ?? ''
  return UUID.test(mark) ? mark : null
}

/**
 * The request's context. The display filter serves the profiles every visitor shares (PRD 50,
 * 6.2): a session of an account a visitor created, the sign-up's or an invitation's, sees all its
 * own rows on any device, whatever mark that browser holds, so nothing is filtered for it.
 */
export async function visitorContext(
  db: Database,
  request: Request,
  env: Record<string, string | undefined> = process.env,
  userId?: string,
): Promise<VisitorContext> {
  const visitor = markOf(request, env)
  if (!visitor) return { visitor: null, run: null, others: false }
  const asked = request.headers.get('x-journey-run')?.trim().toLowerCase() ?? ''
  const run = UUID.test(asked) && (await holdsOpenRun(db, visitor, asked)) ? asked : null
  const created = userId !== undefined && !(await isDemoProfile(db, userId))
  const others = request.headers.get('x-visitor-others') === '1' || created
  // The switch on, nothing is filtered: no need to read whom the visitor plays with.
  const companions = others ? [] : await companionsOf(db, visitor)
  // An account a visitor created writes with its holder's mark, not the device's (an invitation
  // opened on the client's phone); inside a run it keeps the run's browser.
  const writer = created && !run ? ((await accountMark(db, userId)) ?? visitor) : visitor
  return { visitor: writer, run, others, companions }
}

/** Runs a handler inside the request's visitor context. */
export async function visiting<T>(
  db: Database,
  request: Request,
  fn: () => Promise<T>,
  userId?: string,
): Promise<T> {
  return withVisitor(await visitorContext(db, request, process.env, userId), fn)
}

/**
 * A route of the demonstration layer (`/v1/demo/…`): a portal's server only, with the browser's
 * mark; anything else is a 404 before any database, as the demo profiles' door. The handler runs
 * inside the visitor's context.
 */
export function visitorRoute(
  handler: (request: Request, visitor: string, params: Record<string, string>) => Promise<Response>,
) {
  return async (
    request: Request,
    context: { params: Promise<Record<string, string>> },
  ): Promise<Response> => {
    const visitor = markOf(request)
    if (!visitor) return Response.json({ error: 'not_found' }, { status: 404 })
    return withoutMarks(
      await visiting(database(), request, async () =>
        handler(request, visitor, await context.params),
      ),
    )
  }
}

const MARKS = new Set(['visitorId', 'visitor_id'])

/**
 * A visitor's mark never leaves `core` (guided journeys ADR): it is what the browser's cookie
 * holds, and whoever has it reads that visitor's mailbox, sign-in codes included. A row read by
 * a route carries it (`visitor_id`), so every JSON answer of a session's route drops it here,
 * whatever the read spread.
 */
export async function withoutMarks(response: Response): Promise<Response> {
  if (!(response.headers.get('content-type') ?? '').includes('application/json')) return response
  const text = await response.text()
  if (!text.includes('isitor')) {
    return new Response(text, { status: response.status, headers: response.headers })
  }
  const body = JSON.parse(text, (key, value) => (MARKS.has(key) ? undefined : value))
  return Response.json(body, { status: response.status, headers: response.headers })
}

/**
 * An anonymous route of sign-in run inside the browser's visitor context (guided journeys ADR,
 * point D): its limits count per visitor, and an account born there carries the mark.
 */
export function inVisitor<C>(handler: (request: Request, context: C) => Promise<Response>) {
  return async (request: Request, context: C): Promise<Response> =>
    withoutMarks(await visiting(database(), request, () => handler(request, context)))
}
