import { randomUUID } from 'node:crypto'
import { and, desc, eq } from 'drizzle-orm'
import { afterAll, beforeAll, describe, expect, it } from 'vitest'
import * as t from '../db/schema'
import { parisDay } from '../documents/received'
import { deleteDocument, prepareUpload, registerUpload } from '../documents/service'
import { listDocuments } from '../reads'
import { shareClassId } from '../seed/funds'
import { seedId } from '../seed/ids'
import { CLIENT_HOLDER, type Kit, openKit, refusal, value } from '../test-kit'
import type { Writer } from '../write'
import {
  EVIDENCE_CATEGORY,
  EVIDENCE_PROPOSED,
  type EvidenceEngine,
  type EvidenceRead,
  readEvidence,
} from './evidence-reading'
import { ReadingUnavailable } from './paper-reading'
import { act, createDraft, fill } from './service'

/**
 * « Remplir pour le client » (#239, D2 PAR-33-remplir): the evidence of the origin of the funds
 * the adviser drops is read, its answers proposed; the line of the filling says which the adviser
 * kept as read, and all kept is an accepted proposal (foundations 11.1, point 3).
 */
let kit: Kit
beforeAll(async () => {
  kit = await openKit()
}, 180_000)
afterAll(async () => kit?.close())

const PDF = Buffer.from('%PDF-1.7\n% demonstration\n')
const forClient = async () => ({ ...(await kit.adviser()), onBehalfOfHolderId: CLIENT_HOLDER })

const SALE: EvidenceRead = {
  kind: 'sale_certificate',
  sourceOfFunds: ['property_sale'],
  sourceOfFundsDetail: 'Vente d’un appartement à Lyon en mars 2026.',
}

const engine = (read: EvidenceRead): EvidenceEngine & { calls: number } => {
  const e = {
    calls: 0,
    evidence: async () => {
      e.calls += 1
      return read
    },
  }
  return e
}

/** An evidence of the origin of the funds the adviser drops on an order, still `in_app`. */
async function drop(id: string, category = EVIDENCE_CATEGORY) {
  const w = await forClient()
  // Written to the storage as a signed URL would: the day's cap of uploads (demo guards) is
  // `caps.db.test.ts`'s, and this file drops more pieces than an account may in a day.
  const key = `holders/${CLIENT_HOLDER}/${randomUUID()}`
  await kit.storage.write?.(key, PDF)
  return value(
    await registerUpload(kit.db, w, kit.storage, {
      holderId: CLIENT_HOLDER,
      subscriptionId: id,
      key,
      category,
      title: 'Justificatif d’origine des fonds',
      mimeType: 'application/pdf',
    }),
  ).id
}

/** An advised order waiting for its client, with an evidence dropped by the adviser. */
async function withEvidence() {
  const draft = value(
    await createDraft(kit.db, await kit.adviser(), {
      holderId: CLIENT_HOLDER,
      shareClassId: shareClassId('onevest-capital-europe-3', 'A'),
      amount: 2_000_000,
    }),
  )
  value(await act(kit.db, await kit.adviser(), draft.id, 'send_to_client'))
  return { id: draft.id, documentId: await drop(draft.id) }
}

/** The origin the adviser gives at « Enregistrer »: by e-mail, today. */
const origin = (documentId: string) => ({
  documentId,
  source: 'email',
  receivedAt: parisDay(new Date()),
})

const lastFilling = async (id: string) =>
  (
    await kit.db
      .select({ source: t.timelineEvent.source, after: t.timelineEvent.after })
      .from(t.timelineEvent)
      .where(
        and(eq(t.timelineEvent.subjectId, id), eq(t.timelineEvent.action, 'subscription.filled')),
      )
      .orderBy(desc(t.timelineEvent.seq))
      .limit(1)
  )[0]

