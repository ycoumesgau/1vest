import { renderToStaticMarkup } from 'react-dom/server'
import { afterEach, describe, expect, it, vi } from 'vitest'
import { core } from '../core'
import { type CatalogueJourney, guideApi } from './api'
import { MAIL_SANDBOX, MailFrame, mailDocument } from './client'
import { playerOf } from './player'
import { progressOf } from './progress'
import { guideRoutes } from './routes'

const journey = (id: string, extra: Partial<CatalogueJourney> = {}): CatalogueJourney => ({
  id,
  kind: 'explore',
  minutes: 5,
  spaces: ['investor'],
  professions: ['retail'],
  entries: [{ id: 'client', professions: ['retail'] }],
  steps: 4,
  availability: 'open',
  ended: false,
  endedEntries: [],
  progress: { state: 'new' },
  ...extra,
})
describe('the progress book (DL-12)', () => {
  it('counts what was finished, played again or not, and computes what it counts', () => {
    const J1 = journey('J1', {
      kind: 'play',
      spaces: ['partner', 'investor', 'backoffice'],
      professions: ['adviser', 'retail', 'middle', 'compliance'],
      entries: ['adviser', 'client', 'middle', 'compliance'].map((id) => ({
        id,
        professions: [],
      })),
      // Finished from the adviser's entry, and being played again.
      ended: true,
      endedEntries: ['adviser'],
      progress: { state: 'doing', run: 'r', step: 2, steps: 8 },
    })
    const X4 = journey('X4', {
      spaces: ['partner'],
      professions: ['adviser'],
      ended: true,
      progress: { state: 'done' },
    })
    const book = progressOf([journey('X1'), J1, X4])
    expect(book.done).toBe(2)
    expect(book.total).toBe(3)
    expect(book.collections).toEqual([
      { id: 'spaces', done: 3, of: 3 },
      { id: 'professions', done: 4, of: 4 },
      { id: 'thread', done: 1, of: 4 },
    ])
  })
})

describe('the progress book counts a finish, never a start', () => {
  const states: CatalogueJourney['progress'][] = [
    { state: 'new' },
    { state: 'doing', run: 'r', step: 1, steps: 4 },
    { state: 'done' },
  ]
  for (const ended of [false, true])
    for (const progress of states)
      it(`ended ${ended}, ${progress.state}`, () => {
        const book = progressOf([
          journey('X3', { ended, progress, spaces: ['backoffice'], professions: ['middle'] }),
          journey('X1'),
        ])
        const counted = ended ? 1 : 0
        expect(book.done).toBe(counted)
        expect(book.collections).toEqual([
          { id: 'spaces', done: counted, of: 2 },
          { id: 'professions', done: counted, of: 2 },
        ])
      })
})

describe('the presentation video’s address', () => {
  it('takes Vimeo’s player or page over https, and hides anything else', () => {
    expect(playerOf('https://vimeo.com/76979871')).toBe(
      'https://player.vimeo.com/video/76979871?dnt=1',
    )
    expect(playerOf('https://vimeo.com/76979871/abc123')).toBe(
      'https://player.vimeo.com/video/76979871?h=abc123&dnt=1',
    )
    expect(playerOf('https://player.vimeo.com/video/76979871')).toBe(
      'https://player.vimeo.com/video/76979871?dnt=1',
    )
    for (const bad of [
      'aucune',
      'http://vimeo.com/1',
      'https://evil.example/76979871',
      'https://evil.example/video/76979871',
      'https://vimeo.com.evil.example/76979871',
      '',
    ])
      expect(playerOf(bad), bad).toBe(null)
  })
})

describe('the switch « Afficher les dossiers des autres visiteurs » (DL-13)', () => {
  const post = (on: unknown, origin: string | null = 'https://investor.1vest.app') =>
    guideRoutes().others(
      new Request('https://investor.1vest.app/parcours/autres', {
        method: 'POST',
        headers: {
          host: 'investor.1vest.app',
          'content-type': 'application/json',
          ...(origin ? { origin } : {}),
        },
        body: JSON.stringify({ on }),
      }),
    )
  it('sets its cookie on this application only, as every cookie but the mark, and clears it', async () => {
    const on = (await post(true)).headers.get('set-cookie') ?? ''
    expect(on).toMatch(/^iv_visitor_others=1;/)
    expect(on.toLowerCase().includes('domain=')).toBe(false)
    expect(on.toLowerCase().includes('httponly')).toBe(true)
    const off = (await post('yes')).headers.get('set-cookie') ?? ''
    expect(off).toMatch(/^iv_visitor_others=;/)
    expect(off.includes('Max-Age=0')).toBe(true)
  })
  it('refuses another site’s page, which neither switches it nor writes « vidéo vue »', async () => {
    const refused = await post(true, 'https://evil.test')
    expect(refused.status).toBe(403)
    expect(refused.headers.get('set-cookie')).toBe(null)
    const video = await guideRoutes().video(
      new Request('https://1vest.app/parcours/video', {
        method: 'POST',
        headers: { origin: 'https://evil.test' },
      }),
    )
    expect(video.status).toBe(403)
  })
})

