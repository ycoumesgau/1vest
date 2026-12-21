import { database } from '../../../../../api/context'
import { answer, route } from '../../../../../api/domain'
import { acceptWelcome, welcomeScope } from '../../../../../domain/auth/welcome'

export const dynamic = 'force-dynamic'

/**
 * `{ locale: 'fr' | 'en', notice?: boolean }`: INV-04, the retail-client notice accepted once, and
 * the language. `notice: false` (#721 point 16): an LP team member passes « Bienvenue » without
 * the notice (D1 v270 `BienvenueInstit`).
 */
export const POST = route(
  async ({ body, writer }) =>
    answer(
      await acceptWelcome(database(), writer(), body.locale, 'notice' in body ? body.notice : true),
    ),
  { body: true },
)

/**
 * What the LP welcome says (#721 point 19, D1 (suite) v4, v6, v11 `BienvenueInstitPerimetre`):
 * `{ scope: 'group' }`, `{ scope: 'entities', … }` or `{ scope: 'subscription', … }`; 404 to a
 * retail investor, 403 to another audience.
 */
export const GET = route(async ({ rights }) => answer(await welcomeScope(database(), rights)))
