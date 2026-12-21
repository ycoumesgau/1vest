import { and, asc, desc, eq, gt, gte, inArray, isNull, type SQL, sql } from 'drizzle-orm'
import { authorize, holderScope, type Rights } from '../access/authorize'
import { firmOpenClasses } from '../access/firm-classes'
import { firmUnits } from '../access/firm-units'
import type { Executor } from '../auth/signIn'
import * as t from '../db/schema'
import { anEntityTakes, type Entity, forRetailJourneys } from '../funds/eligibility'
import { entitiesOf } from '../funds/entities'
import { publishGate } from '../funds/publish-gate'
import { notFound, ok } from '../outcome'
import { parisDay } from '../payments/calendar'
import { fundDealing, fundOpen } from '../subscriptions/dealing'
import { decode, encode, limitOf, openedAtOf, type PageInput, shownDocument } from '.'

/**
 * The fund catalogue and one fund (PAR-31, INV-30, INV-31, INV-51; lot 1, #139): published data,
 * read by every session but a staff member with no role in force (a catalogue document is open to
 * any session, foundations 10), each fund with the share classes its audience may
 * subscribe or hold, and the count of the others (« réservée à un autre type d'investisseur »,
 * INV-31): a fund with none for the session is still shown, as documentation (INV-30).
 */

/** The journeys a session subscribes through: an adviser's or a direct order, an LP team's. */
type Journey = 'retail' | 'lp'

/** What a session sees of the classes: those it may subscribe, and those its holders hold. */
export type Sees = {
  /** `all`: the back office, every class. */
  journeys: readonly Journey[] | 'all'
  held: ReadonlySet<string>
  /** An LP team's entities: its offer is the classes one of them may take (#615). */
  entities?: readonly Entity[]
  /** The back office sees the draft classes of BO-61; no portal does. */
  drafts?: boolean
}

type Subscribers = {
  id: string
  subscriberKinds: readonly string[]
  professionalOnly: boolean
  holdingRoutes: readonly string[]
  inKindOnly: boolean
}

/**
 * Whether a session sees a class: one it holds, or one its journeys may take (#615): the retail
 * portals' offer, or a class one of the LP team's entities may take.
 */
export const seesClass = (sees: Sees, c: Subscribers) =>
  sees.journeys === 'all' ||
  sees.held.has(c.id) ||
  (sees.journeys.includes('retail') && forRetailJourneys(c)) ||
  (sees.journeys.includes('lp') && anEntityTakes(c, sees.entities ?? []))

/**
 * The classes a session sees: those it may subscribe, as the write path takes them, and those a
 * holder it reads holds. The back office sees every class, to a staff member with a role in
 * force; a staff member with none reads nothing (auth ADR). An adviser's order and a direct one
 * take a retail class (`createDraft`); an LP team's order, an institutional class
 * (`selectVehicle`). So the partner portal sees the retail classes; the investor portal, for a
 * session that acts for a client group, the classes one of its entities may take, and the retail
 * ones for any other session.
 */
export async function eligibleFor(db: Executor, rights: Rights): Promise<Sees | null> {
  if (rights.audience === 'backoffice') {
    return rights.staffRoles.length > 0 ? { journeys: 'all', held: new Set(), drafts: true } : null
  }
  const journeys: Journey[] = []
  if (rights.audience === 'partner') journeys.push('retail')
  else {
    if (rights.grants.some((g) => g.scope === 'client_group')) journeys.push('lp')
    if (rights.grants.length === 0 || rights.grants.some((g) => g.scope !== 'client_group')) {
      journeys.push('retail')
    }
  }
  const rows = await db
    .selectDistinct({ id: t.position.shareClassId })
    .from(t.position)
    .innerJoin(t.holder, eq(t.holder.id, t.position.holderId))
    // A class a firm's client holds through direct orders she does not show is not the firm's to
    // see as held (#253).
    .where(
      and(
        holderScope(rights, 'holder.read'),
        rights.audience === 'partner' ? gt(firmUnits, 0) : gt(t.position.unitsScaled, 0),
      ),
    )
  const groups = rights.grants.filter((g) => g.scope === 'client_group').map((g) => g.targetId)
  return {
    journeys,
    held: new Set(rows.map((r) => r.id)),
    entities: await entitiesOf(db, groups),
  }
}

