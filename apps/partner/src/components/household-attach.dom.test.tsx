// @vitest-environment happy-dom
// « Rattacher à un foyer » (D2 v150 states 3 to 6): the household to join among the firm's, its
// name when it was a household of one, its main contact, what changes, then the message.
import { act } from 'react'
import { createRoot, type Root } from 'react-dom/client'
import { afterEach, describe, expect, it, vi } from 'vitest'
import { attachProps } from '../lib/attach'
import type { FirmHousehold, HouseholdFile } from '../lib/core'

const attach = vi.hoisted(() => vi.fn())
const refresh = vi.hoisted(() => vi.fn())
vi.mock('next/navigation', () => ({
  useRouter: () => ({ push: vi.fn(), replace: vi.fn(), refresh }),
}))
vi.mock('../app/(espace)/clients/foyers/actions', () => ({ attachToHousehold: attach }))

const { AttachDialog } = await import('./household-attach')

declare global {
  var IS_REACT_ACT_ENVIRONMENT: boolean
}
globalThis.IS_REACT_ACT_ENVIRONMENT = true

const MARGAUX = '00000000-0000-4000-8000-000000000011'
const THIBAULT = '00000000-0000-4000-8000-000000000012'
const CURRENT = {
  id: 'h-margaux',
  name: null,
  referent: { id: 'u-paul', name: 'Paul Arnaud' },
  members: [
    {
      personId: MARGAUX,
      name: 'Margaux Delorme',
      civility: 'Mme',
      mainContact: true,
      signs: [{ holderId: 'h-dc', name: 'Delorme Conseil', type: 'legal_representative' }],
      owns: [],
    },
  ],
  subscribers: [
    { holderId: 'h-dc', type: 'legal_entity', name: 'Delorme Conseil', legalForm: 'SARL' },
    // A company she does not sign for: the last member of her household takes it all the same.
    { holderId: 'h-dp', type: 'legal_entity', name: 'Delorme Patrimoine', legalForm: 'SAS' },
  ],
  review: { year: 2026, rows: [{ personId: MARGAUX, reviewedOn: '2026-05-12' }] },
} as unknown as HouseholdFile
const HOUSEHOLDS: FirmHousehold[] = [
  CURRENT as unknown as FirmHousehold,
  {
    id: 'h-lescure',
    name: null,
    clients: [{ personId: THIBAULT, firstNames: 'Thibault', lastName: 'Lescure', civility: 'M.' }],
    referent: { id: 'u-nadia', name: 'Nadia Ferrand' },
  },
  { id: 'h-empty', name: 'Foyer vide', clients: [], referent: null },
]
const props = () =>
  attachProps({
    person: { personId: MARGAUX, name: 'Margaux Delorme', gender: 'f' },
    current: CURRENT,
    households: HOUSEHOLDS.filter((h) => h.id !== 'h-margaux'),
    genderOf: (id) => (id === 'u-nadia' ? 'f' : 'm'),
    locale: 'fr',
    day: (iso) => iso.split('-').reverse().join('/'),
  })

let root: Root | undefined
afterEach(() => {
  act(() => root?.unmount())
  root = undefined
  document.body.innerHTML = ''
  attach.mockReset()
})
function render() {
  document.body.innerHTML = '<div class="iv-app"></div>'
  root = createRoot(document.body.lastElementChild as HTMLElement)
  act(() => root?.render(<AttachDialog attach={props()} open onClose={() => {}} locale="fr" />))
}
const text = () => (document.body.textContent ?? '').replace(/\s/g, ' ')
const button = (name: string) =>
  [...document.querySelectorAll('button')].find((b) => b.textContent?.trim() === name)
function choose(label: string) {
  const field = document.querySelector<HTMLInputElement>('input[role="combobox"]')
  act(() => {
    field?.focus()
    field?.dispatchEvent(new KeyboardEvent('keydown', { key: 'ArrowDown', bubbles: true }))
  })
  const option = [...document.querySelectorAll('[role="option"]')].find((o) =>
    o.textContent?.includes(label),
  )
  act(() => option?.dispatchEvent(new MouseEvent('mousedown', { bubbles: true })))
}

describe('« Rattacher à un foyer » (D2 v150 states 3 to 6)', () => {
  it('lists the firm’s households with clients only, and asks for one before calling core', async () => {
    render()
    expect(
      text().includes("Elle forme aujourd'hui un foyer à elle seule, suivi par Paul Arnaud."),
    ).toBe(true)
    await act(async () => button('Rattacher au foyer')?.click())
    expect(attach).not.toHaveBeenCalled()
    expect(text().includes('Choisissez le foyer à rejoindre.')).toBe(true)
    expect(props().targets.map((t) => t.id)).toEqual(['h-lescure'])
  })

  it('names a household of one, says what changes, and attaches with its name', async () => {
    attach.mockResolvedValue({ ok: true })
    render()
    choose('Thibault Lescure')
    const name = document.querySelector<HTMLInputElement>('input:not([role]):not([type])')
    expect(name?.value).toBe('Foyer Lescure')
    const t = text()
    expect(t.includes('Thibault Lescure était seul : le foyer prend un nom, modifiable.')).toBe(
      true,
    )
    // Her company goes with her, as when leaving (D2 v150 state 8).
    expect(
      t.includes(
        'Delorme Conseil SARL la suit : elle en est la seule personne liée dans le foyer (gérante).',
      ),
    ).toBe(true)
    expect(
      t.includes('Delorme Patrimoine SAS la suit : elle était la seule personne de son foyer.'),
    ).toBe(true)
    expect(
      t.includes(
        'Conseiller référent : celui du foyer, Nadia Ferrand. Elle remplace Paul Arnaud pour Margaux Delorme ; Paul Arnaud garde ses autres foyers.',
      ),
    ).toBe(true)
    expect(
      t.includes(
        "Revue annuelle 2026 : la sienne, du 12/05/2026, reste la sienne ; dans l'attestation, elle passe sur la ligne du foyer Lescure.",
      ),
    ).toBe(true)
    // Thibault stays the main contact unless another is chosen.
    const radios = [...document.querySelectorAll<HTMLInputElement>('input[type="radio"]')]
    expect(radios.map((r) => r.checked)).toEqual([true, false])
    await act(async () => button('Rattacher au foyer')?.click())
    expect(attach.mock.calls[0]?.[0]).toEqual({
      householdId: 'h-lescure',
      personId: MARGAUX,
      name: 'Foyer Lescure',
      mainContactPersonId: THIBAULT,
    })
    expect(text().includes('Margaux Delorme est rattachée au foyer Lescure.')).toBe(true)
    expect(refresh).toHaveBeenCalled()
  })
})
