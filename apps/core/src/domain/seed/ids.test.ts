import { describe, expect, it } from 'vitest'
import { seedId, uuidV5 } from './ids'

describe('uuidV5', () => {
  it('matches the RFC 9562 example (DNS namespace, www.example.com)', () => {
    expect(uuidV5('www.example.com', '6ba7b810-9dad-11d1-80b4-00c04fd430c8')).toBe(
      '2ed6657d-e927-568b-95e1-2665a8aea6a2',
    )
  })

  it('gives one id per table and key, the same on every call', () => {
    expect(seedId('fund', 'a')).toBe(seedId('fund', 'a'))
    expect(seedId('fund', 'a') === seedId('fund', 'b')).toBe(false)
    expect(seedId('fund', 'a') === seedId('share_class', 'a')).toBe(false)
  })
})
