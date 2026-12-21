import { and, eq, inArray, isNull, ne, or, sql } from 'drizzle-orm'
import type { Database } from '../db/client'
import * as t from '../db/schema'
import type { Tx } from '../write'

/**
 * A message written « au nom de » an entity belongs to that entity (#1307; D1 suite v69
 * `EcrireConseillerEntite`, D2 v217 `PAR-messages-entite`): it is stored with the entity as its
 * holder and the writer as its author, whoever writes it, and never lands on a person's own client
 * page. This module names who represents an entity, which entities a person represents, and the
 * adviser's page that holds an entity's line (« Souscripteurs »), where its panel opens.
 */

type Db = Pick<Database, 'select'> | Tx

/**
 * The representatives of each entity holder given, by holder: a person's `legal_representative`
 * link to its organisation that compliance did not refuse (`rejected`, `to_correct`), the team did
 * not remove, and that has not ended; or the holder's `legal_representative` party, unless such a
 * link of the same person says otherwise.
 */
export async function representatives(db: Db, entityIds: string[]) {
  const out = new Map<string, Set<string>>()
  if (entityIds.length === 0) return out
  const add = (holderId: string, personId: string | null) => {
    if (!personId) return
    const set = out.get(holderId) ?? new Set<string>()
    set.add(personId)
    out.set(holderId, set)
  }
  const parties = await db
    .select({ holderId: t.holderParty.holderId, personId: t.holderParty.personId })
    .from(t.holderParty)
    .where(
      and(
        inArray(t.holderParty.holderId, entityIds),
        eq(t.holderParty.role, 'legal_representative'),
      ),
    )
  const links = await db
    .select({
      holderId: t.holder.id,
      personId: t.relationship.fromPersonId,
      // Refused by compliance, removed by the team or ended: no representative any more.
      live: sql<boolean>`${t.relationship.status} not in ('rejected', 'to_correct')
        and ${t.relationship.removedAt} is null
        and (${t.relationship.endsOn} is null or ${t.relationship.endsOn} >= current_date)`,
    })
    .from(t.holder)
    .innerJoin(t.relationship, eq(t.relationship.toOrganisationId, t.holder.organisationId))
    .where(and(inArray(t.holder.id, entityIds), eq(t.relationship.type, 'legal_representative')))
  for (const l of links) if (l.live) add(l.holderId, l.personId)
  // The holder's own party holds only while the graph does not say otherwise: a party whose link
  // to the organisation was refused, removed or ended is no representative either (#1245 writes
  // both together; a party with no link at all, as the seed's, stays one).
  const known = new Set(links.map((l) => `${l.holderId}:${l.personId}`))
  for (const p of parties)
    if (!known.has(`${p.holderId}:${p.personId}`)) add(p.holderId, p.personId)
  return out
}

/** A company a person represents, followed by a firm (D1 v69 3 a « Au nom de »). */
export type Represented = {
  holderId: string
  name: string
  legalForm: string | null
  firmId: string
}

/**
 * The entity holders a firm follows that this person represents (`representatives`), oldest
 * first: the companies a retail client writes for (D1 v69 3 a) and whose messages her own
 * « Mon conseiller » lists too (3 c). Never an LP entity of a client group: its team writes from
 * its own space (state 2).
 */
export async function representedBy(db: Db, personId: string): Promise<Represented[]> {
  const found = await db
    .select({ id: t.holder.id })
    .from(t.holder)
    .leftJoin(
      t.holderParty,
      and(
        eq(t.holderParty.holderId, t.holder.id),
        eq(t.holderParty.role, 'legal_representative'),
        eq(t.holderParty.personId, personId),
      ),
    )
    .leftJoin(
      t.relationship,
      and(
        eq(t.relationship.toOrganisationId, t.holder.organisationId),
        eq(t.relationship.type, 'legal_representative'),
        eq(t.relationship.fromPersonId, personId),
      ),
    )
    .where(
      and(
        ne(t.holder.type, 'person'),
        sql`${t.holder.adviserFirmId} IS NOT NULL`,
        isNull(t.holder.clientGroupId),
        or(eq(t.holderParty.personId, personId), eq(t.relationship.fromPersonId, personId)),
      ),
    )
    .orderBy(t.holder.createdAt, t.holder.id)
  const candidates = [...new Set(found.map((c) => c.id))].map((id) => ({ id }))
  if (candidates.length === 0) return []
  const reps = await representatives(
    db,
    candidates.map((c) => c.id),
  )
  const kept = candidates.filter((c) => reps.get(c.id)?.has(personId)).map((c) => c.id)
  if (kept.length === 0) return []
  const rows = await db
    .select({
      holderId: t.holder.id,
      name: t.organisation.legalName,
      legalForm: t.organisation.legalForm,
      firmId: t.holder.adviserFirmId,
    })
    .from(t.holder)
    .innerJoin(t.organisation, eq(t.organisation.id, t.holder.organisationId))
    .where(inArray(t.holder.id, kept))
  return kept.flatMap((id) => {
    const r = rows.find((x) => x.holderId === id)
    return r?.firmId ? [{ ...r, firmId: r.firmId }] : []
  })
}

/**
 * The adviser's page that holds each entity's line in « Souscripteurs » (D2 v217 state 2), as
 * PAR-20 links its household: a household of one client opens that client's page, a household of
 * several its own page; an entity in none, its own. The panel « Messages de [société] » opens there
 * (`?societe=`), from the bell, « Ce qui est attendu » and the line itself.
 */
export async function entityPages(db: Db, entityIds: string[]): Promise<Map<string, string>> {
  const out = new Map<string, string>()
  if (entityIds.length === 0) return out
  const entities = await db
    .select({ id: t.holder.id, householdId: t.holder.householdId })
    .from(t.holder)
    .where(inArray(t.holder.id, entityIds))
  const households = [
    ...new Set(entities.map((e) => e.householdId).filter((h): h is string => h !== null)),
  ]
  const members = households.length
    ? await db
        .select({
          householdId: t.householdMember.householdId,
          personId: t.householdMember.personId,
        })
        .from(t.householdMember)
        .where(
          and(
            inArray(t.householdMember.householdId, households),
            // The member a move ended today is gone, as PAR-20 and every household read count.
            isNull(t.householdMember.endedOn),
          ),
        )
    : []
  const persons = households.length
    ? await db
        .select({ id: t.holder.id, householdId: t.holder.householdId, personId: t.holder.personId })
        .from(t.holder)
        .where(and(inArray(t.holder.householdId, households), eq(t.holder.type, 'person')))
        .orderBy(t.holder.createdAt, t.holder.id)
    : []
  for (const e of entities) {
    if (!e.householdId) {
      out.set(e.id, `/clients/${e.id}`)
      continue
    }
    const of = members.filter((m) => m.householdId === e.householdId)
    const alone =
      of.length < 2
        ? persons.find(
            (p) =>
              p.householdId === e.householdId &&
              (of.length === 0 || of.some((m) => m.personId === p.personId)),
          )
        : undefined
    out.set(e.id, alone ? `/clients/${alone.id}` : `/clients/foyers/${e.householdId}`)
  }
  return out
}
