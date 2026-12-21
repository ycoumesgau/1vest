/** The most pages a file dropped is believed to have. */
const MOST = 500

/**
 * A file's number of pages, read in the browser before it is filed (« Bien reçu · 3 pages »,
 * (suite) v34 5): a PDF's own count, one page for an image; null when the PDF says none.
 */
export async function pagesOfFile(file: Blob): Promise<number | null> {
  if (file.type !== 'application/pdf') return file.type.startsWith('image/') ? 1 : null
  const bytes = new Uint8Array(await file.arrayBuffer())
  let text = ''
  for (let i = 0; i < bytes.length; i += 0x8000)
    text += String.fromCharCode(...bytes.subarray(i, i + 0x8000))
  const counts = [...text.matchAll(/\/Type\s*\/Pages\b[^>]*?\/Count\s+(\d+)/g)].map((m) =>
    Number(m[1]),
  )
  const pages =
    counts.length > 0 ? Math.max(...counts) : (text.match(/\/Type\s*\/Page\b(?!s)/g)?.length ?? 0)
  return pages > 0 ? Math.min(pages, MOST) : null
}
