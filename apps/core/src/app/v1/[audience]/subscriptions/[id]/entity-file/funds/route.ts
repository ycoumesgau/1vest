import { database } from '../../../../../../../api/context'
import { answer, route } from '../../../../../../../api/domain'
import { fileOf } from '../../../../../../../api/file-of'
import {
  getEntityFunds,
  saveEntityFunds,
} from '../../../../../../../domain/institutional/entity-funds'

export const dynamic = 'force-dynamic'

/** INV-66 « Origine des fonds et compte »: the answers, the account, the pieces, the payers. */
export const GET = route(async ({ rights, params, path }) =>
  answer(await getEntityFunds(database(), rights, fileOf({ params, path }))),
)

/** INV-66: the answers of this commitment as typed (`{ answers }`, whole). */
export const PUT = route(
  async ({ body, params, path, writer }) =>
    answer(
      await saveEntityFunds(
        database(),
        writer(),
        fileOf({ params, path }),
        (body as Record<string, unknown> | null)?.answers,
      ),
    ),
  { body: true },
)
