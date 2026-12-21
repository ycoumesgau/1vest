// @vitest-environment happy-dom
// PAR-21 « Activité » (D2 v180 `PAR-25-rachats`, states 4 and 5, #739): the lines of a redemption
// the firm prepared, each with its fund and class then its reference, a link while the request
// has its card; who did it, and on whose behalf.
import { act, type ReactNode } from 'react'
import { createRoot, type Root } from 'react-dom/client'
import { afterEach, describe, expect, it, vi } from 'vitest'
import type { HolderLine } from '../../../../../lib/core'

const timeline = vi.hoisted(() => vi.fn(async (): Promise<HolderLine[]> => []))
const holder = vi.hoisted(() => ({
  value: {
    id: 'h-camille',
    type: 'person',
    person: { civility: 'Mme', firstNames: 'Camille', lastName: 'Vasseur' },
    organisation: null as { name: string } | null,
  },
}))
vi.mock('next/link', () => ({
  // « scroll={false} »: the panel opens over the page, which keeps its place (D2 v182).
  default: ({
    href,
    children,
    scroll,
    ...rest
  }: {
    href: string
    children: ReactNode
    scroll?: boolean
  }) => (
    <a href={href} data-scroll={scroll === false ? 'kept' : undefined} {...rest}>
      {children}
    </a>
  ),
}))
vi.mock('../../../../../lib/client', () => ({
  clientRecord: async () => ({ holder: holder.value, file: null, subscriptions: [], direct: [] }),
}))
vi.mock('../../../../../lib/core', () => ({ partner: { holderTimeline: timeline } }))
vi.mock('../../../../../lib/session', () => ({
  session: async () => ({ locale: 'fr', me: { user: { id: 'u-julien' } } }),
}))

const { ClientActivityTab } = await import('../../../../../components/client-tab/activite')

let root: Root | null = null
afterEach(() => {
  act(() => root?.unmount())
  root = null
})

const request = (id: string, status: string, reference: string | null, kind = 'units') => ({
  type: 'redemption_request' as const,
  id,
  reference,
  status,
  fund: { id: 'f-vce3', name: '1vest Capital Europe 3', shortName: 'VCE 3' },
  shareClass: { id: 'c-a', code: 'A', unitDecimals: 0 },
  kind,
  unitsScaled: kind === 'units' ? 50 : null,
})
const line = (
  id: string,
  action: string,
  subject: ReturnType<typeof request>,
  side: 'investor' | 'partner' | 'staff' | null,
  extra: Partial<HolderLine> = {},
): HolderLine => ({
  id,
  action,
  actorUserId: side ? `u-${side}` : null,
  actorName:
    side === 'partner' ? 'Julien Abadie' : side === 'investor' ? 'Camille Vasseur' : 'Inès Morel',
  actorSide: side,
  onBehalfOfHolderId: null,
  source: 'web',
  before: null,
  after: null,
  reason: null,
  occurredAt: `2026-11-${id.padStart(2, '0')}T10:00:00.000Z`,
  subject,
  ...extra,
})

async function render(lines: HolderLine[]) {
  timeline.mockResolvedValue(lines)
  const node = await ClientActivityTab({ id: 'h-camille' })
  document.body.innerHTML = '<div class="iv-app"></div>'
  root = createRoot(document.body.lastElementChild as HTMLElement)
  act(() => root?.render(node))
}

const rows = () =>
  [...document.querySelectorAll('tbody tr')].map((tr) =>
    [...tr.querySelectorAll('td')].map((td) =>
      (td.textContent ?? '').replace(/[\u00a0\u202f]/g, ' '),
    ),
  )

