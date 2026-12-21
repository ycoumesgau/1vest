import { createElement, type ReactNode } from 'react'
import { renderToStaticMarkup } from 'react-dom/server'
import { describe, expect, it, vi } from 'vitest'
import type { RegistryReport } from '../../../../../lib/core'
import { formatsOf } from '../../../../../lib/formats'
import type { Ownership, OwnershipLink } from '../../../../../lib/ownership'

vi.mock('./actions', () => ({ ownershipAction: vi.fn() }))
vi.mock('../../../_parts/overlay', () => ({
  UrlPanel: ({
    title,
    sub,
    submit,
    children,
  }: {
    title: string
    sub?: string
    submit?: string
    children: ReactNode
  }) =>
    createElement(
      'section',
      { 'data-panel': title, 'data-sub': sub, 'data-submit': submit },
      children,
    ),
}))
const { OwnershipBlock } = await import('./ownership')
const { LinkReportPanels } = await import('./link-reports')

/**
 * BO-42 block 1, a link the entity's team read and declared, then reported wrong before
 * compliance decided it (D3 v238 `BO-42-declare-signale-etats` and `-390`, #1239).
 */
const w = { ...formatsOf('fr'), me: { user: { id: 'isabelle' } } } as unknown as Parameters<
  typeof OwnershipBlock
>[0]['w']
const paul = { id: 'paul', name: 'Paul Estève', role: 'preparer' }
const who = (u: { id: string; name: string | null } | null) =>
  u?.id === 'isabelle' ? 'vous' : (u?.name ?? '')
const DECLARED = '2026-11-06T10:20:00.000Z'
const REPORTED = '2026-11-08T08:40:00.000Z'
const TEXT = 'Romane Esquirol détient 10 % des droits de vote en assemblée.'
const declared = (o: Partial<OwnershipLink> = {}): OwnershipLink => ({
  id: 'r1',
  from: 'r',
  to: 'sc',
  type: 'owns_voting_rights',
  percentBp: 3000,
  status: 'declared',
  proposedBy: 'reading',
  source: { documentId: 'orga', title: 'Organigramme du groupe', page: 1 },
  validatedBy: null,
  validatedAt: null,
  corrected: null,
  reopens: [],
  added: null,
  declared: { by: paul, at: DECLARED, modifiedAt: null },
  refused: null,
  correctedByClient: null,
  ...o,
})
const report = (r: Partial<RegistryReport> = {}): RegistryReport => ({
  id: 'rep1',
  lines: [],
  link: { id: 'r1', inexact: ['percent'], page: 2 },
  text: TEXT,
  document: { id: 'pacte', title: 'Pacte d’associés de la SC' },
  by: paul,
  at: REPORTED,
  state: 'open',
  request: null,
  corrections: [],
  answer: null,
  closed: null,
  ...r,
})
const graph = (o: Partial<Ownership> = {}): Ownership => ({
  decidable: true,
  subject: 'sc',
  nodes: [
    {
      id: 'sc',
      kind: 'organisation',
      name: 'SC Montclar Patrimoine',
      legalForm: 'SC',
      place: null,
      subscriber: true,
    },
    {
      id: 'r',
      kind: 'person',
      name: 'Romane Esquirol',
      firstNames: 'Romane',
      lastName: 'Esquirol',
      civility: 'Mme',
    },
  ],
  links: [declared()],
  beneficialOwners: [],
  setAside: [],
  proposals: { validated: 0, corrected: 0, setAside: 0, open: 0 },
  // `core` counts the declaration among those to decide; the page counts it once, as a report.
  declarations: { toDecide: 1, withClient: 0, accepted: 0 },
  pending: [],
  open: { links: 1, owners: 0 },
  linkReports: [report()],
  ...o,
})
const block1 = (o: Ownership, open = 'r') =>
  renderToStaticMarkup(
    createElement(OwnershipBlock, { ownership: o, name: 'SC', fileId: 'f', who, open, w }),
  ).replace(/[  ]/g, ' ')
const panels = (o: Ownership, query: Record<string, string>) =>
  renderToStaticMarkup(
    createElement(LinkReportPanels, { ownership: o, query, fileId: 'f', pieces: [], w }),
  ).replace(/[  ]/g, ' ')
