// @vitest-environment happy-dom
import type { FundRedemptions, RunLine, RunPreview } from '@1vest/portal/redemptions/server'
import { renderToStaticMarkup } from 'react-dom/server'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'

// BO-83's run of a day with no request (D3 v164 `BO-83-etats` 19 and 20), as the server renders
// it, `core`'s reads stood in for: its period open or to come, then closed.
const read = vi.hoisted(() => ({ fundRequests: vi.fn(), preview: vi.fn(), funds: vi.fn() }))
vi.mock('@1vest/portal/redemptions/server', () => ({
  redemptionCalls: () => ({ fundRequests: read.fundRequests, preview: read.preview }),
}))
vi.mock('../../../../../lib/core', () => ({ funds: read.funds }))
vi.mock('../../../../../lib/say', async (actual) => {
  const { formatsOf } = await import('../../../../../lib/formats')
  return {
    ...(await actual<typeof import('../../../../../lib/say')>()),
    words: async () => ({ ...formatsOf('fr'), me: { user: { id: 'me' }, staffRoles: [] } }),
  }
})
vi.mock('next/navigation', () => ({
  notFound: () => {
    throw new Error('not found')
  },
  redirect: () => undefined,
  useRouter: () => ({ push: () => undefined }),
  usePathname: () => '/operations/rachats/centraliser',
  useSearchParams: () => new URLSearchParams(),
}))
vi.mock('../actions', () => ({
  centraliseRedemptions: () => undefined,
  executeRedemptions: () => undefined,
  removeRedemptionCap: () => undefined,
  setRedemptionCap: () => undefined,
}))

const { default: RedemptionRun } = await import('./page')

const FUND = {
  id: 'fund-1',
  name: 'Fonds Test',
  liquidity: { redemption: 'monthly' },
  shareClasses: [],
}
const preview = (period: { from: string; to: string }, date: string): RunPreview => ({
  fundId: FUND.id,
  centralisationDate: date,
  period,
  opensAt: `${date}T16:00:00.000Z`,
  journeysOnly: false,
  early: false,
  run: null,
  lines: [],
  unitsAsked: 0,
  estimated: 0,
  nav: null,
  netAssets: null,
  capBp: null,
  capAmount: null,
  executedThisQuarter: 0,
  ratioBp: 10_000,
  capSetByName: null,
  execution: null,
  executedByName: null,
  executesAt: null,
})
const DECEMBER = preview({ from: '2026-12-01', to: '2026-12-31' }, '2027-01-29')

beforeEach(() => {
  read.funds.mockResolvedValue(new Map([[FUND.id, FUND]]))
  read.fundRequests.mockResolvedValue({
    next: DECEMBER,
    counts: { all: 0, awaiting: 0, to_centralise: 0, centralised: 0, done: 0 },
    items: [],
    page: { current: 1, pages: 1, total: 0, size: 50 },
    runs: [],
    journeys: [],
  } satisfies FundRedemptions)
  read.preview.mockResolvedValue(DECEMBER)
})
afterEach(() => vi.useRealTimers())

const page = async (today: string) => {
  vi.useFakeTimers({ toFake: ['Date'] })
  vi.setSystemTime(new Date(today.includes('T') ? today : `${today}T10:00:00Z`))
  const html = renderToStaticMarkup(
    await RedemptionRun({ searchParams: Promise.resolve({ date: '2027-01-29' }) }),
  )
  const doc = new DOMParser().parseFromString(html, 'text/html')
  const steps = [...doc.querySelectorAll('.iv-run__step')]
  return {
    steps: steps.map((s) => ({
      cls: s.className,
      head: (s.querySelector('h2')?.textContent ?? '').replace(/\s/g, ' '),
      summary: (s.querySelector('.iv-run__summary')?.textContent ?? '').replace(/\s/g, ' '),
    })),
    see: steps[0]?.querySelector('a') !== null,
    go: (doc.querySelector('.iv-run__go')?.textContent ?? '').replace(/\s/g, ' '),
    button: doc.querySelector('.iv-run__go button') !== null,
    empty: (doc.querySelector('.iv-empty')?.textContent ?? '').replace(/\s/g, ' '),
    selects: doc.querySelectorAll('.iv-run__step select').length,
    field: (doc.querySelector('input[name="demoNavTyped"]') as HTMLInputElement | null)?.value,
    row: [...doc.querySelectorAll('.iv-run__step.is-current tbody tr td')].map((c) =>
      (c.textContent ?? '').replace(/\s/g, ' '),
    ),
    locked: doc.querySelector('.iv-run__go .is-locked') !== null,
  }
}

