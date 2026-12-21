import { and, eq, sql } from 'drizzle-orm'
import { afterAll, beforeAll, describe, expect, it } from 'vitest'
import * as t from '../db/schema'
import { assignReferents } from '../firm/service'
import { prepareFirmUpload, requestFirmCode } from '../remuneration/billing'
import { insertLaunchedQuarter } from '../seed'
import { seedId } from '../seed/ids'
import { type Kit, openKit, PEOPLE, refusal, TEST_SECRET, value } from '../test-kit'
import {
  abandonCorrection,
  attestationPdf,
  correctAttestation,
  getAttestation,
  listAttestations,
  recordReviews,
  saveAttestation,
  signAttestation,
} from './attestation'

/**
 * PAR-62 « Attestation annuelle » (D2 v147, v148): Hélianthe's 12 households and their reviews,
 * the step gate, the signature by a code that lifts the year's hold, the version kept as signed,
 * and a correction in a new version. The firm head's only.
 */
let kit: Kit
const FIRM = seedId('organisation', 'firm-helianthe')
const ADMIN = seedId('user', 'adviser-admin')
const LORMEL = seedId('user', 'other-adviser')
const ABADIE = seedId('user', 'adviser')
const Q3 = seedId('retro_statement', 'firm-helianthe:2026-T3')
const NOW = new Date('2026-12-01T08:12:00.000Z')
const person = (key: string) => seedId('person', key)

const nadia = () => kit.as(ADMIN, 'partner', NOW)

/** A code asked later than the ones before: the latest code is the one checked. */
async function sign(year = 2026, after = 60_000) {
  const w = await kit.as(ADMIN, 'partner', new Date(NOW.getTime() + after))
  const sent = value(await requestFirmCode(kit.db, w, TEST_SECRET, 'attestation'))
  return signAttestation(kit.db, w, year, sent.code, TEST_SECRET)
}

/**
 * The head of another firm: Lormel, an adviser of his own firm in the seed, made its head for the
 * call, then an adviser again.
 */
async function asOtherHead(run: (w: Awaited<ReturnType<Kit['as']>>) => Promise<void>) {
  const where = eq(t.firmMembership.userId, LORMEL)
  await kit.db.update(t.firmMembership).set({ role: 'firm_admin' }).where(where)
  try {
    await run(await kit.as(LORMEL, 'partner', NOW))
  } finally {
    await kit.db.update(t.firmMembership).set({ role: 'adviser' }).where(where)
  }
}

/** Why the database refused a statement: drizzle's message, then the driver's and its constraint. */
async function refusedBy(query: ReturnType<typeof sql>) {
  const error = await kit.db.execute(query).then(
    () => null,
    (e: Error & { cause?: { message?: string; constraint?: string } }) => e,
  )
  return error
    ? `${error.cause?.constraint ?? ''} ${error.cause?.message ?? error.message}`
    : 'accepted'
}

beforeAll(async () => {
  kit = await openKit()
  // 2026 Q3 as BO-84 launches it: the seed leaves it to the demo (#438).
  await insertLaunchedQuarter(kit.db)
}, 180_000)
afterAll(async () => kit?.close())

