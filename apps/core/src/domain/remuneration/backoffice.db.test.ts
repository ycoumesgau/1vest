import { and, eq } from 'drizzle-orm'
import { afterAll, beforeAll, describe, expect, it } from 'vitest'
import { authorize } from '../access/authorize'
import * as t from '../db/schema'
import { downloadUrl } from '../documents/service'
import { getFirm } from '../firm/service'
import { insertLaunchedQuarter } from '../seed'
import { seedId } from '../seed/ids'
import { type Kit, openKit, PEOPLE, refusal, TEST_SECRET, value } from '../test-kit'
import { attestationSent } from './attestation-sent'
import {
  approveStatement,
  getStaffStatement,
  listStaffStatements,
  payStatement,
  REFUSAL_MAX,
  refuseBillingAccount,
  refuseInvoice,
  SECOND_APPROVAL_PARAMETER,
  verifyBillingAccount,
} from './backoffice'
import {
  changeBillingAccount,
  depositInvoice,
  prepareFirmUpload,
  readFirmInvoice,
  readFirmRib,
  requestBillingCode,
} from './billing'
import {
  getRemuneration,
  getStatement,
  statementPdf,
  statementSheet,
  validateInvoice,
} from './service'

/**
 * BO-84, 1vest's side of a statement: read with what can hold its payment, the firm's new
 * account checked against its RIB, « Approuver » (a second person above the threshold) and
 * « Payer », a simulated outgoing transfer. The seed's Hélianthe Q3 2026 statement: « Émis »,
 * held for the yearly attestation, 2 719,28 € before tax.
 */
let kit: Kit
const FIRM = seedId('organisation', 'firm-helianthe')
const NADIA = seedId('user', 'adviser-admin')
const THEO = seedId('user', 'staff-middle-office-second')
const Q3 = seedId('retro_statement', 'firm-helianthe:2026-T3')
const Q1 = seedId('retro_statement', 'firm-helianthe:2026-T1')
const NEW_IBAN = 'FR76 3000 6000 0112 3456 7890 189'
/** The account the staff read in the side panel: a decision names it. */
const SEEN = { iban: NEW_IBAN }
const LORMEL = seedId('organisation', 'firm-lormel')
const PDF = Buffer.from('%PDF-1.7\n% demonstration\n')
const engine = {
  rib: async () => ({ iban: NEW_IBAN, bic: 'AGRIFRPP', accountHolder: 'Hélianthe Patrimoine' }),
}

const middle = () => kit.as(PEOPLE.middle, 'backoffice')
const theo = () => kit.as(THEO, 'backoffice')
const nadia = () => kit.as(NADIA, 'partner')
const statement = async () =>
  (await kit.db.select().from(t.retroStatement).where(eq(t.retroStatement.id, Q3)))[0]
/** Stands for the firm's yearly attestation signed (PAR-62), which lifts that hold. */
const attested = async () => {
  // Signed and sent, as PAR-62 leaves it: the holds are derived from it (#770).
  await attestationSent(kit.db, FIRM, 2026, NADIA)
  await kit.db.update(t.retroStatement).set({ holdReasons: [] }).where(eq(t.retroStatement.id, Q3))
}
const threshold = (value: number) =>
  kit.db
    .insert(t.parameter)
    .values({ key: SECOND_APPROVAL_PARAMETER, value })
    .onConflictDoUpdate({ target: t.parameter.key, set: { value } })

beforeAll(async () => {
  kit = await openKit()
  // 2026 Q3 as BO-84 launches it: the seed leaves it to the demo (#438).
  await insertLaunchedQuarter(kit.db)
}, 180_000)
afterAll(async () => kit?.close())

