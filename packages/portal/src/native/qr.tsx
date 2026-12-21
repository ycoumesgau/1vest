import { encode } from 'uqr'

/**
 * A QR code in the kit's frame (`.iv-qr`: ink on white in every theme, crisp edges), drawn as
 * one path from `uqr` (as the calendar window's, lot 7): MOB-06's capture link at the desk.
 */
export function QrCode({ value, label, large }: { value: string; label: string; large?: boolean }) {
  const { data, size } = encode(value, { ecc: 'M', border: 1 })
  let path = ''
  data.forEach((row, y) => {
    row.forEach((dark, x) => {
      if (dark) path += `M${x} ${y}h1v1h-1z`
    })
  })
  return (
    <span className={large ? 'iv-qr iv-qr--lg' : 'iv-qr'} role="img" aria-label={label}>
      <svg aria-hidden="true" focusable="false" viewBox={`0 0 ${size} ${size}`}>
        <path d={path} />
      </svg>
    </span>
  )
}
