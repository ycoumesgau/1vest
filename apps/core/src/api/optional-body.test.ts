import { describe, expect, it } from 'vitest'
import { optionalBody } from './domain'

/**
 * An action that takes a body or none (`route(…, { body: 'optional' })`, #972): nothing is an
 * empty object, anything else must parse; `route` then refuses what is not an object (400).
 */
describe('an optional body', () => {
  const read = (text: string) =>
    optionalBody(new Request('http://core.test/', { method: 'POST', body: text }))

  it('takes nothing, or only blanks, as an empty object', async () => {
    expect(await read('')).toEqual({})
    expect(await read('  \n')).toEqual({})
  })

  it('parses what is sent, and gives null for what does not parse', async () => {
    expect(await read('{"title":"a"}')).toEqual({ title: 'a' })
    expect(await read('[1]')).toEqual([1])
    expect(await read('{title')).toBe(null)
  })
})
