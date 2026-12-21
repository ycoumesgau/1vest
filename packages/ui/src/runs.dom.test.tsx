// The back office's runs, a firm's statement, a vote and the payments of one order (D0 v47 and
// v48), in a DOM (happy-dom): what each piece writes and where, read against D0's previews.
import { act, type ReactNode } from 'react'
import { createRoot, type Root } from 'react-dom/client'
import { afterEach, describe, expect, it, vi } from 'vitest'
import { DataTable } from './app/content'
import { SideNav } from './app/navigation'
import { Resolution, type ResolutionVote } from './business/resolution'
import { RunAnomalies, RunFacts, RunGo, RunLayout, RunProgress } from './business/run'
import { Statement, type StatementTotals } from './business/statement'
import { PaymentCard } from './business/subscription'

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

describe('RunLayout (D0 v47)', () => {
  it('three steps: number or tick, a heading read with its place and state, the current one', () => {
    const edit = vi.fn()
    mount(
      <RunLayout
        label="Lancement d’une centralisation"
        steps={[
          { key: 'a', title: 'Choisir', state: 'done', summary: 'VCE 3, part A', onEdit: edit },
          { key: 'b', title: 'Aperçu', state: 'current', children: <p>corps</p> },
          { key: 'c', title: 'Exécuter', state: 'ready' },
        ]}
      />,
    )
    expect(q('ol.iv-run').getAttribute('aria-label')).toBe('Lancement d’une centralisation')
    const steps = all('li.iv-run__step')
    expect(steps.map((step) => step.className)).toEqual([
      'iv-run__step is-done',
      'iv-run__step is-current',
      'iv-run__step is-ready',
    ])
    expect(steps.map((step) => step.getAttribute('aria-current'))).toEqual([null, 'step', null])
    expect(all('.iv-run__head h3').map((h) => nbsp(h.textContent))).toEqual([
      'Étape 1 : Choisir, fait',
      'Étape 2 : Aperçu, en cours',
      'Étape 3 : Exécuter, prêt',
    ])
    const nums = all('.iv-run__num')
    expect(nums[0]?.querySelector('.iv-i')).not.toBeNull()
    expect(nums.map((n) => n.getAttribute('aria-hidden'))).toEqual(['true', 'true', 'true'])
    expect(nums[1]?.textContent).toBe('2')
    expect(q('.iv-run__summary').textContent).toBe('VCE 3, part A')
    const button = q<HTMLButtonElement>('.iv-run__head button')
    expect(button.textContent).toBe('Modifier le choix')
    expect(button.className).toBe('iv-button iv-button--tertiary iv-button--sm')
    act(() => button.click())
    expect(edit).toHaveBeenCalledOnce()
    // Only an open step has a body.
    expect(all('.iv-run__body')).toHaveLength(1)
    expect(steps[1]?.querySelector('.iv-run__body')?.textContent).toBe('corps')
  })

  it('a step to come reads « à venir »', () => {
    mount(<RunLayout label="L" steps={[{ key: 'a', title: 'Choisir', state: 'todo' }]} />)
    expect(nbsp(q('h3').textContent)).toBe('Étape 1 : Choisir, à venir')
    expect(q('li').className).toBe('iv-run__step is-todo')
  })

  it('facts in a row, anomalies said in words, « Bloquant » first, a link named in full', () => {
    mount(
      <>
        <RunFacts facts={[{ label: 'Montant total', value: '280 000,00 €' }]} />
        <RunAnomalies
          anomalies={[
            {
              key: 'a',
              title: 'La valeur de la part n’est pas saisie',
              detail: 'sans elle, aucune part ne peut être calculée.',
              blocking: true,
              href: '#nav',
              action: 'Saisir la valeur',
            },
            {
              key: 'b',
              title: '1 souscription est dans son délai de rétractation',
              detail: 'Elle reste dans le lancement, signalée.',
              href: '#s',
              action: 'Voir',
            },
          ]}
        />
      </>,
    )
    expect(q('dl.iv-run__facts > div > dt').textContent).toBe('Montant total')
    expect(q('dl.iv-run__facts > div > dd').textContent).toBe('280 000,00 €')
    expect(q('ul.iv-run__anomalies').getAttribute('aria-label')).toBe('Anomalies')
    const [blocking, signalled] = all('.iv-run__anomalies > li')
    expect(blocking?.className).toBe('is-blocking')
    expect(signalled?.className).toBe('')
    expect(blocking?.querySelector('.iv-i')?.getAttribute('style')?.includes('block')).toBe(true)
    expect(signalled?.querySelector('.iv-i')?.getAttribute('style')?.includes('warning')).toBe(true)
    expect(blocking?.querySelector('b')?.textContent).toBe('La valeur de la part n’est pas saisie')
    expect(nbsp(blocking?.querySelector('small')?.textContent)).toBe(
      'Bloquant : sans elle, aucune part ne peut être calculée.',
    )
    expect(signalled?.querySelector('small')?.textContent).toBe(
      'Elle reste dans le lancement, signalée.',
    )
    const link = blocking?.querySelector('a') as HTMLAnchorElement
    expect(link.className).toBe('iv-link iv-link--alone')
    expect(link.getAttribute('href')).toBe('#nav')
    expect(nbsp(link.textContent)).toBe('Saisir la valeur : La valeur de la part n’est pas saisie')
  })

  it('the run: its warning read before the button; locked, the button says why', () => {
    const run = vi.fn()
    mount(
      <RunGo
        action="Exécuter la centralisation"
        note="Chaque souscription reçoit ses parts."
        onRun={run}
      />,
    )
    expect(q('.iv-run__go > p > span:last-child').textContent).toBe(
      "Un lancement ne s'annule pas dans l'application. Chaque souscription reçoit ses parts.",
    )
    const go = q<HTMLButtonElement>('.iv-run__go > button')
    expect(go.className).toBe('iv-button iv-button--primary')
    act(() => go.click())
    expect(run).toHaveBeenCalledOnce()
    act(() =>
      root?.render(<RunGo action="Exécuter la centralisation" note="Ignorée" onRun={run} locked />),
    )
    const locked = q<HTMLButtonElement>('.iv-run__go > button')
    expect(locked.className).toBe('iv-button iv-button--primary is-locked')
    expect(locked.getAttribute('aria-disabled')).toBe('true')
    expect(locked.querySelector('.iv-i')?.getAttribute('style')?.includes('lock')).toBe(true)
    const why = q('.iv-run__go > p')
    expect(locked.getAttribute('aria-describedby')).toBe(why.id)
    expect(why.textContent).toBe("Une anomalie bloquante reste à lever dans l'aperçu.")
    act(() => locked.click())
    expect(run).toHaveBeenCalledOnce()
  })

  it('under way: a status in words and a bar of the files done', () => {
    mount(<RunProgress count="2 souscriptions sur 3" done={2} total={3} />)
    const status = q('.iv-run__progress')
    expect(status.getAttribute('role')).toBe('status')
    expect(nbsp(status.querySelector('span')?.textContent)).toBe(
      'Exécution en cours : 2 souscriptions sur 3. Gardez cette page ouverte.',
    )
    const bar = q('.iv-progress')
    expect(bar.getAttribute('role')).toBe('progressbar')
    expect(bar.getAttribute('aria-label')).toBe('Avancement du lancement')
    expect([bar.getAttribute('aria-valuenow'), bar.getAttribute('aria-valuemax')]).toEqual([
      '2',
      '3',
    ])
    expect(q<HTMLElement>('.iv-progress > span').style.width).toBe('66%')
  })

  it('the bar never draws more than the run, nor a full bar for a run with nothing to do', () => {
    mount(<RunProgress count="0 sur 0" done={0} total={0} />)
    expect(q<HTMLElement>('.iv-progress > span').style.width).toBe('0%')
    act(() => root?.render(<RunProgress count="4 sur 3" done={4} total={3} />))
    expect(q<HTMLElement>('.iv-progress > span').style.width).toBe('100%')
    expect(q('.iv-progress').getAttribute('aria-valuenow')).toBe('3')
    act(() => root?.render(<RunProgress count="0 sur 3" done={-1} total={3} />))
    expect(q<HTMLElement>('.iv-progress > span').style.width).toBe('0%')
    expect(q('.iv-progress').getAttribute('aria-valuenow')).toBe('0')
  })
})

