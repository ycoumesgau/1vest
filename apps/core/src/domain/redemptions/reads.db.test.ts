import { desc, eq, inArray } from 'drizzle-orm'
import { afterAll, beforeAll, describe, expect, it } from 'vitest'
import * as t from '../db/schema'
import { shareClassId } from '../seed/funds'
import { seedId } from '../seed/ids'
import { FICTITIOUS_IBAN } from '../seed/people'
import { CLIENT_HOLDER, type Kit, openKit, PEOPLE, refusal, user, value } from '../test-kit'
import {
  FUND_PAGE,
  getRedemptionRequest,
  listFundRedemptions,
  nextCentralisation,
  redemptionTerms,
} from './reads'

/** The reads of INV-26, PAR-21 and BO-83, on the seed's request of D1 and D2. */
let kit: Kit

beforeAll(async () => {
  kit = await openKit()
}, 180_000)
afterAll(async () => kit?.close())

const SEEDED = seedId('redemption_request', 'client-1:onevest-capital-europe-3')
const VCE3_A = shareClassId('onevest-capital-europe-3', 'A')
const VCE3 = seedId('fund', 'onevest-capital-europe-3')
const HELIANTHE = seedId('organisation', 'firm-helianthe')
/** Wednesday 02/12/2026, 11 am Paris. */
const NOW = new Date('2026-12-02T10:00:00Z')
const IBAN = FICTITIOUS_IBAN.replace(/\s+/g, '')

