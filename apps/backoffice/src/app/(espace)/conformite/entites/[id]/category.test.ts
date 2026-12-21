import { createElement } from 'react'
import { renderToStaticMarkup } from 'react-dom/server'
import { describe, expect, it, vi } from 'vitest'
import type { FileCategory } from '../../../../../lib/core'
import { formatsOf } from '../../../../../lib/formats'

vi.mock('./actions', () => ({ categoryAction: vi.fn() }))
const { CategoryBlock } = await import('./category')

/**
 * BO-42 « 5. Catégorie d'investisseur » (#889): only a declared AIF status is decided here; an
 * insurer's, as the seed gives it, is read only, and never offered a decision `core` refuses.
 */
const w = { ...formatsOf('fr'), me: { user: { id: 'isabelle' } } } as unknown as Parameters<
  typeof CategoryBlock
>[0]['w']
const category = (status: FileCategory['regulatedStatus']): FileCategory =>
  ({
    decidable: true,
    requested: 'per_se_professional',
    proposed: 'per_se_professional',
    proposedBasis: { regulated: true, listed: false },
    documents: [],
    regulatedStatus: status,
    retained: null,
  }) as FileCategory
const render = (c: FileCategory) =>
  renderToStaticMarkup(
    createElement(CategoryBlock, {
      category: c,
      open: 1,
      fileId: 'f1',
      editing: false,
      editable: true,
      who: () => '',
      w,
    }),
  )
const status = (over: Partial<NonNullable<FileCategory['regulatedStatus']>>) => ({
  value: 'aif',
  decision: 'to_confirm' as const,
  fixed: false,
  reason: null,
  decidedBy: null,
  decidedAt: null,
  documentIds: [] as string[],
  ...over,
})

describe('BO-42 block 5, the regulated status', () => {
  it('offers a declared AIF status to confirm or set aside', () => {
    const html = render(category(status({})))
    expect(html.includes('name="status"')).toBe(true)
    expect(html.includes('name="current"')).toBe(true)
  })

  it('shows an insurer’s status read only: no decision on it, only the class', () => {
    const html = render(category(status({ value: 'insurer', decision: 'confirmed', fixed: true })))
    expect(html.includes('name="status"')).toBe(false)
    expect(html.includes('name="current"')).toBe(false)
    expect(html.includes('name="value"')).toBe(true)
  })

  it('names the pieces a confirmation rests on (v186 « Historique »)', () => {
    const c = {
      ...category(
        status({
          decision: 'confirmed',
          decidedBy: 'isabelle',
          decidedAt: '2026-12-08T09:00:00.000Z',
          documentIds: ['d1'],
        }),
      ),
      documents: [
        { id: 'r1', kind: 'fund_rules', status: 'accepted', documentId: 'd1' },
        { id: 'r2', kind: 'fund_and_manager_authorisation', status: 'pending', documentId: null },
      ],
      retained: { value: 'per_se_professional' as const, by: 'isabelle', at: null },
    }
    const html = renderToStaticMarkup(
      createElement(CategoryBlock, {
        category: c,
        open: 0,
        fileId: 'f1',
        editing: false,
        editable: false,
        who: () => 'Isabelle K.',
        w,
      }),
    )
    expect(html.includes('pièces\u202f: Règlement du fonds<')).toBe(true)
  })

  it('asks for the reason before the click once « Non retenu » is the choice', () => {
    const set = render(category(status({ decision: 'not_retained', reason: 'x' })))
    expect(/<textarea[^>]*required/.test(set)).toBe(true)
    const open = render(category(status({})))
    expect(/<textarea[^>]*required/.test(open)).toBe(false)
  })
})

