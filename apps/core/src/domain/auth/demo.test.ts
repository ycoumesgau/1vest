import { describe, expect, it } from 'vitest'
import type { Database } from '../db/client'
import { DEMO_PROFILES, openProfile } from './demo'
import type { AuthConfig } from './signIn'

// A database that fails on any use: the door's first guard must answer before reaching it.
let reached = 0
const untouched = new Proxy(
  {},
  {
    get() {
      reached += 1
      throw new Error('the database was reached')
    },
  },
) as Database

const config: AuthConfig = {
  secret: 'a-secret-of-the-test-of-32-characters!',
  portalUrls: {
    investor: 'https://investor.test',
    partner: 'https://partner.test',
    backoffice: 'https://backoffice.test',
  },
}

describe('the door of the demo profiles, before any database', () => {
  it("refuses another audience's profile and an unknown key without reading anything", async () => {
    reached = 0
    for (const profile of DEMO_PROFILES) {
      for (const audience of ['investor', 'partner', 'backoffice'] as const) {
        if (audience === profile.audience) continue
        const answer = await openProfile(untouched, config, {
          audience,
          key: profile.persona.key,
          ip: '198.51.100.1',
        })
        expect(answer).toEqual({ status: 'unknown_profile' })
      }
    }
    expect(
      await openProfile(untouched, config, { audience: 'investor', key: 'nobody', ip: '1' }),
    ).toEqual({ status: 'unknown_profile' })
    expect(reached).toBe(0)
  })

  it('goes on to the database for a profile of its own audience', async () => {
    reached = 0
    await expect(
      openProfile(untouched, config, { audience: 'investor', key: 'client-1', ip: '1' }),
    ).rejects.toThrow('the database was reached')
    expect(reached).toBe(1)
  })
})
