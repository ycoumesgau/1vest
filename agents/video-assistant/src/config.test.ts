import { expect, describe as group, it } from 'vitest'
import { describe, directKey, readConfig } from './config.js'

const secrets = {
  MISTRAL_API_KEY: 'k-mistral-test',
  RUNWAYML_API_SECRET: 'k-runway-test',
  VIDEO_BRAIN: 'stub',
  VIDEO_AVATAR_ID: '7c1e2f40-5b6a-4d3e-9f80-1a2b3c4d5e6f',
}

group('settings', () => {
  it('takes the character as set, five minutes, Deepgram and Cartesia « Solène », Mistral’s EU host', () => {
    const config = readConfig(secrets)
    expect(config.VIDEO_AVATAR_ID).toBe('7c1e2f40-5b6a-4d3e-9f80-1a2b3c4d5e6f')
    const { VIDEO_AVATAR_ID: _, ...noAvatar } = secrets
    expect(() => readConfig(noAvatar)).toThrow('VIDEO_AVATAR_ID')
    expect(config.VIDEO_SESSION_SECONDS).toBe(300)
    expect(config.MISTRAL_SERVER_URL).toBe('https://api.eu.mistral.ai')
    expect(config.VIDEO_STT_MODEL).toBe('deepgram/nova-3')
    expect(config.VIDEO_TTS_MODEL).toBe('cartesia/sonic-3.6')
    expect(config.VIDEO_TTS_VOICE).toBe('c9f95851-235c-458c-acfb-67cdb2558538')
  })

  it('gives each voice engine the owner’s voice for it, unless a voice is set', () => {
    expect(readConfig({ ...secrets, VIDEO_TTS_MODEL: 'voxtral-mini-tts-3' }).VIDEO_TTS_VOICE).toBe(
      'voice_592',
    )
    const other = '0123abcd-0123-4abc-8def-0123456789ab'
    expect(readConfig({ ...secrets, VIDEO_TTS_VOICE: other }).VIDEO_TTS_VOICE).toBe(other)
  })

  it('refuses a voice of the other engine, which would leave sessions silent', () => {
    expect(() => readConfig({ ...secrets, VIDEO_TTS_VOICE: 'voice_592' })).toThrow(
      'VIDEO_TTS_VOICE',
    )
    expect(() =>
      readConfig({
        ...secrets,
        VIDEO_TTS_MODEL: 'voxtral-mini-tts-3',
        VIDEO_TTS_VOICE: 'c9f95851-235c-458c-acfb-67cdb2558538',
      }),
    ).toThrow('VIDEO_TTS_VOICE')
  })

  it('names a missing secret without printing any value', () => {
    expect(() =>
      readConfig({ MISTRAL_API_KEY: 'k-mistral-test', VIDEO_AVATAR_ID: secrets.VIDEO_AVATAR_ID }),
    ).toThrow('Invalid or missing settings: RUNWAYML_API_SECRET')
    let message = ''
    expect(() => {
      try {
        readConfig({ ...secrets, VIDEO_AVATAR_ID: 'k-runway-pasted-here' })
      } catch (error) {
        message = String(error)
        throw error
      }
    }).toThrow('VIDEO_AVATAR_ID')
    expect(message.includes('k-runway-pasted-here')).toBe(false)
    expect(message.includes('k-mistral-test')).toBe(false)
  })

  it('asks which brain answers, with no default', () => {
    const { VIDEO_BRAIN: _, ...rest } = secrets
    expect(() => readConfig(rest)).toThrow('VIDEO_BRAIN')
  })

  it('keeps the session within five minutes and the audio on Mistral’s EU host', () => {
    expect(() => readConfig({ ...secrets, VIDEO_SESSION_SECONDS: '301' })).toThrow()
    expect(() => readConfig({ ...secrets, VIDEO_SESSION_SECONDS: '89' })).toThrow()
    expect(readConfig({ ...secrets, VIDEO_SESSION_SECONDS: '90' }).VIDEO_SESSION_SECONDS).toBe(90)
    expect(() => readConfig({ ...secrets, MISTRAL_SERVER_URL: 'https://api.mistral.ai' })).toThrow(
      'MISTRAL_SERVER_URL',
    )
  })

  it('keeps speech on the models and engine checked, whatever a setting says', () => {
    expect(() =>
      readConfig({ ...secrets, VIDEO_STT_MODEL: 'voxtral-mini-transcribe-realtime-2602' }),
    ).toThrow('VIDEO_STT_MODEL')
    expect(() => readConfig({ ...secrets, VIDEO_TTS_MODEL: 'other' })).toThrow('VIDEO_TTS_MODEL')
    expect(() => readConfig({ ...secrets, VIDEO_TTS_EXPRESSIVENESS: '6' })).toThrow(
      'VIDEO_TTS_EXPRESSIVENESS',
    )
    expect(() => readConfig({ ...secrets, VIDEO_STT_MODEL: 'deepgram/nova-2' })).toThrow(
      'VIDEO_STT_MODEL',
    )
  })

  it('asks for core’s address and the worker’s secret with the core brain', () => {
    expect(() => readConfig({ ...secrets, VIDEO_BRAIN: 'core' })).toThrow(
      'CORE_URL, VIDEO_WORKER_SECRET',
    )
    const core = { ...secrets, VIDEO_BRAIN: 'core', CORE_URL: 'https://api.example.test' }
    expect(() => readConfig(core)).toThrow('VIDEO_WORKER_SECRET')
    expect(() => readConfig({ ...core, VIDEO_WORKER_SECRET: 'short' })).toThrow(
      'VIDEO_WORKER_SECRET',
    )
    expect(() =>
      readConfig({
        ...core,
        CORE_URL: 'http://api.example.test',
        VIDEO_WORKER_SECRET: 's'.repeat(32),
      }),
    ).toThrow('CORE_URL')
    expect(readConfig({ ...core, VIDEO_WORKER_SECRET: 's'.repeat(32) }).VIDEO_BRAIN).toBe('core')
  })

  it('never describes the worker’s secret', () => {
    const config = readConfig({
      ...secrets,
      VIDEO_BRAIN: 'core',
      CORE_URL: 'https://api.example.test',
      VIDEO_WORKER_SECRET: 'w'.repeat(40),
    })
    expect(JSON.stringify(describe(config)).includes('w'.repeat(40))).toBe(false)
  })

  it('describes the settings with no secret', () => {
    const text = JSON.stringify(describe(readConfig(secrets)))
    expect(text.includes('k-mistral-test') || text.includes('k-runway-test')).toBe(false)
  })

  it('says which providers have the owner’s key, never the key, and picks the key by provider', () => {
    const none = readConfig(secrets)
    expect(describe(none).direct).toBe('none')
    const keyed = readConfig({
      ...secrets,
      DEEPGRAM_API_KEY: 'k-dg-test',
      CARTESIA_API_KEY: 'k-ca-test',
    })
    const text = JSON.stringify(describe(keyed))
    expect(describe(keyed).direct).toBe('deepgram,cartesia')
    expect(text.includes('k-dg-test') || text.includes('k-ca-test')).toBe(false)
    expect(directKey(keyed, 'deepgram/nova-3')).toBe('k-dg-test')
    expect(directKey(keyed, 'cartesia/sonic-3.6')).toBe('k-ca-test')
    expect(directKey(keyed, 'assemblyai/assemblyai-stt-3-7-realtime-agent')).toBeUndefined()
    expect(directKey(none, 'deepgram/nova-3')).toBeUndefined()
  })

  it('takes a blank key for no key, so the engine stays on the gateway', () => {
    const blank = readConfig({ ...secrets, DEEPGRAM_API_KEY: '', CARTESIA_API_KEY: '  ' })
    expect(directKey(blank, 'deepgram/nova-3')).toBeUndefined()
    expect(directKey(blank, 'cartesia/sonic-3.6')).toBeUndefined()
  })
})
