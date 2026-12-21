import { createHash } from 'node:crypto'
import { readFileSync } from 'node:fs'
import path from 'node:path'
import type { InferInsertModel } from 'drizzle-orm'
import type * as t from '../db/schema'
import { renderPdf } from '../documents/pdf'
import { askedAmount } from '../payments/expected'
import { amountOf } from '../redemptions/compute'
import { NOTICE_CATEGORY } from '../redemptions/notice'
import {
  type SubscriptionNoticeFacts,
  subscriptionNoticeDocument,
  subscriptionNoticeTitle,
} from '../subscriptions/notice'
import { addressOf } from '../suitability/statement'
import {
  dataDir,
  fundRows,
  loadFactData,
  loadFundData,
  loadHoldingData,
  managementCompanies,
} from './funds'
import { householdRows } from './households'
import { seedId } from './ids'
import { seedNoticeKey } from './notice-keys'
import { peopleRows } from './people'
import { mailbox } from './personas'
import { retroCaseRows } from './retro-cases'

/**
 * The « avis d'opéré » of the seed's orders that issued units (#919, the owner on 8 December
 * 2026: « les avis d'opéré des souscriptions du jeu de démonstration »): made by the rules the
 * centralisation follows (`subscriptions/notice.ts`), from what the seed holds of each order, and
 * marked « Exemple de démonstration » as every notice is. The funds received are the transfer
 * the seed matched for the order (the owner, 8 December 2026: the seed holds those payments). Their bytes
 * are pinned in `data/seed-notices.json` and rendered into the bucket the first time they are
 * read (`withDemoStandIns`), as the seed files' pieces are (#920).
 */
type Row = Record<string, unknown>
type Order = InferInsertModel<typeof t.subscription>
type Operation = InferInsertModel<typeof t.operation>
type Payment = InferInsertModel<typeof t.payment>

/** One seeded order's notice: the order, and the facts its page is made of. */
export type SeedNotice = { order: Order; facts: SubscriptionNoticeFacts; hidden: boolean }

/** What the seed rows hold that a notice reads. */
export type SeedNoticeInput = {
  subscriptions: readonly Order[]
  operations: readonly Operation[]
  payments: readonly Payment[]
  holders: readonly Row[]
  persons: readonly Row[]
  organisations: readonly Row[]
  users: readonly Row[]
  grants: readonly Row[]
  investorFiles: readonly Row[]
  fileBlocks: readonly Row[]
  funds: readonly Row[]
  shareClasses: readonly Row[]
  navs: readonly Row[]
  managers: readonly Row[]
}

const UNIT_TYPES = new Set(['subscription', 'transfer', 'redemption'])
const str = (v: unknown) => (typeof v === 'string' ? v : null)

