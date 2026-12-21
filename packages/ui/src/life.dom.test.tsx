// The life of a fund (D0 v46), in a DOM (happy-dom): the dates 1vest announced, the figures
// of a holding in three views, the video loaded at the click, the 1vest contact, the direct
// debit and the payments a holder receives.
import { act, type ReactNode, useState } from 'react'
import { createRoot, type Root } from 'react-dom/client'
import { afterEach, describe, expect, it, vi } from 'vitest'
import { TermHelp } from './app/feedback'
import { EventGroup, EventList, EventRow, NextEvents } from './business/calendar'
import { ContactCard } from './business/contact'
import { PerformanceFigure, type PerfRow, type PerfView } from './business/performance'
import { PaymentCard, PaymentStatus } from './business/subscription'
import { VideoBlock } from './business/video'

declare global {
  var IS_REACT_ACT_ENVIRONMENT: boolean
}
globalThis.IS_REACT_ACT_ENVIRONMENT = true

let root: Root | undefined
afterEach(() => {
  act(() => root?.unmount())
  root = undefined
  vi.useRealTimers()
  vi.restoreAllMocks()
})
function mount(node: ReactNode) {
  document.body.innerHTML = '<div></div>'
  root = createRoot(document.body.firstElementChild as HTMLElement)
  act(() => root?.render(node))
}
const q = <T extends Element = HTMLElement>(selector: string) =>
  document.querySelector<T>(selector) as T
const all = (selector: string) => [...document.querySelectorAll<HTMLElement>(selector)]
const text = (selector: string) => all(selector).map((node) => node.textContent)
const nbsp = (value: string | null | undefined) => (value ?? '').replace(/[  ]/g, ' ')

