import { createHash, randomUUID } from 'node:crypto'
import { type Locale, type MessageKey, t as text } from '@1vest/i18n'
import { and, desc, eq, isNull, sql } from 'drizzle-orm'
import { directUnits } from '../access/firm-units'
import * as t from '../db/schema'
import type { Address } from '../db/schema/parties'
import {
  type Block,
  type PageDocument,
  type Run,
  renderPdf,
  type TableCell,
} from '../documents/pdf'
import type { Storage } from '../documents/storage'
import { investorUsersOf } from '../events/service'
import { accountIn } from '../payments/mandate'
import { SIMULATED_NAV_SOURCE } from '../seed/institutional'
import {
  addressOf,
  declaredBlock,
  intlLocale,
  isoDay,
  region,
  unbroken,
} from '../suitability/statement'
import { record, type Tx, type Writer } from '../write'
import { amountOf, paymentBy } from './compute'
import { executedNav } from './executed-nav'
import type { RedemptionRequest } from './service'

/**
 * A redemption's execution notice (« avis d'opéré », PRD 5.1 « Redemption confirmation »; D1
 * suite v5 `DocAvisOpere`, `DocAvisOpereEN`, #841): a PDF filed once in the holder's documents
 * when BO-83 executes the request, in full or in part. None for a request not executed or
 * cancelled; none again at the payment, which INV-26 follows. Its reason in part is the client's
 * sentence written from the run's outcome, never the back office's free text (D2 v190).
 */
export const NOTICE_CATEGORY = 'contract_note'

export type NoticeFacts = {
  locale: Locale
  issuedAt: Date
  reference: string
  holder: { civility: string | null; firstNames: string; lastName: string } | { company: string }
  /** Her address as her file declares it (a company's registered office); none when unknown. */
  address?: Address | null
  /** The fund's management company, as the fund's `manages` relationship names it. */
  manager: string | null
  fund: string
  classCode: string
  unitDecimals: number
  kind: 'units' | 'amount'
  askedScaled: number | null
  askedAmount: number | null
  servedScaled: number
  paid: number
  partly: boolean
  /** In part: the fund's cap (with its rate when published) or the units of her origin. */
  reason: { kind: 'cap'; capBp: number | null } | { kind: 'units_held' } | null
  nav: { date: string; value: string; example: boolean }
  /** The account credited, as her file gives it: printed masked to its last 3 characters. */
  iban: string | null
  leftScaled: number
  confirmedAt: Date | null
  centralisation: string
  executedAt: Date
}

const PARIS = 'Europe/Paris'
export const fill = (s: string, values: Record<string, string | number>) =>
  s.replace(/\{\{(\w+)\}\}/g, (_, k: string) => String(values[k] ?? ''))
export const day = (d: Date, l: Locale) =>
  new Intl.DateTimeFormat(intlLocale(l), {
    timeZone: PARIS,
    day: '2-digit',
    month: '2-digit',
    year: 'numeric',
  }).format(d)
export const time = (d: Date, l: Locale) =>
  new Intl.DateTimeFormat(intlLocale(l), {
    timeZone: PARIS,
    hour: '2-digit',
    minute: '2-digit',
  }).format(d)
export const money = (minor: number, l: Locale) =>
  new Intl.NumberFormat(intlLocale(l), {
    style: 'currency',
    currency: 'EUR',
    minimumFractionDigits: 2,
    maximumFractionDigits: 2,
  }).format(minor / 100)
/** « 50 », or « 50,470 » to the class's decimals for units fixed by amount (D1 suite v5). */
export const units = (scaled: number, decimals: number, l: Locale) =>
  (scaled / 10 ** decimals).toLocaleString(intlLocale(l), {
    minimumFractionDigits: scaled % 10 ** decimals === 0 ? 0 : decimals,
    maximumFractionDigits: decimals,
  })
