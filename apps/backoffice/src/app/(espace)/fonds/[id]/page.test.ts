import { renderToStaticMarkup } from 'react-dom/server'
import { beforeEach, describe, expect, it, vi } from 'vitest'
import type { Office, Sheet, SheetClass } from '../../../../lib/funds'

// BO-61 as the server renders it (#572; D3 v152 `BO-61-fonds`), `core`'s two reads stood in for:
// who opens it, a read `core` cannot answer, the creation date, and the terms a fund has none of.
const read = vi.hoisted(() => ({ fundSheet: vi.fn(), fundOffice: vi.fn() }))
vi.mock('../../../../lib/funds', async (actual) => ({
  ...(await actual<typeof import('../../../../lib/funds')>()),
  fundSheet: read.fundSheet,
  fundOffice: read.fundOffice,
}))
// The back office's list of orders, for a class's open orders (#656).
const orders = vi.hoisted(() => ({ all: vi.fn() }))
vi.mock('../../../../lib/core', async (actual) => ({
  ...(await actual<typeof import('../../../../lib/core')>()),
  allSubscriptions: orders.all,
}))
vi.mock('../../../../lib/say', async () => {
  const { formatsOf } = await import('../../../../lib/formats')
  return {
    words: async () => ({ ...formatsOf('fr'), me: { staffRoles: ['middle_office'] } }),
  }
})
vi.mock('@1vest/portal/server', () => ({ PATHS: { signIn: '/connexion' } }))
vi.mock('next/navigation', () => ({
  notFound: () => {
    throw new Error('not found')
  },
  redirect: () => undefined,
  useRouter: () => ({ push: () => undefined }),
  usePathname: () => '/fonds',
  useSearchParams: () => new URLSearchParams(),
}))
vi.mock('./actions', () => ({
  addClassAction: () => undefined,
  publishClassAction: () => undefined,
  saveClassAction: () => undefined,
}))

const { default: Page61 } = await import('./page')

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
    await Page61({ params: Promise.resolve({ id: FUND }), searchParams: Promise.resolve({}) }),
  )
/** The value a named field of the form shows. */
const field = (html: string, name: string) =>
  html.match(new RegExp(`<input[^>]*name="${name}"[^>]*>`))?.[0] ?? ''

beforeEach(() => {
  read.fundSheet.mockReset()
  read.fundOffice.mockReset()
  read.fundSheet.mockResolvedValue(fund)
  read.fundOffice.mockResolvedValue(office({ fund: true, nav: true }))
  orders.all.mockReset()
  orders.all.mockResolvedValue([])
})

describe('BO-61, who opens it', () => {
  it('is nothing (404) for a session without fund.manage, though core gave the fund', async () => {
    read.fundOffice.mockResolvedValue(office({ fund: false, nav: true }))
    await expect(render()).rejects.toThrow('not found')
  })

  it('is nothing when core does not give the office read', async () => {
    read.fundOffice.mockResolvedValue(null)
    await expect(render()).rejects.toThrow('not found')
  })

  it('says a read core cannot answer, never an empty fund', async () => {
    const { UNAVAILABLE } = await import('../../../../lib/funds')
    read.fundSheet.mockResolvedValue(UNAVAILABLE)
    const html = await render()
    expect(html.includes('La fiche du fonds ne peut pas être lue')).toBe(true)
    expect(html.includes('name="minimum"')).toBe(false)
  })

  it('shows « Valeurs liquidatives » only to a session with nav.manage', async () => {
    expect((await render()).includes('/valeurs-liquidatives')).toBe(true)
    read.fundOffice.mockResolvedValue(office({ fund: true, nav: false }))
    expect((await render()).includes('/valeurs-liquidatives')).toBe(false)
  })
})

describe('BO-61, « Publier la part » (#897)', () => {
  it('is off with why before the click when core reads a gate, on when none', async () => {
    const draft = (publishGate: SheetClass['publishGate']) =>
      read.fundSheet.mockResolvedValue({
        ...fund,
        shareClasses: [{ ...cls, status: 'draft', publishGate }],
      })
    const button = (html: string) =>
      html.match(/<button[^>]*>(?:(?!<\/button>).)*Publier la part<\/button>/s)?.[0] ?? ''
    draft('same_person')
    let html = await render()
    expect(/\sdisabled=""/.test(button(html))).toBe(true)
    expect(button(html).includes('aria-describedby="bo61-publish-why"')).toBe(true)
    expect(html.includes('Publier demande un second regard')).toBe(true)
    draft(null)
    html = await render()
    expect(button(html)).not.toBe('')
    expect(/\sdisabled=""/.test(button(html))).toBe(false)
    expect(html.includes('bo61-publish-why')).toBe(false)
  })
})

