// The pieces of D0 v49 to v51 in a DOM (happy-dom): the month calendar, the code to read, the
// list of sections, the reading of links, a recent document, read against D0's previews.
import { readFileSync } from 'node:fs'
import { join } from 'node:path'
import { act, type ReactNode, useState } from 'react'
import { createRoot, type Root } from 'react-dom/client'
import { afterEach, describe, expect, it, vi } from 'vitest'
import { Code, CodeBlock, Routes } from './app/code'
import { PageColumns } from './app/columns'
import { DocumentRow } from './app/content'
import { SidePanel, Toast, Toasts } from './app/feedback'
import { NextEvents } from './business/calendar'
import { OwnershipGraph } from './business/institutional'
import { MonthCalendar, type MonthEvent } from './business/month'
import { PerformanceFigure } from './business/performance'
import { RunFacts } from './business/run'
import { monthWeeks } from './helpers'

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
const nbsp = (value: string | null | undefined) => (value ?? '').replace(/[  ]/g, ' ')

/** A calendar whose month moves with its buttons; December leads to a month with no date after. */
function Later() {
  const [month, setMonth] = useState('2026-12')
  return (
    <MonthCalendar
      month={month}
      today="2026-11-27"
      events={[]}
      next={month === '2026-12' ? '2027-03-12' : undefined}
      onMonth={setMonth}
    />
  )
}

/** A calendar whose month moves with its buttons. */
function Shown() {
  const [month, setMonth] = useState('2027-02')
  return <MonthCalendar month={month} today="2026-11-27" events={[]} onMonth={setMonth} />
}

