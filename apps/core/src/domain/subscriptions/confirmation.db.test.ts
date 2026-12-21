import { and, desc, eq } from 'drizzle-orm'
import { afterAll, beforeAll, describe, expect, it } from 'vitest'
import * as t from '../db/schema'
import { getSubscription, listSubscriptions } from '../reads'
import { shareClassId } from '../seed/funds'
import { CLIENT_HOLDER, type Kit, openKit, PEOPLE, refusal, value } from '../test-kit'
import { acceptDeclarations, act, createDraft, fill, GROUP_OF } from './service'

/**
 * « Envoyer pour confirmation » (D2 PAR-33 states 9 and 10, D1 INV-53): the adviser sends the
 * client the answers of a group of declarations they filled for them, to confirm.
 */
let kit: Kit
beforeAll(async () => {
  kit = await openKit()
}, 180_000)
afterAll(async () => kit?.close())

const VCE3_A = shareClassId('onevest-capital-europe-3', 'A')

async function sentToClient(): Promise<string> {
  const draft = value(
    await createDraft(kit.db, await kit.adviser(), {
      holderId: CLIENT_HOLDER,
      shareClassId: VCE3_A,
      amount: 2_000_000,
    }),
  )
  value(await act(kit.db, await kit.adviser(), draft.id, 'send_to_client'))
  return draft.id
}

/** The adviser filling for the client, written on the holder's behalf as the route does. */
const forClient = async () => ({ ...(await kit.adviser()), onBehalfOfHolderId: CLIENT_HOLDER })

const send = async (id: string) => act(kit.db, await kit.adviser(), id, 'send_for_confirmation', {})

const lastLine = async (id: string) => {
  const [line] = await kit.db
    .select()
    .from(t.timelineEvent)
    .where(eq(t.timelineEvent.subjectId, id))
    .orderBy(desc(t.timelineEvent.seq))
    .limit(1)
  return line
}

/** The client's N1 notices of the order, newest first (`send_to_client` gives one too). */
const n1 = (id: string) =>
  kit.db
    .select()
    .from(t.notification)
    .where(
      and(
        eq(t.notification.subjectId, id),
        eq(t.notification.code, 'N1'),
        eq(t.notification.recipientUserId, PEOPLE.client),
      ),
    )
    .orderBy(desc(t.notification.createdAt), desc(t.notification.id))

