import { randomUUID } from 'node:crypto'
import { and, desc, eq } from 'drizzle-orm'
import { afterAll, beforeAll, describe, expect, it } from 'vitest'
import * as t from '../db/schema'
import {
  INSTITUTIONAL_DECLARATION_GROUPS,
  INSTITUTIONAL_DECLARATIONS_VERSION,
} from '../institutional/commitment'
import { debitLimit, methodOf } from '../payments/debit'
import { mandateInForce } from '../payments/mandate'
import { getRequest, getSubscription } from '../reads'
import { answerRequest } from '../requests/service'
import { shareClassId } from '../seed/funds'
import { requestSignatureCode } from '../signing/service'
import {
  endPaperRequests,
  PAPER_FORM,
  PAPER_MANDATE,
  RECORD_PAPER_TASK,
} from '../subscriptions/paper'
import { ReadingUnavailable, readForFiling } from '../subscriptions/paper-reading'
import {
  acceptDeclarations,
  act,
  availableActions,
  createDraft,
  fill,
  type Subscription,
} from '../subscriptions/service'
import { CLIENT_HOLDER, type Kit, openKit, PEOPLE, refusal, TEST_SECRET, value } from '../test-kit'
import { record, type Writer } from '../write'
import { parisDay } from './received'
import { deleteDocument, type RegisterInput, registerUpload } from './service'

/**
 * « Déposer un bulletin signé sur papier » (#243, D2 PAR-33, D1 6.94, D3 BO-21): the adviser
 * uploads the form the client signed by hand, and the paper mandate of an order paid by direct
 * debit, then files them; the middle office gets a task and records the signature from the scans
 * filed. Until then the client has nothing left to do online.
 */
let kit: Kit
beforeAll(async () => {
  kit = await openKit()
}, 180_000)
afterAll(async () => kit?.close())

const PDF = Buffer.from('%PDF-1.7\n% demonstration\n')
/** The orders are attested today: a form arrives today at the earliest. */
const TODAY = parisDay(new Date())

/** An advised order of client 1, attested by the adviser: « À signer ». */
async function toSign(answers?: Record<string, unknown>): Promise<string> {
  const draft = value(
    await createDraft(kit.db, await kit.adviser(), {
      holderId: CLIENT_HOLDER,
      shareClassId: shareClassId('onevest-capital-europe-3', 'A'),
      amount: 2_000_000,
      entryFeeBp: 0,
    }),
  )
  value(await act(kit.db, await kit.adviser(), draft.id, 'send_to_client'))
  if (answers) value(await fill(kit.db, await kit.client(), draft.id, { answers }))
  value(await act(kit.db, await kit.client(), draft.id, 'complete'))
  value(
    await act(kit.db, await kit.adviser(), draft.id, 'attest', {
      reportDocumentId: await kit.personalDocument(),
    }),
  )
  return draft.id
}

const adviser = async () => ({ ...(await kit.adviser()), onBehalfOfHolderId: CLIENT_HOLDER })

async function upload(w: Writer, input: Partial<RegisterInput>) {
  // Written to the storage as a signed URL would: the day's cap of uploads (demo guards) is
  // `caps.db.test.ts`'s, and this file's adviser uploads more scans than an account may in a day.
  const key = `holders/${CLIENT_HOLDER}/${randomUUID()}`
  await kit.storage.write?.(key, PDF)
  return registerUpload(kit.db, w, kit.storage, {
    holderId: CLIENT_HOLDER,
    key,
    category: PAPER_FORM,
    title: 'Bulletin signé sur papier',
    mimeType: 'application/pdf',
    ...input,
  })
}

const scan = async (id: string, category = PAPER_FORM) =>
  value(await upload(await adviser(), { subscriptionId: id, category })).id

/** A filing read conform: the reading itself is `paper-reading.db.test.ts`'s. */
const conform = async () => ({ conform: true, fields: {} })
const fileForm = async (id: string, input: Record<string, unknown>) =>
  act(kit.db, await kit.adviser(), id, 'file_paper_form', {
    receivedAt: TODAY,
    paperReading: conform,
    ...input,
  })

const tasks = (id: string) =>
  kit.db
    .select({ role: t.task.role, status: t.task.status })
    .from(t.task)
    .where(and(eq(t.task.subscriptionId, id), eq(t.task.kind, RECORD_PAPER_TASK)))

const waiting = async (id: string, who: Kit['client'] = kit.adviser) =>
  value(await getSubscription(kit.db, (await who()).rights, id)).paperSignature

const actions = async (id: string, who: Kit['client']) => {
  const [sub] = await kit.db.select().from(t.subscription).where(eq(t.subscription.id, id))
  return availableActions(kit.db, (await who()).rights, sub as typeof t.subscription.$inferSelect)
}