describe('DataTable rows heads and groups (D0 v47)', () => {
  type Line = { key: string; who: string; ref?: string; amount: string }
  const columns = [
    { key: 'who', header: 'Client', cell: (l: Line) => l.who, sub: (l: Line) => l.ref },
    { key: 'base', header: 'Encours', cell: () => '1 €', numeric: true },
    { key: 'amount', header: 'Montant', cell: (l: Line) => l.amount, numeric: true },
  ]
  it('the first column heads its rows, with a second line', () => {
    mount(
      <DataTable
        id="t"
        caption="Souscriptions"
        hideCaption
        wrap="iv-run__table"
        rowHead
        columns={columns}
        rows={[{ key: 'a', who: 'Camille', ref: 'SOUS-1', amount: '2 €' }]}
        rowKey={(l) => l.key}
      />,
    )
    expect(q('.iv-run__table').getAttribute('role')).toBe('region')
    expect(document.querySelector('.iv-datatable-wrap')).toBeNull()
    expect(q('caption').className).toBe('iv-sr')
    const head = q('tbody th')
    expect(head.className).toBe('iv-datatable__rowhead')
    expect(head.getAttribute('scope')).toBe('row')
    expect(head.innerHTML).toBe('Camille<small>SOUS-1</small>')
    expect(all('tbody td')).toHaveLength(2)
  })

  it('a total whose label spans columns (D2 PAR-52): one cell per column left', () => {
    mount(
      <DataTable
        id="t"
        caption="Encours"
        columns={columns}
        rows={[{ key: 'a', who: 'Camille', amount: '2 €' }]}
        rowKey={(l) => l.key}
        total={{ label: 'Total, du 01/10 au 27/11/2026', values: { amount: '2 €' }, span: 2 }}
      />,
    )
    const cells = all('tfoot tr > *')
    expect(cells.map((c) => [c.tagName, c.getAttribute('colspan'), c.textContent])).toEqual([
      ['TH', '2', 'Total, du 01/10 au 27/11/2026'],
      ['TD', null, '2 €'],
    ])
  })

  it('a row without a second line writes no empty <small>; the row head keeps level and label', () => {
    mount(
      <DataTable
        id="t"
        caption="Souscriptions"
        rowHead
        stack
        level={() => 2}
        columns={columns}
        rows={[{ key: 'a', who: 'Camille', amount: '2 €' }]}
        rowKey={(l) => l.key}
      />,
    )
    const head = q<HTMLElement>('tbody th')
    expect(head.innerHTML).toBe('Camille')
    expect(head.getAttribute('data-label')).toBe('Client')
    expect(head.style.getPropertyValue('--level')).toBe('2')
    expect(all('tbody td').map((td) => td.className)).toEqual(['is-num', 'is-num'])
  })

  it('the open row (D0 v49): one row at a time reads aria-current="true"', () => {
    const table = (open?: string) => (
      <DataTable
        id="t"
        caption="Ordres"
        columns={columns}
        rows={[
          { key: 'a', who: 'A', amount: '1' },
          { key: 'b', who: 'B', amount: '2' },
        ]}
        rowKey={(l) => l.key}
        open={open}
      />
    )
    mount(table('b'))
    expect(all('tbody tr').map((tr) => tr.getAttribute('aria-current'))).toEqual([null, 'true'])
    act(() => root?.render(table()))
    expect(document.querySelector('tbody tr[aria-current]')).toBeNull()
  })

  it('a one-column table with a subtotal never spans 0 columns', () => {
    mount(
      <DataTable
        id="t"
        caption="Lignes"
        columns={[columns[0] as (typeof columns)[number]]}
        rows={[]}
        groups={[{ key: 'g', label: 'VCE 3', subtotal: '1 €', rows: [] }]}
        rowKey={(l) => l.key}
      />,
    )
    expect(q('tr.is-group th').getAttribute('colspan')).toBe('1')
  })

  it('the subtotal takes the class and the label of the last column; an empty second line is none', () => {
    mount(
      <DataTable
        id="t"
        caption="Lignes"
        rowHead
        stack
        columns={[
          { key: 'who', header: 'Client', cell: (l: Line) => l.who, sub: () => '' },
          { key: 'state', header: 'État', cell: () => 'Prêt' },
        ]}
        rows={[]}
        groups={[
          { key: 'g', label: 'VCE 3', subtotal: '2', rows: [{ key: 'a', who: 'A', amount: '1' }] },
        ]}
        rowKey={(l) => l.key}
      />,
    )
    const subtotal = q('tr.is-group td')
    expect([subtotal.className, subtotal.getAttribute('data-label')]).toEqual(['', 'État'])
    expect(q('tbody tr:not(.is-group) th').innerHTML).toBe('A')
  })

  it('a group per tbody, opened by its label and its subtotal in the last column', () => {
    mount(
      <DataTable
        id="t"
        caption="Lignes"
        rowHead
        columns={columns}
        rows={[]}
        groups={[
          {
            key: 'g1',
            label: 'VCE 3, part A',
            subtotal: '200,28 €',
            rows: [{ key: 'a', who: 'A', amount: '1' }],
          },
          { key: 'g2', label: 'VFC 3, part A', rows: [{ key: 'b', who: 'B', amount: '2' }] },
        ]}
        rowKey={(l) => l.key}
      />,
    )
    const bodies = all('tbody')
    expect(bodies).toHaveLength(2)
    const group = bodies[0]?.querySelector('tr') as HTMLElement
    expect(group.className).toBe('is-group')
    const label = group.querySelector('th') as HTMLElement
    expect(label.getAttribute('scope')).toBe('rowgroup')
    expect(label.className).toBe('iv-datatable__rowhead')
    expect(label.getAttribute('colspan')).toBe('2')
    expect(label.textContent).toBe('VCE 3, part A, sous-total')
    const subtotal = group.querySelector('td') as HTMLElement
    expect([subtotal.className, subtotal.textContent]).toEqual(['is-num', '200,28 €'])
    expect(bodies[0]?.querySelectorAll('tr')).toHaveLength(2)
    // Without a subtotal the label spans the row and says nothing of one.
    const bare = bodies[1]?.querySelector('tr.is-group th') as HTMLElement
    expect([bare.getAttribute('colspan'), bare.textContent]).toEqual(['3', 'VFC 3, part A'])
  })
})

