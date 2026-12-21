/**
 * Where the bytes of a document live (security ADR, point 5): a private bucket of Supabase
 * Storage with no client policy. `core` alone holds the service key; it hands out a signed upload
 * URL for one key it derives, and signed download URLs of 300 seconds, each logged. Tests and
 * local runs use the in-memory store behind the same interface.
 */
export type Storage = {
  /** A URL the portal's server uploads the bytes to, valid for one key. */
  signedUploadUrl(key: string): Promise<{ url: string; token: string }>
  /** The first bytes and the whole object, to check and fingerprint an upload. */
  read(key: string): Promise<Buffer | null>
  /** A download URL valid `seconds`. */
  signedUrl(key: string, seconds: number): Promise<string>
  /**
   * Bytes `core` writes itself: a document it generates. Never over an object, but a demo
   * checkpoint's own key, written again at each restore (`replace`).
   */
  write(key: string, bytes: Buffer, mimeType?: string, replace?: boolean): Promise<void>
  /**
   * Deletes an object, and says nothing of one already gone: a document read to pre-fill a new
   * client (PAR-23) is never kept.
   */
  remove(key: string): Promise<void>
}

export const SIGNED_URL_SECONDS = 300
/** A write that takes longer fails, and the transaction around it rolls back. */
export const WRITE_TIMEOUT_MS = 10_000

/** A document had to be written and no bucket is configured: the route answers 503. */
export class StorageUnavailable extends Error {
  constructor() {
    super('storage is not configured')
  }
}

/**
 * Supabase's headers for a server key: a secret key (`sb_secret_…`) goes in `apikey` alone, as it
 * is not a JWT; a legacy `service_role` key, a JWT, also as the bearer.
 */
export function storageHeaders(key: string): Record<string, string> {
  return key.startsWith('eyJ') ? { authorization: `Bearer ${key}`, apikey: key } : { apikey: key }
}

export function supabaseStorage(
  env: Record<string, string | undefined>,
  { writeTimeoutMs = WRITE_TIMEOUT_MS }: { writeTimeoutMs?: number } = {},
): Storage {
  const base = env.SUPABASE_URL?.replace(/\/$/, '')
  const key = env.SUPABASE_SERVICE_ROLE_KEY
  const bucket = env.STORAGE_BUCKET ?? 'documents'
  if (!base || !key)
    throw new Error('storage is not configured: SUPABASE_URL, SUPABASE_SERVICE_ROLE_KEY')
  const headers = storageHeaders(key)
  const path = (objectKey: string) =>
    `${bucket}/${objectKey.split('/').map(encodeURIComponent).join('/')}`
  return {
    async signedUploadUrl(objectKey) {
      const res = await fetch(`${base}/storage/v1/object/upload/sign/${path(objectKey)}`, {
        method: 'POST',
        headers,
      })
      if (!res.ok) throw new Error(`storage: upload url ${res.status}`)
      const body = (await res.json()) as { url: string }
      const url = new URL(`${base}/storage/v1${body.url}`)
      return { url: url.toString(), token: url.searchParams.get('token') ?? '' }
    },
    async read(objectKey) {
      const res = await fetch(`${base}/storage/v1/object/${path(objectKey)}`, { headers })
      if (res.status === 404 || res.status === 400) return null
      if (!res.ok) throw new Error(`storage: read ${res.status}`)
      return Buffer.from(await res.arrayBuffer())
    },
    async write(objectKey, bytes, mimeType = 'application/pdf', replace = false) {
      const res = await fetch(`${base}/storage/v1/object/${path(objectKey)}`, {
        method: 'POST',
        headers: { ...headers, 'content-type': mimeType, 'x-upsert': replace ? 'true' : 'false' },
        body: new Uint8Array(bytes),
        // The write runs inside the caller's transaction: a slow store must not hold its locks.
        signal: AbortSignal.timeout(writeTimeoutMs),
      })
      if (!res.ok) throw new Error(`storage: write ${res.status}`)
    },
    async signedUrl(objectKey, seconds) {
      const res = await fetch(`${base}/storage/v1/object/sign/${path(objectKey)}`, {
        method: 'POST',
        headers: { ...headers, 'content-type': 'application/json' },
        body: JSON.stringify({ expiresIn: seconds }),
      })
      if (!res.ok) throw new Error(`storage: signed url ${res.status}`)
      const body = (await res.json()) as { signedURL: string }
      return `${base}/storage/v1${body.signedURL}`
    },
    async remove(objectKey) {
      const res = await fetch(`${base}/storage/v1/object/${path(objectKey)}`, {
        method: 'DELETE',
        headers,
        signal: AbortSignal.timeout(writeTimeoutMs),
      })
      // An object already gone answers 404 (or 400, as a read does): nothing left to delete.
      if (!res.ok && res.status !== 404 && res.status !== 400) {
        throw new Error(`storage: remove ${res.status}`)
      }
    },
  }
}

/** The in-memory store of tests and local runs. */
export function memoryStorage(): Storage & { objects: Map<string, Buffer> } {
  const objects = new Map<string, Buffer>()
  return {
    objects,
    async signedUploadUrl(key) {
      return { url: `memory://upload/${key}`, token: 'memory' }
    },
    async read(key) {
      return objects.get(key) ?? null
    },
    async signedUrl(key, seconds) {
      return `memory://download/${key}?expires=${seconds}`
    },
    async write(key, bytes, _mimeType, replace = false) {
      // As Supabase with `x-upsert: false`: an object is never overwritten, unless replaced.
      if (objects.has(key) && !replace) throw new Error('storage: write 409')
      objects.set(key, bytes)
    },
    async remove(key) {
      objects.delete(key)
    },
  }
}

/**
 * Untrusted inputs (security ADR, point 6): an upload is checked by its declared type, its size
 * and its magic bytes before anything reads it.
 */
export const ACCEPTED_TYPES = {
  'application/pdf': [0x25, 0x50, 0x44, 0x46, 0x2d],
  'image/jpeg': [0xff, 0xd8, 0xff],
  'image/png': [0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a],
} as const satisfies Record<string, number[]>
export type AcceptedType = keyof typeof ACCEPTED_TYPES
export const MAX_UPLOAD_BYTES = 20 * 1024 * 1024

export function checkUpload(bytes: Buffer, mimeType: string): 'ok' | 'type' | 'size' | 'content' {
  if (!(mimeType in ACCEPTED_TYPES)) return 'type'
  if (bytes.length === 0 || bytes.length > MAX_UPLOAD_BYTES) return 'size'
  const magic = ACCEPTED_TYPES[mimeType as AcceptedType]
  return magic.every((b, i) => bytes[i] === b) ? 'ok' : 'content'
}
