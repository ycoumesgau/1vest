import { randomUUID } from 'node:crypto'
import { and, eq, isNull, ne } from 'drizzle-orm'
import * as t from '../db/schema'
import { parisDay } from '../documents/received'
import { record, type Tx, type Writer } from '../write'

/**
 * Foundations 4.5: every client of a firm is in a household, of one by default. A subscriber of
 * the firm in its own name with none joins its earlier household at the firm, or one of its own
 * is born. A company, or a holder already in one, is left as it is (`null`).
 */
export async function householdOfOne(tx: Tx, w: Writer, firmId: string, holderId: string) {
  const [h] = await tx
    .select()
    .from(t.holder)
    .where(
      and(
        eq(t.holder.id, holderId),
        eq(t.holder.adviserFirmId, firmId),
        isNull(t.holder.householdId),
      ),
    )
    .for('update')
  if (!h?.personId) return null
  // A person has one current household per firm: an earlier one of theirs is reused.
  const [already] = await tx
    .select({ householdId: t.householdMember.householdId })
    .from(t.householdMember)
    .where(
      and(
        eq(t.householdMember.personId, h.personId),
        eq(t.householdMember.adviserFirmId, firmId),
        isNull(t.householdMember.endedOn),
      ),
    )
  if (already) {
    await tx
      .update(t.holder)
      .set({ householdId: already.householdId, updatedAt: w.now })
      .where(eq(t.holder.id, h.id))
    return already.householdId
  }
  const householdId = randomUUID()
  await tx.insert(t.household).values({
    id: householdId,
    adviserFirmId: firmId,
    referentAdviserId: h.referentAdviserId,
    createdBy: w.rights.userId,
    createdAt: w.now,
    updatedAt: w.now,
  })
  await tx.insert(t.householdMember).values({
    id: randomUUID(),
    householdId,
    adviserFirmId: firmId,
    personId: h.personId,
    startedOn: parisDay(w.now),
    createdAt: w.now,
  })
  await tx
    .update(t.household)
    .set({ mainContactPersonId: h.personId })
    .where(eq(t.household.id, householdId))
  await tx.update(t.holder).set({ householdId, updatedAt: w.now }).where(eq(t.holder.id, h.id))
  await record(tx, w, {
    subjectType: 'household',
    subjectId: householdId,
    holderId: h.id,
    action: 'household.created',
    after: { holderId: h.id, personId: h.personId },
  })
  return householdId
}

/**
 * « Ajouter une personne au foyer » (D2 v148 PAR-21-foyer): a client just created joins a
 * household of the same firm, with their holder, whose referent becomes the household's (D2 v150:
 * « le référent devient celui du foyer »). The household's main contact when it has none. Null
 * when the household is not the firm's; else the referent the holder now has, if the household
 * names one.
 */
export async function joinHousehold(
  tx: Tx,
  w: Writer,
  firmId: string,
  householdId: string,
  client: { holderId: string; personId: string },
): Promise<{ referent: string | null } | null> {
  if (!/^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(householdId))
    return null
  const id = householdId.toLowerCase()
  const [h] = await tx
    .select({
      id: t.household.id,
      referent: t.household.referentAdviserId,
      main: t.household.mainContactPersonId,
    })
    .from(t.household)
    .where(and(eq(t.household.id, id), eq(t.household.adviserFirmId, firmId)))
    .for('update')
  if (!h) return null
  await tx.insert(t.householdMember).values({
    id: randomUUID(),
    householdId: id,
    adviserFirmId: firmId,
    personId: client.personId,
    startedOn: parisDay(w.now),
    createdAt: w.now,
  })
  if (!h.main)
    await tx
      .update(t.household)
      .set({ mainContactPersonId: client.personId })
      .where(eq(t.household.id, id))
  await tx
    .update(t.holder)
    .set({
      householdId: id,
      ...(h.referent ? { referentAdviserId: h.referent } : {}),
      updatedAt: w.now,
    })
    .where(eq(t.holder.id, client.holderId))
  await record(tx, w, {
    subjectType: 'household',
    subjectId: id,
    holderId: client.holderId,
    action: 'household.member_added',
    after: { holderId: client.holderId, personId: client.personId },
  })
  return { referent: h.referent }
}

