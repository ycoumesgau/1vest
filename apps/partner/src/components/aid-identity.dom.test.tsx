// @vitest-environment happy-dom
// « Aider le client » on an identity piece (D2 v184 `PAR-26-aide` 18 a to 18 f, with D2 v176
// `PAR-24-verso` for the back): a face dropped, read and marked; the back awaited, refused when it
// shows the front again; nothing sent before « Envoyer »; « Enregistrer vos modifications ? »
// before another client or a closing.
import { act } from 'react'
import { createRoot, type Root } from 'react-dom/client'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import type { AidIdentityState } from '../lib/aid-identity'

const actions = vi.hoisted(() => ({
  dropAidPiece: vi.fn(),
  withdrawAidPieces: vi.fn(async (_input: unknown) => undefined),
  saveAidIdentityDraft: vi.fn(async (_input: unknown) => true),
  sendAidIdentity: vi.fn(async (_input: unknown) => 'sent'),
}))
vi.mock('../app/(espace)/clients/mises-a-jour/aid-identity-actions', () => actions)
vi.mock('../lib/upload-actions', () => ({ prepareFileDocument: vi.fn() }))
const send = vi.hoisted(() => vi.fn())
vi.mock('./send-to-core', () => ({ sendToCore: send }))
const push = vi.hoisted(() => vi.fn())
vi.mock('next/navigation', () => ({ useRouter: () => ({ push }) }))

const { AidIdentity } = await import('./aid-identity')

declare global {
  var IS_REACT_ACT_ENVIRONMENT: boolean
}
globalThis.IS_REACT_ACT_ENVIRONMENT = true

const FRONT = '00000000-0000-4000-8000-00000000f001'
const BACK = '00000000-0000-4000-8000-00000000b001'
const AGAIN = '00000000-0000-4000-8000-00000000a001'

let root: Root | undefined
beforeEach(() => {
  send.mockImplementation(async (file: File) => ({
    key: `k/${file.name}`,
    mimeType: 'image/jpeg',
    title: file.name,
  }))
})
afterEach(() => {
  act(() => root?.unmount())
  root = undefined
  document.body.innerHTML = ''
  vi.clearAllMocks()
})
const text = (e: Element | null | undefined) =>
  (e?.textContent ?? '').replace(/[  ]/g, ' ').replace(/\s+/g, ' ').trim()
const settle = () => act(async () => await new Promise((r) => setTimeout(r, 0)))
const button = (label: string) =>
  [...document.querySelectorAll('button')].find(
    (b) => text(b) === label || b.getAttribute('aria-label') === label,
  ) as HTMLButtonElement
const labelled = (label: string) =>
  [...document.querySelectorAll('.iv-field__label')].find((x) => text(x) === label)
/** A field by its label: an input, or a Select's combobox (its label is a `span`). */
const field = (label: string) => {
  const l = labelled(label)
  if (!l) return null as unknown as HTMLInputElement
  const id = l.getAttribute('for')
  return (
    id ? document.getElementById(id) : l.closest('.iv-field')?.querySelector('[role="combobox"]')
  ) as HTMLInputElement
}
const helpOf = (label: string) =>
  text(labelled(label)?.closest('.iv-field')?.querySelector('.iv-field__help'))
function type(input: HTMLInputElement, value: string) {
  const set = Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, 'value')?.set
  act(() => {
    set?.call(input, value)
    input.dispatchEvent(new Event('input', { bubbles: true }))
  })
}
function choose(label: string, option: string) {
  const input = field(label)
  act(() => {
    input.focus()
    input.dispatchEvent(new KeyboardEvent('keydown', { key: 'ArrowDown', bubbles: true }))
  })
  const o = [...document.querySelectorAll('[role="option"]')].find((x) => text(x) === option)
  act(() => (o as HTMLElement | undefined)?.click())
}
/** Drops a file in the slot under the heading `slot` (« Recto », « Verso »). */
async function drop(slot: string, name: string) {
  const heading = [...document.querySelectorAll('h4')].find((h) => text(h) === slot)
  const input = heading?.parentElement?.querySelector(
    '.iv-drop input[type="file"]:not([capture])',
  ) as HTMLInputElement | undefined
  expect(input != null).toBe(true)
  const file = new File([new Uint8Array(64)], name, { type: 'image/jpeg' })
  Object.defineProperty(input, 'files', { value: [file], configurable: true })
  await act(async () => {
    input?.dispatchEvent(new Event('change', { bubbles: true }))
  })
  await settle()
  await settle()
}
/** What a wide screen shows: the phone's words (`.par-aid-id__narrow`) left out. */
const seen = (e: Element) => {
  const copy = e.cloneNode(true) as Element
  for (const n of copy.querySelectorAll('.par-aid-id__narrow')) n.remove()
  return text(copy)
}
const banners = () => [...document.querySelectorAll('.iv-banner')].map(seen)
const dialog = () => document.querySelector('[role="alertdialog"]')

