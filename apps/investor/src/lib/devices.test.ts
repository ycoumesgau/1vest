// INV-103 « Appareils connectés » (D1 v219 `SecuritePreferences`, `MSecuritePreferences`): each
// device named by what it is, this one first, the line each kind of device says.

import { describe, expect, it, vi } from 'vitest'
import type { DeviceSession } from './core'

vi.mock('@1vest/portal/server', () => ({ locale: async () => 'fr' }))
const { deviceRows } = await import('./devices')
const { texts } = await import('./text')

const x = texts('fr')
const flat = (s: string) => s.replace(/\u00a0/g, ' ')
const session = (more: Partial<DeviceSession>): DeviceSession => ({
  id: 's',
  kind: 'web',
  device: 'Mac',
  city: null,
  current: false,
  biometrics: null,
  firstSeenAt: '2026-09-12T06:41:00Z',
  lastSeenAt: '2026-11-28T20:15:00Z',
  ...more,
})

describe('deviceRows', () => {
  it('says the fingerprint or the face for an Android phone, Face ID for an iPhone', () => {
    const meta = (device: 'Android' | 'iPhone') =>
      flat(
        deviceRows([session({ id: 'p', kind: 'app', device, biometrics: true })], x, 'f')[0]
          ?.meta ?? '',
      )
    expect([
      meta('Android').startsWith('Empreinte ou visage activé.'),
      meta('iPhone').startsWith('Face ID activé.'),
    ]).toEqual([true, true])
  })

  it('puts this device first, then the latest, each named and said as drawn', () => {
    const rows = deviceRows(
      [
        session({ id: 'tablet', device: 'iPad', lastSeenAt: '2026-11-28T20:15:00Z' }),
        session({
          id: 'app',
          kind: 'app',
          device: 'iPhone',
          biometrics: true,
          lastSeenAt: '2026-11-29T08:00:00Z',
        }),
        session({ id: 'here', current: true, lastSeenAt: '2026-11-01T08:00:00Z' }),
      ],
      x,
      'f',
    )
    expect(rows.map((r) => [r.id, r.icon, r.title, flat(r.meta), r.current])).toEqual([
      ['here', 'language', 'Navigateur web, sur cet ordinateur', 'Connectée maintenant.', true],
      [
        'app',
        'smartphone',
        'Application 1vest, sur iPhone',
        'Face ID activé. Première connexion le 12/09/2026 à 08:41.',
        false,
      ],
      [
        'tablet',
        'language',
        'Navigateur web, sur une tablette',
        'Dernière connexion le 28/11/2026 à 21:15.',
        false,
      ],
    ])
  })

  it('names the app on this phone, a browser on a phone, and an unknown device plainly', () => {
    const rows = deviceRows(
      [
        session({ id: 'a', kind: 'app', device: 'iPhone', biometrics: true, current: true }),
        session({ id: 'b', device: 'Android' }),
        session({ id: 'c', device: null, lastSeenAt: '2026-01-01T00:00:00Z' }),
        session({
          id: 'd',
          kind: 'app',
          device: 'Android',
          biometrics: false,
          lastSeenAt: '2025-01-01T00:00:00Z',
        }),
      ],
      x,
      'm',
    )
    expect(rows.map((r) => [r.title, flat(r.meta).split(' le ')[0]])).toEqual([
      ['Application 1vest, sur cet iPhone', 'Connecté maintenant.'],
      ['Navigateur web, sur un téléphone', 'Dernière connexion'],
      ['Navigateur web', 'Dernière connexion'],
      ['Application 1vest, sur Android', 'Première connexion'],
    ])
  })
})
