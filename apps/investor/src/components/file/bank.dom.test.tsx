// INV-45 in a DOM (happy-dom): the RIB first (D1 v203 `BanqueArrivee`), its sending and its
// refusal, the fields it opens (v201 `BanqueNonLue`), the BIC typed and checked (`BanqueBic`),
// and « Retirer le document », which closes them again.

import { act } from 'react'
import { createRoot, type Root } from 'react-dom/client'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import type { JourneyTexts } from '../journey'
import { Bank, type BankReader, type BankTexts, ibanOutsideEea, ibanValid } from './bank'
import type { PieceSend } from './piece'
import { SAVE_DELAY, type Save } from './use-block'

declare global {
  var IS_REACT_ACT_ENVIRONMENT: boolean
}
globalThis.IS_REACT_ACT_ENVIRONMENT = true

const push = vi.fn()
vi.mock('next/navigation', () => ({ useRouter: () => ({ push, refresh: vi.fn() }) }))

/** The bucket's upload: answers 200, or `status`. */
let bucketStatus = 200
const puts: { url: string; type: string | null }[] = []
class FakeXhr {
  status = 0
  upload: { onprogress: ((e: ProgressEvent) => void) | null } = { onprogress: null }
  onload: (() => void) | null = null
  onerror: (() => void) | null = null
  private url = ''
  private type: string | null = null
  open(_method: string, url: string) {
    this.url = url
  }
  setRequestHeader(name: string, value: string) {
    if (name === 'content-type') this.type = value
  }
  send() {
    puts.push({ url: this.url, type: this.type })
    this.status = bucketStatus
    queueMicrotask(() => this.onload?.())
  }
}