const count = (page: string, text: string) => page.split(text).length - 1

describe('a declared link reported before the decision (D3 v238 1)', () => {
  it('is one point in its node’s box: the declaration’s card, the report under it', () => {
    // Above the threshold, still no « Pas candidate » note: the report decides it first.
    const page = block1(graph({ pending: [{ personId: 'r', name: 'Romane Esquirol' }] }))
    expect(
      page.includes('Personne physique. Lien déclaré par le client, erreur signalée, à décider'),
    ).toBe(true)
    expect(page.includes('Déclaré par le client</p>')).toBe(true)
    expect(page.includes('Droits de vote de 30 % de SC Montclar Patrimoine.')).toBe(true)
    expect(
      page.includes(
        'Lu sur : Organigramme du groupe, page 1. Déclaré par Paul Estève, préparateur de l’équipe de SC Montclar Patrimoine, le 06/11/2026 à 11:20',
      ),
    ).toBe(true)
    expect(page.includes('Erreur signalée par le client, avant votre décision')).toBe(true)
    expect(page.includes('Le pourcentage')).toBe(true)
    expect(page.includes(`« ${TEXT} »`)).toBe(true)
    expect(page.includes('Pacte d’associés de la SC</a>, page 2')).toBe(true)
    expect(page.includes('Paul Estève, préparateur de l’équipe, le 08/11/2026')).toBe(true)
    // Not the point of a validated link, nor the declaration's card alone.
    expect(page.includes('Erreur signalée sur ce lien')).toBe(false)
    expect(page.includes('Pas candidate')).toBe(false)
  })

  it('offers the report’s four gestures, and neither « Accepter » nor « Garder le lien » alone', () => {
    const page = block1(graph())
    const wide = page.slice(page.indexOf('bo-dr-wide'), page.indexOf('bo-dr-narrow'))
    const order = [
      'f?corriger-signale=rep1',
      'f?accepter-signale=rep1',
      'f?refuser-signale=rep1',
      'demande?signalement=rep1',
    ].map((x) => wide.indexOf(x))
    expect(order.every((at) => at > 0)).toBe(true)
    expect(order).toEqual([...order].sort((a, b) => a - b))
    expect(
      wide.includes('iv-button--primary iv-button--sm" href="/conformite/entites/f?corriger'),
    ).toBe(true)
    expect(page.includes('garder-lien')).toBe(false)
    expect(page.includes('refuser-lien=r1')).toBe(false)
    expect(page.includes('accept_link')).toBe(false)
  })

  it('says « Retirer le lien » first when the team says the link does not exist', () => {
    const page = block1(
      graph({ linkReports: [report({ link: { id: 'r1', inexact: ['missing'], page: null } })] }),
    )
    expect(page.includes('f?retirer-signale=rep1')).toBe(true)
    expect(page.includes('corriger-signale')).toBe(false)
    expect(page.includes('f?accepter-signale=rep1')).toBe(true)
  })

  it('comes after the proposals, as the frame orders the boxes', () => {
    const page = block1(
      graph({
        links: [
          declared(),
          declared({ id: 'p1', status: 'proposed', declared: null, from: 'r', percentBp: 4000 }),
        ],
      }),
    )
    const proposals = page.indexOf('Propositions')
    expect(proposals).toBeGreaterThan(-1)
    expect(proposals < page.indexOf('Erreurs signalées par le client')).toBe(true)
  })

  it('flags the node « Déclaré, erreur signalée », the line still dashed', () => {
    const page = block1(graph())
    expect(
      page.includes(
        'iv-node__flag"><span class="iv-i" style="--i:var(--iv-icon-warning)" aria-hidden="true"></span>Déclaré, erreur signalée',
      ),
    ).toBe(true)
    expect(page.includes('iv-node--proposed')).toBe(true)
  })

  it('is counted once: a line of the reports, the declarations’ box sending there', () => {
    const page = block1(graph())
    expect(page.includes('1 à traiter')).toBe(true)
    expect(
      page.includes(
        'Sur des liens lus. Un lien validé compte tel quel jusqu’à votre réponse ; un lien déclaré ne compte pas tant qu’il n’est pas décidé.',
      ),
    ).toBe(true)
    expect(page.includes('>Romane Esquirol, droits de vote de 30 %, déclaré</a>')).toBe(true)
    expect(
      page.includes(
        'Aucun autre lien à décider. 1 lien déclaré porte une erreur signalée : il se traite dans « Erreurs signalées par le client ».',
      ),
    ).toBe(true)
    // No « 1 à décider » in the declarations' box: the block's own badge counts it once.
    const box = page.slice(page.indexOf('Déclarés par le client</h3>'))
    expect(box.slice(0, box.indexOf('</div>')).includes('iv-badge')).toBe(false)
    const list = page.slice(page.indexOf('iv-graphlist'))
    expect(list.includes('1 à décider')).toBe(true)
    expect(list.includes('2 à décider')).toBe(false)
  })

  it('under 600 px: the flag on the line, one list of both, the gestures stacked', () => {
    const page = block1(graph())
    const list = page.slice(page.indexOf('iv-graphlist'))
    expect(list.includes('Déclaré, erreur signalée')).toBe(true)
    const narrow = page.slice(page.indexOf('bo-dr-narrow'))
    for (const dt of ['Lien déclaré', 'Lu sur', 'Déclaré par', 'Signalé par'])
      expect(narrow.includes(`<dt>${dt}</dt>`)).toBe(true)
    expect(narrow.includes('<dd>Paul Estève, le 06/11/2026</dd>')).toBe(true)
    expect(count(narrow, 'class="iv-button iv-button--')).toBe(4)
    expect(narrow.includes('class="bo-dr-stack"')).toBe(true)
    // Not read but added by the team: « Pièce ».
    const added = block1(graph({ links: [declared({ proposedBy: 'client' })] }))
    const addedNarrow = added.slice(added.indexOf('bo-dr-narrow'))
    expect(addedNarrow.includes('<dt>Pièce</dt>')).toBe(true)
    expect(addedNarrow.includes('<dt>Lu sur</dt>')).toBe(false)
  })

  it('offers no gesture out of review, still one point', () => {
    const page = block1(graph({ decidable: false }))
    expect(page.includes('Erreur signalée par le client, avant votre décision')).toBe(true)
    expect(page.includes('accepter-signale')).toBe(false)
    expect(panels(graph({ decidable: false }), { 'accepter-signale': 'rep1' })).toBe('')
  })
})

