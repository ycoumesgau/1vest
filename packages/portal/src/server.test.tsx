import { t } from '@1vest/i18n'
import type { ReactElement } from 'react'
import { renderToStaticMarkup } from 'react-dom/server'
import { prerender } from 'react-dom/static'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { metadata as backofficeLink } from '../../../apps/backoffice/src/app/(public)/auth/link/page'
import { metadata as investorLink } from '../../../apps/investor/src/app/(public)/auth/link/page'
import { metadata as partnerLink } from '../../../apps/partner/src/app/(public)/auth/link/page'
import { PeoplePicker } from './client'
import { entryJourneysOf } from './guide/entry'
import { cardOf } from './guide/server'
import {
  CodePage,
  firmLine,
  followUpsOf,
  guidePlayOf,
  JourneyLayout,
  LinkPage,
  panelNotification,
  pickerProfiles,
  SpaceLayout,
  tunnelExitKey,
} from './server'

// A request with no cookie: the visitor is signed out.
let session: string | undefined
// The browser's visitor mark, for the guide layer's reads (none: the layer reads nothing).
let mark: string | undefined
let run: string | undefined
// The guide's corner cookie (D0 v137), as the browser keeps it.
let corner: string | undefined
vi.mock('next/headers', () => ({
  cookies: async () => ({
    get: (name: string) => (name === 'iv_session' && session ? { value: session } : undefined),
  }),
  headers: async () =>
    new Headers(
      mark
        ? {
            cookie: `iv_visitor=${mark}${run ? `; iv_journey_run=${run}` : ''}${corner ? `; iv_guide_corner=${corner}` : ''}`,
          }
        : {},
    ),
}))

let fetched = 0
beforeEach(() => {
  session = undefined
  mark = undefined
  run = undefined
  corner = undefined
  fetched = 0
  vi.stubEnv('CORE_URL', 'http://core.test')
  vi.stubGlobal('fetch', async () => {
    fetched += 1
    return new Response('{}', { status: 200 })
  })
})
afterEach(() => {
  vi.unstubAllEnvs()
  vi.unstubAllGlobals()
})

const html = async (element: ReactElement) =>
  new Response((await prerender(element)).prelude).text()
/** Where a server component sends the visitor (Next's `redirect` throws its digest). */
const redirection = async (run: () => Promise<unknown>) => {
  try {
    await run()
  } catch (error) {
    return String((error as { digest?: string }).digest ?? '').split(';')[2] ?? null
  }
  return null
}

describe("the e-mail's link page", () => {
  it('holds the token in a form posted on a click, and reaches nothing in core by its GET', async () => {
    const page = await html(await LinkPage({ audience: 'investor', token: 'abc' }))
    expect(/<form action="\/auth\/session" method="post">/.test(page)).toBe(true)
    expect(/<input type="hidden" name="token" value="abc"\/>/.test(page)).toBe(true)
    expect(fetched).toBe(0)
  })

  it('sends a visitor without a token back to the sign-in, with what to show', async () => {
    expect(await redirection(() => LinkPage({ audience: 'partner' }))).toBe(
      '/connexion?erreur=lien',
    )
  })

  it('sends its origin only as Referer, never the token, and keeps its form origin for the POST', () => {
    // `no-referrer` would make a browser post with `Origin: null`, which `/auth/session` refuses.
    expect([investorLink, partnerLink, backofficeLink].map((m) => m.referrer)).toEqual([
      'strict-origin',
      'strict-origin',
      'strict-origin',
    ])
  })
})

describe('INV-03, the code asked from an invitation', () => {
  it('posts the code and « Renvoyer le code » to the invitation’s routes, with no other address to give', async () => {
    const page = await html(
      await CodePage({ audience: 'investor', email: 'e•••@exemple-demo.fr', invitation: true }),
    )
    expect(page.includes('action="/auth/invitation/session"')).toBe(true)
    expect(page.includes('action="/auth/invitation/code"')).toBe(true)
    expect(page.includes('action="/auth/session"')).toBe(false)
    expect(page.includes('action="/auth/code"')).toBe(false)
    expect(page.includes('href="/connexion"')).toBe(false)
    expect(page.includes('e•••@exemple-demo.fr')).toBe(true)
  })

  it('sends a visitor with no invitation back to its landing', async () => {
    expect(
      await redirection(() => CodePage({ audience: 'investor', email: null, invitation: true })),
    ).toBe('/invitation?reprendre=1')
  })
})