describe('the demonstration mailbox in a portal (DL-10)', () => {
  afterEach(() => vi.restoreAllMocks())
  const get = (path: string) => new Request(`https://investor.1vest.app${path}`)
  it('names a recipient, never shows a mailbox address, reads its subject and says code or link', async () => {
    vi.spyOn(guideApi, 'mailbox').mockResolvedValue([
      {
        id: 'm1',
        to: 'demo+parcours-0a1b2c3d4e@example.test',
        toName: null,
        subjectKey: 'ui.guide.mailbox',
        template: 'sign-in.code',
        at: '2026-12-07T10:00:00Z',
        runId: 'r',
      },
      {
        id: 'm2',
        to: 'demo+sarah@example.test',
        toName: 'Sarah Benali',
        subjectKey: null,
        template: 'invitation',
        at: '2026-12-07T09:00:00Z',
        runId: null,
      },
      {
        id: 'm3',
        to: 'demo+invite-1@example.test',
        toName: null,
        subjectKey: null,
        template: 'invitation',
        at: '2026-12-07T09:00:00Z',
        runId: null,
      },
    ] as never)
    const body = (await (await guideRoutes().mailbox(get('/parcours/boite?lang=fr'))).json()) as {
      items: { to: string; subject: string; how: string }[]
    }
    expect(body.items).toEqual([
      expect.objectContaining({
        to: 'Client du dossier',
        subject: 'Boîte de démonstration',
        how: 'code',
      }),
      expect.objectContaining({ to: 'Sarah Benali', subject: '', how: 'link' }),
      expect.objectContaining({ to: 'Client invité', how: 'link' }),
    ])
    expect(JSON.stringify(body).includes('@example.test')).toBe(false)
  })
  it('gives a message’s subject and document, nothing else: no address', async () => {
    vi.spyOn(guideApi, 'message').mockResolvedValue({
      status: 200,
      body: { subject: 'S', html: '<p>h</p>', text: 'code 123456', fromName: 'X', to: 'T' },
    })
    const answer = await guideRoutes().message(get('/parcours/boite/m1'), {
      params: Promise.resolve({ id: 'm1' }),
    })
    expect(await answer.json()).toEqual({ subject: 'S', html: '<p>h</p>' })
  })
})

describe('an e-mail in its frame', () => {
  it('runs no script and reaches nothing of the portal; its links open a new tab', () => {
    expect(MAIL_SANDBOX.split(' ').sort()).toEqual([
      'allow-popups',
      'allow-popups-to-escape-sandbox',
    ])
    const frame = renderToStaticMarkup(MailFrame({ subject: 'S', html: '<p>h</p>' }))
    expect(frame.includes('sandbox="allow-popups allow-popups-to-escape-sandbox"')).toBe(true)
    expect(frame.includes('srcDoc') || frame.includes('srcdoc')).toBe(true)
  })
  it('keeps the doctype first, the base in the head', () => {
    const doc = mailDocument('<!DOCTYPE html><html><head lang="fr"><title>t</title></head></html>')
    expect(doc.startsWith('<!DOCTYPE html>')).toBe(true)
    expect(doc.includes('<head lang="fr"><base target="_blank"><title>')).toBe(true)
    expect(mailDocument('<p>x</p>')).toBe('<base target="_blank"><p>x</p>')
  })
})

describe('the journeys of the banner’s panel (D0 v138, GET /parcours/catalogue)', () => {
  afterEach(() => vi.restoreAllMocks())
  const step1 = (text: string) => ({ text, app: 'investor' as const, profile: 'client-1' })
  const read = async (lang: string) => {
    const journeys = vi.spyOn(guideApi, 'journeys').mockResolvedValue([
      journey('X1', { ended: true, progress: { state: 'doing', run: 'r', step: 2, steps: 4 } }),
      journey('X3', { progress: { state: 'done' } }),
      journey('X4', {
        entries: [{ id: 'client', professions: ['retail'], step: 1, path: [step1('step.1')] }],
      }),
    ])
    vi.spyOn(core, 'profiles').mockResolvedValue({
      status: 200,
      body: {
        items: [
          {
            key: 'client-1',
            userId: 'u-secret-id',
            name: 'Camille Vasseur',
            civility: 'Mme',
            audience: 'investor',
            role: 'retail',
            place: null,
          },
        ],
      },
    } as never)
    const answer = await guideRoutes().catalogue(
      new Request(`https://investor.1vest.app/parcours/catalogue?lang=${lang}`, {
        headers: { cookie: 'iv_session=a-token' },
      }),
    )
    return { answer, caller: journeys.mock.calls[0]?.[0] }
  }
  it('reads only: no session token passed on, no cookie set, nothing kept by a cache', async () => {
    const { answer, caller } = await read('fr')
    expect(caller?.token).toBe(null)
    expect(answer.headers.get('set-cookie')).toBe(null)
    expect(answer.headers.get('cache-control')).toBe('no-store')
  })
  it('counts each journey begun once, and never gives a profile’s user id', async () => {
    const { answer } = await read('fr')
    const text = await answer.text()
    const body = JSON.parse(text) as { journeys: { id: string }[]; progress: unknown }
    expect(body.progress).toEqual({ done: 2, total: 3 })
    expect(body.journeys.map((j) => j.id)).toEqual(['X1', 'X3', 'X4'])
    expect(text.includes('u-secret-id')).toBe(false)
  })
  it('speaks the language asked', async () => {
    const fr = JSON.stringify(await (await read('fr')).answer.json())
    vi.restoreAllMocks()
    const en = JSON.stringify(await (await read('en')).answer.json())
    expect(fr === en).toBe(false)
  })
})