const read = (over: Record<string, unknown> = {}) => ({
  type: 'identity_card',
  number: 'DEMO0000L41',
  expiresOn: '2035-11-19',
  issuedOn: null,
  issuingCountry: 'FR',
  lastName: 'Lescure',
  firstNames: 'Thibault',
  sides: 'front',
  read: 5,
  ...over,
})

function open(initial: AidIdentityState | null = null) {
  document.body.innerHTML = '<div class="iv-app"></div>'
  root = createRoot(document.body.lastElementChild as HTMLElement)
  act(() =>
    root?.render(
      <AidIdentity
        panel={{
          id: 'updates-aid',
          row: 'f-3',
          close: '/clients/mises-a-jour',
          title: 'Aider Thibault Lescure',
          sub: 'Pièce d’identité, échéance le 08/12/2026',
          position: 'Client 2 sur 6',
          nav: 'Pièce d’identité · Client 2 sur 6',
          previous: {
            label: 'Client précédent : Olivier Santerre',
            href: '/clients/mises-a-jour?aider=p',
          },
          next: { label: 'Client suivant : Albane Ravier', href: '/clients/mises-a-jour?aider=n' },
          keysLabel: 'changer de client',
          submit: 'Envoyer à Thibault Lescure pour confirmation',
          cancel: 'Annuler',
          locale: 'fr',
        }}
        holderId="00000000-0000-4000-8000-000000000003"
        fileId="00000000-0000-4000-8000-0000000000f3"
        name="Thibault Lescure"
        female={false}
        initial={initial}
        before={{ type: 'identity_card', until: '2026-12-08' }}
        record="Thibault Lescure"
        others={[
          { label: 'Coordonnées', value: 'Inchangées depuis le 08/12/2023' },
          { label: 'Situation financière', value: 'Inchangée depuis le 08/12/2023' },
        ]}
        sentHref="/clients/mises-a-jour?envoye=00000000-0000-4000-8000-000000000003"
        today="02/12/2026"
      />,
    ),
  )
}

