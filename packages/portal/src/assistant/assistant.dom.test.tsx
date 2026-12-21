// @vitest-environment happy-dom
// Claire in a portal (#436): the page asks through the portal's own route, reads the stream as it
// comes, draws the answer with its chips and its view, the day's cap as DemoLimits, the error with
// « Réessayer », the history and its delete; the companion follows the person to another page.

import { act } from 'react'
import { createRoot, type Root } from 'react-dom/client'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { CompanionMount, paragraphsOf, useCapEndsDictation, viewActionsOf } from './chat'
import { AssistantPage, CopilotPage, groupOf, groupsOf } from './pages'
import { AssistantProvider, FOLLOW_EVERY_MS, FOLLOW_FOR_MS, useAssistant } from './provider'

declare global {
  var IS_REACT_ACT_ENVIRONMENT: boolean
}
globalThis.IS_REACT_ACT_ENVIRONMENT = true

const nav = vi.hoisted(() => ({ path: '/assistante', push: vi.fn(), replace: vi.fn() }))
vi.mock('next/navigation', () => ({
  usePathname: () => nav.path,
  useRouter: () => ({ push: nav.push, replace: nav.replace }),
}))

const PIN = '1b6f2c4e-1d2a-4c3b-9e8f-7a6b5c4d3e2f'
const ID = '0b6f2c4e-1d2a-4c3b-9e8f-7a6b5c4d3e2f'
const OTHER = '1b6f2c4e-1d2a-4c3b-9e8f-7a6b5c4d3e2f'
/** The provider's open and startNew, as a link of the history and « Nouvelle » call them. */
const openRef: { current?: (id: string) => Promise<void> } = {}
const newRef: { current?: () => void } = {}
function Handles() {
  const a = useAssistant()
  openRef.current = a.open
  newRef.current = a.startNew
  return null
}
const sse = (chunks: unknown[]) =>
  `${chunks.map((c) => `data: ${JSON.stringify(c)}\n\n`).join('')}data: [DONE]\n\n`

const ANSWER = sse([
  { type: 'start' },
  { type: 'text-start', id: 'r11' },
  { type: 'text-delta', id: 'r11', delta: 'Je suis Claire, une IA.' },
  { type: 'text-end', id: 'r11' },
  { type: 'tool-input-available', toolCallId: 'c1', toolName: 'get_portfolio', input: {} },
  {
    type: 'tool-output-available',
    toolCallId: 'c1',
    output: { holders: [{ positions: [{ figuresAt: '2026-10-30' }] }] },
  },
  { type: 'tool-input-available', toolCallId: 'c2', toolName: 'render_view', input: {} },
  {
    type: 'tool-output-available',
    toolCallId: 'c2',
    output: {
      title: 'Vos principales expositions',
      components: [
        {
          type: 'bar_chart',
          title: null,
          source: { tool: 'get_look_through', dataset: 'companies' },
          data: {
            kind: 'series',
            unit: 'EUR',
            estimate: true,
            asOf: '2026-06-30',
            items: [{ label: 'Feniolume', value: 5658 }],
          },
        },
      ],
    },
  },
  { type: 'text-start', id: 't' },
  { type: 'text-delta', id: 't', delta: 'Vos principales expositions sont **Feniolume**.' },
  { type: 'text-end', id: 't' },
  { type: 'finish' },
])

type Reply = { status?: number; body?: unknown; stream?: string }
let replies: Record<string, Reply[]>
let calls: { method: string; url: string; body: unknown }[]

beforeEach(() => {
  nav.path = '/assistante'
  nav.push.mockReset()
  nav.replace.mockReset()
  calls = []
  replies = {}
  window.sessionStorage.clear()
  vi.stubGlobal('fetch', async (url: string, init: RequestInit = {}) => {
    const method = init.method ?? 'GET'
    calls.push({ method, url, body: init.body ? JSON.parse(String(init.body)) : undefined })
    const key = `${method} ${url.replace(ID, ':id')}`
    const reply = replies[key]?.shift() ?? { status: 200, body: [] }
    if (reply.stream !== undefined) {
      return new Response(reply.stream, { headers: { 'content-type': 'text/event-stream' } })
    }
    return Response.json(reply.body ?? {}, { status: reply.status ?? 200 })
  })
})

let root: Root | undefined
afterEach(() => {
  act(() => root?.unmount())
  root = undefined
  document.body.innerHTML = ''
  vi.unstubAllGlobals()
})

async function settle() {
  for (let i = 0; i < 8; i++) await act(async () => new Promise((r) => setTimeout(r, 0)))
}

async function mount(
  page: 'assistant' | 'copilot' = 'assistant',
  audience: 'investor' | 'partner' | 'backoffice' = 'investor',
) {
  const host = document.createElement('div')
  host.className = 'iv-app'
  document.body.append(host)
  root = createRoot(host)
  const tree = (path: string) => (
    <AssistantProvider audience={audience} locale="fr" name="Camille Vasseur">
      {path.startsWith('/assistante') || path.startsWith('/copilote') ? (
        page === 'assistant' ? (
          <AssistantPage />
        ) : (
          <CopilotPage />
        )
      ) : (
        <p>Portefeuille</p>
      )}
      <CompanionMount />
      <Handles />
    </AssistantProvider>
  )
  await act(async () => root?.render(tree(nav.path)))
  await settle()
  return {
    host,
    go: async (path: string) => {
      nav.path = path
      await act(async () => root?.render(tree(path)))
      await settle()
    },
  }
}

/** Types `text` and sends it, without waiting for the answer. */
const submit = async (host: HTMLElement, text: string) => {
  const field = host.querySelector<HTMLInputElement>('.iv-chat__composer input')
  if (!field) throw new Error('no field')
  await act(async () => {
    const setter = Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, 'value')?.set
    setter?.call(field, text)
    field.dispatchEvent(new Event('input', { bubbles: true }))
  })
  await act(async () => {
    host.querySelector<HTMLFormElement>('.iv-chat__composer')?.requestSubmit()
  })
}

const ask = async (host: HTMLElement, text: string) => {
  await submit(host, text)
  await settle()
}

describe('the assistant’s page', () => {
  it('greets without R11, opens a conversation at the first question and draws the streamed answer', async () => {
    replies[`POST /assistante/conversations`] = [{ status: 201, body: { id: ID } }]
    replies[`POST /assistante/conversations/:id/turns`] = [{ stream: ANSWER }]
    const { host } = await mount()
    const welcome = host.querySelector('.iv-bubble--ai')?.textContent ?? ''
    expect(welcome).toContain('Bonjour Camille.')
    expect(welcome.includes('ne constituent pas un conseil')).toBe(false)
    expect(host.querySelectorAll('.iv-suggest button')).toHaveLength(3)
    expect(Boolean(host.querySelector('.iv-chat__invite'))).toBe(true)

    await ask(host, 'Dans quelles sociétés suis-je investi ?')
    expect(calls.map((c) => `${c.method} ${c.url}`)).toContain('POST /assistante/conversations')
    const turn = calls.find((c) => c.url.endsWith('/turns'))
    expect(turn?.body).toEqual({ text: 'Dans quelles sociétés suis-je investi ?', locale: 'fr' })
    const answer = [...host.querySelectorAll('.iv-bubble--ai')].at(-1)
    expect(answer?.textContent).toContain('Vos principales expositions sont Feniolume.')
    expect(answer?.querySelector('b')?.textContent).toBe('Feniolume')
    expect([...host.querySelectorAll('.iv-source')].map((a) => a.textContent)).toEqual([
      'Votre portefeuille au 30/10/2026',
    ])
    const view = host.querySelector('.iv-view')
    expect(view?.textContent).toContain('Vos principales expositions')
    // The kit writes amounts with narrow no-break spaces.
    expect(view?.textContent?.replace(/\s/g, ' ')).toContain('≈ 5 658 €')
    expect(view?.querySelector('.iv-view__meta')?.textContent).toBe(
      'Estimation. Chiffres au 30/06/2026. Sources : Votre portefeuille au 30/10/2026. Les sociétés présentées ci-dessus sont uniquement des exemples de participations en portefeuille de 1vest. Cette liste n’est pas exhaustive.',
    )
    // « Épingler à l'accueil » and « Exporter en PDF » (#447, D0 v104, v108).
    expect(
      [...(view?.querySelectorAll('.iv-view__foot button') ?? [])].map((b) => b.textContent),
    ).toEqual(['Épingler à l’accueil', 'Exporter en PDF'])
    // The suggestions again under the answer (D1 `Assistant`).
    expect(host.querySelectorAll('.iv-suggest button')).toHaveLength(3)
  })

  it('shows the day’s cap as DemoLimits over a field that is off, without a second call', async () => {
    replies[`POST /assistante/conversations`] = [{ status: 201, body: { id: ID } }]
    replies[`POST /assistante/conversations/:id/turns`] = [
      { status: 429, body: { error: 'daily_cap', feature: 'assistant' } },
    ]
    const { host } = await mount()
    await ask(host, 'Une question')
    // D0 v103: in the panel, over its field; it does not close while the cap holds.
    const cap = host.querySelector('.iv-chat .iv-chat__notice-wrap > .iv-demolimit')
    expect(cap?.textContent).toContain('Limite du jour atteinte.')
    expect(cap?.classList.contains('iv-banner--error')).toBe(false)
    expect(cap?.querySelector('button')).toBeNull()
    const field = host.querySelector<HTMLInputElement>('.iv-chat__composer input')
    expect(field?.disabled).toBe(true)
    expect(field?.placeholder).toBe('Reprise demain')
    expect(host.querySelector('.iv-bubble--user')).toBeNull()
    const before = calls.length
    await act(async () =>
      host.querySelector<HTMLFormElement>('.iv-chat__composer')?.requestSubmit(),
    )
    await settle()
    expect(calls.length).toBe(before)
  })

  it('says an answer could not be prepared and asks the same words again on « Réessayer »', async () => {
    replies[`POST /assistante/conversations`] = [{ status: 201, body: { id: ID } }]
    replies[`POST /assistante/conversations/:id/turns`] = [
      { status: 503, body: { error: 'assistant_unavailable' } },
      { stream: ANSWER },
    ]
    const { host } = await mount()
    await ask(host, 'Où en est ma souscription ?')
    const error = host.querySelector('.iv-chat__error')
    expect(error?.textContent).toContain('La réponse n’a pas pu être préparée.')
    expect(error?.textContent).toContain('Votre question est conservée.')
    await act(async () => error?.querySelector('button')?.click())
    await settle()
    const turns = calls.filter((c) => c.url.endsWith('/turns'))
    expect(turns.map((c) => (c.body as { text: string }).text)).toEqual([
      'Où en est ma souscription ?',
      'Où en est ma souscription ?',
    ])
    expect(host.querySelectorAll('.iv-bubble--user')).toHaveLength(1)
    expect(host.querySelector('.iv-chat__error')).toBeNull()
  })

  it('lists the conversations with their channel, and deletes one', async () => {
    const now = new Date().toISOString()
    replies[`GET /assistante/conversations`] = [
      {
        body: [
          { id: ID, channel: 'video', title: 'Qu’est-ce qu’une VL ?', createdAt: now, lastAt: now },
        ],
      },
    ]
    replies[`DELETE /assistante/conversations/:id`] = [{ body: { deleted: true } }]
    const { host } = await mount()
    // D0 v103 ConversationList, under the view.
    const list = host.querySelector('.asst-side nav.iv-convs')
    expect(list?.querySelector('h2')?.textContent).toBe('Vos conversations')
    expect(list?.querySelector('.iv-convs__group')?.textContent).toBe('Aujourd’hui')
    const row = list?.querySelector('.iv-convs__row')
    expect(row?.querySelector('.iv-convs__t')?.textContent).toBe('Qu’est-ce qu’une VL ?')
    expect(row?.querySelector('.iv-convs__h')?.textContent).toMatch(/^\d\d:\d\d · vidéo$/)
    expect(row?.querySelector('a')?.getAttribute('href')).toBe(`/assistante?conversation=${ID}`)
    expect(list?.querySelector('.iv-convs__note')?.textContent).toBe(
      'Vos conversations sont conservées douze mois. Vous pouvez supprimer une conversation à tout moment.',
    )
    const del = row?.querySelector<HTMLButtonElement>('.iv-convs__del')
    expect(del?.getAttribute('aria-label')).toBe(
      'Supprimer la conversation « Qu’est-ce qu’une VL ? »',
    )
    await act(async () => del?.click())
    // Asked first: nothing is deleted before « Supprimer ».
    expect(calls.some((c) => c.method === 'DELETE')).toBe(false)
    const confirm = [...document.querySelectorAll('[role="alertdialog"] button')].find(
      (b) => b.textContent === 'Supprimer',
    ) as HTMLButtonElement | undefined
    await act(async () => confirm?.click())
    await settle()
    expect(
      calls.some((c) => c.method === 'DELETE' && c.url === `/assistante/conversations/${ID}`),
    ).toBe(true)
    expect(host.querySelector('.iv-convs__row')).toBeNull()
    expect(host.querySelector('.iv-convs__none')?.textContent).toContain(
      'Aucune conversation pour l’instant.',
    )
    expect(document.querySelector('.iv-toast')?.textContent).toBe('Conversation supprimée')
  })
})

