import path from 'node:path'
import { simulateReadableStream } from 'ai'
import { MockLanguageModelV4 } from 'ai/test'
import { and, eq } from 'drizzle-orm'
import { afterAll, beforeAll, describe, expect, it, vi } from 'vitest'
import { toolNamesFor } from '../domain/assistant/catalogue'
import { mintTurnToken, type VideoRooms, WORKER_SECRET_HEADER } from '../domain/assistant/video'
import * as t from '../domain/db/schema'
import { seedId } from '../domain/seed/ids'
import { useChatModel } from './assistant'
import { useVideoRooms } from './domain'
import { openRoutes, type RouteKit } from './route-kit'

/** Next's `after` needs a request scope: here, the work it keeps alive is gathered. */
const keptAlive: Promise<unknown>[] = []
vi.mock('next/server', async (original) => ({
  ...(await original<typeof import('next/server')>()),
  after: (work: Promise<unknown>) => {
    keptAlive.push(work)
  },
}))

/**
 * #395, point 2: the video session's worker takes the conversation's turns with the turn token
 * minted at the opening and its own secret; it speaks as that user, in that conversation only.
 */
const SECRET = 's'.repeat(40)
const WORKER = 'w'.repeat(40)
const client = seedId('user', 'client-1')

const usage = {
  inputTokens: { total: 1, noCache: 1, cacheRead: undefined, cacheWrite: undefined },
  outputTokens: { total: 1, text: 1, reasoning: undefined },
}
/**
 * The tools the model was offered over a turn's calls (her answer, then what is shown under it):
 * the rights the turn ran under.
 */
let offered: string[] = []
const answering = (text: string) =>
  new MockLanguageModelV4({
    doStream: async (options) => {
      const names = (options.tools ?? []).map((tool) => tool.name)
      offered = [...new Set([...offered, ...names])].sort()
      return {
        stream: simulateReadableStream({
          chunks: [
            { type: 'text-start', id: 't' },
            { type: 'text-delta', id: 't', delta: text },
            { type: 'text-end', id: 't' },
            { type: 'finish', finishReason: { unified: 'stop', raw: undefined }, usage },
          ] as never[],
        }),
      }
    },
  })

let kit: RouteKit
let investor: string
let metadata: { conversationId: string; turnToken: string }

beforeAll(async () => {
  kit = await openRoutes()
  investor = await kit.signIn('client1', 'investor')
  const opened: Parameters<VideoRooms['open']>[0][] = []
  useVideoRooms({
    url: 'wss://video.example.test',
    open: async (request) => {
      opened.push(request)
      return { token: 'participant' }
    },
    close: async () => undefined,
  })
  const answer = await kit.call(
    'POST',
    '[audience]/assistant/video-sessions',
    { audience: 'investor' },
    { token: investor, body: { locale: 'fr' } },
  )
  if (answer.status !== 201) throw new Error(`session refused: ${answer.status}`)
  metadata = JSON.parse(opened[0]?.metadata as string)
  vi.stubEnv('VIDEO_WORKER_SECRET', WORKER)
  useChatModel(answering('Bonjour, je vous écoute.'))
}, 120_000)
afterAll(async () => {
  useVideoRooms(undefined)
  useChatModel(undefined)
  await kit?.close()
})

/** The worker's call: its turn token, its own secret, the conversation's id in the path. */
async function workerTurn(
  options: {
    token?: string
    worker?: string | null
    id?: string
    audience?: string
    body?: unknown
    /** The worker's spoken turn, stopped when it gives it up (`…/spoken-turns`). */
    spoken?: boolean
    signal?: AbortSignal
    read?: boolean
  } = {},
) {
  const module = (await import(
    /* @vite-ignore */ path.join(
      import.meta.dirname,
      `../app/v1/[audience]/assistant/conversations/[id]/${options.spoken ? 'spoken-turns' : 'turns'}/route.ts`,
    )
  )) as { POST: (r: Request, c: unknown) => Promise<Response> }
  const id = options.id ?? metadata.conversationId
  const headers: Record<string, string> = {
    authorization: `Bearer ${options.token ?? metadata.turnToken}`,
    'content-type': 'application/json',
  }
  const worker = options.worker === undefined ? WORKER : options.worker
  if (worker !== null) headers[WORKER_SECRET_HEADER] = worker
  const response = await module.POST(
    new Request(`http://core.test/v1/investor/assistant/conversations/${id}/turns`, {
      method: 'POST',
      headers,
      body: JSON.stringify(options.body ?? { text: 'Bonjour Claire', locale: 'fr' }),
      ...(options.signal ? { signal: options.signal } : {}),
    }),
    { params: Promise.resolve({ audience: options.audience ?? 'investor', id }) },
  )
  return { status: response.status, text: options.read === false ? '' : await response.text() }
}

