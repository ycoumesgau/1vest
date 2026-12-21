// PRD 1.13 rule 2, second half: no app card for a user whose phone is registered; offered when the
// devices cannot be read (rule 1).

import { afterEach, describe, expect, it, vi } from 'vitest'

const sessions = vi.fn()
const appCard = vi.fn()
const subscriptions = vi.fn()
vi.mock('@/lib/core', () => ({
  api: {
    sessions: () => sessions(),
    appCard: async () => appCard(),
    subscriptions: async () => subscriptions(),
  },
}))

const links = vi.fn()
const agent = vi.fn(() => '')
vi.mock('next/headers', () => ({
  headers: async () => new Headers({ 'user-agent': agent() }),
}))
const IPHONE = 'Mozilla/5.0 (iPhone; CPU iPhone OS 19_1 like Mac OS X) Mobile/15E148 Safari/604.1'
const ANDROID = 'Mozilla/5.0 (Linux; Android 16; Pixel 9) Chrome/141.0 Mobile Safari/537.36'
const WINDOWS = 'Mozilla/5.0 (Windows NT 10.0; Win64; x64) Chrome/141.0 Safari/537.36'
vi.mock('@1vest/portal/server', async (original) => ({
  ...(await original<typeof import('@1vest/portal/server')>()),
  appLinks: async () => links(),
  portalUrls: () => ({ investor: 'https://investisseur.1vest.app', partner: '', backoffice: '' }),
}))

const {
  AppOffer,
  appOffered,
  installOffer,
  cardClass,
  halfSections,
  homeOffers,
  latestSent,
  offersOnRecap,
  offersOnTracking,
  registered,
  sentInProgress,
  widened,
} = await import('./app-offer')
const { texts } = await import('@/lib/text')

afterEach(() => {
  sessions.mockReset()
  appCard.mockReset()
  subscriptions.mockReset()
  links.mockReset()
})

const web = { kind: 'web' }
const app = { kind: 'app' }

