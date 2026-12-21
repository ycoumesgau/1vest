import { and, eq } from 'drizzle-orm'
import { afterAll, beforeAll, describe, expect, it } from 'vitest'
import { withVisitor } from '../db/context'
import * as t from '../db/schema'
import { parisDay } from '../documents/received'
import { cancelEvent, holdAssembly } from '../events/service'
import { seedId } from '../seed/ids'
import { EPD8_EXAMPLE_TOTAL } from '../seed/votes'
import { type Kit, openKit, PEOPLE, refusal, TEST_SECRET, user, value } from '../test-kit'
import {
  addResolution,
  openVote,
  parisMidnight,
  readVote,
  removeResolution,
  startScheduledVotes,
  updateResolution,
  VOTE_TARGET,
} from './backoffice'
import { castVotes, requestVoteCode } from './consultations'
import { voteResultDocument, voteResultPdf } from './result-pdf'

/**
 * BO-82, an assembly's vote in the back office (D3 v145 `BO-82-resolutions`, `BO-82-resultat`;
 * v228 `BO-82-vote-etats`, #1199): the resolutions of a draft, « Ouvrir le vote » and its
 * refusals, who voted but never a choice before the close, the start on a later opening day, the
 * result once closed, the vote cancelled with its assembly.
 */
let kit: Kit
beforeAll(async () => {
  kit = await openKit()
}, 180_000)
afterAll(async () => kit?.close())

const ASSEMBLY = seedId('fund_event', 'epd8-assembly')
const GROWTH = seedId('fund_event', 'growth4-assembly')
const EPD8 = seedId('fund', 'onevest-direct-lending-viii')
const SC = seedId('holder', 'montclar-sc')
const HUGUES = user('montclar-hugues')
const NOW = new Date()
const DAY = 86_400_000
const dayOf = (at: Date) => parisDay(at)
/** 18:00 in Paris on a day, as an ISO instant. */
const sixPm = (day: string) => {
  const noon = new Date(`${day}T12:00:00Z`)
  const local = new Date(noon.toLocaleString('en-US', { timeZone: 'Europe/Paris' }))
  const utc = new Date(noon.toLocaleString('en-US', { timeZone: 'UTC' }))
  const offset = Math.round((local.getTime() - utc.getTime()) / 60_000)
  return new Date(Date.parse(`${day}T18:00:00Z`) - offset * 60_000).toISOString()
}
const RES = (n: number) => ({
  title: `Résolution ${n}`,
  text: `Le texte soumis au vote, numéro ${n}.`,
  majority: 'simple',
})

async function dueOf(id: string) {
  const [e] = await kit.db
    .select({ due: t.fundEvent.dueDate })
    .from(t.fundEvent)
    .where(eq(t.fundEvent.id, id))
  return e?.due as string
}

async function committed(fundId: string) {
  const rows = await kit.db
    .select({ holderId: t.commitment.holderId })
    .from(t.commitment)
    .where(eq(t.commitment.fundId, fundId))
  return [...new Set(rows.map((r) => r.holderId))].sort()
}

