import { and, eq } from 'drizzle-orm'
import { afterAll, beforeAll, describe, expect, it } from 'vitest'
import { authorize } from '../access/authorize'
import * as t from '../db/schema'
import { CAPS } from '../demo/caps'
import { setLimit } from '../demo/limit-testing'
import { downloadUrl } from '../documents/service'
import { insertLaunchedQuarter } from '../seed'
import { seedId } from '../seed/ids'
import { type Kit, openKit, PEOPLE, refusal, TEST_SECRET, value } from '../test-kit'
import {
  changeBillingAccount,
  depositInvoice,
  type InvoiceEngine,
  prepareFirmUpload,
  readFirmInvoice,
  readFirmRib,
  requestBillingCode,
} from './billing'
import { getStatement, statementPdf, validateInvoice } from './service'

/**
 * D2 v147: « Déposer ma facture » (PAR-53, states 2 and 3) and « Changer de compte » (PAR-60,
 * state 3). The firm head drops its file, reads what the engine read, and saves it; nobody else
 * reads the file.
 */
let kit: Kit
const FIRM = seedId('organisation', 'firm-helianthe')
const ADMIN = seedId('user', 'adviser-admin')
const LORMEL = seedId('user', 'other-adviser')
const OTHER = seedId('organisation', 'firm-lormel')
const Q3 = seedId('retro_statement', 'firm-helianthe:2026-T3')
const Q1 = seedId('retro_statement', 'firm-helianthe:2026-T1')
const PDF = Buffer.from('%PDF-1.7\n% demonstration\n')
const NEW_IBAN = 'FR76 3000 6000 0112 3456 7890 189'
let read = { number: 'HP-2026-031' as string | null, amount: 326_314 as number | null }
const engine: InvoiceEngine & {
  rib: () => Promise<{ iban: string; bic: string; accountHolder: string }>
} = {
  invoice: async () => read,
  rib: async () => ({ iban: NEW_IBAN, bic: 'AGRIFRPP', accountHolder: 'Hélianthe Patrimoine' }),
}

/** The firm head drops a PDF: the signed URL's key, the bytes put there. */
async function drop(as: string = ADMIN) {
  const w = await kit.as(as, 'partner')
  const { key } = value(
    await prepareFirmUpload(kit.db, w, kit.storage, {
      mimeType: 'application/pdf',
      sizeBytes: PDF.length,
    }),
  )
  kit.storage.objects.set(key, PDF)
  return { key, mimeType: 'application/pdf', title: 'facture-t3.pdf' }
}

beforeAll(async () => {
  kit = await openKit()
  // 2026 Q3 as BO-84 launches it: the seed leaves it to the demo (#438).
  await insertLaunchedQuarter(kit.db)
}, 180_000)
afterAll(async () => kit?.close())

