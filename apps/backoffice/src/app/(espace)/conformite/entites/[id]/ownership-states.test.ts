import { createElement, type ReactNode } from 'react'
import { renderToStaticMarkup } from 'react-dom/server'
import { describe, expect, it, vi } from 'vitest'
import { formatsOf } from '../../../../../lib/formats'
import type { BeneficialOwner, Ownership, OwnershipLink } from '../../../../../lib/ownership'

vi.mock('./actions', () => ({ ownershipAction: vi.fn() }))
// The panel is the kit's, on the client: here its title and its content are enough.
vi.mock('../../../_parts/overlay', () => ({
  UrlPanel: ({ title, children }: { title: string; children: ReactNode }) =>
    createElement('section', { 'data-panel': title }, children),
}))
const { graphPeople, OwnersBlock, OwnershipBlock } = await import('./ownership')
const { OwnershipPanels } = await import('./ownership-panels')
const { narrowTree } = await import('./ownership-graph')

/**
 * BO-42 blocks 1 and 2's states (D3 v210 `BO-42-graphe-etats`, `BO-42-beneficiaires-etats`):
 * each gesture where the design draws it, none out of review, and the words of each state.
 */
const w = { ...formatsOf('fr'), me: { user: { id: 'isabelle' } } } as unknown as Parameters<
  typeof OwnersBlock
>[0]['w']
const me = { id: 'isabelle', name: 'Isabelle K.' }
const who = (u: { id: string; name: string | null } | null) =>
  u?.id === 'isabelle' ? 'vous' : (u?.name ?? '')
const DAY = '2026-12-08T10:00:00.000Z'
const link = (l: Partial<OwnershipLink> & Pick<OwnershipLink, 'id' | 'from' | 'to'>) =>
  ({
    type: 'owns_capital',
    percentBp: null,
    status: 'validated',
    proposedBy: null,
    source: null,
    validatedBy: me,
    validatedAt: DAY,
    corrected: null,
    reopens: [],
    added: null,
    declared: null,
    refused: null,
    correctedByClient: null,
    ...l,
  }) as OwnershipLink
const owner = (b: Partial<BeneficialOwner> & Pick<BeneficialOwner, 'personId' | 'name'>) =>
  ({
    path: [],
    paths: [],
    sharePercentBp: null,
    capitalBp: 0,
    votesBp: 0,
    basis: 'capital',
    legalRepresentative: false,
    decision: 'candidate',
    decidedBy: null,
    decidedAt: null,
    reason: null,
    reopened: null,
    cancelled: null,
    ...b,
  }) as BeneficialOwner
const person = (id: string, name: string, civility = 'M.') => ({
  id,
  kind: 'person' as const,
  name,
  firstNames: name.split(' ')[0] ?? '',
  lastName: name.split(' ')[1] ?? '',
  civility,
})
const base = (o: Partial<Ownership> = {}): Ownership => ({
  decidable: true,
  subject: 'sas',
  nodes: [
    {
      id: 'sas',
      kind: 'organisation',
      name: 'Corbélie Participations SAS',
      legalForm: null,
      place: null,
      subscriber: true,
    },
    {
      id: 'sc',
      kind: 'organisation',
      name: 'SC Montclar Patrimoine',
      legalForm: 'SC',
      place: null,
      subscriber: false,
    },
    person('h', 'Hugues Montclar'),
    person('a', 'Aurélie Montclar', 'Mme'),
    person('g', 'Gaëtan Ferlac'),
  ],
  links: [],
  beneficialOwners: [],
  setAside: [],
  proposals: { validated: 0, corrected: 0, setAside: 0, open: 0 },
  declarations: { toDecide: 0, withClient: 0, accepted: 0 },
  pending: [],
  open: { links: 0, owners: 0 },
  ...o,
})
const block1 = (o: Ownership, ended = !o.decidable) =>
  renderToStaticMarkup(
    createElement(OwnershipBlock, { ownership: o, name: 'Corbélie', fileId: 'f', ended, who, w }),
  )
const block2 = (o: Ownership) =>
  renderToStaticMarkup(createElement(OwnersBlock, { ownership: o, fileId: 'f', who, w }))
const panels = (o: Ownership, query: Record<string, string>) =>
  renderToStaticMarkup(
    createElement(OwnershipPanels, { ownership: o, query, fileId: 'f', documents: [], w }),
  )
const count = (html: string, part: string) => html.split(part).length - 1
/** The pages write « 40 % » with a no-break space before the sign. */
const has = (html: string, text: string) => html.includes(text.replaceAll(' %', '\u00a0%'))

