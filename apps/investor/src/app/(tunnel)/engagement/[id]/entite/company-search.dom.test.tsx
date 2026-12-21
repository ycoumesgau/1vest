// INV-60 « Une autre société » in a DOM (happy-dom): D1 v271 `Vehicule`'s card, D1 v270
// `VehiculeRecherche`, D1 (suite) v16 `VehiculeReelles`. The search opens under the card; a real
// company is shown, disabled, its reason said before any click; a demonstration's company picked
// shows the register's facts and the kind; « Continuer » stays locked until something can be
// added; a foreign entity is typed in place of the search.

import { act } from 'react'
import { createRoot, type Root } from 'react-dom/client'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import type { SearchView } from '@/lib/vehicle'
import type { Added, Found } from './actions'
import { VehicleStep } from './vehicle-step'

const push = vi.fn()
const refresh = vi.fn()
vi.mock('next/navigation', () => ({ useRouter: () => ({ push, refresh }) }))
const calls = vi.hoisted(() => ({
  found: null as unknown as Found,
  added: { ok: true } as Added,
  search: [] as string[],
  add: [] as unknown[],
}))
vi.mock('./actions', () => ({
  choose: vi.fn(async () => ({ ok: true })),
  search: vi.fn(async (_id: string, q: string) => {
    calls.search.push(q)
    return calls.found
  }),
  add: vi.fn(async (...args: unknown[]) => {
    calls.add.push(args)
    return calls.added
  }),
}))

declare global {
  var IS_REACT_ACT_ENVIRONMENT: boolean
}
globalThis.IS_REACT_ACT_ENVIRONMENT = true

let root: Root | undefined
beforeEach(() => {
  calls.search = []
  calls.add = []
  calls.added = { ok: true }
})
afterEach(() => {
  act(() => root?.unmount())
  root = undefined
  push.mockReset()
  refresh.mockReset()
  document.body.innerHTML = ''
})

const row = (
  name: string,
  registration: string,
  over: Partial<SearchView['demo'][number]> = {},
) => ({
  key: registration,
  registration,
  name,
  line: `SAS · SIREN (fictif) ${registration}`,
  inGroup: null,
  facts: [{ key: 'registration', label: 'Forme et immatriculation', value: 'SAS, le 03/02/2019' }],
  kind: 'operating' as const,
  proposed: null,
  ...over,
})
const VIEW: SearchView = {
  status: '4 sociétés trouvées dans le registre public : 3 de la démonstration, 1 réelle.',
  empty: null,
  demo: [
    row('Montclar Aubrelle SAS', '900000033'),
    row('Montclar Participations SARL', '900000058', {
      kind: 'holding',
      proposed: 'Proposé à partir du registre : activité de holding.',
    }),
    row('Corbélie Participations SAS', '900000017', { inGroup: 'h-sas' }),
  ],
  real: [row('MONTCLAR', '384566352', { line: 'SAS · SIREN 384 566 352 · Marseille' })],
  realNote: 'Cette société existe vraiment : elle ne peut pas être choisie.',
  unavailable: null,
}
const words = (keys: string[]) => Object.fromEntries(keys.map((k) => [k, k]))
const searchTexts = {
  ...words([
    'results',
    'realLegend',
    'all',
    'foreignTitle',
    'foreignBack',
    'foreignLead',
    'countryHelp',
    'numberHelp',
    'numberFrench',
    'kindHelp',
    'foreignNote',
    'capped',
    'cappedTitle',
    'failed',
    'inGroupBadge',
    'inGroupMeta',
  ]),
  label: 'Nom ou numéro SIREN',
  button: 'Rechercher',
  demo: 'Sociétés de la démonstration',
  real: 'Sociétés réelles du registre',
  realBadge: 'Société réelle',
  realMeta: 'Ne peut pas être choisie dans la démonstration',
  notListed: 'Pas dans la liste ?',
  foreignOpen: 'Saisir une entité étrangère',
  country: 'Pays',
  number: 'Numéro d’immatriculation',
  name: 'Dénomination',
  form: 'Forme juridique',
  kind: 'Nature de l’entité',
}
const texts = new Proxy({} as Record<string, string>, {
  get: (_, key: string) => (key === 'next' ? 'Continuer' : key === 'saved' ? '' : key),
})