export const percent = (bp: number, l: Locale) =>
  new Intl.NumberFormat(intlLocale(l), {
    style: 'percent',
    minimumFractionDigits: 0,
    maximumFractionDigits: 2,
  }).format(bp / 10_000)

/**
 * « FR76 •••• •••• •••• •••• •••• 017 » (D1 suite v5): its country and check digits, a group of
 * dots for each group of four between, and its last 3 characters.
 */
export function maskedIban(iban: string) {
  const s = iban.replace(/\s+/g, '').toUpperCase()
  const groups = Math.max(Math.floor((s.length - 7) / 4), 1)
  return [s.slice(0, 4), ...Array.from({ length: groups }, () => '••••'), s.slice(-3)].join(' ')
}

/** « Madame Camille VASSEUR », or the company's name. */
export function holderName(h: NoticeFacts['holder'], l: Locale) {
  if ('company' in h) return unbroken(h.company)
  const key = `statement.civility.${h.civility}`
  const civility =
    h.civility && text(key as MessageKey, l) !== key ? text(key as MessageKey, l) : null
  return unbroken(
    [civility, `${h.firstNames} ${h.lastName.toLocaleUpperCase(intlLocale(l))}`]
      .filter(Boolean)
      .join(' '),
  )
}

/** The notice's title in its language: « Avis d'opéré, rachat du 31/12/2026 » (INV-80's row). */
export const noticeTitle = (centralisation: string, l: Locale) =>
  fill(text('notice.rach.doc_title', l), { date: isoDay(centralisation) })

/** The fictitious depositary's slate (D1 suite v5), never 1vest's blue or green. */
export const BANK_COLOR = '#45494f'

/**
 * The page, as D1 suite v5 `DocAvisOpere` draws it: a document of the depositary bank that made
 * the movement, a fictitious one, where 1vest appears only as the fund's management company.
 */
