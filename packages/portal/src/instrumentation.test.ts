import { afterEach, describe, expect, it, vi } from 'vitest'
import { register as backoffice } from '../../../apps/backoffice/src/instrumentation'
import { register as investor } from '../../../apps/investor/src/instrumentation'
import { register as partner } from '../../../apps/partner/src/instrumentation'

let release = () => {}
const freshTexts = vi.fn(() => new Promise<void>((resolve) => (release = resolve)))
vi.mock('@1vest/portal/texts', () => ({ freshTexts }))

afterEach(() => {
  vi.unstubAllEnvs()
  freshTexts.mockClear()
})

// Foundations 2: each portal's server reads the replaced texts at its start, on Node only.
describe("the portals' start", () => {
  for (const [name, register] of Object.entries({ investor, partner, backoffice }))
    it(`${name}: reads the replaced texts once its Node server starts`, async () => {
      vi.stubEnv('NEXT_RUNTIME', 'edge')
      await register()
      expect(freshTexts).not.toHaveBeenCalled()
      vi.stubEnv('NEXT_RUNTIME', 'nodejs')
      let started = false
      const start = register().then(() => {
        started = true
      })
      await new Promise((resolve) => setTimeout(resolve, 10))
      // The server waits for the texts before it starts.
      expect([freshTexts.mock.calls.length, started]).toEqual([1, false])
      release()
      await start
      expect(started).toBe(true)
    })
})
