/**
 * PAR-61: how a firm's logo is served. An SVG runs nothing (a sandbox, no source), and no
 * browser takes it for another type (`nosniff`).
 */
export const LOGO_POLICY = "default-src 'none'; style-src 'unsafe-inline'; sandbox"

export function logoResponse(logo: { bytes: Buffer; type: string; hash: string }) {
  return new Response(new Uint8Array(logo.bytes), {
    status: 200,
    headers: {
      'content-type': logo.type,
      'content-security-policy': LOGO_POLICY,
      'x-content-type-options': 'nosniff',
      'cache-control': 'private, no-store',
      etag: `"${logo.hash}"`,
    },
  })
}
