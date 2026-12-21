// @vitest-environment happy-dom
// Claire during a turn in a portal (D0 v124, #870): the waiting bubble says what she is doing,
// from the tools the stream announces, a step under 1.5 s does not replace the line, the line
// after 30 s; « Envoyer » waits for the answer; after a reload, « Je termine ma réponse… ».

import { act, useEffect } from 'react'
import { createRoot, type Root } from 'react-dom/client'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { CompanionMount } from './chat'
import { CopilotPanel } from './copilot'
import { AssistantPage, CopilotPage } from './pages'
import { AssistantProvider, FOLLOW_EVERY_MS, useAssistant } from './provider'
import { LATE_AFTER_MS, STEP_HOLD_MS, type Step, useTurnLine } from './turn'

declare global {
  var IS_REACT_ACT_ENVIRONMENT: boolean
}
globalThis.IS_REACT_ACT_ENVIRONMENT = true

const nav = vi.hoisted(() => ({ path: '/assistante' }))
vi.mock('next/navigation', () => ({
  usePathname: () => nav.path,
  useRouter: () => ({ push: vi.fn(), replace: vi.fn() }),
}))

const ID = '0b6f2c4e-1d2a-4c3b-9e8f-7a6b5c4d3e2f'
const data = (chunk: unknown) => `data: ${JSON.stringify(chunk)}\n\n`

/** The provider's « Nouvelle », as the history's button calls it. */
const handles: { startNew?: () => void } = {}
function Handles() {
  handles.startNew = useAssistant().startNew
  return null
}

let root: Root | undefined
let gets: Record<string, unknown[]>
beforeEach(() => {
  nav.path = '/assistante'
  gets = {}
  window.sessionStorage.clear()
})
afterEach(() => {
  act(() => root?.unmount())
  root = undefined
  document.body.innerHTML = ''
  vi.unstubAllGlobals()
  vi.useRealTimers()
})

async function settle() {
  for (let i = 0; i < 8; i++) await act(async () => new Promise((r) => setTimeout(r, 0)))
}
const wait = (ms: number) => act(async () => new Promise((r) => setTimeout(r, ms)))

/** A turn's stream, sent in parts: each `next()` sends the next one. */
function gatedTurns(parts: string[]) {
  const encoder = new TextEncoder()
  const gates: (() => void)[] = []
  const stream = new ReadableStream({
    async start(controller) {
      for (const [i, part] of parts.entries()) {
        if (i > 0) await new Promise<void>((r) => gates.push(r))
        controller.enqueue(encoder.encode(part))
      }
      controller.close()
    },
  })
  return {
    stream,
    next: async () => {
      for (let i = 0; i < 20 && gates.length === 0; i++) await settle()
      await act(async () => gates.shift()?.())
      await settle()
    },
  }
}

async function mount(
  stream: ReadableStream | null,
  page: 'assistant' | 'copilot' | 'elsewhere' = 'assistant',
  audience: 'investor' | 'partner' | 'backoffice' = 'investor',
) {
  vi.stubGlobal('fetch', async (url: string, init: RequestInit = {}) => {
    const method = init.method ?? 'GET'
    if (method === 'POST' && url.endsWith('/turns') && stream) {
      return new Response(stream, { headers: { 'content-type': 'text/event-stream' } })
    }
    if (method === 'POST') return Response.json({ id: ID }, { status: 201 })
    const queued = gets[url.replace(ID, ':id')]
    return Response.json(queued?.shift() ?? [])
  })
  const host = document.createElement('div')
  host.className = 'iv-app'
  document.body.append(host)
  root = createRoot(host)
  await act(async () =>
    root?.render(
      <AssistantProvider audience={audience} locale="fr" name="Camille Vasseur">
        {page === 'assistant' ? (
          <AssistantPage />
        ) : page === 'copilot' ? (
          <CopilotPage />
        ) : (
          <p>Portefeuille</p>
        )}
        <CompanionMount />
        <Handles />
      </AssistantProvider>,
    ),
  )
  await settle()
  return host
}

async function ask(host: HTMLElement, text: string) {
  const field = host.querySelector<HTMLInputElement>('.iv-chat__composer input')
  await act(async () => {
    Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, 'value')?.set?.call(field, text)
    field?.dispatchEvent(new Event('input', { bubbles: true }))
  })
  await act(async () => host.querySelector<HTMLFormElement>('.iv-chat__composer')?.requestSubmit())
  await settle()
}

const line = (host: HTMLElement) =>
  host.querySelector('.iv-bubble--turn .iv-bubble__step')?.textContent ?? null
const sendButton = (host: HTMLElement) =>
  host.querySelector<HTMLButtonElement>('.iv-chat__composer button[type="submit"]')

