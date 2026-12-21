import { and, desc, eq } from 'drizzle-orm'
import { afterAll, beforeAll, describe, expect, it } from 'vitest'
import * as t from '../db/schema'
import { timeline } from '../reads'
import { getDashboard } from '../reads/dashboard'
import { holderHistory } from '../reads/history'
import { shareClassId } from '../seed/funds'
import { seedId } from '../seed/ids'
import { readAll } from '../signing/complete'
import { checkConfirmation, consumeCode, requestSignatureCode } from '../signing/service'
import { CLIENT_HOLDER, type Kit, openKit, PEOPLE, refusal, TEST_SECRET, value } from '../test-kit'
import { acceptDeclarations, act, createDraft, DECLARATION_GROUPS, fill, openKid } from './service'

/**
 * What the client does at the signature of an order the adviser prepared, besides signing
 * (INV-52, INV-53; #137): « Demander une modification », which sends the order back to the
 * adviser with a message, and the answers only the holder gives.
 */
let kit: Kit
const VCE3_A = shareClassId('onevest-capital-europe-3', 'A')

beforeAll(async () => {
  kit = await openKit()
}, 180_000)
afterAll(async () => kit?.close())

/** An advised order of client 1, attested by the adviser: it waits on the client's signature. */
async function atSignature(): Promise<string> {
  const draft = value(
    await createDraft(kit.db, await kit.adviser(), {
      holderId: CLIENT_HOLDER,
      shareClassId: VCE3_A,
      amount: 2_000_000,
      entryFeeBp: 200,
    }),
  )
  value(await act(kit.db, await kit.adviser(), draft.id, 'send_to_client'))
  value(
    await fill(kit.db, await kit.client(), draft.id, { answers: { paymentMethod: 'transfer' } }),
  )
  value(await act(kit.db, await kit.client(), draft.id, 'complete'))
  await attest(draft.id)
  return draft.id
}

const attest = async (id: string) =>
  value(
    await act(kit.db, await kit.adviser(), id, 'attest', {
      reportDocumentId: await kit.personalDocument(),
    }),
  )

const lastLine = async (id: string) => {
  const [line] = await kit.db
    .select()
    .from(t.timelineEvent)
    .where(eq(t.timelineEvent.subjectId, id))
    .orderBy(desc(t.timelineEvent.seq))
    .limit(1)
  return line
}

