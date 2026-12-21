// @vitest-environment node
// The portal's relay of Claire's conversations (#436): a Request as Node builds it (happy-dom
// drops `Origin`, a browser header), `core` faked.
import { readFileSync } from 'node:fs'
import { join } from 'node:path'
import { describe, expect, it, vi } from 'vitest'
import type { CallOptions } from '../core'
import { PINS_TIMEOUT_MS } from './pins'
import {
  assistantRoutes,
  PDF_TIMEOUT_MS,
  TURN_TIMEOUT_MS,
  targetOf,
  viewRoutes,
  viewTargetOf,
} from './relay'

const PORTAL = 'https://investor.example.test'
const ID = '0b6f2c4e-1d2a-4c3b-9e8f-7a6b5c4d3e2f'

type Seen = { path: string; options: CallOptions }

function fake(answer: () => Response) {
  const seen: Seen[] = []
  const call = (async (path: string, options: CallOptions = {}) => {
    seen.push({ path, options })
    return answer()
  }) as never
  return { seen, routes: assistantRoutes('investor', call) }
}

const request = (
  path: string,
  init: { method?: string; body?: unknown; origin?: string | null; cookie?: string | null } = {},
) =>
  new Request(`${PORTAL}/assistante/conversations${path}`, {
    method: init.method ?? 'GET',
    headers: {
      ...(init.cookie === null ? {} : { cookie: `iv_session=${init.cookie ?? 'tok'}` }),
      ...(init.origin === null ? {} : { origin: init.origin ?? PORTAL }),
      ...(init.body !== undefined ? { 'content-type': 'application/json' } : {}),
    },
    body: init.body !== undefined ? JSON.stringify(init.body) : undefined,
  })

const ctx = (path?: string[]) => ({ params: Promise.resolve({ path }) })

describe('the paths of the relay', () => {
  it('names the list, one conversation and its turns, and nothing else', () => {
    expect(targetOf(undefined)).toEqual({ kind: 'list' })
    expect(targetOf([ID])).toEqual({ kind: 'one', id: ID })
    expect(targetOf([ID, 'turns'])).toEqual({ kind: 'turns', id: ID })
    expect(targetOf([ID, 'reports'])).toEqual({ kind: 'reports', id: ID })
    expect(targetOf(['../me'])).toBeNull()
    expect(targetOf([ID, 'turns', 'x'])).toBeNull()
    expect(targetOf([ID, 'other'])).toBeNull()
    expect(targetOf([`${ID}x`])).toBeNull()
    expect(targetOf([`${ID}/../../me`])).toBeNull()
    expect(targetOf([ID.toUpperCase()])).toBeNull()
  })
})

