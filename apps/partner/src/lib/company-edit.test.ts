// PAR-22, the adviser's entry (D2 v215 `PAR-22-societe-saisie` and `-cas`, #1290): the graph
// compared with the register, the lines under it, what is left and by whom, an American person,
// the fields' texts.
import { describe, expect, it } from 'vitest'
import type { CompanyFile, CompanyOwnership, CompanyPeople, CompanyPerson } from './company-core'
import {
  bpFromText,
  companyTodo,
  dayFromText,
  followedLine,
  ownershipLines,
  registerView,
  textFromBp,
  textFromDay,
  todoByStep,
  usPersons,
} from './company-edit'

const plain = (s: string | null | undefined) => s?.replace(/\s/g, ' ')

const ownership = (over: Partial<CompanyOwnership> = {}): CompanyOwnership => ({
  subject: 'co',
  nodes: [
    { id: 'co', name: 'Rouvière Participations SAS', kind: 'organisation' },
    { id: 'etienne', name: 'Étienne Rouvière', kind: 'person' },
    { id: 'lou', name: 'Lou Ferrazane', kind: 'person' },
  ] as CompanyOwnership['nodes'],
  links: [],
  documents: [{ id: 'statuts', title: 'Statuts à jour', kind: 'articles_of_association' }],
  candidates: [],
  canFill: true,
  ...over,
})

const link = (over: Partial<CompanyOwnership['links'][number]>) => ({
  id: 'l1',
  from: 'etienne',
  to: 'co',
  type: 'owns_capital',
  percentBp: 9000,
  state: 'validated',
  ...over,
})

describe('step 2 compared with the register (D2 v215 2, 3)', () => {
  it('says the gap and dates it on the line of the person', () => {
    const view = registerView(
      {
        owners: [
          {
            personId: 'etienne',
            name: 'Étienne Rouvière',
            percentBp: 10_000,
            registeredOn: '2026-11-21',
          },
        ],
      },
      { candidates: [{ personId: 'etienne', name: null, shareBp: 9000, linkIds: ['l1'] }] },
      'Rouvière Participations SAS',
      'fr',
    )
    expect(view.kind).toBe('gap')
    if (view.kind !== 'gap') return
    expect(plain(view.text)).toContain(
      'Le registre indique Étienne Rouvière seul, avec 100 % du capital.',
    )
    expect(plain(view.lines.get('etienne'))).toBe(
      'Écart avec le registre des bénéficiaires effectifs, qui indique 100 % au 21/11/2026',
    )
  })

  it('finds no gap when the declaration is the register’s, nor for a reading still to validate', () => {
    const same = registerView(
      { owners: [{ personId: 'etienne', name: 'Étienne Rouvière', percentBp: 10_000 }] },
      {
        candidates: [
          { personId: 'etienne', name: null, shareBp: 10_000, linkIds: [] },
          { personId: 'lou', name: null, shareBp: 3000, linkIds: [], toValidate: true },
        ],
      },
      'X',
      'fr',
    )
    expect(same.kind).toBe('same')
  })

  it('says a register with no inscription, and one that does not answer, without blocking', () => {
    const none = registerView(
      { owners: null },
      { candidates: [] },
      'Rouvière Participations SAS',
      'fr',
    )
    expect(none.kind).toBe('none')
    expect(none.kind !== 'same' && plain(none.text)).toContain(
      'Aucune inscription au registre pour Rouvière Participations SAS.',
    )
    const down = registerView('unavailable', { candidates: [] }, 'X', 'fr')
    expect(down.kind).toBe('unavailable')
  })
})

describe('the lines under the graph (D2 v215 2)', () => {
  it('marks the gap, the adviser’s link with its source and the 25 % threshold, a reading to verify', () => {
    const o = ownership({
      links: [
        link({ id: 'l1' }),
        link({
          id: 'l2',
          from: 'lou',
          percentBp: 1000,
          source: { documentId: 'statuts', page: null },
          declared: { by: { name: null, you: true }, at: '2026-12-15T10:00:00Z' },
          can: { edit: true, remove: true, validate: false, correct: false },
        }),
        link({
          id: 'l3',
          from: 'lou',
          type: 'owns_voting_rights',
          percentBp: 1000,
          state: 'proposed',
        }),
      ],
      candidates: [{ personId: 'etienne', name: null, shareBp: 9000, linkIds: ['l1'] }],
    })
    const view = {
      kind: 'gap' as const,
      text: '',
      lines: new Map([['etienne', 'Écart …']]),
    }
    const [etienne, lou, read] = ownershipLines(o, view, 'fr')
    expect(etienne).toMatchObject({ gap: true, action: null, meta: 'Écart …' })
    expect(plain(etienne?.text)).toBe('Étienne Rouvière · 90 % du capital')
    expect(lou?.action).toBe('edit')
    expect(plain(lou?.meta)).toBe(
      'Saisi par vous, d’après Statuts à jour · sous 25 % : pas bénéficiaire effectif',
    )
    expect(read).toMatchObject({ action: 'verify', gap: false })
    expect(read?.meta).toBe('Proposé, à valider')
  })

  it('leaves the representative’s role and a discarded link out', () => {
    const o = ownership({
      links: [
        link({ id: 'r', type: 'legal_representative', percentBp: null }),
        link({ id: 'd', state: 'discarded' }),
      ],
    })
    expect(ownershipLines(o, { kind: 'same' }, 'fr')).toEqual([])
  })
})

