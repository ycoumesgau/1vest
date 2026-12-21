// INV-43 in a DOM (happy-dom): every answer saved whole a moment after the last change, what a
// status or an origin opens and drops, and « Continuer », which saves what waits before it goes.

import { act } from 'react'
import { createRoot, type Root } from 'react-dom/client'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import type { JourneyTexts } from '../journey'
import { type Band, Situation, type SituationTexts } from './situation'
import { BLOCK_SAVED_EVENT, SAVE_DELAY, type Save } from './use-block'

declare global {
  var IS_REACT_ACT_ENVIRONMENT: boolean
}
globalThis.IS_REACT_ACT_ENVIRONMENT = true

const push = vi.fn()
vi.mock('next/navigation', () => ({ useRouter: () => ({ push, refresh: vi.fn() }) }))
vi.mock('@1vest/places/professions', () => ({
  PROFESSIONS_FR: [{ masculine: 'Chef de projet', feminine: 'Cheffe de projet' }],
  PROFESSIONS_EN: ['Project manager'],
}))

let root: Root | undefined
beforeEach(() => {
  push.mockClear()
  vi.useFakeTimers()
})
afterEach(() => {
  act(() => root?.unmount())
  root = undefined
  document.body.innerHTML = ''
  vi.useRealTimers()
})

const JOURNEY: JourneyTexts = {
  railTitle: 'Votre souscription',
  railLabel: 'Étapes du parcours',
  later: 'Reprendre plus tard',
  mobile: 'Continuer sur mobile',
  next: 'Continuer',
  handoverTitle: 'Sur votre téléphone',
  handoverBody: 'Scannez ce code.',
  close: 'Fermer',
}
const TEXTS: SituationTexts = {
  title: 'Situation professionnelle et financière',
  lead: 'Quelques questions.',
  activity: 'Votre activité',
  status: 'Situation professionnelle',
  profession: 'Profession (ou dernière profession)',
  professionHelp: 'Tapez le début du métier.',
  sector: 'Secteur d’activité',
  sectorHelp: 'Celui de votre employeur.',
  sectorHelpOwn: 'Celui de votre entreprise.',
  company: 'Entreprise',
  companyPlaceholder: 'Nom de la société',
  companyHelp: 'La société que vous dirigez.',
  other: 'Précisez l’autre origine',
  originTitle: 'Origine de votre patrimoine',
  origin: 'D’où vient principalement votre patrimoine ?',
  originHelp: 'Plusieurs réponses possibles.',
  legal: 'Nous avons l’obligation légale…',
  money: 'Vos revenus et votre patrimoine',
  reuse: 'Vos réponses servent aussi…',
}
const BANDS: Band[] = [
  {
    field: 'incomeBand',
    legend: 'Revenus annuels du foyer',
    help: 'Avant impôts.',
    options: [
      { value: 'under_25k', label: 'Moins de 25 000 €' },
      { value: '25k_to_50k', label: 'De 25 000 à 50 000 €' },
    ],
  },
]

function mount(
  save: Save,
  initial: Record<string, unknown> = {},
  more: Partial<Parameters<typeof Situation>[0]> = {},
) {
  document.body.innerHTML = '<div></div>'
  root = createRoot(document.body.lastElementChild as HTMLElement)
  act(() =>
    root?.render(
      <Situation
        steps={[{ label: 'Situation', state: 'current' }]}
        next="/dossier/residence-fiscale"
        initial={initial}
        savedAt={null}
        save={save}
        statuses={[
          { value: 'employee', label: 'Salariée' },
          { value: 'executive', label: 'Dirigeante d’entreprise' },
          { value: 'student', label: 'Étudiante' },
        ]}
        sectors={[{ value: 'naf_j', label: 'Information et communication' }]}
        origins={[
          { value: 'savings', label: 'Épargne' },
          { value: 'other', label: 'Autre' },
        ]}
        bands={BANDS}
        feminine
        texts={TEXTS}
        journey={JOURNEY}
        locale="fr"
        {...more}
      />,
    ),
  )
}

const labelled = (text: string) =>
  [...document.querySelectorAll('label.iv-check')]
    .find((l) => l.textContent === text)
    ?.querySelector('input') as HTMLInputElement
const click = (el: HTMLElement) => act(() => el.click())
const wait = async (ms: number) => {
  await act(async () => {
    vi.advanceTimersByTime(ms)
  })
}
const saved = (at = '2026-11-30T10:54:00.000Z') =>
  vi.fn<Save>(async () => ({ ok: true as const, at }))
const fieldOf = (id: string) => document.getElementById(id) as HTMLInputElement | null

