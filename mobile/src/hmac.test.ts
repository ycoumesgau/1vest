import { createHash, createHmac, randomBytes } from 'node:crypto'
import { describe, expect, it } from 'vitest'
import { base64url, faceIdProof, fromBase64url, hmacSha256, utf8 } from './hmac'

const sha256 = async (data: Uint8Array) =>
  new Uint8Array(createHash('sha256').update(data).digest())
const hex = (bytes: Uint8Array) => Buffer.from(bytes).toString('hex')
const fromHex = (text: string) => new Uint8Array(Buffer.from(text, 'hex'))

describe('HMAC-SHA256', () => {
  it('gives RFC 4231’s vectors (cases 1, 2 and 6, a key longer than a block)', async () => {
    expect(hex(await hmacSha256(sha256, fromHex('0b'.repeat(20)), utf8('Hi There')))).toBe(
      'b0344c61d8db38535ca8afceaf0bf12b881dc200c9833da726e9376c2e32cff7',
    )
    expect(hex(await hmacSha256(sha256, utf8('Jefe'), utf8('what do ya want for nothing?')))).toBe(
      '5bdcc146bf60754e6a042426089575c75a003f089d2739839dec58b964ec3843',
    )
    const long = await hmacSha256(
      sha256,
      fromHex('aa'.repeat(131)),
      utf8('Test Using Larger Than Block-Size Key - Hash Key First'),
    )
    expect(hex(long)).toBe('60e431591ee0b67f0d8a26aacbf5b77f8e0bc6213728c5140546040f0ee37f54')
  })

  it('is the proof core checks: Node’s HMAC in base64url, for the message as core composes it', async () => {
    const key = new Uint8Array(randomBytes(32))
    const message = `1vest:face-id:v1:sign:6f1c2a3b-4d5e-4f60-8a71-92b3c4d5e6f7:${base64url(new Uint8Array(randomBytes(32)))}`
    const expected = createHmac('sha256', key).update(message).digest('base64url')
    expect(await faceIdProof(sha256, key, message)).toBe(expected)
  })
})

describe('base64url', () => {
  it('round-trips bytes of every length, unpadded, as Node writes it', () => {
    for (let n = 0; n < 40; n++) {
      const bytes = new Uint8Array(randomBytes(n))
      const text = base64url(bytes)
      expect(text).toBe(Buffer.from(bytes).toString('base64url'))
      expect(hex(fromBase64url(text) ?? new Uint8Array([1]))).toBe(hex(bytes))
    }
  })

  it('refuses what is not base64url', () => {
    expect(fromBase64url('ab+c')).toBeNull()
    expect(fromBase64url('abcde')).toBeNull()
  })
})