describe('the conversation’s state', () => {
  it('asks a refused question again without dropping the question before it', async () => {
    replies[`POST /assistante/conversations`] = [{ status: 201, body: { id: ID } }]
    replies[`POST /assistante/conversations/:id/turns`] = [
      { stream: ANSWER },
      { status: 404, body: { error: 'not_found' } },
      { stream: ANSWER },
    ]
    const { host } = await mount()
    await ask(host, 'Première')
    await ask(host, 'Deuxième')
    const users = () => [...host.querySelectorAll('.iv-bubble--user')].map((b) => b.textContent)
    expect(users().map((u) => u?.includes('Première'))).toEqual([true])
    await act(async () => host.querySelector<HTMLButtonElement>('.iv-chat__error button')?.click())
    await settle()
    expect(
      users().map((u) => (u?.includes('Première') ? 1 : u?.includes('Deuxième') ? 2 : 0)),
    ).toEqual([1, 2])
  })

  it('drops the turn of a conversation the person left for « Nouvelle »', async () => {
    nav.path = '/copilote'
    let release: (() => void) | undefined
    const gate = new Promise<void>((r) => {
      release = r
    })
    let opened = 0
    const host = document.createElement('div')
    document.body.append(host)
    root = createRoot(host)
    await act(async () =>
      root?.render(
        <AssistantProvider audience="backoffice" locale="fr" name="Sarah B.">
          <CopilotPage />
        </AssistantProvider>,
      ),
    )
    await settle()
    vi.stubGlobal('fetch', async (url: string, init: RequestInit = {}) => {
      const method = init.method ?? 'GET'
      calls.push({ method, url, body: undefined })
      if (method === 'POST' && url === '/copilote/conversations') {
        opened += 1
        if (opened === 1) await gate
        return Response.json({ id: ID }, { status: 201 })
      }
      if (url.endsWith('/turns'))
        return new Response(ANSWER, { headers: { 'content-type': 'text/event-stream' } })
      return Response.json([])
    })
    await submit(host, 'Première')
    const fresh = [...host.querySelectorAll<HTMLButtonElement>('button')].find(
      (b) => b.textContent === 'Nouvelle',
    )
    await act(async () => fresh?.click())
    await act(async () => release?.())
    await settle()
    expect(host.querySelector('.iv-bubble--user')).toBeNull()
    expect(host.querySelector('.iv-source')).toBeNull()
    expect(calls.filter((c) => c.url.endsWith('/turns'))).toHaveLength(0)
    await ask(host, 'Deuxième')
    expect(opened).toBe(2)
    expect(host.querySelectorAll('.iv-bubble--user')).toHaveLength(1)
  })

  it('finds the tab’s conversation again after a reload, the companion as it was left', async () => {
    window.sessionStorage.setItem(
      'iv-assistant',
      JSON.stringify({
        conversationId: ID,
        companion: { form: 'mini', closed: false, fresh: false },
      }),
    )
    replies[`GET /assistante/conversations/:id`] = [
      {
        body: {
          id: ID,
          messages: [
            { id: 'm1', role: 'user', parts: [{ type: 'text', text: 'Première' }] },
            { id: 'm2', role: 'assistant', parts: [{ type: 'text', text: 'Une réponse.' }] },
          ],
        },
      },
    ]
    nav.path = '/portefeuille'
    await mount()
    expect(calls.some((c) => c.url === `/assistante/conversations/${ID}`)).toBe(true)
    expect(document.querySelector('.iv-companion__hint')?.textContent).toBe(
      'Reprendre la conversation',
    )
  })

  it('keeps « L’assistante prépare sa réponse » under her first words until the answer ends', async () => {
    let release: (() => void) | undefined
    const gate = new Promise<void>((r) => {
      release = r
    })
    const encoder = new TextEncoder()
    replies[`POST /assistante/conversations`] = [{ status: 201, body: { id: ID } }]
    const { host } = await mount()
    const base = globalThis.fetch
    vi.stubGlobal('fetch', async (url: string, init: RequestInit = {}) => {
      if (!url.endsWith('/turns')) return base(url, init)
      calls.push({ method: 'POST', url, body: undefined })
      const at = ANSWER.indexOf('data: {"type":"tool-input-available"')
      const [head, tail] = [ANSWER.slice(0, at), ANSWER.slice(at)]
      return new Response(
        new ReadableStream({
          async start(controller) {
            controller.enqueue(encoder.encode(head))
            await gate
            controller.enqueue(encoder.encode(tail))
            controller.close()
          },
        }),
        { headers: { 'content-type': 'text/event-stream' } },
      )
    })
    await ask(host, 'Où en est ma souscription ?')
    // R11 came, the rest is still on its way: she is still preparing it.
    expect(host.textContent).toContain('Je suis Claire, une IA.')
    expect(host.querySelectorAll('.iv-typing')).toHaveLength(1)
    await act(async () => release?.())
    await settle()
    expect(host.textContent).toContain('Feniolume')
    expect(host.querySelector('.iv-typing')).toBeNull()
  })

  it('follows an answer core writes for a question asked before a reload, and asks nothing meanwhile', async () => {
    window.sessionStorage.setItem(
      'iv-assistant',
      JSON.stringify({
        conversationId: ID,
        companion: { form: 'chat', closed: false, fresh: false },
      }),
    )
    const question = { id: 'm1', role: 'user', parts: [{ type: 'text', text: 'Première' }] }
    replies[`GET /assistante/conversations/:id`] = [
      { body: { id: ID, answering: true, messages: [question] } },
      {
        body: {
          id: ID,
          answering: false,
          messages: [
            question,
            { id: 'm2', role: 'assistant', parts: [{ type: 'text', text: 'Une réponse.' }] },
          ],
        },
      },
    ]
    const { host } = await mount()
    expect(host.querySelectorAll('.iv-typing')).toHaveLength(1)
    await submit(host, 'Deuxième')
    await settle()
    expect(calls.some((c) => c.url.endsWith('/turns'))).toBe(false)
    expect(host.querySelector<HTMLInputElement>('.iv-chat__composer input')?.value).toBe('Deuxième')
    await act(async () => new Promise((r) => setTimeout(r, FOLLOW_EVERY_MS + 100)))
    await settle()
    expect(host.textContent).toContain('Une réponse.')
    expect(host.querySelector('.iv-typing')).toBeNull()
    expect(calls.filter((c) => c.url === `/assistante/conversations/${ID}`)).toHaveLength(2)
  })

  it('says the answer followed could not be prepared when core kept none, and asks it again', async () => {
    window.sessionStorage.setItem(
      'iv-assistant',
      JSON.stringify({
        conversationId: ID,
        companion: { form: 'chat', closed: false, fresh: false },
      }),
    )
    const question = { id: 'm1', role: 'user', parts: [{ type: 'text', text: 'Première' }] }
    replies[`GET /assistante/conversations/:id`] = [
      { body: { id: ID, answering: true, messages: [question] } },
      { body: { id: ID, answering: false, messages: [question] } },
    ]
    replies[`POST /assistante/conversations/:id/turns`] = [{ stream: ANSWER }]
    const { host } = await mount()
    await act(async () => new Promise((r) => setTimeout(r, FOLLOW_EVERY_MS + 100)))
    await settle()
    expect(host.querySelector('.iv-typing')).toBeNull()
    expect(Boolean(host.querySelector('.iv-chat__error'))).toBe(true)
    await act(async () => host.querySelector<HTMLButtonElement>('.iv-chat__error button')?.click())
    await settle()
    expect(calls.find((c) => c.url.endsWith('/turns'))?.body).toEqual({
      text: 'Première',
      locale: 'fr',
    })
    expect(host.textContent).toContain('Feniolume')
  })

  it('reads a followed turn again after a read that failed, and ends at the turn’s bound with the error', async () => {
    window.sessionStorage.setItem(
      'iv-assistant',
      JSON.stringify({
        conversationId: ID,
        companion: { form: 'chat', closed: false, fresh: false },
      }),
    )
    const question = { id: 'm1', role: 'user', parts: [{ type: 'text', text: 'Première' }] }
    replies[`GET /assistante/conversations/:id`] = [
      { body: { id: ID, answering: true, messages: [question] } },
      { status: 502, body: { error: 'assistant_failed' } },
      { body: { id: ID, answering: true, messages: [question] } },
      { status: 502, body: { error: 'assistant_failed' } },
    ]
    const { host } = await mount()
    // A read that failed is tried again: the turn is still followed.
    await act(async () => new Promise((r) => setTimeout(r, FOLLOW_EVERY_MS + 100)))
    await settle()
    expect(host.querySelectorAll('.iv-typing')).toHaveLength(1)
    await act(async () => new Promise((r) => setTimeout(r, FOLLOW_EVERY_MS + 100)))
    await settle()
    expect(calls.filter((c) => c.url === `/assistante/conversations/${ID}`)).toHaveLength(3)
    // Past the turn's bound, a read that fails is the drawn error, the question kept.
    const real = Date.now
    const later = vi.spyOn(Date, 'now').mockImplementation(() => real() + FOLLOW_FOR_MS + 1000)
    try {
      await act(async () => new Promise((r) => setTimeout(r, FOLLOW_EVERY_MS + 100)))
      await settle()
    } finally {
      later.mockRestore()
    }
    expect(host.querySelector('.iv-typing')).toBeNull()
    expect(Boolean(host.querySelector('.iv-chat__error'))).toBe(true)
    replies[`POST /assistante/conversations/:id/turns`] = [{ stream: ANSWER }]
    await act(async () => host.querySelector<HTMLButtonElement>('.iv-chat__error button')?.click())
    await settle()
    expect(calls.find((c) => c.url.endsWith('/turns'))?.body).toEqual({
      text: 'Première',
      locale: 'fr',
    })
  }, 15_000)

  it('stops following at the turn’s bound when core still says it answers, with the error', async () => {
    window.sessionStorage.setItem(
      'iv-assistant',
      JSON.stringify({
        conversationId: ID,
        companion: { form: 'chat', closed: false, fresh: false },
      }),
    )
    const question = { id: 'm1', role: 'user', parts: [{ type: 'text', text: 'Première' }] }
    const still = { body: { id: ID, answering: true, messages: [question] } }
    replies[`GET /assistante/conversations/:id`] = [still, still, still]
    const { host } = await mount()
    expect(host.querySelectorAll('.iv-typing')).toHaveLength(1)
    const real = Date.now
    const later = vi.spyOn(Date, 'now').mockImplementation(() => real() + FOLLOW_FOR_MS + 1000)
    try {
      await act(async () => new Promise((r) => setTimeout(r, FOLLOW_EVERY_MS + 100)))
      await settle()
    } finally {
      later.mockRestore()
    }
    expect(host.querySelector('.iv-typing')).toBeNull()
    expect(Boolean(host.querySelector('.iv-chat__error'))).toBe(true)
    await act(async () => new Promise((r) => setTimeout(r, FOLLOW_EVERY_MS + 100)))
    expect(calls.filter((c) => c.url === `/assistante/conversations/${ID}`)).toHaveLength(2)
  }, 10_000)

  it('stops following a turn when the person starts « Nouvelle », and asks there', async () => {
    window.sessionStorage.setItem(
      'iv-assistant',
      JSON.stringify({
        conversationId: ID,
        companion: { form: 'chat', closed: false, fresh: false },
      }),
    )
    const question = { id: 'm1', role: 'user', parts: [{ type: 'text', text: 'Première' }] }
    replies[`GET /assistante/conversations/:id`] = [
      { body: { id: ID, answering: true, messages: [question] } },
    ]
    replies[`POST /assistante/conversations`] = [{ status: 201, body: { id: OTHER } }]
    replies[`POST /assistante/conversations/${OTHER}/turns`] = [{ stream: ANSWER }]
    const { host } = await mount()
    expect(host.querySelectorAll('.iv-typing')).toHaveLength(1)
    await act(async () => newRef.current?.())
    await settle()
    expect(host.querySelector('.iv-typing')).toBeNull()
    await ask(host, 'Dans l’autre')
    expect(calls.some((c) => c.url === `/assistante/conversations/${OTHER}/turns`)).toBe(true)
    // The first conversation is read no more.
    await act(async () => new Promise((r) => setTimeout(r, FOLLOW_EVERY_MS + 100)))
    expect(calls.filter((c) => c.url === `/assistante/conversations/${ID}`)).toHaveLength(1)
  }, 10_000)

  it('leaves no « prépare sa réponse » when core refused for a turn it cannot then be read', async () => {
    replies[`POST /assistante/conversations`] = [{ status: 201, body: { id: ID } }]
    replies[`POST /assistante/conversations/:id/turns`] = [
      { status: 409, body: { error: 'wrong_status', status: 'answering' } },
    ]
    replies[`GET /assistante/conversations/:id`] = [{ status: 502, body: { error: 'x' } }]
    const { host } = await mount()
    await ask(host, 'Première')
    expect(host.querySelector('.iv-typing')).toBeNull()
    expect(host.querySelector<HTMLInputElement>('.iv-chat__composer input')?.value).toBe('Première')
    // Nothing is under way: the welcome's suggestions are offered again.
    expect(host.querySelectorAll('.iv-suggest button').length > 0).toBe(true)
  })

  it('reads nothing more once the page is gone, even a read that was on its way', async () => {
    window.sessionStorage.setItem(
      'iv-assistant',
      JSON.stringify({
        conversationId: ID,
        companion: { form: 'chat', closed: false, fresh: false },
      }),
    )
    let answer: ((r: Response) => void) | undefined
    const reads: string[] = []
    vi.stubGlobal('fetch', (url: string) => {
      reads.push(url)
      if (reads.length > 1) return Promise.resolve(Response.json({}))
      return new Promise<Response>((resolve) => {
        answer = resolve
      })
    })
    const host = document.createElement('div')
    document.body.append(host)
    const page = createRoot(host)
    await act(async () =>
      page.render(
        <AssistantProvider audience="investor" locale="fr" name="Camille Vasseur">
          <p>Portefeuille</p>
        </AssistantProvider>,
      ),
    )
    await act(async () => page.unmount())
    const question = { id: 'm1', role: 'user', parts: [{ type: 'text', text: 'Première' }] }
    await act(async () =>
      answer?.(Response.json({ id: ID, answering: true, messages: [question] })),
    )
    await act(async () => new Promise((r) => setTimeout(r, FOLLOW_EVERY_MS * 2 + 100)))
    expect(reads).toHaveLength(1)
  }, 10_000)

  it('gives the question back when core is still answering the one before, and follows that one', async () => {
    replies[`POST /assistante/conversations`] = [{ status: 201, body: { id: ID } }]
    replies[`POST /assistante/conversations/:id/turns`] = [
      { status: 409, body: { error: 'wrong_status', status: 'answering' } },
    ]
    replies[`GET /assistante/conversations/:id`] = [
      {
        body: {
          id: ID,
          answering: true,
          messages: [{ id: 'm1', role: 'user', parts: [{ type: 'text', text: 'Première' }] }],
        },
      },
    ]
    const { host } = await mount()
    await ask(host, 'Première')
    expect(host.querySelector('.iv-chat__error')).toBeNull()
    expect(host.querySelector<HTMLInputElement>('.iv-chat__composer input')?.value).toBe('Première')
    expect(host.querySelectorAll('.iv-bubble--user')).toHaveLength(1)
    expect(host.querySelectorAll('.iv-typing')).toHaveLength(1)
  })

  it('shows beside the chat the view of the conversation opened, and none for one without', async () => {
    const viewOf = (id: string, title: string) => ({
      id,
      role: 'assistant',
      parts: [
        { type: 'text', text: 'Voici.' },
        {
          type: 'tool-render_view',
          toolCallId: `v-${id}`,
          state: 'output-available',
          output: {
            title,
            components: [
              {
                type: 'bar_chart',
                title: null,
                source: { tool: 'get_portfolio', dataset: 'value_by_fund' },
                data: { kind: 'series', unit: 'EUR', items: [{ label: 'VCE 3', value: 10 }] },
              },
            ],
          },
        },
      ],
    })
    const question = { id: 'q', role: 'user', parts: [{ type: 'text', text: 'Une question' }] }
    replies[`GET /assistante/conversations/:id`] = [
      { body: { id: ID, messages: [question, viewOf('a1', 'Vos souscriptions')] } },
    ]
    replies[`GET /assistante/conversations/${OTHER}`] = [
      {
        body: {
          id: OTHER,
          messages: [question, viewOf('a2', 'Répartition de votre portefeuille')],
        },
      },
      {
        body: {
          id: OTHER,
          messages: [
            question,
            { id: 'a3', role: 'assistant', parts: [{ type: 'text', text: 'Non.' }] },
          ],
        },
      },
    ]
    const { host } = await mount()
    const side = () => {
      const text = host.querySelector('.iv-split__col--view .iv-view')?.textContent ?? ''
      return ['Vos souscriptions', 'Répartition de votre portefeuille'].filter((t) =>
        text.includes(t),
      )
    }
    await act(async () => openRef.current?.(ID))
    await settle()
    expect(side()).toEqual(['Vos souscriptions'])
    await act(async () => openRef.current?.(OTHER))
    await settle()
    expect(side()).toEqual(['Répartition de votre portefeuille'])
    await act(async () => newRef.current?.())
    await act(async () => openRef.current?.(OTHER))
    await settle()
    expect(host.querySelector('.iv-split__col--view .iv-view')).toBeNull()
  })

  it('says a turn core stopped short is not a whole answer, its text kept', async () => {
    replies[`POST /assistante/conversations`] = [{ status: 201, body: { id: ID } }]
    replies[`POST /assistante/conversations/:id/turns`] = [
      {
        stream: sse([
          { type: 'start' },
          { type: 'text-start', id: 'r11' },
          { type: 'text-delta', id: 'r11', delta: 'Je suis Claire, une IA.' },
          { type: 'text-end', id: 'r11' },
          { type: 'abort' },
        ]),
      },
    ]
    const { host } = await mount()
    await ask(host, 'Une question')
    expect(host.textContent).toContain('Je suis Claire, une IA.')
    expect(Boolean(host.querySelector('.iv-chat__error'))).toBe(true)
    // Not a finished answer: no « Signaler », which could only end in an error (#1106).
    expect(host.querySelector('.iv-bubble__foot')).toBeNull()
  })

  it('takes a stream that ends without its finish for a cut answer', async () => {
    replies[`POST /assistante/conversations`] = [{ status: 201, body: { id: ID } }]
    replies[`POST /assistante/conversations/:id/turns`] = [
      {
        stream: `data: ${JSON.stringify({ type: 'text-start', id: 't' })}\n\ndata: ${JSON.stringify({ type: 'text-delta', id: 't', delta: 'Début' })}\n\n`,
      },
    ]
    const { host } = await mount()
    await ask(host, 'Une question')
    expect(Boolean(host.querySelector('.iv-chat__error'))).toBe(true)
  })

  it('aborts the turn of a conversation the person leaves, and says nothing more of it', async () => {
    let signal: AbortSignal | undefined
    let release: (() => void) | undefined
    const gate = new Promise<void>((r) => {
      release = r
    })
    const { host } = await mount()
    vi.stubGlobal('fetch', async (url: string, init: RequestInit = {}) => {
      const method = init.method ?? 'GET'
      calls.push({ method, url, body: undefined })
      if (method === 'POST' && url === '/assistante/conversations')
        return Response.json({ id: ID }, { status: 201 })
      if (url.endsWith('/turns')) {
        signal = init.signal ?? undefined
        await gate
        return new Response(ANSWER, { headers: { 'content-type': 'text/event-stream' } })
      }
      // The other conversation cannot be read.
      return Response.json({ error: 'not_found' }, { status: 404 })
    })
    await submit(host, 'Première')
    await settle()
    expect(signal?.aborted).toBe(false)
    await act(async () => openRef.current?.(OTHER))
    await act(async () => release?.())
    await settle()
    expect(signal?.aborted).toBe(true)
    expect(host.querySelector('.iv-bubble--typing, .iv-typing')).toBeNull()
    expect(host.querySelector('.iv-source')).toBeNull()
    expect(host.querySelectorAll('.iv-suggest button')).toHaveLength(3)
  })

  it('drops a late read of a conversation the person left for « Nouvelle »', async () => {
    let release: (() => void) | undefined
    const gate = new Promise<void>((r) => {
      release = r
    })
    const { host } = await mount()
    vi.stubGlobal('fetch', async (url: string, init: RequestInit = {}) => {
      calls.push({ method: init.method ?? 'GET', url, body: undefined })
      if (url === `/assistante/conversations/${OTHER}`) {
        await gate
        return Response.json({
          id: OTHER,
          messages: [{ id: 'm1', role: 'user', parts: [{ type: 'text', text: 'Ancienne' }] }],
        })
      }
      return Response.json([])
    })
    const opening = act(async () => {
      void openRef.current?.(OTHER)
    })
    await opening
    await act(async () => newRef.current?.())
    await act(async () => release?.())
    await settle()
    expect(host.querySelector('.iv-bubble--user')).toBeNull()
  })

  it('keeps a question asked while the reload’s conversation is still read', async () => {
    window.sessionStorage.setItem(
      'iv-assistant',
      JSON.stringify({
        conversationId: OTHER,
        companion: { form: 'chat', closed: false, fresh: false },
      }),
    )
    let release: (() => void) | undefined
    const gate = new Promise<void>((r) => {
      release = r
    })
    vi.stubGlobal('fetch', async (url: string, init: RequestInit = {}) => {
      const method = init.method ?? 'GET'
      calls.push({ method, url, body: undefined })
      if (url === `/assistante/conversations/${OTHER}`) {
        await gate
        return Response.json({
          id: OTHER,
          messages: [{ id: 'm1', role: 'user', parts: [{ type: 'text', text: 'Ancienne' }] }],
        })
      }
      if (method === 'POST' && url === '/assistante/conversations')
        return Response.json({ id: ID }, { status: 201 })
      if (url.endsWith('/turns'))
        return new Response(ANSWER, { headers: { 'content-type': 'text/event-stream' } })
      return Response.json([])
    })
    const { host } = await mount()
    await ask(host, 'Nouvelle question')
    await act(async () => release?.())
    await settle()
    const users = [...host.querySelectorAll('.iv-bubble--user')].map((b) => b.textContent ?? '')
    expect(users.some((u) => u.includes('Nouvelle question'))).toBe(true)
    expect(users.some((u) => u.includes('Ancienne'))).toBe(false)
  })

  it('lists the adviser’s conversations too, under the view (D2 v156 `PAR-70-conversations`)', async () => {
    const { host } = await mount('assistant', 'partner')
    expect(calls.some((c) => c.method === 'GET' && c.url === '/assistante/conversations')).toBe(
      true,
    )
    expect(host.querySelector('.asst-side nav.iv-convs h2')?.textContent).toBe('Vos conversations')
  })
})