describe('the resolutions of a draft', () => {
  it('writes the vote as a draft from the first resolution, then numbers them in order', async () => {
    const middle = await kit.middle()
    const before = value(await readVote(kit.db, middle.rights, { eventId: ASSEMBLY }, NOW))
    expect(before.consultation).toBeNull()
    expect(before.cannotOpen).toBe('no_resolution')
    // Who would vote, before the opening: the holders committed to the fund now.
    expect(before.voters.map((v) => v.holderId).sort()).toEqual(await committed(EPD8))
    for (const n of [1, 2, 3]) value(await addResolution(kit.db, middle, ASSEMBLY, RES(n)))
    const read = value(await readVote(kit.db, middle.rights, { eventId: ASSEMBLY }, NOW))
    expect(read.consultation?.state).toBe('draft')
    expect(read.resolutions.map((r) => [r.rank, r.title])).toEqual([
      [1, 'Résolution 1'],
      [2, 'Résolution 2'],
      [3, 'Résolution 3'],
    ])
    expect(read.cannotOpen).toBeNull()
    expect(read.voters.every((v) => v.choices === null && v.vote === null)).toBe(true)
  })

  it('refuses a resolution with no title, no text or no majority, each named', async () => {
    const middle = await kit.middle()
    expect(
      refusal(
        await addResolution(kit.db, middle, ASSEMBLY, { title: ' ', text: '', majority: 'most' }),
      ),
    ).toMatchObject({
      status: 400,
      fields: { title: 'required', text: 'required', majority: 'invalid' },
    })
  })

  it('removes one, the next numbers following again, and puts it back at its number', async () => {
    const middle = await kit.middle()
    const read = value(await readVote(kit.db, middle.rights, { eventId: ASSEMBLY }, NOW))
    const second = read.resolutions.find((r) => r.rank === 2)?.id as string
    const removed = value(await removeResolution(kit.db, middle, ASSEMBLY, second))
    expect(removed).toMatchObject({ rank: 2, title: 'Résolution 2' })
    const after = value(await readVote(kit.db, middle.rights, { eventId: ASSEMBLY }, NOW))
    expect(after.resolutions.map((r) => [r.rank, r.title])).toEqual([
      [1, 'Résolution 1'],
      [2, 'Résolution 3'],
    ])
    value(await addResolution(kit.db, middle, ASSEMBLY, { ...removed, rank: removed.rank }))
    const back = value(await readVote(kit.db, middle.rights, { eventId: ASSEMBLY }, NOW))
    expect(back.resolutions.map((r) => [r.rank, r.title])).toEqual([
      [1, 'Résolution 1'],
      [2, 'Résolution 2'],
      [3, 'Résolution 3'],
    ])
  })

  it('changes one, through its own assembly only', async () => {
    const middle = await kit.middle()
    const read = value(await readVote(kit.db, middle.rights, { eventId: ASSEMBLY }, NOW))
    const first = read.resolutions[0]?.id as string
    expect(refusal(await updateResolution(kit.db, middle, GROWTH, first, RES(9)))).toMatchObject({
      status: 404,
    })
    value(
      await updateResolution(kit.db, middle, ASSEMBLY, first, {
        ...RES(1),
        majority: 'two_thirds',
      }),
    )
    const after = value(await readVote(kit.db, middle.rights, { eventId: ASSEMBLY }, NOW))
    expect(after.resolutions[0]?.majority).toBe('two_thirds')
  })

  it('is the middle office’s: an investor finds nothing, a session without the right is refused', async () => {
    const hugues = await kit.as(HUGUES, 'investor', NOW)
    expect(
      refusal(await readVote(kit.db, hugues.rights, { eventId: ASSEMBLY }, NOW)),
    ).toMatchObject({
      status: 404,
    })
    expect(refusal(await addResolution(kit.db, hugues, ASSEMBLY, RES(4)))).toMatchObject({
      status: 404,
    })
    const sales = await kit.as(PEOPLE.sales, 'backoffice', NOW)
    expect(
      refusal(
        await openVote(kit.db, sales, ASSEMBLY, {
          opensOn: dayOf(NOW),
          closesAt: sixPm(dayOf(NOW)),
        }),
      ),
    ).toMatchObject({ status: 404 })
  })
})