const person = (over: Partial<CompanyPerson>): CompanyPerson => ({
  id: 'p',
  firstNames: 'Lou',
  lastName: 'Ferrazane',
  office: null,
  entityFunction: 'Direction financière',
  representative: false,
  signatory: { pending: true },
  owner: null,
  idDocument: null,
  piece: { status: 'requested' },
  publicFunction: null,
  ...over,
})

const file = (items: { kind: string; status: string }[]): CompanyFile => ({
  holderId: 'co',
  fileId: 'f',
  status: 'draft',
  kind: 'holding',
  savedAt: null,
  sections: [
    {
      key: 'identity',
      totals: { total: 0, provided: 0, toProvide: 0, refused: 0 },
      items: items.map((i, n) => ({ id: `i${n}`, ...i })),
      state: 'open',
    },
  ],
  canFill: true,
})

const people = (over: Partial<CompanyPeople['rule']> = {}, persons: CompanyPerson[] = []) => ({
  persons,
  rule: {
    kind: 'two_of_n' as const,
    signatories: ['Étienne Rouvière', 'Lou Ferrazane'],
    reference: null,
    ...over,
  },
  canFill: true,
})

describe('what is left before sending (D2 v215 10)', () => {
  it('puts the adviser’s first: the articles, the proof of a rule they chose without one', () => {
    const todo = companyTodo(
      file([
        { kind: 'articles_of_association', status: 'requested' },
        { kind: 'signatory_powers', status: 'requested' },
        { kind: 'registration_extract', status: 'requested' },
      ]),
      people({ source: 'team', people: ['e', 'p'] }, [
        person({ id: 'e', firstNames: 'Étienne', lastName: 'Rouvière' }),
        person({ id: 'p' }),
      ]),
      'e',
      'fr',
    )
    expect(todo.map((i) => [i.key, i.who])).toEqual([
      ['articles', 'you'],
      ['rule', 'you'],
      ['piece-p', 'representative'],
      ['registration_extract', 'representative'],
    ])
    expect(todo[1]?.meta).toBe('Étape 3 · deux signataires ensemble, sans clause ni délégation lue')
    // The client's own piece is his file's: never asked here.
    expect(todo.some((i) => i.key === 'piece-e')).toBe(false)
    expect(todoByStep(todo, 'fr')).toEqual({
      ownership: 'À compléter : statuts à déposer',
      people: 'À compléter : preuve de la règle de signature',
    })
  })

  it('asks no proof of a rule the adviser did not choose, nor of one read on a piece', () => {
    const items = [{ kind: 'signatory_powers', status: 'requested' }]
    expect(companyTodo(file(items), people(), null, 'fr')).toEqual([])
    expect(
      companyTodo(
        file(items),
        people({ source: 'team', document: { id: 'd' }, reference: 'article 12' }),
        null,
        'fr',
      ),
    ).toEqual([])
  })
})

describe('an American person (D2 v215 13)', () => {
  it('counts a signatory or a beneficial owner of American nationality, not another person', () => {
    const us = { birthDate: null, nationalities: ['FR', 'US'] }
    const found = usPersons(
      people({}, [
        person({ id: 'a', identity: us }),
        person({ id: 'b', identity: us, signatory: null }),
        person({ id: 'c', identity: { birthDate: null, nationalities: ['FR'] } }),
      ]),
    )
    expect(found).toEqual(['a'])
  })
})

describe('the fields’ texts', () => {
  it('reads a day and a percentage as typed, and writes them back', () => {
    expect(dayFromText('02/02/2033')).toBe('2033-02-02')
    expect(dayFromText('31/02/2033')).toBeNull()
    expect(textFromDay('2033-02-02')).toBe('02/02/2033')
    expect(bpFromText('12,5')).toBe(1250)
    expect(bpFromText('12,555')).toBeNull()
    expect(bpFromText('0')).toBeNull()
    expect(bpFromText('101')).toBeNull()
    expect(textFromBp(1250, 'fr')).toBe('12,5')
  })
})

describe('followedLine (D2 v215 state 12)', () => {
  it('names only what is known: no empty household, no adviser when there is none', () => {
    const line = (over: Parameters<typeof followedLine>[0]) => plain(followedLine(over, 'fr'))
    expect(
      line({ household: 'Lescure', adviser: { name: 'Julien Marchal', you: false }, client: null }),
    ).toBe('Déjà suivie par votre cabinet, dans le foyer Lescure, par Julien Marchal.')
    expect(
      line({ household: null, adviser: { name: 'Julien Marchal', you: true }, client: null }),
    ).toBe('Déjà suivie par vous.')
    expect(line({ household: null, adviser: null, client: null })).toBe(
      'Déjà suivie par votre cabinet.',
    )
    expect(line({ household: 'Lescure', adviser: null, client: null })).toBe(
      'Déjà suivie par votre cabinet, dans le foyer Lescure.',
    )
  })
})