const shownFund = (f: typeof t.fund.$inferSelect) => ({
  id: f.id,
  code: f.code,
  name: f.name,
  shortName: f.shortName,
  legalForm: f.legalForm,
  status: f.status,
  fundType: f.fundType,
  strategy: f.strategy,
  isEltif: f.isEltif,
  /** The day it was approved as an ELTIF, as its rules print it; null for a fund no longer one. */
  eltifSince: f.isEltif ? f.eltifSince : null,
  sfdrArticle: f.sfdrArticle,
  riskIndicator: f.riskIndicator,
  lockUp: f.lockUp,
  horizonYears: f.horizonYears,
  depositary: f.depositary,
  domicile: f.domicile,
  withdrawalPeriodDays: f.withdrawalPeriodDays,
  dealingCalendar: f.dealingCalendar,
  declarations: f.declarations,
  openForSubscription: f.openForSubscription,
  /** Who may subscribe the fund at all, from its legal form (#615); null where unread. */
  investorAccess: f.investorAccess,
  /** Simulated or partly simulated data, flagged in the interface (foundations 14). */
  simulated: f.simulated,
  // Issue 238: what INV-30 and INV-31 draw, as the fund's documents publish it.
  assetClass: f.assetClass,
  texts: {
    card: f.texts?.card ?? null,
    lead: f.texts?.lead ?? null,
    strategy: f.texts?.strategy ?? null,
  },
  lockUpYears: f.lockUpYears,
  liquidity: {
    redemption: f.redemptionFrequency,
    capBp: f.redemptionCapBp,
    from: f.redemptionsFrom,
    // BO-61's other terms (#585), each null when the rules publish none.
    cutOff: f.redemptionCutOff,
    notice: f.redemptionNotice,
    execution: f.redemptionExecution,
    paymentMonths: f.redemptionPaymentMonths,
  },
  valuationFrequency: f.valuationFrequency,
  adviserOnly: f.adviserOnly,
  catalogueRank: f.catalogueRank,
  /** Where a fund in liquidation stands, as its latest half-year report prints it (PAR-41). */
  liquidation: shownLiquidation(f.liquidation),
  /** The fund's published video on Vimeo; the player's address asks it not to track. */
  video: shownVideo(f.videoUrl, f.videoTitle, f.videoPosterDocumentId),
  /** The fields above whose value is a demonstration example, on a simulated fund only. */
  examples: f.exampleFields,
  /** The next date the fund takes orders into account, where its documents set a rule. */
  dealing: fundDealing(f, new Date()),
})

const shownLiquidation = (l: t.FundLiquidation | null) => {
  if (!l) return null
  const { source: _source, ...values } = l
  return values
}

const shownVideo = (url: string | null, title: string | null, poster: string | null) => {
  const id = url?.match(/^https:\/\/vimeo\.com\/([0-9]+)$/)?.[1]
  return url && id
    ? {
        provider: 'vimeo' as const,
        id,
        url,
        /** « Titre » of BO-61, laid over the poster; null: the portal's default line. */
        title,
        embedUrl: `https://player.vimeo.com/video/${id}?dnt=1`,
        /** « Image d'affiche » (BO-61, #585): the fund's document; null, the player's own. */
        posterDocumentId: poster,
      }
    : null
}

