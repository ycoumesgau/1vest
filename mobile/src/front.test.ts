import { describe, expect, it } from 'vitest'
import { away, MEDIA, sayBackInFront, uncovered } from './front'

describe('back in front (#714)', () => {
  it('marks the page away when the app leaves the front, the settings opened', () => {
    expect(away(false, { app: 'background' })).toBe(true)
    expect(away(false, { app: 'inactive' })).toBe(true)
    expect(away(false, { app: 'active' })).toBe(false)
    expect(away(true, { app: 'active' })).toBe(true)
  })

  it('says it once the page is uncovered, never under the lock', () => {
    expect(sayBackInFront(true, true)).toBe(false)
    expect(sayBackInFront(true, false)).toBe(true)
    expect(sayBackInFront(false, false)).toBe(false)
  })

  it('counts the page uncovered only past the lock, with nothing over it', () => {
    const open = { phase: 'open', ask: null, scan: null, offline: false, switcher: false }
    expect(uncovered(open)).toBe(true)
    expect(uncovered({ ...open, phase: 'locked' })).toBe(false)
    expect(uncovered({ ...open, ask: {} })).toBe(false)
    expect(uncovered({ ...open, scan: {} })).toBe(false)
    expect(uncovered({ ...open, offline: true })).toBe(false)
    expect(uncovered({ ...open, switcher: true })).toBe(false)
  })

  it('grants the microphone to the portal’s own host only (iOS)', () => {
    expect(MEDIA.mediaCapturePermissionGrantType).toBe('grantIfSameHostElseDeny')
    // The fund's video and the call play in the page, not in the phone's full-screen player.
    expect(MEDIA.allowsInlineMediaPlayback).toBe(true)
  })
})
