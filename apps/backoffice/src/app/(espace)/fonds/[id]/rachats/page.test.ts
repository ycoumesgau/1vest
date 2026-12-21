import { renderToStaticMarkup } from 'react-dom/server'
import { beforeEach, describe, expect, it, vi } from 'vitest'
import type { Office, Sheet, SheetClass } from '../../../../../lib/funds'

// BO-61 « Rachats, vidéo et rémunération » as the server renders it (#585), `core`'s reads stood
// in for: the end of a lock-up said only for a fund whose redemption terms were read (#238).
const read = vi.hoisted(() => ({ fundSheet: vi.fn(), fundOffice: vi.fn() }))
vi.mock('../../../../../lib/funds', async (actual) => ({
  ...(await actual<typeof import('../../../../../lib/funds')>()),
  fundSheet: read.fundSheet,
  fundOffice: read.fundOffice,
}))
vi.mock('../../../../../lib/say', async () => {
  const { formatsOf } = await import('../../../../../lib/formats')
  return {
    words: async () => ({ ...formatsOf('fr'), me: { staffRoles: ['middle_office'] } }),
  }
})
vi.mock('@1vest/portal/server', () => ({ PATHS: { signIn: '/connexion' } }))
vi.mock('@1vest/portal/upload', () => ({ sendToCore: async () => ({ error: 'failed' }) }))
vi.mock('next/navigation', () => ({
  notFound: () => {
    throw new Error('not found')
  },
  redirect: () => undefined,
  useRouter: () => ({ push: () => undefined }),
  usePathname: () => '/fonds',
  useSearchParams: () => new URLSearchParams(),
}))
vi.mock('../actions', () => ({
  saveRedemptionsAction: () => undefined,
  saveVideoAction: () => undefined,
  prepareFundDocument: () => undefined,
  fileFundDocument: () => undefined,
}))

const { default: PageRedemptions } = await import('./page')

const FUND = '9d675f72-3fec-49c4-a04c-f4195305cee5'
const cls: SheetClass = {
  id: '1d0f69f3-89f9-41f6-a43f-5ed6931fb23a',
  code: 'A',
  isin: 'FR1V63091634',
  currency: 'EUR',
  minimumAmount: 2_000_000,
  entryFeeCapBp: 400,
  entryFeeDirectBp: 400,
  subscriberKinds: ['natural_person', 'legal_person'],
  professionalOnly: false,
  minimumBasis: 'initial',
  minimumUnits: null,
  holdingRoutes: ['pure_registered', 'securities_account', 'pea_pme'],
  retrocessionKind: 'standard',
  eligibilitySource: '6.3',
  eligibilityDocumentId: null,
  eligibilityNotes: null,
  nominal: null,
  unitDecimals: 3,
  redemptionRounding: null,
  channels: ['advised', 'direct'],
  paymentMethods: ['direct_debit', 'transfer'],
  deliveryDays: null,
  status: 'published',
  nav: null,
  fees: [],
  navHistory: [],
}
const fund: Sheet = {
  id: FUND,
  code: 'onevest-capital-europe-3',
  name: '1vest Capital Europe 3',
  shortName: 'VCE 3',
  legalForm: 'FCPR',
  status: 'open',
  fundType: 'evergreen',
  isEltif: false,
  investorAccess: 'retail',
  lockUpYears: null,
  depositary: null,
  withdrawalPeriodDays: null,
  dealingCalendar: {
    subscriptionStart: '2018-07-31',
    subscriptionEnd: null,
    rule: { weekday: 4, time: '12:00', timeZone: 'Europe/Paris' },
  },
  openForSubscription: true,
  valuationFrequency: 'weekly',
  liquidity: { redemption: 'monthly', capBp: null, from: null },
  video: null,
  dealing: null,
  managementCompany: null,
  shareClasses: [cls],
  documents: [],
}
const office = (may: Office['may']): Office => ({
  fundId: FUND,
  taxOption: null,
  declarationCount: 0,
  retroRules: [],
  may,
})

const render = async () =>
  renderToStaticMarkup(
    await PageRedemptions({
      params: Promise.resolve({ id: FUND }),
      searchParams: Promise.resolve({}),
    }),
  )
/** The value a named field of the form shows. */
const field = (html: string, name: string) =>
  html.match(new RegExp(`<input[^>]*name="${name}"[^>]*>`))?.[0] ?? ''

beforeEach(() => {
  read.fundSheet.mockReset()
  read.fundOffice.mockReset()
  read.fundSheet.mockResolvedValue(fund)
  read.fundOffice.mockResolvedValue(office({ fund: true, nav: true }))
})

describe('BO-61 « Rachats », the day and hour of a window', () => {
  it('says the day of the fund’s own period, and its zone', async () => {
    const cutOff = { day: 'last_business_day', time: '17:00', timeZone: 'Europe/Paris' } as const
    read.fundSheet.mockResolvedValue({
      ...fund,
      liquidity: { redemption: 'quarterly', capBp: null, from: null, cutOff },
    })
    expect(
      field(await render(), 'cutOff').includes(
        'value="Dernier jour ouvré du trimestre, 17 h, heure de Paris"',
      ),
    ).toBe(true)
  })
})

describe('BO-61 « Rachats », the end of the lock-up', () => {
  it('says « Aucun blocage » for an evergreen fund whose terms were read', async () => {
    expect(field(await render(), 'from').includes('value="Aucun blocage"')).toBe(true)
  })

  it('says nothing for a fund whose rules give no redemption terms', async () => {
    read.fundSheet.mockResolvedValue({
      ...fund,
      liquidity: { redemption: null, capBp: null, from: null },
    })
    const input = field(await render(), 'from')
    expect(input.includes('Aucun blocage')).toBe(false)
    expect(/value="[^"]+"/.test(input)).toBe(false)
  })
})
