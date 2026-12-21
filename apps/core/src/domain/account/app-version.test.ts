import { describe, expect, it } from 'vitest'
import { invalidAppVersion } from './app-version'

describe('the lowest app version, as BO-94 changes it', () => {
  it('takes a version the shell writes, major.minor.patch', () => {
    for (const v of ['0.1.0', '1.0.0', '12.34.5']) expect(invalidAppVersion(v), v).toBe(null)
  })

  it('refuses anything else', () => {
    for (const v of ['1.0', '1.0.0-beta', 'v1.0.0', '01.0.0', '', 1, null]) {
      expect(invalidAppVersion(v), String(v)).toEqual({ value: 'semver' })
    }
  })
})