describe('PAR-62, step 1: the households and their reviews', () => {
  it('lists the 12 households D2 draws, counted from the reviews', async () => {
    const v = value(await getAttestation(kit.db, await nadia(), 2026))
    expect(v.counts).toEqual({
      households: 12,
      clients: 14,
      subscribers: 15,
      done: 8,
      declined: 1,
      noAnswer: 1,
      none: 2,
      left: 0,
    })
    const santerre = v.households.find((h) => h.name === 'Foyer Santerre')
    expect(santerre?.holders.map((h) => [h.name, h.company])).toEqual([
      ['Olivier Santerre', false],
      ['Santerre Participations SAS', true],
      ['Alcyon Invest SAS', true],
    ])
    // Anne is a client of the household, not a subscriber.
    expect(santerre?.clients.map((c) => c.firstNames).includes('Anne')).toBe(true)
    expect(v.households.slice(0, 2).map((h) => h.review)).toEqual([null, null])
    expect(v.draft).toMatchObject({ step: 1, version: 1, correctionReason: null, replaces: null })
  })

  it('is the firm head’s: an adviser 403, another firm’s head sees none of it', async () => {
    const julien = await kit.as(PEOPLE.adviser, 'partner', NOW)
    expect(refusal(await getAttestation(kit.db, julien, 2026))).toMatchObject({ status: 403 })
    expect(refusal(await listAttestations(kit.db, julien))).toMatchObject({ status: 403 })
    const mine = value(await getAttestation(kit.db, await nadia(), 2026))
    await asOtherHead(async (other) => {
      // Their own firm's year: none of Hélianthe's households, nor its draft.
      const theirs = value(await getAttestation(kit.db, other, 2026))
      const ids = new Set(mine.households.map((h) => h.id))
      expect(theirs.households.some((h) => ids.has(h.id))).toBe(false)
      expect(theirs.draft).toBe(null)
      // A household of Hélianthe, or one of its subscribers, is not theirs to review: 404.
      const castagnet = mine.households.find((h) => h.name === 'Rémi Castagnet')
      for (const id of [mine.households[0]?.id ?? '', `holder:${castagnet?.holderId}`]) {
        const answer = await recordReviews(kit.db, other, kit.storage, {
          year: 2026,
          households: [{ id }],
          reviewedOn: '2026-11-26',
          outcome: 'done',
          channel: 'video',
        })
        expect(refusal(answer)).toMatchObject({ status: 404 })
      }
    })
  })

  it('files no report for a review it refuses', async () => {
    const w = await nadia()
    const PDF = Buffer.from('%PDF-1.7\n%demo\n')
    const { key } = value(
      await prepareFirmUpload(kit.db, w, kit.storage, {
        mimeType: 'application/pdf',
        sizeBytes: PDF.length,
      }),
    )
    kit.storage.objects.set(key, PDF)
    const answer = await recordReviews(kit.db, w, kit.storage, {
      year: 2026,
      households: [{ id: '00000000-0000-4000-8000-00000000dead' }],
      reviewedOn: '2026-11-26',
      outcome: 'done',
      channel: 'video',
      report: { key, mimeType: 'application/pdf', title: 'compte-rendu.pdf' },
    })
    expect(refusal(answer)).toMatchObject({ status: 404 })
    const filed = await kit.db
      .select({ id: t.document.id })
      .from(t.document)
      .where(eq(t.document.storageKey, key))
    expect(filed).toEqual([])
  })

  it('begins no year to come: it could never be reviewed nor signed', async () => {
    for (const year of [2027, 2099]) {
      expect(
        refusal(await saveAttestation(kit.db, await nadia(), year, { step: 1 })),
      ).toMatchObject({ status: 409, error: 'wrong_status' })
    }
    expect(value(await listAttestations(kit.db, await nadia())).toSend).toBe(2026)
  })

  it('writes each save on the timeline, the reason’s change with what it was', async () => {
    const before = await kit.db
      .select({ id: t.timelineEvent.id })
      .from(t.timelineEvent)
      .where(eq(t.timelineEvent.action, 'quality_attestation.saved'))
    value(
      await saveAttestation(kit.db, await nadia(), 2026, {
        services: { statement: false, range: false, other: null },
      }),
    )
    const after = await kit.db
      .select({ id: t.timelineEvent.id })
      .from(t.timelineEvent)
      .where(eq(t.timelineEvent.action, 'quality_attestation.saved'))
    expect(after.length).toBe(before.length + 1)
  })

  it('reviews client by client: a subscriber with no review leaves his household without', async () => {
    const v = value(await getAttestation(kit.db, await nadia(), 2026))
    const mercadier = v.households.find((h) => h.name === 'Foyer Mercadier')
    expect(mercadier?.review?.outcome).toBe('done')
    const corentin = mercadier?.clients.find((c) => c.firstNames === 'Corentin')
    const [review] = await kit.db
      .select()
      .from(t.clientReview)
      .where(
        and(
          eq(t.clientReview.personId, corentin?.personId ?? ''),
          eq(t.clientReview.adviserFirmId, FIRM),
          eq(t.clientReview.year, 2026),
        ),
      )
    await kit.db.delete(t.clientReview).where(eq(t.clientReview.id, review?.id ?? ''))
    try {
      const without = value(await getAttestation(kit.db, await nadia(), 2026))
      expect(without.households.find((h) => h.name === 'Foyer Mercadier')?.review).toBe(null)
      expect(without.counts.none).toBe(v.counts.none + 1)
    } finally {
      if (review) await kit.db.insert(t.clientReview).values(review)
    }
  })

  it('keeps « Continuer » closed while a household has no review', async () => {
    expect(refusal(await saveAttestation(kit.db, await nadia(), 2026, { step: 2 }))).toMatchObject({
      status: 400,
      fields: { households: 'without_review' },
    })
  })

  it('signs nothing while a household has no review, and is the head’s on every route', async () => {
    expect(refusal(await sign(2026, -60_000))).toMatchObject({
      status: 400,
      fields: { households: 'without_review' },
    })
    // « Abandonner » is a correction's: version 1's draft is never deleted.
    expect(refusal(await abandonCorrection(kit.db, await nadia(), 2026))).toMatchObject({
      status: 409,
    })
    // « Modifier la raison » is a correction's: version 1 has none.
    expect(
      refusal(await saveAttestation(kit.db, await nadia(), 2026, { reason: 'Une raison' })),
    ).toMatchObject({ status: 409 })
    const julien = await kit.as(PEOPLE.adviser, 'partner', NOW)
    for (const answer of [
      (await saveAttestation(kit.db, julien, 2026, { step: 1 })) as { ok: boolean },
      await signAttestation(kit.db, julien, 2026, '000000', TEST_SECRET),
      await abandonCorrection(kit.db, julien, 2026),
      await attestationPdf(kit.db, julien, 2026, 'all', 'fr'),
      await requestFirmCode(kit.db, julien, TEST_SECRET, 'attestation'),
    ]) {
      expect(answer).toMatchObject({ ok: false, status: 403 })
    }
  })

  it('files no report for a client the household does not have', async () => {
    const w = await nadia()
    const v = value(await getAttestation(kit.db, w, 2026))
    const PDF = Buffer.from('%PDF-1.7\n%demo\n')
    const { key } = value(
      await prepareFirmUpload(kit.db, w, kit.storage, {
        mimeType: 'application/pdf',
        sizeBytes: PDF.length,
      }),
    )
    kit.storage.objects.set(key, PDF)
    const answer = await recordReviews(kit.db, w, kit.storage, {
      year: 2026,
      households: [{ id: v.households[0]?.id, personIds: [person('nadia')] }],
      reviewedOn: '2026-11-26',
      outcome: 'done',
      channel: 'video',
      report: { key, mimeType: 'application/pdf', title: 'compte-rendu.pdf' },
    })
    expect(refusal(answer)).toMatchObject({ status: 400, fields: { personIds: 'not_a_client' } })
    const filed = await kit.db
      .select({ id: t.document.id })
      .from(t.document)
      .where(eq(t.document.storageKey, key))
    expect(filed).toEqual([])
  })

  it('names no client for a direct order the firm may not read (#253)', async () => {
    // A client of the firm with one order under review, none centralised, made directly.
    const probe = {
      person: '00000000-0000-4000-8000-0000000062a1',
      holder: '00000000-0000-4000-8000-0000000062a2',
      order: '00000000-0000-4000-8000-0000000062a3',
    }
    await kit.db.execute(
      sql`INSERT INTO app.person (id, first_names, last_name) VALUES (${probe.person}, 'Probe', 'Direct')`,
    )
    await kit.db.execute(
      sql`INSERT INTO app.holder (id, type, person_id, channel_of_origin, adviser_firm_id)
        VALUES (${probe.holder}, 'person', ${probe.person}, 'direct', ${FIRM})`,
    )
    // Every column but the generated ones, copied from an order under review.
    await kit.db.execute(
      sql.raw(`DO $$ DECLARE cols text; BEGIN
        SELECT string_agg(quote_ident(column_name), ',') INTO cols FROM information_schema.columns
          WHERE table_schema = 'app' AND table_name = 'subscription' AND is_generated = 'NEVER';
        EXECUTE format('INSERT INTO app.subscription (%1$s) SELECT %1$s FROM jsonb_populate_record(
          NULL::app.subscription, (SELECT to_jsonb(s) || jsonb_build_object(''id'', %2$L,
          ''holder_id'', %3$L, ''reference'', ''PROBE-62'', ''channel'', ''direct'', ''status'', ''under_review'')
          FROM app.subscription s ORDER BY s.created_at LIMIT 1))',
          cols, '${probe.order}', '${probe.holder}');
      END $$`),
    )
    try {
      const hidden = value(await getAttestation(kit.db, await nadia(), 2026))
      expect(hidden.pending.includes('Probe Direct')).toBe(false)
      await kit.db
        .update(t.holder)
        .set({ directOrdersShown: true })
        .where(eq(t.holder.id, probe.holder))
      const shown = value(await getAttestation(kit.db, await nadia(), 2026))
      expect(shown.pending.includes('Probe Direct')).toBe(true)
    } finally {
      await kit.db.execute(sql`DELETE FROM app.subscription WHERE id = ${probe.order}`)
      await kit.db.execute(sql`DELETE FROM app.holder WHERE id = ${probe.holder}`)
      await kit.db.execute(sql`DELETE FROM app.person WHERE id = ${probe.person}`)
    }
  })

  it('keeps a subscriber with no household out of another firm’s reach', async () => {
    const v = value(await getAttestation(kit.db, await nadia(), 2026))
    const castagnet = v.households.find((h) => h.name === 'Rémi Castagnet')
    const holderId = castagnet?.holderId ?? ''
    const [was] = await kit.db
      .select({ householdId: t.holder.householdId })
      .from(t.holder)
      .where(eq(t.holder.id, holderId))
    await kit.db.update(t.holder).set({ householdId: null }).where(eq(t.holder.id, holderId))
    try {
      await asOtherHead(async (other) => {
        const answer = await recordReviews(kit.db, other, kit.storage, {
          year: 2026,
          households: [{ id: `holder:${holderId}` }],
          reviewedOn: '2026-11-26',
          outcome: 'done',
          channel: 'video',
        })
        expect(refusal(answer)).toMatchObject({ status: 404 })
      })
      const [still] = await kit.db
        .select({ householdId: t.holder.householdId })
        .from(t.holder)
        .where(eq(t.holder.id, holderId))
      expect(still?.householdId).toBe(null)
    } finally {
      await kit.db
        .update(t.holder)
        .set({ householdId: was?.householdId ?? null })
        .where(eq(t.holder.id, holderId))
    }
  })

  it('holds a household to its firm in the schema', async () => {
    const v = value(await getAttestation(kit.db, await nadia(), 2026))
    const castagnet = v.households.find((h) => h.name === 'Rémi Castagnet')
    const holderId = castagnet?.holderId ?? ''
    // A household of another firm: Lormel's.
    const [{ firm } = { firm: '' }] = await kit.db
      .select({ firm: t.firmMembership.adviserFirmId })
      .from(t.firmMembership)
      .where(eq(t.firmMembership.userId, LORMEL))
    const elsewhere = { id: '00000000-0000-4000-8000-0000000062b1', firm }
    await kit.db.insert(t.household).values({ id: elsewhere.id, adviserFirmId: firm })
    const refused = async (q: ReturnType<typeof sql>, name: string) =>
      expect(await refusedBy(q)).toContain(name)
    await refused(
      sql`UPDATE app.holder SET household_id = ${elsewhere.id} WHERE id = ${holderId}`,
      'holder_household_firm_fk',
    )
    await refused(
      sql`UPDATE app.holder SET adviser_firm_id = NULL, referent_adviser_id = NULL WHERE id = ${holderId}`,
      'holder_household_needs_firm',
    )
    // A member counted at another firm than its household's.
    await refused(
      sql`INSERT INTO app.household_member (id, household_id, adviser_firm_id, person_id, started_on, created_at)
        VALUES (gen_random_uuid(), ${castagnet?.id}, ${elsewhere.firm}, ${v.households.find((h) => h.id !== castagnet?.id)?.clients[0]?.personId}, '2026-01-01', now())`,
      'household_member_household_fk',
    )
    await kit.db.delete(t.household).where(eq(t.household.id, elsewhere.id))
  })

  it('refuses a date in the future or out of the year', async () => {
    const v = value(await getAttestation(kit.db, await nadia(), 2026))
    const first = v.households[0]?.id ?? ''
    for (const reviewedOn of ['2026-12-02', '2025-12-31']) {
      expect(
        refusal(
          await recordReviews(kit.db, await nadia(), kit.storage, {
            year: 2026,
            households: [{ id: first }],
            reviewedOn,
            outcome: 'done',
            channel: 'video',
          }),
        ),
      ).toMatchObject({ status: 400, fields: { reviewedOn: expect.any(String) } })
    }
  })

  it('records the same review for the households ticked (state 2)', async () => {
    const v = value(await getAttestation(kit.db, await nadia(), 2026))
    const none = v.households.filter((h) => !h.review)
    expect(none.map((h) => h.name).sort()).toEqual(['Margaux Delorme', 'Rémi Castagnet'])
    const got = value(
      await recordReviews(kit.db, await nadia(), kit.storage, {
        year: 2026,
        households: none.map((h) => ({ id: h.id })),
        reviewedOn: '2026-11-26',
        outcome: 'done',
        channel: 'video',
      }),
    )
    expect(got.recorded).toBe(2)
    const after = value(await getAttestation(kit.db, await nadia(), 2026))
    expect([after.counts.done, after.counts.none]).toEqual([10, 0])
    const [row] = await kit.db
      .select()
      .from(t.clientReview)
      .where(eq(t.clientReview.personId, person('client-delorme')))
    expect(row).toMatchObject({ adviserFirmId: FIRM, year: 2026, recordedBy: ADMIN })
  })
})

