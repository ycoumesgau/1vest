import { createHash } from 'node:crypto'

/** Namespace of every seeded row: a fixed random UUID, so ids are the same on every run. */
const NAMESPACE = '5b1f3c9e-7d42-4e8a-9c61-2f0b8d4a7e15'

/** An RFC 9562 version 5 UUID: the same name always gives the same id. */
export function uuidV5(name: string, namespace = NAMESPACE): string {
  const bytes = createHash('sha1')
    .update(Buffer.from(namespace.replaceAll('-', ''), 'hex'))
    .update(name, 'utf8')
    .digest()
    .subarray(0, 16)
  bytes.writeUInt8((bytes.readUInt8(6) & 0x0f) | 0x50, 6)
  bytes.writeUInt8((bytes.readUInt8(8) & 0x3f) | 0x80, 8)
  const hex = bytes.toString('hex')
  return `${hex.slice(0, 8)}-${hex.slice(8, 12)}-${hex.slice(12, 16)}-${hex.slice(16, 20)}-${hex.slice(20)}`
}

/** The id of a seeded row, from its table and a natural key. */
export const seedId = (table: string, key: string): string => uuidV5(`${table}:${key}`)
