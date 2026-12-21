import { randomUUID } from 'node:crypto'
import { and, eq } from 'drizzle-orm'
import { afterAll, beforeAll, describe, expect, it } from 'vitest'
import { withVisitor } from '../db/context'
import * as t from '../db/schema'
import { cancelEvent } from '../events/service'
import { menuCounts } from '../reads/counts'
import { seedId } from '../seed/ids'
import { EPD8_EXAMPLE_TOTAL } from '../seed/votes'
import { type Kit, openKit, refusal, TEST_SECRET, user, value } from '../test-kit'
import {
  castVotes,
  getConsultation,
  listAssemblies,
  requestVoteCode,
  stateOf,
  tally,
  votesToGive,
} from './consultations'

/**
 * INV-28 and INV-29 (D1 `AssembleesVotes`, `Consultation`, `ConsultationVotee`,
 * `ConsultationResultat`): an LP team's assemblies and consultation, its entity's vote by a
 * signatory and a code, the result once closed.
 */
let kit: Kit
beforeAll(async () => {
  kit = await openKit()
}, 180_000)
afterAll(async () => kit?.close())

const CONSULTATION = seedId('consultation', 'epd8-consultation')
const SC = seedId('holder', 'montclar-sc')
const LP3 = seedId('holder', 'lp3-entity')
const HUGUES = user('montclar-hugues')
const NADEGE = user('montclar-nadege')
const DELPHINE = user('lp3-contact')
const CORBELIE = seedId('holder', 'montclar-sas')
const R = (n: number) => seedId('resolution', `epd8-consultation:${n}`)
const D1_CHOICES = { [R(1)]: 'for', [R(2)]: 'against', [R(3)]: 'for' }

/** A moment inside the consultation's window: the seed opens it 4 days before it runs. */
const NOW = new Date()

describe('the seed', () => {
  it('holds D1’s consultation: three resolutions, open, its voters weighing their commitment', async () => {
    const [c] = await kit.db
      .select()
      .from(t.consultation)
      .where(eq(t.consultation.id, CONSULTATION))
    expect(c?.example).toBe(true)
    expect(c && stateOf(c, NOW)).toBe('open')
    expect(c?.commitmentsTotal).toBe(EPD8_EXAMPLE_TOTAL)
    const voters = await kit.db
      .select()
      .from(t.consultationVoter)
      .where(eq(t.consultationVoter.consultationId, CONSULTATION))
    // SC Montclar Patrimoine, 3 000 000,00 €: 0,25 % of the example total (D1).
    const sc = voters.find((v) => v.holderId === SC)
    expect(sc?.commitmentAmount).toBe(300_000_000)
    expect(((sc?.commitmentAmount ?? 0) * 10_000) / EPD8_EXAMPLE_TOTAL).toBe(25)
  })

  it('files a convocation for both VDL VIII assemblies, minutes for the held one only', async () => {
    const rows = await kit.db
      .select({
        status: t.fundEvent.status,
        notice: t.fundEvent.noticeDocumentId,
        minutes: t.fundEvent.minutesDocumentId,
      })
      .from(t.fundEvent)
      .where(
        and(
          eq(t.fundEvent.kind, 'assembly'),
          eq(t.fundEvent.fundId, seedId('fund', 'onevest-direct-lending-viii')),
        ),
      )
    expect(rows.map((r) => [r.status, Boolean(r.notice), Boolean(r.minutes)]).sort()).toEqual([
      ['announced', true, false],
      ['held', true, true],
    ])
  })
})

describe('the tally', () => {
  it('reads D1’s result once SC votes as D1 draws it', () => {
    const sc = 300_000_000
    const r = (n: 1 | 2 | 3, choice: string, ex: [number, number, number]) =>
      tally(
        EPD8_EXAMPLE_TOTAL,
        { forBp: ex[0], againstBp: ex[1], abstainBp: ex[2] },
        [{ choice, amount: sc }],
        'simple',
      )
    expect(r(1, 'for', [7_815, 930, 210])).toEqual({
      for: 784_000,
      against: 93_000,
      abstain: 21_000,
      novote: 102_000,
      adopted: true,
    })
    expect(r(2, 'against', [4_170, 4_465, 320]).adopted).toBe(false)
    expect(r(3, 'for', [8_575, 150, 230]).for).toBe(860_000)
  })

  it('holds each majority to its bound: more than half, two thirds, all', () => {
    const half = tally(100, { forBp: 5_000, againstBp: 0, abstainBp: 0 }, [], 'simple')
    expect(half.adopted).toBe(false)
    expect(tally(100, { forBp: 5_001, againstBp: 0, abstainBp: 0 }, [], 'simple').adopted).toBe(
      true,
    )
    expect(
      tally(
        3,
        { forBp: 0, againstBp: 0, abstainBp: 0 },
        [{ choice: 'for', amount: 2 }],
        'two_thirds',
      ).adopted,
    ).toBe(true)
    expect(
      tally(
        3,
        { forBp: 0, againstBp: 0, abstainBp: 0 },
        [{ choice: 'for', amount: 1 }],
        'two_thirds',
      ).adopted,
    ).toBe(false)
    expect(
      tally(
        3,
        { forBp: 0, againstBp: 0, abstainBp: 0 },
        [{ choice: 'for', amount: 2 }],
        'unanimity',
      ).adopted,
    ).toBe(false)
    expect(
      tally(
        3,
        { forBp: 0, againstBp: 0, abstainBp: 0 },
        [{ choice: 'for', amount: 3 }],
        'unanimity',
      ).adopted,
    ).toBe(true)
  })
})

