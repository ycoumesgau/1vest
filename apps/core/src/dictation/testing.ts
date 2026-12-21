/** A WAV file as the browser engine writes it: for tests only. */
export function wavOf(
  seconds: number,
  format: { rate?: number; channels?: number; bits?: number; pcm?: number } = {},
): Uint8Array {
  const rate = format.rate ?? 16_000
  const channels = format.channels ?? 1
  const bits = format.bits ?? 16
  const size = Math.round(seconds * rate) * channels * (bits / 8)
  const bytes = new Uint8Array(44 + size)
  const view = new DataView(bytes.buffer)
  const text = (at: number, s: string) => {
    for (let i = 0; i < 4; i++) bytes[at + i] = s.charCodeAt(i)
  }
  text(0, 'RIFF')
  view.setUint32(4, 36 + size, true)
  text(8, 'WAVE')
  text(12, 'fmt ')
  view.setUint32(16, 16, true)
  view.setUint16(20, format.pcm ?? 1, true)
  view.setUint16(22, channels, true)
  view.setUint32(24, rate, true)
  view.setUint32(28, rate * channels * (bits / 8), true)
  view.setUint16(32, channels * (bits / 8), true)
  view.setUint16(34, bits, true)
  text(36, 'data')
  view.setUint32(40, size, true)
  for (let i = 44; i < bytes.length; i += 2) bytes[i] = (i * 7) % 256
  return bytes
}
