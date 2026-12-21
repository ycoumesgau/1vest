import { agendaRoutes } from '@1vest/portal/agenda/server'

export const dynamic = 'force-dynamic'

/** The QR code's address: spent once, then the phone's calendar offers to subscribe. */
export const GET = agendaRoutes('partner').code

/** A `HEAD` reads and spends nothing. */
export const HEAD = agendaRoutes('partner').head
