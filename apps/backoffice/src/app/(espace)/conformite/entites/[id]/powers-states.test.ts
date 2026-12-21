import { createElement, type ReactNode } from 'react'
import { renderToStaticMarkup } from 'react-dom/server'
import { describe, expect, it, vi } from 'vitest'
import { formatsOf } from '../../../../../lib/formats'
import { type Powers, powersTodo, type Signatory } from '../../../../../lib/powers'

vi.mock('./actions', () => ({ ownershipAction: vi.fn() }))
// The panel is the kit's, on the client: its title, its foot's own buttons and its content.
vi.mock('../../../_parts/overlay', () => ({
  UrlPanel: ({
    title,
    sub,
    submit,
    actions,
    children,
  }: {
    title: string
    sub?: string
    submit?: string
    actions?: ReactNode
    children: ReactNode
  }) =>
    createElement(
      'section',
      { 'data-panel': title, 'data-sub': sub, 'data-submit': submit ?? '' },
      children,
      actions,
    ),
}))
const { PowersBlock, PowersPanels } = await import('./powers')

/**
 * BO-42 block 4's states (D3 v216 `BO-42-pouvoirs-etats`, #1054): each gesture where the design
 * draws it, none out of review, and the words of each of the ten states.
 */
const w = { ...formatsOf('fr'), me: { user: { id: 'isabelle' } } } as unknown as Parameters<
  typeof PowersBlock
>[0]['w']
const me = { id: 'isabelle', name: 'Isabelle K.' }
const who = (u: { id: string; name: string | null } | null) =>
  u?.id === 'isabelle' ? 'vous' : (u?.name ?? '')
const NOV4 = '2026-11-04T10:00:00.000Z'
const NOV5 = '2026-11-05T10:00:00.000Z'
const signatory = (s: Partial<Signatory> & Pick<Signatory, 'linkId' | 'name'>): Signatory => ({
  personId: `p-${s.linkId}`,
  civility: 'M.',
  role: 'legal_representative',
  roleTitle: null,
  delegate: false,
  document: { documentId: `d-${s.linkId}`, title: 'Extrait Kbis', date: '2026-10-28T09:00:00Z' },
  decision: 'to_decide',
  decidedBy: null,
  decidedAt: null,
  reason: null,
  cancelled: null,
  addedInBlock1: false,
  ...s,
})
const hugues = signatory({
  linkId: 'hugues',
  name: 'Hugues Montclar',
  roleTitle: 'Président',
  decision: 'accepted',
  decidedBy: me,
  decidedAt: NOV4,
})
const aurelie = (s: Partial<Signatory> = {}) =>
  signatory({
    linkId: 'aurelie',
    name: 'Aurélie Montclar',
    civility: 'Mme',
    roleTitle: 'Directrice générale',
    document: {
      documentId: 'pv',
      title: 'Procès-verbal de nomination',
      date: '2025-09-02T09:00:00Z',
    },
    ...s,
  })
const powers = (p: Partial<Powers> = {}): Powers => ({
  decidable: true,
  rule: 'two_of_n',
  limit: null,
  ruleSource: null,
  ruleMet: false,
  signatories: [hugues, aurelie()],
  pieces: [],
  open: 1,
  ...p,
})
const PIECES = new Map([['d-hugues', 'req-kbis']])
const block = (p: Powers, ended = false) =>
  renderToStaticMarkup(
    createElement(PowersBlock, { powers: p, fileId: 'f1', piece: PIECES, ended, who, w }),
  )
const panels = (p: Powers, query: Record<string, string>) =>
  renderToStaticMarkup(
    createElement(PowersPanels, {
      powers: p,
      query,
      fileId: 'f1',
      name: 'Corbélie Participations SAS',
      w,
    }),
  )