describe('the companion', () => {
  it('follows the person to another page, reduces, says a new answer, goes back to the page and closes', async () => {
    replies[`POST /assistante/conversations`] = [{ status: 201, body: { id: ID } }]
    replies[`POST /assistante/conversations/:id/turns`] = [{ stream: ANSWER }, { stream: ANSWER }]
    const { host, go } = await mount()
    expect(document.querySelector('.iv-companion')).toBeNull()
    await ask(host, 'Première question')
    // Never on the assistant's page.
    expect(document.querySelector('.iv-companion')).toBeNull()
    await go('/portefeuille')
    const pane = document.querySelector('.iv-companion .iv-chat--float')
    expect(pane?.textContent).toContain('Vos principales expositions sont Feniolume.')
    // Reduced: « Reprendre la conversation ».
    await act(async () =>
      document
        .querySelector<HTMLButtonElement>('.iv-companion [aria-label="Réduire l’assistante"]')
        ?.click(),
    )
    expect(document.querySelector('.iv-companion__hint')?.textContent).toBe(
      'Reprendre la conversation',
    )
    // An answer that comes while reduced: « Nouvelle réponse ».
    await act(async () => document.querySelector<HTMLButtonElement>('.iv-companion__open')?.click())
    await ask(document.querySelector('.iv-companion') as HTMLElement, 'Deuxième')
    await act(async () =>
      document
        .querySelector<HTMLButtonElement>('.iv-companion [aria-label="Réduire l’assistante"]')
        ?.click(),
    )
    // The answer already came: the reduced form resumes; « Agrandir » goes back to the page.
    await act(async () => document.querySelector<HTMLButtonElement>('.iv-companion__open')?.click())
    const expand = [...document.querySelectorAll<HTMLButtonElement>('.iv-companion button')].find(
      (b) => b.textContent === 'Agrandir',
    )
    await act(async () => expand?.click())
    expect(nav.push).toHaveBeenCalledWith('/assistante')
    // Closed: gone until the next question, the conversation kept.
    await act(async () =>
      document
        .querySelector<HTMLButtonElement>('.iv-companion [aria-label="Fermer l’assistante"]')
        ?.click(),
    )
    expect(document.querySelector('.iv-companion')).toBeNull()
    expect(calls.some((c) => c.method === 'DELETE')).toBe(false)
  })

  it('says « Nouvelle réponse » when an answer ends while reduced', async () => {
    replies[`POST /assistante/conversations`] = [{ status: 201, body: { id: ID } }]
    let release: (() => void) | undefined
    const gate = new Promise<void>((r) => {
      release = r
    })
    replies[`POST /assistante/conversations/:id/turns`] = [{ stream: ANSWER }]
    const { host, go } = await mount()
    await ask(host, 'Première')
    await go('/portefeuille')
    // The second answer waits until the pane is reduced.
    vi.stubGlobal('fetch', async (url: string, init: RequestInit = {}) => {
      calls.push({ method: init.method ?? 'GET', url, body: undefined })
      if (url.endsWith('/turns')) {
        await gate
        return new Response(ANSWER, { headers: { 'content-type': 'text/event-stream' } })
      }
      return Response.json([])
    })
    const pane = document.querySelector('.iv-companion') as HTMLElement
    await submit(pane, 'Deuxième')
    await act(async () =>
      document
        .querySelector<HTMLButtonElement>('.iv-companion [aria-label="Réduire l’assistante"]')
        ?.click(),
    )
    await act(async () => release?.())
    await settle()
    const hint = document.querySelector('.iv-companion__hint')
    expect(hint?.textContent).toBe('Nouvelle réponse')
    expect(hint?.classList.contains('is-new')).toBe(true)
  })

  it('is the office pane in the back office: no video, « Agrandir la conversation »', async () => {
    nav.path = '/copilote'
    replies[`POST /copilote/conversations`] = [{ status: 201, body: { id: ID } }]
    replies[`POST /copilote/conversations/:id/turns`] = [{ stream: ANSWER }]
    const host = document.createElement('div')
    host.className = 'iv-app'
    document.body.append(host)
    root = createRoot(host)
    const tree = () => (
      <AssistantProvider audience="backoffice" locale="fr" name="Sarah B.">
        {nav.path === '/copilote' ? <CopilotPage /> : <p>Souscriptions</p>}
        <CompanionMount />
      </AssistantProvider>
    )
    await act(async () => root?.render(tree()))
    await settle()
    expect(host.querySelector('.iv-chat__invite, .iv-chat__call')).toBeNull()
    expect(host.querySelector('.iv-bubble--ai')?.textContent).toContain('Bonjour Sarah.')
    expect(host.querySelector('.iv-suggest')).toBeNull()
    await ask(host, 'Qu’est-ce qui m’attend ce matin ?')
    nav.path = '/souscriptions'
    await act(async () => root?.render(tree()))
    await settle()
    const pane = document.querySelector('.iv-companion .iv-chat--float')
    expect(pane?.querySelector('.iv-chat__call, .iv-chat__tools')).toBeNull()
    expect(pane?.querySelector('[aria-label="Agrandir la conversation"]')).not.toBeNull()
    expect(pane?.querySelector('.iv-chat__ai')?.textContent).toBe('Mes réponses sont informatives.')
  })
})