describe('MonthCalendar (D0 v50 and v51)', () => {
  const event = (id: string, date: string, more: Partial<MonthEvent> = {}): MonthEvent => ({
    id,
    date,
    kind: 'Distribution',
    subject: 'Cap Innovation 2018',
    status: { tone: 'info', label: 'À recevoir' },
    amount: '1 840,00 €',
    href: `#${id}`,
    ...more,
  })
  const december = [
    event('a', '2026-12-18', { demo: true }),
    event('b', '2026-12-31', {
      kind: 'Rachat : centralisation',
      short: 'Rachat',
      subject: '1vest Capital Europe 3',
      amount: '12,5 parts',
      toConfirm: true,
    }),
  ]

  it('weeks from Monday: December 2026 opens on Monday 30 November and ends on Sunday 3 January', () => {
    const weeks = monthWeeks('2026-12')
    expect(weeks).toHaveLength(5)
    expect(weeks[0]?.[0]).toEqual({ date: '2026-11-30', day: 30, out: true })
    expect(weeks[0]?.[1]).toEqual({ date: '2026-12-01', day: 1, out: false })
    expect(weeks[4]?.[6]).toEqual({ date: '2027-01-03', day: 3, out: true })
    // February 2027 starts on a Monday and holds four weeks exactly.
    expect(monthWeeks('2027-02')).toHaveLength(4)
  })

  it('the head: the month as title, announced; the month buttons name where they lead', () => {
    const onMonth = vi.fn()
    mount(<MonthCalendar month="2026-12" today="2026-11-27" events={december} onMonth={onMonth} />)
    const section = q('section.iv-month')
    const title = q('h2.iv-month__title')
    expect(section.getAttribute('aria-labelledby')).toBe(title.id)
    expect([title.textContent, title.getAttribute('aria-live')]).toEqual([
      'Décembre 2026',
      'polite',
    ])
    const buttons = all('.iv-month__nav button')
    expect(buttons.map((b) => b.getAttribute('aria-label') ?? b.textContent)).toEqual([
      'Aujourd’hui',
      'Mois précédent, novembre 2026',
      'Mois suivant, janvier 2027',
    ])
    expect(all('.iv-month__nav .iv-iconbtn--outline')).toHaveLength(2)
    act(() => buttons[0]?.click())
    act(() => buttons[2]?.click())
    expect(onMonth.mock.calls).toEqual([['2026-11'], ['2027-01']])
    // In the current month, no « Aujourd'hui ».
    act(() =>
      root?.render(
        <MonthCalendar month="2026-11" today="2026-11-27" events={[]} onMonth={onMonth} />,
      ),
    )
    expect(all('.iv-month__nav button')).toHaveLength(2)
  })

  it('« Aujourd’hui » goes with the month it leaves: the focus goes to the title first', () => {
    mount(<Shown />)
    const today = q<HTMLButtonElement>('.iv-month__nav .iv-button')
    today.focus()
    act(() => today.click())
    expect(q('.iv-month__title').textContent).toBe('Novembre 2026')
    expect(document.activeElement).toBe(q('.iv-month__title'))
    expect(q('.iv-month__title').getAttribute('tabindex')).toBe('-1')
  })

  it('« Voir … » goes with the month it leads to: the focus goes to the title first', () => {
    mount(<Later />)
    const see = q<HTMLAnchorElement>('.iv-month__next a')
    see.focus()
    act(() => see.click())
    expect(q('.iv-month__title').textContent).toBe('Mars 2027')
    expect(document.querySelector('.iv-month__next')).toBeNull()
    expect(document.activeElement).toBe(q('.iv-month__title'))
  })

  it('a date-time falls on its day in Paris, in the grid and in the rows; level 3', () => {
    mount(
      <MonthCalendar
        month="2026-12"
        today="2026-11-27"
        level={3}
        events={[event('late', '2026-12-30T23:30:00Z')]}
        onMonth={() => undefined}
      />,
    )
    // 23:30 UTC on 30 December is 00:30 on the 31st in Paris.
    const day = q<HTMLAnchorElement>('a.iv-month__day')
    expect(nbsp(day.textContent)).toBe('31 décembre, 1 échéance')
    expect(day.getAttribute('href')?.endsWith('-2026-12-31')).toBe(true)
    expect(document.getElementById(day.getAttribute('href')?.slice(1) ?? '')?.tagName).toBe('LI')
    expect(q('.iv-month__list time').getAttribute('datetime')).toBe('2026-12-31')
    expect(nbsp(q('a.iv-month__event').textContent).endsWith('31 décembre 2026')).toBe(true)
    expect([q('h3.iv-month__title').id !== '', q('h4.iv-month__listtitle').textContent]).toEqual([
      true,
      'Échéances de décembre 2026',
    ])
  })

  it('the grid: a caption, seven heads from Monday, the days out greyed, today in words', () => {
    mount(
      <MonthCalendar month="2026-11" today="2026-11-27" events={[]} onMonth={() => undefined} />,
    )
    expect(q('table.iv-month__grid > caption.iv-sr').textContent).toBe(
      'Calendrier de novembre 2026',
    )
    const heads = all('thead th')
    expect(heads.map((th) => th.getAttribute('scope'))).toEqual(Array(7).fill('col'))
    expect(heads[0]?.querySelector('[aria-hidden="true"]')?.textContent).toBe('lun.')
    expect(heads[0]?.querySelector('.iv-sr')?.textContent).toBe('lundi')
    expect(heads[6]?.querySelector('.iv-sr')?.textContent).toBe('dimanche')
    const cells = all('tbody td')
    expect(cells[0]?.className).toBe('is-out')
    expect(cells[0]?.textContent).toBe('26')
    const today = q('td[aria-current="date"]')
    expect(today.querySelector('span.iv-month__day')?.textContent).toBe('Aujourd’hui, 27')
    expect(today.querySelector('.iv-sr')?.textContent).toBe('Aujourd’hui, ')
  })

  it('a day with dates: its number leads to its rows and says their count; each date in full', () => {
    mount(
      <MonthCalendar
        month="2026-12"
        today="2026-11-27"
        events={december}
        onMonth={() => undefined}
      />,
    )
    const day = q<HTMLAnchorElement>('a.iv-month__day')
    // The number shown, then the month and the count read (D0: « 18 décembre, 1 échéance »).
    expect(nbsp(day.textContent)).toBe('18 décembre, 1 échéance')
    const target = day.getAttribute('href')?.slice(1) ?? ''
    const row = document.getElementById(target) as HTMLElement
    expect(row.tagName).toBe('LI')
    expect(row.parentElement?.className).toBe('iv-events')
    expect(row.querySelector('.iv-event__link')?.getAttribute('href')).toBe('#a')
    const [first, second] = all('a.iv-month__event')
    expect(first?.getAttribute('href')).toBe('#a')
    expect(first?.querySelector('b')?.textContent).toBe('Distribution')
    // The words drawn are hidden from a reader, which reads the whole name instead.
    expect(
      all('a.iv-month__event > :not(.iv-sr)').every(
        (n) => n.getAttribute('aria-hidden') === 'true',
      ),
    ).toBe(true)
    expect(nbsp(first?.querySelector('.iv-sr')?.textContent)).toBe(
      'Distribution, 1 840,00 €, Cap Innovation 2018, 18 décembre 2026',
    )
    // The cell takes the short words; the name read and the row keep the whole ones.
    expect(second?.querySelector('b')?.textContent).toBe('Rachat')
    expect(second?.querySelector('span:not(.iv-sr)')?.textContent).toBe('12,5 parts')
    expect(nbsp(second?.querySelector('.iv-sr')?.textContent)).toBe(
      'Rachat : centralisation, 12,5 parts, 1vest Capital Europe 3, 31 décembre 2026',
    )
    expect(nbsp(all('.iv-event__link')[1]?.textContent)).toContain('Rachat : centralisation')
    // The mention stays in the row, never in the cell.
    expect(document.querySelector('.iv-month__grid .iv-demotag')).toBeNull()
    expect(all('.iv-month__list .iv-demotag')).toHaveLength(1)
    // A day out of the month holds nothing.
    expect(all('td.is-out a, td.is-out ul')).toHaveLength(0)
  })

  it('a day of a neighbouring month holds nothing; a date without an amount is « À confirmer »', () => {
    mount(
      <MonthCalendar
        month="2026-12"
        today="2026-11-27"
        events={[
          event('c', '2026-12-04', { amount: undefined, toConfirm: true }),
          event('d', '2027-01-02'),
        ]}
        onMonth={() => undefined}
      />,
    )
    const out = all('td.is-out').at(-2) as HTMLElement
    expect(out.querySelector('.iv-month__day')?.textContent).toBe('2')
    expect(out.querySelector('a, ul')).toBeNull()
    expect(nbsp(q('.iv-month__event span')?.textContent)).toBe('À confirmer')
    expect(nbsp(q('.iv-month__event .iv-sr')?.textContent)).toBe(
      'Distribution, Montant à confirmer, Cap Innovation 2018, 4 décembre 2026',
    )
    // Under the grid, only the month's own dates.
    expect(all('.iv-month__list .iv-event__link').map((a) => a.getAttribute('href'))).toEqual([
      '#c',
    ])
    // Today on a neighbouring month's day is not marked there.
    act(() =>
      root?.render(
        <MonthCalendar month="2026-12" today="2026-11-30" events={[]} onMonth={() => undefined} />,
      ),
    )
    expect(document.querySelector('[aria-current]')).toBeNull()
    expect(all('.iv-month__grid .iv-sr').some((n) => n.textContent === 'Aujourd’hui, ')).toBe(false)
    // A month of dates all in another month says it has none.
    act(() =>
      root?.render(
        <MonthCalendar
          month="2026-12"
          today="2026-11-27"
          events={[event('d', '2027-01-02')]}
          onMonth={() => undefined}
        />,
      ),
    )
    expect(q('p.iv-month__empty').textContent).toBe('Aucune échéance annoncée en décembre 2026.')
  })

  it('past three dates a cell shows two and « 2 autres », which leads to the day’s rows', () => {
    const four = ['p', 'q', 'r', 's'].map((id) => event(id, '2026-12-15'))
    mount(
      <MonthCalendar month="2026-12" today="2026-11-27" events={four} onMonth={() => undefined} />,
    )
    expect(all('a.iv-month__event')).toHaveLength(2)
    const more = q<HTMLAnchorElement>('a.iv-month__more')
    expect(nbsp(more.textContent)).toBe('2 autres échéances le 15 décembre 2026')
    expect(more.getAttribute('href')).toBe(q('a.iv-month__day').getAttribute('href'))
    expect(nbsp(q('a.iv-month__day').textContent)).toBe('15 décembre, 4 échéances')
    // Only the day's first row holds the id.
    expect(all('.iv-month__list li[id]')).toHaveLength(1)
    // Three dates: all three in the cell, no « autres ».
    act(() =>
      root?.render(
        <MonthCalendar
          month="2026-12"
          today="2026-11-27"
          events={four.slice(0, 3)}
          onMonth={() => undefined}
        />,
      ),
    )
    expect(all('a.iv-month__event')).toHaveLength(3)
    expect(document.querySelector('.iv-month__more')).toBeNull()
  })

  it('under the grid: the rows titled by the month; empty, a sentence; then the next date', () => {
    const onMonth = vi.fn()
    mount(
      <MonthCalendar
        month="2026-12"
        today="2026-11-27"
        events={december}
        next="2027-01-15"
        onMonth={onMonth}
      />,
    )
    expect(q('h3.iv-month__listtitle').textContent).toBe('Échéances de décembre 2026')
    expect(q('ul.iv-events').getAttribute('aria-label')).toBe('Échéances de décembre 2026')
    expect(nbsp(q('.iv-month__next').textContent)).toBe(
      'Échéance suivante : le 15 janvier 2027. Voir janvier 2027',
    )
    // A link as D0 draws it, to the calendar's title; the page does not jump.
    const see = q<HTMLAnchorElement>('.iv-month__next a.iv-link')
    expect(see.getAttribute('href')).toBe(`#${q('.iv-month__title').id}`)
    const click = new MouseEvent('click', { bubbles: true, cancelable: true })
    act(() => {
      see.dispatchEvent(click)
    })
    expect(click.defaultPrevented).toBe(true)
    expect(onMonth).toHaveBeenCalledWith('2027-01')
    // A date-time falls on its day in Paris: 23:30 UTC on 31 January is 1 February.
    act(() =>
      root?.render(
        <MonthCalendar
          month="2026-12"
          today="2026-11-27"
          events={december}
          next="2027-01-31T23:30:00Z"
          onMonth={onMonth}
        />,
      ),
    )
    expect(nbsp(q('.iv-month__next').textContent)).toBe(
      'Échéance suivante : le 1 février 2027. Voir février 2027',
    )
    act(() => q('.iv-month__next a').click())
    expect(onMonth).toHaveBeenLastCalledWith('2027-02')
    act(() =>
      root?.render(
        <MonthCalendar month="2027-04" today="2026-11-27" events={[]} onMonth={onMonth} />,
      ),
    )
    expect(q('.iv-month__listtitle').textContent).toBe('Échéances d’avril 2027')
    expect(q('p.iv-month__empty').textContent).toBe('Aucune échéance annoncée en avril 2027.')
    expect(document.querySelector('.iv-events')).toBeNull()
    expect(document.querySelector('.iv-month__next')).toBeNull()
  })
})