export const shownClass = (c: typeof t.shareClass.$inferSelect) => ({
  id: c.id,
  code: c.code,
  isin: c.isin,
  currency: c.currency,
  minimumAmount: c.minimumAmount,
  /** What the minimum applies to (#616): `initial`, `cumulated`, or null for each order. */
  minimumBasis: c.minimumBasis,
  minimumUnits: c.minimumUnits,
  /** The most a holder subscribes, on the minimum's basis (#654); null, none. */
  maximumAmount: c.maximumAmount,
  /** Holder kinds held to neither the minimum nor the distribution condition (`aif`, #654). */
  conditionsWaivedFor: c.conditionsWaivedFor,
  /** No entry fee for a distributor on an advised order (#654). */
  noDistributionFee: c.noDistributionFee,
  entryFeeCapBp: c.entryFeeCapBp,
  entryFeeDirectBp: c.entryFeeDirectBp,
  ongoingCostsBp: c.ongoingCostsBp,
  // « Souscripteurs » and the rest of the class's eligibility, as its rules set it (#615).
  subscriberKinds: c.subscriberKinds,
  professionalOnly: c.professionalOnly,
  holdingRoutes: c.holdingRoutes,
  retrocessionKind: c.retrocessionKind,
  eligibilitySource: c.eligibilitySource,
  /** « Source : document » (D3 v163), one of the fund's documents; null when not one of them. */
  eligibilityDocumentId: c.eligibilityDocumentId,
  /** The document's words under each field of « Qui peut souscrire »; null, none read. */
  eligibilityNotes: c.eligibilityNotes,
  /** An adviser's or a direct order may take it (a class open to natural persons, #615). */
  retailJourneys: forRetailJourneys(c),
  nominal: c.nominal,
  unitDecimals: c.unitDecimals,
  redemptionRounding: c.redemptionRounding,
  channels: c.channels,
  paymentMethods: c.paymentMethods,
  deliveryDays: c.deliveryDays,
  status: c.status,
})

type Fee = Pick<
  typeof t.shareClassFee.$inferSelect,
  'kind' | 'rateBp' | 'basis' | 'hurdleBp' | 'perYear' | 'example'
> & { documentId: string | null }

/** The published fees of each of these classes, in the order of INV-31's table. */
async function classFees(db: Executor, classIds: string[]) {
  const byClass = new Map<string, Fee[]>()
  if (classIds.length === 0) return byClass
  const rows = await db
    .select()
    .from(t.shareClassFee)
    .where(inArray(t.shareClassFee.shareClassId, classIds))
  const order = t.feeKind.enumValues
  rows.sort((a, b) => order.indexOf(a.kind) - order.indexOf(b.kind))
  for (const r of rows) {
    const list = byClass.get(r.shareClassId) ?? []
    list.push({
      kind: r.kind,
      rateBp: r.rateBp,
      basis: r.basis,
      hurdleBp: r.hurdleBp,
      perYear: r.perYear,
      example: r.example,
      documentId: r.sourceDocumentId,
    })
    byClass.set(r.shareClassId, list)
  }
  return byClass
}

/** The latest published NAV of each class: its value (exact decimal) and its date. */
async function latestNavs(db: Executor, classIds: string[]) {
  const latest = new Map<string, { value: string; date: string }>()
  if (classIds.length === 0) return latest
  const rows = await db
    .select({ shareClassId: t.nav.shareClassId, value: t.nav.value, date: t.nav.date })
    .from(t.nav)
    .where(inArray(t.nav.shareClassId, classIds))
    .orderBy(asc(t.nav.date))
  for (const r of rows) latest.set(r.shareClassId, { value: r.value, date: r.date })
  return latest
}

/**
 * A class's retrocession rule as its fund rules set it: the yearly management fee it is a share
 * of, whether the rate is of that fee or of the value, and the most the rules allow.
 */
type RetroRule = {
  feeBp: number
  unit: 'pct_of_fee' | 'pct_of_nav'
  maxBp: number
  isMaximum: boolean
  base: (typeof t.retroBase.enumValues)[number]
  pureRegisteredBp: number | null
  validUntil: string | null
}

