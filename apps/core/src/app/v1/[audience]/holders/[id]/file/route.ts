import { database } from '../../../../../../api/context'
import { answer, route } from '../../../../../../api/domain'
import { currentFileId, getFile } from '../../../../../../domain/reads'

export const dynamic = 'force-dynamic'

/** The holder's current investor file. */
export const GET = route(async ({ rights, params }) => {
  const id = await currentFileId(database(), rights, params.id as string)
  return id.ok
    ? answer(await getFile(database(), rights, id.value, process.env.DEMO_MAILBOX))
    : answer(id)
})