describe('CodeBlock, Routes and Code (D0 v49)', () => {
  it('a block with a title: a figure, its head, « Copier » named in full, a focusable region', async () => {
    const writeText = vi.fn(() => Promise.resolve())
    Object.defineProperty(navigator, 'clipboard', { value: { writeText }, configurable: true })
    const copied = vi.fn()
    mount(<CodeBlock title="Réponse 200" code={'{ "id": 1 }'} onCopied={copied} />)
    const head = q('figure.iv-codeblock > figcaption.iv-codeblock__head')
    const name = head.querySelector('span') as HTMLElement
    expect(name.textContent).toBe('Réponse 200')
    const button = head.querySelector('button') as HTMLButtonElement
    expect(nbsp(button.textContent)).toBe('Copier le code : Réponse 200')
    const pre = q('figure > pre.iv-pre')
    expect([pre.getAttribute('role'), pre.getAttribute('tabindex')]).toEqual(['region', '0'])
    expect(pre.getAttribute('aria-labelledby')).toBe(name.id)
    expect(pre.querySelector('code')?.getAttribute('translate')).toBe('no')
    await act(async () => button.click())
    expect(writeText).toHaveBeenCalledWith('{ "id": 1 }')
    expect(copied).toHaveBeenCalledOnce()
  })

  it('a copy refused, or no clipboard at all, is said; never « Code copié »', async () => {
    const copied = vi.fn()
    const failed = vi.fn()
    const writeText = vi.fn(() => Promise.reject(new Error('refusé')))
    Object.defineProperty(navigator, 'clipboard', { value: { writeText }, configurable: true })
    mount(<CodeBlock title="Réponse 200" code="{}" onCopied={copied} onCopyFailed={failed} />)
    await act(async () => q<HTMLButtonElement>('.iv-codeblock__head button').click())
    expect([copied.mock.calls.length, failed.mock.calls.length]).toEqual([0, 1])
    Object.defineProperty(navigator, 'clipboard', { value: undefined, configurable: true })
    await act(async () => q<HTMLButtonElement>('.iv-codeblock__head button').click())
    expect([copied.mock.calls.length, failed.mock.calls.length]).toEqual([0, 2])
    // A block without its name does not type-check.
    // @ts-expect-error a title or a label is required
    const unnamed = <CodeBlock code="{}" />
    expect(unnamed.type).toBe(CodeBlock)
  })

  it('a block alone, named; a message that goes to the line', () => {
    mount(<CodeBlock label="Message" code="Une phrase." wrap />)
    const pre = q('pre')
    expect(pre.parentElement?.tagName).toBe('DIV')
    expect(pre.className).toBe('iv-pre iv-pre--wrap')
    expect(pre.getAttribute('aria-label')).toBe('Message')
    expect(document.querySelector('figure, button')).toBeNull()
  })

  it('routes: the method in words, tinted when it writes; the path in code; what it does', () => {
    mount(
      <Routes
        routes={[
          { key: 'a', method: 'GET', path: '/subscriptions', what: 'Liste', detail: 'Filtres' },
          {
            key: 'b',
            method: 'DELETE',
            path: '/subscriptions/{id}/draft',
            what: 'Drops it',
            lang: 'en',
          },
        ]}
      />,
    )
    const [read, write] = all('ul.iv-routes > li.iv-route')
    expect(read?.querySelector('.iv-method')?.className).toBe('iv-method')
    expect(write?.querySelector('.iv-method')?.className).toBe('iv-method iv-method--write')
    expect(write?.querySelector('.iv-method')?.textContent).toBe('DELETE')
    expect(read?.querySelector('code.iv-code')?.textContent).toBe('/subscriptions')
    expect(read?.querySelector('.iv-route__what')?.innerHTML).toBe('Liste<small>Filtres</small>')
    expect(write?.querySelector('.iv-route__what small')).toBeNull()
    expect(write?.querySelector('.iv-route__what')?.getAttribute('lang')).toBe('en')
    expect(read?.querySelector('.iv-route__what')?.hasAttribute('lang')).toBe(false)
    expect(q('ul.iv-routes').hasAttribute('aria-label')).toBe(false)
    mount(<Routes label="Routes des souscriptions" routes={[]} />)
    expect(q('ul.iv-routes').getAttribute('aria-label')).toBe('Routes des souscriptions')
    mount(<Code>{'status'}</Code>)
    expect(q('code.iv-code').getAttribute('translate')).toBe('no')
  })
})

