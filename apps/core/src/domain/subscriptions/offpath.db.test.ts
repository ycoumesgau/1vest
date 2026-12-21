import { and, desc, eq } from 'drizzle-orm'
import { afterAll, beforeAll, describe, expect, it } from 'vitest'
import * as t from '../db/schema'
import { parisDay } from '../documents/received'
import { prepareUpload, registerUpload } from '../documents/service'
import { memoryStorage } from '../documents/storage'
import { centralise } from '../payments/centralisation'
import { simulateIncoming } from '../payments/service'
import { shareClassId } from '../seed/funds'
import { seedId } from '../seed/ids'
import { confirmInformation } from '../signing/complete'
import { CLIENT_HOLDER, type Kit, openKit, PEOPLE, refusal, startLinkTo, value } from '../test-kit'
import { TRANSITIONS } from './machine'
import { PAPER_FILED, PAPER_FORM } from './paper'
import { act, createDraft, createInstitutional, fill } from './service'

/**
 * The actions outside the normal path (foundations 7.4): each one a partner or the back office
 * may take for the holder is written on behalf of the holder (rule 6); the paper form received
 * by post (rule 3), which opens an ELTIF's withdrawal period as a signature does (6.1); and
 * centralisation, which waits for that period to end.
 */
let kit: Kit
const VCE3_A = shareClassId('onevest-capital-europe-3', 'A')
const EPIC_A1 = shareClassId('vyc-onevest-yield-credit', 'A1')
const seen = new Set<string>()

beforeAll(async () => {
  kit = await openKit()
  // INV-03, « Je m'en occupe »: the LP contact prepares the file itself.
  await kit.db.insert(t.accessGrant).values({
    userId: seedId('user', 'lp2-admin'),
    scope: 'client_group',
    clientGroupId: seedId('organisation', 'lp2-group'),
    role: 'preparer',
    startsAt: new Date('2026-01-01'),
  })
}, 180_000)
afterAll(async () => kit?.close())

/** The timeline row of the action, as written. */
async function line(subjectId: string, action: string) {
  const [row] = await kit.db
    .select()
    .from(t.timelineEvent)
    .where(and(eq(t.timelineEvent.subjectId, subjectId), eq(t.timelineEvent.action, action)))
    .orderBy(desc(t.timelineEvent.occurredAt))
    .limit(1)
  return row
}

async function expectOnBehalf(subjectId: string, action: string, row: string, audience: string) {
  const written = await line(subjectId, row)
  expect(typeof written?.onBehalfOfHolderId === 'string', `${action} by ${audience}`).toBe(true)
  seen.add(`${action}:${audience}`)
  return written
}

/** An advised order of client 1 sent to the client. */
async function sentToClient(shareClass = VCE3_A) {
  const draft = value(
    await createDraft(kit.db, await kit.adviser(), {
      holderId: CLIENT_HOLDER,
      shareClassId: shareClass,
      amount: 2_500_000,
      entryFeeBp: 0,
    }),
  )
  value(await act(kit.db, await kit.adviser(), draft.id, 'send_to_client'))
  return draft
}

/** Up to the signature: filled, completed, attested. */
async function toAwaitingSignature(shareClass = VCE3_A) {
  const draft = await sentToClient(shareClass)
  value(
    await fill(kit.db, await kit.client(), draft.id, { answers: { paymentMethod: 'transfer' } }),
  )
  value(await act(kit.db, await kit.client(), draft.id, 'complete'))
  const attested = value(
    await act(kit.db, await kit.adviser(), draft.id, 'attest', {
      reportDocumentId: await kit.personalDocument(),
    }),
  )
  expect(attested.status).toBe('awaiting_signature')
  return attested
}

