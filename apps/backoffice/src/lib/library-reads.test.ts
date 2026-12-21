import { beforeEach, describe, expect, it, vi } from 'vitest'

// BO-70's read of the library (D3 v202 #865): « État » sent to `core` as its `state`.
const portal = vi.hoisted(() => ({ callCore: vi.fn(), caller: vi.fn(async () => ({})) }))
vi.mock('@1vest/portal/server', () => portal)

const { libraryLines } = await import('./library-reads')

const NONE = { classe: '', categorie: '', fonds: '', porteur: '', publie: '' } as const

const queryOf = (): Record<string, string> =>
  (portal.callCore.mock.calls[0]?.[1] as { query: Record<string, string> } | undefined)?.query ?? {}

describe('libraryLines', () => {
  beforeEach(() => {
    portal.callCore.mockReset()
    portal.callCore.mockImplementation(async () => new Response(JSON.stringify({ lines: [] })))
  })

  it('asks the published lines by default, the withdrawn under « Retirés », both under « Tous »', async () => {
    await libraryLines(NONE)
    expect(portal.callCore).toHaveBeenCalledTimes(1)
    expect('state' in queryOf()).toBe(false)
    portal.callCore.mockClear()
    await libraryLines({ ...NONE, etat: 'retires' })
    expect(queryOf().state).toBe('withdrawn')
    portal.callCore.mockClear()
    await libraryLines({ ...NONE, etat: 'tous' })
    expect(queryOf().state).toBe('all')
  })
})
