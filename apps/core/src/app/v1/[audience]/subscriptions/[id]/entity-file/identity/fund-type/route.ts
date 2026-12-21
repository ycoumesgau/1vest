import { database } from '../../../../../../../../api/context'
import { answer, route } from '../../../../../../../../api/domain'
import { fileOf } from '../../../../../../../../api/file-of'
import { changeFundType } from '../../../../../../../../domain/institutional/fund-type'

export const dynamic = 'force-dynamic'

/** INV-62 « Quel type de fonds ? » in the entity's file (#1298): `{ fundType }`. */
export const PUT = route(
  async ({ body, params, path, writer }) =>
    answer(
      await changeFundType(
        database(),
        writer(),
        fileOf({ params, path }),
        (body as Record<string, unknown> | null) ?? {},
      ),
    ),
  { body: true },
)
