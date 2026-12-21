import { describe, expect, it, vi } from 'vitest'

vi.mock('next/headers', () => ({
  cookies: async () => ({ get: () => undefined }),
  headers: async () => new Headers(),
}))

const { exitKeyOf } = await import('./server')

const held = (state: string, step: number, apps: string[]) => ({
  run: { state, step },
  steps: apps.map((app) => ({ app })),
})

// One « Quitter le parcours » per screen (owner's test, 8 December 2026): the tunnel's own exit
// reads « Fermer » only while the guide's banner, which says it, is on this application.
describe('the exit of a tunnel while a guided journey plays', () => {
  it('reads « Fermer » under the banner of a run whose step is here', () => {
    expect(exitKeyOf(held('started', 2, ['investor', 'partner']), 'partner')).toBe(
      'portal.journey.close',
    )
  })

  it('keeps « Quitter le parcours » with no banner: no run, a run over, a step elsewhere', () => {
    expect(exitKeyOf(null, 'partner')).toBe('portal.journey.exit')
    expect(exitKeyOf(held('ended', 2, ['investor', 'partner']), 'partner')).toBe(
      'portal.journey.exit',
    )
    expect(exitKeyOf(held('started', 1, ['investor', 'partner']), 'partner')).toBe(
      'portal.journey.exit',
    )
  })
})