describe('block 1 of D3 v210', () => {
  it('shows the empty graph’s sentence and no « Propositions » when none was ever received', () => {
    const page = block1(base())
    expect(page.includes('Aucun lien déclaré par le préparateur.')).toBe(true)
    expect(page.includes('Propositions')).toBe(false)
    expect(page.includes('href="/conformite/entites/f?lien=ajouter"')).toBe(true)
  })

  it('offers « Valider », « Corriger » and « Écarter » on a proposal, and none out of review', () => {
    const proposed = link({ id: 'p1', from: 'h', to: 'sas', status: 'proposed', percentBp: 4000 })
    const open = block1(base({ links: [proposed], proposals: { ...base().proposals, open: 1 } }))
    expect(open.includes('value="validate_link"')).toBe(true)
    expect(open.includes('href="/conformite/entites/f?corriger=p1"')).toBe(true)
    expect(open.includes('href="/conformite/entites/f?ecarter=p1"')).toBe(true)
    const closed = block1(
      base({ decidable: false, links: [proposed], proposals: { ...base().proposals, open: 1 } }),
    )
    expect(closed.includes('corriger=')).toBe(false)
    expect(closed.includes('lien=ajouter')).toBe(false)
    expect(closed.includes('Pas décidée avant la fin de la revue.')).toBe(true)
    // Returned to the team, the review goes on: nothing is said undecided yet.
    const returned = block1(
      base({ decidable: false, links: [proposed], proposals: { ...base().proposals, open: 1 } }),
      false,
    )
    expect(returned.includes('Pas décidée')).toBe(false)
  })

  it('says what became of the proposals once all are decided, and folds those set aside', () => {
    const page = block1(
      base({
        links: [link({ id: 'l1', from: 'h', to: 'sas', percentBp: 6800 })],
        proposals: { validated: 2, corrected: 1, setAside: 1, open: 0 },
        setAside: [
          {
            linkId: 'x',
            from: 'a',
            to: 'sas',
            type: 'owns_voting_rights',
            percentBp: 900,
            fromName: 'Aurélie Montclar',
            toName: 'Corbélie Participations SAS',
            reason: 'Doublon du capital',
            by: me,
            at: DAY,
          },
        ],
      }),
    )
    expect(page.includes('Aucune proposition à valider. 2 validées, 1 corrigée, 1 écartée.')).toBe(
      true,
    )
    expect(page.includes('Écartées (1)')).toBe(true)
    expect(page.includes('Écartée par vous le 08/12/2026 : Doublon du capital')).toBe(true)
  })

  it('gives each validated link its own « Modifier » and « Retirer », and marks a link added', () => {
    const page = block1(
      base({
        links: [
          link({ id: 'l1', from: 'h', to: 'sas', percentBp: 2000 }),
          link({ id: 'l2', from: 'h', to: 'sc', type: 'controls', added: { by: me, at: DAY } }),
        ],
      }),
    )
    expect(count(page, 'modifier=l1')).toBe(1)
    expect(count(page, 'modifier=l2')).toBe(1)
    expect(count(page, 'retirer=l2')).toBe(1)
    expect(page.includes('Sans pièce. Ajouté par vous le 08/12/2026.')).toBe(true)
  })

  it('keeps the proposal a correction replaced readable: « Proposé à 40 %, corrigé par vous »', () => {
    const page = block1(
      base({
        links: [
          link({
            id: 'l1',
            from: 'h',
            to: 'sas',
            percentBp: 4500,
            corrected: { type: 'owns_capital', percentBp: 4000, by: me, at: DAY },
          }),
        ],
      }),
    )
    expect(has(page, 'Proposé à 40 %, corrigé par vous le 08/12/2026.')).toBe(true)
  })
})