describe('BO-83, a centralisation day with no request (D3 v164 19 and 20)', () => {
  it('open: step 1 keeps its number, no « Voir », the button locked until the day', async () => {
    const run = await page('2026-12-02')
    expect(run.steps[0]).toEqual({
      cls: 'iv-run__step is-todo',
      head: 'Étape 1 : Demandes reçues, période ouverte',
      summary: 'Période ouverte jusqu’au 31/12/2026 : aucune demande confirmée pour l’instant.',
    })
    expect(run.see).toBe(false)
    expect(run.empty).toBe(
      'Aucune demande à centraliser pour cette dateUne demande reçue en décembre s’y ajoutera, jusqu’au 31/12/2026.',
    )
    expect(run.go).toBe(
      'Rien à centraliser pour l’instant : la période reçoit des demandes jusqu’au 31/12/2026.Disponible le 29/01/2027 à 17 h, heure de Paris, si une demande confirmée est reçue d’ici le 31/12/2026.Centraliser les demandes',
    )
    expect(run.steps[2]).toEqual({
      cls: 'iv-run__step is-todo',
      head: 'Étape 3 : Exécuter, à venir',
      summary: 'Une fois les demandes centralisées et la valeur liquidative saisie.',
    })
  })

  it('to come: « Période à venir, du … au … »', async () => {
    const run = await page('2026-11-20')
    expect([run.steps[0]?.cls, run.steps[0]?.head, run.steps[0]?.summary]).toEqual([
      'iv-run__step is-todo',
      'Étape 1 : Demandes reçues, période à venir',
      'Période à venir, du 01/12/2026 au 31/12/2026 : aucune demande confirmée pour l’instant.',
    ])
  })

  it('the period open from its first day, Paris time', async () => {
    expect((await page('2026-12-01')).steps[0]?.head).toBe(
      'Étape 1 : Demandes reçues, période ouverte',
    )
    // 23:30 UTC on 30/11 is already the 1st in Paris.
    expect((await page('2026-11-30T23:30:00Z')).steps[0]?.head).toBe(
      'Étape 1 : Demandes reçues, période ouverte',
    )
    expect((await page('2026-11-30')).steps[0]?.head).toBe(
      'Étape 1 : Demandes reçues, période à venir',
    )
  })

  it('the period still open on its last day, closed the day after, Paris time', async () => {
    expect((await page('2026-12-31')).steps[0]?.cls).toBe('iv-run__step is-todo')
    expect((await page('2027-01-01')).steps[0]?.cls).toBe('iv-run__step is-done')
    // 23:30 UTC on the 31st is already the 1st in Paris.
    expect((await page('2026-12-31T23:30:00Z')).steps[0]?.cls).toBe('iv-run__step is-done')
  })

  it('closed: step 1 done, the empty state its title only, no button, nothing to execute', async () => {
    const run = await page('2027-01-05')
    expect(run.steps[0]).toEqual({
      cls: 'iv-run__step is-done',
      head: 'Étape 1 : Demandes reçues, fait',
      summary: 'Aucune demande confirmée, reçue du 01/12/2026 au 31/12/2026.',
    })
    expect(run.see).toBe(false)
    expect(run.empty).toBe('Aucune demande à centraliser pour cette date')
    expect([run.go, run.button]).toEqual([
      'Rien à centraliser : la période est close sans demande.',
      false,
    ])
    expect(run.steps[2]).toEqual({
      cls: 'iv-run__step is-todo',
      head: 'Étape 3 : Exécuter, sans objet',
      summary: 'Rien à exécuter pour cette date.',
    })
  })
})

// A confirmed request received in December, waiting for its centralisation.
const LINE: RunLine = {
  request: {
    id: 'req-1',
    holderId: 'holder-1',
    shareClassId: 'class-1',
    reference: 'RACH-2026-00007',
    status: 'requested',
    kind: 'units',
    allUnits: false,
    unitsScaled: 50_000,
    amount: null,
    unitDecimals: 3,
    requestedAt: '2026-12-02T09:00:00.000Z',
    confirmedAt: '2026-12-02T09:05:00.000Z',
    cancelledAt: null,
    cutOffDate: null,
    servedScaled: null,
    paidAmount: null,
    holderName: 'Cliente Test',
    preparedBy: null,
    estimated: 800_600,
    adviserFirmId: null,
  },
  unitDecimals: 3,
  rounding: 'down',
  estimated: 800_600,
  servedScaled: 50_000,
  amount: null,
  holderName: 'Cliente Test',
  preparedBy: null,
  heldScaled: 331_000,
  remainingScaled: 281_000,
  outcome: 'executed',
}