describe('a form signed on paper, filed by the adviser', () => {
  it('waits for the middle office, and the client has nothing left to do online', async () => {
    const id = await toSign({ paymentMethod: 'transfer' })
    expect((await actions(id, kit.adviser)).includes('file_paper_form')).toBe(true)
    const form = await scan(id)
    // Uploading is not filing: nothing waits yet.
    expect([await waiting(id), await tasks(id)]).toEqual([null, []])
    const filed = value(await fileForm(id, { documentId: form }))
    expect(filed.status).toBe('awaiting_signature')
    expect(await tasks(id)).toEqual([{ role: 'middle_office', status: 'open' }])
    for (const who of [kit.adviser, kit.client, kit.middle]) {
      expect(await waiting(id, who)).toMatchObject({
        formDocumentId: form,
        mandateDocumentId: null,
        receivedAt: TODAY,
      })
    }
    // The client is told a step was done for them (N16), never what.
    const [notice] = await kit.db
      .select({ code: t.notification.code })
      .from(t.notification)
      .where(
        and(eq(t.notification.subjectId, id), eq(t.notification.recipientUserId, PEOPLE.client)),
      )
      .orderBy(desc(t.notification.createdAt))
      .limit(1)
    expect(notice?.code).toBe('N16')
    // One at a time: no second filing.
    expect((await actions(id, kit.adviser)).includes('file_paper_form')).toBe(false)
    expect(refusal(await fileForm(id, { documentId: form }))).toMatchObject({
      status: 409,
      gate: 'paper_waiting',
    })
    // Nor a scan beside it, the adviser's or the back office's: the filing is recorded from its own.
    for (const [who, category] of [
      [kit.adviser, PAPER_FORM],
      [kit.adviser, PAPER_MANDATE],
      [kit.middle, PAPER_FORM],
    ] as const) {
      expect(refusal(await upload(await who(), { subscriptionId: id, category }))).toMatchObject({
        status: 409,
        gate: 'paper_waiting',
      })
    }
    // The client no longer signs, asks a change or cancels online (D1 6.94).
    const mine: string[] = await actions(id, kit.client)
    expect(['sign', 'ask_change', 'cancel'].some((a) => mine.includes(a))).toBe(false)
    for (const action of ['ask_change', 'cancel'] as const) {
      expect(
        refusal(await act(kit.db, await kit.client(), id, action, { reason: 'Un motif' })),
      ).toMatchObject({ status: 409, gate: 'paper_waiting' })
    }
  })

  it('takes the paper mandate of a debit, or turns the order to the transfer', async () => {
    const debit = await toSign()
    const form = await scan(debit)
    // A debit needs one or the other.
    expect(refusal(await fileForm(debit, { documentId: form }))).toMatchObject({
      status: 400,
      fields: { mandateDocumentId: 'required' },
    })
    const mandate = await scan(debit, PAPER_MANDATE)
    expect(
      refusal(
        await fileForm(debit, { documentId: form, mandateDocumentId: mandate, transfer: true }),
      ),
    ).toMatchObject({ status: 400, fields: { transfer: 'with_mandate' } })
    value(await fileForm(debit, { documentId: form, mandateDocumentId: mandate }))
    const filed = await waiting(debit, kit.middle)
    expect(filed).toMatchObject({ formDocumentId: form, mandateDocumentId: mandate })
    // BO-21 records from the scans and the day filed, without a new scan.
    const signed = value(
      await act(kit.db, await kit.middle(), debit, 'record_offline_signature', {
        documentId: filed?.formDocumentId,
        mandateDocumentId: filed?.mandateDocumentId ?? undefined,
        receivedAt: filed?.receivedAt,
        reason: 'Bulletin déposé par le conseiller',
      }),
    )
    expect([signed.status, signed.answers.paymentMethod]).toEqual(['under_review', 'direct_debit'])
    expect(parisDay(signed.signedAt as Date)).toBe(TODAY)
    expect(await tasks(debit)).toEqual([{ role: 'middle_office', status: 'done' }])
    expect(await waiting(debit, kit.middle)).toBeNull()

    // Without a paper mandate, the adviser says the order will pay by transfer; it turns only when
    // the signature is recorded (D3 v109 BO-21-papier-sans-mandat).
    const other = await toSign()
    const otherForm = await scan(other)
    const kept = value(await fileForm(other, { documentId: otherForm, transfer: true }))
    // While it waits, no paper mandate beside it: the filing said the transfer.
    expect(
      refusal(
        await upload(await kit.adviser(), { subscriptionId: other, category: PAPER_MANDATE }),
      ),
    ).toMatchObject({ status: 409, gate: 'paper_waiting' })
    const lines = async (id: string) =>
      (
        await kit.db
          .select({ action: t.timelineEvent.action, after: t.timelineEvent.after })
          .from(t.timelineEvent)
          .where(eq(t.timelineEvent.subjectId, id))
          .orderBy(t.timelineEvent.seq)
      ).filter((l) =>
        [
          'subscription.paper_form_filed',
          'subscription.signed_offline',
          'subscription.payment_method_changed',
        ].includes(l.action),
      )
    expect([
      kept.answers.paymentMethod === 'transfer',
      ((await lines(other))[0]?.after as { paymentMethod?: string } | undefined)?.paymentMethod,
    ]).toEqual([false, 'transfer'])
    const turned = value(
      await act(kit.db, await kit.middle(), other, 'record_offline_signature', {
        documentId: otherForm,
        receivedAt: TODAY,
        reason: 'Bulletin déposé par le conseiller',
      }),
    )
    expect([turned.answers.paymentMethod, (await lines(other)).map((l) => l.action)]).toEqual([
      'transfer',
      [
        'subscription.paper_form_filed',
        'subscription.signed_offline',
        'subscription.payment_method_changed',
      ],
    ])
    // Voided before it was recorded, the filing leaves the order on the debit.
    const voided = await toSign()
    value(await fileForm(voided, { documentId: await scan(voided), transfer: true }))
    value(await fill(kit.db, await kit.middle(), voided, { amount: 3_000_000 }))
    const [after] = await kit.db.select().from(t.subscription).where(eq(t.subscription.id, voided))
    expect(
      after && methodOf(after as Subscription, await debitLimit(kit.db, after as Subscription)),
    ).toBe('direct_debit')
  })

  it('is refused when its day, its scan or its reading does not hold', async () => {
    const id = await toSign({ paymentMethod: 'transfer' })
    const form = await scan(id)
    expect(refusal(await fileForm(id, { documentId: form, receivedAt: undefined }))).toMatchObject({
      status: 400,
      fields: { receivedAt: 'required' },
    })
    // Before the attestation, or after today.
    expect(
      refusal(await fileForm(id, { documentId: form, receivedAt: '2020-01-02' })),
    ).toMatchObject({ status: 400, fields: { receivedAt: 'before_attestation' } })
    expect(
      refusal(await fileForm(id, { documentId: form, receivedAt: '2999-01-02' })),
    ).toMatchObject({ status: 400, fields: { receivedAt: 'future' } })
    // Another category.
    expect(refusal(await fileForm(id, { documentId: await kit.personalDocument() }))).toMatchObject(
      { status: 400, fields: { documentId: 'required' } },
    )
    // A form that differs from the order blocks the filing (D2 PAR-33).
    expect(
      refusal(
        await fileForm(id, {
          documentId: form,
          paperReading: async () => ({ conform: false, fields: { amount: 'differs' } }),
        }),
      ),
    ).toMatchObject({ status: 400, fields: { documentId: 'differs', amount: 'differs' } })
    // No engine, no filing: the domain itself files no form unread.
    await expect(
      fileForm(id, { documentId: form, paperReading: undefined }),
    ).rejects.toBeInstanceOf(ReadingUnavailable)
    expect([await waiting(id), await tasks(id)]).toEqual([null, []])
    value(
      await fileForm(id, {
        documentId: form,
        paperReading: async () => ({ conform: true, fields: {} }),
      }),
    )
    expect(await tasks(id)).toEqual([{ role: 'middle_office', status: 'open' }])
  })

  it('ends when its form is deleted, and a form signed before a change is not taken', async () => {
    const id = await toSign({ paymentMethod: 'transfer' })
    const form = await scan(id)
    value(await fileForm(id, { documentId: form }))
    value(await deleteDocument(kit.db, await kit.middle(), form, 'Déposé par erreur'))
    expect(await waiting(id)).toBeNull()
    expect(await tasks(id)).toEqual([{ role: 'middle_office', status: 'done' }])
    // A deleted scan is not filed again.
    expect(refusal(await fileForm(id, { documentId: form }))).toMatchObject({
      fields: { documentId: 'required' },
    })
    // The client may act again: asks a change, and the adviser attests again.
    const old = await scan(id)
    value(await act(kit.db, await kit.client(), id, 'ask_change', { reason: 'Le montant change' }))
    value(await fill(kit.db, await kit.adviser(), id, { amount: 3_000_000 }))
    value(
      await act(kit.db, await kit.adviser(), id, 'attest', {
        reportDocumentId: await kit.personalDocument(),
      }),
    )
    expect(refusal(await fileForm(id, { documentId: old }))).toMatchObject({
      status: 400,
      fields: { documentId: 'required' },
    })
  })

  it('is uploaded by the adviser from « À signer » or the middle office, on the order', async () => {
    const draft = value(
      await createDraft(kit.db, await kit.adviser(), {
        holderId: CLIENT_HOLDER,
        shareClassId: shareClassId('onevest-capital-europe-3', 'A'),
        amount: 2_000_000,
      }),
    )
    value(await act(kit.db, await kit.adviser(), draft.id, 'send_to_client'))
    for (const who of [adviser, kit.middle]) {
      expect(refusal(await upload(await who(), { subscriptionId: draft.id }))).toMatchObject({
        status: 409,
        error: 'wrong_status',
      })
    }
    const id = await toSign({ paymentMethod: 'transfer' })
    expect(refusal(await upload(await kit.client(), { subscriptionId: id }))).toMatchObject({
      status: 403,
    })
    const middle = await kit.middle()
    expect(refusal(await upload(middle, { subscriptionId: null }))).toMatchObject({
      status: 400,
      fields: { subscriptionId: 'required' },
    })
    const [file] = await kit.db
      .select({ id: t.investorFile.id })
      .from(t.investorFile)
      .where(and(eq(t.investorFile.holderId, CLIENT_HOLDER), eq(t.investorFile.isCurrent, 'yes')))
    expect(
      refusal(await upload(middle, { subscriptionId: id, investorFileId: file?.id })),
    ).toMatchObject({ status: 400, fields: { investorFileId: 'not_for_this_category' } })
    value(await upload(middle, { subscriptionId: id }))
    // An upload opens no task: the filing does.
    expect(await tasks(id)).toEqual([])
  })

  it('ends when the order moves, and holds every other step of the client', async () => {
    const id = await toSign({ paymentMethod: 'transfer' })
    const form = await scan(id)
    value(await fileForm(id, { documentId: form }))
    // The client asks no signing code and changes no answer while the form waits.
    expect(
      refusal(await requestSignatureCode(kit.db, await kit.client(), id, 'sign', TEST_SECRET)),
    ).toMatchObject({ status: 409, gate: 'paper_waiting' })
    expect(
      refusal(await fill(kit.db, await kit.client(), id, { answers: { solicited: true } })),
    ).toMatchObject({ status: 409, gate: 'paper_waiting' })
    expect(
      refusal(await acceptDeclarations(kit.db, await kit.client(), id, ['risks'])),
    ).toMatchObject({ status: 409, gate: 'paper_waiting' })
    // Moved away without its scan deleted, then attested again: the old filing no longer waits.
    value(
      await act(kit.db, await kit.middle(), id, 'take_over', {
        to: 'awaiting_adviser',
        reason: 'Retour au conseiller',
      }),
    )
    value(
      await act(kit.db, await kit.adviser(), id, 'attest', {
        reportDocumentId: await kit.personalDocument(),
      }),
    )
    expect(await waiting(id)).toBeNull()
  })

  it('ends when the middle office corrects the order the form was read against', async () => {
    const id = await toSign({ paymentMethod: 'transfer' })
    const form = await scan(id)
    value(await fileForm(id, { documentId: form }))
    // A change that leaves the order as read keeps the filing.
    value(await fill(kit.db, await kit.middle(), id, { amount: 2_000_000 }))
    expect(await waiting(id)).not.toBeNull()
    value(await fill(kit.db, await kit.middle(), id, { amount: 3_000_000 }))
    // The form says 20 000 €: it is not this order, and nothing waits to be recorded.
    expect(await waiting(id, kit.middle)).toBeNull()
    expect(await tasks(id)).toEqual([{ role: 'middle_office', status: 'done' }])
    // Undoing the correction does not bring the filing back: it was voided, and the adviser
    // files again, a task with it.
    value(await fill(kit.db, await kit.middle(), id, { amount: 2_000_000 }))
    expect(await waiting(id)).toBeNull()
    // Nor does the middle office record the form voided (D3 BO-21-papier).
    const record = async (documentId: string, mandateDocumentId?: string) =>
      act(kit.db, await kit.middle(), id, 'record_offline_signature', {
        documentId,
        mandateDocumentId,
        receivedAt: TODAY,
        reason: 'Bulletin déposé par le conseiller',
      })
    expect(refusal(await record(form))).toMatchObject({
      status: 400,
      fields: { documentId: 'not_waiting' },
    })
    expect((await actions(id, kit.adviser)).includes('file_paper_form')).toBe(true)
    // A form received by post before the filing...
    const own = value(
      await upload(await kit.middle(), { subscriptionId: id, category: PAPER_FORM }),
    ).id
    value(await fileForm(id, { documentId: form }))
    expect((await tasks(id)).map((x) => x.status).sort()).toEqual(['done', 'open'])
    // ...is not recorded while a filing waits: it is recorded from its own scans only.
    expect(refusal(await record(own))).toMatchObject({
      fields: { documentId: 'not_waiting' },
    })
    // Any other document of the holder as its mandate: not the filing's.
    expect(refusal(await record(form, await kit.personalDocument()))).toMatchObject({
      fields: { mandateDocumentId: 'not_waiting' },
    })
    expect(value(await record(form)).status).toBe('under_review')
  })

  it('records no mandate of a filing voided, even beside a form received by post', async () => {
    const id = await toSign()
    const own = async (category: string) =>
      value(await upload(await kit.middle(), { subscriptionId: id, category })).id
    const mandate = await own(PAPER_MANDATE)
    value(await fileForm(id, { documentId: await own(PAPER_FORM), mandateDocumentId: mandate }))
    value(await fill(kit.db, await kit.middle(), id, { amount: 3_000_000 }))
    expect(await waiting(id, kit.middle)).toBeNull()
    expect(
      refusal(
        await act(kit.db, await kit.middle(), id, 'record_offline_signature', {
          documentId: await own(PAPER_FORM),
          mandateDocumentId: mandate,
          receivedAt: TODAY,
          reason: 'Bulletin reçu par courrier',
        }),
      ),
    ).toMatchObject({ status: 400, fields: { mandateDocumentId: 'not_waiting' } })
  })

  it('dates the signature by the day signed, and the order by the day it arrived', async () => {
    // Paris days before today, and an instant of each (the clock of the test cannot wait).
    const day = (n: number) =>
      new Date(Date.parse(`${TODAY}T12:00:00.000Z`) - n * 86_400_000).toISOString().slice(0, 10)
    const at = (n: number, time = '12:00') => new Date(`${day(n)}T${time}:00.000Z`)
    /** Opened five days ago, attested three days ago in the afternoon, then filed. */
    const filed = async (signedOn: string | null) => {
      const id = await toSign({ paymentMethod: 'transfer' })
      await kit.db
        .update(t.subscription)
        .set({ createdAt: at(5), statusChangedAt: at(3, '14:30') })
        .where(eq(t.subscription.id, id))
      // Uploaded by the middle office: the adviser's day of uploads is spent by the other tests.
      const form = value(
        await upload(await kit.middle(), { subscriptionId: id, category: PAPER_FORM }),
      ).id
      const none = { subscriber: null, fund: null, shareClass: null, amount: null }
      const kept = signedOn && {
        form: { ...none, entryFeeBp: null, signed: true, signedOn, receivedOn: null },
        formChecks: {
          subscriber: 'conform',
          fundAndClass: 'conform',
          amountAndFees: 'conform',
          signature: 'conform',
        },
        formPages: { ...none, amountAndFees: null, signature: null, receivedOn: null },
        formPageCount: null,
        mandatePageCount: null,
        mandate: null,
        mandateChecks: null,
      }
      value(
        await fileForm(id, {
          documentId: form,
          paperReading: async () => ({ conform: true, fields: {}, ...(kept ? { kept } : {}) }),
        }),
      )
      const record = async (on: string, receivedAt = day(1)) =>
        act(kit.db, await kit.middle(), id, 'record_offline_signature', {
          documentId: form,
          receivedAt,
          signedOn: on,
          reason: 'Bulletin déposé par le conseiller',
        })
      return { id, form, record }
    }
    const row = async (id: string) => {
      const [signature] = await kit.db
        .select({ signedAt: t.signature.signedAt })
        .from(t.signature)
        .where(eq(t.signature.subscriptionId, id))
      return signature?.signedAt as Date
    }
    const said = async (id: string) => {
      const [line] = await kit.db
        .select({ after: t.timelineEvent.after })
        .from(t.timelineEvent)
        .where(
          and(
            eq(t.timelineEvent.subjectId, id),
            eq(t.timelineEvent.action, 'subscription.signed_offline'),
          ),
        )
      return (line?.after as { signedOn?: unknown } | undefined)?.signedOn
    }
    const read = await filed(day(2))
    for (const [signedOn, why] of [
      ['30/11/2026', 'invalid'],
      ['2026-02-30', 'invalid'],
      ['2999-01-01', 'future'],
      // After the order opened, before it was attested: not this order's form.
      [day(4), 'before_attestation'],
      [TODAY, 'after_receipt'],
    ] as const) {
      expect(refusal(await read.record(signedOn)), signedOn).toMatchObject({
        status: 400,
        fields: { signedOn: why },
      })
    }
    const signed = value(await read.record(day(2)))
    // The signature on the day signed; the order, and an ELTIF's two weeks, on the day it came.
    expect([parisDay(await row(read.id)), parisDay(signed.signedAt as Date)]).toEqual([
      day(2),
      day(1),
    ])
    // Foundations 11.1, point 3: the line says the day kept as read, changed, or given unread.
    expect(await said(read.id)).toEqual({ day: day(2), as: 'read' })
    // Signed the day it was attested: taken, and never timed before the attestation.
    const corrected = await filed(day(2))
    value(await corrected.record(day(3)))
    expect([await said(corrected.id), (await row(corrected.id)).toISOString()]).toEqual([
      { day: day(3), as: 'corrected' },
      at(3, '14:30').toISOString(),
    ])
    // Signed the day it arrived, received that morning: taken, never timed after its receipt.
    // No reading kept: the day is the middle office's.
    const entered = await filed(null)
    expect((await waiting(entered.id))?.reading).toBeNull()
    const morning = `${day(1)}T08:00:00.000Z`
    value(await entered.record(day(1), morning))
    expect([await said(entered.id), (await row(entered.id)).toISOString()]).toEqual([
      { day: day(1), as: 'entered' },
      morning,
    ])
  })

  it('lets the middle office ask the adviser about a form waiting, and nobody else', async () => {
    const id = await toSign({ paymentMethod: 'transfer' })
    const ask = async (input: Record<string, unknown>) =>
      act(kit.db, await kit.middle(), id, 'request_info', {
        subject: 'Scan de la page 2 illisible',
        ...input,
      })
    // « À signer » with nothing filed: no request.
    expect((await actions(id, kit.middle)).includes('request_info')).toBe(false)
    expect(refusal(await ask({}))).toMatchObject({ status: 409 })
    const form = value(
      await upload(await kit.middle(), { subscriptionId: id, category: PAPER_FORM }),
    ).id
    value(await fileForm(id, { documentId: form }))
    expect((await actions(id, kit.middle)).includes('request_info')).toBe(true)
    expect(refusal(await ask({ addressee: 'investor' }))).toMatchObject({
      status: 400,
      fields: { addressee: 'adviser_only' },
    })
    // To the adviser: the order stays « À signer », and the form still waits.
    const asked = value(await ask({}))
    expect([asked.status, (await waiting(id))?.formDocumentId]).toEqual([
      'awaiting_signature',
      form,
    ])
    const [request] = await kit.db
      .select({ to: t.request.addresseeUserId, role: t.request.addresseeRole })
      .from(t.request)
      .where(eq(t.request.subscriptionId, id))
    expect(request).toEqual({ to: PEOPLE.adviser, role: 'adviser' })
    // The adviser is told (N2).
    const [told] = await kit.db
      .select({ code: t.notification.code })
      .from(t.notification)
      .where(and(eq(t.notification.recipientUserId, PEOPLE.adviser), eq(t.notification.code, 'N2')))
      .orderBy(desc(t.notification.createdAt))
      .limit(1)
    expect(told?.code).toBe('N2')
    // The form recorded, the request ends with it: no answer later moves the order.
    value(
      await act(kit.db, await kit.middle(), id, 'record_offline_signature', {
        documentId: form,
        receivedAt: TODAY,
        reason: 'Bulletin déposé par le conseiller',
      }),
    )
    // What the back office reads of it (D3 v112 BO-21-papier-demande-close): when it stopped
    // waiting, and why.
    const statuses = async (order: string) => {
      const ids = await kit.db
        .select({ id: t.request.id })
        .from(t.request)
        .where(eq(t.request.subscriptionId, order))
      return Promise.all(
        ids.map(async ({ id: requestId }) => {
          const read = value(await getRequest(kit.db, (await kit.middle()).rights, requestId))
          // When it ended: its answer, else the line that cancelled it.
          const [line] = await kit.db
            .select({ at: t.timelineEvent.occurredAt })
            .from(t.timelineEvent)
            .where(
              and(
                eq(t.timelineEvent.subjectId, requestId),
                eq(t.timelineEvent.action, 'request.cancelled'),
              ),
            )
          const ended = read.answeredAt ?? line?.at
          return [
            read.status,
            read.cause,
            read.closedAt === null ? null : read.closedAt.getTime() === ended?.getTime(),
            // The order moved otherwise: the status it moved to (D3 v121 BO-21-demande-ordre-change).
            read.movedTo,
          ]
        }),
      )
    }
    expect(await statuses(id)).toEqual([['cancelled', 'signature_recorded', true, null]])
    // The filing voided by a correction: the request ends too.
    const other = await toSign({ paymentMethod: 'transfer' })
    const otherForm = value(
      await upload(await kit.middle(), { subscriptionId: other, category: PAPER_FORM }),
    ).id
    value(await fileForm(other, { documentId: otherForm }))
    value(
      await act(kit.db, await kit.middle(), other, 'request_info', { subject: 'Scan illisible' }),
    )
    // Open: nothing ended yet.
    expect(await statuses(other)).toEqual([['open', null, null, null]])
    value(await fill(kit.db, await kit.middle(), other, { amount: 3_000_000 }))
    expect(await statuses(other)).toEqual([['cancelled', 'filing_voided', true, null]])
    // The scan filed deleted: the filing ends, and its request with it.
    const third = await toSign({ paymentMethod: 'transfer' })
    const thirdForm = value(
      await upload(await kit.middle(), { subscriptionId: third, category: PAPER_FORM }),
    ).id
    value(await fileForm(third, { documentId: thirdForm }))
    value(
      await act(kit.db, await kit.middle(), third, 'request_info', { subject: 'Scan illisible' }),
    )
    value(await deleteDocument(kit.db, await kit.middle(), thirdForm, 'Scan illisible'))
    expect(await statuses(third)).toEqual([['cancelled', 'filing_voided', true, null]])
    // The order moved otherwise (cancelled by the back office): said so.
    const fourth = await toSign({ paymentMethod: 'transfer' })
    const fourthForm = value(
      await upload(await kit.middle(), { subscriptionId: fourth, category: PAPER_FORM }),
    ).id
    value(await fileForm(fourth, { documentId: fourthForm }))
    value(
      await act(kit.db, await kit.middle(), fourth, 'request_info', { subject: 'Scan illisible' }),
    )
    value(
      await act(kit.db, await kit.middle(), fourth, 'cancel', {
        reason: 'Annulée à sa demande',
        sharedReason: 'Annulée à votre demande.',
      }),
    )
    expect(await statuses(fourth)).toEqual([['cancelled', 'order_moved', true, 'cancelled']])
    // The order's own history says it too, with where the order went (BO-21 « Historique »).
    const closedUnder = async (order: string) =>
      (
        await kit.db
          .select({ after: t.timelineEvent.after })
          .from(t.timelineEvent)
          .where(
            and(
              eq(t.timelineEvent.subjectType, 'subscription'),
              eq(t.timelineEvent.subjectId, order),
              eq(t.timelineEvent.action, 'subscription.request_closed'),
            ),
          )
      ).map((l) => l.after)
    expect(await closedUnder(fourth)).toEqual([
      {
        requestId: expect.any(String),
        how: 'cancelled',
        cause: 'order_moved',
        status: 'cancelled',
      },
    ])
    // Answered by the adviser: closed at the answer.
    const fifth = await toSign({ paymentMethod: 'transfer' })
    const fifthForm = value(
      await upload(await kit.middle(), { subscriptionId: fifth, category: PAPER_FORM }),
    ).id
    value(await fileForm(fifth, { documentId: fifthForm }))
    value(
      await act(kit.db, await kit.middle(), fifth, 'request_info', { subject: 'Scan illisible' }),
    )
    const [open] = await kit.db
      .select({ id: t.request.id })
      .from(t.request)
      .where(eq(t.request.subscriptionId, fifth))
    value(
      await answerRequest(kit.db, await kit.adviser(), open?.id as string, {
        body: 'Je vous renvoie la page 2.',
      }),
    )
    expect(await statuses(fifth)).toEqual([['answered', 'answered', true, null]])
    // With the status the order holds once answered: still to sign, its scan awaited.
    expect(await closedUnder(fifth)).toEqual([
      { requestId: open?.id, how: 'answered', status: 'awaiting_signature' },
    ])
    // A request cancelled while the order stays where it was says that status too.
    expect(await closedUnder(other)).toEqual([
      {
        requestId: expect.any(String),
        how: 'cancelled',
        cause: 'filing_voided',
        status: 'awaiting_signature',
      },
    ])
    // A line written before 30 November said `order_moved` for a paper signature: the order's own
    // line, written with it, says it was the signature, and names no status.
    const sixth = await toSign({ paymentMethod: 'transfer' })
    const sixthForm = value(
      await upload(await kit.middle(), { subscriptionId: sixth, category: PAPER_FORM }),
    ).id
    value(await fileForm(sixth, { documentId: sixthForm }))
    value(
      await act(kit.db, await kit.middle(), sixth, 'request_info', { subject: 'Scan illisible' }),
    )
    const [order] = await kit.db.select().from(t.subscription).where(eq(t.subscription.id, sixth))
    if (!order) throw new Error('no order')
    const w = await kit.middle()
    await kit.db.transaction(async (tx) => {
      await endPaperRequests(tx, w, order, 'order_moved')
      await record(tx, w, {
        subjectType: 'subscription',
        subjectId: sixth,
        holderId: order.holderId,
        action: 'subscription.signed_offline',
        after: { status: 'under_review' },
      })
    })
    expect(await statuses(sixth)).toEqual([['cancelled', 'signature_recorded', true, null]])
    // Only a status line written after it, in its transaction, says where the order went: none,
    // and the status is not told.
    const seventh = await toSign({ paymentMethod: 'transfer' })
    const seventhForm = value(
      await upload(await kit.middle(), { subscriptionId: seventh, category: PAPER_FORM }),
    ).id
    value(await fileForm(seventh, { documentId: seventhForm }))
    value(
      await act(kit.db, await kit.middle(), seventh, 'request_info', { subject: 'Scan illisible' }),
    )
    const [held] = await kit.db.select().from(t.subscription).where(eq(t.subscription.id, seventh))
    if (!held) throw new Error('no order')
    const line = (status: string) => ({
      subjectType: 'subscription',
      subjectId: seventh,
      holderId: held.holderId,
      action: 'subscription.status_changed',
      after: { status },
    })
    await kit.db.transaction(async (tx) => {
      await record(tx, w, line('awaiting_signature'))
      await endPaperRequests(tx, w, held, 'order_moved')
    })
    // A later write: another writer, another instant.
    const later = { ...w, now: new Date(w.now.getTime() + 60_000) }
    await kit.db.transaction((tx) => record(tx, later, line('cancelled')))
    expect(await statuses(seventh)).toEqual([['cancelled', 'order_moved', true, null]])
  })

  it('dates an institutional signature from the opening, as nothing was attested', async () => {
    const day = (n: number) =>
      new Date(Date.parse(`${TODAY}T12:00:00.000Z`) - n * 86_400_000).toISOString().slice(0, 10)
    const id = await toSign({ paymentMethod: 'transfer' })
    const form = value(
      await upload(await kit.middle(), { subscriptionId: id, category: PAPER_FORM }),
    ).id
    // #66: a paper signature waits for the commitment (INV-67), here complete.
    const [before] = await kit.db
      .select({ answers: t.subscription.answers })
      .from(t.subscription)
      .where(eq(t.subscription.id, id))
    const opening = { version: 'v1', at: new Date().toISOString(), userId: PEOPLE.client }
    await kit.db
      .update(t.subscription)
      .set({
        channel: 'institutional',
        status: 'compliance_approved',
        answers: {
          ...before?.answers,
          fundDocumentsOpened: { regulation: opening, kid: opening },
        },
        declarationsAccepted: INSTITUTIONAL_DECLARATION_GROUPS.map((key) => ({
          key,
          version: INSTITUTIONAL_DECLARATIONS_VERSION,
          acceptedAt: opening.at,
          userId: PEOPLE.client,
        })),
        createdAt: new Date(`${day(5)}T12:00:00.000Z`),
        statusChangedAt: new Date(`${day(1)}T12:00:00.000Z`),
      })
      .where(eq(t.subscription.id, id))
    const paper = {
      documentId: form,
      receivedAt: day(1),
      signedOn: day(4),
      reason: 'Bulletin reçu par courrier',
    }
    // #721 point 26: 1vest's amount, never confirmed by the team, still holds the commitment.
    expect(
      await act(kit.db, await kit.middle(), id, 'record_offline_signature', paper),
    ).toMatchObject({ ok: false, status: 409, error: 'gate', gate: 'commitment' })
    const [opened] = await kit.db.select().from(t.subscription).where(eq(t.subscription.id, id))
    // The team's confirmation, as the tunnel's PUT writes it (no route reaches this converted order).
    const team = await kit.client()
    await kit.db.transaction((tx) =>
      record(tx, team, {
        subjectType: 'subscription',
        subjectId: id,
        holderId: opened?.holderId ?? null,
        action: 'subscription.amount_confirmed',
        after: { amount: opened?.amount },
      }),
    )
    const signed = value(
      await act(kit.db, await kit.middle(), id, 'record_offline_signature', {
        documentId: form,
        receivedAt: day(1),
        signedOn: day(4),
        reason: 'Bulletin reçu par courrier',
      }),
    )
    const [line] = await kit.db
      .select({ after: t.timelineEvent.after })
      .from(t.timelineEvent)
      .where(
        and(
          eq(t.timelineEvent.subjectId, id),
          eq(t.timelineEvent.action, 'subscription.signed_offline'),
        ),
      )
    expect([signed.status, (line?.after as { signedOn?: unknown } | undefined)?.signedOn]).toEqual([
      'signed',
      { day: day(4), as: 'entered' },
    ])
  })

  it('takes only a scan of this order, of its category, and keeps the filing past a duplicate', async () => {
    const id = await toSign({ paymentMethod: 'transfer' })
    const other = await toSign({ paymentMethod: 'transfer' })
    // Another order of the same holder.
    expect(refusal(await fileForm(id, { documentId: await scan(other) }))).toMatchObject({
      fields: { documentId: 'required' },
    })
    const debit = await toSign()
    expect(
      refusal(
        await fileForm(debit, { documentId: await scan(debit, PAPER_MANDATE), transfer: true }),
      ),
    ).toMatchObject({ fields: { documentId: 'required' } })
    // A duplicate deleted: the form filed still waits, and its task stays open.
    const form = await scan(id)
    const duplicate = await scan(id)
    value(await fileForm(id, { documentId: form }))
    value(await deleteDocument(kit.db, await kit.middle(), duplicate, 'Doublon'))
    expect(await tasks(id)).toEqual([{ role: 'middle_office', status: 'open' }])
    // Its mandate deleted, the filing ends, as with its form.
    const mandate = await scan(debit, PAPER_MANDATE)
    value(await fileForm(debit, { documentId: await scan(debit), mandateDocumentId: mandate }))
    value(await deleteDocument(kit.db, await kit.middle(), mandate, 'Mandat illisible'))
    expect(await waiting(debit)).toBeNull()
    expect(await tasks(debit)).toEqual([{ role: 'middle_office', status: 'done' }])
  })

  it('leaves a mandate in force as it is: no paper mandate, no turn to the transfer', async () => {
    const signed = await kit.advisedToSigned({
      shareClassId: shareClassId('onevest-capital-europe-3', 'A'),
      amount: 2_000_000,
      answers: {},
    })
    // A correction sends it back to « À signer », its mandate still in force.
    value(
      await fill(kit.db, await kit.middle(), signed.id, {
        amount: 2_500_000,
        reason: 'Correction du montant',
      }),
    )
    expect(await mandateInForce(kit.db, signed.id)).not.toBeNull()
    const form = await scan(signed.id)
    expect(refusal(await fileForm(signed.id, { documentId: form, transfer: true }))).toMatchObject({
      fields: { transfer: 'mandate_in_force' },
    })
    const paperMandate = await scan(signed.id, PAPER_MANDATE)
    expect(
      refusal(await fileForm(signed.id, { documentId: form, mandateDocumentId: paperMandate })),
    ).toMatchObject({ fields: { mandateDocumentId: 'in_force' } })
    // Nor read: the reading refuses as the filing does, before any engine.
    expect(
      refusal(
        await readForFiling(kit.db, await kit.adviser(), kit.storage, null, signed.id, {
          documentId: form,
          mandateDocumentId: paperMandate,
        }),
      ),
    ).toMatchObject({ fields: { mandateDocumentId: 'in_force' } })
    const filed = value(await fileForm(signed.id, { documentId: form }))
    expect(filed.answers.paymentMethod).not.toBe('transfer')
    expect(await mandateInForce(kit.db, signed.id)).not.toBeNull()
    // Recorded without a paper mandate: the mandate in force pays, nothing turns, no line says so.
    const recorded = value(
      await act(kit.db, await kit.middle(), signed.id, 'record_offline_signature', {
        documentId: form,
        receivedAt: TODAY,
        reason: 'Bulletin déposé par le conseiller',
      }),
    )
    const turns = await kit.db
      .select({ id: t.timelineEvent.id })
      .from(t.timelineEvent)
      .where(
        and(
          eq(t.timelineEvent.subjectId, signed.id),
          eq(t.timelineEvent.action, 'subscription.payment_method_changed'),
        ),
      )
    expect([recorded.answers.paymentMethod, turns]).toEqual(['direct_debit', []])
  })
})
