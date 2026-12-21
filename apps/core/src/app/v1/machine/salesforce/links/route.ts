import { database } from '../../../../../api/context'
import { answer } from '../../../../../api/domain'
import { machineRoute } from '../../../../../api/machine'
import { writeLinks } from '../../../../../domain/salesforce/service'

export const dynamic = 'force-dynamic'

/** #390: the Salesforce ids of the records the connector made, written back; all or none. */
export const PUT = machineRoute(
  'salesforce',
  'links.write',
  async ({ service, body }) => answer(await writeLinks(database(), service, body)),
  { body: true },
)