export function noticeDocument(f: NoticeFacts): PageDocument {
  const l = f.locale
  const tr = (key: string, values: Record<string, string | number> = {}) =>
    fill(text(key as MessageKey, l), values)
  const u = (scaled: number) => units(scaled, f.unitDecimals, l)
  const navValue = money(amountOf(1, 0, f.nav.value), l)
  const navDay = isoDay(f.nav.date)
  const name = holderName(f.holder, l)
  const byAmount = f.kind === 'amount' && f.askedAmount !== null
  const asked = f.askedScaled ?? 0
  const unserved = Math.max(asked - f.servedScaled, 0)
  const one = 10 ** f.unitDecimals
  const example = text('operations.pdf.example', l)
  const pairs = (rows: { label: string; value: Run[] }[]): Block => ({
    kind: 'pairs',
    labelWidth: 190,
    rows,
  })

  // « Madame Camille VASSEUR », then her address on its lines, as in an envelope's window.
  const addressee: Run[][] = [[{ text: name, bold: true }]]
  if (f.address) {
    for (const line of [
      f.address.line1,
      f.address.line2,
      `${f.address.postalCode} ${f.address.city}`,
      region(f.address.country, l),
    ]) {
      if (line) addressee.push([{ text: line }])
    }
  }

  const reason =
    f.partly && f.reason
      ? f.reason.kind === 'cap'
        ? f.reason.capBp !== null
          ? tr('notice.rach.reason.cap', { cap: percent(f.reason.capBp, l) })
          : tr('notice.rach.reason.cap.plain')
        : // By amount, the units asked were an estimate before the NAV: the units served alone.
          tr(
            `notice.rach.reason.units${byAmount ? '.amount' : ''}${f.servedScaled === one ? '.one' : ''}`,
            { served: u(f.servedScaled), asked: u(asked) },
          )
      : null
  // By amount, no units asked to count: the part not served, without a number.
  const notCarried = byAmount
    ? tr('notice.rach.unserved.amount')
    : tr(unserved === one ? 'notice.rach.unserved.one' : 'notice.rach.unserved', {
        units: u(unserved),
      })

  const rows: TableCell[][] = []
  if (byAmount) {
    // The amount asked, greyed: the column is the amount settled.
    rows.push([
      { text: tr('notice.rach.asked.amount') },
      { text: '' },
      { text: '' },
      { text: money(f.askedAmount ?? 0, l), muted: true },
    ])
  } else if (f.partly) {
    rows.push([
      { text: tr('notice.rach.asked.units') },
      { text: u(asked) },
      { text: '' },
      { text: '' },
    ])
  }
  rows.push([
    { text: tr('notice.rach.served') },
    { text: u(f.servedScaled) },
    { text: navValue, ...(f.nav.example ? { tag: example } : {}) },
    { text: money(f.paid, l), bold: true },
  ])

  const blocks: Block[] = [
    { kind: 'title', text: tr('notice.rach.title') },
    { kind: 'note', text: tr('notice.rach.subtitle') },
    { kind: 'heading', text: tr('notice.rach.addressee') },
    { kind: 'aside', width: 280, lines: addressee },
    { kind: 'heading', text: tr('notice.rach.operation') },
    pairs([
      { label: tr('notice.rach.reference'), value: [{ text: f.reference }] },
      {
        label: tr('notice.rach.direction'),
        value: [
          { text: tr(f.partly ? 'notice.rach.direction.partly' : 'notice.rach.direction.whole') },
        ],
      },
      {
        label: tr('notice.rach.security'),
        value: [
          {
            text: tr('notice.rach.security.value', {
              fund: unbroken(f.fund),
              code: unbroken(f.classCode),
            }),
          },
        ],
      },
      ...(f.manager
        ? [{ label: tr('notice.rach.manager'), value: [{ text: unbroken(f.manager) }] }]
        : []),
      { label: tr('notice.rach.holder'), value: [{ text: name }] },
    ]),
    { kind: 'heading', text: tr('notice.rach.dates') },
    pairs([
      ...(f.confirmedAt
        ? [
            {
              label: tr('notice.rach.confirmed'),
              value: [
                {
                  text: tr('notice.rach.confirmed.value', {
                    date: day(f.confirmedAt, l),
                    time: time(f.confirmedAt, l),
                  }),
                },
              ],
            },
          ]
        : []),
      {
        label: tr('notice.rach.centralisation'),
        value: [
          { text: tr('notice.rach.centralisation.value', { date: isoDay(f.centralisation) }) },
        ],
      },
      {
        label: tr('notice.rach.value_date'),
        value: [{ text: tr('notice.rach.value_date.value', { date: navDay }) }],
      },
      { label: tr('notice.rach.execution'), value: [{ text: day(f.executedAt, l) }] },
      {
        label: tr('notice.rach.due'),
        value: [{ text: tr('notice.rach.due.value', { date: isoDay(paymentBy(f.nav.date)) }) }],
      },
    ]),
    { kind: 'heading', text: tr('notice.rach.detail') },
    {
      kind: 'table',
      columns: [
        { label: tr('notice.rach.col.quantity'), width: 190 },
        { label: tr('notice.rach.col.units'), width: 90, align: 'right' },
        { label: tr('notice.rach.col.nav'), width: 256, align: 'right' },
        { label: tr('notice.rach.col.amount'), width: 130, align: 'right' },
      ],
      rows,
    },
  ]
  if (reason) {
    blocks.push({
      kind: 'text',
      runs: [{ text: tr('notice.rach.reason'), bold: true }, { text: ` ${reason} ${notCarried}` }],
    })
  }
  blocks.push(
    { kind: 'heading', text: tr('notice.rach.settlement') },
    pairs([
      {
        label: tr('notice.rach.amount'),
        value: [{ text: money(f.paid, l), bold: true }, { text: tr('notice.rach.amount.fee') }],
      },
      ...(f.iban
        ? [{ label: tr('notice.rach.account'), value: [{ text: maskedIban(f.iban) }] }]
        : []),
      { label: tr('notice.rach.left'), value: [{ text: u(f.leftScaled) }] },
    ]),
    { kind: 'text', runs: [{ text: tr('notice.rach.keep') }] },
  )

  return {
    title: tr('notice.rach.file', { reference: f.reference }),
    language: l,
    at: f.issuedAt,
    issuer: {
      mark: tr('notice.rach.bank.mark'),
      name: tr('notice.rach.bank.name'),
      line: tr('notice.rach.bank.line'),
      color: BANK_COLOR,
      tag: example,
    },
    header: {
      first: tr('notice.rach.edited', { date: day(f.issuedAt, l) }),
      next: tr('notice.rach.running', { reference: f.reference, investor: name }),
    },
    // The bank is fictitious, and a NAV entered for the demonstration says so.
    footer: [
      [
        tr('notice.rach.fictitious'),
        ...(f.nav.example ? [tr('notice.rach.demo', { date: navDay })] : []),
      ].join(' '),
    ],
    pageLabel: (n, total) => tr('notice.rach.page', { n, total }),
    blocks,
  }
}

