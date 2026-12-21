import { short as shortName, type Words } from './formats'

/**
 * BO-84 « Un relevé et ses lignes » (D3 v143, v144): a firm's retrocession statement as `core`
 * gives it to the retrocession staff (`GET /v1/backoffice/retro-statements/{id}`), and what the
 * page says of it. Pure: the page and its tests read the same sentences.
 */

export type HoldReason =
  | 'attestation_missing'
  | 'bank_details_unverified'
  | 'agreement_not_in_force'
  | 'firm_not_registered'

export type Act = { userId: string; name: string | null; at: string }

export type Billing = {
  state: 'verified' | 'to_check' | 'refused' | 'missing'
  country: string | null
  ibanEnd: string | null
  iban: string | null
  ibanValid: boolean | null
  sepa: boolean | null
  elsewhere: boolean
  changedOn: string | null
  verified: { on: string; userId: string | null; name: string | null } | null
  change: {
    at: string
    userId: string | null
    name: string | null
    civility: 'Mme' | 'M.' | null
    documentId: string | null
    method: string | null
    asRead: boolean | null
    read: { accountHolder: string | null; ibanEnd: string | null } | null
    previous: { ibanEnd: string | null; country: string | null; verifiedOn: string | null } | null
  } | null
  refused: { at: string; userId: string | null; name: string | null; reason: string } | null
}

export type InvoiceBlock = 'amount_read' | 'number_seen'

export type StaffStatement = {
  id: string
  number: string
  period: { start: string; end: string; year: number; q: 1 | 2 | 3 | 4 }
  issuedOn: string
  amountBeforeTax: number
  status: 'issued' | 'invoice_received' | 'approved' | 'paid'
  holdReasons: HoldReason[]
  paidOn: string | null
  firm: { id: string; name: string }
  groups: {
    shareClassId: string
    fundName: string
    fundShortName: string
    classCode: string
    base: string
    navValue: string | null
    navDate: string | null
    rateBp: number
    feeBp: number
    subtotal: number
    lines: {
      holderId: string
      name: string
      via: string | null
      since: string | null
      baseAmount: number
      rateBp: number
      days: number
      amount: number
    }[]
  }[]
  lineCount: number
  vatBp: number
  vat: number
  amountWithTax: number
  invoice: {
    number: string
    issuer: 'onevest' | 'firm'
    mode: 'self_billing' | 'firm_invoice' | null
    documentId: string | null
    receivedAt: string | null
    receivedBy: string | null
  }
  approvedAt: string | null
  payment: { vatRegime: 'standard' | 'franchise' | null }
  firmName: string
  issuedBy: string | null
  threshold: number
  secondNeeded: boolean
  approvals: { first: Act | null; second: Act | null }
  /** BO-84's second approval as a right: the caller's, and the other accounts holding it. */
  secondRight: { yours: boolean; holders: string[] }
  paid: Act | null
  deposit: {
    read: {
      number: string | null
      amount: number | null
      vat: number | null
      issuer: string | null
      addressee: string | null
    } | null
    asRead: { number: boolean; amount: boolean } | null
    numberSeen: { period: { start: string; end: string }; receivedAt: string | null } | null
    blocks: InvoiceBlock[]
    ours: string | null
    file: string | null
  } | null
  agreement: { status: string; startsOn: string; endsOn: string | null } | null
  attestation: { year: number; status: string; signedAt: string | null } | null
  billing: Billing
}

/** A statement as « Rétrocessions » lists it: « Un relevé » without its lines. */
export type StaffRow = Omit<StaffStatement, 'groups'>

/** A quarterly run issued (D3 v143 `BO-84-retrocessions`, « Lancements passés »). */
export type RunRow = {
  id: string
  period: { start: string; end: string }
  issuedAt: string
  author: string | null
  funds: number
  firms: number
  lines: number
  amount: number
  paid: number
}

export type RetroList = { runs: RunRow[]; statements: StaffRow[]; threshold: number }

/** « 3e trimestre 2026 » of a period's first day. */
export function quarterOf(start: string, w: Pick<Words, 'say'>) {
  const [year, month] = start.split('-').map(Number) as [number, number]
  return w.say(`bo.ret.quarter.${Math.floor((month - 1) / 3) + 1}`, { year })
}