describe('the line of a turn', () => {
  it('follows the tools as the stream announces them, a step held 1.5 s, and ends with the answer', async () => {
    const turn = gatedTurns([
      // As core streams a turn: each step of the model opens with its own chunk.
      data({ type: 'start' }) + data({ type: 'start-step' }),
      data({ type: 'tool-input-start', toolCallId: 'c1', toolName: 'get_portfolio' }),
      data({
        type: 'tool-input-available',
        toolCallId: 'c1',
        toolName: 'get_portfolio',
        input: {},
      }) +
        data({ type: 'tool-output-available', toolCallId: 'c1', output: {} }) +
        data({ type: 'tool-input-start', toolCallId: 'c2', toolName: 'open_screen' }),
      data({ type: 'tool-input-start', toolCallId: 'c3', toolName: 'get_fund' }),
      data({ type: 'tool-input-start', toolCallId: 'c4', toolName: 'search_fund_documents' }),
      data({ type: 'start-step' }) +
        data({ type: 'text-start', id: 't' }) +
        data({ type: 'text-delta', id: 't', delta: 'Environ 22 % de votre portefeuille.' }),
      // Her words written, what comes under them (#895): a step, then the view asked for.
      data({ type: 'text-end', id: 't' }) + data({ type: 'start-step' }),
      data({ type: 'tool-input-start', toolCallId: 'v1', toolName: 'render_view' }),
      `${data({ type: 'finish' })}data: [DONE]\n\n`,
    ])
    const host = await mount(turn.stream)
    await ask(host, 'Quelle part dans la santé ?')
    // Before a tool: her name, then « Je lis votre question… »; « Envoyer » waits.
    expect(line(host)).toBe('Je lis votre question…')
    expect(Boolean(host.querySelector('.iv-bubble--turn .iv-bubble__by'))).toBe(true)
    expect(sendButton(host)?.disabled).toBe(true)
    expect(host.querySelector('.iv-chat__wait')?.id).toBe(
      sendButton(host)?.getAttribute('aria-describedby'),
    )
    expect(host.querySelector('.iv-suggest')).toBeNull()

    await turn.next()
    // Announced, not yet held 1.5 s: the line stays.
    expect(line(host)).toBe('Je lis votre question…')
    await wait(STEP_HOLD_MS + 100)
    expect(line(host)).toBe('Je consulte votre portefeuille…')

    // open_screen has no sentence: the line before it stays.
    await turn.next()
    await wait(STEP_HOLD_MS + 100)
    expect(line(host)).toBe('Je consulte votre portefeuille…')

    // A step shorter than 1.5 s never shows: get_fund, then at once the documents.
    await turn.next()
    await wait(STEP_HOLD_MS / 2)
    await turn.next()
    await wait(STEP_HOLD_MS / 2 + 100)
    expect(line(host)).toBe('Je consulte votre portefeuille…')
    await wait(STEP_HOLD_MS / 2 + 100)
    expect(line(host)).toBe('Je cherche dans les documents des fonds…')

    // Her words: the bubble stays under them, with no name.
    await turn.next()
    await wait(STEP_HOLD_MS + 100)
    expect(host.textContent).toContain('Environ 22 % de votre portefeuille.')
    expect(line(host)).toBe('Je rédige ma réponse…')
    expect(host.querySelector('.iv-bubble--turn .iv-bubble__by')).toBeNull()

    // Her words written: no longer « Je rédige… », then the view's own line.
    await turn.next()
    await wait(STEP_HOLD_MS + 100)
    expect(line(host)).toBe('Je termine ma réponse…')
    await turn.next()
    await wait(STEP_HOLD_MS + 100)
    expect(line(host)).toBe('Je prépare une vue…')

    await turn.next()
    expect(host.querySelector('.iv-bubble--turn')).toBeNull()
    expect(host.querySelector('.iv-chat__wait')).toBeNull()
    expect(sendButton(host)?.disabled).toBe(false)
  }, 20_000)

  it('says « Je termine ma réponse… » after a reload, and the late line past 30 s', async () => {
    window.sessionStorage.setItem(
      'iv-assistant',
      JSON.stringify({
        conversationId: ID,
        companion: { form: 'chat', closed: false, fresh: false },
      }),
    )
    const asked = new Date(Date.now() - LATE_AFTER_MS - 5_000).toISOString()
    const question = {
      id: 'm1',
      role: 'user',
      createdAt: asked,
      parts: [{ type: 'text', text: 'Première' }],
    }
    gets[`/assistante/conversations/:id`] = [{ id: ID, answering: true, messages: [question] }]
    const host = await mount(null)
    expect(line(host)).toBe('Je termine ma réponse…')
    expect(host.querySelector('.iv-bubble--turn .iv-bubble__late')?.textContent).toBe(
      'Cela prend un peu plus de temps que d’habitude.',
    )
    expect(sendButton(host)?.disabled).toBe(true)
  })

  it('draws the same bubble and waiting field in the companion, on another page', async () => {
    nav.path = '/portefeuille'
    window.sessionStorage.setItem(
      'iv-assistant',
      JSON.stringify({
        conversationId: ID,
        companion: { form: 'chat', closed: false, fresh: false },
      }),
    )
    const question = {
      id: 'm1',
      role: 'user',
      createdAt: new Date().toISOString(),
      parts: [{ type: 'text', text: 'Première' }],
    }
    gets[`/assistante/conversations/:id`] = [{ id: ID, answering: true, messages: [question] }]
    const host = await mount(null, 'elsewhere')
    const pane = document.querySelector<HTMLElement>('.iv-chat--float')
    expect(pane === null).toBe(false)
    expect(line(pane as HTMLElement)).toBe('Je termine ma réponse…')
    expect(sendButton(pane as HTMLElement)?.disabled).toBe(true)
    expect(Boolean(pane?.querySelector('.iv-chat__wait'))).toBe(true)
    expect(host.textContent).toContain('Portefeuille')
  })

  it('draws the same bubble and waiting field on the adviser’s page (PAR-70)', async () => {
    const turn = gatedTurns([
      data({ type: 'start' }),
      `${data({ type: 'finish' })}data: [DONE]\n\n`,
    ])
    const host = await mount(turn.stream, 'assistant', 'partner')
    await ask(host, 'Quels clients ont un dossier incomplet ?')
    expect(line(host)).toBe('Je lis votre question…')
    expect(sendButton(host)?.disabled).toBe(true)
    expect(Boolean(host.querySelector('.iv-chat__wait'))).toBe(true)
    await turn.next()
    expect(sendButton(host)?.disabled).toBe(false)
  })

  it('keeps one waiting bubble through the turn, never mounted again', async () => {
    const turn = gatedTurns([
      data({ type: 'start' }),
      data({ type: 'tool-input-start', toolCallId: 'c1', toolName: 'get_portfolio' }),
      data({ type: 'text-start', id: 't' }) +
        data({ type: 'text-delta', id: 't', delta: 'Voilà.' }),
      `${data({ type: 'text-end', id: 't' }) + data({ type: 'finish' })}data: [DONE]\n\n`,
    ])
    const host = await mount(turn.stream)
    await ask(host, 'Quelle part dans la santé ?')
    const first = host.querySelector('.iv-bubble--turn')
    await turn.next()
    expect(host.querySelector('.iv-bubble--turn') === first).toBe(true)
    await turn.next()
    expect(host.querySelector('.iv-bubble--turn') === first).toBe(true)
    await turn.next()
  })

  it('draws the same bubble and waiting field in the back office’s copilot', async () => {
    nav.path = '/copilote'
    const turn = gatedTurns([
      data({ type: 'start' }),
      `${data({ type: 'finish' })}data: [DONE]\n\n`,
    ])
    const host = await mount(turn.stream, 'copilot', 'backoffice')
    await ask(host, 'Quels dossiers attendent ?')
    expect(line(host)).toBe('Je lis votre question…')
    expect(sendButton(host)?.disabled).toBe(true)
    expect(Boolean(host.querySelector('.iv-chat__wait'))).toBe(true)
    await turn.next()
  })
})

