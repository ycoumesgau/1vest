import { database } from '../../../../../../../api/context'
import { answer } from '../../../../../../../api/domain'
import { machineRoute } from '../../../../../../../api/machine'
import { setAccountOwner } from '../../../../../../../domain/salesforce/service'

export const dynamic = 'force-dynamic'

/** #390: the group's account owner changed in Salesforce (INV-70's « Votre contact 1vest »). */
export const PUT = machineRoute(
  'salesforce',
  'client_groups.account_owner',
  async ({ service, params, body }) =>
    answer(await setAccountOwner(database(), service, params.id ?? '', body)),
  { body: true },
)
