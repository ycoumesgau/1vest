// @vitest-environment happy-dom
// PAR-32 (D2 v116): the page reads the order's timeline and, while a change the client asked is
// open, heads the step with the thread and locks « Attester avec un code » (state 5).
import { act, type ReactNode } from 'react'
import { createRoot, type Root } from 'react-dom/client'
import { afterEach, describe, expect, it, vi } from 'vitest'

const timeline = vi.hoisted(() => vi.fn())
vi.mock('next/navigation', () => ({
  useRouter: () => ({ push: vi.fn() }),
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
vi.mock('../../../../../lib/core', () => ({ partner: { timeline } }))
vi.mock('../../../../../lib/session', () => ({
  session: async () => ({
    me: {
      user: { displayName: 'Julien Abadie' },
      firms: [
        // The order's firm is the second: the statement names it, not the first.
        { adviserFirmId: 'f-other', name: 'Autre Cabinet', legal: null },
        {
          adviserFirmId: 'f-helianthe',
          name: 'Hélianthe Patrimoine',
          legal: {
            regulatoryStatus: 'Conseiller en investissements participatifs',
            regulatoryNumber: '00 000 000',
            professionalAssociation: null,
          },
        },
      ],
    },
    locale: 'fr',
  }),
}))
vi.mock('../../../../../lib/order', () => ({
  orderOf: async () => ({
    sub: {
      id: 'o1',
      status: 'awaiting_adviser',
      actions: ['attest', 'send_back', 'cancel'],
      fundId: 'f1',
      shareClassId: null,
      amount: 2_000_000,
      entryFeeBp: 250,
    },
    holder: { id: 'h1', referent: null, adviserFirmId: 'f-helianthe' },
    file: null,
    name: 'Léonie Barthès',
    female: true,
    index: new Map(),
  }),
}))
vi.mock('../../../../../components/journey-banner', () => ({ JourneyBanner: () => null }))
vi.mock('../../actions', () => ({ attestOrder: async () => null, sendBack: async () => null }))

const { default: Attestation } = await import('./page')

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
async function render() {
  const node = await Attestation({ params: Promise.resolve({ id: 'o1' }) })
  document.body.innerHTML = '<div class="iv-app"></div>'
  root = createRoot(document.body.lastElementChild as HTMLElement)
  act(() => root?.render(node))
}
const count = () => document.querySelector('.iv-journey__foot .iv-actionbar__count')?.textContent

describe('PAR-32: the attestation page and the change the client asked', () => {
  it('locks the attestation under the thread while the request is open', async () => {
    timeline.mockResolvedValue([
      {
        id: 'a',
        action: 'subscription.ask_change',
        actorName: 'Léonie Barthès',
        before: { status: 'awaiting_signature' },
        after: { status: 'awaiting_adviser' },
        reason: 'Nous avions parlé de 2 %.',
        occurredAt: '2026-11-24T17:12:00.000Z',
      },
    ])
    await render()
    expect(document.querySelector('.iv-thread__title')?.textContent).toBe(
      'Modification demandée par Léonie Barthès',
    )
    expect(count()).toBe('Répondez d’abord à la demande de Léonie Barthès')
    expect(document.querySelector('.iv-journey__next')?.getAttribute('aria-disabled')).toBe('true')
    expect(document.body.textContent?.includes('Modification demandée le 24/11/2026')).toBe(true)
  })

  it('leaves the attestation open when no request is', async () => {
    timeline.mockResolvedValue([])
    await render()
    expect(Boolean(document.querySelector('.iv-thread'))).toBe(false)
    expect(count()?.startsWith('Encore')).toBe(true)
    expect(document.body.textContent?.includes('Modification demandée le')).toBe(false)
  })

  it('prints the firm’s legal line at the attestation’s foot, as the partner footer does (#346)', async () => {
    timeline.mockResolvedValue([])
    await render()
    expect(
      document.body.textContent?.includes(
        'Hélianthe Patrimoine, Conseiller en investissements participatifs, immatriculé à l’ORIAS sous le n° 00 000 000.',
      ),
    ).toBe(true)
    // PAR-32 rule 2: « Statut » is the firm's own, not the drawn default.
    expect(
      document.body.textContent?.includes('Conseiller en investissements financiers (CIF)'),
    ).toBe(false)
  })
})