let root: Root | undefined
const realXhr = globalThis.XMLHttpRequest
beforeEach(() => {
  push.mockClear()
  puts.length = 0
  bucketStatus = 200
  globalThis.XMLHttpRequest = FakeXhr as unknown as typeof XMLHttpRequest
  vi.useFakeTimers()
})
afterEach(() => {
  act(() => root?.unmount())
  root = undefined
  document.body.innerHTML = ''
  globalThis.XMLHttpRequest = realXhr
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
const TEXTS: BankTexts = {
  title: 'Coordonnées bancaires',
  lead: 'Le compte prélevé.',
  rib: 'Votre RIB',
  knowTitle: 'À savoir sur ce compte',
  know: ['À votre nom.', 'Dans l’Union européenne.', 'Le premier règlement.'],
  account: 'Votre compte',
  iban: 'IBAN',
  ibanHelp: 'Recopiez-le depuis votre RIB : nos équipes le comparent ensuite au document.',
  ibanError: 'Cet IBAN n’est pas valide : un caractère est sans doute mal recopié.',
  bic: 'BIC',
  bicHelp: 'Recopiez-le depuis votre RIB.',
  bicError: 'Un BIC compte 8 ou 11 caractères, lettres et chiffres, sans espace.',
  bicCountry: 'Ce BIC est celui d’une banque d’un autre pays que votre IBAN.',
  outside: {
    title: 'Cette situation est prévue',
    body: 'Ce compte est tenu {{where}}, hors de l’Union européenne.',
  },
  holder: 'Titulaire du compte',
  joint: 'C’est un compte joint',
  lock: 'Plus tard, un changement de compte sera confirmé par un code.',
  waitTitle: 'Déposez d’abord votre RIB',
  waitBody: 'Les champs s’ouvrent dès qu’il est reçu.',
  cue: 'Déposez votre RIB pour continuer.',
  piece: {
    drop: 'Glissez ici votre RIB',
    over: 'Déposez le document pour l’envoyer',
    hint: 'PDF, JPEG, PNG ou HEIC, 20 Mo au plus par fichier',
    phone: 'Photo avec mon téléphone',
    camera: 'Prendre une photo',
    received: 'Bien reçu',
    kept: 'Ce document est conservé dans votre dossier d’investisseur.',
    failed: 'L’envoi n’a pas pu aboutir. Réessayez dans un instant.',
    type: 'Ce format n’est pas accepté. Envoyez un PDF, un JPEG, un PNG ou un HEIC.',
    size: 'Ce fichier dépasse 20 Mo.',
  },
}

const DOC = '3f2b8c1e-0d4a-4b7e-9a51-6c2d8e7f1a90'
const OLD = '11111111-2222-4333-8444-555555555555'

const sender = (over: Partial<PieceSend> = {}): PieceSend => ({
  prepare: vi.fn(async () => ({ ok: true, key: `holders/h/${DOC}`, url: 'https://bucket/put' })),
  file: vi.fn(async ({ name }: { name: string }) => ({ ok: true, id: DOC, title: name })),
  ...over,
})

function mount(
  save: Save,
  initial: Record<string, unknown> = {},
  piece: { id: string; name: string } | null = null,
  send = sender(),
  reader?: BankReader,
) {
  document.body.innerHTML = '<div></div>'
  root = createRoot(document.body.lastElementChild as HTMLElement)
  act(() =>
    root?.render(
      <Bank
        steps={[{ label: 'Coordonnées bancaires', state: 'current' }]}
        next="/dossier/recapitulatif"
        initial={initial}
        savedAt={null}
        save={save}
        piece={piece}
        send={send}
        texts={TEXTS}
        journey={JOURNEY}
        reader={reader}
        locale="fr"
      />,
    ),
  )
  return send
}

const saved = () => vi.fn<Save>(async () => ({ ok: true as const, at: '2026-11-30T10:02:00Z' }))
const text = () => document.body.textContent ?? ''
const field = (id: string) => document.getElementById(id) as HTMLInputElement | null
const button = (name: string) =>
  [...document.querySelectorAll('button')].find(
    (b) => b.textContent === name || b.getAttribute('aria-label') === name,
  ) as HTMLButtonElement
const wait = async (ms = SAVE_DELAY) => {
  await act(async () => {
    vi.advanceTimersByTime(ms)
  })
}
const type = (id: string, value: string) =>
  act(() => {
    const input = field(id) as HTMLInputElement
    Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, 'value')?.set?.call(input, value)
    input.dispatchEvent(new Event('input', { bubbles: true }))
  })
const leave = (id: string) =>
  act(() => {
    field(id)?.dispatchEvent(new FocusEvent('focusout', { bubbles: true }))
  })
/** Chooses a file in the drop zone, as « Choisir un fichier » does, and lets the sending run. */
const choose = async (file: File, from = '.iv-drop > input[type=file]') => {
  const input = document.querySelector(from) as HTMLInputElement
  Object.defineProperty(input, 'files', { value: [file], configurable: true })
  await act(async () => {
    input.dispatchEvent(new Event('change', { bubbles: true }))
  })
  for (let i = 0; i < 5; i += 1) await act(async () => undefined)
}
/** « Continuer » off: held by `aria-disabled`, and a click goes nowhere. */
const off = () => {
  const next = button('Continuer')
  act(() => next.click())
  return next.getAttribute('aria-disabled') === 'true' && push.mock.calls.length === 0
}
const pdf = (name = 'rib-kervella.pdf') => new File(['%PDF-1.7'], name, { type: 'application/pdf' })

describe('INV-45 the RIB first (D1 v203 `BanqueArrivee`)', () => {
  it('shows no field before the RIB, and « Continuer » is off', () => {
    mount(saved())
    expect(text().includes('Déposez d’abord votre RIB')).toBe(true)
    expect(text().includes('Les champs s’ouvrent dès qu’il est reçu.')).toBe(true)
    expect(field('inv-bank-iban')).toBeNull()
    expect(off()).toBe(true)
    expect(text().includes('Glissez ici votre RIB')).toBe(true)
  })

  it('sends the RIB, files it, names it in the block, and opens the fields on the IBAN', async () => {
    const save = saved()
    // An origin left from an earlier RIB is not this one's: `core` writes the new one's.
    const send = mount(save, { iban: 'FR7600000000000000000000042', source: 'meeting' })
    await choose(pdf())
    expect(send.prepare).toHaveBeenCalledWith({ mimeType: 'application/pdf', sizeBytes: 8 })
    expect(puts).toEqual([{ url: 'https://bucket/put', type: 'application/pdf' }])
    expect(send.file).toHaveBeenCalledWith({
      key: `holders/h/${DOC}`,
      mimeType: 'application/pdf',
      name: 'rib-kervella.pdf',
    })
    expect(text().includes('rib-kervella.pdf')).toBe(true)
    expect(text().includes('Bien reçu')).toBe(true)
    expect(document.activeElement?.id).toBe('inv-bank-iban')
    expect(field('inv-bank-iban')?.value).toBe('FR76 0000 0000 0000 0000 0000 042')
    expect(off()).toBe(false)
    await wait()
    expect(save).toHaveBeenLastCalledWith({ iban: 'FR7600000000000000000000042', documentId: DOC })
  })

  it('takes a photo on a phone with its camera, as « Prendre une photo » does', async () => {
    const send = mount(saved())
    const camera = document.querySelector('input[capture]') as HTMLInputElement
    expect([camera.accept, camera.getAttribute('capture')]).toEqual([
      'image/jpeg,image/png',
      'environment',
    ])
    await choose(new File(['jpeg'], 'photo.jpg', { type: 'image/jpeg' }), 'input[capture]')
    expect(send.file).toHaveBeenCalledWith(expect.objectContaining({ mimeType: 'image/jpeg' }))
    expect(text().includes('photo.jpg')).toBe(true)
  })

  it('refuses a format on its row and keeps the drop; a failed sending says so', async () => {
    const send = mount(saved(), {}, null, sender({ prepare: vi.fn(async () => ({ ok: false })) }))
    // The drop zone refuses a format itself, before anything is sent.
    await choose(new File(['GIF89a'], 'rib.gif', { type: 'image/gif' }))
    expect(document.querySelector('.iv-drop__refused')?.textContent).not.toBe('')
    expect(send.prepare).not.toHaveBeenCalled()
    await choose(pdf())
    expect(text().includes('L’envoi n’a pas pu aboutir.')).toBe(true)
    expect(document.querySelector('.iv-file--error')).not.toBeNull()
    expect(document.querySelector('.iv-drop')).not.toBeNull()
    expect(field('inv-bank-iban')).toBeNull()
  })

  it('keeps the fields closed when the bucket refuses the bytes', async () => {
    bucketStatus = 403
    const send = mount(saved())
    await choose(pdf())
    expect(send.file).not.toHaveBeenCalled()
    expect(text().includes('L’envoi n’a pas pu aboutir.')).toBe(true)
    expect(field('inv-bank-iban')).toBeNull()
  })
})

describe('INV-45 « Continuer » points at the RIB (D0 v150 ActionCue)', () => {
  it('says why it waits and rings « Choisir un fichier », until the RIB is received', async () => {
    mount(saved())
    const cue = document.querySelector('.iv-cue[data-cue="rib"]')
    expect(cue?.querySelector('button')?.textContent).toBe('Choisir un fichier')
    expect(document.querySelector('.iv-cue-reason')?.textContent).toBe(TEXTS.cue)
    await choose(pdf())
    expect(document.querySelector('[data-cue="rib"]')).toBeNull()
    expect(document.querySelector('.iv-cue-reason')).toBeNull()
  })
})

describe('INV-45 the fields (D1 v201 `BanqueNonLue`, v203 `BanqueBic`)', () => {
  const piece = { id: OLD, name: 'rib-kervella.pdf' }

  it('saves the IBAN as one word, and writes it by fours once left', async () => {
    const save = saved()
    mount(save, { documentId: OLD }, piece)
    type('inv-bank-iban', 'fr00 0000 0000 0000 0000 0000 000')
    leave('inv-bank-iban')
    expect(field('inv-bank-iban')?.value).toBe('FR00 0000 0000 0000 0000 0000 000')
    type('inv-bank-holder', 'Inès Kervella')
    act(() => (document.querySelector('label.iv-check input') as HTMLInputElement).click())
    await wait()
    expect(save).toHaveBeenLastCalledWith({
      documentId: OLD,
      iban: 'FR0000000000000000000000000',
      accountHolder: 'Inès Kervella',
      jointAccount: true,
    })
  })

  it('never saves a half-typed IBAN: the last whole one stays in the block', async () => {
    const save = saved()
    mount(save, { documentId: OLD, iban: 'FR760000DEMO000000000000042' }, piece)
    type('inv-bank-iban', 'FR76 0000 DEMO 0000 0000 0000 04')
    await wait()
    type('inv-bank-iban', '')
    await wait()
    for (const [data] of save.mock.calls)
      expect((data as { iban?: string }).iban).toBe('FR760000DEMO000000000000042')
    type('inv-bank-iban', 'FR00 0000 0000 0000 0000 0000 000')
    await wait()
    expect(save).toHaveBeenLastCalledWith(
      expect.objectContaining({ iban: 'FR0000000000000000000000000' }),
    )
  })

  it('never saves the prefix of a longer IBAN that passes mod 97: whole is its country’s length', async () => {
    // 17 of a German IBAN's 22 characters, whose mod 97 is 1 on its own.
    expect([ibanValid('DE360000000000000'), ibanValid('DE36000000000000000000')]).toEqual([
      false,
      true,
    ])
    expect(ibanValid('XX36000000000000000000')).toBe(false)
    const save = saved()
    mount(save, { documentId: OLD }, piece)
    const whole = 'DE36000000000000000000'
    for (let n = 1; n <= whole.length; n++) type('inv-bank-iban', whole.slice(0, n))
    await wait()
    const sent = save.mock.calls.map(([data]) => (data as { iban?: string }).iban)
    expect(sent.filter(Boolean).every((iban) => iban === whole)).toBe(true)
    expect(sent.includes(whole)).toBe(true)
  })

  it('says a wrong IBAN once left, as `core` checks it (D1 v205 `BanqueIban`)', () => {
    mount(saved(), { documentId: OLD }, piece)
    type('inv-bank-iban', 'FR76 3000 6000 0112 3456 7890 189')
    expect(text().includes(TEXTS.ibanError)).toBe(false)
    leave('inv-bank-iban')
    expect(text().includes(TEXTS.ibanError)).toBe(false)
    // One digit miscopied: the check digits no longer match.
    type('inv-bank-iban', 'FR76 3000 6000 0112 3456 7890 188')
    leave('inv-bank-iban')
    expect(text().includes(TEXTS.ibanError)).toBe(true)
    expect(field('inv-bank-iban')?.getAttribute('aria-invalid')).toBe('true')
    // The demonstration's visibly fictitious IBANs pass, as `core`'s do.
    type('inv-bank-iban', 'FR00 0000 0000 0000 0000 0000 000')
    leave('inv-bank-iban')
    expect(text().includes(TEXTS.ibanError)).toBe(false)
  })

  it('types the BIC, and says its form once left when it is wrong', async () => {
    const save = saved()
    mount(save, { documentId: OLD }, piece)
    expect(document.getElementById('inv-bank-bic-help')?.textContent).toBe(
      'Recopiez-le depuis votre RIB.',
    )
    type('inv-bank-bic', 'demofrp')
    expect(text().includes(TEXTS.bicError)).toBe(false)
    leave('inv-bank-bic')
    expect(text().includes(TEXTS.bicError)).toBe(true)
    expect(field('inv-bank-bic')?.getAttribute('aria-invalid')).toBe('true')
    // The value typed is kept: `core` keeps it too, as a point to fix (PRD 1.3).
    await wait()
    expect(save).toHaveBeenLastCalledWith({ documentId: OLD, bic: 'DEMOFRP' })
    type('inv-bank-bic', 'demo fr pp')
    expect(text().includes(TEXTS.bicError)).toBe(false)
    type('inv-bank-bic', 'DEMOFRPPXXX')
    expect(text().includes(TEXTS.bicError)).toBe(false)
  })

  it('warns, once left, of a BIC of another country than the IBAN, without holding « Continuer » (D1 v213)', async () => {
    mount(saved(), { documentId: OLD, iban: 'FR7600000000000000000000000' }, piece)
    const warned = () =>
      document.querySelector('.inv-bic-note')?.textContent?.includes(TEXTS.bicCountry) === true
    type('inv-bank-bic', 'DEMODEFFXXX')
    expect(warned()).toBe(false)
    leave('inv-bank-bic')
    expect(warned()).toBe(true)
    // A warning, not an error: the field is valid and « Continuer » goes on.
    expect(field('inv-bank-bic')?.getAttribute('aria-invalid')).toBe(null)
    expect(document.querySelector('.inv-bic-note')?.getAttribute('role')).toBe('status')
    expect(
      [...document.querySelectorAll('a, button')]
        .find((b) => b.textContent === 'Continuer')
        ?.getAttribute('aria-disabled'),
    ).not.toBe('true')
    type('inv-bank-bic', 'DEMOFRPPXXX')
    expect(warned()).toBe(false)
    // A bank of Réunion keeps a French IBAN; a BIC of the wrong form says its form only.
    type('inv-bank-bic', 'DEMORERRXXX')
    expect(warned()).toBe(false)
    type('inv-bank-bic', 'DEMODE')
    expect(warned()).toBe(false)
  })

  it('« Retirer le document » closes the fields, keeps what was typed, and focuses the drop', async () => {
    const save = saved()
    mount(
      save,
      {
        documentId: OLD,
        source: 'client_upload',
        receivedOn: '2026-11-29',
        iban: 'FR7600000000000000000000042',
      },
      piece,
    )
    act(() => button('Retirer le document').click())
    expect(field('inv-bank-iban')).toBeNull()
    expect(text().includes('Déposez d’abord votre RIB')).toBe(true)
    expect(document.activeElement?.textContent).toBe('Choisir un fichier')
    expect(off()).toBe(true)
    await wait()
    expect(save).toHaveBeenLastCalledWith({ iban: 'FR7600000000000000000000042' })
  })
})

describe('INV-45 rule 3: an account outside the EU and the EEA (D1 v214 `BanqueHorsUe`)', () => {
  const piece = { id: OLD, name: 'rib-kervella.pdf' }
  // Visibly fictitious IBANs, as rule 9 asks: a country, « 00 », zeros.
  const SWISS = 'CH00000000000000000'.padEnd(21, '0')
  const GERMAN = 'DE00'.padEnd(22, '0')
  const next = () =>
    [...document.querySelectorAll('a, button')].find((b) => b.textContent === 'Continuer')

  it('reads the country of a whole IBAN only, and the EEA with France’s outermost regions', () => {
    expect(ibanOutsideEea(SWISS)).toBe('CH')
    expect(ibanOutsideEea(GERMAN)).toBe(null)
    expect(ibanOutsideEea('NO00'.padEnd(15, '0'))).toBe(null)
    expect(ibanOutsideEea('GB00'.padEnd(22, '0'))).toBe('GB')
    expect(ibanOutsideEea('CH00 0000')).toBe(null)
  })

  it('says where the account is under the IBAN, keeps it, and « Continuer » stays active', async () => {
    const save = saved()
    mount(save, { documentId: OLD }, piece)
    type('inv-bank-iban', SWISS)
    const box = document.getElementById('inv-bank-outside')
    expect(box?.textContent?.includes('Ce compte est tenu en Suisse, hors')).toBe(true)
    expect(field('inv-bank-iban')?.getAttribute('aria-invalid')).toBe(null)
    expect(next()?.getAttribute('aria-disabled')).not.toBe('true')
    await wait()
    expect(save).toHaveBeenLastCalledWith({ documentId: OLD, iban: SWISS })
    // An IBAN in the EEA removes it.
    type('inv-bank-iban', GERMAN)
    expect(document.getElementById('inv-bank-outside')).toBeNull()
  })
})

// #933: the rail reads the RIB (D1 `Banque`): IBAN, BIC and holder proposed one by one.
describe('INV-45 the automatic reading in the rail (#933, D1 `Banque`)', () => {
  const IBAN = 'FR7630006000011234567890189'
  const answerWith = (iban: string | null) =>
    vi.fn<BankReader['read']>(async () => ({
      ok: true as const,
      reading: { iban, bic: 'DEMOFRPPXXX', accountHolder: null, read: iban ? 2 : 1 },
    }))
  const readerOf = (read: BankReader['read']): BankReader => ({
    read,
    store: `file-${Math.random()}:bank_details`,
    texts: {
      row: 'Lecture du document…',
      count: {
        one: '1 information lue, à accepter',
        many: '{{count}} informations lues, à accepter une par une',
        failed: 'Lecture impossible pour le moment : saisissez les informations vous-même.',
      },
      note: 'La lecture prend quelques secondes : {{skip}}.',
      skip: 'saisir les informations moi-même',
      source: 'Lu sur votre document',
      sr: 'Lecture de votre pièce en cours',
      pending: 'Acceptez ou corrigez chaque information lue pour continuer.',
    },
  })
  const tagOf = (id: string) =>
    field(id)?.closest('.iv-proposed')?.querySelector('.iv-proposed__tag')?.textContent ?? null
  const acceptOn = (id: string) =>
    act(() =>
      (
        [...(field(id)?.closest('.iv-proposed')?.querySelectorAll('button') ?? [])].find(
          (b) => b.textContent === 'Accepter',
        ) as HTMLButtonElement
      ).click(),
    )

  it('proposes the IBAN and the BIC read, saves neither until accepted', async () => {
    const save = saved()
    const read = answerWith(IBAN)
    mount(save, {}, null, sender(), readerOf(read))
    await choose(pdf())
    expect(read).toHaveBeenCalledWith(DOC)
    expect(text().includes('2 informations lues, à accepter une par une')).toBe(true)
    expect(field('inv-bank-iban')?.value).toBe('FR76 3000 6000 0112 3456 7890 189')
    expect(field('inv-bank-bic')?.value).toBe('DEMOFRPPXXX')
    expect(tagOf('inv-bank-iban')?.includes('Lu sur votre document')).toBe(true)
    expect(tagOf('inv-bank-holder')).toBe('Non lu sur votre document. À saisir.')
    expect(off()).toBe(true)
    // Why « Continuer » waits, and which field each « Accepter » is for.
    expect(text().includes('Acceptez ou corrigez chaque information lue')).toBe(true)
    const group = field('inv-bank-iban')?.closest('[role="group"]')
    const tag = group?.querySelector('.iv-proposed__tag')
    expect(Boolean(tag?.id) && group?.getAttribute('aria-describedby') === tag?.id).toBe(true)
    const label = document.getElementById(group?.getAttribute('aria-labelledby') ?? '')
    expect(label?.getAttribute('for')).toBe('inv-bank-iban')
    await wait()
    expect(save).toHaveBeenLastCalledWith({ documentId: DOC })
    acceptOn('inv-bank-iban')
    acceptOn('inv-bank-bic')
    await wait()
    // #349: a RIB's reading is not yet said to `core` as accepted.
    expect(save.mock.lastCall).toEqual([{ documentId: DOC, iban: IBAN, bic: 'DEMOFRPPXXX' }])
    expect(off()).toBe(false)
    expect(text().includes('Acceptez ou corrigez chaque information lue')).toBe(false)
  })

  it('an IBAN typed over is hers, and says what the RIB gave', async () => {
    const save = saved()
    mount(save, {}, null, sender(), readerOf(answerWith(IBAN)))
    await choose(pdf())
    type('inv-bank-iban', 'FR14 2004 1010 0505 0001 3M02 606')
    await wait()
    expect(save.mock.lastCall?.[0]).toEqual({
      documentId: DOC,
      iban: 'FR1420041010050500013M02606',
    })
    expect(tagOf('inv-bank-iban')).toBe(
      'Corrigé par vous. Lu sur le document : « FR76 3000 6000 0112 3456 7890 189 »',
    )
  })

  it('a RIB not read leaves the fields to type', async () => {
    mount(saved(), {}, null, sender(), readerOf(vi.fn(async () => ({ ok: false as const }))))
    await choose(pdf())
    expect(text().includes('Lecture impossible pour le moment')).toBe(true)
    expect(field('inv-bank-iban')?.value).toBe('')
    expect(document.querySelector('.iv-proposed')).toBeNull()
  })
})
