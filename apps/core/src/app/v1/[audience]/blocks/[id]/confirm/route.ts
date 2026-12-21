import { authConfig, database } from '../../../../../../api/context'
import { answer, route } from '../../../../../../api/domain'
import { confirmEnteredAccount } from '../../../../../../domain/files/bank-account'

export const dynamic = 'force-dynamic'

/**
 * The holder confirms a block entered on its behalf; an account entered on an approved file,
 * with `{ code }`, the code of `files/{id}/bank-account-code` (D3 v133 BO-21-saisir-banque).
 */
export const POST = route(
  async ({ body, params, writer }) =>
    answer(
      await confirmEnteredAccount(
        database(),
        writer(),
        params.id as string,
        body.code,
        authConfig().secret,
      ),
    ),
  { body: true },
)
