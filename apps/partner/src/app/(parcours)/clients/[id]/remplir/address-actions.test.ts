import { beforeEach, describe, expect, it, vi } from 'vitest'

const addresses = vi.hoisted(() => vi.fn())
const state = vi.hoisted(() => ({ down: false }))
vi.mock('../../../../../lib/core', () => ({
  partner: {
    addresses: async (q: string) => {
      if (state.down) throw new Error('core answered 503')
      return addresses(q)
    },
  },
}))

const { searchAddress } = await import('./address-actions')

beforeEach(() => {
  addresses.mockReset()
  state.down = false
})

describe('PAR-24 « Adresse »: the search asked of core', () => {
  it('asks nothing under three characters, nor for what is not a text', async () => {
    expect(await searchAddress('12 ')).toEqual([])
    expect(await searchAddress(42 as unknown as string)).toEqual([])
    expect(addresses).not.toHaveBeenCalled()
  })

  it('asks core with the text trimmed and cut to 200 characters, and reads its answer', async () => {
    addresses.mockResolvedValue({
      addresses: [
        {
          label: '12 rue de la Paix 75002 Paris',
          line: '12 rue de la Paix',
          postcode: '75002',
          city: 'Paris',
        },
      ],
    })
    const found = await searchAddress(`  12 rue ${'x'.repeat(300)}`)
    expect(addresses.mock.calls[0]?.[0]).toHaveLength(200)
    expect(found).toEqual([
      {
        label: '12 rue de la Paix 75002 Paris',
        line1: '12 rue de la Paix',
        postalCode: '75002',
        city: 'Paris',
      },
    ])
  })

  it('proposes nothing on a refusal or a failure: the field stays free', async () => {
    addresses.mockResolvedValue(null)
    expect(await searchAddress('12 rue')).toEqual([])
    state.down = true
    expect(await searchAddress('12 rue')).toEqual([])
  })
})
