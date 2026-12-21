import { database } from '../../../../../../api/context'
import { answer, route } from '../../../../../../api/domain'
import { groupHistory } from '../../../../../../domain/institutional/group-history'

export const dynamic = 'force-dynamic'

/** BO-32 « Historique »: what happened to the group, newest first. The back office only. */
export const GET = route(async ({ rights, params }) =>
  answer(await groupHistory(database(), rights, params.id as string)),
)
