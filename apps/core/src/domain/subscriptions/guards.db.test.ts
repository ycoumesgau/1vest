import { and, eq } from 'drizzle-orm'
import { afterAll, beforeAll, describe, expect, it } from 'vitest'
import * as t from '../db/schema'
import { decideHit } from '../files/service'
import { signaturesOf } from '../institutional/group'
import { getSubscription, listSubscriptions, timeline } from '../reads'
import { answerRequest } from '../requests/service'
import { shareClassId } from '../seed/funds'
import { seedId } from '../seed/ids'
import { CLIENT_HOLDER, type Kit, openKit, PEOPLE, refusal, value } from '../test-kit'
import { act, createDraft, fill, gatePassed } from './service'

/**
 * The cases the first review of the domain API demonstrated, each held by a test: the gates a
 * take-over cannot pass, a pending match, a reopened review, staff-only lines, drafts, the
 * documents of an answer, a correction after signing, the owner of a take-over, two jointly,
 * and what is written on behalf.
 */
let kit: Kit
const VCE3_A = shareClassId('onevest-capital-europe-3', 'A')
const CLIENT_FILE = seedId('investor_file', 'client-1')

beforeAll(async () => {
  kit = await openKit()
}, 180_000)
afterAll(async () => kit?.close())

const status = async (id: string) =>
  (
    await kit.db
      .select({ status: t.subscription.status })
      .from(t.subscription)
      .where(eq(t.subscription.id, id))
  )[0]?.status

/** A pending possible match on client 1's current file, as a new subscription's run leaves. */
async function pendingHit() {
  const [run] = await kit.db
    .insert(t.screeningRun)
    .values({
      investorFileId: CLIENT_FILE,
      personId: seedId('person', 'client-1'),
      provider: 'test',
      trigger: 'subscription',
      ranAt: new Date(),
      hitCount: 1,
    })
    .returning({ id: t.screeningRun.id })
  const [hit] = await kit.db
    .insert(t.screeningHit)
    .values({
      runId: run?.id as string,
      providerEntityId: 'Q-test',
      name: 'Homonyme',
      scoreBp: 8100,
      topics: ['role.pep'],
    })
    .returning({ id: t.screeningHit.id })
  return hit?.id as string
}

