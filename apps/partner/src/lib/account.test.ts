import { describe, expect, it } from 'vitest'
import {
  byPeriod,
  deviceMeta,
  devicesInOrder,
  deviceTitle,
  filtered,
  notificationLine,
  notificationText,
  periodOf,
  received,
  sampleTime,
} from './account'
import type { DeviceSession, PartnerNotification, PartnerSettings } from './core'

const now = new Date('2026-11-30T10:00:00Z')
const note = (over: Partial<PartnerNotification> = {}): PartnerNotification => ({
  id: 'n',
  code: 'N9',
  target: null,
  readAt: null,
  createdAt: '2026-11-30T08:12:00Z',
  group: 'payments_units',
  client: 'Florent Vételay',
  fund: '1vest Capital Europe 3',
  ...over,
})

describe('PAR-11 lines', () => {
  it('falls back to the portal’s text by code and subject first, then by code (#561)', () => {
    const anonymous = { client: null, fund: null, group: null }
    expect(
      notificationText(note({ code: 'N1', subjectType: 'redemption_request', ...anonymous }), 'fr'),
    ).toBe('Une demande de rachat a été préparée pour vous\u00a0: elle attend votre confirmation.')
    expect(notificationText(note({ code: 'N1', ...anonymous }), 'fr')).toBe(
      'Une souscription a été préparée pour vous\u00a0: elle attend votre réponse.',
    )
  })
  it('names the client and the fund as D2 writes them', () => {
    expect(notificationText(note(), 'fr')).toBe(
      'Parts émises pour Florent Vételay, 1vest Capital Europe 3',
    )
    expect(notificationText(note({ code: 'N5', fund: null }), 'fr')).toBe(
      'Florent Vételay a complété son parcours : sa souscription est à valider',
    )
  })
  it('names the subject a client chose for her message, never its text (D2 v214 state 3)', () => {
    const message = { code: 'CLIENT_MESSAGE', fund: null, group: 'client_messages' as const }
    expect(
      notificationText(
        note({ ...message, client: 'Camille Vasseur', params: { subject: 'subscription' } }),
        'fr',
      ),
    ).toBe('Camille Vasseur vous a écrit : « Une souscription »')
    const company = {
      ...message,
      client: 'Étienne Rouvière',
      params: { subject: 'subscription', company: 'Rouvière Participations SAS' },
    }
    expect(notificationText(note(company), 'fr')).toBe(
      'Étienne Rouvière vous a écrit : « Une souscription », pour Rouvière Participations SAS',
    )
    expect(
      notificationText(
        note({ ...company, params: { ...company.params, writer: 'Lou Ferrazane' } }),
        'fr',
      ),
    ).toBe('Lou Ferrazane (Rouvière Participations SAS) vous a écrit : « Une souscription »')
  })
  it('elides « de » before a client whose name opens on a vowel', () => {
    expect(notificationText(note({ code: 'N2', client: 'Albane Ravier', fund: null }), 'fr')).toBe(
      '1vest demande un élément pour la souscription d’Albane Ravier',
    )
    expect(notificationText(note({ code: 'N2', fund: null }), 'fr')).toBe(
      '1vest demande un élément pour la souscription de Florent Vételay',
    )
  })
  it('leaves a fund not named out, and takes the bell’s words when the client is not named', () => {
    expect(notificationText(note({ fund: null }), 'fr')).toBe('Parts émises pour Florent Vételay')
    expect(notificationText(note({ client: null }), 'fr').includes('{{')).toBe(false)
    expect(notificationText(note({ code: 'N10', client: null }), 'fr')).toBe(
      'Un nouveau document est disponible : 1vest Capital Europe 3',
    )
    expect(notificationText(note({ code: 'ZZ' }), 'fr')).toBe(
      'Une nouvelle notification vous attend.',
    )
  })
  it('writes the category and when, by the day in Paris', () => {
    expect(notificationLine(note(), 'fr', now)).toBe('Paiements et parts · Aujourd’hui à 09:12')
    expect(
      notificationLine(note({ createdAt: '2026-11-28T17:40:00Z', group: 'security' }), 'fr', now),
    ).toBe('Sécurité · Le 28/11/2026 à 18:40')
    expect(notificationLine(note({ createdAt: '2026-11-22T09:00:00Z' }), 'fr', now)).toBe(
      'Paiements et parts · Le 22/11/2026',
    )
  })
  it('groups by today, the last 7 days and earlier, in order', () => {
    expect(periodOf('2026-11-29T23:30:00Z', now)).toBe('today')
    expect(periodOf('2026-11-29T22:30:00Z', now)).toBe('week')
    expect(periodOf('2026-11-22T09:00:00Z', now)).toBe('earlier')
    const items = ['2026-11-30T08:00:00Z', '2026-11-28T08:00:00Z', '2026-11-20T08:00:00Z'].map(
      (createdAt) => ({ createdAt }),
    )
    expect(byPeriod(items, now).map((p) => [p.period, p.items.length])).toEqual([
      ['today', 1],
      ['week', 1],
      ['earlier', 1],
    ])
  })
  it('filters the unread and one category', () => {
    const list = [
      note({ id: 'a' }),
      note({ id: 'b', readAt: now.toISOString() }),
      note({ id: 'c', group: 'security' }),
    ]
    expect(filtered(list, { unread: true, category: null }).map((n) => n.id)).toEqual(['a', 'c'])
    expect(filtered(list, { unread: false, category: 'security' }).map((n) => n.id)).toEqual(['c'])
  })
})

