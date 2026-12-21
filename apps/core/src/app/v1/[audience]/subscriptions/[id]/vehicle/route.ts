import { database } from '../../../../../../api/context'
import { answer, route } from '../../../../../../api/domain'
import { chooseVehicle, getVehicle } from '../../../../../../domain/institutional/vehicle'
import { addVehicle } from '../../../../../../domain/institutional/vehicle-companies'

export const dynamic = 'force-dynamic'

/** INV-60: the group's entities the reader reaches, what the register holds, the kind proposed. */
export const GET = route(async ({ rights, params }) =>
  answer(await getVehicle(database(), rights, params.id as string)),
)

/**
 * INV-60's « Continuer »: the entity chosen, with its kind; or « Une autre société », a demo
 * company found (`company`) or a foreign entity typed (`foreign`), created in the group and chosen
 * (#721 point 27).
 */
export const POST = route(
  async ({ body, params, writer }) =>
    answer(
      body.company != null || body.foreign != null
        ? await addVehicle(database(), writer(), params.id as string, {
            company: body.company,
            foreign: body.foreign,
            entityKind: body.entityKind,
            fundType: body.fundType,
          })
        : await chooseVehicle(database(), writer(), params.id as string, {
            holderId: body.holderId,
            entityKind: body.entityKind,
            fundType: body.fundType,
          }),
    ),
  { body: true },
)
