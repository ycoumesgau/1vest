// The rule that makes a firm's colour readable (D0 v30, ColorField, decision of 26/11/2026). A
// colour that fails is never dropped: only its OKLCH lightness moves, by the smaller of the two
// moves that give 4.5:1 to white or to ink text. Pure, without React: the server runs it once
// on each colour read from a site or typed, and stores the result beside the original.

import type { CSSProperties } from 'react'
import { contrastRatio, vars } from './core'

/** The text on the band: white, or the design system's `ink`. */
export const FIRM_TEXT = { white: '#ffffff', navy: '#23282f' } as const

export type FirmColor = {
  /** The colour as given, `#rrggbb` in lower case. */
  original: string
  /** The colour kept or adjusted, `#rrggbb` in lower case. */
  color: string
  /** The text that reads on it. */
  on: keyof typeof FIRM_TEXT
  adjusted: boolean
}

const AA = 4.5
type Lab = [number, number, number]

const toLinear = (c: number) => (c <= 0.04045 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4)
const toGamma = (c: number) => (c <= 0.0031308 ? 12.92 * c : 1.055 * c ** (1 / 2.4) - 0.055)

function hexToRgb(hex: string): [number, number, number] {
  const n = Number.parseInt(hex.slice(1), 16)
  return [((n >> 16) & 255) / 255, ((n >> 8) & 255) / 255, (n & 255) / 255]
}

// OKLab from linear sRGB and back (Björn Ottosson's matrices).
function rgbToOklab([r, g, b]: [number, number, number]): Lab {
  const [lr, lg, lb] = [toLinear(r), toLinear(g), toLinear(b)]
  const l = Math.cbrt(0.4122214708 * lr + 0.5363325363 * lg + 0.0514459929 * lb)
  const m = Math.cbrt(0.2119034982 * lr + 0.6806995451 * lg + 0.1073969566 * lb)
  const s = Math.cbrt(0.0883024619 * lr + 0.2817188376 * lg + 0.6299787005 * lb)
  return [
    0.2104542553 * l + 0.793617785 * m - 0.0040720468 * s,
    1.9779984951 * l - 2.428592205 * m + 0.4505937099 * s,
    0.0259040371 * l + 0.7827717662 * m - 0.808675766 * s,
  ]
}

function oklabToLinear([L, a, b]: Lab): [number, number, number] {
  const l = (L + 0.3963377774 * a + 0.2158037573 * b) ** 3
  const m = (L - 0.1055613458 * a - 0.0638541728 * b) ** 3
  const s = (L - 0.0894841775 * a - 1.291485548 * b) ** 3
  return [
    4.0767416621 * l - 3.3077115913 * m + 0.2309699292 * s,
    -1.2684380046 * l + 2.6097574011 * m - 0.3413193965 * s,
    -0.0041960863 * l - 0.7034186147 * m + 1.707614701 * s,
  ]
}

const inGamut = (rgb: number[]) => rgb.every((c) => c >= -1e-6 && c <= 1 + 1e-6)

const toHex = (linear: number[]) =>
  `#${linear
    .map((c) =>
      Math.round(Math.min(1, Math.max(0, toGamma(Math.min(1, Math.max(0, c))))) * 255)
        .toString(16)
        .padStart(2, '0'),
    )
    .join('')}`

/** The colour at lightness `L`, hue kept, chroma reduced only as far as sRGB requires. */
function atLightness(L: number, chroma: number, hue: number): string {
  const lab = (c: number): Lab => [L, c * Math.cos(hue), c * Math.sin(hue)]
  if (inGamut(oklabToLinear(lab(chroma)))) return toHex(oklabToLinear(lab(chroma)))
  let [lo, hi] = [0, chroma]
  for (let i = 0; i < 40; i++) {
    const mid = (lo + hi) / 2
    if (inGamut(oklabToLinear(lab(mid)))) lo = mid
    else hi = mid
  }
  return toHex(oklabToLinear(lab(lo)))
}

/** The step of the lightness search, in OKLCH lightness (0 to 1), as D0's generator walks it. */
const STEP = 0.002

/**
 * The nearest lightness, walking from `L0` towards `to` (0 darker, 1 lighter) by `STEP`, at which
 * `text` reaches 4.5:1 on the colour once written in hex: its number of steps and its colour, or
 * undefined if none does.
 */
