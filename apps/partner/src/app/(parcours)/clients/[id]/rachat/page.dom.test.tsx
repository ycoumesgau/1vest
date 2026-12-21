// @vitest-environment happy-dom
// PAR-21 « Préparer un rachat », D2 v166 `PAR-21-rachat-suite` 8 bis: the units the firm's other
// requests already hold, by their references, and what is left for this one.
import { t } from '@1vest/i18n'
import { act, type ReactNode } from 'react'
import { createRoot, type Root } from 'react-dom/client'
import { afterEach, describe, expect, it, vi } from 'vitest'

const terms = vi.hoisted(() => ({
  inRequests: [] as unknown[],
  availableScaled: 331_000,
  lines: [] as unknown[],
  asked: [] as unknown[][],
}))
vi.mock('@1vest/portal/redemptions/server', () => ({
  redemptionCalls: () => ({
    list: async () => terms.lines,
    detail: async () => null,
    terms: async (...args: unknown[]) => {
      terms.asked.push(args)
      return {
        origin: 'firm',
        open: true,
        fund: { name: '1vest Capital Europe 3', shortName: 'VCE 3' },
        shareClass: {
          id: 'c-a',
          code: 'A',
          isin: null,
          unitDecimals: 3,
          rounding: 'down',
        },
        heldScaled: 331_000,
        availableScaled: terms.availableScaled,
        inRequests: terms.inRequests,
        nav: { date: '2026-11-13', value: '158.510000' },
        availableValue: 0,
        positionValue: 5_246_681,
        recentUnits: false,
        capBp: null,
        dates: {
          lastDay: '2026-12-31',
          centralisation: '2027-01-29',
          cutOffAt: '2027-01-29T16:00:00.000Z',
        },
        account: null,
      }
    },
  }),
}))
vi.mock('./actions', () => ({
  saveRedemptionDraft: vi.fn(),
  sendRedemptionDraft: vi.fn(),
}))
vi.mock('next/navigation', () => ({
  useRouter: () => ({ push: vi.fn(), replace: vi.fn(), refresh: vi.fn() }),
  usePathname: () => '/clients/h-albane/rachat',
  useSearchParams: () => new URLSearchParams(),
  notFound: () => {
    throw new Error('not found')
  },
  redirect: (to: string) => {
    throw new Error(`redirect ${to}`)
  },
}))
vi.mock('next/link', () => ({
  default: ({ href, children, ...rest }: { href: string; children: ReactNode }) => (
    <a href={href} {...rest}>
      {children}
    </a>
  ),
}))
vi.mock('../../../../../lib/client', async (real) => ({
  ...(await real<typeof import('../../../../../lib/client')>()),
  clientRecord: async () => ({
    holder: {
      id: 'h-albane',
      type: 'person',
      person: { civility: 'Mme', firstNames: 'Albane', lastName: 'Ravier' },
      organisation: null,
      referent: { id: 'u-julien', name: 'Julien Abadie' },
    },
    file: null,
    subscriptions: [],
    direct: [],
  }),
}))
vi.mock('../../../../../lib/session', () => ({
  session: async () => ({ me: { user: { id: 'u-julien' } }, locale: 'fr' }),
}))

const { default: PrepareRedemption } = await import('./page')

declare global {
  var IS_REACT_ACT_ENVIRONMENT: boolean
}
globalThis.IS_REACT_ACT_ENVIRONMENT = true

let root: Root | null = null
afterEach(() => {
  act(() => root?.unmount())
  root = null
  document.body.innerHTML = ''
})

async function render() {
  const page = await PrepareRedemption({
    params: Promise.resolve({ id: 'h-albane' }),
    searchParams: Promise.resolve({ part: 'c-a' }),
  })
  const host = document.createElement('div')
  document.body.append(host)
  root = createRoot(host)
  await act(async () => root?.render(page))
  return host
}

const plain = (text: string | null | undefined) => (text ?? '').replace(/\s/g, ' ')
const row = (host: HTMLElement, label: string) =>
  [...host.querySelectorAll('dt')].find((dt) => plain(dt.textContent) === plain(label))
    ?.nextElementSibling

describe('PAR-21, the units already in a request (D2 v166 8 bis)', () => {
  it('lists them by reference, then what is left; the position’s value goes', async () => {
    terms.inRequests = [
      { id: 'r1', reference: 'RACH-2026-00007', status: 'requested', unitsScaled: 50_000 },
      { id: 'r2', reference: 'RACH-2026-00011', status: 'draft', unitsScaled: 30_000 },
    ]
    terms.availableScaled = 251_000
    const host = await render()
    const held = row(host, t('partner.rach.side.inrequests', 'fr'))
    // Bare numbers, as D2 v166 draws them (« 50 », « 281 »).
    expect(plain(held?.firstChild?.firstChild?.textContent)).toBe('80')
    expect(plain(held?.textContent)).toContain('RACH-2026-00007, confirmée')
    expect(plain(held?.textContent)).toContain('RACH-2026-00011, brouillon')
    expect(plain(row(host, t('partner.rach.side.available', 'fr'))?.textContent)).toBe('251')
    expect(row(host, t('partner.rach.side.value', 'fr'))).toBe(undefined)
    const note = [...host.querySelectorAll('.iv-note')].map((n) => plain(n.textContent))
    expect(note.some((n) => n.includes('RACH-2026-00007, RACH-2026-00011'))).toBe(true)
  })

  it('says nothing of them when no other request holds units', async () => {
    terms.inRequests = []
    terms.availableScaled = 331_000
    const host = await render()
    expect(row(host, t('partner.rach.side.inrequests', 'fr'))).toBe(undefined)
    expect(row(host, t('partner.rach.side.available', 'fr'))).toBe(undefined)
    expect(row(host, t('partner.rach.side.value', 'fr'))).not.toBe(undefined)
  })

  it('takes up the firm’s draft of the class as its own, and names another one with no reference', async () => {
    terms.lines = [
      { id: 'd-1', status: 'draft', shareClass: { id: 'c-a' } },
      { id: 'd-2', status: 'draft', shareClass: { id: 'c-b' } },
    ]
    terms.asked = []
    terms.inRequests = [{ id: 'd-3', reference: null, status: 'draft', unitsScaled: 30_000 }]
    terms.availableScaled = 301_000
    const host = await render()
    // Its units are its own to ask (D2 v166 8 bis): `core` is told which draft is taken up.
    expect(terms.asked).toEqual([['h-albane', 'c-a', 'd-1']])
    const held = row(host, t('partner.rach.side.inrequests', 'fr'))
    expect(plain(held?.textContent)).toContain('Un autre brouillon')
    const note = [...host.querySelectorAll('.iv-note')].map((n) => plain(n.textContent))
    expect(note.some((n) => n.includes('(un autre brouillon)'))).toBe(true)
    terms.lines = []
  })
})
