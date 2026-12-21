import { readFileSync } from 'node:fs'
import path from 'node:path'
import { fileURLToPath } from 'node:url'
import type {
  Bilingual,
  document,
  EXAMPLE_FIELDS,
  FundLiquidation,
  FundTexts,
  fund,
  fundHolding,
  fundSector,
  nav,
  organisation,
  RedemptionCutOff,
  relationship,
  shareClass,
  shareClassFee,
} from '../db/schema'
import {
  DEMO_KID_AT,
  DEMO_KID_SOURCE,
  DEMO_KIDS,
  demoKidKey,
  demoKidTitle,
} from '../documents/demo-kid'
import type { DealingRule } from '../subscriptions/dealing'
import { CLASS_RULES, investorAccessOf, kindsOfListing } from './eligibility'
import { seedId } from './ids'

type Insert<T extends { $inferInsert: unknown }> = T['$inferInsert']

/** The shape of `data/funds.json`. */
export type FundData = {
  observedOn: string
  funds: {
    code: string
    name: string
    shortName: string
    legalForm: string
    status: 'open' | 'closed' | 'pre_liquidation' | 'liquidation' | 'liquidated'
    fundType: 'evergreen' | 'closed_ended'
    isEltif: boolean
    domicile: string
    managementCompany: string
    depositary: string | null
    horizonYears: number | null
    subscriptionStart: string | null
    subscriptionEnd: string | null
    valuationFrequency: string | null
    openForSubscription: boolean
    simulated: boolean
    documentLevel: string
    source: string
    shareClasses: {
      code: string
      isin: string | null
      currency: string
      minimumAmount: number | null
      minimumNote: string | null
      eligibility: ('retail' | 'insurers' | 'institutional')[]
      unitDecimals: number
      nominal: number | null
      nominalSource: string | null
    }[]
    navs: { isin: string; date: string; value: number; source: string }[]
    documents: {
      file: string
      kind: string
      title: string
      source: string
      /** The pages its model is laid on (`documents/fund-document.ts`). */
      pageCount: number
      /**
       * The ISIN of the one class the document is for (a class's key information document);
       * absent, it is the fund's.
       */
      shareClass?: string
      /** The language it is written in, when not French (VYC A1's KID is in English). */
      language?: 'fr' | 'en'
    }[]
  }[]
}

/** The shape of `data/holdings.json`, written by `data/extract_holdings.py` from the reports. */
export type HoldingData = {
  source: string
  funds: {
    code: string
    /** The file of the report that prints the table, one of the fund's documents. */
    report: string
    asOf: string
    holdings: {
      name: string
      sector: string
      country: string
      /** As published, in French. */
      activity: string
      /** A translation, kept in `data/holdings-en.json`: the reports publish no English. */
      activityEn: string
      weightBp: number
      /** What the weight is a share of, as the report's column (or, for QFC, its figures) says. */
      weightBasis: 'nav' | 'portfolio_value' | 'portfolio_cost'
      /** The page of the PDF, from 1. */
      page: number
    }[]
  }[]
}

export const dataDir = path.join(path.dirname(fileURLToPath(import.meta.url)), 'data')

export const loadFundData = (): FundData =>
  JSON.parse(readFileSync(path.join(dataDir, 'funds.json'), 'utf8')) as FundData

export const loadHoldingData = (): HoldingData =>
  JSON.parse(readFileSync(path.join(dataDir, 'holdings.json'), 'utf8')) as HoldingData

type Frequency = NonNullable<(typeof fund.$inferInsert)['valuationFrequency']>

/** A fee as `data/fund-facts.json` writes it. */
type FeeData = {
  kind: (typeof shareClassFee.$inferInsert)['kind']
  rateBp: number
  basis: (typeof shareClassFee.$inferInsert)['basis']
  hurdleBp: number | null
  perYear: boolean
  example: boolean
}

