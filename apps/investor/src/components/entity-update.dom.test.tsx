// INV-71 « Mettre à jour le dossier de … » in a DOM (happy-dom): the cards as D1 v249
// `EntitesMiseAJour` draws them, a card confirmed, « Envoyer à 1vest » locked with what is
// left, then the code at the click and its states (D1 suite v52 12 a', `EquipeActions` 4), the
// Outcome and the access review (12 b, 12 c), and a reader's view with no gesture; « Modifier »
// and « Fournir » opening the card's change, its change in progress, cancelled or resumed, and
// the toast of a saved one (D1 (suite) v61 4 d-f).

import { keys, t } from '@1vest/i18n'
import { act } from 'react'
import { createRoot, type Root } from 'react-dom/client'
import { afterEach, describe, expect, it, vi } from 'vitest'
import type { ShownCard } from './entity-update'

const actions = vi.hoisted(() => ({
  askEntityUpdateCode: vi.fn(),
  confirmEntityCard: vi.fn(),
  sendEntityUpdate: vi.fn(),
  openEntityUpdate: vi.fn(),
  editEntityCard: vi.fn(),
}))
vi.mock('@/app/(espace)/entites/actions', () => actions)
const refresh = vi.hoisted(() => vi.fn())
const push = vi.hoisted(() => vi.fn())
vi.mock('next/navigation', () => ({
  useRouter: () => ({ push, replace: vi.fn(), refresh }),
}))
const { EntityUpdateScreen } = await import('./entity-update')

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
  push.mockReset()
  document.body.innerHTML = ''
})

const TEXTS = Object.fromEntries(
  keys.filter((k) => k.startsWith('inv.entities.u.')).map((k) => [k, t(k, 'fr')]),
)
const NAME = 'SC Montclar Patrimoine'

const card = (over: Partial<ShownCard> & Pick<ShownCard, 'key'>): ShownCard => ({
  title: over.key,
  state: 'to_confirm',
  items: [],
  href: null,
  started: null,
  owed: null,
  done: null,
  ...over,
})

const MIXED: ShownCard[] = [
  card({
    key: 'identity',
    title: 'Identité de l’entité',
    state: 'confirmed',
    items: [{ label: 'Dénomination', value: NAME }],
    done: 'Confirmé par vous le 02/12/2026',
  }),
  card({ key: 'ownership', title: 'Détention et contrôle' }),
  card({
    key: 'people',
    title: 'Personnes',
    owed: {
      title: 'Une pièce a expiré',
      body: 'Déposez la nouvelle pièce d’identité d’Hugues Montclar.',
    },
    items: [{ label: 'Pièce d’identité d’Hugues Montclar', value: 'Expirée le 08/09/2026' }],
  }),
  card({
    key: 'tax',
    title: 'Auto-certification fiscale',
    state: 'changed',
    done: 'Modifié par vous le 02/12/2026, à revoir par 1vest',
  }),
]

const DONE: ShownCard[] = MIXED.map((c) =>
  c.state === 'to_confirm' ? { ...c, owed: null, state: 'confirmed', done: 'Confirmé' } : c,
)

function show(
  cards: ShownCard[],
  over: {
    mayAct?: boolean
    manages?: boolean
    managers?: string[]
    saved?: ShownCard['key'] | null
  } = {},
) {
  const host = document.createElement('div')
  document.body.append(host)
  root = createRoot(host)
  act(() =>
    root?.render(
      <EntityUpdateScreen
        holderId="h-sc"
        name={NAME}
        mayAct={over.mayAct ?? true}
        cards={cards}
        manages={over.manages ?? true}
        managers={over.managers ?? ['Hugues Montclar']}
        saved={over.saved ?? null}
        texts={TEXTS}
        locale="fr"
      />,
    ),
  )
  return host
}

const text = () => (document.body.textContent ?? '').replace(/ /g, ' ')
const button = (name: string) =>
  [...document.querySelectorAll('button')].find((b) => b.textContent?.trim() === name)