function mount(adding = true) {
  document.body.innerHTML = '<div class="iv-app"></div>'
  root = createRoot(document.body.lastElementChild as HTMLElement)
  act(() =>
    root?.render(
      <VehicleStep
        id="s-1"
        mode="choose"
        who={null}
        phases={[] as never}
        at={0}
        entities={[
          {
            holderId: 'h-sas',
            name: 'Corbélie Participations SAS',
            line: 'SAS',
            badge: null,
            meta: null,
            disabled: false,
            facts: [],
            kind: 'holding',
            proposed: null,
            asked: true,
            fromFile: false,
            declared: null,
            confirmed: null,
            fundType: null,
            fundLine: null,
          },
        ]}
        chosen={null}
        kinds={[
          { value: 'operating', label: 'Société opérationnelle' },
          { value: 'holding', label: 'Holding patrimoniale ou familiale' },
        ]}
        next="/engagement/s-1/engagement"
        texts={texts as never}
        locale="fr"
        adding={adding}
        countries={[{ value: 'LU', label: 'Luxembourg' }]}
        other={{
          label: 'Une autre société',
          description: 'Recherchez-la par son nom ou son numéro SIREN.',
        }}
        searchTexts={searchTexts as never}
      />,
    ),
  )
}
const plain = (node: Element | null | undefined) => node?.textContent?.trim()
const button = (name: string) =>
  [...document.querySelectorAll<HTMLButtonElement>('button, a')].find((b) => plain(b) === name)
const next = () => button('Continuer') as HTMLButtonElement
const locked = () => next().disabled || next().getAttribute('aria-disabled') === 'true'
const radio = (value: string) =>
  document.querySelector<HTMLInputElement>(`input[type="radio"][value="${value}"]`)
const field = (label: string) => {
  const l = [...document.querySelectorAll('label')].find((x) => plain(x) === label)
  return document.getElementById(l?.getAttribute('for') ?? '') as HTMLInputElement
}
function type(input: HTMLInputElement, value: string) {
  const set = Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, 'value')?.set
  act(() => {
    set?.call(input, value)
    input.dispatchEvent(new Event('input', { bubbles: true }))
  })
}
async function searchFor(q: string, found: Found = { ok: true, view: VIEW }) {
  calls.found = found
  act(() => radio('other')?.click())
  type(field('Nom ou numéro SIREN'), q)
  await act(async () => button('Rechercher')?.click())
}

