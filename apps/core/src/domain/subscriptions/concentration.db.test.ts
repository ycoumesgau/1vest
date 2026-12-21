import { and, eq } from 'drizzle-orm'
import { afterAll, beforeAll, describe, expect, it } from 'vitest'
import * as t from '../db/schema'
import { updateParameter } from '../parameters/service'
import { getSubscription, timeline } from '../reads'
import { shareClassId } from '../seed/funds'
import { seedId } from '../seed/ids'
import { confirmInformation, readAll } from '../signing/complete'
import { requestSignatureCode } from '../signing/service'
import { CLIENT_HOLDER, type Kit, openKit, PEOPLE, refusal, TEST_SECRET, value } from '../test-kit'
import { type CheckLine, getChecks } from './checks'
import {
  acceptConcentration,
  CONCENTRATION_ACCEPTED,
  CONCENTRATION_PARAMETER,
} from './concentration'
import { acceptDeclarations, act, createDraft, DECLARATION_GROUPS, fill, openKid } from './service'

/**
 * INV-52, rule 7: the concentration alert, accepted by the holder for the amount they read,
 * before core lets them sign; read by the subscription (the gauge) and by BO-21's line 10. And
 * the order's next dealing, from its fund's rule (INV-52, `order.cut_off`).
 */
let kit: Kit
const VCE3_A = shareClassId('onevest-capital-europe-3', 'A')
const EPIC_A1 = shareClassId('vyc-onevest-yield-credit', 'A1')
const VCE3 = seedId('fund', 'onevest-capital-europe-3')

beforeAll(async () => {
  kit = await openKit()
}, 180_000)
afterAll(async () => kit?.close())

/** An advised order of client 1 ready for the client's signature, every step but the alert. */
async function toSignature(amount: number, shareClass = VCE3_A) {
  const draft = value(
    await createDraft(kit.db, await kit.adviser(), {
      holderId: CLIENT_HOLDER,
      shareClassId: shareClass,
      amount,
      entryFeeBp: 0,
    }),
  )
  value(await act(kit.db, await kit.adviser(), draft.id, 'send_to_client'))
  value(
    await fill(kit.db, await kit.client(), draft.id, { answers: { paymentMethod: 'transfer' } }),
  )
  value(await act(kit.db, await kit.client(), draft.id, 'complete'))
  value(
    await act(kit.db, await kit.adviser(), draft.id, 'attest', {
      reportDocumentId: await kit.personalDocument(),
    }),
  )
  value(await openKid(kit.db, await kit.client(), draft.id, '2026-02'))
  value(await acceptDeclarations(kit.db, await kit.client(), draft.id, DECLARATION_GROUPS))
  value(await confirmInformation(kit.db, await kit.client(), draft.id))
  value(await readAll(kit.db, await kit.client(), draft.id))
  return draft.id
}

/** Client 1's current block of financial situation (INV-43). */
async function wealthBlock() {
  const [row] = await kit.db
    .select({ block: t.fileBlock })
    .from(t.fileBlock)
    .innerJoin(t.investorFile, eq(t.investorFile.id, t.fileBlock.investorFileId))
    .where(
      and(
        eq(t.investorFile.holderId, CLIENT_HOLDER),
        eq(t.investorFile.isCurrent, 'yes'),
        eq(t.fileBlock.kind, 'wealth_and_source_of_funds'),
      ),
    )
  return row?.block as typeof t.fileBlock.$inferSelect
}

const view = async (id: string, who = kit.client) =>
  value(await getSubscription(kit.db, (await who()).rights, id))
const line10 = async (id: string) =>
  value(await getChecks(kit.db, (await kit.middle()).rights, id)).lines.find(
    (l) => l.n === 10,
  ) as CheckLine