describe('an action taken for the holder', () => {
  it('is written on behalf of the holder, for each audience the machine allows', async () => {
    // complete, by the adviser and by the middle office
    for (const [audience, writer] of [
      ['partner', kit.adviser],
      ['backoffice', kit.middle],
    ] as const) {
      const draft = await sentToClient()
      value(
        await fill(kit.db, await writer(), draft.id, { answers: { paymentMethod: 'transfer' } }),
      )
      value(await act(kit.db, await writer(), draft.id, 'complete'))
      await expectOnBehalf(draft.id, 'complete', 'subscription.complete', audience)
    }
    // cancel, by the adviser
    const cancelled = await sentToClient()
    value(
      await act(kit.db, await kit.adviser(), cancelled.id, 'cancel', { reason: 'Client absent' }),
    )
    await expectOnBehalf(cancelled.id, 'cancel', 'subscription.cancelled', 'partner')
    // start_kyb, by the middle office for the LP's preparer
    const inst = value(
      await createInstitutional(kit.db, await kit.as(PEOPLE.sales, 'backoffice'), {
        clientGroupId: seedId('organisation', 'lp2-group'),
        fundId: seedId('fund', 'onevest-scale-up-fund-iv'),
        amount: 1_000_000_000,
      }),
    )
    value(
      await act(
        kit.db,
        await kit.as(PEOPLE.sales, 'backoffice'),
        inst.id,
        'invite',
        startLinkTo('contact-hors-parcours'),
      ),
    )
    value(
      await act(
        kit.db,
        await kit.as(seedId('user', 'lp2-admin'), 'investor'),
        inst.id,
        'select_vehicle',
        {
          holderId: seedId('holder', 'lp2-vie'),
          shareClassId: shareClassId('onevest-scale-up-fund-iv', 'I'),
        },
      ),
    )
    const _kyb = value(await act(kit.db, await kit.middle(), inst.id, 'start_kyb'))
    await expectOnBehalf(inst.id, 'start_kyb', 'subscription.start_kyb', 'backoffice')
  })

  it('files the paper form the adviser received, on behalf (#243, D2 PAR-33)', async () => {
    const order = await toAwaitingSignature()
    const w = { ...(await kit.adviser()), onBehalfOfHolderId: CLIENT_HOLDER }
    const pdf = Buffer.from('%PDF-1.7\n% demonstration\n')
    const prepared = value(
      await prepareUpload(kit.db, w, kit.storage, {
        holderId: CLIENT_HOLDER,
        subscriptionId: order.id,
        mimeType: 'application/pdf',
        sizeBytes: pdf.length,
      }),
    )
    await kit.storage.write?.(prepared.key, pdf)
    const form = value(
      await registerUpload(kit.db, w, kit.storage, {
        holderId: CLIENT_HOLDER,
        subscriptionId: order.id,
        key: prepared.key,
        category: PAPER_FORM,
        title: 'Bulletin signé sur papier',
        mimeType: 'application/pdf',
      }),
    )
    value(
      await act(kit.db, await kit.adviser(), order.id, 'file_paper_form', {
        documentId: form.id,
        receivedAt: parisDay(new Date()),
        paperReading: async () => ({ conform: true, fields: {} }),
      }),
    )
    await expectOnBehalf(order.id, 'file_paper_form', PAPER_FILED, 'partner')
  })

  it('records a paper form as signed by post, on behalf, once per scan (7.4, rules 3 and 6)', async () => {
    const order = await toAwaitingSignature()
    const scan = await kit.personalDocument(CLIENT_HOLDER, 'subscription_form')
    // The form's date opens the withdrawal period: never before the order, never in the future.
    for (const receivedAt of [
      new Date(order.createdAt.getTime() - 86_400_000).toISOString(),
      new Date(Date.now() + 86_400_000).toISOString(),
    ]) {
      expect(
        refusal(
          await act(kit.db, await kit.middle(), order.id, 'record_offline_signature', {
            documentId: scan,
            receivedAt,
            reason: 'Bulletin reçu par courrier',
          }),
        ),
      ).toMatchObject({ fields: { receivedAt: 'out_of_range' } })
    }
    const received = new Date()
    const signed = value(
      await act(kit.db, await kit.middle(), order.id, 'record_offline_signature', {
        documentId: scan,
        receivedAt: received.toISOString(),
        reason: 'Bulletin reçu par courrier',
      }),
    )
    expect([signed.status, signed.signedAt?.getTime()]).toEqual([
      'under_review',
      received.getTime(),
    ])
    const written = await expectOnBehalf(
      order.id,
      'record_offline_signature',
      'subscription.signed_offline',
      'backoffice',
    )
    expect(written?.source).toBe('post')
    // A correction sends it back to the signature; the old scan does not cover the new order.
    value(
      await fill(kit.db, await kit.middle(), order.id, {
        amount: 3_000_000,
        reason: 'Montant corrigé sur demande du client',
      }),
    )
    expect(
      refusal(
        await act(kit.db, await kit.middle(), order.id, 'record_offline_signature', {
          documentId: scan,
          reason: 'Même bulletin',
        }),
      ),
    ).toMatchObject({ fields: { documentId: 'already_used' } })
  })
})

describe('an ELTIF signed on paper', () => {
  it('opens the withdrawal period from the form’s date, and centralisation waits for its end', async () => {
    const order = await toAwaitingSignature(EPIC_A1)
    const received = new Date()
    const signed = value(
      await act(kit.db, await kit.middle(), order.id, 'record_offline_signature', {
        documentId: await kit.personalDocument(CLIENT_HOLDER, 'subscription_form'),
        receivedAt: received.toISOString(),
        reason: 'Bulletin reçu par courrier',
      }),
    )
    expect(signed.withdrawalEndsAt?.getTime()).toBe(received.getTime() + 14 * 86_400_000)
    // The holder confirms what the adviser entered for them (BO-21, line 12).
    value(await confirmInformation(kit.db, await kit.client(), order.id))
    value(await kit.check(await kit.middle(), order.id))
    value(await simulateIncoming(kit.db, await kit.middle(), order.id, 'exact'))
    // A published NAV for the cut-off; the demo's own when the class has none yet.
    const [nav] = await kit.db
      .select({ date: t.nav.date })
      .from(t.nav)
      .where(eq(t.nav.shareClassId, EPIC_A1))
      .orderBy(desc(t.nav.date))
      .limit(1)
    const cutOffDate = nav?.date ?? '2026-11-13'
    if (!nav) {
      await kit.db
        .insert(t.nav)
        .values({ shareClassId: EPIC_A1, date: cutOffDate, value: '100.000000', source: 'test' })
    }
    const during = value(
      await centralise(kit.db, await kit.middle(), memoryStorage(), {
        shareClassId: EPIC_A1,
        cutOffDate,
      }),
    )
    expect(during.issued.map((i) => i.subscriptionId).includes(order.id)).toBe(false)
    const after = value(
      await centralise(
        kit.db,
        await kit.as(PEOPLE.middle, 'backoffice', new Date(received.getTime() + 15 * 86_400_000)),
        memoryStorage(),
        { shareClassId: EPIC_A1, cutOffDate },
      ),
    )
    expect(after.issued.map((i) => i.subscriptionId).includes(order.id)).toBe(true)
  })
})

describe('the machine', () => {
  it('has every on-behalf entry held by a case above', () => {
    const declared = Object.entries(TRANSITIONS).flatMap(([action, tr]) =>
      (tr.onBehalf ?? []).map((audience) => `${action}:${audience}`),
    )
    expect(declared.filter((d) => !seen.has(d))).toEqual([])
  })
})
