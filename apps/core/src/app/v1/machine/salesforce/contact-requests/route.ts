import { database } from '../../../../../api/context'
import { answer } from '../../../../../api/domain'
import { machineRoute } from '../../../../../api/machine'
import { readContactRequests } from '../../../../../domain/salesforce/service'

export const dynamic = 'force-dynamic'

/** INV-105 (#721, point 11): the contact requests no case holds yet, oldest first, at most 50. */
export const GET = machineRoute('salesforce', 'contact_requests.read', async ({ service }) =>
  answer(await readContactRequests(database(), service)),
)
