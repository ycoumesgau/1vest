import { inflateSync } from 'node:zlib'

/**
 * A logo too light to be read on white (D2 v211 PAR-61-logo-clair; the owner, 15 December 2026):
 * its contrast on white under 3:1 (WCAG's for a graphic). A bitmap laid on a transparent ground
 * by the average of its opaque pixels; one that fills its own ground (no transparency, as every
 * JPEG) is drawn on that ground, which is read with it, and is never judged too light here. An
 * SVG by its fills and strokes.
 */
export const LOGO_MIN_CONTRAST = 3

const linear = (c: number) => {
  const v = c / 255
  return v <= 0.04045 ? v / 12.92 : ((v + 0.055) / 1.055) ** 2.4
}

/** The contrast of a colour on white, 1 to 21. */
export function contrastOnWhite(r: number, g: number, b: number): number {
  const l = 0.2126 * linear(r) + 0.7152 * linear(g) + 0.0722 * linear(b)
  return 1.05 / (l + 0.05)
}

export function tooLight(bytes: Buffer, mimeType: string): boolean {
  if (mimeType === 'image/svg+xml') return svgTooLight(bytes.toString('utf8'))
  if (mimeType === 'image/png') {
    const read = pngAverage(bytes)
    return (
      read !== null &&
      read.clear >= MIN_CLEAR &&
      contrastOnWhite(...read.average) < LOGO_MIN_CONTRAST
    )
  }
  return false
}

/* ── SVG ─────────────────────────────────────────────────────────────────── */

const NAMED: Record<string, [number, number, number]> = {
  white: [255, 255, 255],
  snow: [255, 250, 250],
  ivory: [255, 255, 240],
  whitesmoke: [245, 245, 245],
  ghostwhite: [248, 248, 255],
  black: [0, 0, 0],
}