describe('EventRow, EventList, NextEvents (D0 v46)', () => {
  it('a row: its link named by the nature, the fund and the whole date, a time, a word', () => {
    mount(
      <EventList label="Échéances à venir">
        <EventGroup title="Décembre 2026" />
        <EventRow
          date="2026-12-18"
          kind="Distribution"
          subject="Cap Innovation 2018"
          status={{ tone: 'info', label: 'À recevoir' }}
          amount="1 840,00 €"
          demo
          href="#e"
        />
      </EventList>,
    )
    expect(q('ul.iv-events').getAttribute('aria-label')).toBe('Échéances à venir')
    expect(q('li.iv-events__group > h3').textContent).toBe('Décembre 2026')
    const link = q<HTMLAnchorElement>('a.iv-event__link')
    expect(link.textContent).toBe('Distribution, Cap Innovation 2018, 18 décembre 2026')
    expect(link.getAttribute('href')).toBe('#e')
    const time = q('time.iv-event__date')
    expect(time.getAttribute('datetime')).toBe('2026-12-18')
    expect(q('.iv-event__date b').textContent).toBe('18')
    expect(time.textContent).toBe('18déc. 2026')
    expect(q('.iv-event__date .iv-sr').textContent).toBe(' 2026')
    expect(q('.iv-event__kind .iv-badge').className).toBe('iv-badge iv-badge--info')
    expect(q('.iv-event__meta > span:first-child').textContent).toBe('Cap Innovation 2018')
    expect(q('.iv-event__meta .iv-demotag').textContent).toBe('Exemple de démonstration')
    expect(q('.iv-event__amount').textContent).toBe('1 840,00 €')
    expect(document.querySelector('.iv-event__amount small')).toBeNull()
    expect(q('.iv-event__go .iv-i').getAttribute('aria-hidden')).toBe('true')
  })

  it('an amount to confirm, a number of units, a reason, a cancelled row, an action', () => {
    mount(
      <EventList label="Échéances">
        <EventRow
          date="2026-12-22"
          kind="Distribution"
          subject="Qorval Patrimoine 2020"
          status={{ tone: 'neutral', label: 'Annoncée' }}
          toConfirm
          href="#a"
        />
        <EventRow
          date="2026-10-29"
          kind="Rachat : centralisation"
          before="Camille Vasseur"
          subject="1vest Capital Europe 3"
          reason="Annulée par vous le 21/10/2026."
          status={{ tone: 'neutral', label: 'Demande annulée' }}
          amount="8 parts"
          toConfirm
          off
          href="#b"
          action={<button type="button">{'Agenda'}</button>}
        />
        <EventRow
          date="2026-12-03"
          kind="Appel de fonds"
          subject="1vest Scale-up Fund IV"
          status={{ tone: 'warning', label: 'À payer' }}
          amount="250 000,00 €"
          detail="Par virement"
          toConfirm
          href="#c"
        />
        <EventRow
          date="2027-01-31"
          kind="Mise à jour de votre dossier"
          subject="Pièce d’identité à renouveler"
          status={{ tone: 'warning', label: 'À faire' }}
          href="#d"
        />
      </EventList>,
    )
    const rows = all('.iv-event')
    expect(rows.map((row) => row.className)).toEqual([
      'iv-event',
      'iv-event iv-event--off',
      'iv-event',
      'iv-event',
    ])
    // Neutral is the plain badge.
    expect(rows[0]?.querySelector('.iv-badge')?.className).toBe('iv-badge')
    expect(rows[0]?.querySelector('.iv-event__amount')?.className).toBe(
      'iv-event__amount iv-event__amount--tbc',
    )
    expect(rows[0]?.querySelector('.iv-event__amount')?.textContent).toBe('Montant à confirmer')
    expect(rows[1]?.querySelector('.iv-event__amount')?.textContent).toBe(
      '8 partsMontant à confirmer',
    )
    expect(rows[1]?.querySelector('.iv-event__meta')?.textContent).toBe(
      'Camille Vasseur · 1vest Capital Europe 3 · Annulée par vous le 21/10/2026.',
    )
    // The link's name keeps the fund alone, without the client or the reason.
    expect(rows[1]?.querySelector('.iv-event__link')?.textContent).toBe(
      'Rachat : centralisation, 1vest Capital Europe 3, 29 octobre 2026',
    )
    expect(rows[1]?.querySelector('.iv-event__action button')?.textContent).toBe('Agenda')
    // The action sits after the amount, before the chevron.
    expect([...(rows[1]?.children ?? [])].map((child) => child.className)).toEqual([
      'iv-event__date',
      'iv-event__main',
      'iv-event__amount',
      'iv-event__action',
      'iv-event__go',
    ])
    // A precision and an amount to confirm: both lines, the amount never reads as fixed.
    expect(
      [...(rows[2]?.querySelectorAll('.iv-event__amount small') ?? [])].map((n) => n.textContent),
    ).toEqual(['Par virement', 'Montant à confirmer'])
    expect(rows[3]?.querySelector('.iv-event__amount')).toBeNull()
    expect(rows.some((row) => row.querySelector('.iv-demotag'))).toBe(false)
  })

  it('the totals of a week, and the English words', () => {
    mount(
      <EventList label="Agenda">
        <EventGroup
          title="Semaine du 14 décembre 2026"
          level={4}
          totals={[
            { label: 'À recevoir', value: '5 520,00 €' },
            { label: 'À verser', value: '40 000,00 €' },
          ]}
        />
        <EventRow
          date="2026-12-22"
          kind="Distribution"
          subject="Qorval Patrimoine 2020"
          status={{ tone: 'neutral', label: 'Announced' }}
          toConfirm
          demo
          href="#a"
          locale="en"
        />
      </EventList>,
    )
    expect(q('.iv-events__group > h4').textContent).toBe('Semaine du 14 décembre 2026')
    expect(text('.iv-events__totals dt')).toEqual(['À recevoir', 'À verser'])
    expect(text('.iv-events__totals dd')).toEqual(['5 520,00 €', '40 000,00 €'])
    expect(q('.iv-event__link').textContent).toBe(
      'Distribution, Qorval Patrimoine 2020, 22 December 2026',
    )
    expect(q('.iv-event__date').textContent).toBe('22Dec 2026')
    expect(q('.iv-demotag').textContent).toBe('Demonstration example')
    expect(q('.iv-event__amount').textContent).toBe('Amount to be confirmed')
  })

  it('a date-time takes the day it falls on in Paris, a date stays as it is', () => {
    mount(
      <EventList label="Échéances">
        <EventRow
          date="2026-12-18T23:30:00Z"
          kind="Distribution"
          subject="Fonds"
          status={{ tone: 'info', label: 'À recevoir' }}
          href="#a"
        />
      </EventList>,
    )
    // 23:30 UTC on the 18th is 00:30 on the 19th in Paris, where the kit reads dates.
    expect(q('time').getAttribute('datetime')).toBe('2026-12-19')
    expect(q('.iv-event__link').textContent).toBe('Distribution, Fonds, 19 décembre 2026')
    act(() =>
      root?.render(
        <EventList label="Échéances">
          <EventRow
            date="2026-12-19T00:00:00+01:00"
            kind="Distribution"
            subject="Fonds"
            status={{ tone: 'info', label: 'À recevoir' }}
            href="#a"
          />
        </EventList>,
      ),
    )
    expect(q('time').getAttribute('datetime')).toBe('2026-12-19')
    act(() =>
      root?.render(
        <EventList label="Échéances">
          <EventRow
            date="2026-12-19"
            kind="Distribution"
            subject="Fonds"
            status={{ tone: 'info', label: 'À recevoir' }}
            href="#a"
          />
        </EventList>,
      ),
    )
    expect(q('time').getAttribute('datetime')).toBe('2026-12-19')
    expect(q('.iv-event__link').textContent).toBe('Distribution, Fonds, 19 décembre 2026')
  })

  const event = (n: number) => ({
    id: `e${n}`,
    date: `2026-12-1${n}`,
    kind: 'Distribution',
    subject: `Fonds ${n}`,
    status: { tone: 'info' as const, label: 'À recevoir' },
    amount: `${n},00 €`,
    href: `#e${n}`,
  })

  it('NextEvents: three rows at most, the calendar link, the totals under its head', () => {
    mount(
      <NextEvents
        events={[1, 2, 3, 4].map(event)}
        calendarHref="#calendar"
        totals={[{ label: 'Cette semaine, à recevoir', value: '5 520,00 €' }]}
      />,
    )
    const section = q('section.iv-nextevents')
    const title = q('.iv-nextevents__head > h3')
    expect(title.textContent).toBe('Prochaines échéances')
    expect(section.getAttribute('aria-labelledby')).toBe(title.id)
    expect(q('.iv-nextevents__head > a').className).toBe('iv-link iv-link--alone')
    expect(q('.iv-nextevents__head > a').textContent).toBe('Voir le calendrier')
    expect(q('.iv-nextevents__head > a').getAttribute('href')).toBe('#calendar')
    expect(document.querySelector('.iv-nextevents__head > .iv-events__totals')).not.toBeNull()
    expect(q('ul.iv-events').getAttribute('aria-label')).toBe('Prochaines échéances')
    expect(all('.iv-event__link').map((link) => link.getAttribute('href'))).toEqual([
      '#e1',
      '#e2',
      '#e3',
    ])
    expect(document.querySelector('.iv-nextevents__empty')).toBeNull()
  })

  it('NextEvents: one note under the rows (D0 v106); with no row, the empty state keeps its own', () => {
    mount(
      <NextEvents
        events={[1].map(event)}
        calendarHref="#calendar"
        note={<a href="#funds">Voir les fonds ouverts</a>}
      />,
    )
    const notes = all('.iv-nextevents__note')
    expect(notes.length).toBe(1)
    expect(notes[0]?.previousElementSibling?.matches('ul.iv-events')).toBe(true)
    expect(notes[0]?.textContent).toBe('Voir les fonds ouverts')
    act(() => root?.render(<NextEvents events={[]} calendarHref="#calendar" note="Ailleurs" />))
    expect(all('.iv-nextevents__note').map((p) => nbsp(p.textContent))).toEqual([
      'Seules les échéances annoncées par 1vest figurent ici : rien n’est estimé.',
    ])
  })

  it('NextEvents as a page names it (D2 `Main`, `PAR-25`, `PAR-10-etats` 4): link, list, empty line', () => {
    mount(
      <NextEvents
        events={[1].map(event)}
        calendarHref="#agenda"
        calendarLabel="Voir l'agenda"
        listLabel="Prochaines échéances de Camille Vasseur"
        empty="Aucune échéance annoncée pour vos clients dans les 30 prochains jours."
      />,
    )
    expect(q('.iv-nextevents__head > a').textContent).toBe("Voir l'agenda")
    expect(q('ul.iv-events').getAttribute('aria-label')).toBe(
      'Prochaines échéances de Camille Vasseur',
    )
    act(() =>
      root?.render(
        <NextEvents
          events={[]}
          calendarHref="#agenda"
          empty="Aucune échéance annoncée pour vos clients dans les 30 prochains jours."
        />,
      ),
    )
    expect(q('.iv-nextevents__empty').textContent).toBe(
      'Aucune échéance annoncée pour vos clients dans les 30 prochains jours.',
    )
    expect(all('.iv-nextevents__note').length).toBe(1)
  })

  it('NextEvents with nothing announced: no list, the empty line and the note', () => {
    mount(<NextEvents events={[]} calendarHref="#calendar" />)
    expect(document.querySelector('.iv-events')).toBeNull()
    expect(q('.iv-nextevents__empty').textContent).toBe('Aucune échéance annoncée pour le moment.')
    expect(nbsp(q('.iv-nextevents__note').textContent)).toBe(
      'Seules les échéances annoncées par 1vest figurent ici : rien n’est estimé.',
    )
  })
})

