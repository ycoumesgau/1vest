import { database } from '../../../../api/context'
import { answer, route } from '../../../../api/domain'
import { screeningProvider } from '../../../../domain/files/live-screening'
import { getIntegrations } from '../../../../domain/integrations/read'

export const dynamic = 'force-dynamic'

/**
 * BO-93 « Intégrations »: each link (Salesforce, screening, company register, payments, push)
 * with its state and last exchange, and the last exchanges. The administrator's only.
 */
export const GET = route(async ({ rights }) => {
  const db = database()
  return answer(await getIntegrations(db, rights, screeningProvider(db, rights.userId)))
})
