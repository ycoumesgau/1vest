import { readFileSync } from 'node:fs'
import { join } from 'node:path'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { core } from '../core'
import { type GuideRun, guideApi, type JourneyStep } from './api'
import { journeyRoutes } from './run-routes'

/**
 * The guide's routes of a portal (PRD 50, DL-01, DL-04 to DL-11; step G3): a step is played in its
 * application with its profile, the run is marked on this application only, the guide moves one
 * step at a time and ends on the last, and a page of another site opens nothing: a route that may
 * open a session is a form posted from one of the three portals, never a GET.
 */
const RUN = '0a1b2c3d-0000-4000-8000-000000000001'
const MARK = '0a1b2c3d-0000-4000-8000-0000000000aa'
const URLS = {
  INVESTOR_URL: 'https://investor.1vest.app',
  PARTNER_URL: 'https://partner.1vest.app',
  BACKOFFICE_URL: 'https://bo.1vest.app',
}
const X7: JourneyStep[] = [
  { app: 'partner', profile: 'other-adviser', at: '/', reach: '^/clients$' },
  { app: 'backoffice', profile: 'staff-admin', at: '/', reach: '^/$' },
  { app: 'backoffice', profile: 'staff-admin', at: '/administration', reach: '^/a$' },
]
const held = (step: number, steps = X7): GuideRun => ({
  run: {
    id: RUN,
    journey: 'X7',
    entry: 'compliance',
    state: 'started',
    step,
    mine: true,
    startedAt: '2026-12-07T10:00:00Z',
    endedAt: null,
  },
  steps,
})
const profile = (key: string, audience: 'partner' | 'backoffice', userId: string) => ({
  key,
  userId,
  name: key,
  civility: 'Mme' as const,
  audience,
  role: 'adviser' as const,
  place: null,
})

beforeEach(() => {
  for (const [name, value] of Object.entries(URLS)) vi.stubEnv(name, value)
  vi.spyOn(core, 'profiles').mockResolvedValue({
    status: 200,
    body: {
      items: [
        profile('other-adviser', 'partner', 'u-other'),
        profile('staff-admin', 'backoffice', 'u-admin'),
      ],
    },
  } as never)
})
afterEach(() => {
  vi.restoreAllMocks()
  vi.unstubAllEnvs()
})

const cookies = (response: Response) => response.headers.getSetCookie()
/**
 * Where a handed-over run is posted: the action of the page `handOver` answers, which posts it
 * from this origin. Null when the answer is no such page.
 */
async function handedTo(response: Response) {
  if (response.status !== 200) return null
  const page = await response.clone().text()
  return /<form method="post" action="([^"]+)">/.exec(page)?.[1]?.replaceAll('&amp;', '&') ?? null
}
const runCookie = (response: Response) =>
  cookies(response).find((c) => c.startsWith('iv_journey_run='))

/** A form of the guide posted from a page of a portal (the partner's by default). */
function posted(
  url: string,
  headers: Record<string, string> = {},
  fields: Record<string, string> = {},
) {
  return new Request(url, {
    method: 'POST',
    headers: { cookie: `iv_visitor=${MARK}`, origin: 'https://partner.1vest.app', ...headers },
    body: new URLSearchParams(fields),
  })
}