describe('INV-29 and INV-28 for Groupe Montclar', () => {
  it('lists the consultation to vote, the assemblies with their papers, and counts one vote', async () => {
    const hugues = await kit.as(HUGUES, 'investor', NOW)
    const list = value(await listAssemblies(kit.db, hugues.rights, NOW))
    expect(list.consultations.map((c) => c.id)).toEqual([CONSULTATION])
    expect(list.consultations[0]?.holders).toEqual([
      { id: SC, name: 'SC Montclar Patrimoine', canVote: true, voted: null },
    ])
    expect(list.consultations[0]?.state).toBe('open')
    // Every entity of the group, to filter by; the one with no commitment yet names its order.
    expect(list.entities.map((e) => [e.name, e.ongoing])).toMatchSnapshot()
    expect(
      list.assemblies.map((a) => [a.status, Boolean(a.convocation), Boolean(a.minutes)]),
    ).toEqual([
      ['announced', true, false],
      ['held', true, true],
    ])
    expect(list.toVote).toBe(1)
    expect(await votesToGive(kit.db, hugues.rights, NOW)).toBe(1)
    const counts = value(await menuCounts(kit.db, hugues.rights, NOW))
    expect(counts.sections.commitments?.kinds['consultation.to_vote']).toBe(1)
  })

  it('shows a reader the vote, never lets her vote, and counts nothing for her', async () => {
    const nadege = await kit.as(NADEGE, 'investor', NOW)
    const detail = value(await getConsultation(kit.db, nadege.rights, CONSULTATION, NOW))
    expect(detail.voters.map((v) => [v.holderId, v.canVote, v.signatory])).toEqual([
      [SC, false, false],
    ])
    // D1 (suite) v57 7 a: who signs for the entity, and who manages the team (7 c).
    expect(detail.voters[0]?.signatories).toEqual([
      { id: HUGUES, name: 'Hugues Montclar', me: false },
    ])
    expect(detail.voters[0]?.teamAdmins.map((a) => a.name)).toEqual(['Hugues Montclar'])
    expect(await votesToGive(kit.db, nadege.rights, NOW)).toBe(0)
    expect(
      refusal(
        await requestVoteCode(
          kit.db,
          nadege,
          CONSULTATION,
          { holderId: SC, choices: D1_CHOICES },
          TEST_SECRET,
        ),
      ),
    ).toMatchObject({ status: 403 })
  })

  it('never shows another group’s entity, nor lets anyone vote for it', async () => {
    const hugues = await kit.as(HUGUES, 'investor', NOW)
    const detail = value(await getConsultation(kit.db, hugues.rights, CONSULTATION, NOW))
    expect(detail.voters.map((v) => v.holderId)).toEqual([SC])
    // Corbélie Participations SAS, committed to none of VDL VIII: it does not vote (D1's banner).
    expect(detail.notConcerned.map((h) => h.name)).toEqual(['Corbélie Participations SAS'])
    expect(
      refusal(
        await requestVoteCode(
          kit.db,
          hugues,
          CONSULTATION,
          { holderId: LP3, choices: D1_CHOICES },
          TEST_SECRET,
        ),
      ),
    ).toMatchObject({ status: 404 })
    const adviser = await kit.as(user('adviser'), 'partner', NOW)
    expect(refusal(await getConsultation(kit.db, adviser.rights, CONSULTATION, NOW))).toMatchObject(
      { status: 403 },
    )
  })

  it('asks an answer to every resolution before a code goes', async () => {
    const hugues = await kit.as(HUGUES, 'investor', NOW)
    expect(
      refusal(
        await requestVoteCode(
          kit.db,
          hugues,
          CONSULTATION,
          { holderId: SC, choices: { [R(1)]: 'for' } },
          TEST_SECRET,
        ),
      ),
    ).toMatchObject({ status: 400 })
    expect(
      refusal(
        await requestVoteCode(
          kit.db,
          hugues,
          CONSULTATION,
          { holderId: SC, choices: { ...D1_CHOICES, [R(2)]: 'maybe' } },
          TEST_SECRET,
        ),
      ),
    ).toMatchObject({ status: 400 })
  })

  it('refuses a choice for a resolution of no consultation', async () => {
    const hugues = await kit.as(HUGUES, 'investor', NOW)
    const stranger = seedId('resolution', 'nowhere:1')
    expect(
      refusal(
        await requestVoteCode(
          kit.db,
          hugues,
          CONSULTATION,
          { holderId: SC, choices: { ...D1_CHOICES, [stranger]: 'for' } },
          TEST_SECRET,
        ),
      ),
    ).toMatchObject({ status: 400 })
  })

  it('sends five codes an hour for an entity’s vote, then 429', async () => {
    // Two days back: the vote is open, and the codes asked then never count in the later hours.
    const back = await kit.as(HUGUES, 'investor', new Date(NOW.getTime() - 2 * 86_400_000))
    for (let n = 0; n < 5; n++) {
      const at = { ...back, now: new Date(back.now.getTime() + n * 1_000) }
      value(
        await requestVoteCode(
          kit.db,
          at,
          CONSULTATION,
          { holderId: SC, choices: D1_CHOICES },
          TEST_SECRET,
        ),
      )
    }
    const sixth = { ...back, now: new Date(back.now.getTime() + 10_000) }
    expect(
      refusal(
        await requestVoteCode(
          kit.db,
          sixth,
          CONSULTATION,
          { holderId: SC, choices: D1_CHOICES },
          TEST_SECRET,
        ),
      ),
    ).toMatchObject({ status: 429 })
  })

  it('takes no code nor vote before the opening day, nor from its close on', async () => {
    const [c] = await kit.db
      .select()
      .from(t.consultation)
      .where(eq(t.consultation.id, CONSULTATION))
    const keep = { opensOn: c?.opensOn ?? null, closesAt: c?.closesAt ?? null }
    const ask = (w: Awaited<ReturnType<typeof kit.as>>) =>
      requestVoteCode(kit.db, w, CONSULTATION, { holderId: SC, choices: D1_CHOICES }, TEST_SECRET)
    try {
      // Upcoming: it opens tomorrow (Paris), not read, no code.
      const tomorrow = new Date(NOW.getTime() + 86_400_000).toLocaleDateString('sv-SE', {
        timeZone: 'Europe/Paris',
      })
      await kit.db
        .update(t.consultation)
        .set({ opensOn: tomorrow })
        .where(eq(t.consultation.id, CONSULTATION))
      const hugues = await kit.as(HUGUES, 'investor', NOW)
      expect(refusal(await ask(hugues))).toMatchObject({ status: 409 })
      expect(
        refusal(await getConsultation(kit.db, hugues.rights, CONSULTATION, NOW)),
      ).toMatchObject({ status: 404 })
      // Closing 30 seconds from now: a code asked before, the vote confirmed after, refused.
      await kit.db
        .update(t.consultation)
        .set({ opensOn: keep.opensOn, closesAt: new Date(NOW.getTime() + 30_000) })
        .where(eq(t.consultation.id, CONSULTATION))
      const sent = value(await ask(hugues))
      const after = { ...hugues, now: new Date(NOW.getTime() + 30_000) }
      expect(refusal(await ask(after))).toMatchObject({ status: 409 })
      expect(
        refusal(
          await castVotes(
            kit.db,
            after,
            CONSULTATION,
            { holderId: SC, choices: D1_CHOICES, code: sent.code },
            TEST_SECRET,
          ),
        ),
      ).toMatchObject({ status: 409 })
    } finally {
      await kit.db.update(t.consultation).set(keep).where(eq(t.consultation.id, CONSULTATION))
    }
  })

  it('refuses a signatory of an entity the consultation did not call, and the keys do too', async () => {
    // Corbélie has no commitment in VDL VIII: a signatory's grant on it votes nothing there.
    const [grant] = await kit.db
      .insert(t.accessGrant)
      // Started a minute ago: the database's now() is finer than the session's clock, and a grant
      // starting within the same millisecond would not be in force yet.
      .values({
        userId: HUGUES,
        scope: 'holder',
        holderId: CORBELIE,
        role: 'signatory',
        startsAt: new Date(Date.now() - 60_000),
      })
      .returning()
    try {
      const hugues = await kit.as(HUGUES, 'investor', NOW)
      expect(
        refusal(
          await requestVoteCode(
            kit.db,
            hugues,
            CONSULTATION,
            { holderId: CORBELIE, choices: D1_CHOICES },
            TEST_SECRET,
          ),
        ),
      ).toMatchObject({ status: 400 })
      // The schema holds it too: no vote of a holder not called.
      await expect(
        kit.db.insert(t.consultationVote).values({
          consultationId: CONSULTATION,
          resolutionId: R(1),
          holderId: CORBELIE,
          choice: 'for',
          votedBy: HUGUES,
          votedAt: NOW,
        }),
      ).rejects.toThrow()
    } finally {
      await kit.db.delete(t.accessGrant).where(eq(t.accessGrant.id, grant?.id ?? ''))
    }
  })

  it('takes a visitor’s vote as that visitor’s: the next visitor of the profile votes again', async () => {
    const [A, B] = [randomUUID(), randomUUID()]
    const as = <T>(visitor: string, fn: () => Promise<T>) =>
      withVisitor({ visitor, run: null, others: false }, fn)
    const delphine = await kit.as(DELPHINE, 'investor', NOW)
    const ask = () =>
      requestVoteCode(
        kit.db,
        delphine,
        CONSULTATION,
        { holderId: LP3, choices: D1_CHOICES },
        TEST_SECRET,
      )
    await as(A, async () => {
      const sent = value(await ask())
      value(
        await castVotes(
          kit.db,
          delphine,
          CONSULTATION,
          { holderId: LP3, choices: D1_CHOICES, code: sent.code },
          TEST_SECRET,
        ),
      )
      expect(refusal(await ask())).toMatchObject({ status: 409 })
      expect(await votesToGive(kit.db, delphine.rights, NOW)).toBe(0)
    })
    // Another visitor, even with the others' files shown, and a request with no visitor: to give.
    expect(await as(B, () => votesToGive(kit.db, delphine.rights, NOW))).toBe(1)
    const shown = await withVisitor({ visitor: B, run: null, others: true }, () =>
      getConsultation(kit.db, delphine.rights, CONSULTATION, NOW),
    )
    expect(value(shown).voters.find((v) => v.holderId === LP3)?.vote).toBeNull()
    expect(await votesToGive(kit.db, delphine.rights, NOW)).toBe(1)
    // A's vote is kept out of the rest of this file's reads: no visitor, no mark seen.
    const [row] = await kit.db
      .select({ visitorId: t.consultationVote.visitorId })
      .from(t.consultationVote)
      .where(eq(t.consultationVote.holderId, LP3))
    expect(row?.visitorId).toBe(A)
  })

  it('casts the vote once, with the code of these choices only, and keeps it', async () => {
    const hugues = await kit.as(HUGUES, 'investor', NOW)
    const sent = value(
      await requestVoteCode(
        kit.db,
        hugues,
        CONSULTATION,
        { holderId: SC, choices: D1_CHOICES },
        TEST_SECRET,
      ),
    )
    expect(sent.to).toMatch(/•••••/)
    // The code of these choices never confirms others.
    const other = { ...D1_CHOICES, [R(2)]: 'for' }
    expect(
      refusal(
        await castVotes(
          kit.db,
          hugues,
          CONSULTATION,
          { holderId: SC, choices: other, code: sent.code },
          TEST_SECRET,
        ),
      ),
    ).toMatchObject({ status: 400 })
    const later = { ...hugues, now: new Date(NOW.getTime() + 1_000) }
    const again = value(
      await requestVoteCode(
        kit.db,
        later,
        CONSULTATION,
        { holderId: SC, choices: D1_CHOICES },
        TEST_SECRET,
      ),
    )
    value(
      await castVotes(
        kit.db,
        later,
        CONSULTATION,
        { holderId: SC, choices: D1_CHOICES, code: again.code },
        TEST_SECRET,
      ),
    )
    const detail = value(await getConsultation(kit.db, later.rights, CONSULTATION, later.now))
    expect(detail.voters[0]?.vote?.by).toEqual({ id: HUGUES, name: 'Hugues Montclar', me: true })
    expect(detail.voters[0]?.canVote).toBe(false)
    expect(detail.resolutions.map((r) => r.choices[SC])).toEqual(['for', 'against', 'for'])
    // No result before it closes.
    expect(detail.resolutions.every((r) => r.result === null)).toBe(true)
    expect(await votesToGive(kit.db, later.rights, later.now)).toBe(0)
    // Once: a second vote is refused, by the read and by the key.
    expect(
      refusal(
        await requestVoteCode(
          kit.db,
          later,
          CONSULTATION,
          { holderId: SC, choices: D1_CHOICES },
          TEST_SECRET,
        ),
      ),
    ).toMatchObject({ status: 409 })
    const timeline = await kit.db
      .select({ action: t.timelineEvent.action, after: t.timelineEvent.after })
      .from(t.timelineEvent)
      .where(
        and(
          eq(t.timelineEvent.subjectType, 'consultation'),
          eq(t.timelineEvent.subjectId, CONSULTATION),
        ),
      )
    expect(timeline.map((r) => r.action)).toContain('consultation.voted')
    // No choice on the timeline: the register's export would serve it before the close.
    expect(JSON.stringify(timeline)).not.toMatch(/"(for|against|abstain)"/)
    // The e-mail says no fund, no entity, no resolution (foundations 12).
    const [mail] = await kit.db
      .select({ params: t.outboxMessage.params })
      .from(t.outboxMessage)
      .where(eq(t.outboxMessage.recipientUserId, HUGUES))
      .orderBy(t.outboxMessage.createdAt)
    expect(Object.keys(mail?.params ?? {}).sort()).toEqual([
      'locale',
      'mode',
      'requestedAt',
      'sealed',
      'validMinutes',
    ])
  })

  it('reads D1’s result once closed', async () => {
    const [c] = await kit.db
      .select()
      .from(t.consultation)
      .where(eq(t.consultation.id, CONSULTATION))
    const after = new Date((c?.closesAt?.getTime() ?? 0) + 60_000)
    const hugues = await kit.as(HUGUES, 'investor', after)
    const detail = value(await getConsultation(kit.db, hugues.rights, CONSULTATION, after))
    expect(detail.state).toBe('closed')
    expect(detail.resolutions.map((r) => [r.result?.for, r.result?.adopted])).toEqual([
      [784_000, true],
      [417_000, false],
      [860_000, true],
    ])
    // Closed: listed as closed with its result in one line (D1 (suite) v57 3 b), no vote to give.
    const list = value(await listAssemblies(kit.db, hugues.rights, after))
    expect(list.consultations.map((c) => [c.state, c.result])).toEqual([
      ['closed', { adopted: 2, of: 3 }],
    ])
    expect(list.toVote).toBe(0)
  })
})

