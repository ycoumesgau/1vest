import { database } from '../../../../../../api/context'
import { answer, route, str } from '../../../../../../api/domain'
import { itemMessages, postItemMessage } from '../../../../../../domain/institutional/entity-file'

export const dynamic = 'force-dynamic'

/** INV-61: the thread of an item of the entity's file, oldest message first. */
export const GET = route(async ({ rights, params }) =>
  answer(await itemMessages(database(), rights, params.id as string)),
)

/** INV-61: a member who may fill writes in the item's open request. 409 `no_thread` else. */
export const POST = route(
  async ({ body, params, writer }) =>
    answer(await postItemMessage(database(), writer(), params.id as string, str(body, 'body'))),
  { body: true },
)