/** The classes of these funds the session sees, by fund, in the order of their codes. */
async function visibleClasses(
  db: Executor,
  sees: Sees,
  fundIds: string[],
  firmOpen: ReadonlyMap<string, number | null> | null = null,
) {
  const rows =
    fundIds.length === 0
      ? []
      : await db
          .select()
          .from(t.shareClass)
          .where(inArray(t.shareClass.fundId, fundIds))
          .orderBy(asc(t.shareClass.code))
  const navs = await latestNavs(
    db,
    rows.map((c) => c.id),
  )
  const fees = await classFees(
    db,
    rows.filter((c) => seesClass(sees, c)).map((c) => c.id),
  )
  // An adviser's session: each class's retrocession rule, as its fund rules publish it (D2 PAR-31,
  // « 45 % des frais de gestion de la part A (1,80 % par an) ; le règlement … en permet 50 % »).
  const rules = new Map<string, RetroRule>()
  if (firmOpen && rows.length > 0) {
    const found = await db
      .select({
        id: t.shareClassRetroRule.shareClassId,
        feeBp: t.shareClassRetroRule.feeBp,
        unit: t.shareClassRetroRule.unit,
        maxBp: t.shareClassRetroRule.maxBp,
        isMaximum: t.shareClassRetroRule.isMaximum,
        base: t.shareClassRetroRule.base,
        pureRegisteredBp: t.shareClassRetroRule.pureRegisteredBp,
        validUntil: t.shareClassRetroRule.validUntil,
      })
      .from(t.shareClassRetroRule)
      .where(
        inArray(
          t.shareClassRetroRule.shareClassId,
          rows.map((c) => c.id),
        ),
      )
    // A clause past its last day pays nothing: no rule is said for it.
    const today = parisDay(new Date())
    for (const { id, ...rule } of found) {
      if (!rule.validUntil || rule.validUntil >= today) rules.set(id, rule)
    }
  }
  /** Where a class's conditions are read, and their words: the back office's alone (#616). */
  type BackOfficeOnly = 'eligibilityDocumentId' | 'eligibilityNotes'
  type Shown = Omit<ReturnType<typeof shownClass>, BackOfficeOnly> &
    Partial<Pick<ReturnType<typeof shownClass>, BackOfficeOnly>> & {
      nav: { value: string; date: string } | null
      fees: Fee[]
      /** An adviser's session only: the firm's distribution agreement covers the class. */
      openToFirm?: boolean
      /** An adviser's session only: the yearly retrocession that agreement sets, or null. */
      retrocessionBp?: number | null
      /** An adviser's session only: the class's retrocession rule, or null when none is read. */
      retrocessionRule?: RetroRule | null
    }
  const byFund = new Map<string, { shown: Shown[]; reserved: number; reservedCodes: string[] }>()
  for (const c of rows) {
    // A draft class of BO-61 is the back office's alone until published.
    if (c.status !== 'published' && !sees.drafts) continue
    const entry = byFund.get(c.fundId) ?? { shown: [], reserved: 0, reservedCodes: [] }
    if (seesClass(sees, c)) {
      const { eligibilityDocumentId, eligibilityNotes, ...forAll } = shownClass(c)
      entry.shown.push({
        ...(sees.drafts ? { ...forAll, eligibilityDocumentId, eligibilityNotes } : forAll),
        nav: navs.get(c.id) ?? null,
        fees: fees.get(c.id) ?? [],
        ...(firmOpen
          ? {
              openToFirm: firmOpen.has(c.id),
              retrocessionBp: firmOpen.get(c.id) ?? null,
              // The rule only where the firm's agreement covers the class.
              retrocessionRule: firmOpen.has(c.id) ? (rules.get(c.id) ?? null) : null,
            }
          : {}),
      })
    } else {
      entry.reserved += 1
      entry.reservedCodes.push(c.code)
    }
    byFund.set(c.fundId, entry)
  }
  return byFund
}

/**
 * The catalogue: the funds open for subscription (PAR-31, INV-30), or with `open: false` every
 * fund of the wider catalogue, in D1's order then by name, a page at a time (domain API ADR, "Answers"). Each fund
 * has the classes the session sees with their latest NAV, and `reservedClasses`, the count of the
 * others.
 */