function nearest(L0: number, to: 0 | 1, chroma: number, hue: number, text: string) {
  for (let k = 1; ; k++) {
    const L = to === 0 ? L0 - k * STEP : L0 + k * STEP
    if (L < 0 || L > 1) return undefined
    const hex = atLightness(L, chroma, hue)
    if (contrastRatio(hex, text) >= AA) return { k, hex }
  }
}

/** Whether a value is a colour the rule takes: `#rrggbb`. */
export const isHexColor = (value: string): boolean => /^#[0-9a-f]{6}$/i.test(value.trim())

/**
 * The firm's colour made readable: kept when white or ink text reaches 4.5:1 on it (the better
 * of the two is its text); otherwise only its OKLCH lightness moves, darker for white text or
 * lighter for ink text, by the smaller move (the darker one on a tie). Undefined when the value
 * is not `#rrggbb`.
 */
export function adjustFirmColor(value: string): FirmColor | undefined {
  if (!isHexColor(value)) return undefined
  const original = value.trim().toLowerCase()
  const best = (hex: string): keyof typeof FIRM_TEXT =>
    contrastRatio(hex, FIRM_TEXT.white) >= contrastRatio(hex, FIRM_TEXT.navy) ? 'white' : 'navy'
  const on = best(original)
  if (contrastRatio(original, FIRM_TEXT[on]) >= AA)
    return { original, color: original, on, adjusted: false }
  const [L0, a, b] = rgbToOklab(hexToRgb(original))
  const chroma = Math.hypot(a, b)
  const hue = Math.atan2(b, a)
  const darker = nearest(L0, 0, chroma, hue, FIRM_TEXT.white)
  const lighter = nearest(L0, 1, chroma, hue, FIRM_TEXT.navy)
  // White text always reads on black, so a darker colour always exists.
  const pick =
    lighter && (!darker || lighter.k < darker.k)
      ? { color: lighter.hex, on: 'navy' as const }
      : { color: (darker as { hex: string }).hex, on: 'white' as const }
  return { original, ...pick, adjusted: true }
}

/**
 * The band of an AdviserCard on the firm's colour: `--iv-firm-accent` and `--iv-firm-on-accent`
 * (white or ink), always through the rule, so that no colour is posed unadjusted. None without
 * a colour, or with a value that is not `#rrggbb`: the band keeps 1vest's ink.
 */
export function firmAccent(color: string | undefined): CSSProperties | undefined {
  const firm = color === undefined ? undefined : adjustFirmColor(color)
  if (!firm) return undefined
  return vars({ '--iv-firm-accent': firm.color, '--iv-firm-on-accent': FIRM_TEXT[firm.on] })
}

/** A colour as the picker moves it: hue 0 to 360, saturation and brightness 0 to 100. */
export type Hsv = { h: number; s: number; v: number }

/** `#rrggbb` to HSV, rounded to whole degrees and percents as the sliders say them. */
export function hexToHsv(hex: string): Hsv {
  const n = Number.parseInt(hex.trim().slice(1), 16)
  const [r, g, b] = [((n >> 16) & 255) / 255, ((n >> 8) & 255) / 255, (n & 255) / 255]
  const max = Math.max(r, g, b)
  const d = max - Math.min(r, g, b)
  let h = 0
  if (d) {
    if (max === r) h = ((g - b) / d) % 6
    else if (max === g) h = (b - r) / d + 2
    else h = (r - g) / d + 4
    h *= 60
    if (h < 0) h += 360
  }
  return {
    h: Math.round(h) % 360,
    s: Math.round(max ? (d / max) * 100 : 0),
    v: Math.round(max * 100),
  }
}

/** HSV to `#rrggbb`, in lower case. */
export function hsvToHex({ h, s, v }: Hsv): string {
  const sat = s / 100
  const val = v / 100
  const f = (k: number) => {
    const x = (k + h / 60) % 6
    return val - val * sat * Math.max(0, Math.min(x, 4 - x, 1))
  }
  return `#${[f(5), f(3), f(1)]
    .map((c) =>
      Math.round(c * 255)
        .toString(16)
        .padStart(2, '0'),
    )
    .join('')}`
}
