import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'

/**
 * The resets' notice (D0 v159 `DemoReset`) is served to a portal's server only, with its key: any
 * other caller gets a 404 before the database is asked.
 */
const read = vi.fn()
vi.mock('./context', async (actual) => ({
  ...(await actual<typeof import('./context')>()),
  database: () => {
    read()
    throw new Error('the database was asked')
  },
}))

const KEY = 'k'.repeat(40)
let saved: string | undefined
beforeEach(() => {
  saved = process.env.PORTAL_KEY
  process.env.PORTAL_KEY = KEY
  read.mockClear()
})
afterEach(() => {
  process.env.PORTAL_KEY = saved
})

describe('the resets’ notice', () => {
  it('is a 404 without the portals’ key, or with another', async () => {
    const { GET } = await import('../app/v1/demo/resets/notice/route')
    for (const headers of [{}, { 'x-portal-key': 'x'.repeat(40) }] as Record<string, string>[]) {
      const response = await GET(
        new Request('https://core.invalid/v1/demo/resets/notice', { headers }),
      )
      expect(response.status).toBe(404)
    }
    expect(read).not.toHaveBeenCalled()
    // With the key, the database is asked.
    await expect(
      GET(
        new Request('https://core.invalid/v1/demo/resets/notice', {
          headers: { 'x-portal-key': KEY },
        }),
      ),
    ).rejects.toThrow('the database was asked')
    // The route's module brings the reset's: a cold import takes a few seconds.
  }, 60_000)
})