describe('« Ce que vous recevez »', () => {
  const settings = (email: string[], hour: number | null): PartnerSettings => ({
    categories: (
      [
        'client_subscriptions',
        'client_messages',
        'onevest_requests',
        'payments_units',
        'client_files',
        'fund_documents',
        'security',
      ] as const
    ).map((category) => ({
      category,
      inApp: true,
      email: email.includes(category),
      locked: category === 'security',
    })),
    dailySummaryHour: hour,
  })
  it('says the three lines as D2 writes them', () => {
    expect(
      received(settings(['client_subscriptions', 'onevest_requests', 'security'], 8), 'fr'),
    ).toEqual({
      inApp: 'Les 7 catégories',
      email: 'Souscriptions, demandes de 1vest et sécurité',
      daily: 'Chaque jour ouvré à 8 h',
    })
    expect(received(settings([], null), 'fr')).toMatchObject({ email: 'Aucune', daily: 'Arrêté' })
  })
})

describe('PAR-80 devices', () => {
  const session = (over: Partial<DeviceSession>): DeviceSession => ({
    id: 'x',
    kind: 'web',
    device: 'Windows',
    city: null,
    current: false,
    firstSeenAt: '2026-11-20T08:00:00Z',
    lastSeenAt: '2026-11-21T08:02:00Z',
    ...over,
  })
  it('names a device and its last activity; this one first', () => {
    expect(deviceTitle(session({ device: 'iPhone' }), 'fr')).toBe('Navigateur sur iPhone')
    expect(deviceTitle(session({ device: null }), 'fr')).toBe('Navigateur')
    expect(deviceMeta(session({}), 'fr')).toBe('Dernière activité le 21/11/2026 à 09:02')
    expect(deviceMeta(session({ current: true }), 'fr')).toBe('Cet appareil · session en cours')
    expect(
      devicesInOrder([session({ id: 'a' }), session({ id: 'b', current: true })]).map((s) => s.id),
    ).toEqual(['b', 'a'])
  })
})

describe('PAR-80 state 1, the sample summary', () => {
  it('leaves on a working day: today, or the Monday after a weekend', () => {
    expect(sampleTime(now, 8, 'fr')).toBe('Lun. 30/11/2026, 08:00')
    expect(sampleTime(new Date('2026-12-05T10:00:00Z'), 18, 'fr')).toBe('Lun. 07/12/2026, 18:00')
  })
})
