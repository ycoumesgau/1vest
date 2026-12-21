import { describe, expect, it, vi } from 'vitest'
import { DEBUG_RECORD, RECORD, recordFor, runwayMaxDuration, sessionClock } from './session.js'

describe('session', () => {
  it('records nothing: audio, traces, logs and transcript are off', () => {
    expect(Object.values(RECORD).every((on) => on === false)).toBe(true)
    expect(Object.keys(RECORD).sort()).toEqual(['audio', 'logs', 'traces', 'transcript'])
  })

  it('records nothing unless debugging is asked, and never the audio', () => {
    expect(recordFor('off', 'video-test-1')).toBe(RECORD)
    expect(recordFor('traces', 'video-test-1')).toBe(DEBUG_RECORD)
    expect(DEBUG_RECORD.audio).toBe(false)
    expect(DEBUG_RECORD.transcript).toBe(false)
    expect(DEBUG_RECORD.redaction).toBe(true)
  })

  it('keeps nothing in a room core opened, even when debugging is asked', () => {
    expect(recordFor('traces', 'assistant-42')).toBe(RECORD)
  })

  it('ends once at the end of its time, and not when stopped before', () => {
    vi.useFakeTimers()
    const onEnd = vi.fn()
    sessionClock(600, onEnd)
    vi.advanceTimersByTime(599_999)
    expect(onEnd).not.toHaveBeenCalled()
    vi.advanceTimersByTime(1)
    expect(onEnd).toHaveBeenCalledTimes(1)
    const stopped = vi.fn()
    sessionClock(600, stopped).stop()
    vi.advanceTimersByTime(600_000)
    expect(stopped).not.toHaveBeenCalled()
    vi.useRealTimers()
  })

  it('gives Runway the session’s length, never past its five-minute maximum', () => {
    expect(runwayMaxDuration(300)).toBe(300)
    expect(runwayMaxDuration(120)).toBe(120)
    expect(runwayMaxDuration(600)).toBe(300)
  })
})