describe('PAR-60 « Choisir son conseiller »', () => {
  it('gives the household the referent its client is given', async () => {
    const castagnet = seedId('holder', 'client-castagnet')
    const holderId = (v: Awaited<ReturnType<typeof getAttestation>>) =>
      value(v).households.find((h) => h.holderId === castagnet)
    // Castagnet's adviser left: neither he nor his household has a referent.
    await kit.db.update(t.holder).set({ referentAdviserId: null }).where(eq(t.holder.id, castagnet))
    const before = holderId(await getAttestation(kit.db, await nadia(), 2026))
    await kit.db
      .update(t.household)
      .set({ referentAdviserId: null })
      .where(eq(t.household.id, before?.id ?? ''))
    expect(holderId(await getAttestation(kit.db, await nadia(), 2026))?.referent).toBe(null)
    value(await assignReferents(kit.db, await nadia(), { referents: { [castagnet]: ABADIE } }))
    const after = holderId(await getAttestation(kit.db, await nadia(), 2026))
    expect(after?.referent).toEqual({ id: ABADIE, name: 'Julien Abadie' })
    const [row] = await kit.db
      .select({ referent: t.household.referentAdviserId })
      .from(t.household)
      .where(eq(t.household.id, after?.id ?? ''))
    expect(row?.referent).toBe(ABADIE)
    await kit.db
      .update(t.holder)
      .set({ referentAdviserId: ADMIN })
      .where(eq(t.holder.id, castagnet))
    await kit.db
      .update(t.household)
      .set({ referentAdviserId: ADMIN })
      .where(eq(t.household.id, after?.id ?? ''))
  })
})