/** The facts of one request just executed, read in the run's transaction. */
export async function noticeFacts(
  tx: Tx,
  w: Writer,
  r: RedemptionRequest,
  run: { capRatioBp: number | null },
): Promise<NoticeFacts> {
  const [row] = await tx
    .select({
      fund: t.fund.name,
      capBp: t.fund.redemptionCapBp,
      classCode: t.shareClass.code,
      unitDecimals: t.shareClass.unitDecimals,
      firstNames: t.person.firstNames,
      lastName: t.person.lastName,
      civility: t.person.civility,
      company: t.organisation.legalName,
      personAddress: t.person.address,
      officeAddress: t.organisation.address,
    })
    .from(t.shareClass)
    .innerJoin(t.fund, eq(t.fund.id, t.shareClass.fundId))
    .innerJoin(t.holder, eq(t.holder.id, r.holderId))
    .leftJoin(t.person, eq(t.person.id, t.holder.personId))
    .leftJoin(t.organisation, eq(t.organisation.id, t.holder.organisationId))
    .where(eq(t.shareClass.id, r.shareClassId))
  if (!row) throw new Error(`notice of ${r.id}: no class`)
  const nav = await executedNav(tx, r)
  if (!nav || r.executedAt === null || r.reference === null)
    throw new Error(`notice of ${r.id}: not executed`)
  const [position] = await tx
    .select({ units: t.position.unitsScaled })
    .from(t.position)
    .where(and(eq(t.position.holderId, r.holderId), eq(t.position.shareClassId, r.shareClassId)))
  // The fund's management company (« Société de gestion du fonds »), as published.
  const [manager] = await tx
    .select({ name: t.organisation.legalName })
    .from(t.relationship)
    .innerJoin(t.organisation, eq(t.organisation.id, t.relationship.fromOrganisationId))
    .innerJoin(t.shareClass, eq(t.shareClass.fundId, t.relationship.toFundId))
    .where(and(eq(t.shareClass.id, r.shareClassId), eq(t.relationship.type, 'manages')))
  const [bank] = await tx
    .select({ data: t.fileBlock.data })
    .from(t.fileBlock)
    .innerJoin(t.investorFile, eq(t.investorFile.id, t.fileBlock.investorFileId))
    .where(
      and(
        eq(t.investorFile.holderId, r.holderId),
        eq(t.investorFile.isCurrent, 'yes'),
        eq(t.fileBlock.kind, 'bank_details'),
        isNull(t.fileBlock.supersededAt),
      ),
    )
    .orderBy(desc(t.fileBlock.version))
    .limit(1)
  const account = accountIn(bank?.data as Record<string, unknown> | undefined)
  // The notice is the holder's: in her language, else French.
  const users = await investorUsersOf(tx, [r.holderId], w.now)
  const [reader] =
    users.length > 0
      ? await tx
          .select({ locale: t.appUser.locale })
          .from(t.appUser)
          .where(eq(t.appUser.id, users[0] as string))
      : []
  // Her address as her file declares it, else her person's; a company's registered office.
  const contact = row.company ? null : await declaredBlock(tx, r.holderId, 'contact')
  const address = row.company
    ? addressOf(row.officeAddress)
    : (addressOf(contact?.address) ?? addressOf(row.personAddress))
  const partly = r.status === 'partly_executed'
  const capped = run.capRatioBp !== null && run.capRatioBp < 10_000
  return {
    locale: (reader?.locale ?? 'fr') as Locale,
    issuedAt: w.now,
    reference: r.reference,
    holder: row.company
      ? { company: row.company }
      : {
          civility: row.civility,
          firstNames: row.firstNames ?? '',
          lastName: row.lastName ?? '',
        },
    address,
    manager: manager?.name ?? null,
    fund: row.fund,
    classCode: row.classCode,
    unitDecimals: row.unitDecimals,
    kind: r.kind as 'units' | 'amount',
    askedScaled: r.unitsScaled,
    askedAmount: r.amount,
    servedScaled: r.servedScaled ?? 0,
    paid: r.paidAmount ?? 0,
    partly,
    reason: partly ? (capped ? { kind: 'cap', capBp: row.capBp } : { kind: 'units_held' }) : null,
    nav: {
      date: nav.date,
      value: nav.value,
      example: nav.enteredBy !== null || nav.source === SIMULATED_NAV_SOURCE,
    },
    iban: account ? account.iban : null,
    leftScaled: position?.units ?? 0,
    confirmedAt: r.confirmedAt,
    centralisation: r.cutOffDate ?? nav.date,
    executedAt: r.executedAt,
  }
}