describe('the gates', () => {
  it('lets no take-over force a step past a closed gate', async () => {
    const draft = value(
      await createDraft(kit.db, await kit.adviser(), {
        holderId: CLIENT_HOLDER,
        shareClassId: VCE3_A,
        amount: 2_500_000,
        entryFeeBp: 0,
      }),
    )
    value(await act(kit.db, await kit.adviser(), draft.id, 'send_to_client'))
    value(await act(kit.db, await kit.client(), draft.id, 'complete'))
    value(
      await act(kit.db, await kit.adviser(), draft.id, 'attest', {
        reportDocumentId: await kit.personalDocument(),
      }),
    )
    expect(await status(draft.id)).toBe('awaiting_signature')
    for (const [to, gate] of [
      ['under_review', 'signature'],
      ['approved', 'signature'],
      ['funded', 'signature'],
    ] as const) {
      expect(
        refusal(
          await act(kit.db, await kit.middle(), draft.id, 'take_over', { to, reason: 'Forcer' }),
        ),
        to,
      ).toMatchObject({ error: 'gate', gate })
    }
    const signed = await kit.advisedToSigned({ shareClassId: VCE3_A, amount: 2_500_000 })
    // Signed but not checked: approved needs the middle office's check.
    expect(
      refusal(
        await act(kit.db, await kit.middle(), signed.id, 'take_over', {
          to: 'approved',
          reason: 'Forcer',
        }),
      ),
    ).toMatchObject({ error: 'gate', gate: 'order_check' })
    expect(
      refusal(
        await act(kit.db, await kit.middle(), signed.id, 'take_over', {
          to: 'funded',
          reason: 'Forcer',
        }),
      ),
    ).toMatchObject({ error: 'gate', gate: 'matched_funds' })
  })

  it('holds a retail order on a pending match, and releases it when cleared', async () => {
    const signed = await kit.advisedToSigned({ shareClassId: VCE3_A, amount: 2_500_000 })
    const hit = await pendingHit()
    const checked = value(await kit.check(await kit.middle(), signed.id))
    expect(checked.status).toBe('under_review')
    const sub = (
      await kit.db.select().from(t.subscription).where(eq(t.subscription.id, signed.id))
    )[0]
    expect(await kit.db.transaction((tx) => gatePassed(tx, sub as never, 'investor_file'))).toBe(
      false,
    )
    value(await decideHit(kit.db, await kit.compliance(), hit, 'cleared', 'Homonyme écarté'))
    expect(await status(signed.id)).toBe('approved')
  })

  it('asks two compliance users again after a match confirmed on an approved file', async () => {
    const { approveFile } = await import('../files/service')
    const hit = await pendingHit()
    value(await decideHit(kit.db, await kit.compliance(), hit, 'confirmed', 'Mandat confirmé'))
    const [file] = await kit.db
      .select()
      .from(t.investorFile)
      .where(eq(t.investorFile.id, CLIENT_FILE))
    expect([file?.status, file?.vigilanceLevel, file?.approvedBy]).toEqual([
      'in_review',
      'enhanced',
      null,
    ])
    const first = value(await approveFile(kit.db, await kit.compliance(), CLIENT_FILE))
    expect(first.status).toBe('in_review')
    const second = value(
      await approveFile(kit.db, await kit.as(PEOPLE.compliance2, 'backoffice'), CLIENT_FILE),
    )
    expect([second.status, second.secondLookBy]).toEqual(['approved', PEOPLE.compliance2])

    // The holder reads the file's timeline without the match, its decision or the reopening.
    const lines = value(
      await timeline(kit.db, await kit.rights(PEOPLE.client, 'investor'), {
        kind: 'investor_file',
        id: CLIENT_FILE,
      }),
    )
    const actions = lines.map((l) => l.action)
    for (const hidden of ['screening.confirmed', 'file.vigilance_raised', 'file.review_reopened']) {
      expect(actions.includes(hidden), hidden).toBe(false)
    }
    const staff = value(
      await timeline(kit.db, await kit.rights(PEOPLE.compliance, 'backoffice'), {
        kind: 'investor_file',
        id: CLIENT_FILE,
      }),
    )
    expect(staff.some((l) => l.action === 'file.review_reopened')).toBe(true)
    // Back to the seeded vigilance, for the tests that follow.
    await kit.db
      .update(t.investorFile)
      .set({ vigilanceLevel: 'standard' })
      .where(eq(t.investorFile.id, CLIENT_FILE))
  })
})

