// @vitest-environment happy-dom
// D2 PAR-33-papier (#243): the document first, read by core, checked by the adviser. The form is
// sent from the browser, read, its day accepted, the mandate dropped or declined, then filed.
import { act, type ReactNode } from 'react'
import { createRoot, type Root } from 'react-dom/client'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import type { ReadAnswer } from '../app/(espace)/souscriptions/[id]/paper-actions'
import type { PaperReading } from '../lib/core'

const prepare = vi.hoisted(() =>
  vi.fn(async (_place: unknown, _file: unknown) => ({
    key: 'holders/h1/k',
    url: 'https://bucket/k?sig',
  })),
)
vi.mock('../lib/upload-actions', () => ({ prepareDocument: prepare }))
const toPdf = vi.hoisted(() => vi.fn())
vi.mock('./photo-pdf', () => ({ photosToPdf: toPdf }))

const { PaperForm } = await import('./paper-form')

/** Each scan filed on the order once, by its slot: `doc-form`, `doc-mandate`. */
const store = vi.fn(async (input: { which: string }) => ({ id: `doc-${input.which}` }))

declare global {
  var IS_REACT_ACT_ENVIRONMENT: boolean
}
globalThis.IS_REACT_ACT_ENVIRONMENT = true

class FakeXhr {
  static all: FakeXhr[] = []
  upload: { onprogress: unknown } = { onprogress: null }
  status = 0
  onload: (() => void) | null = null
  onerror: (() => void) | null = null
  onabort: (() => void) | null = null
  constructor() {
    FakeXhr.all.push(this)
  }
  open() {}
  setRequestHeader() {}
  send() {}
  abort() {
    this.onabort?.()
  }
  finish(status = 200) {
    this.status = status
    this.onload?.()
  }
}

const reading = (over: Partial<PaperReading> = {}): PaperReading => ({
  form: {
    subscriber: 'Thibault Lescure',
    fund: 'VCE 3',
    shareClass: 'A',
    amount: 3_500_000,
    entryFeeBp: 300,
    signed: true,
    signedOn: '2026-11-29',
    receivedOn: '2026-11-29',
  },
  formChecks: {
    subscriber: 'conform',
    fundAndClass: 'conform',
    amountAndFees: 'conform',
    signature: 'conform',
  },
  formPages: { subscriber: 1, fundAndClass: 1, amountAndFees: 2, signature: 4, receivedOn: 4 },
  formPageCount: 4,
  mandate: null,
  mandateChecks: null,
  conform: true,
  fields: {},
  receivedOn: '2026-11-29',
  ...over,
})

let root: Root | undefined
beforeEach(() => {
  FakeXhr.all = []
  vi.stubGlobal('XMLHttpRequest', FakeXhr)
})
afterEach(() => {
  act(() => root?.unmount())
  root = undefined
  document.body.innerHTML = ''
  vi.unstubAllGlobals()
  prepare.mockClear()
  store.mockClear()
})
function mount(node: ReactNode) {
  document.body.innerHTML = '<div class="iv-app"></div>'
  root = createRoot(document.body.lastElementChild as HTMLElement)
  act(() => root?.render(node))
}
const settle = () =>
  act(async () => {
    await new Promise((done) => setTimeout(done, 0))
  })

function dialog(
  read: (input: unknown) => Promise<ReadAnswer>,
  file: (input: unknown) => Promise<{ error: 'plain' } | undefined>,
  asksMandate = true,
) {
  mount(
    <PaperForm
      open
      onClose={() => undefined}
      id="o1"
      holderId="h1"
      name="Thibault Lescure"
      female={false}
      lead="Thibault Lescure · VCE 3, part A · 35 000 € · règlement par prélèvement SEPA"
      fundLine="VCE 3, part A"
      order={{ amount: 3_500_000, entryFeeBp: 300, currency: 'EUR' }}
      attestedOn="2026-11-28"
      asksMandate={asksMandate}
      total="36 050 €"
      store={store as never}
      read={read as never}
      file={file as never}
      locale="fr"
    />,
  )
}
const text = () => document.body.textContent ?? ''
const submit = () =>
  [...document.querySelectorAll('button')].find(
    (b) => b.textContent === 'Déposer le bulletin',
  ) as HTMLButtonElement
