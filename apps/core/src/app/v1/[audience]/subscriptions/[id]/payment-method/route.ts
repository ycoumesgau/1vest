import { authConfig, database } from '../../../../../../api/context'
import { answer, route, shown, str } from '../../../../../../api/domain'
import { payByDebit, payByTransfer } from '../../../../../../domain/payments/service'
import { shownSubscription } from '../../../../../../domain/reads'

export const dynamic = 'force-dynamic'

const SIGNED_WITH = ['email_code', 'face_id'] as const
type SignedWith = (typeof SIGNED_WITH)[number]

/**
 * The method of an order after its form is signed (INV-57; the owner, 2026-11-28), until the
 * order is funded. `{ method: 'transfer' }`, « Régler par virement »: nothing to sign; by who
 * may sign the order, or the middle office on the holder's behalf, with a `reason`. `{ method: 'direct_debit',
 * signedWith, code | deviceId, challenge, proof }`, « Régler par prélèvement »: the caller signs a mandate, and only
 * the mandate, with the code asked for it (`signature-code`, `purpose: 'mandate'`) or Face ID; by
 * who may sign the order, never on their behalf.
 */
export const POST = route(
  async ({ body, params, rights, writer }) => {
    const method = str(body, 'method')
    if (method !== 'transfer' && method !== 'direct_debit')
      return answer({
        ok: false,
        status: 400,
        error: 'invalid',
        fields: { method: 'transfer|direct_debit' },
      })
    const signedWith = str(body, 'signedWith')
    if (method === 'direct_debit' && !(SIGNED_WITH as readonly string[]).includes(signedWith ?? ''))
      return answer({
        ok: false,
        status: 400,
        error: 'invalid',
        fields: { signedWith: SIGNED_WITH.join('|') },
      })
    const id = params.id as string
    const outcome =
      method === 'transfer'
        ? await payByTransfer(database(), writer(), id, str(body, 'reason'))
        : await payByDebit(database(), writer(), id, {
            method: signedWith as SignedWith,
            deviceId: str(body, 'deviceId') ?? null,
            challenge: body.challenge,
            proof: body.proof,
            code: body.code,
            secret: authConfig().secret,
          })
    return answer(shown(outcome, (sub) => shownSubscription(rights, sub)))
  },
  { body: true },
)
