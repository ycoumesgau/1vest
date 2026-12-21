import { database } from '../../../../../api/context'
import { answer, UUID } from '../../../../../api/domain'
import { json } from '../../../../../api/handler'
import { visitorRoute } from '../../../../../api/visitor'
import { deliveryConfig } from '../../../../../email'
import { mailboxMessage } from '../../../../../email/demo-mailbox'

export const dynamic = 'force-dynamic'
/** A portal's server only, with the browser's mark (guided journeys ADR): 404 otherwise. */
export const anonymous = ['GET'] as const

/** DL-10: one e-mail of the visitor's mailbox, rendered, its code and links in clear. */
export const GET = visitorRoute(async (_request, visitor, params) => {
  if (!UUID.test(params.id ?? '')) return json(404, { error: 'not_found' })
  const config = deliveryConfig()
  return answer(
    await mailboxMessage(database(), visitor, params.id as string, {
      ...config,
      mailbox: process.env.DEMO_MAILBOX ?? '',
    }),
  )
})