const example = {
  value: 105_000,
  paid: 100_000,
  distributed: 30_000,
  gain: 35_000,
  dpi: 0.3,
  rvpi: 1.05,
  multiple: 1.35,
}

/** The switch, held by its screen. */
function Switch() {
  const [view, setView] = useState<PerfView>('simple')
  return (
    <PerformanceFigure
      title="Vos chiffres"
      view={view}
      onView={setView}
      navDate="30/09/2026"
      figures={{ ...example, rate: { value: 9.4 } }}
    />
  )
}

describe('PerformanceFigure, its terms from a shared lexicon', () => {
  it('says the lexicon’s definition, opens it on the term asked, and leaves a term it lacks plain', () => {
    const asked: string[] = []
    mount(
      <PerformanceFigure
        title="Vos chiffres"
        view="detailed"
        navDate="30/09/2026"
        figures={{ ...example, rate: { value: 9.4 } }}
        definitions={{ dpi: 'Ce que le fonds vous a déjà rendu.' }}
        onLexicon={(term) => asked.push(term)}
      />,
    )
    const words = all('.iv-perf__item dt .iv-term__word')
    expect(words.map((word) => word.textContent)).toEqual(['DPI, définition'])
    act(() => words[0]?.click())
    expect(document.body.textContent?.includes('Ce que le fonds vous a déjà rendu.')).toBe(true)
    const lexicon = all('button').find((b) => b.textContent === 'Voir le lexique')
    act(() => lexicon?.click())
    expect(asked).toEqual(['dpi'])
  })
})

