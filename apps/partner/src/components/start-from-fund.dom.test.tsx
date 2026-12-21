// @vitest-environment happy-dom
// PAR-31 step 1 (D2 v211 PAR-31-revue, states 1 to 4): the part from a fund's page before any
// client, a part not open to the subscriber kept with why, « Créer un nouveau client » and the
// way back from PAR-22.
import { act, type ReactNode } from 'react'
import { createRoot, type Root } from 'react-dom/client'
import { afterEach, describe, expect, it, vi } from 'vitest'
import { NEW_CLIENT } from '../lib/start'

const push = vi.fn()
const replace = vi.fn()
vi.mock('next/navigation', () => ({ useRouter: () => ({ push, replace }) }))
vi.mock('next/link', () => ({
  default: ({ href, children, ...rest }: { href: string; children: ReactNode }) => (
    <a href={href} {...rest}>
      {children}
    </a>
  ),
}))

const { StartForm } = await import('./journey-forms')

declare global {
  var IS_REACT_ACT_ENVIRONMENT: boolean
}
globalThis.IS_REACT_ACT_ENVIRONMENT = true

let root: Root | undefined
afterEach(() => {
  act(() => root?.unmount())
  root = undefined
  document.body.innerHTML = ''
  push.mockClear()
  replace.mockClear()
})
const render = (node: ReactNode) => {
  document.body.innerHTML = '<div class="iv-app"></div>'
  root = createRoot(document.body.lastElementChild as HTMLElement)
  act(() => root?.render(node))
}
const next = () =>
  [...document.querySelectorAll<HTMLButtonElement>('button')].find((b) =>
    b.textContent?.includes('Continuer'),
  )
const text = () => (document.body.textContent ?? '').replace(/\s/g, ' ')
const said = (el: Element | null | undefined) =>
  (el?.getAttribute('aria-describedby')?.split(' ') ?? [])
    .map((id) => document.getElementById(id)?.textContent ?? '')
    .join(' ')
    .replace(/\s/g, ' ')

const classes = [
  { value: 'a', label: 'VCE 3 · part A', fundId: 'f1' },
  {
    value: 'c',
    label: 'VCE 3 · part C',
    reason: 'Réservée aux clients professionnels',
    disabled: true,
    fundId: 'f1',
  },
]
const clients = [
  { value: 'h1', label: 'Lucien Bardoux' },
  {
    value: NEW_CLIENT,
    label: 'Créer un nouveau client',
    reason: 'Le client est ajouté, puis vous revenez ici',
    action: 'add' as const,
  },
]
const start = (props: {
  clientId: string | null
  classId: string
  fromFund?: string | null
  added?: string | null
  clients?: typeof clients
}) =>
  render(
    <StartForm
      action={async () => null}
      steps={[]}
      railTitle="Souscription à VCE 3, part A"
      clients={props.clients ?? clients}
      clientId={props.clientId}
      subscriber={null}
      fileDraft={null}
      classes={classes}
      classId={props.classId}
      fromFund={props.fromFund ?? null}
      subscriberName="Lucien Bardoux"
      added={props.added ?? null}
      locale="fr"
    />,
  )
const choose = (field: string, value: string) => {
  const select = document.querySelector<HTMLSelectElement>(`select[name="${field}"]`)
  if (!select) throw new Error(field)
  act(() => {
    Object.getOwnPropertyDescriptor(HTMLSelectElement.prototype, 'value')?.set?.call(select, value)
    select.dispatchEvent(new Event('change', { bubbles: true }))
  })
}

describe('PAR-31 step 1 from a fund’s page (D2 v211 state 2)', () => {
  it('shows the part before any client, says where it comes from, and waits for a client', () => {
    start({ clientId: null, classId: 'a', fromFund: '1vest Capital Europe 3, part A' })
    expect(text()).toContain(
      'Nouvelle souscription à 1vest Capital Europe 3, part A, depuis sa fiche.',
    )
    expect(document.querySelector<HTMLSelectElement>('select[name="shareClass"]')?.value).toBe('a')
    expect(text()).toContain('Choisi depuis la fiche du fonds. Vous pouvez le changer.')
    expect(text()).toContain('Le client pour qui vous souscrivez cette part.')
    expect(next()?.disabled || next()?.getAttribute('aria-disabled') === 'true').toBe(true)
  })

  it('opens as before from the menu: no part field, no line, « Continuer » active', () => {
    start({ clientId: null, classId: 'a' })
    expect(document.querySelector('select[name="shareClass"]') === null).toBe(true)
    expect(text().includes('depuis sa fiche')).toBe(false)
    expect(next()?.disabled).toBe(false)
  })
})

describe('A part not open to the subscriber (D2 v211 state 3)', () => {
  it('keeps the part, in error with why, and « Continuer » off until another part', () => {
    start({ clientId: 'h1', classId: 'c' })
    expect(document.querySelector<HTMLSelectElement>('select[name="shareClass"]')?.value).toBe('c')
    const error =
      'Cette part n’est pas ouverte à Lucien Bardoux : réservée aux clients professionnels. Choisissez une autre part, ou un autre souscripteur.'
    expect(said(document.getElementById('start-class'))).toContain(error)
    expect(
      document.getElementById('start-class-error')?.querySelector('[role="status"]') !== null,
    ).toBe(true)
    expect(next()?.disabled || next()?.getAttribute('aria-disabled') === 'true').toBe(true)
    expect(said(next())).toContain(error)
    choose('shareClass', 'a')
    expect(text().includes('n’est pas ouverte à')).toBe(false)
    expect(next()?.disabled).toBe(false)
  })
})

