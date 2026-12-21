// The home's server read of its pins (#447, #491, #510): what each answer of core becomes, and
// the titles before the figures, on both homes (D2 v159 `PAR-10-vues` state 3).
import { Suspense } from 'react'
import { afterEach, describe, expect, it, vi } from 'vitest'

const core = vi.hoisted(() => ({ call: vi.fn() }))
vi.mock('../core', () => ({ callCore: core.call }))
vi.mock('../session', () => ({ caller: async () => ({ token: 't' }) }))

const { PinnedViewsSection, readPins } = await import('./pinned-server')
const { PINS_TIMEOUT_MS } = await import('./pins')

afterEach(() => {
  core.call.mockReset()
  vi.restoreAllMocks()
})

describe('readPins', () => {
  it('asks core for this home’s pins in its language, bounded in time', async () => {
    const timeout = vi.spyOn(AbortSignal, 'timeout')
    core.call.mockResolvedValue(Response.json({ items: [{ id: 'a' }], max: 12 }))
    expect(await readPins('partner', 'en')).toEqual({ items: [{ id: 'a' }], max: 12 })
    expect(timeout).toHaveBeenCalledWith(PINS_TIMEOUT_MS)
    const [path, options] = core.call.mock.calls[0] ?? []
    expect(path).toBe('partner/assistant/pins')
    expect(options).toEqual({
      token: 't',
      query: { locale: 'en' },
      signal: timeout.mock.results[0]?.value,
    })
  })

  it('asks for the titles alone when told to (#510)', async () => {
    core.call.mockResolvedValue(Response.json({ items: [], max: 12 }))
    await readPins('partner', 'fr', false)
    expect(core.call.mock.calls[0]?.[1]?.query).toEqual({ locale: 'fr', fill: 'false' })
  })

  it.each([
    [
      'core refusing this person the assistant (4xx)',
      () => Response.json({}, { status: 403 }),
      { items: [], max: null },
    ],
    [
      'a list without its maximum',
      () => Response.json({ items: [], max: '12' }),
      { items: [], max: null },
    ],
    ['a maximum of zero', () => Response.json({ items: [], max: 0 }), { items: [], max: null }],
    ['a negative maximum', () => Response.json({ items: [], max: -1 }), { items: [], max: null }],
    [
      'a maximum not whole',
      () => Response.json({ items: [], max: 12.5 }),
      { items: [], max: null },
    ],
    ['core failing', () => Response.json({}, { status: 502 }), null],
    ['core out of reach', () => Promise.reject(new Error('down')), null],
    ['a body without its list', () => Response.json({ items: 'no' }), null],
    ['a body that is not JSON', () => new Response('<html>', { status: 200 }), null],
  ] as const)('reads %s', async (_, answer, expected) => {
    core.call.mockImplementation(async () => answer())
    expect(await readPins('investor', 'fr')).toEqual(expected)
  })
})

describe('PinnedViewsSection', () => {
  it('shows the adviser the titles first, each view waiting for its figures', async () => {
    core.call.mockResolvedValue(Response.json({ items: [{ id: 'a', title: 'T' }], max: 12 }))
    const section = (await PinnedViewsSection({ audience: 'partner', locale: 'fr' })) as {
      type: unknown
      props: { fallback: { props: Record<string, unknown> } }
    }
    expect(core.call.mock.calls[0]?.[1]?.query).toEqual({ locale: 'fr', fill: 'false' })
    expect(section.type).toBe(Suspense)
    expect(section.props.fallback.props).toMatchObject({
      items: [{ id: 'a', title: 'T' }],
      max: 12,
      loading: true,
    })
  })

  it('shows the investor the titles first too, never an empty home while views are filled', async () => {
    core.call.mockResolvedValue(Response.json({ items: [{ id: 'a', title: 'T' }], max: 12 }))
    const section = (await PinnedViewsSection({ audience: 'investor', locale: 'fr' })) as {
      type: unknown
      props: { fallback: { props: Record<string, unknown> } }
    }
    expect(core.call.mock.calls[0]?.[1]?.query).toEqual({ locale: 'fr', fill: 'false' })
    expect(section.type).toBe(Suspense)
    expect(section.props.fallback.props).toMatchObject({
      audience: 'investor',
      items: [{ id: 'a', title: 'T' }],
      loading: true,
    })
  })

  it('draws state 5 with no second read when the titles could not be read', async () => {
    core.call.mockResolvedValue(Response.json({}, { status: 502 }))
    const section = (await PinnedViewsSection({ audience: 'partner', locale: 'fr' })) as {
      type: unknown
      props: Record<string, unknown>
    }
    expect(core.call).toHaveBeenCalledTimes(1)
    expect(section.type).not.toBe(Suspense)
    expect(section.props.items).toBeNull()
  })

  it('keeps each title with its own « Réessayer » when the figures could not be read', async () => {
    core.call
      .mockResolvedValueOnce(Response.json({ items: [{ id: 'a', title: 'T' }], max: 12 }))
      .mockResolvedValueOnce(Response.json({}, { status: 502 }))
    type Filled = {
      type: (p: unknown) => Promise<{ props: Record<string, unknown> }>
      props: unknown
    }
    const section = (await PinnedViewsSection({ audience: 'partner', locale: 'fr' })) as {
      props: { children: Filled }
    }
    const filled = await section.props.children.type(section.props.children.props)
    expect(filled.props).toMatchObject({ items: [{ id: 'a', title: 'T' }], max: 12, failed: true })
  })
})