describe('PerformanceFigure (D0 v46)', () => {
  const items = () =>
    all('.iv-perf__item').map((item) => [
      nbsp((item.querySelector('dt .iv-term__word') ?? item.querySelector('dt'))?.textContent),
      nbsp(item.querySelector('.iv-perf__value')?.textContent),
    ])
  const notes = () => all('.iv-perf__notes p').map((p) => nbsp(p.textContent))

  it('the simple view: the figures, a gain signed, a rate « à date » and why', () => {
    mount(
      <PerformanceFigure
        title="Vos chiffres"
        view="simple"
        navDate="30/09/2026"
        figures={{ ...example, rate: { value: 9.4 } }}
        onExport={() => undefined}
      />,
    )
    expect(q('.iv-perf__head > h3').textContent).toBe('Vos chiffres')
    expect(items()).toEqual([
      ['Valeur de vos parts', '105 000,00 €'],
      ['Montant versé', '100 000,00 €'],
      ['Distributions reçues', '30 000,00 €'],
      ['Gain', '+ 35 000,00 €'],
      ['Multiple, définition', '1,35x'],
      ['Rendement annuel net', '9,4 %à date'],
    ])
    expect(text('.iv-perf__sub')).toEqual(['au 30/09/2026'])
    expect(q('.iv-perf__value .iv-amount').className).toBe('iv-amount iv-amount--pos')
    expect(q('.iv-perf__value .iv-badge').className).toBe('iv-badge iv-badge--plain')
    // The acronym of the simple view is a TermHelp, opened upwards.
    expect(all('.iv-perf__item dt .iv-term__word').map((word) => word.textContent)).toEqual([
      'Multiple, définition',
    ])
    expect(notes()).toEqual([
      'Chiffres nets de frais, calculés avec la valeur liquidative du 30/09/2026.',
      'Rendement à date : il repose sur la dernière valeur de vos parts, pas seulement sur des sommes reçues. Il ne sera définitif qu’une fois tout appelé et tout distribué par le fonds.',
      'Les performances passées ne préjugent pas des performances futures.',
    ])
    // The switch: a radio group named « Vue des chiffres », two views by default.
    const group = q('.iv-perf__head [role="radiogroup"]')
    expect(group.getAttribute('aria-label')).toBe('Vue des chiffres')
    expect(text('.iv-perf__head [role="radio"]')).toEqual(['Vue simple', 'Vue détaillée'])
    expect(document.querySelector('.iv-perf__head .iv-button')).toBeNull()
  })

  it('a loss in words and with its minus, a rate too recent, a final one', () => {
    mount(
      <>
        <PerformanceFigure
          title="A"
          view="simple"
          views={['simple']}
          navDate="30/09/2026"
          figures={{ ...example, value: 15_800, gain: -4200, rate: 'too-recent' }}
        />
      </>,
    )
    expect(items()[3]).toEqual(['Perte', '− 4 200,00 €'])
    expect(q('.iv-perf__value .iv-amount').className).toBe('iv-amount iv-amount--neg')
    const rate = all('.iv-perf__item')[5] as HTMLElement
    expect(rate.querySelector('.iv-perf__value')?.className).toBe(
      'iv-perf__value iv-perf__value--na',
    )
    expect(rate.querySelector('.iv-perf__value')?.textContent).toBe('Trop récent pour être calculé')
    expect(rate.querySelector('.iv-perf__sub')?.textContent).toBe(
      'Affiché douze mois après votre premier versement',
    )
    expect(notes()).toHaveLength(2)
    // One view: no switch, and nothing left in the head beside the title.
    expect(document.querySelector('.iv-segmented')).toBeNull()
    expect(document.querySelector('.iv-perf__head .iv-hstack')).toBeNull()
    act(() =>
      root?.render(
        <PerformanceFigure
          title="A"
          view="simple"
          views={['simple']}
          navDate="30/09/2026"
          figures={{ ...example, rate: { value: 7.8, final: true } }}
        />,
      ),
    )
    expect(items()[5]).toEqual(['Rendement annuel net', '7,8 %définitif'])
    expect(notes()[1]).toBe('Rendement définitif : le fonds a tout distribué.')
  })

  it('a gain of zero is a gain, with neither sign nor colour', () => {
    mount(
      <PerformanceFigure
        title="A"
        view="simple"
        navDate="30/09/2026"
        figures={{ ...example, gain: 0, rate: 'too-recent' }}
      />,
    )
    expect(items()[3]).toEqual(['Gain', '0,00 €'])
    expect(all('.iv-perf__item')[3]?.querySelector('.iv-amount')).toBeNull()
  })

  it('the lines and the notes in the screen’s words (D1 `Portefeuille`)', () => {
    mount(
      <PerformanceFigure
        title="Vos chiffres"
        view="simple"
        navDate="30/09/2026"
        figures={{ ...example, rate: { value: 0.8 } }}
        subs={{ value: 'du 30/06 au 13/11', paid: 'frais compris', gain: 'valeur moins versé' }}
        notes={{ nav: 'Valeurs datées du 30/06 au 13/11.', todate: 'Rendement à date.' }}
      />,
    )
    expect(text('.iv-perf__sub')).toEqual([
      'du 30/06 au 13/11',
      'frais compris',
      'valeur moins versé',
    ])
    expect(notes()).toEqual([
      'Valeurs datées du 30/06 au 13/11.',
      'Rendement à date.',
      'Les performances passées ne préjugent pas des performances futures.',
    ])
    // A final rate keeps its own line.
    act(() =>
      root?.render(
        <PerformanceFigure
          title="A"
          view="simple"
          navDate="30/09/2026"
          figures={{ ...example, rate: { value: 7.8, final: true } }}
          notes={{ todate: 'Rendement à date.' }}
        />,
      ),
    )
    expect(notes()[1]).toBe('Rendement définitif : le fonds a tout distribué.')
  })

  it('the detailed view loses nothing (D1 v290): the amounts under their names, the gain, TVPI, DPI, RVPI, the rate', () => {
    mount(
      <PerformanceFigure
        title="Vos chiffres"
        view="detailed"
        columns={3}
        navDate="30/09/2026"
        figures={{ ...example, rate: { value: 9.4 } }}
        subs={{ gain: 'valeur moins versé' }}
      />,
    )
    // The owner, 14 December 2026: the detailed view adds to the simple one, four a row.
    expect(q('.iv-perf__grid').classList.contains('iv-perf__grid--4')).toBe(true)
    expect(items().map(([label]) => label)).toEqual([
      'Valeur restante',
      'Versé',
      'Distribué',
      'Gain',
      'TVPI, définition',
      'DPI, définition',
      'RVPI, définition',
      'Rendement annuel net',
    ])
    expect(items()[4]?.[1]).toBe('1,35x')
    // The gain's line in the detailed view's words, never the simple view's.
    expect(text('.iv-perf__sub')).toEqual([
      'au 30/09/2026',
      'valeur restante plus distribué, moins versé',
    ])
    expect(notes()).toEqual([
      'Chiffres nets de frais, calculés avec la valeur liquidative du 30/09/2026.',
      'Rendement à date : il repose sur la dernière valeur de vos parts, pas seulement sur des sommes reçues. Il ne sera définitif qu’une fois tout appelé et tout distribué par le fonds.',
      'Les performances passées ne préjugent pas des performances futures.',
    ])
    act(() => (all('.iv-term__word')[1] as HTMLButtonElement).click())
    expect(
      all('.iv-term__def').some((d) =>
        nbsp(d.textContent).startsWith('Ce que le fonds vous a déjà rendu'),
      ),
    ).toBe(true)
  })

  it('the adviser’s detailed view (D2 `PAR-25-etats`): the simple six, « Multiple (TVPI) », then DPI and RVPI', () => {
    mount(
      <PerformanceFigure
        title="Les chiffres de la cliente"
        view="detailed"
        detailedAs="simple"
        columns={3}
        navDate="30/09/2026"
        figures={{ ...example, rate: { value: 9.4 } }}
        help={false}
      />,
    )
    expect(q('.iv-perf__grid').classList.contains('iv-perf__grid--4')).toBe(true)
    expect(items().map(([label]) => label)).toEqual([
      'Valeur de vos parts',
      'Montant versé',
      'Distributions reçues',
      'Gain',
      'Multiple (TVPI)',
      'Rendement annuel net',
      'DPI',
      'RVPI',
    ])
    expect(text('.iv-perf__sub').slice(-2)).toEqual([
      'part déjà distribuée',
      'part encore investie',
    ])
  })

  it('once a redemption is paid: the sums received named, their lines each its own, the note by view (D1 v272-v273)', () => {
    const shown = (view: 'simple' | 'detailed') => (
      <PerformanceFigure
        title="Vos chiffres"
        view={view}
        navDate="31/12/2026"
        figures={{ ...example, rate: { value: 0.9 } }}
        labels={{ distributed: 'Distributions et rachats reçus' }}
        subs={{
          distributed: [
            'dont 8 006,00 € de rachats',
            'distributions selon les rapports au 30/06/2026',
          ],
        }}
        notes={{
          nav: 'Valeurs datées.',
          received: { simple: 'Les rachats versés comptent.', detailed: 'Dans « Distribué ».' },
          todate: 'Rendement à date.',
        }}
      />
    )
    mount(shown('simple'))
    // The section is named by its title (D1 v273 `aria-labelledby`).
    const section = q('section.iv-perf')
    const heading = q('.iv-perf__head > h2, .iv-perf__head > h3')
    expect(heading.id !== '' && section.getAttribute('aria-labelledby') === heading.id).toBe(true)
    expect(items()[2]).toEqual(['Distributions et rachats reçus', '30 000,00 €'])
    const lines = (n: number) =>
      [...(all('.iv-perf__item')[n]?.querySelectorAll('.iv-perf__sub') ?? [])].map((e) =>
        nbsp(e.textContent),
      )
    expect(lines(2)).toEqual([
      'dont 8 006,00 € de rachats',
      'distributions selon les rapports au 30/06/2026',
    ])
    expect(notes()).toEqual([
      'Valeurs datées.',
      'Les rachats versés comptent.',
      'Rendement à date.',
      'Les performances passées ne préjugent pas des performances futures.',
    ])
    // The detailed view keeps « Distribué », the same lines, its own note.
    act(() => root?.render(shown('detailed')))
    expect(items()[2]).toEqual(['Distribué', '30 000,00 €'])
    expect(lines(2)).toEqual([
      'dont 8 006,00 € de rachats',
      'distributions selon les rapports au 30/06/2026',
    ])
    expect(notes()).toEqual([
      'Valeurs datées.',
      'Dans « Distribué ».',
      'Rendement à date.',
      'Les performances passées ne préjugent pas des performances futures.',
    ])
  })

  it('without help (the partners’ space, the back office): the acronyms are plain words', () => {
    mount(
      <PerformanceFigure
        title="Chiffres du client"
        view="detailed"
        navDate="30/09/2026"
        figures={{ ...example, rate: { value: 9.4 } }}
        help={false}
      />,
    )
    expect(document.querySelector('.iv-term')).toBeNull()
    expect(items()[4]?.[0]).toBe('TVPI')
    expect(items()[5]?.[0]).toBe('DPI')
  })

  it('the switch changes the view in place, the focus staying on it', () => {
    mount(<Switch />)
    const first = all('[role="radio"]')[0] as HTMLButtonElement
    first.focus()
    act(() => {
      first.dispatchEvent(new KeyboardEvent('keydown', { key: 'ArrowRight', bubbles: true }))
    })
    expect(items().length).toBe(8)
    expect(document.activeElement?.textContent).toBe('Vue détaillée')
  })

  const fund = (name: string, entity?: boolean): PerfRow => ({
    name,
    entity,
    committed: 5_000_000,
    called: 3_000_000,
    uncalled: 2_000_000,
    distributed: 450_000,
    residual: 3_300_000,
    dpi: 0.15,
    rvpi: 1.1,
    tvpi: 1.25,
    irr: { value: 11.2 },
  })

  it('the complete view: a named region, entity rows, the group in the foot, « Exporter »', () => {
    const exported = vi.fn()
    mount(
      <PerformanceFigure
        title="Chiffres du groupe"
        view="complete"
        views={['simple', 'detailed', 'complete']}
        navDate="30/09/2026"
        table={{
          rows: [
            fund('Holding', true),
            fund('1vest Scale-up Fund IV'),
            { ...fund('Récent'), irr: 'too-recent' },
          ],
          total: { ...fund(''), irr: { value: 8.9 } },
        }}
        onExport={exported}
      />,
    )
    expect(document.querySelector('.iv-perf__grid')).toBeNull()
    const region = q('.iv-perf__table')
    expect(region.getAttribute('role')).toBe('region')
    expect(region.getAttribute('tabindex')).toBe('0')
    const caption = q('.iv-perf__table caption')
    expect(region.getAttribute('aria-labelledby')).toBe(caption.id)
    expect(caption.textContent).toBe('Chiffres par entité et par fonds, au 30/09/2026')
    expect(text('thead th')).toEqual([
      'Entité et fonds',
      'Engagé',
      'Appelé',
      'Non appelé',
      'Distribué',
      'Valeur restante',
      'DPI',
      'RVPI',
      'TVPI',
      'TRI net',
    ])
    expect(all('thead th').every((th) => th.getAttribute('scope') === 'col')).toBe(true)
    expect(all('tbody tr').map((tr) => tr.className)).toEqual(['is-entity', '', ''])
    expect(all('tbody th').every((th) => th.getAttribute('scope') === 'row')).toBe(true)
    expect(nbsp(all('tbody tr')[1]?.textContent)).toBe(
      '1vest Scale-up Fund IV5 000 000 €3 000 000 €2 000 000 €450 000 €3 300 000 €0,15x1,10x1,25x11,2 %',
    )
    expect(q('tbody tr:last-child td:last-child .iv-perf__sub').textContent).toBe('Trop récent')
    expect(q('tfoot th').textContent).toBe('Total du groupe')
    expect(nbsp(q('tfoot td:last-child').textContent)).toBe('8,9 %')
    const button = q<HTMLButtonElement>('.iv-perf__head .iv-button')
    expect(button.textContent).toBe('Exporter les chiffres dans un fichier de tableur')
    expect(button.querySelector('.iv-sr')?.textContent).toBe(
      ' les chiffres dans un fichier de tableur',
    )
    act(() => button.click())
    expect(exported).toHaveBeenCalledTimes(1)
    expect(notes()).toEqual([
      'Chiffres nets de frais, calculés avec la dernière valeur liquidative de chaque fonds. Les rendements sont à date tant qu’un fonds n’a pas tout distribué.',
      'Les performances passées ne préjugent pas des performances futures.',
    ])
  })
})

