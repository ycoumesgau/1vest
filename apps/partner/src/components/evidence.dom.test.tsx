// @vitest-environment happy-dom
// #239 (D2 PAR-33-remplir and its board of states, v136): the evidence of the origin of the funds
// is sent to core and read as soon as it is dropped; the answers it gives are prefilled and
// marked « Lu sur … », « Corrigé par vous » once changed, and the reading never replaces what the
// adviser entered. « Enregistrer » gives the evidence its origin and day with the answers.
import { act, type ReactNode } from 'react'
import { createRoot, type Root } from 'react-dom/client'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import type { EvidenceAnswer } from '../app/(parcours)/souscriptions/[id]/remplir/actions'

const prepare = vi.hoisted(() =>
  vi.fn(
    async (
      _place: unknown,
      _file: unknown,
    ): Promise<{ key: string; url: string } | { error: string }> => ({
      key: 'holders/h1/k',
      url: 'https://bucket/k?sig',
    }),
  ),
)
vi.mock('../lib/upload-actions', () => ({ prepareDocument: prepare }))
vi.mock('next/navigation', () => ({ useRouter: () => ({ push: vi.fn() }) }))
vi.mock('next/link', () => ({
  default: ({ href, children, ...rest }: { href: string; children: ReactNode }) => (
    <a href={href} {...rest}>
      {children}
    </a>
  ),
}))

const { FillForm } = await import('./fill-form')

declare global {
  var IS_REACT_ACT_ENVIRONMENT: boolean
}
globalThis.IS_REACT_ACT_ENVIRONMENT = true

/** The browser's PUT, held open until the test answers it. */
class FakeXhr {
  static all: FakeXhr[] = []
  method = ''
  url = ''
  body: unknown = null
  upload: { onprogress: unknown } = { onprogress: null }
  status = 0
  onload: (() => void) | null = null
  onerror: (() => void) | null = null
  onabort: (() => void) | null = null
  constructor() {
    FakeXhr.all.push(this)
  }
  open(method: string, url: string) {
    this.method = method
    this.url = url
  }
  setRequestHeader() {}
  send(body: unknown) {
    this.body = body
  }
  abort() {
    this.onabort?.()
  }
  finish(status = 200) {
    this.status = status
    this.onload?.()
  }
}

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
})

type Act = ReturnType<typeof vi.fn<(state: unknown, form: FormData) => Promise<unknown>>>
type Drop = ReturnType<typeof vi.fn<(input: Record<string, unknown>) => Promise<EvidenceAnswer>>>

const READ: EvidenceAnswer = {
  ok: true,
  documentId: 'd1',
  reading: {
    kind: 'sale_certificate',
    sourceOfFunds: ['property_sale'],
    sourceOfFundsDetail: 'Vente d’un bien immobilier, le 15/10/2026.',
    read: 2,
  },
}

const withdraw = vi.fn(async (_input: { documentId: string }) => undefined)
afterEach(() => withdraw.mockClear())

function mount(
  over: {
    action?: Act
    drop?: Drop
    saved?: { by: string } | null
    read?: Parameters<typeof FillForm>[0]['read']
    initial?: { sources: string[]; detail: string }
  } = {},
) {
  document.body.innerHTML = '<div class="iv-app"></div>'
  root = createRoot(document.body.lastElementChild as HTMLElement)
  act(() =>
    root?.render(
      <FillForm
        action={(over.action ?? vi.fn(async () => null)) as never}
        send={async () => null}
        drop={(over.drop ?? vi.fn(async () => READ)) as never}
        withdraw={withdraw}
        steps={[{ label: 'Déclarations', state: 'current' }]}
        railTitle="Parcours de Florent Vételay"
        id="o1"
        holderId="h1"
        name="Florent Vételay"
        female={false}
        initial={over.initial ?? { sources: [], detail: '' }}
        saved={over.saved ?? null}
        read={over.read ?? null}
        saveId={over.saved ? 'f1' : null}
        canSend
        footnote="Note"
        today="2026-11-26"
        locale="fr"
      />,
    ),
  )
}

const q = (s: string) => document.querySelector(s)
const text = (s: string) => q(s)?.textContent ?? ''
const all = (s: string) => [...document.querySelectorAll(s)].map((e) => e.textContent ?? '')
const settle = () =>
  act(async () => {
    await new Promise((done) => setTimeout(done, 0))
  })
