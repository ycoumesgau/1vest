import { database } from '../../../../../../api/context'
import { answer, route } from '../../../../../../api/domain'
import {
  correctContact,
  resetContact,
} from '../../../../../../domain/institutional/onevest-contact'

export const dynamic = 'force-dynamic'

/**
 * BO-32 « Corriger » the client group's « Contact 1vest » (D3 v226 `BO-32-groupe-etats` 3):
 * `{ name, position?, email, phone? }`, which the client's card then names.
 */
export const PUT = route(
  async ({ body, params, writer }) =>
    answer(await correctContact(database(), writer(), params.id as string, body)),
  { body: true },
)

/** « Reprendre les valeurs de Salesforce », confirmed: the account owner's values again. */
export const DELETE = route(async ({ params, writer }) =>
  answer(await resetContact(database(), writer(), params.id as string)),
)