describe('PerformanceFigure, the same fund under two entities', () => {
  const line = (name: string, entity?: boolean): PerfRow => ({
    name,
    entity,
    committed: 1,
    called: 1,
    uncalled: 0,
    distributed: 0,
    residual: 1,
    dpi: 0,
    rvpi: 1,
    tvpi: 1,
    irr: 'too-recent',
  })
  const figure = (rows: PerfRow[]) => (
    <PerformanceFigure
      title="Chiffres du groupe"
      view="complete"
      views={['complete']}
      navDate="30/09/2026"
      table={{ rows, total: line('') }}
    />
  )

  it('keeps one row per line when the table changes', () => {
    const errors = vi.spyOn(console, 'error').mockImplementation(() => undefined)
    mount(figure([line('A', true), line('Fonds X'), line('B', true), line('Fonds X')]))
    act(() => root?.render(figure([line('B', true), line('Fonds X')])))
    expect(all('tbody th').map((th) => th.textContent)).toEqual(['B', 'Fonds X'])
    expect(errors).not.toHaveBeenCalled()
  })
})

describe('TermHelp `up` (D0 v46)', () => {
  // happy-dom has no layout: the word stands 400 px down a 768 px window, its definition is
  // 120 px high and fits under it.
  const place = () =>
    vi.spyOn(Element.prototype, 'getBoundingClientRect').mockImplementation(function (
      this: Element,
    ) {
      const pop = this.classList.contains('iv-term__pop')
      return {
        top: pop ? 420 : 400,
        bottom: pop ? 540 : 420,
        left: 0,
        right: 200,
        height: pop ? 120 : 20,
        width: 200,
        x: 0,
        y: 0,
        toJSON: () => ({}),
      } as DOMRect
    })

  it('opens above the word when there is room there, under it otherwise', () => {
    place()
    for (const up of [true, false]) {
      mount(
        <TermHelp term="DPI" definition="Définition." up={up}>
          {'DPI'}
        </TermHelp>,
      )
      act(() => q<HTMLButtonElement>('.iv-term__word').click())
      expect(q('.iv-term__pop').classList.contains('iv-term__pop--up')).toBe(up)
    }
  })

  it('PerformanceFigure opens the help of an acronym above it', () => {
    place()
    mount(
      <PerformanceFigure
        title="Vos chiffres"
        view="detailed"
        navDate="30/09/2026"
        figures={{ ...example, rate: { value: 9.4 } }}
      />,
    )
    act(() => q<HTMLButtonElement>('.iv-term__word').click())
    expect(q('.iv-term__pop').classList.contains('iv-term__pop--up')).toBe(true)
  })
})

