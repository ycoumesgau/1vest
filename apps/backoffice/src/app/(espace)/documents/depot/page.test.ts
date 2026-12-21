import { renderToStaticMarkup } from 'react-dom/server'
import { beforeEach, describe, expect, it, vi } from 'vitest'
import type { Deposit, DepositFile } from '../../../../lib/deposit'

// BO-71 « Dépôt en masse » as the server renders it (D3 v145 `BO-71-depot`, `-affectation`,
// `-publication`), `core`'s reads stood in for: the step the deposit allows, and step 3's
// « Qui verra quoi » with its counts, its groups and « Publier n documents ».
const read = vi.hoisted(() => ({
  openDepositOf: vi.fn(),
  depositAudience: vi.fn(),
  libraryHolders: vi.fn(),
  funds: vi.fn(),
}))
vi.mock('../../../../lib/deposit-reads', () => ({
  openDepositOf: read.openDepositOf,
  depositAudience: read.depositAudience,
}))
vi.mock('../../../../lib/library-reads', () => ({ libraryHolders: read.libraryHolders }))
vi.mock('../../../../lib/core', () => ({ funds: read.funds }))
vi.mock('../../../../lib/say', async () => {
  const { formatsOf, short } = await import('../../../../lib/formats')
  return { words: async () => ({ ...formatsOf('fr'), me: null }), short }
})
vi.mock('../../_parts/frame', async () => {
  const { createElement: h } = await import('react')
  return {
    one: (v: string | string[] | undefined) => (Array.isArray(v) ? v[0] : v),
    Page: ({ children }: { children: unknown }) => h('div', null, children as never),
  }
})
// The steps are the browser's: their props stand in a plain section.
vi.mock('./deposit', async () => {
  const { createElement: h } = await import('react')
  return {
    DepositSteps: ({ step, publish }: { step: number; publish?: unknown }) =>
      h('section', { 'data-step': publish ? 3 : step }, publish as never),
    PublishFoot: ({ count }: { count: number }) => h('footer', { 'data-publish': count }),
    Breakable: ({ name }: { name: string }) => name,
  }
})

const { default: BulkDeposit } = await import('./page')
const { stepOf } = await import('../../../../lib/deposit')

const VCE = 'f1'
const file = (over: Partial<DepositFile>): DepositFile => ({
  id: 'x',
  fileName: 'x.pdf',
  mimeType: 'application/pdf',
  sizeBytes: 1,
  pageCount: 1,
  state: 'read',
  proposal: null,
  confidence: 'clear',
  assignment: null,
  accepted: false,
  asProposed: null,
  ...over,
})
const assigned = (category: string, over: object): DepositFile['assignment'] => ({
  class: (['kid', 'periodic_report'].includes(category) ? 'generic' : 'personal') as
    | 'generic'
    | 'personal',
  category,
  title: category,
  fundId: null,
  shareClassId: null,
  holderId: null,
  subscriptionId: null,
  periodEnd: null,
  language: 'fr' as const,
  ...over,
})
const deposit = (files: DepositFile[]): Deposit => ({
  id: 'dep',
  status: 'open',
  createdAt: '2026-11-12T08:12:00.000Z',
  files,
})
const READY = deposit([
  file({
    id: 'a',
    fileName: 'releve_2026T3_VASSEUR.pdf',
    accepted: true,
    asProposed: true,
    assignment: assigned('statement', { holderId: 'h1', periodEnd: '2026-09-30' }),
  }),
  file({
    id: 'b',
    fileName: 'VCE3_rapport_semestriel_30-06-2026.pdf',
    accepted: true,
    asProposed: true,
    assignment: assigned('periodic_report', { fundId: VCE, periodEnd: '2026-06-30' }),
  }),
  file({
    id: 'c',
    fileName: 'DIC_FR1V63091634.pdf',
    accepted: true,
    asProposed: true,
    assignment: assigned('kid', { fundId: VCE, shareClassId: 'c1' }),
  }),
  file({
    id: 'd',
    fileName: 'scan_0412.pdf',
    accepted: true,
    asProposed: false,
    assignment: assigned('tax', { holderId: 'h2', periodEnd: '2025-12-31' }),
  }),
  file({ id: 'e', fileName: 'note.pdf', state: 'removed' }),
])
const AUDIENCE = [
  {
    id: 'a',
    audience: {
      kind: 'personal',
      holder: 'Camille Vasseur',
      civility: 'Mme',
      firm: 'Hélianthe Patrimoine',
      advisers: 2,
      notified: 3,
    },
  },
  {
    id: 'b',
    audience: {
      kind: 'report',
      fund: '1vest Capital Europe 3',
      shareClass: null,
      holders: 31,
      advisers: 16,
      notified: 47,
    },
  },
  {
    id: 'c',
    audience: { kind: 'catalogue', fund: '1vest Capital Europe 3', shareClass: 'A' },
  },
  {
    id: 'd',
    audience: {
      kind: 'personal',
      holder: 'Solène Hervouet',
      civility: 'Mme',
      firm: null,
      advisers: 0,
      notified: 1,
    },
  },
]

beforeEach(() => {
  for (const f of Object.values(read)) f.mockReset()
  read.openDepositOf.mockResolvedValue(READY)
  read.depositAudience.mockResolvedValue(AUDIENCE)
  read.libraryHolders.mockResolvedValue([
    { id: 'h1', name: 'Camille Vasseur', subscriptions: [] },
    { id: 'h2', name: 'Solène Hervouet', subscriptions: [] },
  ])
  read.funds.mockResolvedValue(
    new Map([
      [
        VCE,
        {
          id: VCE,
          name: '1vest Capital Europe 3',
          shareClasses: [{ id: 'c1', code: 'A' }],
        },
      ],
    ]),
  )
})

