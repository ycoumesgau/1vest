// @vitest-environment happy-dom
// PAR-10 (D2 v133): the assets count what clients show of their direct orders and say it earns
// the firm nothing; « Activité récente » records her consent, marked.
import { act, type ReactNode } from 'react'
import { createRoot, type Root } from 'react-dom/client'
import { afterEach, describe, expect, it, vi } from 'vitest'

const dashboard = vi.hoisted(() => vi.fn())
const calendar = vi.hoisted(() =>
  vi.fn(async (_query: Record<string, string>) => ({
    items: [] as unknown[],
    next: null as string | null,
  })),
)
const companyReview = vi.hoisted(() => vi.fn(async (_id: string): Promise<unknown> => null))
const companyReports = vi.hoisted(() => vi.fn(async (_scope?: string): Promise<unknown[]> => []))
vi.mock('@1vest/portal/server', () => ({
  caller: async () => ({ token: 't' }),
  callCore: async (_path: string, init: { query: Record<string, string> }) => ({
    status: 200,
    json: async () => calendar(init.query),
  }),
}))
vi.mock('next/navigation', () => ({
  useRouter: () => ({ push: vi.fn() }),
  usePathname: () => '/',
  useSearchParams: () => new URLSearchParams(),
}))
vi.mock('next/link', () => ({
  default: ({ href, children, ...rest }: { href: string; children: ReactNode }) => (
    <a href={href} {...rest}>
      {children}
    </a>
  ),
}))
vi.mock('../../../lib/core', () => ({
  partner: {
    // #1247 (D2 v212): no company file reported, unless a test says so.
    companyReview: (id: string) => companyReview(id),
    companyReports: (scope?: string) => companyReports(scope),
    dashboard,
    funds: async () => [],
    holder: async (id: string) => ({
      id,
      person: { civility: id === 'h-albane' ? 'Mme' : 'M.', firstNames: '', lastName: '' },
    }),
  },
}))
vi.mock('../../../lib/session', () => ({
  session: async () => ({ locale: 'fr', firmAdmin: false }),
}))

const { default: Dashboard } = await import('./page')

declare global {
  var IS_REACT_ACT_ENVIRONMENT: boolean
}
globalThis.IS_REACT_ACT_ENVIRONMENT = true

let root: Root | undefined
afterEach(() => {
  act(() => root?.unmount())
  root = undefined
  document.body.innerHTML = ''
})
async function render(query: Record<string, string> = {}) {
  const node = await Dashboard({ searchParams: Promise.resolve(query) })
  document.body.innerHTML = '<div class="iv-app"></div>'
  root = createRoot(document.body.lastElementChild as HTMLElement)
  act(() => root?.render(node))
}
const text = (el: Element | null | undefined) => (el?.textContent ?? '').replace(/\s/g, ' ')
const consent = (id: string, action: string, holderId: string, holderName: string) => ({
  kind: 'line',
  id,
  action,
  subjectType: 'holder',
  subjectId: holderId,
  holderId,
  holderName,
  fundId: null,
  title: null,
  occurredAt: '2026-11-30T08:30:00.000Z',
})
const data = (direct?: number) => ({
  scope: 'mine',
  since: '2026-11-24T17:05:00.000Z',
  waiting: [],
  pipeline: [],
  updatesDue: { overdue: 0, within30Days: 0, within90Days: 0, clients: [] },
  assets: {
    currency: 'EUR',
    total: 114_894_400,
    clients: 8,
    funds: 6,
    navFrom: null,
    navTo: null,
    byFund: [
      {
        id: 'qfc',
        name: 'Qorval Founders Club',
        value: 24_621_800,
        currency: 'EUR',
        direct,
      },
      { id: 'ip20', name: 'Qorval Patrimoine 2020', value: 3_890_300, currency: 'EUR' },
    ],
    direct,
    directClients: direct ? 1 : 0,
  },
  activity: [
    consent('a1', 'holder.direct_orders_shown', 'h-albane', 'Albane Ravier'),
    consent('a2', 'holder.direct_orders_hidden', 'h-thibault', 'Thibault Lescure'),
  ],
})