describe('VideoBlock (D0 v49)', () => {
  const block = (timeout?: number, demo?: boolean) => (
    <VideoBlock
      title="1vest Capital Europe 3"
      poster="/poster.jpg"
      src="about:blank"
      hostHref="https://host.example/1"
      timeout={timeout}
      demo={demo}
    />
  )
  it('nothing of the host before the click: the poster, its title in text, the play button', () => {
    mount(block())
    expect(document.querySelector('iframe')).toBeNull()
    expect(q('.iv-videoblock__poster').getAttribute('alt')).toBe('')
    expect(q('figure.iv-videoblock').getAttribute('aria-label')).toBe(
      'Vidéo de présentation de 1vest Capital Europe 3',
    )
    expect(q('.iv-videoblock__play').getAttribute('aria-label')).toBe(
      'Lire la vidéo de présentation de 1vest Capital Europe 3',
    )
    expect(q('.iv-videoblock__over > p.iv-videoblock__kicker').textContent).toBe(
      'Présentation du fonds',
    )
    expect(q('.iv-videoblock__over > p.iv-videoblock__title').textContent).toBe(
      '1vest Capital Europe 3',
    )
    // Nothing under the stage, and no demonstration mention before the video plays.
    expect(document.querySelector('figcaption')).toBeNull()
    expect(q('figure.iv-videoblock').children.length).toBe(1)
    expect(document.querySelector('.iv-demotag')).toBeNull()
  })

  it('a name that does not start with a vowel takes « de »', () => {
    mount(
      <VideoBlock
        title="Montclar Croissance"
        poster="/p.jpg"
        src="about:blank"
        hostHref="https://host.example/2"
      />,
    )
    expect(q('.iv-videoblock__play').getAttribute('aria-label')).toBe(
      'Lire la vidéo de présentation de Montclar Croissance',
    )
    act(() =>
      root?.render(
        <VideoBlock
          title="Holding Montclar"
          poster="/p.jpg"
          src="about:blank"
          hostHref="https://host.example/2"
        />,
      ),
    )
    // Before an « h », « de »: the spelling does not say whether it is aspirated.
    expect(q('.iv-videoblock__play').getAttribute('aria-label')).toBe(
      'Lire la vidéo de présentation de Holding Montclar',
    )
  })

  it('the click loads the player, the focus goes to the wait, then to the player', () => {
    mount(block())
    act(() => q<HTMLButtonElement>('.iv-videoblock__play').click())
    const wait = q('.iv-videoblock__wait')
    expect(wait.getAttribute('role')).toBe('status')
    expect(wait.getAttribute('tabindex')).toBe('-1')
    expect(wait.textContent).toBe('Chargement du lecteur…')
    expect(document.activeElement).toBe(wait)
    expect(document.querySelector('.iv-videoblock__play')).toBeNull()
    expect(document.querySelector('.iv-videoblock__over')).toBeNull()
    const frame = q<HTMLIFrameElement>('iframe.iv-videoblock__frame')
    expect(frame.getAttribute('src')).toBe('about:blank')
    expect(nbsp(frame.getAttribute('title'))).toBe(
      'Lecteur vidéo de l’hébergeur : présentation de 1vest Capital Europe 3',
    )
    act(() => {
      frame.dispatchEvent(new Event('load'))
    })
    expect(document.querySelector('.iv-videoblock__wait')).toBeNull()
    expect(document.activeElement).toBe(frame)
    expect(document.querySelector('.iv-demotag')).toBeNull()
  })

  it('an example video: the mention shows over it once it plays, never before', () => {
    mount(block(undefined, true))
    expect(document.querySelector('.iv-demotag')).toBeNull()
    act(() => q<HTMLButtonElement>('.iv-videoblock__play').click())
    expect(document.querySelector('.iv-demotag')).toBeNull()
    act(() => {
      q('iframe').dispatchEvent(new Event('load'))
    })
    const tag = q('.iv-videoblock__stage > span.iv-demotag.iv-demotag--inverse.iv-videoblock__tag')
    expect(tag.textContent).toBe('Exemple de démonstration')
    expect(tag.previousElementSibling?.tagName).toBe('IFRAME')
  })

  it('a fund without video keeps its visual: the poster and the title, no button', () => {
    mount(<VideoBlock title="1vest Founders Club 3" poster="/p.jpg" demo />)
    const figure = q('figure')
    expect(figure.className).toBe('iv-videoblock iv-videoblock--still')
    expect(figure.hasAttribute('aria-label')).toBe(false)
    expect(document.querySelector('button')).toBeNull()
    expect(q('.iv-videoblock__title').textContent).toBe('1vest Founders Club 3')
    expect(document.querySelector('.iv-demotag')).toBeNull()
  })

  it('by default the player has 15 seconds to load', () => {
    vi.useFakeTimers()
    mount(block())
    act(() => q<HTMLButtonElement>('.iv-videoblock__play').click())
    act(() => {
      vi.advanceTimersByTime(14999)
    })
    expect(document.querySelector('.iv-videoblock__fail')).toBeNull()
    act(() => {
      vi.advanceTimersByTime(1)
    })
    expect(document.querySelector('.iv-videoblock__fail')).not.toBeNull()
  })

  it('a player that has loaded stays: the timer ends with the wait', () => {
    vi.useFakeTimers()
    mount(block(1000))
    act(() => q<HTMLButtonElement>('.iv-videoblock__play').click())
    act(() => {
      q('iframe').dispatchEvent(new Event('load'))
    })
    act(() => {
      vi.advanceTimersByTime(5000)
    })
    expect(document.querySelector('.iv-videoblock__fail')).toBeNull()
    expect(document.querySelector('iframe')).not.toBeNull()
  })

  it('a user who went on elsewhere keeps their place when the player loads or fails', () => {
    vi.useFakeTimers()
    mount(
      <>
        {block(1000)}
        <input aria-label="Ailleurs" />
      </>,
    )
    act(() => q<HTMLButtonElement>('.iv-videoblock__play').click())
    const elsewhere = q<HTMLInputElement>('input')
    elsewhere.focus()
    act(() => {
      q('iframe').dispatchEvent(new Event('load'))
    })
    expect(document.activeElement).toBe(elsewhere)
    act(() => root?.unmount())
    mount(
      <>
        {block(1000)}
        <input aria-label="Ailleurs" />
      </>,
    )
    act(() => q<HTMLButtonElement>('.iv-videoblock__play').click())
    q<HTMLInputElement>('input').focus()
    act(() => {
      vi.advanceTimersByTime(1000)
    })
    expect(document.querySelector('.iv-videoblock__fail')).not.toBeNull()
    expect(document.activeElement).toBe(q('input'))
  })

  it('a player that does not load: the alert, « Réessayer » focused, the host’s site', () => {
    vi.useFakeTimers()
    mount(block(1000))
    act(() => q<HTMLButtonElement>('.iv-videoblock__play').click())
    act(() => {
      vi.advanceTimersByTime(999)
    })
    expect(document.querySelector('.iv-videoblock__fail')).toBeNull()
    act(() => {
      vi.advanceTimersByTime(1)
    })
    const fail = q('.iv-videoblock__fail')
    expect(fail.getAttribute('role')).toBe('alert')
    expect(document.querySelector('iframe')).toBeNull()
    expect(fail.querySelector('span')?.textContent).toBe('La vidéo ne se charge pas.')
    const retry = q<HTMLButtonElement>('.iv-videoblock__fail button')
    expect(retry.textContent).toBe('Réessayer')
    expect(document.activeElement).toBe(retry)
    const host = q<HTMLAnchorElement>('.iv-videoblock__fail a')
    expect(host.getAttribute('href')).toBe('https://host.example/1')
    expect(host.getAttribute('target')).toBe('_blank')
    expect(host.textContent).toBe('Ouvrir la vidéo sur le site de son hébergeur (nouvelle fenêtre)')
    act(() => retry.click())
    expect(document.activeElement).toBe(q('.iv-videoblock__wait'))
    expect(document.querySelector('iframe')).not.toBeNull()
  })
  it('a video always comes with its page on the host’s site, which a failure offers', () => {
    // @ts-expect-error: a video without its host's page could fail with no way to watch it.
    const alone = <VideoBlock title="Montclar Croissance" poster="/p.jpg" src="about:blank" />
    // @ts-expect-error: nor a host's page without the video.
    const page = <VideoBlock title="Montclar Croissance" poster="/p.jpg" hostHref="https://h/" />
    expect([alone, page].length).toBe(2)
  })
})

