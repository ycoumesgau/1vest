import { deflateSync } from 'node:zlib'
import { PDFDocument } from 'pdf-lib'
import { describe, expect, it } from 'vitest'
import { MAX_OBJECT_STREAMS, MAX_PAGES, pageCountOf, pdfPageCount } from './pages'

const pdf = async (pages: number, useObjectStreams: boolean) => {
  const doc = await PDFDocument.create()
  for (let i = 0; i < pages; i++) doc.addPage()
  return Buffer.from(await doc.save({ useObjectStreams }))
}

/** A PDF written by hand: its objects as given, a trailer, no cross-reference table. */
const handmade = (...objects: (string | Buffer)[]) =>
  Buffer.concat([
    Buffer.from('%PDF-1.7\n'),
    ...objects.map((o) => (typeof o === 'string' ? Buffer.from(`${o}\n`) : o)),
    Buffer.from('trailer\n<< /Root 1 0 R >>\n%%EOF\n'),
  ])

const objectStream = (content: Buffer, z = deflateSync(content)) => {
  return Buffer.concat([
    Buffer.from(
      `9 0 obj\n<< /Type /ObjStm /N 1 /First 4 /Filter /FlateDecode /Length ${z.length} >>\nstream\n`,
    ),
    z,
    Buffer.from('\nendstream\nendobj\n'),
  ])
}

