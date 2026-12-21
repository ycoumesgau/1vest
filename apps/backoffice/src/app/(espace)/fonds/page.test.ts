import { renderToStaticMarkup } from 'react-dom/server'
import { beforeEach, describe, expect, it, vi } from 'vitest'
import type { FundList, FundListItem } from '../../../lib/fund-list'

// BO-60 « Fonds » as the server renders it (#572 step 4; D3 v160), `core`'s list stood in for.
const read = vi.hoisted(() => ({ fundList: vi.fn() }))
vi.mock('../../../lib/fund-list', async (actual) => ({
  ...(await actual<typeof import('../../../lib/fund-list')>()),
  fundList: read.fundList,
}))
vi.mock('../../../lib/say', async () => {
  const { formatsOf } = await import('../../../lib/formats')
  return { words: async () => ({ ...formatsOf('fr'), me: { staffRoles: ['middle_office'] } }) }
})
vi.mock('@1vest/portal/server', () => ({ PATHS: { signIn: '/connexion' } }))
vi.mock('next/navigation', () => ({
  notFound: () => {
    throw new Error('not found')
  },
  redirect: () => undefined,
  useRouter: () => ({ push: () => undefined }),
  usePathname: () => '/fonds',
  useSearchParams: () => new URLSearchParams(),
}))

const { default: Page60 } = await import('./page')

const fund = (over: Partial<FundListItem>): FundListItem => ({
  id: '9d675f72-3fec-49c4-a04c-f4195305cee5',
  name: '1vest Capital Europe 3',
  shortName: 'VCE 3',
  legalForm: 'FCPR fiscal',
  fundType: 'evergreen',
  isEltif: false,
  status: 'open',
  openForSubscription: true,
  dealingCalendar: { subscriptionEnd: null },
  institutional: false,
  subscribing: true,
  nextDate: { kind: 'centralisation', day: '2026-12-10', time: '12:00' },
  shareClasses: [{ id: 'c1', code: 'A', isin: 'FR1V63091634', status: 'published' }],
  ...over,
})
const LIST: FundList = {
  items: [
    fund({}),
    fund({
      id: 'b2',
      name: 'Cap Innovation Patrimoine N°10',
      status: 'pre_liquidation',
      openForSubscription: false,
      subscribing: false,
      fundType: 'closed_ended',
      legalForm: 'FCPI',
      nextDate: { kind: 'distribution', day: '2026-12-29', example: true },
      shareClasses: [{ id: 'c2', code: 'A', isin: 'FR1V49803680', status: 'published' }],
    }),
    fund({
      id: 'b3',
      name: '1vest Direct Lending VIII',
      institutional: true,
      fundType: 'closed_ended',
      legalForm: 'SCSp SICAV-RAIF',
      nextDate: null,
      shareClasses: [{ id: 'c3', code: 'A', isin: null, status: 'published' }],
    }),
  ],
  may: { fund: true, nav: false, events: true },
}
const render = async (query: Record<string, string> = {}) =>
  renderToStaticMarkup(await Page60({ searchParams: Promise.resolve(query) }))
const text = (html: string) => html.replace(/<[^>]+>/g, ' ').replace(/\s+/g, ' ')

beforeEach(() => {
  read.fundList.mockReset()
  read.fundList.mockResolvedValue(LIST)
})

