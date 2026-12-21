import { describe, expect, it } from 'vitest'
import { chooseBrain } from './choose.js'
import { stubBrain } from './stub.js'

const ticket = {
  conversationId: '0f1e2d3c-4b5a-4968-8776-a5b4c3d2e1f0',
  turnToken: `vt1.eyJ1IjoxfQ.${'a'.repeat(43)}`,
}
const core = {
  VIDEO_BRAIN: 'core' as const,
  CORE_URL: 'https://api.example.test',
  VIDEO_WORKER_SECRET: 's'.repeat(32),
}

describe('the brain chosen', () => {
  it('is the stub in a test room only, whatever the setting', () => {
    expect(chooseBrain({ VIDEO_BRAIN: 'stub' }, 'video-test-a')).toBe(stubBrain)
    expect(chooseBrain(core, 'video-test-a', ticket)).toBe(stubBrain)
    expect(() => chooseBrain({ VIDEO_BRAIN: 'stub' }, 'video-0f1e', ticket)).toThrow('test room')
  })

  it('is core’s assistant in a room core opened, with its ticket', () => {
    const brain = chooseBrain(core, 'video-0f1e', ticket)
    expect(brain).not.toBe(stubBrain)
    expect(typeof brain.reply).toBe('function')
  })

  it('refuses a room core opened without a ticket, or without the settings', () => {
    expect(() => chooseBrain(core, 'video-0f1e', null)).toThrow('ticket')
    expect(() =>
      chooseBrain({ ...core, VIDEO_WORKER_SECRET: undefined }, 'video-0f1e', ticket),
    ).toThrow('VIDEO_WORKER_SECRET')
  })
})