describe('the portal’s relay of Claire', () => {
  it('lists the conversations with the caller’s session, and passes core’s answer', async () => {
    const { seen, routes } = fake(() => Response.json([{ id: ID }]))
    const answer = await routes.GET(request(''), ctx())
    expect(answer.status).toBe(200)
    expect(await answer.json()).toEqual([{ id: ID }])
    expect(seen.map((s) => [s.path, s.options.token, s.options.method])).toEqual([
      ['investor/assistant/conversations', 'tok', 'GET'],
    ])
  })

  it('opens a conversation on the chat’s channel, whatever the page asks', async () => {
    const { seen, routes } = fake(() => Response.json({ id: ID }, { status: 201 }))
    const answer = await routes.POST(
      request('', { method: 'POST', body: { channel: 'video', context: { screen: '/x' } } }),
      ctx(),
    )
    expect(answer.status).toBe(201)
    expect(seen[0]?.options.body).toEqual({ channel: 'chat', context: { screen: '/x' } })
  })

  it('passes a turn’s stream through unchanged, on the chat’s channel, with the locale asked', async () => {
    const stream = 'data: {"type":"start"}\n\ndata: [DONE]\n\n'
    const { seen, routes } = fake(
      () =>
        new Response(stream, { headers: { 'content-type': 'text/event-stream', 'x-core': '1' } }),
    )
    const answer = await routes.POST(
      request(`/${ID}/turns`, {
        method: 'POST',
        body: { text: 'Bonjour', locale: 'en', channel: 'video' },
      }),
      ctx([ID, 'turns']),
    )
    expect(answer.status).toBe(200)
    expect(answer.headers.get('content-type')).toBe('text/event-stream')
    expect(answer.headers.get('x-core')).toBeNull()
    expect(await answer.text()).toBe(stream)
    expect(seen[0]?.path).toBe(`investor/assistant/conversations/${ID}/turns`)
    expect(seen[0]?.options.body).toEqual({ text: 'Bonjour', channel: 'chat', locale: 'en' })
  })

  it('bounds a whole turn above core’s own bound, so that core ends it first', async () => {
    const text = readFileSync(
      join(__dirname, '../../../../apps/core/src/domain/assistant/turns.ts'),
      'utf8',
    )
    const core = Number(/TURN_TIMEOUT_MS = ([\d_]+)/.exec(text)?.[1]?.replace(/_/g, ''))
    expect(core > 0).toBe(true)
    expect(TURN_TIMEOUT_MS > core).toBe(true)
    const timeout = vi.spyOn(AbortSignal, 'timeout')
    const { seen, routes } = fake(
      () => new Response('data: [DONE]\n\n', { headers: { 'content-type': 'text/event-stream' } }),
    )
    await routes.POST(
      request(`/${ID}/turns`, { method: 'POST', body: { text: 'x' } }),
      ctx([ID, 'turns']),
    )
    expect(timeout).toHaveBeenCalledWith(TURN_TIMEOUT_MS)
    expect(seen[0]?.options.signal).toBe(timeout.mock.results[0]?.value)
    timeout.mockRestore()
  })

  it('takes a malformed session cookie for no session', async () => {
    const { seen, routes } = fake(() => Response.json([]))
    expect((await routes.GET(request('', { cookie: '%E0%A4%A' }), ctx())).status).toBe(401)
    expect(seen).toEqual([])
  })

  it('counts a body’s bytes, not its characters', async () => {
    const { seen, routes } = fake(() => Response.json({}))
    // 6 000 characters of three bytes each: under the bound in characters, over it in bytes.
    const answer = await routes.POST(
      request(`/${ID}/turns`, { method: 'POST', body: { text: '€'.repeat(6000) } }),
      ctx([ID, 'turns']),
    )
    expect(answer.status).toBe(400)
    expect(seen).toEqual([])
  })

  it('passes core’s refusal of a turn as it came: the day’s cap, no model', async () => {
    for (const [status, body] of [
      [429, { error: 'daily_cap', feature: 'assistant' }],
      [503, { error: 'assistant_unavailable' }],
    ] as const) {
      const { routes } = fake(() => Response.json(body, { status }))
      const answer = await routes.POST(
        request(`/${ID}/turns`, { method: 'POST', body: { text: 'x' } }),
        ctx([ID, 'turns']),
      )
      expect([answer.status, await answer.json()]).toEqual([status, body])
    }
  })

  it('reports an answer through core with the session, its hash, reason and details only (#1106)', async () => {
    const { seen, routes } = fake(() => Response.json({ reported: true, created: true }))
    const sent = await routes.POST(
      request(`/${ID}/reports`, {
        method: 'POST',
        body: { answerHash: 'a'.repeat(64), reason: 'wrong', details: 'x', userId: 'other' },
      }),
      ctx([ID, 'reports']),
    )
    expect(sent.status).toBe(200)
    expect(seen.map((s) => [s.path, s.options.method, s.options.body])).toEqual([
      [
        `investor/assistant/conversations/${ID}/reports`,
        'POST',
        { answerHash: 'a'.repeat(64), reason: 'wrong', details: 'x' },
      ],
    ])
    const read = await routes.GET(request(`/${ID}/reports`), ctx([ID, 'reports']))
    expect(read.status).toBe(405)
    const foreign = await routes.POST(
      request(`/${ID}/reports`, { method: 'POST', body: {}, origin: 'https://evil.example' }),
      ctx([ID, 'reports']),
    )
    expect([foreign.status, seen.length]).toEqual([403, 1])
  })

  it('deletes one conversation, and nothing else', async () => {
    const { seen, routes } = fake(() => Response.json({ deleted: true }))
    expect((await routes.DELETE(request(`/${ID}`, { method: 'DELETE' }), ctx([ID]))).status).toBe(
      200,
    )
    expect(seen[0]?.options.method).toBe('DELETE')
    expect((await routes.DELETE(request('', { method: 'DELETE' }), ctx())).status).toBe(405)
  })

  it('refuses before core: no session, another origin, an unknown path, a body too large or not JSON', async () => {
    const { seen, routes } = fake(() => Response.json({}))
    const refused = [
      [await routes.GET(request('', { cookie: null }), ctx()), 401],
      [
        await routes.POST(
          request('', { method: 'POST', body: {}, origin: 'https://evil.test' }),
          ctx(),
        ),
        403,
      ],
      [await routes.POST(request('', { method: 'POST', body: {}, origin: null }), ctx()), 403],
      [await routes.DELETE(request(`/${ID}`, { method: 'DELETE', origin: null }), ctx([ID])), 403],
      [await routes.GET(request('/x'), ctx(['x'])), 404],
      [await routes.GET(request(`/${ID}/turns`), ctx([ID, 'turns'])), 405],
      [await routes.POST(request(`/${ID}`, { method: 'POST', body: {} }), ctx([ID])), 405],
      [
        await routes.POST(
          request(`/${ID}/turns`, { method: 'POST', body: { text: 'x'.repeat(20_000) } }),
          ctx([ID, 'turns']),
        ),
        400,
      ],
      [
        await routes.POST(
          new Request(`${PORTAL}/assistante/conversations`, {
            method: 'POST',
            headers: { cookie: 'iv_session=tok', origin: PORTAL },
            body: '[1]',
          }),
          ctx(),
        ),
        400,
      ],
    ] as const
    expect(refused.map(([r]) => r.status)).toEqual(refused.map(([, s]) => s))
    expect(seen).toEqual([])
  })

  it('says the assistant failed when core cannot be reached', async () => {
    const routes = assistantRoutes('investor', (async () => {
      throw new Error('down')
    }) as never)
    const answer = await routes.GET(request(''), ctx())
    expect([answer.status, await answer.json()]).toEqual([502, { error: 'assistant_failed' }])
  })
})

