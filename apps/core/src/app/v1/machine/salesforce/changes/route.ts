import { database } from '../../../../../api/context'
import { answer } from '../../../../../api/domain'
import { machineRoute } from '../../../../../api/machine'
import { readChanges } from '../../../../../domain/salesforce/service'

export const dynamic = 'force-dynamic'

/** #390: the tracked subscriptions changed after `cursor`, each as its whole current state. */
export const GET = machineRoute('salesforce', 'changes.read', async ({ service, query }) =>
  answer(
    await readChanges(database(), service, {
      cursor: query.get('cursor'),
      limit: query.get('limit'),
    }),
  ),
)