describe('Statement (D0 v47, root iv-stmt since v48)', () => {
  const base = {
    id: 's',
    period: '3e trimestre 2026',
    from: '01/07/2026',
    to: '30/09/2026',
    issued: '02/11/2026',
    groups: [
      {
        key: 'g',
        label: 'VCE 3, part A',
        subtotal: '200,28 €',
        lines: [
          { key: 'a', client: 'Camille', base: '1 €', rate: '0,70 %', days: '92', amount: '1 €' },
          {
            key: 'b',
            client: 'Inès',
            note: 'Entrée le 21/08/2026',
            base: '1 €',
            rate: '0,70 %',
            days: '41',
            amount: '1 €',
          },
        ],
      },
    ],
    totals: { net: '855,27 €', vat: { rate: '20 %', amount: '171,05 €', gross: '1 026,32 €' } },
  }
  it('the firm’s view: title and state, period, number, downloads, steps, lines, totals', () => {
    const pdf = vi.fn()
    mount(
      <Statement
        {...base}
        stage="issued"
        number="RET-2026-T3-014"
        onPdf={pdf}
        onSheet={() => undefined}
        actions={{ text: 'Validez-la.', buttons: <button type="button">Valider</button> }}
      />,
    )
    expect(q('section.iv-stmt').getAttribute('aria-labelledby')).toBe('s')
    const title = q('h3.iv-stmt__title')
    expect(title.id).toBe('s')
    expect(title.textContent).toBe('Relevé de rétrocessions, 3e trimestre 2026Émis')
    expect(title.querySelector('.iv-badge')?.className).toBe('iv-badge iv-badge--info')
    expect(q('.iv-stmt__meta').textContent).toBe(
      'Du 01/07/2026 au 30/09/2026 · émis le 02/11/2026 · n° RET-2026-T3-014',
    )
    const downloads = all('.iv-stmt__downloads button')
    expect(downloads.map((b) => nbsp(b.textContent))).toEqual([
      'PDF du relevé',
      'Tableur : les lignes du relevé',
    ])
    act(() => downloads[0]?.click())
    expect(pdf).toHaveBeenCalledOnce()
    expect(q('ol.iv-stmt__steps').getAttribute('aria-label')).toBe('Étapes du relevé')
    const steps = all('.iv-stmt__steps > li')
    expect(steps.map((s) => s.className)).toEqual(['is-done is-current', '', '', ''])
    // The tick on every step done, none on the steps to come.
    expect(steps.map((s) => s.querySelectorAll('.iv-i').length)).toEqual([1, 0, 0, 0])
    expect(steps.map((s) => nbsp(s.textContent))).toEqual([
      'État du relevé : Émis',
      'Facture reçue',
      'Approuvé',
      'Payé',
    ])
    expect(steps[0]?.getAttribute('aria-current')).toBe('step')
    expect(q('.iv-stmt__table').getAttribute('aria-labelledby')).toBe('s-t')
    expect(q('caption').textContent).toBe('Lignes du relevé, par fonds et part, puis par client')
    expect(all('thead th').map((th) => th.textContent)).toEqual([
      'Fonds, part et client',
      'Assiette',
      'Taux annuel',
      'Jours',
      'Montant',
    ])
    expect(q('tr.is-group th').getAttribute('colspan')).toBe('4')
    expect(all('tbody th.iv-datatable__rowhead')[2]?.innerHTML).toBe(
      'Inès<small>Entrée le 21/08/2026</small>',
    )
    // The totals sit after the table, outside it.
    expect(q('.iv-stmt__table').nextElementSibling?.className).toBe('iv-stmt__totals')
    const totals = all('.iv-stmt__totals > div')
    expect(totals.map((d) => [d.className, nbsp(d.textContent)])).toEqual([
      ['', 'Total hors taxes, 2 lignes855,27 €'],
      ['', 'TVA à 20 %171,05 €'],
      ['is-total', 'Total toutes taxes comprises1 026,32 €'],
    ])
    expect(q('.iv-stmt__actions > p').textContent).toBe('Validez-la.')
    expect(q('.iv-stmt__actions > button').textContent).toBe('Valider')
  })

  it('the back office: the firm first; held: « En attente », the stage kept, the notice', () => {
    mount(
      <Statement
        {...base}
        stage="invoice"
        held
        firm="Hélianthe Patrimoine"
        notice={<div className="iv-banner">Attestation</div>}
      />,
    )
    expect(q('.iv-stmt__meta').textContent).toBe(
      'Hélianthe Patrimoine · du 01/07/2026 au 30/09/2026 · émis le 02/11/2026',
    )
    expect(q('.iv-stmt__title .iv-badge').className).toBe('iv-badge iv-badge--warning')
    expect(q('.iv-stmt__title .iv-badge').textContent).toBe('En attente')
    const steps = all('.iv-stmt__steps > li')
    expect(steps.map((s) => nbsp(s.textContent))).toEqual([
      'Fait : Émis',
      'État du relevé : Facture reçue',
      'Approuvé',
      'Payé',
    ])
    expect(steps.map((s) => s.className)).toEqual(['is-done', 'is-done is-current', '', ''])
    expect(steps[1]?.getAttribute('aria-current')).toBe('step')
    expect(steps[0]?.getAttribute('aria-current')).toBeNull()
    expect(q('.iv-stmt__steps').nextElementSibling?.className).toBe('iv-banner')
    expect(document.querySelector('.iv-stmt__downloads')).toBeNull()
    expect(document.querySelector('.iv-stmt__actions')).toBeNull()
  })

  it('paid: a success Badge; under the VAT franchise, one « Total »', () => {
    mount(<Statement {...base} stage="paid" totals={{ net: '855,27 €' }} />)
    expect(q('.iv-stmt__title .iv-badge').className).toBe('iv-badge iv-badge--success')
    expect(all('.iv-stmt__totals > div').map((d) => [d.className, nbsp(d.textContent)])).toEqual([
      ['is-total', 'Total855,27 €'],
    ])
  })
})