describe("the sign-in's demo profiles", () => {
  it('reach the browser without their user ids', async () => {
    vi.stubGlobal('fetch', async () =>
      Response.json({
        items: [
          {
            key: 'client-1',
            userId: 'u-1',
            name: 'Camille Vasseur',
            civility: 'Mme',
            audience: 'investor',
            role: 'investor_advised',
          },
        ],
      }),
    )
    const { picker } = await pickerProfiles('investor', 'fr')
    const people = picker.spaces.flatMap((s) => s.people)
    expect(people.map((p) => p.id)).toEqual(['client-1'])
    expect(JSON.stringify(picker).includes('u-1')).toBe(false)
  })

  it("post each profile to its own space's portal, from the back office too, in a section per space", async () => {
    vi.stubEnv('INVESTOR_URL', 'https://investor.test')
    vi.stubEnv('PARTNER_URL', 'https://partner.test/')
    vi.stubEnv('BACKOFFICE_URL', 'https://backoffice.test')
    const profile = (key: string, audience: string, role: string) => ({
      key,
      userId: `u-${key}`,
      name: key,
      civility: 'Mme',
      audience,
      role,
      place: null,
    })
    // `core`'s order: the portal's own space first, then the others.
    vi.stubGlobal('fetch', async () =>
      Response.json({
        items: [
          profile('staff-middle-office', 'backoffice', 'middle_office'),
          profile('staff-sales', 'backoffice', 'sales'),
          profile('client-1', 'investor', 'investor_advised'),
          profile('adviser', 'partner', 'adviser'),
        ],
      }),
    )
    const { picker } = await pickerProfiles('backoffice', 'fr')
    expect(picker.actions).toEqual({
      backoffice: '/auth/profil',
      investor: 'https://investor.test/auth/profil',
      partner: 'https://partner.test/auth/profil',
    })
    expect(picker.spaces.map((s) => [s.id, s.name, s.people.map((p) => p.id)])).toEqual([
      ['investor', 'Espace investisseurs', ['client-1']],
      ['partner', 'Espace partenaires', ['adviser']],
      ['backoffice', 'Back-office', ['staff-middle-office', 'staff-sales']],
    ])
    // D0 v138: a tab per space in their order, the portal's own active; its panel comes first,
    // the others hidden (one list under 600 px, by the sheet).
    const page = await html(<PeoplePicker picker={picker} current="staff-sales" locale="fr" />)
    const tabs = [...page.matchAll(/role="tab"[^>]*aria-selected="(\w+)"[^>]*>([^<]*)</g)].map(
      (m) => [m[2], m[1]],
    )
    expect(tabs).toEqual([
      ['Investisseurs', 'false'],
      ['Partenaires', 'false'],
      ['Back-office', 'true'],
    ])
    const panels = [...page.matchAll(/role="tabpanel"[^>]*?( hidden="")?>(.*?)<\/ul>/g)].map(
      (m) => [Boolean(m[1]), (m[2]?.match(/iv-entry-person/g) ?? []).length],
    )
    expect(panels).toEqual([
      [false, 2],
      [true, 1],
      [true, 1],
    ])
    expect(page.includes('Back-office, cette application')).toBe(true)
    // The current profile is `aria-current`, and only it says « Profil en cours ».
    expect((page.match(/aria-current="true"/g) ?? []).length).toBe(1)
    expect((page.match(/Profil en cours/g) ?? []).length).toBe(1)
  })
})

