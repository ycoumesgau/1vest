import { database } from '../../../../../../api/context'
import { answer, route } from '../../../../../../api/domain'
import { addShareClass, withoutSource } from '../../../../../../domain/funds/service'

export const dynamic = 'force-dynamic'

/**
 * BO-61 « Ajouter une part », « Créer la part en brouillon »: `{ code, isin?, currency?, nominal?,
 * minimumAmount?, entryFeeCapBp?, entryFeeDirectBp?, subscriberKinds, professionalOnly?,
 * minimumBasis?, minimumUnits?, retrocessionKind?, holdingRoutes?, eligibilitySource?,
 * eligibilityDocumentId?,
 * unitDecimals, channels, paymentMethods?, deliveryDays?, kidDocumentId? }`, its KID filed first (#584); 201 with the
 * draft class.
 */
export const POST = route(
  async ({ body, params, writer }) =>
    answer(
      await addShareClass(database(), writer(), params.id as string, withoutSource(body)),
      201,
    ),
  { body: true },
)