describe('PageColumns with a list of sections (D0 v49)', () => {
  it('the list first, a named navigation; the open section is the page; no aside', () => {
    mount(
      <PageColumns
        sections={{
          label: 'Familles de paramètres',
          links: [
            { key: 'a', href: '/p/revue', label: 'Périodes de revue' },
            { key: 'b', href: '/p/seuils', label: 'Seuils', current: true },
          ],
        }}
        sideWidth="420px"
        main={<p>{'Seuils'}</p>}
      />,
    )
    const page = q('.iv-pagecols')
    // The list is 240 px wide, whatever the side column's width would be.
    expect(page.style.getPropertyValue('--pagecols-side')).toBe('')
    expect(page.className).toBe('iv-pagecols iv-pagecols--nav')
    const nav = page.firstElementChild as HTMLElement
    expect([nav.tagName, nav.className]).toEqual(['NAV', 'iv-pagecols__side iv-sectionnav'])
    expect(nav.getAttribute('aria-label')).toBe('Familles de paramètres')
    expect(nav.nextElementSibling?.className).toBe('iv-pagecols__main')
    const links = all('nav a')
    expect(links.map((a) => [a.getAttribute('href'), a.getAttribute('aria-current')])).toEqual([
      ['/p/revue', null],
      ['/p/seuils', 'page'],
    ])
    expect(document.querySelector('aside')).toBeNull()
  })

  it('a page has a side column or a list of sections, one of the two, never an empty aside', () => {
    // @ts-expect-error: neither would draw an empty side column.
    const none = <PageColumns main={<p>{'Seuils'}</p>} />
    const both = (
      // @ts-expect-error: nor both, the list taking the side's place.
      <PageColumns main={null} side={null} sections={{ label: 'Familles', links: [] }} />
    )
    expect([none, both].length).toBe(2)
  })
})

