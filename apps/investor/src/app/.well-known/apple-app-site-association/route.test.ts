import { describe, expect, it } from 'vitest'
import { GET } from './route'

describe('apple-app-site-association (#442)', () => {
  it('answers anyone the app’s links as JSON, without a redirect', async () => {
    const response = GET()
    expect(response.status).toBe(200)
    expect(response.headers.get('content-type')?.startsWith('application/json')).toBe(true)
    expect(await response.json()).toEqual({
      applinks: {
        details: [
          {
            appIDs: ['S539U5UW57.app.onevest.demo'],
            components: [{ '/': '/api/*', exclude: true }, { '/': '/*' }],
          },
        ],
      },
    })
  })
})