describe('drafts, answers and owners', () => {
  it('keeps a draft to its initiator: no read, fill or cancel by the client, no back-office list', async () => {
    const draft = value(
      await createDraft(kit.db, await kit.adviser(), {
        holderId: CLIENT_HOLDER,
        shareClassId: VCE3_A,
        amount: 2_500_000,
        entryFeeBp: 0,
      }),
    )
    const client = await kit.rights(PEOPLE.client, 'investor')
    expect(refusal(await getSubscription(kit.db, client, draft.id))).toMatchObject({ status: 404 })
    expect(refusal(await fill(kit.db, await kit.client(), draft.id, { amount: 1 }))).toMatchObject({
      status: 404,
    })
    expect(
      refusal(await act(kit.db, await kit.client(), draft.id, 'cancel', { reason: 'Non' })),
    ).toMatchObject({ status: 404 })
    const staff = value(
      await listSubscriptions(kit.db, await kit.rights(PEOPLE.middle, 'backoffice'), {
        limit: 100,
      }),
    )
    expect(staff.items.some((s) => s.id === draft.id)).toBe(false)
    expect(
      value(await getSubscription(kit.db, await kit.rights(PEOPLE.adviser, 'partner'), draft.id))
        .id,
    ).toBe(draft.id)
  })

  it('attaches to an answer only the holder’s own documents, and writes on behalf only for the holder', async () => {
    const signed = await kit.advisedToSigned({ shareClassId: VCE3_A, amount: 2_500_000 })
    value(
      await act(kit.db, await kit.middle(), signed.id, 'request_info', {
        subject: 'Précision',
        addressee: 'adviser',
      }),
    )
    const [request] = await kit.db
      .select()
      .from(t.request)
      .where(eq(t.request.subscriptionId, signed.id))
    const other = await kit.personalDocument(seedId('holder', 'lp3-entity'), 'other')
    expect(
      refusal(
        await answerRequest(kit.db, await kit.adviser(), request?.id as string, {
          body: 'Voici',
          documentIds: [other],
        }),
      ),
    ).toMatchObject({ fields: { documentIds: 'unknown' } })
    value(
      await answerRequest(kit.db, await kit.adviser(), request?.id as string, {
        body: 'Voici',
        documentIds: [await kit.personalDocument()],
      }),
    )
    const [line] = await kit.db
      .select()
      .from(t.timelineEvent)
      .where(
        and(
          eq(t.timelineEvent.subjectId, request?.id as string),
          eq(t.timelineEvent.action, 'request.answered'),
        ),
      )
    // Asked of the adviser, answered by the adviser: for itself.
    expect(line?.onBehalfOfHolderId).toBe(null)
    const [complete] = await kit.db
      .select()
      .from(t.timelineEvent)
      .where(
        and(
          eq(t.timelineEvent.subjectId, signed.id),
          eq(t.timelineEvent.action, 'subscription.attest'),
        ),
      )
    expect(complete?.onBehalfOfHolderId).toBe(null)
  })

  it('writes the adviser’s completion on behalf of the holder', async () => {
    const draft = value(
      await createDraft(kit.db, await kit.adviser(), {
        holderId: CLIENT_HOLDER,
        shareClassId: VCE3_A,
        amount: 2_500_000,
        entryFeeBp: 0,
      }),
    )
    value(await act(kit.db, await kit.adviser(), draft.id, 'complete'))
    const [line] = await kit.db
      .select()
      .from(t.timelineEvent)
      .where(
        and(
          eq(t.timelineEvent.subjectId, draft.id),
          eq(t.timelineEvent.action, 'subscription.complete'),
        ),
      )
    expect(line?.onBehalfOfHolderId).toBe(CLIENT_HOLDER)
  })

  it('hands a take-over only to someone who reaches the order', async () => {
    const signed = await kit.advisedToSigned({ shareClassId: VCE3_A, amount: 2_500_000 })
    const stranger = seedId('user', 'lp3-contact')
    expect(
      refusal(
        await act(kit.db, await kit.middle(), signed.id, 'take_over', {
          to: 'under_review',
          ownerUserId: stranger,
          reason: 'Relance',
        }),
      ),
    ).toMatchObject({ fields: { ownerUserId: 'cannot_reach_it' } })
    value(
      await act(kit.db, await kit.middle(), signed.id, 'take_over', {
        to: 'under_review',
        ownerUserId: PEOPLE.adviser,
        reason: 'Relance',
      }),
    )
  })
})

