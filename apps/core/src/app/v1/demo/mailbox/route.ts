import { database } from '../../../../api/context'
import { json } from '../../../../api/handler'
import { visitorRoute } from '../../../../api/visitor'
import { mailboxLines } from '../../../../email/demo-mailbox'

export const dynamic = 'force-dynamic'
/** A portal's server only, with the browser's mark (guided journeys ADR): 404 otherwise. */
export const anonymous = ['GET'] as const

/** DL-10: the visitor's demonstration mailbox, newest first (polled while it is open). */
export const GET = visitorRoute(async (_request, visitor) =>
  json(200, { items: await mailboxLines(database(), visitor, process.env.DEMO_MAILBOX ?? '') }),
)
