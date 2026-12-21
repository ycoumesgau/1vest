// @vitest-environment happy-dom
// « Aider le client » for a company whose new Kbis names another president (D2 v216
// `PAR-26-kbis` 2 b): « Envoyer » held with its reason until « Personnes » names her, the
// refusal said if it comes anyway; with no extract on file, « Ajouter l'extrait » (4).
import { act } from 'react'
import { createRoot, type Root } from 'react-dom/client'
import { afterEach, describe, expect, it, vi } from 'vitest'
import type { AidCard } from '../lib/aid'

const push = vi.hoisted(() => vi.fn())
vi.mock('next/navigation', () => ({ useRouter: () => ({ push }) }))

const { AidPanel } = await import('./aid-panel')
const { AidReview } = await import('./aid-review')

declare global {
  var IS_REACT_ACT_ENVIRONMENT: boolean
}
globalThis.IS_REACT_ACT_ENVIRONMENT = true

let root: Root | undefined
afterEach(() => {
  act(() => root?.unmount())
  root = undefined
  document.body.innerHTML = ''
  vi.clearAllMocks()
})
const text = (e: Element | null | undefined) =>
  (e?.textContent ?? '').replace(/[  ]/g, ' ').replace(/\s+/g, ' ').trim()

const CARDS: AidCard[] = [
  {
    key: 'identity',
    title: 'Identité de la société',
    line: 'Aucun extrait Kbis au dossier',
    badge: 'due',
    modify: '/clients/c/societe/h/identite?retour=x',
    modifyLabel: 'Ajouter l’extrait',
    change: null,
  },
]

function render(
  hold: string | null,
  failed?: string,
  company?: { name: string; cards: AidCard[]; refused?: 'other_company' | 'presidency' },
) {
  const host = document.createElement('div')
  document.body.append(host)
  root = createRoot(host)
  const action = vi.fn(async () => undefined)
  act(() =>
    root?.render(
      <AidPanel
        id="aid"
        row="f"
        close="/clients/mises-a-jour"
        title="Aider Olivier Santerre"
        sub="Santerre Participations SAS"
        position="Client 1 sur 1"
        previous={{ label: 'Précédent', href: null }}
        next={{ label: 'Suivant', href: null }}
        keysLabel=""
        form="aid-form"
        submit="Envoyer à Olivier Santerre pour confirmation"
        cancel="Annuler"
        nav=""
        hold={hold}
        locale="fr"
      >
        <AidReview
          name="Olivier Santerre"
          female={false}
          cards={company?.cards ?? CARDS}
          form="aid-form"
          hidden={{}}
          action={action}
          failed={failed}
          refused={company?.refused ?? null}
          company={company?.name}
          locale="fr"
        />
      </AidPanel>,
    ),
  )
  return action
}
const send = () =>
  [...document.querySelectorAll('button')].find(
    (b) => text(b) === 'Envoyer à Olivier Santerre pour confirmation',
  ) as HTMLButtonElement

describe('the drawer of a company whose president changes (2 b)', () => {
  it('holds « Envoyer » with its reason, and never submits', () => {
    const action = render('Renseignez la nouvelle présidence à l’étape Personnes')
    const button = send()
    expect(button.getAttribute('aria-disabled')).toBe('true')
    const reason = document.getElementById(button.getAttribute('aria-describedby') ?? '')
    expect(text(reason)).toBe('Renseignez la nouvelle présidence à l’étape Personnes')
    act(() => button.click())
    expect(action).not.toHaveBeenCalled()
  })

  it('sends once nothing holds it, and says no more of a refusal the fix cleared', () => {
    render(null, 'presidency')
    expect(send().getAttribute('aria-disabled')).toBe(null)
    expect(text(document.body)).not.toContain('pas parti')
    expect(text(document.body)).not.toContain('Renseignez')
    act(() => root?.unmount())
    document.body.innerHTML = ''
    render(null, 'closed')
    expect(text(document.body)).toContain('Cette mise à jour ne peut plus être faite ici.')
  })

  it('says a sending `core` refused, its step « À corriger », and holds « Envoyer » (v218 9)', () => {
    const cards: AidCard[] = [
      {
        key: 'identity',
        title: 'Identité de la société',
        line: 'Extrait Kbis du 01/12/2026',
        badge: 'fix',
        modify: '/clients/c/societe/h/identite?retour=x',
        modifyLabel: 'Corriger',
        change: null,
      },
      {
        key: 'people',
        title: 'Personnes',
        line: 'Inchangées',
        badge: null,
        modify: '/clients/c/societe/h/personnes?retour=x',
        change: null,
      },
    ]
    const action = render('Corrigez « Identité de la société » pour envoyer.', 'other_company', {
      name: 'Santerre Participations SAS',
      cards,
      refused: 'other_company',
    })
    const banner = document.querySelector('.iv-banner')
    expect(text(banner)).toBe(
      'Le dossier n’est pas parti. Cet extrait est celui d’une autre société : déposez l’extrait de Santerre Participations SAS. Ouvrir « Identité de la société »',
    )
    expect(banner?.querySelector('a')?.getAttribute('href')).toBe(
      '/clients/c/societe/h/identite?retour=x',
    )
    const identity = document.querySelector('[aria-labelledby="aid-identity"]')
    expect(text(identity)).toContain('À corriger')
    expect([...(identity?.querySelectorAll('a') ?? [])].map((a) => text(a))).toEqual(['Corriger'])
    expect(identity?.querySelector('a')?.getAttribute('aria-label')).toBe(
      'Corriger : Identité de la société',
    )
    const button = send()
    expect(button.getAttribute('aria-disabled')).toBe('true')
    expect(text(document.getElementById(button.getAttribute('aria-describedby') ?? ''))).toBe(
      'Corrigez « Identité de la société » pour envoyer.',
    )
    act(() => button.click())
    expect(action).not.toHaveBeenCalled()
    act(() => root?.unmount())
    document.body.innerHTML = ''
    render('Corrigez « Personnes » pour envoyer.', 'presidency', {
      name: 'Santerre Participations SAS',
      cards,
      refused: 'presidency',
    })
    expect(text(document.querySelector('.iv-banner'))).toBe(
      'Le dossier n’est pas parti. Renseignez la nouvelle présidence à l’étape Personnes. Ouvrir « Personnes »',
    )
  })

  it('names the button « Ajouter l’extrait » when the file holds none (4)', () => {
    render(null)
    const add = [...document.querySelectorAll('a')].find((a) => text(a) === 'Ajouter l’extrait')
    expect(add?.getAttribute('href')).toBe('/clients/c/societe/h/identite?retour=x')
    expect(text(document.body)).not.toContain('Modifier')
  })
})