describe('« Créer un nouveau client » (D2 v211 states 1 and 4)', () => {
  it('opens PAR-22 in the same tab with the part kept', () => {
    start({ clientId: null, classId: 'a', fromFund: '1vest Capital Europe 3, part A' })
    choose('client', NEW_CLIENT)
    expect(push).toHaveBeenCalledWith('/clients/nouveau?souscription=1&part=a')
    expect(replace).not.toHaveBeenCalled()
  })

  it('chooses another client in place, the part kept', () => {
    start({ clientId: null, classId: 'a', fromFund: '1vest Capital Europe 3, part A' })
    choose('client', 'h1')
    expect(replace).toHaveBeenCalledWith('/souscriptions/nouvelle?client=h1&part=a')
  })

  it('comes back with the toast and the focus on « Continuer »', () => {
    start({ clientId: 'h1', classId: 'a', added: 'Lucien Bardoux est ajouté à vos clients.' })
    expect(text()).toContain('Lucien Bardoux est ajouté à vos clients.')
    expect(document.activeElement === next()).toBe(true)
  })
})

describe('PAR-41 in the wide panel (D2 v211 PAR-volets)', () => {
  it('links « Voir la fiche du fonds » to the panel over the step, the state in the address', () => {
    start({ clientId: 'h1', classId: 'a' })
    const link = [...document.querySelectorAll('a')].find((a) =>
      a.textContent?.includes('Voir la fiche du fonds'),
    )
    expect(link?.getAttribute('href')).toBe('/souscriptions/nouvelle?client=h1&part=a&fiche=1')
  })

  it('titles the panel, opens the page in a new tab, and goes back to the step', async () => {
    const { FundSheetPanel } = await import('./fund-sheet-panel')
    render(
      <FundSheetPanel
        sub="1vest Capital Europe 3 · part A"
        page="/fonds/f1"
        closeTo="/souscriptions/nouvelle?client=h1&part=a"
        locale="fr"
      >
        <p>Chiffres clés</p>
      </FundSheetPanel>,
    )
    const panel = document.querySelector('[role="dialog"]')
    expect(panel?.classList.contains('iv-sidepanel--wide')).toBe(true)
    expect(panel?.classList.contains('par-fund-panel')).toBe(true)
    expect(panel?.querySelector('.iv-sidepanel__title')?.textContent).toBe('Fiche du fonds')
    expect(text()).toContain('1vest Capital Europe 3 · part A')
    expect(text()).toContain('Chiffres clés')
    const tab = panel?.querySelector<HTMLAnchorElement>('.iv-sidepanel__head a')
    expect(tab?.getAttribute('href')).toBe('/fonds/f1')
    expect(tab?.getAttribute('target')).toBe('_blank')
    expect(tab?.getAttribute('aria-label')).toBe('Ouvrir la fiche dans un nouvel onglet')
    const back = [...(panel?.querySelectorAll('button') ?? [])].find((b) =>
      b.textContent?.includes('Revenir à la souscription'),
    )
    act(() => back?.click())
    expect(replace).toHaveBeenCalledWith('/souscriptions/nouvelle?client=h1&part=a', {
      scroll: false,
    })
  })
})

describe('PAR-31 step 1 above 15 clients (D2 v211 PAR-31-revue)', () => {
  const many = [
    ...Array.from({ length: 16 }, (_, i) => ({ value: `h${i}`, label: `Client ${i + 1}` })),
    clients[1] as (typeof clients)[number],
  ]
  const field = () => document.getElementById('start-client') as HTMLInputElement
  const type = (value: string) =>
    act(() => {
      Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, 'value')?.set?.call(
        field(),
        value,
      )
      field().dispatchEvent(new Event('input', { bubbles: true }))
    })
  const options = () => [...document.querySelectorAll('#start-client-list [role="option"]')]

  it('is a field to type in, « Créer un nouveau client » last, chosen to PAR-22', () => {
    start({ clientId: null, classId: 'a', fromFund: 'VCE 3, part A', clients: many })
    expect(field().getAttribute('role')).toBe('combobox')
    expect(field().tagName).toBe('INPUT')
    type('Client 1')
    expect(options().at(-1)?.textContent).toContain('Créer un nouveau client')
    expect(options().length).toBe(9)
    type('Bardoux')
    expect(text()).toContain('Aucun client ne correspond.')
    act(() => {
      options()[0]?.dispatchEvent(new MouseEvent('mousedown', { bubbles: true, cancelable: true }))
    })
    expect(push).toHaveBeenCalledWith('/clients/nouveau?souscription=1&part=a')
  })

  it('opens the step of the client chosen, the part kept', () => {
    start({ clientId: null, classId: 'a', fromFund: 'VCE 3, part A', clients: many })
    type('Client 12')
    act(() => {
      options()[0]?.dispatchEvent(new MouseEvent('mousedown', { bubbles: true, cancelable: true }))
    })
    expect(replace).toHaveBeenCalledWith('/souscriptions/nouvelle?client=h11&part=a')
  })

  it('stays a list up to 15 clients', () => {
    start({ clientId: null, classId: 'a', clients: [...many.slice(0, 15), many[16] as never] })
    expect(field().getAttribute('role')).toBe('combobox')
    expect(field().tagName).not.toBe('INPUT')
  })
})
