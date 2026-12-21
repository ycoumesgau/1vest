import { renderToStaticMarkup } from 'react-dom/server'
import { beforeEach, describe, expect, it, vi } from 'vitest'
import type { LibraryLine } from '../../../lib/library'

// BO-70 « Documents » as the server renders it (D3 v160 `BO-70-documents`, `-documents-etats`,
// `-documents-390`), `core`'s reads stood in for: the lines in the canvas's words, the filters
// read from the address, the empty state that says them, the toast and « Nouveau » after
// « Publier ».
const read = vi.hoisted(() => ({
  libraryLines: vi.fn(),
  libraryHolders: vi.fn(),
  funds: vi.fn(),
  openDepositOf: vi.fn(),
  me: null as null | { staffRoles: string[] },
}))
vi.mock('../../../lib/library-reads', () => ({
  libraryLines: read.libraryLines,
  libraryHolders: read.libraryHolders,
}))
vi.mock('../../../lib/core', () => ({ funds: read.funds }))
vi.mock('../../../lib/deposit-reads', () => ({ openDepositOf: read.openDepositOf }))
vi.mock('../../../lib/say', async () => {
  const { formatsOf, short } = await import('../../../lib/formats')
  return { words: async () => ({ ...formatsOf('fr'), me: read.me }), short }
})
vi.mock('@1vest/portal/client', () => ({ PageTitle: () => null }))
vi.mock('next/navigation', () => ({
  useRouter: () => ({ push: () => undefined, replace: () => undefined }),
}))
vi.mock('../_parts/frame', async () => {
  const { createElement: h } = await import('react')
  return {
    one: (v: string | string[] | undefined) => (Array.isArray(v) ? v[0] : v),
    Page: ({ children }: { children: unknown }) => h('div', null, children as never),
  }
})
// The toast opens in its region once mounted, and the panel in its layer: their words stand in
// plain sections.
vi.mock('./parts', async (actual) => {
  const { createElement: h } = await import('react')
  return {
    ...(await actual<typeof import('./parts')>()),
    Published: ({ title, text, close }: { title: string; text: string; close: string }) =>
      h('section', { 'data-toast': close }, h('b', null, title), text),
  }
})
// « Actions » opens its menu and its dialog in the browser: its props stand in as data.
vi.mock('./withdraw', async () => {
  const { createElement: h } = await import('react')
  return {
    RowActions: (p: {
      line: { title: string; who: string; attached: string; published: string }
      withdrawn: boolean
      mayWithdraw: boolean
      audit: string | null
      done: string
    }) =>
      h('span', {
        'data-actions': JSON.stringify({
          withdraw: p.mayWithdraw,
          withdrawn: p.withdrawn,
          audit: p.audit,
          done: p.done,
          who: p.line.who,
          attached: p.line.attached,
          published: p.line.published,
        }),
      }),
  }
})
vi.mock('./drop', async () => {
  const { createElement: h } = await import('react')
  return { DropPanel: ({ close }: { close: string }) => h('section', { 'data-panel': close }) }
})

const { default: Documents } = await import('./page')

const VCE = 'f0000000-0000-4000-8000-000000000001'
const line = (over: Partial<LibraryLine>): LibraryLine => ({
  id: 'd1',
  class: 'generic',
  category: 'periodic_report',
  title: 'Rapport semestriel au 30/06/2026',
  fileName: 'VCE3_rapport_semestriel_30-06-2026.pdf',
  fund: { id: VCE, name: '1vest Capital Europe 3' },
  shareClass: null,
  holder: null,
  subscription: null,
  firm: null,
  periodEnd: '2026-06-30',
  language: 'fr',
  visibility: 'fund_holders',
  publishedAt: '2026-11-10T09:00:00Z',
  publishedBy: 'Sarah Bellanger',
  publishedByMe: false,
  ...over,
})
const lines = [
  line({}),
  line({
    id: 'd2',
    class: 'personal',
    category: 'transaction_confirmation',
    title: 'Avis d’opéré',
    fileName: 'avis_SOUS-2026-00033.pdf',
    fund: null,
    holder: { id: 'h1', name: 'Gaspard Lemarié' },
    subscription: { id: 's33', reference: 'SOUS-2026-00033' },
    periodEnd: '2026-11-06',
    visibility: 'holder',
    publishedByMe: true,
  }),
  line({
    id: 'd3',
    class: 'personal',
    category: 'statement',
    title: 'Relevé de portefeuille au 30/09/2026',
    fund: null,
    holder: { id: 'h2', name: 'Camille Vasseur' },
    firm: 'Hélianthe Patrimoine',
    periodEnd: '2026-09-30',
    visibility: 'holder',
    viaDeposit: true,
  }),
  line({
    id: 'd4',
    category: 'kid',
    title: 'Document d’informations clés, part A',
    shareClass: { id: 'c1', code: 'A' },
    periodEnd: '2026-02-16',
    visibility: 'catalogue',
  }),
]

