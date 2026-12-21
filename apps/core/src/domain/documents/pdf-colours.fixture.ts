import { decodePDFRawStream, PDFArray, PDFDocument, PDFRawStream } from 'pdf-lib'

/**
 * For tests: the colours each page of a PDF draws with, fills (`rg`) and strokes (`RG`) apart,
 * in hexadecimal.
 */
export async function colours(bytes: Uint8Array) {
  const pdf = await PDFDocument.load(bytes)
  return pdf.getPages().map((page) => {
    const contents = page.node.Contents()
    const streams =
      contents instanceof PDFArray
        ? contents.asArray().map((ref) => pdf.context.lookup(ref))
        : [contents]
    const text = streams
      .map((c) =>
        c instanceof PDFRawStream
          ? Buffer.from(decodePDFRawStream(c).decode()).toString('latin1')
          : '',
      )
      .join('\n')
    const hex = (v: string) =>
      Math.round(Number(v) * 255)
        .toString(16)
        .padStart(2, '0')
    const of = (op: 'rg' | 'RG') =>
      new Set(
        [...text.matchAll(new RegExp(`([\\d.]+) ([\\d.]+) ([\\d.]+) ${op}\\b`, 'g'))].map(
          (m) => `#${hex(m[1] ?? '')}${hex(m[2] ?? '')}${hex(m[3] ?? '')}`,
        ),
      )
    return { fills: of('rg'), strokes: of('RG') }
  })
}