describe('the copilot’s list', () => {
  it('groups by day in Paris: today, yesterday, this week, earlier', () => {
    const now = new Date('2026-11-25T10:00:00Z')
    expect(groupOf('2026-11-25T06:00:00Z', now)).toBe('today')
    expect(groupOf('2026-11-24T20:00:00Z', now)).toBe('yesterday')
    expect(groupOf('2026-11-24T23:30:00Z', now)).toBe('today')
    expect(groupOf('2026-11-21T09:00:00Z', now)).toBe('week')
    expect(groupOf('2026-11-01T09:00:00Z', now)).toBe('earlier')
  })

  it('searches the titles, folding accents, and says when nothing matches', async () => {
    nav.path = '/copilote'
    const now = new Date().toISOString()
    replies[`GET /copilote/conversations`] = [
      {
        body: [
          {
            id: ID,
            channel: 'chat',
            title: 'Paiement d’Agathe Périssol',
            createdAt: now,
            lastAt: now,
          },
          {
            id: '1b6f2c4e-1d2a-4c3b-9e8f-7a6b5c4d3e2f',
            channel: 'chat',
            title: 'Doublon de Rémi Castagnet',
            createdAt: now,
            lastAt: now,
          },
        ],
      },
    ]
    const host = document.createElement('div')
    document.body.append(host)
    root = createRoot(host)
    await act(async () =>
      root?.render(
        <AssistantProvider audience="backoffice" locale="fr" name="Sarah B.">
          <CopilotPage />
        </AssistantProvider>,
      ),
    )
    await settle()
    const titles = () => [...host.querySelectorAll('.iv-convs__t')].map((t) => t.textContent)
    expect(host.querySelector('nav.iv-convs h2')?.textContent).toBe('Conversations')
    expect(host.querySelector('.iv-convs__group')?.textContent).toBe('Aujourd’hui')
    expect(titles()).toEqual(['Paiement d’Agathe Périssol', 'Doublon de Rémi Castagnet'])
    const search = host.querySelector<HTMLInputElement>('.iv-convs input')
    const type = async (text: string) =>
      act(async () => {
        Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, 'value')?.set?.call(
          search,
          text,
        )
        search?.dispatchEvent(new Event('input', { bubbles: true }))
      })
    await type('perissol')
    expect(titles()).toEqual(['Paiement d’Agathe Périssol'])
    await type('zzz')
    expect(titles()).toEqual([])
    expect(host.querySelector('.iv-convs__none')?.textContent).toContain(
      'Aucune conversation ne contient « zzz ».',
    )
  })
})

const probeCancel: { current: () => void } = { current: () => {} }
function Probe({ capped, listening }: { capped: boolean; listening: boolean }) {
  useCapEndsDictation(capped, listening ? { onCancel: probeCancel.current } : undefined)
  return null
}