describe('the panels (D3 v238 2, 3)', () => {
  it('« Corriger le lien » says « Corriger et accepter » on a declaration', () => {
    const html = panels(graph(), { 'corriger-signale': 'rep1' })
    expect(html).toContain('data-panel="Corriger le lien"')
    expect(html).toContain('data-sub="Romane Esquirol, déclaré puis signalé par l’équipe"')
    expect(html).toContain('data-submit="Corriger et accepter"')
    expect(html).toContain('<dt>Déclaré</dt>')
    // Its piece beside what the team says exact, here only.
    expect(html).toContain(
      '<dt>Selon l’équipe</dt><dd>10 %, sur Pacte d’associés de la SC, page 2</dd>',
    )
    expect(html).toContain('le lien est accepté tel que vous le corrigez')
  })

  it('« Accepter tel quel » asks an answer of 2 000 characters at most', () => {
    const html = panels(graph(), { 'accepter-signale': 'rep1' })
    expect(html).toContain('data-panel="Accepter tel quel"')
    expect(html).toContain('<dt>Selon l’équipe</dt><dd>10 %</dd>')
    expect(html).toContain('name="action" value="accept_reported_link"')
    expect(html).toContain('name="reportId" value="rep1"')
    expect(html).toMatch(/<textarea[^>]*name="answer"[^>]*>/)
    expect(html).toMatch(/<textarea[^>]*maxLength="2000"/)
    expect(html).toContain('Obligatoire, 2 000 caractères au plus.')
    expect(html).toContain('Le lien est accepté tel que déclaré, et le signalement se clôt.')
  })

  it('« Refuser le lien » prefills its reason from the report', () => {
    const html = panels(graph(), { 'refuser-signale': 'rep1' })
    expect(html).toContain('data-panel="Refuser le lien"')
    expect(html).toContain('name="action" value="refuse_reported_link"')
    expect(html).toContain(
      'Corrigez le lien comme vous l’avez signalé : droits de vote de 10 %, sur Pacte d’associés de la SC, page 2.</textarea>',
    )
    // More than the percentage said wrong: the team's words.
    const words = panels(
      graph({
        linkReports: [report({ link: { id: 'r1', inexact: ['nature', 'percent'], page: 2 } })],
      }),
      { 'refuser-signale': 'rep1' },
    )
    expect(words).toContain(`Corrigez le lien comme vous l’avez signalé : ${TEXT}</textarea>`)
    expect(html).toContain('Paul Estève le lit sur ce lien, avec la date.')
    expect(html).toContain('Le lien revient à l’équipe « à corriger »')
  })

  it('opens neither on a validated link’s report, nor « Garder le lien » on a declaration', () => {
    const validated = graph({
      links: [declared({ status: 'validated', declared: null, validatedAt: DECLARED })],
      declarations: { toDecide: 0, withClient: 0, accepted: 0 },
    })
    expect(panels(validated, { 'accepter-signale': 'rep1' })).toBe('')
    expect(panels(validated, { 'refuser-signale': 'rep1' })).toBe('')
    expect(panels(graph(), { 'garder-lien': 'rep1' })).toBe('')
  })
})

