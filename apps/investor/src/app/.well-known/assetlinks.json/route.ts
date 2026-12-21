// Android's App Links (#476): the portal names the app that may open its links, by the
// fingerprint of the certificate Google Play signs it with (public, not a secret).

export const ASSET_LINKS = [
  {
    relation: ['delegate_permission/common.handle_all_urls'],
    target: {
      namespace: 'android_app',
      package_name: 'app.onevest.demo',
      sha256_cert_fingerprints: [
        '0E:6C:B8:3D:92:74:12:BA:AF:0A:B8:81:13:C5:64:2D:E4:64:20:FF:65:D3:51:EB:88:6B:5C:B9:7A:85:9F:B3',
      ],
    },
  },
]

export const dynamic = 'force-static'

export function GET() {
  return Response.json(ASSET_LINKS, { headers: { 'Cache-Control': 'public, max-age=3600' } })
}