describe('« Ouvrir le vote »', () => {
  it('refuses the fields as D3 draws them, each under its field', async () => {
    const middle = await kit.middle()
    const due = await dueOf(ASSEMBLY)
    const yesterday = dayOf(new Date(NOW.getTime() - DAY))
    const later = dayOf(new Date(Date.parse(`${due}T12:00:00Z`) + DAY))
    expect(
      refusal(
        await openVote(kit.db, middle, ASSEMBLY, { opensOn: yesterday, closesAt: sixPm(later) }),
      ),
    ).toMatchObject({ status: 400, fields: { opensOn: 'past', closesAt: 'after_assembly' } })
    const in3 = dayOf(new Date(NOW.getTime() + 3 * DAY))
    const in2 = dayOf(new Date(NOW.getTime() + 2 * DAY))
    expect(
      refusal(await openVote(kit.db, middle, ASSEMBLY, { opensOn: in3, closesAt: sixPm(in2) })),
    ).toMatchObject({ status: 400, fields: { closesAt: 'before_opening' } })
    expect(
      refusal(await openVote(kit.db, middle, ASSEMBLY, { opensOn: '2026-13-01', closesAt: 'x' })),
    ).toMatchObject({ status: 400, fields: { opensOn: 'invalid', closesAt: 'invalid' } })
  })

  it('refuses an assembly with no resolution, and a fund with no committed holder', async () => {
    const middle = await kit.middle()
    const due = await dueOf(GROWTH)
    // Scale-up IV's assembly has no resolution yet.
    expect(
      refusal(
        await openVote(kit.db, middle, GROWTH, { opensOn: dayOf(NOW), closesAt: sixPm(due) }),
      ),
    ).toMatchObject({ status: 400, fields: { vote: 'no_resolution' } })
    value(await addResolution(kit.db, middle, GROWTH, RES(1)))
    const keep = await kit.db
      .select()
      .from(t.commitment)
      .where(eq(t.commitment.fundId, seedId('fund', 'onevest-scale-up-fund-iv')))
    try {
      await kit.db
        .update(t.commitment)
        .set({ fundId: EPD8 })
        .where(eq(t.commitment.fundId, seedId('fund', 'onevest-scale-up-fund-iv')))
      const read = value(await readVote(kit.db, middle.rights, { eventId: GROWTH }, NOW))
      expect(read.cannotOpen).toBe('no_holder')
      expect(
        refusal(
          await openVote(kit.db, middle, GROWTH, { opensOn: dayOf(NOW), closesAt: sixPm(due) }),
        ),
      ).toMatchObject({ status: 400, fields: { vote: 'no_holder' } })
    } finally {
      for (const c of keep)
        await kit.db.update(t.commitment).set({ fundId: c.fundId }).where(eq(t.commitment.id, c.id))
    }
  })

  it('opens today: voters read, told with no detail, the resolutions frozen', async () => {
    const middle = await kit.middle()
    const due = await dueOf(ASSEMBLY)
    // The draft already weighs as the opened vote will: the example total, the others' line.
    const draft = value(await readVote(kit.db, middle.rights, { eventId: ASSEMBLY }, NOW))
    expect(draft.consultation?.state).toBe('draft')
    expect(draft.others).not.toBeNull()
    expect(draft.voters.find((v) => v.holderId === SC)?.weightPpm ?? 1_000_000).toBeLessThan(10_000)
    const opened = value(
      await openVote(kit.db, middle, ASSEMBLY, { opensOn: dayOf(NOW), closesAt: sixPm(due) }),
    )
    expect(opened.status).toBe('open')
    const voters = await kit.db
      .select()
      .from(t.consultationVoter)
      .where(eq(t.consultationVoter.consultationId, opened.id))
    expect(voters.map((v) => v.holderId).sort()).toEqual(await committed(EPD8))
    // VDL VIII's commitments are D1's example total (its consultation's): the vote carries it, the
    // other holders as one marked line, their example votes stored with each resolution.
    expect(opened.commitmentsTotal).toBe(EPD8_EXAMPLE_TOTAL)
    expect(opened.commitmentsTotal).toBeGreaterThan(
      voters.reduce((n, v) => n + v.commitmentAmount, 0),
    )
    expect(opened.example).toBe(true)
    const shares = await kit.db
      .select()
      .from(t.resolution)
      .where(eq(t.resolution.consultationId, opened.id))
    expect(shares.every((r) => (r.exampleForBp ?? 0) > 0)).toBe(true)
    const told = await kit.db
      .select()
      .from(t.notification)
      .where(
        and(
          eq(t.notification.subjectType, 'consultation'),
          eq(t.notification.subjectId, opened.id),
        ),
      )
    expect(told.length).toBeGreaterThan(0)
    expect(told.every((n) => n.code === 'N17' && n.target === VOTE_TARGET)).toBe(true)
    const hugues = told.some((n) => n.recipientUserId === HUGUES)
    expect(hugues).toBe(true)
    const read = value(await readVote(kit.db, middle.rights, { eventId: ASSEMBLY }, NOW))
    expect(read.consultation?.state).toBe('open')
    expect(read.consultation?.started).toBe(true)
    const first = read.resolutions[0]?.id as string
    expect(refusal(await updateResolution(kit.db, middle, ASSEMBLY, first, RES(1)))).toMatchObject({
      status: 409,
    })
    expect(refusal(await removeResolution(kit.db, middle, ASSEMBLY, first))).toMatchObject({
      status: 409,
    })
    expect(refusal(await addResolution(kit.db, middle, ASSEMBLY, RES(4)))).toMatchObject({
      status: 409,
    })
    // Opened once: a second opening is refused.
    expect(
      refusal(
        await openVote(kit.db, middle, ASSEMBLY, { opensOn: dayOf(NOW), closesAt: sixPm(due) }),
      ),
    ).toMatchObject({ status: 409 })
  })

  it('serves who voted, when and by whom, never a choice before the close; the result after', async () => {
    const middle = await kit.middle()
    const read = value(await readVote(kit.db, middle.rights, { eventId: ASSEMBLY }, NOW))
    const id = read.consultation?.id as string
    const choices = Object.fromEntries(read.resolutions.map((r) => [r.id, 'for']))
    const hugues = await kit.as(HUGUES, 'investor', NOW)
    const sent = value(
      await requestVoteCode(kit.db, hugues, id, { holderId: SC, choices }, TEST_SECRET),
    )
    value(
      await castVotes(kit.db, hugues, id, { holderId: SC, choices, code: sent.code }, TEST_SECRET),
    )
    const during = value(await readVote(kit.db, middle.rights, { eventId: ASSEMBLY }, NOW))
    const sc = during.voters.find((v) => v.holderId === SC)
    expect(sc?.vote?.by.id).toBe(HUGUES)
    expect(sc?.choices).toBeNull()
    expect(during.resolutions.every((r) => r.result === null)).toBe(true)
    expect(JSON.stringify(during)).not.toContain('"for"')
    // Closed (after its closing time): the choices and the weighted result.
    const closesAt = new Date(during.consultation?.closesAt as string)
    const after = new Date(closesAt.getTime() + 60_000)
    const closed = value(await readVote(kit.db, middle.rights, { eventId: ASSEMBLY }, after))
    expect(closed.consultation?.state).toBe('closed')
    expect(closed.voters.find((v) => v.holderId === SC)?.choices).toEqual(choices)
    const share = closed.voters.find((v) => v.holderId === SC)?.weightPpm as number
    // The others' example votes count in the result, read only once closed.
    expect(during.others?.weightPpm).toBeGreaterThan(0)
    expect(during.others?.shares).toBeNull()
    const first = closed.resolutions[0]?.id as string
    expect(closed.others?.shares?.[first]?.forBp).toBe(6_300)
    expect(closed.resolutions[0]?.result?.for).toBeGreaterThan(share)
    // « Résultat en PDF »: refused before the close, the recorded votes after, with no AI.
    expect(
      refusal(await voteResultPdf(kit.db, middle.rights, { eventId: ASSEMBLY }, 'fr', NOW)),
    ).toMatchObject({ status: 409 })
    const pdf = value(
      await voteResultPdf(kit.db, middle.rights, { eventId: ASSEMBLY }, 'fr', after),
    )
    expect(Buffer.from(pdf.bytes.slice(0, 5)).toString()).toBe('%PDF-')
    expect(pdf.fileName).toMatch(/^onevest-resultat-vote-[a-z0-9-]+-\d{4}-\d{2}-\d{2}\.pdf$/)
    expect(pdf.fileName.endsWith(`${closed.assembly?.date}.pdf`)).toBe(true)
    const doc = JSON.stringify(
      voteResultDocument({ vote: closed, locale: 'fr', person: 'Sarah Benali', at: after }),
    )
    expect(doc).toContain('Usage interne')
    // D3 v228 7: a column per resolution, the share class and the participation on top.
    expect(doc).toContain('"label":"Résolution 1"')
    expect(doc).toContain('{"text":"Pour"}')
    expect(doc).toContain('Toutes les parts. Participation : 1 entité sur')
    expect(doc).toContain('Texte des résolutions : page 2.')
    // The outcome in plain text, as D3 v228 7 draws it, never a coloured pill.
    expect(doc).toMatch(/\{"text":"(Adoptée|Rejetée)"\}/)
    expect(doc).not.toContain('"badge"')
    expect(doc).not.toMatch(/assistante|intelligence artificielle|\bIA\b/i)
  })

  it('holds the assembly only once its vote is closed', async () => {
    const due = await dueOf(ASSEMBLY)
    const read = value(
      await readVote(kit.db, (await kit.middle()).rights, { eventId: ASSEMBLY }, NOW),
    )
    const closesAt = new Date(read.consultation?.closesAt as string)
    const morning = new Date(closesAt.getTime() - 6 * 3_600_000)
    expect(dayOf(morning)).toBe(due)
    const early = await kit.as(PEOPLE.middle, 'backoffice', morning)
    expect(refusal(await holdAssembly(kit.db, early, ASSEMBLY))).toMatchObject({
      status: 400,
      fields: { vote: 'not_closed' },
    })
  })
})