/**
 * Generates the notice of a request the run has just executed, stores it and files it in the
 * holder's documents, tied to the request (`redemption_request_id`). Its holder is told by the
 * run's N19, not again. Returns the document's id.
 */
export async function issueNotice(
  tx: Tx,
  w: Writer,
  storage: Storage,
  r: RedemptionRequest,
  run: { capRatioBp: number | null },
): Promise<string> {
  const facts = await noticeFacts(tx, w, r, run)
  const { bytes, pages } = await renderPdf(noticeDocument(facts))
  // Its balance counts units her direct orders bought (#253): her firm reads it only while she
  // shows them (`authorize`), and not once she hides them again.
  const [position] = await tx
    .select({
      direct:
        sql<number>`(${directUnits(t.position.holderId, t.position.shareClassId)})::bigint`.mapWith(
          Number,
        ),
    })
    .from(t.position)
    .where(and(eq(t.position.holderId, r.holderId), eq(t.position.shareClassId, r.shareClassId)))
  const id = randomUUID()
  const key = `holders/${r.holderId}/${id}`
  await storage.write(key, Buffer.from(bytes))
  const [cls] = await tx
    .select({ fundId: t.shareClass.fundId })
    .from(t.shareClass)
    .where(eq(t.shareClass.id, r.shareClassId))
  await tx.insert(t.document).values({
    id,
    class: 'personal',
    category: NOTICE_CATEGORY,
    title: noticeTitle(facts.centralisation, facts.locale),
    fundId: cls?.fundId ?? null,
    shareClassId: r.shareClassId,
    holderId: r.holderId,
    redemptionRequestId: r.id,
    holdsHiddenUnits: (position?.direct ?? 0) > 0,
    language: facts.locale,
    visibility: 'holder',
    storageKey: key,
    mimeType: 'application/pdf',
    sizeBytes: bytes.length,
    sha256: createHash('sha256').update(bytes).digest('hex'),
    pageCount: pages,
    source: 'generated',
    publishedAt: w.now,
    createdAt: w.now,
  })
  await record(tx, w, {
    subjectType: 'document',
    subjectId: id,
    holderId: r.holderId,
    action: 'document.added',
    after: { category: NOTICE_CATEGORY, redemptionRequestId: r.id },
  })
  return id
}
