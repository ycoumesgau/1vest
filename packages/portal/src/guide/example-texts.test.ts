import { describe, expect, it } from 'vitest'
import { examplesSaid } from './example-texts'

describe('an example’s texts', () => {
  it('are said in the visitor’s language, the other values as they are', () => {
    const examples = [{ page: '^/x$', fields: { reason: 't:demo.example.clearing', n: '3' } }]
    expect(examplesSaid(examples, 'en')?.[0]?.fields).toEqual({
      reason:
        'Namesake: the person listed does not have the client’s date of birth. Match dismissed.',
      n: '3',
    })
    expect(
      examplesSaid(examples, 'fr')?.[0]?.fields?.reason?.toString().startsWith('Homonyme'),
    ).toBe(true)
  })
})
