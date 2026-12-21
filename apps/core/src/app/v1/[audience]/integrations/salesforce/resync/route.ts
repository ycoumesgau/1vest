import { database } from '../../../../../../api/context'
import { answer, route } from '../../../../../../api/domain'
import { requestResync } from '../../../../../../domain/salesforce/service'

export const dynamic = 'force-dynamic'

/**
 * BO-93's « Resynchroniser » (#390): an administrator asks Salesforce to read everything again,
 * at its next call. 202 `{ requestedAt }`; 403 for anyone else; 429 `daily_cap`.
 */
export const POST = route(async ({ writer }) =>
  answer(await requestResync(database(), writer()), 202),
)
