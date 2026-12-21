// @vitest-environment happy-dom
// BO-80 « À envoyer » (D3 v145 `BO-80-a-envoyer`): the groups, the filters, « Simuler l'envoi »
// on what is still to send only, and a refused read said as such.
import { act, createElement as h, type ReactNode } from 'react'
import { createRoot, type Root } from 'react-dom/client'
import { afterEach, describe, expect, it, vi } from 'vitest'
import { formatsOf } from '../../../lib/formats'
import type { Outgoing } from '../../../lib/outgoing'

vi.mock('./send-actions', () => ({ sendOutgoing: async () => {} }))
vi.mock('next/link', () => ({
  default: ({ href, children, ...rest }: { href: string; children: ReactNode }) =>
    h('a', { href, ...rest }, children),
}))

const { OutgoingList } = await import('./outgoing')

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
const w = { ...formatsOf('fr'), me: null }
function render(props: Partial<Parameters<typeof OutgoingList>[0]> = {}) {
  document.body.innerHTML = '<div></div>'
  root = createRoot(document.body.firstElementChild as HTMLElement)
  act(() =>
    root?.render(
      h(OutgoingList, {
        sends: true,
        expected: [pay('a'), pay('b', { object: 'retro_statement', ...firm })],
        sent: [pay('c', { status: 'sent', sentAt: '2026-11-10T09:00:00.000Z' })],
        state: '',
        object: '',
        back: '/operations?sens=envoyer',
        w,
        ...props,
      }),
    ),
  )
}
const firm = {
  holder: null,
  event: null,
  fund: null,
  firm: { id: 'o-1', name: 'Brevandel Patrimoine' },
  statement: {
    id: 's-1',
    number: 'BRV-2026-T3',
    periodStart: '2026-07-01',
    periodEnd: '2026-09-30',
    approvedOn: '2026-11-05',
  },
}
const pay = (id: string, over: Partial<Outgoing> = {}): Outgoing => ({
  id,
  reference: id,
  object: 'distribution',
  status: 'expected',
  amount: 155_000,
  currency: 'EUR',
  dueDate: '2026-12-04',
  sentAt: null,
  sentBy: null,
  holder: { id: 'h-1', name: 'Camille Vasseur' },
  event: { id: 'e-1', kind: 'distribution', dueDate: '2026-12-04', example: true },
  fund: { id: 'f-1', name: 'Cap Innovation Patrimoine n°10', shortName: null },
  shareClass: { id: 'c-1', code: 'A' },
  subscription: null,
  firm: null,
  statement: null,
  ...over,
})
const groups = () =>
  [...document.querySelectorAll('th[scope="colgroup"]')].map((g) => g.textContent)
const sends = () => document.querySelectorAll('input[name="payment"]')

describe('BO-80 « À envoyer »', () => {
  it('« À envoyer » then « Envoyés », « Simuler l’envoi » on each one still to send', () => {
    render()
    expect(groups()).toEqual(['À envoyer', 'Envoyés'])
    expect([...sends()].map((i) => (i as HTMLInputElement).value)).toEqual(['a', 'b'])
    expect(document.body.textContent?.includes('À envoyer (2)')).toBe(true)
  })

  it('offers « Simuler l’envoi » to the middle office only: another role is refused it (#897)', () => {
    render({ sends: false })
    expect(groups()).toEqual(['À envoyer', 'Envoyés'])
    expect(sends().length).toBe(0)
  })

  it('keeps one group, or one kind of payment', () => {
    render({ state: 'sent' })
    expect(groups()).toEqual(['Envoyés'])
    expect(sends().length).toBe(0)
    act(() => root?.unmount())
    render({ object: 'retro_statement' })
    expect(groups()).toEqual(['À envoyer'])
    expect([...sends()].map((i) => (i as HTMLInputElement).value)).toEqual(['b'])
  })

  it('says when nothing matches, and when the list cannot be read', () => {
    render({ expected: [], sent: [] })
    expect(document.body.textContent?.includes('Aucun paiement à envoyer pour ces filtres.')).toBe(
      true,
    )
    act(() => root?.unmount())
    render({ sent: null })
    expect(document.body.textContent?.includes('ne peuvent pas être lus pour le moment')).toBe(true)
  })

  it('a refund: « Remboursement du trop-perçu », its order the link, then its fund and class', () => {
    render({
      expected: [],
      sent: [
        pay('r', {
          object: 'refund',
          status: 'sent',
          sentAt: '2026-11-12T09:00:00.000Z',
          event: null,
          fund: { id: 'f-3', name: '1vest Capital Europe 3', shortName: null },
          shareClass: { id: 'c-3', code: 'A' },
          subscription: { id: 's-39', reference: 'SOUS-2026-00039' },
        }),
      ],
    })
    const cell = document.querySelectorAll('tbody tr td')[1]
    const link = cell?.querySelector('.bo-sub a')
    expect(link?.getAttribute('href')).toBe('/souscriptions/s-39')
    expect(link?.textContent).toBe('Souscription SOUS-2026-00039')
    expect(cell?.querySelector('.bo-sub')?.textContent).toBe(
      'Souscription SOUS-2026-00039, 1vest Capital Europe 3, part A',
    )
    // The label is no link of its own.
    expect(cell?.querySelectorAll('a').length).toBe(1)
  })
})
