import { describe, expect, it } from 'vitest'
import { initial, LOCK, type LockState, lock } from './lock'

const on = { faceId: true, signedIn: true }
const run = (state: LockState, ...events: Parameters<typeof lock>[1][]) =>
  events.reduce((s, e) => lock(s, e), state)

describe('MOB-01, the lock', () => {
  it('locks at launch only a signed-in space with Face ID chosen', () => {
    expect(lock(initial, { type: 'start', guard: on }).phase).toBe('locked')
    expect(lock(initial, { type: 'start', guard: { ...on, faceId: false } }).phase).toBe('open')
    expect(lock(initial, { type: 'start', guard: { ...on, signedIn: false } }).phase).toBe('open')
  })

  it('locks again after five minutes in the background, not before', () => {
    const open = run(initial, { type: 'start', guard: on }, { type: 'unlocked' })
    const back = (ms: number) =>
      run(open, { type: 'background', at: 1000 }, { type: 'foreground', at: 1000 + ms, guard: on })
    expect(back(LOCK.afterMs - 1).phase).toBe('open')
    expect(back(LOCK.afterMs).phase).toBe('locked')
    expect(back(LOCK.afterMs).backgroundAt).toBeNull()
  })

  it('counts from the first time it went to the background', () => {
    const open = run(initial, { type: 'unlocked' })
    const state = run(
      open,
      { type: 'background', at: 0 },
      { type: 'background', at: LOCK.afterMs - 10 },
      { type: 'foreground', at: LOCK.afterMs, guard: on },
    )
    expect(state.phase).toBe('locked')
  })

  it('asks for the e-mail code after three failures, or at once on a system lockout', () => {
    const locked = lock(initial, { type: 'start', guard: on })
    const twice = run(locked, { type: 'failed' }, { type: 'failed' })
    expect(twice).toMatchObject({ phase: 'locked', failures: 2 })
    expect(lock(twice, { type: 'failed' }).phase).toBe('failures')
    expect(lock(locked, { type: 'failed', lockout: true }).phase).toBe('failures')
  })

  it('keeps the e-mail code after a relaunch once three failures were reached', () => {
    expect(lock(initial, { type: 'start', guard: { ...on, lockedOut: true } })).toMatchObject({
      phase: 'failures',
    })
    expect(
      lock(initial, { type: 'start', guard: { faceId: false, signedIn: false, lockedOut: true } })
        .phase,
    ).toBe('failures')
  })

  it('stays on the code once there, whatever comes back from the background', () => {
    const failures = run(lock(initial, { type: 'start', guard: on }), {
      type: 'failed',
      lockout: true,
    })
    const after = run(
      failures,
      { type: 'background', at: 0 },
      { type: 'foreground', at: LOCK.afterMs * 2, guard: on },
      { type: 'failed' },
    )
    expect(after.phase).toBe('failures')
  })

  it('opens on success and on sign-out, with the failures forgotten', () => {
    const locked = run(lock(initial, { type: 'start', guard: on }), { type: 'failed' })
    expect(lock(locked, { type: 'unlocked' })).toEqual(initial)
    expect(lock(locked, { type: 'released' })).toEqual(initial)
  })

  it('keeps the failures counted before a relaunch', () => {
    const relaunched = lock(initial, { type: 'start', guard: { ...on, failures: 2 } })
    expect(relaunched).toEqual({ phase: 'locked', failures: 2, backgroundAt: null })
    expect(lock(relaunched, { type: 'failed' }).phase).toBe('failures')
  })

  it('counts a failure only on the lock, and opens only from the lock', () => {
    expect(lock(initial, { type: 'failed' })).toEqual(initial)
    const code = lock(initial, { type: 'start', guard: { ...on, lockedOut: true } })
    expect(lock(code, { type: 'failed' })).toEqual(code)
    expect(lock(code, { type: 'unlocked' })).toEqual(code)
  })
})
