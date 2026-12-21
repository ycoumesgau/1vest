// INV-106 « Mise à jour de vos informations » in a DOM (happy-dom; D1 v228 `MiseAJourRevue`,
// `MiseAJourCode`, v232 `MiseAJourRetard`): « Tout est exact » confirms the parts left together
// while a new piece is still to drop; the last point treated here, the bar goes and the code is
// asked once, while a page already ready asks it by its bar; a late update's banner is the
// padlock's. An update she opened to change her situation (#958, D1 suite v12
// `MiseAJourSituation`): the block, the one point; the rest « À jour », with « Modifier » only.

import { act } from 'react'
import { createRoot, type Root } from 'react-dom/client'
import { afterEach, describe, expect, it, vi } from 'vitest'
import { BLOCK_SAVED_EVENT } from './file/use-block'
import { type RestCard, Update, type UpdateProps, type UpdateTexts } from './update'

declare global {
  var IS_REACT_ACT_ENVIRONMENT: boolean
}
globalThis.IS_REACT_ACT_ENVIRONMENT = true

const push = vi.fn()
const refresh = vi.fn()
vi.mock('next/navigation', () => ({ useRouter: () => ({ push, refresh }) }))

let root: Root | undefined
afterEach(() => {
  act(() => root?.unmount())
  root = undefined
  document.body.innerHTML = ''
  push.mockClear()
  refresh.mockClear()
})

const TEXTS = {
  head: { title: 'Votre carte expire bientôt', lead: 'Elle expire le 14/02/2027.', ready: 'Prêt' },
  banner: { title: 'Réponse attendue avant le 14/02/2027', body: 'Corps' },
  state: { todo: 'À compléter', confirm: 'À confirmer', done: 'À jour' },
  contact: 'Coordonnées',
  home: 'Adresse',
  homePending: 'Lue',
  homeRead: 'Lu',
  homeCheck: 'Vérifiez',
  homeSave: 'Enregistrer',
  checkedNow: 'Vérifiée',
  proof: 'Justificatif',
  proofBy: 'Déposé par vous',
  proofReading: 'Lecture',
  proofUnread: 'Non lu',
  taxAddress: 'Adresse fiscale',
  phone: 'Téléphone',
  edit: 'Modifier',
  close: 'Fermer',
  taxBlock: 'Résidence fiscale et statut',
  taxOpened: null,
  rest: 'Le reste de votre dossier',
  confirm: 'Confirmer',
  restFailed: 'Échec',
  bar: { send: 'Envoyer la mise à jour', hint: 'Vous pouvez envoyer' },
  code: {
    title: 'Envoyer votre mise à jour',
    lead: 'Votre signature.',
    body: 'Ce code signe.',
    label: 'Code reçu par e-mail',
    sent: 'Code envoyé à {{to}}.',
    resend: 'Renvoyer le code',
    wrong: { one: 'Faux, {{n}} essai', other: 'Faux, {{n}} essais' },
    attempts: { title: 'Trop d’essais', body: 'Plus tard' },
    expired: { title: 'Expiré', body: 'Renvoyez' },
  },
  failed: 'Votre mise à jour n’a pas pu être envoyée.',
  review: {
    all: 'Rien n’a changé ?',
    allBody: 'confirme ces deux parties',
    exact: 'Tout est exact',
  },
} satisfies UpdateTexts

const card = (id: string, done = false): RestCard => ({
  id,
  blockIds: [`block-${id}`],
  title: id,
  icon: 'bank',
  meta: `meta ${id}`,
  done,
  doneText: 'Confirmée par vous le 30/11/2026',
  nowText: 'Confirmée à l’instant',
  edit: null,
})

const text = () => document.body.textContent ?? ''
const button = (name: string) =>
  [...document.querySelectorAll('button')].find((b) => b.textContent === name)
const settle = async () => {
  for (let i = 0; i < 6; i += 1) await act(async () => undefined)
}

function mount(props: Partial<UpdateProps> = {}) {
  const all: UpdateProps = {
    change: null,
    identity: { box: <p>Identité</p>, done: false, title: 'Identité' },
    rest: [card('u-contact'), card('u-bank')],
    confirmBlocks: vi.fn(async () => ({ ok: true })),
    confirmUnchanged: null,
    requestCode: vi.fn(async () => ({ ok: true, to: 'c•••@exemple.fr' })),
    confirmFile: vi.fn(async () => ({ ok: true }) as const),
    sent: '/profil/dossier/mise-a-jour',
    side: null,
    texts: TEXTS,
    locale: 'fr',
    ...props,
  }
  const host = document.createElement('div')
  document.body.append(host)
  root = createRoot(host)
  act(() => root?.render(<Update {...all} />))
  return all
}