describe('a statement read by the middle office (BO-84 « Un relevé »)', () => {
  it('gives the statement, its lines, what can hold it, and nothing to anyone else', async () => {
    const view = value(await getStaffStatement(kit.db, (await middle()).rights, Q3))
    const own = value(await getStatement(kit.db, (await nadia()).rights, Q3))
    expect(view).toMatchObject({
      number: 'HEL-2026-T3',
      status: 'issued',
      holdReasons: ['attestation_missing'],
      firmName: own.firm.name,
      amountBeforeTax: own.amountBeforeTax,
      lineCount: own.lineCount,
      threshold: 5_000_00,
      secondNeeded: false,
      approvals: { first: null, second: null },
      paid: null,
      deposit: null,
      agreement: { status: 'in_force' },
      attestation: null,
      billing: { state: 'verified', country: 'FR', ibanEnd: '0042', change: null },
    })
    expect(view.groups).toEqual(own.groups)
    // The firm, an investor, a back office role without the run: never shown to exist.
    for (const [who, audience] of [
      [NADIA, 'partner'],
      [PEOPLE.client, 'investor'],
      [PEOPLE.compliance, 'backoffice'],
      [PEOPLE.sales, 'backoffice'],
      [PEOPLE.admin, 'backoffice'],
    ] as const) {
      const w = await kit.as(who, audience)
      const got = [
        await getStaffStatement(kit.db, w.rights, Q3),
        await approveStatement(kit.db, w, Q3),
        await payStatement(kit.db, w, Q3),
        await verifyBillingAccount(kit.db, w, FIRM, SEEN),
        await refuseBillingAccount(kit.db, w, FIRM, { ...SEEN, reason: 'Non.' }),
        await statementSheet(kit.db, w.rights, Q3, 'fr', getStaffStatement),
        await listStaffStatements(kit.db, w.rights),
      ].map((o) => (o.ok ? 'ok' : o.status))
      expect([who, got]).toEqual([who, [404, 404, 404, 404, 404, 404, 404]])
    }
    // « Rétrocessions »: the last quarter's statements, without their lines; the runs before.
    const list = value(await listStaffStatements(kit.db, (await middle()).rights))
    expect(list.statements.map((r) => [r.id, r.number, 'groups' in r])).toEqual([
      [Q3, 'HEL-2026-T3', false],
    ])
    expect(list.runs.map((r) => [r.period.start, r.firms, r.paid > 0])).toEqual([
      ['2026-07-01', 1, false],
      ['2026-04-01', 1, true],
      ['2026-01-01', 1, true],
    ])
    expect(list.threshold).toBeGreaterThan(0)
    // A quarter issued with no statement yet: the right alone refuses it, not a statement's.
    const [empty] = await kit.db
      .insert(t.retroRun)
      .values({
        periodStart: '2026-10-01',
        periodEnd: '2026-12-31',
        status: 'issued',
        issuedAt: new Date('2027-01-15T09:00:00Z'),
        totals: { amount: 0, lines: 0 },
        anomalies: [],
      })
      .returning({ id: t.retroRun.id })
    expect(refusal(await listStaffStatements(kit.db, (await nadia()).rights))).toMatchObject({
      status: 404,
    })
    expect(value(await listStaffStatements(kit.db, (await middle()).rights)).statements).toEqual([])
    await kit.db.delete(t.retroRun).where(eq(t.retroRun.id, empty?.id ?? ''))
    // « Tableur » and « PDF »: the statement's own, under the staff's rights.
    const mo = await middle()
    const sheet = value(await statementSheet(kit.db, mo.rights, Q3, 'fr', getStaffStatement))
    expect(sheet.fileName).toBe('HEL-2026-T3.csv')
    const pdf = value(await statementPdf(kit.db, mo.rights, Q3, 'invoice', 'fr', getStaffStatement))
    expect(Buffer.from(pdf.bytes).subarray(0, 4).toString()).toBe('%PDF')
    // The firm's own path stays the firm head's.
    expect(refusal(await statementSheet(kit.db, mo.rights, Q3))).toMatchObject({ status: 404 })
    expect(refusal(await getStaffStatement(kit.db, (await middle()).rights, FIRM))).toMatchObject({
      status: 404,
    })
  })
})