describe('OwnershipGraph, the reading of links (D0 v49 and v51)', () => {
  const kind = { icon: 'entity', label: 'Entité' } as const
  it('marks the holder of a link still to decide, whatever its own state', () => {
    mount(
      <OwnershipGraph
        label="Détention"
        subject="c"
        onSelect={() => undefined}
        nodes={[
          { id: 'c', name: 'Corbélie', kind, level: 0, state: 'subject' },
          { id: 's', name: 'SC', kind, level: 1 },
          { id: 'h', name: 'Hugues', kind, level: 2, state: 'ubo' },
          { id: 'b', name: 'Bastien', kind, level: 2 },
        ]}
        edges={[
          { from: 's', to: 'c', label: '80 %', state: 'proposed' },
          { from: 'h', to: 's', label: '60 %', state: 'proposed' },
          { from: 'b', to: 's', label: '40 %' },
        ]}
      />,
    )
    expect(
      all('.iv-graph__canvas [data-undecided]').map((n) => n.textContent?.slice(0, 2)),
    ).toEqual(expect.arrayContaining(['SC', 'Hu']))
    expect(all('.iv-graph__canvas [data-undecided]')).toHaveLength(2)
  })

  it('nodes are links, a subscription is a sub node, a row’s link is level; the legend', () => {
    mount(
      <OwnershipGraph
        label="Liens du Groupe Montclar"
        links
        subjectLabel="Le groupe de cette fiche"
        subject="g"
        nodes={[
          { id: 'g', name: 'Groupe', kind, level: 0, state: 'subject', href: '#g' },
          { id: 'h', name: 'Hugues', kind, level: 1, href: '#h' },
          { id: 'e', name: 'Entité', kind, level: 1, href: '#e' },
          {
            id: 's',
            name: 'EGF IV',
            kind,
            level: 2,
            state: 'sub',
            flag: 'Fonds reçus',
            href: '#s',
          },
        ]}
        edges={[
          { from: 'g', to: 'e', label: 'Entité du groupe' },
          { from: 'h', to: 'e', label: 'Signataire' },
          { from: 'e', to: 's', label: '2 000 000 €' },
        ]}
      />,
    )
    const nodes = all('.iv-graph__canvas .iv-node')
    expect(nodes.map((n) => n.tagName)).toEqual(['A', 'A', 'A', 'A'])
    expect(nodes[0]?.className).toBe('iv-node iv-node--subject')
    expect(nodes[3]?.className).toBe('iv-node iv-node--sub')
    expect(nodes[3]?.getAttribute('href')).toBe('#s')
    expect(nodes[3]?.querySelector('.iv-node__flag')?.textContent).toBe('Fonds reçus')
    expect(document.querySelector('.iv-graph__canvas button')).toBeNull()
    // The person beside the entity: one level line between their facing sides.
    const paths = all('.iv-graph__canvas path').map((p) => p.getAttribute('d') ?? '')
    expect(paths.filter((d) => /^M[\d.]+ [\d.]+ H[\d.]+$/.test(d))).toHaveLength(1)
    const legend = all('.iv-graph__legend > span')
    expect(legend.map((s) => [s.querySelector('i')?.className ?? null, s.textContent])).toEqual([
      ['is-subject', 'Le groupe de cette fiche'],
      ['', 'Personne ou entité'],
      ['is-sub', 'Souscription'],
    ])
    // The phone's list reads down from the subject, and finds the person beside the entity, in
    // the order of the edges.
    const list = q('.iv-graphlist')
    expect([...list.querySelectorAll('b')].map((b) => b.textContent)).toEqual([
      'Groupe',
      'Entité',
      'Hugues',
      'EGF IV',
    ])
  })

  it('the reading of links names its subject in the legend; the holdings do not', () => {
    // @ts-expect-error: the legend would lose the subject D0 v51 draws.
    const bare = <OwnershipGraph label="Liens" links subject="g" nodes={[]} edges={[]} />
    const holdings = (
      // @ts-expect-error: the holdings have no subject in their legend.
      <OwnershipGraph label="Détention" subjectLabel="x" subject="g" nodes={[]} edges={[]} />
    )
    expect([bare, holdings].length).toBe(2)
  })

  it('shows a screen’s own list in place of its own under 600 px (D3 v218)', () => {
    const nodes = [{ id: 's', name: 'SAS', kind, level: 0, state: 'subject' as const }]
    mount(
      <OwnershipGraph
        label="Détention"
        subject="s"
        nodes={nodes}
        edges={[]}
        list={<div className="iv-graphlist" data-own />}
      />,
    )
    expect(all('.iv-graphlist')).toHaveLength(1)
    expect(q('.iv-graphlist').hasAttribute('data-own')).toBe(true)
  })

  it('marks « IA » a proposed node the assistant proposed, not one a person declared', () => {
    mount(
      <OwnershipGraph
        label="Détention"
        subject="s"
        nodes={[
          { id: 's', name: 'SAS', kind, level: 1, state: 'subject' },
          { id: 'r', name: 'Lu', kind, level: 0, state: 'proposed', flag: 'Proposé' },
          {
            id: 'd',
            name: 'Déclaré',
            kind,
            level: 0,
            state: 'proposed',
            ai: false,
            flag: 'Proposé',
          },
        ]}
        edges={[
          { from: 'r', to: 's', label: 'Capital 40 %', state: 'proposed' },
          { from: 'd', to: 's', label: 'Capital 10 %', state: 'proposed' },
        ]}
      />,
    )
    const tagged = (scope: string) =>
      all(`${scope}`).map((n) => n.querySelector('.iv-aitag') !== null)
    expect(tagged('.iv-graph__canvas .iv-node')).toEqual([true, false, false])
    expect(tagged('.iv-graphlist li li')).toEqual([true, false])
  })

  it('the list reads every node the drawing shows, each name a link to its record', () => {
    mount(
      <OwnershipGraph
        label="Liens"
        links
        subjectLabel="Le groupe de cette fiche"
        subject="g"
        nodes={[
          { id: 'g', name: 'Groupe', kind, level: 0, state: 'subject', href: '#g' },
          { id: 'h', name: 'Hugues', kind, level: 0, href: '#h' },
          { id: 'e', name: 'Entité', kind, level: 1 },
        ]}
        edges={[
          { from: 'g', to: 'e', label: 'Entité du groupe' },
          { from: 'h', to: 'e', label: 'Signataire' },
        ]}
      />,
    )
    const names = [...q('.iv-graphlist').querySelectorAll('b')]
    expect(names.map((b) => b.textContent)).toEqual(['Groupe', 'Entité', 'Hugues'])
    expect(names.map((b) => b.querySelector('a')?.getAttribute('href') ?? null)).toEqual([
      '#g',
      null,
      '#h',
    ])
  })

  it('two linked siblings are read once each; their link is told under the first, alone', () => {
    mount(
      <OwnershipGraph
        label="Liens"
        links
        subjectLabel="Le groupe de cette fiche"
        subject="g"
        nodes={[
          { id: 'g', name: 'Groupe', kind, level: 0, state: 'subject' },
          { id: 'e', name: 'Entité', kind, level: 1 },
          { id: 'h', name: 'Hugues', kind, level: 1 },
        ]}
        edges={[
          { from: 'g', to: 'e', label: 'Entité du groupe' },
          { from: 'g', to: 'h', label: 'Dirigeant' },
          { from: 'h', to: 'e', label: 'Signataire' },
        ]}
      />,
    )
    const lines = all('.iv-graphlist li > div').map((d) => [
      d.querySelector('b')?.textContent,
      d.querySelector('span')?.textContent,
    ])
    expect(lines).toEqual([
      ['Groupe', undefined],
      ['Entité', 'Entité du groupe'],
      ['Hugues', 'Signataire'],
      ['Hugues', 'Dirigeant'],
    ])
    // The link told under the entity holds nothing under it: Hugues is read in his own place.
    expect(all('.iv-graphlist li li li')).toHaveLength(1)
    expect(all('.iv-graphlist li li li ul')).toHaveLength(0)
    // A subscription of two linked siblings: the amount between them is not lost.
    act(() =>
      root?.render(
        <OwnershipGraph
          label="Liens"
          links
          subjectLabel="Cette personne"
          subject="p"
          nodes={[
            { id: 'p', name: 'Hugues', kind, level: 0, state: 'subject' },
            { id: 'e', name: 'Entité', kind, level: 1 },
            { id: 's', name: 'EGF IV', kind, level: 1, state: 'sub' },
          ]}
          edges={[
            { from: 'p', to: 'e', label: 'Signataire' },
            { from: 'p', to: 's', label: 'Signataire' },
            { from: 'e', to: 's', label: '2 000 000 €' },
          ]}
        />,
      ),
    )
    expect(all('.iv-graphlist li > div > span').map((span) => nbsp(span.textContent))).toEqual([
      'Signataire',
      '2 000 000 €',
      'Signataire',
    ])
  })

  it('the dashed line’s legend is the page’s when it gives one (D3 v224), the kit’s otherwise', () => {
    const graph = (proposedLegend?: string) => (
      <OwnershipGraph
        label="Graphe de détention"
        subject="e"
        proposedLegend={proposedLegend}
        nodes={[
          { id: 'e', name: 'Entité', kind, level: 1, state: 'subject' },
          { id: 'r', name: 'Romane', kind, level: 0, state: 'proposed' },
        ]}
        edges={[{ from: 'r', to: 'e', label: 'Droits de vote 30 %', state: 'proposed' }]}
      />
    )
    const dashed = () => q('.iv-graph__legend i.is-proposed')?.parentElement?.textContent
    mount(graph('Proposé ou déclaré, à décider'))
    expect(dashed()).toBe('Proposé ou déclaré, à décider')
    mount(graph())
    expect(dashed()).toBe('Proposé, à valider')
  })
})