describe('block 1 under 600 px, D3 v218 `BO-42-graphe-390`', () => {
  // Hugues holds the SAS in direct and through the SC; Aurélie is proposed on the SC; Gaëtan
  // controls by other means, with no link.
  const graph = () =>
    base({
      links: [
        link({ id: 'l1', from: 'sc', to: 'sas', percentBp: 8000 }),
        link({ id: 'l2', from: 'h', to: 'sas', percentBp: 2000 }),
        link({ id: 'l3', from: 'h', to: 'sc', type: 'usufruct', percentBp: 6000 }),
        link({
          id: 'p1',
          from: 'a',
          to: 'sc',
          status: 'proposed',
          proposedBy: 'reading',
          percentBp: 4000,
        }),
      ],
      beneficialOwners: [
        owner({ personId: 'h', name: 'Hugues Montclar', decision: 'confirmed', path: ['l2'] }),
        owner({ personId: 'g', name: 'Gaëtan Ferlac', decision: 'other_means' }),
      ],
      proposals: { ...base().proposals, open: 1 },
    })
  const list = (page: string) => page.slice(page.indexOf('class="iv-graphlist"'))
  const head = (l: string) => l.slice(0, l.indexOf('bo-graphlist__legend'))

  it('draws one list, the block’s title and badge, the gesture and the legend', () => {
    const page = block1(graph())
    expect(count(page, 'class="iv-graphlist"')).toBe(1)
    const l = list(page)
    expect(
      /aria-labelledby="([^"]+)"[\s\S]*<b id="\1">1\. Détention et contrôle<\/b>/.test(l),
    ).toBe(true)
    expect(head(l).includes('1 à valider')).toBe(true)
    expect(l.includes('class="bo-graphlist__add"')).toBe(true)
    expect(l.includes('Sous chaque entité, en retrait, ceux qui la détiennent.')).toBe(true)
    expect(page.includes('bo-narrow-only')).toBe(false)
    // Out of review: no gesture in the list either.
    const closed = list(block1({ ...graph(), decidable: false }))
    expect(closed.includes('bo-graphlist__add')).toBe(false)
    expect(head(closed).includes('iv-badge')).toBe(false)
    // All received decided: « Fait », as « Propositions » says; none received: no badge.
    const done = { ...base(), proposals: { ...base().proposals, validated: 1 } }
    expect(head(list(block1(done))).includes('Fait')).toBe(true)
    expect(head(list(block1(base()))).includes('iv-badge')).toBe(false)
  })

  it('marks « IA » a proposal a reading made, not one the preparer declared', () => {
    const row = (l: string, name: string) =>
      l.slice(l.indexOf(`<b>${name}</b>`)).split('</li>')[0] ?? ''
    const read = list(block1(graph()))
    expect(row(read, 'Aurélie Montclar').includes('iv-aitag')).toBe(true)
    const declared = graph()
    declared.links = declared.links.map((x) => (x.id === 'p1' ? { ...x, proposedBy: 'staff' } : x))
    const l = list(block1(declared))
    expect(row(l, 'Aurélie Montclar').includes('iv-aitag')).toBe(false)
    expect(row(l, 'Aurélie Montclar').includes('Proposée, à valider')).toBe(true)
  })

  it('puts a holder under each entity it holds, opens every node but the subscriber', () => {
    const l = list(block1(graph()))
    expect(count(l, 'aria-label="Ouvrir Hugues Montclar"')).toBe(2)
    expect(l.includes('Ouvrir Corbélie')).toBe(false)
    expect(has(l, 'Personne physique\u00a0· Usufruit 60 %')).toBe(true)
    expect(l.includes('<li class="is-proposed">')).toBe(true)
    expect(l.includes('Ouvrir Aurélie Montclar')).toBe(true)
    // An entity compliance added: « Ajouté par vous » on its own line, not beside its kind.
    const added = list(
      block1(
        base({ links: [link({ id: 'l1', from: 'sc', to: 'sas', added: { by: me, at: DAY } })] }),
      ),
    )
    expect(added.includes('<small>SC')).toBe(true)
    expect(added.includes('[object Object]')).toBe(false)
    expect(added.includes('class="bo-graphlist__state"><span class="iv-i')).toBe(true)
    expect(added.includes('Ajouté par vous')).toBe(true)
  })

  it('lists last, under « Sans lien de détention », a person no chain reaches', () => {
    const l = list(block1(graph()))
    const loose = l.slice(l.indexOf('Sans lien de détention'))
    expect(l.includes('Sans lien de détention')).toBe(true)
    expect(loose.includes('Gaëtan Ferlac')).toBe(true)
    expect(loose.includes('Contrôle par d’autres moyens, retenu au bloc\u00a02')).toBe(true)
    expect(loose.includes('Bénéficiaire effectif')).toBe(true)
    expect(list(block1(base())).includes('Sans lien de détention')).toBe(false)
  })
})