const sendButton = () =>
  [...document.querySelectorAll('button')].filter(
    (b) => b.textContent?.trim() === 'Envoyer à 1vest',
  )
function typeCode(code: string) {
  const boxes = [...document.querySelectorAll<HTMLInputElement>('.iv-otp input')]
  act(() => {
    for (const [i, box] of boxes.entries()) {
      Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, 'value')?.set?.call(
        box,
        code[i] ?? '',
      )
      box.dispatchEvent(new Event('input', { bubbles: true }))
    }
  })
}

describe('INV-71 « Mettre à jour le dossier de … »', () => {
  it('draws each card in its state, and locks the sending while cards are left (v249)', () => {
    const host = show(MIXED)
    const badges = [...host.querySelectorAll('.iv-box__head .iv-badge')].map((b) => b.textContent)
    expect(badges).toEqual(['Confirmé', 'À confirmer', 'À confirmer', 'Modifié'])
    expect(text()).toContain('Confirmé par vous le 02/12/2026')
    expect(text()).toContain('Modifié par vous le 02/12/2026, à revoir par 1vest')
    expect(text()).toContain('Une pièce a expiré')
    expect(text()).toContain('Encore 2 cartes à confirmer')
    const [send] = sendButton()
    expect(send?.getAttribute('aria-disabled') === 'true' || send?.disabled === true).toBe(true)
    expect(send?.className).toContain('is-locked')
    // The card that owes a piece cannot be confirmed: its button says why, by its banner.
    const exact = [...host.querySelectorAll('button')].filter(
      (b) => b.textContent?.trim() === 'C’est toujours exact',
    )
    expect(exact.length).toBe(2)
    const locked = exact.find((b) => b.className.includes('is-locked'))
    expect(locked?.getAttribute('aria-describedby')).toBe('o-people')
    expect(host.querySelector('#o-people')?.textContent).toContain('Hugues Montclar')
    // A card with no section drawn outside an order has neither « Modifier » nor « Fournir ».
    expect(button('Modifier')).toBeUndefined()
    expect(button('Fournir')).toBeUndefined()
  })

  it('confirms a card as it stands, then reads the cards again', async () => {
    actions.confirmEntityCard.mockResolvedValue({ ok: true })
    show(MIXED)
    const exact = [...document.querySelectorAll('button')].find(
      (b) => b.textContent?.trim() === 'C’est toujours exact' && !b.className.includes('is-locked'),
    )
    await act(async () => exact?.click())
    expect(actions.confirmEntityCard).toHaveBeenCalledWith('h-sc', 'ownership')
    expect(refresh).toHaveBeenCalled()
  })

  it('says a card that could not be confirmed', async () => {
    actions.confirmEntityCard.mockResolvedValue({ ok: false })
    show(MIXED)
    const exact = [...document.querySelectorAll('button')].find(
      (b) => b.textContent?.trim() === 'C’est toujours exact' && !b.className.includes('is-locked'),
    )
    await act(async () => exact?.click())
    expect(text()).toContain('Cette carte n’a pas pu être confirmée.')
    expect(refresh).not.toHaveBeenCalled()
  })

  it('sends the code at the click, counts a wrong one, then sends (12 a, 12 a’, 12 b)', async () => {
    actions.askEntityUpdateCode.mockResolvedValue({
      ok: true,
      to: 'h•••••@exemple.fr',
      at: '2026-12-14T09:00:00.000Z',
    })
    actions.sendEntityUpdate
      .mockResolvedValueOnce({ ok: false, refusal: { kind: 'code', reason: 'invalid' } })
      .mockResolvedValueOnce({ ok: true, sentAt: '2026-12-14T09:05:00.000Z' })
    show(DONE)
    expect(text()).toContain('Toutes les cartes sont confirmées')
    await act(async () => sendButton()[0]?.click())
    expect(actions.askEntityUpdateCode).toHaveBeenCalledWith('h-sc')
    expect(text()).toContain('Envoyer la mise à jour')
    expect(text()).toContain('Votre signature.')
    expect(text()).toContain('Code envoyé à h•••••@exemple.fr, valable 10 minutes. Trois essais.')
    // The code's section takes the bar's place: one « Envoyer à 1vest », the section's.
    expect(text().includes('Toutes les cartes sont confirmées')).toBe(false)
    expect(sendButton().length).toBe(1)
    typeCode('111111')
    await act(async () => sendButton()[0]?.click())
    expect(actions.sendEntityUpdate).toHaveBeenLastCalledWith('h-sc', '111111')
    expect(text()).toContain('Code incorrect. Il vous reste 2 essais.')
    typeCode('123456')
    await act(async () => sendButton()[0]?.click())
    expect(text()).toContain('Mise à jour envoyée à 1vest')
    expect(text()).toContain(
      `Le dossier de ${NAME} part en revue le 14/12/2026. 1vest vous dit ici s’il manque quelque chose`,
    )
    expect(document.querySelector('a[href="/entites"]')?.textContent).toBe('Revenir aux entités')
    expect(document.querySelector('a[href="/equipe"]')?.textContent).toBe('Revoir les accès')
    expect(text()).toContain('Et les accès de l’équipe ?')
  })

  it('names who manages the team to a sender who does not (12 c)', async () => {
    actions.askEntityUpdateCode.mockResolvedValue({
      ok: true,
      to: 'p•••@x.test',
      at: '2026-12-14T09:01:00.000Z',
    })
    actions.sendEntityUpdate.mockResolvedValue({ ok: true, sentAt: '2026-12-14T09:05:00.000Z' })
    show(DONE, { manages: false })
    await act(async () => sendButton()[0]?.click())
    typeCode('123456')
    await act(async () => sendButton()[0]?.click())
    expect(text()).toContain(
      'Hugues Montclar, qui gère l’équipe, confirme les accès de l’équipe : la revue l’attend dans Équipe et droits.',
    )
    expect(document.querySelector('a[href="/equipe"]')).toBeNull()
  })

  it('says three wrong codes, an expired one, and too many codes (`EquipeActions` 4)', async () => {
    actions.askEntityUpdateCode.mockResolvedValueOnce({
      ok: true,
      to: 'h@x.test',
      at: '2026-12-14T09:01:00.000Z',
    })
    actions.sendEntityUpdate
      .mockResolvedValueOnce({ ok: false, refusal: { kind: 'code', reason: 'attempts' } })
      .mockResolvedValueOnce({ ok: false, refusal: { kind: 'code', reason: 'expired' } })
    show(DONE)
    await act(async () => sendButton()[0]?.click())
    typeCode('111111')
    await act(async () => sendButton()[0]?.click())
    expect(text()).toContain('Trois codes incorrects')
    expect(sendButton().length).toBe(0)
    actions.askEntityUpdateCode.mockResolvedValueOnce({
      ok: true,
      to: 'h@x.test',
      at: '2026-12-14T09:01:00.000Z',
    })
    await act(async () => button('Recevoir un nouveau code')?.click())
    expect(text()).toContain('Nouveau code envoyé à')
    typeCode('222222')
    await act(async () => sendButton()[0]?.click())
    expect(text()).toContain('Ce code n’est plus valable')
    actions.askEntityUpdateCode.mockResolvedValueOnce({ ok: false, refusal: { kind: 'too_many' } })
    await act(async () => button('Recevoir un nouveau code')?.click())
    expect(text()).toContain('Trop de codes demandés')
  })

  it('reads the cards again when the file changed meanwhile', async () => {
    actions.askEntityUpdateCode.mockResolvedValue({ ok: false, refusal: { kind: 'changed' } })
    show(DONE)
    await act(async () => sendButton()[0]?.click())
    expect(text()).toContain('Le dossier a changé')
    await act(async () => button('Relire les cartes')?.click())
    expect(refresh).toHaveBeenCalled()
    expect(text()).toContain('Toutes les cartes sont confirmées')
  })

  it('gives no gesture to one who may not fill the file', () => {
    show(MIXED, { mayAct: false })
    expect(button('C’est toujours exact')).toBeUndefined()
    expect(sendButton().length).toBe(0)
  })

  const section = (key: string) => `/entites/h-sc/dossier/${key}?retour=mise-a-jour`
  const WITH_SECTIONS = MIXED.map((c) => ({ ...c, href: section(c.key) }))
  const ACCOUNT = card({
    key: 'funds_and_account',
    title: 'Compte de l’entité',
    href: section('origine'),
    items: [{ label: 'IBAN', value: 'FR76 0000 DEMO 0000 0000 0000 025 (fictif)' }],
  })

  it('opens the card’s change, then its section, from « Modifier » and « Fournir » (v249)', async () => {
    actions.editEntityCard.mockResolvedValue({ ok: true })
    show(WITH_SECTIONS)
    // « Modifier » on each card to confirm, none on a confirmed or changed one.
    expect(
      [...document.querySelectorAll('button')].filter((b) => b.textContent?.trim() === 'Modifier')
        .length,
    ).toBe(2)
    await act(async () => button('Modifier')?.click())
    expect(actions.editEntityCard).toHaveBeenCalledWith('h-sc', 'ownership', 'start')
    expect(push).toHaveBeenCalledWith(section('ownership'))
    actions.editEntityCard.mockClear()
    push.mockClear()
    // « Fournir », in the banner of the card that owes a piece.
    const provide = document.querySelector('#o-people button')
    expect(provide?.textContent?.trim()).toBe('Fournir')
    await act(async () => (provide as HTMLButtonElement | null)?.click())
    expect(actions.editEntityCard).toHaveBeenCalledWith('h-sc', 'people', 'start')
    expect(push).toHaveBeenCalledWith(section('people'))
  })

  it('stays on the update and says so when the change does not open, « Réessayer » again (v67 5 a)', async () => {
    actions.editEntityCard.mockResolvedValueOnce({ ok: false, gate: 'x' })
    show(WITH_SECTIONS)
    await act(async () => button('Modifier')?.click())
    expect(push).not.toHaveBeenCalled()
    const toast = document.querySelector('.iv-toast[role="alert"]')
    expect(toast?.textContent).toContain(
      'La section ne s’est pas ouverte. Réessayez dans un instant.',
    )
    actions.editEntityCard.mockResolvedValueOnce({ ok: true })
    await act(async () => toast?.querySelector<HTMLElement>('.iv-toast__action')?.click())
    expect(actions.editEntityCard).toHaveBeenLastCalledWith('h-sc', 'ownership', 'start')
    expect(push).toHaveBeenCalledWith(section('ownership'))
  })

  it('draws a change in progress and holds the sending until it is finished (v61 4 e)', () => {
    const host = show([
      ...DONE,
      {
        ...ACCOUNT,
        state: 'in_progress',
        started: 'Commencée le 15/12/2026, pas encore enregistrée.',
      },
    ])
    const account = host.querySelector('[aria-labelledby="c-funds_and_account"]')
    expect(account?.querySelector('.iv-badge')?.textContent).toBe('Modification en cours')
    expect(account?.textContent).toContain('FR76 0000 DEMO 0000 0000 0000 025 (fictif)')
    expect(account?.textContent).toContain('Commencée le 15/12/2026, pas encore enregistrée.')
    expect(account?.querySelector('a')?.getAttribute('href')).toBe(section('origine'))
    expect(account?.querySelector('a')?.textContent).toBe('Reprendre')
    expect(button('C’est toujours exact')).toBeUndefined()
    expect(text()).toContain('Encore 1 carte à finir : Compte de l’entité')
    const [send] = sendButton()
    expect(send?.getAttribute('aria-disabled') === 'true' || send?.disabled === true).toBe(true)
    expect(send?.className).toContain('is-locked')
  })

  it('counts and names the cards to finish and to confirm (v67 4 a)', () => {
    show([
      ...MIXED.filter((c) => c.key !== 'people'),
      { ...ACCOUNT, state: 'in_progress', started: 'Commencée' },
      card({ key: 'people', title: 'Personnes', state: 'in_progress', started: 'Commencée' }),
    ])
    expect(text()).toContain(
      'Encore 3 cartes : 2 à finir (Compte de l’entité, Personnes), 1 à confirmer (Détention et contrôle)',
    )
  })

  it('keeps the dialog open with its banner when the cancel does not go through (v67 5 c)', async () => {
    actions.editEntityCard.mockResolvedValueOnce({ ok: false, gate: 'x' })
    show([card({ key: 'people', title: 'Personnes', state: 'in_progress', started: 'Commencée' })])
    await act(async () => button('Annuler la modification')?.click())
    const dialog = () => document.querySelector('[role="alertdialog"]')
    expect(dialog()?.textContent).toContain(
      'Ce que vous avez saisi et les pièces déposées pour cette carte sont effacés. La carte revient à « À confirmer », avec les personnes actuelles.',
    )
    const confirm = () =>
      [...(dialog()?.querySelectorAll('button') ?? [])].find(
        (b) => b.textContent?.trim() === 'Annuler la modification',
      ) as HTMLButtonElement | undefined
    await act(async () => confirm()?.click())
    expect(dialog()?.textContent).toContain('L’annulation n’a pas abouti')
    expect(dialog()?.textContent).toContain(
      'Votre modification est toujours là, telle que vous l’avez laissée. Réessayez dans un instant.',
    )
    expect(refresh).not.toHaveBeenCalled()
    actions.editEntityCard.mockResolvedValueOnce({ ok: true })
    await act(async () => confirm()?.click())
    expect(dialog()).toBeNull()
    expect(refresh).toHaveBeenCalled()
  })

  it('asks before cancelling a change, keeps it on « Garder », cancels it otherwise (v61 4 f)', async () => {
    actions.editEntityCard.mockResolvedValue({ ok: true })
    show([{ ...ACCOUNT, state: 'in_progress', started: 'Commencée' }])
    await act(async () => button('Annuler la modification')?.click())
    const dialog = document.querySelector('[role="alertdialog"]')
    expect(dialog?.textContent).toContain('Annuler la modification du compte de l’entité ?')
    expect(dialog?.textContent).toContain('Le nouveau RIB et ce que vous avez saisi sont effacés.')
    await act(async () => button('Garder la modification')?.click())
    expect(actions.editEntityCard).not.toHaveBeenCalled()
    expect(document.querySelector('[role="alertdialog"]')).toBeNull()
    await act(async () => button('Annuler la modification')?.click())
    const confirm = [...document.querySelectorAll('[role="alertdialog"] button')].find(
      (b) => b.textContent?.trim() === 'Annuler la modification',
    ) as HTMLButtonElement | undefined
    await act(async () => confirm?.click())
    expect(actions.editEntityCard).toHaveBeenCalledWith('h-sc', 'funds_and_account', 'cancel')
    expect(refresh).toHaveBeenCalled()
  })

  it('shows a saved card with what it holds, under its toast (v61 4 d)', () => {
    const host = show(
      [
        ...DONE,
        {
          ...ACCOUNT,
          state: 'changed',
          done: 'Modifié par vous le 15/12/2026, à revoir par 1vest',
        },
      ],
      { saved: 'funds_and_account' },
    )
    expect(text()).toContain(
      'Modifications du compte de l’entité enregistrées. Elles partiront avec la mise à jour.',
    )
    const account = host.querySelector('[aria-labelledby="c-funds_and_account"]')
    expect(account?.querySelector('.iv-badge')?.textContent).toBe('Modifié')
    expect(account?.textContent).toContain('IBAN')
    expect(text()).toContain('Toutes les cartes sont confirmées')
  })
})
