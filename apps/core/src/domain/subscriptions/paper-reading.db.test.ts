import { randomUUID } from 'node:crypto'
import { and, eq, gte } from 'drizzle-orm'
import { afterAll, beforeAll, describe, expect, it } from 'vitest'
import * as t from '../db/schema'
import { CAPS, DOCUMENT_READ } from '../demo/caps'
import { setLimit } from '../demo/limit-testing'
import { parisDay } from '../documents/received'
import { prepareUpload, registerUpload } from '../documents/service'
import { parisDayStart } from '../outbox/outside'
import { accountOf } from '../payments/mandate'
import { getSubscription, holderNames } from '../reads'
import { shareClassId } from '../seed/funds'
import { CLIENT_HOLDER, type Kit, openKit, PEOPLE, refusal, value } from '../test-kit'
import { EVIDENCE_CATEGORY, readEvidence } from './evidence-reading'
import { PAPER_FILED, PAPER_FORM, PAPER_MANDATE } from './paper'
import type { FormRead, MandateRead } from './paper-checks'
import {
  type PaperEngine,
  paperReadingBy,
  ReadingUnavailable,
  readForFiling,
  readPaper,
} from './paper-reading'
import { act, createDraft, fill } from './service'

/**
 * The automatic reading of a paper form (#243, D2 PAR-33), with an engine of the test: the
 * order and the holder's file give what the form must say, and a form that differs blocks the
 * filing.
 */
let kit: Kit
beforeAll(async () => {
  kit = await openKit()
}, 180_000)
afterAll(async () => kit?.close())

const PDF = Buffer.from('%PDF-1.7\n% demonstration\n')
const TODAY = parisDay(new Date())