describe('« Reprendre »: the step in its application, with its profile', () => {
  it('sends a step of another application to that application’s « Reprendre »', async () => {
    vi.spyOn(guideApi, 'run').mockResolvedValue(held(2))
    const open = vi.spyOn(core, 'openProfile')
    const answer = await journeyRoutes('partner').resume(
      posted(`https://partner.1vest.app/parcours/reprendre?run=${RUN}`),
    )
    // A page of this portal posts the form there: a 307 would carry `Origin: null` (8 December).
    expect(answer.headers.get('location')).toBe(null)
    expect(await handedTo(answer)).toBe(`https://bo.1vest.app/parcours/reprendre?run=${RUN}`)
    expect(answer.headers.get('content-type')).toBe('text/html; charset=utf-8')
    expect(answer.headers.get('cache-control')).toBe('no-store')
    expect(open).not.toHaveBeenCalled()
    expect(runCookie(answer)).toBe(undefined)
  })

  it('plays no step on the home’s host, even of the investor’s application', async () => {
    vi.spyOn(guideApi, 'run').mockResolvedValue(
      held(1, [{ app: 'investor', profile: 'client-1', at: '/', reach: '^/$' }]),
    )
    const answer = await journeyRoutes('investor').resume(
      posted(`https://1vest.app/parcours/reprendre?run=${RUN}`),
    )
    expect(await handedTo(answer)).toBe(`https://investor.1vest.app/parcours/reprendre?run=${RUN}`)
  })

  it('opens the step’s profile, marks the run on this application only, opens its page', async () => {
    vi.spyOn(guideApi, 'run').mockResolvedValue(held(1))
    const open = vi.spyOn(core, 'openProfile').mockResolvedValue({
      status: 201,
      body: { token: 'tok', expiresAt: new Date(Date.now() + 3_600_000).toISOString() },
    } as never)
    const close = vi.spyOn(core, 'closeSession').mockResolvedValue({ status: 204 } as never)
    vi.spyOn(core, 'me').mockResolvedValue({
      status: 200,
      body: { user: { id: 'u-someone-else' } },
    } as never)
    const answer = await journeyRoutes('partner').resume(
      posted(`https://partner.1vest.app/parcours/reprendre?run=${RUN}`, {
        cookie: `iv_visitor=${MARK}; iv_session=old`,
      }),
    )
    expect(answer.headers.get('location')).toBe('https://partner.1vest.app/')
    expect(open.mock.calls[0]?.slice(0, 2)).toEqual(['partner', 'other-adviser'])
    expect(close).toHaveBeenCalledTimes(1)
    const mark = runCookie(answer) ?? ''
    expect(mark.startsWith(`iv_journey_run=${RUN};`)).toBe(true)
    expect(mark.toLowerCase().includes('domain=')).toBe(false)
    expect(mark.toLowerCase().includes('httponly')).toBe(true)
    expect(cookies(answer).some((c) => c.startsWith('iv_session=tok;'))).toBe(true)
  })

  it('keeps the guide’s corner a relay brings, host-only, and hands it on (D0 v137)', async () => {
    vi.spyOn(guideApi, 'run').mockResolvedValue(held(1))
    vi.spyOn(core, 'me').mockResolvedValue({
      status: 200,
      body: { user: { id: 'u-other' } },
    } as never)
    const corner = (answer: Response) =>
      cookies(answer as never).find((c) => c.startsWith('iv_guide_corner='))
    const kept = await journeyRoutes('partner').resume(
      posted(
        `https://partner.1vest.app/parcours/reprendre?run=${RUN}`,
        { cookie: `iv_visitor=${MARK}; iv_session=mine` },
        { corner: 'top-left' },
      ),
    )
    const set = corner(kept) ?? ''
    expect(set.startsWith(`iv_guide_corner=${RUN}.top-left;`)).toBe(true)
    // Host-only, as every cookie but the mark (ADR point C), and the page's script writes it too.
    expect(set.toLowerCase().includes('domain=')).toBe(false)
    expect(set.toLowerCase().includes('httponly')).toBe(false)
    // Not one of the four corners: nothing kept.
    const odd = await journeyRoutes('partner').resume(
      posted(`https://partner.1vest.app/parcours/reprendre?run=${RUN}&corner=middle`, {
        cookie: `iv_visitor=${MARK}; iv_session=mine`,
      }),
    )
    expect(corner(odd)).toBe(undefined)
    // A step of another application: the corner goes on to it.
    vi.spyOn(guideApi, 'run').mockResolvedValue(held(2))
    const on = await journeyRoutes('partner').resume(
      posted(
        `https://partner.1vest.app/parcours/reprendre?run=${RUN}`,
        {},
        { corner: 'top-right' },
      ),
    )
    expect(await handedTo(on)).toBe(
      `https://bo.1vest.app/parcours/reprendre?run=${RUN}&corner=top-right`,
    )
  })

  it('keeps a session that already is the step’s profile', async () => {
    vi.spyOn(guideApi, 'run').mockResolvedValue(held(1))
    vi.spyOn(core, 'me').mockResolvedValue({
      status: 200,
      body: { user: { id: 'u-other' } },
    } as never)
    const open = vi.spyOn(core, 'openProfile')
    const answer = await journeyRoutes('partner').resume(
      posted(`https://partner.1vest.app/parcours/reprendre?run=${RUN}`, {
        cookie: `iv_visitor=${MARK}; iv_session=mine`,
      }),
    )
    expect(open).not.toHaveBeenCalled()
    expect(runCookie(answer)?.startsWith(`iv_journey_run=${RUN};`)).toBe(true)
    expect(cookies(answer).some((c) => c.startsWith('iv_session='))).toBe(false)
  })

  it('opens nothing for a run this browser does not hold, or one that is over', async () => {
    const open = vi.spyOn(core, 'openProfile')
    for (const run of [null, { ...held(1), run: { ...held(1).run, state: 'ended' as const } }]) {
      vi.spyOn(guideApi, 'run').mockResolvedValue(run)
      const answer = await journeyRoutes('partner').resume(
        posted(`https://partner.1vest.app/parcours/reprendre?run=${RUN}`),
      )
      expect(answer.headers.get('location')).toBe('https://partner.1vest.app/')
      expect(runCookie(answer)).toBe(undefined)
    }
    expect(open).not.toHaveBeenCalled()
  })

  it('opens nothing from another site’s page; a page of another portal posts', async () => {
    const read = vi.spyOn(guideApi, 'run').mockResolvedValue(held(1))
    const open = vi.spyOn(core, 'openProfile').mockResolvedValue({
      status: 201,
      body: { token: 'tok', expiresAt: new Date(Date.now() + 3_600_000).toISOString() },
    } as never)
    const url = `https://partner.1vest.app/parcours/reprendre?run=${RUN}`
    for (const origin of ['https://evil.test', 'null']) {
      const answer = await journeyRoutes('partner').resume(posted(url, { origin }))
      expect(answer.headers.get('location')).toBe('https://partner.1vest.app/')
    }
    expect(read).not.toHaveBeenCalled()
    expect(open).not.toHaveBeenCalled()
    const relayed = await journeyRoutes('partner').resume(
      posted(url, { origin: 'https://investor.1vest.app' }),
    )
    expect(relayed.headers.get('location')).toBe('https://partner.1vest.app/')
    expect(open).toHaveBeenCalledTimes(1)
  })

  it('takes the form of each page that posts it: the three portals and the home', async () => {
    vi.spyOn(guideApi, 'run').mockResolvedValue(held(1))
    const open = vi.spyOn(core, 'openProfile').mockResolvedValue({
      status: 201,
      body: { token: 'tok', expiresAt: new Date(Date.now() + 3_600_000).toISOString() },
    } as never)
    const url = `https://partner.1vest.app/parcours/reprendre?run=${RUN}`
    // « Commencer » on the home posts here; a relay, from the application before; the page that
    // hands a run over, from the application or the home it leaves.
    const pages = [
      'https://1vest.app',
      'https://investor.1vest.app',
      'https://partner.1vest.app',
      'https://bo.1vest.app',
    ]
    for (const origin of pages) {
      const answer = await journeyRoutes('partner').resume(posted(url, { origin }))
      expect(answer.headers.get('location'), origin).toBe('https://partner.1vest.app/')
    }
    expect(open).toHaveBeenCalledTimes(pages.length)
    // On the `vercel.app` addresses the home is the investor portal's own `/demo`: `1vest.app`
    // is then another site.
    vi.stubEnv('INVESTOR_URL', 'https://investor-demo.vercel.app')
    const away = await journeyRoutes('partner').resume(posted(url, { origin: 'https://1vest.app' }))
    expect(away.headers.get('location')).toBe('https://partner.1vest.app/')
    expect(open).toHaveBeenCalledTimes(pages.length)
    await journeyRoutes('partner').resume(
      posted(url, { origin: 'https://investor-demo.vercel.app' }),
    )
    expect(open).toHaveBeenCalledTimes(pages.length + 1)
  })

  it('opens the step’s profile among this application’s only', async () => {
    vi.spyOn(guideApi, 'run').mockResolvedValue(held(1))
    vi.spyOn(core, 'profiles').mockResolvedValue({
      status: 200,
      body: { items: [profile('other-adviser', 'backoffice', 'u-other')] },
    } as never)
    const open = vi.spyOn(core, 'openProfile')
    const answer = await journeyRoutes('partner').resume(
      posted(`https://partner.1vest.app/parcours/reprendre?run=${RUN}`),
    )
    expect(answer.headers.get('location')).toBe('https://partner.1vest.app/')
    expect(open).not.toHaveBeenCalled()
    expect(runCookie(answer)).toBe(undefined)
  })

  it('finds the run in progress of a journey posted by the catalogue', async () => {
    vi.spyOn(guideApi, 'journeys').mockResolvedValue([])
    const runs = vi
      .spyOn(await import('./api'), 'guideRuns')
      .mockResolvedValue([
        { ...held(1).run, id: '0a1b2c3d-0000-4000-8000-000000000009', state: 'ended' },
        held(2).run,
      ])
    const read = vi.spyOn(guideApi, 'run').mockResolvedValue(held(2))
    const answer = await journeyRoutes('partner').resume(
      posted('https://partner.1vest.app/parcours/reprendre', {}, { journey: 'X7' }),
    )
    expect(runs).toHaveBeenCalledTimes(1)
    expect(read.mock.calls[0]?.[1]).toBe(RUN)
    expect(await handedTo(answer)).toBe(`https://bo.1vest.app/parcours/reprendre?run=${RUN}`)
  })

  it('says why a profile was not opened: the day’s cap, or a refusal', async () => {
    vi.spyOn(guideApi, 'run').mockResolvedValue(held(1))
    const open = vi.spyOn(core, 'openProfile')
    const url = `https://partner.1vest.app/parcours/reprendre?run=${RUN}`
    for (const [status, where] of [
      [429, '/connexion?erreur=limite'],
      [403, '/connexion?erreur=profil'],
    ] as const) {
      open.mockResolvedValueOnce({ status, body: null } as never)
      const answer = await journeyRoutes('partner').resume(posted(url))
      expect(answer.headers.get('location')).toBe(`https://partner.1vest.app${where}`)
      expect(runCookie(answer)).toBe(undefined)
      expect(cookies(answer).some((c) => c.startsWith('iv_session='))).toBe(false)
    }
  })

  it('sends nothing to an application whose address is not set', async () => {
    vi.stubEnv('BACKOFFICE_URL', '')
    vi.spyOn(guideApi, 'run').mockResolvedValue(held(2))
    const answer = await journeyRoutes('partner').resume(
      posted(`https://partner.1vest.app/parcours/reprendre?run=${RUN}`),
    )
    expect([answer.status, answer.headers.get('location')]).toEqual([
      303,
      'https://partner.1vest.app/',
    ])
  })
})

