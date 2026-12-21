// #335 in a DOM (happy-dom; D1 v228 `MiseAJour`): the proof of a new address read, the address
// saved as proposed names the piece whose reading she accepts, so that `core` records the line
// with the source `ai_proposal_accepted` (foundations 11.1, rule 3); a value she changed does not.

import { act } from 'react'
import { createRoot, type Root } from 'react-dom/client'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import type { AddressReading } from '@/app/(espace)/profil/dossier/mise-a-jour/actions'
import { sameAsRead } from './file/as-read'
import { Update, type UpdateProps, type UpdateTexts } from './update'

declare global {
  var IS_REACT_ACT_ENVIRONMENT: boolean
}
globalThis.IS_REACT_ACT_ENVIRONMENT = true

vi.mock('next/navigation', () => ({ useRouter: () => ({ push: vi.fn(), refresh: vi.fn() }) }))

class FakeXhr {
  status = 200
  upload: { onprogress: ((e: ProgressEvent) => void) | null } = { onprogress: null }
  onload: (() => void) | null = null
  onerror: (() => void) | null = null
  open() {}
  setRequestHeader() {}
  send() {
    queueMicrotask(() => this.onload?.())
  }
}

let root: Root | undefined
const realXhr = globalThis.XMLHttpRequest
beforeEach(() => {
  globalThis.XMLHttpRequest = FakeXhr as unknown as typeof XMLHttpRequest
})
afterEach(() => {
  act(() => root?.unmount())
  root = undefined
  document.body.innerHTML = ''
  globalThis.XMLHttpRequest = realXhr
})

const PROOF = '5a0c0b4e-6a1e-4b8f-9d0e-3c1d2b7a9e10'
const OTHER = '7b1d2c5f-0a2e-4c9f-8e1f-4d2e3c8b0f21'
const READ: AddressReading = {
  type: 'energy_bill',
  date: '2026-11-12',
  line1: '12 rue des Lilas',
  line2: null,
  postalCode: '69003',
  city: 'Lyon',
  country: 'FR',
  read: 6,
}

const TEXTS = {
  head: { title: 'Mise à jour', lead: 'Lead', ready: 'Prêt' },
  banner: null,
  state: { todo: 'À compléter', confirm: 'À confirmer', done: 'À jour' },
  contact: 'Coordonnées',
  home: 'Adresse',
  homePending: 'À vérifier',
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
  taxBlock: 'Résidence fiscale',
  taxOpened: null,
  rest: 'Le reste',
  confirm: 'Confirmer',
  restFailed: 'Échec',
  bar: { send: 'Envoyer', hint: 'Indice' },
  code: {
    title: 'Code',
    lead: 'Lead',
    body: 'Corps',
    label: 'Code',
    sent: 'Envoyé à {{to}}.',
    resend: 'Renvoyer',
    wrong: { one: '{{n}}', other: '{{n}}' },
    attempts: { title: 'Trop', body: 'Plus tard' },
    expired: { title: 'Expiré', body: 'Renvoyez' },
  },
  failed: 'Échec',
} satisfies UpdateTexts

function mount() {
  const save = vi.fn(async (_data: Record<string, unknown>, _options?: { readingOf?: string }) => ({
    ok: true as const,
    at: '2026-12-01T10:00:00Z',
  }))
  const read = vi.fn(
    async (_id: string): Promise<{ ok: true; reading: AddressReading } | { ok: false }> => ({
      ok: true,
      reading: READ,
    }),
  )
  const send = {
    prepare: vi.fn(async () => ({ ok: true, key: 'holders/h/k', url: 'https://bucket/put' })),
    file: vi.fn(async ({ name }: { name: string }) => ({ ok: true, id: PROOF, title: name })),
  }
  const props: UpdateProps = {
    change: {
      kind: 'address',
      contact: {
        done: false,
        initial: { phone: '+33600000000' },
        rows: {
          replaces: null,
          home: null,
          proof: null,
          tax: { value: 'Identique', mark: 'Saisie par vous' },
          phone: { value: '06 00 00 00 00', mark: 'Saisi par vous' },
        },
        send,
        read,
        save,
        search: async () => [],
        countries: [{ value: 'FR', label: 'France' }],
        proofTypes: [{ value: 'energy_bill', label: 'Facture d’énergie' }],
        proofFields: { type: 'Type', date: 'Date', dateHelp: 'JJ/MM/AAAA', dateError: 'Erreur' },
        address: {
          line1: 'Adresse',
          line2: 'Complément',
          line2Help: 'Bâtiment',
          postalCode: 'Code postal',
          city: 'Ville',
          country: 'Pays',
          countOne: '1',
          countMany: '{{count}}',
        },
        piece: {
          drop: 'Glissez',
          over: 'Déposez',
          hint: 'PDF',
          phone: 'Téléphone',
          camera: 'Photo',
          received: 'Reçu',
          kept: 'Conservée',
          failed: 'Échec',
          type: 'Format',
          size: 'Taille',
        },
      },
      tax: null,
    },
    identity: { box: <p>Identité</p>, done: true, title: 'Identité' },
    rest: [],
    confirmBlocks: vi.fn(async () => ({ ok: true })),
    confirmUnchanged: null,
    requestCode: vi.fn(async () => ({ ok: true, to: 'c•••@exemple.fr' })),
    confirmFile: vi.fn(async () => ({ ok: true }) as const),
    sent: '/profil/dossier/mise-a-jour',
    side: null,
    texts: TEXTS,
    locale: 'fr',
  }
  const host = document.createElement('div')
  document.body.append(host)
  root = createRoot(host)
  act(() => root?.render(<Update {...props} />))
  return { save, read, send }
}

