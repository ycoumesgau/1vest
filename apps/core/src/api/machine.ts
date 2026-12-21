import {
  authenticateService,
  MACHINE_ROUTES,
  type ServiceAccount,
  type ServiceKind,
} from '../domain/machine/accounts'
import { authConfig, database } from './context'
import { body, json, type RouteContext, unauthenticated } from './handler'

/**
 * A route of `/v1/machine/{kind}/…` (domain API ADR; `2026-12-01-salesforce-machine.md`): the
 * machine's key as a bearer, checked against its kind's live account; the route named in its
 * kind's table (`MACHINE_ROUTES`), refused otherwise. Starts from a refusal: no key of the right
 * form answers 401 before any database is reached. A machine has no session and no user.
 */
export function machineRoute(
  kind: ServiceKind,
  name: string,
  handler: (call: {
    service: ServiceAccount
    request: Request
    params: Record<string, string>
    body: Record<string, unknown>
    query: URLSearchParams
  }) => Promise<Response>,
  options: { body?: boolean } = {},
) {
  return async (request: Request, context: RouteContext): Promise<Response> => {
    const header = request.headers.get('authorization') ?? ''
    const key = /^Bearer\s+([A-Za-z0-9_-]{43})$/.exec(header)?.[1] ?? null
    if (!key || !MACHINE_ROUTES[kind].includes(name)) return unauthenticated()
    const service = await authenticateService(database(), authConfig().secret, kind, key)
    if (!service) return unauthenticated()
    let input: Record<string, unknown> = {}
    if (options.body) {
      const parsed = await body(request)
      if (typeof parsed !== 'object' || parsed === null || Array.isArray(parsed))
        return json(400, { error: 'invalid', fields: { body: 'json_object' } })
      input = parsed as Record<string, unknown>
    }
    return handler({
      service,
      request,
      params: await context.params,
      body: input,
      query: new URL(request.url).searchParams,
    })
  }
}