describe('the journeys as the entry shows them (D0 v138)', () => {
  const profiles = [
    {
      key: 'client-1',
      userId: 'u-1',
      name: 'Camille Vasseur',
      civility: 'Mme' as const,
      audience: 'investor' as const,
      role: 'investor_advised' as const,
      place: null,
    },
    {
      key: 'adviser',
      userId: 'u-2',
      name: 'Julien Abadie',
      civility: 'M.' as const,
      audience: 'partner' as const,
      role: 'adviser' as const,
      place: 'Hélianthe Patrimoine',
    },
  ]
  const base = {
    minutes: 8,
    spaces: [],
    professions: [],
    steps: 4,
    availability: 'open' as const,
    ended: false,
    endedEntries: [],
    progress: { state: 'new' as const },
  }
  it('offers the entries that start at step 1, each with its own steps and who starts it', () => {
    const [j5] = entryJourneysOf(
      [
        {
          ...base,
          id: 'J5',
          kind: 'play',
          entries: [
            {
              id: 'client',
              professions: [],
              step: 1,
              path: [
                { text: 'step.1', app: 'investor', profile: 'run-client' },
                { text: 'step.2', app: 'backoffice', profile: 'staff-middle-office' },
              ],
            },
            {
              id: 'adviser',
              professions: [],
              step: 1,
              path: [{ text: 'adviser.step.1', app: 'partner', profile: 'adviser' }],
            },
            { id: 'middle', professions: [], step: 2, path: [] },
          ],
        },
      ],
      profiles,
      'fr',
    )
    expect(j5?.choice).toBe('start')
    expect(j5?.views.map((v) => [v.id, v.label, v.who, v.steps.map((s) => s.text)])).toEqual([
      [
        'client',
        'Client',
        'Avec le client du parcours · Espace investisseurs',
        ['Client : demander un rachat', 'Middle office : voir la demande reçue'],
      ],
      [
        'adviser',
        'Conseiller',
        'Avec Julien Abadie, conseiller · Espace partenaires',
        ['Conseiller : préparer le rachat'],
      ],
    ])
    // J5 from the adviser says its purpose its own way.
    expect(j5?.views[1]?.purpose).toBe(
      'Le conseiller prépare le rachat pour son client ; le client le confirme ; le middle office le centralise et l’exécute.',
    )
    expect(j5?.roles).toBe('Client, conseiller, middle office')
  })

  it('calls a journey to explore « Point de vue », and J8 and J9 shared', () => {
    const out = entryJourneysOf(
      [
        { ...base, id: 'X2', kind: 'explore', entries: [{ id: 'client', professions: [] }] },
        { ...base, id: 'J8', kind: 'play', entries: [{ id: 'middle', professions: [] }] },
      ],
      profiles,
      'fr',
    )
    expect(out.map((j) => [j.id, j.choice, j.shared ?? false, j.views.length])).toEqual([
      ['X2', 'view', false, 1],
      ['J8', 'start', true, 1],
    ])
  })
})

