import { database } from '../../../../api/context'
import { answer, route } from '../../../../api/domain'
import { listCompanyReports, reportScope } from '../../../../domain/institutional/company-review'
import { invalid, ok } from '../../../../domain/outcome'

export const dynamic = 'force-dynamic'

/**
 * The firm's companies whose file holds a report its adviser answers (D2 v212
 * `PAR-societe-signalement` 1, v219 2 and 5): « Ce qui est attendu », PAR-26, the home. PAR-10's
 * `?scope=firm` for « Tout le cabinet », `?scope=mine` for the caller's own; else his default.
 */
export const GET = route(async ({ rights, query }) => {
  const scope = reportScope(query.get('scope'))
  if (!scope) return answer(invalid({ scope: 'mine_or_firm' }))
  return answer(ok(await listCompanyReports(database(), rights, scope)))
})
