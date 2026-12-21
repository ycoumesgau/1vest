import { asc, eq } from 'drizzle-orm'
import type { Database } from '../db/client'
import * as t from '../db/schema'
import { notFound, type Outcome, ok } from '../outcome'
import { type FileOf, reach } from './entity-file'

/**
 * PAR-22 step 2 « Détention et contrôle », compared with the register (D2 v198
 * `PAR-22-societe-etats` 1, #1245): what the simulated register of beneficial owners holds for a
 * company the firm follows, its people by name and share, as the adviser compares the graph with
 * it. The adviser's only, as a professional subject to anti-money-laundering rules; compliance
 * keeps its own consultation at the file's sending (`files/registers.ts`). Null `owners` when
 * the register holds nothing for the company.
 */
export type EntityRegister = {
  owners:
    | {
        personId: string
        name: string
        percentBp: number | null
        /** The day the register holds the owner from (« qui indique 100 % au 21/11/2026 »). */
        registeredOn: string | null
      }[]
    | null
}

export async function getEntityRegister(
  db: Database,
  rights: Parameters<typeof reach>[1],
  of: FileOf,
): Promise<Outcome<EntityRegister>> {
  if (rights.audience !== 'partner') return notFound()
  const reached = await reach(db, rights, of)
  if (!reached.ok) return reached
  const [holder] = await db
    .select({ organisationId: t.holder.organisationId })
    .from(t.holder)
    .where(eq(t.holder.id, reached.value.holderId))
  if (!holder?.organisationId) return notFound()
  const rows = await db
    .select({
      personId: t.registerBeneficialOwner.personId,
      first: t.person.firstNames,
      last: t.person.lastName,
      percentBp: t.registerBeneficialOwner.percentageBp,
      registeredOn: t.registerBeneficialOwner.registeredOn,
    })
    .from(t.registerBeneficialOwner)
    .innerJoin(t.person, eq(t.person.id, t.registerBeneficialOwner.personId))
    .where(eq(t.registerBeneficialOwner.organisationId, holder.organisationId))
    .orderBy(asc(t.person.lastName), asc(t.person.firstNames))
  return ok({
    owners:
      rows.length === 0
        ? null
        : rows.map((r) => ({
            personId: r.personId,
            name: `${r.first} ${r.last}`,
            percentBp: r.percentBp,
            registeredOn: r.registeredOn,
          })),
  })
}
