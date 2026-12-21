// A profile opened from the mobile app reaches this route in the phone's browser as an address
// (owner's test of 16/12/2026): it is sent to the sign-in page, and nobody is signed in.

import { describe, expect, it, vi } from 'vitest'

const opened = vi.fn()
vi.mock('@1vest/portal/server', () => ({ authRoutes: () => ({ profile: opened }) }))
const { GET } = await import('./route')

describe('GET /auth/profil', () => {
  it('sends to /connexion of its own host, with no cookie and no sign-in', () => {
    const answer = GET(new Request('https://partner.1vest.app/auth/profil'))
    expect(answer.status).toBe(303)
    expect(answer.headers.get('location')).toBe('https://partner.1vest.app/connexion')
    expect(answer.headers.get('set-cookie')).toBe(null)
    expect(opened).not.toHaveBeenCalled()
  })
})