/** The facts of each order the seed issued units for, in the order the seed lists them. */
export function seedNoticeFacts(input: SeedNoticeInput): SeedNotice[] {
  const byId = <R extends Row>(rows: readonly R[]) =>
    new Map(rows.map((r) => [r.id as string, r] as const))
  const holders = byId(input.holders)
  const persons = byId(input.persons)
  const organisations = byId(input.organisations)
  const users = byId(input.users)
  const funds = byId(input.funds)
  const classes = byId(input.shareClasses)
  return input.subscriptions.flatMap((order) => {
    if (order.status !== 'units_issued' || !order.holderId || !order.shareClassId) return []
    const operation = input.operations.find(
      (o) => o.subscriptionId === order.id && o.type === 'subscription',
    )
    if (!operation?.navValue) throw new Error(`seed notice: ${order.id} has no NAV`)
    const holder = holders.get(order.holderId) as Row
    const cls = classes.get(order.shareClassId) as Row
    const fund = funds.get(order.fundId as string) as Row
    const unitDecimals = (cls.unitDecimals as number | undefined) ?? 3
    const nominal = cls.nominal as number | null | undefined
    const person = holder.personId ? persons.get(holder.personId as string) : undefined
    const company = holder.organisationId
      ? organisations.get(holder.organisationId as string)
      : undefined
    // Her address as her current file declares it, else her person's; a company's office.
    const file = input.investorFiles.find(
      (f) => f.holderId === order.holderId && f.isCurrent === 'yes',
    )
    const block = (kind: string) =>
      input.fileBlocks.find((b) => b.investorFileId === file?.id && b.kind === kind)?.data as
        | Row
        | undefined
    const address = company
      ? addressOf(company.address)
      : (addressOf(block('contact')?.address) ?? addressOf(person?.address))
    // In the language of her account, if she has one; else French.
    const reader = input.grants.find(
      (g) =>
        g.holderId === order.holderId ||
        (holder.clientGroupId && g.clientGroupId === holder.clientGroupId),
    )
    const locale = reader ? (str(users.get(reader.userId as string)?.locale) ?? 'fr') : 'fr'
    const manager = input.managers.find((m) => m.type === 'manages' && m.toFundId === fund.id)
    const firm = order.adviserFirmId ? organisations.get(order.adviserFirmId) : undefined
    const adviser = order.adviserUserId ? users.get(order.adviserUserId) : undefined
    // The units after the order: every movement of units of the class up to its own, by day.
    const mine = input.operations.filter(
      (o) =>
        o.holderId === order.holderId &&
        o.shareClassId === order.shareClassId &&
        UNIT_TYPES.has(o.type as string),
    )
    const upTo = mine.indexOf(operation)
    const left = mine
      .filter(
        (o, i) =>
          (o.valueDate as string) < (operation.valueDate as string) ||
          (o.valueDate === operation.valueDate && i <= upTo),
      )
      .reduce((s, o) => s + (o.type === 'redemption' ? -1 : 1) * (o.unitsScaled as number), 0)
    // A NAV the fund published that day, or the nominal it launched at: else an example.
    const published =
      input.navs.some(
        (n) =>
          n.shareClassId === order.shareClassId &&
          n.date === operation.valueDate &&
          n.value === operation.navValue,
      ) ||
      (typeof nominal === 'number' && (nominal / 100).toFixed(6) === operation.navValue)
    const amount = order.amount ?? 0
    const issuedAt =
      (order.statusChangedAt as Date | undefined) ?? new Date(`${operation.valueDate}T12:00:00Z`)
    const bank = block('bank_details')
    // The transfer the seed matched for it: when it came in, how much, from which account.
    const paid = input.payments.find(
      (p) => p.subscriptionId === order.id && p.direction === 'incoming' && p.status === 'matched',
    )
    const facts: SubscriptionNoticeFacts = {
      locale: locale === 'en' ? 'en' : 'fr',
      issuedAt,
      reference: order.reference,
      holder: company
        ? { company: company.legalName as string }
        : {
            civility: str(person?.civility),
            firstNames: str(person?.firstNames) ?? '',
            lastName: str(person?.lastName) ?? '',
          },
      address,
      manager: manager
        ? (str(organisations.get(manager.fromOrganisationId as string)?.legalName) ?? null)
        : null,
      fund: fund.name as string,
      classCode: cls.code as string,
      isin: str(cls.isin),
      unitDecimals,
      custodian:
        order.holdingForm === 'administered_registered' ? (order.custodian?.name ?? null) : null,
      channel:
        order.channel === 'advised' && firm
          ? {
              kind: 'advised',
              firm: firm.legalName as string,
              adviser: str(adviser?.displayName),
            }
          : order.channel === 'institutional'
            ? { kind: 'institutional' }
            : { kind: 'direct' },
      signedAt: (order.signedAt as Date | null | undefined) ?? null,
      receivedAt: (paid?.receivedAt as Date | undefined) ?? null,
      centralisation: operation.valueDate as string,
      nav: { value: operation.navValue, example: !published },
      executedAt: issuedAt,
      amount,
      entryFeeBp: order.entryFeeBp ?? null,
      fee: askedAmount(order as never) - amount,
      unitsScaled: operation.unitsScaled as number,
      remainder:
        amount - amountOf(operation.unitsScaled as number, unitDecimals, operation.navValue),
      received: paid?.receivedAmount ?? 0,
      method: paid ? (paid.method as 'transfer' | 'direct_debit') : null,
      iban: str(paid?.payerIban) ?? str(bank?.iban),
      leftScaled: left,
    }
    // Its balance counts units her direct orders bought: her firm reads it only while she
    // shows them (`authorize`), whatever she shows today.
    const hidden = input.subscriptions.some(
      (s) =>
        s.holderId === order.holderId &&
        s.shareClassId === order.shareClassId &&
        s.channel === 'direct' &&
        s.status === 'units_issued',
    )
    return [{ order, facts, hidden }]
  })
}

