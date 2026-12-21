// @vitest-environment happy-dom
// The video call held by the shell (#395), LiveKit faked: « Appel vidéo » starts it in the
// conversation in progress, the page draws its states, and « Continuer par écrit » ends it and
// opens the writing on the same conversation.

import { act } from 'react'
import { createRoot, type Root } from 'react-dom/client'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { CompanionMount } from '../chat'
import { AssistantProvider, useAssistant } from '../provider'
import type { CallDeps, RemoteMedia, RoomSignals } from './call'
import { keepCapped, readCapped, useVideo, VIDEO_PAGE, VideoProvider } from './provider'
import { VideoPage } from './screens'

declare global {
  var IS_REACT_ACT_ENVIRONMENT: boolean
}
globalThis.IS_REACT_ACT_ENVIRONMENT = true

const nav = vi.hoisted(() => ({ path: '/assistante', push: vi.fn(), replace: vi.fn() }))
vi.mock('next/navigation', () => ({
  usePathname: () => nav.path,
  useRouter: () => ({ push: nav.push, replace: nav.replace, back: vi.fn(), refresh: vi.fn() }),
}))

const ID = '0f1e2d3c-4b5a-4968-8776-a5b4c3d2e1f0'
const ENDS = new Date(Date.now() + 250_000).toISOString()

let root: Root | undefined
let host: HTMLDivElement
let signals: RoomSignals | undefined
let opened: unknown[] = []
let microphone: 'ok' | 'blocked' | 'busy' = 'ok'
let permission: 'denied' | 'granted' = 'denied'
let renders = 0
let released: string[] = []
const errors: unknown[] = []

const deps = (): CallDeps => ({
  microphone: async () => {
    if (microphone === 'blocked') throw new DOMException('no', 'NotAllowedError')
    if (microphone === 'busy') throw new DOMException('busy', 'NotReadableError')
    return {
      mute() {},
      unmute() {},
      stop() {
        released.push('microphone')
      },
    }
  },
  permission: async () => permission,
  open: async (body) => {
    opened.push(body)
    return {
      status: 201,
      body: { url: 'wss://room.test', token: 't', room: 'r', conversationId: ID, endsAt: ENDS },
    }
  },
  room: (s) => {
    signals = s
    return {
      connect: async () => {},
      allowSubscribers() {},
      publish: async () => {},
      startAudio: async () => {},
      disconnect: async () => {
        released.push('room')
      },
    }
  },
})

const handles: {
  video?: ReturnType<typeof useVideo>
  assistant?: ReturnType<typeof useAssistant>
} = {}
function Handles() {
  renders += 1
  handles.video = useVideo()
  handles.assistant = useAssistant()
  return null
}

beforeEach(() => {
  nav.path = '/assistante'
  nav.push.mockClear()
  nav.replace.mockClear()
  opened = []
  signals = undefined
  microphone = 'ok'
  permission = 'denied'
  renders = 0
  released = []
  errors.length = 0
  localStorage.clear()
  sessionStorage.clear()
  vi.spyOn(console, 'error').mockImplementation((...args) => {
    errors.push(args)
  })
  globalThis.fetch = vi.fn(async (url: string | URL | Request) =>
    String(url).endsWith('/conversations')
      ? Response.json({ conversations: [] })
      : Response.json({ id: ID, messages: [] }),
  ) as never
  host = document.createElement('div')
  document.body.append(host)
})

afterEach(() => {
  act(() => root?.unmount())
  root = undefined
  host.remove()
  vi.restoreAllMocks()
})

async function flush() {
  for (let i = 0; i < 6; i++) await act(async () => new Promise((r) => setTimeout(r, 0)))
}

async function mount(companion = false) {
  root = createRoot(host)
  await act(async () =>
    root?.render(
      <AssistantProvider audience="investor" locale="fr" name="Camille Vasseur">
        <VideoProvider deps={deps} who="Camille Vasseur">
          <Handles />
          <VideoPage />
          {companion && <CompanionMount />}
        </VideoProvider>
      </AssistantProvider>,
    ),
  )
  await flush()
}