/**
 * The shape of `data/fund-facts.json`: what the funds' published documents say beyond the
 * fund list, written with its source. A value no published
 * document gives is absent, never invented (AGENTS.md rule 9).
 */
export type FactData = {
  observedOn: string
  source: string
  funds: Record<
    string,
    {
      assetClass: NonNullable<(typeof fund.$inferInsert)['assetClass']>
      riskIndicator?: number
      valuationFrequency?: Frequency
      horizonYears?: number
      lockUpYears?: number
      liquidity?: {
        redemption: Frequency | null
        capBp: number | null
        from: string | null
        /** BO-61's other redemption terms (#585), where the rules publish them. */
        cutOff?: RedemptionCutOff
        notice?: 'previous_period'
        execution?: 'next_nav'
        paymentMonths?: number
      }
      adviserOnly?: boolean
      /** The fund's place in the catalogue, in D1's order (INV-30). */
      catalogueRank?: number
      /** The fields whose value is a demonstration example (a simulated fund only). */
      examples?: (typeof EXAMPLE_FIELDS)[number][]
      /** The address of a presentation video at its host; none in the seed. */
      video?: string
      /** The fund's name as its public page prints it, where the inventory wrote another. */
      name?: string
      /** The fund's published label says it is an ELTIF (VYC: « Labellisé ELTIF 2.0 »). */
      isEltif?: boolean
      /** The day the regulator approved it as an ELTIF, as its rules print it (`YYYY-MM-DD`). */
      eltifSince?: string
      texts?: FundTexts
      /** The file of the fund document that publishes the fees, one of its documents. */
      feeDocument?: string
      /** By share class code. */
      fees?: Record<string, FeeData[]>
      source: string
    }
  >
  sectors: {
    code: string
    report: string
    asOf: string
    page: number
    basis: 'nav' | 'portfolio_value' | 'portfolio_cost'
    items: (Bilingual & { weightBp: number })[]
  }[]
}

export const loadFactData = (): FactData =>
  JSON.parse(readFileSync(path.join(dataDir, 'fund-facts.json'), 'utf8')) as FactData

/**
 * The shape of `data/liquidation.json`: where each fund in liquidation stands, as page 1 of its
 * half-year report prints it, read by hand. `report` is the report's file among the fund's
 * documents.
 */
export type LiquidationData = {
  source: string
  funds: Record<string, Omit<FundLiquidation, 'source'> & { report: string }>
}

export const loadLiquidationData = (): LiquidationData =>
  JSON.parse(readFileSync(path.join(dataDir, 'liquidation.json'), 'utf8')) as LiquidationData

/** The management companies named by the funds' documents: real, as published. */
export const managementCompanies = (data: FundData): Insert<typeof organisation>[] =>
  [...new Set(data.funds.map((f) => f.managementCompany))].sort().map((legalName) => ({
    id: seedId('organisation', `manager:${legalName}`),
    kind: 'management_company' as const,
    legalName,
  }))

/** Reports go to the fund's holders; the rest is catalogue (foundations, section 10). */
const REPORTS = new Set(['annual_report', 'periodic_report'])

/**
 * Where a fund document's bytes live in the bucket: by its file (`<fund>/<name>.pdf`) and the
 * digest of the model `core` renders for it, so that bytes of another version of the code go
 * under another key (`documents/fund-document.ts`).
 */
export const seedDocumentKey = (file: string, sha256: string) =>
  `generic/${file.replace(/\.pdf$/, '')}-${sha256}.pdf`

/** A fund document's row, by its file. */
export const seedDocumentId = (file: string) => seedId('document', file)

/** The models' files as `core` renders them (`documents/fund-document.ts`; its test checks them). */
export type FundDocumentFiles = {
  documents: Record<string, { sha256: string; sizeBytes: number; pageCount: number }>
}
export const loadFundDocumentFiles = (): FundDocumentFiles =>
  JSON.parse(readFileSync(path.join(dataDir, 'fund-documents.json'), 'utf8')) as FundDocumentFiles