describe('what each gesture leaves (D3 v238 4)', () => {
  const closed = { by: 'isabelle', name: 'Isabelle K.', at: '2026-11-09T10:00:00.000Z' }
  it('« Corriger le lien »: accepted as corrected, what the team reads', () => {
    const page = block1(
      graph({
        links: [
          declared({
            status: 'validated',
            percentBp: 1000,
            validatedBy: { id: 'isabelle', name: 'Isabelle K.' },
            validatedAt: closed.at,
          }),
        ],
        declarations: { toDecide: 0, withClient: 0, accepted: 1 },
        linkReports: [
          report({
            state: 'corrected',
            closed,
            linkOutcome: {
              linkId: 'r1',
              removed: false,
              before: { from: 'r', type: 'owns_voting_rights', percentBp: 3000 },
              after: { from: 'r', type: 'owns_voting_rights', percentBp: 1000 },
              documentId: 'pacte',
              declared: true,
            },
          }),
        ],
      }),
    )
    expect(
      page.includes(
        'Déclaré par Paul Estève le 06/11/2026, corrigé et accepté par vous le 09/11/2026, sur son signalement',
      ),
    ).toBe(true)
    expect(
      page.includes(
        'L’équipe lit « Corrigé et accepté par 1vest le 09/11/2026 : pourcentage retenu, 10 % ».',
      ),
    ).toBe(true)
    expect(page.includes('Erreurs signalées par le client')).toBe(false)
  })

  it('« Accepter tel quel » and « Refuser »: what the team reads on the link', () => {
    const accepted = block1(
      graph({
        links: [declared({ status: 'validated', validatedAt: closed.at })],
        declarations: { toDecide: 0, withClient: 0, accepted: 1 },
        linkReports: [
          report({
            state: 'retained',
            closed,
            answer: 'Le pacte donne aussi 30 %.',
            accepted: true,
          }),
        ],
      }),
    )
    expect(
      accepted.includes(
        'L’équipe lit « Accepté tel quel par 1vest le 09/11/2026 : « Le pacte donne aussi 30 %. » ».',
      ),
    ).toBe(true)
    expect(accepted.includes('Lien gardé')).toBe(false)
    const refused = block1(
      graph({
        links: [
          declared({
            status: 'to_correct',
            refused: {
              by: { id: 'isabelle', name: 'Isabelle K.' },
              at: closed.at,
              reason: 'Corrigez.',
            },
          }),
        ],
        declarations: { toDecide: 0, withClient: 1, accepted: 0 },
        linkReports: [
          report({
            state: 'corrected',
            closed,
            linkOutcome: {
              linkId: 'r1',
              removed: false,
              before: { from: 'r', type: 'owns_voting_rights', percentBp: 3000 },
              after: null,
              documentId: null,
              declared: true,
              refused: true,
            },
          }),
        ],
      }),
    )
    expect(
      refused.includes('L’équipe lit « Refusé par 1vest le 09/11/2026 : « Corrigez. » ».'),
    ).toBe(true)
    expect(refused.includes('Refusé, à corriger par le client')).toBe(true)
  })
})