describe('a turn after another', () => {
  const kept = () =>
    window.sessionStorage.setItem(
      'iv-assistant',
      JSON.stringify({
        conversationId: ID,
        companion: { form: 'chat', closed: false, fresh: false },
      }),
    )
  const question = (createdAt: string) => ({
    id: 'm1',
    role: 'user',
    createdAt,
    parts: [{ type: 'text', text: 'Première' }],
  })
  const answer = { id: 'm2', role: 'assistant', parts: [{ type: 'text', text: 'Une réponse.' }] }
  const opening = () =>
    gatedTurns([data({ type: 'start' }), `${data({ type: 'finish' })}data: [DONE]\n\n`])

  it('counts 30 s from the last question, not the conversation’s first', async () => {
    kept()
    const old = new Date(Date.now() - 5 * 60_000).toISOString()
    gets[`/assistante/conversations/:id`] = [
      { id: ID, answering: false, messages: [question(old), answer] },
    ]
    const turn = opening()
    const host = await mount(turn.stream)
    await ask(host, 'Deuxième')
    expect(line(host)).toBe('Je lis votre question…')
    expect(host.querySelector('.iv-bubble__late')).toBeNull()
    await turn.next()
  })

  it('reads the next question after « Nouvelle », once a followed turn is left', async () => {
    kept()
    gets[`/assistante/conversations/:id`] = [
      { id: ID, answering: true, messages: [question(new Date().toISOString())] },
    ]
    const turn = opening()
    const host = await mount(turn.stream)
    expect(line(host)).toBe('Je termine ma réponse…')
    await act(async () => handles.startNew?.())
    await settle()
    await ask(host, 'Une autre question')
    expect(line(host)).toBe('Je lis votre question…')
    await turn.next()
  })

  it('reads the next question once the followed answer is kept', async () => {
    kept()
    const asked = new Date().toISOString()
    gets[`/assistante/conversations/:id`] = [
      { id: ID, answering: true, messages: [question(asked)] },
      { id: ID, answering: false, messages: [question(asked), answer] },
    ]
    const turn = opening()
    const host = await mount(turn.stream)
    expect(line(host)).toBe('Je termine ma réponse…')
    await wait(FOLLOW_EVERY_MS + 100)
    await settle()
    expect(host.textContent).toContain('Une réponse.')
    await ask(host, 'Deuxième')
    expect(line(host)).toBe('Je lis votre question…')
    await turn.next()
  })
})