describe('« Approuver » and « Payer »', () => {
  it('approves once the invoice is received and nothing holds it, then pays it', async () => {
    const mo = await middle()
    // « Émis »: no invoice yet.
    expect(refusal(await approveStatement(kit.db, mo, Q3))).toMatchObject({
      status: 409,
      current: 'issued',
    })
    value(await validateInvoice(kit.db, await nadia(), Q3))
    // The invoice is received, the attestation still holds it.
    expect(refusal(await approveStatement(kit.db, mo, Q3))).toMatchObject({
      status: 409,
      gate: 'on_hold',
    })
    expect(refusal(await payStatement(kit.db, mo, Q3))).toMatchObject({
      status: 409,
      current: 'invoice_received',
    })
    await attested()
    const approved = value(await approveStatement(kit.db, mo, Q3))
    expect([approved.status, approved.approvals, approved.needed]).toEqual(['approved', 1, 1])
    const view = value(await getStaffStatement(kit.db, mo.rights, Q3))
    expect(view.approvals).toMatchObject({
      first: { userId: PEOPLE.middle, name: expect.any(String) },
      second: null,
    })
    expect(refusal(await approveStatement(kit.db, mo, Q3))).toMatchObject({
      status: 409,
      current: 'approved',
    })
    const s = await statement()
    // Approved, its payment waits among the payments to send (D3 BO-80), taxes included.
    const [queued] = await kit.db
      .select({ status: t.payment.status, amount: t.payment.expectedAmount })
      .from(t.payment)
      .where(eq(t.payment.retroStatementId, Q3))
    expect(queued).toEqual({ status: 'expected', amount: s?.amountWithTax })
    const paid = value(await payStatement(kit.db, mo, Q3))
    expect([paid.status, paid.paidOn]).toEqual([
      'paid',
      expect.stringMatching(/^\d{4}-\d{2}-\d{2}$/),
    ])
    const [payment] = await kit.db
      .select()
      .from(t.payment)
      .where(eq(t.payment.retroStatementId, Q3))
    expect(payment).toMatchObject({
      direction: 'outgoing',
      expectedAmount: s?.amountWithTax,
      method: 'transfer',
      reference: 'RETRO-HEL-2026-T3',
      status: 'sent',
    })
    expect(payment?.sentAt instanceof Date).toBe(true)
    expect(value(await getStaffStatement(kit.db, mo.rights, Q3)).paid).toMatchObject({
      userId: PEOPLE.middle,
    })
    const [paidNotice] = await kit.db
      .select({ code: t.notification.code })
      .from(t.notification)
      .where(
        and(
          eq(t.notification.recipientUserId, NADIA),
          eq(t.notification.code, 'RETRO_STATEMENT_PAID'),
        ),
      )
    expect(paidNotice).toBeTruthy()
    // The firm reads it paid; it is not paid twice.
    expect(value(await getStatement(kit.db, (await nadia()).rights, Q3)).status).toBe('paid')
    expect(refusal(await payStatement(kit.db, mo, Q3))).toMatchObject({
      status: 409,
      current: 'paid',
    })
    const lines = await kit.db
      .select({ action: t.timelineEvent.action, actor: t.timelineEvent.actorUserId })
      .from(t.timelineEvent)
      .where(eq(t.timelineEvent.subjectId, Q3))
    expect(lines.filter((l) => l.actor === PEOPLE.middle).map((l) => l.action)).toEqual([
      'retro_statement.approved',
      'retro_statement.paid',
    ])
  })

  it('asks a second person above the threshold, never the first one twice', async () => {
    await kit.db.delete(t.payment).where(eq(t.payment.retroStatementId, Q3))
    await kit.db
      .update(t.retroStatement)
      .set({ status: 'invoice_received', approvedAt: null, approvedBy: null, paidOn: null })
      .where(eq(t.retroStatement.id, Q3))
    // 10,00 € before tax: Hélianthe's statement is above it.
    await threshold(10_00)
    const mo = await middle()
    expect(value(await getStaffStatement(kit.db, mo.rights, Q3))).toMatchObject({
      threshold: 10_00,
      secondNeeded: true,
    })
    const first = value(await approveStatement(kit.db, mo, Q3))
    expect([first.status, first.approvals, first.needed]).toEqual(['invoice_received', 1, 2])
    expect(await statement()).toMatchObject({ approvedBy: PEOPLE.middle, approvedAt: null })
    expect(refusal(await approveStatement(kit.db, mo, Q3))).toMatchObject({
      status: 409,
      gate: 'same_approver',
    })
    expect(refusal(await payStatement(kit.db, mo, Q3))).toMatchObject({
      status: 409,
      current: 'invoice_received',
    })
    const second = value(await approveStatement(kit.db, await theo(), Q3))
    expect([second.status, second.approvals]).toEqual(['approved', 2])
    const view = value(await getStaffStatement(kit.db, mo.rights, Q3))
    expect(view.approvals).toMatchObject({
      first: { userId: PEOPLE.middle },
      second: { userId: THEO, name: 'Théo Mallet' },
    })
    expect(await statement()).toMatchObject({ secondApprovedBy: THEO, status: 'approved' })
    await threshold(5_000_00)
  })

  it('gives the second approval to a middle office account that holds the right only', async () => {
    const reopen = () =>
      kit.db
        .update(t.retroStatement)
        .set({
          status: 'invoice_received',
          approvedAt: null,
          approvedBy: THEO,
          secondApprovedBy: null,
          paidOn: null,
        })
        .where(eq(t.retroStatement.id, Q3))
    await kit.db.delete(t.payment).where(eq(t.payment.retroStatementId, Q3))
    await reopen()
    await threshold(10_00)
    // Théo M. gave the first approval; Sarah B. is another person, without the right (the seed).
    // The read says so (D3 v169 state 7), and names no one: Théo M., who holds it, gave the first.
    const read = async () =>
      value(await getStaffStatement(kit.db, (await middle()).rights, Q3)).secondRight
    expect(await read()).toEqual({ yours: false, holders: [] })
    expect(value(await getStaffStatement(kit.db, (await theo()).rights, Q3)).secondRight).toEqual({
      yours: true,
      holders: [],
    })
    await kit.db
      .update(t.retroStatement)
      .set({ approvedBy: null })
      .where(eq(t.retroStatement.id, Q3))
    expect(await read()).toEqual({ yours: false, holders: ['Théo Mallet'] })
    // A disabled account is named by no one.
    const disable = (at: Date | null) =>
      kit.db.update(t.appUser).set({ disabledAt: at }).where(eq(t.appUser.id, THEO))
    await disable(new Date())
    expect(await read()).toEqual({ yours: false, holders: [] })
    await disable(null)
    await reopen()
    expect(refusal(await approveStatement(kit.db, await middle(), Q3))).toMatchObject({
      status: 409,
      gate: 'second_approval',
    })
    expect(await statement()).toMatchObject({ secondApprovedBy: null, status: 'invoice_received' })
    // Given the right (BO-90 « Modifier »), the same account gives it on its next request.
    const own = and(eq(t.staffRole.userId, PEOPLE.middle), eq(t.staffRole.role, 'middle_office'))
    await kit.db.update(t.staffRole).set({ secondApproval: true }).where(own)
    expect(await read()).toEqual({ yours: true, holders: [] })
    const second = value(await approveStatement(kit.db, await middle(), Q3))
    expect([second.status, second.approvals]).toEqual(['approved', 2])
    await kit.db.update(t.staffRole).set({ secondApproval: false }).where(own)
    await kit.db.delete(t.payment).where(eq(t.payment.retroStatementId, Q3))
    await kit.db
      .update(t.retroStatement)
      .set({
        status: 'invoice_received',
        approvedBy: null,
        secondApprovedBy: null,
        approvedAt: null,
      })
      .where(eq(t.retroStatement.id, Q3))
    await threshold(5_000_00)
  })

  it('asks one approval at the threshold, counted before tax, and pays only to an account', async () => {
    const s = await statement()
    const ht = s?.amountBeforeTax ?? 0
    // A threshold between the amount before tax and the amount with tax, then the amount itself.
    for (const at of [ht + 1, ht]) {
      await kit.db.delete(t.payment).where(eq(t.payment.retroStatementId, Q3))
      await kit.db
        .update(t.retroStatement)
        .set({
          status: 'invoice_received',
          holdReasons: [],
          approvedAt: null,
          approvedBy: null,
          secondApprovedBy: null,
          paidOn: null,
        })
        .where(eq(t.retroStatement.id, Q3))
      await threshold(at)
      const once = value(await approveStatement(kit.db, await middle(), Q3))
      expect([at - ht, once.status, once.needed]).toEqual([at - ht, 'approved', 1])
    }
    await threshold(5_000_00)
    // No account to pay to: « Payer » waits for one.
    const [firm] = await kit.db
      .select({ iban: t.organisation.billingIban })
      .from(t.organisation)
      .where(eq(t.organisation.id, FIRM))
    await kit.db
      .update(t.organisation)
      .set({ billingIban: null })
      .where(eq(t.organisation.id, FIRM))
    expect(refusal(await payStatement(kit.db, await middle(), Q3))).toMatchObject({
      status: 409,
      gate: 'billing_missing',
    })
    await kit.db
      .update(t.organisation)
      .set({ billingIban: firm?.iban ?? null })
      .where(eq(t.organisation.id, FIRM))
  })
})

