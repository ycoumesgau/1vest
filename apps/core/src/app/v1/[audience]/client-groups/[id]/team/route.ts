import { authConfig, database } from '../../../../../../api/context'
import { answer, route } from '../../../../../../api/domain'
import { getTeam } from '../../../../../../domain/institutional/team'

export const dynamic = 'force-dynamic'

/**
 * INV-72 « Équipe et droits », BO-32 and BO-34: the group's team as the session reads it, its
 * rights in force with what each reaches, the invitations still open, and the review of access
 * due; for the back office, the accesses revoked and every address as it shows one (#160).
 */
export const GET = route(async ({ rights, params }) =>
  answer(await getTeam(database(), rights, params.id as string, new Date(), authConfig().mailbox)),
)