const text = () => host.textContent ?? ''
const button = (label: string) =>
  [...host.querySelectorAll('button')].find((b) => b.textContent === label)

describe('the video call in the shell', () => {
  it('registers « Appel vidéo » once, without rendering again and again', async () => {
    await mount()
    const settled = renders
    await flush()
    expect(renders).toBe(settled)
    expect(renders).toBeLessThan(20)
    expect(typeof handles.assistant?.video).toBe('function')
    expect(errors).toEqual([])
  })

  it('starts the call from the assistant’s page, opening the page of the call', async () => {
    await mount()
    await act(async () => handles.assistant?.video?.())
    await flush()
    expect(nav.push).toHaveBeenCalledWith(VIDEO_PAGE)
    expect(opened).toEqual([{ locale: 'fr' }])
    expect(handles.video?.snapshot.phase).toBe('connecting')
    nav.path = VIDEO_PAGE
    await act(async () => {
      signals?.participant({ identity: 'agent', agent: true, state: 'listening' })
      signals?.data(
        'assistant.session',
        new TextEncoder().encode(JSON.stringify({ type: 'started', endsAt: ENDS })),
      )
    })
    expect(handles.video?.snapshot.phase).toBe('running')
    expect(text()).toContain('Temps restant')
  })

  it('ends a call left behind when the shell goes, room and microphone given back', async () => {
    await mount()
    await act(async () => handles.assistant?.video?.())
    await flush()
    await act(async () => {
      signals?.participant({ identity: 'agent', agent: true, state: 'listening' })
      signals?.data(
        'assistant.session',
        new TextEncoder().encode(JSON.stringify({ type: 'started', endsAt: ENDS })),
      )
    })
    expect(handles.video?.snapshot.phase).toBe('running')
    expect(released).toEqual([])
    await act(async () => root?.unmount())
    root = undefined
    await flush()
    expect([...released].sort()).toEqual(['microphone', 'room'])
  })

  it('ends the call on « Continuer par écrit » and opens the writing', async () => {
    await mount()
    await act(async () => handles.assistant?.video?.())
    await flush()
    await act(async () => button('Continuer par écrit')?.click())
    await flush()
    expect(nav.push).toHaveBeenLastCalledWith('/assistante')
    expect(handles.video?.snapshot.phase).toBe('idle')
    expect(handles.video?.snapshot.conversationId).toBe(ID)
  })

  it('opens the written pane from another page, before any question, even closed before', async () => {
    nav.path = '/portefeuille'
    await mount(true)
    await act(async () => handles.assistant?.closeCompanion())
    await act(async () => handles.assistant?.video?.())
    await flush()
    expect(nav.push).not.toHaveBeenCalled()
    // The companion is drawn in a portal on the body.
    expect(document.querySelector('.iv-companion .iv-chat__log')).toBe(null)
    await act(async () => handles.video?.toWriting('pane'))
    await flush()
    expect(handles.video?.snapshot.phase).toBe('idle')
    expect(handles.assistant?.conversationId).toBe(ID)
    expect(document.querySelector('.iv-companion .iv-chat__log') !== null).toBe(true)
  })

  it('draws the microphone blocked, then reads it again with no room asked (#712)', async () => {
    microphone = 'blocked'
    await mount()
    await act(async () => handles.assistant?.video?.())
    await flush()
    expect(text()).toContain('Autorisez le micro pour parler à Claire')
    expect(button('Réessayer')).toBeUndefined()
    await act(async () => button('J’ai autorisé le micro')?.click())
    await flush()
    expect(text()).toContain('Le micro est toujours bloqué')
    expect(opened).toEqual([])
    microphone = 'ok'
    permission = 'granted'
    await act(async () => button('J’ai autorisé le micro')?.click())
    await flush()
    expect(opened).toHaveLength(1)
  })

  it('draws the microphone busy elsewhere, not counted, and tries again (#717)', async () => {
    microphone = 'busy'
    await mount()
    await act(async () => handles.assistant?.video?.())
    await flush()
    expect(text()).toContain('Le micro est déjà utilisé')
    expect(text()).toContain('Libérez le micro pour parler à Claire')
    expect(text()).toContain('Cet essai n’est pas compté parmi vos appels vidéo du jour.')
    expect(opened).toEqual([])
    microphone = 'ok'
    await act(async () => button('Réessayer')?.click())
    await flush()
    expect(opened).toHaveLength(1)
  })

  it('says a failure after core opened the room counts among the day’s calls (#717)', async () => {
    await mount()
    await act(async () => handles.assistant?.video?.())
    await flush()
    await act(async () => signals?.participantLeft('agent', true))
    await flush()
    expect(handles.video?.snapshot.phase).toBe('failed')
    expect(text()).toContain(
      'Le décompte de 5 minutes n’a pas commencé, mais cet essai compte parmi vos appels vidéo du jour.',
    )
  })

  it('opens in the chat the conversation core started for the call, once', async () => {
    await mount()
    expect(handles.assistant?.conversationId).toBeNull()
    await act(async () => handles.assistant?.video?.())
    await flush()
    expect(handles.assistant?.conversationId).toBe(ID)
    // The call over, the person may leave it: « Nouvelle » is not undone.
    await act(async () => {
      signals?.data(
        'assistant.session',
        new TextEncoder().encode(JSON.stringify({ type: 'started', endsAt: ENDS })),
      )
      signals?.participantLeft('agent', true)
    })
    await flush()
    expect(handles.video?.snapshot.phase).toBe('ended')
    await act(async () => handles.assistant?.startNew())
    await flush()
    expect(handles.assistant?.conversationId).toBeNull()
  })

  it('starts the call in the conversation in progress', async () => {
    await mount()
    await act(async () => handles.assistant?.open(ID))
    await flush()
    await act(async () => handles.assistant?.video?.())
    await flush()
    expect(opened).toEqual([{ conversationId: ID, locale: 'fr' }])
  })

  it('reads the conversation again after each turn core kept', async () => {
    await mount()
    await act(async () => handles.assistant?.video?.())
    await flush()
    const reads = () =>
      vi.mocked(globalThis.fetch).mock.calls.filter(([url]) => String(url).endsWith(ID)).length
    const before = reads()
    await act(async () =>
      signals?.data(
        'assistant.turn',
        new TextEncoder().encode(JSON.stringify({ type: 'kept', views: [] })),
      ),
    )
    await act(async () => new Promise((r) => setTimeout(r, 450)))
    await flush()
    expect(reads()).toBeGreaterThan(before)
  })

  it('keeps Runway’s video attached while the captions change', async () => {
    nav.path = VIDEO_PAGE
    await mount()
    await act(async () => handles.assistant?.video?.())
    await flush()
    const counts = { attach: 0, detach: 0 }
    const track: RemoteMedia = {
      kind: 'video',
      attach: (element) => {
        counts.attach += 1
        return element ?? document.createElement('video')
      },
      detach: () => {
        counts.detach += 1
        return []
      },
    }
    await act(async () => {
      signals?.participant({ identity: 'agent', agent: true, state: 'speaking' })
      signals?.data(
        'assistant.session',
        new TextEncoder().encode(JSON.stringify({ type: 'started', endsAt: ENDS, seconds: 300 })),
      )
      signals?.track(track, true)
    })
    await flush()
    const settled = { ...counts }
    expect(settled.attach).toBeGreaterThan(0)
    for (const words of ['Votre', 'Votre souscription', 'Votre souscription attend']) {
      await act(async () => signals?.caption(words))
    }
    expect(counts).toEqual(settled)
  })
})