describe('the firm’s new account, checked against its RIB', () => {
  it('holds the payment until 1vest checks it, lets the middle office read the RIB', async () => {
    const head = await nadia()
    const { key } = value(
      await prepareFirmUpload(kit.db, head, kit.storage, {
        mimeType: 'application/pdf',
        sizeBytes: PDF.length,
      }),
    )
    kit.storage.objects.set(key, PDF)
    const rib = value(
      await readFirmRib(kit.db, head, kit.storage, engine, {
        key,
        mimeType: 'application/pdf',
        title: 'rib.pdf',
      }),
    )
    const sent = value(await requestBillingCode(kit.db, head, TEST_SECRET))
    value(
      await changeBillingAccount(
        kit.db,
        head,
        { documentId: rib.documentId, iban: rib.iban },
        sent.code,
        TEST_SECRET,
      ),
    )
    const mo = await middle()
    // Approved before the change: it holds no reason, the payment checks the account itself.
    expect(refusal(await payStatement(kit.db, mo, Q3))).toMatchObject({
      status: 409,
      gate: 'bank_details_unverified',
    })
    const view = value(await getStaffStatement(kit.db, mo.rights, Q3))
    expect(view.billing).toMatchObject({
      state: 'to_check',
      ibanEnd: '0189',
      iban: NEW_IBAN.replace(/ /g, ''),
      ibanValid: true,
      sepa: true,
      elsewhere: false,
      verified: null,
      change: {
        documentId: rib.documentId,
        civility: 'Mme',
        method: 'email_code',
        asRead: true,
        read: { accountHolder: 'Hélianthe Patrimoine', ibanEnd: '0189' },
        previous: { country: 'FR', verifiedOn: expect.stringMatching(/^\d{4}-/) },
      },
    })
    // The RIB: the retrocession staff read it, no other path does.
    value(await downloadUrl(kit.db, mo, kit.storage, rib.documentId))
    const decision = await authorize(kit.db, mo.rights, 'document.read', {
      kind: 'document',
      id: rib.documentId,
    })
    expect(decision.allowed).toBe(false)
    // The decision names the account read: another one (the firm changed it since) is read again.
    expect(refusal(await verifyBillingAccount(kit.db, mo, FIRM, {}))).toMatchObject({
      status: 400,
      fields: { iban: 'required' },
    })
    for (const decide of [
      () => verifyBillingAccount(kit.db, mo, FIRM, { iban: 'FR7600000000000000000000042' }),
      () =>
        refuseBillingAccount(kit.db, mo, FIRM, {
          iban: 'FR7600000000000000000000042',
          reason: 'Non.',
        }),
    ]) {
      expect(refusal(await decide())).toMatchObject({ status: 409, current: 'changed' })
    }
    const checked = value(await verifyBillingAccount(kit.db, mo, FIRM, SEEN))
    expect(checked).toMatchObject({
      state: 'verified',
      verified: { userId: PEOPLE.middle, on: expect.stringMatching(/^\d{4}-/) },
    })
    expect(refusal(await verifyBillingAccount(kit.db, mo, FIRM, SEEN))).toMatchObject({
      status: 409,
      current: 'verified',
    })
    const [line] = await kit.db
      .select({ after: t.timelineEvent.after, visible: t.timelineEvent.visibleToClient })
      .from(t.timelineEvent)
      .where(
        and(
          eq(t.timelineEvent.subjectId, FIRM),
          eq(t.timelineEvent.action, 'firm.billing_account_verified'),
        ),
      )
    expect(line).toMatchObject({ visible: 'no', after: { ibanEnd: '0189' } })
    expect(value(await payStatement(kit.db, mo, Q3)).status).toBe('paid')
    // A paid statement is not held again by a later change.
    expect(
      (await kit.db.select().from(t.retroStatement).where(eq(t.retroStatement.id, Q1)))[0],
    ).toMatchObject({ holdReasons: [] })
  })

  it('refuses the account with a reason sent to the firm head; the statements keep waiting', async () => {
    await kit.db.delete(t.payment).where(eq(t.payment.retroStatementId, Q3))
    await kit.db
      .update(t.retroStatement)
      .set({
        status: 'invoice_received',
        approvedAt: null,
        approvedBy: null,
        secondApprovedBy: null,
        paidOn: null,
      })
      .where(eq(t.retroStatement.id, Q3))
    const head = await nadia()
    const { key } = value(
      await prepareFirmUpload(kit.db, head, kit.storage, {
        mimeType: 'application/pdf',
        sizeBytes: PDF.length,
      }),
    )
    kit.storage.objects.set(key, PDF)
    const rib = value(
      await readFirmRib(kit.db, head, kit.storage, engine, {
        key,
        mimeType: 'application/pdf',
        title: 'rib-2.pdf',
      }),
    )
    const sent = value(await requestBillingCode(kit.db, head, TEST_SECRET))
    value(
      await changeBillingAccount(
        kit.db,
        head,
        { documentId: rib.documentId, iban: rib.iban },
        sent.code,
        TEST_SECRET,
      ),
    )
    const mo = await middle()
    const before = value(await getStaffStatement(kit.db, mo.rights, Q3)).billing
    // The account it replaced: the one checked in the test before.
    expect(before.change?.previous).toMatchObject({
      ibanEnd: '0189',
      verifiedOn: expect.stringMatching(/^\d{4}-/),
    })
    expect([before.state, before.sepa, before.elsewhere]).toEqual(['to_check', true, false])
    for (const [reason, field] of [
      ['', 'required'],
      ['   ', 'required'],
      ['x'.repeat(REFUSAL_MAX + 1), 'too_long'],
    ] as const) {
      expect(
        refusal(await refuseBillingAccount(kit.db, mo, FIRM, { ...SEEN, reason })),
      ).toMatchObject({
        status: 400,
        fields: { reason: field },
      })
    }
    const refused = value(
      await refuseBillingAccount(kit.db, mo, FIRM, {
        ...SEEN,
        reason: ` ${'x'.repeat(REFUSAL_MAX - 1)}. `,
      }),
    )
    expect(refused).toMatchObject({
      state: 'refused',
      verified: null,
      refused: { userId: PEOPLE.middle, reason: `${'x'.repeat(REFUSAL_MAX - 1)}.` },
    })
    // « Compte refusé » (D2 v152): the firm head reads it, with the reason.
    expect(value(await getFirm(kit.db, (await nadia()).rights, FIRM)).billing?.refused).toEqual({
      at: expect.any(Date),
      reason: `${'x'.repeat(REFUSAL_MAX - 1)}.`,
    })
    // Another firm changes its account afterwards: FIRM's head still reads FIRM's own change.
    await kit.db.insert(t.timelineEvent).values({
      subjectType: 'organisation',
      subjectId: LORMEL,
      actorUserId: THEO,
      source: 'in_app',
      action: 'firm.billing_account_changed',
      before: { country: 'DE', ibanEnd: '9999', verifiedOn: null },
      after: { ibanEnd: '8888' },
      visibleToClient: 'no',
      occurredAt: new Date(),
    })
    // D2 v152 states 1 and 2: who changed it, when, and the account it replaced (its end only).
    expect(value(await getFirm(kit.db, (await nadia()).rights, FIRM)).billing?.change).toEqual({
      at: expect.any(Date),
      byMe: true,
      by: expect.any(String),
      previous: { country: expect.stringMatching(/^[A-Z]{2}/), ibanEnd: '0189' },
    })
    // The statement's « Paiement » says the account refused (D2 v152 state 6).
    expect(value(await getStatement(kit.db, (await nadia()).rights, Q3)).payment.refusedAt).toEqual(
      expect.any(Date),
    )
    // Neither checked nor refused twice; the firm head is told in the app.
    expect(refusal(await verifyBillingAccount(kit.db, mo, FIRM, SEEN))).toMatchObject({
      status: 409,
      current: 'refused',
    })
    expect(
      refusal(await refuseBillingAccount(kit.db, mo, FIRM, { ...SEEN, reason: 'Encore.' })),
    ).toMatchObject({
      status: 409,
      current: 'refused',
    })
    const [notice] = await kit.db
      .select()
      .from(t.notification)
      .where(
        and(
          eq(t.notification.recipientUserId, NADIA),
          eq(t.notification.code, 'BILLING_ACCOUNT_REFUSED'),
        ),
      )
    expect(notice).toBeTruthy()
    expect(JSON.stringify(notice)).not.toContain('xxxxx')
    expect((await statement())?.holdReasons).toEqual(['bank_details_unverified'])
    // Another account given: checked again from « À vérifier ».
    // A later writer: its code is the latest one.
    const later = await nadia()
    const again = value(await requestBillingCode(kit.db, later, TEST_SECRET))
    value(
      await changeBillingAccount(
        kit.db,
        later,
        { documentId: rib.documentId, iban: rib.iban },
        again.code,
        TEST_SECRET,
      ),
    )
    // Another account given: the refusal no longer shows, on the firm or on the statement.
    expect(value(await getFirm(kit.db, (await nadia()).rights, FIRM)).billing?.refused).toBeNull()
    expect(
      value(await getStatement(kit.db, (await nadia()).rights, Q3)).payment.refusedAt,
    ).toBeNull()
    expect(value(await getStaffStatement(kit.db, mo.rights, Q3)).billing).toMatchObject({
      state: 'to_check',
      refused: null,
    })
    expect(value(await getFirm(kit.db, (await nadia()).rights, FIRM)).billing?.refused).toBeNull()
    // Refused again by a request whose clock was read before that change: the register's order
    // decides, so the new account reads « Refusé » and is not refused a third time.
    value(await refuseBillingAccount(kit.db, mo, FIRM, { ...SEEN, reason: 'Toujours illisible.' }))
    expect(value(await getFirm(kit.db, (await nadia()).rights, FIRM)).billing?.refused).toEqual({
      at: expect.any(Date),
      reason: 'Toujours illisible.',
    })
    expect(
      refusal(
        await refuseBillingAccount(kit.db, await middle(), FIRM, { ...SEEN, reason: 'Non.' }),
      ),
    ).toMatchObject({ status: 409, current: 'refused' })
    // The account given once more, for the tests after.
    const last = await nadia()
    const third = value(await requestBillingCode(kit.db, last, TEST_SECRET))
    value(
      await changeBillingAccount(
        kit.db,
        last,
        { documentId: rib.documentId, iban: rib.iban },
        third.code,
        TEST_SECRET,
      ),
    )
  })

  it('lifts the hold of a statement not yet approved once the account is checked', async () => {
    await kit.db
      .update(t.organisation)
      .set({ billingIbanVerifiedOn: null, billingIbanVerifiedBy: null })
      .where(eq(t.organisation.id, FIRM))
    await kit.db
      .update(t.retroStatement)
      .set({
        status: 'invoice_received',
        holdReasons: ['bank_details_unverified'],
        approvedAt: null,
        approvedBy: null,
        secondApprovedBy: null,
        paidOn: null,
      })
      .where(eq(t.retroStatement.id, Q3))
    // Another firm's statement waiting for its own account: checking Hélianthe's lifts nothing of it.
    const q3 = await statement()
    const other = seedId('retro_statement', 'firm-lormel:test')
    await kit.db.insert(t.retroStatement).values({
      ...(q3 as NonNullable<typeof q3>),
      id: other,
      adviserFirmId: LORMEL,
      number: 'LOR-2026-T3-TEST',
      invoiceNumber: 'AF-TEST-LORMEL',
      holdReasons: ['bank_details_unverified'],
    })
    const mo = await middle()
    expect(refusal(await approveStatement(kit.db, mo, Q3))).toMatchObject({
      status: 409,
      gate: 'on_hold',
    })
    value(await verifyBillingAccount(kit.db, mo, FIRM, SEEN))
    expect((await statement())?.holdReasons).toEqual([])
    const [lormel] = await kit.db
      .select({ holdReasons: t.retroStatement.holdReasons })
      .from(t.retroStatement)
      .where(eq(t.retroStatement.id, other))
    expect(lormel?.holdReasons).toEqual(['bank_details_unverified'])
    await kit.db.delete(t.retroStatement).where(eq(t.retroStatement.id, other))
    expect(value(await approveStatement(kit.db, mo, Q3)).status).toBe('approved')
    // A head who left the firm is told nothing more of it.
    const paidNotices = async () =>
      (
        await kit.db
          .select({ id: t.notification.id })
          .from(t.notification)
          .where(
            and(
              eq(t.notification.recipientUserId, NADIA),
              eq(t.notification.code, 'RETRO_STATEMENT_PAID'),
            ),
          )
      ).length
    const before = await paidNotices()
    const membership = and(
      eq(t.firmMembership.userId, NADIA),
      eq(t.firmMembership.adviserFirmId, FIRM),
    )
    await kit.db.update(t.firmMembership).set({ revokedAt: new Date() }).where(membership)
    expect(value(await payStatement(kit.db, mo, Q3)).status).toBe('paid')
    await kit.db.update(t.firmMembership).set({ revokedAt: null }).where(membership)
    expect(await paidNotices()).toBe(before)
  })
})

