// @vitest-environment happy-dom
// PAR-60 « Équipe » (D2 v144 « PAR-60 · États », v145 « PAR-60 · Équipe, états »): « Retirer »
// off with its reason, the removal held until every household has a referent, a member with no
// household removed after a confirmation, the last head's refusal, an invitation cancelled after
// its confirmation, and the adviser's read-only team.
import { act, type ReactNode } from 'react'
import { createRoot, type Root } from 'react-dom/client'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import type { FirmHouseholds, FirmView } from '../lib/core'

const actions = vi.hoisted(() => ({
  assignReferents: vi.fn(),
  householdsOf: vi.fn(),
  inviteAdviser: vi.fn(),
  manageInvitation: vi.fn(),
  removeMember: vi.fn(),
  saveFirmField: vi.fn(),
}))
vi.mock('../app/(espace)/cabinet/actions', () => actions)
vi.mock('next/navigation', () => ({ usePathname: () => '/cabinet' }))

const { Team } = await import('./firm')

declare global {
  var IS_REACT_ACT_ENVIRONMENT: boolean
}
globalThis.IS_REACT_ACT_ENVIRONMENT = true

let root: Root | undefined
beforeEach(() => {
  for (const f of Object.values(actions)) f.mockReset()
})
afterEach(() => {
  act(() => root?.unmount())
  root = undefined
  document.body.innerHTML = ''
})
function show(node: ReactNode) {
  const host = document.createElement('div')
  host.className = 'iv-app'
  document.body.append(host)
  root = createRoot(host)
  act(() => root?.render(node))
}
const settle = () => act(async () => await new Promise((r) => setTimeout(r, 0)))
const buttons = (name: string) =>
  [...document.querySelectorAll('button')].filter((b) => b.textContent?.trim() === name)
const inTable = (name: string) =>
  buttons(name).filter((b) => b.closest('.par-firm__table')) as HTMLButtonElement[]
const dialog = () => document.querySelector('[role="dialog"], [role="alertdialog"]')

const NF = '00000000-0000-4000-8000-00000000000a'
const JA = '00000000-0000-4000-8000-00000000000b'
const AV = '00000000-0000-4000-8000-00000000000c'
const member = (
  userId: string,
  name: string,
  role: 'adviser' | 'firm_admin',
  households: number,
  extra = {},
) => ({
  userId,
  name,
  email: `${name.split(' ')[0]?.toLowerCase()}@cabinet.example`,
  role,
  households,
  me: false,
  demoProfile: false,
  ...extra,
})
const firm = (over: Partial<FirmView> = {}): FirmView => ({
  id: 'firm',
  legalName: 'Hélianthe Patrimoine',
  registrationNumber: '999 000 001',
  role: 'firm_admin',
  agreement: null,
  regulatory: { status: null, number: null, association: null },
  contact: { address: null, phone: null, website: null },
  brand: { logo: null, accent: null, prepared: false },
  city: null,
  team: [
    member(NF, 'Nadia Ferrand', 'firm_admin', 5, { me: true, demoProfile: true }),
    member(JA, 'Julien Abadie', 'adviser', 8, { demoProfile: true }),
    member(AV, 'Aurèle Vintrac', 'adviser', 2),
  ],
  invitations: [],
  unassigned: [],
  billing: null,
  ...over,
})
const genders = { [NF]: 'f' as const, [JA]: 'm' as const }
const HOUSEHOLDS: FirmHouseholds = {
  member: { userId: AV, name: 'Aurèle Vintrac', role: 'adviser', demoProfile: false },
  households: [
    { holderId: 'h1', name: 'Camille Vasseur', type: 'person', action: null },
    {
      holderId: 'h2',
      name: 'Léonie Barthès',
      type: 'person',
      action: { kind: 'file', status: 'draft' },
    },
  ],
  candidates: [
    { userId: NF, name: 'Nadia Ferrand', role: 'firm_admin' },
    { userId: JA, name: 'Julien Abadie', role: 'adviser' },
  ],
}

