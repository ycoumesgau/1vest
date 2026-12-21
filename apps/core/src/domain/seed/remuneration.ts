import type {
  distributionAgreement,
  distributionAttribution,
  distributionTerms,
  nav,
  operation,
  payment,
  retroLine,
  retroRun,
  retroStatement,
  shareClass,
  shareClassRetroRule,
  subscription,
} from '../db/schema'
import { type ClassRule, type Entitlement, retroLines, vatOf } from '../remuneration/compute'
import { shareClassId } from './funds'
import { seedId } from './ids'
import { ADVISER_FIRM } from './personas'

type Insert<T extends { $inferInsert: unknown }> = T['$inferInsert']

const VCE_3 = 'onevest-capital-europe-3'
const QFC = 'qorval-founders-club'
const ESO_3 = 'onevest-flexible-opportunities-3'

/**
 * The retrocession clauses of the three part A classes Hélianthe is paid on, as their rules
 * publish them. The demo runs pure registered holdings only, so the
 * reduced rate is the one that applies where the rules set one.
 */
export const RETRO_RULES = [
  {
    fund: VCE_3,
    base: 'nav_share',
    feeBp: 180,
    unit: 'pct_of_fee',
    maxBp: 5000,
    isMaximum: true,
    pureRegisteredBp: null,
    validUntil: null,
    lockUpUntil: null,
    source: 'VCE 3 rules of 20/10/2026, art. 22.1 and 22.4',
  },
  {
    fund: QFC,
    base: 'subscriptions_net',
    feeBp: 250,
    unit: 'pct_of_fee',
    maxBp: 4000,
    isMaximum: true,
    pureRegisteredBp: 3600,
    validUntil: '2027-12-31',
    lockUpUntil: null,
    source: 'QFC rules of 16/04/2026, art. 22.1 and 22.4',
  },
  {
    fund: ESO_3,
    base: 'min_subscriptions_nav',
    feeBp: 250,
    unit: 'pct_of_fee',
    maxBp: 4000,
    isMaximum: false,
    pureRegisteredBp: 3600,
    validUntil: '2030-12-31',
    // The rules tie the lock-up to the distribution period, whose end is not published: the
    // base stays the subscriptions.
    lockUpUntil: null,
    source: 'VFO 3 rules, art. 22',
  },
] as const

/**
 * Hélianthe's quarters of 2026 (D2 v145 PAR-52 and PAR-53; `helianthe-positions.md`): the first
 * two paid. The third is not seeded (owner, 01/12, #438 option b): the demo launches it with
 * BO-84 « Lancer un trimestre », and BO-94's reset brings back the state before the launch. Its
 * rows as a launch writes them stay computable (`launched`) for the tests of the steps after.
 * Each statement's lines are computed from the seeded ledger, as a run computes them.
 */
const QUARTERS = [
  { q: 1, start: '2026-01-01', end: '2026-03-31', issuedOn: '2026-04-15', paidOn: '2026-05-20' },
  { q: 2, start: '2026-04-01', end: '2026-06-30', issuedOn: '2026-07-15', paidOn: '2026-08-20' },
  { q: 3, start: '2026-07-01', end: '2026-09-30', issuedOn: '2026-10-15', paidOn: null },
] as const
/** The quarters the seed holds; the others are launched in the demo. */
const SEEDED = new Set([1, 2])

/** The account the firm's statements are paid to: visibly fictitious (check digits 00, rule 9). */
export const FIRM_BILLING_IBAN = 'FR00 0000 0000 0000 0000 0000 042'
/** 1vest checked it on 20/01/2026 (D2 PAR-60 « Vérifié par 1vest »). */
export const FIRM_BILLING_VERIFIED_ON = '2026-01-20'
/** « Facture AF-2026-T3-0042 »: 1vest's self-billing number for the firm. */
const INVOICE_SEQ = '0042'

const at = (day: string, hour = 9) => new Date(`${day}T${String(hour).padStart(2, '0')}:00:00.000Z`)
const addDays = (day: string, n: number) =>
  new Date(Date.parse(`${day}T00:00:00Z`) + n * 86_400_000).toISOString().slice(0, 10)