describe('a vote opened for a later day', () => {
  it('tells no one until its day, then the scheduler reads the weights again and tells them', async () => {
    const middle = await kit.middle()
    const due = await dueOf(GROWTH)
    const tomorrow = dayOf(new Date(NOW.getTime() + DAY))
    // Scale-up IV's assembly is past: its vote is moved two days on, for the test.
    await kit.db
      .update(t.fundEvent)
      .set({ dueDate: dayOf(new Date(NOW.getTime() + 2 * DAY)) })
      .where(eq(t.fundEvent.id, GROWTH))
    try {
      const target = dayOf(new Date(NOW.getTime() + 2 * DAY))
      const opened = value(
        await openVote(kit.db, middle, GROWTH, { opensOn: tomorrow, closesAt: sixPm(target) }),
      )
      const notices = () =>
        kit.db
          .select()
          .from(t.notification)
          .where(
            and(
              eq(t.notification.subjectType, 'consultation'),
              eq(t.notification.subjectId, opened.id),
            ),
          )
      expect(await notices()).toEqual([])
      const read = value(await readVote(kit.db, middle.rights, { eventId: GROWTH }, NOW))
      expect(read.consultation?.state).toBe('upcoming')
      expect(read.consultation?.started).toBe(false)
      // The scheduler's step: its administrator's right, not the middle office's.
      expect(refusal(await startScheduledVotes(kit.db, middle))).toMatchObject({ status: 404 })
      const admin = await kit.as(PEOPLE.admin, 'backoffice', NOW)
      expect(value(await startScheduledVotes(kit.db, admin))).toEqual({ started: 0 })
      // Its day: a commitment changed since the opening is read again.
      const [c] = await kit.db
        .select()
        .from(t.commitment)
        .where(eq(t.commitment.fundId, seedId('fund', 'onevest-scale-up-fund-iv')))
      await kit.db
        .update(t.commitment)
        .set({ committedAmount: (c?.committedAmount ?? 0) + 100_000_000 })
        .where(eq(t.commitment.id, c?.id as string))
      const day = await kit.as(PEOPLE.admin, 'backoffice', new Date(NOW.getTime() + DAY))
      expect(value(await startScheduledVotes(kit.db, day))).toEqual({ started: 1 })
      expect((await notices()).length).toBeGreaterThan(0)
      const [after] = await kit.db
        .select()
        .from(t.consultation)
        .where(eq(t.consultation.id, opened.id))
      expect(after?.commitmentsTotal).toBe((opened.commitmentsTotal ?? 0) + 100_000_000)
      // « Poids lus le … »: the day they were read again, not the opening's.
      const reread = value(
        await readVote(kit.db, middle.rights, { eventId: GROWTH }, new Date(NOW.getTime() + DAY)),
      )
      expect(reread.consultation?.weighedAt).toBe(new Date(NOW.getTime() + DAY).toISOString())
      // Once only.
      expect(value(await startScheduledVotes(kit.db, day))).toEqual({ started: 0 })
    } finally {
      await kit.db.update(t.fundEvent).set({ dueDate: due }).where(eq(t.fundEvent.id, GROWTH))
    }
  })
})