describe('the invoice the firm deposited, as 1vest checks it (BO-84-releve-etats)', () => {
  it('gives what the engine read on it and whether its number was ever received', async () => {
    await kit.db.delete(t.payment).where(eq(t.payment.retroStatementId, Q3))
    await kit.db
      .update(t.retroStatement)
      .set({
        status: 'issued',
        holdReasons: [],
        invoiceIssuer: 'onevest',
        invoiceDocumentId: null,
        invoiceReceivedAt: null,
        invoiceReceivedBy: null,
        approvedAt: null,
        approvedBy: null,
        secondApprovedBy: null,
        paidOn: null,
      })
      .where(eq(t.retroStatement.id, Q3))
    const s = await statement()
    const amount = s?.amountWithTax ?? 0
    const head = await nadia()
    const { key } = value(
      await prepareFirmUpload(kit.db, head, kit.storage, {
        mimeType: 'application/pdf',
        sizeBytes: PDF.length,
      }),
    )
    kit.storage.objects.set(key, PDF)
    const reader = {
      invoice: async () => ({
        number: 'HP-2026-031',
        amount,
        vat: 54_386,
        issuer: 'Hélianthe Patrimoine',
        addressee: '1vest Asset Management',
      }),
    }
    const got = value(
      await readFirmInvoice(kit.db, head, kit.storage, reader, Q3, {
        key,
        mimeType: 'application/pdf',
        title: 'facture.pdf',
      }),
    )
    // The head is asked only what it types: the number and the amount.
    expect(Object.keys(got).sort()).toEqual(['amount', 'documentId', 'number'])
    value(
      await depositInvoice(kit.db, head, Q3, {
        documentId: got.documentId,
        number: 'HP-2026-031',
        amount,
      }),
    )
    const mo = await middle()
    expect(value(await getStaffStatement(kit.db, mo.rights, Q3)).deposit).toEqual({
      read: {
        number: 'HP-2026-031',
        amount,
        vat: 54_386,
        issuer: 'Hélianthe Patrimoine',
        addressee: '1vest Asset Management',
      },
      asRead: { number: true, amount: true },
      numberSeen: null,
      blocks: [],
      ours: s?.invoiceNumber,
      file: 'facture.pdf',
    })
    // An amount read that is not the statement's blocks the approval in `core` too.
    await kit.db
      .update(t.retroStatement)
      .set({ amountWithTax: amount + 1, vat: (s?.vat ?? 0) + 1 })
      .where(eq(t.retroStatement.id, Q3))
    expect(value(await getStaffStatement(kit.db, mo.rights, Q3)).deposit?.blocks).toEqual([
      'amount_read',
    ])
    expect(refusal(await approveStatement(kit.db, mo, Q3))).toMatchObject({
      status: 409,
      gate: 'invoice_checks',
    })
    await kit.db
      .update(t.retroStatement)
      .set({ amountWithTax: amount, vat: s?.vat ?? 0 })
      .where(eq(t.retroStatement.id, Q3))
    // An earlier statement of the firm carried the same number: it blocks the approval.
    await kit.db
      .update(t.retroStatement)
      .set({ invoiceNumber: 'hp-2026-031' })
      .where(eq(t.retroStatement.id, Q1))
    expect(value(await getStaffStatement(kit.db, mo.rights, Q3)).deposit).toMatchObject({
      numberSeen: { period: { start: '2026-01-01', end: '2026-03-31' } },
      blocks: ['number_seen'],
    })
    expect(refusal(await approveStatement(kit.db, mo, Q3))).toMatchObject({
      status: 409,
      gate: 'invoice_checks',
    })
    // Never the other way: a number received later, on a statement not yet approved, blocks only
    // itself, not the invoice received before it.
    const [q1] = await kit.db.select().from(t.retroStatement).where(eq(t.retroStatement.id, Q1))
    await kit.db
      .update(t.retroStatement)
      .set({
        status: 'invoice_received',
        approvedAt: null,
        approvedBy: null,
        secondApprovedBy: null,
        paidOn: null,
        invoiceReceivedAt: new Date(Date.now() + 86_400_000),
      })
      .where(eq(t.retroStatement.id, Q1))
    expect(value(await getStaffStatement(kit.db, mo.rights, Q3)).deposit).toMatchObject({
      numberSeen: null,
      blocks: [],
    })
    await kit.db
      .update(t.retroStatement)
      .set(q1 as NonNullable<typeof q1>)
      .where(eq(t.retroStatement.id, Q1))
    // A first approval given, the invoice is no longer refused: the second person approves or not.
    await kit.db
      .update(t.retroStatement)
      .set({ approvedBy: PEOPLE.middle })
      .where(eq(t.retroStatement.id, Q3))
    expect(refusal(await refuseInvoice(kit.db, mo, Q3, { reason: 'Non.' }))).toMatchObject({
      status: 409,
      gate: 'approved_once',
    })
    await kit.db
      .update(t.retroStatement)
      .set({ approvedBy: null })
      .where(eq(t.retroStatement.id, Q3))
    // « Refuser la facture »: a reason, then back to « Émis » with 1vest's own invoice.
    for (const [reason, field] of [
      ['  ', 'required'],
      ['x'.repeat(REFUSAL_MAX + 1), 'too_long'],
    ] as const) {
      expect(refusal(await refuseInvoice(kit.db, mo, Q3, { reason }))).toMatchObject({
        status: 400,
        fields: { reason: field },
      })
    }
    expect(refusal(await refuseInvoice(kit.db, head, Q3, { reason: 'Non.' }))).toMatchObject({
      status: 404,
    })
    const back = value(
      await refuseInvoice(kit.db, mo, Q3, { reason: 'Numéro déjà reçu au 1er trimestre.' }),
    )
    expect(back.status).toBe('issued')
    // « Facture refusée » (D2 v153): the head reads the refused invoice and the reason.
    expect(value(await getStatement(kit.db, (await nadia()).rights, Q3)).refusal).toEqual({
      at: expect.any(Date),
      reason: 'Numéro déjà reçu au 1er trimestre.',
      number: 'HP-2026-031',
      documentId: got.documentId,
      // Who deposited it, and when (D2 v153 state 2).
      depositedAt: expect.any(Date),
      depositedBy: 'Nadia Ferrand',
    })
    const firstDeposit = value(await getStatement(kit.db, (await nadia()).rights, Q3)).refusal
      ?.depositedAt as Date
    // PAR-52's row says it (D2 v153 state 4).
    const listed = value(await getRemuneration(kit.db, (await nadia()).rights))
    expect(listed.statements.find((r) => r.id === Q3)?.refusedAt).toEqual(expect.any(Date))
    expect(listed.statements.filter((r) => r.id !== Q3).every((r) => r.refusedAt === null)).toBe(
      true,
    )
    expect(await statement()).toMatchObject({
      invoiceIssuer: 'onevest',
      invoiceNumber: s?.invoiceNumber,
      invoiceDocumentId: null,
      invoiceReceivedAt: null,
    })
    expect(refusal(await refuseInvoice(kit.db, mo, Q3, { reason: 'Encore.' }))).toMatchObject({
      status: 409,
      current: 'issued',
    })
    // Another invoice deposited, refused in turn: the head reads that one, not the first.
    const { key: key2 } = value(
      await prepareFirmUpload(kit.db, head, kit.storage, {
        mimeType: 'application/pdf',
        sizeBytes: PDF.length,
      }),
    )
    kit.storage.objects.set(key2, PDF)
    const second = value(
      await readFirmInvoice(kit.db, head, kit.storage, reader, Q3, {
        key: key2,
        mimeType: 'application/pdf',
        title: 'facture-2.pdf',
      }),
    )
    // D2 v153 state 3: the refused invoice's number, whatever its case, is one 1vest received.
    expect(
      refusal(
        await depositInvoice(kit.db, await nadia(), Q3, {
          documentId: second.documentId,
          number: ' hp-2026-031 ',
          amount,
        }),
      ),
    ).toMatchObject({ status: 400, fields: { number: 'already_used' } })
    value(
      await depositInvoice(kit.db, await nadia(), Q3, {
        documentId: second.documentId,
        number: 'HP-2026-032',
        amount,
      }),
    )
    expect(value(await getStatement(kit.db, (await nadia()).rights, Q3)).refusal).toBeNull()
    value(await refuseInvoice(kit.db, await middle(), Q3, { reason: 'Montant illisible.' }))
    const again = value(await getStatement(kit.db, (await nadia()).rights, Q3)).refusal
    expect(again).toMatchObject({
      reason: 'Montant illisible.',
      number: 'HP-2026-032',
      documentId: second.documentId,
    })
    // The second refusal reads the second deposit, not the first.
    expect(Number(again?.depositedAt)).toBeGreaterThan(Number(firstDeposit))
    const notices = await kit.db
      .select({ code: t.notification.code })
      .from(t.notification)
      .where(eq(t.notification.recipientUserId, NADIA))
    expect(notices.some((n) => n.code === 'RETRO_INVOICE_REFUSED')).toBe(true)
    // The head validates 1vest's invoice again.
    expect(value(await validateInvoice(kit.db, await nadia(), Q3)).status).toBe('invoice_received')
    expect(value(await getStatement(kit.db, (await nadia()).rights, Q3)).refusal).toBeNull()
    expect(
      value(await getRemuneration(kit.db, (await nadia()).rights)).statements.find(
        (r) => r.id === Q3,
      )?.refusedAt,
    ).toBeNull()
    // 1vest's own invoice is not refused: it was never the firm's.
    expect(refusal(await refuseInvoice(kit.db, mo, Q3, { reason: 'Non.' }))).toMatchObject({
      status: 409,
      gate: 'not_deposited',
    })
  })
})