describe('PAR-62, steps 2 and 3: the services, the signature', () => {
  it('saves the services, then signs with the code and lifts the year’s hold', async () => {
    const saved = value(
      await saveAttestation(kit.db, await nadia(), 2026, {
        step: 3,
        services: { statement: true, range: true, other: null },
      }),
    )
    expect(saved.step).toBe(3)
    const [before] = await kit.db.select().from(t.retroStatement).where(eq(t.retroStatement.id, Q3))
    expect(before?.holdReasons.includes('attestation_missing')).toBe(true)
    // Another firm's statement waiting on its own attestation stays held (tenancy).
    const [{ firm: elsewhere } = { firm: '' }] = await kit.db
      .select({ firm: t.firmMembership.adviserFirmId })
      .from(t.firmMembership)
      .where(eq(t.firmMembership.userId, LORMEL))
    const OTHER_Q3 = '00000000-0000-4000-8000-0000000003a3'
    if (before) {
      await kit.db
        .insert(t.retroStatement)
        .values({ ...before, id: OTHER_Q3, adviserFirmId: elsewhere, number: `${before.number}-X` })
    }
    // A wrong code is refused.
    const w = await nadia()
    const asked = value(await requestFirmCode(kit.db, w, TEST_SECRET, 'attestation'))
    const wrong = asked.code === '000000' ? '111111' : '000000'
    expect(refusal(await signAttestation(kit.db, w, 2026, wrong, TEST_SECRET))).toMatchObject({
      status: 400,
    })
    const sent = value(await signAttestation(kit.db, w, 2026, asked.code, TEST_SECRET))
    expect(sent).toMatchObject({ version: 1, status: 'sent', households: 12, subscribers: 15 })
    const [after] = await kit.db.select().from(t.retroStatement).where(eq(t.retroStatement.id, Q3))
    expect(after?.holdReasons.includes('attestation_missing')).toBe(false)
    const [theirs] = await kit.db
      .select()
      .from(t.retroStatement)
      .where(eq(t.retroStatement.id, OTHER_Q3))
    expect(theirs?.holdReasons.includes('attestation_missing')).toBe(true)
    await kit.db.delete(t.retroStatement).where(eq(t.retroStatement.id, OTHER_Q3))
    const [row] = await kit.db
      .select()
      .from(t.qualityAttestation)
      .where(and(eq(t.qualityAttestation.adviserFirmId, FIRM), eq(t.qualityAttestation.year, 2026)))
    // The joined list: one line per subscriber; a member who subscribes nothing is not named.
    const lines = row?.content?.list.flatMap((h) => h.lines) ?? []
    expect(lines).toHaveLength(15)
    expect(lines.some((l) => l.name.includes('Anne'))).toBe(false)
    // Nor among the clients the version keeps (PRD PAR-62: never a member who is not a holder).
    const clients = row?.content?.list.flatMap((h) => h.clients) ?? []
    expect(clients.some((c) => c.name.includes('Anne'))).toBe(false)
    expect(lines.find((l) => l.name === 'Alcyon Invest SAS')).toMatchObject({
      company: true,
      outcome: 'done',
      reviewedOn: '2026-06-23',
      channel: 'video',
    })
    const list = value(await listAttestations(kit.db, await nadia()))
    expect(list.toSend).toBe(null)
  })

  it('keeps a version sent as it was signed', async () => {
    const [row] = await kit.db
      .select({ id: t.qualityAttestation.id })
      .from(t.qualityAttestation)
      .where(and(eq(t.qualityAttestation.adviserFirmId, FIRM), eq(t.qualityAttestation.year, 2026)))
    expect(
      await refusedBy(
        sql`UPDATE app.quality_attestation SET services = '{"statement":false,"range":false,"other":null}'::jsonb WHERE id = ${row?.id}`,
      ),
    ).toContain('a sent version')
    // Its counts and list, its signature, its year and version: each refused.
    for (const set of [
      sql`content = content || '{"households": 0}'::jsonb`,
      sql`signed_at = signed_at - interval '1 day'`,
      sql`version = version + 10`,
      sql`status = 'draft'`,
    ]) {
      expect(
        await refusedBy(sql`UPDATE app.quality_attestation SET ${set} WHERE id = ${row?.id}`),
      ).toContain('a sent version')
    }
    expect(
      await refusedBy(sql`DELETE FROM app.quality_attestation WHERE id = ${row?.id}`),
    ).toContain('DELETE refused')
  })

  it('draws both PDFs', async () => {
    for (const part of ['all', 'list'] as const) {
      const pdf = value(await attestationPdf(kit.db, await nadia(), 2026, part, 'fr'))
      expect(Buffer.from(pdf.bytes).subarray(0, 5).toString()).toBe('%PDF-')
      expect(pdf.fileName).toBe(
        part === 'list' ? 'Attestation-2026-foyers.pdf' : 'Attestation-2026.pdf',
      )
    }
  })
})

