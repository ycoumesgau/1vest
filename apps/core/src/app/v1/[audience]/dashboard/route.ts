import { database } from '../../../../api/context'
import { answer, route } from '../../../../api/domain'
import { invalid } from '../../../../domain/outcome'
import { getDashboard } from '../../../../domain/reads/dashboard'

export const dynamic = 'force-dynamic'

const ISO_DATE_TIME = /^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}(:\d{2}(\.\d{1,9})?)?(Z|[+-]\d{2}:\d{2})$/

/**
 * PAR-10, partner audience: `?scope=firm` for « Tout le cabinet », `?scope=mine` for the
 * adviser's own clients (by default the firm for a firm head, else the adviser's own), and
 * `?since=`, an ISO date-time, for what moved since the last visit.
 */
export const GET = route(async ({ rights, query }) => {
  const scope = query.get('scope')
  if (scope !== null && scope !== 'mine' && scope !== 'firm') {
    return answer(invalid({ scope: 'mine_or_firm' }))
  }
  const since = query.get('since')
  // An ISO date-time with its offset (`toISOString()`), checked before it is parsed: `Date`
  // alone takes « 1 » or « Nov 1 » for a date of 2001.
  const at = since && ISO_DATE_TIME.test(since) ? new Date(since) : null
  if (since !== null && (!at || Number.isNaN(at.getTime()))) {
    return answer(invalid({ since: 'date_time' }))
  }
  return answer(
    await getDashboard(database(), rights, {
      scope: scope ?? undefined,
      since: at,
    }),
  )
})