async function toSign(answers?: Record<string, unknown>): Promise<string> {
  const draft = value(
    await createDraft(kit.db, await kit.adviser(), {
      holderId: CLIENT_HOLDER,
      shareClassId: shareClassId('onevest-capital-europe-3', 'A'),
      amount: 2_000_000,
      entryFeeBp: 150,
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

async function scan(subscriptionId: string, category = PAPER_FORM) {
  const w = { ...(await kit.adviser()), onBehalfOfHolderId: CLIENT_HOLDER }
  const prepared = value(
    await prepareUpload(kit.db, w, kit.storage, {
      holderId: CLIENT_HOLDER,
      subscriptionId,
      mimeType: 'application/pdf',
      sizeBytes: PDF.length,
    }),
  )
  await kit.storage.write?.(prepared.key, PDF)
  return value(
    await registerUpload(kit.db, w, kit.storage, {
      holderId: CLIENT_HOLDER,
      subscriptionId,
      key: prepared.key,
      category,
      title: 'Bulletin signé sur papier',
      mimeType: 'application/pdf',
    }),
  ).id
}

/** What a form of client 1's order says, read well. */
async function goodForm(): Promise<FormRead> {
  const name = (await holderNames(kit.db, [CLIENT_HOLDER])).get(CLIENT_HOLDER) as string
  return {
    subscriber: name.toUpperCase(),
    fund: 'VCE 3',
    shareClass: 'A',
    amount: 2_000_000,
    entryFeeBp: 150,
    signed: true,
    signedOn: TODAY,
    receivedOn: TODAY,
  }
}

const engine = (form: FormRead, mandate?: MandateRead): PaperEngine & { seen: Buffer[] } => {
  const seen: Buffer[] = []
  return {
    seen,
    form: async (s) => {
      seen.push(s.bytes)
      return form
    },
    mandate: async (s) => {
      seen.push(s.bytes)
      if (!mandate) throw new Error('no mandate to read')
      return mandate
    },
  }
}

/** The adviser's readings today, from the earlier tests. */
const usedToday = async () =>
  (
    await kit.db
      .select({ id: t.timelineEvent.id })
      .from(t.timelineEvent)
      .where(
        and(
          eq(t.timelineEvent.action, DOCUMENT_READ),
          eq(t.timelineEvent.actorUserId, PEOPLE.adviser),
          gte(t.timelineEvent.occurredAt, parisDayStart(new Date())),
        ),
      )
  ).length

/** Where the filing's line came from. */
const filedSource = async (id: string) =>
  (
    await kit.db
      .select({ source: t.timelineEvent.source })
      .from(t.timelineEvent)
      .where(and(eq(t.timelineEvent.subjectId, id), eq(t.timelineEvent.action, PAPER_FILED)))
  )[0]?.source

const order = async (id: string) =>
  (
    await kit.db.select().from(t.subscription).where(eq(t.subscription.id, id))
  )[0] as typeof t.subscription.$inferSelect

describe('the automatic reading of a paper form', () => {
  it('reads the scan filed, and passes a form that is the order', async () => {
    const id = await toSign({ paymentMethod: 'transfer' })
    const form = await scan(id)
    const good = await goodForm()
    const e = engine(good)
    const sub = await order(id)
    const read = await kit.db.transaction((tx) =>
      readPaper(tx, e, kit.storage, sub, { form, mandate: null }),
    )
    expect(read.conform).toBe(true)
    expect(read.fields).toEqual({})
    expect(e.seen.every((b) => b.equals(PDF))).toBe(true)
    // Where each line was read (D2 PAR-33-papier): a page of the form, or null; the form's
    // own fields carry none of it.
    expect([read.formPages, read.formPageCount, 'pages' in read.form]).toEqual([
      {
        subscriber: null,
        fundAndClass: null,
        amountAndFees: null,
        signature: null,
        receivedOn: null,
      },
      null,
      false,
    ])
    const paged = await kit.db.transaction((tx) =>
      readPaper(
        tx,
        engine({
          ...good,
          pageCount: 4,
          pages: { subscriber: 1, fundAndClass: 0, amountAndFees: 2, signature: 9, receivedOn: 4 },
        } as FormRead),
        kit.storage,
        sub,
        { form, mandate: null },
      ),
    )
    // A page outside the scan is no page.
    expect([paged.formPages, paged.formPageCount, 'pages' in paged.form]).toEqual([
      { subscriber: 1, fundAndClass: null, amountAndFees: 2, signature: null, receivedOn: 4 },
      4,
      false,
    ])
    // Nobody else spends a reading: the right is checked first.
    const before = e.seen.length
    for (const who of [kit.client, kit.middle]) {
      expect(
        refusal(
          await act(kit.db, await who(), id, 'file_paper_form', {
            documentId: form,
            receivedAt: TODAY,
            paperReading: paperReadingBy(e, kit.storage),
          }),
        ),
      ).toMatchObject({ status: 403 })
    }
    expect(e.seen.length).toBe(before)
    // Filed on a reading that found its pages, a long name, and a key no form has.
    const long = `${good.subscriber}${'.'.repeat(200)}`
    const p = engine({
      ...good,
      subscriber: long,
      stray: 'x',
      pageCount: 4,
      pages: { subscriber: 1, fundAndClass: 1, amountAndFees: 2, signature: 4, receivedOn: 4 },
    } as FormRead)
    value(
      await act(kit.db, await kit.adviser(), id, 'file_paper_form', {
        documentId: form,
        receivedAt: TODAY,
        paperReading: paperReadingBy(p, kit.storage),
      }),
    )
    expect([e.seen.length, p.seen.length]).toEqual([before, 1])
    // The day kept is the day read: an accepted proposal (foundations 11.1, point 3).
    expect(await filedSource(id)).toBe('ai_proposal_accepted')
    // What was read, kept for the middle office (D3 BO-21-papier).
    const shown = value(await getSubscription(kit.db, (await kit.middle()).rights, id))
    // Each answer by name, a text read no longer than a line of a form.
    expect(shown.paperSignature?.reading).toEqual({
      form: { ...good, subscriber: long.slice(0, 120) },
      formChecks: {
        subscriber: 'conform',
        fundAndClass: 'conform',
        amountAndFees: 'conform',
        signature: 'conform',
      },
      formPages: { subscriber: 1, fundAndClass: 1, amountAndFees: 2, signature: 4, receivedOn: 4 },
      formPageCount: 4,
      mandatePageCount: null,
      mandate: null,
      mandateChecks: null,
    })
  })

  it('blocks a form that differs from the order: amount, fees, subscriber, date', async () => {
    const id = await toSign({ paymentMethod: 'transfer' })
    const form = await scan(id)
    const good = await goodForm()
    for (const [wrong, field] of [
      [{ amount: 3_000_000 }, 'amountAndFees'],
      [{ entryFeeBp: 0 }, 'amountAndFees'],
      [{ subscriber: 'Florent Vételay' }, 'subscriber'],
      [{ shareClass: 'B' }, 'fundAndClass'],
      [{ signedOn: '2020-01-02' }, 'signature'],
      [{ signed: null }, 'signature'],
    ] as const) {
      expect(
        refusal(
          await act(kit.db, await kit.adviser(), id, 'file_paper_form', {
            documentId: form,
            receivedAt: TODAY,
            paperReading: paperReadingBy(engine({ ...good, ...wrong }), kit.storage),
          }),
        ),
      ).toMatchObject({
        status: 400,
        fields: { documentId: 'differs', [field]: expect.any(String) },
      })
    }
  })

  it('checks the paper mandate against the account of the file', async () => {
    const id = await toSign()
    const form = await scan(id)
    const mandate = await scan(id, PAPER_MANDATE)
    const account = await accountOf(kit.db, CLIENT_HOLDER)
    expect(account).not.toBeNull()
    const goodForm_ = await goodForm()
    const good: MandateRead = {
      holder: account?.holder ?? null,
      iban: (account?.iban ?? '').toLowerCase(),
      signed: true,
    }
    const file = async (m: MandateRead) =>
      act(kit.db, await kit.adviser(), id, 'file_paper_form', {
        documentId: form,
        mandateDocumentId: mandate,
        receivedAt: TODAY,
        paperReading: paperReadingBy(engine(await goodForm(), m), kit.storage),
      })
    expect(refusal(await file({ ...good, iban: 'FR7699999999999999999999999' }))).toMatchObject({
      status: 400,
      fields: { documentId: 'differs', 'mandate.account': 'differs' },
    })
    expect(refusal(await file({ ...good, signed: null }))).toMatchObject({
      fields: { 'mandate.signature': 'missing' },
    })
    // The day beside the holder's signature is read and shown, not checked.
    const sub = await order(id)
    const dated = await kit.db.transaction((tx) =>
      readPaper(tx, engine(goodForm_, { ...good, signedOn: '2026-11-29' }), kit.storage, sub, {
        form,
        mandate,
      }),
    )
    const undated = await kit.db.transaction((tx) =>
      readPaper(tx, engine(goodForm_, good), kit.storage, sub, { form, mandate }),
    )
    expect([dated.mandate?.signedOn, undated.mandate?.signedOn]).toEqual(['2026-11-29', null])
    // The mandate's pages are counted, and only a whole number from 1 is one.
    const counted = async (pageCount: number) =>
      (
        await kit.db.transaction((tx) =>
          readPaper(tx, engine(goodForm_, { ...good, pageCount }), kit.storage, sub, {
            form,
            mandate,
          }),
        )
      ).mandatePageCount
    expect([await counted(2), await counted(0), await counted(1.5)]).toEqual([2, null, null])
    const longHolder = `${good.holder}${'.'.repeat(200)}`
    value(await file({ ...good, holder: longHolder, pageCount: 1 }))
    // The mandate kept for the middle office, without its IBAN: the file holds it.
    const kept = value(await getSubscription(kit.db, (await kit.middle()).rights, id))
      .paperSignature?.reading
    expect([kept?.mandate, kept?.mandateChecks, kept?.mandatePageCount]).toEqual([
      { holder: longHolder.slice(0, 120), signed: true, signedOn: null },
      { holder: 'conform', account: 'conform', signature: 'conform' },
      1,
    ])
  })

  it('records a day the adviser changed as theirs', async () => {
    const id = await toSign({ paymentMethod: 'transfer' })
    const form = await scan(id)
    const read = { ...(await goodForm()), receivedOn: null }
    value(
      await act(kit.db, await kit.adviser(), id, 'file_paper_form', {
        documentId: form,
        receivedAt: TODAY,
        paperReading: paperReadingBy(engine(read), kit.storage),
      }),
    )
    expect(await filedSource(id)).toBe('in_app')
  })

  it('does not file a form as arrived before the day it was signed', async () => {
    const id = await toSign({ paymentMethod: 'transfer' })
    const form = await scan(id)
    // Attested two days ago, signed today, the box of page 4 left empty.
    await kit.db
      .update(t.subscription)
      .set({ statusChangedAt: new Date(Date.now() - 2 * 86_400_000) })
      .where(eq(t.subscription.id, id))
    const read = { ...(await goodForm()), receivedOn: null }
    const file = async (receivedAt: string) =>
      act(kit.db, await kit.adviser(), id, 'file_paper_form', {
        documentId: form,
        receivedAt,
        paperReading: paperReadingBy(engine(read), kit.storage),
      })
    const yesterday = parisDay(new Date(Date.now() - 86_400_000))
    expect(refusal(await file(yesterday))).toMatchObject({
      status: 400,
      fields: { receivedAt: 'before_signature' },
    })
    value(await file(TODAY))
  })

  it('does not file on a reading of the order before it changed', async () => {
    const id = await toSign({ paymentMethod: 'transfer' })
    const form = await scan(id)
    const good = await goodForm()
    // The order changes while the engine reads: its verdict was on another order.
    const racing: PaperEngine = {
      form: async () => {
        await kit.db
          .update(t.subscription)
          .set({ amount: 2_500_000 })
          .where(eq(t.subscription.id, id))
        return good
      },
      mandate: async () => ({ holder: null, iban: null, signed: null }),
    }
    expect(
      refusal(
        await act(kit.db, await kit.adviser(), id, 'file_paper_form', {
          documentId: form,
          receivedAt: TODAY,
          paperReading: paperReadingBy(racing, kit.storage),
        }),
      ),
    ).toEqual(expect.objectContaining({ status: 400, fields: { documentId: 'differs' } }))
  })

  it('spends the day of the account that reads, and stops at its cap', async () => {
    const id = await toSign({ paymentMethod: 'transfer' })
    const form = await scan(id)
    const e = engine(await goodForm())
    const reads = () =>
      kit.db
        .select({ by: t.timelineEvent.actorUserId, after: t.timelineEvent.after })
        .from(t.timelineEvent)
        .where(and(eq(t.timelineEvent.subjectId, id), eq(t.timelineEvent.action, DOCUMENT_READ)))
    await setLimit(kit.db, CAPS.readings.parameter, (await usedToday()) + 1)
    const file = async (receivedAt: string) =>
      act(kit.db, await kit.adviser(), id, 'file_paper_form', {
        documentId: form,
        receivedAt,
        paperReading: paperReadingBy(e, kit.storage),
      })
    // A filing refused on what it was given spends nothing: the engine is not called.
    expect(refusal(await file('2020-01-02'))).toMatchObject({
      fields: { receivedAt: 'before_attestation' },
    })
    expect([await reads(), e.seen.length]).toEqual([[], 0])
    e.form = async (s) => {
      e.seen.push(s.bytes)
      return { ...(await goodForm()), amount: 1 }
    }
    // A form refused on its reading spent it.
    expect(refusal(await file(TODAY))).toMatchObject({ fields: { documentId: 'differs' } })
    expect(await reads()).toEqual([
      { by: PEOPLE.adviser, after: { formDocumentId: form, mandateDocumentId: null } },
    ])
    const seen = e.seen.length
    expect(refusal(await file(TODAY))).toMatchObject({
      status: 429,
      error: 'daily_cap',
      feature: 'readings',
    })
    expect(e.seen.length).toBe(seen)
    await setLimit(kit.db, CAPS.readings.parameter, null)
  })

  it('refuses past the cap on every way in that reads, before the engine is called', async () => {
    let called = 0
    const counting: PaperEngine = {
      form: async () => {
        called += 1
        return goodForm()
      },
      mandate: async () => {
        called += 1
        throw new Error('no mandate')
      },
    }
    const evidence = {
      evidence: async () => {
        called += 1
        return { kind: null, sourceOfFunds: [], sourceOfFundsDetail: null }
      },
    }
    const forClient = async () => ({ ...(await kit.adviser()), onBehalfOfHolderId: CLIENT_HOLDER })
    /** Each entry point that spends `CAPS.readings`, on an order it may read. */
    const ways: Record<string, () => Promise<{ ok: boolean }>> = {
      file_paper_form: async () => {
        const id = await toSign({ paymentMethod: 'transfer' })
        const documentId = await scan(id)
        return act(kit.db, await kit.adviser(), id, 'file_paper_form', {
          documentId,
          receivedAt: TODAY,
          paperReading: paperReadingBy(counting, kit.storage),
        })
      },
      paper_reading: async () => {
        const id = await toSign({ paymentMethod: 'transfer' })
        const documentId = await scan(id)
        return readForFiling(kit.db, await kit.adviser(), kit.storage, counting, id, {
          documentId,
        })
      },
      evidence_reading: async () => {
        const draft = value(
          await createDraft(kit.db, await kit.adviser(), {
            holderId: CLIENT_HOLDER,
            shareClassId: shareClassId('onevest-capital-europe-3', 'A'),
            amount: 2_000_000,
          }),
        )
        value(await act(kit.db, await kit.adviser(), draft.id, 'send_to_client'))
        const documentId = await scan(draft.id, EVIDENCE_CATEGORY)
        return readEvidence(kit.db, await forClient(), kit.storage, evidence, draft.id, {
          documentId,
        })
      },
    }
    for (const [way, run] of Object.entries(ways)) {
      const cap = await usedToday()
      await setLimit(kit.db, CAPS.readings.parameter, cap)
      called = 0
      expect(refusal((await run()) as Parameters<typeof refusal>[0]), way).toMatchObject({
        status: 429,
        feature: 'readings',
      })
      expect([way, called]).toEqual([way, 0])
    }
    await setLimit(kit.db, CAPS.readings.parameter, null)
  })

  it('says it cannot read a scan that is not there', async () => {
    const id = await toSign({ paymentMethod: 'transfer' })
    // Deleted, or never registered: nothing to read.
    const form = randomUUID()
    const [sub, good] = [await order(id), await goodForm()]
    await expect(
      kit.db.transaction((tx) =>
        readPaper(tx, engine(good), kit.storage, sub, { form, mandate: null }),
      ),
    ).rejects.toBeInstanceOf(ReadingUnavailable)
  })
})