describe('the handle between the call and the view (D1 (suite) v24 `AssistantPoignee`)', () => {
  const withView = (on: boolean) => {
    globalThis.fetch = vi.fn(async (url: string | URL | Request) =>
      String(url).endsWith('/conversations')
        ? Response.json({ conversations: [] })
        : Response.json({
            id: ID,
            messages: on
              ? [
                  { id: 'q', role: 'user', parts: [{ type: 'text', text: 'Mes positions ?' }] },
                  {
                    id: 'a',
                    role: 'assistant',
                    parts: [
                      { type: 'text', text: 'Voici vos positions.' },
                      {
                        type: 'tool-render_view',
                        toolCallId: 'v',
                        state: 'output-available',
                        output: {
                          title: 'Vos positions',
                          components: [
                            {
                              type: 'bar_chart',
                              title: null,
                              source: { tool: 'get_portfolio', dataset: 'value_by_fund' },
                              data: {
                                kind: 'series',
                                unit: 'EUR',
                                items: [{ label: 'VCE 3', value: 10 }],
                              },
                            },
                          ],
                        },
                      },
                    ],
                  },
                ]
              : [],
          }),
    ) as never
  }
  async function live() {
    nav.path = VIDEO_PAGE
    await mount()
    await act(async () => handles.assistant?.video?.())
    await flush()
    await act(async () => {
      signals?.participant({ identity: 'agent', agent: true, state: 'speaking' })
      signals?.data(
        'assistant.session',
        new TextEncoder().encode(JSON.stringify({ type: 'started', endsAt: ENDS, seconds: 300 })),
      )
    })
    await flush()
  }
  const handle = () => host.querySelector<HTMLElement>('[role="separator"]')
  const press = async (key: string) =>
    act(async () => {
      handle()?.dispatchEvent(new KeyboardEvent('keydown', { key, bubbles: true }))
    })
  /** A desktop page `wide` px wide (1000: the conversation's share between 37.2 % and 58.8 %). */
  const wide1000 = (wide = 1000) =>
    vi.spyOn(HTMLElement.prototype, 'getBoundingClientRect').mockImplementation(function (
      this: HTMLElement,
    ) {
      const width = this.matches('.iv-split, .asst-video__cols') ? wide : 0
      return { width, left: 0, right: width, top: 0, bottom: 0, height: 0, x: 0, y: 0 } as DOMRect
    })

  it('is not there with no view: the call takes the whole width, and no width setting', async () => {
    withView(false)
    await live()
    expect(handle()).toBeNull()
    expect(host.querySelector('.iv-split')).toBeNull()
    expect(host.querySelector('.asst-video__main .iv-video')).not.toBeNull()
    expect(host.querySelector('[role="radiogroup"]')).toBeNull()
    expect(text().includes('Largeur de la vue')).toBe(false)
  })

  it('shares the width 50/50 as soon as a view shows, the handle named and valued', async () => {
    wide1000()
    withView(true)
    await live()
    const split = host.querySelector<HTMLElement>('.asst-video__split.iv-split')
    expect(split?.style.getPropertyValue('--iv-split')).toBe('50%')
    expect(split?.querySelector('.iv-split__col--conv .iv-video')).not.toBeNull()
    expect(
      split?.querySelector('.iv-split__col--view .iv-view')?.textContent?.includes('Vos positions'),
    ).toBe(true)
    expect(handle()?.getAttribute('aria-label')).toBe('Largeur de la conversation et de la vue')
    expect(handle()?.getAttribute('aria-valuenow')).toBe('50')
    expect(handle()?.getAttribute('aria-valuetext')).toBe('Conversation 50 %, vue 50 %')
    const [conv, view] = (handle()?.getAttribute('aria-controls') ?? '').split(' ')
    expect(document.getElementById(conv ?? '')?.classList.contains('iv-split__col--conv')).toBe(
      true,
    )
    expect(document.getElementById(view ?? '')?.classList.contains('iv-split__col--view')).toBe(
      true,
    )
    expect(host.querySelector('[role="radiogroup"]')).toBeNull()
  })

  it('moves by 5 points with the arrows, to its bounds with Home and End, back to 50/50 with Enter', async () => {
    wide1000()
    withView(true)
    await live()
    await press('ArrowLeft')
    expect(handle()?.getAttribute('aria-valuenow')).toBe('45')
    expect(handle()?.getAttribute('aria-valuetext')).toBe('Conversation 45 %, vue 55 %')
    // Kept for the conversation, so that the writing opens at the same width.
    expect(sessionStorage.getItem(`iv-split:${ID}`)).toBe('45')
    await press('Home')
    // 360 px for the conversation and half the handle, of 1000 px.
    expect(handle()?.getAttribute('aria-valuenow')).toBe('37')
    await press('ArrowLeft')
    expect(handle()?.getAttribute('aria-valuenow')).toBe('37')
    await press('End')
    // 400 px for the view.
    expect(handle()?.getAttribute('aria-valuenow')).toBe('59')
    await press('Enter')
    expect(handle()?.getAttribute('aria-valuenow')).toBe('50')
    await press('ArrowRight')
    await act(async () => {
      handle()?.dispatchEvent(new MouseEvent('dblclick', { bubbles: true }))
    })
    expect(handle()?.getAttribute('aria-valuenow')).toBe('50')
  })

  it('follows the pointer while it is dragged', async () => {
    wide1000()
    withView(true)
    await live()
    const at = (type: string, clientX: number) =>
      act(async () => {
        handle()?.dispatchEvent(
          new PointerEvent(type, { bubbles: true, clientX, button: 0, pointerId: 1 }),
        )
      })
    await at('pointermove', 420)
    expect(handle()?.getAttribute('aria-valuenow')).toBe('50')
    await at('pointerdown', 500)
    expect(handle()?.classList.contains('is-dragging')).toBe(true)
    await at('pointermove', 420)
    expect(handle()?.getAttribute('aria-valuenow')).toBe('42')
    await at('pointerup', 300)
    expect(handle()?.getAttribute('aria-valuenow')).toBe('37')
    expect(handle()?.classList.contains('is-dragging')).toBe(false)
  })

  it('holds the pointer from the main button only, and lets go when the pointer is lost', async () => {
    wide1000()
    withView(true)
    await live()
    const held = vi.fn()
    // biome-ignore lint/style/noNonNullAssertion: the handle shows beside the view
    handle()!.setPointerCapture = held
    const at = (type: string, clientX: number, button = 0) =>
      act(async () => {
        handle()?.dispatchEvent(
          new PointerEvent(type, {
            bubbles: true,
            cancelable: true,
            clientX,
            button,
            pointerId: 7,
          }),
        )
      })
    // A right or middle press is not a drag, and keeps its menu.
    for (const button of [1, 2]) {
      await at('pointerdown', 500, button)
      await at('pointermove', 420)
      expect(handle()?.classList.contains('is-dragging')).toBe(false)
      expect(handle()?.getAttribute('aria-valuenow')).toBe('50')
    }
    expect(held).not.toHaveBeenCalled()
    // The main button holds the pointer, so the drag follows it over the view.
    await at('pointerdown', 500)
    expect(held).toHaveBeenCalledWith(7)
    // A drag the system cancels ends: a later move changes nothing.
    await at('pointercancel', 0)
    await at('pointermove', 420)
    expect(handle()?.classList.contains('is-dragging')).toBe(false)
    expect(handle()?.getAttribute('aria-valuenow')).toBe('50')
    // And one whose capture is lost, too.
    await at('pointerdown', 500)
    await at('lostpointercapture', 0)
    await at('pointermove', 420)
    expect(handle()?.classList.contains('is-dragging')).toBe(false)
    expect(handle()?.getAttribute('aria-valuenow')).toBe('50')
    // A pointer already gone cannot be held: the drag still starts.
    // biome-ignore lint/style/noNonNullAssertion: the handle shows beside the view
    handle()!.setPointerCapture = () => {
      throw new DOMException('gone', 'NotFoundError')
    }
    await at('pointerdown', 500)
    expect(handle()?.classList.contains('is-dragging')).toBe(true)
  })

  it('keeps the call’s video, not remounted, when a view shows beside it', async () => {
    wide1000()
    withView(false)
    await live()
    const frame = host.querySelector('.iv-video')
    expect(frame).not.toBeNull()
    expect(handle()).toBeNull()
    withView(true)
    await act(async () => {
      await handles.assistant?.reload()
    })
    await flush()
    if (!host.querySelector('.iv-split__col--view .iv-view')) return expect.fail('no view')
    expect(handle()).not.toBeNull()
    expect(host.querySelector('.iv-video') === frame).toBe(true)
  })

  it('lets the view wrap under the call on a desktop too narrow for both', async () => {
    wide1000(700)
    withView(true)
    await live()
    expect(handle()).toBeNull()
    expect(host.querySelector('.iv-split')).toBeNull()
    const view = host.querySelector('.asst-video__cols .asst-video__side > .iv-view')
    expect(view?.textContent?.includes('Vos positions')).toBe(true)
  })

  it('opens at the width kept for the conversation', async () => {
    sessionStorage.setItem(`iv-split:${ID}`, '40')
    wide1000()
    withView(true)
    await live()
    expect(handle()?.getAttribute('aria-valuenow')).toBe('40')
  })

  it('keeps closed a view closed in writing, and ignores a share it cannot keep', async () => {
    sessionStorage.setItem(`iv-view-closed:${ID}`, 'v')
    wide1000()
    withView(true)
    await live()
    expect(handle()).toBeNull()
    expect(host.querySelector('.iv-view')).toBeNull()
    sessionStorage.removeItem(`iv-view-closed:${ID}`)
    for (const kept of ['0', '100', 'abc']) {
      sessionStorage.setItem(`iv-split:${ID}`, kept)
      act(() => root?.unmount())
      await live()
      expect(handle()?.getAttribute('aria-valuenow')).toBe('50')
    }
  })

  it('stays beside the ended call while the view shows', async () => {
    withView(true)
    await live()
    await act(async () => signals?.participantLeft('agent', true))
    await flush()
    expect(handles.video?.snapshot.phase).toBe('ended')
    expect(host.querySelector('.iv-split .iv-split__col--view .iv-view')).not.toBeNull()
    expect(handle()).not.toBeNull()
  })

  it('is not there at 390 px: the view under the call', async () => {
    vi.spyOn(window, 'matchMedia').mockImplementation(
      (query: string) =>
        ({
          matches: query.includes('max-width: 839px'),
          media: query,
          addEventListener() {},
          removeEventListener() {},
        }) as unknown as MediaQueryList,
    )
    withView(true)
    await live()
    expect(handle()).toBeNull()
    expect(host.querySelector('.asst-video__main .iv-view')).not.toBeNull()
  })

  it('shows in the captions only the sentence being said, two lines at most', async () => {
    withView(false)
    await live()
    await act(async () =>
      signals?.caption('Votre portefeuille vaut 184 000 €. Quatre de vos six fonds sont en gain'),
    )
    const captions = host.querySelector('.iv-video__captions')?.textContent ?? ''
    expect(captions.includes('Quatre de vos six fonds sont en gain')).toBe(true)
    expect(captions.includes('184 000')).toBe(false)
  })
  it('shows on a phone a piece that two lines of its narrow frame hold whole', async () => {
    vi.spyOn(window, 'matchMedia').mockImplementation(
      (query: string) =>
        ({
          matches: query.includes('max-width: 839px'),
          media: query,
          addEventListener() {},
          removeEventListener() {},
        }) as unknown as MediaQueryList,
    )
    vi.spyOn(HTMLElement.prototype, 'getBoundingClientRect').mockImplementation(function (
      this: HTMLElement,
    ) {
      const width = this.matches('.asst-video__main') ? 358 : 0
      return { width, left: 0, right: width, top: 0, bottom: 0, height: 0, x: 0, y: 0 } as DOMRect
    })
    withView(false)
    await live()
    const said = 'D’après la valeur liquidative de vos parts, votre portefeuille vaut 184 300 euros'
    await act(async () => signals?.caption(said))
    const captions = host.querySelector('.iv-video__captions')?.textContent ?? ''
    expect(captions.length > 0 && captions.length <= 52).toBe(true)
    expect(said.endsWith(captions)).toBe(true)
  })
})