describe('INV-60 « Une autre société »', () => {
  it('offers the card only to a reader who may add an entity to the group', () => {
    mount(false)
    expect(radio('other')).toBeNull()
    act(() => root?.unmount())
    mount(true)
    expect(plain(radio('other')?.closest('label'))).toContain('Une autre société')
  })

  it('opens the search under the card, its field focused, « Rechercher » locked under 3 characters', () => {
    mount()
    act(() => radio('other')?.click())
    const input = field('Nom ou numéro SIREN')
    expect(document.activeElement === input).toBe(true)
    expect(input.closest('.iv-radiocards__more') !== null).toBe(true)
    type(input, 'Mo')
    const search = button('Rechercher') as HTMLButtonElement
    expect(search.disabled || search.getAttribute('aria-disabled') === 'true').toBe(true)
    // Nothing to add yet: « Continuer » is locked, never a click that fails.
    expect(locked()).toBe(true)
  })

  it('shows the real companies disabled, their reason said once above them', async () => {
    mount()
    await searchFor('Montclar')
    expect(calls.search).toEqual(['Montclar'])
    expect(plain(document.querySelector('[role="status"]'))).toBe(VIEW.status)
    const headings = [...document.querySelectorAll('.iv-radiocards__more h3')].map(plain)
    expect(headings).toEqual(['Sociétés de la démonstration', 'Sociétés réelles du registre'])
    const realCard = radio('384566352')
    expect(realCard?.disabled).toBe(true)
    const note = document.getElementById(realCard?.getAttribute('aria-describedby') ?? '')
    expect(plain(note)).toBe(VIEW.realNote)
    const label = realCard?.closest('label')
    expect(plain(label?.querySelector('.iv-badge'))).toBe('Société réelle')
    expect(plain(label?.querySelector('.iv-radiocard__meta'))).toBe(
      'Ne peut pas être choisie dans la démonstration',
    )
    expect(radio('900000033')?.disabled).toBe(false)
  })

  it('shows the register’s facts and the proposed kind of a company picked, then adds it', async () => {
    mount()
    await searchFor('Montclar')
    expect(locked()).toBe(true)
    act(() => radio('900000058')?.click())
    const block = document.querySelector('section[aria-labelledby="inv-vehicle-company"]')
    expect(plain(block?.querySelector('h2'))).toBe('Montclar Participations SARL')
    expect(block?.textContent?.includes('SAS, le 03/02/2019')).toBe(true)
    expect(plain(block?.querySelector('.iv-proposed__tag'))).toBe(
      'Proposé à partir du registre : activité de holding.',
    )
    expect(locked()).toBe(false)
    await act(async () => next().click())
    expect(calls.add).toEqual([
      ['s-1', { company: { registration: '900000058' } }, 'holding', null],
    ])
    expect(push).toHaveBeenCalledWith('/engagement/s-1/engagement')
  })

  it('selects the group’s own entity when its company is picked', async () => {
    mount()
    await searchFor('Corbélie')
    act(() => radio('900000017')?.click())
    expect(radio('h-sas')?.checked).toBe(true)
    expect(document.querySelector('.iv-radiocards__more')).toBeNull()
  })

  it('selects the group’s entity when a colleague added it meanwhile', async () => {
    mount()
    await searchFor('Montclar')
    act(() => radio('900000033')?.click())
    calls.added = { ok: false, why: 'in_group', holderId: 'h-sas' }
    await act(async () => next().click())
    expect(radio('h-sas')?.checked).toBe(true)
    expect(refresh).toHaveBeenCalled()
    expect(push).not.toHaveBeenCalled()
  })

  it('says the day’s searches are spent, the demonstration’s companies still listed on request', async () => {
    mount()
    await searchFor('Danone', { ok: false, why: 'capped' })
    // D1 (suite) v28, state 1: a warning banner with its title and its two ways out.
    const banner = document.querySelector('.iv-banner--warning')
    expect([banner?.getAttribute('role'), plain(banner?.querySelector('b'))]).toEqual([
      'status',
      'cappedTitle',
    ])
    expect(
      [...(banner?.querySelectorAll('.iv-banner__actions button') ?? [])].map((b) => plain(b)),
    ).toEqual(['all', 'Saisir une entité étrangère'])
    expect(banner?.classList.contains('inv-vehicle-capped')).toBe(true)
    expect(radio('900000033')).toBeNull()
    calls.found = { ok: true, view: { ...VIEW, real: [], realNote: null } }
    await act(async () => button('all')?.click())
    expect(calls.search).toEqual(['Danone', ''])
    expect(radio('900000033')).not.toBeNull()
  })

  it('says a failed search in an error banner, no stale list, « Rechercher » the retry', async () => {
    mount()
    await searchFor('Montclar')
    await searchFor('Montclar', { ok: false, why: 'failed' })
    const banner = document.querySelector('.iv-banner--error')
    expect([banner?.getAttribute('role'), plain(banner)]).toEqual(['alert', 'failed'])
    expect([radio('900000033'), banner?.querySelector('button') ?? null]).toEqual([null, null])
    expect(button('Rechercher')?.disabled).toBe(false)
    expect(button('Saisir une entité étrangère')).not.toBeUndefined()
  })

  it('says the register is down in a note above the demonstration’s companies', async () => {
    mount()
    const view = { ...VIEW, real: [], realNote: null, unavailable: 'unavailable' }
    await searchFor('Montclar', { ok: true, view })
    const note = document.querySelector('.iv-note')
    const heading = [...document.querySelectorAll('h3')].find(
      (h) => plain(h) === 'Sociétés de la démonstration',
    )
    expect(plain(note)).toBe('unavailable')
    expect(
      Boolean(
        heading && note && note.compareDocumentPosition(heading) & Node.DOCUMENT_POSITION_FOLLOWING,
      ),
    ).toBe(true)
  })

  it('says the register is down even when no demonstration company matches', async () => {
    mount()
    const view = {
      ...VIEW,
      status: null,
      demo: [],
      real: [],
      realNote: null,
      unavailable: 'unavailable',
      empty: { title: 'none', body: 'body', all: true },
    }
    await searchFor('Zorglub', { ok: true, view })
    expect(plain(document.querySelector('.iv-note'))).toBe('unavailable')
  })

  it('marks a demonstration company already in the group, its card kept', async () => {
    mount()
    await searchFor('Corbélie')
    const card = radio('900000017')?.closest('.iv-radiocard')
    expect([
      plain(card?.querySelector('.iv-badge')),
      plain(card?.querySelector('.iv-radiocard__meta')),
    ]).toEqual(['inGroupBadge', 'inGroupMeta'])
    expect(radio('900000017')?.disabled).toBe(false)
    expect(radio('900000033')?.closest('.iv-radiocard')?.querySelector('.iv-badge') ?? null).toBe(
      null,
    )
  })

  it('takes a foreign entity, « Continuer » locked until it is complete', async () => {
    mount()
    await searchFor('Montclar Lux')
    act(() => button('Saisir une entité étrangère')?.click())
    expect(field('Nom ou numéro SIREN')).toBeNull()
    expect(plain(document.querySelector('h2.iv-box__title'))).toBe('foreignTitle')
    type(field('Numéro d’immatriculation'), 'B 000017 (fictif)')
    type(field('Dénomination'), 'Montclar Lux SARL')
    type(field('Forme juridique'), 'Société à responsabilité limitée')
    act(() => radio('holding')?.click())
    // No country yet.
    expect(locked()).toBe(true)
    const country = field('Pays')
    type(country, 'Luxem')
    const option = [...document.querySelectorAll('[role="option"]')].find(
      (o) => plain(o) === 'Luxembourg',
    ) as HTMLElement
    act(() => {
      option.dispatchEvent(new MouseEvent('mousedown', { bubbles: true }))
      option.click()
    })
    expect(locked()).toBe(false)
    // A fictitious SIREN is said under the field, and « Continuer » locks again; a real number is
    // taken as typed (the owner, 8 December 2026).
    const number = field('Numéro d’immatriculation')
    type(number, '900 000 025')
    expect([locked(), number?.getAttribute('aria-invalid')]).toEqual([true, 'true'])
    expect(document.body.textContent?.includes('numberFrench')).toBe(true)
    type(number, '552 032 534')
    expect(locked()).toBe(false)
    type(number, 'B 000017 (fictif)')
    expect(locked()).toBe(false)
    await act(async () => next().click())
    expect(calls.add).toEqual([
      [
        's-1',
        {
          foreign: {
            country: 'LU',
            registration: 'B 000017 (fictif)',
            name: 'Montclar Lux SARL',
            legalForm: 'Société à responsabilité limitée',
          },
        },
        'holding',
        null,
      ],
    ])
  })
})
