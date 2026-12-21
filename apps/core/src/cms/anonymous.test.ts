import type { PayloadRequest, SanitizedCollectionConfig } from 'payload'
import { describe, expect, it } from 'vitest'
import configPromise from '../payload.config'

/**
 * Payload's half of the anonymous list (auth ADR, "Every access function starts from a
 * refusal"). The builders' API answers an anonymous caller only on the auth operations of the
 * `builders` collection that the ADR names; every collection's data refuses it. A new collection,
 * global or endpoint changes what this test enumerates, and must be added here on purpose.
 */
/** The auth operations an anonymous caller may call (auth ADR, the named list). */
const NAMED_AUTH = [
  'post /login',
  'post /forgot-password',
  'post /reset-password',
  'get /init',
  'post /unlock',
  'post /first-register',
]
/** Auth operations that act on the caller's own builder session: nothing without one. */
const SESSION_AUTH = ['get /me', 'post /logout', 'post /refresh-token', 'post /verify/:id']
/** Data operations, each governed by the collection's access verbs below. */
const DATA = [
  'get /count',
  'post /',
  'delete /',
  'delete /:id',
  'post /access/:id?',
  'get /versions',
  'post /:id/duplicate',
  'get /',
  'get /:id',
  'get /versions/:id',
  'post /versions/:id',
  'patch /',
  'patch /:id',
  // payload-preferences: a builder's own preferences, by key.
  'get /:key',
  'delete /:key',
  'post /:key',
]
const VERBS = ['read', 'create', 'update', 'delete'] as const

const anonymous = {
  user: null,
  context: {},
  t: ((key: string) => key) as never,
} as unknown as PayloadRequest

describe('Payload for an anonymous caller', async () => {
  const config = await configPromise
  const ours = config.collections.filter((c) => !c.slug.startsWith('payload-'))

  it('serves the collections and endpoints it names, and nothing else', () => {
    expect(ours.map((c) => c.slug).sort()).toEqual([
      'app-links',
      'builders',
      'demo-caps',
      'email-templates',
      'glossary',
      'mcp-codes',
      'mcp-connections',
      'mcp-journal',
      'texts',
    ])
    expect(config.globals).toEqual([])
    expect((config.endpoints ?? []).map((e) => `${e.method} ${e.path}`)).toEqual(['get /access'])
    for (const c of config.collections) {
      const endpoints = (c.endpoints || []).map((e) => `${e.method} ${e.path}`)
      const unknown = endpoints.filter(
        (e) =>
          !DATA.includes(e) && !(c.auth && (NAMED_AUTH.includes(e) || SESSION_AUTH.includes(e))),
      )
      expect(unknown, c.slug).toEqual([])
      if (c.slug === 'builders') expect(NAMED_AUTH.every((e) => endpoints.includes(e))).toBe(true)
    }
  })

  it('refuses every verb of every collection, Payload’s own included', async () => {
    for (const c of config.collections) {
      for (const verb of VERBS) {
        const access = (c.access as SanitizedCollectionConfig['access'])[verb] as
          | ((args: { req: PayloadRequest; id?: number }) => unknown)
          | undefined
        expect(typeof access, `${c.slug}.${verb}`).toBe('function')
        expect(await access?.({ req: anonymous, id: 1 }), `${c.slug}.${verb}`).toBe(false)
      }
    }
  })

  it('opens auth to the builders only, without e-mail verification or API keys', () => {
    const auth = ours.filter((c) => c.auth)
    expect(auth.map((c) => c.slug)).toEqual(['builders'])
    const builders = auth[0] as SanitizedCollectionConfig
    expect(Boolean(builders.auth.verify)).toBe(false)
    expect(Boolean(builders.auth.useAPIKey)).toBe(false)
    expect(Boolean(builders.auth.disableLocalStrategy)).toBe(false)
    // `first-register` creates a builder: refused to an anonymous caller by the collection's
    // hook (Builders.test.ts); `verify` does nothing while verification is off.
  })
})
