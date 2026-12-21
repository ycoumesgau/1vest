import { PageHead } from '@1vest/portal/client'
import { Children, isValidElement, type ReactElement, type ReactNode } from 'react'
import { renderToStaticMarkup } from 'react-dom/server'
import { prerender } from 'react-dom/static'
import { beforeEach, describe, expect, it, vi } from 'vitest'
import type { CalendarItem } from '@/lib/calendar'
import type { Fund, FundDocument, Subscription } from '@/lib/core'
import type { GroupEntity, GroupLine, GroupView } from '@/lib/group'

// INV-21 for an LP team, one entity's line in one fund (D1 v257 `PositionInstit`, #647 point 2),
// with the frame's figures for SC Montclar Patrimoine in 1vest Direct Lending VIII; the same line
// before its fund communicates a value (`GroupeSansValeur`); and « Exporter », sent back to it.

const NOT_FOUND = new Error('not found')
vi.mock('next/navigation', () => ({
  notFound: () => {
    throw NOT_FOUND
  },
}))
vi.mock('@1vest/portal/server', () => ({
  locale: async () => 'fr',
  callCore: vi.fn(),
  caller: vi.fn(),
}))
const head = vi.hoisted(() => ({ props: null as unknown }))
vi.mock('@1vest/portal/client', () => ({
  PageHead: (props: unknown) => {
    head.props = props
    return null
  },
}))
const state = {
  view: null as GroupView | null,
  docs: [] as FundDocument[],
  fund: null as Partial<Fund> | null,
  subs: [] as Partial<Subscription>[],
  items: [] as CalendarItem[],
  exported: null as null | { bytes: Uint8Array; type: string; name: string },
}
vi.mock('@/lib/group', async (actual) => ({
  ...(await actual<typeof import('@/lib/group')>()),
  groupId: async () => (state.view ? 'g1' : null),
  readGroup: async () => state.view,
  groupExport: async () => state.exported,
}))
vi.mock('@/lib/core', async (actual) => {
  const real = await actual<typeof import('@/lib/core')>()
  return {
    ...real,
    api: {
      ...real.api,
      fund: async () => state.fund,
      documents: async () => state.docs,
      subscriptions: async () => state.subs,
    },
  }
})
vi.mock('@/lib/calendar', async (actual) => ({
  ...(await actual<typeof import('@/lib/calendar')>()),
  calendarItems: async () => state.items,
  institutional: async () => true,
  todayOf: () => '2026-12-02',
}))
const { default: Page } = await import('@/app/(espace)/engagements/[entite]/[fonds]/page')
const { GET } = await import('@/app/(espace)/groupe/export/route')
const { default: Commitments } = await import('@/app/(espace)/engagements/page')

const SC = 'SC Montclar Patrimoine'
/** The perimeter the page gives its head (`PageHead`'s overline, D1 v257 and v261). */
const overlineOf = (page: ReactElement) => {
  const kids = (page.props as { children?: ReactNode }).children
  const head = Children.toArray(kids).find(
    (k): k is ReactElement<{ overline?: string }> => isValidElement(k) && k.type === PageHead,
  )
  return head?.props.overline
}
const PD8 = { id: 'pd8', name: '1vest Direct Lending VIII', shortName: null }
const LINE: GroupLine = {
  holderId: 'h2',
  fund: PD8,
  figuresAt: '2026-09-30',
  simulated: true,
  committed: 300_000_000,
  called: 135_000_000,
  uncalled: 165_000_000,
  paidIn: 135_000_000,
  distributed: 2_700_000,
  value: 141_200_000,
  unvalued: [],
  dpi: 0.02,
  rvpi: 1.05,
  tvpi: 1.07,
  yearlyReturnBp: 830,
  calls: 3,
  distributions: 1,
  confirmedAt: null,
}
const viewOf = (line: GroupLine): GroupView => ({
  group: { id: 'g1', name: 'Groupe Montclar' },
  reader: { groupRole: 'team_admin' },
  figuresAt: line.figuresAt ? { from: line.figuresAt, to: line.figuresAt } : null,
  today: '2026-12-02',
  entities: [
    {
      holderId: 'h2',
      name: SC,
      legalForm: 'SC',
      registration: null,
      city: 'Lyon',
      file: null,
      committed: line.committed,
      pending: [],
      value: line.value ?? 0,
      unitsHeld: true,
      people: 3,
    },
  ],
  lines: [line],
  byEntity: [{ ...line }],
  total: { ...line },
  simulated: line.simulated,
  contact: null,
})
const doc = (id: string, over: Partial<FundDocument>): FundDocument => ({
  id,
  category: 'report',
  title: id,
  mimeType: 'application/pdf',
  sizeBytes: 1000,
  publishedAt: '2026-10-01',
  ...over,
})

