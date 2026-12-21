import { database } from '../../../../../api/context'
import { answer, route, shown, str } from '../../../../../api/domain'
import { assignRequirement, shownRequirement } from '../../../../../domain/files/requirements'

export const dynamic = 'force-dynamic'

/** INV-61: a requirement is assigned to a member of the team, who is told (N14). */
export const PATCH = route(
  async ({ body, params, rights, writer }) =>
    answer(
      shown(
        await assignRequirement(
          database(),
          writer(),
          params.id as string,
          str(body, 'addresseeUserId') ?? '',
        ),
        (item) => shownRequirement(rights, item),
      ),
    ),
  { body: true },
)
