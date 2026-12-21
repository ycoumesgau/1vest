import { database } from '../../../../api/context'
import { answer, route, UUID } from '../../../../api/domain'
import { invalid } from '../../../../domain/outcome'
import { getUpdatesDue } from '../../../../domain/reads/updates-due'

export const dynamic = 'force-dynamic'

/**
 * PAR-26 « Mises à jour à obtenir », partner audience: `?scope=mine|firm` as PAR-10, or
 * `?holder={id}` for one subscriber (PAR-21's line in « Ce qui est attendu »).
 */
export const GET = route(async ({ rights, query }) => {
  const scope = query.get('scope')
  if (scope !== null && scope !== 'mine' && scope !== 'firm') {
    return answer(invalid({ scope: 'mine_or_firm' }))
  }
  const holder = query.get('holder')
  if (holder !== null && !UUID.test(holder)) return answer(invalid({ holder: 'uuid' }))
  return answer(
    await getUpdatesDue(database(), rights, {
      scope: scope ?? undefined,
      holderId: holder ?? undefined,
    }),
  )
})