describe('PAR-10: what clients show of their direct orders (D2 v133)', () => {
  it('counts them in the assets, says so, and records the consent', async () => {
    dashboard.mockResolvedValue(data(2_092_800))
    await render()
    expect(
      text(document.querySelector('.iv-summary')).includes(
        'dont 20 928 € souscrits en direct, montrés par 1 client : ils ne vous rapportent aucune rémunération',
      ),
    ).toBe(true)
    const bars = [...document.querySelectorAll('.iv-bars__label')].map(text)
    expect(bars).toEqual([
      'Qorval Founders Clubdont 20 928 € souscrits en direct',
      'Qorval Patrimoine 2020',
    ])
    const lines = [
      ...document.querySelectorAll('#activity ~ * .iv-listitem, .par-badgeline .iv-listitem'),
    ]
    expect(lines.map((l) => text(l.querySelector('.iv-listitem__title')))).toEqual([
      'Albane Ravier vous montre ses souscriptions faites seule',
      'Thibault Lescure ne vous montre plus ses souscriptions faites seul',
    ])
    expect(lines[0]?.getAttribute('href')).toBe('/clients/h-albane/souscriptions')
    expect(lines[0]?.querySelector('.iv-badge')?.textContent).toBe('Souscrite en direct')
    expect(lines[1]?.querySelector('.iv-badge')).toBe(null)
  })

  it("puts the (i) of the client count after the card's title, closed (D2 v210 PAR-10)", async () => {
    dashboard.mockResolvedValue(data(0))
    await render()
    const label = document.querySelector('.iv-summary__label')
    const tip = label?.querySelector('.iv-infotip__btn')
    expect(tip?.getAttribute('aria-label')).toBe('À propos du nombre de clients')
    expect(tip?.getAttribute('aria-expanded')).toBe('false')
    expect(document.querySelector('.iv-summary__value .iv-infotip')).toBe(null)
  })

  it('says nothing of them when none is shown', async () => {
    dashboard.mockResolvedValue(data(undefined))
    await render()
    expect(text(document.body).includes('souscrits en direct')).toBe(false)
  })
})

const soon = (days: number) => new Date(Date.now() + days * 86_400_000).toISOString().slice(0, 10)
const dated = (key: string, days: number, over: Record<string, unknown> = {}) => ({
  key,
  kind: 'distribution',
  date: soon(days),
  status: 'to_receive',
  subjectId: 'e-1',
  holder: { id: 'h-1', name: 'Camille Vasseur', gender: null },
  fund: { id: 'f-1', name: 'Cap Innovation Patrimoine N°10', shortName: 'CIP 10' },
  amount: 155_000,
  currency: 'EUR',
  perUnit: '50.000000',
  units: null,
  tranche: null,
  first: false,
  example: true,
  reason: null,
  adviser: null,
  restricted: false,
  ...over,
})

describe('PAR-10: « Prochaines échéances » (D2 v153 `Main`, `PAR-10-etats` 4)', () => {
  it('three dates of the next 30 days, the next 7 days in and out, « Voir l’agenda »', async () => {
    dashboard.mockResolvedValue(data(undefined))
    calendar.mockResolvedValueOnce({
      items: [
        dated('a', 1),
        dated('b', 2, { status: 'cancelled', amount: null }),
        dated('c', 10, { amount: 240_000 }),
        dated('d', 12),
        dated('e', 14),
      ],
      next: null,
    })
    await render()
    expect(calendar.mock.calls.at(-1)?.[0]).toMatchObject({ scope: 'mine' })
    const block = document.querySelector('.iv-nextevents')
    expect([...(block?.querySelectorAll('.iv-event') ?? [])].length).toBe(3)
    expect(text(block?.querySelector('.iv-nextevents__head > a'))).toBe('Voir l’agenda')
    expect(block?.querySelector('.iv-nextevents__head > a')?.getAttribute('href')).toBe(
      '/agenda?perimetre=mes-clients',
    )
    expect(text(block?.querySelector('.iv-events__totals'))).toBe(
      'Dans les 7 jours, à recevoir1 550,00 €à verser0,00 €',
    )
  })

  it("reads the firm's dates under « Tout le cabinet », and opens the agenda there", async () => {
    dashboard.mockResolvedValue(data(undefined))
    calendar.mockResolvedValueOnce({ items: [dated('a', 1)], next: null })
    await render({ perimetre: 'cabinet' })
    expect(calendar.mock.calls.at(-1)?.[0]).toMatchObject({ scope: 'all' })
    expect(document.querySelector('.iv-nextevents__head > a')?.getAttribute('href')).toBe(
      '/agenda?perimetre=cabinet',
    )
  })

  it('says nothing is announced for the next 30 days, and no totals', async () => {
    dashboard.mockResolvedValue(data(undefined))
    calendar.mockResolvedValueOnce({ items: [dated('a', 40)], next: null })
    await render()
    const block = document.querySelector('.iv-nextevents')
    expect(text(block?.querySelector('.iv-nextevents__empty'))).toBe(
      'Aucune échéance annoncée pour vos clients dans les 30 prochains jours.',
    )
    expect(block?.querySelector('.iv-events__totals')).toBe(null)
  })
})

