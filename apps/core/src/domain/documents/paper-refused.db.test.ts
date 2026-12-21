import { randomUUID } from 'node:crypto'
import { and, eq } from 'drizzle-orm'
import { afterAll, beforeAll, describe, expect, it } from 'vitest'
import * as t from '../db/schema'
import { SHAREABLE_REASONS_DEFAULT } from '../files/refusal-texts'
import { rejectFile } from '../files/service'
import { getSubscription } from '../reads'
import { shareClassId } from '../seed/funds'
import {
  DECIDE_ORDERS_TASK,
  PAPER_FORM,
  PAPER_HELD,
  RECORD_PAPER_TASK,
  SIGNATURE_CLOSED,
} from '../subscriptions/paper'
import { act, availableActions, createDraft, fill } from '../subscriptions/service'
import { CLIENT_HOLDER, type Kit, openKit, refusal, value } from '../test-kit'
import { parisDay } from './received'
import { registerUpload } from './service'

/**
 * BO-21 « Bulletin papier reçu, signature impossible : dossier refusé » (D3 v211, #1009): the
 * holder's file refused while a paper form waits. The form is never recorded: its line says so,
 * the task « Enregistrer une signature papier » closes, « Décider des ordres ouverts » opens, and
 * the middle office may refuse the order, which still waits for a signature.
 */
let kit: Kit
beforeAll(async () => {
  kit = await openKit()
}, 180_000)
afterAll(async () => kit?.close())

const TODAY = parisDay(new Date())
const adviser = async () => ({ ...(await kit.adviser()), onBehalfOfHolderId: CLIENT_HOLDER })

/** An order the client completed, waiting for the adviser's attestation. */
async function completed(): Promise<{ id: string }> {
  const draft = value(
    await createDraft(kit.db, await kit.adviser(), {
      holderId: CLIENT_HOLDER,
      shareClassId: shareClassId('onevest-capital-europe-3', 'A'),
      amount: 2_000_000,
      entryFeeBp: 0,
    }),
  )
  value(await act(kit.db, await kit.adviser(), draft.id, 'send_to_client'))
  value(
    await fill(kit.db, await kit.client(), draft.id, { answers: { paymentMethod: 'transfer' } }),
  )
  value(await act(kit.db, await kit.client(), draft.id, 'complete'))
  return draft
}

/** An order attested, waiting for a signature. */
async function attested(): Promise<{ id: string }> {
  const draft = await completed()
  value(
    await act(kit.db, await kit.adviser(), draft.id, 'attest', {
      reportDocumentId: await kit.personalDocument(),
    }),
  )
  return draft
}

async function filed(): Promise<{ id: string; form: string }> {
  const draft = await attested()
  const key = `holders/${CLIENT_HOLDER}/${randomUUID()}`
  await kit.storage.write?.(key, Buffer.from('%PDF-1.7\n% demonstration\n'))
  const form = value(
    await registerUpload(kit.db, await adviser(), kit.storage, {
      holderId: CLIENT_HOLDER,
      key,
      category: PAPER_FORM,
      title: 'Bulletin signé sur papier',
      mimeType: 'application/pdf',
      subscriptionId: draft.id,
    }),
  ).id
  value(
    await act(kit.db, await kit.adviser(), draft.id, 'file_paper_form', {
      receivedAt: TODAY,
      paperReading: async () => ({ conform: true, fields: {} }),
      documentId: form,
    }),
  )
  return { id: draft.id, form }
}

const tasks = (id: string) =>
  kit.db
    .select({ kind: t.task.kind, role: t.task.role, status: t.task.status })
    .from(t.task)
    .where(eq(t.task.subscriptionId, id))

const actions = async (id: string) => {
  const [sub] = await kit.db.select().from(t.subscription).where(eq(t.subscription.id, id))
  return availableActions(
    kit.db,
    (await kit.middle()).rights,
    sub as typeof t.subscription.$inferSelect,
  )
}