describe('a vote opened for a later day, cast before the scheduler’s run', () => {
  it('keeps the weights it was cast with', async () => {
    const middle = await kit.middle()
    const [growth] = await kit.db.select().from(t.fundEvent).where(eq(t.fundEvent.id, GROWTH))
    const id = crypto.randomUUID()
    const tomorrow = dayOf(new Date(NOW.getTime() + DAY))
    await kit.db.insert(t.fundEvent).values({
      ...(growth as typeof t.fundEvent.$inferInsert),
      id,
      status: 'announced',
      dueDate: dayOf(new Date(NOW.getTime() + 3 * DAY)),
    })
    value(await addResolution(kit.db, middle, id, RES(1)))
    const opened = value(
      await openVote(kit.db, middle, id, {
        opensOn: tomorrow,
        closesAt: sixPm(dayOf(new Date(NOW.getTime() + 3 * DAY))),
      }),
    )
    const [voter] = await kit.db
      .select()
      .from(t.consultationVoter)
      .where(eq(t.consultationVoter.consultationId, opened.id))
    const [resolution] = await kit.db
      .select()
      .from(t.resolution)
      .where(eq(t.resolution.consultationId, opened.id))
    // A vote cast at midnight, before the run at :01.
    await kit.db.insert(t.consultationVote).values({
      consultationId: opened.id,
      resolutionId: resolution?.id as string,
      holderId: voter?.holderId as string,
      choice: 'for',
      votedBy: HUGUES,
      votedAt: new Date(NOW.getTime() + DAY),
    })
    const [c] = await kit.db
      .select()
      .from(t.commitment)
      .where(eq(t.commitment.fundId, seedId('fund', 'onevest-scale-up-fund-iv')))
    await kit.db
      .update(t.commitment)
      .set({ committedAmount: (c?.committedAmount ?? 0) + 50_000_000 })
      .where(eq(t.commitment.id, c?.id as string))
    const day = await kit.as(PEOPLE.admin, 'backoffice', new Date(NOW.getTime() + DAY))
    expect(value(await startScheduledVotes(kit.db, day))).toEqual({ started: 1 })
    const [after] = await kit.db
      .select()
      .from(t.consultation)
      .where(eq(t.consultation.id, opened.id))
    expect(after?.commitmentsTotal).toBe(opened.commitmentsTotal)
  })
})

