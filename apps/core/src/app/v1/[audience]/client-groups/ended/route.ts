import { database } from '../../../../../api/context'
import { answer, route } from '../../../../../api/domain'
import { endedAccess } from '../../../../../domain/institutional/ended'

export const dynamic = 'force-dynamic'

/**
 * « Vous n'avez plus accès au Groupe Montclar » (D1 v257 `GroupeSansEntite`, v260
 * `GroupeSansEntiteRetrait`): for a session with no grant in force, the client group its most
 * recently ended grant reached, when it ended, who set or withdrew it and whom to ask; else 404.
 */
export const GET = route(async ({ rights }) => answer(await endedAccess(database(), rights)))