/** A button off keeps its focus: `aria-disabled`, and its press does nothing. */
const off = () => submit().getAttribute('aria-disabled') === 'true'
async function drop(name: string) {
  const input = document.querySelector('.iv-drop input[type="file"]') as HTMLInputElement
  const scan = new File([new Uint8Array(1024)], name, { type: 'application/pdf' })
  Object.defineProperty(input, 'files', { value: [scan], configurable: true })
  await act(async () => {
    input.dispatchEvent(new Event('change', { bubbles: true }))
  })
  await settle()
  await act(async () => FakeXhr.all.at(-1)?.finish(200))
  await settle()
  await settle()
}
async function click(element: Element | null | undefined) {
  await act(async () => {
    ;(element as HTMLElement).click()
  })
  await settle()
}
const byText = (label: string) =>
  [...document.querySelectorAll('button')].find((b) => b.textContent?.includes(label))

describe('PAR-33-papier: the paper form, the document first', () => {
  it('opens with the drop zones and nothing to type, the button off (state 2)', () => {
    dialog(vi.fn(), vi.fn())
    expect(text().includes('Déposez le scan du bulletin signé')).toBe(true)
    expect(text().includes('Déposez le mandat signé')).toBe(true)
    expect(document.querySelector('.iv-proposed')).toBe(null)
    expect(off()).toBe(true)
    expect(text().includes('Déposez d’abord le bulletin signé.')).toBe(true)
  })

  it('reads the form sent, proposes the day, and files once accepted and the mandate declined', async () => {
    const read = vi.fn(
      async (): Promise<ReadAnswer> => ({
        ok: true,
        formDocumentId: 'doc-f',
        mandateDocumentId: null,
        reading: reading(),
      }),
    )
    const file = vi.fn(async () => undefined)
    dialog(read, file)
    await drop('bulletin.pdf')
    // The bytes went to core's signed URL; the reading got their key, never the bytes.
    expect(prepare.mock.calls.length).toBe(1)
    expect(store.mock.calls[0]?.[0]).toEqual({
      id: 'o1',
      holderId: 'h1',
      which: 'form',
      uploaded: { key: 'holders/h1/k', mimeType: 'application/pdf', title: 'bulletin.pdf' },
    })
    expect((read.mock.calls as unknown[][])[0]?.[0]).toEqual({
      id: 'o1',
      holderId: 'h1',
      form: { documentId: 'doc-form' },
    })
    expect(text().includes('Bulletin comparé à la souscription')).toBe(true)
    expect(text().includes('4 conformes')).toBe(true)
    // The form's row says its pages, each line the page it was read on (core #280).
    expect(text().includes('Lu · 4 pages · 0,1 Mo')).toBe(true)
    expect(text().includes('Lu page 2, identique à la souscription')).toBe(true)
    expect(text().includes('Lu page 4, cadre « Réservé au conseiller »')).toBe(true)
    // State 1 draws no « Aucun bloquant ».
    expect(text().includes('Aucun bloquant')).toBe(false)
    const day = document.querySelector('.iv-proposed input') as HTMLInputElement
    expect(day.value).toBe('29/11/2026')
    expect(off()).toBe(true)
    expect(
      text().includes('Acceptez la date, puis déposez le mandat ou cochez qu’il n’y en a pas.'),
    ).toBe(true)
    await click(byText('Accepter'))
    expect(text().includes('Déposez le mandat ou cochez qu’il n’y en a pas.')).toBe(true)
    await click(document.querySelector('.iv-check input'))
    expect(text().includes('Règlement par virement : 36 050 €.')).toBe(true)
    expect(off()).toBe(false)
    await click(submit())
    expect(file.mock.calls[0]).toEqual([
      {
        id: 'o1',
        formDocumentId: 'doc-form',
        mandateDocumentId: null,
        transfer: true,
        receivedAt: '2026-11-29',
      },
    ])
  })

  it('keeps the form from going while it differs from the order (state 5)', async () => {
    const differs = reading({
      form: { ...reading().form, amount: 3_000_000 },
      formChecks: { ...reading().formChecks, amountAndFees: 'differs' },
      conform: false,
    })
    const read = vi.fn(
      async (): Promise<ReadAnswer> => ({
        ok: true,
        formDocumentId: 'doc-f',
        mandateDocumentId: null,
        reading: differs,
      }),
    )
    const file = vi.fn(async () => undefined)
    dialog(read, file, false)
    await drop('bulletin.pdf')
    expect(text().includes('Montant différent de la souscription')).toBe(true)
    expect(text().includes('1 bloquant')).toBe(true)
    // No day to accept on a form that cannot go (state 5); only the differing values marked.
    expect(document.querySelector('.iv-proposed')).toBe(null)
    expect(
      [...document.querySelectorAll('mark')].map((m) => m.textContent?.replace(/\s/g, ' ')),
    ).toEqual(['30 000 €', '900 €'])
    expect(text().includes('Bulletin, page 2')).toBe(true)
    expect(off()).toBe(true)
    expect(text().includes('Le bulletin diffère de la souscription.')).toBe(true)
    await click(submit())
    expect(file.mock.calls.length).toBe(0)
  })

  it('refuses a day before the attestation (state 6)', async () => {
    const early = reading({
      form: { ...reading().form, receivedOn: '2026-11-26' },
      receivedOn: null,
    })
    const read = vi.fn(
      async (): Promise<ReadAnswer> => ({
        ok: true,
        formDocumentId: 'doc-f',
        mandateDocumentId: null,
        reading: early,
      }),
    )
    dialog(read, vi.fn(), false)
    await drop('bulletin.pdf')
    expect(text().includes('Lecture incertaine')).toBe(true)
    expect(text().includes('Cette date précède l’attestation d’adéquation du 28/11/2026')).toBe(
      true,
    )
    // A day refused is corrected, never accepted (state 6).
    expect(byText('Accepter')).toBe(undefined)
    expect(off()).toBe(true)
  })

  it('says the day’s readings spent, and files nothing', async () => {
    const read = vi.fn(
      async (): Promise<ReadAnswer> => ({ ok: false, error: 'readings', formDocumentId: 'doc-f' }),
    )
    const file = vi.fn(async () => undefined)
    dialog(read, file, false)
    await drop('bulletin.pdf')
    expect(text().includes('Vous avez atteint le nombre de lectures de la journée.')).toBe(true)
    expect(off()).toBe(true)
    // Said in the row and above the buttons, not as a reading still running; tried again by
    // its id, never filed again.
    expect(text().includes('Lecture du bulletin…')).toBe(false)
    expect(document.querySelector('.iv-file--error') !== null).toBe(true)
    expect(text().includes('La lecture n’a pas abouti.')).toBe(true)
    read.mockResolvedValueOnce({
      ok: true,
      formDocumentId: 'doc-form',
      mandateDocumentId: null,
      reading: reading(),
    })
    await click(byText('Réessayer'))
    expect(text().includes('4 conformes')).toBe(true)
    expect(read.mock.calls.length).toBe(2)
    expect(store.mock.calls.length).toBe(1)
  })

  it('reads the mandate dropped during the form’s reading after it, each scan filed once (state 3, then 1)', async () => {
    const answers: ((a: ReadAnswer) => void)[] = []
    const read = vi.fn((_input: unknown) => new Promise<ReadAnswer>((done) => answers.push(done)))
    const file = vi.fn(async () => undefined)
    dialog(read, file)
    await drop('bulletin.pdf')
    expect(text().includes('Lecture du bulletin…')).toBe(true)
    await drop('mandat.pdf')
    // The mandate waits for the form's reading.
    expect(text().includes('En attente de lecture')).toBe(true)
    expect(read.mock.calls.length).toBe(1)
    await act(async () =>
      answers[0]?.({
        ok: true,
        formDocumentId: 'doc-form',
        mandateDocumentId: null,
        reading: reading(),
      }),
    )
    await settle()
    expect(read.mock.calls.length).toBe(2)
    expect(read.mock.calls[1]?.[0]).toEqual({
      id: 'o1',
      holderId: 'h1',
      form: { documentId: 'doc-form' },
      mandate: { documentId: 'doc-mandate' },
    })
    await act(async () =>
      answers[1]?.({
        ok: true,
        formDocumentId: 'doc-form',
        mandateDocumentId: 'doc-mandate',
        reading: reading({
          mandate: {
            holder: 'Thibault Lescure',
            iban: 'FR760000DEMO000000000000000',
            signed: true,
            signedOn: '2026-11-29',
          },
          mandateChecks: { holder: 'conform', account: 'conform', signature: 'conform' },
          mandatePageCount: 1,
        }),
      }),
    )
    await settle()
    expect(store.mock.calls.map((c) => c[0].which)).toEqual(['form', 'mandate'])
    expect(text().includes('Mandat comparé au dossier')).toBe(true)
    expect(text().includes('Signé par Thibault Lescure le 29/11/2026')).toBe(true)
    expect(text().includes('Lu · 1 page · 0,1 Mo')).toBe(true)
    expect(text().includes('3 conformes')).toBe(true)
    await click(byText('Accepter'))
    expect(off()).toBe(false)
    await click(submit())
    expect(file.mock.calls[0]).toEqual([
      {
        id: 'o1',
        formDocumentId: 'doc-form',
        mandateDocumentId: 'doc-mandate',
        transfer: false,
        receivedAt: '2026-11-29',
      },
    ])
  })

  it('lets go the answer for a form removed while it was read', async () => {
    const answers: ((a: ReadAnswer) => void)[] = []
    const read = vi.fn((_input: unknown) => new Promise<ReadAnswer>((done) => answers.push(done)))
    dialog(read, vi.fn(), false)
    await drop('bulletin.pdf')
    await click(document.querySelector('[aria-label="Retirer le document"]'))
    await act(async () =>
      answers[0]?.({
        ok: true,
        formDocumentId: 'doc-form',
        mandateDocumentId: null,
        reading: reading(),
      }),
    )
    await settle()
    expect(text().includes('Bulletin comparé à la souscription')).toBe(false)
    expect(document.querySelector('.iv-proposed')).toBe(null)
    expect(off()).toBe(true)
  })

  it('lets go a refusal for a form replaced while it was read, and reads the new one', async () => {
    const answers: ((a: ReadAnswer) => void)[] = []
    const read = vi.fn((_input: unknown) => new Promise<ReadAnswer>((done) => answers.push(done)))
    let n = 0
    store.mockImplementation(async (input: { which: string }) => ({
      id: `doc-${input.which}-${++n}`,
    }))
    dialog(read, vi.fn(), false)
    await drop('bulletin-1.pdf')
    await click(document.querySelector('[aria-label="Retirer le document"]'))
    await drop('bulletin-2.pdf')
    // The first answer comes back for a form no longer in the dialog: let go, the second read.
    await act(async () =>
      answers[0]?.({ ok: false, error: 'readings', formDocumentId: 'doc-form-1' }),
    )
    await settle()
    // Not said, and the new form still read.
    expect(text().includes('Vous avez atteint le nombre de lectures de la journée.')).toBe(false)
    expect(read.mock.calls.length).toBe(2)
    expect(read.mock.calls[1]?.[0]).toEqual({
      id: 'o1',
      holderId: 'h1',
      form: { documentId: 'doc-form-2' },
    })
    await act(async () =>
      answers[1]?.({
        ok: true,
        formDocumentId: 'doc-form-2',
        mandateDocumentId: null,
        reading: reading(),
      }),
    )
    await settle()
    expect(text().includes('4 conformes')).toBe(true)
    store.mockImplementation(async (input: { which: string }) => ({ id: `doc-${input.which}` }))
  })

  it('keeps the form’s answer when the mandate dropped meanwhile is refused (no reading lost)', async () => {
    const answers: ((a: ReadAnswer) => void)[] = []
    const read = vi.fn((_input: unknown) => new Promise<ReadAnswer>((done) => answers.push(done)))
    dialog(read, vi.fn(), true)
    await drop('bulletin.pdf')
    store.mockImplementationOnce(async () => ({ error: 'content' }) as never)
    await drop('mandat.pdf')
    await act(async () =>
      answers[0]?.({
        ok: true,
        formDocumentId: 'doc-form',
        mandateDocumentId: null,
        reading: reading(),
      }),
    )
    await settle()
    expect(read.mock.calls.length).toBe(1)
    expect(text().includes('4 conformes')).toBe(true)
    expect(text().includes('Lecture du bulletin…')).toBe(false)
  })

  it('says a mandate core refuses, with no « Réessayer »', async () => {
    const read = vi
      .fn()
      .mockResolvedValueOnce({
        ok: true,
        formDocumentId: 'doc-form',
        mandateDocumentId: null,
        reading: reading(),
      })
      .mockResolvedValueOnce({
        ok: false,
        error: 'mandate',
        formDocumentId: 'doc-form',
        mandateDocumentId: 'doc-mandate',
      })
    dialog(read, vi.fn(), true)
    await drop('bulletin.pdf')
    await drop('mandat.pdf')
    expect(text().includes('Ce mandat ne peut pas être pris pour cette souscription.')).toBe(true)
    expect(byText('Réessayer')).toBe(undefined)
  })

  it('reads the form again when the mandate is removed during the pair’s reading, not after it', async () => {
    const answers: ((a: ReadAnswer) => void)[] = []
    const read = vi.fn((_input: unknown) => new Promise<ReadAnswer>((done) => answers.push(done)))
    dialog(read, vi.fn(), true)
    await drop('bulletin.pdf')
    const formOnly = {
      ok: true as const,
      formDocumentId: 'doc-form',
      mandateDocumentId: null,
      reading: reading(),
    }
    await act(async () => answers[0]?.(formOnly))
    await settle()
    await drop('mandat.pdf')
    expect(read.mock.calls.length).toBe(2)
    // Removed while the pair is read: that answer goes, the form is read alone.
    const rows = document.querySelectorAll('[aria-label="Retirer le document"]')
    await click(rows[rows.length - 1])
    await act(async () => answers[1]?.({ ...formOnly, mandateDocumentId: 'doc-mandate' }))
    await settle()
    expect(read.mock.calls.length).toBe(3)
    expect(read.mock.calls[2]?.[0]).toEqual({
      id: 'o1',
      holderId: 'h1',
      form: { documentId: 'doc-form' },
    })
    await act(async () => answers[2]?.(formOnly))
    await settle()
    expect(text().includes('4 conformes')).toBe(true)
    // Dropped and read with the form, then removed: the form's checks stand, nothing read again.
    await drop('mandat.pdf')
    await act(async () => answers[3]?.({ ...formOnly, mandateDocumentId: 'doc-mandate' }))
    await settle()
    const again = document.querySelectorAll('[aria-label="Retirer le document"]')
    await click(again[again.length - 1])
    expect(read.mock.calls.length).toBe(4)
    expect(text().includes('4 conformes')).toBe(true)
  })

  it('refuses a file over 10 MB chosen instead of the photos, and sends nothing after the PDF is stopped', async () => {
    vi.stubGlobal('matchMedia', (query: string) => ({
      matches: query.includes('max-width'),
      addEventListener: () => undefined,
      removeEventListener: () => undefined,
    }))
    dialog(vi.fn(), vi.fn(), false)
    await click(byText('Prendre en photo'))
    const camera = document.querySelector('input[capture]') as HTMLInputElement
    Object.defineProperty(camera, 'files', {
      value: [new File([new Uint8Array(8)], 'p1.jpg', { type: 'image/jpeg' })],
      configurable: true,
    })
    await act(async () => {
      camera.dispatchEvent(new Event('change', { bubbles: true }))
    })
    let made: (f: File) => void = () => undefined
    toPdf.mockImplementationOnce(() => new Promise<File>((done) => (made = done)))
    await click(byText('Terminer et créer le PDF'))
    await click(document.querySelector('[aria-label="Retirer le document"]'))
    await act(async () =>
      made(new File([new Uint8Array(16)], 'photos-bulletin.pdf', { type: 'application/pdf' })),
    )
    await settle()
    expect(prepare.mock.calls.length).toBe(0)
    // « Choisir un fichier » (state 14's input): a file over 10 MB is refused, as at the drop.
    const chooser = document.querySelector(
      'input[type="file"].iv-sr:not([capture])',
    ) as HTMLInputElement
    const big = new File([new Uint8Array(8)], 'gros.pdf', { type: 'application/pdf' })
    Object.defineProperty(big, 'size', { value: 11 * 1024 * 1024 })
    Object.defineProperty(chooser, 'files', { value: [big], configurable: true })
    await act(async () => {
      chooser.dispatchEvent(new Event('change', { bubbles: true }))
    })
    await settle()
    expect(text().includes('Ce fichier dépasse 10 Mo.')).toBe(true)
    expect(prepare.mock.calls.length).toBe(0)
  })

  it('photographs the pages on a phone, keeps them when the PDF fails, then reads it (states 12 to 14)', async () => {
    vi.stubGlobal('matchMedia', (query: string) => ({
      matches: query.includes('max-width'),
      addEventListener: () => undefined,
      removeEventListener: () => undefined,
    }))
    const read = vi.fn(
      async (): Promise<ReadAnswer> => ({
        ok: true,
        formDocumentId: 'doc-form',
        mandateDocumentId: null,
        reading: reading(),
      }),
    )
    dialog(read, vi.fn(), false)
    await click(byText('Prendre en photo'))
    const camera = document.querySelector('input[capture]') as HTMLInputElement
    for (const name of ['p1.jpg', 'p2.jpg']) {
      Object.defineProperty(camera, 'files', {
        value: [new File([new Uint8Array(8)], name, { type: 'image/jpeg' })],
        configurable: true,
      })
      await act(async () => {
        camera.dispatchEvent(new Event('change', { bubbles: true }))
      })
    }
    expect(text().includes('2 pages photographiées')).toBe(true)
    expect(document.querySelectorAll('ol li').length).toBe(2)
    expect(text().includes('Terminez d’abord la prise des pages.')).toBe(true)
    expect(off()).toBe(true)
    // Nothing leaves the phone before the PDF.
    expect(prepare.mock.calls.length).toBe(0)
    toPdf.mockRejectedValueOnce(new Error('no canvas'))
    await click(byText('Terminer et créer le PDF (2 pages)'))
    expect(text().includes('Le PDF n’a pas pu être créé')).toBe(true)
    expect(text().includes('Vos 2 photos sont gardées.')).toBe(true)
    expect(document.querySelectorAll('ol li').length).toBe(2)
    toPdf.mockResolvedValueOnce(
      new File([new Uint8Array(16)], 'photos-bulletin.pdf', { type: 'application/pdf' }),
    )
    await click(byText('Réessayer'))
    expect(toPdf.mock.calls.at(-1)?.[0].length).toBe(2)
    await act(async () => FakeXhr.all.at(-1)?.finish(200))
    await settle()
    await settle()
    expect(store.mock.calls.length).toBe(1)
    expect(text().includes('4 conformes')).toBe(true)
    expect(text().includes('pages photographiées')).toBe(false)
  })
})