describe('the routes that may open a session', () => {
  it('take a form posted, never a GET, in the three applications', () => {
    const root = join(__dirname, '../../../../apps')
    for (const app of ['investor', 'partner', 'backoffice'])
      for (const route of ['commencer', 'reprendre', 'rejouer', 'piece']) {
        const source = readFileSync(join(root, app, 'src/app/parcours', route, 'route.ts'), 'utf8')
        expect(/export const POST\b/.test(source), `${app} ${route}`).toBe(true)
        expect(/export (const|async function|function) GET\b/.test(source), `${app} ${route}`).toBe(
          false,
        )
      }
  })
})

describe('« Rejouer »', () => {
  const replay = (origin: string) =>
    journeyRoutes('partner').replay(
      posted('https://partner.1vest.app/parcours/rejouer', { origin }, { journey: 'X7' }),
    )

  it('starts the journey from its first entry and plays it, from this portal’s page only', async () => {
    vi.spyOn(guideApi, 'journeys').mockResolvedValue([
      { id: 'X7', entries: [{ id: 'compliance', professions: ['compliance'] }] },
    ] as never)
    const start = vi.spyOn(guideApi, 'start').mockResolvedValue({ status: 201, body: held(1).run })
    vi.spyOn(guideApi, 'run').mockResolvedValue(held(2))
    expect((await replay('https://evil.test')).headers.get('location')).toBe(
      'https://partner.1vest.app/',
    )
    expect(start).not.toHaveBeenCalled()
    const answer = await replay('https://partner.1vest.app')
    expect(start.mock.calls[0]?.slice(1)).toEqual(['X7', 'compliance'])
    expect(await handedTo(answer)).toBe(`https://bo.1vest.app/parcours/reprendre?run=${RUN}`)
  })
})

