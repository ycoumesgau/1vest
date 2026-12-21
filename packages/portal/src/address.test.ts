import { describe, expect, it } from 'vitest'
import { foundAddresses } from './address'

const a = (label: string, rest: Record<string, unknown> = {}) => ({
  label,
  line: `${label} line`,
  postcode: '75002',
  city: 'Paris',
  ...rest,
})

describe('foundAddresses: core’s answer to the address search, cut into fields', () => {
  it('keeps five at most, one per label, and leaves out a malformed entry', () => {
    const body = {
      addresses: [a('1'), a('1'), a('2', { city: 3 }), a('3'), a('4'), a('5'), a('6'), a('7')],
    }
    expect(foundAddresses(body).map((x) => x.label)).toEqual(['1', '3', '4', '5', '6'])
    expect(foundAddresses(body)[0]).toEqual({
      label: '1',
      line1: '1 line',
      postalCode: '75002',
      city: 'Paris',
    })
  })

  it('reads nothing from a refusal or a body of another shape', () => {
    expect(foundAddresses(null)).toEqual([])
    expect(foundAddresses({ addresses: 'x' })).toEqual([])
    expect(foundAddresses({})).toEqual([])
  })
})
