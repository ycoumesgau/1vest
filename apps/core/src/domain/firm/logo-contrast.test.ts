import { crc32, deflateSync } from 'node:zlib'
import { describe, expect, it } from 'vitest'
import { contrastOnWhite, pngAverage, svgTooLight, tooLight } from './logo-contrast'

/** A PNG of RGBA pixels, one filter per row as given (D2 v211 PAR-61-logo-clair). */
function png(width: number, pixels: [number, number, number, number][], filter = 0) {
  const height = pixels.length / width
  const rows: number[] = []
  for (let y = 0; y < height; y++) {
    rows.push(filter)
    for (let x = 0; x < width; x++) {
      const px = pixels[y * width + x] ?? [0, 0, 0, 0]
      if (filter === 1 && x > 0) {
        const left = pixels[y * width + x - 1] ?? [0, 0, 0, 0]
        rows.push(...px.map((v, i) => (v - (left[i] ?? 0)) & 255))
      } else rows.push(...px)
    }
  }
  const chunk = (type: string, body: Buffer) => {
    const head = Buffer.alloc(8)
    head.writeUInt32BE(body.length, 0)
    head.write(type, 4, 'latin1')
    const crc = Buffer.alloc(4)
    crc.writeUInt32BE(crc32(Buffer.concat([Buffer.from(type, 'latin1'), body])) >>> 0, 0)
    return Buffer.concat([head, body, crc])
  }
  const ihdr = Buffer.alloc(13)
  ihdr.writeUInt32BE(width, 0)
  ihdr.writeUInt32BE(height, 4)
  ihdr[8] = 8
  ihdr[9] = 6
  return Buffer.concat([
    Buffer.from([137, 80, 78, 71, 13, 10, 26, 10]),
    chunk('IHDR', ihdr),
    chunk('IDAT', deflateSync(Buffer.from(rows))),
    chunk('IEND', Buffer.alloc(0)),
  ])
}

const WHITE: [number, number, number, number] = [255, 255, 255, 255]
const NAVY: [number, number, number, number] = [35, 40, 47, 255]
const CLEAR: [number, number, number, number] = [0, 0, 0, 0]

describe('a logo too light for white (D2 v211 PAR-61-logo-clair)', () => {
  it('measures the contrast on white as WCAG does', () => {
    expect(contrastOnWhite(255, 255, 255)).toBeCloseTo(1, 5)
    expect(contrastOnWhite(0, 0, 0)).toBeCloseTo(21, 5)
    expect(contrastOnWhite(118, 118, 118)).toBeGreaterThan(4.5)
  })

  it('reads a PNG by the average of its opaque pixels only', () => {
    // White letters on a transparent ground: too light, the transparency not counted.
    const white = png(2, [WHITE, CLEAR, CLEAR, WHITE])
    expect(pngAverage(white)).toEqual({ average: [255, 255, 255], clear: 0.5 })
    expect(tooLight(white, 'image/png')).toBe(true)
    const navy = png(2, [NAVY, CLEAR, NAVY, WHITE], 1)
    expect(tooLight(navy, 'image/png')).toBe(false)
    // Nothing opaque, or bytes it cannot read: not judged.
    expect(tooLight(png(1, [CLEAR]), 'image/png')).toBe(false)
    expect(tooLight(Buffer.from('not a png'), 'image/png')).toBe(false)
  })

  it('never judges a PNG that fills its own ground: a dark logo on opaque white is read', () => {
    // A fifth of ink ink on an opaque white ground: its average is light, the logo is not.
    const ink = png(5, [NAVY, WHITE, WHITE, WHITE, WHITE])
    expect(tooLight(ink, 'image/png')).toBe(false)
    // Even a white square on its own white ground is drawn whole: not judged.
    expect(tooLight(png(2, [WHITE, WHITE, WHITE, WHITE]), 'image/png')).toBe(false)
  })

  it('believes no PNG header past 2000 by 2000, nor an SVG that would cost more than a read', () => {
    const huge = png(1, [WHITE, CLEAR])
    // The header says 12000 by 12000; the data is two pixels.
    huge.writeUInt32BE(12000, 16)
    huge.writeUInt32BE(12000, 20)
    const started = Date.now()
    expect(pngAverage(huge)).toBeNull()
    expect(Date.now() - started).toBeLessThan(500)
    const many = `<svg>${'<path '.repeat(40000)}</svg>`
    const at = Date.now()
    svgTooLight(many)
    expect(Date.now() - at).toBeLessThan(500)
    // Unclosed rules and root tags, each of which an unbounded pattern would read to the end.
    for (const unit of ['*{', 'svg{', '<svg ']) {
      const hostile = `<svg viewBox="0 0 1 1">${unit.repeat(120000)}`
      const from = Date.now()
      svgTooLight(hostile)
      expect(Date.now() - from).toBeLessThan(500)
    }
  })

  it('reads an SVG by its paints, black where a shape sets none', () => {
    expect(
      svgTooLight('<svg><path fill="#fff" d="M0 0"/><path fill="white" d="M1 1"/></svg>'),
    ).toBe(true)
    expect(svgTooLight('<svg><style>.a{fill:#f4f4f4}</style><path class="a"/></svg>')).toBe(true)
    expect(svgTooLight('<svg><path fill="#fff"/><path fill="#23282f"/></svg>')).toBe(false)
    // A shape with no fill in a picture that sets none is black.
    expect(svgTooLight('<svg><path fill="#fff"/><rect width="2"/></svg>')).toBe(false)
    expect(svgTooLight('<svg fill="#ffffff"><rect width="2"/></svg>')).toBe(true)
    expect(svgTooLight('<svg><style>svg { fill: #fff }</style><rect width="2"/></svg>')).toBe(true)
    expect(svgTooLight('<svg><style>.a{fill:#eee} *{fill:#fff}</style><rect/></svg>')).toBe(true)
    expect(svgTooLight('<svg><style>.a{fill:#fff}</style><rect/></svg>')).toBe(false)
    // A paint it cannot read is not judged.
    expect(svgTooLight('<svg><path fill="url(#g)"/><path fill="#fff"/></svg>')).toBe(false)
  })

  it('never judges a JPEG, drawn on its own ground', () => {
    expect(tooLight(Buffer.from([0xff, 0xd8, 0xff]), 'image/jpeg')).toBe(false)
  })
})
