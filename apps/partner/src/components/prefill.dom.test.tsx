// @vitest-environment happy-dom
// PAR-22 « Déposer un document existant » and PAR-23 (D2 v153): the document chosen is sent and
// read only on « Lire le document »; what was read is reviewed, and only what the adviser agreed
// to is saved, the mobile left empty if it was (PAR-23 · États, state 3).
import { act } from 'react'
import { createRoot, type Root } from 'react-dom/client'
import { afterEach, describe, expect, it, vi } from 'vitest'
import type { PrefillAnswer, PrefillSave } from '../app/(parcours)/clients/prefill-actions'
import type { PrefillReading } from '../lib/prefill'

vi.mock('./local-pages', () => ({
  useLocalDocument: () => ({ kind: 'loading' }),
  usePageImage: () => null,
}))
const sendToCore = vi.fn()
vi.mock('./send-to-core', () => ({ sendToCore: (...a: unknown[]) => sendToCore(...a) }))

const { NewClientForm } = await import('./new-client')

declare global {
  var IS_REACT_ACT_ENVIRONMENT: boolean
}
globalThis.IS_REACT_ACT_ENVIRONMENT = true

const at = <T,>(value: T, page: number) => ({ value, page, confidence: 'clear' as const })
const READING: PrefillReading = {
  readingId: '00000000-0000-4000-8000-000000000001',
  pageCount: 3,
  pages: [
    { page: 1, title: 'Identité', fields: [] },
    { page: 2, title: 'Coordonnées', fields: [] },
  ],
  fields: {
    civility: at('Mme' as const, 1),
    lastName: at('Quintrel', 1),
    firstNames: at('Maëlle', 1),
    birthDate: null,
    birthPlace: null,
    birthCountry: null,
    nationality: null,
    profession: at('Architecte', 1),
    address: null,
    email: at('demo.mailbox+prefill@example.test', 2),
    mobilePhone: at('+33600000000', 2),
  },
}

let root: Root | undefined
afterEach(() => {
  act(() => root?.unmount())
  root = undefined
  document.body.innerHTML = ''
  sendToCore.mockReset()
})

type Read = (key: string) => Promise<PrefillAnswer>
function mount(read = vi.fn<Read>(async () => ({ ok: true, reading: READING }))) {
  const save = vi.fn(async (_input: PrefillSave) => null)
  const prepare = vi.fn()
  document.body.innerHTML = '<div></div>'
  root = createRoot(document.body.lastElementChild as HTMLElement)
  act(() =>
    root?.render(
      <NewClientForm
        action={async () => null}
        referents={[{ id: 'u1', name: 'Julien Abadie' }]}
        me={{ id: 'u1', name: 'Julien Abadie' }}
        firm={{ id: 'f1', name: 'Cabinet Hélianthe' }}
        prefill={{ prepare, read, save }}
        locale="fr"
      />,
    ),
  )
  return { read, save }
}
const button = (name: string) =>
  [...document.querySelectorAll('button')].find((b) => b.textContent?.trim() === name) as
    | HTMLButtonElement
    | undefined
async function click(name: string) {
  await act(async () => button(name)?.click())
  await act(async () => undefined)
}
async function drop() {
  const input = document.querySelector('input[type="file"]') as HTMLInputElement
  const file = new File(['%PDF-1.7'], 'fiche-client.pdf', { type: 'application/pdf' })
  Object.defineProperty(input, 'files', { value: [file], configurable: true })
  await act(async () => input.dispatchEvent(new Event('change', { bubbles: true })))
}
const field = (label: string) => {
  const l = [...document.querySelectorAll('label')].find((x) => x.textContent === label)
  return document.getElementById(l?.htmlFor ?? '') as HTMLInputElement
}
const type = (input: HTMLInputElement, value: string) =>
  act(() => {
    Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, 'value')?.set?.call(input, value)
    input.dispatchEvent(new Event('input', { bubbles: true }))
  })

