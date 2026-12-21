import {
  createCipheriv,
  createDecipheriv,
  createHmac,
  hkdfSync,
  randomBytes,
  randomInt,
  timingSafeEqual,
} from 'node:crypto'

/**
 * The sign-in secrets, all derived from `AUTH_SECRET` (boot check). One key per purpose, so a
 * digest of one kind can never stand for another. Rotating the secret ends every session and
 * every pending code: acceptable for the demo, and the way to revoke everything at once.
 */
export type Purpose =
  | 'email'
  | 'inbox'
  | 'ip'
  | 'code'
  | 'link'
  | 'session'
  | 'seal'
  | 'invitation'
  | 'challenge'
  | 'video_turn'
  | 'service'
  | 'journey_share'
  | 'demo_reset'

const MIN_SECRET_LENGTH = 32

const keyCache = new Map<string, Buffer>()

function key(secret: string, purpose: Purpose): Buffer {
  if (secret.length < MIN_SECRET_LENGTH) {
    throw new Error(`AUTH_SECRET must hold at least ${MIN_SECRET_LENGTH} characters`)
  }
  const cacheKey = `${purpose}\u0000${secret}`
  let derived = keyCache.get(cacheKey)
  if (!derived) {
    derived = Buffer.from(hkdfSync('sha256', secret, '1vest', `auth:${purpose}`, 32))
    keyCache.set(cacheKey, derived)
  }
  return derived
}

/** A keyed digest: what the database stores in place of a code, a token, an address or an IP. */
export const digest = (secret: string, purpose: Exclude<Purpose, 'seal'>, value: string) =>
  createHmac('sha256', key(secret, purpose)).update(value).digest('base64url')

/** Compares two digests in constant time. */
export function sameDigest(a: string, b: string): boolean {
  const left = Buffer.from(a)
  const right = Buffer.from(b)
  return left.length === right.length && timingSafeEqual(left, right)
}

/** Six digits, uniformly drawn. */
export const newCode = () => randomInt(0, 1_000_000).toString().padStart(6, '0')

/** An opaque token: 32 random bytes. */
export const newToken = () => randomBytes(32).toString('base64url')

/**
 * Encrypts what the outbox must carry to the sender but must not hold in clear: the code and the
 * link of a sign-in e-mail (AES-256-GCM). Only the sender opens it.
 */
export function seal(secret: string, value: Record<string, string>): string {
  const iv = randomBytes(12)
  const cipher = createCipheriv('aes-256-gcm', key(secret, 'seal'), iv)
  const body = Buffer.concat([cipher.update(JSON.stringify(value), 'utf8'), cipher.final()])
  return Buffer.concat([iv, cipher.getAuthTag(), body]).toString('base64url')
}

export function unseal(secret: string, sealed: string): Record<string, string> {
  const raw = Buffer.from(sealed, 'base64url')
  // Twelve bytes of IV, a full sixteen-byte tag, and a body: a shorter tag is never accepted.
  if (raw.length <= 28) throw new Error('sealed value too short')
  const decipher = createDecipheriv('aes-256-gcm', key(secret, 'seal'), raw.subarray(0, 12), {
    authTagLength: 16,
  })
  decipher.setAuthTag(raw.subarray(12, 28))
  const body = Buffer.concat([decipher.update(raw.subarray(28)), decipher.final()])
  return JSON.parse(body.toString('utf8')) as Record<string, string>
}
