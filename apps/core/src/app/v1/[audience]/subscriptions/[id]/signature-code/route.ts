import { authConfig, database } from '../../../../../../api/context'
import { answer, route, shown, str } from '../../../../../../api/domain'
import { requestSignatureCode } from '../../../../../../domain/signing/service'

export const dynamic = 'force-dynamic'

/**
 * `{ purpose?: 'sign' | 'mandate' }`: a code to sign, sent by e-mail (INV-54). Answers the masked
 * address and the end of validity, never the code.
 */
export const POST = route(
  async ({ body, params, writer }) =>
    answer(
      shown(
        await requestSignatureCode(
          database(),
          writer(),
          params.id as string,
          body.purpose == null ? undefined : (str(body, 'purpose') ?? 'invalid'),
          authConfig().secret,
        ),
        ({ to, expiresAt }) => ({ to, expiresAt }),
      ),
      201,
    ),
  { body: true },
)
