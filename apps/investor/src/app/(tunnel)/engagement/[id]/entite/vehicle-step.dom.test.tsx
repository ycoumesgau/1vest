// INV-60's « Continuer » refused (D1 v271 `VehiculeEtats`), in a DOM (happy-dom): the kit's error
// banner above the action bar, the focus on it, the reader's choice still checked, « Continuer »
// disabled; « Voir le choix enregistré » reloads the step.

import { act } from 'react'
import { createRoot, type Root } from 'react-dom/client'
import { afterEach, describe, expect, it, vi } from 'vitest'
import { type Chosen, choose as chooseAction } from './actions'
import { type VehicleChoice, VehicleStep } from './vehicle-step'

const push = vi.fn()
const refresh = vi.fn()
vi.mock('next/navigation', () => ({ useRouter: () => ({ push, refresh }) }))
const answer = vi.hoisted(() => ({ next: { ok: true } as Chosen }))
vi.mock('./actions', () => ({ choose: vi.fn(async () => answer.next) }))

declare global {
  var IS_REACT_ACT_ENVIRONMENT: boolean
}
globalThis.IS_REACT_ACT_ENVIRONMENT = true

let root: Root | undefined
afterEach(() => {
  act(() => root?.unmount())
  root = undefined
  push.mockReset()
  refresh.mockReset()
  document.body.innerHTML = ''
})

const card = (holderId: string, name: string): VehicleChoice => ({
  holderId,
  name,
  line: 'SAS',
  badge: { tone: 'info', label: 'À compléter' },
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
})
const texts = new Proxy({} as Record<string, string>, {
  get: (_, key: string) =>
    (
      ({
        takenTitle: 'Votre choix n’est pas enregistré',
        takenSee: 'Voir le choix enregistré',
        lostTitle: 'Vous ne pouvez plus choisir l’entité',
        lostBody: 'Pour retrouver cet accès, écrivez à Hugues Montclar, qui gère l’équipe.',
        home: 'Revenir à l’accueil',
        failed: 'Votre choix n’a pas pu être enregistré.',
        next: 'Continuer',
        saved: '',
      }) as Record<string, string>
    )[key] ?? key,
})

const FUNDS = [
  { value: 'aif', label: 'Fonds d’investissement alternatif (FIA)', description: 'AIFM' },
  { value: 'ucits', label: 'OPCVM', description: 'OPCVM' },
  { value: 'other', label: 'Autre fonds', description: 'Autre' },
]

function mount(
  mode: 'choose' | 'chosen' = 'choose',
  chosen: string | null = null,
  entities: VehicleChoice[] = [
    card('h-sas', 'Corbélie Participations SAS'),
    card('h-sc', 'SC Montclar'),
  ],
) {
  if (!root) {
    document.body.innerHTML = '<div class="iv-app"></div>'
    root = createRoot(document.body.lastElementChild as HTMLElement)
  }
  act(() =>
    root?.render(
      <VehicleStep
        id="s-1"
        mode={mode}
        who={{ who: 'me', children: '1 entité à choisir' }}
        phases={[] as never}
        at={0}
        entities={entities}
        chosen={chosen}
        kinds={[
          { value: 'holding', label: 'Holding' },
          { value: 'investment_fund', label: 'Fonds d’investissement' },
        ]}
        funds={FUNDS}
        next="/"
        texts={texts as never}
        locale="fr"
      />,
    ),
  )
}
const plain = (node: Element | null | undefined) => node?.textContent?.trim()
const button = (name: string) =>
  [...document.querySelectorAll<HTMLButtonElement>('button, a')].find((b) => plain(b) === name)
const next = () => button('Continuer') as HTMLButtonElement
const checked = () =>
  document.querySelector<HTMLInputElement>('input[type="radio"]:checked')?.value ?? null
async function choose(refusal: Chosen) {
  answer.next = refusal
  // The reader picks the second entity, then « Continuer ».
  act(() => document.querySelector<HTMLInputElement>('input[value="h-sc"]')?.click())
  await act(async () => next().click())
}
const disabled = (b: HTMLButtonElement) => b.disabled || b.getAttribute('aria-disabled') === 'true'