describe('« Déposer ma facture » (PAR-53)', () => {
  it('reads the invoice, refuses an amount that is not the statement’s, then takes it', async () => {
    const nadia = await kit.as(ADMIN, 'partner')
    const dropped = await drop()
    const got = value(await readFirmInvoice(kit.db, nadia, kit.storage, engine, Q3, dropped))
    expect(got).toMatchObject({ number: 'HP-2026-031', amount: 326_314 })
    const [doc] = await kit.db.select().from(t.document).where(eq(t.document.id, got.documentId))
    expect(doc).toMatchObject({ class: 'firm', adviserFirmId: FIRM, category: 'firm_invoice' })
    // State 3: the amount read is not the statement's.
    expect(
      refusal(
        await depositInvoice(kit.db, nadia, Q3, {
          documentId: got.documentId,
          number: 'HP-2026-031',
          amount: 326_300,
        }),
      ),
    ).toMatchObject({ status: 400, fields: { amount: 'mismatch' } })
    const row = value(
      await depositInvoice(kit.db, nadia, Q3, {
        documentId: got.documentId,
        number: ' HP-2026-031 ',
        amount: 326_314,
      }),
    )
    expect([row.status, row.holdReasons]).toEqual(['invoice_received', ['attestation_missing']])
    const s = value(await getStatement(kit.db, nadia.rights, Q3))
    expect(s.invoice).toMatchObject({
      issuer: 'firm',
      number: 'HP-2026-031',
      documentId: got.documentId,
      receivedBy: 'Nadia Ferrand',
    })
    // The firm's own invoice: nothing to validate, no 1vest invoice to print, and once only.
    expect(refusal(await validateInvoice(kit.db, nadia, Q3))).toMatchObject({ status: 409 })
    expect(refusal(await statementPdf(kit.db, nadia.rights, Q3, 'invoice'))).toMatchObject({
      status: 404,
    })
    expect(
      refusal(
        await depositInvoice(kit.db, nadia, Q3, {
          documentId: got.documentId,
          number: 'HP-2026-031',
          amount: 326_314,
        }),
      ),
    ).toMatchObject({ status: 409, current: 'invoice_received' })
    const [line] = await kit.db
      .select()
      .from(t.timelineEvent)
      .where(
        and(
          eq(t.timelineEvent.subjectId, Q3),
          eq(t.timelineEvent.action, 'retro_statement.invoice_deposited'),
        ),
      )
    // What was read is kept for 1vest, and whether the head kept it.
    expect(line).toMatchObject({
      actorUserId: ADMIN,
      after: { asRead: { number: true, amount: true } },
    })
    const [kept] = await kit.db
      .select({ after: t.timelineEvent.after, visible: t.timelineEvent.visibleToClient })
      .from(t.timelineEvent)
      .where(eq(t.timelineEvent.action, 'firm.document_read'))
    expect(kept).toMatchObject({ visible: 'no', after: { number: 'HP-2026-031', amount: 326_314 } })
    // The file is its head's and the retrocession staff's (BO-84): an adviser of the firm 403,
    // another firm, an investor, the back office without the run 404, and no other path reaches it.
    // With what the viewer says of it (D2 v213): its format, weight and pages; the name it was
    // dropped under to the back office alone.
    await kit.db
      .update(t.document)
      .set({ fileName: 'facture-helianthe-t3.pdf' })
      .where(eq(t.document.id, got.documentId))
    const [stored] = await kit.db.select().from(t.document).where(eq(t.document.id, got.documentId))
    expect(value(await downloadUrl(kit.db, nadia, kit.storage, got.documentId))).toMatchObject({
      title: stored?.title,
      mimeType: stored?.mimeType,
      sizeBytes: stored?.sizeBytes,
      pageCount: stored?.pageCount ?? null,
      fileName: null,
    })
    expect(
      value(
        await downloadUrl(
          kit.db,
          await kit.as(PEOPLE.middle, 'backoffice'),
          kit.storage,
          got.documentId,
        ),
      ).fileName,
    ).toBe('facture-helianthe-t3.pdf')
    const julien = await kit.as(PEOPLE.adviser, 'partner')
    expect(refusal(await downloadUrl(kit.db, julien, kit.storage, got.documentId))).toMatchObject({
      status: 403,
    })
    for (const [who, audience] of [
      [LORMEL, 'partner'],
      [PEOPLE.client, 'investor'],
      [PEOPLE.compliance, 'backoffice'],
      [PEOPLE.admin, 'backoffice'],
    ] as const) {
      const w = await kit.as(who, audience)
      expect(refusal(await downloadUrl(kit.db, w, kit.storage, got.documentId))).toMatchObject({
        status: 404,
      })
      const decision = await authorize(kit.db, w.rights, 'document.read', {
        kind: 'document',
        id: got.documentId,
      })
      expect(decision.allowed).toBe(false)
    }
    await kit.db
      .update(t.retroStatement)
      .set({
        status: 'issued',
        invoiceIssuer: 'onevest',
        invoiceDocumentId: null,
        invoiceNumber: 'AF-2026-T3-0042',
        invoiceReceivedAt: null,
        invoiceReceivedBy: null,
      })
      .where(eq(t.retroStatement.id, Q3))
  })

  it('keeps the reading to the firm head, its own key, and a statement still « Émis »', async () => {
    const nadia = await kit.as(ADMIN, 'partner')
    const julien = await kit.as(PEOPLE.adviser, 'partner')
    expect(
      refusal(
        await prepareFirmUpload(kit.db, julien, kit.storage, {
          mimeType: 'application/pdf',
          sizeBytes: 10,
        }),
      ),
    ).toMatchObject({ status: 403 })
    const dropped = await drop()
    expect(
      refusal(await readFirmInvoice(kit.db, julien, kit.storage, engine, Q3, dropped)),
    ).toMatchObject({ status: 403 })
    const other = await kit.as(LORMEL, 'partner')
    expect(
      refusal(await readFirmInvoice(kit.db, other, kit.storage, engine, Q3, dropped)),
    ).toMatchObject({ status: 404 })
    // A key outside the firm's is not its file.
    const stray = {
      ...dropped,
      key: `firms/${seedId('organisation', 'firm-lormel')}/${crypto.randomUUID()}`,
    }
    expect(
      refusal(await readFirmInvoice(kit.db, nadia, kit.storage, engine, Q3, stray)),
    ).toMatchObject({ status: 400, fields: { key: 'not_this_firms' } })
    expect(
      refusal(await readFirmInvoice(kit.db, nadia, kit.storage, engine, Q1, dropped)),
    ).toMatchObject({ status: 409, current: 'paid' })
    // Nothing certain read: null, for the person to type.
    read = { number: null, amount: -1 }
    const got = value(await readFirmInvoice(kit.db, nadia, kit.storage, engine, Q3, dropped))
    expect([got.number, got.amount]).toEqual([null, null])
    read = { number: 'HP-2026-031', amount: 326_314 }
    // A RIB is not an invoice.
    const rib = value(await readFirmRib(kit.db, nadia, kit.storage, engine, await drop()))
    expect(
      refusal(
        await depositInvoice(kit.db, nadia, Q3, {
          documentId: rib.documentId,
          number: 'HP-2026-031',
          amount: 326_314,
        }),
      ),
    ).toMatchObject({ status: 400, fields: { documentId: 'unknown_document' } })
  })
})

