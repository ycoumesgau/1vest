import type { PayloadRequest } from 'payload'
import { describe, expect, it } from 'vitest'
import { MCP_CALL } from '../access'
import { Builders, refuseAnonymousCreate, TRUSTED_LOADER } from './Builders'

const anonymous = {
  user: null,
  context: {},
  t: ((key: string) => key) as never,
} as unknown as PayloadRequest
const builder = {
  ...anonymous,
  user: { id: 7, collection: 'builders' },
} as unknown as PayloadRequest

type AccessFn = (args: { req: PayloadRequest; id?: number | string }) => unknown
const access = Builders.access as Record<'read' | 'create' | 'update' | 'delete', AccessFn>

describe('Builders access', () => {
  for (const verb of ['read', 'create', 'update', 'delete'] as const) {
    it(`refuses ${verb} to an anonymous caller`, () => {
      expect(access[verb]({ req: anonymous, id: 1 })).toBe(false)
    })
  }

  it('refuses every verb to the CMS connector, even acting as a builder (its second lock)', () => {
    const connector = { ...builder, context: { [MCP_CALL]: true } } as unknown as PayloadRequest
    for (const verb of ['read', 'create', 'update', 'delete'] as const) {
      expect(access[verb]({ req: connector, id: 1 }), verb).toBe(false)
      expect(access[verb]({ req: builder, id: 1 }) === false, verb).toBe(false)
    }
  })

  it('lets a builder delete other builders only, by id or in bulk', () => {
    const others = { id: { not_equals: 7 } }
    expect(access.delete({ req: builder, id: 7 })).toEqual(others)
    expect(access.delete({ req: builder })).toEqual(others)
  })
})

describe('first builder', () => {
  const run = (req: PayloadRequest, operation: 'create' | 'update') =>
    refuseAnonymousCreate({ operation, req, args: {}, collection: {} } as never)

  it('refuses an anonymous create, which is what the "create first user" screen does', () => {
    expect(() => run(anonymous, 'create')).toThrow()
  })

  it('accepts a create from the trusted loader or from a signed-in builder', () => {
    expect(() =>
      run({ ...anonymous, context: { [TRUSTED_LOADER]: true } } as never, 'create'),
    ).not.toThrow()
    expect(() => run(builder, 'create')).not.toThrow()
  })

  it('is registered on the collection', () => {
    expect(Builders.hooks?.beforeOperation?.includes(refuseAnonymousCreate)).toBe(true)
  })
})