export const shareClassId = (fundCode: string, classCode: string) =>
  seedId('share_class', `${fundCode}:${classCode}`)

/**
 * The edition date a fund document carries, by its file, where the seed holds one:
 * the month BO-21 shows (« Règlement, version de 10/2026 »), kept as the document's publication.
 * VCE 3's regulation, page 51: « Date d'édition du Règlement : 20 octobre 2026 ». The other
 * documents are undated in the seed until their edition is read in them.
 */
const EDITIONS: Record<string, string> = {
  'onevest-capital-europe-3/reglement-du-fonds.pdf': '2026-10-20',
  // The key information documents of VCE 3 A and VFC 3 A, on their first page: « Date de
  // production : 1er février 2026 », « Date de production du DIC 22-05-2025 » (issue #586).
  'onevest-capital-europe-3/document-dinformations-cles-part-a-version-02-2026.pdf': '2026-02-01',
  'onevest-founders-club-3/document-dinformations-cles-part-a-version-05-2025.pdf': '2025-05-22',
  // VYC A1's, « Date of production of the KID 09/16/2025 ».
  'vyc-onevest-yield-credit/document-dinformations-cles-part-a1-version-09-2025-en-anglais.pdf':
    '2025-09-16',
}

/**
 * The dealing rule of a fund, where its regulation sets one (INV-52, `order.cut_off`; BO-21, line
 * 3). VCE 3's regulation of 20 October 2026, article 9.1: subscriptions are centralised weekly,
 * received « au plus tard le dernier jeudi de ladite Semaine à 12h (heure de Paris) ». The other
 * funds open to retail investors have no regulation in the seed: no rule is invented for them.
 */
const DEALING_RULES: Record<string, DealingRule> = {
  'onevest-capital-europe-3': { weekday: 4, time: '12:00', timeZone: 'Europe/Paris' },
}

/** How a redemption by amount is rounded, where the fund's rules say (foundations 6.6). */
const REDEMPTION_ROUNDING: Record<string, 'down' | 'nearest' | 'up'> = {
  'onevest-capital-europe-3': 'down',
}

/** ELTIF Regulation, article 30(7): two weeks after signing to cancel. */
export const ELTIF_WITHDRAWAL_DAYS = 14

/** A fund's liquidation as the column keeps it: the report's values, and where they come from. */
const liquidationOf = (
  { report, ...values }: LiquidationData['funds'][string],
  source: string,
): FundLiquidation => ({ ...values, source: `${report}: ${source}` })

/** The stand-ins' files as `core` renders them (`documents/demo-kid.ts`; its test checks them). */
export type DemoKidFiles = {
  documents: Record<string, { sha256: string; sizeBytes: number; pageCount: number }>
}
export const loadDemoKids = (): DemoKidFiles =>
  JSON.parse(readFileSync(path.join(dataDir, 'demo-kids.json'), 'utf8')) as DemoKidFiles