describe('the relay of a view (#447)', () => {
  const PIN = '1b6f2c4e-1d2a-4c3b-9e8f-7a6b5c4d3e2f'
  const views = (answer: () => Response) => {
    const seen: Seen[] = []
    const call = (async (path: string, options: CallOptions = {}) => {
      seen.push({ path, options })
      return answer()
    }) as never
    return { seen, routes: viewRoutes('partner', call) }
  }
  const at = (path: string, init: Parameters<typeof request>[1] = {}) => {
    const r = request('', init)
    return new Request(`${PORTAL}/assistante/vues${path}`, r)
  }
  const body = { conversationId: ID, toolCallId: 'call_7-x' }

  it('names the pins, one pin, its PDF and the PDF of an answer’s view, nothing else', () => {
    expect(
      [
        ['pins'],
        ['pdf'],
        ['pins', PIN],
        ['pins', PIN, 'pdf'],
        ['pins', 'x'],
        ['pins', 'x', 'pdf'],
        ['pins', PIN, 'x'],
        ['pins', PIN, 'pdf', 'x'],
        ['pdf', PIN],
        [],
        undefined,
      ].map((p) => viewTargetOf(p)),
    ).toEqual([
      { kind: 'pins' },
      { kind: 'pdf' },
      { kind: 'pin', id: PIN },
      { kind: 'pinpdf', id: PIN },
      null,
      null,
      null,
      null,
      null,
      null,
      null,
    ])
  })

  it('reads the pins with the session and the locale, from a link or a fetch with no Origin', async () => {
    const timeout = vi.spyOn(AbortSignal, 'timeout')
    const { seen, routes } = views(() => Response.json({ items: [] }))
    const answer = await routes.GET(
      new Request(`${PORTAL}/assistante/vues/pins?locale=en`, {
        headers: { cookie: 'iv_session=tok' },
      }),
      ctx(['pins']),
    )
    expect([answer.status, await answer.json()]).toEqual([200, { items: [] }])
    expect(seen.map((s) => [s.path, s.options.method, s.options.token])).toEqual([
      ['partner/assistant/pins?locale=en', undefined, 'tok'],
    ])
    // Core fills each pin: bounded as a home's read is.
    expect(timeout).toHaveBeenCalledWith(PINS_TIMEOUT_MS)
    expect(seen[0]?.options.signal).toBe(timeout.mock.results[0]?.value)
    timeout.mockRestore()
  })

  it('asks core for the titles alone when the chat does, and for nothing else it names (#510)', async () => {
    const { seen, routes } = views(() => Response.json({ items: [], max: 12 }))
    for (const query of ['?locale=fr&fill=false', '?fill=false', '?locale=fr&fill=no&x=1']) {
      await routes.GET(
        new Request(`${PORTAL}/assistante/vues/pins${query}`, {
          headers: { cookie: 'iv_session=tok' },
        }),
        ctx(['pins']),
      )
    }
    expect(seen.map((s) => s.path)).toEqual([
      'partner/assistant/pins?locale=fr&fill=false',
      'partner/assistant/pins?fill=false',
      'partner/assistant/pins?locale=fr',
    ])
  })

  it('passes a pinned view’s PDF through, bounded like an answer’s, its locale fr or en only', async () => {
    const timeout = vi.spyOn(AbortSignal, 'timeout')
    const { seen, routes } = views(
      () =>
        new Response(new Uint8Array([37, 80]), {
          headers: {
            'content-type': 'application/pdf',
            'content-disposition': 'inline; filename="onevest-vue-b-2026-12-01.pdf"',
          },
        }),
    )
    const answer = await routes.GET(
      at(`/pins/${PIN}/pdf?locale=de`, { origin: null }),
      ctx(['pins', PIN, 'pdf']),
    )
    expect(seen[0]?.path).toBe(`partner/assistant/pins/${PIN}/pdf`)
    expect(seen[0]?.options.signal).toBe(timeout.mock.results[0]?.value)
    expect(timeout).toHaveBeenCalledWith(PDF_TIMEOUT_MS)
    timeout.mockRestore()
    expect([...answer.headers.entries()].sort()).toEqual([
      ['cache-control', 'private, no-store'],
      ['content-disposition', 'inline; filename="onevest-vue-b-2026-12-01.pdf"'],
      ['content-type', 'application/pdf'],
    ])
    expect([...new Uint8Array(await answer.arrayBuffer())]).toEqual([37, 80])
  })

  it('pins and unpins through core with the session, the view named and nothing else', async () => {
    const { seen, routes } = views(() => Response.json({ id: PIN }, { status: 201 }))
    const pinned = await routes.POST(
      at('/pins', { method: 'POST', body: { ...body, title: 'x', locale: 'de' } }),
      ctx(['pins']),
    )
    expect([pinned.status, await pinned.json()]).toEqual([201, { id: PIN }])
    await routes.DELETE(at(`/pins/${PIN}`, { method: 'DELETE' }), ctx(['pins', PIN]))
    expect(seen.map((s) => [s.path, s.options.method, s.options.body, s.options.token])).toEqual([
      ['partner/assistant/pins', 'POST', body, 'tok'],
      [`partner/assistant/pins/${PIN}`, 'DELETE', undefined, 'tok'],
    ])
  })

  it('names one chart of the view by its place, never a place that is none (D0 v144)', async () => {
    const { seen, routes } = views(() => Response.json({ id: PIN }, { status: 201 }))
    const chart = await routes.POST(
      at('/pins', { method: 'POST', body: { ...body, component: 1 } }),
      ctx(['pins']),
    )
    expect(chart.status).toBe(201)
    expect(seen[0]?.options.body).toEqual({ ...body, component: 1 })
    const refused: number[] = []
    for (const component of [-1, 1.5, '1', 6, 40000]) {
      const answer = await routes.POST(
        at('/pins', { method: 'POST', body: { ...body, component } }),
        ctx(['pins']),
      )
      refused.push(answer.status)
    }
    expect(refused).toEqual([400, 400, 400, 400, 400])
    // null is the whole view, as core reads it.
    await routes.POST(
      at('/pins', { method: 'POST', body: { ...body, component: null } }),
      ctx(['pins']),
    )
    expect(seen.at(-1)?.options.body).toEqual(body)
    // An answer's PDF prints the whole view, whatever chart the body names.
    await routes.POST(at('/pdf', { method: 'POST', body: { ...body, component: 1 } }), ctx(['pdf']))
    expect(seen.at(-1)?.options.body).toEqual(body)
  })

  it('passes core’s PDF through, its name kept, never stored', async () => {
    const { seen, routes } = views(
      () =>
        new Response(new Uint8Array([37, 80, 68, 70]), {
          headers: {
            'content-type': 'application/pdf',
            'content-disposition': 'inline; filename="onevest-vue-a-2026-12-01.pdf"',
            'set-cookie': 'x=1',
          },
        }),
    )
    const answer = await routes.POST(
      at('/pdf', { method: 'POST', body: { ...body, locale: 'en' } }),
      ctx(['pdf']),
    )
    expect(seen[0]?.path).toBe('partner/assistant/views/pdf')
    expect(seen[0]?.options.body).toEqual({ ...body, locale: 'en' })
    expect([...answer.headers.entries()].sort()).toEqual([
      ['cache-control', 'private, no-store'],
      ['content-disposition', 'inline; filename="onevest-vue-a-2026-12-01.pdf"'],
      ['content-type', 'application/pdf'],
    ])
    expect([...new Uint8Array(await answer.arrayBuffer())]).toEqual([37, 80, 68, 70])
  })

  it('drops a name that is not a plain file name', async () => {
    const { routes } = views(
      () =>
        new Response(new Uint8Array([1]), {
          headers: {
            'content-type': 'application/pdf',
            'content-disposition': 'attachment; filename="../vue a;b.pdf"',
          },
        }),
    )
    const answer = await routes.POST(at('/pdf', { method: 'POST', body }), ctx(['pdf']))
    expect(answer.headers.get('content-disposition')).toBe('inline')
  })

  it('passes a 200 that is not a PDF as JSON, never relabelled', async () => {
    const { routes } = views(() => Response.json({ odd: true }))
    const answer = await routes.POST(at('/pdf', { method: 'POST', body }), ctx(['pdf']))
    expect([answer.headers.get('content-type'), await answer.json()]).toEqual([
      'application/json',
      { odd: true },
    ])
  })

  it('passes only French or English, bounds the wait, and names no file core did not', async () => {
    const timeout = vi.spyOn(AbortSignal, 'timeout')
    const { seen, routes } = views(
      () => new Response(new Uint8Array([1]), { headers: { 'content-type': 'application/pdf' } }),
    )
    const answer = await routes.POST(
      at('/pdf', { method: 'POST', body: { ...body, locale: 'de' } }),
      ctx(['pdf']),
    )
    expect(seen[0]?.options.body).toEqual(body)
    expect(timeout).toHaveBeenCalledWith(PDF_TIMEOUT_MS)
    expect(seen[0]?.options.signal).toBe(timeout.mock.results[0]?.value)
    timeout.mockRestore()
    expect(answer.headers.get('content-disposition')).toBe('inline')
  })

  it('pins nothing in the back office (D3 `BO-47-vue`), and prints there', async () => {
    const seen: Seen[] = []
    const routes = viewRoutes('backoffice', (async (path: string, options: CallOptions = {}) => {
      seen.push({ path, options })
      return new Response(new Uint8Array([1]), { headers: { 'content-type': 'application/pdf' } })
    }) as never)
    const statuses = [
      (await routes.POST(at('/pins', { method: 'POST', body }), ctx(['pins']))).status,
      (await routes.DELETE(at(`/pins/${PIN}`, { method: 'DELETE' }), ctx(['pins', PIN]))).status,
      (await routes.GET(at('/pins'), ctx(['pins']))).status,
      (await routes.GET(at(`/pins/${PIN}/pdf`), ctx(['pins', PIN, 'pdf']))).status,
      (await routes.POST(at('/pdf', { method: 'POST', body }), ctx(['pdf']))).status,
    ]
    expect(statuses).toEqual([404, 404, 404, 404, 200])
    expect(seen.map((s) => s.path)).toEqual(['backoffice/assistant/views/pdf'])
  })

  it('passes core’s refusal of a PDF as JSON', async () => {
    const { routes } = views(() => Response.json({ error: 'not_found' }, { status: 404 }))
    const answer = await routes.POST(at('/pdf', { method: 'POST', body }), ctx(['pdf']))
    expect([answer.status, await answer.json()]).toEqual([404, { error: 'not_found' }])
  })

  it('refuses another origin, no session, a bad path, method or body, before core', async () => {
    const { seen, routes } = views(() => Response.json({}))
    const statuses = [
      (
        await routes.POST(
          at('/pins', { method: 'POST', body, origin: 'https://evil.test' }),
          ctx(['pins']),
        )
      ).status,
      (await routes.POST(at('/pins', { method: 'POST', body, cookie: null }), ctx(['pins'])))
        .status,
      (await routes.POST(at('/x', { method: 'POST', body }), ctx(['x']))).status,
      (await routes.POST(at(`/pins/${PIN}`, { method: 'POST', body }), ctx(['pins', PIN]))).status,
      (await routes.DELETE(at('/pins', { method: 'DELETE' }), ctx(['pins']))).status,
      (await routes.GET(at('/pdf'), ctx(['pdf']))).status,
      (await routes.GET(at(`/pins/${PIN}`), ctx(['pins', PIN]))).status,
      (await routes.GET(at('/pins', { cookie: null }), ctx(['pins']))).status,
      (
        await routes.POST(
          at(`/pins/${PIN}/pdf`, { method: 'POST', body }),
          ctx(['pins', PIN, 'pdf']),
        )
      ).status,
      (
        await routes.POST(
          at('/pins', { method: 'POST', body: { ...body, toolCallId: 'x'.repeat(201) } }),
          ctx(['pins']),
        )
      ).status,
      (
        await routes.POST(
          at('/pdf', { method: 'POST', body: { ...body, conversationId: 'x' } }),
          ctx(['pdf']),
        )
      ).status,
    ]
    expect(statuses).toEqual([403, 401, 404, 405, 405, 405, 405, 401, 405, 400, 400])
    expect(seen).toEqual([])
  })
})