describe('D0 v103 in the portals (#446)', () => {
  const office = async (copilot?: 'middle_office' | 'compliance') => {
    nav.path = '/copilote'
    const host = document.createElement('div')
    host.className = 'iv-app'
    document.body.append(host)
    root = createRoot(host)
    await act(async () =>
      root?.render(
        <AssistantProvider audience="backoffice" locale="fr" name="Sarah B." copilot={copilot}>
          <CopilotPage />
        </AssistantProvider>,
      ),
    )
    await settle()
    return host
  }

  it('names the copilot by the person’s role, with the region', async () => {
    const host = await office('middle_office')
    expect(host.querySelector('.iv-chat__role')?.textContent).toBe('Copilote middle office')
    expect(host.querySelector('section.iv-chat')?.getAttribute('aria-label')).toBe(
      'Claire, copilote middle office',
    )
    expect(host.querySelector('.iv-chat__ai')?.textContent).toBe('Mes réponses sont informatives.')
  })

  it('keeps the assistant’s own name for a profile no frame names (an administrator)', async () => {
    const host = await office()
    expect(host.querySelector('.iv-chat__role')?.textContent).toBe('Assistante 1vest')
  })

  it('puts the copilot’s view in the thread, after its answer, with no close', async () => {
    replies[`POST /copilote/conversations`] = [{ status: 201, body: { id: ID } }]
    replies[`POST /copilote/conversations/:id/turns`] = [{ stream: ANSWER }]
    const host = await office('compliance')
    expect(host.querySelector('.iv-chat__role')?.textContent).toBe('Copilote conformité')
    await ask(host, 'Une vue')
    const view = host.querySelector('.iv-chat__log > section.iv-view.iv-chat__view')
    expect(view?.textContent).toContain('Vos principales expositions')
    expect(view?.previousElementSibling?.classList.contains('iv-bubble--ai')).toBe(true)
    expect(view?.querySelector('[aria-label="Fermer la vue"]')).toBeNull()
  })

  it('on a phone: the chat full screen, the view in the thread, the list in a sheet', async () => {
    vi.stubGlobal('matchMedia', (query: string) => ({
      matches: query === '(max-width: 839px)',
      addEventListener: () => {},
      removeEventListener: () => {},
    }))
    const now = new Date().toISOString()
    const mine = [{ id: OTHER, channel: 'chat', title: 'Ma VL', createdAt: now, lastAt: now }]
    // Read at the page's start and again after the answer.
    replies[`GET /assistante/conversations`] = [{ body: mine }, { body: mine }]
    replies[`POST /assistante/conversations`] = [{ status: 201, body: { id: ID } }]
    replies[`POST /assistante/conversations/:id/turns`] = [{ stream: ANSWER }]
    const { host } = await mount()
    expect(host.querySelector('.asst-side')).toBeNull()
    expect(host.querySelector('.iv-chat--page .iv-chat__title')?.tagName).toBe('H1')
    await ask(host, 'Une vue')
    const view = host.querySelector('.iv-chat__log > section.iv-chat__view')
    expect(view?.querySelector('[aria-label="Fermer la vue"]')).not.toBeNull()
    await act(async () =>
      host.querySelector<HTMLButtonElement>('[aria-label="Vos conversations"]')?.click(),
    )
    const sheet = document.querySelector('.iv-sheet--full[role="dialog"]')
    expect(sheet?.querySelector('h2')?.textContent).toBe('Vos conversations')
    expect(sheet?.querySelector('nav.iv-convs--bare .iv-convs__t')?.textContent).toBe('Ma VL')
    expect(sheet?.querySelector('.iv-sheet__foot button')?.textContent).toBe(
      'Nouvelle conversation',
    )
    // The view closes, in the thread.
    await act(async () =>
      host.querySelector<HTMLButtonElement>('.iv-chat__view [aria-label="Fermer la vue"]')?.click(),
    )
    expect(host.querySelector('.iv-chat__view')).toBeNull()
  })

  it('on a phone, a delete in the sheet keeps it open with its toast; a row it opens closes it', async () => {
    vi.stubGlobal('matchMedia', (query: string) => ({
      matches: query === '(max-width: 839px)',
      addEventListener: () => {},
      removeEventListener: () => {},
    }))
    const now = new Date().toISOString()
    const mine = [
      { id: ID, channel: 'chat', title: 'Ma VL', createdAt: now, lastAt: now },
      { id: OTHER, channel: 'chat', title: 'Mes parts', createdAt: now, lastAt: now },
    ]
    const left = mine.slice(1)
    // Read at the start, then at each address: the deleted one is gone from core.
    replies[`GET /assistante/conversations`] = [{ body: mine }, { body: left }, { body: left }]
    replies[`GET /assistante/conversations/:id`] = [{ body: { messages: [] } }]
    replies[`DELETE /assistante/conversations/:id`] = [{ body: { deleted: true } }]
    const host = document.createElement('div')
    host.className = 'iv-app'
    document.body.append(host)
    root = createRoot(host)
    const page = (openId?: string) => (
      <AssistantProvider audience="investor" locale="fr" name="Camille Vasseur">
        <AssistantPage openId={openId} />
      </AssistantProvider>
    )
    await act(async () => root?.render(page(ID)))
    await settle()
    await act(async () =>
      host.querySelector<HTMLButtonElement>('[aria-label="Vos conversations"]')?.click(),
    )
    const sheet = () => document.querySelector('.iv-sheet--full[role="dialog"]')
    expect(sheet()?.querySelector('[aria-current="page"]')?.textContent).toContain('Ma VL')
    await act(async () =>
      sheet()
        ?.querySelector<HTMLButtonElement>('[aria-label="Supprimer la conversation « Ma VL »"]')
        ?.click(),
    )
    const confirm = [...document.querySelectorAll('[role="alertdialog"] button')].find(
      (b) => b.textContent === 'Supprimer',
    ) as HTMLButtonElement | undefined
    await act(async () => confirm?.click())
    await settle()
    expect(nav.replace).toHaveBeenCalledWith('/assistante')
    // The address no longer names it: the sheet stays, with its toast.
    await act(async () => root?.render(page()))
    await settle()
    expect(sheet()?.querySelector('.iv-convs__t')?.textContent).toBe('Mes parts')
    expect(document.querySelector('.iv-toast')?.textContent).toBe('Conversation supprimée')
    // A row of the list opens its conversation by the address: the sheet closes.
    await act(async () => root?.render(page(OTHER)))
    await settle()
    expect(sheet()).toBeNull()
  })

  it('on the adviser’s phone: the view in the thread, with no close (D2 draws none)', async () => {
    vi.stubGlobal('matchMedia', (query: string) => ({
      matches: query === '(max-width: 839px)',
      addEventListener: () => {},
      removeEventListener: () => {},
    }))
    replies[`POST /assistante/conversations`] = [{ status: 201, body: { id: ID } }]
    replies[`POST /assistante/conversations/:id/turns`] = [{ stream: ANSWER }]
    const { host } = await mount('assistant', 'partner')
    await ask(host, 'Une vue')
    const view = host.querySelector('.iv-chat__log > section.iv-chat__view')
    expect(view?.textContent).toContain('Vos principales expositions')
    expect(view?.querySelector('[aria-label="Fermer la vue"]')).toBeNull()
    expect(host.querySelector('.asst-side')).toBeNull()
  })

  it('writes each row’s hour or date by its day, and « · vidéo » for a video session', () => {
    const now = new Date('2026-11-25T10:00:00Z')
    const c = (id: string, lastAt: string, channel: 'chat' | 'video' = 'chat') => ({
      id,
      channel,
      title: id,
      createdAt: lastAt,
      lastAt,
    })
    const groups = groupsOf(
      [
        c('a', '2026-11-25T08:41:00Z'),
        c('b', '2026-11-24T16:12:00Z', 'video'),
        c('c', '2026-11-21T09:00:00Z'),
        c('d', '2026-11-01T09:00:00Z'),
      ],
      '/copilote',
      'fr',
      now,
    )
    expect(groups.map((g) => [g.heading, g.rows.map((r) => r.when)])).toEqual([
      ['Aujourd’hui', ['09:41']],
      ['Hier', ['17:12 · vidéo']],
      ['Cette semaine', ['21/11']],
      ['Plus ancien', ['01/11/2026']],
    ])
    expect(groups[0]?.rows[0]?.href).toBe('/copilote?conversation=a')
  })

  it('ends a dictation listening when the cap arrives, once', async () => {
    const onCancel = vi.fn()
    probeCancel.current = onCancel
    const host = document.createElement('div')
    document.body.append(host)
    root = createRoot(host)
    await act(async () => root?.render(<Probe capped={false} listening />))
    expect(onCancel).not.toHaveBeenCalled()
    await act(async () => root?.render(<Probe capped listening />))
    await act(async () => root?.render(<Probe capped listening />))
    expect(onCancel).toHaveBeenCalledTimes(1)
  })

  it('makes one list of an answer’s items, between its paragraphs', () => {
    const blocks = paragraphsOf({
      id: 'm',
      role: 'assistant',
      parts: [{ type: 'text', text: 'Trois dossiers :\n- Camille\n- Hugo\n- Inès\n\nVoilà.' }],
    })
    const kinds = blocks.map((b) =>
      typeof b === 'object' && b !== null && 'list' in b ? `list:${b.list.length}` : 'p',
    )
    expect(kinds).toEqual(['p', 'list:3', 'p'])
  })
})