describe('BO-61, the terms as published', () => {
  it('dates the creation by the fund’s first subscription day', async () => {
    expect((await render()).includes('31/07/2018')).toBe(true)
  })

  it('says « Aucune » lock-up for an evergreen fund and « Aucun » cancellation outside ELTIF', async () => {
    const html = await render()
    expect(field(html, 'lockUp').includes('value="Aucune"')).toBe(true)
    expect(field(html, 'withdrawal').includes('value="Aucun"')).toBe(true)
  })

  it('leaves a closed-ended fund’s lock-up and an ELTIF’s period empty, « Non publié »', async () => {
    read.fundSheet.mockResolvedValue({ ...fund, fundType: 'closed_ended', isEltif: true })
    const html = await render()
    for (const name of ['lockUp', 'withdrawal']) {
      const input = field(html, name)
      expect(input.includes('placeholder="Non publié"')).toBe(true)
      expect(/value="[^"]+"/.test(input)).toBe(false)
    }
  })
})

describe('BO-61, « Qui peut souscrire » (#616, D3 v163)', () => {
  const REGULATION = '3c1d2e4f-5a6b-4c7d-8e9f-0a1b2c3d4e5f'
  /** The boxes of a group as the server checks them. */
  const checked = (html: string, name: string) =>
    [...html.matchAll(new RegExp(`<input[^>]*name="${name}"[^>]*>`, 'g'))]
      .filter((m) => m[0].includes('checked'))
      .map((m) => m[0].match(/value="([^"]+)"/)?.[1])

  it('reads the fund’s rule from its form, and the class’s fields with the rules’ words under them', async () => {
    read.fundSheet.mockResolvedValue({
      ...fund,
      documents: [
        {
          id: REGULATION,
          category: 'regulation',
          title: 'Règlement VCE 3',
          publishedAt: '2026-01-01T09:00:00.000Z',
          shareClassId: null,
        },
      ],
      shareClasses: [
        {
          ...cls,
          eligibilityDocumentId: REGULATION,
          eligibilityNotes: { subscriberKinds: '« Tout investisseur », article 6.3.' },
        },
      ],
    } as Sheet)
    const html = await render()
    expect(html.includes('Ouvert aux investisseurs de détail')).toBe(true)
    expect(html.includes('Fixée par la forme du fonds, FCPR.')).toBe(true)
    expect(checked(html, 'kind')).toEqual(['natural_person', 'legal_person'])
    expect(checked(html, 'route')).toEqual(['pure_registered', 'securities_account', 'pea_pme'])
    expect(html.includes('« Tout investisseur », article 6.3.')).toBe(true)
    // A basis chosen says what it checks; the minimum, as published.
    expect(html.includes('Les souscriptions suivantes n’ont pas de minimum.')).toBe(true)
    expect(html.includes('Tel que publié, hors droits d’entrée.')).toBe(true)
    expect(html.includes('Règlement du 01/01/2026')).toBe(true)
    expect(field(html, 'sourceArticle').includes('value="6.3"')).toBe(true)
    expect(
      html.replace(/[\u00a0\u202f]/g, ' ').includes('Minimum : 20 000 €, première souscription'),
    ).toBe(true)
    expect(html.includes('Jamais proposée')).toBe(false)
  })

  it('says « Jamais proposée » of a class only the management team subscribes', async () => {
    read.fundSheet.mockResolvedValue({
      ...fund,
      shareClasses: [{ ...cls, subscriberKinds: ['management_team'], minimumAmount: null }],
    })
    const html = await render()
    // In the class's heading, as the frame draws it.
    expect(/<h2[^>]*id="bo61-part"[^>]*>(?:(?!<\/h2>).)*iv-badge/s.test(html)).toBe(true)
    expect(html.includes('Ses souscripteurs ne souscrivent pas sur la plateforme')).toBe(true)
    expect(html.includes('Équipe de gestion, jamais proposée')).toBe(true)
    expect(html.includes('Non publié pour cette part.')).toBe(true)
  })

  it('shows a minimum in units as units, and says life insurance is outside the demonstration', async () => {
    read.fundSheet.mockResolvedValue({
      ...fund,
      investorAccess: 'professional_fps',
      shareClasses: [
        {
          ...cls,
          minimumAmount: null,
          minimumUnits: 658,
          holdingRoutes: ['pure_registered', 'unit_linked'],
        },
      ],
    })
    const html = await render()
    expect(html.includes('Réservé aux investisseurs de l’article 423-27')).toBe(true)
    expect(field(html, 'minimum').includes('value="658"')).toBe(true)
    expect(html.includes('Minimum : 658 parts')).toBe(true)
    expect(html.includes('L’assurance-vie est hors de la démonstration.')).toBe(true)
  })

  it('says « Non publiée » in grey of a fund whose access is not read, and why (D3 v165, state 8)', async () => {
    read.fundSheet.mockResolvedValue({ ...fund, investorAccess: null })
    const html = await render()
    expect(html.includes('<span class="iv-muted">Non publiée</span>')).toBe(true)
    expect(
      html.includes('<small>Aucun document lu ne donne la forme du fonds. Lecture seule.</small>'),
    ).toBe(true)
    expect(html.includes('Fixée par la forme du fonds')).toBe(false)
  })
})

