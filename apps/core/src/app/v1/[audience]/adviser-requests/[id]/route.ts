import { database } from '../../../../../api/context'
import { answer, route } from '../../../../../api/domain'
import { notFound } from '../../../../../api/handler'
import {
  introductionForFirm,
  introductionForStaff,
} from '../../../../../domain/introductions/reads'

export const dynamic = 'force-dynamic'

/** BO-25-relation for sales; PAR-20-relation for the firm the request was proposed to. */
export const GET = route(async ({ rights, params }) => {
  const id = params.id as string
  if (rights.audience === 'backoffice') {
    return answer(
      await introductionForStaff(database(), rights, id, process.env.DEMO_MAILBOX ?? ''),
    )
  }
  if (rights.audience === 'partner')
    return answer(await introductionForFirm(database(), rights, id))
  return notFound()
})