const flat = (s: string) =>
  s
    .replace(/<[^>]+>/g, ' ')
    .replace(/&#x27;/g, '’')
    .replace(/&quot;/g, '"')
    .replace(/&nbsp;/g, ' ')
    .replace(/&amp;/g, '&')
    .replace(/\s+/g, ' ')
    .trim()
const render = async (entite = 'h2', fonds = 'pd8', query: Record<string, string> = {}) =>
  renderToStaticMarkup(
    await Page({
      params: Promise.resolve({ entite, fonds }),
      searchParams: Promise.resolve(query),
    }),
  )
/** The figure grid as « label | value | sub » lines, as a wide screen reads it. */
const figures = (html: string) => {
  const root = document.createElement('div')
  root.innerHTML = html
  for (const narrow of root.querySelectorAll('.inv-narrow-only')) narrow.remove()
  return [...root.querySelectorAll('.iv-perf__item')].map((item) =>
    [...item.querySelectorAll('dt, .iv-perf__value, .iv-perf__sub')]
      .map((e) => flat(e.innerHTML))
      .join(' | '),
  )
}
const notes = (html: string) =>
  [...(/iv-perf__notes">(.*?)<\/div>/.exec(html)?.[1] ?? '').matchAll(/<p>(.*?)<\/p>/g)].map(
    ([, p]) => flat(p ?? ''),
  )

beforeEach(() => {
  state.view = viewOf(LINE)
  state.fund = { id: 'pd8', name: PD8.name, assetClass: 'private_debt', documents: [] }
  state.docs = []
  state.subs = []
  state.items = []
  state.exported = null
})

describe('one entity’s line in one fund (D1 v257 `PositionInstit`)', () => {
  it('writes the frame’s figures, their notes and « Exporter » for that line', async () => {
    const html = await render()
    expect(flat(html)).toContain('Dette privée · engagement de SC Montclar Patrimoine Confirmé')
    expect(head.props).toEqual({
      title: '1vest Direct Lending VIII',
      back: { href: '/engagements', label: 'Portefeuille' },
      overline: 'SC Montclar Patrimoine',
    })
    expect(figures(html)).toEqual([
      'Engagé | 3 000 000,00 € | dont 1 650 000,00 € non appelés',
      'Appelé | 1 350 000,00 € | 45 % de l’engagement, 3 appels payés',
      'Distribué | 27 000,00 € | 1 distribution reçue',
      'Valeur restante | 1 412 000,00 € | au 30/09/2026, dernière valeur communiquée',
      'TVPI | 1,07x | DPI 0,02x · RVPI 1,05x',
      'TRI net | 8,3 % à date',
    ])
    expect(notes(html)).toEqual([
      'Chiffres nets de frais, calculés avec la dernière valeur communiquée par le fonds, datée du 30/09/2026. Ce sont les chiffres de la ligne « 1vest Direct Lending VIII » de SC Montclar Patrimoine dans « Chiffres du groupe ».',
      'Les rendements sont à date tant que le fonds n’a pas tout distribué : ils reposent en partie sur une valeur, pas seulement sur des sommes versées.',
      'Les performances passées ne préjugent pas des performances futures.',
      'Exemple de démonstration : valeurs de part simulées pour 1vest Direct Lending VIII.',
    ])
    expect(html.includes('href="/groupe/export?depuis=position&amp;entite=h2&amp;fonds=pd8"')).toBe(
      true,
    )
    // No failure, no banner.
    expect(html.includes('iv-banner--error')).toBe(false)
  })

  it('counts one call, no distribution, and says « Trop récent » under twelve months', async () => {
    state.view = viewOf({ ...LINE, calls: 1, distributions: 0, yearlyReturnBp: null })
    const grid = figures(await render())
    expect(grid[1]).toBe('Appelé | 1 350 000,00 € | 45 % de l’engagement, 1 appel payé')
    expect(grid[2]).toBe('Distribué | 27 000,00 € | aucune distribution pour l’instant')
    expect(grid[5]).toBe('TRI net | Trop récent pour être calculé')
  })

  it('gives no share of a commitment the line does not hold', async () => {
    state.view = viewOf({ ...LINE, committed: 0, uncalled: 0, calls: 2 })
    expect(figures(await render())[1]).toBe('Appelé | 1 350 000,00 € | 2 appels payés')
  })

  it('waits for the fund’s first value: « Non communiquée », « — », no « à date »', async () => {
    state.view = viewOf({
      ...LINE,
      figuresAt: null,
      simulated: false,
      called: 60_000_000,
      uncalled: 240_000_000,
      distributed: 0,
      value: null,
      unvalued: [{ id: 'pd8', name: PD8.name }],
      dpi: 0,
      rvpi: null,
      tvpi: null,
      yearlyReturnBp: null,
      calls: 1,
      distributions: 0,
      confirmedAt: null,
    })
    const html = await render()
    expect(figures(html)).toEqual([
      'Engagé | 3 000 000,00 € | dont 2 400 000,00 € non appelés',
      'Appelé | 600 000,00 € | 20 % de l’engagement, 1 appel payé',
      'Distribué | 0,00 € | aucune distribution pour l’instant',
      'Valeur restante | Non communiquée | le fonds n’a pas encore communiqué de valeur',
      'TVPI | — pas encore calculé | DPI 0,00x · RVPI à la première valeur',
      'TRI net | — pas encore calculé | à la première valeur communiquée',
    ])
    // D1 v260 `PositionInstitEtats`: the day of the sums, no « à date », no line's sentence.
    expect(notes(html)).toEqual([
      'Chiffres nets de frais, sommes au 02/12/2026. Le fonds n’a pas encore communiqué de valeur : la valeur restante, le RVPI, le TVPI et le TRI net s’affichent avec la première valeur communiquée.',
      'Les performances passées ne préjugent pas des performances futures.',
    ])
  })

  it('lists the entity’s documents of this fund and the fund’s of its class, three at most', async () => {
    state.subs = [
      { id: 's1', holderId: 'h2', fundId: 'pd8', shareClassId: 'c1' },
      { id: 's2', holderId: 'h2', fundId: 'other', shareClassId: 'c9' },
      { id: 's3', holderId: 'h9', fundId: 'pd8', shareClassId: 'c2' },
    ]
    state.docs = [
      doc('call-notice', { subscriptionId: 's1', publishedAt: '2026-11-25' }),
      doc('other-fund', { subscriptionId: 's2', publishedAt: '2026-11-30' }),
      doc('no-order', { subscriptionId: null, publishedAt: '2026-11-29' }),
      doc('old-notice', { subscriptionId: 's1', publishedAt: '2025-07-10' }),
    ]
    state.fund = {
      ...state.fund,
      documents: [
        doc('report', { shareClassId: null, publishedAt: '2026-10-15' }),
        doc('class-c1', { shareClassId: 'c1', publishedAt: '2026-09-15' }),
        doc('class-c2', { shareClassId: 'c2', publishedAt: '2026-11-28' }),
      ],
    }
    const html = await render()
    const shown = [...html.matchAll(/href="\/documents\/([^"?]+)/g)].map(([, id]) => id)
    expect(shown).toEqual(['call-notice', 'report', 'class-c1'])
    expect(flat(html)).toContain('Documents de ce fonds pour l’entité')
    expect(flat(html).includes('Aucun document de ce fonds')).toBe(false)
  })

  it('lists the entity’s notices of this fund, a call by its tranche and amount (#660)', async () => {
    const event = (subjectId: string, over: Partial<CalendarItem>): CalendarItem => ({
      key: subjectId,
      kind: 'capital_call',
      date: '2026-12-18',
      status: 'to_pay',
      subjectId,
      holder: { id: 'h2', name: SC },
      fund: PD8,
      amount: 30_000_000,
      currency: 'EUR',
      perUnit: null,
      commitmentShareBp: null,
      units: null,
      tranche: 4,
      first: false,
      example: true,
      reason: null,
      ...over,
    })
    state.items = [
      event('e4', {}),
      event('d1', { kind: 'distribution', amount: 2_700_000, tranche: null }),
      event('x3', { status: 'cancelled', amount: null, tranche: 3 }),
    ]
    // Notices filed with no order (an LP entity's), named by their event; one of an event this
    // line does not hold is not this fund's for the entity.
    state.docs = [
      doc('notice-4', {
        category: 'notice',
        subscriptionId: null,
        fundEventId: 'e4',
        publishedAt: '2026-11-25',
      }),
      doc('notice-d', {
        category: 'notice',
        subscriptionId: null,
        fundEventId: 'd1',
        publishedAt: '2026-09-15',
      }),
      doc('cancelled', {
        category: 'notice',
        subscriptionId: null,
        fundEventId: 'x3',
        publishedAt: '2026-08-01',
      }),
      doc('elsewhere', {
        category: 'notice',
        subscriptionId: null,
        fundEventId: 'other',
        publishedAt: '2026-11-30',
      }),
    ]
    const html = await render()
    const block = /aria-labelledby="h-line-docs">(.*?)<\/section>/.exec(html)?.[1] ?? ''
    const shown = [...block.matchAll(/href="\/documents\/([^"?]+)/g)].map(([, id]) => id)
    expect(shown).toEqual(['notice-4', 'notice-d', 'cancelled'])
    expect(flat(block)).toContain('Tranche 4 · 300 000,00 €')
    expect(flat(block)).toContain('27 000,00 €')
    // A cancelled call's notice keeps its type: no « Tranche 3 » with no amount.
    expect(flat(block).includes('Tranche 3')).toBe(false)
  })

  it('keeps the documents block, empty, with none (D1 v260 `PositionInstitEtats`)', async () => {
    const html = await render()
    const block = /aria-labelledby="h-line-docs">(.*?)<\/section>/.exec(html)?.[1] ?? ''
    expect(flat(block)).toContain(
      'Aucun document de ce fonds pour l’entité Les avis d’appel de fonds et de distribution, et les rapports du fonds, arriveront ici dès leur publication.',
    )
    expect(block.includes('iv-empty iv-box')).toBe(true)
    expect(block.includes('href="/documents"')).toBe(true)
  })

  it('rounds the amounts to the euro on a phone, the cents kept on a wide screen (D1 v260)', async () => {
    const root = document.createElement('div')
    root.innerHTML = await render()
    const at = (selector: string) =>
      [...root.querySelectorAll(`.iv-perf__value ${selector}`)].map((e) => flat(e.innerHTML))
    expect(at('.inv-narrow-only')).toEqual([
      '3 000 000 €',
      '1 350 000 €',
      '27 000 €',
      '1 412 000 €',
    ])
    expect(at('.inv-wide-only')).toEqual([
      '3 000 000,00 €',
      '1 350 000,00 €',
      '27 000,00 €',
      '1 412 000,00 €',
    ])
  })

  it('waits for no value on a commitment with nothing called yet', async () => {
    state.view = viewOf({
      ...LINE,
      figuresAt: null,
      simulated: false,
      called: 0,
      uncalled: 300_000_000,
      paidIn: 0,
      distributed: 0,
      value: 0,
      dpi: null,
      rvpi: null,
      tvpi: null,
      yearlyReturnBp: null,
      calls: 0,
      distributions: 0,
      confirmedAt: '2026-11-27',
    })
    const html = await render()
    // D1 v260 `PositionInstitEtats`, « engagement confirmé, rien d'appelé ».
    expect(flat(html)).toContain(
      'Engagement de SC Montclar Patrimoine, confirmé par 1vest le 27/11/2026 Confirmé',
    )
    expect(figures(html)).toEqual([
      'Engagé | 3 000 000,00 € | rien n’est encore appelé',
      'Appelé | 0,00 € | aucun appel de fonds pour l’instant',
      'Distribué | 0,00 € | aucune distribution pour l’instant',
      'Valeur restante | 0,00 € | rien n’est encore appelé',
      'TVPI | — pas encore calculé | DPI et RVPI dès le premier appel',
      'TRI net | — pas encore calculé | calculé à partir du premier appel',
    ])
    expect(notes(html)).toEqual([
      'Chiffres au 02/12/2026. Aucun appel de fonds pour l’instant : les ratios et le TRI net se calculent à partir du premier appel.',
      'Les performances passées ne préjugent pas des performances futures.',
    ])
    const events = /aria-labelledby="h-line-events">(.*?)<\/section>/.exec(html)?.[1] ?? ''
    expect(flat(events)).toContain(
      'Aucun appel de fonds ni distribution annoncé Les appels de fonds et les distributions arriveront ici, avec leur date et leur montant.',
    )
  })

  it('heads a line with nothing called by its kind while no confirmation day is known', async () => {
    state.view = viewOf({ ...LINE, called: 0, calls: 0, confirmedAt: null })
    expect(flat(await render())).toContain(
      'Dette privée · engagement de SC Montclar Patrimoine Confirmé',
    )
  })

  it('lists the line’s calls and distributions, to come then past by year', async () => {
    const item = (key: string, date: string, over: Partial<CalendarItem>): CalendarItem => ({
      key,
      kind: 'capital_call',
      date,
      status: 'paid',
      subjectId: key,
      holder: { id: 'h2', name: SC },
      fund: PD8,
      amount: 30_000_000,
      currency: 'EUR',
      perUnit: null,
      commitmentShareBp: null,
      units: null,
      tranche: 3,
      first: false,
      example: true,
      reason: null,
      ...over,
    })
    // `core` gives them by date.
    state.items = [
      item('c1', '2025-07-10', { tranche: 1 }),
      item('m', '2026-06-01', { kind: 'meeting' as CalendarItem['kind'] }),
      item('c3', '2026-07-15', {}),
      item('x', '2026-08-01', { status: 'cancelled' }),
      item('c4', '2026-12-18', { status: 'to_pay', tranche: 4 }),
    ]
    const html = await render()
    const text = flat(html)
    expect(text).toContain('Appels de fonds et distributions annoncés Voir le calendrier du groupe')
    const groups = [...html.matchAll(/<li class="iv-events__group"><h3>(.*?)<\/h3>/g)].map(
      ([, h]) => flat(h ?? ''),
    )
    expect(groups).toEqual(['À venir', 'Passées en 2026', 'Passées en 2025'])
    expect(text.includes('tranche 3')).toBe(true)
    // A cancelled date is not one (`iv-event--off` would mark it).
    expect((html.match(/class="iv-event[ "]/g) ?? []).length).toBe(3)
  })

  it('is a 404 for a line the group does not hold, or an address that is not an id', async () => {
    await expect(render('h2', 'other')).rejects.toBe(NOT_FOUND)
    await expect(render('h9', 'pd8')).rejects.toBe(NOT_FOUND)
    // An entity of the group with no line in this fund, another one having one.
    const view = viewOf(LINE)
    const other = view.entities[0]
    if (other) view.entities.push({ ...other, holderId: 'h9', name: 'Corbélie Participations SAS' })
    state.view = view
    await expect(render('h9', 'pd8')).rejects.toBe(NOT_FOUND)
    await expect(render('h2', 'pd8;x')).rejects.toBe(NOT_FOUND)
    state.view = null
    await expect(render()).rejects.toBe(NOT_FOUND)
  })

  it('shows the export’s failure banner when sent back', async () => {
    const html = await render('h2', 'pd8', { export: 'failed' })
    expect(flat(html)).toContain(
      'Le tableur n’a pas pu être préparé Vos chiffres restent affichés.',
    )
  })
})