export async function listFunds(
  db: Executor,
  rights: Rights,
  input: PageInput & { open?: boolean } = {},
  now = new Date(),
) {
  // A staff member with no role in force reads no fund.
  const sees = await eligibleFor(db, rights)
  const limit = limitOf(input)
  const where: SQL[] = []
  if (input.open !== false) where.push(eq(t.fund.openForSubscription, true))
  const funds = !sees
    ? []
    : await db
        .select()
        .from(t.fund)
        .where(and(...where))
        // D1's order first (INV-30), then by name.
        .orderBy(sql`${t.fund.catalogueRank} ASC NULLS LAST`, asc(t.fund.name), asc(t.fund.id))
  // The cursor is the id of the last fund of the previous page; an unknown one starts over.
  const from = input.cursor ? funds.findIndex((f) => f.id === input.cursor) + 1 : 0
  const page = funds.slice(from, from + limit)
  const firmOpen = rights.audience === 'partner' ? await firmOpenClasses(db, rights) : null
  const classes = sees
    ? await visibleClasses(
        db,
        sees,
        page.map((f) => f.id),
        firmOpen,
      )
    : new Map<string, { shown: never[]; reserved: number; reservedCodes: string[] }>()
  const last = page.at(-1)
  const office = rights.audience === 'backoffice' && sees ? await nextEvents(db, page, now) : null
  return ok({
    items: page.map((f) => ({
      ...shownFund(f),
      // BO-60 « Fonds » (D3 v160): the staff's group and next date (`nextDate`, not the page's
      // cursor `next`).
      ...(office
        ? {
            // A simulated LP fund: none of its classes opens to a person (« Institutionnels »).
            institutional:
              f.simulated &&
              !(classes.get(f.id)?.shown ?? []).some((c) =>
                c.subscriberKinds.includes('natural_person'),
              ),
            // Whether it takes subscriptions now, by the same day as the order's check.
            subscribing: fundOpen(f, now).open,
            nextDate: nextDateOf(f, office.get(f.id) ?? null, now),
          }
        : {}),
      shareClasses: classes.get(f.id)?.shown ?? [],
      reservedClasses: classes.get(f.id)?.reserved ?? 0,
      /** Their codes (« Les parts C, D, E et L sont réservées… », INV-31). */
      reservedClassCodes: classes.get(f.id)?.reservedCodes ?? [],
      // PAR-40 « Tous les fonds »: a fund the firm's clients hold comes first.
      ...(sees && rights.audience === 'partner'
        ? { heldByClients: (classes.get(f.id)?.shown ?? []).some((c) => sees.held.has(c.id)) }
        : {}),
    })),
    next: from + limit < funds.length && last ? last.id : null,
    // BO-60: the pages a row and the head open, each offered to who may open it (#897).
    ...(office
      ? {
          may: {
            fund: (await authorize(db, rights, 'fund.manage', { kind: 'house' })).allowed,
            nav: (await authorize(db, rights, 'nav.manage', { kind: 'house' })).allowed,
            events: (await authorize(db, rights, 'fund_event.manage', { kind: 'house' })).allowed,
          },
        }
      : {}),
  })
}

/** BO-60's « Prochaine date »: the next centralisation, else the next event to come. */
export type NextDate =
  | { kind: 'centralisation'; day: string; time: string }
  | { kind: 'capital_call' | 'distribution' | 'assembly'; day: string; example: boolean }

/** The soonest event to come (announced or confirmed, from today in Paris) of each fund. */
async function nextEvents(db: Executor, funds: { id: string }[], now: Date) {
  const soonest = new Map<string, NextDate>()
  if (funds.length === 0) return soonest
  const rows = await db
    .select({
      fundId: t.fundEvent.fundId,
      kind: t.fundEvent.kind,
      day: t.fundEvent.dueDate,
      example: t.fundEvent.example,
    })
    .from(t.fundEvent)
    .where(
      and(
        inArray(
          t.fundEvent.fundId,
          funds.map((f) => f.id),
        ),
        inArray(t.fundEvent.status, ['announced', 'confirmed']),
        gte(t.fundEvent.dueDate, parisDay(now)),
      ),
    )
    .orderBy(asc(t.fundEvent.dueDate), asc(t.fundEvent.id))
  for (const r of rows) {
    if (!soonest.has(r.fundId)) {
      soonest.set(r.fundId, { kind: r.kind, day: r.day, example: r.example })
    }
  }
  return soonest
}

/** A fund taking subscriptions centralises next; any other, its next event, or none. */
function nextDateOf(
  f: typeof t.fund.$inferSelect,
  event: NextDate | null,
  now: Date,
): NextDate | null {
  const dealing = fundDealing(f, now)
  if (dealing) {
    return { kind: 'centralisation', day: dealing.dealingDate, time: dealing.rule.time }
  }
  return event
}

/**
 * One fund (INV-51, PAR-31, PAR-41): its facts, its management company, the classes the session
 * sees with their NAV history, and the documents of the fund the session may read, each checked
 * by `authorize` (foundations 10: catalogue documents for all, reports for the fund's holders and
 * their advisers). The key information document of a class is a document of category `kid`.
 */
