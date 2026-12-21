import { database } from '../../../../../api/context'
import { answer, route } from '../../../../../api/domain'
import { updateShareClass, withoutSource } from '../../../../../domain/funds/service'

export const dynamic = 'force-dynamic'

/**
 * BO-61 « Part A : ce qui règle les parcours », « Enregistrer les changements »: any of `isin`,
 * `minimumAmount`, `entryFeeCapBp`, `entryFeeDirectBp`, the fields of « Qui peut souscrire »
 * (`subscriberKinds`, `professionalOnly`, `minimumBasis`, `minimumUnits`, `retrocessionKind`,
 * `holdingRoutes`, `eligibilitySource`, `eligibilityDocumentId`), `unitDecimals` and `redemptionRounding` (« Divisibilité
 * des parts »), `channels`, `paymentMethods`, `deliveryDays`.
 */
export const PATCH = route(
  async ({ body, params, writer }) =>
    answer(await updateShareClass(database(), writer(), params.id as string, withoutSource(body))),
  { body: true },
)