describe('the pages of a filed piece (BO-21)', () => {
  it('reads a PDF’s page tree, plain or in an object stream; 1 for an image', async () => {
    expect([
      pdfPageCount(await pdf(3, true)),
      pdfPageCount(await pdf(3, false)),
      pageCountOf(await pdf(1, true), 'application/pdf'),
      pageCountOf(Buffer.from([0xff, 0xd8, 0xff, 0xe0]), 'image/jpeg'),
      pageCountOf(Buffer.from([0x89, 0x50, 0x4e, 0x47]), 'image/png'),
    ]).toEqual([3, 3, 1, 1, 1])
  })

  it('takes the page tree’s count, not an outline’s, and none from a damaged or empty file', () => {
    const outlined = handmade(
      '1 0 obj\n<< /Type /Catalog /Pages 2 0 R /Outlines 4 0 R >>\nendobj',
      '2 0 obj\n<< /Type /Pages /Kids [3 0 R] /Count 1 >>\nendobj',
      '3 0 obj\n<< /Type /Page /Parent 2 0 R >>\nendobj',
      '4 0 obj\n<< /Type /Outlines /Count 50 >>\nendobj',
    )
    const empty = handmade('2 0 obj\n<< /Type /Pages /Kids [] /Count 0 >>\nendobj')
    expect([
      pdfPageCount(outlined),
      pdfPageCount(empty),
      pdfPageCount(Buffer.from('%PDF-1.7\n% demonstration\n')),
    ]).toEqual([1, null, null])
  })

  it('takes the last root, whatever comes before its type, and no count by reference', () => {
    // Saved again after two of its five pages were removed: the new root follows the old.
    const updated = handmade(
      '2 0 obj\n<< /Type /Pages /Kids [3 0 R] /Count 5 >>\nendobj',
      '5 0 obj\n<< /Type /Pages /Parent 2 0 R /Kids [3 0 R] /Count 4 >>\nendobj',
      '2 0 obj\n<< /Resources << /Font << /F1 6 0 R >> >> /Type /Pages /Kids [3 0 R] /Count 3 >>\nendobj',
    )
    // A count in a dictionary it holds is that dictionary's.
    const holding = handmade(
      '2 0 obj\n<< /Type /Pages /Count 2 /Kids [3 0 R] /Info << /Count 9 >> >>\nendobj',
    )
    const referenced = handmade('2 0 obj\n<< /Type /Pages /Kids [3 0 R] /Count 7 0 R >>\nendobj')
    // Dictionaries opened deeper than 64 are skipped whole, so open ones cost no memory.
    const deep = Buffer.concat([
      Buffer.from('%PDF-1.7\n'),
      Buffer.from('<< '.repeat(100)),
      Buffer.from('<< /Type /Pages /Kids [3 0 R] /Count 3 >>'),
    ])
    expect([updated, holding, referenced, deep].map(pdfPageCount)).toEqual([3, 2, null, null])
  })

  it('reads a locked PDF’s plain page tree, as its pages are not secret', () => {
    const locked = Buffer.concat([
      handmade('2 0 obj\n<< /Type /Pages /Kids [3 0 R 4 0 R] /Count 2 >>\nendobj'),
      Buffer.from('trailer\n<< /Root 1 0 R /Encrypt 5 0 R >>\n'),
    ])
    expect(pdfPageCount(locked)).toBe(2)
  })

  it('costs one pass on a hostile PDF: a shared page tree, a stream that inflates to 64 MB', () => {
    // Each node lists the same child ten times: a walk of the tree would visit 10^8 pages.
    const shared = handmade(
      ...Array.from(
        { length: 8 },
        (_, i) =>
          `${i + 2} 0 obj\n<< /Type /Pages ${i ? `/Parent ${i + 1} 0 R ` : ''}/Kids [${`${i + 3} 0 R `.repeat(10)}] /Count ${10 ** (8 - i)} >>\nendobj`,
      ),
    )
    const bomb = handmade(
      '2 0 obj\n<< /Type /Pages /Kids [3 0 R] /Count 1 >>\nendobj',
      objectStream(Buffer.alloc(64 * 1024 * 1024, 0x20)),
    )
    // A page tree past the inflation budget is not read.
    const buried = handmade(
      objectStream(
        Buffer.concat([
          Buffer.alloc(64 * 1024 * 1024, 0x20),
          Buffer.from('<< /Type /Pages /Kids [3 0 R] /Count 7 >>'),
        ]),
      ),
    )
    const started = Date.now()
    expect([pdfPageCount(shared), pdfPageCount(bomb), pdfPageCount(buried)]).toEqual([
      null,
      1,
      null,
    ])
    expect(Date.now() - started < 2_000).toBe(true)
    expect(MAX_PAGES).toBe(2_000)
  })

  it('inflates within one budget, stopping at a stream it cannot inflate, and so many streams', () => {
    const root = Buffer.from('<< /Type /Pages /Kids [3 0 R] /Count 4 >>')
    const over = objectStream(Buffer.alloc(9 * 1024 * 1024, 0x20))
    // A stream past the budget spends it: a root after it is not read.
    const spent = handmade(over, objectStream(root))
    // Past so many streams, none is inflated.
    const many = handmade(
      ...Array.from({ length: MAX_OBJECT_STREAMS }, () => objectStream(Buffer.from(' '))),
      objectStream(root),
    )
    const few = handmade(objectStream(Buffer.from(' ')), objectStream(root))
    expect([pdfPageCount(spent), pdfPageCount(many), pdfPageCount(few)]).toEqual([null, null, 4])
  })

  it('costs one pass on tokens repeated without end, plain or deflated', () => {
    const repeated = (token: string, size: number) =>
      Buffer.from(token.repeat(Math.ceil(size / token.length)))
    const files = [
      Buffer.concat([Buffer.from('%PDF-1.7\n'), repeated('/Type/Pages', 20 * 1024 * 1024)]),
      Buffer.concat([Buffer.from('%PDF-1.7\n'), repeated('<</Type/Pages', 20 * 1024 * 1024)]),
      Buffer.concat([Buffer.from('%PDF-1.7\n'), repeated('<<>>', 20 * 1024 * 1024)]),
      handmade(objectStream(repeated('/Type/Pages', 8 * 1024 * 1024))),
      handmade(objectStream(repeated('<</Type/Pages', 8 * 1024 * 1024))),
    ]
    const started = Date.now()
    expect(files.map(pdfPageCount)).toEqual([null, null, null, null, null])
    // Linear: a scan that went back over the file for each token took hours at this size.
    expect(Date.now() - started < 10_000).toBe(true)
  })
})