export async function getFund(db: Executor, rights: Rights, id: string) {
  const eligible = await eligibleFor(db, rights)
  if (!eligible) return notFound()
  const [fund] = await db.select().from(t.fund).where(eq(t.fund.id, id))
  if (!fund) return notFound()
  const firmOpen = rights.audience === 'partner' ? await firmOpenClasses(db, rights) : null
  const visible = (await visibleClasses(db, eligible, [fund.id], firmOpen)).get(fund.id)
  const shareClasses = visible?.shown ?? []
  const history = await db
    .select({ shareClassId: t.nav.shareClassId, value: t.nav.value, date: t.nav.date })
    .from(t.nav)
    .where(
      shareClasses.length === 0
        ? sql`false`
        : inArray(
            t.nav.shareClassId,
            shareClasses.map((c) => c.id),
          ),
    )
    .orderBy(asc(t.nav.date))
  const [manager] = await db
    .select({ id: t.organisation.id, legalName: t.organisation.legalName })
    .from(t.relationship)
    .innerJoin(t.organisation, eq(t.organisation.id, t.relationship.fromOrganisationId))
    .where(and(eq(t.relationship.toFundId, fund.id), eq(t.relationship.type, 'manages')))
  const docs = await db
    .select()
    .from(t.document)
    .where(
      and(
        eq(t.document.fundId, fund.id),
        eq(t.document.class, 'generic'),
        isNull(t.document.deletedAt),
      ),
    )
    .orderBy(asc(t.document.category), asc(t.document.title))
  const opened = await openedAtOf(
    db,
    rights,
    docs.map((d) => d.id),
  )
  const documents = []
  for (const d of docs) {
    // A class's own document goes with its class: one the session does not see is not shown.
    // A report on a class is the holders' of that class, whom `authorize` names (#868): a
    // commitment on the class reads it, though the class may not be among those shown.
    if (
      d.shareClassId &&
      d.visibility !== 'fund_holders' &&
      !shareClasses.some((c) => c.id === d.shareClassId)
    )
      continue
    if ((await authorize(db, rights, 'document.read', { kind: 'document', id: d.id })).allowed) {
      documents.push({
        ...shownDocument(d, null, undefined, opened.get(d.id) ?? null),
        shareClassId: d.shareClassId,
      })
    }
  }
  return ok({
    ...shownFund(fund),
    managementCompany: manager ?? null,
    holdings: readable(await latestHoldings(db, fund.id), documents),
    sectors: readable(await latestSectors(db, fund.id), documents),
    reservedClasses: visible?.reserved ?? 0,
    reservedClassCodes: visible?.reservedCodes ?? [],
    shareClasses: await Promise.all(
      shareClasses.map(async (c) => ({
        ...c,
        // A draft's « Publier la part », off with why before the click (#897): the staff's.
        ...(rights.audience === 'backoffice' && c.status === 'draft'
          ? { publishGate: await publishGate(db, c, rights.userId) }
          : {}),
        navHistory: history
          .filter((n) => n.shareClassId === c.id)
          .map((n) => ({ date: n.date, value: n.value })),
      })),
    ),
    documents,
  })
}

/**
 * The companies of the fund's latest report (INV-31, « Exemples de sociétés en portefeuille »),
 * in the order of its table, with the report that prints them: published data, read like the fund (issue
 * 238). Null when no report of the seed names its companies.
 */
async function latestHoldings(db: Executor, fundId: string) {
  const [last] = await db
    .select({ asOf: t.fundHolding.asOf })
    .from(t.fundHolding)
    .where(eq(t.fundHolding.fundId, fundId))
    .orderBy(desc(t.fundHolding.asOf))
    .limit(1)
  if (!last) return null
  const rows = await db
    .select()
    .from(t.fundHolding)
    .where(and(eq(t.fundHolding.fundId, fundId), eq(t.fundHolding.asOf, last.asOf)))
    .orderBy(sql`${t.fundHolding.position} ASC NULLS LAST`, asc(t.fundHolding.name))
  return {
    asOf: last.asOf,
    documentId: rows[0]?.sourceDocumentId ?? null,
    items: rows.map((h) => ({
      name: h.name,
      sector: h.sector,
      country: h.country,
      // The English while the machine translates it is the French (D3 v151, 5; #533).
      activity: h.activity ? { fr: h.activity.fr, en: h.activity.en ?? h.activity.fr } : null,
      weightBp: h.weightBp,
      weightBasis: h.weightBasis,
      amount: h.amount,
      isCodeName: h.isCodeName,
      page: h.sourcePage,
    })),
  }
}

