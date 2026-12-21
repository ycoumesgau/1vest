import { describe, expect, it } from 'vitest'
import { GET } from './route'

describe('assetlinks.json (#476)', () => {
  it('answers anyone the Android app’s link, by Play’s signing fingerprint, as JSON', async () => {
    const response = GET()
    expect(response.status).toBe(200)
    expect(response.headers.get('content-type')?.startsWith('application/json')).toBe(true)
    expect(await response.json()).toEqual([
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
    ])
  })
})