describe('PAR-22, a document dropped to pre-fill the client', () => {
  it('is the first way offered, and is read only once asked, with a file', async () => {
    const { read } = mount()
    const upload = document.querySelector(
      'input[name="entryMode"][value="upload"]',
    ) as HTMLInputElement
    expect(upload.checked).toBe(true)
    expect(document.querySelector('[role="note"]')?.textContent).toContain('supprimé')
    await click('Lire le document')
    expect(document.querySelector('.iv-field__error')?.textContent).toBe(
      'Déposez d’abord le document à lire.',
    )
    expect(sendToCore).not.toHaveBeenCalled()
    await drop()
    expect(document.querySelector('.iv-file__name')?.textContent).toBe('fiche-client.pdf')
    expect(sendToCore).not.toHaveBeenCalled()
    sendToCore.mockResolvedValue({
      key: 'prefill/f1/u1/k',
      mimeType: 'application/pdf',
      title: 'x',
    })
    await click('Lire le document')
    expect(read).toHaveBeenCalledWith('prefill/f1/u1/k')
    expect(document.querySelector('h1')?.textContent).toBe('Vérifiez ce qui a été lu')
  })

  it('says a document that could not be read was deleted, and offers to type instead', async () => {
    mount(vi.fn<Read>(async () => ({ ok: false, error: 'unreadable' })))
    await drop()
    sendToCore.mockResolvedValue({
      key: 'prefill/f1/u1/k',
      mimeType: 'application/pdf',
      title: 'x',
    })
    await click('Lire le document')
    expect(document.querySelector('[role="alert"]')?.textContent).toContain('Il a été supprimé.')
    await click('Saisir les informations')
    expect(
      (document.querySelector('input[name="entryMode"][value="type"]') as HTMLInputElement).checked,
    ).toBe(true)
  })
})

describe('PAR-23, what was read', () => {
  async function reviewed() {
    const all = mount()
    await drop()
    sendToCore.mockResolvedValue({
      key: 'prefill/f1/u1/k',
      mimeType: 'application/pdf',
      title: 'x',
    })
    await click('Lire le document')
    return all
  }

  it('saves nothing the adviser did not accept, and says what is still to settle', async () => {
    const { save } = await reviewed()
    expect(document.querySelector('[aria-live="polite"]')?.textContent).toBe(
      '0 information acceptée sur 6',
    )
    await click('Enregistrer et ouvrir le dossier')
    expect(save).not.toHaveBeenCalled()
    expect(document.querySelectorAll('.iv-field__error').length).toBe(3)
  })

  it('saves what was accepted, page by page, the mobile left empty', async () => {
    const { save } = await reviewed()
    for (let i = 0; i < 4; i++) await click('Accepter')
    expect(document.querySelector('[aria-live="polite"]')?.textContent).toBe(
      '4 informations acceptées sur 6',
    )
    await click('Page suivante')
    expect(document.querySelector('.iv-review__tools b')?.textContent).toBe('Page 2 sur 3')
    await click('Accepter')
    expect(document.querySelector('section[aria-labelledby="par-prefill-left"]')).toBe(null)
    await type(field('Téléphone mobile'), '')
    // PAR-23 · États, state 3: the box « À compléter » appears, the mobile left empty in it.
    const box = document.querySelector('section[aria-labelledby="par-prefill-left"]')
    const rows = [...(box?.querySelectorAll('.iv-listitem') ?? [])].map((r) => r.textContent)
    expect(rows.includes('Téléphone mobileLaissé vide')).toBe(true)
    await click('Enregistrer et ouvrir le dossier')
    expect(save).toHaveBeenCalledTimes(1)
    expect(save.mock.calls[0]?.[0]).toMatchObject({
      readingId: READING.readingId,
      referent: 'u1',
      firm: 'f1',
      values: {
        civility: 'Mme',
        lastName: 'Quintrel',
        firstNames: 'Maëlle',
        profession: 'Architecte',
        email: 'demo.mailbox+prefill@example.test',
      },
    })
    const sent = save.mock.calls[0]?.[0] as { values: object; asRead: string[] } | undefined
    // Each value accepted as read is named, so that only those writes say the reading's.
    expect(sent?.asRead.sort()).toEqual([
      'civility',
      'email',
      'firstNames',
      'lastName',
      'profession',
    ])
    expect('mobilePhone' in (sent?.values ?? { mobilePhone: 'missing call' })).toBe(false)
  })

  it('brings up the page of a field core refused', async () => {
    const { save } = await reviewed()
    save.mockResolvedValueOnce({ fields: { email: 'outside_demo_mailbox' } } as never)
    for (let i = 0; i < 4; i++) await click('Accepter')
    await click('Page suivante')
    await click('Accepter')
    await click('Page suivante')
    await click('Enregistrer et ouvrir le dossier')
    expect(save).toHaveBeenCalledTimes(1)
    expect(document.querySelector('.iv-review__tools b')?.textContent).toBe('Page 2 sur 3')
  })
})