/**
 * A holder that follows its account to another person (`holder.person_replaced`, INV-05): the
 * person's place in its households goes with it, its yearly reviews and its being the main
 * contact too, so that the holder's household still names who subscribes.
 *
 * - `to` is already in that household: the replaced person's row goes, `to` keeps its own.
 * - `to` is already a current member of another household of the firm: the holder joins that
 *   household, and the replaced person leaves the former one.
 * - A review of the year `to` already has stays; the replaced person's of that year goes.
 */
export async function memberReplaced(tx: Tx, w: Writer, from: string, to: string) {
  const rows = await tx.select().from(t.householdMember).where(eq(t.householdMember.personId, from))
  for (const m of rows) {
    const [inside] = await tx
      .select({ id: t.householdMember.id, endedOn: t.householdMember.endedOn })
      .from(t.householdMember)
      .where(
        and(eq(t.householdMember.householdId, m.householdId), eq(t.householdMember.personId, to)),
      )
      .limit(1)
    const [elsewhere] =
      inside || m.endedOn !== null
        ? []
        : await tx
            .select({ householdId: t.householdMember.householdId })
            .from(t.householdMember)
            .where(
              and(
                eq(t.householdMember.adviserFirmId, m.adviserFirmId),
                eq(t.householdMember.personId, to),
                isNull(t.householdMember.endedOn),
              ),
            )
            .limit(1)
    const target = elsewhere?.householdId ?? m.householdId
    if (!inside && !elsewhere) {
      await tx.insert(t.householdMember).values({ ...m, id: randomUUID(), personId: to })
    } else if (inside && inside.endedOn !== null && m.endedOn === null) {
      // `to` had left this household: the replaced person's current place brings it back.
      await tx
        .update(t.householdMember)
        .set({ endedOn: null })
        .where(eq(t.householdMember.id, inside.id))
    }
    // Its reviews, but for a year `to` already has one (one per firm, person and year).
    const reviews = await tx
      .select()
      .from(t.clientReview)
      .where(and(eq(t.clientReview.householdId, m.householdId), eq(t.clientReview.personId, from)))
    const dropped: { id: string; year: number; reviewedOn: string; outcome: string }[] = []
    for (const r of reviews) {
      const [kept] = await tx
        .select({ id: t.clientReview.id })
        .from(t.clientReview)
        .where(
          and(
            eq(t.clientReview.adviserFirmId, r.adviserFirmId),
            eq(t.clientReview.personId, to),
            eq(t.clientReview.year, r.year),
          ),
        )
        .limit(1)
      if (kept) {
        await tx.delete(t.clientReview).where(eq(t.clientReview.id, r.id))
        dropped.push({ id: r.id, year: r.year, reviewedOn: r.reviewedOn, outcome: r.outcome })
      } else {
        await tx
          .update(t.clientReview)
          .set({ personId: to, householdId: target, updatedAt: w.now })
          .where(eq(t.clientReview.id, r.id))
      }
    }
    if (elsewhere) {
      // The holder joins the household `to` is in; the former one loses the replaced person.
      await tx
        .update(t.holder)
        .set({ householdId: target, updatedAt: w.now })
        .where(and(eq(t.holder.householdId, m.householdId), eq(t.holder.personId, to)))
      const [next] = await tx
        .select({ personId: t.householdMember.personId })
        .from(t.householdMember)
        .where(
          and(
            eq(t.householdMember.householdId, m.householdId),
            isNull(t.householdMember.endedOn),
            ne(t.householdMember.personId, from),
          ),
        )
        .limit(1)
      await tx
        .update(t.household)
        .set({ mainContactPersonId: next?.personId ?? null, updatedAt: w.now })
        .where(and(eq(t.household.id, m.householdId), eq(t.household.mainContactPersonId, from)))
    } else {
      await tx
        .update(t.household)
        .set({ mainContactPersonId: to, updatedAt: w.now })
        .where(and(eq(t.household.id, m.householdId), eq(t.household.mainContactPersonId, from)))
    }
    await tx.delete(t.householdMember).where(eq(t.householdMember.id, m.id))
    await record(tx, w, {
      subjectType: 'household',
      subjectId: m.householdId,
      action: 'household.member_replaced',
      before: { personId: from, ...(dropped.length > 0 ? { reviewsDropped: dropped } : {}) },
      after: { personId: to, householdId: target },
      staffOnly: true,
    })
    if (target !== m.householdId) {
      await record(tx, w, {
        subjectType: 'household',
        subjectId: target,
        action: 'household.member_replaced',
        before: { personId: from, householdId: m.householdId },
        after: { personId: to, householdId: target },
        staffOnly: true,
      })
    }
  }
}
