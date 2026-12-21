import { renderToStaticMarkup } from 'react-dom/server'
import { describe, expect, it, vi } from 'vitest'
import type { GroupEntity, GroupLine, GroupView, PendingCommitment } from '@/lib/group'

// D1 v261 `EngagementsUneEntite` and `Navigation` `perimetre="seule"` (#658 point 10, #582), and
// D1 v262 (#682): a group the session reads as one entity. « Chiffres de SC Montclar
// Patrimoine », by fund, a total from two funds, its commitments to come before any figure; the
// perimeter a fixed label, « Seule entité de votre espace ».

const state = { view: null as GroupView | null, failed: false, meFailed: false }
vi.mock('@1vest/portal/server', () => ({
  locale: async () => 'fr',
  callCore: vi.fn(),
  caller: vi.fn(),
}))
vi.mock('@/lib/group', async (actual) => ({
  ...(await actual<typeof import('@/lib/group')>()),
  groupId: async () => {
    if (state.meFailed) throw new Error('core answered 503 to a read')
    return state.view || state.failed ? 'g1' : null
  },
  readGroup: async () => {
    if (state.failed) throw new Error('core answered 500 to a read')
    return state.view
  },
}))
const { texts } = await import('@/lib/text')
const { GroupFigureTable } = await import('./group-figures')
const { groupScope } = await import('./group-scope')

const x = texts('fr')
const figures = {
  unvalued: [],
  committed: 300_000_000,
  called: 135_000_000,
  uncalled: 165_000_000,
  paidIn: 135_000_000,
  distributed: 2_700_000,
  value: 141_200_000,
  dpi: 0.02,
  rvpi: 1.05,
  tvpi: 1.07,
  yearlyReturnBp: 830,
}
const entity = (
  holderId: string,
  name: string,
  pending: PendingCommitment[] = [],
): GroupEntity => ({
  holderId,
  name,
  legalForm: 'SC',
  registration: null,
  city: 'Paris',
  file: null,
  committed: 300_000_000,
  pending,
  value: 141_200_000,
  unitsHeld: true,
  people: 2,
})
const line = (holderId: string, id: string, name: string): GroupLine => ({
  ...figures,
  holderId,
  fund: { id, name, shortName: null },
  figuresAt: '2026-09-30',
  simulated: false,
  calls: 3,
  distributions: 1,
  confirmedAt: null,
})
const viewOf = (entities: GroupEntity[], lines: GroupLine[]): GroupView => ({
  group: { id: 'g1', name: 'Groupe Montclar' },
  reader: { groupRole: 'team_admin' },
  figuresAt: { from: '2026-09-30', to: '2026-09-30' },
  today: '2026-12-16',
  entities,
  lines,
  byEntity: lines.length > 0 ? entities.map((e) => ({ ...figures, holderId: e.holderId })) : [],
  total: figures,
  simulated: false,
  contact: null,
})
const SC = entity('h1', 'SC Montclar Patrimoine')
const VDL = line('h1', 'pd8', '1vest Direct Lending VIII')
const plain = (s: string) => s.replace(/<[^>]+>/g, '').replace(/\s/g, ' ')
const table = (view: GroupView, single: boolean) =>
  renderToStaticMarkup(
    <GroupFigureTable view={view} funds level={2} single={single} exportHref="/e" x={x} />,
  )
const heading = (html: string) => plain(/<h2[^>]*>(.*?)<\/h2>/.exec(html)?.[1] ?? '')
const caption = (html: string) => plain(/<caption[^>]*>(.*?)<\/caption>/.exec(html)?.[1] ?? '')
const rows = (html: string) =>
  [...(/<tbody>(.*)<\/tbody>/.exec(html)?.[1] ?? '').matchAll(/<th scope="row">(.*?)<\/th>/g)].map(
    ([, th]) => plain(th ?? ''),
  )
const filtered = (view: GroupView, fund: string) =>
  renderToStaticMarkup(
    <GroupFigureTable view={view} funds level={2} single filter={{ fund }} exportHref="/e" x={x} />,
  )
const cellsOf = (html: string) =>
  [...html.matchAll(/<td colSpan="9" class="iv-muted">(.*?)<\/td>/gi)].map(([, td]) =>
    plain(td ?? ''),
  )