describe('Update', () => {
  it('« Tout est exact » confirms the parts left together while the new piece is to drop', async () => {
    const props = mount()
    expect(document.querySelector('.iv-confirmbar')).not.toBeNull()
    await act(async () => button('Tout est exact')?.click())
    await settle()
    expect(props.confirmBlocks).toHaveBeenCalledWith(['block-u-contact', 'block-u-bank'])
    expect(push).not.toHaveBeenCalled()
    // Both parts read « À jour », and the bar is gone with nothing left to confirm.
    expect(document.querySelector('.iv-confirmbar')).toBeNull()
    expect(text().includes('meta u-bank')).toBe(false)
    // The piece is still a point: no code yet.
    expect(props.requestCode).not.toHaveBeenCalled()
  })

  it('#345: an account awaiting her code leads to it, apart from the points and « Tout est exact »', async () => {
    const entered: RestCard = {
      ...card('u-bank'),
      meta: 'Nouveau compte (fictif) FR51 …, saisi par 1vest le 01/12/2026',
      edit: null,
      entered: {
        badge: 'À confirmer par un code',
        action: 'Confirmer avec un code',
        href: '/profil/dossier?compte=code',
      },
    }
    const props = mount({ rest: [card('u-contact'), entered] })
    const row = document.getElementById('u-bank')?.closest('li')
    expect(row?.textContent?.includes('À confirmer par un code')).toBe(true)
    expect(row?.textContent?.includes('saisi par 1vest le 01/12/2026')).toBe(true)
    const link = row?.querySelector('a')
    expect(link?.getAttribute('href')).toBe('/profil/dossier?compte=code')
    expect(link?.textContent).toBe('Confirmer avec un code')
    // No « Confirmer » nor « Modifier » on it.
    expect([...(row?.querySelectorAll('button') ?? [])].length).toBe(0)
    // The bar counts the piece and « Coordonnées »: two points, not three.
    expect(text().includes('Encore 2 points à traiter')).toBe(true)
    await act(async () => button('Tout est exact')?.click())
    await settle()
    expect(props.confirmBlocks).toHaveBeenCalledWith(['block-u-contact'])
    // One of two done: half the way, the account apart.
    expect(text().includes('Encore 1 point à traiter')).toBe(true)
    const progress = document.querySelector('.iv-actionbar [style*="--done"]') as HTMLElement
    expect(progress.getAttribute('style')?.includes('--done: 50%')).toBe(true)
    // The bar goes: nothing is left that it confirms.
    expect(document.querySelector('.iv-confirmbar')).toBeNull()
  })

  it('treated here, the last point brings the code once, in its box, and the bar goes', async () => {
    const props = mount({
      identity: { box: <p>Identité</p>, done: true, title: 'Identité' },
    })
    expect(props.requestCode).not.toHaveBeenCalled()
    await act(async () => button('Tout est exact')?.click())
    await settle()
    expect(props.requestCode).toHaveBeenCalledTimes(1)
    expect(text()).toContain(TEXTS.code.title)
    expect(text()).toContain('Code envoyé à c•••@exemple.fr.')
    expect(document.querySelector('.iv-actionbar')).toBeNull()
    act(() => root?.render(<Update {...props} />))
    await settle()
    expect(props.requestCode).toHaveBeenCalledTimes(1)
  })

  it('the update sent brings a closed app card back (PRD 1.13 rule 1)', async () => {
    const props = mount({
      identity: { box: <p>Identité</p>, done: true, title: 'Identité' },
    })
    await act(async () => button('Tout est exact')?.click())
    await settle()
    // The guide's way on for J10 (`steps.ts`): « Envoyer » once the code is whole, not before.
    const SEND = '#u-code .iv-button--primary:not([aria-disabled="true"])'
    expect(document.querySelector('#u-code .iv-button--primary')).not.toBeNull()
    expect(document.querySelector(SEND)).toBeNull()
    act(() => {
      const input = document.querySelector<HTMLInputElement>('.iv-otp input')
      if (!input) throw new Error('no code field')
      Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, 'value')?.set?.call(
        input,
        '123456',
      )
      input.dispatchEvent(new Event('input', { bubbles: true }))
    })
    expect(document.querySelector(SEND)?.textContent).toBe(TEXTS.bar.send)
    localStorage.setItem('iv-investor-appcard-hidden', String(Date.now()))
    await act(async () => button(TEXTS.bar.send)?.click())
    await settle()
    expect(props.confirmFile).toHaveBeenCalledWith('123456')
    expect(push).toHaveBeenCalledWith('/profil/dossier/mise-a-jour')
    expect(localStorage.getItem('iv-investor-appcard-hidden')).toBe(null)
  })

  it('ready when she comes back, a visit sends no code: « Envoyer la mise à jour » asks it', async () => {
    const props = mount({
      identity: { box: <p>Identité</p>, done: true, title: 'Identité' },
      rest: [card('u-contact', true), card('u-bank', true)],
    })
    await settle()
    expect(props.requestCode).not.toHaveBeenCalled()
    expect(document.querySelector('.iv-actionbar')).not.toBeNull()
    await act(async () => button('Envoyer la mise à jour')?.click())
    await settle()
    expect(props.requestCode).toHaveBeenCalledTimes(1)
    expect(text()).toContain(TEXTS.code.title)
  })

  it('a part open in place offers no « Confirmer » until it is folded', async () => {
    mount({
      rest: [{ ...card('u-situation'), editor: <p>Champs</p> }, card('u-bank')],
    })
    const confirms = () =>
      [...document.querySelectorAll('button')].filter((b) => b.textContent === 'Confirmer').length
    expect(confirms()).toBe(2)
    await act(async () => button('Modifier')?.click())
    expect(confirms()).toBe(1)
    await act(async () => button('Fermer')?.click())
    expect(confirms()).toBe(2)
  })

  it('opens the situation’s editor on arrival from INV-101 (#920 lot 5)', () => {
    mount({
      editFirst: 'u-situation',
      rest: [{ ...card('u-situation'), editor: <p>Champs</p> }, card('u-bank')],
    })
    expect(text()).toContain('Champs')
    expect(button('Fermer')).not.toBe(undefined)
  })

  it('opens nothing for a card with no editor, nor for one it does not hold', () => {
    const confirms = () =>
      [...document.querySelectorAll('button')].filter((b) => b.textContent === 'Confirmer').length
    mount({ editFirst: 'u-bank', rest: [card('u-situation'), card('u-bank')] })
    expect(button('Fermer')).toBe(undefined)
    // Its « Confirmer » stays: no editor was opened in its place.
    expect(confirms()).toBe(2)
    act(() => root?.unmount())
    document.body.innerHTML = ''
    mount({ editFirst: 'u-situation', rest: [card('u-bank')] })
    expect(button('Fermer')).toBe(undefined)
  })

  it('a late update says so under a padlock', () => {
    mount({
      texts: { ...TEXTS, banner: { title: 'Attendue depuis', body: 'Suspendues', late: true } },
    })
    const banner = [...document.querySelectorAll('.iv-banner')].find((b) =>
      b.textContent?.includes('Attendue depuis'),
    )
    expect(banner?.innerHTML.includes('--iv-icon-lock')).toBe(true)
  })
})