/** « FR76 •••• 0017 »: the account's first four and last four characters only. */
export function maskedAccount(b: Pick<Billing, 'iban' | 'country' | 'ibanEnd'>) {
  if (b.iban) return `${b.iban.slice(0, 4)} •••• ${b.iban.slice(-4)}`
  if (b.country && b.ibanEnd) return `${b.country}•• •••• ${b.ibanEnd}`
  return ''
}

/** « FR85 0000 0000 00DE MO00 0000 057 »: the account in groups of four. */
export const grouped = (iban: string) => iban.replace(/(.{4})(?=.)/g, '$1 ')

/** A percentage of basis points, with the decimals it needs: « 1,80 % », « 40 % ». */
export function bp(value: number, w: Pick<Words, 'locale'>, decimals = 2) {
  const pct = value / 100
  return new Intl.NumberFormat(w.locale === 'en' ? 'en-GB' : 'fr-FR', {
    minimumFractionDigits: Number.isInteger(pct) ? 0 : decimals,
    maximumFractionDigits: decimals,
  })
    .format(pct)
    .concat(w.locale === 'en' ? '%' : ' %')
}

/** Whether the statement still waits for its account: changed and not checked, or refused. */
export const accountHolds = (s: StaffRow) =>
  s.billing.state === 'to_check' || s.billing.state === 'refused'

/** The reasons its payment waits, in D2's order, while it is not paid. */
export function holds(s: StaffRow): HoldReason[] {
  if (s.status === 'paid') return []
  const order: HoldReason[] = [
    'attestation_missing',
    'bank_details_unverified',
    'agreement_not_in_force',
    'firm_not_registered',
  ]
  const reasons = new Set(s.holdReasons)
  // An approved statement holds no reason by the schema's rule: its payment checks the account.
  if (accountHolds(s)) reasons.add('bank_details_unverified')
  return order.filter((r) => reasons.has(r))
}

export type CheckKind = 'ok' | 'look' | 'block'
export type InvoiceCheck = {
  n: number
  key: 'amount' | 'vat' | 'parties' | 'number'
  label: string
  source: string
  result: CheckKind
  block?: string
}

const fold = (v: string) =>
  v
    .normalize('NFD')
    .replace(/[̀-ͯ]/g, '')
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, ' ')
    .trim()

/**
 * « Ce que 1vest vérifie avant d'approuver » (D3 v143 `-etats` 1, v144 `-etats-suite` 5): the
 * invoice the firm deposited, its four controls. A value not read is « À regarder »; a value read
 * that is not the statement's, or a number already received, blocks (`core` refuses to approve).
 */
export function invoiceChecks(s: StaffStatement, w: Words): InvoiceCheck[] {
  const d = s.deposit
  if (!d) return []
  const { say } = w
  const read = d.read
  const amount = w.money(s.amountWithTax)
  const amountBlocks = d.blocks.includes('amount_read')
  const rate = bp(s.vatBp, w)
  const franchise = s.vatBp === 0
  const vatRead = read?.vat ?? null
  const vatOk = franchise ? !vatRead : vatRead === s.vat
  const issuer = read?.issuer ?? null
  const addressee = read?.addressee ?? null
  const partiesOk =
    !!issuer &&
    !!addressee &&
    fold(issuer).includes(fold(s.firmName)) &&
    fold(addressee).includes('1vest')
  const seen = d.numberSeen
  return [
    {
      n: 1,
      key: 'amount',
      label: say('bo.ret.check.amount'),
      source:
        read?.amount == null
          ? say('bo.ret.check.amount.unread', { amount })
          : say('bo.ret.check.amount.src', { read: w.money(read.amount), amount }),
      result: amountBlocks ? 'block' : read?.amount == null ? 'look' : 'ok',
      ...(amountBlocks ? { block: say('bo.ret.check.amount.block') } : {}),
    },
    {
      n: 2,
      key: 'vat',
      label: say('bo.ret.check.vat'),
      source: franchise
        ? vatRead
          ? say('bo.ret.check.vat.franchise.read', { read: w.money(vatRead) })
          : say('bo.ret.check.vat.franchise')
        : vatRead === null
          ? say('bo.ret.check.vat.unread', { rate })
          : vatOk
            ? say('bo.ret.check.vat.read', { rate, vat: w.money(vatRead) })
            : say('bo.ret.check.vat.differs', {
                rate,
                vat: w.money(s.vat),
                read: w.money(vatRead),
              }),
      result: vatOk ? 'ok' : 'look',
    },
    {
      n: 3,
      key: 'parties',
      label: say('bo.ret.check.parties'),
      source:
        issuer && addressee
          ? say('bo.ret.check.parties.src', { issuer, addressee })
          : issuer
            ? say('bo.ret.check.parties.no_addressee', { issuer })
            : addressee
              ? say('bo.ret.check.parties.no_issuer', { addressee })
              : say('bo.ret.check.parties.none'),
      result: partiesOk ? 'ok' : 'look',
    },
    {
      n: 4,
      key: 'number',
      label: say('bo.ret.check.number'),
      source: seen
        ? seen.receivedAt
          ? say('bo.ret.check.number.seen', {
              number: s.invoice.number,
              quarter: quarterOf(seen.period.start, w),
              date: w.date(seen.receivedAt),
            })
          : say('bo.ret.check.number.seen.nodate', {
              number: s.invoice.number,
              quarter: quarterOf(seen.period.start, w),
            })
        : say('bo.ret.check.number.src', { number: s.invoice.number }),
      result: d.blocks.includes('number_seen') ? 'block' : 'ok',
      ...(d.blocks.includes('number_seen') ? { block: say('bo.ret.check.number.block') } : {}),
    },
  ]
}

