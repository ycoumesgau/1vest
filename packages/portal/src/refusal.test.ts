import { t } from '@1vest/i18n'
import { describe, expect, it } from 'vitest'
import { failedText, refusalKey, refusalOf, refusedAs, saidFor } from './refusal'

describe('a refusal after the click (#897 lot E)', () => {
  it('names the class of a refusal that trying again cannot change', () => {
    expect(refusalOf(403)).toBe('forbidden')
    expect(refusalOf(409)).toBe('changed')
    expect(refusalOf(404)).toBe('gone')
    expect(refusalOf(429)).toBe('limit')
  })

  it('leaves the screen its own text for a fault, a form or no answer at all', () => {
    for (const status of [undefined, 0, 400, 422, 500, 502, 503]) {
      expect(refusalOf(status)).toBe(null)
      expect(failedText(status, 'Réessayez dans un instant.', 'fr')).toBe(
        'Réessayez dans un instant.',
      )
    }
  })

  it('says the class text, in both languages, never « try again »', () => {
    for (const status of [403, 409, 404, 429]) {
      const key = refusalKey(status)
      expect(key === null).toBe(false)
      for (const locale of ['fr', 'en'] as const) {
        const said = failedText(status, 'Réessayez dans un instant.', locale)
        expect(said).toBe(t(key as NonNullable<typeof key>, locale))
        expect(/Réessayez dans un instant|Try again in a moment/.test(said)).toBe(false)
      }
    }
  })

  it('carries a form’s refusal as its class, and says it in place of the screen’s text', () => {
    expect(refusedAs(409)).toBe('changed')
    expect(refusedAs(403)).toBe('forbidden')
    expect(refusedAs(500)).toBe('failed')
    expect(saidFor('changed', 'Réessayez.', 'fr')).toBe(t('ui.refusal.changed', 'fr'))
    expect(saidFor('limit', 'Try again.', 'en')).toBe(t('ui.refusal.limit', 'en'))
    // A screen's own code, or none, keeps the screen's text.
    for (const error of ['failed', 'closed', 'change_asked', undefined])
      expect(saidFor(error, 'Réessayez.', 'fr')).toBe('Réessayez.')
  })
})