describe('« Chiffres du groupe » in Engagements (D1 v257 `Engagements`)', () => {
  it('opens a confirmed line from its fund’s name, and draws the flows in D1’s words', async () => {
    const view = viewOf(LINE)
    const entity = view.entities[0]
    if (entity) {
      entity.pending = [
        {
          subscriptionId: 's9',
          fund: { id: 'g4', name: '1vest Scale-up Fund IV' },
          amount: 200_000_000,
          currency: 'EUR',
          state: 'to_accept',
          missing: null,
          signatures: {
            needed: 1,
            done: 1,
            yoursAt: null,
            youLeft: false,
            left: [],
            lastAt: '2026-11-20',
            lastBy: null,
          },
        },
      ]
    }
    state.view = view
    // Its filters suspend on the client: rendered to the end, as the server does.
    const { prelude } = await prerender(await Commitments({ searchParams: Promise.resolve({}) }))
    const html = await new Response(prelude).text()
    const links = [...html.matchAll(/<a[^>]*href="(\/engagements\/[^"]+)"[^>]*>(.*?)<\/a>/g)].map(
      ([, href, text]) => `${href} ${flat(text ?? '')}`,
    )
    // The section's tabs (calendar, assemblies) aside.
    const tabs = ['/engagements/calendrier', '/engagements/assemblees ']
    expect(links.filter((l) => !tabs.some((tab) => l.startsWith(tab)))).toEqual([
      '/engagements/h2/pd8 1vest Direct Lending VIII',
    ])
    // The calls and distributions by quarter, in D1's words and across the page (#648).
    expect(html.includes('<figure class="iv-chart iv-flow" style="max-width:none">')).toBe(true)
    const legend = [...html.matchAll(/<li><i[^>]*><\/i>(.*?)<\/li>/g)].map(([, l]) => l)
    expect(legend.slice(0, 2)).toEqual(['Appels de fonds payés', 'Distributions reçues'])
    expect(
      html.includes(
        '<p class="iv-chart__note">Seuls les appels et les distributions annoncés par 1vest figurent ici.</p>',
      ),
    ).toBe(true)
    // A group read as one entity (D1 v261 `EngagementsUneEntite`): the entity over the title,
    // its figures named after it, and no « Tout le groupe. » under the chart.
    expect(overlineOf(await Commitments({ searchParams: Promise.resolve({}) }))).toBe(SC)
    expect(flat(html)).toContain('Chiffres de SC Montclar Patrimoine')
    expect(flat(html)).toContain('En milliers d’euros, par trimestre.')
    expect(html.includes('Tout le groupe.')).toBe(false)
    // Two entities: the group's figures, and the chart says it is the whole group's.
    view.entities.push({
      ...(view.entities[0] as GroupEntity),
      holderId: 'h9',
      name: 'Corbélie Participations SAS',
      pending: [],
    })
    const { prelude: two } = await prerender(
      await Commitments({ searchParams: Promise.resolve({}) }),
    )
    const both = flat(await new Response(two).text())
    expect(both).toContain('Chiffres du groupe')
    expect(both).toContain('En milliers d’euros, par trimestre. Tout le groupe.')
    expect(overlineOf(await Commitments({ searchParams: Promise.resolve({}) }))).toBe(
      'Groupe Montclar, tout le groupe',
    )
  })

  it('shows one entity with nothing at all an empty state, no filter nor table (D1 v262)', async () => {
    const view = viewOf(LINE)
    const page = async () => {
      const { prelude } = await prerender(await Commitments({ searchParams: Promise.resolve({}) }))
      return new Response(prelude).text()
    }
    // With a line: the « Fonds » filter, wide enough for the fund's name, and the table.
    state.view = view
    const held = await page()
    expect(/class="[^"]*inv-ops__fund inv-eng__fund--wide/.test(held)).toBe(true)
    expect(held.includes('iv-empty')).toBe(false)
    expect(held.includes('class="iv-perf"')).toBe(true)
    expect(held.includes('name="fonds"')).toBe(true)
    // Nothing confirmed, nothing to come.
    state.view = { ...view, lines: [], byEntity: [], figuresAt: null }
    const html = await page()
    expect(flat(html)).toContain(
      'Aucun engagement de SC Montclar Patrimoine Un engagement apparaît ici dès sa préparation. Il compte dans les chiffres une fois signé et accepté par 1vest.',
    )
    expect(html.includes('class="iv-empty iv-box"')).toBe(true)
    expect(html.includes('class="iv-perf"')).toBe(false)
    expect(html.includes('name="fonds"')).toBe(false)
    // The chart keeps its place with no bar; the announced calls, with none, are left out by
    // `GroupEvents` as on any Engagements page (D1 v236).
    expect(html.includes('<figure class="iv-chart iv-flow"')).toBe(true)
    // Two entities keep the group's filter, at its width.
    state.view = {
      ...view,
      entities: [
        ...view.entities,
        {
          ...(view.entities[0] as GroupEntity),
          holderId: 'h9',
          name: 'Corbélie Participations SAS',
        },
      ],
    }
    expect((await page()).includes('inv-eng__fund--wide')).toBe(false)
  })
})

