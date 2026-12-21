import { createHash, randomUUID } from 'node:crypto'
import { type Locale, type MessageKey, t as text } from '@1vest/i18n'
import { and, desc, eq, isNull, sql } from 'drizzle-orm'
import { directUnits } from '../access/firm-units'
import * as t from '../db/schema'
import type { Address } from '../db/schema/parties'
import { type Block, type PageDocument, type Run, renderPdf } from '../documents/pdf'
import type { Storage } from '../documents/storage'
import { investorUsersOf } from '../events/service'
import { askedAmount } from '../payments/expected'
import { accountIn } from '../payments/mandate'
import { amountOf } from '../redemptions/compute'
import {
  BANK_COLOR,
  day,
  fill,
  holderName,
  maskedIban,
  money,
  NOTICE_CATEGORY,
  time,
  units,
} from '../redemptions/notice'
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

/**
 * A subscription's execution notice (« avis d'opéré », D1 (suite) v11 `DocAvisSouscription`,
 * `DocAvisSouscriptionEN`, #919): a PDF of the fictitious registrar, filed once in the holder's
 * documents when the centralisation issues the order's units, tied to the order
 * (`subscription_id`). None for an order refused, cancelled or withdrawn: they issue no units.
 * Its e-mail, if any, says only that a document is available (rule 9).
 */
export type SubscriptionNoticeFacts = {
  locale: Locale
  issuedAt: Date
  reference: string
  holder: { civility: string | null; firstNames: string; lastName: string } | { company: string }
  address?: Address | null
  manager: string | null
  fund: string
  classCode: string
  isin: string | null
  unitDecimals: number
  /** Pure registered: Ternaclair Titres keeps the register; administered: her account keeper. */
  custodian: string | null
  channel:
    | { kind: 'advised'; firm: string; adviser: string | null }
    | { kind: 'direct' }
    | { kind: 'institutional' }
  signedAt: Date | null
  receivedAt: Date | null
  /** The cut-off date the units were issued at, at its NAV. */
  centralisation: string
  nav: { value: string; example: boolean }
  executedAt: Date
  /** Minor units: the amount invested; the entry fee is paid on top of it. */
  amount: number
  entryFeeBp: number | null
  fee: number
  unitsScaled: number
  /** What the units do not use of the amount, in cents, kept by the fund [P/V]. */
  remainder: number
  received: number
  method: 'transfer' | 'direct_debit' | null
  iban: string | null
  leftScaled: number
}

/** « 2,00 % » (D1 (suite) v11): an entry fee's rate always to two decimals. */
const rate = (bp: number, l: Locale) =>
  new Intl.NumberFormat(intlLocale(l), {
    style: 'percent',
    minimumFractionDigits: 2,
    maximumFractionDigits: 2,
  }).format(bp / 10_000)

/** The notice's title in its language (INV-80's row): « Avis d'opéré · Souscription VCE 3 ». */
export const subscriptionNoticeTitle = (fund: string, l: Locale) =>
  fill(text('notice.sous.doc_title', l), { fund })