const file = () =>
  new File([new Uint8Array(1_258_291)], 'attestation-vente-vetelay.pdf', {
    type: 'application/pdf',
  })
async function dropFile(f = file()) {
  const input = q('.iv-drop input[type="file"]') as HTMLInputElement
  Object.defineProperty(input, 'files', { value: [f], configurable: true })
  await act(async () => {
    input.dispatchEvent(new Event('change', { bubbles: true }))
  })
  await settle()
}
async function answerPut(status = 200) {
  await act(async () => FakeXhr.all.at(-1)?.finish(status))
  await settle()
}
async function click(el: Element | null | undefined) {
  await act(async () => (el as HTMLElement).click())
  await settle()
}
const button = (label: string) =>
  [...document.querySelectorAll('button')].find((b) => b.textContent?.trim() === label)
const checked = () =>
  [...document.querySelectorAll<HTMLInputElement>('input[name="sourceOfFunds"]')]
    .filter((i) => i.checked)
    .map((i) => i.value)
const detail = () => (q('textarea[name="sourceOfFundsDetail"]') as HTMLTextAreaElement).value
async function type(value: string) {
  const area = q('textarea[name="sourceOfFundsDetail"]') as HTMLTextAreaElement
  const set = Object.getOwnPropertyDescriptor(HTMLTextAreaElement.prototype, 'value')?.set
  await act(async () => {
    set?.call(area, value)
    area.dispatchEvent(new Event('input', { bubbles: true }))
  })
}
async function submit() {
  await act(async () => {
    ;(q('form') as HTMLFormElement).dispatchEvent(
      new Event('submit', { bubbles: true, cancelable: true }),
    )
  })
  await settle()
}
/** A reading held open until the test answers it. */
function heldDrop() {
  let answer: (a: EvidenceAnswer) => void = () => undefined
  const drop: Drop = vi.fn(() => new Promise<EvidenceAnswer>((done) => (answer = done)))
  return {
    drop,
    answer: (a: EvidenceAnswer) =>
      act(async () => {
        answer(a)
        await new Promise((done) => setTimeout(done, 0))
      }),
  }
}

