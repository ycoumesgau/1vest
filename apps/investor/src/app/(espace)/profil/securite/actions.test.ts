import { beforeEach, describe, expect, it, vi } from 'vitest'

// `core` and the cookies stood in for: each write and each cookie is recorded.
const writes: { path: string; body: unknown; method?: string }[] = []
const set: [string, string][] = []
let answer: { status: number; body: Record<string, unknown> } = { status: 200, body: {} }
vi.mock('@/lib/core', async () => ({
  ID: /^[A-Za-z0-9_-]+$/,
  NOTIFICATION_CATEGORIES: ['team_requests', 'reminders', 'security'],
  write: async (path: string, body: unknown, method?: string) => {
    writes.push({ path, body, method })
    return answer
  },
}))
vi.mock('next/headers', () => ({
  cookies: async () => ({ set: (name: string, value: string) => set.push([name, value]) }),
}))
vi.mock('next/cache', () => ({ revalidatePath: () => undefined }))
vi.mock('@1vest/portal/server', () => ({
  APPEARANCE_COOKIE: 'iv_appearance',
  LOCALE_COOKIE: 'iv_locale',
}))

const { saveSetting, setNotification, signOutDevice, signOutOthers } = await import('./actions')

beforeEach(() => {
  writes.length = 0
  set.length = 0
  answer = { status: 200, body: {} }
})

describe('INV-103 as sent to core', () => {
  it('signs out one device by its id, nothing for an id that is not one, then the others', async () => {
    answer = { status: 204, body: {} }
    expect(await signOutDevice('s-2')).toEqual({ ok: true })
    expect(await signOutDevice('../me')).toEqual({ ok: false })
    // `core` refuses a session that is not hers, or a demo profile's: the row stays.
    for (const status of [403, 404, 409]) {
      answer = { status, body: { error: 'refused' } }
      expect(await signOutDevice('s-3')).toEqual({ ok: false, status })
    }
    answer = { status: 200, body: { signedOut: 2 } }
    expect(await signOutOthers()).toEqual({ ok: true })
    answer = { status: 409, body: { error: 'wrong_status', current: 'demo_profile' } }
    expect(await signOutOthers()).toEqual({ ok: false, status: 409 })
    expect(writes.map((w) => [w.path, w.method])).toEqual([
      ['me/sessions/s-2', 'DELETE'],
      ['me/sessions/s-3', 'DELETE'],
      ['me/sessions/s-3', 'DELETE'],
      ['me/sessions/s-3', 'DELETE'],
      ['me/sessions/actions/sign-out-others', undefined],
      ['me/sessions/actions/sign-out-others', undefined],
    ])
  })

  it('puts one box of a known category and channel, and reads the list back', async () => {
    answer = { status: 200, body: { categories: [{ category: 'reminders', email: true }] } }
    expect(await setNotification('reminders', 'email', true)).toEqual({
      ok: true,
      categories: [{ category: 'reminders', email: true }],
    })
    // @ts-expect-error a category core does not know
    expect(await setNotification('marketing', 'email', true)).toEqual({ ok: false })
    // @ts-expect-error a channel core does not know
    expect(await setNotification('reminders', 'sms', true)).toEqual({ ok: false })
    answer = { status: 400, body: { error: 'invalid' } }
    expect(await setNotification('security', 'push', false)).toEqual({ ok: false })
    expect(writes.map((w) => [w.path, w.body, w.method])).toEqual([
      [
        'me/notification-preferences',
        { category: 'reminders', channel: 'email', enabled: true },
        'PUT',
      ],
      [
        'me/notification-preferences',
        { category: 'security', channel: 'push', enabled: false },
        'PUT',
      ],
    ])
  })

  it('saves one setting on the account, and keeps the language and the theme on the browser', async () => {
    expect(await saveSetting({ appearance: 'dark' })).toEqual({ ok: true })
    expect(await saveSetting({ locale: 'en' })).toEqual({ ok: true })
    expect(await saveSetting({ detailedPortfolio: true })).toEqual({ ok: true })
    expect(set).toEqual([
      ['iv_appearance', 'dark'],
      ['iv_locale', 'en'],
    ])
    // @ts-expect-error a theme the kit does not draw
    expect(await saveSetting({ appearance: 'contrast' })).toEqual({ ok: false })
    // @ts-expect-error a language the portal does not speak
    expect(await saveSetting({ locale: 'de' })).toEqual({ ok: false })
    // Not a setting at all, as a hand-made call of the action could send.
    // @ts-expect-error null
    expect(await saveSetting(null)).toEqual({ ok: false })
    // @ts-expect-error a string
    expect(await saveSetting('locale')).toEqual({ ok: false })
    // Two settings at once, which the type lets through: one call, one setting.
    expect(await saveSetting({ locale: 'fr', detailedPortfolio: true })).toEqual({ ok: false })
    answer = { status: 400, body: {} }
    expect(await saveSetting({ locale: 'fr' })).toEqual({ ok: false })
    expect(set.length).toBe(2)
    expect(writes.map((w) => [w.body, w.method])).toEqual([
      [{ appearance: 'dark' }, 'PATCH'],
      [{ locale: 'en' }, 'PATCH'],
      [{ detailedPortfolio: true }, 'PATCH'],
      [{ locale: 'fr' }, 'PATCH'],
    ])
  })
})