describe('the copilot beside a file (BO-46) during a turn', () => {
  it('draws the same bubble and waiting field', async () => {
    const FILE = 'aaaaaaaa-1d2a-4c3b-9e8f-7a6b5c4d3e2f'
    window.sessionStorage.setItem(
      `iv-copilot:${FILE}`,
      JSON.stringify({ conversationId: ID, companion: { form: 'chat', closed: false } }),
    )
    const question = {
      id: 'm1',
      role: 'user',
      createdAt: new Date().toISOString(),
      parts: [{ type: 'text', text: 'Que manque-t-il au dossier ?' }],
    }
    gets[`/copilote/conversations/:id`] = [{ id: ID, answering: true, messages: [question] }]
    vi.stubGlobal('fetch', async (url: string) =>
      Response.json(gets[url.replace(ID, ':id')]?.shift() ?? []),
    )
    const host = document.createElement('div')
    document.body.append(host)
    root = createRoot(host)
    await act(async () =>
      root?.render(
        <AssistantProvider audience="backoffice" locale="fr" name="Isabelle Kerjean">
          <CopilotPanel
            fileId={FILE}
            onClose={() => undefined}
            drafts={{ dismiss: async () => 'done', states: async () => ({}) }}
          />
        </AssistantProvider>,
      ),
    )
    await settle()
    expect(line(host)).toBe('Je termine ma réponse…')
    expect(host.querySelector('.iv-bubble--turn .iv-bubble__late')).toBeNull()
    expect(sendButton(host)?.disabled).toBe(true)
    expect(Boolean(host.querySelector('.iv-chat__wait'))).toBe(true)
  })
})

function Probe({
  step,
  since,
  out,
}: {
  step: Step | null
  since: number | null
  out: { step?: Step | null; late?: boolean }
}) {
  const shown = useTurnLine(step, since)
  useEffect(() => {
    out.step = shown.step
    out.late = shown.late
  })
  return null
}

describe('useTurnLine', () => {
  it('shows a turn’s first step at once, a later one after 1.5 s, the late line at 30 s', async () => {
    vi.useFakeTimers({ toFake: ['setTimeout', 'clearTimeout', 'Date'] })
    const host = document.createElement('div')
    root = createRoot(host)
    const out: { step?: Step | null; late?: boolean } = {}
    const since = Date.now()
    const render = (step: Step | null) =>
      act(() => root?.render(<Probe step={step} since={since} out={out} />))
    render('reading')
    expect(out).toEqual({ step: 'reading', late: false })
    render('portfolio')
    act(() => vi.advanceTimersByTime(STEP_HOLD_MS - 1))
    expect(out.step).toBe('reading')
    act(() => vi.advanceTimersByTime(1))
    expect(out.step).toBe('portfolio')
    act(() => vi.advanceTimersByTime(LATE_AFTER_MS - STEP_HOLD_MS - 1))
    expect(out.late).toBe(false)
    act(() => vi.advanceTimersByTime(1))
    expect(out.late).toBe(true)
    // The turn ends: no line; the next one starts at once, not late.
    render(null)
    expect(out).toEqual({ step: null, late: false })
    act(() => root?.render(<Probe step="reading" since={Date.now()} out={out} />))
    expect(out).toEqual({ step: 'reading', late: false })
  })
})