describe('« Changer de compte » (PAR-60, state 3)', () => {
  it('reads the RIB, takes the account once the code is typed, and holds what is not paid', async () => {
    const nadia = await kit.as(ADMIN, 'partner')
    const rib = value(await readFirmRib(kit.db, nadia, kit.storage, engine, await drop()))
    expect(rib).toMatchObject({
      iban: NEW_IBAN.replace(/\s/g, ''),
      accountHolder: 'Hélianthe Patrimoine',
    })
    const sent = value(await requestBillingCode(kit.db, nadia, TEST_SECRET))
    expect(sent.to).toContain('•')
    const [mail] = await kit.db
      .select()
      .from(t.outboxMessage)
      .where(eq(t.outboxMessage.recipientUserId, ADMIN))
      .orderBy(t.outboxMessage.createdAt)
    expect(mail?.params).toMatchObject({ mode: 'billing_account' })
    expect(JSON.stringify(mail?.params)).not.toContain(sent.code)
    const input = { documentId: rib.documentId, iban: rib.iban }
    const wrong = sent.code === '000000' ? '111111' : '000000'
    expect(
      refusal(await changeBillingAccount(kit.db, nadia, input, wrong, TEST_SECRET)),
    ).toMatchObject({ status: 400, fields: { code: 'invalid' } })
    const changed = value(await changeBillingAccount(kit.db, nadia, input, sent.code, TEST_SECRET))
    expect(changed).toMatchObject({ country: 'FR76', ibanEnd: '0189' })
    const [line] = await kit.db
      .select({ after: t.timelineEvent.after })
      .from(t.timelineEvent)
      .where(eq(t.timelineEvent.action, 'firm.billing_account_changed'))
    expect(line?.after).toMatchObject({ asRead: { iban: true }, ibanEnd: '0189' })
    const [firm] = await kit.db.select().from(t.organisation).where(eq(t.organisation.id, FIRM))
    expect([firm?.billingIbanVerifiedOn, firm?.billingIbanVerifiedBy]).toEqual([null, null])
    expect(firm?.billingIbanChangedOn).toBe(changed.changedOn)
    const holds = await kit.db
      .select({ id: t.retroStatement.id, holds: t.retroStatement.holdReasons })
      .from(t.retroStatement)
      .where(eq(t.retroStatement.adviserFirmId, FIRM))
    expect(Object.fromEntries(holds.map((h) => [h.id, h.holds]))).toMatchObject({
      [Q3]: ['attestation_missing', 'bank_details_unverified'],
      [Q1]: [],
    })
    // The code is used once.
    expect(
      refusal(await changeBillingAccount(kit.db, nadia, input, sent.code, TEST_SECRET)),
    ).toMatchObject({ status: 400, fields: { code: 'invalid' } })
  })

  it('is the firm head’s act: an adviser 403, an IBAN that fails its check 400', async () => {
    const julien = await kit.as(PEOPLE.adviser, 'partner')
    expect(refusal(await requestBillingCode(kit.db, julien, TEST_SECRET))).toMatchObject({
      status: 403,
    })
    expect(
      refusal(await changeBillingAccount(kit.db, julien, {}, '123456', TEST_SECRET)),
    ).toMatchObject({ status: 403 })
    const nadia = await kit.as(ADMIN, 'partner')
    const rib = value(await readFirmRib(kit.db, nadia, kit.storage, engine, await drop()))
    expect(
      refusal(
        await changeBillingAccount(
          kit.db,
          nadia,
          { documentId: rib.documentId, iban: 'FR76 3000 6000 0112 3456 7890 188' },
          '123456',
          TEST_SECRET,
        ),
      ),
    ).toMatchObject({ status: 400, fields: { iban: 'invalid' } })
  })
})