describe('« Valeur des parts et montants payés » on the overview (D1 v286 `Engagements`)', () => {
  const page = async () => {
    const { prelude } = await prerender(await Commitments({ searchParams: Promise.resolve({}) }))
    return new Response(prelude).text()
  }
  it('draws the line between the figures and the flows, with the frame’s last point', async () => {
    state.view = {
      ...viewOf(LINE),
      history: [
        { date: '2025-06-30', value: 0, paidNet: 0 },
        { date: '2025-09-30', value: 60_640_000, paidNet: 60_000_000 },
        { date: '2026-09-30', value: 141_200_000, paidNet: 132_300_000 },
      ],
    }
    const html = await page()
    const text = flat(html)
    expect(text).toContain('Valeur des parts et montants payés')
    expect(text).toContain(
      'Au 30/09/2026, les parts valent 1 412,0 milliers d’euros pour 1 323,0 milliers d’euros payés, nets des distributions reçues.',
    )
    expect(text).toContain('Valeurs de part au 30/09/2026')
    const [line, perf, flow] = [
      html.indexOf('class="iv-chart iv-line"'),
      html.indexOf('class="iv-perf"'),
      html.indexOf('class="iv-chart iv-flow"'),
    ]
    expect([perf < line, line < flow]).toEqual([true, true])
    // The thousands as retail writes them (`inv.pf.k`), under the frame's heads.
    expect(text).toContain('30/09/2026 1 412,0 k€ 1 323,0 k€')
    expect(text).toContain('Date Valeur Payé net')
    // The group's only entity named in the caption (`EngagementsUneEntite`), the axis in thousands.
    expect(text).toContain(
      'En milliers d’euros, à chaque fin de trimestre. SC Montclar Patrimoine. Montants payés nets des distributions reçues. 1 an Depuis l’origine 0 500 1 000',
    )
    // The title the LP team reads is « Portefeuille » (D1 v286), its tabs labelled so.
    const kids = (
      (await Commitments({ searchParams: Promise.resolve({}) })).props as { children?: ReactNode }
    ).children
    const head = Children.toArray(kids).find(
      (k): k is ReactElement<{ title?: string }> => isValidElement(k) && k.type === PageHead,
    )
    expect(head?.props.title).toBe('Portefeuille')
  })

  it('draws no line while no fund has communicated a value', async () => {
    const base = viewOf(LINE)
    state.view = {
      ...base,
      total: { ...base.total, value: null },
      history: [
        { date: '2026-06-30', value: 0, paidNet: 0 },
        { date: '2026-09-30', value: 0, paidNet: 30_000_000 },
      ],
    }
    expect((await page()).includes('class="iv-chart iv-line"')).toBe(false)
  })

  it('draws no line while core serves no history', async () => {
    state.view = viewOf(LINE)
    expect((await page()).includes('class="iv-chart iv-line"')).toBe(false)
  })

  it('gives the flows’ bars way to their open table on a phone (suite v9, #721 point 24)', async () => {
    const { GroupFlows } = await import('./group-flows')
    const find = (node: unknown): Record<string, unknown> | null => {
      if (!node || typeof node !== 'object') return null
      if (Array.isArray(node)) return node.map(find).find(Boolean) ?? null
      const el = node as { type?: unknown; props?: Record<string, unknown> }
      if (el.type === GroupFlows) return el.props ?? null
      return find(el.props?.children)
    }
    const flows = find(await Commitments({ searchParams: Promise.resolve({}) }))
    expect(flows?.compactTable).toBe(true)
  })
})

describe('« Exporter » from the line', () => {
  const get = (query: string) => GET(new Request(`https://investor.test/groupe/export?${query}`))

  it('goes back to the line on a failure', async () => {
    const response = await get('depuis=position&entite=h2&fonds=pd8')
    expect(response.headers.get('location')).toBe(
      'https://investor.test/engagements/h2/pd8?export=failed',
    )
  })

  it('never builds a path from what is not an id', async () => {
    const response = await get('depuis=position&entite=..%2F..%2Fx&fonds=pd8')
    expect(response.headers.get('location')).toBe(
      'https://investor.test/groupe?entite=..%2F..%2Fx&fonds=pd8&export=failed',
    )
    const fund = await get('depuis=position&entite=h2&fonds=..%2F..%2Fportefeuille')
    expect(fund.headers.get('location')).toBe(
      'https://investor.test/groupe?entite=h2&fonds=..%2F..%2Fportefeuille&export=failed',
    )
  })

  it('answers the spreadsheet when there is one', async () => {
    state.exported = { bytes: new Uint8Array([1]), type: 'application/x', name: 'f.xlsx' }
    const response = await get('depuis=position&entite=h2&fonds=pd8')
    expect(response.status).toBe(200)
  })
})
