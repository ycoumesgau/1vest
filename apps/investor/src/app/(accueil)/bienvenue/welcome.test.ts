// INV-04's gate and its acceptance, `core` and Next stood in for.

import { beforeEach, describe, expect, it, vi } from 'vitest'

const writes: { path: string; body: unknown }[] = []
let answer: { status: number; body: Record<string, unknown> } = { status: 200, body: {} }
let holder: { id: string; adviserFirmId: string | null } | null = null
let file: { status: string } | null = null
// `core`'s `me/welcome` (#721 point 19): null for a retail client.
let welcome: Record<string, unknown> | null = null
let welcomeFails = false
let pathFails = false
const ORDER = '0c1d2e3f-4a5b-4c6d-8e7f-9a0b1c2d3e4f'
vi.mock('@/lib/tunnel', () => ({
  institutionalPath: async (id: string) => {
    if (pathFails) throw new Error('core answered 503 to a read')
    return `/engagement/${id}/engagement`
  },
  phasePath: (id: string, key: string) => (key === 'vehicle' ? `/engagement/${id}/entite` : null),
}))
vi.mock('@/lib/core', () => ({
  write: async (path: string, body: unknown) => {
    writes.push({ path, body })
    return answer
  },
  holderId: async () => holder?.id ?? null,
  api: {
    holder: async () => holder,
    file: async () => file,
    welcome: async () => {
      if (welcomeFails) throw new Error('core answered 503 to a read')
      return welcome
    },
  },
  ID: /^[A-Za-z0-9_-]+$/,
  at: String.raw,
}))
// A member of an LP team: a grant on the group, whose name the group's read gives.
let team = false
vi.mock('@/lib/calendar', () => ({ institutional: async () => team }))
vi.mock('@/lib/group', () => ({
  groupId: async () => 'g-montclar',
  readGroup: async () => ({ group: { name: 'Groupe Montclar' } }),
}))
let me: { user: { displayName: string; noticeAcceptedAt?: string | null } } | null = null
vi.mock('@1vest/portal/server', () => ({
  PATHS: { signIn: '/connexion', home: '/' },
  PublicFrame: () => null,
  viewer: async () => me,
}))
vi.mock('@/lib/text', () => ({
  sayer: async () => ({
    say: (key: string, values?: Record<string, string>) =>
      values ? `${key} ${Object.values(values).join(' ')}` : key,
    l: 'fr',
    day: (at: string) => at.split('-').reverse().join('/'),
  }),
}))

/** The `back` of every element of a server component's tree that holds one. */
const backs = (node: unknown): string[] => {
  if (Array.isArray(node)) return node.flatMap(backs)
  if (node && typeof node === 'object' && 'props' in node) {
    const props = (node as { props: Record<string, unknown> }).props
    const own = typeof props.back === 'string' && props.accept ? [props.back] : []
    return [...own, ...Object.values(props).flatMap(backs)]
  }
  return []
}
/** The `accept` of the welcome form in a server component's tree. */
const accepts = (node: unknown): ((locale: 'fr' | 'en') => Promise<unknown>)[] => {
  if (Array.isArray(node)) return node.flatMap(accepts)
  if (node && typeof node === 'object' && 'props' in node) {
    const props = (node as { props: Record<string, unknown> }).props
    const own = typeof props.accept === 'function' ? [props.accept as never] : []
    return [...own, ...Object.values(props).flatMap(accepts)]
  }
  return []
}
/** Every string a server component's tree holds, its children and its props' text. */
const texts = (node: unknown): string[] => {
  if (typeof node === 'string') return [node]
  if (Array.isArray(node)) return node.flatMap(texts)
  if (node && typeof node === 'object' && 'props' in node) {
    const props = (node as { props: Record<string, unknown> }).props
    return [props.title, props.children, props.texts]
      .flatMap((v) =>
        v && typeof v === 'object' && !('props' in v) && !Array.isArray(v) ? Object.values(v) : [v],
      )
      .flatMap(texts)
  }
  return []
}
const redirected: string[] = []
vi.mock('next/navigation', () => ({
  redirect: (path: string) => {
    redirected.push(path)
    throw new Error('NEXT_REDIRECT')
  },
}))

const { acceptWelcome, continueWelcome } = await import('./actions')
const { default: Page } = await import('./page')

beforeEach(() => {
  writes.length = 0
  redirected.length = 0
  holder = null
  file = null
  team = false
  welcome = null
  welcomeFails = false
  pathFails = false
})