describe('BO-61, a class without the pure registered form (#656, D3 v165, state 7)', () => {
  const without = { ...cls, holdingRoutes: ['securities_account', 'pea_pme'] }
  const order = (shareClassId: string, status: string, channel = 'advised') => ({
    shareClassId,
    status,
    channel,
  })
  const plain = (html: string) => html.replace(/[\u00a0\u202f]/g, ' ').replace(/&#x27;|’/g, "'")

  it('says « Jamais proposée » in its heading, its line, its picker, and blocks its open orders', async () => {
    read.fundSheet.mockResolvedValue({
      ...fund,
      shareClasses: [without, { ...cls, id: '2e1f69f3-89f9-41f6-a43f-5ed6931fb23b', code: 'C' }],
    })
    orders.all.mockResolvedValue([
      order(without.id, 'awaiting_checks'),
      order(without.id, 'awaiting_investor'),
      order(without.id, 'units_issued'),
      // An LP team's order has no line 2 to block (BO-23).
      order(without.id, 'awaiting_checks', 'institutional'),
      order('2e1f69f3-89f9-41f6-a43f-5ed6931fb23b', 'awaiting_checks'),
    ])
    const html = plain(await render())
    expect(/<h2[^>]*id="bo61-part"[^>]*>(?:(?!<\/h2>).)*iv-badge/s.test(html)).toBe(true)
    expect(html.includes('Sans nominatif pur, jamais proposée')).toBe(true)
    expect(html.includes('Part A, jamais proposée')).toBe(true)
    expect(html.includes('iv-banner--warning')).toBe(true)
    expect(html.includes('Jamais proposée sans le nominatif pur')).toBe(true)
    expect(
      html.includes(
        'Sans lui, la part A sort de tous les catalogues et de tous les parcours, et ses 2 ordres ouverts sont bloqués à la ligne 2 de leur contrôle.',
      ),
    ).toBe(true)
    expect(
      html.includes(
        `href="/souscriptions?fonds=${FUND}&amp;part=${without.id}">Voir les 2 ordres ouverts</a>`,
      ),
    ).toBe(true)
  })

  it('stops at « parcours » with no open order, and says nothing with the pure registered form or no route', async () => {
    read.fundSheet.mockResolvedValue({ ...fund, shareClasses: [without] })
    const none = plain(await render())
    expect(none.includes('de tous les parcours.')).toBe(true)
    expect(none.includes('ordres ouverts')).toBe(false)
    for (const holdingRoutes of [['pure_registered', 'securities_account'], []]) {
      read.fundSheet.mockResolvedValue({ ...fund, shareClasses: [{ ...cls, holdingRoutes }] })
      const html = await render()
      expect(html.includes('Jamais proposée')).toBe(false)
    }
  })
})
