import { database } from '../../../../../../api/context'
import { answer, route } from '../../../../../../api/domain'
import { redemptionTerms } from '../../../../../../domain/redemptions/reads'

export const dynamic = 'force-dynamic'

/**
 * INV-26's form, PAR-21's step 1: `?shareClassId=`, what may be asked back now on the class, on
 * her direct units (her session) or on the firm's (its adviser), and the dates a request keeps.
 * `&request=` names the draft PAR-21 takes up again: the units it holds count as available.
 */
export const GET = route(async ({ rights, params, query }) =>
  answer(
    await redemptionTerms(
      database(),
      rights,
      params.id as string,
      query.get('shareClassId') ?? '',
      {
        except: query.get('request') ?? undefined,
      },
    ),
  ),
)