const text = (html: string) =>
  html
    .replace(/<[^>]+>/g, ' ')
    .replace(/&#x27;|&#39;/g, '’')
    .replace(/\s+/g, ' ')
const gestures = (html: string) =>
  [...html.matchAll(/name="action" value="([a-z_]+)"/g)].map((m) => m[1])

describe('BO-42 « 4. Pouvoirs » (D3 v216)', () => {
  it('state 1: a refusal told with its reason and « Annuler », the rule left unmet', () => {
    const p = powers({
      signatories: [
        hugues,
        aurelie({
          decision: 'refused',
          decidedBy: me,
          decidedAt: NOV5,
          reason: 'nommée sans pouvoir de représentation.',
        }),
      ],
    })
    const t = text(block(p))
    expect(t).toContain('Hugues Montclar Représentant légal · Président')
    expect(t).toContain('Aurélie Montclar Représentante légale · Directrice générale')
    expect(t).toContain('Accepté par vous le 04/11/2026')
    expect(t).toContain('Refusé par vous le 05/11/2026')
    expect(t).toContain('Motif : nommée sans pouvoir de représentation.')
    expect(t).toContain('Règle non satisfaite')
    expect(gestures(block(p))).toEqual(['cancel_power_decision', 'cancel_power_decision'])
  })

  it('state 1: « Refuser le pouvoir » asks a reason of 2 000 characters at most', () => {
    const html = panels(powers(), { 'refuser-pouvoir': 'aurelie' })
    const t = text(html)
    expect(html).toContain('data-panel="Refuser le pouvoir"')
    expect(html).toContain('data-sub="Aurélie Montclar, représentante légale"')
    expect(t).toContain('Procès-verbal de nomination du 02/09/2025')
    expect(t).toContain('Deux signataires, conjointement')
    expect(html).toContain('maxLength="2000"')
    expect(html).toContain('name="action" value="refuse_power"')
    expect(html).toContain('name="back" value="/conformite/entites/f1?refuser-pouvoir=aurelie"')
  })

  it('state 2: a cancelled decision is to decide again, the earlier one said in grey', () => {
    const p = powers({
      signatories: [
        hugues,
        aurelie({ cancelled: { decision: 'refused', decidedAt: NOV5, by: me, at: NOV5 } }),
      ],
    })
    const t = text(block(p))
    expect(t).toContain('1 à accepter')
    expect(t).toContain('Refusé le 05/11/2026, annulé par vous le 05/11/2026.')
    // A power still to decide: the badge says it, the banner of state 8 waits.
    expect(t).not.toContain('Personne ne peut signer')
    // A document stands behind it: « Accepter » sends at once, « Refuser » opens its panel.
    expect(gestures(block(p))).toEqual(['cancel_power_decision', 'accept_power'])
    expect(block(p)).toContain('href="/conformite/entites/f1?refuser-pouvoir=aurelie"')
  })

  it('state 3: no post read, the link’s kind alone, agreed in gender', () => {
    const p = powers({
      signatories: [
        hugues,
        signatory({
          linkId: 'noemie',
          name: 'Noémie Castelrou',
          civility: 'Mme',
          role: 'authorised_signatory',
        }),
      ],
    })
    const t = text(block(p))
    expect(t).toContain('Noémie Castelrou Signataire autorisée ')
    expect(t).not.toContain('Signataire autorisée ·')
  })

  it('state 4: a power with no document opens a panel to attach an accepted piece', () => {
    const p = powers({
      signatories: [hugues, aurelie({ document: null })],
      pieces: [{ documentId: 'kbis', title: 'Extrait Kbis', date: '2026-10-28T09:00:00Z' }],
    })
    const html = block(p)
    expect(text(html)).toContain('Aucun document')
    expect(html).toContain('href="/conformite/entites/f1?accepter-pouvoir=aurelie"')
    expect(gestures(html)).toEqual(['cancel_power_decision'])
    const panel = panels(p, { 'accepter-pouvoir': 'aurelie' })
    expect(panel).toContain('data-panel="Accepter le pouvoir"')
    expect(panel).toContain('data-submit="Accepter"')
    expect(text(panel)).toContain('Extrait Kbis du 28/10/2026')
    expect(text(panel)).toContain('Les pièces acceptées du dossier de Corbélie Participations SAS.')
    expect(panel).toContain('name="documentId"')
  })

  it('state 4: with no piece to attach, « Accepter » is held with its reason and nothing posts', () => {
    const p = powers({ signatories: [hugues, aurelie({ document: null })], pieces: [] })
    const panel = panels(p, { 'accepter-pouvoir': 'aurelie' })
    expect(panel).toContain('data-submit=""')
    expect(panel).not.toContain('<form')
    expect(text(panel)).toContain('Demander un document')
    expect(panel).toMatch(/aria-disabled="true"[^>]*aria-describedby="bo42-accept-why"/)
    expect(text(panel)).toContain('Choisissez d’abord une pièce du dossier.')
  })

  it('state 4: a power with a document has no panel to accept', () => {
    expect(panels(powers(), { 'accepter-pouvoir': 'aurelie' })).toBe('')
  })

  it('state 5: no justification stored, « Non fourni », the way to ask for one', () => {
    const html = block(powers())
    expect(text(html)).toContain('Non fourni La règle vient de la déclaration de l’entité.')
    expect(html).toContain('href="/conformite/dossiers/f1/demande"')
  })

  it('states 1-4: the rule justified by a document, opened as a piece, no way to ask', () => {
    const at = block(
      powers({
        ruleSource: { documentId: 'statuts', title: 'Statuts de la SAS', reference: 'article 14' },
      }),
    )
    expect(text(at)).toContain('Statuts de la SAS, article 14. Voir le document')
    expect(at).toContain('href="/piece/statuts"')
    expect(text(at)).not.toContain('Non fourni')
    expect(at).not.toContain('href="/conformite/dossiers/f1/demande"')
    const doc = block(
      powers({
        ruleSource: { documentId: 'dl', title: 'Délégation de pouvoir', reference: null },
      }),
    )
    expect(text(doc)).toContain('Délégation de pouvoir. Voir le document')
  })

  it('state 6: a delegation says its limit, the delegate’s line too', () => {
    const p = powers({
      rule: 'delegation',
      limit: 50_000_000,
      signatories: [
        hugues,
        signatory({
          linkId: 'noemie',
          name: 'Noémie Castelrou',
          civility: 'Mme',
          role: 'authorised_signatory',
          delegate: true,
          document: { documentId: 'dl', title: 'Délégation de pouvoir du 10/01/2026', date: NOV4 },
        }),
      ],
    })
    const t = text(block(p))
    expect(t).toContain('Délégation : la délégataire signe seule jusqu’à 500 000 €')
    expect(t).toContain('Signataire autorisée · délégataire')
    expect(t).toContain('Seule jusqu’à 500 000 €')
  })

  it('state 7: no signatory, « À compléter », the table kept with the way to ask', () => {
    const t = text(block(powers({ signatories: [] })))
    expect(t).toContain('À compléter')
    expect(t).toContain('Signataire Document Décision')
    expect(t).toContain('Aucun signataire L’entité n’a déclaré personne pour signer.')
  })

  it('state 7: everything decided and the rule met, « Fait » and the number accepted', () => {
    const p = powers({
      ruleMet: true,
      open: 0,
      signatories: [hugues, aurelie({ decision: 'accepted', decidedBy: me, decidedAt: NOV5 })],
    })
    const t = text(block(p))
    expect(t).toContain('4. Pouvoirs 2 acceptés Fait')
    expect(t).not.toContain('Personne ne peut signer')
  })

  it('state 8: the rule unmet is said in a warning banner, and before the decision', () => {
    const p = powers({
      signatories: [hugues, aurelie({ decision: 'refused', decidedBy: me, decidedAt: NOV5 })],
    })
    const t = text(block(p))
    expect(t).toContain(
      'Personne ne peut signer pour l’entité. La règle demande deux signataires ; un seul pouvoir est accepté. Demandez un autre pouvoir, ou revenez sur un refus.',
    )
    expect(powersTodo({ rule: 'two_of_n', accepted: 1, toDecide: 0, met: false }, w)).toBe(
      'Pouvoirs : la règle demande deux signataires, un seul pouvoir est accepté.',
    )
    expect(powersTodo({ rule: 'two_of_n', accepted: 1, toDecide: 1, met: false }, w)).toBe(
      '1 pouvoir à accepter',
    )
    expect(powersTodo({ rule: 'two_of_n', accepted: 2, toDecide: 0, met: true }, w)).toBeNull()
    // One « Demander un élément », the banner's: none in the justification's row.
    expect(block(p).match(/Demander un élément/g)).toHaveLength(1)
    // A refused power opens no « Accepter » panel: its refusal is undone first.
    expect(
      panels(powers({ signatories: [aurelie({ decision: 'refused', document: null })] }), {
        'accepter-pouvoir': 'aurelie',
      }),
    ).toBe('')
  })

  it('state 8: one officer with two powers accepted is one signatory, as core counts', () => {
    const accepted = { decision: 'accepted' as const, decidedBy: me, decidedAt: NOV5 }
    const p = powers({
      open: 0,
      signatories: [
        { ...hugues, ...accepted },
        { ...hugues, ...accepted, linkId: 'hugues-2' },
        aurelie({ decision: 'refused', decidedBy: me, decidedAt: NOV5 }),
      ],
    })
    expect(text(block(p))).toContain('un seul pouvoir est accepté')
  })

  it('state 9: out of review, no gesture, who decided, what was left undecided', () => {
    const p = powers({
      decidable: false,
      open: 0,
      signatories: [
        { ...hugues, decidedBy: { id: 'other', name: 'Isabelle K.' } },
        signatory({
          linkId: 'noemie',
          name: 'Noémie Castelrou',
          civility: 'Mme',
          role: 'authorised_signatory',
        }),
      ],
    })
    const html = block(p, true)
    const t = text(html)
    expect(t).toContain('Accepté le 04/11/2026 par Isabelle K.')
    expect(t).toContain('Pas décidé avant la fin de la revue')
    expect(gestures(html)).toEqual([])
    expect(html).not.toContain('iv-button')
    expect(panels(p, { 'refuser-pouvoir': 'noemie' })).toBe('')
  })

  it('state 10: added in block 1 with no piece, it arrives to decide, as state 4', () => {
    const p = powers({
      signatories: [
        hugues,
        signatory({
          linkId: 'leandre',
          name: 'Léandre Montclar',
          document: null,
          addedInBlock1: true,
        }),
      ],
      pieces: [{ documentId: 'kbis', title: 'Extrait Kbis', date: '2026-10-28T09:00:00Z' }],
    })
    const html = block(p)
    expect(html).toContain('href="/conformite/entites/f1?accepter-pouvoir=leandre"')
    expect(html).toContain('href="/conformite/entites/f1?refuser-pouvoir=leandre"')
    expect(panels(p, { 'accepter-pouvoir': 'leandre' })).toContain(
      'name="action" value="accept_power"',
    )
    expect(panels(p, { 'refuser-pouvoir': 'leandre' })).toContain(
      'name="action" value="refuse_power"',
    )
  })

  it('state 10: a representative added in block 1 has no « Annuler », corrected there', () => {
    const p = powers({
      ruleMet: true,
      open: 0,
      signatories: [
        hugues,
        signatory({
          linkId: 'leandre',
          name: 'Léandre Montclar',
          decision: 'accepted',
          decidedBy: me,
          decidedAt: NOV5,
          addedInBlock1: true,
        }),
      ],
    })
    const html = block(p)
    expect(text(html)).toContain(
      'Accepté par vous le 05/11/2026 Ajouté par vous au bloc 1. Corriger dans le bloc 1',
    )
    expect(gestures(html)).toEqual(['cancel_power_decision'])
    expect(panels(p, { 'refuser-pouvoir': 'leandre' })).toBe('')
    // Corrected in block 1: its « Retirer » panel, for that link.
    expect(html).toContain('href="/conformite/entites/f1?retirer=leandre"')
    expect(block({ ...p, decidable: false }, true)).not.toContain('Corriger dans le bloc 1')
  })

  it('opens a document as its piece of the file, and names a piece that is none', () => {
    const html = block(powers())
    expect(html).toContain('href="/conformite/dossiers/f1?onglet=pieces&amp;piece=req-kbis"')
    expect(text(html)).toContain('Procès-verbal de nomination')
    expect(html).not.toContain('piece=undefined')
  })

  it('marks a person whose card the team reported, until the point is closed (D3 v221 state 2)', () => {
    const html = renderToStaticMarkup(
      createElement(PowersBlock, {
        powers: powers(),
        fileId: 'f1',
        piece: PIECES,
        ended: false,
        who,
        marks: new Map([['p-hugues', 'r9']]),
        w,
      }),
    )
    expect(text(html)).toContain('Hugues Montclar Représentant légal · Président Erreur signalée')
    expect(html).toContain('href="#signalement-r9"')
    expect(text(html)).toContain('Voir le signalement')
    // Aurélie, on no report, carries none.
    expect(text(html).match(/Erreur signalée/g)?.length).toBe(1)
    expect(text(block(powers())).includes('Erreur signalée')).toBe(false)
  })
})

/** BO-42 block 4, a representative the entity's team declared (D3 v228 `BO-42-representant-declare-etats`). */
describe('BO-42 « 4. Pouvoirs », a representative declared by the team (D3 v228)', () => {
  const NOV6 = '2026-11-06T10:20:00.000Z'
  const NOV7 = '2026-11-07T10:00:00.000Z'
  const NOV9 = '2026-11-09T14:40:00.000Z'
  const NOV10 = '2026-11-10T10:00:00.000Z'
  const paul = { id: 'paul', name: 'Paul Estève', role: 'preparer' }
  const REASON = 'Les statuts (article 14) ne donnent au directeur général délégué ce pouvoir.'
  const ombeline = (s: Partial<Signatory> = {}) =>
    signatory({
      linkId: 'ombeline',
      name: 'Ombeline Castérac',
      civility: 'Mme',
      roleTitle: 'Directrice générale déléguée',
      document: {
        documentId: 'pv-conseil',
        title: 'Procès-verbal du conseil',
        date: '2026-11-03T09:00:00Z',
        page: 2,
      },
      declared: { by: paul, at: NOV6, withClient: false, corrected: null },
      ...s,
    })
  const lucas = signatory({
    linkId: 'lucas',
    name: 'Lucas Ferrandi',
    roleTitle: 'Directeur général délégué',
    document: null,
    declared: {
      by: { id: 'aurelie', name: 'Aurélie Montclar', role: 'signatory' },
      at: '2026-11-07T08:05:00.000Z',
      withClient: false,
      corrected: null,
    },
  })

  it('state 1: on its own line, « Déclaré par le client », who declared it, its piece and page', () => {
    const html = block(powers({ signatories: [hugues, ombeline(), lucas] }))
    const t = text(html)
    expect(t).toContain('4. Pouvoirs 2 à accepter')
    expect(t).toContain(
      'Ombeline Castérac Représentante légale · Directrice générale déléguée Déclaré par le client',
    )
    expect(t).toContain('Procès-verbal du conseil Page 2')
    expect(html).toContain(
      '<span class="iv-badge iv-badge--info"><span class="iv-i" style="--i:var(--iv-icon-group)" aria-hidden="true"></span>Déclaré par le client</span>',
    )
    expect(t).toMatch(
      /Déclarée par Paul Estève, préparateur de l’équipe, le 06\/11\/2026 à \d\d:20\./,
    )
    expect(t).toContain(
      'Lucas Ferrandi Représentant légal · Directeur général délégué Déclaré par le client Sans pièce',
    )
    expect(t).toMatch(/Déclarée par Aurélie Montclar, signataire, le 07\/11\/2026 à \d\d:05\./)
    // « Accepter » posts with its piece; without one, it opens the panel (as v216 state 4).
    expect(gestures(html)).toEqual(['cancel_power_decision', 'accept_power'])
    expect(html).toContain('accepter-pouvoir=lucas')
  })

  it('state 1 bis: « Accepter » with no piece asks for the file’s piece, said of the team', () => {
    const pieces = [{ documentId: 'kbis', title: 'Extrait Kbis', date: '2026-10-28T09:00:00Z' }]
    const html = panels(powers({ signatories: [hugues, lucas], pieces }), {
      'accepter-pouvoir': 'lucas',
    })
    expect(html).toContain('data-panel="Accepter le représentant"')
    expect(html).toContain('data-sub="Lucas Ferrandi, déclaré par l’équipe"')
    expect(text(html)).toContain(
      'L’équipe n’a joint aucune pièce. Choisissez la pièce du dossier qui prouve ce pouvoir.',
    )
    expect(gestures(html)).toEqual(['accept_power'])
  })

  it('state 2: « Refuser » recalls the declaration, its reason read by the declarer', () => {
    const html = panels(powers({ signatories: [hugues, ombeline()] }), {
      'refuser-pouvoir': 'ombeline',
    })
    const t = text(html)
    expect(html).toContain('data-panel="Refuser le représentant"')
    expect(html).toContain('data-sub="Ombeline Castérac, déclarée par l’équipe"')
    expect(t).toContain('Pièce Procès-verbal du conseil du 03/11/2026, page 2')
    expect(t).toContain('Déclarée par Paul Estève, le 06/11/2026')
    // Two terms, as the frame (D3 v228 2): the piece, then who declared it.
    expect(html).toContain('<dt>Déclarée par</dt><dd>Paul Estève, le 06/11/2026</dd>')
    expect(t).toContain(
      'Obligatoire, 2 000 caractères au plus. Paul Estève le lit sur cette déclaration, dans l’espace de l’entité, avec la date.',
    )
    expect(t).toContain('La déclaration revient à l’équipe « à corriger » ; rien n’est supprimé.')
    expect(gestures(html)).toEqual(['refuse_power'])
  })

  it('state 2: refused, the line stays, « chez le client », its reason; never « Fait »', () => {
    const refused = ombeline({
      decision: 'refused',
      decidedBy: me,
      decidedAt: NOV7,
      reason: REASON,
      declared: { by: paul, at: NOV6, withClient: true, corrected: null },
    })
    const html = block(powers({ signatories: [hugues, refused], ruleMet: false, withClient: 1 }))
    const t = text(html)
    expect(t).toContain('4. Pouvoirs 1 accepté 1 chez le client')
    expect(t).not.toContain('Fait')
    expect(t).toContain('Déclaré par le client')
    expect(t).toContain('Refusée par vous le 07/11/2026, chez le client')
    // The refused cell carries the error mark (D3 v228 2).
    expect(html).toMatch(/--iv-icon-error\)" aria-hidden="true"><\/span><span>Refusée par vous/)
    expect(t).toContain(`Motif : « ${REASON} »`)
    expect(gestures(html)).toEqual(['cancel_power_decision', 'cancel_power_decision'])
  })

  it('state 3: corrected by the team, back to decide; the refused version under « Avant la correction »', () => {
    const fixed = ombeline({
      document: {
        documentId: 'decision',
        title: 'Décision du président',
        date: '2026-11-08T09:00:00Z',
        page: 1,
      },
      declared: {
        by: paul,
        at: NOV6,
        withClient: false,
        corrected: {
          by: { id: 'paul', name: 'Paul Estève' },
          at: NOV9,
          before: {
            document: {
              documentId: 'pv-conseil',
              title: 'Procès-verbal du conseil',
              date: '2026-11-03T09:00:00Z',
            },
            page: 2,
            refusedAt: NOV7,
            refusedBy: me,
            reason: REASON,
          },
        },
      },
    })
    const t = text(block(powers({ signatories: [hugues, fixed] })))
    expect(t).toContain('4. Pouvoirs 1 à accepter')
    expect(t).toContain('Décision du président Page 1')
    expect(t).toMatch(/Corrigée par Paul Estève, le 09\/11\/2026 à \d\d:40\./)
    expect(t).toContain(
      `Avant la correction Pièce : procès-verbal du conseil du 03/11/2026, page 2. Refusée par vous le 07/11/2026 : « ${REASON} »`,
    )
  })

  it('state 4: accepted, a power like another: the badge falls, the line says where it came from', () => {
    const accepted = ombeline({
      decision: 'accepted',
      decidedBy: me,
      decidedAt: NOV10,
      declared: {
        by: paul,
        at: NOV6,
        withClient: false,
        corrected: {
          by: { id: 'paul', name: 'Paul Estève' },
          at: NOV9,
          before: { document: null, page: null, refusedAt: NOV7, reason: REASON },
        },
      },
    })
    const t = text(block(powers({ signatories: [hugues, accepted], ruleMet: true })))
    expect(t).toContain('4. Pouvoirs 2 acceptés Fait')
    expect(t).not.toContain('Déclaré par le client')
    expect(t).toContain('Acceptée par vous le 10/11/2026')
    expect(t).toContain('Déclarée par Paul Estève le 06/11/2026, corrigée le 09/11/2026.')
    expect(t).not.toContain('Avant la correction')
  })
})