describe('« Commencer »', () => {
  const post = (body: unknown, origin = 'https://1vest.app') =>
    journeyRoutes('investor').start(
      new Request('https://1vest.app/parcours/commencer', {
        method: 'POST',
        headers: { origin, 'content-type': 'application/json', cookie: `iv_visitor=${MARK}` },
        body: JSON.stringify(body),
      }),
    )

  it('starts the run and says where its first step is played', async () => {
    const start = vi.spyOn(guideApi, 'start').mockResolvedValue({ status: 201, body: held(1).run })
    vi.spyOn(guideApi, 'run').mockResolvedValue(held(1))
    const answer = await post({ journey: 'X7', entry: 'compliance' })
    expect(answer.status).toBe(201)
    expect(await answer.json()).toEqual({
      run: RUN,
      href: `https://partner.1vest.app/parcours/reprendre?run=${RUN}`,
    })
    expect(start.mock.calls[0]?.slice(1)).toEqual(['X7', 'compliance'])
  })

  it('refuses another site’s page, and a journey `core` does not offer', async () => {
    const start = vi.spyOn(guideApi, 'start').mockResolvedValue({ status: 404, body: null })
    expect((await post({ journey: 'X7', entry: 'compliance' }, 'https://evil.test')).status).toBe(
      403,
    )
    expect(start).not.toHaveBeenCalled()
    expect((await post({ journey: 'J1', entry: 'adviser' })).status).toBe(404)
    expect((await post({ journey: '../x', entry: 'adviser' })).status).toBe(404)
    expect(start).toHaveBeenCalledTimes(1)
  })

  it('says the day’s starts are spent apart from a journey not offered (DL-16)', async () => {
    vi.spyOn(guideApi, 'start').mockResolvedValue({ status: 429, body: null })
    const answer = await post({ journey: 'J1', entry: 'adviser' })
    expect([answer.status, await answer.json()]).toEqual([429, { error: 'daily_cap' }])
  })
})