describe('INV-04 « Bienvenue »', () => {
  it('records the notice with the language chosen, then opens the space', async () => {
    answer = { status: 200, body: {} }
    await expect(acceptWelcome('en')).rejects.toThrow('NEXT_REDIRECT')
    expect(writes).toEqual([{ path: 'me/welcome', body: { locale: 'en' } }])
    expect(redirected).toEqual(['/'])
  })

  it('leads a client on her own, her file to make, to INV-40 « Avant de commencer »', async () => {
    answer = { status: 200, body: {} }
    holder = { id: 'h-ines', adviserFirmId: null }
    file = { status: 'draft' }
    await expect(acceptWelcome('fr')).rejects.toThrow('NEXT_REDIRECT')
    expect(redirected).toEqual(['/dossier/avant-de-commencer'])
    // An invited client, or a file already sent, opens the space.
    for (const [h, f] of [
      [{ id: 'h-camille', adviserFirmId: 'firm-1' }, { status: 'draft' }],
      [{ id: 'h-ines', adviserFirmId: null }, { status: 'submitted' }],
      [{ id: 'h-ines', adviserFirmId: null }, null],
    ] as const) {
      redirected.length = 0
      holder = h
      file = f
      await expect(acceptWelcome('fr')).rejects.toThrow('NEXT_REDIRECT')
      expect(redirected).toEqual(['/'])
    }
  })

  it('stays on the card and says so when core refuses or fails', async () => {
    for (const status of [400, 503]) {
      answer = { status, body: {} }
      expect(await acceptWelcome('fr')).toEqual({ failed: true, status })
    }
    expect(redirected).toEqual([])
  })

  it('is shown once, signed in: signed out to the sign-in, the notice accepted to the space', async () => {
    me = null
    await expect(Page()).rejects.toThrow('NEXT_REDIRECT')
    me = { user: { displayName: 'Étienne Rouvière', noticeAcceptedAt: '2026-11-30T09:00:00Z' } }
    await expect(Page()).rejects.toThrow('NEXT_REDIRECT')
    expect(redirected).toEqual(['/connexion', '/'])
    me = { user: { displayName: 'Étienne Rouvière', noticeAcceptedAt: null } }
    expect(await Page()).not.toBe(null)
    expect(redirected).toEqual(['/connexion', '/'])
  })

  it('says, after a good code, that the invitation was not taken, naming nobody (D1 v198)', async () => {
    me = { user: { displayName: 'Étienne Rouvière', noticeAcceptedAt: null } }
    const page = await Page({ searchParams: Promise.resolve({ invitation: 'echec' }) })
    const shown = texts(page)
    expect(shown.includes('inv.welcome.invite.failed.title')).toBe(true)
    expect(shown.includes('inv.welcome.invite.failed')).toBe(true)
    // The language brings the card back with its warning.
    expect(backs(page)).toEqual(['/bienvenue?invitation=echec'])
    const plain = await Page()
    expect(texts(plain).includes('inv.welcome.invite.failed.title')).toBe(false)
    expect(backs(plain)).toEqual(['/bienvenue'])
  })
})

const VEHICLE = '/engagement/7d3c2a1e-0b4f-4c6a-9e8d-1f2a3b4c5d6e/entite'

