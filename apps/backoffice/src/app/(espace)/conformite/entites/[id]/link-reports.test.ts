import { createElement, type ReactNode } from 'react'
import { renderToStaticMarkup } from 'react-dom/server'
import { describe, expect, it, vi } from 'vitest'
import type { RegistryReport } from '../../../../../lib/core'
import { formatsOf } from '../../../../../lib/formats'
import type { Ownership, OwnershipLink } from '../../../../../lib/ownership'

vi.mock('./actions', () => ({ ownershipAction: vi.fn() }))
vi.mock('../../../_parts/overlay', () => ({
  UrlPanel: ({ title, sub, children }: { title: string; sub?: string; children: ReactNode }) =>
    createElement('section', { 'data-panel': title, 'data-sub': sub }, children),
}))
const { OwnershipBlock } = await import('./ownership')
const { LinkReportPanels } = await import('./link-reports')

/**
 * BO-42 block 1 with the entity team's two gestures of INV-63 (D3 v232 `BO-42-gestes-client-etats`):
 * a reading's proposal the team set aside, and an error the team reported on a read link.
 */
const w = { ...formatsOf('fr'), me: { user: { id: 'isabelle' } } } as unknown as Parameters<
  typeof OwnershipBlock
>[0]['w']
const me = { id: 'isabelle', name: 'Isabelle K.' }
const paul = { id: 'paul', name: 'Paul Estève', role: 'preparer' }
const who = (u: { id: string; name: string | null } | null) =>
  u?.id === 'isabelle' ? 'vous' : (u?.name ?? '')
const VALIDATED = '2026-11-04T09:00:00.000Z'
const DISCARDED = '2026-11-08T15:10:00.000Z'
const REPORTED = '2026-11-13T09:05:00.000Z'
const TEXT = 'La nue-propriété porte sur 55 % des parts, pas 60 %.'
const read = (id: string, from: string, to: string, percentBp: number): OwnershipLink => ({
  id,
  from,
  to,
  type: 'bare_ownership',
  percentBp,
  status: 'validated',
  proposedBy: 'reading',
  source: { documentId: 'statuts', title: 'Statuts de la SC', page: 4 },
  validatedBy: me,
  validatedAt: VALIDATED,
  corrected: null,
  reopens: [],
  added: null,
  declared: null,
  refused: null,
  correctedByClient: null,
})
const report = (r: Partial<RegistryReport> = {}): RegistryReport => ({
  id: 'rep1',
  lines: [],
  link: { id: 'a1', inexact: ['percent'], page: 3 },
  text: TEXT,
  document: { id: 'donation', title: 'Acte de donation du 12/06/2025' },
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
      id: 'a',
      kind: 'person',
      name: 'Aurélie Montclar',
      firstNames: 'Aurélie',
      lastName: 'Montclar',
      civility: 'Mme',
    },
    {
      id: 'b',
      kind: 'person',
      name: 'Bastien Montclar',
      firstNames: 'Bastien',
      lastName: 'Montclar',
      civility: 'M.',
    },
  ],
  links: [read('a1', 'a', 'sc', 6000)],
  beneficialOwners: [],
  setAside: [],
  proposals: { validated: 1, corrected: 0, setAside: 0, open: 0 },
  declarations: { toDecide: 0, withClient: 0, accepted: 0 },
  pending: [],
  open: { links: 0, owners: 0 },
  ...o,
})
const block1 = (o: Ownership, open = 'a') =>
  renderToStaticMarkup(
    createElement(OwnershipBlock, { ownership: o, name: 'SC', fileId: 'f', who, open, w }),
  ).replace(/[\u202f\u00a0]/g, ' ')
const panels = (o: Ownership, query: Record<string, string>) =>
  renderToStaticMarkup(
    createElement(LinkReportPanels, { ownership: o, query, fileId: 'f', pieces: [], w }),
  ).replace(/[\u202f\u00a0]/g, ' ')