describe('A correction (D2 v148 `PAR-62-suite`)', () => {
  it('asks for a reason, prepares version 2, and can be abandoned', async () => {
    expect(
      refusal(await correctAttestation(kit.db, await nadia(), 2026, { reason: '  ' })),
    ).toMatchObject({ status: 400, fields: { reason: 'required' } })
    expect(
      refusal(await correctAttestation(kit.db, await nadia(), 2026, { reason: 'x'.repeat(301) })),
    ).toMatchObject({ status: 400, fields: { reason: 'too_long' } })
    const julien = await kit.as(PEOPLE.adviser, 'partner', NOW)
    expect(
      refusal(await correctAttestation(kit.db, julien, 2026, { reason: 'Une raison' })),
    ).toMatchObject({ status: 403 })
    expect(refusal(await abandonCorrection(kit.db, await nadia(), 2026))).toMatchObject({
      status: 409,
    })
    const reason = 'Revue de Maëlle Quintrel enregistrée au mauvais foyer'
    expect(value(await correctAttestation(kit.db, await nadia(), 2026, { reason }))).toEqual({
      version: 2,
    })
    // Once: a second correction waits for this one.
    expect(
      refusal(await correctAttestation(kit.db, await nadia(), 2026, { reason })),
    ).toMatchObject({ status: 409 })
    const v = value(await getAttestation(kit.db, await nadia(), 2026))
    expect(v.draft).toMatchObject({
      version: 2,
      step: 1,
      correctionReason: reason,
      services: { statement: true, range: true, other: null },
      replaces: { version: 1, signedOn: '2026-12-01' },
    })
    const list = value(await listAttestations(kit.db, await nadia()))
    expect(list.years[0]?.draft).toMatchObject({ version: 2, correctionReason: reason })
    expect(list.years[0]?.versions.map((x) => [x.version, x.status])).toEqual([[1, 'sent']])
    value(await abandonCorrection(kit.db, await nadia(), 2026))
    const gone = value(await getAttestation(kit.db, await nadia(), 2026))
    expect(gone.draft).toBe(null)
  })

  it('sends version 2, which replaces version 1; both stay readable', async () => {
    value(await correctAttestation(kit.db, await nadia(), 2026, { reason: 'Première raison' }))
    // « Modifier la raison ».
    value(await saveAttestation(kit.db, await nadia(), 2026, { reason: 'Raison corrigée' }))
    // Corentin alone, at his own review: his line is his, the household's stays Antoine's.
    const mercadier = value(await getAttestation(kit.db, await nadia(), 2026)).households.find(
      (h) => h.name === 'Foyer Mercadier',
    )
    value(
      await recordReviews(kit.db, await nadia(), kit.storage, {
        year: 2026,
        households: [{ id: mercadier?.id ?? '', personIds: [person('client-corentin-mercadier')] }],
        reviewedOn: '2026-11-27',
        outcome: 'offered_no_answer',
        channel: 'phone',
      }),
    )
    // Anne, who represents Alcyon Invest, at her own review: the company's line is hers (4.5),
    // not the household's, which stays Olivier's « Revue faite ».
    const santerre = value(await getAttestation(kit.db, await nadia(), 2026)).households.find(
      (h) => h.name === 'Foyer Santerre',
    )
    value(
      await recordReviews(kit.db, await nadia(), kit.storage, {
        year: 2026,
        households: [{ id: santerre?.id ?? '', personIds: [person('client-anne-santerre')] }],
        reviewedOn: '2026-11-26',
        outcome: 'offered_declined',
        channel: 'phone',
      }),
    )
    const sent = value(await sign())
    expect(sent).toMatchObject({ version: 2, status: 'sent', correctionReason: 'Raison corrigée' })
    const rows = await kit.db
      .select({ version: t.qualityAttestation.version, status: t.qualityAttestation.status })
      .from(t.qualityAttestation)
      .where(and(eq(t.qualityAttestation.adviserFirmId, FIRM), eq(t.qualityAttestation.year, 2026)))
      .orderBy(t.qualityAttestation.version)
    expect(rows).toEqual([
      { version: 1, status: 'replaced' },
      { version: 2, status: 'sent' },
    ])
    const [v2] = await kit.db
      .select({ content: t.qualityAttestation.content })
      .from(t.qualityAttestation)
      .where(
        and(
          eq(t.qualityAttestation.adviserFirmId, FIRM),
          eq(t.qualityAttestation.year, 2026),
          eq(t.qualityAttestation.version, 2),
        ),
      )
    const lines = v2?.content?.list.find((h) => h.name === 'Foyer Mercadier')?.lines ?? []
    expect(lines.map((l) => [l.name, l.outcome])).toEqual([
      ['Antoine Mercadier', 'done'],
      ['Corentin Mercadier', 'offered_no_answer'],
    ])
    const company = v2?.content?.list
      .find((h) => h.name === 'Foyer Santerre')
      ?.lines.find((l) => l.name === 'Alcyon Invest SAS')
    expect([company?.outcome, company?.reviewedOn]).toEqual(['offered_declined', '2026-11-26'])
    for (const version of [1, 2]) {
      const pdf = value(await attestationPdf(kit.db, await nadia(), 2026, 'all', 'en', version))
      expect(Buffer.from(pdf.bytes).subarray(0, 5).toString()).toBe('%PDF-')
    }
    expect(
      refusal(await attestationPdf(kit.db, await nadia(), 2026, 'all', 'fr', 3)),
    ).toMatchObject({ status: 404 })
    // Another firm's head reads none of Hélianthe's versions: Lormel has its own version 1 of
    // 2026 (`seed/retro-cases.ts`), and no version 2, which Hélianthe has.
    await asOtherHead(async (other) => {
      expect(refusal(await attestationPdf(kit.db, other, 2026, 'all', 'fr', 2))).toMatchObject({
        status: 404,
      })
    })
  })
})

