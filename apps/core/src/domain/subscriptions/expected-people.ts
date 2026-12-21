import { eq, inArray } from 'drizzle-orm'
import { authorize, type Rights } from '../access/authorize'
import type { Database } from '../db/client'
import * as t from '../db/schema'
import { forbidden, notFound, type Outcome, ok } from '../outcome'
import type { Tx } from '../write'
import { TERMINAL } from './machine'
import { adviserUsers } from './people'

/**
 * « Changer la personne attendue » (D3 BO-21-reprise-personne): the middle office takes the
 * order over and names whom it now waits on, its status unchanged. Three parties, in this
 * order: the middle office (the team, the signed-in person among it), the order's adviser (a
 * name and a firm), the client. A retail order only; an institutional one waits on the roles
 * of its path, and a draft its initiator.
 */
export const EXPECTED_ROLES = ['middle_office', 'adviser', 'investor'] as const
export type ExpectedRole = (typeof EXPECTED_ROLES)[number]

export type ExpectedPerson = {
  role: ExpectedRole
  /** The adviser's account; null for the team and for the client, whose users are all told. */
  userId: string | null
  /** The adviser's or the client's name; null for the team, which the portal names. */
  name: string | null
  firmName: string | null
  /** Whom the order waits on now. */
  current: boolean
}

type Sub = typeof t.subscription.$inferSelect

/** The parties an order may wait on, read with the write that names one (`take_over`). */
export async function expectedOf(db: Tx, sub: Sub): Promise<ExpectedPerson[]> {
  // A draft is its initiator's alone (7.1): it waits on no one else.
  if (sub.channel === 'institutional' || sub.status === 'draft' || TERMINAL.includes(sub.status)) {
    return []
  }
  const people: ExpectedPerson[] = [
    {
      role: 'middle_office',
      userId: null,
      name: null,
      firmName: null,
      current: sub.ownerRole === 'middle_office' && sub.ownerUserId === null,
    },
  ]
  const advisers = sub.channel === 'advised' ? await adviserUsers(db, sub) : []
  if (advisers.length > 0) {
    const users = await db
      .select({ id: t.appUser.id, name: t.appUser.displayName })
      .from(t.appUser)
      .where(inArray(t.appUser.id, advisers))
    const [firm] = sub.adviserFirmId
      ? await db
          .select({ name: t.organisation.legalName })
          .from(t.organisation)
          .where(eq(t.organisation.id, sub.adviserFirmId))
      : []
    for (const u of users.sort((a, b) => a.name.localeCompare(b.name, 'fr'))) {
      people.push({
        role: 'adviser',
        userId: u.id,
        name: u.name,
        firmName: firm?.name ?? null,
        current: sub.ownerRole === 'adviser' && (sub.ownerUserId ?? u.id) === u.id,
      })
    }
  }
  if (sub.holderId) {
    const [holder] = await db
      .select({
        firstNames: t.person.firstNames,
        lastName: t.person.lastName,
        legalName: t.organisation.legalName,
      })
      .from(t.holder)
      .leftJoin(t.person, eq(t.person.id, t.holder.personId))
      .leftJoin(t.organisation, eq(t.organisation.id, t.holder.organisationId))
      .where(eq(t.holder.id, sub.holderId))
    people.push({
      role: 'investor',
      userId: null,
      name: holder
        ? (holder.legalName ?? [holder.firstNames, holder.lastName].filter(Boolean).join(' '))
        : null,
      firmName: null,
      current: sub.ownerRole === 'investor' && sub.ownerUserId === null,
    })
  }
  return people
}

/** `GET subscriptions/{id}/expected-people`: for whoever may take the order over. */
export async function expectedPeople(
  db: Database,
  rights: Rights,
  id: string,
): Promise<Outcome<{ people: ExpectedPerson[] }>> {
  const decision = await authorize(db, rights, 'subscription.take_over', {
    kind: 'subscription',
    id,
  })
  if (!decision.allowed) return decision.status === 404 ? notFound() : forbidden()
  const [sub] = await db.select().from(t.subscription).where(eq(t.subscription.id, id))
  if (!sub) return notFound()
  return ok({ people: await expectedOf(db as unknown as Tx, sub) })
}
