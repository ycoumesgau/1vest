import { describe, expect, it } from 'vitest'
import { ownPath } from './paths'

describe('a path of the back office only', () => {
  it('keeps a path of the portal, with its query', () => {
    expect(ownPath('/operations?ordre=a&fait=x')).toBe('/operations?ordre=a&fait=x')
    expect(ownPath('/')).toBe('/')
  })

  it('refuses another site, however it is written', () => {
    for (const value of [
      'https://example.test',
      '//example.test',
      '/\\example.test',
      '/\t/example.test',
      '/\n/example.test',
      '/\r/example.test',
      '/%09/x\u0000',
      'operations',
      '',
      null,
      undefined,
    ])
      expect([value, ownPath(value, '/f')]).toEqual([value, '/f'])
  })
})