describe('a request read (INV-26, PAR-21)', () => {
  it('gives her RACH-2026-00007 as D1 `RachatRecue` draws it', async () => {
    const rights = await kit.rights(PEOPLE.client, 'investor')
    const read = value(await getRedemptionRequest(kit.db, rights, SEEDED, { now: NOW }))
    expect(read).toMatchObject({
      reference: 'RACH-2026-00007',
      status: 'requested',
      unitsScaled: 50_000,
      preparedBy: { name: 'Julien Abadie', firmId: HELIANTHE },
      confirmedAt: new Date('2026-11-27T17:42:00Z'),
      fund: { shortName: 'VCE 3' },
      shareClass: { code: 'A', unitDecimals: 3 },
      // « 50 parts sur 331 »; « 158,51 € au 13/11/2026 »; « 52 466,81 € ».
      position: { heldScaled: 331_000, value: 5_246_681 },
      nav: { date: '2026-11-13', value: '158.510000' },
      // « Montant estimé 7 925,50 € ».
      estimate: { unitsScaled: 50_000, amount: 792_550 },
      // « Dernier jour pour demander Lundi 30/11/2026 », « Jeudi 31/12/2026 à 17 h ».
      dates: {
        lastDay: '2026-11-30',
        centralisation: '2026-12-31',
        cutOffAt: new Date('2026-12-31T16:00:00Z'),
      },
      execution: null,
      cancellable: true,
      editable: false,
    })
    // « Compte crédité », the account of her file, hers in full (the seed's fictitious IBAN, where
    // the canvas shows one of its own ending in 017).
    expect(read.account).toEqual({ iban: IBAN, ibanEnd: IBAN.slice(-3) })
    // After 5 pm on 31/12, she can no longer withdraw it.
    const late = value(
      await getRedemptionRequest(kit.db, rights, SEEDED, {
        now: new Date('2026-12-31T16:00:00Z'),
      }),
    )
    expect(late.cancellable).toBe(false)
    // « Exemple de démonstration » beside a last value entered in BO-62 (D1 v255), not beside the
    // published one.
    expect(read.nav?.example).toBe(false)
    const [last] = await kit.db
      .select({ id: t.nav.id, source: t.nav.source })
      .from(t.nav)
      .where(eq(t.nav.shareClassId, VCE3_A))
      .orderBy(desc(t.nav.date))
      .limit(1)
    const before = last
    await kit.db
      .update(t.nav)
      .set({ enteredBy: PEOPLE.middle })
      .where(eq(t.nav.id, last?.id as string))
    try {
      const entered = value(await getRedemptionRequest(kit.db, rights, SEEDED, { now: NOW }))
      expect(entered.nav?.example).toBe(true)
      // A simulated fund's value (rule 9) is marked too.
      await kit.db
        .update(t.nav)
        .set({ enteredBy: null, source: 'simulated' })
        .where(eq(t.nav.id, last?.id as string))
      const simulated = value(await getRedemptionRequest(kit.db, rights, SEEDED, { now: NOW }))
      expect(simulated.nav?.example).toBe(true)
    } finally {
      await kit.db
        .update(t.nav)
        .set({ enteredBy: null, source: before?.source as string })
        .where(eq(t.nav.id, last?.id as string))
    }
  })

  it('gives the firm that prepared it its end of IBAN; staff read it; no stranger', async () => {
    const firm = value(
      await getRedemptionRequest(kit.db, await kit.rights(PEOPLE.adviser, 'partner'), SEEDED, {
        now: NOW,
      }),
    )
    // « IBAN du dossier, se terminant par … »; confirmed, it is hers to withdraw, not the firm's.
    expect(firm.account).toEqual({ iban: null, ibanEnd: IBAN.slice(-3) })
    expect([firm.cancellable, firm.holder.name]).toEqual([false, 'Camille Vasseur'])
    const staff = value(
      await getRedemptionRequest(kit.db, await kit.rights(PEOPLE.middle, 'backoffice'), SEEDED, {
        now: NOW,
      }),
    )
    // The middle office reads her file, so the whole IBAN; never to cancel in her place.
    expect([staff.cancellable, staff.account?.iban]).toEqual([false, IBAN])
    // A viewer of the holder reads the request, the end of the IBAN only, and cannot cancel.
    const viewer = user('lp2-admin')
    const [grant] = await kit.db
      .insert(t.accessGrant)
      .values({
        userId: viewer,
        scope: 'holder',
        holderId: CLIENT_HOLDER,
        role: 'viewer',
        // In the past: `starts_at` defaults to the database's clock, in microseconds, which a
        // session read in the same millisecond would find later than its own.
        startsAt: new Date('2026-01-01'),
      })
      .returning({ id: t.accessGrant.id })
    try {
      const seen = value(
        await getRedemptionRequest(kit.db, await kit.rights(viewer, 'investor'), SEEDED, {
          now: NOW,
        }),
      )
      expect([seen.account, seen.cancellable]).toEqual([
        { iban: null, ibanEnd: IBAN.slice(-3) },
        false,
      ])
    } finally {
      await kit.db.delete(t.accessGrant).where(eq(t.accessGrant.id, grant?.id as string))
    }
    for (const [who, audience] of [
      [user('other-adviser'), 'partner'],
      [user('lp2-admin'), 'investor'],
    ] as const) {
      expect(
        refusal(await getRedemptionRequest(kit.db, await kit.rights(who, audience), SEEDED)),
      ).toMatchObject({ status: 404 })
    }
  })

  it('keeps a firm’s draft from her, and one she asked herself from the firm', async () => {
    const insert = (
      values: Partial<typeof t.redemptionRequest.$inferInsert> & {
        status: (typeof t.redemptionRequest.$inferInsert)['status']
      },
    ) =>
      kit.db
        .insert(t.redemptionRequest)
        .values({
          holderId: CLIENT_HOLDER,
          shareClassId: VCE3_A,
          kind: 'amount',
          amount: 800_000,
          requestedBy: PEOPLE.adviser,
          requestedAt: NOW,
          ...values,
        })
        .returning({ id: t.redemptionRequest.id })
    const [draft] = await insert({ status: 'draft', adviserFirmId: HELIANTHE })
    const [own] = await insert({
      status: 'requested',
      requestedBy: PEOPLE.client,
      confirmedAt: NOW,
      cutOffDate: '2027-01-29',
    })
    const client = await kit.rights(PEOPLE.client, 'investor')
    const adviser = await kit.rights(PEOPLE.adviser, 'partner')
    expect(refusal(await getRedemptionRequest(kit.db, client, draft?.id as string))).toMatchObject({
      status: 404,
    })
    // Her firm's draft: 8 000,00 € the fund's way, 50,470 parts (D2 `PAR-21-rachat`).
    expect(
      value(await getRedemptionRequest(kit.db, adviser, draft?.id as string, { now: NOW })),
    ).toMatchObject({
      editable: true,
      cancellable: true,
      // « Enregistré à »: when the firm last saved it.
      updatedAt: expect.any(Date),
      estimate: { unitsScaled: 50_470, amount: 800_000 },
      // Not confirmed yet: the centralisation a confirmation today would join.
      dates: { lastDay: '2026-12-31', centralisation: '2027-01-29' },
    })
    expect(refusal(await getRedemptionRequest(kit.db, adviser, own?.id as string))).toMatchObject({
      status: 404,
    })
    // One another firm prepared, before she came to this one: not this firm's to read.
    const [before] = await insert({
      status: 'cancelled',
      adviserFirmId: seedId('organisation', 'firm-lormel'),
      cancelledAt: NOW,
      cancelledBy: PEOPLE.client,
    })
    expect(
      refusal(await getRedemptionRequest(kit.db, adviser, before?.id as string)),
    ).toMatchObject({ status: 404 })
    await kit.db
      .update(t.redemptionRequest)
      .set({ status: 'cancelled', cancelledAt: NOW, cancelledBy: PEOPLE.client })
      .where(eq(t.redemptionRequest.id, own?.id as string))
    await kit.db
      .update(t.redemptionRequest)
      .set({ status: 'cancelled', cancelledAt: NOW, cancelledBy: PEOPLE.adviser })
      .where(eq(t.redemptionRequest.id, draft?.id as string))
  })
})

