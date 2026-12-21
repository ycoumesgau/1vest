import { database } from '../../../../api/context'
import { answer, route } from '../../../../api/domain'
import { listGroups } from '../../../../domain/institutional/group-record'

export const dynamic = 'force-dynamic'

/**
 * BO-30: every client group with its number of entities and of people, for its line « Groupe
 * client » above its entities (D3 v226 `BO-32-groupe-etats` 7). The back office only.
 */
export const GET = route(async ({ rights }) => answer(await listGroups(database(), rights)))