describe('BO-83, requests already in a period still open (D3 v166 21)', () => {
  it('step 1 keeps its number, with « Voir », « pour l’instant », until the period closes', async () => {
    read.preview.mockResolvedValue({ ...DECEMBER, lines: [LINE], unitsAsked: 50_000 })
    const run = await page('2026-12-02')
    expect(run.steps[0]).toEqual({
      cls: 'iv-run__step is-todo',
      head: 'Étape 1 : Demandes reçues, période ouverte',
      summary: 'Période ouverte jusqu’au 31/12/2026 : 1 demande confirmée pour l’instant.',
    })
    expect(run.see).toBe(true)
    // At closing, the check and the drawn sentence.
    const closed = await page('2027-01-05')
    expect([closed.steps[0]?.cls, closed.steps[0]?.summary, closed.see]).toEqual([
      'iv-run__step is-done',
      '1 demande confirmée, reçue du 01/12/2026 au 31/12/2026.',
      true,
    ])
  })

  it('the plural', async () => {
    read.preview.mockResolvedValue({
      ...DECEMBER,
      lines: [LINE, { ...LINE, request: { ...LINE.request, id: 'req-2' } }],
      unitsAsked: 100_000,
    })
    expect((await page('2026-12-02')).steps[0]?.summary).toBe(
      'Période ouverte jusqu’au 31/12/2026 : 2 demandes confirmées pour l’instant.',
    )
  })
})

/** State 3 (D3 v206): a J5 run centralised at once, its demo value proposed. */
const STATE3: RunPreview = {
  ...DECEMBER,
  journeysOnly: true,
  early: true,
  lines: [LINE],
  unitsAsked: 50_000,
  // The estimate's NAV, one entered in BO-62: never the value proposed.
  nav: { date: '2026-11-30', value: '170.000000' },
  run: {
    id: 'run-1',
    fundId: FUND.id,
    centralisationDate: '2027-01-29',
    status: 'centralised',
    capRatioBp: null,
    capReason: null,
    capSetAt: null,
    centralisedBy: 'me',
    centralisedAt: '2026-12-08T10:31:00.000Z',
    navDate: null,
    demoNav: null,
    executedAt: null,
    executedBy: null,
  },
  execution: {
    navDate: '2026-12-08',
    navMissing: false,
    paymentBy: '2027-01-08',
    navValue: null,
    entered: null,
    demo: true,
    published: { date: '2026-11-24', value: '158.510000' },
  },
}

describe('BO-83, a guided journey’s requests (D3 v206 `BO-83-parcours-etats`)', () => {
  it('state 2: « Centraliser maintenant », with no choice of fund or date, nor a cap', async () => {
    read.preview.mockResolvedValue({
      ...DECEMBER,
      journeysOnly: true,
      lines: [LINE],
      unitsAsked: 50_000,
    })
    const run = await page('2026-12-08')
    expect(run.steps[1]?.head).toBe('Étape 2 : Centraliser maintenant, en cours')
    expect(run.go).toBe(
      'Pour la démonstration : la demande passe à « Centralisée » tout de suite et ne peut plus être retirée. Rien n’est payé à cette étape.Centraliser maintenant',
    )
    expect(run.button).toBe(true)
    expect(run.selects).toBe(0)
  })

  it('state 3: the demonstration NAV proposed with the last published, then the execution', async () => {
    read.preview.mockResolvedValue(STATE3)
    const run = await page('2026-12-08')
    // Step 1 done: the request came from the journey (D3 v206, states 2 to 5).
    expect([run.steps[0]?.cls, run.steps[0]?.summary]).toEqual([
      'iv-run__step is-done',
      '1 demande confirmée, venue d’un parcours guidé : Cliente Test, 50 parts. Parcours guidé',
    ])
    expect(run.steps[1]?.summary).toBe(
      'Centralisée maintenant pour la démonstration, le 08/12/2026 à 11:31, par vous : 1 demande, 50 parts. Le calendrier du fonds l’aurait centralisée le 29/01/2027. Exemple de démonstration',
    )
    expect(run.field).toBe('158,51')
    expect(run.go).toContain('Exécuter les rachats')
    // « Rachats à exécuter »: each line's amount at that value.
    expect(run.row).toEqual(['50', '7 925,50 €', 'Exécuté', '281'])
    expect(run.locked).toBe(false)
  })

  it('state 4: no published value, the field empty, the amount not computed, the button locked', async () => {
    read.preview.mockResolvedValue({
      ...STATE3,
      execution: { ...(STATE3.execution as NonNullable<RunPreview['execution']>), published: null },
    })
    const run = await page('2026-12-08')
    expect([run.field, run.row[1], run.locked]).toEqual(['', 'Non calculé', true])
  })
})
