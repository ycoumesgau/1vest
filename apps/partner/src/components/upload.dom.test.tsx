// @vitest-environment happy-dom
// #185: the forms of PAR-32 (the suitability statement) and PAR-34 (the document received) send
// the file from the browser to core's signed URL, then the form with its key, never the bytes.
import { act, type ReactNode } from 'react'
import { createRoot, type Root } from 'react-dom/client'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'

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
const refresh = vi.hoisted(() => vi.fn())
vi.mock('next/navigation', () => ({ useRouter: () => ({ push: vi.fn(), refresh }) }))
vi.mock('next/link', () => ({
  default: ({ href, children, ...rest }: { href: string; children: ReactNode }) => (
    <a href={href} {...rest}>
      {children}
    </a>
  ),
}))

const { AttestForm } = await import('./attest-form')
const { AnswerForm } = await import('./tracking')

declare global {
  var IS_REACT_ACT_ENVIRONMENT: boolean
}
globalThis.IS_REACT_ACT_ENVIRONMENT = true

/** The browser's PUT, held open until the test answers it. */
class FakeXhr {
  static all: FakeXhr[] = []
  method = ''
  url = ''
  headers: Record<string, string> = {}
  body: unknown = null
  timeout = 0
  upload: { onprogress: unknown } = { onprogress: null }
  status = 0
  onload: (() => void) | null = null
  onerror: (() => void) | null = null
  ontimeout: (() => void) | null = null
  onabort: (() => void) | null = null
  constructor() {
    FakeXhr.all.push(this)
  }
  open(method: string, url: string) {
    this.method = method
    this.url = url
  }
  setRequestHeader(name: string, value: string) {
    this.headers[name] = value
  }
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
function mount(node: ReactNode) {
  document.body.innerHTML = '<div class="iv-app"></div>'
  root = createRoot(document.body.lastElementChild as HTMLElement)
  act(() => root?.render(node))
}

// Above the 4.5 MB a function takes, under core's 20 MB.
const big = () =>
  new File([new Uint8Array(6 * 1024 * 1024)], 'declaration.pdf', { type: 'application/pdf' })

async function drop(file: File) {
  const input = document.querySelector('.iv-drop input[type="file"]') as HTMLInputElement
  Object.defineProperty(input, 'files', { value: [file], configurable: true })
  await act(async () => {
    input.dispatchEvent(new Event('change', { bubbles: true }))
  })
}
const settle = () =>
  act(async () => {
    await new Promise((done) => setTimeout(done, 0))
  })
async function press() {
  const form = document.querySelector('form') as HTMLFormElement
  await act(async () => {
    form.dispatchEvent(new Event('submit', { bubbles: true, cancelable: true }))
  })
  await settle()
}
async function answerPut(status = 200) {
  await act(async () => FakeXhr.all.at(-1)?.finish(status))
  await settle()
}
type Act = ReturnType<typeof vi.fn<(state: unknown, form: FormData) => Promise<unknown>>>
const sentForm = (action: Act) => action.mock.calls.at(-1)?.[1]

function answerForm(action: Act) {
  mount(<AnswerForm id="o1" holderId="h1" requestId="r1" action={action as never} locale="fr" />)
}
async function write(text: string) {
  const field = document.querySelector('textarea') as HTMLTextAreaElement
  const set = Object.getOwnPropertyDescriptor(HTMLTextAreaElement.prototype, 'value')?.set
  await act(async () => {
    set?.call(field, text)
    field.dispatchEvent(new Event('input', { bubbles: true }))
  })
}

/** The three forms, each with its field, its button and one field to change while the bytes go. */
const FORMS = [
  {
    name: 'PAR-34, the document received',
    field: 'document',
    mount: (action: Act) => {
      answerForm(action)
      return write('Voici.')
    },
    button: () => document.querySelector('.iv-composer button[type="submit"]'),
    change: () => write('Voici le justificatif signé.'),
    changed: (form: FormData | undefined) => form?.get('body'),
    expected: 'Voici le justificatif signé.',
  },
  {
    name: 'PAR-32, the suitability statement',
    field: 'report',
    mount: async (action: Act) => {
      mount(
        <AttestForm
          action={action as never}
          sendBack={async () => null}
          steps={[{ label: 'Attestation d’adéquation', state: 'current' }]}
          railTitle="Souscription de Léonie Barthès"
          id="o1"
          holderId="h1"
          name="Léonie Barthès"
          female
          canSendBack
          today="2026-11-25"
          order={[]}
          printed={[]}
          locale="fr"
        />,
      )
      await click('#demarchage-oui')
    },
    button: () => document.querySelector('.iv-journey__next'),
    change: () => click('input[name="solicitation"][value="no"]'),
    changed: (form: FormData | undefined) => form?.get('solicitation'),
    expected: 'no',
  },
]

async function click(selector: string) {
  const target = document.querySelector(selector) as HTMLElement
  await act(async () => target.click())
}
const cancelRow = () => click('.iv-file button')

describe.each(FORMS)('#185, $name: the bytes go to core from the browser', (f) => {
  it('puts the bytes at the signed URL, shows them going, sends once, then the form read after them with the key', async () => {
    const action: Act = vi.fn(async () => null)
    await f.mount(action)
    const file = big()
    await drop(file)
    await press()
    expect(prepare).toHaveBeenCalledWith(
      { holderId: 'h1', subscriptionId: 'o1' },
      { mimeType: 'application/pdf', sizeBytes: file.size },
    )
    const xhr = FakeXhr.all[0]
    expect([xhr?.method, xhr?.url, xhr?.body === file, xhr?.headers['content-type']]).toEqual([
      'PUT',
      'https://bucket/k?sig',
      true,
      'application/pdf',
    ])
    // While the bytes go: the row's bar, the button busy, and a second press sends nothing.
    expect(Boolean(document.querySelector('.iv-file [role="progressbar"]'))).toBe(true)
    expect(f.button()?.getAttribute('aria-busy')).toBe('true')
    await press()
    expect([prepare.mock.calls.length, FakeXhr.all.length, action.mock.calls.length]).toEqual([
      1, 1, 0,
    ])
    // What is changed while the bytes go goes with the form.
    await f.change()
    await answerPut()
    const form = sentForm(action)
    expect([
      form?.get(`${f.field}Key`),
      form?.get(`${f.field}Type`),
      form?.get(`${f.field}Title`),
      form?.has(f.field),
      f.changed(form),
    ]).toEqual(['holders/h1/k', 'application/pdf', 'declaration.pdf', false, f.expected])
  })

  it('sends nothing once the row is cancelled, while core prepares or while the bytes go', async () => {
    const action: Act = vi.fn(async () => null)
    await f.mount(action)
    await drop(big())
    let ready: (v: { key: string; url: string }) => void = () => undefined
    prepare.mockImplementationOnce(() => new Promise((done) => (ready = done)))
    await press()
    await cancelRow()
    await act(async () => ready({ key: 'k', url: 'https://bucket/k' }))
    await settle()
    expect([FakeXhr.all.length, action.mock.calls.length]).toEqual([0, 0])
    await press()
    await cancelRow()
    await settle()
    expect([FakeXhr.all.length, action.mock.calls.length]).toEqual([1, 0])
    // The bytes stopped: the row is back, with no error for a cancel.
    expect([
      Boolean(document.querySelector('.iv-file [role="progressbar"]')),
      Boolean(document.querySelector('.iv-file--error')),
    ]).toEqual([false, false])
  })

  it('says the bucket refused the bytes, sends nothing, and lets the file be replaced', async () => {
    const action: Act = vi.fn(async () => null)
    await f.mount(action)
    await drop(big())
    await press()
    await answerPut(403)
    expect(action).not.toHaveBeenCalled()
    expect(document.body.textContent?.includes('Le dépôt des documents ne répond pas')).toBe(true)
    // The error row's « Remplacer » brings the drop zone back.
    await cancelRow()
    expect(Boolean(document.querySelector('.iv-drop'))).toBe(true)
  })

  it('shows a refusal of core and sends nothing', async () => {
    const action: Act = vi.fn(async () => null)
    await f.mount(action)
    await drop(big())
    prepare.mockResolvedValueOnce({ error: 'not_accepted' })
    await press()
    expect([action.mock.calls.length, FakeXhr.all.length]).toEqual([0, 0])
    expect(document.body.textContent?.includes('Ce fichier n’est pas accepté')).toBe(true)
  })

  it('sends the same file once while the form is refused before its filing, and again once a filing was tried', async () => {
    const action: Act = vi.fn(async () => ({ fields: { other: 'missing' } }))
    await f.mount(action)
    await drop(big())
    await press()
    await answerPut()
    await press()
    expect([prepare.mock.calls.length, action.mock.calls.length]).toEqual([1, 2])
    action.mockImplementation(async () => ({ error: 'failed', spent: true }))
    await press()
    await press()
    expect(prepare.mock.calls.length).toBe(2)
  })
})

describe.each(FORMS)('#216, $name: the day’s uploads spent', (f) => {
  const banner = () => document.querySelector('.iv-banner.iv-demolimit')
  it('lets the file go and shows D0 v95’s banner over the zone, closable, again at the next try', async () => {
    const action: Act = vi.fn(async () => null)
    await f.mount(action)
    await drop(big())
    prepare.mockResolvedValueOnce({ error: 'daily_cap' })
    await press()
    expect([action.mock.calls.length, FakeXhr.all.length]).toEqual([0, 0])
    expect([
      banner()?.getAttribute('role'),
      banner()?.classList.contains('iv-banner--error'),
      banner()?.textContent?.startsWith(
        'Limite du jour atteinte. La démonstration permet 20 dépôts',
      ),
      banner()?.textContent?.includes('déposez-le de nouveau demain.'),
      // The verb is not broken at its hyphen, as D0 keeps it.
      banner()?.querySelector('.iv-nowrap')?.textContent,
      // The zone is back under it, usable; no file row, no field error.
      banner()?.nextElementSibling?.classList.contains('iv-drop'),
      Boolean(document.querySelector('.iv-file')),
      Boolean(document.querySelector('.iv-field__error')),
    ]).toEqual(['status', false, true, true, 'déposez-le', true, false, false])
    await click('.iv-demolimit .iv-iconbtn')
    expect(Boolean(banner())).toBe(false)
    await drop(big())
    prepare.mockResolvedValueOnce({ error: 'daily_cap' })
    await press()
    expect(Boolean(banner())).toBe(true)
    // A new file chosen takes the banner away, until the next try meets the cap again.
    await drop(big())
    expect(Boolean(banner())).toBe(false)
  })

  it('sends nothing at a press while the banner shows, and the form once it is closed', async () => {
    const action: Act = vi.fn(async () => null)
    await f.mount(action)
    await drop(big())
    prepare.mockResolvedValueOnce({ error: 'daily_cap' })
    await press()
    await press()
    expect(action.mock.calls.length).toBe(0)
    await click('.iv-demolimit .iv-iconbtn')
    await press()
    expect([action.mock.calls.length, sentForm(action)?.get(`${f.field}Key`) ?? null]).toEqual([
      1,
      null,
    ])
  })

  it('leaves no earlier refusal under the zone with the banner', async () => {
    const action: Act = vi.fn(async () => null)
    await f.mount(action)
    await drop(big())
    prepare.mockResolvedValueOnce({ error: 'unavailable' })
    await press()
    prepare.mockResolvedValueOnce({ error: 'daily_cap' })
    await press()
    expect([
      Boolean(banner()),
      document.querySelector('.iv-field__error')?.textContent ?? null,
    ]).toEqual([true, null])
    // Closed, the banner leaves nothing behind: the last thing that happened was the cap.
    await click('.iv-demolimit .iv-iconbtn')
    expect(document.querySelector('.iv-field__error')?.textContent ?? null).toBe(null)
  })

  it('refused by core at the filing, then capped: the banner alone', async () => {
    const action: Act = vi.fn(async () => ({ fields: { [f.field]: 'content' }, spent: true }))
    await f.mount(action)
    await drop(big())
    await press()
    await answerPut()
    expect(Boolean(document.querySelector('.iv-file--error'))).toBe(true)
    prepare.mockResolvedValueOnce({ error: 'daily_cap' })
    await press()
    expect([
      Boolean(banner()),
      document.querySelector('.iv-field__error')?.textContent ?? null,
    ]).toEqual([true, null])
  })
})

describe('#216, the banner’s text', () => {
  it('holds its verb’s place in both languages', async () => {
    const { t } = await import('@1vest/i18n')
    for (const locale of ['fr', 'en'] as const) {
      expect(t('partner.upload.cap.body', locale).split('{{verb}}').length, locale).toBe(2)
    }
  })
})

describe('#185, PAR-34: an empty answer', () => {
  it('is refused before any byte goes', async () => {
    const action: Act = vi.fn(async () => ({ fields: { body: 'missing' } }))
    answerForm(action)
    await drop(big())
    await press()
    expect([prepare.mock.calls.length, action.mock.calls.length]).toEqual([0, 1])
  })
})

describe('#232, PAR-32: core held a change the client asked meanwhile', () => {
  it('draws the page again, lets the statement’s key go, and shows no failure', async () => {
    const par32 = FORMS.find((f) => f.field === 'report')
    const action: Act = vi.fn(async () => ({ error: 'change_asked', spent: true }))
    refresh.mockClear()
    await par32?.mount(action)
    await drop(big())
    await press()
    await answerPut()
    expect(refresh.mock.calls.length).toBe(1)
    expect(Boolean(document.querySelector('.iv-banner--error'))).toBe(false)
    // The key core filed is not offered again: a new press prepares a new upload.
    await press()
    expect(prepare.mock.calls.length).toBe(2)
  })
})