describe('« Demander une modification » (INV-52)', () => {
  it('sends the order back to the adviser with the client’s message, which the adviser is told', async () => {
    const id = await atSignature()
    const asked = value(
      await act(kit.db, await kit.client(), id, 'ask_change', {
        reason: '  Je préfère souscrire 30 000 €.  ',
      }),
    )
    expect(asked.status).toBe('awaiting_adviser')
    expect(asked.ownerRole).toBe('adviser')
    const line = await lastLine(id)
    expect(line?.action).toBe('subscription.ask_change')
    expect(line?.reason).toBe('Je préfère souscrire 30 000 €.')
    expect(line?.actorUserId).toBe(PEOPLE.client)
    expect(line?.onBehalfOfHolderId).toBe(null)
    expect(line?.visibleToClient).toBe('yes')
    const told = await kit.db
      .select({ code: t.notification.code })
      .from(t.notification)
      .where(
        and(eq(t.notification.recipientUserId, PEOPLE.adviser), eq(t.notification.subjectId, id)),
      )
    expect(told.some((n) => n.code === 'OWNER')).toBe(true)
    // The message is for the adviser to read, and the client reads it back, in the order's
    // timeline, in the client's history and in the adviser's « Activité récente ».
    for (const rights of [
      await kit.rights(PEOPLE.adviser, 'partner'),
      await kit.rights(PEOPLE.client, 'investor'),
    ]) {
      const lines = value(await timeline(kit.db, rights, { kind: 'subscription', id }))
      expect(lines.find((l) => l.action === 'subscription.ask_change')?.reason).toBe(
        'Je préfère souscrire 30 000 €.',
      )
    }
    const history = value(
      await holderHistory(kit.db, await kit.rights(PEOPLE.adviser, 'partner'), CLIENT_HOLDER, {
        limit: 100,
      }),
    )
    expect(
      history.items.find((l) => l.action === 'subscription.ask_change' && l.subject.id === id)
        ?.reason,
    ).toBe('Je préfère souscrire 30 000 €.')
    const board = value(
      await getDashboard(kit.db, await kit.rights(PEOPLE.adviser, 'partner'), {
        since: new Date(Date.now() - 3_600_000),
      }),
    )
    expect(
      board.activity.some((a) => a.action === 'subscription.ask_change' && a.subjectId === id),
    ).toBe(true)
    // The adviser changes the order and attests again: it comes back to the signature.
    value(await fill(kit.db, await kit.adviser(), id, { amount: 3_000_000 }))
    expect((await attest(id)).status).toBe('awaiting_signature')
  })

  it('spends a code asked to sign the order before, also one already checked', async () => {
    const id = await atSignature()
    value(await openKid(kit.db, await kit.client(), id, '2026-02'))
    value(await acceptDeclarations(kit.db, await kit.client(), id, DECLARATION_GROUPS))
    value(await readAll(kit.db, await kit.client(), id))
    const client = await kit.client()
    const sent = value(await requestSignatureCode(kit.db, client, id, 'sign', TEST_SECRET))
    const checked = value(
      await checkConfirmation(
        kit.db,
        client,
        id,
        'sign',
        { method: 'email_code', code: sent.code },
        TEST_SECRET,
      ),
    )
    // A second signatory of the holder asked a code too: every signatory's is spent.
    const second = seedId('user', 'lp2-admin')
    await kit.db.insert(t.accessGrant).values({
      userId: second,
      scope: 'holder',
      holderId: CLIENT_HOLDER,
      role: 'signatory',
      startsAt: new Date('2026-01-01'),
    })
    const cosigner = await kit.as(second, 'investor')
    value(await readAll(kit.db, cosigner, id))
    const theirs = value(await requestSignatureCode(kit.db, cosigner, id, 'sign', TEST_SECRET))
    const theirsChecked = value(
      await checkConfirmation(
        kit.db,
        cosigner,
        id,
        'sign',
        { method: 'email_code', code: theirs.code },
        TEST_SECRET,
      ),
    )
    value(await act(kit.db, await kit.client(), id, 'ask_change', { reason: 'Autre montant.' }))
    await expect(
      kit.db.transaction((tx) => consumeCode(tx, checked.codeId, client.now)),
    ).rejects.toThrow()
    await expect(
      kit.db.transaction((tx) => consumeCode(tx, theirsChecked.codeId, cosigner.now)),
    ).rejects.toThrow()
    await kit.db
      .delete(t.accessGrant)
      .where(and(eq(t.accessGrant.userId, second), eq(t.accessGrant.holderId, CLIENT_HOLDER)))
    // Back at the signature, the amount changed and changed back: the code asked before signs
    // nothing.
    value(await fill(kit.db, await kit.adviser(), id, { amount: 3_000_000 }))
    value(await fill(kit.db, await kit.adviser(), id, { amount: 2_000_000 }))
    await attest(id)
    expect(
      refusal(
        await act(kit.db, await kit.client(), id, 'sign', {
          method: 'email_code',
          code: sent.code,
          secret: TEST_SECRET,
          storage: kit.storage,
        }),
      ),
    ).toMatchObject({ status: 400, fields: { code: 'attempts' } })
  })

  it('needs a message, and is the signatory’s alone, on an order the adviser prepared', async () => {
    const id = await atSignature()
    expect(refusal(await act(kit.db, await kit.client(), id, 'ask_change', {}))).toMatchObject({
      status: 400,
      fields: { reason: 'required' },
    })
    expect(
      refusal(await act(kit.db, await kit.client(), id, 'ask_change', { reason: '   ' })),
    ).toMatchObject({ status: 400, fields: { reason: 'required' } })
    expect(
      refusal(
        await act(kit.db, await kit.client(), id, 'ask_change', { reason: 'x'.repeat(1001) }),
      ),
    ).toMatchObject({ status: 400, fields: { reason: 'too_long' } })
    for (const w of [await kit.adviser(), await kit.middle()]) {
      expect(
        refusal(await act(kit.db, w, id, 'ask_change', { reason: 'Pour le client.' })),
      ).toMatchObject({ status: 403 })
    }
    // Not before the adviser attested, nor once asked.
    const early = value(
      await createDraft(kit.db, await kit.adviser(), {
        holderId: CLIENT_HOLDER,
        shareClassId: VCE3_A,
        amount: 2_000_000,
      }),
    )
    value(await act(kit.db, await kit.adviser(), early.id, 'send_to_client'))
    expect(
      refusal(await act(kit.db, await kit.client(), early.id, 'ask_change', { reason: 'Tôt.' })),
    ).toMatchObject({ status: 409, error: 'wrong_status' })
    value(await act(kit.db, await kit.client(), id, 'ask_change', { reason: 'x'.repeat(1000) }))
    expect(
      refusal(await act(kit.db, await kit.client(), id, 'ask_change', { reason: 'Encore.' })),
    ).toMatchObject({ status: 409, error: 'wrong_status' })
    // An order the client opened, still a draft, has no signature to decline (a direct order
    // has no adviser to send it back to: `machine.test.ts`).
    const ownDraft = value(
      await createDraft(kit.db, await kit.client(), {
        holderId: CLIENT_HOLDER,
        shareClassId: VCE3_A,
        amount: 2_000_000,
      }),
    )
    expect(
      refusal(await act(kit.db, await kit.client(), ownDraft.id, 'ask_change', { reason: 'Non.' })),
    ).toMatchObject({ status: 409, error: 'wrong_status' })
  })

  it('holds the adviser’s attestation until the change is answered (D2 v116, PAR-32 state 5)', async () => {
    const adviser = await kit.adviser()
    const attestRefused = async (id: string) =>
      refusal(
        await act(kit.db, adviser, id, 'attest', {
          reportDocumentId: await kit.personalDocument(),
        }),
      )
    const asked = async (id: string) =>
      value(await act(kit.db, await kit.client(), id, 'ask_change', { reason: 'Autre montant.' }))

    // Unchanged, or sent back the same amount and fee: the request still stands.
    const id = await atSignature()
    await asked(id)
    expect(await attestRefused(id)).toMatchObject({
      status: 409,
      error: 'gate',
      gate: 'change_asked',
    })
    value(await fill(kit.db, adviser, id, { amount: 2_000_000, entryFeeBp: 200 }))
    expect(await attestRefused(id)).toMatchObject({ gate: 'change_asked' })
    // A filling that writes the same terms is no answer, although it is the newest line.
    const same = await lastLine(id)
    expect([same?.action, same?.after]).toEqual(['subscription.filled', same?.before])
    // The fee changed: answered, the adviser attests again.
    value(await fill(kit.db, adviser, id, { entryFeeBp: 150 }))
    expect((await attest(id)).status).toBe('awaiting_signature')
    // Asked again after the answer: held again, until the next answer. No fee is 0 %: 0 then
    // none is one change, not two.
    await asked(id)
    expect(await attestRefused(id)).toMatchObject({ gate: 'change_asked' })
    value(await fill(kit.db, adviser, id, { entryFeeBp: 0 }))
    expect((await attest(id)).status).toBe('awaiting_signature')
    await asked(id)
    value(await fill(kit.db, adviser, id, { entryFeeBp: null }))
    expect(await attestRefused(id)).toMatchObject({ gate: 'change_asked' })

    // Answered by sending the order back to the client: once completed again, it is attested
    // unchanged.
    const back = await atSignature()
    await asked(back)
    value(await act(kit.db, adviser, back, 'send_back', { reason: 'Voyons-en ensemble.' }))
    value(await act(kit.db, await kit.client(), back, 'complete'))
    expect((await attest(back)).status).toBe('awaiting_signature')
  })
})