describe('the concentration alert (INV-52, rule 7)', () => {
  it('is read with the order: the threshold, the top of the band and when it was declared', async () => {
    const id = await toSignature(15_000_000)
    const read = await view(id)
    expect(read.concentration).toMatchObject({
      threshold: 10,
      band: '300k_to_1m',
      base: 100_000_000,
      over: true,
      accepted: null,
    })
    expect(typeof read.concentration?.declaredAt).toBe('string')
    // The adviser reads it too (PAR-31); an order under the threshold raises none.
    expect((await view(id, kit.adviser)).concentration?.over).toBe(true)
    expect((await view(await toSignature(3_000_000))).concentration).toMatchObject({
      over: false,
      accepted: null,
    })
  })

  it('names the band to whoever reads the file only', async () => {
    const id = await toSignature(15_000_000)
    // Sales read the order, not the holder's file: whether it is over, not the band.
    const sales = (await view(id, () => kit.as(PEOPLE.sales, 'backoffice'))).concentration
    expect(sales).toMatchObject({ over: true, band: null, base: null, declaredAt: null })
    expect((await view(id, kit.middle)).concentration?.band).toBe('300k_to_1m')
  })

  it('never lets a reader who does not read the file work the band out', async () => {
    const id = await toSignature(15_000_000)
    value(await acceptConcentration(kit.db, await kit.client(), id, 15_000_000))
    const sales = await kit.as(PEOPLE.sales, 'backoffice')
    // The history line names the amount; its basis is core's own and is served to no one.
    for (const who of [sales, await kit.client(), await kit.middle()]) {
      const lines = value(await timeline(kit.db, who.rights, { kind: 'subscription', id }))
      const accepted = lines.find((l) => l.action === CONCENTRATION_ACCEPTED)
      expect(accepted?.after).toEqual({ amount: 15_000_000 })
    }
    // BO-21's lines 10 and 11: the result and the amount, not the band nor its bounds.
    const shown = value(await getChecks(kit.db, sales.rights, id)).lines.filter(
      (l) => l.n === 10 || l.n === 11,
    )
    for (const l of shown) expect(['band' in l.params, 'base' in l.params]).toEqual([false, false])
    expect((await line10(id)).params).toMatchObject({ band: '300k_to_1m', base: '100000000' })
  })

  it('is refused when the threshold or the top shown is no longer the alert', async () => {
    const id = await toSignature(15_000_000)
    for (const shown of [{ threshold: 9 }, { base: 30_000_000 }]) {
      expect(
        refusal(await acceptConcentration(kit.db, await kit.client(), id, 15_000_000, shown)),
      ).toMatchObject({ fields: { concentration: 'changed' } })
    }
    const done = value(
      await acceptConcentration(kit.db, await kit.client(), id, 15_000_000, {
        threshold: 10,
        base: 100_000_000,
      }),
    )
    expect(done.accepted?.amount).toBe(15_000_000)
  })

  it('raises no alert at the threshold itself, and one a cent above it', async () => {
    // 10 % of a top of 1,000,000 €: 100,000 €, at the threshold and not above it.
    const at = await toSignature(10_000_000)
    expect((await view(at)).concentration?.over).toBe(false)
    value(await requestSignatureCode(kit.db, await kit.client(), at, 'sign', TEST_SECRET))
    const above = await toSignature(10_000_001)
    expect((await view(above)).concentration?.over).toBe(true)
    expect(
      refusal(await requestSignatureCode(kit.db, await kit.client(), above, 'sign', TEST_SECRET)),
    ).toMatchObject({ fields: { concentration: 'not_accepted' } })
  })

  it('writes one line for one acceptance, however often it is sent', async () => {
    const id = await toSignature(15_000_000)
    const first = value(await acceptConcentration(kit.db, await kit.client(), id, 15_000_000))
    const again = value(await acceptConcentration(kit.db, await kit.client(), id, 15_000_000))
    expect(again.accepted?.at).toBe(first.accepted?.at)
    const lines = await kit.db
      .select({ seq: t.timelineEvent.seq })
      .from(t.timelineEvent)
      .where(
        and(eq(t.timelineEvent.subjectId, id), eq(t.timelineEvent.action, CONCENTRATION_ACCEPTED)),
      )
    expect(lines).toHaveLength(1)
  })

  it('holds the code and the signature until the holder accepts it for the amount', async () => {
    const id = await toSignature(15_000_000)
    expect(
      refusal(await requestSignatureCode(kit.db, await kit.client(), id, 'sign', TEST_SECRET)),
    ).toMatchObject({ status: 400, fields: { concentration: 'not_accepted' } })
    // Accepted for another amount than the order's: refused, the amount changed under the screen.
    expect(
      refusal(await acceptConcentration(kit.db, await kit.client(), id, 14_000_000)),
    ).toMatchObject({ fields: { amount: 'changed' } })
    const accepted = value(await acceptConcentration(kit.db, await kit.client(), id, 15_000_000))
    expect(accepted.accepted).toMatchObject({ amount: 15_000_000 })
    expect((await view(id)).concentration?.accepted?.amount).toBe(15_000_000)
    // A line of the history every party reads, not staff only.
    const [event] = await kit.db
      .select({ visible: t.timelineEvent.visibleToClient })
      .from(t.timelineEvent)
      .where(
        and(eq(t.timelineEvent.subjectId, id), eq(t.timelineEvent.action, CONCENTRATION_ACCEPTED)),
      )
    expect(event?.visible).toBe('yes')
    const sent = value(
      await requestSignatureCode(kit.db, await kit.client(), id, 'sign', TEST_SECRET),
    )
    const signing = {
      method: 'email_code' as const,
      code: sent.code,
      secret: TEST_SECRET,
      storage: kit.storage,
    }
    // The threshold lowered once the code is sent: the acceptance answered another alert, and
    // the signature itself is refused.
    const admin = await kit.as(PEOPLE.admin, 'backoffice')
    value(await updateParameter(kit.db, admin, CONCENTRATION_PARAMETER, 9))
    try {
      expect(refusal(await act(kit.db, await kit.client(), id, 'sign', signing))).toMatchObject({
        fields: { concentration: 'not_accepted' },
      })
    } finally {
      value(await updateParameter(kit.db, admin, CONCENTRATION_PARAMETER, 10))
    }
    const signed = value(await act(kit.db, await kit.client(), id, 'sign', signing))
    expect(signed.status).toBe('under_review')
    expect((await line10(id)).code).toBe('accepted')
    // Signed: nothing more to accept.
    expect(
      refusal(await acceptConcentration(kit.db, await kit.client(), id, 15_000_000)),
    ).toMatchObject({ error: 'wrong_status' })
  })

  it('is asked again once the amount changes, and is the holder’s alone', async () => {
    const id = await toSignature(15_000_000)
    for (const who of [kit.adviser, kit.middle]) {
      expect((await acceptConcentration(kit.db, await who(), id, 15_000_000)).ok).toBe(false)
    }
    value(await acceptConcentration(kit.db, await kit.client(), id, 15_000_000))
    // The adviser takes the order back and raises the amount: the acceptance answered another.
    value(await act(kit.db, await kit.client(), id, 'ask_change', { reason: 'Montant revu' }))
    value(await fill(kit.db, await kit.adviser(), id, { amount: 16_000_000 }))
    expect((await view(id)).concentration).toMatchObject({ over: true, accepted: null })
    // An amount that raises no alert has nothing to accept, once back with the client.
    value(await fill(kit.db, await kit.adviser(), id, { amount: 3_000_000 }))
    value(await act(kit.db, await kit.adviser(), id, 'send_back', { reason: 'Montant revu' }))
    expect(
      refusal(await acceptConcentration(kit.db, await kit.client(), id, 3_000_000)),
    ).toMatchObject({ fields: { concentration: 'not_over' } })
    expect(
      refusal(await acceptConcentration(kit.db, await kit.client(), id, undefined)),
    ).toMatchObject({ fields: { amount: 'required' } })
  })

  it('covers the band declared, and on a signed order the amount it signed', async () => {
    const id = await toSignature(15_000_000)
    value(await acceptConcentration(kit.db, await kit.client(), id, 15_000_000))
    // The holder declares a lower band: still over, on another top, and asked again.
    const [wealth] = await kit.db
      .select({ block: t.fileBlock })
      .from(t.fileBlock)
      .innerJoin(t.investorFile, eq(t.investorFile.id, t.fileBlock.investorFileId))
      .where(
        and(
          eq(t.investorFile.holderId, CLIENT_HOLDER),
          eq(t.investorFile.isCurrent, 'yes'),
          eq(t.fileBlock.kind, 'wealth_and_source_of_funds'),
        ),
      )
    const block = wealth?.block as typeof t.fileBlock.$inferSelect
    await kit.db
      .update(t.fileBlock)
      .set({ data: { ...block.data, financialAssetsBand: '100k_to_300k' } })
      .where(eq(t.fileBlock.id, block.id))
    try {
      expect((await view(id)).concentration).toMatchObject({
        base: 30_000_000,
        over: true,
        accepted: null,
      })
    } finally {
      await kit.db.update(t.fileBlock).set({ data: block.data }).where(eq(t.fileBlock.id, block.id))
    }
    // Accepted at 15,000 €, lowered to 3,000 € and signed under the threshold: a lower threshold
    // later puts it over, and the acceptance of another amount covers nothing.
    value(await act(kit.db, await kit.client(), id, 'ask_change', { reason: 'Montant revu' }))
    value(await fill(kit.db, await kit.adviser(), id, { amount: 3_000_000 }))
    value(
      await act(kit.db, await kit.adviser(), id, 'attest', {
        reportDocumentId: await kit.personalDocument(),
      }),
    )
    value(await kit.sign(await kit.client(), id))
    expect((await line10(id)).code).toBe('under')
    const admin = await kit.as(PEOPLE.admin, 'backoffice')
    value(await updateParameter(kit.db, admin, CONCENTRATION_PARAMETER, 2))
    try {
      expect(await line10(id)).toMatchObject({ result: 'look', code: 'not_accepted' })
    } finally {
      value(await updateParameter(kit.db, admin, CONCENTRATION_PARAMETER, 10))
    }
  })

  it('stays accepted on a signed order for the amount it signed, as line 10 reads it', async () => {
    const id = await toSignature(15_000_000)
    value(await acceptConcentration(kit.db, await kit.client(), id, 15_000_000))
    value(await kit.sign(await kit.client(), id))
    const wealth = await wealthBlock()
    await kit.db
      .update(t.fileBlock)
      .set({ data: { ...wealth.data, financialAssetsBand: '100k_to_300k' } })
      .where(eq(t.fileBlock.id, wealth.id))
    try {
      expect((await view(id)).concentration).toMatchObject({
        base: 30_000_000,
        accepted: { amount: 15_000_000 },
      })
      expect((await line10(id)).code).toBe('accepted')
    } finally {
      await kit.db
        .update(t.fileBlock)
        .set({ data: wealth.data })
        .where(eq(t.fileBlock.id, wealth.id))
    }
  })

  it('is accepted on the client’s own draft too, before any signature', async () => {
    const draft = value(
      await createDraft(kit.db, await kit.client(), {
        holderId: CLIENT_HOLDER,
        shareClassId: VCE3_A,
        amount: 15_000_000,
      }),
    )
    expect(draft.status).toBe('draft')
    value(await acceptConcentration(kit.db, await kit.client(), draft.id, 15_000_000))
    expect((await view(draft.id)).concentration?.accepted?.amount).toBe(15_000_000)
  })

  it('is the paper form’s own warning on an order signed on paper', async () => {
    const draft = value(
      await createDraft(kit.db, await kit.adviser(), {
        holderId: CLIENT_HOLDER,
        shareClassId: VCE3_A,
        amount: 15_000_000,
        entryFeeBp: 0,
      }),
    )
    value(await act(kit.db, await kit.adviser(), draft.id, 'send_to_client'))
    value(
      await fill(kit.db, await kit.client(), draft.id, { answers: { paymentMethod: 'transfer' } }),
    )
    value(await act(kit.db, await kit.client(), draft.id, 'complete'))
    value(
      await act(kit.db, await kit.adviser(), draft.id, 'attest', {
        reportDocumentId: await kit.personalDocument(),
      }),
    )
    value(
      await act(kit.db, await kit.middle(), draft.id, 'record_offline_signature', {
        documentId: await kit.personalDocument(CLIENT_HOLDER, 'subscription_form'),
        reason: 'Bulletin reçu par courrier',
      }),
    )
    expect(await line10(draft.id)).toMatchObject({ result: 'look', code: 'paper' })
  })
})

