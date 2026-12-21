import { renderToStaticMarkup } from 'react-dom/server'
import { describe, expect, it, vi } from 'vitest'
import type { HolderLine } from '../../../lib/records'

// BO-30 as the server renders it, `core`'s holders stood in for: the name BO-11 « Recherche »
// opens it on (#572 step 4b), a holder's (`q`) or its client group's (`groupe`), without case
// or accent.
const line = (id: string, name: string, over: Partial<HolderLine> = {}): HolderLine => ({
  id,
  type: 'legal_entity',
  name,
  referent: null,
  file: null,
  channel: 'institutional',
  firm: null,
  clientGroup: null,
  ...over,
})
vi.mock('../../../lib/records', async (actual) => ({
  ...(await actual<typeof import('../../../lib/records')>()),
  allHolders: async () => [
    line('e1', 'SC Montclar Patrimoine', { clientGroup: { id: 'g1', name: 'Groupe Montclar' } }),
    line('e2', 'Rouvière Participations SAS', {
      clientGroup: { id: 'g1', name: 'Groupe Montclar' },
    }),
    line('p1', 'Hélène Aubrac', { type: 'person', channel: 'direct' }),
  ],
}))
vi.mock('../../../lib/groups', async (actual) => ({
  ...(await actual<typeof import('../../../lib/groups')>()),
  groupLines: async () => [
    { id: 'g1', name: 'Groupe Montclar', entities: 2, people: 6 },
    { id: 'g2', name: 'Fondation Valmère', entities: 1, people: 1 },
  ],
}))
vi.mock('../../../lib/say', async () => {
  const { formatsOf } = await import('../../../lib/formats')
  return { words: async () => ({ ...formatsOf('fr'), me: { staffRoles: ['middle_office'] } }) }
})
vi.mock('@1vest/portal/server', () => ({ PATHS: { signIn: '/connexion' } }))
vi.mock('next/navigation', () => ({
  redirect: () => undefined,
  useRouter: () => ({ push: () => undefined }),
  usePathname: () => '/investisseurs',
  useSearchParams: () => new URLSearchParams(),
}))

const { default: Investors } = await import('./page')
const render = async (query: Record<string, string>) =>
  renderToStaticMarkup(await Investors({ searchParams: Promise.resolve(query) }))

describe('BO-30, opened by BO-11 on a name', () => {
  it('keeps the holders whose name, or whose client group, holds the text', async () => {
    // A name is a holder's own: the group's name finds none of its members by `q`.
    expect((await render({ q: 'groupe montclar' })).includes('SC Montclar Patrimoine')).toBe(false)
    const group = await render({ groupe: 'groupe montclar' })
    expect(group.includes('SC Montclar Patrimoine')).toBe(true)
    expect(group.includes('Rouvière Participations SAS')).toBe(true)
    expect(group.includes('Hélène Aubrac')).toBe(false)
    const one = await render({ q: 'helene', type: 'personne' })
    expect(one.includes('Hélène Aubrac')).toBe(true)
    expect(one.includes('SC Montclar')).toBe(false)
    expect((await render({})).includes('Hélène Aubrac')).toBe(true)
  })

  it('says the search’s filter in a banner, with the link that removes it (D3 v208)', async () => {
    const named = await render({ q: 'SC Montclar Patrimoine', type: 'entite' })
    expect(named.includes('Filtré depuis la recherche : « SC Montclar Patrimoine »')).toBe(true)
    expect(named.includes('La liste ne montre que ce qui porte ce nom.')).toBe(true)
    expect(named.includes('href="/investisseurs?type=entite"')).toBe(true)
    // The other filters keep the text: the form carries it.
    expect(named.includes('name="q" value="SC Montclar Patrimoine"')).toBe(true)
    const group = await render({ groupe: 'Groupe Montclar' })
    expect(group.includes('les porteurs de ce groupe client')).toBe(true)
    expect(group.includes('href="/investisseurs"')).toBe(true)
    expect((await render({})).includes('Filtré depuis la recherche')).toBe(false)
    // An empty group falls through to the name it filters by: never a silent filter.
    const empty = await render({ groupe: '', q: 'Montclar' })
    expect(empty.includes('Filtré depuis la recherche : « Montclar »')).toBe(true)
  })
})

describe('BO-30, the line of a client group (D3 v226 `BO-32-groupe-etats` 7)', () => {
  it('stands above its entities, with its badge and its counts, and opens BO-32', async () => {
    const all = await render({})
    const group = all.indexOf('href="/investisseurs/groupes/g1"')
    expect(group > -1).toBe(true)
    expect(group < all.indexOf('SC Montclar Patrimoine')).toBe(true)
    expect(group < all.indexOf('Rouvière Participations SAS')).toBe(true)
    expect(all.includes('2 entités, 6 personnes')).toBe(true)
    expect(all.includes('1 entité, 1 personne')).toBe(true)
    expect(all.includes('Groupe client')).toBe(true)
  })

  it('is kept by « Groupes clients », and left out by the filters a group has nothing for', async () => {
    const groups = await render({ type: 'groupe' })
    expect(groups.includes('Groupe Montclar')).toBe(true)
    expect(groups.includes('SC Montclar Patrimoine')).toBe(false)
    expect(groups.includes('Hélène Aubrac')).toBe(false)
    expect((await render({ type: 'entite' })).includes('/investisseurs/groupes/')).toBe(false)
    expect((await render({ dossier: 'approved' })).includes('/investisseurs/groupes/')).toBe(false)
    expect((await render({ groupe: 'valmere' })).includes('/investisseurs/groupes/g2')).toBe(true)
    expect((await render({ groupe: 'valmere' })).includes('/investisseurs/groupes/g1')).toBe(false)
  })
})