describe('a centralised request under a cap (D2 v166 7 b)', () => {
  it('says the run’s cap may serve it in part, and not when the cap fits', async () => {
    const run = (centralisationDate: string, capRatioBp: number | null) =>
      kit.db
        .insert(t.redemptionRun)
        .values({
          fundId: VCE3,
          centralisationDate,
          status: 'centralised',
          centralisedAt: NOW,
          centralisedBy: PEOPLE.middle,
          ...(capRatioBp === null
            ? {}
            : { capRatioBp, capReason: 'r', capSetBy: PEOPLE.middle, capSetAt: NOW }),
        })
        .returning({ id: t.redemptionRun.id })
    const [capped] = await run('2032-01-30', 7_415)
    const [fits] = await run('2032-02-27', 10_000)
    const adviser = await kit.rights(PEOPLE.adviser, 'partner')
    const client = await kit.rights(PEOPLE.client, 'investor')
    const into = (runId: string | undefined) =>
      kit.db
        .update(t.redemptionRequest)
        .set(
          runId
            ? { status: 'centralised', runId, servedScaled: 37_075 }
            : { status: 'requested', runId: null, servedScaled: null },
        )
        .where(eq(t.redemptionRequest.id, SEEDED))
    try {
      await into(capped?.id)
      const read = value(await getRedemptionRequest(kit.db, adviser, SEEDED, { now: NOW }))
      expect([read.status, read.capped, read.outcome]).toEqual(['centralised', true, null])
      expect(value(await getRedemptionRequest(kit.db, client, SEEDED, { now: NOW })).capped).toBe(
        true,
      )
      await into(fits?.id)
      expect(value(await getRedemptionRequest(kit.db, adviser, SEEDED, { now: NOW })).capped).toBe(
        false,
      )
    } finally {
      await into(undefined)
    }
    // Before its centralisation, no cap is said.
    expect(value(await getRedemptionRequest(kit.db, adviser, SEEDED, { now: NOW })).capped).toBe(
      false,
    )
  })
})