describe('#239, the evidence read as soon as it is dropped', () => {
  it('sends the bytes to core, files and reads the evidence, then prefills and marks the answers (reference frame)', async () => {
    const held = heldDrop()
    mount({ drop: held.drop })
    await dropFile()
    expect(prepare).toHaveBeenCalledWith(
      { holderId: 'h1', subscriptionId: 'o1' },
      { mimeType: 'application/pdf', sizeBytes: 1_258_291 },
    )
    expect(FakeXhr.all[0]?.method).toBe('PUT')
    expect(held.drop.mock.calls.length).toBe(0)
    await answerPut()
    expect(held.drop).toHaveBeenCalledWith({
      id: 'o1',
      uploaded: {
        key: 'holders/h1/k',
        mimeType: 'application/pdf',
        title: 'attestation-vente-vetelay.pdf',
      },
    })
    // State a: the row reads, the questions stay empty, the note says the reading never replaces.
    expect(text('.iv-file__meta')).toBe('Lecture de la pièce… · 1,2 Mo')
    expect(Boolean(q('.iv-file .iv-progress--indeterminate'))).toBe(true)
    expect(text('.iv-note')).toContain('la lecture ne remplace jamais ce que vous avez saisi')
    expect(checked()).toEqual([])
    await held.answer(READ)
    expect(text('.iv-file__meta')).toBe('Déposé par vous · 2 informations lues')
    expect(all('.iv-note')).toEqual([
      'Réponses préremplies par lecture automatique de la pièce déposée. Vérifiez-les : ce que vous corrigez est marqué « Corrigé par vous ».',
    ])
    expect(checked()).toEqual(['property_sale'])
    expect(detail()).toBe('Vente d’un bien immobilier, le 15/10/2026.')
    expect(all('.iv-mark').filter((m) => m.includes('ttestation'))).toEqual([
      'Cession immobilière : lu sur l’attestation de vente',
      'Lu sur l’attestation de vente',
    ])
  })

  it('never replaces what the adviser entered while the document was read (state a)', async () => {
    const held = heldDrop()
    mount({ drop: held.drop })
    await dropFile()
    await answerPut()
    await click(q('input[value="savings"]'))
    await held.answer(READ)
    expect(checked()).toEqual(['savings'])
    // The detail was not touched: it is prefilled.
    expect(detail()).toBe('Vente d’un bien immobilier, le 15/10/2026.')
    expect(all('.iv-field__help .iv-mark')).toEqual([
      'Corrigé par vous',
      'Lu sur l’attestation de vente',
    ])
  })

  it('never replaces the answers already there at the drop: the card reopened, or entered before', async () => {
    mount({ initial: { sources: ['savings'], detail: 'Épargne de 20 ans.' } })
    await dropFile()
    await answerPut()
    expect([checked(), detail()]).toEqual([['savings'], 'Épargne de 20 ans.'])
    expect(all('.iv-field__help .iv-mark')).toEqual(['Corrigé par vous', 'Corrigé par vous'])
    await click(button('Revenir à la lecture'))
    expect(checked()).toEqual(['property_sale'])
  })

  it('marks an answer changed « Corrigé par vous », and « Revenir à la lecture » puts the value read back (state e)', async () => {
    mount()
    await dropFile()
    await answerPut()
    await type('Vente d’un appartement à Lyon, le 15/10/2026.')
    expect(all('.iv-field__help .iv-mark').at(-1)).toBe('Corrigé par vous')
    await click(button('Revenir à la lecture'))
    expect(detail()).toBe('Vente d’un bien immobilier, le 15/10/2026.')
    expect(all('.iv-field__help .iv-mark').at(-1)).toBe('Lu sur l’attestation de vente')
    await click(q('input[value="savings"]'))
    expect(all('.iv-field__help .iv-mark')[0]).toBe('Corrigé par vous')
    await click(button('Revenir à la lecture'))
    expect(checked()).toEqual(['property_sale'])
  })

  it('says nothing was read: no prefill, no note, no mark (state b)', async () => {
    mount({
      drop: vi.fn(async () => ({
        ok: true as const,
        documentId: 'd1',
        reading: { kind: null, sourceOfFunds: [], sourceOfFundsDetail: null, read: 0 },
      })),
    })
    await dropFile()
    await answerPut()
    expect(text('.iv-file__meta')).toBe('Déposé par vous · aucune information lue')
    expect(all('.iv-note')).toEqual([])
    expect(all('.iv-field__help .iv-mark')).toEqual([])
  })

  it('reads « Lu sur la pièce » when the kind is not known (state d)', async () => {
    mount({
      drop: vi.fn(async () => ({
        ...READ,
        reading: { ...(READ.ok ? READ.reading : null), kind: null } as never,
      })),
    })
    await dropFile()
    await answerPut()
    expect(all('.iv-field__help .iv-mark')).toEqual([
      'Cession immobilière : lu sur la pièce',
      'Lu sur la pièce',
    ])
  })

  it('keeps the document unread when the reading could not be done, and « Relancer la lecture » reads it again by its id (state c)', async () => {
    const drop: Drop = vi.fn(async (input) =>
      input.documentId
        ? READ
        : { ok: true as const, documentId: 'd1', reading: null, unread: 'unavailable' as const },
    )
    mount({ drop })
    await dropFile()
    await answerPut()
    expect(text('.iv-file__meta')).toBe('Déposé par vous · non lue')
    expect(text('.iv-note')).toBe(
      'La lecture automatique n’a pas pu se faire. La pièce est bien déposée : répondez à partir d’elle. Relancer la lecture',
    )
    expect(checked()).toEqual([])
    await click(button('Relancer la lecture'))
    expect(drop.mock.calls.at(-1)?.[0]).toEqual({ id: 'o1', documentId: 'd1' })
    expect(FakeXhr.all.length).toBe(1)
    expect(checked()).toEqual(['property_sale'])
  })

  it('says the day’s readings are spent, without a figure and without a new try (state c, cap)', async () => {
    mount({
      drop: vi.fn(async () => ({
        ok: true as const,
        documentId: 'd1',
        reading: null,
        unread: 'readings' as const,
      })),
    })
    await dropFile()
    await answerPut()
    expect(text('.iv-note')).toBe(
      'La lecture automatique a atteint sa limite du jour. La pièce est bien déposée : répondez à partir d’elle. La lecture sera de nouveau possible demain.',
    )
    expect(button('Relancer la lecture')).toBe(undefined)
  })

  it('lets go of a reading under way when the document is removed: its answer prefills nothing', async () => {
    const held = heldDrop()
    mount({ drop: held.drop })
    await dropFile()
    await answerPut()
    await click(q('.iv-file button'))
    expect(Boolean(q('.iv-drop'))).toBe(true)
    await held.answer(READ)
    expect(checked()).toEqual([])
    expect(Boolean(q('.iv-drop'))).toBe(true)
  })

  it('says the group is closed when core no longer lets the adviser fill it', async () => {
    mount({ drop: vi.fn(async () => ({ ok: false as const, error: 'closed' as const })) })
    await dropFile()
    await answerPut()
    expect(text('.iv-banner--error')).toContain('Florent Vételay')
  })
})

