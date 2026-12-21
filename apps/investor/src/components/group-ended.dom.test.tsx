import { renderToStaticMarkup } from 'react-dom/server'
import { describe, expect, it, vi } from 'vitest'
import type { EndedAccess } from '@/lib/group'

// D1 v257 `GroupeSansEntite` and v260 `GroupeSansEntiteRetrait` (#647): a person whose access to
// the client group ended, and who holds no other. When and by whom, whom to ask (D1 v263's
// sentences, #688), « Se déconnecter », what stays in the group's file.

vi.mock('@1vest/portal/server', () => ({
  locale: async () => 'fr',
  callCore: vi.fn(),
  caller: vi.fn(),
}))
const { texts } = await import('@/lib/text')
const { GroupEnded } = await import('./group-ended')

const x = texts('fr')
const nb = ' '
const base: EndedAccess = {
  group: { id: 'g1', name: 'Groupe Montclar' },
  endedAt: '2027-03-31',
  revoked: false,
  endsAt: '2027-03-31',
  setBy: 'Hugues Montclar',
  revokedBy: null,
  admins: ['Hugues Montclar'],
}
const html = (ended: Partial<EndedAccess>) =>
  renderToStaticMarkup(<GroupEnded ended={{ ...base, ...ended }} x={x} />)
const body = (ended: Partial<EndedAccess>) =>
  /<p class="iv-t-body">([^<]*)<\/p>/.exec(html(ended))?.[1]?.replaceAll('&#x27;', '’')

describe('an access that ended', () => {
  it('at its date: who set it at the invitation, the administrator to ask (v257)', () => {
    const page = html({})
    expect(
      page.includes('<h1 class="iv-t-title-3">Vous n’avez plus accès au Groupe Montclar</h1>'),
    ).toBe(true)
    expect(body({})).toBe(
      `Votre accès a pris fin le${nb}31/03/2027, à la date fixée par Hugues${nb}Montclar à votre invitation. Plus aucune entité, souscription ni document du groupe ne vous est ouvert. Pour retrouver un accès, demandez-le à Hugues${nb}Montclar, qui gère l’équipe.`,
    )
    expect(
      page.includes(
        '<p class="iv-t-footnote iv-muted inv-ended__kept">Ce que vous avez préparé reste dans le dossier du groupe, avec votre nom et la date.</p>',
      ),
    ).toBe(true)
  })

  it('withdrawn by the team’s administrator: named once, its planned end (v260)', () => {
    expect(body({ revoked: true, endedAt: '2027-02-12', revokedBy: 'Hugues Montclar' })).toBe(
      `Hugues${nb}Montclar, qui gère l’équipe, a retiré votre accès le${nb}12/02/2027. Il devait durer jusqu’au${nb}31/03/2027. Plus aucune entité, souscription ni document du groupe ne vous est ouvert. Pour retrouver un accès, demandez-le à Hugues${nb}Montclar.`,
    )
  })

  it('withdrawn by someone else, with no planned end: the administrator to ask, by role', () => {
    expect(
      body({ revoked: true, endedAt: '2027-02-12', endsAt: null, revokedBy: 'Aurélie Montclar' }),
    ).toBe(
      `Aurélie${nb}Montclar a retiré votre accès le${nb}12/02/2027. Plus aucune entité, souscription ni document du groupe ne vous est ouvert. Pour retrouver un accès, demandez-le à Hugues${nb}Montclar, qui gère l’équipe.`,
    )
  })

  it('by no one known, with no administrator in force: someone of the group’s team (v263)', () => {
    expect(body({ setBy: null, admins: [] })).toBe(
      `Votre accès a pris fin le${nb}31/03/2027. Plus aucune entité, souscription ni document du groupe ne vous est ouvert. Pour retrouver un accès, demandez-le à une personne de l’équipe du Groupe Montclar.`,
    )
    expect(body({ revoked: true, endedAt: '2027-02-12', revokedBy: null, admins: [] })).toBe(
      `Votre accès a été retiré le${nb}12/02/2027. Il devait durer jusqu’au${nb}31/03/2027. Plus aucune entité, souscription ni document du groupe ne vous est ouvert. Pour retrouver un accès, demandez-le à une personne de l’équipe du Groupe Montclar.`,
    )
  })

  it('with two administrators: both, the one who withdrew it among them', () => {
    expect(
      body({
        revoked: true,
        endedAt: '2027-02-12',
        revokedBy: 'Hugues Montclar',
        admins: ['Hugues Montclar', 'Aurélie Montclar'],
      })?.endsWith(
        `Pour retrouver un accès, demandez-le à Hugues${nb}Montclar ou à Aurélie${nb}Montclar, qui gèrent l’équipe.`,
      ),
    ).toBe(true)
  })

  it('with three administrators or more: one of them (v263)', () => {
    expect(
      body({ admins: ['Aurélie Montclar', 'Hugues Montclar', 'Paul Estève'] })?.endsWith(
        `Pour retrouver un accès, demandez-le à l’une des personnes qui gèrent l’équipe${nb}: Aurélie${nb}Montclar, Hugues${nb}Montclar ou Paul${nb}Estève.`,
      ),
    ).toBe(true)
  })

  it('« à » and « de » a group whose name is not « Groupe … »', () => {
    const page = html({ group: { id: 'g2', name: 'Famille Duroc' }, admins: [] })
    expect(page.includes('Vous n’avez plus accès à Famille Duroc</h1>')).toBe(true)
    expect(page.includes('demandez-le à une personne de l’équipe de Famille Duroc.')).toBe(true)
  })

  it('signs out by the sign-out form, and has no « Écrire à 1vest » before INV-105 (v263)', () => {
    const page = html({})
    expect(page.includes('Écrire à 1vest')).toBe(false)
    expect(
      /<form action="\/auth\/deconnexion" method="post"><button type="submit" class="[^"]*iv-button--tertiary[^"]*"[^>]*>Se déconnecter<\/button><\/form>/.test(
        page,
      ),
    ).toBe(true)
  })
})