describe('narrowTree', () => {
  const kind = { icon: 'person', label: 'Personne' } as const
  const n = (id: string) => ({ id, name: id, kind, level: 0 })
  it('repeats a holder by several paths, stops on a cycle, keeps the unreached apart', () => {
    const { tree, loose } = narrowTree(
      [n('s'), n('e'), n('h'), n('x')],
      [
        { from: 'e', to: 's', label: '80' },
        { from: 'h', to: 's', label: '20' },
        { from: 'h', to: 'e', label: '60' },
        { from: 's', to: 'h', label: 'loop' },
      ],
      's',
    )
    const names = (rows: { node: { id: string } }[] = []) => rows.map((r) => r.node.id)
    expect(names(tree?.under)).toEqual(['e', 'h'])
    expect(names(tree?.under[0]?.under)).toEqual(['h'])
    expect(names(tree?.under[1]?.under)).toEqual([])
    expect(names(loose)).toEqual(['x'])
  })
})

describe('block 2 of D3 v210', () => {
  const links = [link({ id: 'l1', from: 'a', to: 'sas', percentBp: 1800 })]
  it('shows both figures when votes and capital differ, the one above 25 % in bold', () => {
    const page = block2(
      base({
        links,
        beneficialOwners: [
          owner({
            personId: 'a',
            name: 'Aurélie Montclar',
            path: ['l1'],
            paths: [['l1']],
            sharePercentBp: 3400,
            capitalBp: 1800,
            votesBp: 3400,
            basis: 'votes',
          }),
        ],
        open: { links: 0, owners: 1 },
      }),
    )
    expect(has(page, '18 % du capital')).toBe(true)
    expect(has(page, '<b>34 % des droits de vote</b>')).toBe(true)
    expect(has(page, '<b>18 % du capital</b>')).toBe(false)
  })

  it('tells a candidate set aside with its reason and « Annuler », gender agreed', () => {
    const page = block2(
      base({
        links,
        beneficialOwners: [
          owner({
            personId: 'a',
            name: 'Aurélie Montclar',
            path: ['l1'],
            paths: [['l1']],
            decision: 'set_aside',
            decidedBy: me,
            decidedAt: DAY,
            reason: 'Parts sans droit de vote',
          }),
        ],
      }),
    )
    expect(page.includes('Écartée par vous le 08/12/2026')).toBe(true)
    expect(page.includes('Parts sans droit de vote')).toBe(true)
    expect(page.includes('value="cancel_beneficial_owner"')).toBe(true)
  })

  it('marks a decision the graph re-opened « À revoir », with the old one and what changed', () => {
    const page = block2(
      base({
        links,
        beneficialOwners: [
          owner({
            personId: 'a',
            name: 'Aurélie Montclar',
            path: ['l1'],
            paths: [['l1']],
            sharePercentBp: 4200,
            capitalBp: 4200,
            votesBp: 4200,
            reopened: {
              decision: 'confirmed',
              decidedBy: me,
              decidedAt: '2026-11-04T10:00:00.000Z',
              shareBp: 4800,
              changes: [
                {
                  kind: 'corrected',
                  linkId: 'l9',
                  at: DAY,
                  link: {
                    from: 'sc',
                    to: 'sas',
                    type: 'owns_capital',
                    percentBp: 7000,
                    fromName: 'SC Montclar Patrimoine',
                    toName: 'Corbélie Participations SAS',
                  },
                  was: { from: 'sc', to: 'sas', type: 'owns_capital', percentBp: 8000 },
                },
              ],
            },
          }),
        ],
        open: { links: 0, owners: 1 },
      }),
    )
    expect(page.includes('À revoir')).toBe(true)
    expect(has(page, 'Confirmée par vous le 04/11/2026, sur une part de 48 %.')).toBe(true)
    expect(
      has(
        page,
        'Lien corrigé le 08/12/2026 : SC Montclar Patrimoine, 70 % du capital de Corbélie Participations SAS (80 % avant).',
      ),
    ).toBe(true)
    expect(page.includes('value="confirm_beneficial_owner"')).toBe(true)
    expect(page.includes('ecarter-candidat=a')).toBe(true)
  })

  it('tells the other means and the legal representative by default, « Sans objet » in share', () => {
    const page = block2(
      base({
        beneficialOwners: [
          owner({
            personId: 'g',
            name: 'Gaëtan Ferlac',
            basis: 'other_means',
            decision: 'other_means',
            decidedBy: me,
            decidedAt: DAY,
            reason: 'Pacte d’associés',
          }),
          owner({ personId: 'h', name: 'Hugues Montclar', basis: 'legal_representative' }),
        ],
      }),
    )
    expect(page.includes('Contrôle par d’autres moyens')).toBe(true)
    expect(page.includes('Pacte d’associés')).toBe(true)
    expect(count(page, 'Sans objet')).toBe(2)
    expect(page.includes('Ajouté par vous le 08/12/2026.')).toBe(true)
    expect(
      has(
        page,
        'Représentant légal de Corbélie Participations SAS, à défaut de détenteur au-delà de 25 %.',
      ),
    ).toBe(true)
  })

  it('shows « Aucun candidat » with the table and the button to add a control', () => {
    const page = block2(base())
    expect(page.includes('Aucun candidat')).toBe(true)
    expect(page.includes('<thead>')).toBe(true)
    expect(page.includes('autres-moyens=1')).toBe(true)
  })
})

