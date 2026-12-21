import { and, eq } from 'drizzle-orm'
import { afterAll, beforeAll, describe, expect, it } from 'vitest'
import * as t from '../db/schema'
import { downloadUrl } from '../documents/service'
import { listClients } from '../reads/clients'
import { prepareFirmUpload } from '../remuneration/billing'
import { seedId } from '../seed/ids'
import { type Kit, openKit, PEOPLE, refusal, value } from '../test-kit'
import { getHouseholdFile, prepareReviewUpload, recordHouseholdReviews } from './file'

/**
 * PAR-21 « Fiche d'un foyer » (D2 v148 `PAR-21-foyer`) and « Enregistrer une revue annuelle »
 * from it (`PAR-62-etats` state 3): read and written by any adviser of the household's firm.
 */
let kit: Kit
const FIRM = seedId('organisation', 'firm-helianthe')
const ADMIN = seedId('user', 'adviser-admin')
const LORMEL = seedId('user', 'other-adviser')
const NOW = new Date('2026-12-01T08:12:00.000Z')
const SANTERRE = seedId('household', `${FIRM}:santerre`)
const MERCADIER = seedId('household', `${FIRM}:mercadier`)
const person = (key: string) => seedId('person', key)
const julien = () => kit.as(PEOPLE.adviser, 'partner', NOW)

beforeAll(async () => {
  kit = await openKit()
}, 180_000)
afterAll(async () => kit?.close())

describe('a household’s file', () => {
  it('names its persons, its subscribers with their lines, and the year’s review, for an adviser', async () => {
    const f = value(await getHouseholdFile(kit.db, (await julien()).rights, SANTERRE, NOW))
    expect(f.name).toBe('Foyer Santerre')
    expect(f.members.map((m) => [m.name, m.mainContact, Boolean(m.holderId)])).toEqual([
      ['Olivier Santerre', true, true],
      ['Anne Santerre', false, false],
    ])
    expect(f.subscribers.map((s) => s.name).sort()).toEqual([
      'Alcyon Invest',
      'Olivier Santerre',
      'Santerre Participations',
    ])
    // Each subscriber carries its PAR-20 line, read with the adviser's rights.
    expect(f.subscribers.every((s) => s.line?.id === s.holderId)).toBe(true)
    const alcyon = f.subscribers.find((s) => s.name === 'Alcyon Invest')
    expect(alcyon?.signatory).toMatchObject({ name: 'Anne Santerre' })
    expect(f.review.year).toBe(2026)
    expect(
      f.review.rows.map((r) => [r.personId, r.outcome, r.reviewedOn, r.report, r.reportId]),
    ).toEqual(
      expect.arrayContaining([
        [person('client-olivier-santerre'), 'done', '2026-06-23', true, null],
        [person('client-anne-santerre'), 'done', '2026-06-23', true, null],
      ]),
    )
  })

  it('gathers PAR-20’s lines of a household of several clients, the main contact first', async () => {
    const page = value(
      await listClients(kit.db, (await julien()).rights, { scope: 'firm', limit: 200, now: NOW }),
    )
    const santerre = page.items.filter((l) => l.household?.id === SANTERRE)
    expect(santerre.map((l) => l.name).sort()).toEqual([
      'Alcyon Invest',
      'Olivier Santerre',
      'Santerre Participations',
    ])
    expect(santerre[0]?.household).toEqual({
      id: SANTERRE,
      name: 'Foyer Santerre',
      members: [
        { firstNames: 'Olivier', lastName: 'Santerre' },
        { firstNames: 'Anne', lastName: 'Santerre' },
      ],
    })
    // A client alone carries their household of one (PAR-20 puts their companies under them).
    expect(page.items.some((l) => l.household?.members.length === 1)).toBe(true)
    // No one but an adviser reads a household on a line (households ADR: the firm's only).
    for (const who of [
      await kit.as(PEOPLE.client, 'investor', NOW),
      await kit.as(PEOPLE.middle, 'backoffice', NOW),
    ]) {
      const lines = value(await listClients(kit.db, who.rights, { limit: 200, now: NOW })).items
      expect(lines.length > 0).toBe(true)
      expect(lines.some((l) => 'household' in l)).toBe(false)
    }
  })

  it('is not found for another firm, an investor, or an id that is not one', async () => {
    const other = await kit.as(LORMEL, 'partner', NOW)
    expect(refusal(await getHouseholdFile(kit.db, other.rights, SANTERRE, NOW))).toMatchObject({
      status: 404,
    })
    const client = await kit.as(PEOPLE.client, 'investor', NOW)
    expect(refusal(await getHouseholdFile(kit.db, client.rights, SANTERRE, NOW))).toMatchObject({
      status: 404,
    })
    expect(
      refusal(await getHouseholdFile(kit.db, (await julien()).rights, 'foyer', NOW)),
    ).toMatchObject({ status: 404 })
  })
})