/** The fund's breakdown by sector, as its latest report prints it (INV-31; issue 238). */
async function latestSectors(db: Executor, fundId: string) {
  const [last] = await db
    .select({ asOf: t.fundSector.asOf })
    .from(t.fundSector)
    .where(eq(t.fundSector.fundId, fundId))
    .orderBy(desc(t.fundSector.asOf))
    .limit(1)
  if (!last) return null
  const rows = await db
    .select()
    .from(t.fundSector)
    .where(and(eq(t.fundSector.fundId, fundId), eq(t.fundSector.asOf, last.asOf)))
    .orderBy(asc(t.fundSector.position))
  const first = rows[0]
  if (!first) return null
  return {
    asOf: last.asOf,
    documentId: first.sourceDocumentId,
    page: first.sourcePage,
    basis: first.weightBasis,
    items: rows.map((r) => ({ label: r.label, weightBp: r.weightBp })),
  }
}

/** The report's id goes with its figures only when the session may open the report. */
function readable<T extends { documentId: string | null }>(
  figures: T | null,
  documents: { id: string }[],
): T | null {
  if (!figures) return null
  const shown = documents.some((d) => d.id === figures.documentId)
  return { ...figures, documentId: shown ? figures.documentId : null }
}

/**
 * BO-62 « Historique »: the NAVs of a class, newest first, a page at a time (domain API ADR,
 * "Answers"), each with its source, who entered it and when, and the centralisation that used it,
 * which makes it « Non modifiable ». Staff only. `navId` reads one, as a write answers it.
 */
export async function listNavs(
  db: Executor,
  rights: Rights,
  shareClassId: string,
  input: PageInput & { navId?: string } = {},
) {
  if (rights.audience !== 'backoffice' || !(await eligibleFor(db, rights))) return notFound()
  const [cls] = await db
    .select({ id: t.shareClass.id })
    .from(t.shareClass)
    .where(eq(t.shareClass.id, shareClassId))
  if (!cls) return notFound()
  const after = decode(input.cursor)
  const limit = limitOf(input)
  const rows = await db
    .select({
      id: t.nav.id,
      date: t.nav.date,
      value: t.nav.value,
      source: t.nav.source,
      sourceDocumentId: t.nav.sourceDocumentId,
      enteredBy: t.nav.enteredBy,
      enteredByName: t.appUser.displayName,
      enteredAt: t.nav.createdAt,
    })
    .from(t.nav)
    .leftJoin(t.appUser, eq(t.appUser.id, t.nav.enteredBy))
    .where(
      and(
        eq(t.nav.shareClassId, shareClassId),
        input.navId ? eq(t.nav.id, input.navId) : undefined,
        // The cursor is the day of the last value given, at midnight UTC, and its id.
        after
          ? sql`(${t.nav.date}, ${t.nav.id}) < (${after.at.toISOString().slice(0, 10)}::date, ${after.id}::uuid)`
          : undefined,
      ),
    )
    .orderBy(desc(t.nav.date), desc(t.nav.id))
    .limit(limit + 1)
  const page = rows.slice(0, limit)
  const runs = await db
    .select({
      id: t.centralisation.id,
      navId: t.centralisation.navId,
      cutOffDate: t.centralisation.cutOffDate,
    })
    .from(t.centralisation)
    .where(eq(t.centralisation.shareClassId, shareClassId))
    .orderBy(asc(t.centralisation.cutOffDate))
  const last = page.at(-1)
  return ok({
    items: page.map(({ enteredBy, enteredByName, ...n }) => {
      const run = runs.find((r) => r.navId === n.id)
      return {
        ...n,
        enteredBy: enteredBy ? { userId: enteredBy, name: enteredByName } : null,
        usedBy: run ? { centralisationId: run.id, cutOffDate: run.cutOffDate } : null,
      }
    }),
    next:
      last && rows.length > limit ? encode(new Date(`${last.date}T00:00:00.000Z`), last.id) : null,
  })
}
