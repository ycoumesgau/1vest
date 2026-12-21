// A piece deposited on its line (D1 (suite) v29 `SectionEntiteEtats`, point 1): the file goes with
// its progress and « Annuler l'envoi », then the line is read again; a file refused (type, size, a
// send cut short) keeps the zone open in error with « Choisir un autre fichier ».

import { act } from 'react'
import { createRoot, type Root } from 'react-dom/client'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import type { SectionPiece, SectionPiecesTexts } from './section-pieces'

const refresh = vi.fn()
vi.mock('next/navigation', () => ({ useRouter: () => ({ refresh, push: vi.fn() }) }))
vi.mock('@1vest/portal/native', () => ({
  scanPiece: vi.fn(),
  useInShell: () => false,
}))
const actions = vi.hoisted(() => ({
  prepareItemPiece: vi.fn(),
  fileItemPiece: vi.fn(),
  readItemAccounts: vi.fn(),
}))
vi.mock('./piece-actions', () => actions)
const put = vi.hoisted(() => ({
  putBytes: vi.fn<(...a: unknown[]) => Promise<boolean>>(async () => true),
}))
vi.mock('@/components/file/piece', () => put)
const { SectionPieces } = await import('./section-pieces')

declare global {
  var IS_REACT_ACT_ENVIRONMENT: boolean
}
globalThis.IS_REACT_ACT_ENVIRONMENT = true

const ID = 'sub-1'
const TEXTS: SectionPiecesTexts = {
  provide: 'Fournir',
  replace: 'Remplacer',
  over: 'Déposez le document pour l’envoyer',
  phone: 'Prendre la photo avec mon téléphone',
  camera: 'Prendre une photo',
  mb: '{{n}}\u00a0Mo',
  chooseAnother: 'Choisir un autre fichier',
  refused: {
    type: '{{name}} n’a pas été accepté : son contenu n’est pas un PDF, un JPEG, un PNG ou un HEIC. Choisissez un autre fichier.',
    size: '{{name}} pèse {{size}} : 20 Mo au plus. Choisissez un autre fichier.',
    cut: '{{name}} n’a pas été reçu : l’envoi s’est interrompu. Choisissez de nouveau le fichier.',
    cap: 'Votre compte a fait les dépôts permis par jour dans cette démonstration. Ils reprennent demain.',
  },
}
const piece: SectionPiece = {
  id: 'r-articles',
  title: 'Statuts à jour',
  icon: 'document',
  state: 'todo',
  assignee: { name: 'Paul Estève', label: 'Vous' },
  meta: 'Avant le 18/12/2026',
  messages: null,
  detail: [],
  reason: null,
  menu: null,
  mine: true,
  section: 'identity',
  sectionName: 'Identité de l’entité',
  dueOn: '2026-12-18',
  canWrite: false,
  gesture: 'provide',
  drop: 'Glissez ici les statuts à jour',
  hint: 'Signés et datés. PDF, JPEG, PNG ou HEIC, 20 Mo au plus',
}

let root: Root | undefined
let host: HTMLElement
beforeEach(async () => {
  actions.prepareItemPiece.mockResolvedValue({ ok: true, key: 'k', url: 'https://bucket/k' })
  actions.fileItemPiece.mockResolvedValue({ ok: true })
  put.putBytes.mockResolvedValue(true)
  host = document.createElement('div')
  document.body.append(host)
  root = createRoot(host)
  await act(async () =>
    root?.render(<SectionPieces id={ID} pieces={[piece]} texts={TEXTS} locale="fr" />),
  )
})
afterEach(() => {
  act(() => root?.unmount())
  root = undefined
  vi.clearAllMocks()
  document.body.innerHTML = ''
})

const text = (node: Element | null | undefined) =>
  node?.textContent?.replace(/[\u00a0\u202f]/g, ' ') ?? ''
const button = (label: string) =>
  [...host.querySelectorAll('button')].find(
    (b) => text(b) === label || b.getAttribute('aria-label') === label,
  ) as HTMLButtonElement | undefined
