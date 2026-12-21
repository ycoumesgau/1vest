import { agendaRoutes } from '@1vest/portal/agenda/server'

export const dynamic = 'force-dynamic'

/** The calendar file a calendar subscribes to, without a session (calendar feed ADR). */
export const GET = agendaRoutes('partner').file

/** A `HEAD` reads and spends nothing. */
export const HEAD = agendaRoutes('partner').head