describe('the next dealing of an order (INV-52, `order.cut_off`)', () => {
  it('is VCE 3’s Thursday at noon, Paris time, and none for a fund with no rule', async () => {
    const read = await view(await toSignature(3_000_000))
    expect(read.dealing?.rule).toEqual({ weekday: 4, time: '12:00', timeZone: 'Europe/Paris' })
    expect(new Date(read.dealing?.cutOff as string).getTime()).toBeGreaterThan(Date.now() - 1_000)
    const vyc = await view(await toSignature(3_000_000, EPIC_A1))
    expect(vyc.dealing).toBeNull()
    const checks = value(await getChecks(kit.db, (await kit.middle()).rights, vyc.id as string))
    const line3 = checks.lines.find((l) => l.n === 3) as CheckLine
    expect([line3.result, line3.code, line3.params.nextDealing]).toEqual([
      'ok',
      'open_no_rule',
      undefined,
    ])
  })

  it('is none for a fund closed or past its subscription period, as line 3 reads it', async () => {
    const id = await toSignature(3_000_000)
    const [fund] = await kit.db.select().from(t.fund).where(eq(t.fund.id, VCE3))
    const closings = [
      { status: 'closed' as const },
      { dealingCalendar: { ...fund?.dealingCalendar, subscriptionEnd: '2026-01-31' } },
    ]
    for (const change of closings) {
      await kit.db.update(t.fund).set(change).where(eq(t.fund.id, VCE3))
      try {
        expect((await view(id)).dealing).toBeNull()
      } finally {
        await kit.db
          .update(t.fund)
          .set({ status: fund?.status, dealingCalendar: fund?.dealingCalendar })
          .where(eq(t.fund.id, VCE3))
      }
    }
    expect((await view(id)).dealing).not.toBeNull()
  })

  it('is none once the order ends', async () => {
    const id = await toSignature(3_000_000)
    expect((await view(id)).dealing).not.toBeNull()
    value(await act(kit.db, await kit.client(), id, 'cancel', { reason: 'Projet reporté' }))
    expect((await view(id)).dealing).toBeNull()
  })
})