describe('the terms of a new request (INV-26 form, PAR-21 step 1)', () => {
  it('offers the firm its units less what it asked, and her none of them', async () => {
    const firm = value(
      await redemptionTerms(
        kit.db,
        await kit.rights(PEOPLE.adviser, 'partner'),
        CLIENT_HOLDER,
        VCE3_A,
        { now: NOW },
      ),
    )
    expect(firm).toMatchObject({
      origin: 'firm',
      open: true,
      heldScaled: 331_000,
      // Her 331 parts, less the 50 of RACH-2026-00007.
      availableScaled: 281_000,
      positionValue: 5_246_681,
      shareClass: { rounding: 'down', unitDecimals: 3 },
      // A request received in December: « Dernier jour » 31/12, centralised on 29/01/2027.
      dates: { lastDay: '2026-12-31', centralisation: '2027-01-29' },
      account: { iban: null, ibanEnd: IBAN.slice(-3) },
    })
    // « Déjà dans une demande » (D2 v166 8 bis): the 50 of RACH-2026-00007, by its reference.
    expect(firm.inRequests).toEqual([
      expect.objectContaining({
        reference: 'RACH-2026-00007',
        status: 'requested',
        unitsScaled: 50_000,
      }),
    ])
    // A draft the firm keeps holds its units too, until it is withdrawn.
    const [draft] = await kit.db
      .insert(t.redemptionRequest)
      .values({
        holderId: CLIENT_HOLDER,
        shareClassId: VCE3_A,
        kind: 'units',
        unitsScaled: 10_000,
        status: 'draft',
        adviserFirmId: HELIANTHE,
        requestedBy: PEOPLE.adviser,
        requestedAt: NOW,
      })
      .returning({ id: t.redemptionRequest.id })
    const withDraft = value(
      await redemptionTerms(
        kit.db,
        await kit.rights(PEOPLE.adviser, 'partner'),
        CLIENT_HOLDER,
        VCE3_A,
        { now: NOW },
      ),
    )
    // Taken up again (PAR-21), the draft's own units are the adviser's to ask.
    const takenUp = value(
      await redemptionTerms(
        kit.db,
        await kit.rights(PEOPLE.adviser, 'partner'),
        CLIENT_HOLDER,
        VCE3_A,
        { now: NOW, except: draft?.id },
      ),
    )
    await kit.db.delete(t.redemptionRequest).where(eq(t.redemptionRequest.id, draft?.id as string))
    expect([takenUp.availableScaled, takenUp.inRequests.length]).toEqual([281_000, 1])
    expect([withDraft.availableScaled, withDraft.inRequests.map((r) => r.status)]).toEqual([
      271_000,
      ['requested', 'draft'],
    ])
    // Her units are all advised: she asks none back herself (#262).
    const own = value(
      await redemptionTerms(
        kit.db,
        await kit.rights(PEOPLE.client, 'investor'),
        CLIENT_HOLDER,
        VCE3_A,
        { now: NOW },
      ),
    )
    expect([own.origin, own.heldScaled, own.availableScaled]).toEqual(['direct', 331_000, 0])
    expect(own.inRequests).toEqual([])
    expect(
      refusal(
        await redemptionTerms(
          kit.db,
          await kit.rights(PEOPLE.middle, 'backoffice'),
          CLIENT_HOLDER,
          VCE3_A,
        ),
      ),
    ).toMatchObject({ status: 404 })
    expect(
      refusal(
        await redemptionTerms(
          kit.db,
          await kit.rights(user('other-adviser'), 'partner'),
          CLIENT_HOLDER,
          VCE3_A,
        ),
      ),
    ).toMatchObject({ status: 404 })
  })
})