describe('the guide’s moves', () => {
  const post = (body: unknown, origin = 'https://bo.1vest.app') =>
    journeyRoutes('backoffice').step(
      new Request('https://bo.1vest.app/parcours/etape', {
        method: 'POST',
        headers: {
          origin,
          'content-type': 'application/json',
          cookie: `iv_visitor=${MARK}; iv_journey_run=${RUN}`,
        },
        body: JSON.stringify(body),
      }),
    )

  it('moves one step forward, and says where the next one is played', async () => {
    vi.spyOn(guideApi, 'run').mockResolvedValue(held(2))
    const move = vi.spyOn(guideApi, 'move').mockResolvedValue({ status: 200, body: held(3).run })
    expect((await post({ step: 2 })).status).toBe(422)
    expect((await post({ step: 4 })).status).toBe(422)
    expect(move).not.toHaveBeenCalled()
    const answer = await post({ step: 3 })
    expect(await answer.json()).toEqual({ step: 3, href: `/parcours/reprendre?run=${RUN}` })
    expect(move).toHaveBeenCalledWith(expect.anything(), RUN, { step: 3 })
  })

  it('jumps as far as the file went without a relay (`ahead`), never further', async () => {
    const four = [...X7, { app: 'backoffice', profile: 'staff-admin', at: '/', reach: '^/b$' }]
    vi.spyOn(guideApi, 'run').mockResolvedValue({ ...held(1, four as JourneyStep[]), ahead: 3 })
    const move = vi.spyOn(guideApi, 'move').mockResolvedValue({ status: 200, body: held(3).run })
    expect((await post({ step: 4 })).status).toBe(422)
    expect(move).not.toHaveBeenCalled()
    expect((await post({ step: 3 })).status).toBe(200)
    expect(move).toHaveBeenCalledWith(expect.anything(), RUN, { step: 3 })
  })

  it('moves no further than the last step', async () => {
    vi.spyOn(guideApi, 'run').mockResolvedValue(held(3))
    const move = vi.spyOn(guideApi, 'move')
    expect((await post({ step: 4 })).status).toBe(422)
    expect(move).not.toHaveBeenCalled()
  })

  it('ends on the last step only, and forgets the run on this application', async () => {
    const move = vi.spyOn(guideApi, 'move').mockResolvedValue({ status: 200, body: held(3).run })
    vi.spyOn(guideApi, 'run').mockResolvedValue(held(2))
    expect((await post({ end: true })).status).toBe(422)
    expect(move).not.toHaveBeenCalled()
    vi.spyOn(guideApi, 'run').mockResolvedValue(held(3))
    const ended = await post({ end: true })
    expect(ended.status).toBe(200)
    expect(move).toHaveBeenCalledWith(expect.anything(), RUN, { state: 'ended' })
    expect(runCookie(ended)?.includes('Max-Age=0')).toBe(true)
  })

  it('leaves without ending: the run stays, its mark here goes', async () => {
    const move = vi.spyOn(guideApi, 'move')
    const left = await post({ leave: true })
    expect(left.status).toBe(200)
    expect(runCookie(left)?.includes('Max-Age=0')).toBe(true)
    expect(move).not.toHaveBeenCalled()
  })

  it('refuses another site’s page', async () => {
    const move = vi.spyOn(guideApi, 'move')
    expect((await post({ leave: true }, 'https://evil.test')).status).toBe(403)
    expect(move).not.toHaveBeenCalled()
  })
})