describe('ContactCard (D0 v46)', () => {
  const contact = {
    name: 'Grégoire Aubertin-Lesueur',
    role: 'Relations investisseurs',
    email: 'g.aubertin-lesueur@exemple.example',
    phone: '01 00 00 00 17',
    tel: '+33100000017',
  }

  it('the name, the function, the address and the number written out, each link named', () => {
    mount(<ContactCard contact={contact} />)
    const section = q('section.iv-contact')
    expect(section.className).toBe('iv-contact')
    expect(section.getAttribute('aria-labelledby')).toBe(q('h3.iv-contact__title').id)
    expect(q('.iv-contact__title').textContent).toBe('Votre contact 1vest')
    expect(q('.iv-contact__who .iv-avatar').textContent).toBe('GA')
    expect(q('.iv-contact__who .iv-avatar').getAttribute('aria-hidden')).toBe('true')
    expect(q('.iv-contact__name').textContent).toBe(contact.name)
    expect(q('.iv-contact__fn').textContent).toBe(contact.role)
    const [mail, call] = all('.iv-contact__lines a')
    expect(mail?.getAttribute('href')).toBe(`mailto:${contact.email}`)
    expect(nbsp(mail?.textContent)).toBe(`Écrire à ${contact.name} : ${contact.email}`)
    // The address breaks before « @ » only.
    expect(mail?.querySelector('wbr')?.nextSibling?.textContent).toBe('@exemple.example')
    expect(call?.getAttribute('href')).toBe('tel:+33100000017')
    expect(nbsp(call?.textContent)).toBe(`Appeler ${contact.name} : 01 00 00 00 17`)
  })

  it('without a phone, no phone line (D3 v240 `BO-32-contact-etats` 5)', () => {
    mount(<ContactCard contact={{ ...contact, phone: '', tel: '' }} />)
    expect(all('.iv-contact__lines a').length).toBe(1)
    expect(all('a[href^="tel:"]').length).toBe(0)
  })

  it('plain under a block’s title, and with no contact in the back office', () => {
    mount(<ContactCard contact={contact} plain level={4} />)
    expect(q('section').className).toBe('iv-contact iv-contact--plain')
    expect(document.querySelector('h4.iv-contact__title')).not.toBeNull()
    act(() => root?.render(<ContactCard />))
    expect(document.querySelector('.iv-contact__lines')).toBeNull()
    expect(nbsp(q('.iv-contact__none').textContent)).toBe(
      'Aucun contact n’est renseigné pour ce groupe : la carte n’est pas montrée au client.',
    )
  })
})