/** What the seed holds for its notices, built as `seedRows` builds it (no day-dependent rows). */
function seedInput(): SeedNoticeInput {
  const data = loadFundData()
  const fundData = fundRows(data, loadFactData(), loadHoldingData())
  const nominals = new Map(
    fundData.shareClasses.map((s) => [
      s.id as string,
      { nominal: s.nominal ?? null, unitDecimals: s.unitDecimals ?? 3 },
    ]),
  )
  const box = mailbox({})
  const people = peopleRows(nominals, box)
  // As `seedRows` does: the households name their holders before the former firms read them.
  householdRows({ holders: people.holders, box })
  const retro = retroCaseRows(box, nominals, {
    operations: people.operations,
    holders: people.holders,
    persons: people.persons,
  })
  return {
    subscriptions: people.subscriptions,
    operations: [...people.operations, ...retro.operations],
    payments: people.payments,
    holders: [...people.holders, ...retro.holders],
    persons: [...people.persons, ...retro.persons],
    organisations: [...managementCompanies(data), ...people.organisations, ...retro.organisations],
    users: [...people.users, ...retro.users],
    grants: people.grants,
    investorFiles: people.investorFiles,
    fileBlocks: people.fileBlocks,
    funds: fundData.funds,
    shareClasses: fundData.shareClasses,
    navs: fundData.navs,
    managers: fundData.managers,
  }
}

let notices: SeedNotice[] | undefined
/** The seed's notices, built once. */
export const seedNotices = (): SeedNotice[] => {
  notices ??= seedNoticeFacts(seedInput())
  return notices
}

/** The bytes of a seeded order's notice, as the stand-in and the pin render them. */
export async function seedNoticePdf(facts: SubscriptionNoticeFacts) {
  const r = await renderPdf(subscriptionNoticeDocument(facts), { objectStreams: false })
  const bytes = Buffer.from(r.bytes)
  return {
    bytes,
    sizeBytes: bytes.length,
    sha256: createHash('sha256').update(bytes).digest('hex'),
    pageCount: r.pages,
  }
}

/** What `data/seed-notices.json` pins of a notice, by its order's id. */
export type PinnedNotice = { sha256: string; sizeBytes: number; pageCount: number }
export type SeedNoticeFiles = { notices: Record<string, PinnedNotice> }

export const SEED_NOTICES_FILE = path.join(dataDir, 'seed-notices.json')
export const loadSeedNotices = (): SeedNoticeFiles =>
  JSON.parse(readFileSync(SEED_NOTICES_FILE, 'utf8')) as SeedNoticeFiles

export const seedNoticeId = (orderId: string) => seedId('document', `notice:${orderId}`)

/** The document rows of the seed's notices, filed in each holder's documents, tied to the order. */
export function seedNoticeRows(
  list: readonly SeedNotice[] = seedNotices(),
  pinned: SeedNoticeFiles = loadSeedNotices(),
): InferInsertModel<typeof t.document>[] {
  return list.map(({ order, facts, hidden }) => {
    const pin = pinned.notices[order.id as string]
    if (!pin) throw new Error(`seed: no pinned notice for ${order.reference}`)
    return {
      id: seedNoticeId(order.id as string),
      class: 'personal',
      category: NOTICE_CATEGORY,
      title: subscriptionNoticeTitle(facts.fund, facts.locale),
      fundId: order.fundId as string,
      shareClassId: order.shareClassId as string,
      holderId: order.holderId as string,
      subscriptionId: order.id as string,
      holdsHiddenUnits: hidden,
      language: facts.locale,
      visibility: 'holder',
      storageKey: seedNoticeKey(order.id as string, pin.sha256),
      mimeType: 'application/pdf',
      sizeBytes: pin.sizeBytes,
      sha256: pin.sha256,
      pageCount: pin.pageCount,
      source: 'generated',
      publishedAt: facts.issuedAt,
      createdAt: facts.issuedAt,
    }
  })
}