describe('the app offer', () => {
  it('is left out once the app is among the devices', () => {
    expect(registered([web, app])).toBe(true)
    expect(registered([web])).toBe(false)
    expect(registered(undefined)).toBe(false)
  })

  it('is offered when the devices hold no app, and when they cannot be read', async () => {
    sessions.mockResolvedValue({ demoProfile: false, sessions: [web, app] })
    expect(await appOffered()).toBe(false)
    expect(await AppOffer({ x: texts('fr') })).toBe(null)
    sessions.mockResolvedValue({ demoProfile: false, sessions: [web] })
    expect(await appOffered()).toBe(true)
    expect((await AppOffer({ x: texts('fr') })) !== null).toBe(true)
    sessions.mockRejectedValue(new Error('core: 503'))
    expect(await appOffered()).toBe(true)
  })

  it('passes BO-94’s delay and link, the latest submission and the hidden line (#603)', async () => {
    sessions.mockResolvedValue({ demoProfile: false, sessions: [web] })
    appCard.mockResolvedValue({ reshowDays: 7, installUrl: 'https://example.test/join' })
    subscriptions.mockResolvedValue([
      { signedAt: '2026-11-20T10:00:00.000Z' },
      { signedAt: '2026-12-01T10:00:00.000Z' },
      { signedAt: null },
    ])
    const card = (await AppOffer({ x: texts('fr') })) as { props: Record<string, unknown> }
    expect(card.props.days).toBe(7)
    expect(card.props.invite).toBe('https://example.test/join')
    expect(card.props.sentAt).toBe('2026-12-01T10:00:00.000Z')
    expect((card.props.texts as { hidden: string }).hidden).toBe(
      'Carte masquée pendant 7\u00a0jours.',
    )
    appCard.mockResolvedValue({ reshowDays: 1, installUrl: null })
    const one = (await AppOffer({ x: texts('fr') })) as { props: Record<string, unknown> }
    expect((one.props.texts as { hidden: string }).hidden).toBe(
      'Carte masquée pendant 1\u00a0jour.',
    )
    expect(one.props.invite).toBe(undefined)
  })

  it('leads a phone to /application once its platform has a link, the QR code once one link exists (#1107)', async () => {
    sessions.mockResolvedValue({ demoProfile: false, sessions: [web] })
    appCard.mockResolvedValue({ reshowDays: 30, installUrl: null })
    const ios = 'https://testflight.apple.com/join/AbCd1234'
    const android = 'https://play.google.com/apps/testing/app.onevest.demo'
    const address = 'https://investisseur.1vest.app/application'
    agent.mockReturnValue(IPHONE)
    links.mockResolvedValue({ ios, android: null })
    const one = (await AppOffer({ x: texts('fr') })) as { props: Record<string, unknown> }
    expect([one.props.install, one.props.scan]).toEqual([address, address])
    agent.mockReturnValue(ANDROID)
    const other = (await AppOffer({ x: texts('fr') })) as { props: Record<string, unknown> }
    expect([other.props.install, other.props.scan]).toEqual([undefined, address])
    links.mockResolvedValue({ ios: null, android: null })
    const none = (await AppOffer({ x: texts('fr') })) as { props: Record<string, unknown> }
    expect([none.props.install, none.props.scan]).toEqual([undefined, undefined])
    links.mockResolvedValue({ ios, android })
    const both = (await AppOffer({ x: texts('fr') })) as { props: Record<string, unknown> }
    expect([both.props.install, both.props.scan]).toEqual([address, address])
    agent.mockReturnValue(WINDOWS)
    const desk = (await AppOffer({ x: texts('fr') })) as { props: Record<string, unknown> }
    expect([desk.props.install, desk.props.scan]).toEqual([undefined, address])
    links.mockRejectedValue(new Error('app-links: 503'))
    const unread = (await AppOffer({ x: texts('fr') })) as { props: Record<string, unknown> }
    expect([unread.props.install, unread.props.scan]).toEqual([undefined, undefined])
    expect(installOffer({ ios, android }, IPHONE, '')).toEqual({})
  })

  it('keeps the card with the defaults when the parameters cannot be read', async () => {
    sessions.mockResolvedValue({ demoProfile: false, sessions: [web] })
    appCard.mockRejectedValue(new Error('core: 503'))
    subscriptions.mockRejectedValue(new Error('core: 503'))
    const card = (await AppOffer({ x: texts('fr') })) as { props: Record<string, unknown> }
    expect(card.props.days).toBe(30)
    expect(card.props.sentAt).toBe(null)
  })

  it('reads the latest signature', () => {
    expect(latestSent([])).toBe(null)
    expect(latestSent([{ signedAt: 'b' }, { signedAt: 'c' }, { signedAt: 'a' }])).toBe('c')
  })

  it('is on the home only while something sent is in progress', () => {
    for (const status of ['under_review', 'info_requested', 'approved', 'funded'])
      expect(sentInProgress([{ status }])).toBe(true)
    for (const status of ['signed', 'kyb_in_progress', 'compliance_approved'])
      expect(sentInProgress([{ status }])).toBe(true)
    for (const status of [
      'draft',
      'awaiting_signature',
      'units_issued',
      'commitment_confirmed',
      'cancelled',
    ])
      expect(sentInProgress([{ status }])).toBe(false)
    expect(sentInProgress([], true)).toBe(true)
    expect(sentInProgress([])).toBe(false)
  })

  it('widens the last half section left alone when the card is absent', () => {
    expect(widened(['docs', 'adviser', 'update'], false)).toBe('update')
    expect(widened(['adviser'], false)).toBe('adviser')
    expect(widened(['docs', 'adviser'], false)).toBe(null)
    expect(widened(['docs', 'adviser', 'update'], true)).toBe(null)
    expect(widened([], false)).toBe(null)
  })

  it('follows a sent order on INV-34 until it ends, and a file sent alone on INV-48', () => {
    expect(offersOnTracking('under_review', false)).toBe(true)
    expect(offersOnTracking('funded', false)).toBe(true)
    expect(offersOnTracking('approved', true)).toBe(false)
    expect(offersOnTracking('awaiting_signature', false)).toBe(false)
    expect(offersOnTracking('units_issued', false)).toBe(false)
    expect(offersOnRecap('dossier')).toBe(true)
    expect(offersOnRecap('direct')).toBe(false)
    expect(offersOnRecap('envoye')).toBe(false)
  })

  it('counts a first file sent, an update sent, or an order sent on the home', () => {
    expect(homeOffers([], { state: 'sent' }, null)).toBe(true)
    expect(homeOffers([], { state: 'todo' }, null)).toBe(false)
    expect(homeOffers([], null, 'sent')).toBe(true)
    expect(homeOffers([], null, 'due')).toBe(false)
    expect(homeOffers([{ status: 'approved' }], null, null)).toBe(true)
  })

  it('lists the half sections in order and sizes the card by their count', () => {
    expect(halfSections({ docs: true, adviser: true, update: true })).toEqual([
      'docs',
      'adviser',
      'update',
    ])
    expect(halfSections({ docs: false, adviser: true, update: false })).toEqual(['adviser'])
    expect(halfSections({ docs: true, adviser: false, update: true })).toEqual(['docs', 'update'])
    expect(cardClass(['docs'])).toBe('inv-stack')
    expect(cardClass(['docs', 'adviser'])).toBe('inv-stack inv-wide')
    expect(cardClass([])).toBe('inv-stack inv-wide')
  })
})
