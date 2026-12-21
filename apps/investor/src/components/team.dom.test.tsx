// INV-72 « Équipe et droits » in a DOM (happy-dom): the team as D1 v269 `Equipe` draws it, one's
// own row with its reasons (D1 suite v52 `EquipeActions` 1 b, 1 c), the read-only view (8), the
// invitation rows (5 a), the reminder before an end (9 a), « Accès terminés » (9 c), the review
// (7 a), and a change confirmed by its code in the same window (2 a, 4 a, 4 b, 3 c).

import { keys, t } from '@1vest/i18n'
import { act } from 'react'
import { createRoot, type Root } from 'react-dom/client'
import { afterEach, describe, expect, it, vi } from 'vitest'
import type { Team, TeamMemberRow } from '@/lib/team'

const actions = vi.hoisted(() => ({
  askTeamCode: vi.fn(),
  confirmTeamAct: vi.fn(),
  resendInvitation: vi.fn(),
  confirmReview: vi.fn(),
}))
vi.mock('@/app/(espace)/equipe/actions', () => actions)
const refresh = vi.hoisted(() => vi.fn())
vi.mock('next/navigation', () => ({
  useRouter: () => ({ push: vi.fn(), replace: vi.fn(), refresh }),
}))
const { TeamScreen, isoOf } = await import('./team')

declare global {
  var IS_REACT_ACT_ENVIRONMENT: boolean
}
globalThis.IS_REACT_ACT_ENVIRONMENT = true

let root: Root | undefined
afterEach(() => {
  act(() => root?.unmount())
  root = undefined
  for (const f of Object.values(actions)) f.mockReset()
  refresh.mockReset()
  document.body.innerHTML = ''
})

const TEXTS = Object.fromEntries(
  keys.filter((k) => k.startsWith('inv.team.')).map((k) => [k, t(k, 'fr')]),
)
const TODAY = '2026-12-14T09:00:00.000Z'
const GROUP = { id: 'g-1', name: 'Groupe Montclar' }
const HUGUES = 'u-hugues'

const member = (
  over: Partial<TeamMemberRow> & { grantId: string; name: string },
): TeamMemberRow => ({
  user: { id: `u-${over.grantId}`, name: over.name, email: null, personId: null },
  position: null,
  role: 'viewer',
  scope: { kind: 'holder', id: 'h-sc', name: 'SC Montclar Patrimoine', holder: null },
  since: '2025-09-01T00:00:00.000Z',
  grantedBy: { kind: 'member', name: 'Hugues Montclar' },
  changed: null,
  endsAt: null,
  outside: false,
  reaches: { holderIds: ['h-sc'], subscriptionIds: [] },
  manageable: true,
  powers: [],
  ...over,
})

const TEAM: Team = {
  group: GROUP,
  reader: { managesGroup: true, managesHolders: ['h-sc', 'h-sas'] },
  members: [
    member({
      grantId: 'g-hugues',
      name: 'Hugues Montclar',
      user: { id: HUGUES, name: 'Hugues Montclar', email: 'h@x.test', personId: null },
      role: 'team_admin',
      scope: { kind: 'client_group', id: GROUP.id, name: GROUP.name, holder: null },
      grantedBy: { kind: 'onevest' },
      since: '2025-06-12T00:00:00.000Z',
      manageable: false,
    }),
    member({ grantId: 'g-nadege', name: 'Nadège Fournel', position: 'Comptabilité' }),
    member({
      grantId: 'g-lionel',
      name: 'Lionel Faverolle',
      role: 'preparer',
      outside: true,
      scope: {
        kind: 'subscription',
        id: 's-growth',
        name: 'Scale-up Fund IV',
        holder: { id: 'h-sas', name: 'Corbélie Participations SAS' },
      },
      // Ends on 31/12/2026: 17 days from the 14th.
      endsAt: '2027-01-01T00:00:00.000Z',
    }),
  ],
  ended: [
    member({
      grantId: 'g-mathilde',
      name: 'Mathilde Roche',
      outside: true,
      endsAt: '2026-12-01T00:00:00.000Z',
    }),
  ],
  invitations: [
    {
      id: 'i-1',
      name: 'Paul Estève',
      email: 'demo+paul@x.test',
      role: 'preparer',
      scope: { kind: 'client_group', id: GROUP.id },
      outside: false,
      endsOn: null,
      state: 'open',
      sentAt: '2026-12-10T00:00:00.000Z',
      expiresAt: '2026-12-24T00:00:00.000Z',
      invitedBy: { kind: 'member', name: 'Hugues Montclar' },
    },
  ],
  entities: [
    { holderId: 'h-sc', name: 'SC Montclar Patrimoine', subscriptions: [], people: [] },
    {
      holderId: 'h-sas',
      name: 'Corbélie Participations SAS',
      subscriptions: [{ id: 's-growth', fund: 'Scale-up Fund IV', status: 'draft' }],
      people: [],
    },
  ],
  review: {
    holderId: 'h-sas',
    holderName: 'Corbélie Participations SAS',
    fileApprovedAt: '2026-12-14T08:00:00.000Z',
    updateSentAt: null,
    changes: 0,
  },
  lastReview: null,
}

