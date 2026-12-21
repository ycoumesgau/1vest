import type { metrics } from '@livekit/agents'

/**
 * The part of LiveKit's per-turn metrics the worker logs, to see where a turn's delay goes (the
 * owner, 1 December 2026, #374: the reply comes too slowly): numbers only, never words, so the
 * log keeps the session's « no words logged » rule. Metrics with nothing to say about delay
 * (voice activity, tokens) are left out.
 */
export function timing(m: metrics.AgentMetrics): Record<string, number | string> | undefined {
  const ms = (value: number | undefined) => Math.round(value ?? 0)
  switch (m.type) {
    case 'eou_metrics':
      return {
        step: 'end_of_turn',
        endOfUtteranceDelayMs: ms(m.endOfUtteranceDelayMs),
        transcriptionDelayMs: ms(m.transcriptionDelayMs),
      }
    case 'eot_inference_metrics':
      return {
        step: 'turn_detector',
        detectionDelayMs: ms(m.detectionDelay),
        rttMs: ms(m.totalDuration),
      }
    case 'stt_metrics':
      return { step: 'stt', durationMs: ms(m.durationMs), audioDurationMs: ms(m.audioDurationMs) }
    case 'llm_metrics':
      return { step: 'brain', ttftMs: ms(m.ttftMs), durationMs: ms(m.durationMs) }
    case 'tts_metrics':
      return { step: 'tts', ttfbMs: ms(m.ttfbMs), durationMs: ms(m.durationMs) }
    case 'avatar_metrics':
      return { step: 'avatar', playbackLatencyMs: ms(m.playbackLatencyMs) }
    default:
      return undefined
  }
}