describe('#239, the bytes of the evidence (as #185 and #216 for the other forms)', () => {
  const banner = () => q('.iv-banner.iv-demolimit')

  it('shows the refusal on the row when the bytes do not reach the bucket, and reads nothing', async () => {
    const drop: Drop = vi.fn(async () => READ)
    mount({ drop })
    await dropFile()
    await answerPut(500)
    expect(q('.iv-file')?.classList.contains('iv-file--error')).toBe(true)
    expect(text('.iv-file__meta')).toContain('Réessayez')
    expect(drop.mock.calls.length).toBe(0)
  })

  it('stops the bytes on « Annuler » while they go: the zone comes back, nothing is read', async () => {
    const drop: Drop = vi.fn(async () => READ)
    mount({ drop })
    await dropFile()
    await click(q('.iv-file button'))
    expect(Boolean(q('.iv-drop'))).toBe(true)
    await answerPut()
    expect([drop.mock.calls.length, checked()]).toEqual([0, []])
  })

  it('keeps the new drop when an earlier one, removed while core prepared it, answers late', async () => {
    let ready: (v: { key: string; url: string }) => void = () => undefined
    prepare.mockImplementationOnce(() => new Promise((done) => (ready = done)))
    mount()
    await dropFile(new File(['%PDF'], 'premier.pdf', { type: 'application/pdf' }))
    await click(q('.iv-file button'))
    await dropFile()
    await answerPut()
    await act(async () => ready({ key: 'k0', url: 'https://bucket/k0' }))
    await settle()
    expect([text('.iv-file__name'), text('.iv-file__meta')]).toEqual([
      'attestation-vente-vetelay.pdf',
      'Déposé par vous · 2 informations lues',
    ])
  })

  it('under the day’s cap, lets the file go and shows the banner alone; the next drop clears it', async () => {
    prepare.mockResolvedValueOnce({ error: 'daily_cap' })
    mount()
    await dropFile()
    expect([Boolean(banner()), Boolean(q('.iv-drop')), FakeXhr.all.length]).toEqual([true, true, 0])
    expect(q('.iv-field__error')).toBe(null)
    await dropFile()
    expect(Boolean(banner())).toBe(false)
  })
})

describe('#239, « Retirer le document »: the evidence let go is withdrawn from the order', () => {
  it('withdraws the evidence filed when its row is removed, another is dropped in its place, or « Annuler » leaves', async () => {
    let n = 0
    mount({ drop: vi.fn(async () => ({ ...READ, documentId: `d${++n}` })) })
    await dropFile()
    await answerPut()
    await click(q('.iv-file button'))
    expect(withdraw.mock.calls).toEqual([[{ documentId: 'd1' }]])
    await dropFile()
    await answerPut()
    // Replaced in place: the drop zone stands again only once the row is let go, so the new file
    // goes through the same input.
    await click(q('.iv-file button'))
    await dropFile()
    await answerPut()
    expect(withdraw.mock.calls.slice(1)).toEqual([[{ documentId: 'd2' }]])
    await click(button('Annuler'))
    expect(withdraw.mock.calls.slice(2)).toEqual([[{ documentId: 'd3' }]])
  })

  it('withdraws the evidence filed when the page is left without saving', async () => {
    mount()
    await dropFile()
    await answerPut()
    act(() => root?.unmount())
    root = undefined
    expect(withdraw.mock.calls).toEqual([[{ documentId: 'd1' }]])
  })

  it('withdraws an evidence whose reading ends after its row was removed', async () => {
    const held = heldDrop()
    mount({ drop: held.drop })
    await dropFile()
    await answerPut()
    await click(q('.iv-file button'))
    expect(withdraw.mock.calls.length).toBe(0)
    await held.answer(READ)
    expect(withdraw.mock.calls).toEqual([[{ documentId: 'd1' }]])
  })

  it('withdraws nothing on saving, nor when nothing was filed', async () => {
    const action: Act = vi.fn(async () => null)
    mount({ action, drop: vi.fn(async () => ({ ok: false as const, error: 'content' as const })) })
    await dropFile()
    await answerPut()
    await click(q('.iv-file button'))
    expect(withdraw.mock.calls.length).toBe(0)
    mount({ action })
    await dropFile()
    await answerPut()
    await submit()
    expect([action.mock.calls.length, withdraw.mock.calls.length]).toEqual([1, 0])
  })
})