describe('a vote opened for a later day on a fund with an example total', () => {
  it('keeps the example total and its marked line when the scheduler starts it', async () => {
    const middle = await kit.middle()
    const [epd8] = await kit.db.select().from(t.fundEvent).where(eq(t.fundEvent.id, ASSEMBLY))
    const id = crypto.randomUUID()
    const tomorrow = dayOf(new Date(NOW.getTime() + DAY))
    const due = dayOf(new Date(NOW.getTime() + 3 * DAY))
    await kit.db.insert(t.fundEvent).values({
      ...(epd8 as typeof t.fundEvent.$inferInsert),
      id,
      status: 'announced',
      dueDate: due,
    })
    value(await addResolution(kit.db, middle, id, RES(1)))
    const opened = value(
      await openVote(kit.db, middle, id, { opensOn: tomorrow, closesAt: sixPm(due) }),
    )
    expect(opened.commitmentsTotal).toBe(EPD8_EXAMPLE_TOTAL)
    const day = await kit.as(PEOPLE.admin, 'backoffice', new Date(NOW.getTime() + DAY))
    expect(value(await startScheduledVotes(kit.db, day))).toMatchObject({ started: 1 })
    const [after] = await kit.db
      .select()
      .from(t.consultation)
      .where(eq(t.consultation.id, opened.id))
    // Its day reads the real commitments again, never in place of the example's total.
    expect(after?.commitmentsTotal).toBe(EPD8_EXAMPLE_TOTAL)
    const read = value(
      await readVote(kit.db, middle.rights, { eventId: id }, new Date(NOW.getTime() + DAY)),
    )
    expect(read.others).not.toBeNull()
  })
})

