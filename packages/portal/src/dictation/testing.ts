/** Sounds for the tests: silence, and a tone loud enough to be voice. Tests only. */
export const RATE_48K = 48_000
export const silence = (seconds: number, rate = RATE_48K) =>
  new Float32Array(Math.round(seconds * rate)).map((_, i) => (i % 2 ? 0.001 : -0.001))
export const tone = (seconds: number, rate = RATE_48K, amplitude = 0.2) =>
  new Float32Array(Math.round(seconds * rate)).map(
    (_, i) => amplitude * Math.sin((2 * Math.PI * 220 * i) / rate),
  )
export const sequence = (...parts: Float32Array[]) => {
  const out = new Float32Array(parts.reduce((n, p) => n + p.length, 0))
  let at = 0
  for (const p of parts) {
    out.set(p, at)
    at += p.length
  }
  return out
}
/** Feeds samples in chunks of 2,048, as the capture posts them. */
export function feed(push: (chunk: Float32Array) => void, samples: Float32Array) {
  for (let i = 0; i < samples.length; i += 2048) push(samples.slice(i, i + 2048))
}
