import { createElement as h } from 'react'
import { renderToStaticMarkup } from 'react-dom/server'
import { describe, expect, it, vi } from 'vitest'
import type { CheckLine } from '../../../../lib/core'
import { formatsOf } from '../../../../lib/formats'

vi.mock('@1vest/portal/server', () => ({ PATHS: { signIn: '/connexion' } }))
vi.mock('next/navigation', () => ({
  useRouter: () => ({ push: () => undefined }),
  usePathname: () => '/souscriptions/x',
  useSearchParams: () => new URLSearchParams(),
}))

const { CheckLines } = await import('./parts')

// BO-21's blocking lines with their own action (#656, D3 v165 `BO-21-minimum-etats`): in place
// of « Ouvrir une demande », or no button at all without the right.
const line = (n: number, code: string, params: Record<string, string>): CheckLine => ({
  n,
  code,
  result: 'block',
  params,
  seen: null,
})
const lines = [
  line(1, 'minimum_unknown', { amount: '5000000', units: '658', class: 'A' }),
  line(2, 'not_on_the_platform', { class: 'A', routes: 'securities_account' }),
  line(3, 'closed', {}),
]
const render = (actions: Parameters<typeof CheckLines>[0]['actions']) =>
  renderToStaticMarkup(
    h(CheckLines, {
      id: 'bo21-checks',
      lines,
      w: { ...formatsOf('fr'), me: null } as never,
      base: '/souscriptions/x?onglet=controle',
      context: { channel: 'advised', shareClass: 'A' },
      ask: '/souscriptions/x/demande',
      actions,
      open: null,
      panel: 'bo21-point',
    }),
  )
const buttons = (html: string) =>
  [...html.matchAll(/<a class="iv-button[^"]*"([^>]*)>([^<]*)<\/a>/g)].map((m) => [
    m[1]?.match(/href="([^"]*)"/)?.[1] ?? '',
    m[2],
  ])

describe('BO-21, a blocking line’s own action (#656)', () => {
  it('replaces the request on its line, and leaves the others to it', () => {
    expect(
      buttons(
        render({
          1: {
            href: '/fonds/f/valeurs-liquidatives?part=A',
            label: 'Saisir une valeur liquidative',
          },
          2: { href: '/fonds/f?part=A', label: 'Voir la part' },
        }),
      ),
    ).toEqual([
      ['/fonds/f/valeurs-liquidatives?part=A', 'Saisir une valeur liquidative'],
      ['/fonds/f?part=A', 'Voir la part'],
      ['/souscriptions/x/demande', 'Ouvrir une demande'],
    ])
  })
  it('shows no button on a line whose page the session may not open', () => {
    expect(buttons(render({ 1: null, 2: null }))).toEqual([
      ['/souscriptions/x/demande', 'Ouvrir une demande'],
    ])
  })
})