describe('INV-04 for an LP team (D1 v270 `BienvenueInstit`, #723 point 7)', () => {
  it('shows what the group’s space holds and « Continuer », without the retail-client notice', async () => {
    team = true
    me = { user: { displayName: 'Hugues Montclar', noticeAcceptedAt: null } }
    const shown = texts(await Page())
    expect(shown.includes('inv.welcome.lp.lead Groupe Montclar')).toBe(true)
    expect(shown.includes('inv.welcome.lp.continue')).toBe(true)
    expect(shown.includes('inv.welcome.notice')).toBe(false)
    expect(shown.includes('inv.welcome.notice.title')).toBe(false)
    expect(shown.includes('inv.welcome.accept')).toBe(false)
    // Without where it was going, no caption: « Continuer » opens the space.
    expect(shown.includes('inv.welcome.lp.resumes')).toBe(false)
  })

  it('carries INV-03’s « Commencer » on to phase 1, and says so; the language keeps it', async () => {
    team = true
    me = { user: { displayName: 'Hugues Montclar', noticeAcceptedAt: null } }
    const page = await Page({ searchParams: Promise.resolve({ suite: VEHICLE }) })
    expect(texts(page).includes('inv.welcome.lp.resumes')).toBe(true)
    expect(backs(page)).toEqual([`/bienvenue?suite=${encodeURIComponent(VEHICLE)}`])
    // Past the gate, straight on.
    me = { user: { displayName: 'Hugues Montclar', noticeAcceptedAt: '2026-12-07T09:00:00Z' } }
    await expect(Page({ searchParams: Promise.resolve({ suite: VEHICLE }) })).rejects.toThrow(
      'NEXT_REDIRECT',
    )
    expect(redirected).toEqual([VEHICLE])
    // Anything but phase 1's address leads home: no open redirect.
    for (const elsewhere of ['https://example.test/', '//example.test', '/profil']) {
      await expect(Page({ searchParams: Promise.resolve({ suite: elsewhere }) })).rejects.toThrow(
        'NEXT_REDIRECT',
      )
    }
    expect(redirected).toEqual([VEHICLE, '/', '/', '/'])
  })

  it('« Continuer » passes the gate without the notice, then leads on; anything else, home', async () => {
    answer = { status: 200, body: {} }
    await expect(continueWelcome(VEHICLE, 'en')).rejects.toThrow('NEXT_REDIRECT')
    expect(writes).toEqual([{ path: 'me/welcome', body: { locale: 'en', notice: false } }])
    for (const elsewhere of [
      null,
      'https://example.test/',
      '//example.test',
      '/profil',
      `${VEHICLE}/..`,
    ]) {
      await expect(continueWelcome(elsewhere, 'fr')).rejects.toThrow('NEXT_REDIRECT')
    }
    expect(redirected).toEqual([VEHICLE, '/', '/', '/', '/', '/'])
    redirected.length = 0
    answer = { status: 403, body: {} }
    expect(await continueWelcome(VEHICLE, 'fr')).toEqual({ failed: true, status: 403 })
    expect(redirected).toEqual([])
  })

  it('a retail client keeps the notice', async () => {
    me = { user: { displayName: 'Étienne Rouvière', noticeAcceptedAt: null } }
    const shown = texts(await Page({ searchParams: Promise.resolve({ suite: VEHICLE }) }))
    expect(shown.includes('inv.welcome.notice')).toBe(true)
    expect(shown.includes('inv.welcome.lp.continue')).toBe(false)
  })
})

const ADVISER = {
  scope: 'subscription',
  subscriptionId: ORDER,
  role: 'preparer',
  group: 'Groupe Montclar',
  setBy: 'Hugues Montclar',
  endsOn: '2027-03-31',
  fund: '1vest Scale-up Fund IV',
  entity: 'Corbélie Participations SAS',
}

