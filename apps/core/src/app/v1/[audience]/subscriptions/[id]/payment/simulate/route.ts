import { database } from '../../../../../../../api/context'
import { answer, route, str } from '../../../../../../../api/domain'
import { type Scenario, simulateIncoming } from '../../../../../../../domain/payments/service'

export const dynamic = 'force-dynamic'

const SCENARIOS: readonly Scenario[] = [
  'exact',
  'wrong_amount',
  'other_payer',
  'debit_collected',
  'debit_cleared',
  'debit_rejected',
]

/**
 * The simulated incoming payment of foundations 9. A transfer: exact, a wrong amount, another
 * payer; `amount` (minor units) sends that amount instead: a part of the order, its rest, or
 * more. A direct debit (« Simuler un prélèvement », BO-80): collected, cleared (its delay
 * passed), rejected by the payer's bank. `payerName` is the name the transfer arrives with.
 */
export const POST = route(
  async ({ body, params, writer }) => {
    // A transfer may be sent as it arrives, its amount and payer's name only: the core decides
    // whether it matches (an exact transfer, unless the amount or the payer differs).
    const raw = str(body, 'scenario')
    const given = body.amount != null || body.payerName != null
    const scenario =
      body.scenario === undefined && given ? 'exact' : SCENARIOS.find((s) => s === raw)
    if (!scenario)
      return answer({ ok: false, status: 400, error: 'invalid', fields: { scenario: 'unknown' } })
    // The amount and the name go to the service as they were sent: one that is not a whole
    // number of minor units, or not a name, is refused there, not left out.
    const amount = body.amount as number | null | undefined
    const payerName = body.payerName as string | null | undefined
    return answer(
      await simulateIncoming(
        database(),
        writer(),
        params.id as string,
        scenario,
        amount,
        payerName,
      ),
      201,
    )
  },
  { body: true },
)