describe('BO-60 « Fonds »', () => {
  it('groups the funds in the frame’s order, each with its window, next date and ISIN codes', async () => {
    const t = text(await render())
    const at = (s: string) => t.indexOf(s)
    expect(at('Ouverts à la souscription 1')).toBeGreaterThan(-1)
    expect(at('En pré-liquidation 1')).toBeGreaterThan(at('Ouverts à la souscription'))
    expect(at('Institutionnels 1')).toBeGreaterThan(at('En pré-liquidation'))
    // The stored form, without « evergreen » (D3 v208).
    expect(t.includes('FCPR fiscal evergreen')).toBe(false)
    expect(t.includes('FCPR fiscal')).toBe(true)
    expect(t.includes('Sans date de fin')).toBe(true)
    expect(t.includes('10/12/2026 Centralisation à 12 h')).toBe(true)
    expect(t.includes('29/12/2026 Distribution Exemple de démonstration')).toBe(true)
    expect(t.includes('Ouverte, sur invitation')).toBe(true)
    expect(t.includes('Toutes les parts Codes ISIN non publiés')).toBe(true)
    expect(t.includes('A FR1V63091634')).toBe(true)
  })

  it('marks an example with the kit’s tag, says « Aucune » to a screen reader, and draws the phone’s cards', async () => {
    const html = await render()
    expect(html.includes('<span class="iv-demotag">Exemple de démonstration</span>')).toBe(true)
    const [table = '', phone = ''] = html.split('class="bo60-phone"')
    expect(table.includes('<span class="iv-sr">Aucune</span>')).toBe(true)
    expect(table.includes('<span class="iv-muted">Aucune</span>')).toBe(false)
    expect(phone.includes('<span class="iv-muted">Aucune</span>')).toBe(true)
    const t = text(html)
    expect(t.includes('Ouverts à la souscription, 1')).toBe(true)
    expect(t.includes('3 fonds, au ')).toBe(true)
    expect(html.includes('class="bo-flist"')).toBe(true)
  })

  it('opens BO-61 and the head’s pages only for who may open them (#897)', async () => {
    const html = await render()
    expect(html.includes('href="/fonds/9d675f72-3fec-49c4-a04c-f4195305cee5"')).toBe(true)
    expect(html.includes('/valeurs-liquidatives')).toBe(false)
    expect(html.includes('href="/operations/echeances"')).toBe(true)
    read.fundList.mockResolvedValue({ ...LIST, may: { fund: false, nav: true, events: false } })
    const other = await render()
    expect(other.includes('iv-rowlink')).toBe(false)
    expect(other.includes('iv-datatable--rowlink')).toBe(false)
    expect(other.includes('Une ligne ouvre')).toBe(false)
    expect(html.includes('Une ligne ouvre la fiche du fonds')).toBe(true)
    expect(other.includes('/valeurs-liquidatives')).toBe(true)
    expect(other.includes('/operations/echeances')).toBe(false)
  })

  it('keeps one group by « Statut », and says when the search finds none', async () => {
    const one = text(await render({ statut: 'pre_liquidation' }))
    expect(one.includes('1 fonds en pré-liquidation')).toBe(true)
    expect(one.includes('Capital')).toBe(false)
    // « Statut » offers the badges' words (D3 v160 `-etats`: « Pré-liquidation »).
    expect(one.includes('Liquidés')).toBe(false)
    expect(one.includes('Liquidé')).toBe(true)
    const none = text(await render({ q: 'FR0099' }))
    expect(none.includes('Aucun fonds pour « FR0099 »')).toBe(true)
    expect(none.includes('Effacer les filtres')).toBe(true)
    expect(text(await render({ q: 'fr1v49803680' })).includes('Cap Innovation')).toBe(true)
  })

  it('counts each « Statut », and says a status without a fund by its word (D3 v208, #909)', async () => {
    const html = await render({ statut: 'liquidated' })
    const t = text(html)
    expect(t.includes('Tous (3)')).toBe(true)
    expect(t.includes('Souscription ouverte (1)')).toBe(true)
    expect(t.includes('Liquidé (0)')).toBe(true)
    // The field's own text is the word alone.
    expect(html.includes('<span class="iv-selectbox__short">Liquidé</span>')).toBe(true)
    expect(t.includes('Aucun fonds n’est « Liquidé » pour le moment.')).toBe(true)
    expect(t.includes('Un fonds se trouve par son nom')).toBe(false)
    const typed = text(await render({ statut: 'liquidated', q: 'zz' }))
    expect(typed.includes('Un fonds se trouve par son nom')).toBe(true)
  })

  it('says a list core cannot read, and 404 for who reads no fund', async () => {
    read.fundList.mockResolvedValue('unavailable')
    expect(text(await render()).includes('ne peut pas être lue')).toBe(true)
    read.fundList.mockResolvedValue(null)
    await expect(render()).rejects.toThrow('not found')
  })
})