describe('« Enregistrer une revue annuelle » from the household (PAR-62 · États 3)', () => {
  it('records the review of the clients present only, by an adviser of the firm', async () => {
    const antoine = person('client-antoine-mercadier')
    const corentin = person('client-corentin-mercadier')
    const before = await kit.db
      .select()
      .from(t.clientReview)
      .where(and(eq(t.clientReview.personId, corentin), eq(t.clientReview.year, 2026)))
    const attestations = () =>
      kit.db
        .select({
          id: t.qualityAttestation.id,
          updatedAt: t.qualityAttestation.updatedAt,
          startedBy: t.qualityAttestation.startedBy,
        })
        .from(t.qualityAttestation)
        .where(eq(t.qualityAttestation.adviserFirmId, FIRM))
    const drafts = await attestations()
    const w = await julien()
    expect(
      value(
        await recordHouseholdReviews(kit.db, w, kit.storage, MERCADIER, {
          personIds: [antoine],
          reviewedOn: '2026-11-30',
          outcome: 'done',
          channel: 'phone',
        }),
      ),
    ).toEqual({ recorded: 1 })
    const rows = await kit.db
      .select()
      .from(t.clientReview)
      .where(and(eq(t.clientReview.householdId, MERCADIER), eq(t.clientReview.year, 2026)))
    expect(rows.find((r) => r.personId === antoine)).toMatchObject({
      reviewedOn: '2026-11-30',
      channel: 'phone',
      recordedBy: PEOPLE.adviser,
    })
    // The year's attestation is the head's: an adviser's review neither begins nor touches it.
    expect(await attestations()).toEqual(drafts)
    // A client absent keeps their line as it was.
    expect(rows.find((r) => r.personId === corentin)).toMatchObject({
      reviewedOn: before[0]?.reviewedOn,
      channel: before[0]?.channel,
    })
  })

  it('refuses a person outside the household, and another firm, before any file', async () => {
    const w = await julien()
    expect(
      refusal(
        await recordHouseholdReviews(kit.db, w, kit.storage, MERCADIER, {
          personIds: [person('client-olivier-santerre')],
          reviewedOn: '2026-11-30',
          outcome: 'done',
          channel: 'phone',
        }),
      ),
    ).toMatchObject({ status: 400, fields: { personIds: 'not_a_client' } })
    expect(
      refusal(
        await recordHouseholdReviews(kit.db, w, kit.storage, MERCADIER, {
          reviewedOn: '2026-11-30',
          outcome: 'done',
          channel: 'phone',
        }),
      ),
    ).toMatchObject({ status: 400, fields: { personIds: 'required' } })
    // An entry that is not an id is refused, a client named twice is recorded once.
    for (const bad of [['x'], [1]]) {
      expect(
        refusal(
          await recordHouseholdReviews(kit.db, w, kit.storage, MERCADIER, {
            personIds: bad,
            reviewedOn: '2026-11-30',
            outcome: 'done',
            channel: 'phone',
          }),
        ),
      ).toMatchObject({ status: 400, fields: { personIds: 'invalid' } })
    }
    const antoine = person('client-antoine-mercadier')
    expect(
      value(
        await recordHouseholdReviews(kit.db, w, kit.storage, MERCADIER, {
          personIds: [antoine, antoine.toUpperCase()],
          reviewedOn: '2026-11-30',
          outcome: 'done',
          channel: 'phone',
        }),
      ),
    ).toEqual({ recorded: 1 })
    const other = await kit.as(LORMEL, 'partner', NOW)
    expect(
      refusal(
        await recordHouseholdReviews(kit.db, other, kit.storage, MERCADIER, {
          personIds: [person('client-antoine-mercadier')],
          reviewedOn: '2026-11-30',
          outcome: 'done',
          channel: 'phone',
        }),
      ),
    ).toMatchObject({ status: 404 })
  })

  it('lets an adviser drop a report for a household, and open it; the firm’s own uploads stay the head’s', async () => {
    const w = await julien()
    const PDF = Buffer.from('%PDF-1.7\n%demo\n')
    const prepared = value(
      await prepareReviewUpload(kit.db, w, kit.storage, MERCADIER, {
        mimeType: 'application/pdf',
        sizeBytes: PDF.length,
      }),
    )
    expect(prepared.key.startsWith(`firms/${FIRM}/`)).toBe(true)
    kit.storage.objects.set(prepared.key, PDF)
    value(
      await recordHouseholdReviews(kit.db, w, kit.storage, MERCADIER, {
        personIds: [person('client-corentin-mercadier')],
        reviewedOn: '2026-11-30',
        outcome: 'done',
        channel: 'meeting',
        report: { key: prepared.key, mimeType: 'application/pdf', title: 'compte-rendu.pdf' },
      }),
    )
    const f = value(await getHouseholdFile(kit.db, w.rights, MERCADIER, NOW))
    const row = f.review.rows.find((r) => r.personId === person('client-corentin-mercadier'))
    expect(row?.reportId).toEqual(expect.any(String))
    value(await downloadUrl(kit.db, w, kit.storage, row?.reportId as string))
    const other = await kit.as(LORMEL, 'partner', NOW)
    expect(
      refusal(await downloadUrl(kit.db, other, kit.storage, row?.reportId as string)),
    ).toMatchObject({ status: 404 })
    expect(
      refusal(
        await prepareReviewUpload(kit.db, other, kit.storage, MERCADIER, {
          mimeType: 'application/pdf',
          sizeBytes: 10,
        }),
      ),
    ).toMatchObject({ status: 404 })
    expect(
      refusal(
        await prepareFirmUpload(kit.db, w, kit.storage, {
          mimeType: 'application/pdf',
          sizeBytes: 10,
        }),
      ),
    ).toMatchObject({ status: 403 })
    // The head reads it too.
    value(
      await downloadUrl(
        kit.db,
        await kit.as(ADMIN, 'partner', NOW),
        kit.storage,
        row?.reportId as string,
      ),
    )
  })
})