const notesOf = (html: string) =>
  [
    ...(/<div class="iv-perf__notes">(.*?)<\/div>/.exec(html)?.[1] ?? '').matchAll(
      /<p>(.*?)<\/p>/g,
    ),
  ].map(([, p]) => plain(p ?? ''))
const pending = (
  subscriptionId: string,
  id: string,
  name: string,
  state: PendingCommitment['state'],
  amount: number,
): PendingCommitment => ({
  subscriptionId,
  fund: { id, name },
  amount,
  currency: 'EUR',
  state,
  missing:
    state === 'to_complete'
      ? { documents: 2, declarations: 1, shareClass: false, amount: false }
      : null,
  signatures: {
    needed: 1,
    done: 0,
    yoursAt: null,
    youLeft: true,
    left: [],
    lastAt: null,
    lastBy: null,
  },
})
const firstNote = (html: string) =>
  plain(/<div class="iv-perf__notes"><p>(.*?)<\/p>/.exec(html)?.[1] ?? '')

describe('a group read as one entity (D1 v261 `EngagementsUneEntite`)', () => {
  it('names its figures after the entity, by fund, with no entity row and no total', () => {
    const html = table(viewOf([SC], [VDL]), true)
    expect(heading(html)).toBe('Chiffres de SC Montclar Patrimoine')
    expect(caption(html)).toBe('Chiffres par fonds, au 30/09/2026')
    expect(plain(/<thead>.*?<th scope="col">(.*?)<\/th>/.exec(html)?.[1] ?? '')).toBe('Fonds')
    expect(rows(html)).toEqual(['1vest Direct Lending VIII'])
    expect(html.includes('<tfoot>')).toBe(false)
    expect(html.includes('is-entity')).toBe(false)
    expect(firstNote(html)).toBe(
      'Chiffres nets de frais, calculés avec la dernière valeur communiquée par le fonds, datée du 30/09/2026. Un engagement compte une fois signé et accepté par 1vest.',
    )
  })

  it('keeps « chaque fonds » when the entity is in two funds', () => {
    const html = table(viewOf([SC], [VDL, line('h1', 'g4', '1vest Scale-up Fund IV')]), true)
    expect(rows(html)).toEqual(['1vest Direct Lending VIII', '1vest Scale-up Fund IV'])
    expect(firstNote(html).includes('par chaque fonds')).toBe(true)
  })

  it('says « par le fonds » when its values come from one fund, a commitment to come aside', () => {
    const pending = { subscriptionId: 's9', fund: { id: 'g4', name: '1vest Scale-up Fund IV' } }
    const one = entity('h1', 'SC Montclar Patrimoine', [pending as PendingCommitment])
    const html = table(viewOf([one], [VDL]), true)
    expect(firstNote(html).includes('par le fonds')).toBe(true)
  })

  it('says sums and values apart when one of its funds has no value yet (#682)', () => {
    const view = viewOf([SC], [VDL, { ...line('h1', 'g4', '1vest Scale-up Fund IV'), value: null }])
    const g4 = { id: 'g4', name: '1vest Scale-up Fund IV' }
    const html = table({ ...view, total: { ...figures, unvalued: [g4] } }, true)
    expect(caption(html)).toBe('Chiffres par fonds : sommes au 16/12/2026, valeurs au 30/09/2026')
  })

  it('adds a « Total » row once it has two funds, its total and none other (D1 v262)', () => {
    const html = table(viewOf([SC], [VDL, line('h1', 'g4', '1vest Scale-up Fund IV')]), true)
    // « Total », not the group's « Total du groupe ».
    expect(html.includes('<tfoot><tr><th scope="row">Total</th>')).toBe(true)
    // One fund: its row is the total, none is added.
    expect(table(viewOf([SC], [VDL]), true).includes('<tfoot>')).toBe(false)
  })

  it('says what its total leaves out when one of its funds has no value yet (D1 v262)', () => {
    const epb = { id: 'epb', name: '1vest Climate Transition' }
    const view = viewOf([SC], [VDL, { ...line('h1', 'epb', epb.name), value: null }])
    const html = table({ ...view, total: { ...figures, unvalued: [epb] } }, true)
    expect(firstNote(html)).toBe(
      'Chiffres nets de frais. Valeurs : la dernière communiquée par chaque fonds, datée du 30/09/2026. 1vest Climate Transition n’a pas encore communiqué de valeur : la valeur restante du total ne le compte pas, et le RVPI, le TVPI et le TRI net du total s’affichent quand chaque fonds a communiqué la sienne.',
    )
    expect(html.includes('<span class="iv-sr">, sans 1vest Climate Transition</span>')).toBe(true)
    // What has no value yet is muted, as drawn.
    expect(html.includes('<td class="is-num iv-muted">Non communiquée</td>')).toBe(true)
    expect(
      html.match(/<td class="is-num iv-muted"><span aria-hidden="true">—<\/span>/g)?.length,
    ).toBe(6)
  })

  it('names the fund it is filtered on, and what waits for its first value (D1 v262)', () => {
    const epb = { id: 'epb', name: '1vest Climate Transition' }
    const view = viewOf([SC], [{ ...line('h1', 'epb', epb.name), value: null }])
    const html = filtered(
      {
        ...view,
        figuresAt: null,
        today: '2027-01-15',
        total: { ...figures, value: null, unvalued: [epb] },
      },
      'epb',
    )
    expect(caption(html)).toBe('Chiffres de 1vest Climate Transition, au 15/01/2027')
    expect(firstNote(html)).toBe(
      'Chiffres nets de frais, au 15/01/2027. 1vest Climate Transition n’a pas encore communiqué de valeur : la valeur restante, le RVPI, le TVPI et le TRI net s’affichent avec sa première valeur communiquée.',
    )
    expect(html.includes('<tfoot>')).toBe(false)
    expect(html.includes('iv-button')).toBe(true)
  })

  it('shows one row per commitment to come before any confirmed line (D1 v262)', () => {
    const one = entity('h1', 'SC Montclar Patrimoine', [
      pending('s1', 'pd8', '1vest Direct Lending VIII', 'to_accept', 300_000_000),
      pending('s2', 'epb', '1vest Climate Transition', 'to_complete', 200_000_000),
    ])
    const html = table({ ...viewOf([one], []), figuresAt: null }, true)
    expect(heading(html)).toBe('Chiffres de SC Montclar Patrimoine')
    expect(caption(html)).toBe('Chiffres par fonds, au 16/12/2026')
    expect(rows(html)).toEqual(['1vest Direct Lending VIII', '1vest Climate Transition'])
    expect(cellsOf(html)).toEqual([
      'Engagement de 3 000 000 € signé, en attente d’acceptation par 1vest. Il compte dans les chiffres une fois accepté.',
      'Engagement de 2 000 000 € à compléter avant signature : 2 documents à ouvrir, 1 groupe de déclarations.',
    ])
    expect(html.includes('is-entity')).toBe(false)
    // No figure yet: no total, no « Exporter », one note.
    expect(html.includes('<tfoot>')).toBe(false)
    expect(html.includes('iv-button')).toBe(false)
    expect(notesOf(html)).toEqual([
      'Aucun engagement confirmé : les chiffres s’affichent dès que 1vest accepte le premier engagement. Un engagement compte une fois signé et accepté par 1vest.',
    ])
  })

  it('filtered on a fund with only a commitment to come, says so for that fund (D1 v262)', () => {
    const one = entity('h1', 'SC Montclar Patrimoine', [
      pending('s2', 'epb', '1vest Climate Transition', 'to_sign', 200_000_000),
    ])
    // The core leaves the entity's figures out of a fund it has none in.
    const html = filtered({ ...viewOf([one], []), figuresAt: null }, 'epb')
    expect(caption(html)).toBe('Chiffres de 1vest Climate Transition, au 16/12/2026')
    expect(rows(html)).toEqual(['1vest Climate Transition'])
    expect(cellsOf(html)).toEqual(['Engagement de 2 000 000 € à signer : 1 signature à donner.'])
    expect(html.includes('iv-button')).toBe(false)
    expect(notesOf(html)).toEqual([
      'Aucun engagement confirmé dans ce fonds : ses chiffres s’affichent dès que 1vest accepte l’engagement.',
    ])
  })

  it('writes « de » or « d’ » before the entity’s name, « de » before an H', () => {
    const html = table(viewOf([entity('h1', 'Ormelune')], [line('h1', 'pd8', 'X')]), true)
    expect(heading(html)).toBe('Chiffres d’Ormelune')
    const holding = table(
      viewOf([entity('h1', 'Holding Montclar')], [line('h1', 'pd8', 'X')]),
      true,
    )
    expect(heading(holding)).toBe('Chiffres de Holding Montclar')
  })

  it('puts each commitment to come under its fund, in the filter’s order (D1 v262)', () => {
    const one = entity('h1', 'SC Montclar Patrimoine', [
      pending('s1', 'epb', '1vest Climate Transition', 'to_accept', 200_000_000),
      pending('s2', 'pd8', '1vest Direct Lending VIII', 'to_sign', 100_000_000),
      pending('s3', 'epb', '1vest Climate Transition', 'to_sign', 50_000_000),
    ])
    const html = table(viewOf([one], [VDL]), true)
    expect(rows(html)).toEqual([
      '1vest Direct Lending VIII',
      '1vest Direct Lending VIII',
      '1vest Climate Transition',
      '1vest Climate Transition',
    ])
    expect(cellsOf(html)[0]).toBe('Engagement de 1 000 000 € à signer : 1 signature à donner.')
  })

  it('orders a group entity’s funds as the filter does, across the group (D1 v262)', () => {
    // The filter lists the funds with figures first (VDL VIII, then EPB through h2), then the
    // others: h1's commitments to come follow that order, not their own.
    const h1 = entity('h1', 'SC Montclar Patrimoine', [
      pending('s1', 'g4', '1vest Scale-up Fund IV', 'to_sign', 100_000_000),
      pending('s2', 'epb', '1vest Climate Transition', 'to_sign', 100_000_000),
    ])
    const view = viewOf(
      [h1, entity('h2', 'Corbélie Participations SAS')],
      [VDL, line('h2', 'epb', '1vest Climate Transition')],
    )
    expect(rows(table(view, false))).toEqual([
      'SC Montclar Patrimoine',
      '1vest Direct Lending VIII',
      '1vest Climate Transition',
      '1vest Scale-up Fund IV',
      'Corbélie Participations SAS',
      '1vest Climate Transition',
    ])
  })

  it('leaves a group of several entities as it was: by entity and fund, with its total', () => {
    const html = table(viewOf([SC, entity('h2', 'Corbélie Participations SAS')], [VDL]), false)
    expect(heading(html)).toBe('Chiffres du groupe')
    expect(caption(html)).toBe('Chiffres par entité et par fonds, au 30/09/2026')
    expect(rows(html)).toEqual([
      'SC Montclar Patrimoine',
      '1vest Direct Lending VIII',
      'Corbélie Participations SAS',
    ])
    expect(html.includes('<tfoot>')).toBe(true)
    expect(firstNote(html).includes('par chaque fonds')).toBe(true)
  })
})

describe('the perimeter under the menu’s logo (D1 v261 `Navigation`)', () => {
  it('is a fixed label for a group read as one entity', async () => {
    state.view = viewOf([SC], [VDL])
    const html = renderToStaticMarkup(await groupScope(x))
    state.view = null
    expect(html.includes('iv-entityswitch__btn--static')).toBe(true)
    expect(html.includes('<button')).toBe(false)
    expect(plain(/<span class="iv-entityswitch__label">(.*?)<\/span>/.exec(html)?.[1] ?? '')).toBe(
      'SC Montclar PatrimoineSeule entité de votre espace',
    )
  })

  it('is nothing yet for several entities, nor outside a group, nor when the group fails', async () => {
    state.view = viewOf([SC, entity('h2', 'Corbélie Participations SAS')], [VDL])
    expect(await groupScope(x)).toBe(null)
    state.view = null
    expect(await groupScope(x)).toBe(null)
    state.failed = true
    expect(await groupScope(x)).toBe(null)
    state.failed = false
    // Nor when the session itself cannot be read: the menu is drawn, the page decides.
    state.meFailed = true
    expect(await groupScope(x)).toBe(null)
    state.meFailed = false
  })
})
