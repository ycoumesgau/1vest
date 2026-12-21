import { afterEach, describe, expect, it, vi } from 'vitest'
import { personaOf } from './signIn'

/**
 * The persona label of an outbox row (foundations 12): an alias of the demo mailbox gets its
 * `+tag`, an outside address none (issue #160), notices included, which read the mailbox from
 * `DEMO_MAILBOX`.
 */
afterEach(() => vi.unstubAllEnvs())

describe('the persona label', () => {
  it('names an alias of the demo mailbox, and nothing outside it', () => {
    vi.stubEnv('DEMO_MAILBOX', 'demo.mailbox@example.test')
    expect(personaOf('demo.mailbox+client1@example.test')).toBe('client1')
    expect(personaOf('lea.exemple+portail@example.org')).toBe(null)
    expect(personaOf('lea.exemple+portail@example.org', 'demo.mailbox@example.test')).toBe(null)
  })
})