describe('between two firms', () => {
  it('keeps each head to its own firm’s files', async () => {
    // Lormel's adviser made its head: the case that matters is one head against another firm.
    await kit.db
      .update(t.firmMembership)
      .set({ role: 'firm_admin' })
      .where(and(eq(t.firmMembership.userId, LORMEL), eq(t.firmMembership.adviserFirmId, OTHER)))
    try {
      const nadia = await kit.as(ADMIN, 'partner')
      const lormel = await kit.as(LORMEL, 'partner')
      const mine = value(await readFirmRib(kit.db, nadia, kit.storage, engine, await drop()))
      expect(
        refusal(await downloadUrl(kit.db, lormel, kit.storage, mine.documentId)),
      ).toMatchObject({ status: 404 })
      const theirs = value(
        await readFirmRib(kit.db, lormel, kit.storage, engine, await drop(LORMEL)),
      )
      expect(
        refusal(
          await changeBillingAccount(
            kit.db,
            nadia,
            { documentId: theirs.documentId, iban: NEW_IBAN },
            '123456',
            TEST_SECRET,
          ),
        ),
      ).toMatchObject({ status: 400, fields: { documentId: 'unknown_document' } })
      const [invoice] = await kit.db
        .insert(t.document)
        .values({
          class: 'firm',
          category: 'firm_invoice',
          title: 'facture.pdf',
          adviserFirmId: OTHER,
          visibility: 'holder',
          storageKey: `firms/${OTHER}/x`,
          mimeType: 'application/pdf',
          sizeBytes: 1,
          sha256: 'x',
          source: 'in_app',
        })
        .returning({ id: t.document.id })
      expect(
        refusal(
          await depositInvoice(kit.db, nadia, Q3, {
            documentId: invoice?.id,
            number: 'HP-2026-031',
            amount: 326_314,
          }),
        ),
      ).toMatchObject({ status: 400, fields: { documentId: 'unknown_document' } })
      // Six codes in an hour: the sixth is refused, no e-mail more.
      for (let i = 0; i < 5; i++) value(await requestBillingCode(kit.db, lormel, TEST_SECRET))
      expect(refusal(await requestBillingCode(kit.db, lormel, TEST_SECRET))).toMatchObject({
        status: 429,
      })
    } finally {
      await kit.db
        .update(t.firmMembership)
        .set({ role: 'adviser' })
        .where(and(eq(t.firmMembership.userId, LORMEL), eq(t.firmMembership.adviserFirmId, OTHER)))
    }
  })
})

