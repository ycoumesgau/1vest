import type { metrics } from '@livekit/agents'
import { describe, expect, it } from 'vitest'
import { timing } from './timing.js'

const as = (value: object) => value as metrics.AgentMetrics

describe('the timing log', () => {
  it('keeps the delay of each step of a turn, rounded, and nothing else', () => {
    expect(
      timing(
        as({ type: 'eou_metrics', endOfUtteranceDelayMs: 812.4, transcriptionDelayMs: 640.6 }),
      ),
    ).toEqual({ step: 'end_of_turn', endOfUtteranceDelayMs: 812, transcriptionDelayMs: 641 })
    expect(
      timing(as({ type: 'eot_inference_metrics', detectionDelay: 230.2, totalDuration: 80 })),
    ).toEqual({ step: 'turn_detector', detectionDelayMs: 230, rttMs: 80 })
    expect(timing(as({ type: 'stt_metrics', durationMs: 900, audioDurationMs: 2100 }))).toEqual({
      step: 'stt',
      durationMs: 900,
      audioDurationMs: 2100,
    })
    expect(timing(as({ type: 'llm_metrics', ttftMs: 5, durationMs: 9 }))).toEqual({
      step: 'brain',
      ttftMs: 5,
      durationMs: 9,
    })
    expect(
      timing(as({ type: 'tts_metrics', ttfbMs: 420, durationMs: 1300, label: 'x', text: 'mots' })),
    ).toEqual({ step: 'tts', ttfbMs: 420, durationMs: 1300 })
    expect(timing(as({ type: 'avatar_metrics', playbackLatencyMs: 610 }))).toEqual({
      step: 'avatar',
      playbackLatencyMs: 610,
    })
  })

  it('leaves out what says nothing about delay', () => {
    expect(timing(as({ type: 'vad_metrics' }))).toBeUndefined()
  })
})
