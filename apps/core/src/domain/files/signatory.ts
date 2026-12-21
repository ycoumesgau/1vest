import { and, desc, eq, inArray, isNotNull, isNull, or, sql } from 'drizzle-orm'
import type { Database } from '../db/client'
import * as t from '../db/schema'
import { registerRepresentative } from './early-signatory'

export type Signatory = {
  personId: string
  name: string
  role: 'self' | 'legal_representative' | 'authorised_signatory'
}

/**
 * Who a file's reminder goes to: the holder in person, or the company's legal representative
 * (« Relancer Olivier Santerre », D2 v148 PAR-21-foyer), its authorised signatory failing one;
 * powers compliance accepted and still current only (BO-34 rule 2, as `signatoryRefusal` reads
 * them), the latest appointed first. `role` says in which right they sign:
 * `self`, or for the company (D2 v177 state 14, « Représentant légal, signataire »).
 */
export async function signatoryOf(
  db: Pick<Database, 'select'>,
  holderId: string,
  now: Date,
): Promise<Signatory | null> {
  const [h] = await db
    .select({
      personId: t.holder.personId,
      organisationId: t.holder.organisationId,
      firstNames: t.person.firstNames,
      lastName: t.person.lastName,
    })
    .from(t.holder)
    .leftJoin(t.person, eq(t.person.id, t.holder.personId))
    .where(eq(t.holder.id, holderId))
  if (!h) return null
  const name = (p: { firstNames: string | null; lastName: string | null }) =>
    [p.firstNames, p.lastName].filter(Boolean).join(' ')
  if (h.personId) return { personId: h.personId, name: name(h), role: 'self' }
  if (!h.organisationId) return null
  const links = await db
    .select({
      personId: t.relationship.fromPersonId,
      type: t.relationship.type,
      firstNames: t.person.firstNames,
      lastName: t.person.lastName,
    })
    .from(t.relationship)
    .innerJoin(t.person, eq(t.person.id, t.relationship.fromPersonId))
    .where(
      and(
        eq(t.relationship.toOrganisationId, h.organisationId),
        eq(t.relationship.status, 'validated'),
        isNotNull(t.relationship.validatedBy),
        or(
          isNull(t.relationship.endsOn),
          sql`${t.relationship.endsOn} >= ${now.toISOString().slice(0, 10)}`,
        ),
        inArray(t.relationship.type, ['legal_representative', 'authorised_signatory']),
      ),
    )
    // The latest appointed first.
    .orderBy(desc(t.relationship.startsOn))
  const l =
    links.find((x) => x.type === 'legal_representative') ??
    links.find((x) => x.type === 'authorised_signatory')
  if (l?.personId) return { personId: l.personId, name: name(l), role: l.type as Signatory['role'] }
  // None accepted yet: the register's legal representative of a firm's company never approved
  // (#1245, the core's narrow rule).
  const early = await registerRepresentative(db, holderId, now)
  if (!early) return null
  const [p] = await db
    .select({ firstNames: t.person.firstNames, lastName: t.person.lastName })
    .from(t.person)
    .where(eq(t.person.id, early))
  return p ? { personId: early, name: name(p), role: 'legal_representative' } : null
}
