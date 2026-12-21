import { database } from '../../../../../api/context'
import { answer, route } from '../../../../../api/domain'
import { deliveryConfig } from '../../../../../email'
import { messageWithPreview } from '../../../../../email/preview'

export const dynamic = 'force-dynamic'

/** One message of the log with its masked preview (`email/preview.ts`). */
export const GET = route(async ({ rights, params }) =>
  answer(await messageWithPreview(database(), rights, params.id as string, deliveryConfig())),
)
