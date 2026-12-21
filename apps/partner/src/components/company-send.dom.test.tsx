// @vitest-environment happy-dom
// PAR-22 step 6 with items still to give (D2 v215 10): the adviser's first, « À vous » with the
// way to their step, then the representative's; « Envoyer à … » held, its reason under it.
import { act } from 'react'
import { createRoot, type Root } from 'react-dom/client'
import { afterEach, describe, expect, it, vi } from 'vitest'

vi.mock('next/navigation', () => ({ useRouter: () => ({ push: vi.fn(), refresh: vi.fn() }) }))
vi.mock('../app/(parcours)/clients/[id]/societe/actions', () => ({ sendCompanyFile: vi.fn() }))

const { CompanySend } = await import('./company-send')

declare global {
  var IS_REACT_ACT_ENVIRONMENT: boolean
}
globalThis.IS_REACT_ACT_ENVIRONMENT = true

let root: Root | undefined
afterEach(() => {
  act(() => root?.unmount())
  root = undefined
  document.body.innerHTML = ''
})

const todo = [
  {
    key: 'articles',
    title: 'Statuts à jour',
    meta: 'Étape 2 · à déposer',
    step: 'ownership' as const,
    who: 'you' as const,
    action: 'drop' as const,
    href: '/clients/c/societe/co/detention',
  },
  {
    key: 'rule',
    title: 'Preuve de la règle de signature',
    meta: 'Étape 3 · deux signataires ensemble, sans clause ni délégation lue',
    step: 'people' as const,
    who: 'you' as const,
    action: 'complete' as const,
    href: '/clients/c/societe/co/personnes',
  },
  {
    key: 'piece-p',
    title: 'Pièce d’identité de Lou Ferrazane',
    meta: 'Étape 3 · laissée au représentant légal',
    step: 'people' as const,
    who: 'representative' as const,
    action: null,
    href: '/clients/c/societe/co/personnes',
  },
]

function show(held: 'todo' | null, rows = todo) {
  const host = document.createElement('div')
  document.body.append(host)
  root = createRoot(host)
  act(() =>
    root?.render(
      <CompanySend
        clientId="c"
        companyId="co"
        representative="Étienne Rouvière"
        office="président"
        complete={held === null}
        todo={rows}
        held={held}
        steps={[]}
        railTitle="Dossier de la société"
        backHref="/clients/c/societe/co/compte"
        savedAt={null}
        locale="fr"
      />,
    ),
  )
}

const text = () => (document.body.textContent ?? '').replace(/\s/g, ' ')

describe('PAR-22 step 6 with items still to give', () => {
  it('puts the adviser’s items first, with their step, and holds the sending with its reason', () => {
    show('todo')
    expect(text()).toContain('Encore 2 éléments à donner de votre côté avant l’envoi.')
    const titles = [...document.querySelectorAll('.iv-req__title')].map((n) => n.textContent)
    expect(titles.slice(0, 3)).toEqual([
      'Statuts à jour',
      'Preuve de la règle de signature',
      'Pièce d’identité de Lou Ferrazane',
    ])
    const links = [...document.querySelectorAll<HTMLAnchorElement>('a')].map((a) => [
      a.textContent,
      a.getAttribute('href'),
    ])
    expect(links).toEqual([
      ['Déposer', '/clients/c/societe/co/detention'],
      ['Compléter', '/clients/c/societe/co/personnes'],
    ])
    const send = document.querySelector('[aria-describedby="company-send-held"]')
    expect(send?.textContent).toBe('Envoyer à Étienne Rouvière')
    expect(document.getElementById('company-send-held')?.textContent).toBe(
      'Encore 2 éléments à donner : statuts à jour, preuve de la règle de signature.',
    )
  })

  it('lets a piece left to the representative go with the file', () => {
    show(
      null,
      todo.filter((i) => i.who === 'representative'),
    )
    expect(text()).not.toContain('à donner de votre côté')
    expect(document.getElementById('company-send-held')).toBeNull()
    expect(text()).toContain('Pièce d’identité de Lou Ferrazane')
  })
})
