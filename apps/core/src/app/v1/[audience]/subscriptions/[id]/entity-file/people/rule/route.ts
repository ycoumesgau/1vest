import { database } from '../../../../../../../../api/context'
import { answer, route } from '../../../../../../../../api/domain'
import { fileOf } from '../../../../../../../../api/file-of'
import { saveSignatureRule } from '../../../../../../../../domain/institutional/entity-rule'

export const dynamic = 'force-dynamic'

/** « Règle de signature », « Modifier » ((suite) v31 point 14): who engages, whom, what proves it. */
export const POST = route(
  async ({ body, params, path, writer }) =>
    answer(await saveSignatureRule(database(), writer(), fileOf({ params, path }), body)),
  { body: true, ids: ['id'] },
)
