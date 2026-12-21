import { database } from '../../../../../../api/context'
import { answer, num, route } from '../../../../../../api/domain'
import { acceptConcentration } from '../../../../../../domain/subscriptions/concentration'

export const dynamic = 'force-dynamic'

/**
 * `{ amount, threshold?, base? }`: the holder accepts the concentration alert for the amount,
 * the threshold and the band's top they read (INV-52, rule 7); never on behalf. Answers the
 * alert as it now stands.
 */
export const POST = route(
  async ({ body, params, writer }) =>
    answer(
      await acceptConcentration(database(), writer(), params.id as string, num(body, 'amount'), {
        threshold: num(body, 'threshold'),
        base: num(body, 'base'),
      }),
    ),
  { body: true },
)