describe('INV-60, the choice refused', () => {
  it('says who chose first, keeps the choice shown, and reloads on request', async () => {
    mount()
    await choose({
      ok: false,
      why: 'taken',
      body: 'Lionel Faverolle a choisi SC Montclar à 09:52, juste avant vous.',
    })
    const alert = document.querySelector('.iv-banner--error[role="alert"]')
    expect(plain(alert?.querySelector('b'))).toBe('Votre choix n’est pas enregistré')
    expect(alert?.textContent?.includes('Lionel Faverolle a choisi SC Montclar')).toBe(true)
    expect(document.activeElement === alert?.parentElement && alert !== null).toBe(true)
    // Above the action bar, after the step's content.
    const foot = document.querySelector('.iv-journey__foot')
    const risk = document.querySelector('.inv-tunnel-risk')
    const follows = (a: Node | null, b: Node | null) =>
      Boolean(a && b && a.compareDocumentPosition(b) & Node.DOCUMENT_POSITION_FOLLOWING)
    expect(follows(risk, alert)).toBe(true)
    expect(
      Boolean(
        alert && foot && alert.compareDocumentPosition(foot) & Node.DOCUMENT_POSITION_FOLLOWING,
      ),
    ).toBe(true)
    expect(checked()).toBe('h-sc')
    expect(disabled(next())).toBe(true)
    expect(push).not.toHaveBeenCalled()
    act(() => button('Voir le choix enregistré')?.click())
    expect(refresh).toHaveBeenCalledTimes(1)
    expect(document.querySelector('.iv-banner--error')).toBeNull()
  })

  it('says the right was lost, with who to write to and the way home', async () => {
    mount()
    await choose({ ok: false, why: 'lost' })
    const alert = document.querySelector('.iv-banner--error[role="alert"]')
    expect(plain(alert?.querySelector('b'))).toBe('Vous ne pouvez plus choisir l’entité')
    expect(alert?.textContent?.includes('écrivez à Hugues Montclar, qui gère l’équipe.')).toBe(true)
    expect(alert?.querySelector('a.iv-button--secondary')?.getAttribute('href')).toBe('/')
    expect(document.activeElement === alert?.parentElement && alert !== null).toBe(true)
    expect(checked()).toBe('h-sc')
    expect(disabled(next())).toBe(true)
  })

  it('lets the reader try again after any other refusal', async () => {
    mount()
    await choose({ ok: false, why: 'failed' })
    expect(plain(document.querySelector('.iv-banner--error'))).toBe(
      'Votre choix n’a pas pu être enregistré.',
    )
    expect(disabled(next())).toBe(false)
  })

  it('shows the choice as saved once reloaded, not the reader’s pick', async () => {
    mount()
    await choose({ ok: false, why: 'taken', body: 'Lionel Faverolle a choisi …' })
    expect(checked()).toBe('h-sc')
    // « Voir le choix enregistré »: the page read again, the same step given the saved choice.
    act(() => button('Voir le choix enregistré')?.click())
    mount('chosen', 'h-sas')
    expect(checked()).toBe('h-sas')
  })

  it('goes on once saved', async () => {
    mount()
    await choose({ ok: true })
    expect(push).toHaveBeenCalledWith('/')
    expect(document.querySelector('.iv-banner--error')).toBeNull()
  })
})

describe('INV-60, « Quel type de fonds ? » (D1 v278, #790 point 5)', () => {
  const fund = { ...card('h-fund', 'Fonds Corbélie Croissance I'), kind: 'investment_fund' }
  it('asks it of a fund only, and brings an unanswered « Continuer » back to it', async () => {
    vi.mocked(chooseAction).mockClear()
    mount('choose', null, [card('h-sas', 'Corbélie Participations SAS')])
    expect(document.querySelector('input[name^="fundType"]')).toBeNull()
    act(() => root?.unmount())
    root = undefined
    mount('choose', null, [fund])
    const radios = [...document.querySelectorAll<HTMLInputElement>('input[name^="fundType"]')]
    expect(radios.map((r) => r.value)).toEqual(['aif', 'ucits', 'other'])
    expect(document.body.textContent?.includes('fundLegend')).toBe(true)
    await act(async () => next().click())
    expect(vi.mocked(chooseAction)).not.toHaveBeenCalled()
    expect(document.activeElement === radios[0]).toBe(true)
    answer.next = { ok: true }
    act(() => radios[1]?.click())
    await act(async () => next().click())
    expect(vi.mocked(chooseAction)).toHaveBeenCalledWith(
      's-1',
      'h-fund',
      'investment_fund',
      'ucits',
    )
  })
  it('reads an AIF declared on its line, to be checked by 1vest', () => {
    mount('chosen', 'h-fund', [
      {
        ...fund,
        asked: false,
        declared: 'investment_fund',
        fundType: 'aif',
        fundLine: {
          label: 'Fonds d’investissement alternatif (FIA)',
          mark: 'Déclarée par vous, à vérifier par 1vest à la revue du dossier',
        },
      },
    ])
    const dd = [...document.querySelectorAll('dd')].map((d) => d.textContent)
    expect(dd).toContain(
      'Fonds d’investissement alternatif (FIA)Déclarée par vous, à vérifier par 1vest à la revue du dossier',
    )
    expect(document.querySelector('input[name^="fundType"]')).toBeNull()
  })
})