describe('a journey to play: its file’s client, its file, its sample pieces', () => {
  const J1: JourneyStep[] = [
    { app: 'partner', profile: 'other-adviser', at: '/clients/h', reach: '^/x$', file: 'ordered' },
    {
      app: 'investor',
      profile: 'run-client',
      at: '/souscriptions/o',
      reach: '^/y$',
      file: 'signed',
    },
  ]
  const run = (validated: boolean | null): GuideRun => ({
    ...held(2, J1),
    run: { ...held(2, J1).run, journey: 'J1', entry: 'client' },
    validated,
    file: { holderId: 'h', userId: 'u-client', name: 'Agathe Fontanieu', civility: 'Mme' },
  })
  const resume = (cookie: string) =>
    journeyRoutes('investor').resume(
      posted(`https://investor.1vest.app/parcours/reprendre?run=${RUN}`, {
        cookie: `iv_visitor=${MARK}; ${cookie}`,
        origin: 'https://partner.1vest.app',
      }),
    )

  it('opens no session for the file’s client: another one ends, the visitor enters by the mailbox', async () => {
    vi.spyOn(guideApi, 'run').mockResolvedValue(run(false))
    const open = vi.spyOn(core, 'openProfile')
    const close = vi.spyOn(core, 'closeSession').mockResolvedValue({ status: 204 } as never)
    vi.spyOn(core, 'me').mockResolvedValue({
      status: 200,
      body: { user: { id: 'u-camille' } },
    } as never)
    const answer = await resume('iv_session=camille')
    expect(answer.headers.get('location')).toBe('https://investor.1vest.app/connexion')
    expect(open).not.toHaveBeenCalled()
    expect(close).toHaveBeenCalledTimes(1)
    expect(cookies(answer).some((c) => c.startsWith('iv_session=;'))).toBe(true)
    expect(runCookie(answer)?.startsWith(`iv_journey_run=${RUN};`)).toBe(true)
  })

  it('starts a client still to create on the step’s page, the sign-up (J3)', async () => {
    const steps: JourneyStep[] = [
      {
        app: 'investor',
        profile: 'run-client',
        at: '/inscription',
        reach: '^/x$',
        file: 'entered',
      },
    ]
    vi.spyOn(guideApi, 'run').mockResolvedValue({
      ...held(1, steps),
      run: { ...held(1, steps).run, journey: 'J3', entry: 'client' },
      validated: false,
      file: null,
    })
    vi.spyOn(core, 'closeSession').mockResolvedValue({ status: 204 } as never)
    vi.spyOn(core, 'me').mockResolvedValue({
      status: 200,
      body: { user: { id: 'u-camille' } },
    } as never)
    const answer = await resume('iv_session=camille')
    expect(answer.headers.get('location')).toBe('https://investor.1vest.app/inscription')
    expect(cookies(answer).some((c) => c.startsWith('iv_session=;'))).toBe(true)
  })

  it('keeps the client’s own session, on the step’s page', async () => {
    vi.spyOn(guideApi, 'run').mockResolvedValue(run(false))
    const close = vi.spyOn(core, 'closeSession')
    vi.spyOn(core, 'me').mockResolvedValue({
      status: 200,
      body: { user: { id: 'u-client' } },
    } as never)
    const answer = await resume('iv_session=hers')
    expect(answer.headers.get('location')).toBe('https://investor.1vest.app/souscriptions/o')
    expect(close).not.toHaveBeenCalled()
  })

  const post = (path: string, body: unknown, origin = 'https://investor.1vest.app') =>
    new Request(`https://investor.1vest.app${path}`, {
      method: 'POST',
      headers: {
        origin,
        'content-type': 'application/json',
        cookie: `iv_visitor=${MARK}; iv_journey_run=${RUN}`,
      },
      body: JSON.stringify(body),
    })

  it('reads the file again while a step waits on it, and moves nothing', async () => {
    const move = vi.spyOn(guideApi, 'move')
    vi.spyOn(guideApi, 'run').mockResolvedValue(run(false))
    const waiting = await journeyRoutes('investor').step(post('/parcours/etape', { check: true }))
    expect(await waiting.json()).toEqual({ step: 2, validated: false, ahead: 2 })
    vi.spyOn(guideApi, 'run').mockResolvedValue(run(true))
    const done = await journeyRoutes('investor').step(post('/parcours/etape', { check: true }))
    expect(await done.json()).toEqual({ step: 2, validated: true, ahead: 2 })
    expect(move).not.toHaveBeenCalled()
  })

  it('hands the sample piece of the run this browser plays, from a portal’s page only', async () => {
    const piece = vi.spyOn(guideApi, 'piece').mockResolvedValue(new Uint8Array([37, 80]).buffer)
    const refused = await journeyRoutes('investor').piece(
      post('/parcours/piece', { kind: 'suitability' }, 'https://evil.test'),
    )
    expect(refused.status).toBe(403)
    expect(piece).not.toHaveBeenCalled()
    const answer = await journeyRoutes('investor').piece(
      post('/parcours/piece', { kind: 'suitability' }),
    )
    expect([answer.status, answer.headers.get('content-type')]).toEqual([200, 'application/pdf'])
    expect(piece).toHaveBeenCalledWith(expect.objectContaining({ run: RUN }), RUN, 'suitability')
    piece.mockResolvedValue(null)
    const none = await journeyRoutes('investor').piece(post('/parcours/piece', { kind: 'x' }))
    expect(none.status).toBe(404)
  })
})