describe('the holder’s own answers at the signature (INV-52, INV-53)', () => {
  const answers = {
    taxRegime: 'no',
    sourceOfFunds: ['savings', 'inheritance_or_gift'],
    sourceOfFundsDetail: 'Donation de mes parents en 2024.',
    solicited: false,
  }

  it('takes them from the holder, as theirs, with nothing of the order changed', async () => {
    const id = await atSignature()
    const after = value(await fill(kit.db, await kit.client(), id, { answers }))
    expect(after.status).toBe('awaiting_signature')
    expect(after.answers).toMatchObject({ ...answers, paymentMethod: 'transfer' })
    expect(after.amount).toBe(2_000_000)
    const line = await lastLine(id)
    expect(line?.action).toBe('subscription.filled')
    expect(line?.actorUserId).toBe(PEOPLE.client)
    expect(line?.onBehalfOfHolderId).toBe(null)
    // One answer at a time, as the portal saves each.
    expect(
      value(await fill(kit.db, await kit.client(), id, { answers: { solicited: true } })).answers,
    ).toMatchObject({ ...answers, solicited: true })
  })

  it('takes the payment method the adviser prepared, under its rules (INV-52, rule 5)', async () => {
    const id = await atSignature()
    const client = await kit.client()
    expect(
      value(await fill(kit.db, client, id, { answers: { paymentMethod: 'direct_debit' } })).answers,
    ).toMatchObject({ paymentMethod: 'direct_debit' })
    expect(
      value(await fill(kit.db, client, id, { answers: { paymentMethod: 'transfer', ...answers } }))
        .answers,
    ).toMatchObject({ paymentMethod: 'transfer', ...answers })
    expect(
      refusal(await fill(kit.db, client, id, { answers: { paymentMethod: 'cheque' } })),
    ).toMatchObject({ status: 400, fields: { paymentMethod: 'unknown' } })
  })

  it('makes a group of declarations to accept again once its answer changes (INV-53)', async () => {
    const id = await atSignature()
    const client = await kit.client()
    value(await fill(kit.db, client, id, { answers }))
    value(await openKid(kit.db, client, id, '2026-02'))
    value(await acceptDeclarations(kit.db, client, id, DECLARATION_GROUPS))
    const groups = async (input: Record<string, unknown>) =>
      value(
        await fill(kit.db, await kit.client(), id, { answers: input }),
      ).declarationsAccepted.map((d) => d.key)
    // The same answer again leaves the groups as they are.
    expect(await groups({ solicited: false })).toEqual([...DECLARATION_GROUPS])
    expect(await groups({ solicited: true })).not.toContain('advice')
    expect(await groups({ taxRegime: 'yes' })).not.toContain('tax')
    expect(await groups({ sourceOfFundsDetail: 'Épargne de vingt ans.' })).not.toContain(
      'source_of_funds',
    )
    value(await acceptDeclarations(kit.db, await kit.client(), id, ['source_of_funds']))
    expect(await groups({ sourceOfFunds: ['savings'] })).toEqual(['risks', 'documents', 'fees'])
    // The method is no part of a declaration.
    value(await acceptDeclarations(kit.db, await kit.client(), id, DECLARATION_GROUPS))
    expect(await groups({ paymentMethod: 'direct_debit' })).toEqual([...DECLARATION_GROUPS])
  })

  it('refuses anything of the order there, and anyone but the holder', async () => {
    const id = await atSignature()
    const client = await kit.client()
    for (const input of [
      { answers: { holdingForm: 'administered_registered' } },
      { answers: { ...answers, reference: 'X' } },
      { answers: { taxRegime: 'yes' }, amount: 1_000_000 },
      { answers: { taxRegime: 'yes' }, entryFeeBp: 0 },
      { answers: { taxRegime: 'yes' }, holdingForm: 'administered_registered' as const },
      { amount: 1_000_000 },
      { answers: {} },
    ]) {
      expect(refusal(await fill(kit.db, client, id, input)), JSON.stringify(input)).toMatchObject({
        status: 409,
        error: 'wrong_status',
      })
    }
    const { taxRegime: _tax, ...others } = answers
    expect(refusal(await fill(kit.db, await kit.adviser(), id, { answers: others }))).toMatchObject(
      { status: 409, error: 'wrong_status' },
    )
    // A member of the holder who may fill but not sign: neither there, nor the tax option ever.
    const preparer = seedId('user', 'lp2-admin')
    await kit.db.insert(t.accessGrant).values({
      userId: preparer,
      scope: 'holder',
      holderId: CLIENT_HOLDER,
      role: 'preparer',
      startsAt: new Date('2026-01-01'),
    })
    const prep = await kit.as(preparer, 'investor')
    expect(refusal(await fill(kit.db, prep, id, { answers: others }))).toMatchObject({
      status: 409,
      error: 'wrong_status',
    })
    expect(refusal(await fill(kit.db, prep, id, { answers: { taxRegime: 'no' } }))).toMatchObject({
      status: 400,
      fields: { taxRegime: 'holder_only' },
    })
    expect(
      refusal(await act(kit.db, prep, id, 'ask_change', { reason: 'Pour le titulaire.' })),
    ).toMatchObject({ status: 403 })
    await kit.db
      .delete(t.accessGrant)
      .where(and(eq(t.accessGrant.userId, preparer), eq(t.accessGrant.holderId, CLIENT_HOLDER)))
    // Once signed, no more.
    value(await openKid(kit.db, client, id, '2026-02'))
    value(await acceptDeclarations(kit.db, client, id, DECLARATION_GROUPS))
    value(await kit.sign(await kit.client(), id))
    expect(refusal(await fill(kit.db, await kit.client(), id, { answers }))).toMatchObject({
      status: 409,
      error: 'wrong_status',
    })
  })

  it('checks each answer, at every status', async () => {
    const id = await atSignature()
    const client = await kit.client()
    expect(
      refusal(
        await fill(kit.db, client, id, {
          answers: {
            taxRegime: 'maybe',
            sourceOfFunds: ['savings', 'lottery'],
            sourceOfFundsDetail: 'x'.repeat(2001),
            solicited: 'no',
          },
        }),
      ),
    ).toMatchObject({
      status: 400,
      fields: {
        taxRegime: 'invalid',
        sourceOfFunds: 'invalid',
        sourceOfFundsDetail: 'invalid',
        solicited: 'invalid',
      },
    })
    expect(
      refusal(
        await fill(kit.db, client, id, { answers: { sourceOfFunds: ['savings', 'savings'] } }),
      ),
    ).toMatchObject({ status: 400, fields: { sourceOfFunds: 'invalid' } })
    expect(
      refusal(await fill(kit.db, client, id, { answers: { sourceOfFunds: 'savings' } })),
    ).toMatchObject({ status: 400, fields: { sourceOfFunds: 'invalid' } })
    expect(
      value(await fill(kit.db, client, id, { answers: { sourceOfFundsDetail: 'x'.repeat(2000) } }))
        .answers,
    ).toMatchObject({ sourceOfFundsDetail: 'x'.repeat(2000) })
    // Before the signature too. The tax option is the holder's alone (INV-52); the adviser and
    // the middle office may enter the others for the holder, who accepts their group.
    const draft = value(
      await createDraft(kit.db, await kit.adviser(), {
        holderId: CLIENT_HOLDER,
        shareClassId: VCE3_A,
        amount: 2_000_000,
      }),
    )
    value(await act(kit.db, await kit.adviser(), draft.id, 'send_to_client'))
    expect(
      refusal(await fill(kit.db, await kit.adviser(), draft.id, { answers: { taxRegime: 'no' } })),
    ).toMatchObject({ status: 400, fields: { taxRegime: 'holder_only' } })
    // The middle office records it from a paper form the holder filled (7.4, rules 1 and 3).
    expect(
      value(await fill(kit.db, await kit.middle(), draft.id, { answers: { taxRegime: 'no' } }))
        .answers,
    ).toMatchObject({ taxRegime: 'no' })
    expect(
      refusal(await fill(kit.db, await kit.adviser(), draft.id, { answers: { solicited: 'oui' } })),
    ).toMatchObject({ status: 400, fields: { solicited: 'invalid' } })
    expect(
      value(
        await fill(kit.db, await kit.adviser(), draft.id, {
          answers: { sourceOfFunds: [], sourceOfFundsDetail: '' },
        }),
      ).answers,
    ).toMatchObject({ sourceOfFunds: [], sourceOfFundsDetail: '' })
    // « À discuter avec le client » is the adviser's flag: the client reads it, never writes it,
    // and her choice stays free (#1243).
    expect(
      value(await fill(kit.db, await kit.adviser(), draft.id, { answers: { taxToDiscuss: true } }))
        .answers,
    ).toMatchObject({ taxToDiscuss: true })
    expect(
      refusal(await fill(kit.db, client, draft.id, { answers: { taxToDiscuss: false } })),
    ).toMatchObject({ status: 400, fields: { taxToDiscuss: 'adviser_only' } })
    expect(
      refusal(
        await fill(kit.db, await kit.adviser(), draft.id, { answers: { taxToDiscuss: 'on' } }),
      ),
    ).toMatchObject({ status: 400, fields: { taxToDiscuss: 'invalid' } })
    expect(
      value(await fill(kit.db, client, draft.id, { answers: { taxRegime: 'yes' } })).answers,
    ).toMatchObject({ taxToDiscuss: true, taxRegime: 'yes' })
  })
})

