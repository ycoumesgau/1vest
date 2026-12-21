import { describe, expect, it } from 'vitest'
import { enginesFor } from './engines.js'

describe('the engines a room asks for', () => {
  it('keeps the listed hosted engines in a test room', () => {
    expect(
      enginesFor('video-test-1', {
        stt: 'assemblyai/assemblyai-stt-3-7-realtime-agent',
        tts: 'gradium',
      }),
    ).toEqual({
      stt: 'assemblyai/assemblyai-stt-3-7-realtime-agent',
      tts: { model: 'gradium/default', voice: 'YhIHaAfQ0cQPDV9R' },
    })
  })

  it('keeps a hosted transcription with Mistral’s voice, and the other Cartesia voices', () => {
    expect(enginesFor('video-test-1', { stt: 'deepgram/nova-3' })).toEqual({
      stt: 'deepgram/nova-3',
    })
    expect(enginesFor('video-test-1', { tts: 'cartesia-calm' })).toEqual({
      tts: { model: 'cartesia/sonic-3.6', voice: 'a8a1eb38-5f15-4c1d-8722-7ac0f329727d' },
    })
  })

  it('takes any Cartesia voice by its id, and nothing that only looks like one', () => {
    const voice = '0123abcd-0123-4abc-8def-0123456789ab'
    expect(enginesFor('video-test-1', { tts: `cartesia:${voice}` })).toEqual({
      tts: { model: 'cartesia/sonic-3.6', voice },
    })
    expect(enginesFor('video-test-1', { tts: `cartesia:${voice}x` })).toEqual({})
    expect(enginesFor('video-test-1', { tts: `x-cartesia:${voice}` })).toEqual({})
    expect(enginesFor('video-0f1e', { tts: `cartesia:${voice}` })).toEqual({})
  })

  it('gives Mistral to a room core opened, whatever the attributes say', () => {
    expect(enginesFor('video-0f1e', { stt: 'deepgram/nova-3', tts: 'cartesia' })).toEqual({})
  })

  it('ignores an engine that is not listed', () => {
    expect(enginesFor('video-test-1', { stt: 'openai/whisper', tts: 'toString' })).toEqual({})
  })
})