describe('BO-83 « Rachats »', () => {
  it('takes this month’s centralisation until its 5 pm, then the next one', () => {
    expect(nextCentralisation(NOW)).toBe('2026-12-31')
    expect(nextCentralisation(new Date('2026-12-31T15:59:00Z'))).toBe('2026-12-31')
    expect(nextCentralisation(new Date('2026-12-31T16:00:00Z'))).toBe('2027-01-29')
  })

  it('lists the fund’s requests with their holder and who entered them, by filter', async () => {
    const middle = await kit.rights(PEOPLE.middle, 'backoffice')
    const read = value(await listFundRedemptions(kit.db, middle, VCE3, { now: NOW }))
    expect(read.next).toMatchObject({ centralisationDate: '2026-12-31', unitsAsked: 50_000 })
    const line = read.items.find((i) => i.id === SEEDED)
    expect(line).toMatchObject({
      holderId: CLIENT_HOLDER,
      shareClassId: VCE3_A,
      holderName: 'Camille Vasseur',
      preparedBy: { name: 'Julien Abadie' },
      estimated: 792_550,
      cutOffDate: '2026-12-31',
    })
    expect(read.counts.to_centralise).toBeGreaterThan(0)
    // Step 3 to come: the valuation day after it, a Friday as VCE 3's NAVs (D3 « 04/12/2026 »).
    expect(read.next.executesAt).toBe('2027-01-01')
    // Past its 5 pm, the day whose requests still wait stays the next to run, until it is.
    const late = value(
      await listFundRedemptions(kit.db, middle, VCE3, {
        now: new Date('2026-12-31T16:30:00Z'),
      }),
    )
    expect(late.next.centralisationDate).toBe('2026-12-31')
    // Only this fund's requests still waiting decide it: neither a cancelled one of an earlier
    // day, nor one still waiting in another fund.
    const strays = await kit.db
      .insert(t.redemptionRequest)
      .values([
        {
          holderId: CLIENT_HOLDER,
          shareClassId: VCE3_A,
          kind: 'units',
          unitsScaled: 1_000,
          status: 'cancelled',
          requestedBy: PEOPLE.client,
          requestedAt: NOW,
          confirmedAt: NOW,
          cancelledAt: NOW,
          cancelledBy: PEOPLE.client,
          cutOffDate: '2026-10-30',
        },
        {
          holderId: CLIENT_HOLDER,
          shareClassId: shareClassId('onevest-scale-up-fund-iv', 'I'),
          kind: 'units',
          unitsScaled: 1_000,
          status: 'requested',
          requestedBy: PEOPLE.client,
          requestedAt: NOW,
          confirmedAt: NOW,
          cutOffDate: '2026-11-30',
        },
      ])
      .returning({ id: t.redemptionRequest.id })
    const strayed = value(await listFundRedemptions(kit.db, middle, VCE3, { now: NOW }))
    for (const stray of strays)
      await kit.db.delete(t.redemptionRequest).where(eq(t.redemptionRequest.id, stray.id))
    expect(strayed.next.centralisationDate).toBe('2026-12-31')
    const awaiting = value(
      await listFundRedemptions(kit.db, middle, VCE3, { now: NOW, filter: 'awaiting' }),
    )
    expect(awaiting.items.every((i) => i.status === 'awaiting_confirmation')).toBe(true)
    expect(awaiting.items.some((i) => i.id === SEEDED)).toBe(false)
    // A filter named after an object's own keys is no filter: the whole list, not a failure.
    const odd = value(
      await listFundRedemptions(kit.db, middle, VCE3, { now: NOW, filter: 'constructor' }),
    )
    expect(odd.items.length).toBe(read.items.length)
    // The middle office's alone.
    for (const [who, audience] of [
      [PEOPLE.compliance, 'backoffice'],
      [PEOPLE.adviser, 'partner'],
      [PEOPLE.client, 'investor'],
    ] as const) {
      expect(
        refusal(await listFundRedemptions(kit.db, await kit.rights(who, audience), VCE3)),
      ).toMatchObject({ status: 404 })
    }
  })

  it('pages its requests 50 at a time, oldest first, each with its run’s dates (D3 v161 16, 17)', async () => {
    const middle = await kit.rights(PEOPLE.middle, 'backoffice')
    const ended = (i: number) => new Date(Date.UTC(2020, 0, 1, 0, i))
    const old = await kit.db
      .insert(t.redemptionRequest)
      .values(
        Array.from({ length: FUND_PAGE + 5 }, (_, i) => ({
          holderId: CLIENT_HOLDER,
          shareClassId: VCE3_A,
          kind: 'units' as const,
          unitsScaled: 1_000,
          status: 'cancelled' as const,
          reference: `RACH-2020-${String(i).padStart(5, '0')}`,
          requestedBy: PEOPLE.client,
          // Entered newest first, to be listed oldest first.
          requestedAt: ended(FUND_PAGE + 5 - i),
          confirmedAt: ended(FUND_PAGE + 5 - i),
          cancelledAt: NOW,
          cancelledBy: PEOPLE.client,
          cutOffDate: '2020-01-31',
        })),
      )
      .returning({ id: t.redemptionRequest.id })
    const [run] = await kit.db
      .insert(t.redemptionRun)
      .values({
        fundId: VCE3,
        centralisationDate: '2033-01-31',
        status: 'executed',
        centralisedAt: new Date('2033-01-31T16:08:00Z'),
        centralisedBy: PEOPLE.middle,
        navDate: '2033-02-04',
        executedAt: new Date('2033-02-07T10:00:00Z'),
        executedBy: PEOPLE.middle,
      })
      .returning({ id: t.redemptionRun.id })
    const [refused] = await kit.db
      .insert(t.redemptionRequest)
      .values({
        holderId: CLIENT_HOLDER,
        shareClassId: VCE3_A,
        kind: 'units',
        unitsScaled: 1_000,
        status: 'not_executed',
        reference: 'RACH-2033-00001',
        requestedBy: PEOPLE.client,
        requestedAt: ended(0),
        confirmedAt: ended(0),
        cutOffDate: '2033-01-31',
        runId: run?.id,
        servedScaled: 0,
        executedAt: new Date('2033-02-07T10:00:00Z'),
      })
      .returning({ id: t.redemptionRequest.id })
    try {
      const first = value(
        await listFundRedemptions(kit.db, middle, VCE3, { now: NOW, filter: 'done' }),
      )
      const total = first.counts.done
      expect(total).toBeGreaterThan(FUND_PAGE)
      expect(first.page).toEqual({
        current: 1,
        pages: Math.ceil(total / FUND_PAGE),
        total,
        size: FUND_PAGE,
      })
      expect(first.items.length).toBe(FUND_PAGE)
      const times = first.items.map((i) => new Date(i.requestedAt).getTime())
      expect(times).toEqual([...times].sort((a, b) => a - b))
      // The oldest is the one its run executed: « Le 07/02/2033 », paid by a month after its NAV.
      expect(first.items[0]).toMatchObject({
        id: refused?.id,
        centralisedAt: new Date('2033-01-31T16:08:00Z'),
        executedAt: new Date('2033-02-07T10:00:00Z'),
        paymentBy: '2033-03-04',
      })
      expect(first.items[1]).toMatchObject({ centralisedAt: null, paymentBy: null })
      const second = value(
        await listFundRedemptions(kit.db, middle, VCE3, { now: NOW, filter: 'done', page: 2 }),
      )
      expect(second.page.current).toBe(2)
      expect(second.items.length).toBe(total - FUND_PAGE)
      expect(second.items.some((i) => first.items.some((f) => f.id === i.id))).toBe(false)
      // A page past the last is the last; a page that is no number, the first.
      const past = value(
        await listFundRedemptions(kit.db, middle, VCE3, { now: NOW, filter: 'done', page: 99 }),
      )
      expect(past.page.current).toBe(second.page.pages)
      const odd = value(
        await listFundRedemptions(kit.db, middle, VCE3, { now: NOW, page: Number.NaN }),
      )
      expect(odd.page.current).toBe(1)
    } finally {
      await kit.db
        .delete(t.redemptionRequest)
        .where(inArray(t.redemptionRequest.id, [...old.map((o) => o.id), refused?.id ?? '']))
      if (run) await kit.db.delete(t.redemptionRun).where(eq(t.redemptionRun.id, run.id))
    }
  })
})