export function fundRows(
  data: FundData,
  facts: FactData = loadFactData(),
  holdings: HoldingData = loadHoldingData(),
  liquidations: LiquidationData = loadLiquidationData(),
) {
  const periods = new Map(holdings.funds.map((h) => [h.report, h.asOf]))
  const funds: Insert<typeof fund>[] = []
  const shareClasses: Insert<typeof shareClass>[] = []
  const navs: Insert<typeof nav>[] = []
  const documents: Insert<typeof document>[] = []
  const managers: Insert<typeof relationship>[] = []
  const fees: Insert<typeof shareClassFee>[] = []
  const demoKids = loadDemoKids()
  const files = loadFundDocumentFiles()

  for (const f of data.funds) {
    const fundId = seedId('fund', f.code)
    const fact = facts.funds[f.code]
    if (!fact) throw new Error(`seed: ${f.code} has no entry in fund-facts.json`)
    const isEltif = f.isEltif || fact.isEltif === true
    const feeDocument = fact.feeDocument
      ? f.documents.find((d) => d.file === fact.feeDocument)
      : undefined
    const liquidation = liquidations.funds[f.code]
    if (liquidation && !f.documents.some((d) => d.file === liquidation.report)) {
      throw new Error(`seed: the liquidation of ${f.code} cites a report the fund lacks`)
    }
    if (fact.feeDocument && !feeDocument) {
      throw new Error(`seed: the fees of ${f.code} cite a document the fund lacks`)
    }
    for (const classCode of Object.keys(fact.fees ?? {})) {
      if (!f.shareClasses.some((c) => c.code === classCode)) {
        throw new Error(`seed: fees of ${f.code} name unknown class ${classCode}`)
      }
    }
    funds.push({
      id: fundId,
      code: f.code,
      name: fact.name ?? f.name,
      shortName: f.shortName,
      legalForm: f.legalForm,
      status: f.status,
      depositary: f.depositary,
      horizonYears: fact.horizonYears ?? f.horizonYears,
      lockUpYears: fact.lockUpYears ?? null,
      assetClass: fact.assetClass,
      riskIndicator: fact.riskIndicator ?? null,
      texts: fact.texts ?? null,
      valuationFrequency: fact.valuationFrequency ?? null,
      redemptionFrequency: fact.liquidity?.redemption ?? null,
      redemptionCapBp: fact.liquidity?.capBp ?? null,
      redemptionsFrom: fact.liquidity?.from ?? null,
      redemptionCutOff: fact.liquidity?.cutOff ?? null,
      redemptionNotice: fact.liquidity?.notice ?? null,
      redemptionExecution: fact.liquidity?.execution ?? null,
      redemptionPaymentMonths: fact.liquidity?.paymentMonths ?? null,
      adviserOnly: fact.adviserOnly ?? false,
      catalogueRank: fact.catalogueRank ?? null,
      videoUrl: fact.video ?? null,
      liquidation: liquidation ? liquidationOf(liquidation, liquidations.source) : null,
      exampleFields: fact.examples ?? [],
      fundType: f.fundType,
      isEltif,
      eltifSince: isEltif ? (fact.eltifSince ?? null) : null,
      withdrawalPeriodDays: isEltif ? ELTIF_WITHDRAWAL_DAYS : null,
      domicile: f.domicile,
      dealingCalendar: {
        subscriptionStart: f.subscriptionStart,
        subscriptionEnd: f.subscriptionEnd,
        valuationFrequency: f.valuationFrequency,
        ...(DEALING_RULES[f.code] ? { rule: DEALING_RULES[f.code] } : {}),
      },
      openForSubscription: f.openForSubscription,
      simulated: f.simulated,
      investorAccess: investorAccessOf({ legalForm: f.legalForm, isEltif }),
      source: `${f.source} (level ${f.documentLevel}, observed ${data.observedOn}); ${fact.source}`,
    })

    // The management company manages the fund (foundations 4.1, `manages`), as published.
    managers.push({
      id: seedId('relationship', `manages:${f.code}`),
      fromOrganisationId: seedId('organisation', `manager:${f.managementCompany}`),
      toFundId: fundId,
      type: 'manages',
      status: 'validated',
      validatedAt: new Date(`${data.observedOn}T00:00:00Z`),
    })

    const byIsin = new Map<string, string>()
    const rules = CLASS_RULES[f.code]
    for (const s of f.shareClasses) {
      const id = shareClassId(f.code, s.code)
      // The fund's rules, where read, win over the listing (#615).
      const rule = rules?.classes[s.code]
      if (s.isin) byIsin.set(s.isin, id)
      shareClasses.push({
        id,
        fundId,
        code: s.code,
        isin: s.isin,
        currency: s.currency,
        minimumAmount: rule?.minimumAmount ?? s.minimumAmount,
        subscriberKinds: rule?.subscriberKinds ?? kindsOfListing(s.eligibility),
        professionalOnly: rule?.professionalOnly ?? false,
        holdingRoutes: rule?.holdingRoutes ?? [],
        inKindOnly: rule?.inKindOnly ?? false,
        maximumAmount: rule?.maximumAmount ?? null,
        conditionsWaivedFor: rule?.conditionsWaivedFor ?? [],
        noDistributionFee: rule?.noDistributionFee ?? false,
        retrocessionKind: rule?.retrocessionKind ?? null,
        minimumBasis: rule?.minimumBasis ?? null,
        eligibilitySource: rule ? (rule.source ?? rules?.source ?? null) : null,
        eligibilityNotes: rule?.notes ?? null,
        nominal: s.nominal,
        unitDecimals: s.unitDecimals,
        // VCE 3's rules round a redemption by amount down to the lower thousandth of a unit
        // (foundations 6.6, the owner's answer of 28 November 2026); no other fund's documents say.
        redemptionRounding: REDEMPTION_ROUNDING[f.code] ?? null,
        // The published entry fee is a maximum (« 4 % au plus »): the cap the write path checks.
        entryFeeCapBp: fact.fees?.[s.code]?.find((x) => x.kind === 'entry')?.rateBp ?? null,
      })
      for (const x of fact.fees?.[s.code] ?? []) {
        // A published fund carries only what its documents publish (AGENTS.md rule 9).
        if (x.example && !f.simulated)
          throw new Error(`seed: ${f.code} ${s.code} ${x.kind}: an example fee on a published fund`)
        fees.push({
          id: seedId('share_class_fee', `${f.code}:${s.code}:${x.kind}`),
          shareClassId: id,
          kind: x.kind,
          rateBp: x.rateBp,
          basis: x.basis,
          hurdleBp: x.hurdleBp,
          perYear: x.perYear,
          example: x.example,
          sourceDocumentId: feeDocument ? seedDocumentId(feeDocument.file) : null,
          source: fact.source,
        })
      }
    }

    for (const n of f.navs) {
      const shareClassIdOfNav = byIsin.get(n.isin)
      if (!shareClassIdOfNav) throw new Error(`seed: NAV of ${f.code} names unknown ISIN ${n.isin}`)
      navs.push({
        id: seedId('nav', `${n.isin}:${n.date}`),
        shareClassId: shareClassIdOfNav,
        date: n.date,
        value: n.value.toFixed(6),
        source: n.source,
      })
    }

    for (const d of f.documents) {
      const classOfDocument = d.shareClass ? byIsin.get(d.shareClass) : undefined
      if (d.shareClass && !classOfDocument)
        throw new Error(`seed: document of ${f.code} names unknown ISIN ${d.shareClass}`)
      const file = files.documents[d.file]
      if (!file) throw new Error(`seed: document ${d.file} has no rendered file`)
      documents.push({
        id: seedDocumentId(d.file),
        class: 'generic',
        category: d.kind,
        title: d.title,
        fundId,
        ...(classOfDocument ? { shareClassId: classOfDocument } : {}),
        language: d.language ?? 'fr',
        visibility: REPORTS.has(d.kind) ? 'fund_holders' : 'catalogue',
        // Its bytes are rendered into the bucket at its first read (`fundDocumentStandIn`).
        storageKey: seedDocumentKey(d.file, file.sha256),
        mimeType: 'application/pdf',
        sizeBytes: file.sizeBytes,
        sha256: file.sha256,
        pageCount: file.pageCount,
        source: d.source,
        ...(EDITIONS[d.file] ? { publishedAt: new Date(`${EDITIONS[d.file]}T10:00:00.000Z`) } : {}),
        // The date of the report whose tables the seed reads (`holdings.json`, issue 238).
        ...(periods.has(d.file) ? { periodEnd: periods.get(d.file) } : {}),
      })
    }
    // A class whose DIC is not published gets the stand-in (owner, 7 December 2026), marked so.
    for (const k of DEMO_KIDS.filter((kid) => kid.fund === f.code)) {
      const classOfDocument = byIsin.get(k.isin)
      const file = demoKids.documents[k.isin]
      if (!classOfDocument || !file)
        throw new Error(`seed: demo KID of ${k.isin} has no class or file`)
      documents.push({
        id: seedId('document', `${f.code}:demo-kid:${k.isin}`),
        class: 'generic',
        category: 'kid',
        title: demoKidTitle(k.code),
        fundId,
        shareClassId: classOfDocument,
        language: 'fr',
        visibility: 'catalogue',
        // Its bytes are rendered into the bucket at its first read (`withStandIns`).
        storageKey: demoKidKey(f.code, k.isin, file.sha256),
        mimeType: 'application/pdf',
        sizeBytes: file.sizeBytes,
        sha256: file.sha256,
        pageCount: file.pageCount,
        source: DEMO_KID_SOURCE,
        publishedAt: DEMO_KID_AT,
      })
    }
  }
  return { funds, shareClasses, navs, documents, managers, fees }
}