describe('the panels of D3 v210', () => {
  const sc = link({
    id: 'l1',
    from: 'sc',
    to: 'sas',
    percentBp: 8000,
    reopens: [
      {
        personId: 'a',
        name: 'Aurélie Montclar',
        decision: 'confirmed',
        shareBp: 6800,
        nextShareBp: 4800,
      },
    ],
  })
  const hugues = link({ id: 'l2', from: 'h', to: 'sas', percentBp: 2000 })
  it('warns before « Retirer » of the decision it re-opens, and not when none is', () => {
    const o = base({ links: [sc, hugues] })
    const warned = panels(o, { retirer: 'l1' })
    expect(
      has(
        warned,
        'Retirer ce lien rouvre la décision du bloc 2 sur Aurélie Montclar, confirmée à 68 % : sa part passe à 48 %.',
      ),
    ).toBe(true)
    expect(warned.includes('name="reason"')).toBe(true)
    expect(panels(o, { retirer: 'l2' }).includes('rouvre')).toBe(false)
  })

  it('opens « Retirer » on a legal representative compliance added, block 4’s « Corriger » (v216)', () => {
    const rep = link({
      id: 'r1',
      from: 'h',
      to: 'sas',
      type: 'legal_representative',
      percentBp: null,
      proposedBy: 'staff',
    })
    const panel = panels(base({ links: [sc, hugues, rep] }), { retirer: 'r1' })
    expect(panel.includes('name="action" value="remove_link"')).toBe(true)
    expect(panel.includes('name="linkId" value="r1"')).toBe(true)
  })

  it('opens « Corriger » on a proposal only, « Modifier le lien » on a validated link only', () => {
    const p = link({ id: 'p1', from: 'h', to: 'sas', status: 'proposed', percentBp: 4000 })
    const o = base({ links: [p, hugues] })
    expect(panels(o, { corriger: 'p1' }).includes('Corriger la proposition')).toBe(true)
    expect(panels(o, { corriger: 'l2' })).toBe('')
    expect(panels(o, { modifier: 'l2' }).includes('Modifier le lien')).toBe(true)
    expect(panels(o, { modifier: 'l2' }).includes('name="reason"')).toBe(false)
    expect(panels(o, { modifier: 'p1' })).toBe('')
  })

  it('opens nothing out of review', () => {
    const o = base({ decidable: false, links: [sc] })
    expect(panels(o, { retirer: 'l1' })).toBe('')
    expect(panels(o, { lien: 'ajouter' })).toBe('')
  })

  it('marks a reported person in block 2 and in their box of block 1, opened by « Personne » (D3 v221)', () => {
    const o = base({
      links: [
        link({ id: 'l1', from: 'h', to: 'sas', percentBp: 6800 }),
        link({ id: 'l2', from: 'a', to: 'sas', percentBp: 3200 }),
      ],
      beneficialOwners: [owner({ personId: 'h', name: 'Hugues Montclar' })],
    })
    const marks = new Map([['h', 'r9']])
    // Only a person the graph draws has a box « Personne » may open.
    expect([...graphPeople(o)].sort()).toEqual(['a', 'h', 'sas'])
    expect(graphPeople(base()).size).toBe(0)
    const two = renderToStaticMarkup(
      createElement(OwnersBlock, { ownership: o, fileId: 'f', who, marks, w }),
    )
    expect(two).toContain('Erreur signalée')
    expect(two).toContain('href="#signalement-r9"')
    expect(block2(o).includes('Erreur signalée')).toBe(false)
    const one = (open?: string) =>
      renderToStaticMarkup(
        createElement(OwnershipBlock, {
          ownership: o,
          name: 'Corbélie',
          fileId: 'f',
          ended: false,
          who,
          marks,
          open,
          w,
        }),
      )
    // `?personne=h` opens Hugues's box, marked; another box carries no mark.
    expect(one('h')).toContain('href="#signalement-r9"')
    expect(one('a').includes('Erreur signalée')).toBe(false)
  })
})
