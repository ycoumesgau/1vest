import { readFileSync } from 'node:fs'
import path from 'node:path'
import { fileURLToPath } from 'node:url'
import {
  fundRows,
  loadFactData,
  loadFundData,
  loadHoldingData,
  loadLiquidationData,
  shareClassId,
} from '../../domain/seed/funds'
import { seedId } from '../../domain/seed/ids'
import { CLIENT_1_HOLDINGS, peopleRows } from '../../domain/seed/people'
import { ADVISER_FIRM, CLIENT_1, FIRM_CLIENTS, STAFF } from '../../domain/seed/personas'
import type { Fixtures } from './types'

/**
 * The bench's data, copied from the seed (issue #373: « fixtures copied from the seed, each
 * fixture naming the seed file it copies »). Nothing here is written by hand but the one state the
 * seed does not hold, S-A's order at BO-94's checkpoint « retail_to_check », copied from the code
 * that builds it (`domain/demo/checkpoints.ts`), whose constants are not exported.
 *
 * `pnpm --filter @1vest/core bench -- --write-fixtures` writes the result to
 * `fixtures/data.json`; the runner refuses to run when the committed file differs from what the
 * seed gives today, so a fixture never drifts from the seed silently.
 */

const SEED = 'apps/core/src/domain/seed'
const seedDir = path.join(path.dirname(fileURLToPath(import.meta.url)), '../../domain/seed')

/** The six funds of client 1, the persona of S-A and S-D (foundations 14). */
const HELD = CLIENT_1_HOLDINGS.map((h) => h.fund)

/** The fund whose half-year report the document question reads (in liquidation, not held). */
const DOCUMENT_FUND = 'qorval-patrimoine-2015'

type Glossary = Fixtures['lexicon']['entries']

/** How a passage writes a figure: as the report would, never in cents or basis points. */
const BASIS = {
  nav: { fr: 'de l’actif net', en: 'of net assets' },
  portfolio_value: { fr: 'de la valeur du portefeuille', en: 'of the portfolio value' },
  portfolio_cost: { fr: 'du prix de revient du portefeuille', en: 'of the portfolio cost' },
} as const
const pct = (bp: number, locale: 'fr' | 'en') =>
  locale === 'fr' ? `${(bp / 100).toFixed(1).replace('.', ',')} %` : `${(bp / 100).toFixed(1)}%`
const eur = (cents: number, locale: 'fr' | 'en') => {
  const n = new Intl.NumberFormat(locale === 'fr' ? 'fr-FR' : 'en-GB', {
    minimumFractionDigits: 2,
    maximumFractionDigits: 2,
  }).format(cents / 100)
  return locale === 'fr' ? `${n} €` : `€${n}`
}
const frDay = (iso: string) => iso.split('-').reverse().join('/')
const enDay = (iso: string) =>
  new Intl.DateTimeFormat('en-GB', {
    day: 'numeric',
    month: 'long',
    year: 'numeric',
    timeZone: 'UTC',
  }).format(new Date(`${iso}T00:00:00Z`))