describe('PAR-21 « Activité », a redemption the firm prepared (D2 v180 4 and 5)', () => {
  it('labels each step with its fund and class, then its reference, as drawn', async () => {
    const open = request('r-7', 'requested', 'RACH-2026-00007')
    const gone = request('r-6', 'cancelled', 'RACH-2026-00006')
    const withdrawn = request('r-9', 'cancelled', null)
    await render([
      line('9', 'redemption.cancelled', withdrawn, 'partner', { before: { status: 'draft' } }),
      line('8', 'redemption.drafted', withdrawn, 'partner'),
      line('7', 'redemption.confirmed', open, 'investor'),
      line('6', 'redemption.prepared', open, 'partner'),
      line('5', 'redemption.drafted', open, 'partner'),
      line('4', 'redemption.cancelled', gone, 'investor', {
        before: { status: 'awaiting_confirmation' },
      }),
    ])
    expect(rows().map((r) => r.slice(1))).toEqual([
      ['Brouillon de rachat retiré, VCE 3, part A', 'Julien Abadie', 'Camille Vasseur'],
      ['Rachat préparé, VCE 3, part A', 'Julien Abadie', 'Camille Vasseur'],
      ['Rachat confirmé par la cliente, VCE 3, part A · RACH-2026-00007', 'Camille Vasseur', '—'],
      [
        'Rachat envoyé à la cliente pour confirmation, VCE 3, part A · RACH-2026-00007',
        'Julien Abadie',
        'Camille Vasseur',
      ],
      // « Rachat préparé » carries no reference: a draft has none (D2 v182).
      ['Rachat préparé, VCE 3, part A', 'Julien Abadie', 'Camille Vasseur'],
      ['Rachat annulé par la cliente, VCE 3, part A · RACH-2026-00006', 'Camille Vasseur', '—'],
    ])
    // The reference leads to the request's card while in progress; once ended, to its panel
    // over the tab, which keeps its place (D2 v182 `PAR-21-rachat-fin`).
    const links = [...document.querySelectorAll('tbody a')]
    expect(
      links.map((a) => [a.textContent, a.getAttribute('href'), a.getAttribute('data-scroll')]),
    ).toEqual([
      ['RACH-2026-00007', '/clients/h-camille#rachat-r-7', null],
      ['RACH-2026-00007', '/clients/h-camille#rachat-r-7', null],
      ['RACH-2026-00006', '?rachat=r-6', 'kept'],
    ])
  })

  it('gives the fund’s run to 1vest’s middle office, with the notice’s units and amount', async () => {
    const done = request('r-7', 'executed', 'RACH-2026-00007')
    const part = request('r-8', 'partly_executed', 'RACH-2026-00008')
    const byAmount = request('r-5', 'partly_executed', 'RACH-2026-00005', 'amount')
    const none = request('r-4', 'not_executed', 'RACH-2026-00004')
    await render([
      line('9', 'redemption.executed', done, null, {
        after: { status: 'executed', servedScaled: 50, paidAmount: 792_550 },
      }),
      line('8', 'redemption.partly_executed', part, 'staff', {
        after: { status: 'partly_executed', servedScaled: 40, paidAmount: 634_040 },
      }),
      line('7', 'redemption.partly_executed', byAmount, 'staff', {
        after: { status: 'partly_executed', servedScaled: 25, paidAmount: 396_275 },
      }),
      line('6', 'redemption.not_executed', none, 'staff'),
      line('5', 'redemption.centralised', done, null),
    ])
    expect(rows().map((r) => r.slice(1))).toEqual([
      [
        'Rachat exécuté, VCE 3, part A : 50 parts, 7 925,50 € · RACH-2026-00007',
        'Middle office de 1vest',
        '—',
      ],
      [
        'Rachat exécuté en partie, VCE 3, part A : 40 parts sur 50, 6 340,40 € · RACH-2026-00008',
        'Middle office de 1vest',
        '—',
      ],
      [
        'Rachat exécuté en partie, VCE 3, part A : 25 parts, 3 962,75 € · RACH-2026-00005',
        'Middle office de 1vest',
        '—',
      ],
      ['Rachat non exécuté, VCE 3, part A · RACH-2026-00004', 'Middle office de 1vest', '—'],
      ['Rachat centralisé, VCE 3, part A · RACH-2026-00007', 'Middle office de 1vest', '—'],
    ])
    // None of these requests has a card any more: each reference opens its panel.
    expect([...document.querySelectorAll('tbody a')].map((a) => a.getAttribute('href'))).toEqual([
      '?rachat=r-7',
      '?rachat=r-8',
      '?rachat=r-5',
      '?rachat=r-4',
      '?rachat=r-7',
    ])
  })

  it('reads « le client » by his title, « le représentant légal » for a company', async () => {
    const open = request('r-7', 'awaiting_confirmation', 'RACH-2026-00007')
    const lines = [
      line('7', 'redemption.confirmed', open, 'investor'),
      line('6', 'redemption.prepared', open, 'partner'),
    ]
    holder.value = { ...holder.value, person: { ...holder.value.person, civility: 'M.' } }
    await render(lines)
    expect(rows().map((r) => r[1]?.split(',')[0])).toEqual([
      'Rachat confirmé par le client',
      'Rachat envoyé au client pour confirmation',
    ])
    holder.value = {
      ...holder.value,
      type: 'legal_entity',
      person: null as never,
      organisation: { name: 'Santerre Participations SAS' },
    }
    await render(lines)
    expect(rows().map((r) => r[1]?.split(',')[0])).toEqual([
      'Rachat confirmé par le représentant légal',
      'Rachat envoyé au représentant légal pour confirmation',
    ])
  })
})