export function remunerationRows(input: {
  shareClasses: readonly Insert<typeof shareClass>[]
  navs: readonly Insert<typeof nav>[]
  subscriptions: readonly Insert<typeof subscription>[]
  operations: readonly Insert<typeof operation>[]
  holders: readonly { id?: string; adviserFirmId?: string | null }[]
  agreements: readonly Insert<typeof distributionAgreement>[]
}) {
  const firm = seedId('organisation', ADVISER_FIRM.key)
  const rules: Insert<typeof shareClassRetroRule>[] = RETRO_RULES.map((r) => ({
    shareClassId: shareClassId(r.fund, 'A'),
    base: r.base,
    feeBp: r.feeBp,
    unit: r.unit,
    maxBp: r.maxBp,
    isMaximum: r.isMaximum,
    pureRegisteredBp: r.pureRegisteredBp,
    validUntil: r.validUntil,
    lockUpUntil: r.lockUpUntil,
    source: r.source,
  }))
  const terms: Insert<typeof distributionTerms>[] = [
    {
      id: seedId('distribution_terms', `${ADVISER_FIRM.key}:1`),
      adviserFirmId: firm,
      version: 1,
      // D2 v145 PAR-60: « Signée le 15/01/2026 », « Valable jusqu'au 14/01/2029 ».
      signedOn: '2026-01-15',
      startsOn: '2026-01-15',
      endsOn: '2029-01-14',
      status: 'in_force',
      model: 'retrocession',
      frequency: 'quarterly',
      invoicingMode: 'self_billing',
    },
  ]

  // Who is entitled to which units (open point 24 b): the firm of each advised order, the units
  // it issued from their day; the units a holder brought from its former firm, from the day of
  // the change (« Au cabinet depuis le 16/08/2026 »). A direct client's own orders have none
  // (foundations 4.5, point 1).
  const firmOfHolder = new Map(input.holders.map((h) => [h.id as string, h.adviserFirmId ?? null]))
  const orders = new Map(input.subscriptions.map((s) => [s.id as string, s]))
  const attributions: Insert<typeof distributionAttribution>[] = []
  const sorted = [...input.operations].sort((a, b) => a.valueDate.localeCompare(b.valueDate))
  for (const op of sorted) {
    let adviserFirmId: string | null = null
    let subscriptionId: string | null = null
    let reason: 'subscription' | 'adviser_change' = 'subscription'
    if (op.type === 'subscription' && op.subscriptionId) {
      const order = orders.get(op.subscriptionId)
      if (order?.channel !== 'advised' || !order.adviserFirmId) continue
      adviserFirmId = order.adviserFirmId
      subscriptionId = op.subscriptionId
    } else if (op.type === 'transfer') {
      adviserFirmId = firmOfHolder.get(op.holderId) ?? null
      reason = 'adviser_change'
    } else continue
    if (!adviserFirmId) continue
    attributions.push({
      id: seedId('distribution_attribution', op.id as string),
      holderId: op.holderId,
      shareClassId: op.shareClassId,
      adviserFirmId,
      subscriptionId,
      unitsScaled: op.unitsScaled,
      amount: op.amount,
      startsOn: op.valueDate,
      reason,
    })
  }

  const decimals = new Map(input.shareClasses.map((c) => [c.id as string, c.unitDecimals ?? 3]))
  const retrocession = new Map(
    input.shareClasses.map((c) => [c.id as string, c.retrocessionKind ?? null]),
  )
  const classRules: ClassRule[] = rules.map((r) => ({
    shareClassId: r.shareClassId,
    base: r.base,
    feeBp: r.feeBp,
    unit: r.unit,
    maxBp: r.maxBp,
    pureRegisteredBp: r.pureRegisteredBp ?? null,
    validUntil: r.validUntil ?? null,
    lockUpUntil: r.lockUpUntil ?? null,
    unitDecimals: decimals.get(r.shareClassId) ?? 3,
    retrocessionKind: retrocession.get(r.shareClassId) ?? null,
  }))
  const entitlements: Entitlement[] = attributions.map((a) => ({
    holderId: a.holderId,
    shareClassId: a.shareClassId,
    adviserFirmId: a.adviserFirmId,
    unitsScaled: a.unitsScaled,
    amount: a.amount,
    startsOn: a.startsOn,
    endsOn: a.endsOn ?? null,
  }))
  const rates = input.agreements
    .filter((a) => typeof a.retrocessionBp === 'number')
    .map((a) => ({
      adviserFirmId: a.adviserFirmId,
      shareClassId: a.shareClassId,
      rateBp: a.retrocessionBp as number,
      startsOn: a.startsOn,
      endsOn: a.endsOn ?? null,
    }))
  const movements = input.operations.map((o) => ({
    holderId: o.holderId,
    shareClassId: o.shareClassId,
    type: o.type,
    unitsScaled: o.unitsScaled,
    amount: o.amount,
    valueDate: o.valueDate,
  }))
  const navs = input.navs.map((n) => ({
    shareClassId: n.shareClassId,
    date: n.date,
    value: String(n.value),
  }))

  const fundOfClass = new Map(input.shareClasses.map((c) => [c.id as string, c.fundId]))
  // A seeded run covers every fund with a retrocession clause.
  const runFunds = [...new Set(rules.map((r) => fundOfClass.get(r.shareClassId) as string))]
  const runs: Insert<typeof retroRun>[] = []
  const statements: Insert<typeof retroStatement>[] = []
  const lines: Insert<typeof retroLine>[] = []
  const payments: Insert<typeof payment>[] = []
  const launched = {
    runs: [] as Insert<typeof retroRun>[],
    statements: [] as Insert<typeof retroStatement>[],
    lines: [] as Insert<typeof retroLine>[],
  }
  for (const quarter of QUARTERS) {
    const into = SEEDED.has(quarter.q) ? { runs, statements, lines } : launched
    const runId = seedId('retro_run', `2026-T${quarter.q}`)
    const computed = retroLines({
      start: quarter.start,
      end: quarter.end,
      entitlements,
      rates,
      rules: classRules,
      movements,
      navs,
    })
    const total = computed.reduce((s, l) => s + l.amount, 0)
    into.runs.push({
      id: runId,
      periodStart: quarter.start,
      periodEnd: quarter.end,
      status: 'issued',
      fundIds: runFunds,
      issuedAt: at(quarter.issuedOn, 8),
      // Launched by the middle office (BO-84 « Lancements passés », « Auteur »).
      authorUserId: seedId('user', 'staff-middle-office'),
      totals: { amount: total, lines: computed.length },
      anomalies: [],
    })
    const own = computed.filter((l) => l.adviserFirmId === firm)
    const amount = own.reduce((s, l) => s + l.amount, 0)
    const vat = vatOf(amount, 2000)
    const statementId = seedId('retro_statement', `${ADVISER_FIRM.key}:2026-T${quarter.q}`)
    const paid = quarter.paidOn !== null
    const validatedOn = addDays(quarter.issuedOn, 5)
    const approvedOn = addDays(quarter.issuedOn, 12)
    into.statements.push({
      id: statementId,
      runId,
      adviserFirmId: firm,
      periodStart: quarter.start,
      periodEnd: quarter.end,
      number: `HEL-2026-T${quarter.q}`,
      issuedOn: quarter.issuedOn,
      status: paid ? 'paid' : 'issued',
      // Q3 waits for the yearly attestation 2026 (D2 PAR-53), which the firm has not sent.
      holdReasons: paid ? [] : ['attestation_missing'],
      amountBeforeTax: amount,
      vatBp: 2000,
      vat,
      amountWithTax: amount + vat,
      invoiceNumber: `AF-2026-T${quarter.q}-${INVOICE_SEQ}`,
      invoiceIssuer: 'onevest',
      invoiceReceivedAt: paid ? at(validatedOn, 10) : null,
      invoiceReceivedBy: paid ? seedId('user', ADVISER_FIRM.admin.key) : null,
      approvedAt: paid ? at(approvedOn, 10) : null,
      approvedBy: paid ? seedId('user', 'staff-middle-office') : null,
      paidOn: quarter.paidOn,
    })
    for (const l of computed) {
      into.lines.push({
        id: seedId('retro_line', `2026-T${quarter.q}:${l.holderId}:${l.shareClassId}`),
        runId,
        statementId: l.adviserFirmId === firm ? statementId : null,
        ...l,
      })
    }
    if (paid) {
      payments.push({
        id: seedId('payment', `retro:${ADVISER_FIRM.key}:2026-T${quarter.q}`),
        retroStatementId: statementId,
        direction: 'outgoing',
        expectedAmount: amount + vat,
        method: 'transfer',
        reference: `RETRO-HEL-2026-T${quarter.q}`,
        payerIban: null,
        // Sent to the firm (foundations 6.4, issue #74).
        status: 'sent',
        sentAt: at(quarter.paidOn, 10),
      })
    }
  }
  return {
    rules,
    terms,
    attributions,
    runs,
    statements,
    lines,
    payments,
    launched,
  }
}