describe('the closing time of a vote opened today', () => {
  it('refuses one already past, under its field', async () => {
    const middle = await kit.middle()
    const [growth] = await kit.db.select().from(t.fundEvent).where(eq(t.fundEvent.id, GROWTH))
    const id = crypto.randomUUID()
    await kit.db.insert(t.fundEvent).values({
      ...(growth as typeof t.fundEvent.$inferInsert),
      id,
      status: 'announced',
      dueDate: dayOf(new Date(NOW.getTime() + 3 * DAY)),
    })
    value(await addResolution(kit.db, middle, id, RES(1)))
    // Midnight is past, the minute before now too: the vote would be closed as it opens.
    const past = new Date(Date.now() - 60_000).toISOString()
    expect(
      refusal(
        await openVote(kit.db, middle, id, { opensOn: parisDay(new Date()), closesAt: past }),
      ),
    ).toMatchObject({ status: 400, fields: { closesAt: 'before_opening' } })
  })
})

describe('the example consultation of the seed (VDL VIII)', () => {
  it('prints its other holders as one line, marked as an example', async () => {
    const middle = await kit.middle()
    const key = { consultationId: seedId('consultation', 'epd8-consultation') }
    const far = new Date(NOW.getTime() + 400 * DAY)
    const read = value(await readVote(kit.db, middle.rights, key, far))
    expect(read.consultation?.state).toBe('closed')
    expect(read.others?.weightPpm).toBeGreaterThan(0)
    const doc = JSON.stringify(
      voteResultDocument({ vote: read, locale: 'fr', person: 'Sarah Benali', at: far }),
    )
    expect(doc).toMatch(/"text":"Autres porteurs","tag":"Exemple de démonstration"/)
    expect(doc).toContain('{"kind":"tag","text":"Exemple de démonstration"')
    expect(doc).toContain('Consultation écrite')
  })
})

describe('the assembly cancelled with its vote', () => {
  it('closes the vote, keeps who voted without a choice, computes no result', async () => {
    const middle = await kit.middle()
    value(await cancelEvent(kit.db, middle, ASSEMBLY, 'Reportée au trimestre suivant.'))
    const later = new Date(NOW.getTime() + 60 * DAY)
    const read = value(await readVote(kit.db, middle.rights, { eventId: ASSEMBLY }, later))
    expect(read.consultation?.state).toBe('cancelled')
    expect(read.voters.find((v) => v.holderId === SC)?.vote?.by.id).toBe(HUGUES)
    expect(read.voters.every((v) => v.choices === null)).toBe(true)
    expect(read.resolutions.every((r) => r.result === null)).toBe(true)
    expect(read.cannotOpen).toBeNull()
  })
})

describe('an assembly cancelled once its vote had closed (D3 v229 5)', () => {
  it('keeps the result and the votes for the back office, with no PDF', async () => {
    const middle = await kit.middle()
    const [growth] = await kit.db.select().from(t.fundEvent).where(eq(t.fundEvent.id, GROWTH))
    const id = crypto.randomUUID()
    const due = dayOf(new Date(NOW.getTime() + 3 * DAY))
    await kit.db.insert(t.fundEvent).values({
      ...(growth as typeof t.fundEvent.$inferInsert),
      id,
      status: 'announced',
      dueDate: due,
    })
    value(await addResolution(kit.db, middle, id, RES(1)))
    const opened = value(
      await openVote(kit.db, middle, id, { opensOn: dayOf(NOW), closesAt: sixPm(due) }),
    )
    const [voter] = await kit.db
      .select()
      .from(t.consultationVoter)
      .where(eq(t.consultationVoter.consultationId, opened.id))
    const [resolution] = await kit.db
      .select()
      .from(t.resolution)
      .where(eq(t.resolution.consultationId, opened.id))
    await kit.db.insert(t.consultationVote).values({
      consultationId: opened.id,
      resolutionId: resolution?.id as string,
      holderId: voter?.holderId as string,
      choice: 'for',
      votedBy: HUGUES,
      votedAt: new Date(NOW.getTime() - 120_000),
    })
    // Its close has passed (moved for the test), then the assembly is cancelled.
    await kit.db
      .update(t.consultation)
      .set({ closesAt: new Date(Date.now() - 60_000) })
      .where(eq(t.consultation.id, opened.id))
    value(await cancelEvent(kit.db, middle, id, 'Reconvoquée hors délai.'))
    const read = value(await readVote(kit.db, middle.rights, { eventId: id }, new Date()))
    expect(read.consultation?.state).toBe('cancelled')
    expect(read.resolutions.every((r) => r.result !== null)).toBe(true)
    expect(read.voters.find((v) => v.holderId === voter?.holderId)?.choices).toEqual({
      [resolution?.id as string]: 'for',
    })
    expect(
      refusal(await voteResultPdf(kit.db, middle.rights, { eventId: id }, 'fr', new Date())),
    ).toMatchObject({ status: 409 })
  })
})