describe('PaymentCard, direct debit and payments received (D0 v46)', () => {
  it('the steps, the done one read « Fait : », the current one, and « Régler par virement »', () => {
    const switched = vi.fn()
    mount(
      <PaymentCard
        id="p"
        title="Règlement par prélèvement"
        status={{ tone: 'info', label: 'Prélevé' }}
        amount="20 000,00 €"
        rows={[
          { label: 'Mandat de prélèvement', value: 'MNDT-2026-00042 (fictif)' },
          { label: 'Compte prélevé', value: 'FR76 •••• 042 (fictif)', note: 'Compte au nom de X' },
        ]}
        steps={[
          { label: 'Prélevé le 03/12/2026', state: 'done' },
          { label: 'Prélevé, en cours de confirmation', detail: 'Cinq jours.', state: 'current' },
          { label: 'Reçu', detail: 'À partir du 10/12/2026.', state: 'todo' },
        ]}
        onSwitch={switched}
      />,
    )
    expect(q('.iv-pay__row:nth-child(2) dd .iv-amount__why').textContent).toBe('Compte au nom de X')
    const steps = q('ol.iv-pay__steps')
    expect(steps.getAttribute('aria-label')).toBe('Étapes du prélèvement')
    const items = all('.iv-pay__steps li')
    expect(items.map((li) => li.getAttribute('class'))).toEqual(['is-done', 'is-current', null])
    expect(items.map((li) => li.getAttribute('aria-current'))).toEqual([null, 'step', null])
    expect(nbsp(items[0]?.textContent)).toBe('Fait : Prélevé le 03/12/2026')
    expect(items[1]?.querySelector('div > span')?.textContent).toBe('Cinq jours.')
    expect(items[2]?.querySelector('.iv-sr')).toBeNull()
    const line = q('p.iv-pay__switch')
    expect(nbsp(line.firstChild?.textContent)).toBe('Vous préférez régler par virement ?')
    const button = q<HTMLButtonElement>('.iv-pay__switch .iv-button')
    expect(button.className).toBe('iv-button iv-button--tertiary iv-button--sm')
    act(() => button.click())
    expect(switched).toHaveBeenCalledTimes(1)
    // In the card's order: the rows, then the steps, then the switch.
    expect([...q('.iv-pay').children].map((child) => child.className)).toEqual([
      'iv-pay__head',
      'iv-pay__amount',
      'iv-pay__rows',
      'iv-sr',
      'iv-pay__steps',
      'iv-pay__switch',
    ])
  })

  it('an expected transfer offers the debit, after its state (D1 `Reglement`)', () => {
    const switched = vi.fn()
    mount(
      <PaymentCard
        id="p"
        title="Règlement par virement"
        status={{ tone: 'warning', label: 'Attendu' }}
        amount="20 400,00 €"
        rows={[{ label: 'Bénéficiaire', value: 'Fonds' }]}
        state={
          <PaymentStatus state="expected" title="Attendu">
            {'Pas encore reçu.'}
          </PaymentStatus>
        }
        onSwitch={switched}
        switchTo="direct_debit"
      />,
    )
    const line = q('p.iv-pay__switch')
    expect(nbsp(line.firstChild?.textContent)).toBe('Vous préférez régler par prélèvement ?')
    const button = q<HTMLButtonElement>('.iv-pay__switch .iv-button')
    expect(button.textContent).toBe('Régler par prélèvement')
    act(() => button.click())
    expect(switched).toHaveBeenCalledTimes(1)
    expect([...q('.iv-pay').children].map((child) => child.className)).toEqual([
      'iv-pay__head',
      'iv-pay__amount',
      'iv-pay__rows',
      'iv-sr',
      'iv-pay__state',
      'iv-pay__switch',
    ])
  })

  it('a debit sent back: the error notice first; a payment received: an estimate and its note', () => {
    mount(
      <PaymentCard
        id="p"
        title="Règlement par virement"
        status={{ tone: 'error', label: 'Prélèvement rejeté' }}
        notice={
          <PaymentStatus state="error" title="Votre banque a renvoyé le prélèvement">
            {'Réglez par virement.'}
          </PaymentStatus>
        }
        amount="20 000,00 €"
        rows={[{ label: 'Bénéficiaire', value: 'Fonds' }]}
      />,
    )
    expect([...q('.iv-pay').children].map((child) => child.className)).toEqual([
      'iv-pay__head',
      'iv-pay__state iv-pay__state--error',
      'iv-pay__amount',
      'iv-pay__rows',
      'iv-sr',
    ])
    expect(q('.iv-pay__state--error .iv-i').getAttribute('style')).toContain('warning')
    // A cancelled date: the error ground with the `cancel` icon (D0 v106, D1 `EcheanceAnnulee`).
    act(() =>
      root?.render(
        <PaymentStatus state="error" icon="cancel" title="Annulée le 08/11/2026">
          {'Rien ne vous a été versé.'}
        </PaymentStatus>,
      ),
    )
    expect(q('.iv-pay__state--error .iv-i').getAttribute('style')).toContain('--iv-icon-cancel')
    act(() =>
      root?.render(
        <PaymentCard
          id="p"
          title="Paiement du rachat"
          status={{ tone: 'neutral', label: 'Demande reçue' }}
          amount="1 307,75 €"
          estimate
          note="12,5 parts à 104,62 €."
          rows={[{ label: 'Compte crédité', value: 'FR76 (fictif)' }]}
        />,
      ),
    )
    expect(q('.iv-pay__amount').textContent).toBe('1 307,75 €Estimation')
    expect(q('.iv-pay__amount .iv-badge').className).toBe('iv-badge iv-badge--plain')
    expect(q('.iv-pay__amount + p.iv-pay__note').textContent).toBe('12,5 parts à 104,62 €.')
    expect(document.querySelector('.iv-pay__steps, .iv-pay__switch')).toBeNull()
  })
})