function show(team: Team = TEAM, me = HUGUES, today = TODAY) {
  const host = document.createElement('div')
  document.body.append(host)
  root = createRoot(host)
  act(() =>
    root?.render(<TeamScreen team={team} me={me} today={today} texts={TEXTS} locale="fr" />),
  )
  return host
}

const text = () => document.body.textContent ?? ''
const button = (name: string) =>
  [...document.querySelectorAll('button')].find((b) => b.textContent?.trim() === name)
const flush = () => act(async () => {})

/** Opens a row's menu entry, then its window's button, as a person would; null leaves it open. */
async function codeFor(name: string, entry: string, then: string | null) {
  act(() => (document.querySelector(`[aria-label="Actions pour ${name}"]`) as HTMLElement).click())
  act(() =>
    (
      [...document.querySelectorAll('[role="menuitem"]')].find(
        (i) => i.textContent === entry,
      ) as HTMLElement
    ).click(),
  )
  if (!then) return
  await act(async () => button(then)?.click())
  const boxes = [...document.querySelectorAll<HTMLInputElement>('.iv-otp input')]
  act(() => {
    for (const [i, box] of boxes.entries()) {
      Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, 'value')?.set?.call(
        box,
        String(i + 1),
      )
      box.dispatchEvent(new Event('input', { bubbles: true }))
    }
  })
}