describe('Update opened to change her situation (#958)', () => {
  const SETTLED = {
    ...TEXTS,
    head: { title: 'Vous modifiez votre situation', lead: 'Seul ce bloc', ready: 'Prêt' },
    banner: null,
    settled: { state: 'En modification', intro: 'Ces parties restent valables' },
  } satisfies UpdateTexts
  const editing = (done = false) => ({
    box: <section id="u-situation">Champs de la situation</section>,
    done,
    title: 'Situation professionnelle et financière',
    id: 'u-situation',
    kind: 'wealth_and_source_of_funds',
  })
  const editable = (id: string): RestCard => ({ ...card(id), edit: `/dossier/${id}` })
  const confirms = () =>
    [...document.querySelectorAll('button')].filter((b) => b.textContent === 'Confirmer').length

  it('the block is the one point; the rest reads « À jour », « Modifier » only', () => {
    mount({
      identity: null,
      editing: editing(),
      rest: [editable('u-contact'), { ...card('u-identity'), editor: <p>Pièce</p> }],
      texts: SETTLED,
    })
    expect(text()).toContain('Champs de la situation')
    expect(text()).toContain('Ces parties restent valables')
    // Nothing to confirm: no « Confirmer », no « Tout est exact ».
    expect(confirms()).toBe(0)
    expect(document.querySelector('.iv-confirmbar')).toBeNull()
    expect(button('Tout est exact')).toBe(undefined)
    // Each part « À jour » with what it holds, and its « Modifier ».
    const badges = [...document.querySelectorAll('.iv-list .iv-badge')].map((b) => b.textContent)
    expect(badges).toEqual(['À jour', 'À jour'])
    expect(text()).toContain('meta u-contact')
    expect(text().includes('Confirmée par vous')).toBe(false)
    const link = [...document.querySelectorAll('a')].find((a) => a.textContent === 'Modifier')
    expect(link?.getAttribute('href')).toBe('/dossier/u-contact')
    expect(button('Modifier')).not.toBe(undefined)
    // One point, the block, by its name.
    expect(text().includes('Encore 1 point à traiter')).toBe(true)
    const next = document.querySelector('.iv-actionbar a') as HTMLAnchorElement | null
    expect(next?.getAttribute('href')).toBe('#u-situation')
    expect(next?.textContent).toContain('Situation professionnelle et financière, en modification')
  })

  it('with a piece that ends soon, two points: the block and the piece', () => {
    mount({ editing: editing(), rest: [editable('u-contact')], texts: SETTLED })
    expect(text().includes('Encore 2 points à traiter')).toBe(true)
    expect(text()).toContain('Identité')
  })

  it('her save treats the point at once; « Envoyer la mise à jour » asks the code, not the save', async () => {
    const props = mount({
      identity: null,
      editing: editing(),
      rest: [editable('u-contact')],
      texts: SETTLED,
    })
    // Another block's save is not this one's.
    await act(async () => {
      window.dispatchEvent(new CustomEvent(BLOCK_SAVED_EVENT, { detail: { kind: 'contact' } }))
    })
    expect(text().includes('Encore 1 point à traiter')).toBe(true)
    await act(async () => {
      window.dispatchEvent(
        new CustomEvent(BLOCK_SAVED_EVENT, { detail: { kind: 'wealth_and_source_of_funds' } }),
      )
    })
    await settle()
    expect(text().includes('Encore 1 point à traiter')).toBe(false)
    // A required field emptied puts its point back (#974), filled again treats it.
    const told = (complete: boolean) =>
      act(async () => {
        window.dispatchEvent(
          new CustomEvent(BLOCK_SAVED_EVENT, {
            detail: { kind: 'wealth_and_source_of_funds', complete },
          }),
        )
      })
    await told(false)
    expect(text().includes('Encore 1 point à traiter')).toBe(true)
    await told(true)
    expect(text().includes('Encore 1 point à traiter')).toBe(false)
    // She may still be typing: no code until she says she is done.
    expect(props.requestCode).not.toHaveBeenCalled()
    expect(document.querySelector('.iv-actionbar')).not.toBeNull()
    await act(async () => button('Envoyer la mise à jour')?.click())
    await settle()
    expect(props.requestCode).toHaveBeenCalledTimes(1)
    expect(document.querySelector('#u-code')).not.toBeNull()
  })

  it('the block given before this visit, a piece dropped last brings the code as MiseAJourCode', async () => {
    const props = mount({
      editing: editing(true),
      identity: { box: <p>Identité</p>, done: false, title: 'Identité' },
      rest: [editable('u-contact')],
      texts: SETTLED,
    })
    // Two points, one treated: half the way.
    const progress = document.querySelector('.iv-actionbar [style*="--done"]') as HTMLElement
    expect(progress.getAttribute('style')?.includes('--done: 50%')).toBe(true)
    expect(props.requestCode).not.toHaveBeenCalled()
    await act(async () =>
      root?.render(
        <Update {...props} identity={{ box: <p>Identité</p>, done: true, title: 'Identité' }} />,
      ),
    )
    await settle()
    expect(props.requestCode).toHaveBeenCalledTimes(1)
  })

  it('stops listening once gone', () => {
    const removed = vi.spyOn(window, 'removeEventListener')
    mount({ identity: null, editing: editing(), rest: [], texts: SETTLED })
    act(() => root?.unmount())
    root = undefined
    expect(removed.mock.calls.some(([name]) => name === BLOCK_SAVED_EVENT)).toBe(true)
    removed.mockRestore()
  })

  it('given anew before this visit, the block is no point', () => {
    mount({ identity: null, editing: editing(true), rest: [], texts: SETTLED })
    expect(text().includes('point à traiter')).toBe(false)
  })
})