describe('the journey played on this application (DL-04 to DL-11)', () => {
  const RUN = '0a1b2c3d-0000-4000-8000-000000000001'
  const journey = (id: string, extra: object = {}) => ({
    id,
    kind: 'explore',
    minutes: 5,
    spaces: ['backoffice'],
    professions: ['compliance'],
    entries: [{ id: 'compliance', professions: ['compliance'] }],
    steps: 2,
    availability: 'open',
    ended: false,
    endedEntries: [] as string[],
    progress: { state: 'new' },
    ...extra,
  })
  const links = { home: 'https://1vest.app', seen: 'https://1vest.app/parcours/vu' }
  const guide = { links, others: false, video: false }
  const catalogue = [
    journey('X8', { progress: { state: 'doing', run: RUN, step: 2, steps: 2 } }),
    journey('X6', {
      professions: ['middle'],
      spaces: ['backoffice'],
      entries: [{ id: 'middle', professions: ['middle'] }],
    }),
    journey('X1', { professions: ['retail'], spaces: ['investor'], ended: true }),
    journey('X7'),
  ]
  // Played as the step's person (`u`, Isabelle Kerjean), as `play()` opens it.
  beforeEach(() => {
    session = 'tok'
  })
  const answer = (step: number) => (url: string) =>
    String(url).endsWith('/me')
      ? Response.json({ user: { id: 'u' } })
      : Response.json(
          String(url).includes(`demo/runs/${RUN}`)
            ? {
                run: { id: RUN, journey: 'X8', entry: 'compliance', state: 'started', step },
                steps: [
                  { app: 'partner', profile: 'adviser', at: '/', reach: '^/$' },
                  { app: 'backoffice', profile: 'staff-compliance', at: '/', reach: '^/$' },
                ],
              }
            : {
                items: [
                  {
                    key: 'staff-compliance',
                    userId: 'u',
                    name: 'Isabelle Kerjean',
                    civility: 'Mme',
                    audience: 'backoffice',
                    role: 'compliance',
                  },
                ],
              },
        )

  it('stays out of a free visit: only the run’s people meet its guide', async () => {
    mark = '0a1b2c3d-0000-4000-8000-0000000000aa'
    run = RUN
    // Step 2 of 3: Isabelle Kerjean here; Paul Arnaud plays step 1 in the partner portal only;
    // step 3 is the file's client (`f`), here.
    const as =
      (user: string | null, file: string | null = 'f') =>
      (url: string) =>
        String(url).endsWith('/me')
          ? Response.json(user ? { user: { id: user } } : {}, { status: user ? 200 : 401 })
          : String(url).includes(`demo/runs/${RUN}`)
            ? Response.json({
                run: { id: RUN, journey: 'X8', entry: 'compliance', state: 'started', step: 2 },
                steps: [
                  { app: 'partner', profile: 'staff-middle', at: '/', reach: '^/$' },
                  { app: 'backoffice', profile: 'staff-compliance', at: '/', reach: '^/$' },
                  { app: 'backoffice', profile: 'run-client', at: '/', reach: '^/$' },
                ],
                file: file ? { name: 'Léa Martin', civility: 'Mme', userId: file } : null,
              })
            : Response.json({
                items: [
                  {
                    key: 'staff-compliance',
                    userId: 'u',
                    name: 'Isabelle Kerjean',
                    civility: 'Mme',
                    audience: 'backoffice',
                    role: 'compliance',
                  },
                  {
                    key: 'staff-middle',
                    userId: 'm',
                    name: 'Paul Arnaud',
                    civility: 'M.',
                    audience: 'backoffice',
                    role: 'middle',
                  },
                  {
                    key: 'staff-sales',
                    userId: 's',
                    name: 'Guillaume Moreau',
                    civility: 'M.',
                    audience: 'backoffice',
                    role: 'sales',
                  },
                ],
              })
    const shown = async (user: string | null, file?: string | null) => {
      session = user === null ? undefined : 'tok'
      vi.stubGlobal('fetch', as(user, file))
      return (await guidePlayOf('backoffice', 'fr', catalogue as never, guide)) !== null
    }
    expect([
      // The step's own person.
      await shown('u'),
      // A demo profile of no step; one whose step is in another application.
      await shown('s'),
      await shown('m'),
      // The file's client; another account of its own; no session, the step not the client's.
      await shown('f'),
      await shown('created-account'),
      await shown(null),
    ]).toEqual([true, false, false, true, false, false])
  })

  it('keeps the guide in its tunnel, « Fermer », for the run’s people only', async () => {
    mark = '0a1b2c3d-0000-4000-8000-0000000000aa'
    run = RUN
    vi.stubGlobal('fetch', answer(2))
    expect(await tunnelExitKey('backoffice')).toBe('portal.journey.close')
    // A demo profile outside the run (`other` is one: the profiles' answer names it below).
    vi.stubGlobal('fetch', (url: string) =>
      String(url).endsWith('/me')
        ? Response.json({ user: { id: 'other' } })
        : String(url).includes('/profiles')
          ? Response.json({
              items: [
                {
                  key: 'staff-sales',
                  userId: 'other',
                  name: 'G',
                  civility: 'M.',
                  audience: 'backoffice',
                  role: 'sales',
                },
              ],
            })
          : answer(2)(url),
    )
    expect(await tunnelExitKey('backoffice')).toBe('portal.journey.exit')
  })

  it('draws the guide in the corner the visitor chose in this run, else none (the default, by the screen)', async () => {
    mark = '0a1b2c3d-0000-4000-8000-0000000000aa'
    run = RUN
    vi.stubGlobal('fetch', answer(2))
    expect(
      (await guidePlayOf('backoffice', 'fr', catalogue as never, guide))?.corner,
    ).toBeUndefined()
    corner = `${RUN}.top-left`
    expect((await guidePlayOf('backoffice', 'fr', catalogue as never, guide))?.corner).toBe(
      'top-left',
    )
    // Another run's corner, or no corner at all: none: the guide takes its default by the screen.
    corner = '0a1b2c3d-0000-4000-8000-0000000000ff.top-left'
    expect(
      (await guidePlayOf('backoffice', 'fr', catalogue as never, guide))?.corner,
    ).toBeUndefined()
    corner = `${RUN}.middle`
    expect(
      (await guidePlayOf('backoffice', 'fr', catalogue as never, guide))?.corner,
    ).toBeUndefined()
  })

  it('names its steps, the role played, three follow-ups and the collection its end completes', async () => {
    mark = '0a1b2c3d-0000-4000-8000-0000000000aa'
    run = RUN
    vi.stubGlobal('fetch', answer(2))
    const play = await guidePlayOf('backoffice', 'fr', catalogue as never, guide)
    expect(play?.steps.map((s) => [s.label, s.face.name])).toEqual([
      [t('demo.journey.X8.step.1.label', 'fr'), ''],
      [t('demo.journey.X8.step.2.label', 'fr'), 'Isabelle Kerjean'],
    ])
    expect(play?.who).toBe('Isabelle Kerjean, conformité')
    // Another application: the card's relay says who, where and « Passer au back-office ».
    expect(play?.steps[1]?.relay).toEqual({
      who: 'Isabelle Kerjean, conformité',
      what: `Back-office : ${t('demo.journey.X8.step.2.label', 'fr')}`,
      action: 'Passer au back-office',
    })
    expect(play?.steps[0]?.relay).toBe(undefined)
    expect(play?.seen).toEqual(
      ([1, 2, 3] as const).map((n) => t(`demo.journey.X8.seen.${n}`, 'fr')),
    )
    // No journey to play is offered: only a profession not played yet (compliance is played).
    expect(play?.next).toEqual([
      {
        id: 'X6',
        entry: 'middle',
        kind: 'Un métier pas encore joué',
        title: t('demo.journey.X6.title', 'fr'),
        meta: 'X6 · Middle office · 5 min',
      },
    ])
    // The investor's space is done (X1); this end gives the back office: every space.
    expect(play?.stamp).toEqual({ id: 'spaces', done: 2, of: 2 })
    expect(play?.free.length).toBe(3)
    // A collection complete before is no stamp of this end: here, the professions are.
    const more = catalogue.map((j) => (j.id === 'X6' ? { ...j, ended: true } : j))
    expect((await guidePlayOf('backoffice', 'fr', more as never, guide))?.stamp).toEqual({
      id: 'professions',
      done: 3,
      of: 3,
    })
  })

  it('reads a step’s entry’s own texts when it names them (X6 for the sales)', async () => {
    mark = '0a1b2c3d-0000-4000-8000-0000000000aa'
    run = RUN
    const base = answer(1)
    vi.stubGlobal('fetch', (url: string) =>
      String(url).includes(`demo/runs/${RUN}`)
        ? Response.json({
            run: { id: RUN, journey: 'X6', entry: 'sales', state: 'started', step: 1 },
            steps: [
              {
                app: 'backoffice',
                profile: 'staff-compliance',
                at: '/fonds',
                reach: '^/fonds$',
                text: 'sales.step.3',
              },
              { app: 'backoffice', profile: 'staff-compliance', at: '/', reach: '^/$' },
            ],
          })
        : base(url),
    )
    const play = await guidePlayOf('backoffice', 'fr', catalogue as never, guide)
    expect(play?.steps.map((s) => [s.label, s.instruction])).toEqual([
      [t('demo.journey.X6.sales.step.3.label', 'fr'), t('demo.journey.X6.sales.step.3', 'fr')],
      [t('demo.journey.X6.step.2.label', 'fr'), t('demo.journey.X6.step.2', 'fr')],
    ])
    // Its end says what this entry saw: the funds' list, not a fund's NAVs.
    expect(play?.seen).toEqual([
      t('demo.journey.X6.seen.1', 'fr'),
      t('demo.journey.X6.seen.sales.2', 'fr'),
      t('demo.journey.X6.seen.3', 'fr'),
    ])
  })

  it('offers another role in this application with « Continuer avec … » (D0 v129)', async () => {
    mark = '0a1b2c3d-0000-4000-8000-0000000000aa'
    run = RUN
    vi.stubGlobal('fetch', (url: string) =>
      Response.json(
        String(url).endsWith('/me')
          ? { user: { id: 'staff-admin' } }
          : String(url).includes(`demo/runs/${RUN}`)
            ? {
                run: { id: RUN, journey: 'X8', entry: 'compliance', state: 'started', step: 1 },
                steps: [
                  { app: 'backoffice', profile: 'staff-admin', at: '/', reach: '^/$' },
                  { app: 'backoffice', profile: 'staff-compliance', at: '/', reach: '^/$' },
                  { app: 'backoffice', profile: 'staff-sales', at: '/', reach: '^/$' },
                ],
              }
            : {
                items: [
                  ['staff-admin', 'Camille Rochebrune', 'Mme', 'admin'],
                  ['staff-compliance', 'Isabelle Kerjean', 'Mme', 'compliance'],
                  ['staff-sales', 'Guillaume Moreau', 'M.', 'sales'],
                ].map(([key, name, civility, role]) => ({
                  key,
                  userId: key,
                  name,
                  civility,
                  audience: 'backoffice',
                  role,
                })),
              },
      ),
    )
    const play = await guidePlayOf('backoffice', 'fr', catalogue as never, guide)
    expect(play?.steps.map((s) => [s.relay?.action, s.relay?.hint])).toEqual([
      [undefined, undefined],
      [
        'Continuer avec Isabelle Kerjean',
        'Vous restez dans le back-office ; le guide ouvre le profil d’Isabelle Kerjean.',
      ],
      [
        'Continuer avec Guillaume Moreau',
        'Vous restez dans le back-office ; le guide ouvre le profil de Guillaume Moreau.',
      ],
    ])
  })

  it('picks one follow-up of each kind (PRD 4.4, D0 v120), never one finished or busy', () => {
    const j = (id: string, kind: 'explore' | 'play', entries: [string, string][], extra = {}) =>
      journey(id, {
        kind,
        minutes: kind === 'play' ? 20 : 5,
        entries: entries.map(([e, p]) => ({ id: e, professions: [p] })),
        ...extra,
      })
    const x4 = j('X4', 'explore', [['adviser', 'adviser']])
    const book = [
      x4,
      j('J5', 'play', [['adviser', 'adviser']], { ended: true }),
      j('J8', 'play', [['middle', 'middle']], { availability: 'busy' }),
      j('J1', 'play', [
        ['adviser', 'adviser'],
        ['client', 'retail'],
        ['compliance', 'compliance'],
      ]),
      j('J2', 'play', [['compliance', 'compliance']]),
      j('X6', 'explore', [['middle', 'middle']]),
    ]
    const of = (at: typeof x4, entry: string, catalogue = book) =>
      followUpsOf(catalogue as never, at as never, entry, 'fr').map((f) => [
        f.kind,
        f.id,
        f.entry,
        f.meta,
      ])
    expect(of(x4, 'adviser')).toEqual([
      ['Le même métier, en action', 'J1', 'adviser', 'J1 · Conseiller · 20 min'],
      ['Un défi', 'J2', 'compliance', 'J2 · 20 min'],
      ['Un métier pas encore joué', 'X6', 'middle', 'X6 · Middle office · 5 min'],
    ])
    const j1 = book.find((b) => b.id === 'J1') as typeof x4
    expect(of({ ...j1, endedEntries: ['client'] }, 'adviser')).toEqual([
      [
        'Le même dossier, un autre métier',
        'J1',
        'compliance',
        'J1 · Entrée « Conformité » · 20 min',
      ],
      // Compliance is not played yet: J2 comes before X6, in the catalogue's order.
      ['Un métier pas encore joué', 'J2', 'compliance', 'J2 · Conformité · 20 min'],
    ])
  })

  it('says on X2’s card that the assistant’s ceiling of the day is reached (DL-16)', () => {
    const x2 = journey('X2')
    expect(cardOf(x2 as never, 'fr').limit).toBe(undefined)
    const limit = cardOf({ ...x2, capped: ['assistant'] } as never, 'fr').limit
    expect(renderToStaticMarkup(<>{limit}</>)).toBe(
      `<b>Limite du jour atteinte.</b> ${t('ui.guide.limit.assistant', 'fr')}`,
    )
  })

  it('is none when the step is in another application, and without a run', async () => {
    mark = '0a1b2c3d-0000-4000-8000-0000000000aa'
    run = RUN
    vi.stubGlobal('fetch', answer(1))
    expect(await guidePlayOf('backoffice', 'fr', catalogue as never, guide)).toBe(null)
    run = undefined
    vi.stubGlobal('fetch', answer(2))
    expect(await guidePlayOf('backoffice', 'fr', catalogue as never, guide)).toBe(null)
  })
})