const settle = async () => {
  for (let i = 0; i < 8; i += 1) await act(async () => undefined)
}
const drop = async () => {
  const input = document.querySelector('.iv-drop > input[type=file]') as HTMLInputElement
  const file = new File(['pdf'], 'facture.pdf', { type: 'application/pdf' })
  Object.defineProperty(input, 'files', { value: [file], configurable: true })
  await act(async () => {
    input.dispatchEvent(new Event('change', { bubbles: true }))
  })
  await settle()
}
const type = (id: string, value: string) =>
  act(() => {
    const input = document.getElementById(id) as HTMLInputElement
    Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, 'value')?.set?.call(input, value)
    input.dispatchEvent(new Event('input', { bubbles: true }))
  })
const save = async () => {
  const button = [...document.querySelectorAll('button')].find(
    (b) => b.textContent === 'Enregistrer',
  ) as HTMLButtonElement
  await act(async () => button.click())
  await settle()
}

describe('#335 the proof read, the address saved as proposed', () => {
  it('names the piece whose reading she accepts', async () => {
    const { save: saved, read } = mount()
    await drop()
    expect(read).toHaveBeenCalledWith(PROOF)
    await save()
    expect(saved).toHaveBeenCalledTimes(1)
    expect(saved.mock.calls[0]?.[1]).toEqual({ readingOf: PROOF })
    const data = saved.mock.calls[0]?.[0] as { address: Record<string, unknown> }
    expect(data.address).toEqual({
      line1: '12 rue des Lilas',
      postalCode: '69003',
      city: 'Lyon',
      country: 'FR',
    })
  })

  it('a value read and changed by her: the save accepts no reading', async () => {
    const { save: saved } = mount()
    await drop()
    type('u-home-city', 'Villeurbanne')
    await save()
    expect(saved).toHaveBeenCalledTimes(1)
    expect(saved.mock.calls[0]?.length).toBe(1)
  })

  it('a field the reading left empty, given by her: the save accepts no reading', async () => {
    const { save: saved, read } = mount()
    read.mockResolvedValueOnce({ ok: true, reading: { ...READ, line1: null, read: 5 } })
    await drop()
    type('u-home-line1', '14 rue des Lilas')
    await save()
    expect(saved).toHaveBeenCalledTimes(1)
    expect(saved.mock.calls[0]?.length).toBe(1)
  })

  it('the proof’s date read and changed by her: the save accepts no reading', async () => {
    const { save: saved } = mount()
    await drop()
    type('u-proof-date', '13/11/2026')
    await save()
    expect(saved).toHaveBeenCalledTimes(1)
    expect(saved.mock.calls[0]?.length).toBe(1)
  })

  it('a second « Enregistrer » after the first is hers, and names no reading', async () => {
    const { save: saved } = mount()
    await drop()
    await save()
    await save()
    expect(saved).toHaveBeenCalledTimes(2)
    expect(saved.mock.calls[0]?.[1]).toEqual({ readingOf: PROOF })
    expect(saved.mock.calls[1]?.length).toBe(1)
  })

  it('a reading that comes back for a proof since removed is dropped', async () => {
    const { save: saved, read, send } = mount()
    let late: (r: { ok: true; reading: AddressReading }) => void = () => undefined
    read.mockImplementationOnce(
      () =>
        new Promise((resolve) => {
          late = resolve
        }),
    )
    read.mockResolvedValueOnce({ ok: true, reading: { ...READ, city: 'Villeurbanne' } })
    send.file.mockResolvedValueOnce({ ok: true, id: OTHER, title: 'ancienne.pdf' })
    await drop()
    await act(async () =>
      (
        [...document.querySelectorAll('button')].find(
          (b) => b.getAttribute('aria-label') === 'Retirer le document',
        ) as HTMLButtonElement
      ).click(),
    )
    await drop()
    await act(async () => late({ ok: true, reading: READ }))
    await settle()
    // What the removed proof gave is neither shown nor taken as read for the new one.
    expect((document.getElementById('u-home-city') as HTMLInputElement).value).toBe('Villeurbanne')
    await save()
    expect(saved).toHaveBeenCalledTimes(1)
    expect(saved.mock.calls[0]?.[1]).toEqual({ readingOf: PROOF })
  })

  it('compares value for value, whatever the order of the keys, nothing added', () => {
    expect(sameAsRead({ b: 1, a: { d: 2, c: 3 } }, { a: { c: 3, d: 2 }, b: 1 })).toBe(true)
    expect(sameAsRead({ a: 1, b: undefined }, { a: 1 })).toBe(true)
    expect(sameAsRead({ a: 1, b: 2 }, { a: 1 })).toBe(false)
    expect(sameAsRead({ a: 2 }, { a: 1 })).toBe(false)
    expect(sameAsRead({ a: [1, 2] }, { a: [2, 1] })).toBe(false)
  })
})
