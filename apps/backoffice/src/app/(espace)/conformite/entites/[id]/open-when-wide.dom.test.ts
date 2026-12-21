// @vitest-environment happy-dom
import { act, createElement as h } from 'react'
import { createRoot } from 'react-dom/client'
import { afterEach, describe, expect, it, vi } from 'vitest'
import { OpenWhenWide } from './link-report-fields'

/**
 * « Écartées par le client (n) » (D3 v232 1): open at 1440 px, folded at the foot of the list under
 * 600 px (`BO-42-gestes-client-390`).
 */
let host: HTMLDivElement
afterEach(() => {
  host.remove()
  vi.unstubAllGlobals()
})

const render = async (narrow: boolean) => {
  vi.stubGlobal('matchMedia', (query: string) => ({
    matches: narrow && query.includes('max-width'),
    addEventListener: () => {},
    removeEventListener: () => {},
  }))
  host = document.createElement('div')
  document.body.append(host)
  await act(async () =>
    createRoot(host).render(h(OpenWhenWide, { summary: 'Écartées par le client (1)' }, 'x')),
  )
  return host.querySelector('details') as HTMLDetailsElement
}

describe('the list of proposals the client discarded', () => {
  it('is open at 1440 px and folded under 600 px', async () => {
    expect((await render(false)).open).toBe(true)
    host.remove()
    expect((await render(true)).open).toBe(false)
  })
})