// Last: it closes an attribution, which nothing reopens.
describe('A client who left the firm during the year', () => {
  it('keeps a client who left during the year, on a closed line (D2 v149 state 14)', async () => {
    const v = value(await getAttestation(kit.db, await nadia(), 2026))
    const vetelay = v.households.find((h) => h.name === 'Florent Vételay')
    const holderId = vetelay?.holderId ?? ''
    const [was] = await kit.db.select().from(t.holder).where(eq(t.holder.id, holderId))
    const [review] = await kit.db
      .select()
      .from(t.clientReview)
      .where(
        and(
          eq(t.clientReview.personId, vetelay?.clients[0]?.personId ?? ''),
          eq(t.clientReview.adviserFirmId, FIRM),
          eq(t.clientReview.year, 2026),
        ),
      )
    const [{ firm } = { firm: '' }] = await kit.db
      .select({ firm: t.firmMembership.adviserFirmId })
      .from(t.firmMembership)
      .where(eq(t.firmMembership.userId, LORMEL))
    const attributions = await kit.db
      .select({ id: t.distributionAttribution.id })
      .from(t.distributionAttribution)
      .where(
        and(
          eq(t.distributionAttribution.holderId, holderId),
          eq(t.distributionAttribution.adviserFirmId, FIRM),
        ),
      )
    await kit.db
      .update(t.holder)
      .set({ adviserFirmId: firm, householdId: null, referentAdviserId: null })
      .where(eq(t.holder.id, holderId))
    // An attribution is closed for good (append-only): this case runs last in the file.
    for (const a of attributions) {
      await kit.db
        .update(t.distributionAttribution)
        .set({ endsOn: '2026-11-30' })
        .where(eq(t.distributionAttribution.id, a.id))
    }
    try {
      const after = value(await getAttestation(kit.db, await nadia(), 2026))
      const gone = after.households.find((h) => h.holderId === holderId)
      expect(gone).toMatchObject({
        id: `left:${holderId}`,
        name: 'Florent Vételay',
        left: '2026-11-30',
        referent: null,
      })
      expect(gone?.review?.outcome).toBe('done')
      expect(after.counts).toMatchObject({ households: 12, left: 1, none: v.counts.none })
      // His line is closed: no review is recorded on it.
      for (const [id, status] of [
        [gone?.id, 400],
        [`holder:${holderId}`, 404],
      ] as const) {
        const answer = await recordReviews(kit.db, await nadia(), kit.storage, {
          year: 2026,
          households: [{ id }],
          reviewedOn: '2026-11-26',
          outcome: 'done',
          channel: 'video',
        })
        expect(refusal(answer)).toMatchObject({ status })
      }
      // With no review before leaving, he still never blocks the step.
      await kit.db.delete(t.clientReview).where(eq(t.clientReview.id, review?.id ?? ''))
      const without = value(await getAttestation(kit.db, await nadia(), 2026))
      expect(without.households.find((h) => h.holderId === holderId)?.review).toBe(null)
      expect(without.counts.none).toBe(v.counts.none)
    } finally {
      if (review) await kit.db.insert(t.clientReview).values(review).onConflictDoNothing()
      await kit.db
        .update(t.holder)
        .set({
          adviserFirmId: was?.adviserFirmId,
          householdId: was?.householdId,
          referentAdviserId: was?.referentAdviserId,
        })
        .where(eq(t.holder.id, holderId))
    }
  })
})
