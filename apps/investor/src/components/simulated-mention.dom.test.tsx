import { renderToStaticMarkup } from 'react-dom/server'
import { describe, expect, it, vi } from 'vitest'
import type { GroupEntity, GroupLine, GroupView } from '@/lib/group'

// D1 v261 `MentionSimuleInstit` (#658 point 9): the kit's « Exemple de démonstration » tag, then
// « : valeurs de part simulées pour … », one sentence per simulated fund in the table's order,
// the last paragraph of the notes; nothing when no fund shown is simulated (rule 9).

vi.mock('@1vest/portal/server', () => ({
  locale: async () => 'fr',
  callCore: vi.fn(),
  caller: vi.fn(),
}))
const state = { view: null as GroupView | null }
vi.mock('@/lib/group', async (actual) => ({
  ...(await actual<typeof import('@/lib/group')>()),
  groupId: async () => (state.view ? 'g1' : null),
  readGroup: async () => state.view,
}))
const { texts } = await import('@/lib/text')
const { GroupFigureTable, SimulatedMention, simulatedFunds } = await import('./group-figures')
const { GroupPortfolio } = await import('./group-home')

const x = texts('fr')
const en = texts('en')
const figures = {
  unvalued: [],
  committed: 300_000_000,
  called: 135_000_000,
  uncalled: 165_000_000,
  paidIn: 135_000_000,
  distributed: 2_700_000,
  value: 141_200_000,
  dpi: null,
  rvpi: null,
  tvpi: null,
  yearlyReturnBp: null,
}
const entity = (holderId: string, name: string): GroupEntity => ({
  holderId,
  name,
  legalForm: 'SC',
  registration: null,
  city: 'Lyon',
  file: null,
  committed: 300_000_000,
  pending: [],
  value: 141_200_000,
  unitsHeld: true,
  people: 2,
})
const line = (holderId: string, id: string, name: string, simulated: boolean): GroupLine => ({
  ...figures,
  holderId,
  fund: { id, name, shortName: null },
  figuresAt: '2026-09-30',
  simulated,
  calls: 3,
  distributions: 1,
  confirmedAt: null,
})
const viewOf = (lines: GroupLine[], unvalued: string[] = []): GroupView => ({
  group: { id: 'g1', name: 'Groupe Montclar' },
  reader: { groupRole: 'team_admin' },
  figuresAt: { from: '2026-09-30', to: '2026-09-30' },
  today: '2026-12-16',
  entities: [entity('h1', 'SC Montclar Patrimoine'), entity('h2', 'Corbélie Participations SAS')],
  lines,
  byEntity: ['h1', 'h2'].map((holderId) => ({
    ...figures,
    ...(unvalued.includes(holderId) ? { value: null } : {}),
    holderId,
  })),
  total: figures,
  simulated: lines.some((l) => l.simulated),
  contact: null,
})
const notesOf = (html: string) =>
  [
    ...(/<div class="iv-perf__notes">(.*?)<\/div>/.exec(html)?.[1] ?? '').matchAll(
      /<p>(.*?)<\/p>/g,
    ),
  ].map(([, p]) => p ?? '')
const plain = (s: string) => s.replace(/<[^>]+>/g, '').replace(/\s/g, ' ')

describe('the simulated values mention (D1 v261)', () => {
  it('closes the notes with the kit tag, one sentence per simulated fund in the table order', () => {
    // The core lists h2's line first; the table shows h1 first, so its fund comes first.
    const view = viewOf([
      line('h2', 'pd8', '1vest Direct Lending VIII', true),
      line('h1', 'g4', '1vest Scale-up Fund IV', true),
      line('h1', 'pd8', '1vest Direct Lending VIII', true),
      line('h1', 'vce', '1vest Midcap Value Enhancement 3', false),
    ])
    const notes = notesOf(
      renderToStaticMarkup(
        <GroupFigureTable view={view} funds exportHref="/groupe/export" x={x} />,
      ),
    )
    const last = notes.slice(-2)
    expect(
      last.every((p) => p.startsWith('<span class="iv-demotag">Exemple de démonstration</span>')),
    ).toBe(true)
    expect(last.map(plain)).toEqual([
      'Exemple de démonstration : valeurs de part simulées pour 1vest Scale-up Fund IV.',
      'Exemple de démonstration : valeurs de part simulées pour 1vest Direct Lending VIII.',
    ])
    // After the past-performance line, never before it.
    expect(plain(notes[notes.length - 3] ?? '')).toBe(
      'Les performances passées ne préjugent pas des performances futures.',
    )
  })

  it('follows the table, where an entity with no value yet comes after one with a value', () => {
    // h1 comes first in the group, but has no value yet: its row, and its fund, come last.
    const view = viewOf(
      [
        line('h1', 'g4', '1vest Scale-up Fund IV', true),
        line('h2', 'pd8', '1vest Direct Lending VIII', true),
      ],
      ['h1'],
    )
    expect(simulatedFunds(view)).toEqual(['1vest Direct Lending VIII', '1vest Scale-up Fund IV'])
  })

  it('writes a footnote under the home card, inside its section', async () => {
    state.view = viewOf([line('h1', 'pd8', '1vest Direct Lending VIII', true)])
    const html = renderToStaticMarkup(await GroupPortfolio({ x }))
    state.view = null
    const section = /<section[^>]*aria-labelledby="h-pf"[^>]*>(.*)<\/section>/.exec(html)?.[1] ?? ''
    expect(
      section.endsWith(
        '<p class="iv-t-footnote iv-muted"><span class="iv-demotag">Exemple de démonstration</span>\u00a0: valeurs de part simulées pour 1vest Direct Lending VIII.</p>',
      ),
    ).toBe(true)
  })

  it('says nothing when no fund shown is simulated', () => {
    const view = viewOf([line('h1', 'vce', '1vest Midcap Value Enhancement 3', false)])
    const html = renderToStaticMarkup(
      <GroupFigureTable view={view} exportHref="/groupe/export" x={x} />,
    )
    expect(html.includes('iv-demotag')).toBe(false)
    expect(html.includes('simulées')).toBe(false)
    expect(simulatedFunds(view)).toEqual([])
  })

  it('writes a footnote under a card, and in English', () => {
    const html = renderToStaticMarkup(
      <SimulatedMention
        funds={['1vest Direct Lending VIII']}
        className="iv-t-footnote iv-muted"
        x={en}
      />,
    )
    expect(html).toBe(
      '<p class="iv-t-footnote iv-muted"><span class="iv-demotag">Demonstration example</span>: simulated unit values for 1vest Direct Lending VIII.</p>',
    )
  })
})
