// INV-03's landing holds the invitation's token in its address: its Referer is its origin only.

import { describe, expect, it } from 'vitest'
import { metadata } from './page'

describe('INV-03, the landing', () => {
  it('sends its origin only as Referer, never the token, as the e-mail’s link page', () => {
    expect(metadata.referrer).toBe('strict-origin')
  })
})