export function buildFixtures(): Fixtures {
  const funds = loadFundData()
  const facts = loadFactData()
  const holdings = loadHoldingData()
  const liquidation = loadLiquidationData()
  const glossary = JSON.parse(
    readFileSync(path.join(seedDir, 'data/glossary.json'), 'utf8'),
  ) as Glossary

  const byCode = new Map(funds.funds.map((f) => [f.code, f]))
  const fund = (code: string) => {
    const f = byCode.get(code)
    if (!f) throw new Error(`bench fixtures: no fund ${code} in the seed`)
    return f
  }
  const latestNav = (code: string, isin: string | null) => {
    const series = fund(code)
      .navs.filter((n) => n.isin === isin)
      .sort((a, b) => a.date.localeCompare(b.date))
    const last = series.at(-1)
    return last ? { date: last.date, value: last.value, source: last.source } : null
  }

  const catalogue: Fixtures['funds']['items'] = funds.funds.map((f) => {
    const fact = facts.funds[f.code]
    return {
      code: f.code,
      name: fact?.name ?? f.name,
      shortName: f.shortName,
      legalForm: f.legalForm,
      status: f.status,
      fundType: f.fundType,
      openForSubscription: f.openForSubscription,
      simulated: f.simulated,
      isEltif: fact?.isEltif ?? f.isEltif,
      managementCompany: f.managementCompany,
      horizonYears: fact?.horizonYears ?? f.horizonYears,
      riskIndicator: fact?.riskIndicator ?? null,
      card: fact?.texts?.card ?? null,
      shareClasses: f.shareClasses.map((c) => ({
        code: c.code,
        isin: c.isin,
        currency: c.currency,
        minimumAmountCents: c.minimumAmount,
        eligibility: c.eligibility,
        latestNav: latestNav(f.code, c.isin),
        fees: (fact?.fees?.[c.code] ?? []).map((fee) => ({
          kind: fee.kind,
          rateBp: fee.rateBp,
          basis: fee.basis,
          perYear: fee.perYear,
        })),
      })),
      documents: f.documents.map((d) => ({
        file: d.file,
        kind: d.kind,
        title: d.title,
        pageCount: d.pageCount,
        ...(d.shareClass ? { shareClass: d.shareClass } : {}),
      })),
      source: fact ? `${f.source}; ${fact.source}` : f.source,
    }
  })

  const navs: Fixtures['navs']['series'] = HELD.map((code) => {
    const f = fund(code)
    const isin = f.shareClasses.find((c) => c.code === 'A')?.isin ?? null
    return {
      fund: code,
      shareClass: 'A',
      isin,
      points: f.navs
        .filter((n) => n.isin === isin)
        .sort((a, b) => a.date.localeCompare(b.date))
        .map((n) => ({ date: n.date, value: n.value })),
      source: f.navs.find((n) => n.isin === isin)?.source ?? null,
    }
  })

  const lookThrough: Fixtures['lookThrough']['funds'] = HELD.map((code) => {
    const table = holdings.funds.find((h) => h.code === code)
    const sectors = facts.sectors.find((s) => s.code === code)
    return {
      fund: code,
      companies: table
        ? {
            reportFile: table.report,
            asOf: table.asOf,
            items: table.holdings.map((h) => ({
              name: h.name,
              sector: h.sector,
              country: h.country,
              activity: { fr: h.activity, en: h.activityEn },
              weightBp: h.weightBp,
              basis: h.weightBasis,
              page: h.page,
            })),
          }
        : null,
      sectors: sectors
        ? {
            reportFile: fund(code).documents.find((d) => d.file === sectors.report)?.file ?? null,
            asOf: sectors.asOf,
            page: sectors.page,
            basis: sectors.basis,
            items: sectors.items.map((s) => ({ fr: s.fr, en: s.en, weightBp: s.weightBp })),
          }
        : null,
    }
  })

  const passages: Fixtures['passages']['items'] = []
  for (const table of holdings.funds) {
    for (const h of table.holdings) {
      passages.push({
        fund: table.code,
        file: table.report,
        page: h.page,
        date: table.asOf,
        kind: 'holding',
        text: {
          fr: `${h.name} (${h.sector}, ${h.country}) : ${h.activity}. Poids : ${pct(h.weightBp, 'fr')} ${BASIS[h.weightBasis].fr}.`,
          en: `${h.name} (${h.sector}, ${h.country}): ${h.activityEn}. Weight: ${pct(h.weightBp, 'en')} ${BASIS[h.weightBasis].en}.`,
        },
      })
    }
  }
  for (const s of facts.sectors) {
    const file = fund(s.code).documents.find((d) => d.file === s.report)?.file
    if (!file) continue
    passages.push({
      fund: s.code,
      file,
      page: s.page,
      date: s.asOf,
      kind: 'sectors',
      text: {
        fr: `Répartition sectorielle, en part ${BASIS[s.basis].fr} : ${s.items.map((i) => `${i.fr} ${pct(i.weightBp, 'fr')}`).join(' ; ')}.`,
        en: `Sector breakdown, as a share ${BASIS[s.basis].en}: ${s.items.map((i) => `${i.en} ${pct(i.weightBp, 'en')}`).join('; ')}.`,
      },
    })
  }
  // The page is the one the file's source names for every report (« page 1 »).
  const liquidationPage = Number(/\bpage (\d+)\b/.exec(liquidation.source)?.[1])
  if (!Number.isInteger(liquidationPage)) throw new Error('liquidation.json names no page')
  for (const [code, l] of Object.entries(liquidation.funds)) {
    passages.push({
      fund: code,
      file: l.report,
      page: liquidationPage,
      date: l.asOf,
      kind: 'liquidation',
      liquidation: {
        since: l.since,
        companiesLeft: l.companiesLeft,
        paidPerUnitCents: l.paidPerUnit,
        paidGross: l.paidGross,
        payments: l.payments,
        netAssetsCents: l.netAssets,
        estimatedValueCents: l.estimatedValue,
      },
      text: {
        fr: `${l.since ? `Fonds en liquidation depuis le ${frDay(l.since)}.` : 'Fonds en liquidation.'} Au ${frDay(l.asOf)} : ${l.companiesLeft} sociétés restent en portefeuille ; montant distribué par part depuis l’origine : ${eur(l.paidPerUnit, 'fr')}${l.paidGross ? ' brut' : ''}, en ${l.payments} versements ; actif net : ${eur(l.netAssets, 'fr')}.`,
        en: `${l.since ? `Fund in liquidation since ${enDay(l.since)}.` : 'Fund in liquidation.'} At ${enDay(l.asOf)}: ${l.companiesLeft} companies remain in the portfolio; paid back per unit since inception: ${eur(l.paidPerUnit, 'en')}${l.paidGross ? ' gross' : ''}, in ${l.payments} payments; net assets: ${eur(l.netAssets, 'en')}.`,
      },
    })
  }
  if (!passages.some((p) => p.fund === DOCUMENT_FUND && p.kind === 'liquidation'))
    throw new Error(`bench fixtures: ${DOCUMENT_FUND} has no liquidation report in the seed`)

  const adviser = ADVISER_FIRM.adviser
  const admin = ADVISER_FIRM.admin
  const name = (p: { firstNames: string; lastName: string }) => `${p.firstNames} ${p.lastName}`
  const referentName = (r: 'adviser' | 'adviser-admin') => name(r === 'adviser' ? adviser : admin)

  // The seed's own rows, as `seedRows` builds them: the positions, operations and files below are
  // read from them, not restated.
  const rows = fundRows(funds, facts, holdings)
  const classes = new Map(
    rows.shareClasses.map((c) => [
      c.id as string,
      { nominal: c.nominal ?? null, unitDecimals: c.unitDecimals ?? 3 },
    ]),
  )
  const people = peopleRows(classes)
  const classOf = new Map(
    funds.funds.flatMap((f) =>
      f.shareClasses.map((c) => [shareClassId(f.code, c.code), { fund: f.code, code: c.code }]),
    ),
  )
  const units = (classId: string, scaled: number) =>
    scaled / 10 ** (classes.get(classId)?.unitDecimals ?? 3)
  const holderOf = (key: string) => seedId('holder', key)
  const positionsOf = (key: string) =>
    people.positions
      .filter((p) => p.holderId === holderOf(key))
      .map((p) => {
        const c = classOf.get(p.shareClassId as string)
        if (!c) throw new Error(`bench fixtures: unknown share class on ${key}`)
        return {
          fund: c.fund,
          shareClass: c.code,
          units: units(p.shareClassId as string, p.unitsScaled as number),
          costCents: p.cost as number,
        }
      })
  const day = (d: Date | string | null | undefined) =>
    d instanceof Date ? d.toISOString().slice(0, 10) : (d ?? null)

  const c1 = holderOf(CLIENT_1.key)
  const file = people.investorFiles.find((f) => f.holderId === c1)
  if (!file) throw new Error('bench fixtures: client 1 has no investor file in the seed')
  const blocks = Object.fromEntries(
    people.fileBlocks
      .filter((b) => b.investorFileId === file.id)
      .map((b) => [
        b.kind,
        { data: b.data, validUntil: b.validUntil ?? null, source: b.source ?? null },
      ]),
  )
  const identity = blocks.identity?.data as
    | {
        nationalities: string[]
        birthDate: string
        birthPlace: string
        idDocument: Record<string, string>
      }
    | undefined
  const screening = people.screeningRuns.find((r) => r.investorFileId === file.id)
  const suitability = people.suitabilities.find((s) => s.holderId === c1)
  const redemption = people.redemptionRequests.find((r) => r.holderId === c1)
  if (!identity || !screening || !suitability || !redemption)
    throw new Error('bench fixtures: client 1 lacks a block of its file in the seed')

  const client1: Omit<Fixtures['client1'], 'source'> = {
    key: CLIENT_1.key,
    name: name(CLIENT_1),
    civility: CLIENT_1.civility,
    channel: 'advised',
    adviser: name(adviser),
    firm: ADVISER_FIRM.legalName,
    positions: positionsOf(CLIENT_1.key),
    operations: people.operations
      .filter((o) => o.holderId === c1)
      .map((o) => {
        const c = classOf.get(o.shareClassId as string)
        return {
          type: o.type as
            | 'subscription'
            | 'distribution'
            | 'transfer'
            | 'redemption'
            | 'capital_call',
          fund: c?.fund ?? '',
          date: o.valueDate as string,
          units: units(o.shareClassId as string, o.unitsScaled as number),
          amountCents: o.amount as number,
          navValue: (o.navValue as string | null | undefined) ?? null,
        }
      })
      .sort((a, b) => a.date.localeCompare(b.date)),
    redemption: {
      fund: classOf.get(redemption.shareClassId as string)?.fund ?? '',
      shareClass: classOf.get(redemption.shareClassId as string)?.code ?? '',
      units: units(redemption.shareClassId as string, redemption.unitsScaled as number),
      // Received when she confirmed it, as INV-23 dates it (her adviser prepared it the day before).
      requestedOn: day(redemption.confirmedAt ?? redemption.requestedAt) as string,
      status: redemption.status as string,
    },
    file: {
      status: file.status as string,
      vigilance: file.vigilanceLevel as string,
      approvedOn: day(file.approvedAt) as string,
      nextReviewOn: file.nextReviewAt as string,
      identity: {
        document: identity.idDocument.type as string,
        issuingCountry: identity.idDocument.issuingCountry as string,
        expiresOn: identity.idDocument.expiresOn as string,
        nationalities: identity.nationalities,
        birthDate: identity.birthDate,
        birthPlace: identity.birthPlace,
      },
      blocks: Object.keys(blocks).sort(),
      tax: blocks.tax_residence?.data ?? null,
      wealth: blocks.wealth_and_source_of_funds?.data ?? null,
      pep: {
        ...(blocks.pep_status?.data as object),
        declaredBy: blocks.pep_status?.source ?? null,
      },
      beneficialOwners: blocks.beneficial_owners?.data ?? null,
      suitability: {
        type: suitability.type as string,
        doneOn: day(suitability.doneAt) as string,
        validUntil: suitability.validUntil as string,
      },
      screeningAtApproval: {
        provider: screening.provider as string,
        ranOn: day(screening.ranAt) as string,
        hits: screening.hitCount as number,
      },
    },
  }

  const firm: Omit<Fixtures['firm'], 'source'> = {
    name: ADVISER_FIRM.legalName,
    advisers: [
      { key: adviser.key, name: name(adviser), role: 'adviser' },
      { key: admin.key, name: name(admin), role: 'firm_admin' },
    ],
    clients: [
      {
        key: CLIENT_1.key,
        kind: 'person' as const,
        name: name(CLIENT_1),
        referent: name(adviser),
        lostReferentOn: null,
        holdings: positionsOf(CLIENT_1.key),
      },
      ...FIRM_CLIENTS.map((c) => ({
        key: c.key,
        kind: c.kind,
        name: c.kind === 'person' ? name(c) : `${c.legalName} (${c.legalForm})`,
        referent: c.lostReferentOn ? null : referentName(c.referent),
        lostReferentOn: c.lostReferentOn ?? null,
        holdings: positionsOf(c.key),
      })),
    ],
  }

  const middleOffice = STAFF.find((s) => s.role === 'middle_office')
  const compliance = STAFF.find((s) => s.key === 'staff-compliance')
  if (!middleOffice || !compliance) throw new Error('bench fixtures: staff missing in the seed')

  return {
    funds: {
      source: [`${SEED}/data/funds.json`, `${SEED}/data/fund-facts.json`],
      observedOn: funds.observedOn,
      items: catalogue,
    },
    navs: { source: [`${SEED}/data/funds.json`], series: navs },
    lookThrough: {
      source: [`${SEED}/data/holdings.json`, `${SEED}/data/fund-facts.json`],
      funds: lookThrough,
    },
    passages: {
      source: [
        `${SEED}/data/holdings.json`,
        `${SEED}/data/fund-facts.json`,
        `${SEED}/data/liquidation.json`,
      ],
      note: 'Structured extracts of the seed with the document, page and date the seed names; not the documents verbatim text.',
      items: passages,
    },
    lexicon: { source: [`${SEED}/data/glossary.json`], entries: glossary },
    client1: { ...client1, source: [`${SEED}/people.ts`, `${SEED}/personas.ts`] },
    firm: { ...firm, source: [`${SEED}/people.ts`, `${SEED}/personas.ts`] },
    staff: {
      source: [`${SEED}/personas.ts`],
      middleOffice: name(middleOffice),
      compliance: name(compliance),
    },
    checkpoint: {
      source: ['apps/core/src/domain/demo/checkpoints.ts'],
      note: 'BO-94 checkpoint « retail_to_check »: S-A steps 1 to 4 done, the order waits for the middle office; copied by hand, its constants are not exported.',
      subscription: {
        holder: CLIENT_1.key,
        fund: 'onevest-capital-europe-3',
        shareClass: 'A',
        amountCents: 2_000_000,
        entryFeeBp: 200,
        channel: 'advised',
        paymentMethod: 'transfer',
        status: 'under_review',
        owner: 'middle_office',
        steps: [
          'adviser_created',
          'sent_to_client',
          'client_completed',
          'adviser_attested',
          'kid_read',
          'declarations_accepted',
          'documents_read_and_signed',
        ],
        next: ['middle_office_check', 'compliance_decides_screening_hit', 'payment_received'],
      },
      screeningHit: {
        provider: 'simulated',
        providerEntityId: 'DEMO-NAMESAKE-1',
        name: 'Camille Vasseur',
        scoreBp: 7800,
        topics: ['role.pep'],
        decision: 'pending',
        trigger: 'subscription',
      },
    },
  }
}
