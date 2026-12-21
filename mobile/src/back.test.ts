// Android's back button (#375).
import { describe, expect, it } from 'vitest'
import { type BackState, onBack } from './back'

const page: BackState = {
  scan: false,
  ask: false,
  phase: 'open',
  offline: false,
  cover: false,
  canGoBack: true,
}

describe('the back button', () => {
  it('goes to the portal’s previous page, or leaves to Android on the first', () => {
    expect([onBack(page), onBack({ ...page, canGoBack: false })]).toEqual(['web', 'system'])
  })

  it('cancels a scan, then leaves a question for later', () => {
    expect([onBack({ ...page, scan: true }), onBack({ ...page, ask: true })]).toEqual([
      'scan',
      'ask',
    ])
  })

  it('never passes the lock, nor moves the page under it', () => {
    const busy = { ...page, scan: true, ask: true }
    expect([
      onBack({ ...busy, phase: 'locked' }),
      onBack({ ...busy, phase: 'failures' }),
      onBack({ ...busy, offline: true }),
      onBack({ ...busy, cover: true }),
    ]).toEqual(['system', 'system', 'system', 'system'])
  })

  it('cancels a scan before a question under it', () => {
    expect(onBack({ ...page, scan: true, ask: true })).toBe('scan')
  })
})