/** The reason « Refuser la facture » proposes, from the blocking controls (D3 v144, 6). */
export function refusalPrefill(s: StaffStatement, w: Words) {
  const d = s.deposit
  if (!d) return ''
  const parts: string[] = []
  if (d.blocks.includes('amount_read') && d.read?.amount != null)
    parts.push(
      w.say('bo.ret.refuse.prefill.amount', {
        read: w.money(d.read.amount),
        amount: w.money(s.amountWithTax),
      }),
    )
  if (d.blocks.includes('number_seen') && d.numberSeen)
    parts.push(
      w.say('bo.ret.refuse.prefill.number', {
        number: s.invoice.number,
        quarter: quarterOf(d.numberSeen.period.start, w),
      }),
    )
  return parts.join(' ').slice(0, 300)
}

/** Who acted, as the canvas names a colleague: « Sarah B. », or « vous ». */
export const mine = (act: { userId: string | null } | null | undefined, me: string | null) =>
  !!act?.userId && act.userId === me

export type ApproveState =
  /** Nothing to approve: the invoice is awaited, or the payment waits. */
  | { kind: 'none' }
  /** « Approuver » is on, or off with why. */
  | { kind: 'approve'; disabled: 'mine' | 'right' | 'blocked' | 'look' | null }
  | { kind: 'pay'; disabled: boolean }
  | { kind: 'done' }

/** What the statement's actions offer this person (D3 v143, v144). */
export function approveState(s: StaffRow, me: string | null): ApproveState {
  if (s.status === 'paid') return { kind: 'done' }
  if (s.status === 'approved') return { kind: 'pay', disabled: s.billing.state !== 'verified' }
  if (s.status !== 'invoice_received' || holds(s).length > 0) return { kind: 'none' }
  if (mine(s.approvals.first, me)) return { kind: 'approve', disabled: 'mine' }
  // The second approval is a right of an account (D3 v169 state 7), asked by `core` of whoever
  // approves after a first approval, whatever the threshold says now.
  if (s.approvals.first && !s.secondRight.yours) return { kind: 'approve', disabled: 'right' }
  if ((s.deposit?.blocks.length ?? 0) > 0) return { kind: 'approve', disabled: 'blocked' }
  return { kind: 'approve', disabled: null }
}

/**
 * Who else holds the second approval, after « … n'est pas l'un de vos droits. » (D3 v169 state
 * 7): « Théo M. l'a. », two names at most, then « et N autres personnes »; none, the
 * administration gives it, in a text whose `{{where}}` the page makes a link.
 */
export function secondRightHolders(holders: string[], w: Pick<Words, 'say'>): string {
  const [a = '', b = ''] = holders.map((name) => shortName(name))
  if (holders.length === 0) return w.say('bo.ret.approve.right.none')
  if (holders.length === 1) return w.say('bo.ret.approve.right.one', { name: a })
  if (holders.length === 2) return w.say('bo.ret.approve.right.two', { a, b })
  const n = holders.length - 2
  return n === 1
    ? w.say('bo.ret.approve.right.more.one', { a, b })
    : w.say('bo.ret.approve.right.more', { a, b, n })
}