describe('what an answer offers next (#447, #448)', () => {
  const turn = (extra: unknown[]) =>
    sse([
      { type: 'start' },
      { type: 'text-start', id: 't' },
      { type: 'text-delta', id: 't', delta: 'Votre souscription attend votre signature.' },
      { type: 'text-end', id: 't' },
      ...extra,
      { type: 'finish' },
    ])
  const tool = (id: string, toolName: string, output: unknown) => [
    { type: 'tool-input-available', toolCallId: id, toolName, input: {} },
    { type: 'tool-output-available', toolCallId: id, output },
  ]

  it('draws « Ouvrir … » for a screen core checked, and nothing for a refusal or an unbuilt one', async () => {
    replies[`POST /assistante/conversations`] = [{ status: 201, body: { id: ID } }]
    replies[`POST /assistante/conversations/:id/turns`] = [
      {
        stream: turn([
          ...tool('o1', 'open_screen', { screen: 'subscription', id: OTHER, filter: null }),
          ...tool('o2', 'open_screen', { error: 'not_found', note: 'No.' }),
          ...tool('o3', 'open_screen', { screen: 'look_through', id: null, filter: null }),
        ]),
      },
    ]
    const { host } = await mount()
    await ask(host, 'Où en est ma souscription ?')
    const links = [...host.querySelectorAll<HTMLAnchorElement>('.iv-bubble__actions a')]
    expect(links.map((l) => [l.textContent, l.getAttribute('href')])).toEqual([
      ['Ouvrir la souscription', `/souscriptions/${OTHER}`],
    ])
  })

  it('draws PAR-70’s state 5: « Ouvrir le dossier » and the pack’s dated sources', async () => {
    const FUND = '1c7e3d5f-2e3b-4d4c-8f9a-8b7c6d5e4f3a'
    replies[`POST /assistante/conversations`] = [{ status: 201, body: { id: ID } }]
    replies[`POST /assistante/conversations/:id/turns`] = [
      {
        stream: turn(
          tool('p1', 'prepare_meeting_pack', {
            screen: 'meeting_pack',
            id: OTHER,
            for: { kind: 'client', id: ID, name: 'Camille Vasseur' },
            assembly: 'done',
            sections: ['portfolio', 'look_through', 'fund_life', 'file', 'next_steps'],
            sources: {
              positionsAt: '2026-11-13',
              reports: [{ fund: 'VCE 3', fundId: FUND, date: '2026-06-30' }],
              fileApprovedOn: '2026-03-12',
            },
          }),
        ),
      },
    ]
    const { host } = await mount('assistant', 'partner')
    await ask(host, 'Prépare mon rendez-vous avec Camille Vasseur.')
    const links = [...host.querySelectorAll<HTMLAnchorElement>('.iv-bubble__actions a')]
    expect(links.map((l) => [l.textContent, l.getAttribute('href')])).toEqual([
      ['Ouvrir le dossier', `/rendez-vous/${OTHER}`],
    ])
    expect([...host.querySelectorAll('.iv-source')].map((a) => a.textContent)).toEqual([
      'Positions au 13/11/2026',
      'Rapport VCE 3 au 30/06/2026',
      'Dossier validé le 12/03/2026',
    ])
    expect(
      [...host.querySelectorAll<HTMLAnchorElement>('.iv-source')].map((a) =>
        a.getAttribute('href'),
      ),
    ).toEqual([`/clients/${ID}`, `/fonds/${FUND}`, `/clients/${ID}`])
  })

  it('offers the adviser the questions that follow, under « Pour continuer » (D2 v156)', async () => {
    replies[`POST /assistante/conversations`] = [{ status: 201, body: { id: ID } }]
    replies[`POST /assistante/conversations/:id/turns`] = [
      {
        stream: turn(
          tool('f1', 'suggest_follow_ups', { questions: ['Quand signer ?', 'Quels documents ?'] }),
        ),
      },
    ]
    const { host } = await mount('assistant', 'partner')
    await ask(host, 'Où en est ma souscription ?')
    const group = host.querySelector('.iv-suggest[role="group"]')
    expect(group?.getAttribute('aria-label')).toBe('Pour continuer')
    expect(group?.querySelector('.iv-suggest__title')?.textContent).toBe('Pour continuer')
    expect([...(group?.querySelectorAll('button') ?? [])].map((b) => b.textContent)).toEqual([
      'Quand signer ?',
      'Quels documents ?',
    ])
    replies[`POST /assistante/conversations/:id/turns`] = [{ stream: turn([]) }]
    await act(async () => group?.querySelector<HTMLButtonElement>('button')?.click())
    await settle()
    expect(calls.filter((c) => c.url.endsWith('/turns')).at(-1)?.body).toEqual({
      text: 'Quand signer ?',
      locale: 'fr',
    })
    // The next answer suggests nothing: none under it (D2 `PAR-70-conversations`).
    expect(host.querySelector('.iv-suggest')).toBeNull()
  })

  it.each([
    ['investor', 'D1 v241 `Assistant`', 'assistant', true],
    ['backoffice', 'D3 v152 `BO-47-vue`', 'copilot', false],
  ] as const)(
    'offers the %s the questions that follow, under « Pour continuer » (%s)',
    async (audience, _frame, page, caption) => {
      replies[`POST /assistante/conversations`] = [{ status: 201, body: { id: ID } }]
      replies[`POST /copilote/conversations`] = [{ status: 201, body: { id: ID } }]
      const stream = turn(tool('f1', 'suggest_follow_ups', { questions: ['Quand signer ?'] }))
      replies[`POST /assistante/conversations/:id/turns`] = [{ stream }]
      replies[`POST /copilote/conversations/:id/turns`] = [{ stream }]
      const { host } = await mount(page, audience)
      await ask(host, 'Où en est ma souscription ?')
      const group = host.querySelector('.iv-suggest[role="group"]')
      expect(group?.getAttribute('aria-label')).toBe('Pour continuer')
      // D3 names the group without drawing its caption.
      expect(Boolean(group?.querySelector('.iv-suggest__title'))).toBe(caption)
      expect([...host.querySelectorAll('.iv-suggest button')].map((b) => b.textContent)).toEqual([
        'Quand signer ?',
      ])
    },
  )

  it('keeps the investor’s welcome suggestions, without a caption (D1 v241)', async () => {
    const { host } = await mount()
    expect(host.querySelector('.iv-suggest[role="group"]')).toBeNull()
    expect(host.querySelector('.iv-suggest__title')).toBeNull()
    expect([...host.querySelectorAll('.iv-suggest button')].map((b) => b.textContent)).toEqual([
      'Où en est ma souscription ?',
      'Que dit le dernier rapport de ce fonds ?',
      'Qu’est-ce qu’une valeur liquidative ?',
    ])
  })

  it('offers a view’s actions only for a whole answer of a conversation core holds', () => {
    const exportView = vi.fn(async () => true)
    const pinView = vi.fn(async () => true)
    const unpinView = vi.fn(async () => true)
    const a = (conversationId: string | null, audience = 'investor') =>
      ({
        conversationId,
        audience,
        views: {
          c2: { pinId: PIN, notice: 'unpin_failed', max: 12 },
          'c3#0': { notice: 'max_pins', max: 12 },
          'c3#1': { pinId: PIN },
        },
        exportView,
        pinView,
        unpinView,
      }) as never
    const chart = { type: 'bar_chart', title: null, source: {}, data: {} }
    const one = { id: 'c2', title: 'Vue', components: [chart] } as never
    expect(viewActionsOf(a(ID), one, false)).toEqual({})
    expect(viewActionsOf(a(null), one, true)).toEqual({})
    const actions = viewActionsOf(a(ID), one, true)
    expect([actions.pinned, actions.notice, actions.max, actions.manage?.href]).toEqual([
      true,
      'unpin_failed',
      12,
      '/#vues-epinglees',
    ])
    expect(actions.chartPin).toBe(undefined)
    actions.onExport?.()
    actions.onPin?.()
    actions.onUnpin?.()
    expect([exportView, pinView, unpinView].map((f) => f.mock.calls)).toEqual([
      [['c2']],
      [['c2']],
      [['c2']],
    ])
    // A view of several charts pins each chart by its place; its foot only exports (D0 v144).
    const several = viewActionsOf(
      a(ID),
      { id: 'c3', title: 'Vue', components: [chart, chart] } as never,
      true,
    )
    expect([several.onPin === undefined, several.pinned, several.onExport !== undefined]).toEqual([
      true,
      undefined,
      true,
    ])
    const [capped, held] = [several.chartPin?.(0), several.chartPin?.(1)]
    expect([capped?.pinned, capped?.max, held?.pinned, held?.max]).toEqual([
      false,
      12,
      true,
      undefined,
    ])
    capped?.onPin?.()
    held?.onUnpin?.()
    expect([pinView.mock.calls.at(-1), unpinView.mock.calls.at(-1)]).toEqual([
      ['c3', 0],
      ['c3', 1],
    ])
    // The home full for one chart is full for every chart of the view not pinned (D0 v144).
    const three = viewActionsOf(
      a(ID),
      { id: 'c3', title: 'Vue', components: [chart, chart, chart] } as never,
      true,
    )
    expect([0, 1, 2].map((i) => three.chartPin?.(i)?.max)).toEqual([12, undefined, 12])
    // A view of several with no chart is pinned whole, from its foot.
    const table = { ...chart, type: 'data_table' }
    const tables = viewActionsOf(
      a(ID),
      { id: 'c2', title: 'Vue', components: [table, table] } as never,
      true,
    )
    expect([tables.chartPin, tables.pinned, tables.onPin !== undefined]).toEqual([
      undefined,
      true,
      true,
    ])
    // The back office prints and pins nothing (D3 `BO-47-vue`).
    const office = viewActionsOf(a(ID, 'backoffice'), one, true)
    expect(Object.keys(office).sort()).toEqual(['exporting', 'notice', 'onExport'])
  })

  it('saves nothing when core refuses the PDF', async () => {
    replies[`POST /assistante/conversations`] = [{ status: 201, body: { id: ID } }]
    replies[`POST /assistante/conversations/:id/turns`] = [{ stream: ANSWER }]
    replies[`POST /assistante/vues/pdf`] = [{ status: 404, body: { error: 'not_found' } }]
    const { host } = await mount()
    await ask(host, 'Une vue')
    vi.stubGlobal(
      'URL',
      Object.assign(URL, { createObjectURL: () => 'blob:pdf', revokeObjectURL: () => {} }),
    )
    const click = vi.spyOn(HTMLAnchorElement.prototype, 'click').mockImplementation(() => {})
    const exportButton = [
      ...host.querySelectorAll('.iv-split__col--view .iv-view__foot button'),
    ].find((b) => b.textContent === 'Exporter en PDF') as HTMLButtonElement
    await act(async () => exportButton.click())
    await settle()
    const asked = calls.filter((c) => c.url === '/assistante/vues/pdf').length
    const saved = click.mock.calls.length
    click.mockRestore()
    expect([asked, saved]).toEqual([1, 0])
  })

  it('exports the view as the PDF core made, under its name', async () => {
    replies[`POST /assistante/conversations`] = [{ status: 201, body: { id: ID } }]
    replies[`POST /assistante/conversations/:id/turns`] = [{ stream: ANSWER }]
    const { host } = await mount()
    await ask(host, 'Une vue')
    const fetchJson = globalThis.fetch
    vi.stubGlobal('fetch', async (url: string, init: RequestInit = {}) => {
      if (url !== '/assistante/vues/pdf') return fetchJson(url, init)
      calls.push({ method: 'POST', url, body: JSON.parse(String(init.body)) })
      return new Response(new Uint8Array([37, 80, 68, 70]), {
        headers: {
          'content-type': 'application/pdf',
          'content-disposition': 'inline; filename="onevest-vue-expositions-2026-12-01.pdf"',
        },
      })
    })
    const made: string[] = []
    vi.stubGlobal(
      'URL',
      Object.assign(URL, { createObjectURL: () => 'blob:pdf', revokeObjectURL: () => {} }),
    )
    const click = vi.spyOn(HTMLAnchorElement.prototype, 'click').mockImplementation(function (
      this: HTMLAnchorElement,
    ) {
      made.push(`${this.download} ${this.href}`)
    })
    const exportButton = [
      ...host.querySelectorAll('.iv-split__col--view .iv-view__foot button'),
    ].find((b) => b.textContent === 'Exporter en PDF') as HTMLButtonElement
    // A second click while the first is under way asks nothing more.
    await act(async () => {
      exportButton.click()
      exportButton.click()
    })
    await settle()
    click.mockRestore()
    expect(calls.filter((c) => c.url === '/assistante/vues/pdf')).toHaveLength(1)
    expect(calls.find((c) => c.url === '/assistante/vues/pdf')?.body).toEqual({
      conversationId: ID,
      toolCallId: 'c2',
      locale: 'fr',
    })
    expect(made).toEqual(['onevest-vue-expositions-2026-12-01.pdf blob:pdf'])
  })

  it('gives the copilot’s view « Exporter en PDF » only: D3 pins nothing', async () => {
    nav.path = '/copilote'
    replies[`POST /copilote/conversations`] = [{ status: 201, body: { id: ID } }]
    replies[`POST /copilote/conversations/:id/turns`] = [{ stream: ANSWER }]
    const host = document.createElement('div')
    host.className = 'iv-app'
    document.body.append(host)
    root = createRoot(host)
    await act(async () =>
      root?.render(
        <AssistantProvider audience="backoffice" locale="fr" name="Sarah B.">
          <CopilotPage />
        </AssistantProvider>,
      ),
    )
    await settle()
    await ask(host, 'Une vue')
    expect(
      [...host.querySelectorAll('.iv-chat__view .iv-view__foot button')].map((b) => b.textContent),
    ).toEqual(['Exporter en PDF'])
  })
})