describe('A recent document, the figures, a run’s precision (D0 v49)', () => {
  it('a recent document: a dot before the title, « Nouveau : » read, inside the link', () => {
    mount(
      <ul>
        <DocumentRow title="Avis d’opéré" type="PDF" meta="PDF" href="#a" fresh />
        <DocumentRow
          title="Relevé"
          type="PDF"
          meta="PDF"
          href="#b"
          fresh
          onDownload={() => undefined}
        />
      </ul>,
    )
    const [whole, withAction] = all('.iv-docrow__title')
    expect(whole?.innerHTML.replaceAll('&nbsp;', ' ')).toBe(
      '<span class="iv-docrow__new"><span class="iv-sr">Nouveau : </span></span>Avis d’opéré',
    )
    expect(withAction?.querySelector('a.iv-docrow__link > .iv-docrow__new')).not.toBeNull()
    expect(document.querySelector('.iv-badge')).toBeNull()
  })

  it('h2 heads and three figures a row; the next dates as an h2', () => {
    mount(
      <PerformanceFigure
        title="Vos chiffres"
        view="simple"
        views={['simple']}
        level={2}
        columns={3}
        navDate="30/09/2026"
        figures={{
          value: 1,
          paid: 1,
          distributed: 0,
          gain: 0,
          dpi: 0,
          rvpi: 1,
          multiple: 1,
          rate: 'too-recent',
        }}
      />,
    )
    expect(q('.iv-perf__head > h2').textContent).toBe('Vos chiffres')
    expect(q('dl').className).toBe('iv-perf__grid iv-perf__grid--3')
    mount(<NextEvents events={[]} calendarHref="#c" level={2} />)
    expect(q('.iv-nextevents__head > h2').id).toBe(
      q('section.iv-nextevents').getAttribute('aria-labelledby'),
    )
  })

  it('a run’s figure carries its precision under it', () => {
    mount(<RunFacts facts={[{ label: 'Valeur', value: '104,62 €', detail: 'Saisie le 03/12' }]} />)
    expect(q('.iv-run__facts dd').innerHTML).toBe('104,62 €<small>Saisie le 03/12</small>')
  })
})

