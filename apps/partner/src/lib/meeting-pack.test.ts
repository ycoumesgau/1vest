// The partner's reads of `core`'s meeting packs: the lines of « Dossiers de rendez-vous » come as
// `core`'s list route answers them, an array (`listPacks`, `answer` of an `ok` array).
import { afterEach, describe, expect, it, vi } from 'vitest'

const callCore = vi.hoisted(() => vi.fn())
vi.mock('@1vest/portal/server', () => ({
  caller: async () => ({ token: 't' }),
  callCore: (...args: unknown[]) => callCore(...args),
}))
const { meetingPacks } = await import('./meeting-pack')

const CLIENT = '399f1abb-bedd-505b-945c-34c6b6477136'
const HOUSEHOLD = 'dac8dd46-28ae-5305-a915-a1c8d98c5eb3'
const line = { id: 'p-1', purpose: 'annual_review', funds: [], sharedAt: null }

afterEach(() => callCore.mockReset())

describe('meetingPacks, the lists of a client and of a household', () => {
  it('reads the array core answers, on the client’s or the household’s path', async () => {
    callCore.mockResolvedValue(new Response(JSON.stringify([line]), { status: 200 }))
    expect(await meetingPacks.ofClient(CLIENT)).toEqual([line])
    expect(callCore.mock.calls[0]?.[0]).toBe(`partner/clients/${CLIENT}/meeting-packs`)
    callCore.mockResolvedValue(new Response(JSON.stringify([line]), { status: 200 }))
    expect(await meetingPacks.ofHousehold(HOUSEHOLD)).toEqual([line])
    expect(callCore.mock.calls[1]?.[0]).toBe(`partner/households/${HOUSEHOLD}/meeting-packs`)
  })

  it('reads nothing for a client core does not show', async () => {
    callCore.mockResolvedValue(
      new Response(JSON.stringify({ error: 'not_found' }), { status: 404 }),
    )
    expect(await meetingPacks.ofClient(CLIENT)).toBe(null)
  })
  it('keeps an id one segment of the path, as the other reads do', async () => {
    callCore.mockResolvedValue(new Response('[]', { status: 200 }))
    await meetingPacks.ofHousehold('../holders')
    expect(callCore.mock.calls[0]?.[0]).toBe('partner/households/..%2Fholders/meeting-packs')
  })
})