describe('what the middle office reads of other visits', () => {
  it('names no holder a visit created: hidden, with its signatories', async () => {
    const middle = await kit.middle()
    const other = (await committed(EPD8)).find((id) => id !== SC) as string
    const A = crypto.randomUUID()
    await kit.db.update(t.holder).set({ visitorId: A }).where(eq(t.holder.id, other))
    try {
      const as = <T>(visitor: string, fn: () => Promise<T>) =>
        withVisitor({ visitor, run: null, others: false }, fn)
      const read = () => readVote(kit.db, middle.rights, { eventId: ASSEMBLY }, NOW)
      const elsewhere = value(await as(crypto.randomUUID(), read))
      expect(elsewhere.voters.some((v) => v.holderId === other)).toBe(false)
      expect(elsewhere.hiddenVoters).toBeGreaterThan(0)
      const own = value(await as(A, read))
      expect(own.voters.some((v) => v.holderId === other)).toBe(true)
    } finally {
      await kit.db.update(t.holder).set({ visitorId: null }).where(eq(t.holder.id, other))
    }
  })
})

describe('the clock of a vote', () => {
  it('reads a Paris midnight at the instant, the days the clocks change too', () => {
    expect(parisMidnight('2027-01-20').toISOString()).toBe('2027-01-19T23:00:00.000Z')
    expect(parisMidnight('2027-06-18').toISOString()).toBe('2027-06-17T22:00:00.000Z')
    expect(parisMidnight('2027-03-28').toISOString()).toBe('2027-03-27T23:00:00.000Z')
    expect(parisMidnight('2027-10-31').toISOString()).toBe('2027-10-30T22:00:00.000Z')
  })

  it('refuses a closing time without its offset', async () => {
    const middle = await kit.middle()
    expect(
      refusal(
        await openVote(kit.db, middle, GROWTH, { opensOn: dayOf(NOW), closesAt: '2027-01-20' }),
      ),
    ).toMatchObject({ status: 400, fields: { closesAt: 'invalid' } })
  })

  it('never starts late a programmed vote whose close passed before any run', async () => {
    const middle = await kit.middle()
    const [growth] = await kit.db.select().from(t.fundEvent).where(eq(t.fundEvent.id, GROWTH))
    const id = crypto.randomUUID()
    const tomorrow = dayOf(new Date(NOW.getTime() + DAY))
    await kit.db.insert(t.fundEvent).values({
      ...(growth as typeof t.fundEvent.$inferInsert),
      id,
      status: 'announced',
      dueDate: dayOf(new Date(NOW.getTime() + 3 * DAY)),
    })
    value(await addResolution(kit.db, middle, id, RES(1)))
    const opened = value(
      await openVote(kit.db, middle, id, { opensOn: tomorrow, closesAt: sixPm(tomorrow) }),
    )
    // Two days on: its day came and went with no run.
    const later = await kit.as(PEOPLE.admin, 'backoffice', new Date(NOW.getTime() + 2 * DAY))
    expect(value(await startScheduledVotes(kit.db, later))).toEqual({ started: 0 })
    const told = await kit.db
      .select()
      .from(t.notification)
      .where(
        and(
          eq(t.notification.subjectType, 'consultation'),
          eq(t.notification.subjectId, opened.id),
        ),
      )
    expect(told).toEqual([])
  })
})