function rgbOf(raw: string): [number, number, number] | null | 'none' {
  const value = raw.trim().toLowerCase()
  if (value === 'none' || value === 'transparent') return 'none'
  const hex = /^#([0-9a-f]{3,8})$/.exec(value)?.[1]
  if (hex) {
    const full =
      hex.length === 3 || hex.length === 4
        ? hex
            .slice(0, 3)
            .split('')
            .map((c) => c + c)
            .join('')
        : hex.slice(0, 6)
    if (full.length !== 6) return null
    const n = Number.parseInt(full, 16)
    return [(n >> 16) & 255, (n >> 8) & 255, n & 255]
  }
  const rgb = /^rgba?\(\s*(\d{1,3})[\s,]+(\d{1,3})[\s,]+(\d{1,3})/.exec(value)
  if (rgb) return [Number(rgb[1]), Number(rgb[2]), Number(rgb[3])]
  return NAMED[value] ?? null
}

// Bounded, so a large file costs a linear read, never a quadratic one.
const PAINT = /(?:^|[\s;{"'])(?:fill|stroke)\s{0,8}(?:=\s{0,8}["']|:\s{0,8})([^"';}<>]{1,200})/gi
const SHAPE =
  /<(?:[\w.-]{1,40}:)?(path|rect|circle|ellipse|polygon|polyline|line|text)\b([^<>]{0,4000})>/gi

/** The root `<svg>` tag sets a fill: read with indexOf, so a file of many `<svg ` stays linear. */
function rootPaints(svg: string): boolean {
  const start = svg.search(/<svg\b/i)
  if (start < 0) return false
  const end = svg.indexOf('>', start)
  return /\bfill\s{0,8}=/i.test(svg.slice(start, end < 0 ? undefined : end))
}

/** A style rule on `svg` or `*` sets a fill: each rule is read once, between its braces. */
function rulePaintsAll(svg: string): boolean {
  for (const rule of svg.split('}')) {
    const open = rule.lastIndexOf('{')
    if (open < 0) continue
    if (!/(?:^|[\s>;,{])(?:svg|\*)\s{0,8}$/i.test(rule.slice(Math.max(0, open - 40), open)))
      continue
    if (/fill\s{0,8}:/i.test(rule.slice(open))) return true
  }
  return false
}

/**
 * Too light when every colour it paints with is under 3:1 on white. A shape with no paint of its
 * own, in a picture that sets none at all, is black, as SVG draws it.
 */
export function svgTooLight(svg: string): boolean {
  const colours: [number, number, number][] = []
  let unknown = false
  for (const match of svg.matchAll(PAINT)) {
    const rgb = rgbOf(match[1] ?? '')
    if (rgb === 'none') continue
    if (rgb === null) unknown = true
    else colours.push(rgb)
  }
  // A colour it cannot read (a gradient, `currentColor`, a variable) is not judged.
  if (unknown) return false
  const paintsAll = rootPaints(svg) || rulePaintsAll(svg)
  if (!paintsAll) {
    for (const shape of svg.matchAll(SHAPE)) {
      if (!/\bfill\s*=|fill\s*:/i.test(shape[2] ?? '') && !/\bclass\s*=/i.test(shape[2] ?? ''))
        colours.push([0, 0, 0])
    }
  }
  if (colours.length === 0) return false
  return colours.every((c) => contrastOnWhite(...c) < LOGO_MIN_CONTRAST)
}

/* ── PNG ─────────────────────────────────────────────────────────────────── */

const CHANNELS: Record<number, number> = { 0: 1, 2: 3, 3: 1, 4: 2, 6: 4 }

function paeth(a: number, b: number, c: number) {
  const p = a + b - c
  const pa = Math.abs(p - a)
  const pb = Math.abs(p - b)
  const pc = Math.abs(p - c)
  return pa <= pb && pa <= pc ? a : pb <= pc ? b : c
}

/** The share of clear pixels from which a PNG is a logo laid on a transparent ground. */
const MIN_CLEAR = 0.1
/** The largest picture judged: `core`'s own bound on a logo's side (`brand.ts`), squared. */
const MAX_PIXELS = 2000 * 2000

/**
 * The average colour of a PNG's opaque pixels (alpha at least half) and the share of its clear
 * ones, or null when it cannot be read (interlaced, damaged, too large) or has no opaque pixel.
 */
export function pngAverage(
  bytes: Buffer,
): { average: [number, number, number]; clear: number } | null {
  try {
    let at = 8
    let width = 0
    let height = 0
    let depth = 0
    let colour = 0
    let interlace = 0
    let palette: Buffer | null = null
    let alphas: Buffer | null = null
    const data: Buffer[] = []
    while (at + 8 <= bytes.length) {
      const length = bytes.readUInt32BE(at)
      const type = bytes.toString('latin1', at + 4, at + 8)
      const body = bytes.subarray(at + 8, at + 8 + length)
      if (type === 'IHDR') {
        width = body.readUInt32BE(0)
        height = body.readUInt32BE(4)
        depth = body[8] ?? 0
        colour = body[9] ?? 0
        interlace = body[12] ?? 0
      } else if (type === 'PLTE') palette = body
      else if (type === 'tRNS') alphas = body
      else if (type === 'IDAT') data.push(body)
      else if (type === 'IEND') break
      at += 12 + length
    }
    const channels = CHANNELS[colour]
    if (!channels || interlace !== 0 || width === 0 || height === 0) return null
    if (![1, 2, 4, 8, 16].includes(depth)) return null
    // The header's size is believed only within the bound, and the data inflates to no more.
    if (width * height > MAX_PIXELS) return null
    const bitsPerPixel = channels * depth
    const stride = Math.ceil((width * bitsPerPixel) / 8)
    const raw = inflateSync(Buffer.concat(data), { maxOutputLength: (stride + 1) * height })
    const step = Math.max(1, Math.ceil(bitsPerPixel / 8))
    const rows = Buffer.alloc(stride * height)
    for (let y = 0; y < height; y++) {
      const filter = raw[y * (stride + 1)]
      const line = raw.subarray(y * (stride + 1) + 1, (y + 1) * (stride + 1))
      for (let x = 0; x < stride; x++) {
        const left = x >= step ? (rows[y * stride + x - step] ?? 0) : 0
        const up = y > 0 ? (rows[(y - 1) * stride + x] ?? 0) : 0
        const corner = y > 0 && x >= step ? (rows[(y - 1) * stride + x - step] ?? 0) : 0
        const v = line[x] ?? 0
        rows[y * stride + x] =
          (filter === 1
            ? v + left
            : filter === 2
              ? v + up
              : filter === 3
                ? v + ((left + up) >> 1)
                : filter === 4
                  ? v + paeth(left, up, corner)
                  : v) & 255
      }
    }
    const sample = (y: number, i: number) => {
      // The i-th sample of row y, scaled to 0–255.
      if (depth === 8) return rows[y * stride + i] ?? 0
      if (depth === 16) return rows[y * stride + i * 2] ?? 0
      const bit = i * depth
      const byte = rows[y * stride + (bit >> 3)] ?? 0
      const v = (byte >> (8 - depth - (bit & 7))) & ((1 << depth) - 1)
      return colour === 3 ? v : Math.round((v * 255) / ((1 << depth) - 1))
    }
    let r = 0
    let g = 0
    let b = 0
    let n = 0
    let clear = 0
    for (let y = 0; y < height; y++) {
      for (let x = 0; x < width; x++) {
        let px: [number, number, number, number]
        const s = x * channels
        if (colour === 0) {
          const v = sample(y, s)
          px = [v, v, v, 255]
        } else if (colour === 2) px = [sample(y, s), sample(y, s + 1), sample(y, s + 2), 255]
        else if (colour === 3) {
          const i = sample(y, s)
          px = [
            palette?.[i * 3] ?? 0,
            palette?.[i * 3 + 1] ?? 0,
            palette?.[i * 3 + 2] ?? 0,
            alphas?.[i] ?? 255,
          ]
        } else if (colour === 4) {
          const v = sample(y, s)
          px = [v, v, v, sample(y, s + 1)]
        } else px = [sample(y, s), sample(y, s + 1), sample(y, s + 2), sample(y, s + 3)]
        if (px[3] < 128) {
          clear++
          continue
        }
        r += px[0]
        g += px[1]
        b += px[2]
        n++
      }
    }
    return n === 0 ? null : { average: [r / n, g / n, b / n], clear: clear / (width * height) }
  } catch {
    return null
  }
}