describe('#239, « Enregistrer » with the evidence', () => {
  it('saves nothing while the document in hand was refused: it is replaced or removed first', async () => {
    const action: Act = vi.fn(async () => null)
    mount({ action, drop: vi.fn(async () => ({ ok: false as const, error: 'content' as const })) })
    await dropFile()
    await answerPut()
    expect(q('.iv-file')?.classList.contains('iv-file--error')).toBe(true)
    await click(q('input[value="savings"]'))
    await submit()
    expect(action.mock.calls.length).toBe(0)
    await click(q('.iv-file button'))
    await submit()
    expect(action.mock.calls.length).toBe(1)
  })

  it('says when core no longer takes the evidence, on its row, and does not send it again', async () => {
    const action: Act = vi.fn(async () => ({ fields: { evidence: 'gone' } }))
    let n = 0
    mount({ action, drop: vi.fn(async () => ({ ...READ, documentId: `d${++n}` })) })
    await dropFile()
    await answerPut()
    await submit()
    expect(text('.iv-file__meta')).toBe(
      'Cette pièce ne peut plus être enregistrée ici. Déposez-la de nouveau.',
    )
    await submit()
    expect(action.mock.calls.length).toBe(1)
    // Another document dropped in its place can be saved: the refusal spoke of the first.
    await click(q('.iv-file button'))
    await dropFile()
    await answerPut()
    expect(text('.iv-file__meta')).not.toContain('ne peut plus')
    await submit()
    expect(action.mock.calls.length).toBe(2)
  })

  it('saves nothing while the document goes or is read', async () => {
    const action: Act = vi.fn(async () => null)
    const held = heldDrop()
    mount({ action, drop: held.drop })
    await dropFile()
    await submit()
    await answerPut()
    await submit()
    expect(action.mock.calls.length).toBe(0)
  })

  it('sends the evidence by its id, with its origin and day, and the answers', async () => {
    const action: Act = vi.fn(async () => null)
    mount({ action })
    await dropFile()
    await answerPut()
    await submit()
    const form = action.mock.calls.at(-1)?.[1]
    expect([
      form?.get('evidenceId'),
      form?.get('receivedOn'),
      form?.getAll('sourceOfFunds'),
      form?.get('sourceOfFundsDetail'),
      form?.has('evidenceKey'),
    ]).toEqual([
      'd1',
      '2026-11-26',
      ['property_sale'],
      'Vente d’un bien immobilier, le 15/10/2026.',
      false,
    ])
  })
})

describe('#239, PAR-33 state 9: the card keeps the marks', () => {
  it('marks each value as the saving kept it', () => {
    mount({
      saved: {
        by: 'Saisi par vous le 26/11/2026, d’après l’attestation de vente reçue par e-mail.',
      },
      initial: { sources: ['property_sale'], detail: 'Vente d’un appartement.' },
      read: {
        kind: 'sale_certificate',
        fields: { sourceOfFunds: 'read', sourceOfFundsDetail: 'corrected' },
      },
    })
    expect(all('.iv-confirm .iv-kv dd')).toEqual([
      'Cession immobilièreLu sur l’attestation de vente',
      'Vente d’un appartement.Corrigé par vous',
    ])
    // D2 draws « Saisi par vous » with the pencil, not the person of the client's own line.
    const icon = document.querySelector<HTMLElement>('.iv-confirm__by .iv-i')
    expect(icon?.style.getPropertyValue('--i')).toBe('var(--iv-icon-edit)')
  })

  it('carries no mark when the saving kept no reading', () => {
    mount({
      saved: { by: 'Saisi par vous le 26/11/2026.' },
      initial: { sources: ['property_sale'], detail: '' },
    })
    expect(all('.iv-confirm .iv-mark')).toEqual([])
  })
})
