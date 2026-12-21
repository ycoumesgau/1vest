import { database } from '../../../../../../../../api/context'
import { answer, route } from '../../../../../../../../api/domain'
import { fileOf } from '../../../../../../../../api/file-of'
import { setEntityAccount } from '../../../../../../../../domain/institutional/entity-funds'

export const dynamic = 'force-dynamic'

/** INV-66, the account: `{ accept }` or `{ cancel }` a field read, or `{ iban, accountHolder }` typed. */
export const PUT = route(
  async ({ body, params, path, writer }) =>
    answer(
      await setEntityAccount(
        database(),
        writer(),
        fileOf({ params, path }),
        (body ?? {}) as Record<string, unknown>,
      ),
    ),
  { body: true },
)
