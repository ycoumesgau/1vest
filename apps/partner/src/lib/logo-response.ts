/**
 * PAR-61: the firm's logo as the partner portal passes it on, under the policy `core` sets: an
 * SVG runs nothing, and no browser takes it for another type.
 */
export const LOGO_POLICY = "default-src 'none'; style-src 'unsafe-inline'; sandbox"

export function logoResponse(bytes: ArrayBuffer, type: string | null) {
  return new Response(bytes, {
    headers: {
      'content-type': type ?? 'application/octet-stream',
      'content-security-policy': LOGO_POLICY,
      'x-content-type-options': 'nosniff',
      'cache-control': 'private, max-age=86400',
    },
  })
}
