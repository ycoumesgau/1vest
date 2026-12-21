import { deflateSync } from 'node:zlib'
import { describe, expect, it, vi } from 'vitest'

vi.mock('react', async (load) => ({ ...(await load<object>()), cache: (f: unknown) => f }))
vi.mock('./core', () => ({
  api: { download: async () => ({ url: 'https://storage.test/f.pdf' }) },
}))

const { countIn, objectStreamsOf, pagesOf } = await import('./pdf')

/** A PDF whose page tree sits in a compressed object stream, as `core` saves its documents. */
function compressed(pages: number) {
  const kids = Array.from({ length: pages }, (_, i) => `${4 + i} 0 R`).join(' ')
  const objects = [
    `<< /Type /Pages /Kids [${kids}] /Count ${pages} >>`,
    ...Array.from({ length: pages }, () => '<< /Type /Page /Parent 3 0 R >>'),
  ].join('\n')
  const stream = deflateSync(Buffer.from(objects, 'latin1'))
  return Buffer.concat([
    Buffer.from(
      '%PDF-1.7\n9 0 obj\n<< /Type /ObjStm /N 3 /First 10 /Filter /FlateDecode >>\nstream\n',
      'latin1',
    ),
    stream,
    Buffer.from('\nendstream\nendobj\ntrailer << /Root 1 0 R >>\n%%EOF', 'latin1'),
  ])
}

describe('pagesOf counting', () => {
  it('reads the page tree of a file in the clear', () => {
    expect(countIn('<< /Type /Pages /Kids [3 0 R 4 0 R] /Count 2 >>')).toBe(2)
  })

  it('finds no page in the text of a file that compresses its objects', () => {
    expect(countIn(compressed(3).toString('latin1'))).toBe(0)
  })

  it('reads the page tree inside its object streams', () => {
    expect(countIn(objectStreamsOf(compressed(3)))).toBe(3)
  })

  it('skips a stream that does not inflate', () => {
    const broken = Buffer.from('<< /Type /ObjStm >>\nstream\nnot zlib\nendstream', 'latin1')
    expect(objectStreamsOf(broken)).toBe('')
  })
})

describe('pagesOf', () => {
  it('a document `core` drew, its objects compressed: its pages, not « ne s’affiche pas »', async () => {
    vi.stubGlobal('fetch', async () => new Response(compressed(3)))
    expect(await pagesOf('d-1')).toBe(3)
    vi.unstubAllGlobals()
  })
})