/**
 * The companies each fund's latest report names in its table of companies (or, for QFC, on one
 * sheet per company), with the sector, the
 * country, the activity and the weight it prints, and the document and page that print them
 * (investor PRD INV-31, the owner's answer to issue 67). None is a code name: a code-named line
 * publishes no sector and no activity, and is not in the tables read.
 */
export function holdingRows(funds: FundData, holdings: HoldingData) {
  const rows: Insert<typeof fundHolding>[] = []
  for (const h of holdings.funds) {
    const f = funds.funds.find((candidate) => candidate.code === h.code)
    const report = f?.documents.find((d) => d.file === h.report)
    if (!f || !report) throw new Error(`seed: holdings of ${h.code} cite a report the fund lacks`)
    for (const [index, line] of h.holdings.entries()) {
      if (line.page < 1 || line.page > report.pageCount) {
        throw new Error(`seed: holding ${line.name} of ${h.code} cites page ${line.page}`)
      }
      rows.push({
        id: seedId('fund_holding', `${h.code}:${h.asOf}:${line.name}`),
        fundId: seedId('fund', h.code),
        name: line.name,
        weightBp: line.weightBp,
        weightBasis: line.weightBasis,
        sector: line.sector,
        country: line.country,
        activity: { fr: line.activity, en: line.activityEn },
        asOf: h.asOf,
        sourceDocumentId: seedDocumentId(h.report),
        sourcePage: line.page,
        isCodeName: false,
        position: index + 1,
      })
    }
  }
  return rows
}

/**
 * The breakdown by sector each fund's report prints (INV-31, « Répartition par secteur »), in its
 * order, with the document and page that print it (issue 238).
 */
export function sectorRows(funds: FundData, facts: FactData) {
  const rows: Insert<typeof fundSector>[] = []
  for (const b of facts.sectors) {
    const f = funds.funds.find((candidate) => candidate.code === b.code)
    const report = f?.documents.find((d) => d.file === b.report)
    if (!f || !report) throw new Error(`seed: sectors of ${b.code} cite a report the fund lacks`)
    if (b.page < 1 || b.page > report.pageCount) {
      throw new Error(`seed: sectors of ${b.code} cite page ${b.page}`)
    }
    b.items.forEach((item, i) => {
      rows.push({
        id: seedId('fund_sector', `${b.code}:${b.asOf}:${i + 1}`),
        fundId: seedId('fund', b.code),
        asOf: b.asOf,
        label: { fr: item.fr, en: item.en },
        weightBp: item.weightBp,
        weightBasis: b.basis,
        position: i + 1,
        sourceDocumentId: seedDocumentId(b.report),
        sourcePage: b.page,
      })
    })
  }
  return rows
}