describe('PAR-60 « Équipe »', () => {
  it('keeps « Retirer » off for the only head and a demo profile, each with its reason', () => {
    show(<Team firm={firm()} genders={genders} locale="fr" />)
    const [nadia, julien, aurele] = inTable('Retirer')
    expect(nadia?.getAttribute('aria-disabled')).toBe('true')
    expect(
      document.getElementById(nadia?.getAttribute('aria-describedby') ?? '')?.textContent,
    ).toBe('Seule dirigeante du cabinet')
    expect(julien?.getAttribute('aria-disabled')).toBe('true')
    expect(
      document.getElementById(julien?.getAttribute('aria-describedby') ?? '')?.textContent,
    ).toBe('Profil de démonstration')
    expect(aurele?.getAttribute('aria-disabled')).toBe(null)
    act(() => nadia?.click())
    expect(dialog()).toBe(null)
    // At phone width, one's own row does not say « Profil de démonstration » (v145, 2 d).
    const metas = [...document.querySelectorAll('.par-firm__list li')].map((li) => li.textContent)
    expect(metas[0]?.includes('profil de démonstration')).toBe(false)
    expect(metas[1]?.includes('profil de démonstration')).toBe(true)
  })

  it('removes a member only once each household has a referent', async () => {
    actions.householdsOf.mockResolvedValue(HOUSEHOLDS)
    actions.removeMember.mockResolvedValue({ ok: true })
    show(<Team firm={firm()} genders={genders} locale="fr" />)
    act(() => inTable('Retirer')[2]?.click())
    await settle()
    expect(actions.householdsOf).toHaveBeenCalledWith(AV)
    const submit = buttons('Retirer du cabinet')[0] as HTMLButtonElement
    expect(submit.getAttribute('aria-disabled')).toBe('true')
    act(() => submit.click())
    expect(actions.removeMember).not.toHaveBeenCalled()
    expect(document.body.textContent?.includes('2 restent sans conseiller référent.')).toBe(true)
    // « Réattribuer tous ses foyers à » Nadia, then « Appliquer à tous ».
    const all = document.querySelector('.par-firm__all [role="combobox"]') as HTMLElement
    act(() => all.click())
    act(() => (document.querySelector('[role="option"]') as HTMLElement).click())
    act(() => buttons('Appliquer à tous')[0]?.click())
    expect(document.body.textContent?.includes('Chaque foyer a un conseiller référent.')).toBe(true)
    expect(submit.getAttribute('aria-disabled')).toBe(null)
    act(() => submit.click())
    await settle()
    expect(actions.removeMember).toHaveBeenCalledWith(AV, { h1: NF, h2: NF })
    expect(document.body.textContent?.includes('Aurèle Vintrac a été retiré du cabinet.')).toBe(
      true,
    )
  })

  it('asks before removing a member who follows no household, and says when the firm keeps its head', async () => {
    actions.removeMember.mockResolvedValue({ ok: false, error: 'last_head' })
    const team = firm().team.map((m) => (m.userId === AV ? { ...m, households: 0 } : m))
    show(<Team firm={firm({ team })} genders={genders} locale="fr" />)
    actions.householdsOf.mockResolvedValue({ ...HOUSEHOLDS, households: [] })
    act(() => inTable('Retirer')[2]?.click())
    await settle()
    expect(actions.householdsOf).toHaveBeenCalledWith(AV)
    expect(dialog()?.textContent?.includes('Retirer Aurèle Vintrac du cabinet ?')).toBe(true)
    act(() => buttons('Retirer du cabinet')[0]?.click())
    await settle()
    expect(actions.removeMember).toHaveBeenCalledWith(AV, {})
    expect(dialog()?.textContent?.includes('Impossible de retirer ce compte')).toBe(true)
  })

  it('opens the panel for a member whose only client is a company, counted as « 0 » persons', async () => {
    const team = firm().team.map((m) => (m.userId === AV ? { ...m, households: 0 } : m))
    show(<Team firm={firm({ team })} genders={genders} locale="fr" />)
    actions.householdsOf.mockResolvedValue({
      ...HOUSEHOLDS,
      households: [{ holderId: 'c1', name: 'Vintrac Conseil', type: 'legal_entity', action: null }],
    })
    act(() => inTable('Retirer')[2]?.click())
    await settle()
    expect(dialog()?.textContent?.includes('Retirer Aurèle Vintrac du cabinet ?') ?? false).toBe(
      false,
    )
    expect(document.body.textContent?.includes('Vintrac Conseil')).toBe(true)
    expect(document.body.textContent?.includes('1 reste sans conseiller référent.')).toBe(true)
  })

  it('lists an invitation with its date, and cancels it after its confirmation', async () => {
    actions.manageInvitation.mockResolvedValue({ ok: true })
    const invitation = {
      id: '00000000-0000-4000-8000-0000000000b1',
      name: 'Maxence Orly',
      email: 'm.orly@cabinet.example',
      role: 'adviser' as const,
      sentAt: '2026-12-01T08:30:00.000Z',
    }
    show(<Team firm={firm({ invitations: [invitation] })} genders={genders} locale="fr" />)
    expect(document.body.textContent?.includes('3 personnes · 1 invitation en attente')).toBe(true)
    expect(document.body.textContent?.includes('Invitation envoyée le 01/12/2026')).toBe(true)
    act(() => inTable('Annuler l’invitation')[0]?.click())
    expect(actions.manageInvitation).not.toHaveBeenCalled()
    const confirm = buttons('Annuler l’invitation').find((b) => b.closest('[role="alertdialog"]'))
    act(() => confirm?.click())
    await settle()
    expect(actions.manageInvitation).toHaveBeenCalledWith(invitation.id, 'revoke')
    expect(document.body.textContent?.includes('Invitation annulée.')).toBe(true)
  })

  it('shows an adviser the team without actions, invitations or the foot', () => {
    show(
      <Team
        firm={firm({
          role: 'adviser',
          unassigned: [{ holderId: 'h9', name: 'Rémi Castagnet', since: null }],
        })}
        genders={genders}
        locale="fr"
      />,
    )
    expect(buttons('Retirer').length).toBe(0)
    expect(buttons('Inviter un conseiller').length).toBe(0)
    expect(document.querySelector('.iv-box__foot')).toBe(null)
  })

  it('offers the head « Choisir son conseiller » for a household with no referent', async () => {
    actions.householdsOf.mockResolvedValue({
      ...HOUSEHOLDS,
      member: null,
      households: [{ ...HOUSEHOLDS.households[0], since: '2026-11-18T10:00:00.000Z' }],
    } as FirmHouseholds)
    actions.assignReferents.mockResolvedValue({ ok: true })
    show(
      <Team
        firm={firm({
          unassigned: [
            { holderId: 'h1', name: 'Camille Vasseur', since: '2026-11-18T10:00:00.000Z' },
          ],
        })}
        genders={genders}
        locale="fr"
      />,
    )
    expect(
      document.body.textContent?.includes(
        '1 foyer sans conseiller référent depuis le départ d’un conseiller, le 18/11/2026 : Camille Vasseur.',
      ),
    ).toBe(true)
    act(() => buttons('Choisir son conseiller')[0]?.click())
    await settle()
    expect(actions.householdsOf).toHaveBeenCalledWith(null)
    // « Sans référent depuis », and the first adviser proposed (D2 v145, state 4).
    expect(
      document.querySelector('.par-firm__referents')?.textContent?.includes('18/11/2026'),
    ).toBe(true)
    act(() => buttons('Enregistrer')[0]?.click())
    await settle()
    expect(actions.assignReferents).toHaveBeenCalledWith({ h1: NF })
    expect(
      document.body.textContent?.includes(
        'Nadia Ferrand est maintenant la conseillère référente de Camille Vasseur.',
      ),
    ).toBe(true)
  })
})
