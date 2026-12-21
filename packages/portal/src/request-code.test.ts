import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { core } from './core'

// `core` stood in for: each call's path and JSON body are recorded.
const calls: { url: string; body: unknown }[] = []
beforeEach(() => {
  calls.length = 0
  vi.stubEnv('CORE_URL', 'http://core.test')
  vi.stubGlobal('fetch', async (url: string, init: RequestInit) => {
    calls.push({ url, body: JSON.parse(String(init.body)) })
    return new Response('{}', { status: 202 })
  })
})
afterEach(() => {
  vi.unstubAllEnvs()
  vi.unstubAllGlobals()
})

describe('E1, the code request', () => {
  it('carries the direct sign-up (INV-05) beside the address, so that core can open the account', async () => {
    const signUp = {
      firstNames: 'Inès',
      lastName: 'Kervella',
      phone: '+33600000042',
      consent: true as const,
    }
    await core.requestCode('investor', 'ines.kervella@exemple.fr', {}, { signUp })
    expect(calls).toEqual([
      {
        url: 'http://core.test/v1/auth/investor/code',
        body: { email: 'ines.kervella@exemple.fr', signUp },
      },
    ])
  })
})
