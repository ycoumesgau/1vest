// MonthCalendar on the adviser's side (D0 v107, #488): an entry per day, kind and fund that
// counts its clients, the summary line under the head, the end text; without them, unchanged.
import { act, type ReactNode } from 'react'
import { createRoot, type Root } from 'react-dom/client'
import { afterEach, describe, expect, it, vi } from 'vitest'
import { MonthCalendar, type MonthEvent } from './business/month'

declare global {
  var IS_REACT_ACT_ENVIRONMENT: boolean
}
globalThis.IS_REACT_ACT_ENVIRONMENT = true

let root: Root | undefined
afterEach(() => {
  act(() => root?.unmount())
  root = undefined
})
function mount(node: ReactNode) {
  document.body.innerHTML = '<div></div>'
  root = createRoot(document.body.firstElementChild as HTMLElement)
  act(() => root?.render(node))
}
const q = <T extends Element = HTMLElement>(selector: string) =>
  document.querySelector<T>(selector) as T
const all = (selector: string) => [...document.querySelectorAll<HTMLElement>(selector)]
const nbsp = (value: string | null | undefined) => (value ?? '').replace(/[\u00a0\u202f]/g, ' ')

const row = (id: string, date: string, client: string, amount: string): MonthEvent => ({
  id,
  date,
  kind: 'Distribution',
  subject: `${client} · Cap Innovation 2018`,
  status: { tone: 'info', label: 'À recevoir' },
  amount,
  href: `/clients/${id}`,
})
const rows = [
  row('a', '2026-12-15', 'Camille Vasseur', '3 700,00 €'),
  row('b', '2026-12-15', 'Léonie Barthès', '2 400,00 €'),
  row('c', '2026-12-18', 'Hugo Castagné', '1 550,00 €'),
]
const entries = [
  {
    id: 'e1',
    date: '2026-12-15',
    kind: 'Distribution',
    subject: 'Cap Innovation 2018',
    status: { tone: 'info' as const, label: 'À recevoir' },
    amount: '6 100,00 €',
    count: 2,
    clients: '2 clients : Camille Vasseur 3 700,00 €, Léonie Barthès 2 400,00 €',
  },
  {
    id: 'e2',
    date: '2026-12-18',
    kind: 'Distribution',
    subject: 'Cap Innovation 2018',
    status: { tone: 'info' as const, label: 'À recevoir' },
    amount: '1 550,00 €',
    href: '/clients/c',
    count: 1,
    clients: '1 client : Hugo Castagné 1 550,00 €',
  },
]

describe('MonthCalendar, the adviser’s side (D0 v107)', () => {
  it('one entry per day, kind and fund, its clients counted; the rows one per client', () => {
    mount(
      <MonthCalendar
        month="2026-12"
        today="2026-11-27"
        events={rows}
        entries={entries}
        onMonth={vi.fn()}
      />,
    )
    const cells = all('.iv-month__event')
    expect(cells.length).toBe(2)
    expect(cells.every((c) => c.classList.contains('iv-month__event--count'))).toBe(true)
    const count = cells[0]?.querySelector('.iv-month__count') as HTMLElement
    expect(count.getAttribute('aria-hidden')).toBe('true')
    expect(count.textContent).toBe('2')
    expect(count.querySelector('.iv-i') !== null).toBe(true)
    // Read whole: the kind, the sum, the fund, the clients each with an amount, the date.
    expect(nbsp(cells[0]?.querySelector('.iv-sr')?.textContent)).toBe(
      'Distribution, 6 100,00 €, Cap Innovation 2018, 2 clients : Camille Vasseur 3 700,00 €, Léonie Barthès 2 400,00 €, 15 décembre 2026',
    )
    // Two clients lead to their rows; one client, to his.
    const day = cells[0]?.closest('td')?.querySelector('a.iv-month__day') as HTMLAnchorElement
    expect(cells[0]?.getAttribute('href')).toBe(day.getAttribute('href'))
    expect(cells[1]?.getAttribute('href')).toBe('/clients/c')
    // The day's number adds its clients.
    expect(nbsp(day.querySelector('.iv-sr')?.textContent)).toBe(' décembre, 1 échéance, 2 clients')
    // The rows stay one per client, without a count.
    expect(all('.iv-events .iv-event').length).toBe(3)
    expect(document.querySelectorAll('.iv-events .iv-month__count').length).toBe(0)
  })

  it('the day counts each client once', () => {
    const one = (id: string, date: string, kind: string) => ({
      id,
      date,
      kind,
      subject: 'Cap Innovation 2018',
      status: { tone: 'info' as const, label: 'À recevoir' },
      amount: '100,00 €',
      href: '/clients/c',
      count: 1,
      holders: ['h-camille'],
      clients: '1 client : Camille Vasseur 100,00 €',
    })
    mount(
      <MonthCalendar
        month="2026-12"
        today="2026-11-27"
        events={rows}
        entries={[
          one('x', '2026-12-15', 'Distribution'),
          one('y', '2026-12-15', 'Appel de fonds'),
          one('z', '2027-01-05', 'Distribution'),
        ]}
        onMonth={vi.fn()}
      />,
    )
    expect(all('.iv-month__event').length).toBe(2)
    const day = q('a.iv-month__day')
    expect(nbsp(day.querySelector('.iv-sr')?.textContent)).toBe(' décembre, 2 échéances, 1 client')
  })

  it('the summary under the head; the end text when no date follows, the next one otherwise', () => {
    const summary = 'En décembre 2026 : 7 650,00 € à recevoir · 0,00 € à verser'
    const end = 'Aucune autre échéance annoncée pour vos clients d’ici au 28/02/2027.'
    mount(
      <MonthCalendar
        month="2026-12"
        today="2026-11-27"
        events={rows}
        summary={summary}
        end={end}
        onMonth={vi.fn()}
      />,
    )
    const line = q('p.iv-month__summary')
    expect(line.textContent).toBe(summary)
    expect(line.previousElementSibling?.classList.contains('iv-month__head')).toBe(true)
    expect(q('p.iv-month__next.iv-month__end').textContent).toBe(end)
    act(() =>
      root?.render(
        <MonthCalendar
          month="2026-12"
          today="2026-11-27"
          events={rows}
          summary={summary}
          end={end}
          next="2027-01-15"
          onMonth={vi.fn()}
        />,
      ),
    )
    expect(document.querySelector('.iv-month__end')).toBeNull()
    expect(nbsp(q('.iv-month__next').textContent)).toBe(
      'Échéance suivante : le 15 janvier 2027. Voir janvier 2027',
    )
  })

  it('without them, the investor’s calendar: one entry per row, no count, no summary', () => {
    mount(<MonthCalendar month="2026-12" today="2026-11-27" events={rows} onMonth={vi.fn()} />)
    expect(all('.iv-month__event').length).toBe(3)
    expect(
      document.querySelector('.iv-month__count, .iv-month__summary, .iv-month__end'),
    ).toBeNull()
    expect(all('.iv-month__event').every((c) => c.className === 'iv-month__event')).toBe(true)
    expect(nbsp(q('a.iv-month__day .iv-sr').textContent)).toBe(' décembre, 2 échéances')
  })
})