describe('« Aider le client » on an identity piece (D2 v184 `PAR-26-aide`)', () => {
  it('reads the front, marks each field, awaits the back, and refuses to send without it (18 a, 18 b)', async () => {
    let finish: (v: unknown) => void = () => undefined
    actions.dropAidPiece.mockImplementationOnce(
      () =>
        new Promise((r) => {
          finish = r
        }),
    )
    open()
    expect(text(document.querySelector('.iv-note'))).toBe(
      'Ce que vous déposez sera marqué « Saisi par le conseiller » ; le client le confirmera.',
    )
    expect(text(document.querySelector('.iv-drop__title .par-aid-id__wide'))).toBe(
      'Déposez la nouvelle pièce d’identité',
    )
    await drop('Recto', 'cni-lescure-recto.jpg')
    // 18 a: the file under reading, the origin and the date already offered, no fields yet.
    expect(text(document.querySelector('.iv-file'))).toContain('Lecture de la pièce…')
    expect(field('Origine de la pièce') != null).toBe(true)
    expect(field('Numéro')).toBe(null)
    act(() => button('Envoyer à Thibault Lescure pour confirmation').click())
    expect(banners()).toContain('La lecture de la pièce n’est pas terminée.')
    expect(actions.sendAidIdentity).not.toHaveBeenCalled()
    await act(async () => finish({ ok: true, documentId: FRONT, reading: read() }))
    await settle()
    expect(actions.dropAidPiece).toHaveBeenCalledWith(
      expect.objectContaining({ side: 'front', fileId: '00000000-0000-4000-8000-0000000000f3' }),
    )
    // 18 b: read, the back awaited.
    expect(text(document.querySelector('.iv-file'))).toContain(
      'Recto · carte nationale d’identité, lue automatiquement',
    )
    expect([...document.querySelectorAll('.iv-box h3')].map(text)).toEqual([
      'Nouvelle pièce d’identité',
      'Informations lues, à vérifier',
    ])
    expect(field('Numéro').value).toBe('DEMO0000L41')
    expect(helpOf('Numéro')).toBe('Lu sur la pièce d’identité')
    expect(field('Date d’expiration').value).toBe('19/11/2035')
    expect(helpOf('Date de délivrance')).toBe('Sera lue sur le verso')
    expect(text(document.body)).toContain(
      'Nom et prénom lus : Thibault Lescure, comme dans son dossier.',
    )
    expect(text(document.body)).toContain('Déposez le verso de la carte d’identité')
    // The piece's icon (18 b), and nothing to confirm while the back is awaited.
    expect(
      document.querySelector('.iv-file__thumb .iv-i')?.getAttribute('style')?.includes('id-card'),
    ).toBe(true)
    expect(document.querySelector('.iv-confirm')).toBe(null)
    act(() => button('Envoyer à Thibault Lescure pour confirmation').click())
    expect(banners()).toContain('Il manque le verso de la pièce d’identité. Déposer le verso')
    expect(actions.sendAidIdentity).not.toHaveBeenCalled()
  })

  it('refuses a back that shows the front again, then reads the back and sends (PAR-24-verso, 18 e)', async () => {
    actions.dropAidPiece
      .mockResolvedValueOnce({ ok: true, documentId: FRONT, reading: read() })
      .mockResolvedValueOnce({ ok: false, error: 'again' })
      .mockResolvedValueOnce({
        ok: true,
        documentId: BACK,
        reading: read({ type: null, expiresOn: null, issuedOn: '2025-11-20', sides: 'back' }),
      })
    open()
    await drop('Recto', 'cni-lescure-recto.jpg')
    await drop('Verso', 'cni-lescure-recto-bis.jpg')
    expect(text(document.querySelector('.iv-file--error'))).toContain(
      'Ce fichier montre de nouveau le recto',
    )
    expect(banners()).toContain(
      'C’est encore le recto. Retournez la carte et déposez l’autre face : celle avec la bande de lecture en bas.',
    )
    await drop('Verso', 'cni-lescure-verso.jpg')
    expect(document.querySelector('.iv-file--error')).toBe(null)
    expect(field('Date de délivrance').value).toBe('20/11/2025')
    expect(helpOf('Date de délivrance')).toBe('Lu sur la pièce d’identité')
    // One field corrected: « Corrigé par vous », with what was read.
    type(field('Date d’expiration'), '19/11/2036')
    expect(helpOf('Date d’expiration')).toBe('Corrigé par vous. Lu sur la pièce : « 19/11/2035 »')
    choose('Origine de la pièce', 'Reçue par e-mail')
    type(field('Date de réception'), '02/12/2026')
    // The frame the client will confirm.
    expect([...document.querySelectorAll('.iv-confirm dt, .iv-confirm dd')].map(text)).toEqual([
      'Nouvelle pièce',
      'Carte nationale d’identité, valable jusqu’au 19/11/2036',
      'Avant',
      'Carte nationale d’identité, valable jusqu’au 08/12/2026',
    ])
    expect(text(document.querySelector('.iv-confirm p'))).toBe(
      'Saisi par vous le 02/12/2026, d’après la pièce reçue par e-mail. À confirmer par Thibault Lescure.',
    )
    // A file closed meanwhile: said so, nothing pushed.
    actions.sendAidIdentity.mockResolvedValueOnce('closed')
    await act(async () => button('Envoyer à Thibault Lescure pour confirmation').click())
    await settle()
    expect(banners()).toContain('Cette mise à jour ne peut plus être faite ici. Rechargez la page.')
    expect(push).not.toHaveBeenCalled()
    await act(async () => button('Envoyer à Thibault Lescure pour confirmation').click())
    await settle()
    expect(actions.sendAidIdentity).toHaveBeenCalledTimes(2)
    const sent = actions.sendAidIdentity.mock.calls[1]?.[0] as unknown as {
      state: AidIdentityState
    }
    expect(sent.state.front?.documentId).toBe(FRONT)
    expect(sent.state.back?.documentId).toBe(BACK)
    expect(push).toHaveBeenCalledWith(
      '/clients/mises-a-jour?envoye=00000000-0000-4000-8000-000000000003',
      { scroll: false },
    )
    // Sent, its pieces are the client's: leaving withdraws nothing.
    act(() => root?.unmount())
    root = undefined
    expect(actions.withdrawAidPieces).not.toHaveBeenCalled()
  })

  it('refuses a back of another card, and withdraws it (PAR-24-verso, state 3)', async () => {
    actions.dropAidPiece
      .mockResolvedValueOnce({ ok: true, documentId: FRONT, reading: read() })
      .mockResolvedValueOnce({
        ok: true,
        documentId: BACK,
        reading: read({ number: 'DEMO9999Z99', sides: 'back' }),
      })
    open()
    await drop('Recto', 'cni-lescure-recto.jpg')
    await drop('Verso', 'cni-autre-verso.jpg')
    expect(text(document.querySelector('.iv-file--error'))).toContain(
      'Ce verso ne correspond pas au recto',
    )
    expect(actions.withdrawAidPieces).toHaveBeenCalledWith({ documentIds: [BACK] })
    expect(field('Numéro').value).toBe('DEMO0000L41')
  })

  it('deletes an unreadable file with its origin, and keeps a photo nothing was read on (18 c, 18 d)', async () => {
    actions.dropAidPiece
      .mockResolvedValueOnce({ ok: false, error: 'unreadable' })
      .mockResolvedValueOnce({
        ok: true,
        documentId: FRONT,
        reading: read({
          type: null,
          number: null,
          expiresOn: null,
          lastName: null,
          firstNames: null,
          read: 0,
        }),
      })
    open()
    await drop('Recto', 'cni-protegee.pdf')
    expect(banners()).toContain(
      'Ce fichier n’a pas pu être lu. Il est peut-être protégé par un mot de passe, ou endommagé. Il a été supprimé.',
    )
    expect(field('Origine de la pièce')).toBe(null)
    expect(document.querySelector('.iv-drop') != null).toBe(true)
    await drop('Recto', 'cni-lescure-recto.jpg')
    expect(text(document.querySelector('.iv-file'))).toContain(
      'Recto · gardé, informations non relevées',
    )
    expect(banners()).toContain(
      'Les informations n’ont pas pu être relevées sur la pièce. La photo est peut-être floue, coupée ou prise avec un reflet. Saisissez-les en lisant la pièce, ou déposez une meilleure photo.',
    )
    // Its first sentence in bold, as the frame sets it.
    expect([...document.querySelectorAll('.iv-banner b')].map(text)).toContain(
      'Les informations n’ont pas pu être relevées sur la pièce.',
    )
    expect(helpOf('Numéro')).toBe('Non trouvé sur la pièce ; saisissez-le')
    type(field('Numéro'), 'DEMO0000L41')
    expect(helpOf('Numéro')).toBe('Saisi par vous')
    // The type set to a residence permit, read as none: its back asked for (PAR-24-verso, 4).
    choose('Type de pièce', 'Titre de séjour')
    expect([...document.querySelectorAll('.iv-note')].map(text)).toContain(
      'Un titre de séjour a deux faces : déposez aussi le verso, plus haut.',
    )
    // A passport has no back: choosing it offers no « Verso ».
    choose('Type de pièce', 'Passeport')
    expect([...document.querySelectorAll('h4')].map(text)).toEqual(['Pièce'])
    // A field missing on « Envoyer » is marked, nothing sent.
    act(() => button('Envoyer à Thibault Lescure pour confirmation').click())
    expect(banners()).toContain('Complétez les informations signalées avant d’envoyer.')
    expect(actions.sendAidIdentity).not.toHaveBeenCalled()
  })

  it('asks before closing what it holds, and drops or keeps it (18 f)', async () => {
    actions.dropAidPiece.mockResolvedValue({ ok: true, documentId: FRONT, reading: read() })
    open()
    // Nothing new: « Annuler » closes at once.
    act(() => button('Annuler').click())
    expect(dialog()).toBe(null)
    expect(push).toHaveBeenCalledWith('/clients/mises-a-jour', { scroll: false })
    push.mockClear()
    await drop('Recto', 'cni-lescure-recto.jpg')
    act(() => button('Annuler').click())
    expect(text(dialog()?.querySelector('h2'))).toBe('Enregistrer vos modifications ?')
    expect(text(dialog())).toContain(
      'Vous avez déposé une nouvelle pièce pour Thibault Lescure sans l’envoyer. Enregistrée, elle vous attend ici ; il ne la voit pas encore.',
    )
    expect(push).not.toHaveBeenCalled()
    // « Annuler » of the question: back to the drawer, nothing lost.
    const inDialog = (label: string) =>
      [...(dialog()?.querySelectorAll('button') ?? [])].find((b) => text(b) === label) as
        | HTMLButtonElement
        | undefined
    act(() => inDialog('Annuler')?.click())
    expect(dialog()).toBe(null)
    expect(actions.withdrawAidPieces).not.toHaveBeenCalled()
    // « Enregistrer »: the adviser's draft, then the move.
    act(() => button('Client suivant : Albane Ravier').click())
    await act(async () => inDialog('Enregistrer')?.click())
    await settle()
    expect(actions.saveAidIdentityDraft).toHaveBeenCalledWith(
      expect.objectContaining({ fileId: '00000000-0000-4000-8000-0000000000f3' }),
    )
    expect(push).toHaveBeenCalledWith('/clients/mises-a-jour?aider=n', { scroll: false })
    expect(actions.withdrawAidPieces).not.toHaveBeenCalled()
  })

  it('says why core refused, never « Réessayez » (#897)', async () => {
    const piece = { documentId: FRONT, name: 'cni-lescure.jpg', read: true }
    open({
      front: piece,
      back: { ...piece, documentId: BACK },
      source: 'email',
      receivedOn: '02/12/2026',
      fields: {
        type: 'identity_card',
        number: 'DEMO0000L41',
        expiresOn: '19/11/2035',
        issuedOn: '20/11/2025',
      },
      read: {
        type: 'identity_card',
        number: 'DEMO0000L41',
        expiresOn: '2035-11-19',
        issuedOn: null,
        issuingCountry: 'FR',
        lastName: 'Lescure',
        firstNames: 'Thibault',
      },
    } as unknown as AidIdentityState)
    const limit = 'Cette action a atteint la limite fixée par la démonstration.'
    const closed = 'Cette mise à jour ne peut plus être faite ici. Rechargez la page.'
    // The sending: `core`'s cap.
    actions.sendAidIdentity.mockResolvedValueOnce('limit')
    await act(async () => button('Envoyer à Thibault Lescure pour confirmation').click())
    await settle()
    expect(banners().some((b) => b.startsWith(limit))).toBe(true)
    expect(push).not.toHaveBeenCalled()
    // A face refused when its upload is asked: the file closed meanwhile, or the cap; then filed,
    // and refused by `core`'s cap. Each in an empty drawer.
    const again = () => {
      act(() => root?.unmount())
      open()
    }
    again()
    send.mockResolvedValueOnce({ error: 'closed' })
    await drop('Recto', 'cni-lescure-recto.jpg')
    expect(banners()).toContain(closed)
    again()
    send.mockResolvedValueOnce({ error: 'limit' })
    await drop('Recto', 'cni-lescure-recto.jpg')
    expect(text(document.querySelector('.iv-file--error')).includes(limit)).toBe(true)
    again()
    actions.dropAidPiece.mockResolvedValueOnce({ ok: false, error: 'limit' })
    await drop('Recto', 'cni-lescure-recto.jpg')
    expect(text(document.querySelector('.iv-file--error')).includes(limit)).toBe(true)
    expect(actions.dropAidPiece).toHaveBeenCalledTimes(1)
  })

  it('says a draft refused because the file is no longer open, and stays (#897)', async () => {
    actions.dropAidPiece.mockResolvedValue({ ok: true, documentId: FRONT, reading: read() })
    actions.saveAidIdentityDraft.mockResolvedValueOnce('closed' as never)
    open()
    await drop('Recto', 'cni-lescure-recto.jpg')
    act(() => button('Client suivant : Albane Ravier').click())
    const save = [...(dialog()?.querySelectorAll('button') ?? [])].find(
      (b) => text(b) === 'Enregistrer',
    )
    await act(async () => save?.click())
    await settle()
    expect(banners()).toContain('Cette mise à jour ne peut plus être faite ici. Rechargez la page.')
    expect(push).not.toHaveBeenCalled()
  })

  it('« Enregistrer » during a reading waits for it, and keeps the face read (18 f)', async () => {
    let finish: (v: unknown) => void = () => undefined
    actions.dropAidPiece.mockImplementation(() => new Promise((r) => (finish = r)))
    open()
    await drop('Recto', 'cni-lescure-recto.jpg')
    // The move unmounts the drawer at once, before it renders again.
    push.mockImplementationOnce(() => {
      root?.unmount()
      root = undefined
    })
    act(() => button('Client suivant : Albane Ravier').click())
    expect(text(dialog())).toContain('Vous avez déposé une nouvelle pièce pour Thibault Lescure')
    const save = [...(dialog()?.querySelectorAll('button') ?? [])].find(
      (b) => text(b) === 'Enregistrer',
    )
    await act(async () => save?.click())
    expect(actions.saveAidIdentityDraft).not.toHaveBeenCalled()
    await act(async () => finish({ ok: true, documentId: FRONT, reading: read() }))
    await settle()
    expect(actions.saveAidIdentityDraft).toHaveBeenCalledTimes(1)
    const saved = actions.saveAidIdentityDraft.mock.calls[0]?.[0] as { state: AidIdentityState }
    expect(saved.state.front?.documentId).toBe(FRONT)
    expect(push).toHaveBeenCalledWith('/clients/mises-a-jour?aider=n', { scroll: false })
    // The drawer gone, the piece saved stays.
    expect(root).toBe(undefined)
    expect(actions.withdrawAidPieces).not.toHaveBeenCalled()
  })

  it('offers the phone’s camera first, in the phone’s words (PAR-24-verso, states 5 and 7)', async () => {
    actions.dropAidPiece.mockResolvedValue({ ok: true, documentId: FRONT, reading: read() })
    open()
    const camera = document.querySelector('.par-aid-id__photo input[capture="environment"]') as
      | HTMLInputElement
      | undefined
    expect(camera?.getAttribute('accept')).toBe('image/*')
    expect(text(document.querySelector('.par-aid-id__photo button'))).toBe('Prendre en photo')
    expect(text(document.querySelector('.iv-drop__title .par-aid-id__narrow'))).toBe(
      'Photographiez la nouvelle pièce d’identité',
    )
    const file = new File([new Uint8Array(64)], 'photo.jpg', { type: 'image/jpeg' })
    Object.defineProperty(camera, 'files', { value: [file], configurable: true })
    await act(async () => {
      camera?.dispatchEvent(new Event('change', { bubbles: true }))
    })
    await settle()
    await settle()
    expect(actions.dropAidPiece).toHaveBeenCalledTimes(1)
    expect(text(document.querySelector('.iv-drop__title .par-aid-id__narrow'))).toBe(
      'Photographiez le verso de la carte',
    )
  })

  it('« Ne pas enregistrer » withdraws what was dropped since the draft, and keeps the draft’s', async () => {
    actions.dropAidPiece.mockResolvedValue({ ok: true, documentId: AGAIN, reading: read() })
    open({
      front: { documentId: FRONT, name: 'cni-lescure-recto.jpg', read: true },
      back: null,
      source: 'email',
      receivedOn: '02/12/2026',
      fields: {
        type: 'identity_card',
        number: 'DEMO0000L41',
        expiresOn: '19/11/2035',
        issuedOn: '',
      },
      read: {
        type: 'identity_card',
        number: 'DEMO0000L41',
        expiresOn: '2035-11-19',
        issuedOn: null,
        issuingCountry: 'FR',
        lastName: 'Lescure',
        firstNames: 'Thibault',
      },
    })
    // The draft reopens as it was saved.
    expect(text(document.querySelector('.iv-file'))).toContain('cni-lescure-recto.jpg')
    expect(field('Numéro').value).toBe('DEMO0000L41')
    // Replaced: the draft's front is not withdrawn yet, the new one is on « Ne pas enregistrer ».
    act(() => button('Retirer cni-lescure-recto.jpg').click())
    expect(actions.withdrawAidPieces).not.toHaveBeenCalled()
    await drop('Recto', 'cni-lescure-recto-2.jpg')
    act(() => button('Fermer').click())
    const discard = [...(dialog()?.querySelectorAll('button') ?? [])].find(
      (b) => text(b) === 'Ne pas enregistrer',
    )
    act(() => discard?.click())
    expect(actions.withdrawAidPieces).toHaveBeenCalledWith({ documentIds: [AGAIN] })
    expect(actions.saveAidIdentityDraft).not.toHaveBeenCalled()
    expect(push).toHaveBeenCalledWith('/clients/mises-a-jour', { scroll: false })
  })
})
