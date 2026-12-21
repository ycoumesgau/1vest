import { database } from '../../../../../api/context'
import { answer, route } from '../../../../../api/domain'
import { endingAccess } from '../../../../../domain/institutional/ending'

export const dynamic = 'force-dynamic'

/**
 * « Votre accès prend fin le … » (D1 suite v52 `EquipeEtats` 9 b): for a session whose access to
 * one subscription ends within 30 days, its last day, the order's fund and entity, and who
 * manages the team; else 404.
 */
export const GET = route(async ({ rights }) => answer(await endingAccess(database(), rights)))
