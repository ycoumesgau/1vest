import { database } from '../../../../../../api/context'
import { answer, route } from '../../../../../../api/domain'
import { previewShown } from '../../../../../../domain/events/reads'

export const dynamic = 'force-dynamic'

/**
 * BO-82 « Confirmer », its preview: `?perUnit=` (a distribution, euros per unit) or
 * `?commitmentShareBp=` (a call), each holder's amount and the totals, nothing written.
 */
export const GET = route(async ({ params, query, writer }) => {
  const perUnit = query.get('perUnit')
  const bp = query.get('commitmentShareBp')
  const amount =
    perUnit !== null
      ? { basis: 'per_unit', perUnit }
      : bp !== null
        ? { basis: 'commitment_share', commitmentShareBp: /^\d+$/.test(bp) ? Number(bp) : bp }
        : null
  return answer(await previewShown(database(), writer(), params.id as string, amount))
})