describe('INV-04 by scope (D1 (suite) v4, v6, v11 `BienvenueInstitPerimetre`, #721 point 19)', () => {
  it('tells an outside adviser who opened which subscription, until when; no notice', async () => {
    welcome = ADVISER
    me = { user: { displayName: 'Lionel Faverolle', noticeAcceptedAt: null } }
    const shown = texts(await Page())
    expect(shown.includes('inv.welcome.title Lionel')).toBe(true)
    expect(
      shown.includes('inv.welcome.lp.adviser.lead Hugues Montclar Groupe Montclar 31/03/2027'),
    ).toBe(true)
    expect(
      shown.includes(
        'inv.welcome.lp.adviser.order Corbélie Participations SAS 1vest Scale-up Fund IV inv.welcome.lp.adviser.role.preparer',
      ),
    ).toBe(true)
    expect(shown.includes('inv.welcome.lp.adviser.pieces')).toBe(true)
    expect(shown.includes('inv.welcome.lp.adviser.ends 31/03/2027')).toBe(true)
    expect(shown.includes('inv.welcome.lp.adviser.caption')).toBe(true)
    expect(shown.includes('inv.welcome.notice')).toBe(false)
    expect(shown.includes('inv.welcome.lp.lead Groupe Montclar')).toBe(false)
  })

  it('names the group « entité à choisir » before the entity is chosen (v11); a reader reads the pieces (v21)', async () => {
    welcome = { ...ADVISER, entity: null, role: 'viewer', endsOn: null, setBy: null }
    me = { user: { displayName: 'Lionel Faverolle', noticeAcceptedAt: null } }
    const shown = texts(await Page())
    expect(
      shown.includes(
        'inv.welcome.lp.adviser.order.group Groupe Montclar 1vest Scale-up Fund IV inv.welcome.lp.adviser.role.viewer',
      ),
    ).toBe(true)
    expect(shown.includes('inv.welcome.lp.adviser.lead.nobody.open Groupe Montclar')).toBe(true)
    expect(shown.includes('inv.welcome.lp.adviser.pieces')).toBe(false)
    expect(shown.includes('inv.welcome.lp.adviser.pieces.read')).toBe(true)
    expect(shown.some((s) => s.startsWith('inv.welcome.lp.adviser.ends'))).toBe(false)
  })

  it('names one entity, its role and who manages the team, to a reader of one entity', async () => {
    welcome = {
      scope: 'entities',
      entities: [{ holderId: 'h-sc', name: 'SC Montclar Patrimoine' }],
      role: 'viewer',
      admins: ['Hugues Montclar'],
    }
    me = { user: { displayName: 'Nadège Fournel', noticeAcceptedAt: null } }
    const shown = texts(await Page())
    expect(shown.includes('inv.welcome.lp.entity.lead SC Montclar Patrimoine')).toBe(true)
    expect(shown.includes('inv.welcome.lp.entity.file')).toBe(true)
    expect(
      shown.includes('inv.welcome.lp.entity.viewer inv.welcome.lp.admins.one Hugues Montclar'),
    ).toBe(true)
    expect(shown.includes('inv.welcome.lp.entity.caption')).toBe(true)
    expect(shown.includes('inv.welcome.notice')).toBe(false)
  })

  it('lists several entities; who manages the team follows every role (v22, 20.9)', async () => {
    welcome = {
      scope: 'entities',
      entities: [
        { holderId: 'h-sas', name: 'Corbélie Participations SAS' },
        { holderId: 'h-sc', name: 'SC Montclar Patrimoine' },
      ],
      role: 'preparer',
      admins: ['Hugues Montclar'],
    }
    me = { user: { displayName: 'Nadège Fournel', noticeAcceptedAt: null } }
    const shown = texts(await Page())
    expect(
      shown.includes(
        'inv.welcome.lp.entities.lead Corbélie Participations SAS et SC Montclar Patrimoine',
      ),
    ).toBe(true)
    expect(
      shown.includes('inv.welcome.lp.entities.preparer inv.welcome.lp.admins.one Hugues Montclar'),
    ).toBe(true)
  })

  it('a grant on the group keeps `BienvenueInstit`', async () => {
    welcome = { scope: 'group' }
    me = { user: { displayName: 'Hugues Montclar', noticeAcceptedAt: null } }
    expect(texts(await Page()).includes('inv.welcome.lp.lead Groupe Montclar')).toBe(true)
  })

  it('« Continuer » opens an adviser’s subscription at its current step; phase 1 still wins', async () => {
    answer = { status: 200, body: {} }
    welcome = ADVISER
    await expect(continueWelcome(null, 'fr')).rejects.toThrow('NEXT_REDIRECT')
    await expect(continueWelcome(VEHICLE, 'fr')).rejects.toThrow('NEXT_REDIRECT')
    welcome = { scope: 'entities', entities: [], role: 'viewer', admins: [] }
    await expect(continueWelcome(null, 'fr')).rejects.toThrow('NEXT_REDIRECT')
    expect(redirected).toEqual([`/engagement/${ORDER}/engagement`, VEHICLE, '/'])
  })

  it('« Continuer » passes the gate without the notice, on every LP screen', async () => {
    answer = { status: 200, body: {} }
    me = { user: { displayName: 'Lionel Faverolle', noticeAcceptedAt: null } }
    for (const scope of [
      ADVISER,
      { scope: 'entities', entities: [{ holderId: 'h', name: 'SC' }], role: 'viewer', admins: [] },
      { scope: 'group' },
    ]) {
      welcome = scope
      writes.length = 0
      const [accept] = accepts(await Page())
      await expect(accept?.('en')).rejects.toThrow('NEXT_REDIRECT')
      expect(writes).toEqual([{ path: 'me/welcome', body: { locale: 'en', notice: false } }])
    }
  })

  it('names who manages the team to a reader: one, two, three, then a count; also for several entities', async () => {
    me = { user: { displayName: 'Nadège Fournel', noticeAcceptedAt: null } }
    const cases: [string[], string][] = [
      [['A'], 'inv.welcome.lp.admins.one A'],
      [['A', 'B'], 'inv.welcome.lp.admins.two A B'],
      [['A', 'B', 'C'], 'inv.welcome.lp.admins.three A B C'],
      [['A', 'B', 'C', 'D'], 'inv.welcome.lp.admins.many 4 A B'],
    ]
    for (const [admins, ask] of cases) {
      welcome = {
        scope: 'entities',
        entities: [{ holderId: 'h', name: 'SC' }],
        role: 'viewer',
        admins,
      }
      expect(texts(await Page()).includes(`inv.welcome.lp.entity.viewer ${ask}`)).toBe(true)
    }
    welcome = {
      scope: 'entities',
      entities: [
        { holderId: 'h1', name: 'SAS' },
        { holderId: 'h2', name: 'SC' },
      ],
      role: 'viewer',
      admins: ['A'],
    }
    expect(
      texts(await Page()).includes('inv.welcome.lp.entities.viewer inv.welcome.lp.admins.one A'),
    ).toBe(true)
    welcome = { ...welcome, admins: [] }
    expect(
      texts(await Page()).includes('inv.welcome.lp.entities.viewer inv.welcome.lp.admins.none'),
    ).toBe(true)
  })

  it('says one sentence per role, naming its entities, when the roles differ (v22, 20.8)', async () => {
    me = { user: { displayName: 'Nadège Fournel', noticeAcceptedAt: null } }
    const entities = [
      { holderId: 'h1', name: 'Corbélie Participations SAS' },
      { holderId: 'h2', name: 'SC Montclar Patrimoine' },
      { holderId: 'h3', name: 'SCI Brisenac' },
    ]
    welcome = {
      scope: 'entities',
      entities,
      role: 'signatory',
      admins: ['Hugues Montclar'],
      roles: [
        { entity: 'SC Montclar Patrimoine', role: 'viewer' },
        { entity: 'Corbélie Participations SAS', role: 'signatory' },
        { entity: 'SCI Brisenac', role: 'viewer' },
      ],
    }
    expect(
      texts(await Page()).includes(
        'inv.welcome.lp.mixed.signatory Corbélie Participations SAS inv.welcome.lp.mixed.viewer SC Montclar Patrimoine et SCI Brisenac inv.welcome.lp.admins.one Hugues Montclar',
      ),
    ).toBe(true)
    // One role on every entity: the plural sentence.
    welcome = {
      ...welcome,
      role: 'viewer',
      roles: entities.map((e) => ({ entity: e.name, role: 'viewer' })),
    }
    expect(
      texts(await Page()).includes(
        'inv.welcome.lp.entities.viewer inv.welcome.lp.admins.one Hugues Montclar',
      ),
    ).toBe(true)
  })

  it('leads by who opened the access and until when, each case; a signatory signs', async () => {
    me = { user: { displayName: 'Lionel Faverolle', noticeAcceptedAt: null } }
    welcome = { ...ADVISER, endsOn: null, role: 'signatory' }
    let shown = texts(await Page())
    expect(shown.includes('inv.welcome.lp.adviser.lead.open Hugues Montclar Groupe Montclar')).toBe(
      true,
    )
    expect(shown.some((s) => s.endsWith('inv.welcome.lp.adviser.role.signatory'))).toBe(true)
    expect(shown.includes('inv.welcome.lp.adviser.pieces')).toBe(true)
    welcome = { ...ADVISER, setBy: null }
    shown = texts(await Page())
    expect(shown.includes('inv.welcome.lp.adviser.lead.nobody Groupe Montclar 31/03/2027')).toBe(
      true,
    )
  })

  it('keeps INV-03’s « Commencer » through the language and says so', async () => {
    welcome = ADVISER
    me = { user: { displayName: 'Lionel Faverolle', noticeAcceptedAt: null } }
    const page = await Page({ searchParams: Promise.resolve({ suite: VEHICLE }) })
    expect(backs(page)).toEqual([`/bienvenue?suite=${encodeURIComponent(VEHICLE)}`])
    expect(texts(page).includes('inv.welcome.lp.resumes')).toBe(true)
    expect(texts(page).includes('inv.welcome.lp.adviser.caption')).toBe(false)
  })

  it('« Continuer » leads home when a read fails after the gate is passed', async () => {
    answer = { status: 200, body: {} }
    welcome = ADVISER
    welcomeFails = true
    await expect(continueWelcome(null, 'fr')).rejects.toThrow('NEXT_REDIRECT')
    welcomeFails = false
    pathFails = true
    await expect(continueWelcome(null, 'fr')).rejects.toThrow('NEXT_REDIRECT')
    expect(redirected).toEqual(['/', '/'])
  })
})
