// @vitest-environment happy-dom
// PAR-24 step 1 (D2 v119): « J'ai rencontré le client », kept in the tab until the sending.
import { afterEach, describe, expect, it } from 'vitest'
import { clearStatement, meetingDay, readStatement, writeStatement } from './met-statement'

const today = new Date('2026-11-30T10:00:00Z')
afterEach(() => sessionStorage.clear())

describe('PAR-24, the meeting statement', () => {
  it('keeps the statement and the note by file, until the file is sent', () => {
    expect(readStatement('f1', 'u-julien')).toEqual({ stated: false, on: '', note: '' })
    writeStatement('f1', 'u-julien', { stated: true, on: '25/11/2026', note: 'n' })
    expect(readStatement('f1', 'u-julien')).toEqual({
      stated: true,
      on: '25/11/2026',
      note: 'n',
    })
    expect(readStatement('f2', 'u-julien').stated).toBe(false)
    // Another adviser on the same tab does not find it ticked as theirs.
    expect(readStatement('f1', 'u-lucie').stated).toBe(false)
    clearStatement('f1', 'u-julien')
    expect(readStatement('f1', 'u-julien').stated).toBe(false)
  })

  it('gives the meeting day as core takes it, a real day not after today in Paris', () => {
    const on = (value: string) => meetingDay({ stated: true, on: value, note: '' }, today)
    expect(meetingDay({ stated: false, on: '25/11/2026', note: '' }, today)).toBe(null)
    expect(on('25/11/2026')).toEqual({ iso: '2026-11-25' })
    expect(on('30/11/2026')).toEqual({ iso: '2026-11-30' })
    expect(on('01/12/2026')).toEqual({ error: 'in_future' })
    expect(on('31/11/2026')).toEqual({ error: 'invalid' })
    expect(on('')).toEqual({ error: 'required' })
  })
})
