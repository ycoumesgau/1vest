/**
 * BO-71 « Un dossier compressé est ouvert et ses fichiers ajoutés » (D3 v145 `BO-71-depot`): the
 * files of a ZIP archive, opened in the browser with its own `DecompressionStream`, no library.
 * Only stored (0) and deflated (8) entries are read, as every common archiver writes them; an
 * encrypted entry, or one of another method, is said `unreadable` and refused on its line (D3 v202
 * `BO-71-etats` 1). Folders and hidden files (`__MACOSX/`, `.DS_Store`) are left out. An archive
 * that cannot be read answers `null`.
 */

const EOCD = 0x06054b50
const CENTRAL = 0x02014b50
const LOCAL = 0x04034b50

/**
 * A file of the archive; `tooBig` when it holds more than `limit` bytes (said, or found while
 * inflating), `unreadable` when encrypted or packed another way: both left unread.
 */
export type Unzipped = {
  name: string
  bytes: Uint8Array
  tooBig?: boolean
  /** With `tooBig`: the size it says, or the limit passed while inflating. */
  size?: number
  unreadable?: boolean
}

/** The entry inflated, or null once it passes `limit` bytes, whatever its header said. */
async function inflate(data: Uint8Array, limit: number): Promise<Uint8Array | null> {
  const reader = new Blob([data as BlobPart])
    .stream()
    .pipeThrough(new DecompressionStream('deflate-raw'))
    .getReader()
  const chunks: Uint8Array[] = []
  let total = 0
  for (let read = await reader.read(); !read.done; read = await reader.read()) {
    total += read.value.length
    if (total > limit) {
      await reader.cancel()
      return null
    }
    chunks.push(read.value)
  }
  const out = new Uint8Array(total)
  let at = 0
  for (const chunk of chunks) {
    out.set(chunk, at)
    at += chunk.length
  }
  return out
}

const hidden = (name: string) =>
  name.endsWith('/') || name.startsWith('__MACOSX/') || /(^|\/)\./.test(name)

export async function unzip(
  buffer: ArrayBuffer,
  limit = 20 * 1024 * 1024,
): Promise<Unzipped[] | null> {
  const view = new DataView(buffer)
  const bytes = new Uint8Array(buffer)
  // The end of central directory record: within the last 64 KB and 22 bytes.
  let end = -1
  for (let i = bytes.length - 22; i >= Math.max(0, bytes.length - 65_557); i--) {
    if (view.getUint32(i, true) === EOCD) {
      end = i
      break
    }
  }
  if (end < 0) return null
  const count = view.getUint16(end + 10, true)
  let at = view.getUint32(end + 16, true)
  const decoder = new TextDecoder()
  const files: Unzipped[] = []
  try {
    for (let n = 0; n < count; n++) {
      if (view.getUint32(at, true) !== CENTRAL) return null
      const flags = view.getUint16(at + 8, true)
      const method = view.getUint16(at + 10, true)
      const size = view.getUint32(at + 20, true)
      const unpacked = view.getUint32(at + 24, true)
      const nameLength = view.getUint16(at + 28, true)
      const extra = view.getUint16(at + 30, true)
      const comment = view.getUint16(at + 32, true)
      const local = view.getUint32(at + 42, true)
      const name = decoder.decode(bytes.subarray(at + 46, at + 46 + nameLength))
      at += 46 + nameLength + extra + comment
      if (hidden(name)) continue
      const short = name.split('/').pop() ?? name
      if (flags & 1 || (method !== 0 && method !== 8)) {
        files.push({ name: short, bytes: new Uint8Array(0), unreadable: true })
        continue
      }
      if (view.getUint32(local, true) !== LOCAL) return null
      const start = local + 30 + view.getUint16(local + 26, true) + view.getUint16(local + 28, true)
      const data = bytes.subarray(start, start + size)
      // Not inflated past the limit: the file is refused on its line, as a large one dropped.
      const inflated = unpacked > limit ? null : method === 0 ? data : await inflate(data, limit)
      if (!inflated || inflated.length > limit) {
        files.push({
          name: short,
          bytes: new Uint8Array(0),
          tooBig: true,
          size: Math.max(unpacked, limit + 1),
        })
      } else files.push({ name: short, bytes: inflated })
    }
  } catch {
    return null
  }
  return files
}

/** The type of a file taken from an archive, by its name. */
export const typeOfName = (name: string) =>
  /\.pdf$/i.test(name)
    ? 'application/pdf'
    : /\.jpe?g$/i.test(name)
      ? 'image/jpeg'
      : /\.png$/i.test(name)
        ? 'image/png'
        : ''
