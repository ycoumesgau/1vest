import { database } from '../../../../api/context'
import { answer, page, route, UUID } from '../../../../api/domain'
import * as t from '../../../../domain/db/schema'
import { invalid } from '../../../../domain/outcome'
import { AWAITING, type Awaiting, listClients } from '../../../../domain/reads/clients'

export const dynamic = 'force-dynamic'

const FILE_STATUSES: readonly string[] = t.investorFileStatus.enumValues

/**
 * The holders the session reads, as the lines of PAR-20 (a line per client in their own name in
 * P0). In the partner portal `?scope=mine|firm` as the dashboard; filters `?q=` (any part of a
 * name), `?fileStatus=`, `?awaiting=me|adviser|client|onevest|none`, `?referentId=`, `?fundId=`;
 * `?cursor=` and `?limit=`.
 */
export const GET = route(async ({ rights, query }) => {
  const scope = query.get('scope')
  if (scope !== null && scope !== 'mine' && scope !== 'firm') {
    return answer(invalid({ scope: 'mine_or_firm' }))
  }
  const awaiting = query.get('awaiting')
  if (awaiting !== null && !(AWAITING as readonly string[]).includes(awaiting)) {
    return answer(invalid({ awaiting: 'unknown' }))
  }
  const fileStatus = query.get('fileStatus')
  if (fileStatus !== null && !FILE_STATUSES.includes(fileStatus)) {
    return answer(invalid({ fileStatus: 'unknown' }))
  }
  for (const name of ['referentId', 'fundId']) {
    const v = query.get(name)
    if (v !== null && !UUID.test(v)) return answer(invalid({ [name]: 'uuid' }))
  }
  const q = query.get('q')
  if (q !== null && q.length > 100) return answer(invalid({ q: 'too_long' }))
  return answer(
    await listClients(database(), rights, {
      ...page(query),
      scope: scope ?? undefined,
      q,
      fileStatus,
      awaiting: awaiting as Awaiting | 'none' | null,
      referentId: query.get('referentId'),
      fundId: query.get('fundId'),
    }),
  )
})