describe('Statement, its variants', () => {
  const one = {
    id: 's',
    period: '3e trimestre 2026',
    from: '01/07/2026',
    to: '30/09/2026',
    issued: '02/11/2026',
    stage: 'approved' as const,
    groups: [
      {
        key: 'g',
        label: 'VCE 3',
        subtotal: '1 €',
        lines: [{ key: 'a', client: 'A', base: '1', rate: '1', days: '1', amount: '1' }],
      },
    ],
  }
  it('level 4, the ticks of the steps done, links to the files for a server page', () => {
    mount(
      <Statement
        {...one}
        level={4}
        pdfHref="/r.pdf"
        sheetHref="/r.xlsx"
        totals={{ net: '1 €', vat: { rate: '20 %', amount: '0,20 €', gross: '1,20 €' } }}
      />,
    )
    expect(q('h4.iv-stmt__title').id).toBe('s')
    expect(document.querySelector('h3')).toBeNull()
    expect(all('.iv-stmt__steps > li').map((s) => s.querySelectorAll('.iv-i').length)).toEqual([
      1, 1, 1, 0,
    ])
    const links = all('.iv-stmt__downloads a')
    expect(links.map((a) => [a.getAttribute('href'), a.hasAttribute('download')])).toEqual([
      ['/r.pdf', true],
      ['/r.xlsx', true],
    ])
    expect(document.querySelector('.iv-stmt__downloads button')).toBeNull()
    expect(nbsp(q('.iv-stmt__totals dt').textContent)).toBe('Total hors taxes, 1 ligne')
  })

  it('the page’s subject (D2 PAR-53): a heading of its level, a line under the fund, the firm’s column', () => {
    mount(
      <Statement
        {...one}
        level={2}
        groups={one.groups.map((g) => ({ ...g, sub: 'Valeur des parts au 30/09/2026' }))}
        caption="Lignes du relevé, par fonds et part, puis par foyer, client et souscripteur"
        whoHeader="Fonds et part, client et souscripteur"
        totals={{ net: '1 €' }}
      />,
    )
    expect(q('h2.iv-stmt__title').id).toBe('s')
    expect(q('tr.is-group th small').textContent).toBe('Valeur des parts au 30/09/2026')
    expect(q('.iv-stmt__table caption').textContent).toBe(
      'Lignes du relevé, par fonds et part, puis par foyer, client et souscripteur',
    )
    expect(q('.iv-stmt__table thead th').textContent).toBe('Fonds et part, client et souscripteur')
  })

  it('one page of a long statement: the count is the whole statement’s', () => {
    mount(
      <Statement
        {...one}
        totals={{
          net: '9 €',
          lines: 57,
          vat: { rate: '20 %', amount: '1,80 €', gross: '10,80 €' },
        }}
        pagination={<nav className="iv-pagination" aria-label="Pages du relevé" />}
      />,
    )
    // The pages go under the table, before the totals.
    expect(q('.iv-stmt__table').nextElementSibling?.className).toBe('iv-pagination')
    expect(q('nav.iv-pagination').nextElementSibling?.className).toBe('iv-stmt__totals')
    expect(nbsp(q('.iv-stmt__totals dt').textContent)).toBe('Total hors taxes, 57 lignes')
    // A paged statement gives the whole count: the type refuses one without it.
    const paged = (
      // @ts-expect-error `totals.lines` is required with `pagination`
      <Statement {...one} totals={{ net: '9 €' }} pagination={<nav />} />
    )
    expect(paged.type).toBe(Statement)
    // A VAT line always comes with its total, all taxes included.
    // @ts-expect-error `vat.gross` is required
    const bare: StatementTotals = { net: '1 €', vat: { rate: '20 %', amount: '0,20 €' } }
    expect(bare.vat?.rate).toBe('20 %')
  })

  it('the badge of each stage, and « 0 ligne » in French, "0 lines" in English', () => {
    const empty = {
      ...one,
      groups: [],
      totals: { net: '0 €', vat: { rate: '20 %', amount: '0 €', gross: '0 €' } },
    }
    mount(<Statement {...empty} stage="invoice" />)
    const badge = () => q('.iv-stmt__title .iv-badge')
    expect([badge().className, badge().textContent]).toEqual([
      'iv-badge iv-badge--info',
      'Facture reçue',
    ])
    expect(nbsp(q('.iv-stmt__totals dt').textContent)).toBe('Total hors taxes, 0 ligne')
    act(() => root?.render(<Statement {...empty} stage="approved" />))
    expect([badge().className, badge().textContent]).toEqual([
      'iv-badge iv-badge--info',
      'Approuvé',
    ])
    act(() => root?.render(<Statement {...empty} stage="approved" locale="en" />))
    expect(q('.iv-stmt__totals dt').textContent).toBe('Total before taxes, 0 lines')
  })
})