describe('the day’s shares (#160)', () => {
  it('refuses an upload, then a reading, once the day’s share is spent', async () => {
    const nadia = await kit.as(ADMIN, 'partner')
    const dropped = await drop()
    for (const cap of [CAPS.uploads, CAPS.readings]) await setLimit(kit.db, cap.parameter, 0)
    let calls = 0
    const counted: InvoiceEngine = {
      invoice: async () => {
        calls += 1
        return read
      },
    }
    try {
      expect(
        refusal(
          await prepareFirmUpload(kit.db, nadia, kit.storage, {
            mimeType: 'application/pdf',
            sizeBytes: 10,
          }),
        ),
      ).toMatchObject({ status: 429, feature: 'uploads' })
      expect(
        refusal(await readFirmInvoice(kit.db, nadia, kit.storage, counted, Q3, dropped)),
      ).toMatchObject({ status: 429, feature: 'readings' })
      expect(calls).toBe(0)
    } finally {
      for (const cap of [CAPS.uploads, CAPS.readings]) await setLimit(kit.db, cap.parameter, null)
    }
  })
})

describe('the schema', () => {
  it('takes one invoice for one statement', async () => {
    const [doc] = await kit.db.select({ id: t.document.id }).from(t.document).limit(1)
    await kit.db
      .update(t.retroStatement)
      .set({ invoiceDocumentId: doc?.id })
      .where(eq(t.retroStatement.id, Q1))
    try {
      await expect(
        kit.db
          .update(t.retroStatement)
          .set({ invoiceDocumentId: doc?.id })
          .where(eq(t.retroStatement.id, Q3)),
      ).rejects.toThrow()
    } finally {
      await kit.db
        .update(t.retroStatement)
        .set({ invoiceDocumentId: null })
        .where(eq(t.retroStatement.id, Q1))
    }
  })

  it('ties a firm’s file to its firm, and a firm’s code to its firm only', async () => {
    const base = {
      category: 'firm_rib',
      title: 'rib.pdf',
      visibility: 'holder' as const,
      storageKey: 'firms/x',
      mimeType: 'application/pdf',
      sizeBytes: 1,
      sha256: 'x',
      source: 'in_app',
    }
    await expect(kit.db.insert(t.document).values({ ...base, class: 'firm' })).rejects.toThrow()
    await expect(
      kit.db.insert(t.document).values({
        ...base,
        class: 'personal',
        holderId: seedId('holder', 'client-1'),
        adviserFirmId: FIRM,
      }),
    ).rejects.toThrow()
    const code = {
      userId: ADMIN,
      codeHash: 'x',
      expiresAt: new Date(),
    }
    await expect(
      kit.db.insert(t.signatureCode).values({ ...code, purpose: 'billing_account' }),
    ).rejects.toThrow()
    await expect(
      kit.db.insert(t.signatureCode).values({ ...code, purpose: 'file', adviserFirmId: FIRM }),
    ).rejects.toThrow()
    await kit.db
      .insert(t.signatureCode)
      .values({ ...code, purpose: 'billing_account', adviserFirmId: FIRM })
  })
})
