import { database } from '../../../../api/context'
import { answer, route } from '../../../../api/domain'
import { listAssemblies } from '../../../../domain/votes/consultations'

export const dynamic = 'force-dynamic'

/**
 * INV-29 « Assemblées et votes »: the consultations of the session's entities, open or closed,
 * and the assemblies of the funds they are committed to. Unfiltered: the page filters.
 */
export const GET = route(async ({ rights }) => answer(await listAssemblies(database(), rights)))