describe('the card « Dernière réponse de Claire » beside the call (#861, D1 (suite) v6)', () => {
  let served: unknown[] = []
  const spoken = (id: string, words: string, extra: unknown[] = [], at = new Date()) => ({
    id,
    role: 'assistant',
    channel: 'video',
    createdAt: at.toISOString(),
    parts: [{ type: 'text', text: words }, ...extra],
  })
  const offer = (screen: string) => ({
    type: 'tool-open_screen',
    toolCallId: `o-${screen}`,
    state: 'output-available',
    output: { screen },
  })
  const next = (...questions: string[]) => ({
    type: 'tool-suggest_follow_ups',
    toolCallId: 'f',
    state: 'output-available',
    output: { questions },
  })
  let sent: string[] = []
  beforeEach(() => {
    served = []
    sent = []
    globalThis.fetch = vi.fn(async (url: string | URL | Request) =>
      String(url).endsWith('/conversations')
        ? Response.json({ conversations: [] })
        : Response.json({ id: ID, messages: served }),
    ) as never
  })
  const talking = (): CallDeps => {
    const base = deps()
    return {
      ...base,
      room: (s) => ({
        ...base.room(s),
        sendText: async (text: string) => {
          sent.push(text)
        },
      }),
    }
  }
  async function live(room: () => CallDeps = talking) {
    nav.path = VIDEO_PAGE
    root = createRoot(host)
    await act(async () =>
      root?.render(
        <AssistantProvider audience="investor" locale="fr" name="Camille Vasseur">
          <VideoProvider deps={room} who="Camille Vasseur">
            <Handles />
            <VideoPage />
          </VideoProvider>
        </AssistantProvider>,
      ),
    )
    await flush()
    await act(async () => handles.assistant?.video?.())
    await flush()
    await act(async () => {
      signals?.participant({ identity: 'agent', agent: true, state: 'speaking' })
      signals?.data(
        'assistant.session',
        new TextEncoder().encode(JSON.stringify({ type: 'started', endsAt: ENDS, seconds: 300 })),
      )
    })
    await flush()
  }
  /** Core kept a turn: the thread is read again. */
  async function kept(...messages: unknown[]) {
    served = [...served, ...messages]
    await act(async () =>
      signals?.data(
        'assistant.turn',
        new TextEncoder().encode(JSON.stringify({ type: 'kept', views: [] })),
      ),
    )
    await act(async () => new Promise((r) => setTimeout(r, 450)))
    await flush()
  }
  const card = () => host.querySelector<HTMLElement>('.asst-video__side section.iv-box')

  it('shows this call’s answer whole, its screens to open, its follow-ups, and says the screens once', async () => {
    // An answer of an earlier call, loaded with the conversation the call opens.
    served = [
      spoken(
        'old',
        'Une réponse d’un appel d’avant.',
        [offer('portfolio')],
        new Date(Date.now() - 600_000),
      ),
    ]
    await live()
    expect(card()).toBeNull()
    await kept(
      { id: 'q1', role: 'user', channel: 'video', parts: [{ type: 'text', text: 'Mon relevé ?' }] },
      spoken('a1', 'Votre dernier relevé est dans vos documents, en haut de la liste.', [
        offer('documents'),
        offer('portfolio'),
        next('Que contient un relevé ?', 'Quand arrive le prochain relevé ?'),
      ]),
    )
    const box = card()
    expect(box).not.toBeNull()
    expect(host.querySelector('.asst-video__side--card')).not.toBeNull()
    expect(box?.querySelector('h2')?.textContent).toBe('Dernière réponse de Claire IA')
    expect(box?.textContent?.includes('en haut de la liste')).toBe(true)
    const links = [...(box?.querySelectorAll('a.iv-button') ?? [])].map((l) => [
      l.textContent,
      l.getAttribute('href'),
    ])
    expect(links).toEqual([
      ['Ouvrir les documents', '/documents'],
      ['Ouvrir le portefeuille', '/portefeuille'],
    ])
    expect(box?.querySelector('[role="group"]')?.textContent).toBe(
      'Pour continuerQue contient un relevé ?Quand arrive le prochain relevé ?',
    )
    expect(box?.querySelector('[role="status"]')?.textContent).toBe(
      'Claire propose d’ouvrir 2 écrans.',
    )
  })

  it('opens no column for an answer with no screen and no follow-up', async () => {
    await live()
    await kept(spoken('a1', 'Bien sûr.'))
    expect(card()).toBeNull()
    expect(host.querySelector('.asst-video__side')).toBeNull()
  })

  it('asks a follow-up as if said, shows the question until the answer replaces it', async () => {
    await live()
    await kept(spoken('a1', 'Voici vos documents.', [next('Que contient un relevé ?')]))
    const ask = [...host.querySelectorAll('.iv-suggest button')].find(
      (b) => b.textContent === 'Que contient un relevé ?',
    ) as HTMLButtonElement
    await act(async () => ask.click())
    await flush()
    expect(sent).toEqual(['Que contient un relevé ?'])
    expect(card()?.querySelector('h2')?.textContent).toBe('Votre question')
    expect(card()?.querySelector('.iv-bubble--user')?.textContent).toBe(
      'Vous : Que contient un relevé ?',
    )
    expect(card()?.textContent?.includes('Claire vous répond à voix haute.')).toBe(true)
    await kept(spoken('a2', 'Un relevé donne vos positions.', [offer('documents')]))
    expect(card()?.querySelector('h2')?.textContent).toBe('Dernière réponse de Claire IA')
    expect(card()?.textContent?.includes('vos positions')).toBe(true)
  })

  it('offers no follow-up when the room cannot write to the worker (no data grant)', async () => {
    await live(deps)
    await kept(spoken('a1', 'Voici vos documents.', [offer('documents'), next('Et ensuite ?')]))
    expect(card()?.querySelector('a.iv-button')?.getAttribute('href')).toBe('/documents')
    expect(card()?.querySelector('.iv-suggest')).toBeNull()
  })

  it('keeps the screens to open once the call ended, its follow-ups gone', async () => {
    await live()
    await kept(spoken('a1', 'Voici vos documents.', [offer('documents'), next('Et ensuite ?')]))
    await act(async () => signals?.participantLeft('agent', true))
    await flush()
    expect(handles.video?.snapshot.phase).toBe('ended')
    expect(card()?.querySelector('a.iv-button')?.getAttribute('href')).toBe('/documents')
    expect(card()?.querySelector('.iv-suggest')).toBeNull()
    expect(card()?.querySelector('[role="status"]')?.textContent).toBe(
      'Claire propose d’ouvrir un écran.',
    )
    // Nothing goes into a call that is over.
    await act(async () => handles.video?.ask('Et ensuite ?'))
    expect(sent).toEqual([])
  })

  it('puts the card under the call on a phone, its buttons full width', async () => {
    vi.spyOn(window, 'matchMedia').mockImplementation(
      (query: string) =>
        ({
          matches: query.includes('max-width: 839px'),
          media: query,
          addEventListener() {},
          removeEventListener() {},
        }) as unknown as MediaQueryList,
    )
    await live()
    await kept(spoken('a1', 'Voici vos documents.', [offer('documents')]))
    expect(host.querySelector('.asst-video__main section.iv-box a.iv-button--block')).not.toBeNull()
    expect(host.querySelector('.asst-video__side')).toBeNull()
  })
})

describe('the day’s cap, remembered in the browser', () => {
  it('is the person’s, for the Paris day core counts', () => {
    localStorage.clear()
    // 23:30 in Paris on 5 December.
    keepCapped('Camille Vasseur', new Date('2026-12-05T22:30:00Z'))
    expect(readCapped('Camille Vasseur', new Date('2026-12-05T22:50:00Z'))).toBe(true)
    // 00:10 in Paris on 6 December: a new day for core.
    expect(readCapped('Camille Vasseur', new Date('2026-12-05T23:10:00Z'))).toBe(false)
    // Another profile in the same browser.
    expect(readCapped('Sarah Bensaïd', new Date('2026-12-05T22:50:00Z'))).toBe(false)
    expect(JSON.stringify(localStorage)).not.toContain('Camille')
  })
})
