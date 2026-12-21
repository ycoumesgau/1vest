import { database } from '../../../../../api/context'
import { answer, route } from '../../../../../api/domain'
import { getHolder } from '../../../../../domain/reads'

export const dynamic = 'force-dynamic'

/** A holder: who it is, and its current file's status when the session reads the file. */
export const GET = route(async ({ rights, params }) =>
  answer(await getHolder(database(), rights, params.id as string)),
)
