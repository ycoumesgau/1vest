import { database } from '../../../../../../api/context'
import { answer, route } from '../../../../../../api/domain'
import { lookThrough } from '../../../../../../domain/holdings/look-through'

export const dynamic = 'force-dynamic'

/** INV-22 « Vue par transparence »: what the holder holds through their funds, with estimates. */
export const GET = route(async ({ rights, params }) =>
  answer(await lookThrough(database(), rights, params.id as string)),
)
