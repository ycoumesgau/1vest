// The Face ID proof (`2026-12-01-face-id-proof.md`): HMAC-SHA256 of the challenge's message under
// the phone's secret, in base64url. Pure: the SHA-256 is given (`expo-crypto` on the phone, Node's
// in the tests), so the construction is tested against RFC 4231's vectors.

export type Sha256 = (data: Uint8Array) => Promise<Uint8Array>

const BLOCK = 64

const concat = (a: Uint8Array, b: Uint8Array) => {
  const out = new Uint8Array(a.length + b.length)
  out.set(a)
  out.set(b, a.length)
  return out
}

/** HMAC (RFC 2104) over SHA-256. */
export async function hmacSha256(
  sha256: Sha256,
  key: Uint8Array,
  message: Uint8Array,
): Promise<Uint8Array> {
  const k = new Uint8Array(BLOCK)
  k.set(key.length > BLOCK ? await sha256(key) : key)
  const inner = k.map((b) => b ^ 0x36)
  const outer = k.map((b) => b ^ 0x5c)
  return sha256(concat(outer, await sha256(concat(inner, message))))
}

const ALPHABET = 'ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz0123456789-_'

/** Bytes in base64url, unpadded. */
export function base64url(bytes: Uint8Array): string {
  let out = ''
  for (let i = 0; i < bytes.length; i += 3) {
    const n = ((bytes[i] ?? 0) << 16) | ((bytes[i + 1] ?? 0) << 8) | (bytes[i + 2] ?? 0)
    const chars = Math.ceil((Math.min(3, bytes.length - i) * 8) / 6)
    for (let c = 0; c < chars; c++) out += ALPHABET[(n >> (18 - 6 * c)) & 63]
  }
  return out
}

/** base64url (unpadded) as bytes; null when it is not. */
export function fromBase64url(text: string): Uint8Array | null {
  if (!/^[A-Za-z0-9_-]*$/.test(text) || text.length % 4 === 1) return null
  const out: number[] = []
  let bits = 0
  let value = 0
  for (const ch of text) {
    value = (value << 6) | ALPHABET.indexOf(ch)
    bits += 6
    if (bits >= 8) {
      bits -= 8
      out.push((value >> bits) & 255)
    }
  }
  return Uint8Array.from(out)
}

/** UTF-8 bytes of a text (the challenge's message is ASCII; any text is encoded right). */
export const utf8 = (text: string) => new TextEncoder().encode(text)

/** The proof the act carries: base64url(HMAC-SHA256(key, message)). */
export async function faceIdProof(sha256: Sha256, key: Uint8Array, message: string) {
  return base64url(await hmacSha256(sha256, key, utf8(message)))
}