describe('the signed-in pages', () => {
  it('send a visitor without a session to the sign-in, before any read of core', async () => {
    expect(await redirection(() => SpaceLayout({ audience: 'backoffice', children: null }))).toBe(
      '/connexion',
    )
    expect(fetched).toBe(0)
  })

  it('send an investor account that has not accepted R3 to « Bienvenue » first, not a demo profile', async () => {
    session = 's'.repeat(43)
    let profiles: unknown[] = []
    vi.stubGlobal('fetch', async (url: string) => {
      if (url.endsWith('/investor/me'))
        return Response.json({
          user: { id: 'u-new', displayName: 'Inès Kervella', noticeAcceptedAt: null },
          memberships: [],
          grants: [],
          firms: [],
        })
      if (url.includes('/profiles')) return Response.json({ items: profiles })
      return Response.json({})
    })
    expect(await redirection(() => SpaceLayout({ audience: 'investor', children: null }))).toBe(
      '/bienvenue',
    )
    expect(await redirection(() => JourneyLayout({ audience: 'investor', children: null }))).toBe(
      '/bienvenue',
    )
    profiles = [{ userId: 'u-new', key: 'ines', role: 'investor' }]
    expect(await redirection(() => SpaceLayout({ audience: 'investor', children: null }))).not.toBe(
      '/bienvenue',
    )
  })

  it('lead a notification through the portal, which marks it read, never straight to its target', () => {
    const shown = panelNotification(
      {
        id: 'n 1',
        code: 'N1',
        category: 'action',
        target: 'https://evil.test',
        params: {},
        readAt: null,
        createdAt: '2026-11-29T08:00:00Z',
      },
      'fr',
    )
    expect([shown.href, shown.read]).toEqual(['/notifications/n%201', false])
  })

  it('says a notification by its code and subject first, then by its code (#561)', () => {
    const n = {
      id: 'n',
      code: 'N1',
      category: 'subscription',
      target: null,
      params: {},
      readAt: null,
      createdAt: '2026-11-29T08:00:00Z',
    }
    expect(panelNotification({ ...n, subjectType: 'redemption_request' }, 'fr').text).toBe(
      'Une demande de rachat a été préparée pour vous\u00a0: elle attend votre confirmation.',
    )
    expect(panelNotification({ ...n, subjectType: 'subscription' }, 'fr').text).toBe(
      t('portal.notif.N1', 'fr'),
    )
    expect(panelNotification(n, 'en').text).toBe(t('portal.notif.N1', 'en'))
    expect(
      panelNotification({ ...n, code: 'N99', subjectType: 'redemption_request' }, 'fr').text,
    ).toBe(t('portal.notif.other', 'fr'))
  })

  it('names who answered a company report, on the panel only (D1 (suite) v70 3 a)', () => {
    const n = {
      id: 'n',
      code: 'COMPANY_FILE_ANSWERED',
      category: 'client_files',
      subjectType: 'investor_file',
      target: null,
      params: { company: 'Rouvière Participations SAS', adviser: 'Julien Abadie' },
      readAt: null,
      createdAt: '2026-12-16T09:00:00Z',
    }
    expect(panelNotification(n, 'fr').text).toBe('Julien Abadie a répondu à votre signalement')
    expect(panelNotification({ ...n, params: {} }, 'fr').text).toBe(
      t('portal.notif.COMPANY_FILE_ANSWERED', 'fr'),
    )
  })

  it('names the client and the subject of her message, and nothing without the client (D2 v214)', () => {
    const n = {
      id: 'n',
      code: 'CLIENT_MESSAGE',
      category: 'client_messages',
      subjectType: 'holder',
      target: null,
      params: { subject: 'subscription' },
      readAt: null,
      createdAt: '2026-12-15T15:05:00Z',
    }
    expect(panelNotification({ ...n, client: 'Camille Vasseur' }, 'fr').text).toBe(
      'Camille Vasseur vous a écrit : « Une souscription »',
    )
    expect(panelNotification(n, 'fr').text).toBe(t('portal.notif.CLIENT_MESSAGE', 'fr'))
    // State 2: its category before the time, « Message de client · … ».
    expect(String(panelNotification(n, 'fr').when).startsWith('Message de client · ')).toBe(true)
    // States 7 and 7 b: the company, and a team member who wrote for it.
    const company = { subject: 'investor_file', company: 'Rouvière Participations SAS' }
    expect(
      panelNotification({ ...n, client: 'Étienne Rouvière', params: company }, 'fr').text,
    ).toBe(
      'Étienne Rouvière vous a écrit : « Mon dossier investisseur », pour Rouvière Participations SAS',
    )
    expect(
      panelNotification(
        {
          ...n,
          client: 'Étienne Rouvière',
          params: { ...company, subject: 'subscription', writer: 'Lou Ferrazane' },
        },
        'fr',
      ).text,
    ).toBe('Lou Ferrazane (Rouvière Participations SAS) vous a écrit : « Une souscription »')
  })
})

