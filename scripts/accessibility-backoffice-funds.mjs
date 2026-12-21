/**
 * BO-61 « Fiche fonds » and BO-62 « Valeurs liquidatives » (#572) for the accessibility test:
 * the fund's sheet as `GET funds/{id}` gives it now (its classes' channels and payment methods,
 * its documents, its terms), what the page reads beside it (`funds/{id}/office`), and part A's
 * values. The fund's published data (`apps/core/src/domain/seed/data/funds.json`, the seed's
 * retrocession rule); the audit's staff member entered the last value.
 */

const FUND = '9d675f72-3fec-49c4-a04c-f4195305cee5'
const A = '1d0f69f3-89f9-41f6-a43f-5ed6931fb23a'
const SOURCE = 'Public register, NAV chart of part A'
/** Part A's last four published values, oldest first. */
const VALUES = [
  ['2026-10-16', '158.140000'],
  ['2026-10-23', '158.220000'],
  ['2026-10-30', '158.360000'],
  ['2026-11-13', '158.510000'],
]

/** What BO-61 and BO-62 read, added to the back office's fixed answers. */
export function withFundReads(reads) {
  const sheet = reads[`funds/${FUND}`]
  Object.assign(sheet, {
    managementCompany: { id: 'org-audit-manager', legalName: '1vest Asset Management' },
    lockUpYears: null,
    // The seed's terms of VCE 3 (foundations 6.6), the four of #585 included.
    liquidity: {
      redemption: 'monthly',
      capBp: 500,
      from: null,
      cutOff: { day: 'last_business_day', time: '17:00', timeZone: 'Europe/Paris' },
      notice: 'previous_period',
      execution: 'next_nav',
      paymentMonths: 1,
    },
    valuationFrequency: 'weekly',
    video: null,
    dealing: {
      cutOff: '2026-11-19T11:00:00.000Z',
      dealingDate: '2026-11-19',
      rule: { weekday: 4, time: '12:00', timeZone: 'Europe/Paris' },
    },
    dealingCalendar: {
      ...sheet.dealingCalendar,
      rule: { weekday: 4, time: '12:00', timeZone: 'Europe/Paris' },
    },
    documents: [
      {
        id: '6a3f1d20-8b4c-4e59-a7d2-0c1e9f5b3a71',
        category: 'regulation',
        title: 'Règlement du fonds',
        publishedAt: '2026-10-20T10:00:00.000Z',
        shareClassId: null,
      },
    ],
  })
  // The fund's access from its legal form, and « Qui peut souscrire » as the seed sets it (#616):
  // part A with the rules' words under its fields, read from the rules of 1 January 2026.
  sheet.investorAccess = 'retail'
  const RULES = '6.2 à 6.4, règlement du 01/01/2026'
  const ANY = ['natural_person', 'legal_person', 'insurer', 'financial_institution']
  const who = {
    A: {
      subscriberKinds: ANY,
      minimumBasis: 'initial',
      retrocessionKind: 'standard',
      holdingRoutes: ['pure_registered', 'securities_account', 'pea_pme'],
      eligibilitySource: RULES,
      eligibilityNotes: {
        subscriberKinds: '« Tout investisseur », article 6.3.',
        minimum:
          '« Engagement de souscription initial d’au moins vingt mille (20.000) euros », article 6.3.',
        holdingRoutes:
          '« Dans le compte-titres tenu par l’établissement teneur de compte, ou au nominatif pur ou administré », article 6.2. « Éligibles au PEA PME/ETI », article 6.4.',
      },
    },
    C: {
      minimumAmount: 10_000_000,
      minimumBasis: 'initial',
      holdingRoutes: ['unit_linked'],
      retrocessionKind: 'standard',
      eligibilitySource: '6.3, règlement du 01/01/2026',
      eligibilityNotes: {
        subscriberKinds: '« Toute société et compagnie d’assurances et mutuelles », article 6.3.',
        professionalOnly:
          '« Répondant à la définition de client professionnel au sens de l’article D. 533-11 du CMF », article 6.3.',
        minimum:
          '« Engagement de souscription initial d’au moins cent mille (100.000) euros », article 6.3.',
        holdingRoutes: '« En représentation d’unités de compte », article 6.3.',
      },
    },
    L: { subscriberKinds: ANY },
  }
  sheet.shareClasses = sheet.shareClasses.map((c) => ({
    minimumBasis: null,
    minimumUnits: null,
    holdingRoutes: [],
    retrocessionKind: null,
    eligibilitySource: null,
    eligibilityDocumentId: null,
    eligibilityNotes: null,
    redemptionRounding: null,
    channels: ['advised', 'direct'],
    paymentMethods: ['direct_debit', 'transfer'],
    deliveryDays: null,
    status: 'published',
    fees: [],
    navHistory: c.id === A ? VALUES.map(([date, value]) => ({ date, value })) : [],
    ...c,
    ...who[c.code],
  }))
  reads[`funds/${FUND}/office`] = {
    fundId: FUND,
    taxOption: null,
    declarationCount: 0,
    retroRules: [
      {
        shareClassId: A,
        code: 'A',
        base: 'nav_share',
        feeBp: 180,
        unit: 'pct_of_fee',
        maxBp: 5000,
        isMaximum: true,
        pureRegisteredBp: null,
        validUntil: null,
        source: 'VCE 3 rules of 20/10/2026, art. 22.1 and 22.4',
      },
    ],
    // The fund has no video, so no poster (#585).
    poster: null,
    // The audit's staff member is the middle office's: every field open, the addition shown.
    may: { fund: true, nav: true },
  }
  reads[`share-classes/${A}/navs`] = {
    items: VALUES.toReversed().map(([date, value], i) => ({
      id: `nav-audit-${i}`,
      date,
      value,
      source: SOURCE,
      sourceDocumentId: null,
      enteredBy: i === 0 ? { userId: 'user-staff-middle-office', name: 'Sarah Bouvier' } : null,
      enteredAt: i === 0 ? '2026-11-16T09:00:00.000Z' : '2026-11-30T08:00:00.000Z',
      usedBy:
        i === 0 ? { centralisationId: 'run-audit', cutOffDate: '2026-11-12' } : null,
    })),
    // A next page, so that « Valeurs plus anciennes » is audited.
    next: 'audit-older',
  }
  return reads
}
