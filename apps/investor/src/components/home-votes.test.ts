import { describe, expect, it } from 'vitest'
import type { Assemblies, ConsultationItem } from '@/lib/assemblies'
import type { CalendarItem } from '@/lib/calendar'
import { texts } from '@/lib/text'
import { homeTeamActions } from './home-votes'

const x = texts('fr')
const SC = { id: 'h-sc', name: 'SC Montclar Patrimoine' }
const CO = { id: 'h-co', name: 'Corbélie Participations SAS' }
const consultation = (over: Partial<ConsultationItem> = {}): ConsultationItem => ({
  id: 'c-1',
  fund: { id: 'f', name: '1vest Direct Lending VIII' },
  assemblyId: null,
  state: 'open',
  opensOn: '2026-12-10',
  closesAt: '2026-12-14T17:00:00.000Z',
  resolutions: 3,
  example: true,
  holders: [{ ...SC, canVote: true, voted: null }],
  result: null,
  ...over,
})
const assemblies = (list: ConsultationItem[]): Assemblies => ({
  consultations: list,
  assemblies: [],
  funds: [],
  entities: [],
  toVote: 0,
})
const call = (over: Partial<CalendarItem> = {}): CalendarItem => ({
  key: 'k-call',
  kind: 'capital_call',
  date: '2026-12-18',
  status: 'to_pay',
  subjectId: 'e-call',
  holder: SC,
  fund: { id: 'f', name: '1vest Direct Lending VIII', shortName: null },
  amount: 30_000_000,
  currency: 'EUR',
  perUnit: null,
  commitmentShareBp: 1_000,
  units: null,
  tranche: 4,
  first: false,
  example: true,
  reason: null,
  ...over,
})
const run = (list: ConsultationItem[], items: CalendarItem[], today = '2026-12-12', acts = true) =>
  homeTeamActions({
    assemblies: assemblies(list),
    items,
    several: true,
    base: '/engagements/calendrier',
    today,
    x,
    acts,
  })
// biome-ignore lint/suspicious/noExplicitAny: a ListItem's props, read in a test
const props = (node: unknown) => (node as { props: any }).props
const metaText = (node: unknown) => {
  const meta = props(node).meta
  return String(meta.props.children[0]).replace(/\s/g, ' ')
}

describe('INV-10 « Ce qui est attendu de vous » on an LP team’s home (D1 (suite) v57 12)', () => {
  it('12 a: the vote and the call to pay, the nearest day first', () => {
    const nodes = run([consultation()], [call()])
    expect(nodes.map((n) => n.key)).toEqual(['vote-c-1', 'call-k-call'])
    expect(props(nodes[0]).title).toBe('Voter la consultation des investisseurs')
    expect(metaText(nodes[0])).toBe(
      "SC Montclar Patrimoine · 1vest Direct Lending VIII · 3 résolutions, vote jusqu'au 14/12/2026 à 18 h",
    )
    expect(props(nodes[1]).title).toBe("Payer l'appel de fonds, tranche 4")
    expect(metaText(nodes[1])).toBe(
      'SC Montclar Patrimoine · 1vest Direct Lending VIII · 300 000,00 € avant le 18/12/2026',
    )
    expect(props(props(nodes[1]).trail).href).toBe('/engagements/calendrier/e-call?titulaire=h-sc')
    const later = run([consultation({ closesAt: '2026-12-31T17:00:00.000Z' })], [call()])
    expect(later.map((n) => n.key)).toEqual(['call-k-call', 'vote-c-1'])
  })

  it('12 b: one line names the entities whose vote is missing', () => {
    const two = consultation({
      holders: [
        { ...SC, canVote: true, voted: null },
        { ...CO, canVote: true, voted: null },
      ],
    })
    expect(metaText(run([two], [])[0])).toBe(
      "2 entités : SC Montclar Patrimoine et Corbélie Participations SAS · 1vest Direct Lending VIII · vote jusqu'au 14/12/2026 à 18 h",
    )
  })

  it('no line once voted, at the close, for whom signs for none, nor for a call paid', () => {
    const voted = consultation({ holders: [{ ...SC, canVote: true, voted: { at: 'x' } }] })
    const reader = consultation({ holders: [{ ...SC, canVote: false, voted: null }] })
    const closed = consultation({ state: 'closed' })
    expect(run([voted, reader, closed], [call({ status: 'paid' })])).toEqual([])
  })

  it('a viewer of the group pays nothing: no call line, as the menu counts none', () => {
    expect(run([], [call()], '2026-12-12', false).length).toBe(0)
  })

  it('a call past its day says so', () => {
    const [late] = run([], [call({ date: '2026-12-07' })], '2026-12-14')
    expect(metaText(late)).toBe(
      'SC Montclar Patrimoine · 1vest Direct Lending VIII · 300 000,00 €, en retard depuis le 07/12/2026',
    )
  })
})