beforeEach(() => {
  for (const f of [read.libraryLines, read.libraryHolders, read.funds, read.openDepositOf])
    f.mockReset()
  read.me = null
  read.libraryLines.mockResolvedValue(lines)
  read.libraryHolders.mockResolvedValue([])
  read.openDepositOf.mockResolvedValue(null)
  read.funds.mockResolvedValue(
    new Map([[VCE, { id: VCE, name: '1vest Capital Europe 3', shareClasses: [] }]]),
  )
})

const flat = (s: string) => s.replace(/[  ]/g, ' ').replace(/&#x27;|&#39;/g, "'")
async function render(query: Record<string, string> = {}) {
  return flat(renderToStaticMarkup(await Documents({ searchParams: Promise.resolve(query) })))
}
const rowOf = (html: string, title: string) => {
  const start = html.indexOf(`<b>${title}</b>`)
  return html.slice(html.lastIndexOf('<tr', start), html.indexOf('</tr>', start))
}

describe('BO-70 « Documents »', () => {
  it('lists each line in the canvas’s words, and opens its PDF', async () => {
    const html = await render()
    expect(html).toContain('4 documents')
    const half = rowOf(html, 'Rapport semestriel au 30/06/2026')
    expect(half).toContain('Rapport semestriel<small>Générique</small>')
    expect(half).toContain('1vest Capital Europe 3<small>Toutes les parts</small>')
    expect(half).toContain('1er semestre 2026<small>Français</small>')
    expect(half).toContain('10/11/2026<small>Sarah B.</small>')
    expect(half).toContain('Porteurs du fonds, leurs conseillers')
    expect(half).toContain('href="/piece/d1"')
    const notice = rowOf(html, 'Avis d’opéré')
    expect(notice).toContain(
      'Gaspard Lemarié<small><span class="iv-nowrap">SOUS-2026-00033</span></small>',
    )
    expect(notice).toContain('Sarah B. (vous)')
    expect(notice).toContain('<td>Le porteur</td>')
    expect(rowOf(html, 'Relevé de portefeuille au 30/09/2026')).toContain(
      'Le porteur, son cabinet en lecture seule',
    )
    // A line a bulk deposit published says so (D3 v202 `BO-71-etats` 10).
    expect(rowOf(html, 'Relevé de portefeuille au 30/09/2026')).toContain(
      '<small>Sarah B., dépôt en masse</small>',
    )
    const kid = rowOf(html, 'Document d’informations clés, part A')
    expect(kid).toContain('Part A')
    expect(kid).toContain('02/2026')
    expect(kid).toContain('Catalogue : qui voit le fonds')
    // Under 600 px, the same lines as a list (D3 v160 `-documents-390`).
    expect(html).toContain('4 documents, du plus récent au plus ancien.')
    expect(html).toContain('Visible par : Le porteur, son cabinet en lecture seule')
  })

  it('reads its filters from the address, and keeps none it does not know', async () => {
    await render({
      classe: 'personal',
      categorie: 'tax',
      fonds: VCE,
      porteur: ' Lemarié ',
      publie_le: '30d',
    })
    expect(read.libraryLines).toHaveBeenLastCalledWith({
      classe: 'personal',
      categorie: 'tax',
      fonds: VCE,
      porteur: 'Lemarié',
      publie: '30d',
      etat: '',
    })
    // « Cette année » and « Retirés » (D3 v202 #865, states 8 and 9).
    await render({ publie_le: 'year', etat: 'retires' })
    expect(read.libraryLines).toHaveBeenLastCalledWith(
      expect.objectContaining({ publie: 'year', etat: 'retires' }),
    )
    await render({ classe: 'firm', categorie: 'kyc', publie_le: '5y', etat: 'supprimes' })
    expect(read.libraryLines).toHaveBeenLastCalledWith({
      classe: '',
      categorie: '',
      fonds: '',
      porteur: '',
      publie: '',
      etat: '',
    })
  })

  it('says the filters that found nothing, and clears them (state 1)', async () => {
    read.libraryLines.mockResolvedValue([])
    const html = await render({ classe: 'personal', categorie: 'tax', porteur: 'Lemarié' })
    expect(html).toContain('Aucun document pour ces filtres')
    expect(html).toContain('Personnels, « Attestation fiscale », porteur « Lemarié ».')
    expect(html).toContain('Effacer les filtres')
  })

  it('says the library could not be read, rather than show it empty', async () => {
    read.libraryLines.mockResolvedValue(null)
    const html = await render()
    // D3 v203 state 11: its own state, not the empty library, the filters inactive.
    expect(html).toContain('La liste des documents ne s’affiche pas')
    expect(html).toContain('Réessayer')
    expect(html).not.toContain('Aucun document')
    expect(html).not.toContain('Effacer les filtres')
    expect(html).toContain('data-off="true"')
    expect(/<form[^>]*\binert=""/.test(html)).toBe(true)
    expect(html).toContain('Déposer un document')
    expect(html).toContain('Dépôt en masse')
    // `core` not answering at all (a 5xx, the network): the same state, never the error page.
    read.libraryLines.mockRejectedValue(new Error('core answered 503'))
    expect(await render()).toContain('La liste des documents ne s’affiche pas')
    // The funds' read failing too: the same state.
    read.libraryLines.mockResolvedValue(lines)
    read.funds.mockRejectedValue(new Error('fetch failed'))
    expect(await render()).toContain('La liste des documents ne s’affiche pas')
  })

  it('confirms a publication and marks its line « Nouveau » (state 4)', async () => {
    const html = await render({ publie: 'd1', porteurs: '31' })
    expect(html).toContain(
      'Rapport semestriel au 30/06/2026 est visible des 31 porteurs de 1vest Capital Europe 3 et de leurs conseillers.',
    )
    expect(html).toContain('data-toast="/documents?nouveau=d1"')
    expect(rowOf(html, 'Rapport semestriel au 30/06/2026')).toContain('class="is-new"')
    expect(rowOf(html, 'Rapport semestriel au 30/06/2026')).toContain('Nouveau')
    expect(rowOf(html, 'Avis d’opéré')).not.toContain('Nouveau')
    // Without its count, the toast says the publication alone.
    expect(await render({ publie: 'd1' })).toContain('Rapport semestriel au 30/06/2026 est publié.')
    // Closed, the toast is gone and the mark stays until the page is left.
    const after = await render({ nouveau: 'd1' })
    expect(after).not.toContain('data-toast')
    expect(rowOf(after, 'Rapport semestriel au 30/06/2026')).toContain('Nouveau')
  })

  it('opens « Déposer un document » over the list, and closes back to it', async () => {
    const html = await render({ deposer: '1', classe: 'generic' })
    expect(html).toContain('data-panel="/documents?classe=generic"')
    expect(read.libraryHolders).toHaveBeenCalled()
    expect(await render()).not.toContain('data-panel')
  })

  it('opens BO-71 « Dépôt en masse » from its head, and finds an open deposit again', async () => {
    const html = await render()
    expect(html).toContain('href="/documents/depot"')
    expect(html).toContain('Dépôt en masse')
    expect(html).not.toContain('Reprendre le dépôt')
    const file = (id: string, state: string) => ({ id, fileName: `${id}.pdf`, state })
    read.openDepositOf.mockResolvedValue({
      id: 'dep',
      status: 'open',
      createdAt: '2026-11-12T08:12:00.000Z',
      files: [file('a', 'read'), file('b', 'sent'), file('c', 'removed')],
    })
    const open = await render()
    const flat = open.replace(/\u00a0/g, ' ')
    expect(flat).toContain('Un dépôt en masse est ouvert')
    // The files kept are counted, the removed one is not; neither is read clearly (D3 v202, 8).
    expect(flat).toContain(
      'Commencé par vous le 12/11/2026 à 09:12 : 2 fichiers, à l’étape « Affecter », 2 à vérifier. Rien n’est publié.',
    )
    expect(open).toContain('Reprendre le dépôt')
    expect(open).toContain('Annuler le dépôt')
    // Above the filters (state 8).
    expect(open.indexOf('Un dépôt en masse')).toBeLessThan(open.indexOf('bo70-filters'))
    expect(open.indexOf('bo70-head')).toBeLessThan(open.indexOf('Un dépôt en masse'))
    // A deposit with no file kept is not one to resume; nor is one `core` would not serve.
    read.openDepositOf.mockResolvedValue({ id: 'dep', status: 'open', createdAt: '', files: [] })
    expect(await render()).not.toContain('Reprendre le dépôt')
    read.openDepositOf.mockRejectedValue(new Error('core answered 502'))
    expect(await render()).not.toContain('Reprendre le dépôt')
  })

  it('confirms the deposit published, by its count (`?publies=`)', async () => {
    expect(await render({ publies: '7' })).toContain('<b>7 documents publiés</b>')
    expect(await render({ publies: '1' })).toContain('<b>1 document publié</b>')
    expect(await render({ publies: 'x' })).not.toContain('data-toast')
  })

  it('confirms the deposit cancelled, by its count (`?annule=`, D3 v202 state 7)', async () => {
    const html = await render({ annule: '8' })
    expect(html).toContain('<b>Dépôt annulé</b>')
    expect(html).toContain('8 fichiers effacés. Rien n’avait été publié.')
    expect(await render({ annule: '1' })).toContain('1 fichier effacé.')
    expect(await render({ annule: 'x' })).not.toContain('data-toast')
    expect(await render({ annule: '0' })).not.toContain('data-toast')
  })

  it('gives each line « Actions »: withdrawing to the middle office, the log to its readers (#865)', async () => {
    const actionsOf = (html: string, title: string) =>
      JSON.parse(
        (rowOf(html, title).match(/data-actions="([^"]*)"/)?.[1] ?? '{}')
          .replace(/&quot;/g, '"')
          .replace(/&amp;/g, '&'),
      )
    read.me = { staffRoles: ['middle_office'] }
    const middle = await render({ classe: 'personal' })
    expect(middle).toContain('<span class="iv-sr">Actions</span>')
    const notice = actionsOf(middle, 'Avis d’opéré')
    expect(notice).toMatchObject({ withdraw: true, withdrawn: false, audit: null })
    // After the withdrawal, the list keeps its filters and says it (state 5).
    expect(notice.done).toBe('/documents?classe=personal&retire=d2')
    expect(notice.who).toBe('Gaspard Lemarié, dans son espace. Son cabinet n’y avait pas accès.')
    expect(notice.attached).toBe('Rattaché à Gaspard Lemarié, SOUS-2026-00033.')
    expect(notice.published).toBe('Publié le 10/11/2026 par Sarah B.')
    expect(actionsOf(middle, 'Relevé de portefeuille au 30/09/2026').who).toBe(
      'Camille Vasseur, dans son espace, et son cabinet, Hélianthe Patrimoine, qui le lisait en lecture seule.',
    )
    expect(actionsOf(middle, 'Rapport semestriel au 30/06/2026').who).toBe(
      'Les porteurs de 1vest Capital Europe 3 et leurs conseillers, dans leur espace.',
    )
    // The administrator reads the library and the log, and withdraws nothing (state 7).
    read.me = { staffRoles: ['admin'] }
    const admin = actionsOf(await render(), 'Avis d’opéré')
    expect(admin.withdraw).toBe(false)
    expect(admin.audit).toBe(
      '/administration/journal-d-audit?sujet=Avis%20d%E2%80%99op%C3%A9r%C3%A9',
    )
  })

  it('lists the withdrawn under « État : Retirés », with when, who and why (state 6)', async () => {
    const gone = line({
      ...lines[1],
      withdrawn: {
        at: '2026-12-07T10:00:00Z',
        by: 'Sarah Bellanger',
        reason: 'Montant de l’avis erroné : un avis corrigé suit.',
      },
    })
    read.libraryLines.mockResolvedValue([gone])
    const html = await render({ etat: 'retires' })
    expect(html).toContain('1 document retiré')
    expect(html).toContain('Du plus récent retrait au plus ancien.')
    const row = rowOf(html, 'Avis d’opéré')
    expect(row).toContain('Retiré')
    expect(row).toContain('Le 07/12/2026, par Sarah B.')
    expect(row).toContain('Montant de l’avis erroné : un avis corrigé suit.')
    expect(html).toContain('>Retrait</th>')
    expect(html).not.toContain('>Publié le</th>')
    // No one reads a withdrawn line: the frame's state 6 has no « Visible par »; the reference
    // keeps to one line.
    expect(html.includes('>Visible par</th>')).toBe(false)
    expect(row.includes('<span class="iv-nowrap">SOUS-2026-00033</span>')).toBe(true)
    // « Tous » keeps the published columns and badges the withdrawn line, read by no one.
    read.libraryLines.mockResolvedValue([lines[0], gone])
    const all = await render({ etat: 'tous' })
    expect(all).toContain('>Publié le</th>')
    expect(all).toContain('>Visible par</th>')
    expect(rowOf(all, 'Avis d’opéré')).toContain('Plus personne, depuis le retrait')
    expect(rowOf(all, 'Avis d’opéré')).toContain('Retiré')
    expect(rowOf(all, 'Rapport semestriel au 30/06/2026')).not.toContain('Retiré')
    // Nothing withdrawn: the filters said.
    read.libraryLines.mockResolvedValue([])
    expect(await render({ etat: 'retires', publie_le: 'year' })).toContain('retirés cette année.')
  })

  it('confirms a withdrawal with its toast, the line gone from the list (state 5)', async () => {
    const gone = line({
      ...lines[1],
      withdrawn: { at: '2026-12-07T10:00:00Z', by: null, reason: 'x' },
    })
    read.libraryLines.mockImplementation(async (f: { etat?: string }) =>
      f.etat === 'retires' ? [gone] : [lines[0]],
    )
    const html = await render({ retire: 'd2' })
    expect(html).toContain('Document retiré')
    expect(html).toContain('Gaspard Lemarié ne le voit plus. Il reste sous « État : Retirés ».')
    expect(html).toContain('data-toast="/documents"')
    expect(await render({ retire: 'unknown' })).not.toContain('Document retiré')
  })
})