describe('« Envoyer pour confirmation »', () => {
  it('sends the client what the adviser filled for them, and tells them without an amount', async () => {
    const id = await sentToClient()
    // Nothing filled for the client yet: nothing to confirm.
    expect(refusal(await send(id))).toMatchObject({
      status: 409,
      error: 'gate',
      gate: 'nothing_to_confirm',
    })
    // The client's own answer is theirs: still nothing to confirm.
    value(await fill(kit.db, await kit.client(), id, { answers: { solicited: false } }))
    expect(refusal(await send(id))).toMatchObject({ gate: 'nothing_to_confirm' })

    value(
      await fill(kit.db, await forClient(), id, {
        answers: { sourceOfFunds: ['savings'], sourceOfFundsDetail: 'Épargne salariale.' },
      }),
    )
    const toldBefore = (await n1(id)).length
    const after = value(await send(id))
    expect(after.status).toBe('awaiting_investor')
    const line = await lastLine(id)
    expect([line?.action, line?.after, line?.actorUserId, line?.onBehalfOfHolderId]).toEqual([
      'subscription.sent_for_confirmation',
      { groups: ['source_of_funds'] },
      PEOPLE.adviser,
      null,
    ])
    const told = await n1(id)
    expect(told.length).toBe(toldBefore + 1)
    const notice = told[0]
    expect(notice?.target).toBe(`/subscriptions/${id}/declarations`)
    const [mail] = await kit.db
      .select()
      .from(t.outboxMessage)
      .where(eq(t.outboxMessage.notificationId, notice?.id as string))
    expect(mail?.template).toBe('notice.E5')
    // Foundations 12: no amount, no fund, no document name.
    expect(Object.keys(mail?.params ?? {}).sort()).toEqual(['code', 'locale', 'target'])

    // Once the client accepted the group, it is theirs: nothing more to send.
    value(await acceptDeclarations(kit.db, await kit.client(), id, ['source_of_funds']))
    expect(refusal(await send(id))).toMatchObject({ gate: 'nothing_to_confirm' })
    // The adviser no longer changes it: the client's acceptance would drop unseen (#183).
    expect(
      refusal(await fill(kit.db, await forClient(), id, { answers: { sourceOfFunds: ['other'] } })),
    ).toMatchObject({ status: 409, error: 'gate', gate: 'group_accepted' })
    expect(
      (
        await kit.db.select().from(t.subscription).where(eq(t.subscription.id, id))
      )[0]?.declarationsAccepted.map((d) => d.key),
    ).toEqual(['source_of_funds'])
    // The same answer sent back changes nothing and passes; another group is still the adviser's.
    value(await fill(kit.db, await forClient(), id, { answers: { sourceOfFunds: ['savings'] } }))
    value(await fill(kit.db, await forClient(), id, { answers: { solicited: true } }))
    value(await send(id))
    // Not yet accepted, it is still to confirm: sent again, as a reminder, with its line.
    const remindedBefore = (await n1(id)).length
    value(await send(id))
    expect((await lastLine(id))?.after).toEqual({ groups: [GROUP_OF.solicited] })
    expect((await n1(id)).length).toBe(remindedBefore + 1)
  })

  it('sends only what the adviser filled last, and not what the client confirmed', async () => {
    // The client changed the adviser's answer since: theirs.
    const overwritten = await sentToClient()
    value(
      await fill(kit.db, await forClient(), overwritten, {
        answers: { sourceOfFunds: ['savings'] },
      }),
    )
    value(
      await fill(kit.db, await kit.client(), overwritten, {
        answers: { sourceOfFunds: ['inheritance_or_gift'] },
      }),
    )
    expect(refusal(await send(overwritten))).toMatchObject({ gate: 'nothing_to_confirm' })
    // The middle office filled for the client: not the adviser's to send.
    const byStaff = await sentToClient()
    const middle = { ...(await kit.middle()), onBehalfOfHolderId: CLIENT_HOLDER }
    value(await fill(kit.db, middle, byStaff, { answers: { solicited: true } }))
    expect(refusal(await send(byStaff))).toMatchObject({ gate: 'nothing_to_confirm' })
    // The client accepted the adviser's answer, then changed another answer of the group
    // themselves: the adviser's answer was confirmed.
    const confirmed = await sentToClient()
    value(
      await fill(kit.db, await forClient(), confirmed, { answers: { sourceOfFunds: ['savings'] } }),
    )
    value(await acceptDeclarations(kit.db, await kit.client(), confirmed, ['source_of_funds']))
    value(
      await fill(kit.db, await kit.client(), confirmed, {
        answers: { sourceOfFundsDetail: 'Livret A.' },
      }),
    )
    expect(refusal(await send(confirmed))).toMatchObject({ gate: 'nothing_to_confirm' })
  })

  it('is the adviser’s, on an advised order the client has, and changes nothing else', async () => {
    const id = await sentToClient()
    value(await fill(kit.db, await forClient(), id, { answers: { solicited: true } }))
    for (const w of [await kit.client(), await kit.middle()]) {
      expect(refusal(await act(kit.db, w, id, 'send_for_confirmation', {}))).toMatchObject({
        status: 403,
      })
    }
    // Not on a draft, nor once completed.
    const draft = value(
      await createDraft(kit.db, await kit.adviser(), {
        holderId: CLIENT_HOLDER,
        shareClassId: VCE3_A,
        amount: 2_000_000,
      }),
    )
    expect(refusal(await send(draft.id))).toMatchObject({ status: 409, error: 'wrong_status' })
    value(await fill(kit.db, await kit.client(), id, { answers: { paymentMethod: 'transfer' } }))
    value(await act(kit.db, await kit.client(), id, 'complete'))
    expect(refusal(await send(id))).toMatchObject({ status: 409, error: 'wrong_status' })
  })

  it('tells the adviser whether the evidence of the origin of the funds will be asked', async () => {
    const id = await sentToClient()
    const shown = async () =>
      value(await getSubscription(kit.db, (await kit.adviser()).rights, id)).sourceOfFundsEvidence
    expect(await shown()).toEqual({ asked: false, threshold: 10_000_000 })
    // The client reads it too (#240); the staff read the order's items themselves.
    const client = value(await getSubscription(kit.db, (await kit.client()).rights, id))
    expect(client.sourceOfFundsEvidence).toEqual({ asked: false, threshold: 10_000_000 })
    const staff = value(await getSubscription(kit.db, (await kit.middle()).rights, id))
    expect('sourceOfFundsEvidence' in staff).toBe(false)
    // The threshold is compliance's parameter (BO-94), read as it stands.
    await kit.db
      .insert(t.parameter)
      .values({ key: 'compliance.funds_origin_threshold', value: 1_500_000 })
    try {
      expect(await shown()).toEqual({ asked: true, threshold: 1_500_000 })
    } finally {
      await kit.db
        .delete(t.parameter)
        .where(eq(t.parameter.key, 'compliance.funds_origin_threshold'))
    }
    // Enhanced vigilance asks it too, whatever the amount (INV-53 rule 2): the adviser already
    // reads the item it opens (auth ADR, owner #20).
    const [file] = await kit.db
      .select({ id: t.investorFile.id, level: t.investorFile.vigilanceLevel })
      .from(t.investorFile)
      .where(and(eq(t.investorFile.holderId, CLIENT_HOLDER), eq(t.investorFile.isCurrent, 'yes')))
    await kit.db
      .update(t.investorFile)
      .set({ vigilanceLevel: 'enhanced' })
      .where(eq(t.investorFile.id, file?.id as string))
    try {
      expect(await shown()).toEqual({ asked: true, threshold: 10_000_000 })
      // The client too, below the threshold (#240), on the order and on their list.
      const mine = await kit.client()
      expect(value(await getSubscription(kit.db, mine.rights, id)).sourceOfFundsEvidence).toEqual({
        asked: true,
        threshold: 10_000_000,
      })
      const row = value(await listSubscriptions(kit.db, mine.rights, { limit: 100 })).items.find(
        (s) => s.id === id,
      )
      expect(row?.sourceOfFundsEvidence).toEqual({ asked: true, threshold: 10_000_000 })
    } finally {
      await kit.db
        .update(t.investorFile)
        .set({ vigilanceLevel: file?.level ?? null })
        .where(eq(t.investorFile.id, file?.id as string))
    }
    value(await fill(kit.db, await forClient(), id, { amount: 9_999_999 }))
    expect(await shown()).toEqual({ asked: false, threshold: 10_000_000 })
    value(await fill(kit.db, await forClient(), id, { amount: 10_000_000 }))
    expect(await shown()).toEqual({ asked: true, threshold: 10_000_000 })
    // And on the adviser's list, the threshold read once for the page.
    const listed = value(
      await listSubscriptions(kit.db, (await kit.adviser()).rights, { limit: 100 }),
    ).items.find((s) => s.id === id)
    expect(listed?.sourceOfFundsEvidence).toEqual({ asked: true, threshold: 10_000_000 })
    const mine = value(
      await listSubscriptions(kit.db, (await kit.client()).rights, { limit: 100 }),
    ).items.find((s) => s.id === id)
    expect(mine?.sourceOfFundsEvidence).toEqual({ asked: true, threshold: 10_000_000 })
  })
  it('once signed, tells only the item the order holds', async () => {
    const both = async (id: string) =>
      Promise.all(
        [kit.adviser(), kit.client()].map(
          async (who) =>
            value(await getSubscription(kit.db, (await who).rights, id)).sourceOfFundsEvidence,
        ),
      )
    const items = (id: string) =>
      kit.db
        .select({ kind: t.requirement.kind })
        .from(t.requirement)
        .where(eq(t.requirement.subscriptionId, id))
    // Below the threshold, signed: no item. A level raised after the signature (a confirmed
    // screening hit) asks nothing on this order, and is not told (foundations 8.2).
    const below = (await kit.advisedToSigned({ shareClassId: VCE3_A, amount: 2_000_000 })).id
    const [file] = await kit.db
      .select({ id: t.investorFile.id, level: t.investorFile.vigilanceLevel })
      .from(t.investorFile)
      .where(and(eq(t.investorFile.holderId, CLIENT_HOLDER), eq(t.investorFile.isCurrent, 'yes')))
    await kit.db
      .update(t.investorFile)
      .set({ vigilanceLevel: 'enhanced' })
      .where(eq(t.investorFile.id, file?.id as string))
    try {
      expect((await items(below)).some((i) => i.kind === 'funds_origin_evidence')).toBe(false)
      expect(await both(below)).toEqual([
        { asked: false, threshold: 10_000_000 },
        { asked: false, threshold: 10_000_000 },
      ])
    } finally {
      await kit.db
        .update(t.investorFile)
        .set({ vigilanceLevel: file?.level ?? null })
        .where(eq(t.investorFile.id, file?.id as string))
    }
    // At the threshold, signed: the item stays asked though BO-94 raises the threshold after.
    const at = (await kit.advisedToSigned({ shareClassId: VCE3_A, amount: 10_000_000 })).id
    expect((await items(at)).some((i) => i.kind === 'funds_origin_evidence')).toBe(true)
    await kit.db
      .insert(t.parameter)
      .values({ key: 'compliance.funds_origin_threshold', value: 50_000_000 })
    try {
      expect(await both(at)).toEqual([
        { asked: true, threshold: 50_000_000 },
        { asked: true, threshold: 50_000_000 },
      ])
    } finally {
      await kit.db
        .delete(t.parameter)
        .where(eq(t.parameter.key, 'compliance.funds_origin_threshold'))
    }
    // Another order's item, or another item of this order, asks nothing of it.
    await kit.db.insert(t.requirement).values({
      subscriptionId: below,
      kind: 'other_document',
      ruleCode: 'test.other',
      addresseeRole: 'investor',
    })
    expect(await both(below)).toEqual([
      { asked: false, threshold: 10_000_000 },
      { asked: false, threshold: 10_000_000 },
    ])
    // A correction clears the signature (9.4): the item still open is still asked.
    await kit.db
      .update(t.subscription)
      .set({ signedAt: null, amount: 2_000_000 })
      .where(eq(t.subscription.id, at))
    expect(await both(at)).toEqual([
      { asked: true, threshold: 10_000_000 },
      { asked: true, threshold: 10_000_000 },
    ])
    // Waived by compliance, it is no longer asked.
    await kit.db
      .update(t.requirement)
      .set({ status: 'waived', waivedReason: 'test' })
      .where(
        and(eq(t.requirement.subscriptionId, at), eq(t.requirement.kind, 'funds_origin_evidence')),
      )
    expect(await both(at)).toEqual([
      { asked: false, threshold: 10_000_000 },
      { asked: false, threshold: 10_000_000 },
    ])
  })
})