describe('Update, an update she opened herself (#974, D1 suite v16 `MiseAJourOuverte`)', () => {
  const CANCEL = {
    title: 'Rien à changer finalement ?',
    body: '« Annuler la modification » referme la mise à jour.',
    go: 'Annuler la modification',
    dialog: 'Annuler la modification ?',
    dialogBody: 'Ce que vous avez changé n’est pas gardé.',
    keep: 'Continuer à modifier',
    failed: 'La modification n’a pas pu être annulée. Réessayez.',
  }
  const OPEN = {
    ...TEXTS,
    head: { title: 'Vous modifiez votre situation', lead: 'Seules les parties', ready: 'Prêt' },
    banner: null,
    settled: { state: 'En modification', intro: 'Ces parties restent valables' },
    open: { changed: 'Modifiée', saved: 'Votre modification est enregistrée', cancel: CANCEL },
  } satisfies UpdateTexts
  const editing = (done = false) => ({
    box: <section id="u-situation">Champs</section>,
    done,
    title: 'Situation professionnelle et financière',
    id: 'u-situation',
    kind: 'wealth_and_source_of_funds',
  })
  const changed = (id: string, line: string): RestCard => ({ ...card(id), changedMeta: line })

  it('a part changed on its page reads « Modifiée » and what changed; the others « À jour »', () => {
    mount({
      identity: null,
      editing: editing(),
      rest: [
        changed('u-contact', 'Nouveau téléphone : +33600000042 · enregistré à 10:51'),
        card('u-bank'),
      ],
      texts: OPEN,
    })
    const badges = [...document.querySelectorAll('.iv-list .iv-badge')].map((b) => b.textContent)
    expect(badges).toEqual(['Modifiée', 'À jour'])
    expect(text()).toContain('Nouveau téléphone : +33600000042 · enregistré à 10:51')
    expect(text().includes('meta u-contact')).toBe(false)
    expect(text()).toContain('meta u-bank')
  })

  it('her change saved, the bar says so with no other line, and « Envoyer la mise à jour »', () => {
    mount({ identity: null, editing: editing(true), rest: [card('u-bank')], texts: OPEN })
    const bar = document.querySelector('.iv-actionbar')?.textContent ?? ''
    expect(bar).toContain('Votre modification est enregistrée')
    expect(bar.includes('Vous pouvez envoyer')).toBe(false)
    expect(bar).toContain('Envoyer la mise à jour')
  })

  it('« Annuler la modification » asks first; « Continuer à modifier » keeps it all', async () => {
    const cancel = vi.fn(async () => ({ ok: true }))
    mount({ identity: null, editing: editing(), rest: [card('u-bank')], texts: OPEN, cancel })
    expect(text()).toContain('Rien à changer finalement ?')
    await act(async () => button('Annuler la modification')?.click())
    const dialog = document.querySelector('[role="alertdialog"]')
    expect(dialog?.textContent).toContain('Ce que vous avez changé n’est pas gardé.')
    await act(async () => button('Continuer à modifier')?.click())
    expect(document.querySelector('[role="alertdialog"]')).toBeNull()
    expect(cancel).not.toHaveBeenCalled()
    expect(push).not.toHaveBeenCalled()
  })

  it('confirmed, `core` cancels it and she lands on INV-101, which says so', async () => {
    const cancel = vi.fn(async () => ({ ok: true }))
    mount({ identity: null, editing: editing(), rest: [card('u-bank')], texts: OPEN, cancel })
    await act(async () => button('Annuler la modification')?.click())
    const confirm = [...document.querySelectorAll('[role="alertdialog"] button')].find(
      (b) => b.textContent === 'Annuler la modification',
    ) as HTMLButtonElement | undefined
    await act(async () => confirm?.click())
    await settle()
    expect(cancel).toHaveBeenCalledTimes(1)
    expect(push).toHaveBeenCalledWith('/profil/dossier?modification=annulee')
  })

  it('refused by `core`, the dialog says it and she stays', async () => {
    const cancel = vi.fn(async () => ({ ok: false, status: 500 }))
    mount({ identity: null, editing: editing(), rest: [card('u-bank')], texts: OPEN, cancel })
    await act(async () => button('Annuler la modification')?.click())
    const confirm = [...document.querySelectorAll('[role="alertdialog"] button')].find(
      (b) => b.textContent === 'Annuler la modification',
    ) as HTMLButtonElement | undefined
    await act(async () => confirm?.click())
    await settle()
    expect(document.querySelector('[role="alertdialog"]')?.textContent).toContain(
      'La modification n’a pas pu être annulée. Réessayez.',
    )
    expect(push).not.toHaveBeenCalled()
    expect(refresh).not.toHaveBeenCalled()
  })

  it('refused by the file as it stands now (409), the page is read again', async () => {
    const cancel = vi.fn(async () => ({ ok: false, status: 409 }))
    mount({ identity: null, editing: editing(), rest: [card('u-bank')], texts: OPEN, cancel })
    await act(async () => button('Annuler la modification')?.click())
    const confirm = [...document.querySelectorAll('[role="alertdialog"] button')].find(
      (b) => b.textContent === 'Annuler la modification',
    ) as HTMLButtonElement | undefined
    await act(async () => confirm?.click())
    await settle()
    expect(refresh).toHaveBeenCalledTimes(1)
  })

  it('no way out when `core` would not take it', () => {
    mount({ identity: null, editing: editing(), rest: [card('u-bank')], texts: OPEN })
    expect(text().includes('Rien à changer finalement ?')).toBe(false)
  })

  it('no longer cancelled, a note says why at the same place, before any click (#1003)', () => {
    const why = 'Cette mise à jour ne s’annule plus : votre nouveau compte est enregistré.'
    mount({ identity: null, editing: editing(), rest: [card('u-bank')], texts: OPEN, kept: why })
    const note = [...document.querySelectorAll('.iv-note')].find((n) => n.textContent === why)
    expect(note?.closest('section')?.getAttribute('aria-labelledby')).toBe('h-reste')
    expect(text().includes('Rien à changer finalement ?')).toBe(false)
    // Offered after all (`core` would take it): the way out, and no note.
    act(() => root?.unmount())
    document.body.innerHTML = ''
    const cancel = vi.fn(async () => ({ ok: true }))
    mount({
      identity: null,
      editing: editing(),
      rest: [card('u-bank')],
      texts: OPEN,
      cancel,
      kept: why,
    })
    expect(text().includes(why)).toBe(false)
    expect(text().includes('Rien à changer finalement ?')).toBe(true)
  })

  it('the note leaves with the way out once her code is asked', async () => {
    const why = 'Cette mise à jour ne s’annule plus : votre nouveau compte est enregistré.'
    const props = mount({
      identity: null,
      editing: editing(true),
      rest: [card('u-bank')],
      texts: OPEN,
      kept: why,
    })
    expect(text()).toContain(why)
    await act(async () => button('Envoyer la mise à jour')?.click())
    await settle()
    expect(props.requestCode).toHaveBeenCalledTimes(1)
    expect(text().includes(why)).toBe(false)
  })

  it('its review date come, her situation saved before: treated, the last part confirmed sends the code (D1 suite v19)', async () => {
    const props = mount({
      identity: null,
      editing: editing(true),
      rest: [card('u-identity'), card('u-contact'), card('u-tax'), card('u-bank')],
      texts: { ...OPEN, settled: undefined, restIntro: 'Pour la revue, confirmez chaque partie' },
    })
    expect(text().includes('Encore 4 points à traiter')).toBe(true)
    const next = document.querySelector('.iv-actionbar a') as HTMLAnchorElement | null
    expect(next?.textContent).toContain('u-identity')
    await act(async () => button('Tout est exact')?.click())
    await settle()
    expect(props.confirmBlocks).toHaveBeenCalledWith([
      'block-u-identity',
      'block-u-contact',
      'block-u-tax',
      'block-u-bank',
    ])
    expect(props.requestCode).toHaveBeenCalledTimes(1)
  })

  it('its review date come: the rest to confirm under its line, the block a point by its name', () => {
    mount({
      identity: null,
      editing: editing(),
      rest: [card('u-contact'), card('u-bank')],
      texts: { ...OPEN, settled: undefined, restIntro: 'Pour la revue, confirmez chaque partie' },
    })
    expect(text()).toContain('Pour la revue, confirmez chaque partie')
    expect(button('Tout est exact')).not.toBe(undefined)
    expect(text().includes('Encore 3 points à traiter')).toBe(true)
    const next = document.querySelector('.iv-actionbar a') as HTMLAnchorElement | null
    expect(next?.textContent).toContain('Situation professionnelle et financière')
    expect(next?.textContent?.includes(', ')).toBe(false)
  })
})
