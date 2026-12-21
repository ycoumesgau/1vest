import { describe, expect, it } from 'vitest'
import config from '../../next.config'

// `core` names a notification's screen in its own words; the portal's French paths answer them.
describe('the portal answers core’s paths', () => {
  it('opens the declarations step from N1 of « Envoyer pour confirmation » (#240)', async () => {
    const rules = (await config.redirects?.()) ?? []
    const rule = rules.find((r) => r.source === '/subscriptions/:id/declarations')
    expect(rule?.destination).toBe('/souscrire/:id/declarations')
    expect(rule?.permanent).toBe(false)
  })
})
