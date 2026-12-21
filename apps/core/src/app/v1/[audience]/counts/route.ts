import { database } from '../../../../api/context'
import { answer, route } from '../../../../api/domain'
import { menuCounts } from '../../../../domain/reads/counts'

export const dynamic = 'force-dynamic'

/** The menu's counts (issue #132): what is left to do in each section, by level, and the bell. */
export const GET = route(async ({ rights }) => answer(await menuCounts(database(), rights)))