describe('The toasts region and the panel as a sheet (D0 v50)', () => {
  it('the region is the live one, there from the start; its toast does not announce twice', () => {
    mount(<Toasts lift="64px" />)
    const region = q<HTMLElement>('.iv-toasts')
    expect(region.getAttribute('role')).toBe('status')
    expect(region.style.getPropertyValue('--iv-toast-lift')).toBe('64px')
    act(() =>
      root?.render(
        <Toasts>
          <Toast icon="check-circle">{'Code copié.'}</Toast>
        </Toasts>,
      ),
    )
    expect(q('.iv-toasts').style.getPropertyValue('--iv-toast-lift')).toBe('')
    expect(q('.iv-toasts > .iv-toast').hasAttribute('role')).toBe(false)
    // One toast at a time: the last one given.
    act(() =>
      root?.render(
        <Toasts>
          <Toast>{'Lien copié.'}</Toast>
          <Toast>{'Code copié.'}</Toast>
        </Toasts>,
      ),
    )
    expect(all('.iv-toasts > .iv-toast').map((t) => t.textContent)).toEqual(['Code copié.'])
    // Alone, a toast keeps its own status.
    act(() => root?.render(<Toast>{'Lien copié.'}</Toast>))
    expect(q('.iv-toast').getAttribute('role')).toBe('status')
  })

  const sheet = (matches: boolean) => {
    const real = window.matchMedia
    window.matchMedia = ((query: string) => ({
      matches: matches && query === '(max-width: 599.98px)',
      media: query,
      addEventListener: () => undefined,
      removeEventListener: () => undefined,
    })) as unknown as typeof window.matchMedia
    return () => {
      window.matchMedia = real
    }
  }
  const pointer = (target: Element, type: string, clientY: number, pointerId = 1, button = 0) =>
    act(() => {
      target.dispatchEvent(
        new PointerEvent(type, { bubbles: true, clientY, pointerId, isPrimary: true, button }),
      )
    })
  const panel = (onClose: () => void) =>
    mount(
      <SidePanel open onClose={onClose} title="Mentions légales">
        <p>{'Texte'}</p>
      </SidePanel>,
    )

  it('on a phone, dragging the head down closes; a short drag comes back; the text only scrolls', () => {
    const restore = sheet(true)
    try {
      const onClose = vi.fn()
      panel(onClose)
      const head = q('.iv-sidepanel__head')
      pointer(head, 'pointerdown', 100)
      pointer(head, 'pointermove', 150)
      expect(q<HTMLElement>('.iv-sidepanel').style.transform).toBe('translateY(50px)')
      pointer(head, 'pointerup', 150)
      expect(q<HTMLElement>('.iv-sidepanel').style.transform).toBe('')
      expect(onClose).not.toHaveBeenCalled()
      // Upward, the sheet does not climb.
      pointer(head, 'pointerdown', 100)
      pointer(head, 'pointermove', 40)
      expect(q<HTMLElement>('.iv-sidepanel').style.transform).toBe('translateY(0px)')
      pointer(head, 'pointerup', 40)
      pointer(head, 'pointerdown', 100)
      pointer(head, 'pointermove', 220)
      pointer(head, 'pointerup', 220)
      expect(onClose).toHaveBeenCalledOnce()
      // In the text, or from the close button, a drag is no gesture of the sheet.
      for (const from of ['.iv-sidepanel__body p', '.iv-sidepanel__head button']) {
        pointer(q(from), 'pointerdown', 100)
        pointer(q(from), 'pointermove', 300)
        pointer(q(from), 'pointerup', 300)
      }
      expect(q<HTMLElement>('.iv-sidepanel').style.transform).toBe('')
      expect(onClose).toHaveBeenCalledOnce()
    } finally {
      restore()
    }
  })

  it('the handle drags too; a quarter of a short panel closes; a cancelled drag comes back', () => {
    const restore = sheet(true)
    const height = Object.getOwnPropertyDescriptor(HTMLElement.prototype, 'offsetHeight')
    Object.defineProperty(HTMLElement.prototype, 'offsetHeight', {
      configurable: true,
      get: () => 300,
    })
    try {
      const onClose = vi.fn()
      panel(onClose)
      const sheetEl = q('.iv-sidepanel')
      // From the handle (the panel's own ::before): 80 px of a 300 px panel is past its quarter.
      pointer(sheetEl, 'pointerdown', 100)
      pointer(sheetEl, 'pointermove', 170)
      expect(sheetEl.style.transform).toBe('translateY(70px)')
      pointer(sheetEl, 'pointercancel', 170)
      expect(sheetEl.style.transform).toBe('')
      expect(onClose).not.toHaveBeenCalled()
      pointer(sheetEl, 'pointerdown', 100)
      pointer(sheetEl, 'pointermove', 180)
      pointer(sheetEl, 'pointerup', 180)
      expect(onClose).toHaveBeenCalledOnce()
    } finally {
      if (height) Object.defineProperty(HTMLElement.prototype, 'offsetHeight', height)
      restore()
    }
  })

  it('the drag holds its pointer; a long cancelled drag comes back; another pointer is ignored', () => {
    const restore = sheet(true)
    const capture = vi.fn()
    const real = HTMLElement.prototype.setPointerCapture
    HTMLElement.prototype.setPointerCapture = capture
    try {
      const onClose = vi.fn()
      panel(onClose)
      const head = q('.iv-sidepanel__head')
      pointer(head, 'pointerdown', 100, 7)
      expect(capture).toHaveBeenCalledWith(7)
      // A second finger, and the end of another pointer, change nothing.
      pointer(head, 'pointerdown', 100, 8)
      pointer(head, 'pointermove', 400, 8)
      pointer(head, 'pointerup', 400, 8)
      expect(q<HTMLElement>('.iv-sidepanel').style.transform).toBe('')
      expect(onClose).not.toHaveBeenCalled()
      // Cancelled by the browser past the distance that closes, the sheet comes back.
      pointer(head, 'pointermove', 400, 7)
      expect(q<HTMLElement>('.iv-sidepanel').style.transform).toBe('translateY(300px)')
      pointer(head, 'pointercancel', 400, 7)
      expect(q<HTMLElement>('.iv-sidepanel').style.transform).toBe('')
      expect(onClose).not.toHaveBeenCalled()
      // The right button of a mouse does not drag.
      pointer(head, 'pointerdown', 100, 1, 2)
      pointer(head, 'pointermove', 400, 1)
      pointer(head, 'pointerup', 400, 1)
      expect(onClose).not.toHaveBeenCalled()
      expect(capture).toHaveBeenCalledOnce()
    } finally {
      HTMLElement.prototype.setPointerCapture = real
      restore()
    }
  })

  it('a toast raised under an open panel is outside what the panel makes inert', () => {
    mount(
      <>
        <main>
          <Toasts>
            <Toast>{'Code copié.'}</Toast>
          </Toasts>
        </main>
        <SidePanel open onClose={() => undefined} title="Mentions légales">
          <p>{'Texte'}</p>
        </SidePanel>
      </>,
    )
    expect(q('main').closest('[inert]') === null).toBe(false)
    expect(q('.iv-toast').closest('[inert]') === null).toBe(true)
    expect(q('.iv-toasts').parentElement?.hasAttribute('data-iv-toasts')).toBe(true)
  })

  it('the head and the handle keep the touch for the drag; the text keeps its scroll; pinch zooms', () => {
    // Without it, a phone's browser takes the drag as a scroll and cancels it (seen in Chromium
    // with touch emulation, 27/11/2026).
    const css = readFileSync(join(import.meta.dirname, '..', 'styles', 'kit.css'), 'utf8').replace(
      /\s+/g,
      ' ',
    )
    const sheet = css.slice(css.indexOf('@media (max-width: 599.98px) { .iv-sidepanel,'))
    expect(
      sheet.startsWith(
        '@media (max-width: 599.98px) { .iv-sidepanel, .iv-sidepanel__head { touch-action: pinch-zoom; } .iv-sidepanel__body { touch-action: pan-y pinch-zoom; }',
      ),
    ).toBe(true)
  })

  it('on a computer, the head does not drag', () => {
    const restore = sheet(false)
    try {
      const onClose = vi.fn()
      panel(onClose)
      const head = q('.iv-sidepanel__head')
      pointer(head, 'pointerdown', 100)
      pointer(head, 'pointermove', 400)
      pointer(head, 'pointerup', 400)
      expect(q<HTMLElement>('.iv-sidepanel').style.transform).toBe('')
      expect(onClose).not.toHaveBeenCalled()
    } finally {
      restore()
    }
  })
})