describe('PAR-10: « Clients à mettre à jour » (D2 v159 `Main`)', () => {
  it('opens PAR-26 in the same scope, by due date', async () => {
    dashboard.mockResolvedValue(data(undefined))
    await render({ perimetre: 'cabinet' })
    const box = document.getElementById('updates')?.closest('.iv-box')
    expect(box?.querySelector('.iv-box__head a')?.getAttribute('href')).toBe(
      '/clients/mises-a-jour?perimetre=cabinet',
    )
    expect(
      [...(box?.querySelectorAll('a.iv-listitem') ?? [])].map((a) => a.getAttribute('href')),
    ).toEqual([
      '/clients/mises-a-jour?perimetre=cabinet&echeance=depassee',
      '/clients/mises-a-jour?perimetre=cabinet&echeance=30-jours',
      '/clients/mises-a-jour?perimetre=cabinet&echeance=90-jours',
    ])
  })
})

describe('PAR-10: a report on a company’s file (D2 v219 5)', () => {
  const report = (at: string, sections = ['funds_and_account']) => ({
    holderId: 'h-rp',
    fileId: 'f-rp',
    company: 'Ravier Participations SAS',
    by: 'Albane Ravier',
    sections,
    at,
    page: '/clients/h-albane',
    assignee: { userId: 'u-2', name: 'Julien Abadie', mine: false },
  })
  it('heads « Ce qui attend … » with « Erreur signalée : … », opening the panel on its page', async () => {
    dashboard.mockResolvedValue(data(undefined))
    // Ten days old: the age stays neutral, no deadline is set for the adviser.
    companyReports.mockResolvedValueOnce([
      report(new Date(Date.now() - 10 * 86_400_000).toISOString()),
    ])
    await render()
    const box = document.getElementById('attend')?.closest('.iv-box')
    const [first] = [...(box?.querySelectorAll('.iv-listitem') ?? [])]
    expect(first?.querySelector('.iv-listitem__title')?.textContent).toBe(
      'Erreur signalée : Albane Ravier',
    )
    expect(first?.querySelector('.iv-listitem__meta')?.textContent).toBe(
      'Dossier de Ravier Participations SAS · bloc « Origine des fonds et compte »',
    )
    expect(first?.getAttribute('href')).toBe('/clients/h-albane?signalement=h-rp')
    expect(first?.querySelector('.iv-age--amber, .iv-age--red')).toBeNull()
    expect(first?.textContent).toContain('10')
    // « Responsable : » whoever prepared the file, before the age (v219 5).
    expect(first?.querySelector('.iv-assignee')?.textContent).toBe('JAResponsable : Julien Abadie')
    expect(box?.querySelector('.iv-badge')?.textContent).toBe('1')
  })

  it('counts several blocks, and reads the scope the home shows', async () => {
    dashboard.mockResolvedValue(data(undefined))
    companyReports.mockResolvedValueOnce([
      report(new Date().toISOString(), ['identity', 'funds_and_account']),
    ])
    await render()
    const box = document.getElementById('attend')?.closest('.iv-box')
    expect(box?.querySelector('.iv-listitem__meta')?.textContent).toBe(
      'Dossier de Ravier Participations SAS · 2 blocs signalés',
    )
    expect(companyReports).toHaveBeenLastCalledWith('mine')
    await render({ perimetre: 'cabinet' })
    expect(companyReports).toHaveBeenLastCalledWith('firm')
  })
})