/**
 * Who may give the second approval, said to the person who gave the first (D3 v175 state 2):
 * « Théo M. a le droit de donner la seconde. », two names at most, then « et N autres
 * personnes »; none, the administration gives it, in a text whose `{{where}}` the page links.
 */
export function secondRightGivers(holders: string[], w: Pick<Words, 'say'>): string {
  const [a = '', b = ''] = holders.map((name) => shortName(name))
  if (holders.length === 0) return w.say('bo.ret.give.none')
  if (holders.length === 1) return w.say('bo.ret.give.one', { name: a })
  if (holders.length === 2) return w.say('bo.ret.give.two', { a, b })
  const n = holders.length - 2
  return n === 1 ? w.say('bo.ret.give.more.one', { a, b }) : w.say('bo.ret.give.more', { a, b, n })
}

/**
 * The line under « Seconde approbation, attendue » once a first approval is given (D3 v175 state
 * 8): it depends on who reads, and says what the sentence under « Approuver » says. The first
 * approver reads who may give the second; a holder reads that « Approuver » is on; anyone else
 * reads who holds the right, or that no one does. Null before the first approval.
 */
export function secondAwaitedSub(
  s: Pick<StaffStatement, 'approvals' | 'secondRight'>,
  me: string | null,
  threshold: string,
  w: Pick<Words, 'say'>,
): string | null {
  if (!s.approvals.first) return null
  const holders = s.secondRight.holders
  if (mine(s.approvals.first, me))
    return `${w.say('bo.ret.kv.second.first', { threshold })} ${secondRightGivers(holders, w)}`
  if (s.secondRight.yours) return w.say('bo.ret.kv.second.yours', { threshold })
  if (holders.length === 0) return w.say('bo.ret.kv.second.noright.none', { threshold })
  return `${w.say('bo.ret.kv.second.noright', { threshold })} ${secondRightHolders(holders, w)}`
}

/** Whole days from one Paris day to another (« depuis 28 jours »). */
const daysFrom = (from: string, to: string) =>
  Math.max(
    0,
    Math.round((Date.parse(to.slice(0, 10)) - Date.parse(from.slice(0, 10))) / 86_400_000),
  )

/**
 * How long a statement has waited (D3 v145 `BO-84-attente-depuis`): « aujourd'hui » the same day,
 * « hier » the next, then « n jours »; never « 0 jour » nor « 1 jours ». Calendar days, Paris.
 */
export function since(days: number, w: Pick<Words, 'say'>) {
  if (days <= 0) return w.say('bo.ret.list.since.today')
  if (days === 1) return w.say('bo.ret.list.since.yesterday')
  return w.say('bo.ret.list.since.days', { n: days })
}

/**
 * The quarter's four figures (D3 v143 `BO-84-retrocessions`): issued, to approve or to pay,
 * on hold (and since when), paid. Before tax, in minor units.
 */
export function quarterFacts(rows: StaffRow[], today: string) {
  const sum = (list: StaffRow[]) => list.reduce((n, r) => n + r.amountBeforeTax, 0)
  const held = rows.filter((r) => holds(r).length > 0)
  const todo = rows.filter(
    (r) => holds(r).length === 0 && (r.status === 'invoice_received' || r.status === 'approved'),
  )
  const paid = rows.filter((r) => r.status === 'paid')
  const oldest = held.map((r) => r.issuedOn).sort()[0]
  return {
    issued: {
      amount: sum(rows),
      firms: rows.length,
      lines: rows.reduce((n, r) => n + r.lineCount, 0),
    },
    todo: { amount: sum(todo), count: todo.length },
    held: { amount: sum(held), count: held.length, days: oldest ? daysFrom(oldest, today) : 0 },
    paid: { amount: sum(paid), count: paid.length },
  }
}

export type RowState = {
  tone: 'neutral' | 'info' | 'warning' | 'success'
  badge: string
  line: string
  /** What the row's button does, beside « Voir »: approve at once, or open « Payer ». */
  act: 'approve' | 'pay' | null
}

/**
 * A statement's « État » in the list (D3 v143 `BO-84-retrocessions`): its badge, the sentence
 * under it, and the one action it offers there. « Approuver » from the list only for an invoice
 * 1vest wrote and the firm validated: a deposited invoice is checked on its statement first.
 */
