import { database } from '../../../../api/context'
import { answer, route } from '../../../../api/domain'
import { lastRestore } from '../../../../domain/reads/backoffice'

export const dynamic = 'force-dynamic'

/** BO-94: the last restore of the demonstration, a reset or a checkpoint, its date and author. */
export const GET = route(async ({ rights }) => answer(await lastRestore(database(), rights)))
