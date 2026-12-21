import { database } from '../../../../../../../../api/context'
import { answer, route } from '../../../../../../../../api/domain'
import { fileOf } from '../../../../../../../../api/file-of'
import { markOwnershipSeen } from '../../../../../../../../domain/institutional/entity-ownership'

export const dynamic = 'force-dynamic'

/** The one-time banners of « Détention et contrôle » this member has seen (D1 (suite) v62). */
export const POST = route(
  async ({ body, params, path, rights }) =>
    answer(await markOwnershipSeen(database(), rights, fileOf({ params, path }), body)),
  { body: true, ids: ['id'] },
)