describe('Resolution (D0 v47)', () => {
  const votes: ResolutionVote[] = [
    { key: 'm', entity: 'Montclar Investissements SAS', weight: 1.25, canVote: true },
    { key: 'p', entity: 'Montclar Participations SCA', weight: 0.4, canVote: false },
  ]
  const common = { id: 'r', number: 1, of: 3, title: 'Prolongation', text: 'Prolonger d’un an.' }
  it('open: « À voter », a radio group per entity with nothing chosen, the signer’s rule', () => {
    const vote = vi.fn()
    mount(<Resolution {...common} votes={votes} onVote={vote} closes="15/12/2026 à 18 h" />)
    expect(q('article.iv-resolution').getAttribute('aria-labelledby')).toBe('r')
    expect(q('.iv-resolution__num').textContent).toBe('Résolution 1 sur 3')
    expect(q('h3.iv-resolution__title').id).toBe('r')
    const badge = q('.iv-resolution__head > .iv-badge')
    expect([badge.className, badge.textContent]).toEqual(['iv-badge iv-badge--warning', 'À voter'])
    expect(q('.iv-resolution__text').textContent).toBe('Prolonger d’un an.')
    expect(q('ul.iv-resolution__votes').getAttribute('aria-label')).toBe('Votes de vos entités')
    const [first, second] = all('li.iv-vote')
    expect(first?.querySelector('.iv-vote__entity')?.textContent).toBe(
      'Montclar Investissements SAS',
    )
    expect(nbsp(first?.querySelector('.iv-vote__meta')?.textContent)).toBe(
      '1,25 % des engagements du fonds',
    )
    const group = first?.querySelector('.iv-segmented') as HTMLElement
    expect(group.getAttribute('role')).toBe('radiogroup')
    expect(group.getAttribute('aria-label')).toBe('Vote de Montclar Investissements SAS')
    const radios = [...group.querySelectorAll('button')]
    expect(radios.map((r) => r.textContent)).toEqual(['Pour', 'Contre', 'Abstention'])
    expect(radios.map((r) => r.getAttribute('aria-checked'))).toEqual(['false', 'false', 'false'])
    // Nothing chosen yet: the first option holds the tab stop, so the keyboard reaches the vote.
    expect(radios.map((r) => r.tabIndex)).toEqual([0, -1, -1])
    act(() => radios[1]?.click())
    expect(vote).toHaveBeenCalledWith('m', 'against')
    expect(second?.querySelector('.iv-vote__none')?.textContent).toBe(
      'Vote à donner par un signataire',
    )
    expect(second?.querySelector('.iv-segmented')).toBeNull()
    expect(q('.iv-resolution__later').textContent).toBe(
      "Vote ouvert jusqu'au 15/12/2026 à 18 h. Le résultat est donné à la clôture.",
    )
    expect(document.querySelector('.iv-tally')).toBeNull()
    act(() =>
      root?.render(
        <Resolution
          {...common}
          votes={votes.map((v) => (v.canVote ? { ...v, choice: 'for' as const } : v))}
        />,
      ),
    )
    expect(all('[role="radio"]').map((r) => r.getAttribute('aria-checked'))).toEqual([
      'true',
      'false',
      'false',
    ])
    expect(q('.iv-resolution__head > .iv-badge').textContent).toBe('À voter')
  })

  it('no entity this person may sign for, nothing sent: « En cours », never « Voté »', () => {
    // D1 (suite) v57 `ConsultationEtats` 7 a: neutral « En cours », and one entity's own label.
    mount(<Resolution {...common} votes={votes.filter((v) => !v.canVote)} />)
    const badge = q('.iv-resolution__head > .iv-badge')
    expect([badge.className, badge.textContent]).toEqual(['iv-badge', 'En cours'])
    expect(q('ul.iv-resolution__votes').getAttribute('aria-label')).toBe('Vote de votre entité')
    act(() => root?.render(<Resolution {...common} votes={[]} />))
    expect(q('.iv-resolution__head > .iv-badge').textContent).toBe('En cours')
    // One entity has sent its vote, another it may sign for has not: still « À voter ».
    const cast = { choice: 'for' as const, by: 'H. Montclar', date: '02/12/2026', time: '10:14' }
    act(() =>
      root?.render(
        <Resolution
          {...common}
          votes={[
            { ...(votes[0] as ResolutionVote), cast },
            { key: 'q', entity: 'Montclar Holding', weight: 0.2, canVote: true },
          ]}
        />,
      ),
    )
    expect(q('.iv-resolution__head > .iv-badge').textContent).toBe('À voter')
  })

  it('voted: who cast it and when, the word with a tick, « Voté »', () => {
    mount(
      <Resolution
        {...common}
        votes={votes.map((v) =>
          v.canVote
            ? {
                ...v,
                cast: {
                  choice: 'against' as const,
                  by: 'Hugues',
                  date: '02/12/2026',
                  time: '10:14',
                },
              }
            : v,
        )}
      />,
    )
    const badge = q('.iv-resolution__head > .iv-badge')
    expect([badge.className, badge.textContent]).toEqual(['iv-badge iv-badge--success', 'Voté'])
    // D0 v49: who voted and when, on a second line under the weight.
    expect(all('.iv-vote')[0]?.querySelectorAll('.iv-vote__meta')).toHaveLength(2)
    expect(all('.iv-vote__meta').map((m) => nbsp(m.textContent))).toEqual([
      '1,25 % des engagements du fonds',
      'Voté par Hugues le 02/12/2026 à 10:14',
      '0,40 % des engagements du fonds',
    ])
    expect(q('.iv-vote__cast').textContent).toBe('Contre')
    expect(q('.iv-vote__cast .iv-i')).not.toBeNull()
    expect(document.querySelector('.iv-segmented')).toBeNull()
  })

  it('closed: « Close », « Sans vote », the bar in words, the legend, the outcome as a word', () => {
    mount(
      <Resolution
        {...common}
        votes={votes}
        closes="ignorée"
        tally={{ for: 38, against: 49.5, abstain: 12.5, adopted: false, rule: 'Majorité : 50 %.' }}
      />,
    )
    expect(q('.iv-resolution__head > .iv-badge').className).toBe('iv-badge')
    expect(q('.iv-resolution__head > .iv-badge').textContent).toBe('Close')
    expect(all('.iv-vote__none').map((n) => n.textContent)).toEqual(['Sans vote', 'Sans vote'])
    // D1 (suite) v57 11: under the weight, why the entity has no vote.
    expect(all('.iv-vote')[0]?.querySelectorAll('.iv-vote__meta')[1]?.textContent).toBe(
      "Aucun signataire n'a voté avant la clôture",
    )
    expect(document.querySelector('.iv-segmented')).toBeNull()
    expect(document.querySelector('.iv-resolution__later')).toBeNull()
    const head = q('.iv-tally__head')
    expect(head.querySelector('span')?.textContent).toBe('Résultat de la consultation')
    expect(head.querySelector('.iv-badge')?.className).toBe('iv-badge')
    expect(head.querySelector('.iv-badge')?.textContent).toBe('Rejetée')
    const bar = q('.iv-tally__bar')
    expect(bar.getAttribute('role')).toBe('img')
    expect(nbsp(bar.getAttribute('aria-label'))).toBe(
      'Pour 38,0 %, contre 49,5 %, abstention 12,5 %',
    )
    expect(all('.iv-tally__bar > span').map((s) => [s.className, s.style.width])).toEqual([
      ['iv-tally__for', '38%'],
      ['iv-tally__against', '49.5%'],
      ['iv-tally__abstain', '12.5%'],
    ])
    expect(all('.iv-tally__legend > div').map((d) => [d.className, nbsp(d.textContent)])).toEqual([
      ['is-for', 'Pour38,0 %'],
      ['is-against', 'Contre49,5 %'],
      ['', 'Abstention12,5 %'],
    ])
    expect(q('.iv-tally__note').textContent).toBe(
      'En part des engagements de tous les investisseurs du fonds. Majorité : 50 %.',
    )
    act(() =>
      root?.render(
        <Resolution
          {...common}
          votes={votes}
          tally={{ for: 71.4, against: 18.2, abstain: 10.4, adopted: true }}
        />,
      ),
    )
    expect(q('.iv-tally__head .iv-badge').className).toBe('iv-badge iv-badge--success')
    expect(q('.iv-tally__head .iv-badge').textContent).toBe('Adoptée')
    expect(q('.iv-tally__note').textContent).toBe(
      'En part des engagements de tous les investisseurs du fonds.',
    )
    expect(document.querySelector('.iv-tally__legend .is-novote')).toBeNull()
  })

  it('holders who did not vote (D0 v49): « Sans vote » in the legend and the bar’s words; h2', () => {
    mount(
      <Resolution
        {...common}
        level={2}
        votes={votes}
        tally={{ for: 58.4, against: 21, abstain: 10.4, novote: 10.2, adopted: true }}
      />,
    )
    expect(q('h2.iv-resolution__title').id).toBe(common.id)
    expect(nbsp(q('.iv-tally__bar').getAttribute('aria-label'))).toBe(
      'Pour 58,4 %, contre 21,0 %, abstention 10,4 %, sans vote 10,2 %',
    )
    expect(all('.iv-tally__legend > div').map((d) => [d.className, nbsp(d.textContent)])).toEqual([
      ['is-for', 'Pour58,4 %'],
      ['is-against', 'Contre21,0 %'],
      ['', 'Abstention10,4 %'],
      ['is-novote', 'Sans vote10,2 %'],
    ])
    // The kit never makes up the share from rounded figures: 33,3 × 3 is a full turnout.
    act(() =>
      root?.render(
        <Resolution
          {...common}
          votes={votes}
          tally={{ for: 33.3, against: 33.3, abstain: 33.3, adopted: false }}
        />,
      ),
    )
    expect(nbsp(q('.iv-tally__bar').getAttribute('aria-label')).includes('sans vote')).toBe(false)
    expect(document.querySelector('.iv-tally__legend .is-novote')).toBeNull()
    expect(document.querySelector('h3.iv-resolution__title')).not.toBeNull()
  })
})

