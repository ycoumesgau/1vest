// #887: a HEIC photo is converted to JPEG before it is sent; the rest goes as it is.
import { describe, expect, it, vi } from 'vitest'
import { convertHeic, convertsItself, isHeicFile, jpegName, jpegOf, withHeic } from './heic'

// The converter runs in a browser only (WebAssembly): here it answers a JPEG, or fails on a
// file named « abime ».
vi.mock('heic-to/next', () => ({
  heicTo: async ({ blob }: { blob: File }) => {
    if (blob.name.startsWith('abime')) throw new Error('unreadable')
    return new Blob(['jpeg'], { type: 'image/jpeg' })
  },
}))

const file = (name: string, type: string, size = 10) =>
  new File([new Uint8Array(size)], name, { type })

describe('HEIC photos (#887)', () => {
  it('knows a HEIC photo by its type, else by its extension', () => {
    expect(isHeicFile({ name: 'IMG_0412.HEIC', type: '' })).toBe(true)
    expect(isHeicFile({ name: 'photo', type: 'image/heif' })).toBe(true)
    expect(isHeicFile({ name: 'scan.jpg', type: 'image/jpeg' })).toBe(false)
    expect(isHeicFile({ name: 'avis.pdf', type: 'application/pdf' })).toBe(false)
  })

  it('widens a picker that takes JPEG, and only that one, but on iOS', () => {
    expect(withHeic('application/pdf,image/jpeg,image/png', true)).toBe(
      'application/pdf,image/jpeg,image/png',
    )
    expect(withHeic('application/pdf,image/jpeg,image/png', false)).toBe(
      'application/pdf,image/jpeg,image/png,image/heic,image/heif,.heic,.heif',
    )
    expect(withHeic('application/pdf', false)).toBe('application/pdf')
    expect(withHeic(undefined, false)).toBe(undefined)
    expect(withHeic('image/jpeg,image/heic', false)).toBe('image/jpeg,image/heic')
    // iOS and iPadOS (which says it is a Mac, with a touch screen) convert the photo themselves.
    expect(
      convertsItself({ userAgent: 'Mozilla/5.0 (iPhone; CPU iPhone OS 18_1 like Mac OS X)' }),
    ).toBe(true)
    expect(
      convertsItself({
        userAgent: 'Mozilla/5.0 (Macintosh)',
        platform: 'MacIntel',
        maxTouchPoints: 5,
      }),
    ).toBe(true)
    expect(
      convertsItself({
        userAgent: 'Mozilla/5.0 (Macintosh)',
        platform: 'MacIntel',
        maxTouchPoints: 0,
      }),
    ).toBe(false)
    expect(convertsItself(undefined)).toBe(false)
  })

  it('names the JPEG after the photo', () => {
    expect(jpegName('IMG_0412.HEIC')).toBe('IMG_0412.jpg')
    expect(jpegName('recto.heif')).toBe('recto.jpg')
  })

  it('converts the photos, keeps the rest, and refuses what it cannot convert or is too large', async () => {
    const convert = async (f: File) =>
      f.name.startsWith('abime')
        ? null
        : file(jpegName(f.name), 'image/jpeg', f.name.startsWith('grand') ? 30 : 5)
    const pdf = file('avis.pdf', 'application/pdf')
    const { files, refused } = await convertHeic(
      [file('recto.heic', 'image/heic'), pdf, file('abime.heic', ''), file('grand.HEIC', '')],
      20,
      convert,
    )
    expect(files.map((f) => [f.name, f.type])).toEqual([
      ['recto.jpg', 'image/jpeg'],
      ['avis.pdf', 'application/pdf'],
    ])
    expect(refused).toBe(2)
  })

  it('gives a plain picker the JPEG of a photo, and any other file as it is', async () => {
    const photo = await jpegOf(file('IMG_0412.HEIC', ''))
    expect([photo.name, photo.type]).toEqual(['IMG_0412.jpg', 'image/jpeg'])
    const pdf = file('avis.pdf', 'application/pdf')
    expect((await jpegOf(pdf)) === pdf).toBe(true)
    // Unreadable: sent as it is, for `core` to refuse.
    const damaged = file('abime.heic', 'image/heic')
    expect((await jpegOf(damaged)) === damaged).toBe(true)
  })

  it('refuses a JPEG past the size, not one at it', async () => {
    const to = (size: number) => async (f: File) => file(jpegName(f.name), 'image/jpeg', size)
    const photo = file('recto.heic', 'image/heic')
    expect((await convertHeic([photo], 20, to(20))).refused).toBe(0)
    expect((await convertHeic([photo], 20, to(21))).refused).toBe(1)
  })
})
