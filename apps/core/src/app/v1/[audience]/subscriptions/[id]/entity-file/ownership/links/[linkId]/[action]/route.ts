import { database } from '../../../../../../../../../../api/context'
import { answer, route } from '../../../../../../../../../../api/domain'
import { fileOf } from '../../../../../../../../../../api/file-of'
import {
  actOnOwnershipLink,
  reportOwnershipLink,
} from '../../../../../../../../../../domain/institutional/entity-ownership'

export const dynamic = 'force-dynamic'

/**
 * A gesture of the team on one link: `validate`, `correct`, `discard`, `restore`, `edit`, `remove`
 * or `correct_refused` ((suite) v30 4 to 6, v50 11 and 16 c); `report`, « Signaler une erreur sur
 * ce lien » on a read link (v50 11 c, D3 v232 2).
 */
export const POST = route(
  async ({ body, params, path, writer }) =>
    answer(
      params.action === 'report'
        ? await reportOwnershipLink(
            database(),
            writer(),
            fileOf({ params, path }),
            params.linkId as string,
            (body ?? {}) as Record<string, unknown>,
          )
        : await actOnOwnershipLink(
            database(),
            writer(),
            fileOf({ params, path }),
            params.linkId as string,
            params.action as string,
            (body ?? {}) as Record<string, unknown>,
          ),
    ),
  { body: 'optional', ids: ['id', 'linkId'] },
)