const flat = (s: string) => s.replace(/[  ]/g, ' ').replace(/&#x27;|&#39;/g, "'")
async function render(query: Record<string, string> = {}) {
  return flat(renderToStaticMarkup(await BulkDeposit({ searchParams: Promise.resolve(query) })))
}
const rowOf = (html: string, name: string) => {
  const start = html.indexOf(name)
  return html.slice(html.lastIndexOf('<tr', start), html.indexOf('</tr>', start))
}

describe('BO-71 « Dépôt en masse »', () => {
  it('goes no further than the deposit allows', () => {
    const sent = deposit([file({ id: 'a', state: 'sent' })])
    const accepted = deposit([file({ id: 'a', accepted: true })])
    const expected = deposit([file({ id: 'a', state: 'expected' })])
    expect(stepOf(undefined, null)).toBe(1)
    expect(stepOf('3', null)).toBe(1)
    expect(stepOf('3', expected)).toBe(1)
    expect(stepOf(undefined, sent)).toBe(2)
    expect(stepOf('3', sent)).toBe(2)
    expect(stepOf('1', sent)).toBe(1)
    expect(stepOf(undefined, accepted)).toBe(3)
    expect(stepOf('2', accepted)).toBe(2)
    expect(stepOf('x', accepted)).toBe(3)
    // Only removed files: nothing kept, back to step 1.
    expect(stepOf('3', deposit([file({ state: 'removed', accepted: true })]))).toBe(1)
  })

  it('says who will see each document, generic ones first (`BO-71-publication`)', async () => {
    const html = await render()
    expect(html).toContain('data-step="3"')
    expect(read.depositAudience).toHaveBeenCalledWith('dep')
    expect(html).toContain('4 documents à publier.')
    expect(html.indexOf('Documents génériques')).toBeLessThan(html.indexOf('Documents personnels'))
    expect(html.indexOf('VCE3_rapport')).toBeLessThan(html.indexOf('Documents personnels'))
    expect(html.indexOf('releve_2026T3_VASSEUR')).toBeGreaterThan(
      html.indexOf('Documents personnels'),
    )
    const report = rowOf(html, 'VCE3_rapport_semestriel')
    expect(report).toContain('<b>Rapport semestriel</b>')
    expect(report).toContain('>31<')
    expect(report).toContain('>47<')
    expect(report).toContain('Les porteurs du fonds, leurs conseillers, les équipes de 1vest')
    const kid = rowOf(html, 'DIC_FR1V63091634')
    expect(kid).toContain('1vest Capital Europe 3, part A')
    expect(kid.split('Sans objet').length - 1).toBe(2)
    expect(kid).toContain('Document du catalogue : toute personne qui peut voir le fonds')
    const vasseur = rowOf(html, 'releve_2026T3_VASSEUR')
    expect(vasseur).toContain('>1<')
    expect(vasseur).toContain('>3<')
    expect(vasseur).toContain(
      'Camille Vasseur ; Hélianthe Patrimoine, 2 conseillers en lecture seule',
    )
    expect(rowOf(html, 'scan_0412')).toContain('scan_0412.pdf. Affectation corrigée par vous')
    // A report on one class: that class's holders alone (#868).
    read.depositAudience.mockResolvedValue(
      AUDIENCE.map((a) =>
        a.id === 'b' && a.audience.kind === 'report'
          ? { ...a, audience: { ...a.audience, shareClass: 'A' } }
          : a,
      ),
    )
    expect(rowOf(await render(), 'VCE3_rapport_semestriel')).toContain(
      'Les porteurs de la part A, leurs conseillers, les équipes de 1vest',
    )
    expect(html).toContain('1 fichier retiré du dépôt : note.pdf.')
    expect(html).toContain('data-publish="4"')
    // At 390 px, the same in cards (D3 v202 `BO-71-publication-390`).
    const phone = html.slice(html.indexOf('bo71-phone'))
    expect(phone.indexOf('Documents génériques')).toBeLessThan(
      phone.indexOf('Documents personnels'),
    )
    expect(phone).toContain('<dt>Porteurs, utilisateurs</dt><dd>31, 47</dd>')
    expect(phone).toContain('<dt>Porteurs, utilisateurs</dt><dd>1, 3</dd>')
    expect(phone.replace(/\u00a0/g, ' ')).toContain(
      'Qui : Camille Vasseur ; Hélianthe Patrimoine, 2 conseillers en lecture seule',
    )
  })

  it('does not offer « Publier » when the readers could not be counted', async () => {
    read.depositAudience.mockResolvedValue(null)
    const html = await render()
    expect(html).toContain('Les lecteurs n’ont pas pu être comptés.')
    expect(html).not.toContain('data-publish')
  })

  it('starts at step 1 with no deposit, and says when `core` refuses it', async () => {
    read.openDepositOf.mockResolvedValue(null)
    expect(await render({ etape: '3' })).toContain('data-step="1"')
    expect(read.depositAudience).not.toHaveBeenCalled()
    read.openDepositOf.mockResolvedValue(undefined)
    const refused = await render()
    expect(refused).toContain('L’opération n’a pas abouti.')
    expect(refused).not.toContain('data-step')
  })
})
