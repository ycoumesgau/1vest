import { viewRoutes } from '@1vest/portal/assistant/server'

export const dynamic = 'force-dynamic'

/** A generated view pinned to the home or printed (#447), relayed to `core` with the session. */
const routes = viewRoutes('investor')
export const GET = routes.GET
export const POST = routes.POST
export const DELETE = routes.DELETE
