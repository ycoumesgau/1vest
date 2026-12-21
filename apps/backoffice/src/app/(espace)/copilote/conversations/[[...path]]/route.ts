import { assistantRoutes } from '@1vest/portal/assistant/server'

export const dynamic = 'force-dynamic'
/** Room for a whole turn: the relay bounds one at 150 s, `core` at 120 s. */
export const maxDuration = 300

/** Claire's conversations, relayed to `core` with the caller's session (#436). */
const routes = assistantRoutes('backoffice')
export const GET = routes.GET
export const POST = routes.POST
export const DELETE = routes.DELETE