const messages = () =>
  kit.db
    .select({ role: t.aiMessage.role, channel: t.aiMessage.channel })
    .from(t.aiMessage)
    .where(eq(t.aiMessage.conversationId, metadata.conversationId))

describe('the worker’s turn (#395)', () => {
  it('speaks as the token’s user, in its conversation, on the video channel', async () => {
    // A channel the body names is not the worker's to choose: the turn is the video's.
    offered = []
    const answered = await workerTurn({
      body: { text: 'Bonjour Claire', locale: 'fr', channel: 'chat' },
    })
    expect(answered.status).toBe(200)
    expect(answered.text).toContain('Bonjour, je vous écoute.')
    // An investor's tools only: never a staff or adviser's.
    expect(offered).toEqual([...toolNamesFor('investor', 'video')].sort())
    expect(offered.length > 0).toBe(true)
    for (const name of [...toolNamesFor('backoffice'), ...toolNamesFor('partner')]) {
      if (!toolNamesFor('investor').includes(name)) expect(offered.includes(name)).toBe(false)
    }
    expect((await messages()).map((m) => [m.role, m.channel])).toEqual([
      ['user', 'video'],
      ['assistant', 'video'],
    ])
    // The turn counts under the user's own cap.
    const turns = await kit.db
      .select()
      .from(t.timelineEvent)
      .where(
        and(eq(t.timelineEvent.actorUserId, client), eq(t.timelineEvent.action, 'assistant.turn')),
      )
    expect(turns.length).toBe(1)
  })

  it('refuses without the worker’s secret, or with another', async () => {
    const before = (await messages()).length
    expect((await workerTurn({ worker: null })).status).toBe(401)
    expect((await workerTurn({ worker: 'x'.repeat(40) })).status).toBe(401)
    expect((await workerTurn({ worker: `${WORKER}x` })).status).toBe(401)
    // Unset, or too short to be a secret: no worker reaches a turn.
    vi.stubEnv('VIDEO_WORKER_SECRET', '')
    expect((await workerTurn()).status).toBe(401)
    vi.stubEnv('VIDEO_WORKER_SECRET', 'k'.repeat(31))
    expect((await workerTurn({ worker: 'k'.repeat(31) })).status).toBe(401)
    vi.stubEnv('VIDEO_WORKER_SECRET', WORKER)
    expect((await messages()).length).toBe(before)
  })

  it('refuses another conversation, a token of another key or past its end, a staff route', async () => {
    const before = (await messages()).length
    // Another conversation of the same user: the token names one only.
    const [other] = await kit.db
      .insert(t.aiConversation)
      .values({
        userId: client,
        channel: 'chat',
        createdAt: new Date(),
        expiresAt: new Date(Date.now() + 86_400_000),
      })
      .returning({ id: t.aiConversation.id })
    expect((await workerTurn({ id: other?.id })).status).toBe(401)
    const claims = {
      userId: client,
      conversationId: metadata.conversationId,
      room: 'video-00000000-0000-4000-8000-000000000000',
    }
    const ended = mintTurnToken(SECRET, { ...claims, expiresAt: new Date(Date.now() - 1000) })
    expect((await workerTurn({ token: ended })).status).toBe(401)
    const forged = mintTurnToken('f'.repeat(40), {
      ...claims,
      expiresAt: new Date(Date.now() + 60_000),
    })
    expect((await workerTurn({ token: forged })).status).toBe(401)
    // Signed with the right key, but for a room no session opened (a refused opening's).
    const unopened = mintTurnToken(SECRET, { ...claims, expiresAt: new Date(Date.now() + 60_000) })
    expect((await workerTurn({ token: unopened })).status).toBe(401)
    expect((await workerTurn({ audience: 'backoffice' })).status).toBe(401)
    expect((await workerTurn({ audience: 'partner' })).status).toBe(401)
    expect((await messages()).length).toBe(before)
  })

  it('takes a secret of 32 characters, and answers a body that is no object as the contract does', async () => {
    vi.stubEnv('VIDEO_WORKER_SECRET', 'k'.repeat(32))
    try {
      expect((await workerTurn({ worker: 'k'.repeat(32) })).status).toBe(200)
      const wrong = await workerTurn({ worker: 'k'.repeat(32), body: ['Bonjour'] })
      expect(wrong.status).toBe(400)
      expect(JSON.parse(wrong.text)).toEqual({ error: 'invalid', fields: { body: 'json_object' } })
    } finally {
      vi.stubEnv('VIDEO_WORKER_SECRET', WORKER)
    }
  })

  it('refuses the turns of a disabled user', async () => {
    await kit.db.update(t.appUser).set({ disabledAt: new Date() }).where(eq(t.appUser.id, client))
    try {
      expect((await workerTurn()).status).toBe(401)
    } finally {
      await kit.db.update(t.appUser).set({ disabledAt: null }).where(eq(t.appUser.id, client))
    }
  })

  it('stops a spoken turn the worker gives up, and frees the conversation at once', async () => {
    const before = await messages()
    // The model never answers: only the worker's going ends the turn.
    let asked = () => {}
    const called = new Promise<void>((resolve) => {
      asked = resolve
    })
    useChatModel(
      new MockLanguageModelV4({
        doStream: async () => {
          asked()
          return { stream: new ReadableStream({ start() {} }) }
        },
      }),
    )
    try {
      keptAlive.length = 0
      const worker = new AbortController()
      const cut = await workerTurn({ spoken: true, signal: worker.signal, read: false })
      expect(cut.status).toBe(200)
      await called
      worker.abort()
      expect(keptAlive.length).toBe(1)
      await keptAlive[0]
      // Given up before any word of hers: the question is forgotten, the conversation free.
      expect(await messages()).toEqual(before)
    } finally {
      useChatModel(answering('Bonjour, je vous écoute.'))
    }
    const next = await workerTurn({ spoken: true })
    expect(next.status).toBe(200)
    expect(next.text).toContain('Bonjour, je vous écoute.')
    // The spoken route is the worker's only.
    expect((await workerTurn({ spoken: true, token: investor, worker: null })).status).toBe(401)
  })

  it('leaves the portal’s call with a session as it was', async () => {
    // A session token is no turn token: the route reads it as the portal's.
    const asSession = await workerTurn({ token: investor, worker: null })
    expect(asSession.status).toBe(200)
  })
})