describe('INV-72 « Équipe et droits »', () => {
  it('lists the team, the invitation and who gave each right', () => {
    const host = show()
    const rows = host.querySelectorAll('tbody tr')
    expect(rows.length).toBe(4)
    expect(text()).toContain('Groupe Montclar. 3 personnes, 1 invitation.')
    expect(text()).toContain('Depuis le 12/06/2025, accordé par 1vest')
    expect(text()).toContain('Depuis le 01/09/2025, accordé par Hugues Montclar')
    expect(text()).toContain('Gère l’équipe')
    expect(text()).toContain('Invitation envoyée')
    expect(text()).toContain('Jusqu’au 31/12/2026')
    expect(text()).toContain('Dans 17 jours')
    expect(text()).toContain('L’accès de Lionel Faverolle prend fin le 31/12/2026')
    expect(text()).toContain('Accès terminés')
    expect(button('Accorder de nouveau')).toBeDefined()
  })

  it('keeps one’s own right out of one’s hands, and says why', () => {
    show()
    act(() =>
      (
        document.querySelector('[aria-label="Actions pour Hugues Montclar"]') as HTMLElement
      ).click(),
    )
    const items = [...document.querySelectorAll('[role="menuitem"]')]
    expect(items.map((i) => i.textContent)).toEqual([
      'Ce que vous voyez',
      'Modifier votre droitVous êtes la seule personne qui gère l’équipe.',
      'Retirer votre accèsVous êtes la seule personne qui gère l’équipe.',
    ])
    expect(items[1]?.getAttribute('aria-disabled')).toBe('true')
  })

  it('shows a reader the team, the person who manages it, and nothing to change', () => {
    const reader: Team = {
      ...TEAM,
      reader: { managesGroup: false, managesHolders: [] },
      invitations: [],
      ended: [],
      review: null,
    }
    show(reader, 'u-g-nadege')
    expect(text()).toContain('Vous consultez l’équipe')
    expect(text()).toContain('demandez-le à Hugues Montclar, qui gère l’équipe')
    expect(document.querySelector('[aria-label^="Actions pour"]')).toBeNull()
    expect(text()).not.toContain('Inviter une personne')
    expect(text()).not.toContain('Dans 17 jours')
  })

  it('confirms the review of access', async () => {
    actions.confirmReview.mockResolvedValue({ ok: true, at: '2026-12-14T09:42:00.000Z' })
    show()
    expect(text()).toContain('Le dossier de Corbélie Participations SAS a été revu le 14/12/2026.')
    await act(async () => button('Tout est exact')?.click())
    expect(actions.confirmReview).toHaveBeenCalledWith('g-1')
    expect(text()).toContain('Faite')
    expect(text()).toContain('Vous avez confirmé la liste le 14/12/2026 à 10:42')
  })

  it('says the update the review follows (D1 suite v52 12 d)', () => {
    show({
      ...TEAM,
      review: {
        ...(TEAM.review as NonNullable<Team['review']>),
        holderName: 'SC Montclar Patrimoine',
        fileApprovedAt: null,
        updateSentAt: '2026-12-14T10:00:00.000Z',
      },
    })
    expect(text()).toContain('Le dossier de SC Montclar Patrimoine a été mis à jour le 14/12/2026.')
  })

  it('changes a right with the code sent for it, and says a wrong code', async () => {
    actions.askTeamCode.mockResolvedValue({ ok: true, to: 'h•••••@x.test', at: TODAY })
    actions.confirmTeamAct.mockResolvedValueOnce({
      ok: false,
      refusal: { kind: 'code', reason: 'invalid' },
    })
    actions.confirmTeamAct.mockResolvedValueOnce({ ok: true })
    show()
    act(() =>
      (document.querySelector('[aria-label="Actions pour Nadège Fournel"]') as HTMLElement).click(),
    )
    act(() =>
      (
        [...document.querySelectorAll('[role="menuitem"]')].find(
          (i) => i.textContent === 'Modifier le droit',
        ) as HTMLElement
      ).click(),
    )
    expect(text()).toContain('Modifier le droit de Nadège Fournel')
    await act(async () => button('Continuer')?.click())
    expect(actions.askTeamCode).toHaveBeenCalledWith('g-1', {
      act: 'change',
      grantId: 'g-nadege',
      to: { role: 'viewer', holderId: 'h-sc', endsOn: null },
    })
    expect(text()).toContain('Confirmer le changement')
    expect(text()).toContain('Code envoyé à h•••••@x.test, valable 10 minutes. Trois essais.')
    const boxes = [...document.querySelectorAll<HTMLInputElement>('.iv-otp input')]
    act(() => {
      for (const [i, box] of boxes.entries()) {
        const set = Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, 'value')?.set
        set?.call(box, String(i + 1))
        box.dispatchEvent(new Event('input', { bubbles: true }))
      }
    })
    await act(async () => button('Confirmer le changement')?.click())
    await flush()
    expect(text()).toContain('Code incorrect. Il vous reste 2 essais.')
  })

  it('says when the list changed under the window', async () => {
    actions.askTeamCode.mockResolvedValue({ ok: false, refusal: { kind: 'changed' } })
    show()
    act(() =>
      (document.querySelector('[aria-label="Actions pour Nadège Fournel"]') as HTMLElement).click(),
    )
    act(() =>
      (
        [...document.querySelectorAll('[role="menuitem"]')].find(
          (i) => i.textContent === 'Retirer l’accès',
        ) as HTMLElement
      ).click(),
    )
    expect(text()).toContain(
      'Nadège Fournel ne verra plus SC Montclar Patrimoine dès la confirmation.',
    )
    const remove = [...document.querySelectorAll('.iv-dialog button')].find(
      (b) => b.textContent === 'Retirer l’accès',
    ) as HTMLElement
    await act(async () => remove.click())
    expect(text()).toContain('Ce changement n’a pas été fait')
  })

  it('says each state of the code after « Confirmer »: expired, three wrong, the last manager, another refusal', async () => {
    const cases: [unknown, string][] = [
      [{ kind: 'code', reason: 'expired' }, 'Ce code n’est plus valable'],
      [{ kind: 'code', reason: 'attempts' }, 'Trois codes incorrects'],
      [
        { kind: 'field', field: 'grant', reason: 'last_team_admin' },
        'L’équipe doit garder au moins une personne qui la gère.',
      ],
      [{ kind: 'changed' }, 'La liste a changé'],
      [
        { kind: 'field', field: 'endsOn', reason: 'in_the_past' },
        'Choisissez une date après aujourd’hui, le 14/12/2026.',
      ],
    ]
    for (const [refusal, words] of cases) {
      actions.askTeamCode.mockResolvedValue({ ok: true, to: 'h•••••@x.test', at: TODAY })
      actions.confirmTeamAct.mockResolvedValueOnce({ ok: false, refusal })
      show()
      await codeFor('Nadège Fournel', 'Modifier le droit', 'Continuer')
      await act(async () => button('Confirmer le changement')?.click())
      await flush()
      expect(text()).toContain(words)
      act(() => root?.unmount())
      root = undefined
      document.body.innerHTML = ''
    }
  })

  it('reloads the list when « Fermer » closes a refusal', async () => {
    actions.askTeamCode.mockResolvedValue({ ok: false, refusal: { kind: 'changed' } })
    show()
    await codeFor('Nadège Fournel', 'Retirer l’accès', null)
    const remove = [...document.querySelectorAll('.iv-dialog button')].find(
      (b) => b.textContent === 'Retirer l’accès',
    ) as HTMLElement
    await act(async () => remove.click())
    await act(async () => button('Fermer')?.click())
    expect(refresh).toHaveBeenCalled()
  })

  it('says too many codes when core counts too many', async () => {
    actions.askTeamCode.mockResolvedValue({ ok: false, refusal: { kind: 'too_many' } })
    show()
    await codeFor('Nadège Fournel', 'Modifier le droit', 'Continuer')
    expect(text()).toContain('Trop de codes demandés')
  })

  it('offers no change on a row core does not let the reader manage', () => {
    const team: Team = {
      ...TEAM,
      members: TEAM.members.map((m) =>
        m.grantId === 'g-nadege' ? { ...m, manageable: false } : m,
      ),
    }
    show(team)
    act(() =>
      (document.querySelector('[aria-label="Actions pour Nadège Fournel"]') as HTMLElement).click(),
    )
    expect([...document.querySelectorAll('[role="menuitem"]')].map((i) => i.textContent)).toEqual([
      'Que voit Nadège Fournel ?',
    ])
  })

  it('refuses one’s own address before any call', async () => {
    show()
    const field = (label: string) =>
      [...document.querySelectorAll('label')].find((l) => l.textContent?.startsWith(label))
        ?.control as HTMLInputElement
    const type = (input: HTMLInputElement, value: string) =>
      act(() => {
        Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, 'value')?.set?.call(
          input,
          value,
        )
        input.dispatchEvent(new Event('input', { bubbles: true }))
      })
    type(field('Nom'), 'Hugues Montclar')
    type(field('Adresse e-mail'), 'H@x.test')
    await act(async () => button('Envoyer l’invitation')?.click())
    expect(text()).toContain('C’est votre propre adresse.')
    expect(actions.askTeamCode).not.toHaveBeenCalled()
  })

  /** The team with Lionel's (an outside adviser's) right ending at `endsAt`, and Nadège's too. */
  const ending = (endsAt: string, nadege: string | null = null): Team => ({
    ...TEAM,
    members: TEAM.members.map((m) =>
      m.grantId === 'g-lionel'
        ? { ...m, endsAt }
        : m.grantId === 'g-nadege'
          ? { ...m, endsAt: nadege }
          : m,
    ),
  })
  const counts = () => text().match(/Dans \d+ jours?/g) ?? []
  const reminders = () => text().match(/L’accès de [^.]+ prend fin le/g) ?? []

  it('reminds of an end 30 days before it, not 31', () => {
    // 13/01/2027 is 30 days after the 14th; 14/01/2027 is 31.
    show(ending('2027-01-14T00:00:00.000Z'))
    expect(counts()).toEqual(['Dans 30 jours'])
    expect(reminders().length).toBe(1)
    act(() => root?.unmount())
    show(ending('2027-01-15T00:00:00.000Z'))
    expect(counts()).toEqual([])
    expect(reminders().length).toBe(0)
  })

  it('reminds of an outside adviser’s end only, never a colleague’s', () => {
    // Nadège, of the group, ends on 20/12: a dated right, no reminder (PRD, INV-72).
    show(ending('2027-01-01T00:00:00.000Z', '2026-12-21T00:00:00.000Z'))
    expect(text()).toContain('Jusqu’au 20/12/2026')
    expect(counts()).toEqual(['Dans 17 jours'])
    expect(reminders()).toEqual(['L’accès de Lionel Faverolle prend fin le'])
  })

  it('shows the reminder but no count on the last day of a right, counted in Paris', () => {
    // 14/12 at 23:30 in Paris (22:30 UTC): the last day is today.
    show(ending('2026-12-15T00:00:00.000Z'), HUGUES, '2026-12-14T22:30:00.000Z')
    expect(text()).toContain('Jusqu’au 14/12/2026')
    expect(counts()).toEqual([])
    expect(reminders().length).toBe(1)
  })

  it('counts from the day in Paris, not in UTC', () => {
    // 13/12 at 23:30 UTC is already the 14th in Paris: the 15th is one day away, not two.
    show(ending('2026-12-16T00:00:00.000Z'), HUGUES, '2026-12-13T23:30:00.000Z')
    expect(counts()).toEqual(['Dans 1 jour'])
  })

  it('says who changed a right last, a member or 1vest', () => {
    const team: Team = {
      ...TEAM,
      members: TEAM.members.map((m) =>
        m.grantId === 'g-nadege'
          ? { ...m, changed: { at: '2026-12-14T09:10:00.000Z', by: { kind: 'onevest' } } }
          : m.grantId === 'g-lionel'
            ? {
                ...m,
                changed: {
                  at: '2026-12-02T09:10:00.000Z',
                  by: { kind: 'member', name: 'Hugues Montclar' },
                },
              }
            : m,
      ),
    }
    show(team)
    expect(text()).toContain('Modifié le 14/12/2026 par 1vest')
    expect(text()).toContain('Modifié le 02/12/2026 par Hugues Montclar')
    expect(text()).not.toContain('Depuis le 01/09/2025')
  })

  it('says the changes the review followed', async () => {
    actions.confirmReview.mockResolvedValue({ ok: true, at: '2026-12-14T09:42:00.000Z' })
    show({ ...TEAM, review: { ...(TEAM.review as NonNullable<Team['review']>), changes: 2 } })
    await act(async () => button('Tout est exact')?.click())
    expect(text()).toContain(
      'après la revue du dossier de Corbélie Participations SAS et après 2 changements.',
    )
  })

  it('reads a day as JJ/MM/AAAA', () => {
    expect(isoOf('31/03/2027')).toBe('2027-03-31')
    expect(isoOf('31/02/2027')).toBeNull()
    expect(isoOf('2027-03-31')).toBeNull()
  })
})