describe('a view pinned to the home, and its PDF (D0 v108, #491, #492)', () => {
  /** The view beside the investor's conversation, once its answer is whole. */
  const side = async (audience: 'investor' | 'partner' = 'investor', stream = ANSWER) => {
    replies[`POST /assistante/conversations`] = [{ status: 201, body: { id: ID } }]
    replies[`POST /assistante/conversations/:id/turns`] = [{ stream }]
    const { host } = await mount('assistant', audience)
    await ask(host, 'Une vue')
    const foot = () =>
      host.querySelector(':is(.iv-split__col--view, .asst-side) .iv-view__foot') as HTMLElement
    const button = (label: string) =>
      [...foot().querySelectorAll('button')].find((b) => b.textContent === label) as
        | HTMLButtonElement
        | undefined
    const labels = () => [...foot().querySelectorAll('button')].map((b) => b.textContent)
    const press = async (label: string) => {
      await act(async () => button(label)?.click())
      await settle()
    }
    return { host, foot, button, labels, press }
  }

  it('puts the investor’s view beside the chat at 50/50, the handle between, the list under both', async () => {
    const { host } = await side()
    const split = host.querySelector<HTMLElement>('.asst-split.iv-split')
    expect(split?.style.getPropertyValue('--iv-split')).toBe('50%')
    expect(split?.querySelector('.iv-split__col--conv .iv-chat')).not.toBeNull()
    expect(split?.querySelector('.iv-split__col--view .iv-view')).not.toBeNull()
    const handle = split?.querySelector<HTMLElement>('[role="separator"]')
    expect(handle?.getAttribute('aria-valuenow')).toBe('50')
    // « Vos conversations » leaves the side for under both columns (6.190).
    expect(host.querySelector('.asst-side')).toBeNull()
    expect(Boolean(split?.querySelector('nav.iv-convs'))).toBe(false)
    expect(Boolean(host.querySelector('.asst-split ~ nav.iv-convs'))).toBe(true)
    await act(async () => {
      handle?.dispatchEvent(new KeyboardEvent('keydown', { key: 'ArrowRight', bubbles: true }))
    })
    expect(sessionStorage.getItem(`iv-split:${ID}`)).toBe('55')
    // A new conversation starts at 50/50 again.
    await act(async () => newRef.current?.())
    await settle()
    expect(host.querySelector('[role="separator"]')).toBeNull()
  })

  it('opens the writing at the width the call kept for the conversation, a new one at 50/50', async () => {
    sessionStorage.setItem(`iv-split:${ID}`, '45')
    const { host } = await side()
    const value = () => host.querySelector('[role="separator"]')?.getAttribute('aria-valuenow')
    expect(value()).toBe('45')
    await act(async () => newRef.current?.())
    await settle()
    const other = '1a2b3c4d-5e6f-4a7b-8c9d-0e1f2a3b4c5d'
    replies[`POST /assistante/conversations`] = [{ status: 201, body: { id: other } }]
    replies[`POST /assistante/conversations/${other}/turns`] = [{ stream: ANSWER }]
    await ask(host, 'Une autre vue')
    expect(value()).toBe('50')
  })

  it('keeps the conversation, not remounted, as the view shows and closes; closed, it stays so', async () => {
    replies[`POST /assistante/conversations`] = [{ status: 201, body: { id: ID } }]
    replies[`POST /assistante/conversations/:id/turns`] = [{ stream: ANSWER }]
    const { host } = await mount('assistant', 'investor')
    const chat = host.querySelector('.asst-chat .iv-chat')
    expect(chat).not.toBeNull()
    await ask(host, 'Une vue')
    expect(host.querySelector('[role="separator"]')).not.toBeNull()
    expect(host.querySelector('.asst-chat .iv-chat') === chat).toBe(true)
    const close = host.querySelector<HTMLButtonElement>(
      '.iv-split__col--view button[aria-label="Fermer la vue"]',
    )
    await act(async () => close?.click())
    await settle()
    // The chat and its side again, the list in it; the same chat.
    expect(host.querySelector('[role="separator"]')).toBeNull()
    expect(host.querySelector('.iv-split')).toBeNull()
    expect(host.querySelector('.asst-cols .asst-side nav.iv-convs')).not.toBeNull()
    expect(host.querySelector('.iv-view')).toBeNull()
    expect(host.querySelector('.asst-chat .iv-chat') === chat).toBe(true)
    // Kept for the conversation, so that the call does not show it again.
    expect(sessionStorage.getItem(`iv-view-closed:${ID}`)).toBe('c2')
  })

  it('lets the view wrap beside the chat on a desktop too narrow for both', async () => {
    vi.spyOn(HTMLElement.prototype, 'getBoundingClientRect').mockImplementation(function (
      this: HTMLElement,
    ) {
      const width = this.matches('.iv-split, .asst-cols') ? 700 : 0
      return { width, left: 0, right: width, top: 0, bottom: 0, height: 0, x: 0, y: 0 } as DOMRect
    })
    const { host } = await side()
    expect(host.querySelector('[role="separator"]')).toBeNull()
    expect(host.querySelector('.iv-split')).toBeNull()
    expect(host.querySelector('.asst-cols .asst-side .iv-view')).not.toBeNull()
    expect(host.querySelector('.asst-cols .asst-side nav.iv-convs')).not.toBeNull()
  })

  it('keeps the adviser’s drawn columns, with no handle (PAR-70)', async () => {
    const { host } = await side('partner')
    expect(host.querySelector('[role="separator"]')).toBeNull()
    expect(host.querySelector('.asst-side .iv-view')).not.toBeNull()
  })

  it('pins the view through core, marks it, and unpins it', async () => {
    const { foot, labels, press } = await side()
    replies[`POST /assistante/vues/pins`] = [{ status: 201, body: { id: PIN } }]
    await press('Épingler à l’accueil')
    expect(
      calls.find((c) => c.url === '/assistante/vues/pins' && c.method === 'POST')?.body,
    ).toEqual({ conversationId: ID, toolCallId: 'c2', locale: 'fr' })
    expect(foot().querySelector('.iv-view__pinned')?.textContent).toBe('Épinglée à l’accueil')
    expect(labels()).toEqual(['Retirer', 'Exporter en PDF'])
    // The investor's portal draws no toast (D1 v241).
    expect(document.querySelector('.iv-toast')).toBeNull()
    await press('Retirer')
    expect(
      calls.some((c) => c.method === 'DELETE' && c.url === `/assistante/vues/pins/${PIN}`),
    ).toBe(true)
    expect(labels()).toEqual(['Épingler à l’accueil', 'Exporter en PDF'])
    expect(foot().querySelector('.iv-view__msg')).toBeNull()
  })

  it('knows a view core already holds as pinned, from its list (#491)', async () => {
    // The titles alone: the chat asks only which views are pinned (#510).
    replies[`GET /assistante/vues/pins?locale=fr&fill=false`] = [
      {
        body: {
          items: [
            { id: PIN, conversationId: ID, toolCallId: 'c2' },
            { id: 'other', conversationId: 'another', toolCallId: 'c2' },
          ],
        },
      },
    ]
    const { labels, press } = await side()
    expect(labels()).toEqual(['Retirer', 'Exporter en PDF'])
    // Its own pin, not another conversation's of the same call.
    await press('Retirer')
    expect(calls.filter((c) => c.method === 'DELETE').map((c) => c.url)).toEqual([
      `/assistante/vues/pins/${PIN}`,
    ])
  })

  it('pins one chart of a view of several, by its place, and knows which one is held', async () => {
    // Two charts: the answer's bar chart, after a donut (D0 v144).
    const donut = {
      type: 'donut',
      title: 'Par fonds',
      source: { tool: 'get_portfolio', dataset: 'value_by_fund' },
      data: { kind: 'series', unit: 'EUR', items: [{ label: 'VCE 3', value: 10 }] },
    }
    const two = ANSWER.replace('"components":[{', `"components":[${JSON.stringify(donut)},{`)
    // Core holds the second chart's pin, not the first's nor the whole view's.
    replies[`GET /assistante/vues/pins?locale=fr&fill=false`] = [
      { body: { items: [{ id: PIN, conversationId: ID, toolCallId: 'c2', component: 1 }] } },
    ]
    const { host, labels } = await side('investor', two)
    expect(labels()).toEqual(['Exporter en PDF'])
    const pins = () =>
      [...host.querySelectorAll('.asst-side .iv-chart__pin')].map((p) => p.textContent)
    expect(pins()).toEqual([
      'Épingler « Par fonds » à l’accueil',
      'Épinglé à l’accueilRetirer « Vos principales expositions » de l’accueil',
    ])
    replies[`POST /assistante/vues/pins`] = [{ status: 201, body: { id: 'p0' } }]
    const first = host.querySelector<HTMLButtonElement>('.asst-side .iv-chart__pin button')
    await act(async () => first?.click())
    await settle()
    const posted = calls.find((c) => c.method === 'POST' && c.url === '/assistante/vues/pins')
    expect(posted?.body).toEqual({
      conversationId: ID,
      toolCallId: 'c2',
      component: 0,
      locale: 'fr',
    })
    expect(pins()[0]).toBe('Épinglé à l’accueilRetirer « Par fonds » de l’accueil')
  })

  it('says the home full under each chart before any click, then not once one is removed', async () => {
    const donut = {
      type: 'donut',
      title: 'Par fonds',
      source: { tool: 'get_portfolio', dataset: 'value_by_fund' },
      data: { kind: 'series', unit: 'EUR', items: [{ label: 'VCE 3', value: 10 }] },
    }
    const two = ANSWER.replace('"components":[{', `"components":[${JSON.stringify(donut)},{`)
    const others = Array.from({ length: 11 }, (_, i) => ({
      id: `p${i}`,
      conversationId: 'another',
      toolCallId: 'x',
    }))
    replies[`GET /assistante/vues/pins?locale=fr&fill=false`] = [
      {
        body: {
          items: [...others, { id: PIN, conversationId: ID, toolCallId: 'c2', component: 1 }],
          max: 12,
        },
      },
    ]
    const { host } = await side('investor', two)
    const first = () => host.querySelector<HTMLButtonElement>('.asst-side .iv-chart__pin button')
    expect(first()?.getAttribute('aria-disabled')).toBe('true')
    expect(host.querySelector('.asst-side .iv-chart__capnote')?.textContent).toBe(
      'Vous avez déjà épinglé 12 vues, le maximum. Retirez-en une à l’accueil pour épingler celle-ci.',
    )
    // The second chart's « Retirer » frees a place: the first can be pinned again.
    replies[`DELETE /assistante/vues/pins/${PIN}`] = [{ status: 200, body: { deleted: true } }]
    const remove = [
      ...host.querySelectorAll<HTMLButtonElement>('.asst-side .iv-chart__pin button'),
    ].at(-1)
    await act(async () => remove?.click())
    await settle()
    expect(first()?.getAttribute('aria-disabled')).toBe(null)
    expect(host.querySelector('.asst-side .iv-chart__capnote')).toBeNull()
  })

  it('lets what the person did win over a list core answers late', async () => {
    let release: () => void = () => {}
    const late = new Promise<void>((r) => {
      release = r
    })
    const base = globalThis.fetch
    vi.stubGlobal('fetch', async (url: string, init: RequestInit = {}) => {
      if (url === '/assistante/vues/pins?locale=fr&fill=false' && !init.method) {
        await late
        return Response.json({ items: [{ id: PIN, conversationId: ID, toolCallId: 'c2' }] })
      }
      return base(url, init)
    })
    const { labels, press } = await side()
    replies[`POST /assistante/vues/pins`] = [{ status: 200, body: { id: PIN } }]
    await press('Épingler à l’accueil')
    await press('Retirer')
    await act(async () => release())
    await settle()
    expect(labels()).toEqual(['Épingler à l’accueil', 'Exporter en PDF'])
  })

  it('drops a pin core answers after the person left the conversation', async () => {
    let release: () => void = () => {}
    const late = new Promise<void>((r) => {
      release = r
    })
    const base = globalThis.fetch
    vi.stubGlobal('fetch', async (url: string, init: RequestInit = {}) => {
      if (url === '/assistante/vues/pins' && init.method === 'POST') {
        await late
        return Response.json({ id: PIN }, { status: 201 })
      }
      return base(url, init)
    })
    const { host, button } = await side('partner')
    await act(async () => button('Épingler à l’accueil')?.click())
    await act(async () => newRef.current?.())
    await act(async () => release())
    await settle()
    expect(document.querySelector('.iv-toast')).toBeNull()
    expect(host.querySelector('.iv-view__msg')).toBeNull()
  })

  it('counts a pin core no longer holds as unpinned, never « still there »', async () => {
    const { foot, labels, press } = await side()
    replies[`POST /assistante/vues/pins`] = [{ status: 201, body: { id: PIN } }]
    await press('Épingler à l’accueil')
    replies[`DELETE /assistante/vues/pins/${PIN}`] = [{ status: 404, body: { error: 'not_found' } }]
    await press('Retirer')
    expect(foot().querySelector('.iv-view__msg')).toBeNull()
    expect(labels()).toEqual(['Épingler à l’accueil', 'Exporter en PDF'])
  })

  it('says the home holds its maximum, with its link; nothing is pinned and the button stays', async () => {
    const { foot, labels, press } = await side()
    replies[`POST /assistante/vues/pins`] = [
      { status: 409, body: { error: 'wrong_status', status: 'max_pins', max: 7 } },
    ]
    await press('Épingler à l’accueil')
    const banner = foot().querySelector('.iv-banner--warning.iv-view__msg')
    expect(banner?.querySelector('b')?.textContent).toBe(
      // Core's maximum, as its 409 gives it (#510).
      'Votre accueil compte déjà 7 vues épinglées, le maximum.',
    )
    expect(banner?.querySelector('a')?.getAttribute('href')).toBe('/#vues-epinglees')
    expect(labels()).toEqual(['Épingler à l’accueil', 'Exporter en PDF'])
  })

  it('says only that the view could not be pinned when core’s 409 names no maximum', async () => {
    const { foot, labels, press } = await side()
    replies[`POST /assistante/vues/pins`] = [
      { status: 409, body: { error: 'wrong_status', status: 'max_pins' } },
    ]
    await press('Épingler à l’accueil')
    expect(foot().querySelector('.iv-view__msg b')?.textContent).toBe(
      'La vue n’a pas pu être épinglée.',
    )
    expect(labels()).toEqual(['Épingler à l’accueil', 'Exporter en PDF'])
  })

  it('takes the pin button away from a view today’s rights no longer fill', async () => {
    const { foot, labels, press } = await side()
    replies[`POST /assistante/vues/pins`] = [
      { status: 400, body: { error: 'invalid', fields: { view: 'view_refused' } } },
    ]
    await press('Épingler à l’accueil')
    expect(foot().querySelector('.iv-view__msg b')?.textContent).toBe(
      'Cette vue ne peut plus être épinglée.',
    )
    expect(labels()).toEqual(['Exporter en PDF'])
    // An export takes the message's place; the refusal stays.
    replies[`POST /assistante/vues/pdf`] = [{ status: 404, body: { error: 'not_found' } }]
    await press('Exporter en PDF')
    expect(labels()).toEqual(['Réessayer'])
  })

  it('lets a failed pin be tried again, and a successful one clear the message', async () => {
    const { foot, labels, press } = await side()
    replies[`POST /assistante/vues/pins`] = [
      { status: 502, body: { error: 'assistant_failed' } },
      { status: 200, body: { id: PIN } },
    ]
    await press('Épingler à l’accueil')
    expect(foot().querySelector('.iv-view__msg b')?.textContent).toBe(
      'La vue n’a pas pu être épinglée.',
    )
    expect(labels()).toEqual(['Épingler à l’accueil', 'Exporter en PDF'])
    await press('Épingler à l’accueil')
    expect(foot().querySelector('.iv-view__msg')).toBeNull()
    expect(labels()).toEqual(['Retirer', 'Exporter en PDF'])
  })

  it('keeps the view pinned when core did not unpin it', async () => {
    const { foot, labels, press } = await side()
    replies[`POST /assistante/vues/pins`] = [{ status: 201, body: { id: PIN } }]
    await press('Épingler à l’accueil')
    replies[`DELETE /assistante/vues/pins/${PIN}`] = [{ status: 502, body: {} }]
    await press('Retirer')
    expect(foot().querySelector('.iv-view__msg b')?.textContent).toBe(
      'La vue n’a pas pu être retirée de l’accueil.',
    )
    expect(foot().querySelector('.iv-view__pinned')).not.toBeNull()
    expect(labels()).toEqual(['Retirer', 'Exporter en PDF'])
  })

  it('tells the adviser her pin in the view’s foot alone, with no toast (D2 v160)', async () => {
    const { foot, press } = await side('partner')
    replies[`POST /assistante/vues/pins`] = [{ status: 201, body: { id: PIN } }]
    await press('Épingler à l’accueil')
    expect(foot().querySelector('.iv-view__pinned')?.textContent).toBe('Épinglée à l’accueil')
    expect(document.querySelector('.iv-toast')).toBeNull()
  })

  it('keeps the export busy while the PDF is prepared, then offers « Réessayer » when it failed', async () => {
    const { foot, labels, press } = await side()
    const timeout = vi.spyOn(AbortSignal, 'timeout')
    let answer: (r: Response) => void = () => {}
    const fetchJson = globalThis.fetch
    vi.stubGlobal('fetch', async (url: string, init: RequestInit = {}) => {
      if (url !== '/assistante/vues/pdf') return fetchJson(url, init)
      calls.push({ method: 'POST', url, body: JSON.parse(String(init.body)) })
      expect(init.signal).toBe(timeout.mock.results.at(-1)?.value)
      return new Promise<Response>((resolve) => {
        answer = resolve
      })
    })
    await press('Exporter en PDF')
    expect(timeout).toHaveBeenCalledWith(60_000)
    timeout.mockRestore()
    expect(labels()).toEqual(['Épingler à l’accueil', 'Préparation du PDF…'])
    expect(foot().querySelector('.iv-view__wait')?.getAttribute('role')).toBe('status')
    await act(async () => answer(Response.json({ error: 'not_found' }, { status: 404 })))
    await settle()
    expect(foot().querySelector('.iv-view__msg b')?.textContent).toBe(
      'Le PDF n’a pas pu être préparé.',
    )
    expect(foot().querySelector('.iv-view__wait')).toBeNull()
    expect(labels()).toEqual(['Épingler à l’accueil', 'Réessayer'])
    await press('Réessayer')
    expect(calls.filter((c) => c.url === '/assistante/vues/pdf')).toHaveLength(2)
  })
})