export function rowState(r: StaffRow, w: Words, me: string | null, today: string): RowState {
  const { say } = w
  const name = (a: { name: string | null } | null | undefined) => shortName(a?.name)
  const reasons = holds(r)
  if (r.status === 'paid')
    return {
      tone: 'success',
      badge: say('bo.ret.row.paid'),
      line: r.paid?.name
        ? say('bo.ret.row.paid.by', { date: w.date(r.paidOn), name: name(r.paid) })
        : say('bo.ret.row.paid.on', { date: w.date(r.paidOn) }),
      act: null,
    }
  if (reasons.length > 0) {
    const what = reasons.map((reason) => {
      if (reason === 'bank_details_unverified')
        return r.billing.state === 'refused' && r.billing.refused
          ? say('bo.ret.row.why.bank_details_refused', { date: w.date(r.billing.refused.at) })
          : say('bo.ret.row.why.bank_details_unverified', { date: w.date(r.billing.changedOn) })
      if (reason === 'agreement_not_in_force' && r.agreement?.endsOn)
        return say('bo.ret.row.why.agreement_ended', { date: w.date(r.agreement.endsOn) })
      return say(`bo.ret.row.why.${reason}`, { year: r.period.year })
    })
    const days = daysFrom(r.issuedOn, today)
    return {
      tone: 'warning',
      badge: say('bo.ret.row.held'),
      line: say(
        days === 0
          ? 'bo.ret.row.held.today'
          : days === 1
            ? 'bo.ret.row.held.one'
            : 'bo.ret.row.held.many',
        {
          n: days,
          what: what.join(say('bo.ret.row.and')),
        },
      ),
      act: null,
    }
  }
  const state = approveState(r, me)
  if (r.status === 'approved') {
    const { first, second } = r.approvals
    return {
      tone: 'info',
      badge: say('bo.ret.row.approved'),
      line:
        second && first
          ? say('bo.ret.row.approved.two', {
              first: name(first),
              d1: w.date(first.at),
              second: name(second),
              d2: w.date(second.at),
              threshold: w.money(r.threshold),
            })
          : first
            ? say('bo.ret.row.approved.one', { name: name(first), date: w.date(first.at) })
            : say('bo.ret.row.approved.on', { date: w.date(r.approvedAt) }),
      act: state.kind === 'pay' && !state.disabled ? 'pay' : null,
    }
  }
  if (r.status === 'invoice_received') {
    const first = r.approvals.first
    const line = first
      ? say('bo.ret.row.first', { name: name(first), date: w.date(first.at) })
      : say(r.invoice.issuer === 'firm' ? 'bo.ret.row.deposited' : 'bo.ret.row.validated', {
          date: w.date(r.invoice.receivedAt),
        })
    return {
      tone: 'info',
      badge: say(first ? 'bo.ret.badge.second' : 'bo.ret.row.received'),
      line,
      act:
        state.kind === 'approve' && state.disabled === null && r.invoice.issuer === 'onevest'
          ? 'approve'
          : null,
    }
  }
  return {
    tone: 'neutral',
    badge: say('bo.ret.row.issued'),
    line: say('bo.ret.row.issued.line', { date: w.date(r.issuedOn) }),
    act: null,
  }
}

/** The quarter after a run, and the day it can be launched: once that quarter has ended. */
/** The last quarter ended on a Paris day: the one a first launch can issue (D3 v145). */
export function lastEndedQuarter(today: string) {
  const [y, m] = today.split('-').map(Number) as [number, number]
  const q = Math.floor((m - 1) / 3)
  const year = q === 0 ? y - 1 : y
  const startMonth = q === 0 ? 10 : (q - 1) * 3 + 1
  const pad = (n: number) => String(n).padStart(2, '0')
  const last = new Date(Date.UTC(year, startMonth + 2, 0)).getUTCDate()
  return {
    start: `${year}-${pad(startMonth)}-01`,
    end: `${year}-${pad(startMonth + 2)}-${pad(last)}`,
  }
}

export function nextQuarter(run: Pick<RunRow, 'period'>) {
  const [y, m] = run.period.end.split('-').map(Number) as [number, number]
  const startMonth = m === 12 ? 1 : m + 1
  const year = m === 12 ? y + 1 : y
  const endMonth = startMonth + 2
  const last = new Date(Date.UTC(year, endMonth, 0)).getUTCDate()
  const pad = (n: number) => String(n).padStart(2, '0')
  return {
    start: `${year}-${pad(startMonth)}-01`,
    end: `${year}-${pad(endMonth)}-${pad(last)}`,
  }
}
