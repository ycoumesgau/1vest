import { describe, expect, it, vi } from 'vitest'
import { EXPO_RECEIPTS_URL, EXPO_SEND_URL, expoService, pushServiceFrom } from './expo'

/** #392: Expo's push service, as `core` calls it. */
const message = {
  to: 'ExponentPushToken[abcdefghijklmnopqrstuv]',
  title: '1vest Démo',
  body: 'Une réponse ou un document vous est demandé.',
  badge: 2,
  sound: 'default' as const,
  data: { path: '/' },
}

describe('Expo’s push service', () => {
  it('sends one message with the access token, and answers its ticket', async () => {
    const fetcher = vi.fn(async () => Response.json({ data: [{ status: 'ok', id: 'tk-1' }] }))
    const service = expoService('secret-token', fetcher as unknown as typeof fetch)
    expect(await service.send(message)).toEqual({ status: 'ok', id: 'tk-1' })
    const [url, init] = fetcher.mock.calls[0] as unknown as [string, RequestInit]
    expect(url).toBe(EXPO_SEND_URL)
    expect((init.headers as Record<string, string>).authorization).toBe('Bearer secret-token')
    expect(JSON.parse(init.body as string)).toEqual([message])
  })

  it('keeps only the status of a refused call, never its text', async () => {
    const fetcher = vi.fn(async () => new Response('token secret-token refused', { status: 401 }))
    const service = expoService('secret-token', fetcher as unknown as typeof fetch)
    const error = await service.send(message).catch((e: Error) => e)
    expect((error as Error).message).toBe('expo_http_401')
    fetcher.mockResolvedValueOnce(Response.json({ data: [] }))
    expect(((await service.send(message).catch((e: Error) => e)) as Error).message).toBe(
      'expo_no_ticket',
    )
  })

  it('reads receipts by ticket', async () => {
    const answer = { 'tk-1': { status: 'error', details: { error: 'DeviceNotRegistered' } } }
    const fetcher = vi.fn(async () => Response.json({ data: answer }))
    const service = expoService('t', fetcher as unknown as typeof fetch)
    expect(await service.receipts(['tk-1'])).toEqual(answer)
    const [url, init] = fetcher.mock.calls[0] as unknown as [string, RequestInit]
    expect(url).toBe(EXPO_RECEIPTS_URL)
    expect(JSON.parse(init.body as string)).toEqual({ ids: ['tk-1'] })
    fetcher.mockResolvedValueOnce(Response.json({ data: [] }))
    expect(await service.receipts(['tk-1'])).toEqual({})
  })

  it('exists only with its access token', () => {
    expect(pushServiceFrom({})).toBe(null)
    expect(pushServiceFrom({ EXPO_ACCESS_TOKEN: '  ' })).toBe(null)
    expect(pushServiceFrom({ EXPO_ACCESS_TOKEN: 'x' })).not.toBe(null)
  })
})