describe('the signature covers the order', () => {
  it('sends a corrected order back to the holder’s signature', async () => {
    const signed = await kit.advisedToSigned({ shareClassId: VCE3_A, amount: 2_500_000 })
    expect(
      refusal(await fill(kit.db, await kit.middle(), signed.id, { amount: 9_000_000 })),
    ).toMatchObject({ fields: { reason: 'required' } })
    const back = value(
      await fill(kit.db, await kit.middle(), signed.id, {
        amount: 9_000_000,
        reason: 'Montant du bulletin papier',
      }),
    )
    expect([back.status, back.signedAt]).toEqual(['awaiting_signature', null])
    expect(refusal(await act(kit.db, await kit.middle(), signed.id, 'check'))).toMatchObject({
      error: 'wrong_status',
    })
    // The holder signs the corrected order; the gate passes on the new signature.
    const resigned = value(await kit.sign(await kit.client(), signed.id))
    expect(resigned.status).toBe('under_review')
    expect(value(await kit.check(await kit.middle(), signed.id)).status).toBe('approved')
  })

  it('keeps two jointly at two signatures, even with one signatory', async () => {
    const holderId = seedId('holder', 'lp2-vie')
    await kit.db
      .update(t.holder)
      .set({ signatureRule: 'two_of_n', signatureLimit: null })
      .where(eq(t.holder.id, holderId))
    const [sub] = await kit.db
      .insert(t.subscription)
      .values({
        reference: 'T-TWO',
        holderId,
        fundId: seedId('fund', 'onevest-scale-up-fund-iv'),
        shareClassId: shareClassId('onevest-scale-up-fund-iv', 'I'),
        channel: 'institutional',
        status: 'compliance_approved',
        ownerRole: 'lp_signatory',
        amount: 100_000_000,
        initiatorUserId: PEOPLE.sales,
      })
      .returning()
    await kit.db.insert(t.signature).values({
      subscriptionId: sub?.id as string,
      subject: 'subscription_form',
      signatoryUserId: seedId('user', 'lp2-signatory-1'),
      method: 'email_code',
      documentFingerprint: 'x',
      signedAt: new Date(),
    })
    // Only one signatory holds the role now.
    await kit.db
      .update(t.accessGrant)
      .set({ revokedAt: new Date() })
      .where(eq(t.accessGrant.userId, seedId('user', 'lp2-signatory-2')))
    expect(await kit.db.transaction((tx) => gatePassed(tx, sub as never, 'signature'))).toBe(false)
  })

  it('counts the signatories the rule names, the gate and the count alike ((suite) v31 14)', async () => {
    const holderId = seedId('holder', 'lp2-vie')
    const one = seedId('user', 'lp2-signatory-1')
    const two = seedId('user', 'lp2-signatory-2')
    // Each signatory's own person, as an account created by sign-up holds one.
    const persons = await kit.db
      .insert(t.person)
      .values([
        { firstNames: 'Signataire', lastName: 'Un' },
        { firstNames: 'Signataire', lastName: 'Deux' },
      ])
      .returning({ id: t.person.id })
    await kit.db.update(t.appUser).set({ personId: persons[0]?.id }).where(eq(t.appUser.id, one))
    await kit.db.update(t.appUser).set({ personId: persons[1]?.id }).where(eq(t.appUser.id, two))
    await kit.db.update(t.accessGrant).set({ revokedAt: null }).where(eq(t.accessGrant.userId, two))
    const second = persons[1]?.id as string
    let n = 0
    /** The gate's answer and the commitment's count, on one rule and the signatures given. */
    const run = async (
      rule: {
        signatureRule: 'one_of_n' | 'two_of_n' | 'delegation'
        signatureLimit: number | null
      },
      signers: string[],
    ) => {
      await kit.db
        .update(t.holder)
        .set({ ...rule, signatureRulePeople: [second] })
        .where(eq(t.holder.id, holderId))
      n += 1
      const [sub] = await kit.db
        .insert(t.subscription)
        .values({
          reference: `T-NAMED-${n}`,
          holderId,
          fundId: seedId('fund', 'onevest-scale-up-fund-iv'),
          shareClassId: shareClassId('onevest-scale-up-fund-iv', 'I'),
          channel: 'institutional',
          status: 'compliance_approved',
          ownerRole: 'lp_signatory',
          amount: 100_000_000,
          initiatorUserId: PEOPLE.sales,
        })
        .returning()
      for (const userId of signers)
        await kit.db.insert(t.signature).values({
          subscriptionId: sub?.id as string,
          subject: 'subscription_form',
          signatoryUserId: userId,
          method: 'email_code',
          documentFingerprint: 'x',
          signedAt: new Date(),
        })
      const gate = await kit.db.transaction((tx) => gatePassed(tx, sub as never, 'signature'))
      const count = await signaturesOf(kit.db, sub as never, one, new Date())
      return { gate, needed: count.needed, done: count.done, youLeft: count.youLeft }
    }
    // One alone, the second named: the first's signature does not count, and is not « yours » owed.
    expect(await run({ signatureRule: 'one_of_n', signatureLimit: null }, [one])).toEqual({
      gate: false,
      needed: 1,
      done: 0,
      youLeft: false,
    })
    expect(await run({ signatureRule: 'one_of_n', signatureLimit: null }, [two])).toMatchObject({
      gate: true,
      done: 1,
    })
    // The delegate alone up to the limit; another signatory alone does not sign.
    const within = { signatureRule: 'delegation' as const, signatureLimit: 200_000_000 }
    expect(await run(within, [one])).toMatchObject({ gate: false, needed: 1, done: 0 })
    expect(await run(within, [two])).toMatchObject({ gate: true, needed: 1, done: 1 })
    // Above its limit, the delegation does not suffice: two of the entity's signatories (14 b).
    const above = { signatureRule: 'delegation' as const, signatureLimit: 50_000_000 }
    expect(await run(above, [two])).toMatchObject({ gate: false, needed: 2, done: 1 })
    expect(await run(above, [one, two])).toEqual({ gate: true, needed: 2, done: 2, youLeft: false })
  })
})