describe('the partner footer’s line of the firm (PAR-60)', () => {
  const firm = (legal: Record<string, string | null> | undefined) =>
    ({ adviserFirmId: 'f', role: 'adviser', name: 'Hélianthe Patrimoine', legal }) as never
  it('writes the status and the ORIAS number, the association only when given', () => {
    const legal = { regulatoryStatus: 'CIF', regulatoryNumber: '00 000 000' }
    expect(firmLine(firm({ ...legal, professionalAssociation: null }), 'fr')).toBe(
      'Hélianthe Patrimoine, CIF, immatriculé à l’ORIAS sous le n° 00 000 000.',
    )
    expect(
      firmLine(firm({ ...legal, professionalAssociation: 'ANACOFI' }), 'fr')?.includes('ANACOFI'),
    ).toBe(true)
  })
  it('writes nothing without a status or a number', () => {
    expect(firmLine(firm({ regulatoryStatus: 'CIF', regulatoryNumber: null }), 'fr')).toBe(
      undefined,
    )
    expect(firmLine(firm({ regulatoryStatus: null, regulatoryNumber: '1' }), 'fr')).toBe(undefined)
    expect(firmLine(firm(undefined), 'fr')).toBe(undefined)
    expect(firmLine(undefined, 'fr')).toBe(undefined)
  })
})