const click = async (el: Element | undefined) => {
  expect(el).toBeTruthy()
  await act(async () => (el as HTMLElement).click())
}
const choose = async (file: File) => {
  const input = host.querySelector('.iv-drop input[type="file"]') as HTMLInputElement
  expect(input).toBeTruthy()
  Object.defineProperty(input, 'files', { value: [file], configurable: true })
  await act(async () => {
    input.dispatchEvent(new Event('change', { bubbles: true }))
  })
}
const pdf = (name = 'statuts-corbelie-2024.pdf', bytes = 1024) =>
  new File([new Uint8Array(bytes)], name, { type: 'application/pdf' })

describe('A piece deposited on its line', () => {
  it('sends the file to the place core signs, files it on its item, then reads the line again', async () => {
    await click(button('Fournir'))
    await choose(pdf())
    expect(actions.prepareItemPiece).toHaveBeenCalledWith(ID, 'r-articles', {
      mimeType: 'application/pdf',
      sizeBytes: 1024,
    })
    expect(put.putBytes.mock.calls[0]?.[0]).toBe('https://bucket/k')
    expect(actions.fileItemPiece).toHaveBeenCalledWith(ID, 'r-articles', {
      key: 'k',
      mimeType: 'application/pdf',
      name: 'statuts-corbelie-2024.pdf',
    })
    expect(refresh).toHaveBeenCalledTimes(1)
    expect(host.querySelector('.iv-drop')).toBeNull()
  })

  it('shows the file going with its progress and « Annuler l’envoi », which stops it', async () => {
    let finish: (ok: boolean) => void = () => {}
    let signal: AbortSignal | undefined
    put.putBytes.mockImplementation(
      (...a: unknown[]) =>
        new Promise<boolean>((resolve) => {
          finish = resolve
          signal = a[3] as AbortSignal
        }),
    )
    await click(button('Fournir'))
    await choose(pdf())
    // The line's button goes while the file is sent; the badge waits for core.
    expect(button('Fournir')).toBeUndefined()
    const row = host.querySelector('.iv-req__below .iv-file')
    expect(text(row?.querySelector('.iv-file__name'))).toBe('statuts-corbelie-2024.pdf')
    expect(text(row?.querySelector('.iv-file__meta'))).toBe('Envoi… 0 %')
    await click(button('Annuler l’envoi'))
    expect(signal?.aborted).toBe(true)
    await act(async () => finish(false))
    expect(actions.fileItemPiece).not.toHaveBeenCalled()
    expect(host.querySelector('[role="alert"]')).toBeNull()
    expect(button('Fournir')?.getAttribute('aria-expanded')).toBe('true')
    expect(host.querySelector('.iv-drop')).toBeTruthy()
  })

  it('stops before sending when cancelled while core prepares the place', async () => {
    let ready: (v: unknown) => void = () => {}
    actions.prepareItemPiece.mockImplementation(() => new Promise((resolve) => (ready = resolve)))
    await click(button('Fournir'))
    await choose(pdf())
    await click(button('Annuler l’envoi'))
    await act(async () => ready({ ok: true, key: 'k', url: 'https://bucket/k' }))
    expect(put.putBytes).not.toHaveBeenCalled()
    expect(actions.fileItemPiece).not.toHaveBeenCalled()
  })

  it('offers no cancel once the bytes are sent and core files the piece', async () => {
    let filed: (v: unknown) => void = () => {}
    actions.fileItemPiece.mockImplementation(() => new Promise((resolve) => (filed = resolve)))
    await click(button('Fournir'))
    await choose(pdf())
    expect(actions.fileItemPiece).toHaveBeenCalledTimes(1)
    expect(button('Annuler l’envoi')).toBeUndefined()
    expect(text(host.querySelector('.iv-file__meta'))).toBe('Envoi… 100 %')
    await act(async () => filed({ ok: true }))
    expect(refresh).toHaveBeenCalledTimes(1)
  })

  it('sends one piece at a time: another line waits while one goes', async () => {
    const other: SectionPiece = { ...piece, id: 'r-accounts', title: 'Derniers comptes annuels' }
    await act(async () =>
      root?.render(<SectionPieces id={ID} pieces={[piece, other]} texts={TEXTS} locale="fr" />),
    )
    put.putBytes.mockImplementation(() => new Promise<boolean>(() => {}))
    const gesture = (id: string) =>
      host.querySelector(`#piece-${id} .iv-req__action button, #piece-${id} button`) as
        | HTMLButtonElement
        | undefined
    await click(gesture('r-articles'))
    await choose(pdf())
    expect(gesture('r-accounts')?.getAttribute('aria-disabled')).toBe('true')
    await click(gesture('r-accounts'))
    expect(host.querySelectorAll('.iv-drop').length).toBe(0)
    // A link to the other line opens no zone meanwhile.
    window.location.hash = '#piece-r-accounts'
    await act(async () => {
      window.dispatchEvent(new HashChangeEvent('hashchange'))
      await new Promise((r) => setTimeout(r, 0))
    })
    expect(host.querySelectorAll('.iv-drop').length).toBe(0)
    window.location.hash = ''
  })

  it('reads the annual accounts once filed, « Lecture du document… » on the line (frame 1f)', async () => {
    let read: (v: unknown) => void = () => {}
    actions.readItemAccounts.mockImplementation(() => new Promise((resolve) => (read = resolve)))
    const accounts: SectionPiece = { ...piece, id: 'r-accounts', reads: true }
    await act(async () =>
      root?.render(<SectionPieces id={ID} pieces={[accounts]} texts={TEXTS} locale="fr" />),
    )
    await click(button('Fournir'))
    await choose(pdf('comptes-annuels-2025-complets.pdf'))
    expect(actions.readItemAccounts).toHaveBeenCalledWith(ID, 'r-accounts')
    const row = host.querySelector('.iv-req__below .iv-file[role="status"]')
    expect(row?.querySelector('.iv-file__thumb--reading')).toBeTruthy()
    expect(text(row?.querySelector('.iv-file__meta'))).toBe('Lecture du document…')
    expect(button('Annuler l’envoi')).toBeUndefined()
    // The piece filed, the page read again for « Reçu »; once read, again for the thresholds.
    expect(refresh).toHaveBeenCalledTimes(1)
    await act(async () => read({ ok: true }))
    expect(refresh).toHaveBeenCalledTimes(2)
  })

  it('reads nothing for a piece that is not the accounts', async () => {
    await click(button('Fournir'))
    await choose(pdf())
    expect(actions.readItemAccounts).not.toHaveBeenCalled()
    expect(refresh).toHaveBeenCalledTimes(1)
  })

  it('keeps the zone open in error for a file too heavy, named with its weight', async () => {
    await click(button('Fournir'))
    await choose(pdf('statuts-scan.pdf', 24 * 1024 * 1024))
    expect(actions.prepareItemPiece).not.toHaveBeenCalled()
    const field = host.querySelector('.iv-field.iv-field--error')
    expect(field?.querySelector('.iv-drop')).toBeTruthy()
    const error = field?.querySelector('.iv-field__error[role="alert"]')
    expect(text(error)).toBe(
      'statuts-scan.pdf pèse 24 Mo : 20 Mo au plus. Choisissez un autre fichier.',
    )
    const again = button('Choisir un autre fichier')
    expect(again?.getAttribute('aria-describedby')).toBe(error?.id)
    // Never « Réessayer » (#803).
    expect(button('Réessayer')).toBeUndefined()
  })

  it('says a file core refuses for its content, and a send cut short', async () => {
    actions.fileItemPiece.mockResolvedValueOnce({ ok: false, refused: 'type' })
    await click(button('Fournir'))
    await choose(pdf('statuts-corbelie.pdf'))
    expect(text(host.querySelector('[role="alert"]'))).toBe(
      'statuts-corbelie.pdf n’a pas été accepté : son contenu n’est pas un PDF, un JPEG, un PNG ou un HEIC. Choisissez un autre fichier.',
    )
    expect(refresh).not.toHaveBeenCalled()
    put.putBytes.mockResolvedValueOnce(false)
    await choose(pdf('statuts-corbelie.pdf'))
    expect(text(host.querySelector('[role="alert"]'))).toBe(
      'statuts-corbelie.pdf n’a pas été reçu : l’envoi s’est interrompu. Choisissez de nouveau le fichier.',
    )
    expect(actions.fileItemPiece).toHaveBeenCalledTimes(1)
  })
})
