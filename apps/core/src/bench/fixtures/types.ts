/** The bench's fixtures (`fixtures/data.json`), each part naming the seed files it copies. */

type Bilingual = { fr: string; en: string }
type Sourced = { source: string[] }

export type FeeFixture = { kind: string; rateBp: number; basis: string; perYear: boolean }

export type FundFixture = {
  code: string
  name: string
  shortName: string
  legalForm: string
  status: string
  fundType: 'evergreen' | 'closed_ended'
  openForSubscription: boolean
  simulated: boolean
  isEltif: boolean
  managementCompany: string
  horizonYears: number | null
  riskIndicator: number | null
  card: Bilingual | null
  shareClasses: {
    code: string
    isin: string | null
    currency: string
    minimumAmountCents: number | null
    eligibility: string[]
    latestNav: { date: string; value: number; source: string } | null
    fees: FeeFixture[]
  }[]
  documents: {
    file: string
    kind: string
    title: string
    pageCount: number | null
    /** The ISIN of the one class a document is for (a key information document). */
    shareClass?: string
  }[]
  source: string
}

export type LexiconEntry = {
  slug: string
  terms: Bilingual
  aliases: { fr: string[]; en: string[] }
  short: Bilingual
  long: Bilingual | null
  related: string[]
  audiences: string[]
  source: { title: string; url: string | null; date: string } | null
  compliance: boolean
}

export type Basis = 'nav' | 'portfolio_value' | 'portfolio_cost'

export type LookThroughFixture = {
  fund: string
  companies: {
    reportFile: string
    asOf: string
    items: {
      name: string
      sector: string
      country: string
      activity: Bilingual
      weightBp: number
      basis: Basis
      page: number
    }[]
  } | null
  sectors: {
    reportFile: string | null
    asOf: string
    page: number
    basis: Basis
    items: (Bilingual & { weightBp: number })[]
  } | null
}

export type Passage = {
  fund: string
  file: string
  page: number
  date: string
  kind: 'holding' | 'sectors' | 'liquidation'
  text: Bilingual
  liquidation?: {
    since: string | null
    companiesLeft: number
    paidPerUnitCents: number
    paidGross: boolean
    payments: number
    netAssetsCents: number
    estimatedValueCents: number
  }
}

export type PositionFixture = {
  fund: string
  shareClass: string
  units: number
  costCents: number
}

export type FirmClientFixture = {
  key: string
  kind: 'person' | 'company'
  name: string
  referent: string | null
  lostReferentOn: string | null
  holdings: PositionFixture[]
}

export type Fixtures = {
  funds: Sourced & { observedOn: string; items: FundFixture[] }
  navs: Sourced & {
    series: {
      fund: string
      shareClass: string
      isin: string | null
      points: { date: string; value: number }[]
      source: string | null
    }[]
  }
  lookThrough: Sourced & { funds: LookThroughFixture[] }
  passages: Sourced & { note: string; items: Passage[] }
  lexicon: Sourced & { entries: LexiconEntry[] }
  client1: Sourced & {
    key: string
    name: string
    civility: string
    channel: 'advised'
    adviser: string
    firm: string
    positions: PositionFixture[]
    operations: {
      type: 'subscription' | 'distribution' | 'transfer' | 'redemption' | 'capital_call'
      fund: string
      date: string
      units: number
      amountCents: number
      navValue: string | null
    }[]
    redemption: {
      fund: string
      shareClass: string
      units: number
      requestedOn: string
      status: string
    }
    file: {
      status: string
      vigilance: string
      approvedOn: string
      nextReviewOn: string
      identity: {
        document: string
        issuingCountry: string
        expiresOn: string
        nationalities: string[]
        birthDate: string
        birthPlace: string
      }
      blocks: string[]
      tax: unknown
      wealth: unknown
      pep: Record<string, unknown>
      beneficialOwners: unknown
      suitability: { type: string; doneOn: string; validUntil: string }
      screeningAtApproval: { provider: string; ranOn: string; hits: number }
    }
  }
  firm: Sourced & {
    name: string
    advisers: { key: string; name: string; role: 'adviser' | 'firm_admin' }[]
    clients: FirmClientFixture[]
  }
  staff: Sourced & { middleOffice: string; compliance: string }
  checkpoint: Sourced & {
    note: string
    subscription: {
      holder: string
      fund: string
      shareClass: string
      amountCents: number
      entryFeeBp: number
      channel: 'advised'
      paymentMethod: 'transfer'
      status: string
      owner: string
      steps: string[]
      next: string[]
    }
    screeningHit: {
      provider: string
      providerEntityId: string
      name: string
      scoreBp: number
      topics: string[]
      decision: 'pending'
      trigger: 'subscription'
    }
  }
}