describe('PaymentCard, an order paid by the sum of its payments (D0 v47)', () => {
  it('« Reste à régler » above the amount, then the list of the order’s payments', () => {
    mount(
      <PaymentCard
        id="p"
        title="Règlement par virement"
        status={{ tone: 'warning', label: 'Attendu' }}
        label="remaining"
        amount="5 000,00 €"
        note="Sur un ordre de 20 000,00 €."
        rows={[{ label: 'Bénéficiaire', value: 'VCE 3' }]}
        onDownloadRib={() => undefined}
        payments={[
          {
            key: '1',
            label: 'Virement reçu le 26/11/2026',
            detail: 'Référence SOUS-2026-00042',
            amount: '15 000,00 €',
            status: { tone: 'success', label: 'Rapproché' },
          },
          {
            key: '2',
            label: 'Remboursement envoyé le 27/11/2026',
            amount: '− 500,00 €',
            status: { tone: 'neutral', label: 'Remboursé' },
          },
        ]}
        state={<div className="iv-pay__state">état</div>}
      />,
    )
    const order = [...q('section.iv-pay').children].map((node) => node.className || node.tagName)
    expect(order).toEqual([
      'iv-pay__head',
      'iv-pay__label',
      'iv-pay__amount',
      'iv-pay__note',
      'iv-pay__rows',
      'iv-sr',
      'iv-pay__actions',
      'iv-pay__listtitle',
      'iv-pay__list',
      'iv-pay__state',
    ])
    expect(q('p.iv-pay__label').textContent).toBe('Reste à régler')
    const title = q('h4.iv-pay__listtitle')
    expect([title.id, title.textContent]).toEqual(['p-l', 'Paiements de cet ordre'])
    expect(q('ul.iv-pay__list').getAttribute('aria-labelledby')).toBe('p-l')
    const [received, refund] = all('.iv-pay__list > li')
    expect(received?.querySelector('span')?.innerHTML).toBe(
      'Virement reçu le 26/11/2026<small>Référence SOUS-2026-00042</small>',
    )
    expect(received?.querySelector('b')?.textContent).toBe('15 000,00 €')
    expect(received?.querySelector('.iv-badge')?.className).toBe('iv-badge iv-badge--success')
    expect(refund?.querySelector('span')?.innerHTML).toBe('Remboursement envoyé le 27/11/2026')
    expect(refund?.querySelector('b')?.textContent).toBe('− 500,00 €')
    expect(refund?.querySelector('.iv-badge')?.className).toBe('iv-badge')
  })

  it('all received: « Total réglé » (D0 v49), no rows, and no list without payments', () => {
    mount(
      <PaymentCard
        id="p"
        title="Règlement"
        status={{ tone: 'success', label: 'Rapproché' }}
        label="settled"
        amount="20 000,00 €"
      />,
    )
    expect(q('.iv-pay__label').textContent).toBe('Total réglé')
    expect(document.querySelector('.iv-pay__rows')).toBeNull()
    expect(document.querySelector('.iv-pay__list')).toBeNull()
    act(() =>
      root?.render(
        <PaymentCard
          id="p"
          title="Règlement"
          status={{ tone: 'warning', label: 'Attendu' }}
          amount="20 000,00 €"
          payments={[]}
        />,
      ),
    )
    expect(document.querySelector('.iv-pay__label')).toBeNull()
    expect(document.querySelector('.iv-pay__listtitle')).toBeNull()
  })
})

