import { answer, route } from '../../../../api/domain'
import { readApiDescription } from '../../../../domain/api-docs/read'

export const dynamic = 'force-dynamic'

/**
 * BO-93 « Documentation de l'API » (API documentation): every route of the domain API with its
 * methods and what it does, read from the route files. The administrator's only, read only.
 */
export const GET = route(async ({ rights }) => answer(readApiDescription(rights)))
