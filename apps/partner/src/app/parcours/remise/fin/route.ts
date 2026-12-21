import { resetRoutes } from '@1vest/portal/server'

export const dynamic = 'force-dynamic'
// The reset writes the whole seed again in `core`: this route waits for it.
export const maxDuration = 120
export const POST = resetRoutes().finish