describe('BO-42 block 5, the team’s answers on INV-62 (D3 v219 `BO-42-categorie-etats`)', () => {
  const team = (over: Partial<NonNullable<FileCategory['team']>> = {}) =>
    ({
      ...category(null),
      requested: 'retail',
      proposed: 'retail',
      proposedBasis: { regulated: false, listed: false },
      documents: [{ id: 'r1', kind: 'annual_accounts', status: 'accepted', documentId: 'd1' }],
      team: {
        sentBy: 'Paul Estève',
        sentAt: '2026-11-05T10:00:00.000Z',
        regulated: 'no',
        regulator: null,
        authorisation: null,
        listed: 'no',
        market: null,
        ticker: null,
        sizes: { balanceSheet: 'above', turnover: 'below', equity: 'above' },
        reached: 2,
        kind: 'holding',
        proposal: { category: 'per_se_professional', basis: 'size' },
        request: null,
        ...over,
      },
    }) as FileCategory
  const text = (c: FileCategory) =>
    render(c)
      .replace(/<[^>]+>/g, '|')
      .replace(/[\u00a0\u202f]/g, ' ')
      .replace(/\|+/g, '|')

  it('reads the thresholds the team ticked and the proposal « par nature » with its reason', () => {
    const t = text(team())
    expect(t).toContain(
      '|Réponses de l’équipe|Envoyées par Paul Estève le 05/11/2026, dans son espace|',
    )
    expect(t).toContain('|Entité régulée|Non|')
    expect(t).toContain(
      '|Catégorie proposée|Professionnel par nature|Taille : 2 seuils sur 3 cochés par l’équipe|',
    )
    expect(t).toContain(
      '|Seuils de taille cochés par l’équipe|MIF II, annexe II, I.2 : deux seuils sur trois font un professionnel par nature. 2 sur 3 cochés.|',
    )
    expect(t).toContain(
      '|Total du bilan d’au moins 20 000 000 €|Oui|Chiffre d’affaires net d’au moins 40 000 000 €|Non|Capitaux propres d’au moins 2 000 000 €|Oui|',
    )
    // v186's line of the class asked gives way to the team's answers.
    expect(t.includes('Catégorie demandée')).toBe(false)
  })

  it('reads a « Oui » no status backs as the team’s, « À vérifier », with a request', () => {
    const c = team({
      regulated: 'yes',
      regulator: 'Autorité des marchés financiers',
      authorisation: 'GP-00-000',
      proposal: { category: 'to_check', basis: 'regulated' },
    })
    const t = text(c)
    expect(t).toContain('|Statut déclaré par l’organisation|Société holding, non régulée|')
    expect(t).toContain(
      '|Entité régulée|Oui, selon l’équipe|Autorité des marchés financiers, numéro déclaré GP-00-000|À vérifier|Le statut déclaré par l’organisation ne le confirme pas.',
    )
    expect(t).toContain(
      '|Catégorie proposée|À vérifier|Professionnel par nature si l’agrément est confirmé ; sinon, d’après la taille.|',
    )
    expect(render(c)).toContain('href="/conformite/dossiers/f1/demande"')
    // Outside the review, nothing to send: the request is not offered.
    const closed = renderToStaticMarkup(
      createElement(CategoryBlock, {
        category: c,
        open: 0,
        fileId: 'f1',
        editing: false,
        editable: false,
        who: () => '',
        w,
      }),
    )
    expect(closed.includes('/demande')).toBe(false)
    // A status the organisation declares keeps v186's line, and no « À vérifier ».
    const declared = text({ ...c, regulatedStatus: status({}) })
    expect(declared.includes('Oui, selon l’équipe')).toBe(false)
    expect(declared.includes('Statut déclaré par l’organisation')).toBe(false)
  })

  it('reads the request to be treated as professional, its reason verbatim and its pieces', () => {
    const c = team({
      sizes: { balanceSheet: 'above', turnover: 'below', equity: 'below' },
      reached: 1,
      proposal: { category: 'retail', basis: 'none' },
      request: {
        text: 'Nous investissons depuis 2018.',
        documents: [
          { id: 'd7', title: 'Relevé des engagements 2023-2026' },
          { id: 'd8', title: 'CV de la directrice financière' },
        ],
      },
    })
    const t = text(c)
    expect(t).toContain(
      '|Catégorie demandée|Professionnel sur option|Demandée par Paul Estève le 05/11/2026|',
    )
    expect(t).toContain('|Motif de l’équipe|« Nous investissons depuis 2018. »|')
    expect(t).toContain(
      '|Pièces|Relevé des engagements 2023-2026|, |CV de la directrice financière|',
    )
    expect(render(c)).toContain('href="/piece/d7"')
    expect(t).toContain(
      '|Catégorie proposée|Non professionnel|Taille : 1 seuil sur 3. La demande sur option est à juger sur ses pièces.|',
    )
    expect(t.includes('Réponses de l’équipe')).toBe(false)
  })

  it('reads what the class retained did to the request on option (D3 v223, #1133)', () => {
    const decided = (retained: NonNullable<FileCategory['retained']>) =>
      renderToStaticMarkup(
        createElement(CategoryBlock, {
          category: { ...team({ request: { text: 'Vu.', documents: [] } }), retained },
          open: 0,
          fileId: 'f1',
          editing: false,
          editable: true,
          who: () => 'Isabelle K. (vous)',
          w,
        }),
      )
        .replace(/<[^>]+>/g, '|')
        .replace(/[\u00a0\u202f]/g, ' ')
        .replace(/\|+/g, '|')
    const at = '2026-11-14T10:00:00.000Z'
    expect(
      decided({ value: 'retail', by: 'i', at, request: 'refused', reason: 'Seuils non atteints.' }),
    ).toContain(
      '|Catégorie retenue|Non professionnel|Par Isabelle K. (vous), le 14/11/2026. Demande sur option refusée. Motif : « Seuils non atteints. »|',
    )
    // Without a reason, the line stops: never « Motif : — ».
    const bare = decided({ value: 'retail', by: 'i', at, request: 'refused', reason: null })
    expect(bare).toContain(
      '|Non professionnel|Par Isabelle K. (vous), le 14/11/2026. Demande sur option refusée.|',
    )
    expect(bare.includes('Motif :')).toBe(false)
    expect(
      decided({ value: 'elective_professional', by: 'i', at, request: 'accepted', reason: null }),
    ).toContain(
      '|Professionnel sur option|Par Isabelle K. (vous), le 14/11/2026. Demande sur option acceptée.|',
    )
    // No request, the line of v186.
    expect(decided({ value: 'retail', by: 'i', at, request: null, reason: null })).toContain(
      '|Non professionnel|Par Isabelle K. (vous), le 14/11/2026|',
    )
  })

  it('offers the refusal’s reason on « Modifier » only where the team asked (D3 v223)', () => {
    const editing = (request: boolean) =>
      renderToStaticMarkup(
        createElement(CategoryBlock, {
          category: {
            ...team({ request: request ? { text: 'Vu.', documents: [] } : null }),
            retained: { value: 'retail', by: 'i', at: null, request: null, reason: 'Déjà dit.' },
          },
          open: 0,
          fileId: 'f1',
          editing: true,
          editable: true,
          who: () => '',
          w,
        }),
      )
    expect(editing(true).includes('name="refusal"')).toBe(true)
    // « Motif du refus (facultatif) », as D3 v223 labels it.
    expect(
      editing(true)
        .replace(/<[^>]+>/g, '|')
        .replace(/[\u00a0\u202f]/g, ' ')
        .replace(/\|+/g, '|')
        .includes('|Motif du refus |(facultatif)|'),
    ).toBe(true)
    expect(editing(true).includes('Déjà dit.')).toBe(true)
    expect(editing(false).includes('name="refusal"')).toBe(false)
  })
})
