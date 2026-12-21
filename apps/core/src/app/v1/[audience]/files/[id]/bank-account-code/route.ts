import { authConfig, database } from '../../../../../../api/context'
import { answer, route, shown } from '../../../../../../api/domain'
import { requestBankAccountCode } from '../../../../../../domain/files/bank-account'

export const dynamic = 'force-dynamic'

/**
 * INV-101: a code to confirm a change of bank account on an approved file, sent by e-mail to the
 * holder (« Recevoir le code par e-mail », « Renvoyer le code »). Answers the masked address and
 * the end of validity, never the code.
 */
export const POST = route(async ({ params, writer }) =>
  answer(
    shown(
      await requestBankAccountCode(database(), writer(), params.id as string, authConfig().secret),
      ({ to, expiresAt }) => ({ to, expiresAt }),
    ),
    201,
  ),
)