describe('an error the team reported on a read link (D3 v232 2)', () => {
  const reported = graph({ linkReports: [report()], open: { links: 1, owners: 0 } })

  it('flags the node, counts it at the head of the column, and makes it a point of its box', () => {
    const page = block1(reported)
    expect(page.includes('Erreurs signalées par le client')).toBe(true)
    expect(page.includes('1 à traiter')).toBe(true)
    // The column's entry names the link without what it holds; the box says where it was read.
    expect(page.includes('>Aurélie Montclar, nue-propriété de 60 %</a>')).toBe(true)
    expect(page.includes('Lu sur : Statuts de la SC, page 4. Validé par vous le 04/11/2026')).toBe(
      true,
    )
    expect(page.includes('Paul Estève, préparateur de l’équipe, le 13/11/2026')).toBe(true)
    expect(page.includes('de l’équipe de SC')).toBe(false)
    // The node box says the kind under the name (« Personne physique »).
    expect(page.includes('<p class="bo-sub" style="margin:0">Personne physique</p>')).toBe(true)
    expect(page.includes('Erreur signalée sur ce lien')).toBe(true)
    expect(page.includes('Le pourcentage')).toBe(true)
    expect(page.includes('Acte de donation du 12/06/2025</a>, page 3')).toBe(true)
    // The node's flag, the badge of the kit (« Erreur signalée »).
    expect(/iv-node__flag"><span class="iv-badge[^"]*">Erreur signalée/.test(page)).toBe(true)
    // The three gestures: « Corriger le lien » first, « Demander une pièce » through BO-24.
    expect(page.includes('href="/conformite/entites/f?corriger-signale=rep1"')).toBe(true)
    expect(page.includes('href="/conformite/dossiers/f/demande?signalement=rep1"')).toBe(true)
    expect(page.includes('href="/conformite/entites/f?garder-lien=rep1"')).toBe(true)
    expect(page.includes('retirer-signale')).toBe(false)
    // The link is the point's, not a line of « Liens » with « Modifier » beside it.
    expect(page.includes('modifier=a1')).toBe(false)
    // Under 600 px (D3 v232 at 390 px): the badge on the line, counted in « n à décider ».
    const list = page.slice(page.indexOf('iv-graphlist'))
    expect(list.includes('1 à décider')).toBe(true)
    expect(/bo-graphlist__state"><span class="iv-badge[^"]*">Erreur signalée/.test(list)).toBe(true)
  })

  it('says « Retirer le lien » when the team says the link does not exist', () => {
    const page = block1(
      graph({ linkReports: [report({ link: { id: 'a1', inexact: ['missing'], page: null } })] }),
    )
    expect(page.includes('href="/conformite/entites/f?retirer-signale=rep1"')).toBe(true)
    expect(page.includes('corriger-signale')).toBe(false)
    expect(page.includes('Ce lien n’existe pas')).toBe(true)
  })

  it('offers no gesture and no count out of review', () => {
    const page = block1({ ...reported, decidable: false })
    expect(page.includes('Erreur signalée sur ce lien')).toBe(true)
    expect(page.includes('1 à traiter')).toBe(false)
    expect(page.includes('garder-lien')).toBe(false)
    expect(panels({ ...reported, decidable: false }, { 'garder-lien': 'rep1' })).toBe('')
  })

  it('reads what a closed report left on its link: kept with the answer, or corrected', () => {
    const closed = { by: 'isabelle', name: 'Isabelle K.', at: '2026-11-14T10:00:00.000Z' }
    const kept = block1(
      graph({
        linkReports: [
          report({ state: 'retained', answer: 'Les statuts font foi.', closed } as never),
        ],
      }),
    )
    // Kept: the line as it was, and a note under it.
    expect(
      kept.includes(
        '<p class="iv-note" style="margin-top:12px"><span class="iv-i" style="--i:var(--iv-icon-check-circle)" aria-hidden="true"></span><span>Lien gardé par vous le 14/11/2026 : « Les statuts font foi. »',
      ),
    ).toBe(true)
    expect(kept.includes('Validé par vous le 04/11/2026')).toBe(true)
    expect(kept.includes('Erreurs signalées par le client')).toBe(false)
    const corrected = block1(
      graph({
        linkReports: [
          report({
            state: 'corrected',
            closed,
            linkOutcome: {
              linkId: 'a1',
              removed: false,
              before: { from: 'a', type: 'bare_ownership', percentBp: 6000 },
              after: { from: 'a', type: 'bare_ownership', percentBp: 5500 },
              documentId: 'donation',
            },
          } as never),
        ],
      }),
    )
    expect(
      corrected.includes(
        'Corrigé par vous le 14/11/2026 : nue-propriété de 60 %. L’équipe lit « Corrigé par 1vest le 14/11/2026 : pourcentage retenu, 55 % ».',
      ),
    ).toBe(true)
    expect(corrected.includes('Corrigé par vous le 14/11/2026, sur signalement du client.')).toBe(
      true,
    )
  })

  it('opens the panel the address names, the one the report allows', () => {
    expect(panels(reported, { 'corriger-signale': 'rep1' })).toContain(
      'data-panel="Corriger le lien"',
    )
    const keep = panels(reported, { 'garder-lien': 'rep1' })
    expect(keep).toContain('data-panel="Garder le lien"')
    // « Selon l'équipe »: the percentage its text gives, when only the percentage is said wrong.
    expect(keep).toContain('<dt>Selon l’équipe</dt><dd>55 %</dd>')
    expect(keep).toContain('iv-kv iv-kv--stacked')
    // « Retirer » only when the team says the link does not exist; a closed report opens none.
    expect(panels(reported, { 'retirer-signale': 'rep1' })).toBe('')
    const missing = graph({
      linkReports: [report({ link: { id: 'a1', inexact: ['missing'], page: null } })],
    })
    expect(panels(missing, { 'retirer-signale': 'rep1' })).toContain('data-panel="Retirer le lien"')
    expect(panels(missing, { 'corriger-signale': 'rep1' })).toBe('')
    expect(
      panels(graph({ linkReports: [report({ state: 'retained' })] }), { 'garder-lien': 'rep1' }),
    ).toBe('')
  })
})

describe('a reading’s proposal the team set aside (D3 v232 1)', () => {
  const discarded = graph({
    links: [read('a1', 'a', 'sc', 6000)],
    discardedByClient: [
      {
        linkId: 'b1',
        from: 'b',
        to: 'sc',
        fromName: 'Bastien Montclar',
        toName: 'SC Montclar Patrimoine',
        type: 'owns_capital',
        percentBp: 4000,
        source: { documentId: 'statuts', title: 'Statuts de la SC', page: 4 },
        reason: 'Bastien Montclar a cédé ses parts en 2025.',
        by: { ...paul },
        at: DISCARDED,
      },
    ],
  })

  it('folds it under « Écartées par le client », with who of the team and « Valider quand même »', () => {
    const page = block1(discarded)
    expect(page.includes('Aucune proposition à valider. 1 validée. 1 écartée par le client.')).toBe(
      true,
    )
    expect(
      page.includes('<b>Bastien Montclar</b>, pleine propriété de 40 % de SC Montclar Patrimoine'),
    ).toBe(true)
    expect(page.includes('--iv-icon-group)" aria-hidden="true"></span> Écartée par')).toBe(true)
    expect(page.includes('Écartées par le client (1)')).toBe(true)
    expect(page.includes('Écartée par Paul Estève, préparateur de l’équipe, le')).toBe(true)
    expect(page.includes('« Bastien Montclar a cédé ses parts en 2025. »')).toBe(true)
    expect(page.includes('href="/conformite/entites/f?valider-ecartee=b1"')).toBe(true)
    expect(block1({ ...discarded, decidable: false }).includes('valider-ecartee')).toBe(false)
    const anyway = panels(discarded, { 'valider-ecartee': 'b1' })
    expect(anyway).toContain('data-panel="Valider la proposition"')
    // The kit's proposal card, « Proposé ».
    expect(
      /iv-proposal.*Proposé.*Pleine propriété de 40 % de SC Montclar Patrimoine\./.test(anyway),
    ).toBe(true)
  })

  it('flags a link validated anyway, and says the discard and the reason on it', () => {
    const page = block1(
      graph({
        links: [
          {
            ...read('a1', 'a', 'sc', 6000),
            validatedAnyway: {
              discardedBy: paul,
              discardedAt: DISCARDED,
              discardReason: 'Cédées.',
              by: me,
              at: '2026-11-09T10:00:00.000Z',
              reason: 'L’acte de cession n’est pas au dossier.',
            },
          },
        ],
      }),
    )
    expect(page.includes('Validé malgré l’écart')).toBe(true)
    expect(
      page.includes(
        'Écartée par le client le 08/11/2026, validée par vous le 09/11/2026 : « L’acte de cession n’est pas au dossier. »',
      ),
    ).toBe(true)
    expect(page.includes('Validé par vous')).toBe(false)
  })
})

describe('« Corriger » sends only a link that core takes (D3 v232 2 bis, #897)', async () => {
  const { reportedReady } = await import('./link-report-fields')
  const base = {
    inexact: ['percent'] as const,
    current: { from: 'a', type: 'bare_ownership' as const, percentBp: 6000 },
    who: null,
    from: '',
    firstNames: '',
    lastName: '',
    legalName: '',
    type: 'bare_ownership' as const,
    percent: '55',
    piece: 'donation',
    room: { bare_ownership: 10_000 },
  }

  it('needs a piece, a percentage that changes, and room in the entity held', () => {
    expect(reportedReady(base)).toBe(true)
    expect(reportedReady({ ...base, piece: '' })).toBe(false)
    expect(reportedReady({ ...base, percent: '60' })).toBe(false)
    expect(reportedReady({ ...base, percent: '0' })).toBe(false)
    expect(reportedReady({ ...base, room: { bare_ownership: 5000 } })).toBe(false)
  })

  it('needs who the report names: a node of the graph, or a new person with both names', () => {
    const who = { ...base, inexact: ['who'] as const, percent: '' }
    expect(reportedReady({ ...who, who: null })).toBe(false)
    expect(reportedReady({ ...who, who: 'graph', from: 'b' })).toBe(true)
    expect(reportedReady({ ...who, who: 'graph', from: '' })).toBe(false)
    expect(reportedReady({ ...who, who: 'person', firstNames: 'Hugues', lastName: '' })).toBe(false)
    expect(reportedReady({ ...who, who: 'person', firstNames: 'Hugues', lastName: 'M' })).toBe(true)
    expect(reportedReady({ ...who, who: 'entity', legalName: 'Varnessac SA' })).toBe(true)
  })
})
