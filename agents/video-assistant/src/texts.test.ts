import { describe, expect, it } from 'vitest'
import { localeOf, say } from './texts.js'

describe('spoken texts', () => {
  it('speaks English when asked, French otherwise', () => {
    expect(localeOf('en')).toBe('en')
    expect(localeOf('fr')).toBe('fr')
    expect(localeOf(undefined)).toBe('fr')
    expect(localeOf('de')).toBe('fr')
  })

  it('fills the slots it is given and leaves the others visible', () => {
    expect(say('video_assistant.stub.portfolio', 'en', { count: 2 })).toBe(
      'According to your portfolio, you hold units in 2 funds.',
    )
    expect(say('video_assistant.stub.portfolio_names', 'en')).toBe('They are {{funds}}.')
  })
})
