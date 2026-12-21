/**
 * D2 PAR-33-papier state 10: the pages photographed one by one become one PDF, made in the
 * browser, so that the form goes as one document to the reading as a scan does. Each page is a
 * JPEG (the camera's, scaled down to 2 000 px at most on its long side), drawn on an A4-wide page
 * of its own proportions.
 */

/** A page: its JPEG bytes and its size in pixels. */
export type JpegPage = { bytes: Uint8Array; width: number; height: number }

const enc = new TextEncoder()

/** A PDF of JPEG pages, one image per page (`DCTDecode`), with its cross-reference table. */
export function pdfOfJpegs(pages: JpegPage[]): Uint8Array {
  const parts: Uint8Array[] = []
  const offsets: number[] = []
  let length = 0
  const put = (chunk: Uint8Array | string) => {
    const bytes = typeof chunk === 'string' ? enc.encode(chunk) : chunk
    parts.push(bytes)
    length += bytes.length
  }
  const object = (n: number, body: () => void) => {
    offsets[n] = length
    put(`${n} 0 obj\n`)
    body()
    put('\nendobj\n')
  }
  put('%PDF-1.4\n%\xC3\xA9\n')
  // 1: the catalog, 2: the pages; then, by page, the page, its image and its content.
  const kids = pages.map((_, i) => `${3 + i * 3} 0 R`).join(' ')
  object(1, () => put('<< /Type /Catalog /Pages 2 0 R >>'))
  object(2, () => put(`<< /Type /Pages /Kids [${kids}] /Count ${pages.length} >>`))
  pages.forEach((page, i) => {
    const n = 3 + i * 3
    // A4's width in points (595); the height follows the photo.
    const w = 595
    const h = Math.round((595 * page.height) / page.width)
    const draw = `q ${w} 0 0 ${h} 0 0 cm /Im0 Do Q`
    object(n, () =>
      put(
        `<< /Type /Page /Parent 2 0 R /MediaBox [0 0 ${w} ${h}] /Resources << /XObject << /Im0 ${n + 1} 0 R >> >> /Contents ${n + 2} 0 R >>`,
      ),
    )
    object(n + 1, () => {
      put(
        `<< /Type /XObject /Subtype /Image /Width ${page.width} /Height ${page.height} /ColorSpace /DeviceRGB /BitsPerComponent 8 /Filter /DCTDecode /Length ${page.bytes.length} >>\nstream\n`,
      )
      put(page.bytes)
      put('\nendstream')
    })
    object(n + 2, () => put(`<< /Length ${draw.length} >>\nstream\n${draw}\nendstream`))
  })
  const count = 3 + pages.length * 3
  const xref = length
  put(`xref\n0 ${count}\n0000000000 65535 f \n`)
  for (let n = 1; n < count; n++) put(`${String(offsets[n]).padStart(10, '0')} 00000 n \n`)
  put(`trailer\n<< /Size ${count} /Root 1 0 R >>\nstartxref\n${xref}\n%%EOF\n`)
  const out = new Uint8Array(length)
  let at = 0
  for (const p of parts) {
    out.set(p, at)
    at += p.length
  }
  return out
}

/** The longest side of a page, in pixels: enough to read a form, small enough to send. */
const LONGEST = 2000

/** A photo as a JPEG page: drawn on a canvas, scaled down, encoded at 0.85. */
export async function jpegPage(photo: Blob): Promise<JpegPage> {
  const bitmap = await createImageBitmap(photo)
  const scale = Math.min(1, LONGEST / Math.max(bitmap.width, bitmap.height))
  const width = Math.max(1, Math.round(bitmap.width * scale))
  const height = Math.max(1, Math.round(bitmap.height * scale))
  const canvas = document.createElement('canvas')
  canvas.width = width
  canvas.height = height
  const context = canvas.getContext('2d')
  if (!context) throw new Error('no canvas')
  context.drawImage(bitmap, 0, 0, width, height)
  bitmap.close()
  const blob = await new Promise<Blob | null>((done) => canvas.toBlob(done, 'image/jpeg', 0.85))
  if (!blob) throw new Error('no jpeg')
  return { bytes: new Uint8Array(await blob.arrayBuffer()), width, height }
}

/** The pages photographed, as one PDF file named `name`. */
export async function photosToPdf(photos: Blob[], name: string): Promise<File> {
  const pages = await Promise.all(photos.map(jpegPage))
  const pdf = pdfOfJpegs(pages)
  return new File([pdf.buffer as ArrayBuffer], name, { type: 'application/pdf' })
}
