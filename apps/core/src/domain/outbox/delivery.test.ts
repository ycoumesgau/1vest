import { describe, expect, it } from 'vitest'
import { deliveryCode } from './delivery'

describe("a delivery's reason or error (issue #160)", () => {
  it('is kept as a code, never as text that could quote a recipient', () => {
    const cases = [
      ['no_transport', 'no_transport'],
      ['daily_cap', 'daily_cap'],
      ['thrown:TypeError', 'thrown:TypeError'],
      ['rejected:jane.roe', 'transport_error'],
      ['jane.roe', 'transport_error'],
      ['bounced-jane', 'transport_error'],
      ['550 <jane@example.org>', 'transport_error'],
      ['jane@example.org', 'transport_error'],
    ] as const
    expect(cases.map(([text]) => deliveryCode(text))).toEqual(cases.map(([, code]) => code))
  })
})
