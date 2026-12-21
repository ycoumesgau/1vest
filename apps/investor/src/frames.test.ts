// What a page of the investor portal may frame (#481), and the page edge to edge (#482).
import { describe, expect, it } from 'vitest'
import config from '../next.config'
import { viewport } from './app/layout'

describe('the investor portal’s frames and edges', () => {
  it('frames only the portal and the fund’s video player, on every page', async () => {
    const rules = (await config.headers?.()) ?? []
    const all = rules.find((r) => r.source === '/:path*')
    const csp = all?.headers.find((h) => h.key === 'Content-Security-Policy')?.value
    expect(csp).toBe("frame-src 'self' https://player.vimeo.com")
  })

  it('keeps the microphone to the portal’s own pages, never a frame (#714)', async () => {
    const rules = (await config.headers?.()) ?? []
    const all = rules.find((r) => r.source === '/:path*')
    const policy = all?.headers.find((h) => h.key === 'Permissions-Policy')?.value
    expect(policy).toBe('microphone=(self)')
  })

  it('reaches the screen’s edges, so the safe-area insets hold', () => {
    expect(viewport.viewportFit).toBe('cover')
  })
})