describe('PAR-23, the « Situation » page read (D2 v208 `PAR-23-situation`)', () => {
  const SITUATION: PrefillReading = {
    ...READING,
    pages: [...READING.pages, { page: 3, title: 'Situation', fields: [] }],
    fields: {
      ...READING.fields,
      incomeBand: { ...at('150k_to_300k', 3), written: '180 000 €' },
      netWealthBand: null,
      financialAssetsBand: {
        ...at('300k_to_1m', 3),
        confidence: 'uncertain' as const,
        written: '420 000 €',
        handwritten: true as const,
      },
      sourceOfFunds: {
        ...at(['professional_income', 'other'], 3),
        written: 'salaires, stock-options',
      },
    },
  }

  async function situation(page = 3) {
    const all = mount(vi.fn<Read>(async () => ({ ok: true, reading: SITUATION })))
    await drop()
    sendToCore.mockResolvedValue({
      key: 'prefill/f1/u1/k',
      mimeType: 'application/pdf',
      title: 'x',
    })
    await click('Lire le document')
    for (let n = 1; n < page; n++) await click('Page suivante')
    return all
  }

  it('proposes the brackets and the origins read, each with what the page says', async () => {
    await situation()
    expect(document.querySelector('.iv-review__tools b')?.textContent).toBe('Page 3 sur 3')
    const tags = [...document.querySelectorAll('.iv-proposed__tag')].map((t) =>
      t.textContent?.replace(/\u00a0/g, ' '),
    )
    expect(tags.some((t) => t?.includes('Lu page 3 : 180 000 €'))).toBe(true)
    expect(tags.some((t) => t?.includes('« salaires, stock-options »'))).toBe(true)
    expect(tags.some((t) => t?.includes('Lu page 3 : 420 000 €, manuscrit'))).toBe(true)
    expect(
      [...document.querySelectorAll('.iv-review__fields p')].some((p) =>
        p.textContent?.startsWith('Les objectifs ne sont pas lus'),
      ),
    ).toBe(true)
    const ticked = [
      ...document.querySelectorAll<HTMLInputElement>('fieldset input[type="checkbox"]'),
    ]
      .filter((c) => c.checked)
      .map((c) => c.value)
    expect(ticked).toEqual(['professional_income', 'other'])
    // What the document does not give: the net wealth by name, no longer « Origine des fonds ».
    // In the file's order (1 d): the identity piece, the tax residence, then the situation left.
    const rail = [...document.querySelectorAll('.par-prefill__todo li')].map((r) => r.textContent)
    expect(rail.slice(-4)).toEqual([
      'Pièce d’identité',
      'Résidence fiscale',
      'Patrimoine net',
      'Coordonnées bancaires',
    ])
    expect(rail.includes('Origine des fonds')).toBe(false)
  })

  it('takes another bracket as a correction, which « Annuler » gives back', async () => {
    await situation()
    const income = document.querySelector('.par-prefill__field .iv-selectbox') as HTMLElement
    await act(async () => (income.querySelector('[role="combobox"]') as HTMLElement).click())
    const option = [...income.querySelectorAll('[role="option"]')].find(
      (o) => o.textContent?.replace(/\s/g, ' ') === 'Plus de 300 000 €',
    ) as HTMLElement
    await act(async () => option.click())
    const tag = () => income.querySelector('.iv-proposed__tag')?.textContent?.replace(/\s/g, ' ')
    expect(tag()).toContain('Corrigé, lu page 3 : 180 000 €')
    await act(async () =>
      (
        [...income.querySelectorAll('button')].find(
          (b) => b.textContent === 'Annuler',
        ) as HTMLButtonElement
      ).click(),
    )
    expect(tag()).toContain('Lu page 3 : 180 000 €')
    expect(income.querySelector('.iv-selectbox__text')?.textContent?.replace(/\s/g, ' ')).toBe(
      'De 150 000 à 300 000 €',
    )
  })

  it('saves the brackets and origins accepted into the file', async () => {
    const { save } = await situation(1)
    for (let i = 0; i < 4; i++) await click('Accepter')
    await click('Page suivante')
    for (let i = 0; i < 2; i++) await click('Accepter')
    await click('Page suivante')
    for (let i = 0; i < 3; i++) await click('Accepter')
    await click('Enregistrer et ouvrir le dossier')
    expect(save.mock.calls[0]?.[0]).toMatchObject({
      values: {
        incomeBand: '150k_to_300k',
        financialAssetsBand: '300k_to_1m',
        sourceOfFunds: 'professional_income,other',
      },
    })
  })
})
