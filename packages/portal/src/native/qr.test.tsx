import { renderToStaticMarkup } from 'react-dom/server'
import { encode } from 'uqr'
import { describe, expect, it } from 'vitest'
import { QrCode } from './qr'

const URL = `https://investor.1vest.app/capture/${'a'.repeat(43)}`

describe('the QR code of a capture link (MOB-06)', () => {
  it('draws every dark module of the address at level M, in the kit’s frame, with a margin', () => {
    const html = renderToStaticMarkup(<QrCode value={URL} label="Code QR à scanner" />)
    const { data, size } = encode(URL, { ecc: 'M', border: 1 })
    const dark = data.flat().filter(Boolean).length
    expect(html.startsWith('<span class="iv-qr" role="img" aria-label="Code QR à scanner">')).toBe(
      true,
    )
    expect(html.includes(`viewBox="0 0 ${size} ${size}"`)).toBe(true)
    expect((html.match(/h1v1h-1z/g) ?? []).length).toBe(dark)
    // The margin's ring stays light: no square starts on row or column 0.
    expect(/M0 |M\d+ 0h/.test(html)).toBe(false)
    expect(size).toBe(39)
  })
})