describe('SideNav sub-entry (D0 v47)', () => {
  it('right after its entry, named after it; current, the entry is « true »', () => {
    mount(
      <SideNav
        label="Navigation"
        groups={[
          {
            items: [
              { href: '#home', label: 'Accueil', icon: 'home' },
              {
                href: '#firm',
                label: 'Cabinet',
                icon: 'settings',
                sub: [{ href: '#pay', label: 'Rémunération', current: true }],
              },
              { href: '#docs', label: 'Documents', icon: 'folder' },
            ],
          },
        ]}
      />,
    )
    const links = all('.iv-sidenav__nav a')
    expect(links.map((a) => a.getAttribute('href'))).toEqual(['#home', '#firm', '#pay', '#docs'])
    const sub = links[2] as HTMLElement
    expect(sub.className).toBe('iv-sidenav__sub')
    expect(sub.querySelector('.iv-i')).toBeNull()
    expect(nbsp(sub.textContent)).toBe('Cabinet : Rémunération')
    expect(nbsp(sub.querySelector('.iv-sidenav__label > .iv-sr')?.textContent)).toBe('Cabinet : ')
    expect(sub.getAttribute('aria-current')).toBe('page')
    expect(links[1]?.getAttribute('aria-current')).toBe('true')
    expect(links[0]?.getAttribute('aria-current')).toBeNull()
    expect(links[3]?.getAttribute('aria-current')).toBeNull()
  })
})
