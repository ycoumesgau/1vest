import { database } from '../../../../api/context'
import { answer, page, route } from '../../../../api/domain'
import { listOutbox } from '../../../../domain/outbox/log'
import { subjectKeyOf } from '../../../../email/compose'

export const dynamic = 'force-dynamic'

/**
 * The e-mail log (BO-92): template and its subject's key, recipient, status, date; `?status=`,
 * `?channel=`, `?since=` and `?until=` (ISO times) and `?recipient=` (part of a name) narrow it.
 */
export const GET = route(async ({ rights, query }) => {
  const read = await listOutbox(database(), rights, {
    ...page(query),
    status: query.get('status'),
    channel: query.get('channel'),
    since: query.get('since'),
    until: query.get('until'),
    recipient: query.get('recipient'),
    mailbox: process.env.DEMO_MAILBOX,
  })
  if (!read.ok) return answer(read)
  const items = read.value.items.map((line) => ({ ...line, subjectKey: subjectKeyOf(line) }))
  return answer({ ...read, value: { ...read.value, items } })
})
