import { database } from '../../../../../api/context'
import { answer, route } from '../../../../../api/domain'
import { updateNav, withoutSource } from '../../../../../domain/funds/service'

export const dynamic = 'force-dynamic'

/** BO-62: a NAV's value or source corrected, while no centralisation used it (409 `nav_used`). */
export const PATCH = route(
  async ({ body, params, writer }) =>
    answer(await updateNav(database(), writer(), params.id as string, withoutSource(body))),
  { body: true },
)