/** The page, as D1 (suite) v11 `DocAvisSouscription` draws it. */
export function subscriptionNoticeDocument(f: SubscriptionNoticeFacts): PageDocument {
  const l = f.locale
  const tr = (key: string, values: Record<string, string | number> = {}) =>
    fill(text(key as MessageKey, l), values)
  const u = (scaled: number) => units(scaled, f.unitDecimals, l)
  const name = holderName(f.holder, l)
  const example = text('operations.pdf.example', l)
  const navDay = isoDay(f.centralisation)
  const pairs = (rows: { label: string; value: Run[] }[]): Block => ({
    kind: 'pairs',
    labelWidth: 190,
    // Tighter than a redemption's: the page holds the operation, both tables and the settlement.
    rowGap: 0,
    rows,
  })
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
  const security = tr(f.isin ? 'notice.sous.security.isin' : 'notice.sous.security.value', {
    fund: unbroken(f.fund),
    code: unbroken(f.classCode),
    isin: f.isin ?? '',
  })
  const channel =
    f.channel.kind === 'advised'
      ? f.channel.adviser
        ? tr('notice.sous.channel.advised', {
            firm: unbroken(f.channel.firm),
            adviser: unbroken(f.channel.adviser),
          })
        : tr('notice.sous.channel.advised.firm', { firm: unbroken(f.channel.firm) })
      : tr(`notice.sous.channel.${f.channel.kind}`)
  // « Droit d'entrée, versé à {firm}, votre conseiller » with its rate, or « Sans droit d'entrée ».
  const feeRow =
    f.fee > 0
      ? [
          {
            text:
              f.channel.kind === 'advised'
                ? tr('notice.sous.fee.advised', { firm: unbroken(f.channel.firm) })
                : tr('notice.sous.fee'),
          },
          { text: f.entryFeeBp ? rate(f.entryFeeBp, l) : '' },
          { text: money(f.fee, l) },
        ]
      : [{ text: tr('notice.sous.fee.none') }, { text: '' }, { text: money(0, l) }]
  // The rounding the class's decimals make: « au millième » for three (D1 (suite) v11).
  const rounding = f.unitDecimals === 3 ? '' : f.unitDecimals === 0 ? '.whole' : '.decimals'
  const decimals = { decimals: f.unitDecimals }

  const blocks: Block[] = [
    { kind: 'title', text: tr('notice.sous.title') },
    { kind: 'note', text: tr('notice.sous.subtitle') },
    { kind: 'heading', text: tr('notice.rach.addressee') },
    { kind: 'aside', width: 280, lines: addressee },
    { kind: 'heading', text: tr('notice.rach.operation') },
    pairs([
      { label: tr('notice.rach.reference'), value: [{ text: f.reference }] },
      { label: tr('notice.rach.direction'), value: [{ text: tr('notice.sous.direction.value') }] },
      { label: tr('notice.rach.security'), value: [{ text: security }] },
      ...(f.manager
        ? [{ label: tr('notice.rach.manager'), value: [{ text: unbroken(f.manager) }] }]
        : []),
      { label: tr('notice.rach.holder'), value: [{ text: name }] },
      {
        label: tr('notice.sous.holding'),
        value: [
          {
            text: f.custodian
              ? tr('notice.sous.holding.administered', { custodian: unbroken(f.custodian) })
              : tr('notice.sous.holding.pure'),
          },
        ],
      },
      { label: tr('notice.sous.channel'), value: [{ text: channel }] },
    ]),
    { kind: 'heading', text: tr('notice.rach.dates') },
    pairs([
      ...(f.signedAt
        ? [
            {
              label: tr('notice.sous.signed'),
              value: [
                {
                  text: tr('notice.sous.signed.value', {
                    date: day(f.signedAt, l),
                    time: time(f.signedAt, l),
                  }),
                },
              ],
            },
          ]
        : []),
      ...(f.receivedAt
        ? [{ label: tr('notice.sous.received'), value: [{ text: day(f.receivedAt, l) }] }]
        : []),
      {
        label: tr('notice.rach.centralisation'),
        value: [{ text: tr('notice.sous.centralisation.value', { date: navDay }) }],
      },
      {
        label: tr('notice.rach.value_date'),
        value: [{ text: tr('notice.rach.value_date.value', { date: navDay }) }],
      },
      { label: tr('notice.rach.execution'), value: [{ text: day(f.executedAt, l) }] },
    ]),
    { kind: 'heading', text: tr('notice.rach.detail') },
    {
      kind: 'table',
      columns: [
        { label: tr('notice.sous.col.line'), width: 386 },
        { label: tr('notice.sous.col.rate'), width: 140, align: 'right' },
        { label: tr('notice.sous.col.amount'), width: 140, align: 'right' },
      ],
      rows: [
        [{ text: tr('notice.sous.subscribed') }, { text: '' }, { text: money(f.amount, l) }],
        feeRow,
        [
          { text: tr('notice.sous.invested') },
          { text: '' },
          { text: money(f.amount, l), bold: true },
        ],
      ],
    },
    {
      kind: 'table',
      columns: [
        { label: tr('notice.sous.col.issued'), width: 280 },
        // Room for the value and its « Exemple de démonstration » on one line.
        { label: tr('notice.sous.col.nav'), width: 226, align: 'right' },
        { label: tr('notice.sous.col.units'), width: 70, align: 'right' },
        { label: tr('notice.sous.col.value'), width: 90, align: 'right' },
      ],
      rows: [
        [
          { text: tr(`notice.sous.units${rounding}`, decimals) },
          {
            text: money(amountOf(1, 0, f.nav.value), l),
            ...(f.nav.example ? { tag: example } : {}),
          },
          { text: u(f.unitsScaled), bold: true },
          { text: money(f.amount - f.remainder, l) },
        ],
        // Always shown, even at 0,01 € (D1 (suite) v11).
        [
          { text: tr(`notice.sous.remainder${rounding}`, decimals) },
          { text: '' },
          { text: '' },
          { text: money(f.remainder, l) },
        ],
      ],
    },
    { kind: 'heading', text: tr('notice.rach.settlement') },
    pairs([
      {
        label: tr('notice.sous.amount'),
        value: [
          { text: money(f.received, l), bold: true },
          ...(f.method ? [{ text: tr(`notice.sous.amount.${f.method}`) }] : []),
        ],
      },
      ...(f.iban
        ? [{ label: tr('notice.sous.account'), value: [{ text: maskedIban(f.iban) }] }]
        : []),
      { label: tr('notice.rach.left'), value: [{ text: u(f.leftScaled) }] },
    ]),
    { kind: 'text', runs: [{ text: tr('notice.sous.keep') }] },
  ]

  return {
    title: tr('notice.sous.file', { reference: f.reference }),
    language: l,
    at: f.issuedAt,
    // Administered: her account keeper issues it, on the same layout (D1 (suite) v11).
    issuer: f.custodian
      ? {
          mark: f.custodian.trim().charAt(0).toLocaleUpperCase(),
          name: f.custodian,
          line: tr('notice.sous.custodian.line'),
          color: BANK_COLOR,
          tag: example,
        }
      : {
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
    footer: [
      [
        tr(f.custodian ? 'notice.sous.fictitious.custodian' : 'notice.rach.fictitious'),
        ...(f.nav.example ? [tr('notice.rach.demo', { date: navDay })] : []),
      ].join(' '),
    ],
    pageLabel: (n, total) => tr('notice.rach.page', { n, total }),
    blocks,
  }
}

type Subscription = typeof t.subscription.$inferSelect
type Nav = typeof t.nav.$inferSelect

/** The facts of one order whose units the centralisation has just issued, in its transaction. */
export async function subscriptionNoticeFacts(
  tx: Tx,
  w: Writer,
  sub: Subscription,
  issue: { nav: Nav; cutOffDate: string; unitsScaled: number; remainder: number },
): Promise<SubscriptionNoticeFacts> {
  const holderId = sub.holderId as string
  const shareClassId = sub.shareClassId as string
  const [row] = await tx
    .select({
      fund: t.fund.name,
      classCode: t.shareClass.code,
      isin: t.shareClass.isin,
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
    .innerJoin(t.holder, eq(t.holder.id, holderId))
    .leftJoin(t.person, eq(t.person.id, t.holder.personId))
    .leftJoin(t.organisation, eq(t.organisation.id, t.holder.organisationId))
    .where(eq(t.shareClass.id, shareClassId))
  if (!row) throw new Error(`notice of ${sub.id}: no class`)
  const [manager] = await tx
    .select({ name: t.organisation.legalName })
    .from(t.relationship)
    .innerJoin(t.organisation, eq(t.organisation.id, t.relationship.fromOrganisationId))
    .innerJoin(t.shareClass, eq(t.shareClass.fundId, t.relationship.toFundId))
    .where(and(eq(t.shareClass.id, shareClassId), eq(t.relationship.type, 'manages')))
  const [firm] = sub.adviserFirmId
    ? await tx
        .select({ name: t.organisation.legalName })
        .from(t.organisation)
        .where(eq(t.organisation.id, sub.adviserFirmId))
    : []
  const [adviser] = sub.adviserUserId
    ? await tx
        .select({ name: t.appUser.displayName })
        .from(t.appUser)
        .where(eq(t.appUser.id, sub.adviserUserId))
    : []
  // The money held for good: the payments matched, less what was sent back (`fundsFrom`).
  const payments = await tx
    .select()
    .from(t.payment)
    .where(eq(t.payment.subscriptionId, sub.id))
    .orderBy(t.payment.createdAt, t.payment.reference)
  const matched = payments.filter((p) => p.direction === 'incoming' && p.status === 'matched')
  const refunded = payments
    .filter((p) => p.direction === 'outgoing' && p.status === 'refunded')
    .reduce((s, p) => s + p.expectedAmount, 0)
  const last = matched.at(-1)
  const receivedAt = last
    ? (last.receivedAt ?? (last.clearsOn ? new Date(`${last.clearsOn}T12:00:00Z`) : null))
    : null
  // The account debited: the mandate's for a debit, else the payer's, else her file's.
  const [mandate] =
    last?.method === 'direct_debit'
      ? await tx
          .select({ iban: t.mandate.accountIban })
          .from(t.mandate)
          .where(eq(t.mandate.subscriptionId, sub.id))
          .orderBy(desc(t.mandate.signedAt))
          .limit(1)
      : []
  const [bank] = await tx
    .select({ data: t.fileBlock.data })
    .from(t.fileBlock)
    .innerJoin(t.investorFile, eq(t.investorFile.id, t.fileBlock.investorFileId))
    .where(
      and(
        eq(t.investorFile.holderId, holderId),
        eq(t.investorFile.isCurrent, 'yes'),
        eq(t.fileBlock.kind, 'bank_details'),
        isNull(t.fileBlock.supersededAt),
      ),
    )
    .orderBy(desc(t.fileBlock.version))
    .limit(1)
  const iban =
    mandate?.iban ??
    last?.payerIban ??
    accountIn(bank?.data as Record<string, unknown> | undefined)?.iban ??
    null
  const [position] = await tx
    .select({ units: t.position.unitsScaled })
    .from(t.position)
    .where(and(eq(t.position.holderId, holderId), eq(t.position.shareClassId, shareClassId)))
  const users = await investorUsersOf(tx, [holderId], w.now)
  const [reader] =
    users.length > 0
      ? await tx
          .select({ locale: t.appUser.locale })
          .from(t.appUser)
          .where(eq(t.appUser.id, users[0] as string))
      : []
  const contact = row.company ? null : await declaredBlock(tx, holderId, 'contact')
  const address = row.company
    ? addressOf(row.officeAddress)
    : (addressOf(contact?.address) ?? addressOf(row.personAddress))
  const amount = sub.amount ?? 0
  return {
    locale: (reader?.locale ?? 'fr') as Locale,
    issuedAt: w.now,
    reference: sub.reference,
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
    isin: row.isin,
    unitDecimals: row.unitDecimals,
    custodian: sub.holdingForm === 'administered_registered' ? (sub.custodian?.name ?? null) : null,
    channel:
      sub.channel === 'advised' && firm
        ? { kind: 'advised', firm: firm.name, adviser: adviser?.name ?? null }
        : sub.channel === 'institutional'
          ? { kind: 'institutional' }
          : { kind: 'direct' },
    signedAt: sub.signedAt,
    receivedAt,
    centralisation: issue.cutOffDate,
    nav: {
      value: issue.nav.value,
      example: issue.nav.enteredBy !== null || issue.nav.source === SIMULATED_NAV_SOURCE,
    },
    executedAt: w.now,
    amount,
    entryFeeBp: sub.entryFeeBp,
    fee: askedAmount(sub) - amount,
    unitsScaled: issue.unitsScaled,
    remainder: issue.remainder,
    received: matched.reduce((s, p) => s + (p.receivedAmount ?? 0), 0) - refunded,
    method: last?.method ?? null,
    iban,
    leftScaled: position?.units ?? issue.unitsScaled,
  }
}

/**
 * Renders the notice of an order just issued, stores it and files it in the holder's documents,
 * tied to the order. Called by the centralisation after the position is written, in its
 * transaction. Returns the document's id.
 */
export async function issueSubscriptionNotice(
  tx: Tx,
  w: Writer,
  storage: Storage,
  sub: Subscription,
  issue: { nav: Nav; cutOffDate: string; unitsScaled: number; remainder: number },
): Promise<string> {
  const facts = await subscriptionNoticeFacts(tx, w, sub, issue)
  const { bytes, pages } = await renderPdf(subscriptionNoticeDocument(facts))
  const holderId = sub.holderId as string
  const shareClassId = sub.shareClassId as string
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
    .where(and(eq(t.position.holderId, holderId), eq(t.position.shareClassId, shareClassId)))
  const id = randomUUID()
  const key = `holders/${holderId}/${id}`
  await storage.write(key, Buffer.from(bytes))
  await tx.insert(t.document).values({
    id,
    class: 'personal',
    category: NOTICE_CATEGORY,
    title: subscriptionNoticeTitle(facts.fund, facts.locale),
    fundId: sub.fundId,
    shareClassId,
    holderId,
    subscriptionId: sub.id,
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
    holderId,
    action: 'document.added',
    after: { category: NOTICE_CATEGORY, subscriptionId: sub.id },
  })
  return id
}