describe('INV-43 Situation (D1 `Situation`, `SituationAutre`)', () => {
  it('saves the whole block once, a moment after the last answer', async () => {
    const save = saved()
    mount(save, { profession: 'Cheffe de projet' })
    click(labelled('Salariée'))
    click(labelled('Moins de 25 000 €'))
    await wait(SAVE_DELAY - 1)
    expect(save).not.toHaveBeenCalled()
    await wait(1)
    expect(save).toHaveBeenCalledTimes(1)
    expect(save).toHaveBeenLastCalledWith({
      profession: 'Cheffe de projet',
      professionalStatus: 'employee',
      incomeBand: 'under_25k',
    })
    // Written in Paris time, as the server's pages write it.
    expect(document.querySelector('.iv-save--done')?.textContent).toContain('11:54')
  })

  it('opens « Entreprise » for a director only, and drops it, with the sector, for a student', async () => {
    const save = saved()
    mount(save, { sector: 'naf_j' })
    expect(fieldOf('inv-sit-company')).toBeNull()
    click(labelled('Dirigeante d’entreprise'))
    expect(fieldOf('inv-sit-company')?.placeholder).toBe('Nom de la société')
    expect(document.getElementById('inv-sit-sector-help')?.textContent).toBe(
      'Celui de votre entreprise.',
    )
    const company = fieldOf('inv-sit-company') as HTMLInputElement
    act(() => {
      Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, 'value')?.set?.call(
        company,
        'Atelier Morvan',
      )
      company.dispatchEvent(new Event('input', { bubbles: true }))
    })
    click(labelled('Étudiante'))
    expect(fieldOf('inv-sit-company')).toBeNull()
    expect(fieldOf('inv-sit-sector')).toBeNull()
    await wait(SAVE_DELAY)
    expect(save).toHaveBeenLastCalledWith({ professionalStatus: 'student' })
  })

  it('opens the detail of « Autre », and drops it once unticked', async () => {
    const save = saved()
    mount(save, { sourceOfFunds: ['savings', 'other'], sourceOfFundsDetail: 'Indemnité' })
    expect((document.getElementById('inv-sit-other') as HTMLTextAreaElement).value).toBe(
      'Indemnité',
    )
    click(labelled('Autre'))
    expect(document.getElementById('inv-sit-other')).toBeNull()
    await wait(SAVE_DELAY)
    expect(save).toHaveBeenLastCalledWith({ sourceOfFunds: ['savings'] })
  })

  it('« Continuer » saves what waits, then goes on; a failed save stays, with « Réessayer »', async () => {
    const failing = vi.fn<Save>(async () => ({ ok: false as const, status: 503 }))
    mount(failing)
    click(labelled('Salariée'))
    const next = [...document.querySelectorAll('button, a')].find(
      (b) => b.textContent === 'Continuer',
    ) as HTMLElement
    await act(async () => next.click())
    expect(failing).toHaveBeenCalledTimes(1)
    expect(push).not.toHaveBeenCalled()
    expect(document.querySelector('.iv-save--error')).not.toBeNull()

    const save = saved()
    act(() => root?.unmount())
    mount(save)
    click(labelled('Salariée'))
    const go = [...document.querySelectorAll('button, a')].find(
      (b) => b.textContent === 'Continuer',
    ) as HTMLElement
    await act(async () => go.click())
    expect(save).toHaveBeenCalledTimes(1)
    expect(push).toHaveBeenCalledWith('/dossier/residence-fiscale')
  })
})

describe('INV-43 in place in an update she opened (#974, D1 suite v16 `MiseAJourOuverte`)', () => {
  const KEPT = {
    since: '2026-11-30T09:00:00.000Z',
    at: 'Enregistré à {{time}}. Vos changements sont gardés au fil de la saisie.',
    on: 'Enregistré le {{date}}. Vos changements sont gardés au fil de la saisie.',
  }
  const inline = { steps: undefined, next: undefined, journey: undefined, inline: true }

  it('once saved in it, « Enregistré à 10 h 42. Vos changements sont gardés… » at its foot', async () => {
    vi.setSystemTime(new Date('2026-11-30T12:00:00.000Z'))
    mount(saved(), {}, { ...inline, kept: KEPT })
    // Its last save before the update opened: the kit's line, no « gardés ».
    expect(document.querySelector('.iv-confirm__done')).toBeNull()
    click(labelled('Salariée'))
    await wait(SAVE_DELAY)
    expect(document.querySelector('.iv-box__foot .iv-confirm__done')?.textContent).toBe(
      'Enregistré à 11\u00a0h\u00a054. Vos changements sont gardés au fil de la saisie.',
    )
    act(() => root?.unmount())
    vi.setSystemTime(new Date('2026-12-01T12:00:00.000Z'))
    mount(saved(), {}, { ...inline, kept: KEPT })
    click(labelled('Salariée'))
    await wait(SAVE_DELAY)
    expect(document.querySelector('.iv-confirm__done')?.textContent).toBe(
      'Enregistré le 30/11/2026. Vos changements sont gardés au fil de la saisie.',
    )
  })

  it('the review come (#1003, D1 suite v19): « Enregistrée le … : elle compte pour la revue. », its act beside', async () => {
    vi.setSystemTime(new Date('2026-11-30T12:00:00.000Z'))
    const review = {
      since: KEPT.since,
      on: 'Enregistrée le {{date}} : elle compte pour la revue.',
      act: <button type="button">Annuler mes changements</button>,
    }
    mount(saved(), {}, { ...inline, kept: review })
    click(labelled('Salariée'))
    await wait(SAVE_DELAY)
    // The day alone, even saved today: no « à 11 h 54 ».
    expect(document.querySelector('.iv-box__foot .iv-confirm__done')?.textContent).toBe(
      'Enregistrée le 30/11/2026 : elle compte pour la revue.',
    )
    expect(document.querySelector('.iv-box__foot button')?.textContent).toBe(
      'Annuler mes changements',
    )
  })

  it('tells INV-106 whether a save left a required field empty', async () => {
    const told: unknown[] = []
    const listen = (e: Event) => told.push((e as CustomEvent).detail)
    window.addEventListener(BLOCK_SAVED_EVENT, listen)
    mount(saved(), { profession: 'Cheffe de projet' }, inline)
    click(labelled('Salariée'))
    await wait(SAVE_DELAY)
    window.removeEventListener(BLOCK_SAVED_EVENT, listen)
    expect(told).toEqual([{ kind: 'wealth_and_source_of_funds', complete: false }])
  })
})
