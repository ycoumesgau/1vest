import { deflateRawSync } from 'node:zlib'
import { describe, expect, it } from 'vitest'
import { typeOfName, unzip } from './unzip'

// BO-71: a compressed folder dropped is opened in the browser, its files added (D3 v145).
const u16 = (n: number) => [n & 0xff, (n >> 8) & 0xff]
const u32 = (n: number) => [n & 0xff, (n >> 8) & 0xff, (n >> 16) & 0xff, (n >>> 24) & 0xff]
type Entry = { name: string; data: Uint8Array; store?: boolean; flags?: number; unpacked?: number }

/** A zip archive written by hand: local headers, the central directory, its end. */
function zip(entries: Entry[]): ArrayBuffer {
  const enc = new TextEncoder()
  const locals: number[] = []
  const central: number[] = []
  for (const e of entries) {
    const name = [...enc.encode(e.name)]
    const body = e.store ? e.data : new Uint8Array(deflateRawSync(e.data))
    const method = e.store ? 0 : 8
    const offset = locals.length
    const flags = e.flags ?? 0
    const unpacked = e.unpacked ?? e.data.length
    locals.push(...u32(0x04034b50), ...u16(20), ...u16(flags), ...u16(method), ...u32(0), ...u32(0))
    locals.push(
      ...u32(body.length),
      ...u32(unpacked),
      ...u16(name.length),
      ...u16(0),
      ...name,
      ...body,
    )
    central.push(
      ...u32(0x02014b50),
      ...u16(20),
      ...u16(20),
      ...u16(flags),
      ...u16(method),
      ...u32(0),
    )
    central.push(...u32(0), ...u32(body.length), ...u32(unpacked), ...u16(name.length), ...u16(0))
    central.push(...u16(0), ...u16(0), ...u16(0), ...u32(0), ...u32(offset), ...name)
  }
  const end = [
    ...u32(0x06054b50),
    ...u16(0),
    ...u16(0),
    ...u16(entries.length),
    ...u16(entries.length),
    ...u32(central.length),
    ...u32(locals.length),
    ...u16(0),
  ]
  return new Uint8Array([...locals, ...central, ...end]).buffer
}
const text = (s: string) => new TextEncoder().encode(s)
const said = (b: Uint8Array) => new TextDecoder().decode(b)

describe('a compressed folder', () => {
  it('gives its files, deflated or stored, by their names without folders', async () => {
    const files = await unzip(
      zip([
        { name: 'releves/releve_T3.pdf', data: text('%PDF-1.4 relevé') },
        { name: 'DIC.pdf', data: text('%PDF-1.4 DIC'), store: true },
      ]),
    )
    expect(files?.map((f) => [f.name, said(f.bytes)])).toEqual([
      ['releve_T3.pdf', '%PDF-1.4 relevé'],
      ['DIC.pdf', '%PDF-1.4 DIC'],
    ])
  })

  it('leaves out folders and hidden files, and says an encrypted entry unreadable', async () => {
    const files = await unzip(
      zip([
        { name: 'releves/', data: text(''), store: true },
        { name: '__MACOSX/._a.pdf', data: text('x') },
        { name: '.DS_Store', data: text('x') },
        { name: 'secret.pdf', data: text('x'), flags: 1 },
        { name: 'a.pdf', data: text('a') },
      ]),
    )
    expect(files?.map((f) => [f.name, f.unreadable === true])).toEqual([
      ['secret.pdf', true],
      ['a.pdf', false],
    ])
  })

  it('stops inflating a file past the limit, whatever its header says', async () => {
    const files = await unzip(
      zip([{ name: 'bomb.pdf', data: new Uint8Array(4096), unpacked: 10 }]),
      1024,
    )
    expect(files).toEqual([
      { name: 'bomb.pdf', bytes: new Uint8Array(0), tooBig: true, size: 1025 },
    ])
  })

  it('does not inflate a file that says it is larger than the limit: it is refused on its line', async () => {
    const files = await unzip(
      zip([{ name: 'big.pdf', data: text('%PDF'), unpacked: 21 * 1024 * 1024 }]),
    )
    expect(files).toEqual([
      { name: 'big.pdf', bytes: new Uint8Array(0), tooBig: true, size: 21 * 1024 * 1024 },
    ])
  })

  it('answers null for what is not an archive', async () => {
    expect(await unzip(text('%PDF-1.4').buffer as ArrayBuffer)).toBe(null)
  })

  it('types a file by its name', () => {
    expect(['a.PDF', 'b.jpeg', 'c.jpg', 'd.png', 'e.docx'].map(typeOfName)).toEqual([
      'application/pdf',
      'image/jpeg',
      'image/jpeg',
      'image/png',
      '',
    ])
  })
})