/** The worker's wake-up as its session opens: a GET on the spoken route, nothing in its body. */
async function workerWarm(
  options: { token?: string; worker?: string | null; audience?: string } = {},
) {
  const module = (await import(
    /* @vite-ignore */ path.join(
      import.meta.dirname,
      '../app/v1/[audience]/assistant/conversations/[id]/spoken-turns/route.ts',
    )
  )) as { GET: (r: Request, c: unknown) => Promise<Response> }
  const id = metadata.conversationId
  const headers: Record<string, string> = {
    authorization: `Bearer ${options.token ?? metadata.turnToken}`,
  }
  const worker = options.worker === undefined ? WORKER : options.worker
  if (worker !== null) headers[WORKER_SECRET_HEADER] = worker
  const response = await module.GET(
    new Request(`http://core.test/v1/investor/assistant/conversations/${id}/spoken-turns`, {
      headers,
    }),
    { params: Promise.resolve({ audience: options.audience ?? 'investor', id }) },
  )
  return { status: response.status, text: await response.text() }
}

describe('the worker’s wake-up as its session opens (14 December 2026)', () => {
  it('asks the model once, writes nothing, and answers 204', async () => {
    let asked = 0
    let bounded = false
    useChatModel(
      new MockLanguageModelV4({
        doGenerate: async (options) => {
          asked += 1
          // Bounded: a silent model holds the function no longer than `WARM_MS`.
          bounded = options.abortSignal instanceof AbortSignal
          return {
            content: [{ type: 'text', text: 'OK' }],
            finishReason: { unified: 'stop', raw: undefined },
            usage,
            warnings: [],
          }
        },
      }),
    )
    try {
      const before = await messages()
      const events = () =>
        kit.db.select().from(t.timelineEvent).where(eq(t.timelineEvent.actorUserId, client))
      const eventsBefore = (await events()).length
      const woken = await workerWarm()
      expect(woken.status).toBe(204)
      expect(woken.text).toBe('')
      expect(asked).toBe(1)
      expect(bounded).toBe(true)
      expect(await messages()).toEqual(before)
      expect((await events()).length).toBe(eventsBefore)
    } finally {
      useChatModel(answering('Bonjour, je vous écoute.'))
    }
  })

  it('answers 204 when the model fails', async () => {
    useChatModel(
      new MockLanguageModelV4({
        doGenerate: async () => {
          throw new Error('Resource exhausted')
        },
      }),
    )
    try {
      expect((await workerWarm()).status).toBe(204)
    } finally {
      useChatModel(answering('Bonjour, je vous écoute.'))
    }
  })

  it('answers 503 when there is no model, past the same checks', async () => {
    useChatModel(null)
    try {
      expect((await workerWarm()).status).toBe(503)
      expect((await workerWarm({ worker: null })).status).toBe(401)
    } finally {
      useChatModel(answering('Bonjour, je vous écoute.'))
    }
  })

  it('refuses whoever is not the worker with its token, as the spoken turns do', async () => {
    expect((await workerWarm({ worker: null })).status).toBe(401)
    expect((await workerWarm({ worker: 'x'.repeat(40) })).status).toBe(401)
    expect((await workerWarm({ token: investor, worker: null })).status).toBe(401)
    expect((await workerWarm({ token: investor })).status).toBe(401)
    expect((await workerWarm({ audience: 'backoffice' })).status).toBe(401)
  })
})