describe('a paper form waiting when 1vest refuses the file (#1009)', () => {
  it('is never recorded, its task gives way to « Décider des ordres ouverts », the order refusable', async () => {
    const { id, form } = await filed()
    // Before the refusal: the form waits, the order is not the middle office's to refuse.
    expect((await actions(id)).includes('record_offline_signature')).toBe(true)
    expect((await actions(id)).includes('reject')).toBe(false)
    expect(
      refusal(
        await act(kit.db, await kit.middle(), id, 'reject', { reason: 'x', sharedReason: 'y' }),
      ),
    ).toMatchObject({ status: 409 })

    // Another order of the holder, waiting for a signature online.
    const online = (await attested()).id
    // And one the client completed, still to be attested by the adviser.
    const toAttest = (await completed()).id
    // Before the refusal, the order waiting for an online signature is not refused either.
    expect((await actions(online)).includes('reject')).toBe(false)
    expect(
      refusal(
        await act(kit.db, await kit.middle(), online, 'reject', { reason: 'x', sharedReason: 'y' }),
      ),
    ).toMatchObject({ status: 409 })
    // A question on the scans, opened while the form waits.
    value(await act(kit.db, await kit.middle(), id, 'request_info', { subject: 'Scan illisible' }))

    const [file] = await kit.db
      .select({ id: t.investorFile.id })
      .from(t.investorFile)
      .where(and(eq(t.investorFile.holderId, CLIENT_HOLDER), eq(t.investorFile.isCurrent, 'yes')))
    await kit.db
      .update(t.investorFile)
      .set({ status: 'in_review' })
      .where(eq(t.investorFile.id, file?.id as string))
    value(
      await rejectFile(kit.db, await kit.compliance(), file?.id as string, {
        reason: 'Origine des fonds non établie',
        sharedReason: SHAREABLE_REASONS_DEFAULT[0]?.en as string,
      }),
    )

    const [held] = await kit.db
      .select({ after: t.timelineEvent.after })
      .from(t.timelineEvent)
      .where(and(eq(t.timelineEvent.subjectId, id), eq(t.timelineEvent.action, PAPER_HELD)))
    expect(held?.after).toEqual({
      formDocumentId: form,
      mandateDocumentId: null,
      cause: 'file_rejected',
    })
    // Nothing waits any more: no recording offered, and `core` reads no filing.
    expect(
      value(await getSubscription(kit.db, (await kit.middle()).rights, id)).paperSignature,
    ).toBe(null)
    const offered = await actions(id)
    expect(offered.includes('record_offline_signature')).toBe(false)
    expect(offered.includes('reject')).toBe(true)
    expect(
      (await tasks(id)).filter(
        (k) => k.kind === RECORD_PAPER_TASK || k.kind === DECIDE_ORDERS_TASK,
      ),
    ).toEqual(
      expect.arrayContaining([
        { kind: RECORD_PAPER_TASK, role: 'middle_office', status: 'done' },
        { kind: DECIDE_ORDERS_TASK, role: 'middle_office', status: 'open' },
      ]),
    )
    // The question waits for nothing more: closed, for the file refused.
    const [request] = await kit.db
      .select({ id: t.request.id, status: t.request.status })
      .from(t.request)
      .where(eq(t.request.subscriptionId, id))
    expect(request?.status).toBe('cancelled')
    const [ended] = await kit.db
      .select({ after: t.timelineEvent.after })
      .from(t.timelineEvent)
      .where(
        and(
          eq(t.timelineEvent.subjectId, request?.id as string),
          eq(t.timelineEvent.action, 'request.cancelled'),
        ),
      )
    expect(ended?.after).toMatchObject({ cause: 'file_rejected' })
    // The order waiting for an online signature: closed, its own line, the same task, refusable
    // (D3 v217, #1061).
    const [still] = await kit.db
      .select({ status: t.subscription.status })
      .from(t.subscription)
      .where(eq(t.subscription.id, online))
    expect(still?.status).toBe('awaiting_signature')
    const [closed] = await kit.db
      .select({ after: t.timelineEvent.after })
      .from(t.timelineEvent)
      .where(
        and(eq(t.timelineEvent.subjectId, online), eq(t.timelineEvent.action, SIGNATURE_CLOSED)),
      )
    expect(closed?.after).toEqual({ cause: 'file_rejected' })
    // The order still to attest cannot reach « À signer » on the refused file.
    const [pending] = await kit.db
      .select()
      .from(t.subscription)
      .where(eq(t.subscription.id, toAttest))
    expect(
      (
        await availableActions(
          kit.db,
          (
            await kit.adviser()
          ).rights,
          pending as typeof t.subscription.$inferSelect,
        )
      ).includes('attest'),
    ).toBe(false)
    expect((await tasks(online)).filter((k) => k.kind === DECIDE_ORDERS_TASK)).toEqual([
      { kind: DECIDE_ORDERS_TASK, role: 'middle_office', status: 'open' },
    ])
    expect((await actions(online)).includes('reject')).toBe(true)
    // No line closes a held form's signature twice.
    const [none] = await kit.db
      .select({ id: t.timelineEvent.id })
      .from(t.timelineEvent)
      .where(and(eq(t.timelineEvent.subjectId, id), eq(t.timelineEvent.action, SIGNATURE_CLOSED)))
    expect(none).toBe(undefined)
    // The form stays in « Documents ».
    const [doc] = await kit.db
      .select({ deletedAt: t.document.deletedAt })
      .from(t.document)
      .where(eq(t.document.id, form))
    expect(doc?.deletedAt).toBe(null)

    // Refused by the middle office: the order ends, and its task with it.
    const rejected = value(
      await act(kit.db, await kit.middle(), id, 'reject', {
        reason: 'Dossier refusé',
        sharedReason: 'Dossier investisseur non validé',
      }),
    )
    expect(rejected.status).toBe('rejected')
    expect((await tasks(id)).find((k) => k.kind === DECIDE_ORDERS_TASK)?.status).toBe('done')
    value(
      await act(kit.db, await kit.middle(), online, 'reject', {
        reason: 'Dossier refusé',
        sharedReason: 'Dossier investisseur non validé',
      }),
    )
    expect((await tasks(online)).find((k) => k.kind === DECIDE_ORDERS_TASK)?.status).toBe('done')
  })
})