describe('« Signaler cette réponse » in the thread (#1106, D1 suite v40)', () => {
  it('puts the control on a finished written answer only, and reports it to its conversation', async () => {
    replies[`POST /assistante/conversations`] = [{ status: 201, body: { id: ID } }]
    replies[`POST /assistante/conversations/:id/turns`] = [{ stream: ANSWER }]
    replies[`POST /assistante/conversations/:id/reports`] = [
      { body: { reported: true, created: true } },
    ]
    const { host } = await mount()
    // The welcome has no foot.
    expect(host.querySelector('.iv-bubble__foot')).toBeNull()
    await ask(host, 'Dans quelles sociétés suis-je investi ?')
    const feet = host.querySelectorAll('.iv-bubble--ai .iv-bubble__foot')
    expect(feet).toHaveLength(1)
    const control = feet[0]?.querySelector('button')
    expect(control?.textContent).toBe('Signaler cette réponse')
    await act(async () => control?.click())
    const radios = [
      ...document.querySelectorAll<HTMLInputElement>('.iv-dialog input[type="radio"]'),
    ]
    await act(async () => radios[0]?.click())
    const send = [...document.querySelectorAll('.iv-dialog button')].find(
      (b) => b.textContent === 'Envoyer',
    )
    await act(async () => (send as HTMLButtonElement | undefined)?.click())
    await settle()
    const sent = calls.find((c) => c.url.endsWith('/reports'))
    expect(sent?.url).toBe(`/assistante/conversations/${ID}/reports`)
    const body = sent?.body as { answerHash: string; reason: string }
    expect([/^[0-9a-f]{64}$/.test(body.answerHash), body.reason]).toEqual([true, 'offensive'])
    expect(host.querySelector('.iv-bubble__foot')?.textContent).toBe('Réponse signalée')
    expect(host.querySelector('.iv-bubble__foot button')).toBeNull()
  })

  it('reads « Réponse signalée » back from core, and leaves a spoken answer without a control', async () => {
    replies[`GET /assistante/conversations/:id`] = [
      {
        body: {
          id: ID,
          messages: [
            { id: 'm1', role: 'user', parts: [{ type: 'text', text: 'Première' }] },
            {
              id: 'm2',
              role: 'assistant',
              parts: [{ type: 'text', text: 'Une réponse.' }],
              reported: true,
            },
            {
              id: 'm3',
              role: 'assistant',
              channel: 'video',
              parts: [{ type: 'text', text: 'Une réponse dite.' }],
            },
            {
              id: 'm4',
              role: 'assistant',
              parts: [{ type: 'text', text: 'Une autre réponse.' }],
            },
          ],
        },
      },
    ]
    const { host } = await mount()
    await act(async () => openRef.current?.(ID))
    await settle()
    const feet = [...host.querySelectorAll('.iv-bubble--ai')].map(
      (b) => b.querySelector('.iv-bubble__foot')?.textContent ?? null,
    )
    expect(feet).toEqual(['Réponse signalée', null, 'Signaler cette réponse'])
  })
})
