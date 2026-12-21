import { describe, expect, it } from 'vitest'
import { applicationView } from './application'

const ios = 'https://testflight.apple.com/join/AbCd1234'
const android = 'https://play.google.com/apps/testing/app.onevest.demo'
const IPHONE = 'Mozilla/5.0 (iPhone; CPU iPhone OS 19_1 like Mac OS X) Mobile/15E148 Safari/604.1'
const ANDROID = 'Mozilla/5.0 (Linux; Android 16; Pixel 9) Chrome/141.0 Mobile Safari/537.36'
const WINDOWS = 'Mozilla/5.0 (Windows NT 10.0; Win64; x64) Chrome/141.0 Safari/537.36'

describe('the app’s install address (#1107)', () => {
  it('sends a phone to its platform’s store', () => {
    expect(applicationView({ ios, android }, IPHONE)).toEqual({ kind: 'store', to: ios })
    expect(applicationView({ ios, android }, ANDROID)).toEqual({ kind: 'store', to: android })
    expect(applicationView({ ios, android: null }, IPHONE)).toEqual({ kind: 'store', to: ios })
  })

  it('lets a computer choose among the links there are (states 1, 2)', () => {
    expect(applicationView({ ios, android }, WINDOWS)).toEqual({
      kind: 'choose',
      links: { ios, android },
    })
    expect(applicationView({ ios: null, android }, null)).toEqual({
      kind: 'choose',
      links: { ios: null, android },
    })
  })

  it('tells a phone whose platform has no link (state 4 a)', () => {
    expect(applicationView({ ios, android: null }, ANDROID)).toEqual({
      kind: 'missing',
      platform: 'android',
    })
    expect(applicationView({ ios: null, android }, IPHONE)).toEqual({
      kind: 'missing',
      platform: 'ios',
    })
  })

  it('says the app is not offered without any link, or when they cannot be read (state 3)', () => {
    expect(applicationView({ ios: null, android: null }, IPHONE)).toEqual({ kind: 'none' })
    expect(applicationView(null, WINDOWS)).toEqual({ kind: 'none' })
  })
})
