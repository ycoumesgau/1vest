import { describe, expect, it } from 'vitest'
import { digest, newCode, newToken, sameDigest, seal, unseal } from './secrets'

const secret = 'a'.repeat(32)

describe('sign-in secrets', () => {
  it('keys each digest by its purpose and by the secret', () => {
    const value = 'client1@example.test'
    expect(digest(secret, 'email', value)).toBe(digest(secret, 'email', value))
    expect(digest(secret, 'email', value)).not.toBe(digest(secret, 'ip', value))
    expect(digest(secret, 'email', value)).not.toBe(digest('b'.repeat(32), 'email', value))
    expect(digest(secret, 'code', '123456').includes('123456')).toBe(false)
  })

  it('refuses a secret shorter than 32 characters', () => {
    expect(() => digest('short', 'email', 'x')).toThrow(/AUTH_SECRET/)
  })

  it('compares digests whatever their length', () => {
    expect(sameDigest('abc', 'abc')).toBe(true)
    expect(sameDigest('abc', 'abd')).toBe(false)
    expect(sameDigest('abc', 'abcd')).toBe(false)
  })

  it('draws six-digit codes and long tokens', () => {
    for (let i = 0; i < 200; i++) expect(newCode()).toMatch(/^\d{6}$/)
    expect(newToken()).toMatch(/^[A-Za-z0-9_-]{43}$/)
    expect(newToken()).not.toBe(newToken())
  })

  it('seals what the outbox carries, and refuses a sealed value that was altered', () => {
    const sealed = seal(secret, { code: '482913', link: 'https://x/auth/link?token=t' })
    expect(sealed.includes('482913')).toBe(false)
    expect(unseal(secret, sealed)).toEqual({ code: '482913', link: 'https://x/auth/link?token=t' })
    // The character before the last, always a full six bits of the tag or body, made different.
    const before = sealed.at(-2)
    const altered = `${sealed.slice(0, -2)}${before === 'A' ? 'B' : 'A'}${sealed.slice(-1)}`
    expect(() => unseal(secret, altered)).toThrow()
    expect(() => unseal('b'.repeat(32), sealed)).toThrow()
    // A value cut to its IV and four bytes of tag, or to nothing, is refused.
    const raw = Buffer.from(sealed, 'base64url')
    expect(() => unseal(secret, raw.subarray(0, 16).toString('base64url'))).toThrow()
    expect(() => unseal(secret, raw.subarray(0, 28).toString('base64url'))).toThrow()
    expect(() => unseal(secret, '')).toThrow()
  })
})