describe('BO-82 « Annuler l’échéance » on the assembly', () => {
  it('cancels its vote with it: no longer listed, read or counted, written on the timeline', async () => {
    // The seed's consultation is written, outside any assembly: held at VDL VIII's coming one.
    const eventId = seedId('fund_event', 'epd8-assembly')
    await kit.db
      .update(t.consultation)
      .set({ fundEventId: eventId })
      .where(eq(t.consultation.id, CONSULTATION))
    value(await cancelEvent(kit.db, await kit.middle(), eventId, 'Assemblée reportée'))
    const [after] = await kit.db
      .select()
      .from(t.consultation)
      .where(eq(t.consultation.id, CONSULTATION))
    expect([after?.status, after?.cancelledAt instanceof Date]).toEqual(['cancelled', true])
    const hugues = await kit.as(HUGUES, 'investor', NOW)
    expect(refusal(await getConsultation(kit.db, hugues.rights, CONSULTATION, NOW))).toMatchObject({
      status: 404,
    })
    const list = value(await listAssemblies(kit.db, hugues.rights, NOW))
    expect(list.consultations.length).toBe(0)
    expect(list.toVote).toBe(0)
    const rows = await kit.db
      .select({ action: t.timelineEvent.action })
      .from(t.timelineEvent)
      .where(
        and(
          eq(t.timelineEvent.subjectId, CONSULTATION),
          eq(t.timelineEvent.action, 'consultation.cancelled'),
        ),
      )
    expect(rows.length).toBe(1)
  })

  it('cancels a draft vote with its assembly too, never opened', async () => {
    const eventId = seedId('fund_event', 'growth4-assembly')
    const [event] = await kit.db.select().from(t.fundEvent).where(eq(t.fundEvent.id, eventId))
    const [draft] = await kit.db
      .insert(t.consultation)
      .values({ fundId: event?.fundId ?? '', fundEventId: eventId })
      .returning()
    value(await cancelEvent(kit.db, await kit.middle(), eventId, 'Assemblée reportée'))
    const [after] = await kit.db
      .select()
      .from(t.consultation)
      .where(eq(t.consultation.id, draft?.id ?? ''))
    expect([after?.status, after?.openedAt, after?.cancelledAt instanceof Date]).toEqual([
      'cancelled',
      null,
      true,
    ])
  })
})
