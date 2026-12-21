import { beforeEach, describe, expect, it, vi } from 'vitest'

// `core` stood in for: the code request is recorded and answers what the test set.
const sent: { email: string; with: unknown }[] = []
let answer: { status: number; body: { error?: string } } = { status: 202, body: {} }
// The cookie's name and flags are the portal's own, not stood in for.
vi.mock('@1vest/portal/server', async (actual) => ({
  SIGNIN_COOKIE: (await actual<typeof import('@1vest/portal/server')>()).SIGNIN_COOKIE,
  SIGNUP_COOKIE: (await actual<typeof import('@1vest/portal/server')>()).SIGNUP_COOKIE,
  cookieOptions: (await actual<typeof import('@1vest/portal/server')>()).cookieOptions,
  callerOf: () => ({}),
  core: {
    requestCode: async (_audience: string, email: string, _caller: unknown, with_: unknown) => {
      sent.push({ email, with: with_ })
      return answer
    },
  },
}))
const jar = new Map<string, string>()
const flags = new Map<string, unknown>()
vi.mock('next/headers', () => ({
  headers: async () => new Headers(),
  cookies: async () => ({
    set: (name: string, value: string, options: unknown) => {
      jar.set(name, value)
      flags.set(name, options)
    },
  }),
}))
const redirected: string[] = []
vi.mock('next/navigation', () => ({
  redirect: (path: string) => {
    redirected.push(path)
    throw new Error('NEXT_REDIRECT')
  },
}))

const { signUp } = await import('./actions')

const form = (fields: Record<string, string>) => {
  const data = new FormData()
  for (const [k, v] of Object.entries(fields)) data.set(k, v)
  return data
}
const valid = form({
  email: 'ines.kervella@exemple.fr',
  firstNames: 'Inès',
  lastName: 'Kervella',
  phone: '+33 6 00 00 00 42',
  consent: 'on',
})
const empty = { values: {}, errors: {} }

beforeEach(() => {
  sent.length = 0
  redirected.length = 0
  jar.clear()
  flags.clear()
  answer = { status: 202, body: {} }
})

describe('INV-05 « Créer mon compte »', () => {
  it('asks core for a code with the sign-up, keeps the address and opens INV-02', async () => {
    await expect(signUp(empty, valid)).rejects.toThrow('NEXT_REDIRECT')
    expect(sent).toEqual([
      {
        email: 'ines.kervella@exemple.fr',
        with: {
          signUp: {
            firstNames: 'Inès',
            lastName: 'Kervella',
            phone: '+33600000042',
            consent: true,
          },
        },
      },
    ])
    expect(jar.get('iv_signin')).toBe('ines.kervella@exemple.fr')
    // Its session will open on INV-04 « Bienvenue ».
    expect(jar.get('iv_signup')).toBe('1')
    // Host-only, never read by a script, sent only over HTTPS and from the portal's own pages, and
    // kept only for the code's ten minutes (auth ADR).
    expect(flags.get('iv_signin')).toEqual({
      httpOnly: true,
      secure: true,
      sameSite: 'lax',
      path: '/',
      maxAge: 600,
    })
    expect(redirected).toEqual(['/connexion/code'])
  })

  it('takes any other refusal of core as unavailable, and keeps no address', async () => {
    for (const refusal of [
      { status: 400, body: { error: 'invalid_sign_up' } },
      { status: 403, body: {} },
    ]) {
      answer = refusal
      expect(await signUp(empty, valid)).toMatchObject({ errors: {}, banner: 'unavailable' })
    }
    expect(jar.size).toBe(0)
    expect(redirected).toEqual([])
  })

  it('never calls core while a field is to fix', async () => {
    const state = await signUp(empty, form({ email: 'ines.kervella@exemple.fr' }))
    expect(sent.length).toBe(0)
    expect(Object.keys(state.errors).sort()).toEqual(['consent', 'firstNames', 'lastName', 'phone'])
  })

  it('tells the day’s sending limit from the hour’s codes, and keeps what was typed', async () => {
    answer = { status: 429, body: { error: 'daily_cap' } }
    const daily = await signUp(empty, valid)
    expect(daily.banner).toBe('daily')
    expect(daily.values.lastName).toBe('Kervella')
    expect(daily.values.phone).toBe('+33 6 00 00 00 42')
    answer = { status: 429, body: { error: 'too_many_requests' } }
    expect((await signUp(empty, valid)).banner).toBe('codes')
    answer = { status: 503, body: {} }
    expect((await signUp(empty, valid)).banner).toBe('unavailable')
    expect(jar.size).toBe(0)
    expect(redirected.length).toBe(0)
  })

  it('puts core’s refusal of a plain address on the address field, and opens nothing', async () => {
    answer = { status: 400, body: { error: 'invalid_email' } }
    const state = await signUp(empty, valid)
    expect(state.errors).toEqual({ email: 'inv.signup.error.plain' })
    expect(state.banner).toBe(undefined)
    expect(jar.size).toBe(0)
    expect(redirected.length).toBe(0)
  })
})
