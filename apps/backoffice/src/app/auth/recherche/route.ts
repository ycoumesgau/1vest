import { authRoutes } from '@1vest/portal/server'

export const dynamic = 'force-dynamic'

/** BO-11 « Recherche »: the shell's field reads it as it is typed. */
export const GET = authRoutes('backoffice').search