describe('the amount and the entry fee of an order the adviser prepared (INV-52)', () => {
  it('are read only for the client, at every step, and still the adviser’s and the middle office’s', async () => {
    const draft = value(
      await createDraft(kit.db, await kit.adviser(), {
        holderId: CLIENT_HOLDER,
        shareClassId: VCE3_A,
        amount: 2_000_000,
        entryFeeBp: 200,
      }),
    )
    value(await act(kit.db, await kit.adviser(), draft.id, 'send_to_client'))
    const client = await kit.client()
    expect(refusal(await fill(kit.db, client, draft.id, { amount: 3_000_000 }))).toMatchObject({
      fields: { amount: 'set_by_the_adviser' },
    })
    expect(refusal(await fill(kit.db, client, draft.id, { entryFeeBp: 100 }))).toMatchObject({
      fields: { entryFeeBp: 'set_by_the_adviser' },
    })
    // Nor cleared.
    expect(
      refusal(await fill(kit.db, client, draft.id, { amount: null, entryFeeBp: null })),
    ).toMatchObject({ fields: { amount: 'set_by_the_adviser', entryFeeBp: 'set_by_the_adviser' } })
    const [kept] = await kit.db.select().from(t.subscription).where(eq(t.subscription.id, draft.id))
    expect([kept?.amount, kept?.entryFeeBp]).toEqual([2_000_000, 200])
    // Refused for what it is, before the order's own rules: not « below the minimum ».
    expect(refusal(await fill(kit.db, client, draft.id, { amount: 100 }))).toMatchObject({
      fields: { amount: 'set_by_the_adviser' },
    })
    // The same values, as a screen may send them back, change nothing and pass.
    value(await fill(kit.db, client, draft.id, { amount: 2_000_000, entryFeeBp: 200 }))
    value(await fill(kit.db, await kit.adviser(), draft.id, { amount: 2_500_000 }))
    value(await fill(kit.db, await kit.middle(), draft.id, { entryFeeBp: 150 }))
    // Sent back to the adviser by « Demander une modification »: still the adviser's to change.
    value(await act(kit.db, client, draft.id, 'complete'))
    await attest(draft.id)
    value(await act(kit.db, client, draft.id, 'ask_change', { reason: 'Montant à revoir.' }))
    expect(
      refusal(await fill(kit.db, client, draft.id, { amount: 2_200_000, entryFeeBp: 100 })),
    ).toMatchObject({ fields: { amount: 'set_by_the_adviser', entryFeeBp: 'set_by_the_adviser' } })
    const changed = value(await fill(kit.db, await kit.adviser(), draft.id, { amount: 2_200_000 }))
    expect([changed.amount, changed.entryFeeBp]).toEqual([2_200_000, 150])
  })

  it('leave the amount to an advised client who opens the order alone, never the fee', async () => {
    expect(
      refusal(
        await createDraft(kit.db, await kit.client(), {
          holderId: CLIENT_HOLDER,
          shareClassId: VCE3_A,
          amount: 2_000_000,
          entryFeeBp: 100,
        }),
      ),
    ).toMatchObject({ fields: { entryFeeBp: 'set_by_the_adviser' } })
    // A fee of 0 %, or none, is no fee: nothing is written.
    for (const entryFeeBp of [0, null]) {
      const none = value(
        await createDraft(kit.db, await kit.client(), {
          holderId: CLIENT_HOLDER,
          shareClassId: VCE3_A,
          amount: 2_000_000,
          entryFeeBp,
        }),
      )
      expect(none.entryFeeBp).toBeNull()
    }
    const own = value(
      await createDraft(kit.db, await kit.client(), {
        holderId: CLIENT_HOLDER,
        shareClassId: VCE3_A,
        amount: 2_000_000,
      }),
    )
    expect(own.channel).toBe('advised')
    expect(
      value(await fill(kit.db, await kit.client(), own.id, { amount: 2_500_000 })).amount,
    ).toBe(2_500_000)
    expect(
      refusal(await fill(kit.db, await kit.client(), own.id, { entryFeeBp: 100 })),
    ).toMatchObject({ fields: { entryFeeBp: 'set_by_the_adviser' } })
    // No fee set reads as 0 %, as the screen shows it: sending that back passes, and writes
    // nothing.
    expect(
      value(await fill(kit.db, await kit.client(), own.id, { entryFeeBp: 0 })).entryFeeBp,
    ).toBeNull()
    // Completed, the order is the adviser's: its amount too.
    value(
      await fill(kit.db, await kit.client(), own.id, { answers: { paymentMethod: 'transfer' } }),
    )
    expect(value(await act(kit.db, await kit.client(), own.id, 'complete')).status).toBe(
      'awaiting_adviser',
    )
    expect(
      refusal(await fill(kit.db, await kit.client(), own.id, { amount: 3_000_000 })),
    ).toMatchObject({ fields: { amount: 'set_by_the_adviser' } })
    value(await fill(kit.db, await kit.adviser(), own.id, { amount: 3_000_000 }))
  })

  it('are read only for the client on an order the middle office opened for them', async () => {
    const opened = value(
      await createDraft(kit.db, await kit.middle(), {
        holderId: CLIENT_HOLDER,
        shareClassId: VCE3_A,
        amount: 2_000_000,
      }),
    )
    expect(opened.channel).toBe('advised')
    value(await act(kit.db, await kit.middle(), opened.id, 'send_to_client'))
    expect(
      refusal(await fill(kit.db, await kit.client(), opened.id, { amount: 2_500_000 })),
    ).toMatchObject({ fields: { amount: 'set_by_the_adviser' } })
  })

  it('take back unchanged what the client sends back, and keep the signature', async () => {
    const signed = await kit.advisedToSigned({
      shareClassId: VCE3_A,
      amount: 3_000_000,
      entryFeeBp: 0,
    })
    value(
      await act(kit.db, await kit.middle(), signed.id, 'take_over', {
        to: 'awaiting_investor',
        reason: 'Pièce à revoir',
      }),
    )
    const back = value(
      await fill(kit.db, await kit.client(), signed.id, { amount: 3_000_000, entryFeeBp: null }),
    )
    expect([back.amount, back.entryFeeBp, back.signedAt === null]).toEqual([3_000_000, 0, false])
  })
})
