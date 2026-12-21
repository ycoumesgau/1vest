import { inflateSync } from 'node:zlib'
import { cache } from 'react'
import { api } from './core'

/** The most bytes one object stream may inflate to: the page tree is small. */
const INFLATED_MOST = 16 * 1024 * 1024

/** The most sheets the viewer draws: a file that claims more is not believed. */
const MOST = 500

/**
 * A document's number of pages, read from the PDF itself through its download address of
 * `core` (300 seconds): the viewer draws that many sheets. Null when the file cannot be read
 * (the storage unreachable): the viewer then says it failed, it never guesses.
 */
export const pagesOf = cache(async (documentId: string): Promise<number | null> => {
  const link = await api.download(documentId)
  if (!link?.url) return null
  try {
    const response = await fetch(link.url, { cache: 'no-store' })
    if (!response.ok) return null
    const bytes = Buffer.from(await response.arrayBuffer())
    const pages = countIn(bytes.toString('latin1')) || countIn(objectStreamsOf(bytes))
    return pages > 0 ? Math.min(pages, MOST) : null
  } catch {
    return null
  }
})

/** The pages a PDF's text declares: its page tree's count, else its page objects. */
export function countIn(text: string): number {
  const counts = [...text.matchAll(/\/Type\s*\/Pages\b[^>]*?\/Count\s+(\d+)/g)].map((m) =>
    Number(m[1]),
  )
  return counts.length > 0
    ? Math.max(...counts)
    : (text.match(/\/Type\s*\/Page\b(?!s)/g)?.length ?? 0)
}

/**
 * The objects a PDF keeps compressed in its object streams (`/Type /ObjStm`, as the documents
 * `core` draws are saved), inflated: their page tree is not in the file's own text, and without
 * them the viewer said « Le document ne s'affiche pas » for a file it could read.
 */
export function objectStreamsOf(bytes: Buffer): string {
  const text = bytes.toString('latin1')
  const found: string[] = []
  for (const m of text.matchAll(/\/Type\s*\/ObjStm\b[\s\S]*?>>\s*stream\r?\n/g)) {
    const start = (m.index ?? 0) + m[0].length
    const end = text.indexOf('endstream', start)
    if (end < 0) continue
    try {
      found.push(
        inflateSync(bytes.subarray(start, end), { maxOutputLength: INFLATED_MOST }).toString(
          'latin1',
        ),
      )
    } catch {
      // A stream that does not inflate is skipped: the count reads what it can.
    }
  }
  return found.join('\n')
}