describe('the reading of the evidence of the origin of the funds', () => {
  it('proposes the answers the evidence gives, to the adviser who may fill them only', async () => {
    const { id, documentId } = await withEvidence()
    const e = engine({
      ...SALE,
      sourceOfFunds: ['property_sale', 'property_sale', 'bogus' as never],
    })
    for (const who of [kit.client, kit.middle]) {
      expect(
        refusal(await readEvidence(kit.db, await who(), kit.storage, e, id, { documentId })),
      ).toMatchObject({ status: 403 })
    }
    expect(
      refusal(await readEvidence(kit.db, await forClient(), kit.storage, e, id, {})),
    ).toMatchObject({ fields: { documentId: 'required' } })
    // Only an evidence of this order, of its holder, of its category, not deleted: anything
    // else is refused before the engine is called.
    const other = await withEvidence()
    const wrongCategory = await kit.personalDocument(CLIENT_HOLDER, 'suitability_report')
    await kit.db
      .update(t.document)
      .set({ subscriptionId: id })
      .where(eq(t.document.id, wrongCategory))
    const foreign = await kit.personalDocument(seedId('holder', 'lp2-vie'), EVIDENCE_CATEGORY)
    await kit.db.update(t.document).set({ subscriptionId: id }).where(eq(t.document.id, foreign))
    const gone = (await withEvidence()).documentId
    await kit.db.update(t.document).set({ subscriptionId: id }).where(eq(t.document.id, gone))
    value(await deleteDocument(kit.db, await kit.middle(), gone, 'Déposé par erreur'))
    for (const [what, doc] of [
      ['another order', other.documentId],
      ['another category', wrongCategory],
      ['another holder', foreign],
      ['deleted', gone],
    ]) {
      expect(
        refusal(
          await readEvidence(kit.db, await forClient(), kit.storage, e, id, { documentId: doc }),
        ),
        what,
      ).toMatchObject({ fields: { documentId: 'required' } })
    }
    expect(e.calls).toBe(0)
    const read = value(
      await readEvidence(kit.db, await forClient(), kit.storage, e, id, { documentId }),
    )
    // Known origins only, once each.
    expect(read).toEqual({ documentId, ...SALE, read: 2 })
    // The line kept forever holds the codes and a digest, never the text read.
    const [line] = await kit.db
      .select({ after: t.timelineEvent.after })
      .from(t.timelineEvent)
      .where(and(eq(t.timelineEvent.subjectId, id), eq(t.timelineEvent.action, EVIDENCE_PROPOSED)))
    expect(JSON.stringify(line?.after).includes('Lyon')).toBe(false)
    // A kind outside the list is no kind.
    const odd = value(
      await readEvidence(
        kit.db,
        await forClient(),
        kit.storage,
        engine({ ...SALE, kind: 'facture' as never }),
        id,
        { documentId },
      ),
    )
    expect(odd.kind).toBeNull()
    await expect(
      readEvidence(kit.db, await forClient(), kit.storage, null, id, { documentId }),
    ).rejects.toBeInstanceOf(ReadingUnavailable)
  })

  it('marks each answer kept as read or corrected, and all kept as an accepted proposal', async () => {
    const AS_READ = {
      sourceOfFunds: ['property_sale'],
      sourceOfFundsDetail: SALE.sourceOfFundsDetail,
    }
    /** An order whose evidence was read, filled once with it. */
    const filled = async (input: Parameters<typeof fill>[3]) => {
      const { id, documentId } = await withEvidence()
      value(
        await readEvidence(kit.db, await forClient(), kit.storage, engine(SALE), id, {
          documentId,
        }),
      )
      value(await fill(kit.db, await forClient(), id, { evidence: origin(documentId), ...input }))
      return { documentId, line: await lastFilling(id) }
    }
    // All as read: an accepted proposal, the origin of the evidence on its own line.
    const accepted = await filled({ answers: AS_READ })
    expect(accepted.line).toMatchObject({
      source: 'ai_proposal_accepted',
      after: {
        reading: {
          documentId: accepted.documentId,
          kind: 'sale_certificate',
          fields: { sourceOfFunds: 'read', sourceOfFundsDetail: 'read' },
        },
        evidence: origin(accepted.documentId),
      },
    })
    expect(
      (
        await filled({
          answers: { sourceOfFunds: ['property_sale'], sourceOfFundsDetail: 'Vente à Lyon.' },
        })
      ).line,
    ).toMatchObject({
      source: 'in_app',
      after: { reading: { fields: { sourceOfFunds: 'read', sourceOfFundsDetail: 'corrected' } } },
    })
    // Answers as read, with an amount the adviser typed beside them: the line is theirs.
    expect((await filled({ amount: 2_100_000, answers: AS_READ })).line).toMatchObject({
      source: 'in_app',
      after: { reading: { fields: { sourceOfFunds: 'read', sourceOfFundsDetail: 'read' } } },
    })
  })

  it('marks nothing from the reading of another document than the evidence given', async () => {
    const AS_READ = { sourceOfFunds: ['property_sale'] }
    const unmarked = async (id: string) => {
      const line = await lastFilling(id)
      return [line?.source, 'reading' in ((line?.after as object | undefined) ?? {})]
    }
    // A read, then B dropped and saved unread: A's reading is not B's.
    const swapped = await withEvidence()
    value(
      await readEvidence(kit.db, await forClient(), kit.storage, engine(SALE), swapped.id, {
        documentId: swapped.documentId,
      }),
    )
    const other = await drop(swapped.id)
    value(
      await fill(kit.db, await forClient(), swapped.id, {
        answers: AS_READ,
        evidence: origin(other),
      }),
    )
    expect(await unmarked(swapped.id)).toEqual(['in_app', false])
    // A read, then filled by hand with no evidence given: the answers are the adviser's.
    const byHand = await withEvidence()
    value(
      await readEvidence(kit.db, await forClient(), kit.storage, engine(SALE), byHand.id, {
        documentId: byHand.documentId,
      }),
    )
    value(await fill(kit.db, await forClient(), byHand.id, { answers: AS_READ }))
    expect(await unmarked(byHand.id)).toEqual(['in_app', false])
  })

  it('gives the evidence its origin at « Enregistrer », once, by the adviser who dropped it', async () => {
    const { id, documentId } = await withEvidence()
    const today = parisDay(new Date())
    const save = async (
      evidence: Record<string, unknown>,
      who: () => Promise<Writer> = forClient,
    ) =>
      fill(kit.db, await who(), id, {
        answers: { sourceOfFunds: ['property_sale'] },
        evidence: { documentId, source: 'email', receivedAt: today, ...evidence },
      })
    for (const [evidence, field, why] of [
      [{ documentId: '00000000-0000-4000-8000-000000000000' }, 'evidence.documentId', 'unknown'],
      [{ documentId: 'pas-un-id' }, 'evidence.documentId', 'unknown'],
      [{ documentId: '0'.repeat(36) }, 'evidence.documentId', 'unknown'],
      [{ source: 'phone' }, 'evidence.source', 'invalid'],
      [{ receivedAt: undefined }, 'evidence.receivedAt', 'required'],
      [{ receivedAt: '30/11/2026' }, 'evidence.receivedAt', 'invalid'],
      [{ receivedAt: '2999-01-01' }, 'evidence.receivedAt', 'future'],
    ] as const) {
      expect(refusal(await save(evidence)), why).toMatchObject({
        status: 400,
        fields: { [field]: why },
      })
    }
    // Only its uploader gives it an origin: not the client, nor the adviser for a piece the middle
    // office filed.
    expect(refusal(await save({}, kit.client))).toMatchObject({
      fields: { 'evidence.documentId': 'unknown' },
    })
    const middle = await kit.middle()
    const prepared = value(
      await prepareUpload(kit.db, middle, kit.storage, {
        holderId: CLIENT_HOLDER,
        subscriptionId: id,
        mimeType: 'application/pdf',
        sizeBytes: PDF.length,
      }),
    )
    await kit.storage.write?.(prepared.key, PDF)
    const theirs = value(
      await registerUpload(kit.db, middle, kit.storage, {
        holderId: CLIENT_HOLDER,
        subscriptionId: id,
        key: prepared.key,
        category: EVIDENCE_CATEGORY,
        title: 'Justificatif d’origine des fonds',
        mimeType: 'application/pdf',
      }),
    ).id
    expect(refusal(await save({ documentId: theirs }))).toMatchObject({
      fields: { 'evidence.documentId': 'unknown' },
    })
    // Nor another piece the adviser dropped on the order: the evidence only.
    expect(refusal(await save({ documentId: await drop(id, 'subscription_form') }))).toMatchObject({
      fields: { 'evidence.documentId': 'unknown' },
    })
    // Nor the client's own drop, given by the client: the origin is an adviser's.
    const client = await kit.client()
    const key = `holders/${CLIENT_HOLDER}/${randomUUID()}`
    await kit.storage.write?.(key, PDF)
    const hers = value(
      await registerUpload(kit.db, client, kit.storage, {
        holderId: CLIENT_HOLDER,
        subscriptionId: id,
        key,
        category: EVIDENCE_CATEGORY,
        title: 'Justificatif d’origine des fonds',
        mimeType: 'application/pdf',
      }),
    ).id
    expect(refusal(await save({ documentId: hers }, kit.client))).toMatchObject({
      fields: { 'evidence.documentId': 'unknown' },
    })
    value(await save({}))
    const [doc] = await kit.db
      .select({ source: t.document.source })
      .from(t.document)
      .where(eq(t.document.id, documentId))
    const [filled] = await kit.db
      .select({ after: t.timelineEvent.after })
      .from(t.timelineEvent)
      .where(
        and(eq(t.timelineEvent.subjectId, id), eq(t.timelineEvent.action, 'subscription.filled')),
      )
      .orderBy(desc(t.timelineEvent.seq))
      .limit(1)
    const listed = value(
      await listDocuments(kit.db, (await kit.adviser()).rights, CLIENT_HOLDER),
    ).find((d) => d.id === documentId)
    expect([
      doc?.source,
      (filled?.after as { evidence?: unknown } | undefined)?.evidence,
      listed?.receivedAt,
    ]).toEqual(['email', { documentId, source: 'email', receivedAt: today }, today])
    // Once: the origin given stays.
    expect(refusal(await save({ source: 'post' }))).toMatchObject({
      fields: { 'evidence.documentId': 'already_given' },
    })
    // Given alone, beside no answer: the order is unchanged, the origin given.
    const other = await withEvidence()
    const alone = value(
      await fill(kit.db, await forClient(), other.id, {
        evidence: { documentId: other.documentId, source: 'meeting', receivedAt: today },
      }),
    )
    const [given] = await kit.db
      .select({ source: t.document.source })
      .from(t.document)
      .where(eq(t.document.id, other.documentId))
    expect([alone.status, given?.source]).toEqual(['awaiting_investor', 'meeting'])
    // An evidence of another order of the holder, dropped by the same adviser: not this order's.
    const elsewhere = await withEvidence()
    expect(
      refusal(
        await fill(kit.db, await forClient(), other.id, {
          evidence: origin(elsewhere.documentId),
        }),
      ),
    ).toMatchObject({ fields: { 'evidence.documentId': 'unknown' } })
    // It arrived before it was dropped in the app, never after.
    const late = await withEvidence()
    await kit.db
      .update(t.document)
      .set({ createdAt: new Date(Date.now() - 3 * 86_400_000) })
      .where(eq(t.document.id, late.documentId))
    expect(
      refusal(
        await fill(kit.db, await forClient(), late.id, { evidence: origin(late.documentId) }),
      ),
    ).toMatchObject({ fields: { 'evidence.receivedAt': 'future' } })
    // A deleted evidence takes no origin.
    const gone = await withEvidence()
    value(await deleteDocument(kit.db, await kit.middle(), gone.documentId, 'Doublon'))
    expect(
      refusal(
        await fill(kit.db, await forClient(), gone.id, {
          evidence: { documentId: gone.documentId, source: 'email', receivedAt: today },
        }),
      ),
    ).toMatchObject({ fields: { 'evidence.documentId': 'unknown' } })
  })

  it('lets the adviser withdraw the evidence they dropped, until its origin is given', async () => {
    const withdraw = async (documentId: string, who: () => Promise<Writer> = forClient) =>
      deleteDocument(kit.db, await who(), documentId, '')
    const { id, documentId } = await withEvidence()
    // Not a piece of the middle office's, nor an id that is none.
    const middle = await kit.middle()
    const prepared = value(
      await prepareUpload(kit.db, middle, kit.storage, {
        holderId: CLIENT_HOLDER,
        subscriptionId: id,
        mimeType: 'application/pdf',
        sizeBytes: PDF.length,
      }),
    )
    await kit.storage.write?.(prepared.key, PDF)
    const theirs = value(
      await registerUpload(kit.db, middle, kit.storage, {
        holderId: CLIENT_HOLDER,
        subscriptionId: id,
        key: prepared.key,
        category: EVIDENCE_CATEGORY,
        title: 'Justificatif d’origine des fonds',
        mimeType: 'application/pdf',
      }),
    ).id
    // Nor another piece the adviser dropped on the order: the evidence only.
    const notEvidence = await drop(id, 'subscription_form')
    for (const other of [theirs, notEvidence, '0'.repeat(36), 'pas-un-id']) {
      expect(refusal(await withdraw(other))).toMatchObject({ status: 404 })
    }
    // Their own, still in the app: withdrawn, and said.
    expect(value(await withdraw(documentId))).toEqual({ id: documentId })
    const [gone] = await kit.db
      .select({ deletedAt: t.document.deletedAt })
      .from(t.document)
      .where(eq(t.document.id, documentId))
    const [line] = await kit.db
      .select({ action: t.timelineEvent.action, after: t.timelineEvent.after })
      .from(t.timelineEvent)
      .where(eq(t.timelineEvent.subjectId, documentId))
      .orderBy(desc(t.timelineEvent.seq))
      .limit(1)
    expect([gone?.deletedAt instanceof Date, line]).toEqual([
      true,
      { action: 'document.deleted', after: { withdrawnBy: 'adviser', subscriptionId: id } },
    ])
    expect(refusal(await withdraw(documentId))).toMatchObject({ status: 404 })
    // Its origin given, it stays: the middle office alone removes it.
    const kept = await drop(id)
    value(await fill(kit.db, await forClient(), id, { evidence: origin(kept) }))
    expect(refusal(await withdraw(kept))).toMatchObject({
      status: 409,
      error: 'wrong_status',
      current: 'origin_given',
    })
    // The order taken back by the client: no longer the adviser's to fill.
    const late = await drop(id)
    value(await act(kit.db, await kit.client(), id, 'complete'))
    expect(refusal(await withdraw(late))).toMatchObject({ status: 409 })
  })

  it('is no longer offered once the client took the order back', async () => {
    const { id, documentId } = await withEvidence()
    value(await act(kit.db, await kit.client(), id, 'complete'))
    expect(
      refusal(
        await readEvidence(kit.db, await forClient(), kit.storage, engine(SALE), id, {
          documentId,
        }),
      ),
    ).toMatchObject({ status: 409 })
  })
})
