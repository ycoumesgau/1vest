// @vitest-environment node
// LiveKit's side of the call (#395), its Room faked: who may hear the microphone (#408 point 2),
// which participant is the assistant's worker, and which words become captions.
import { ParticipantKind, type Room, RoomEvent } from 'livekit-client'
import { describe, expect, it } from 'vitest'
import type { RoomSignals } from './call'
import { isWorker, liveRoom } from './livekit'

function fakeRoom() {
  const handlers = new Map<string, (...args: unknown[]) => void>()
  const permissions: unknown[][] = []
  const room = {
    on(event: string, handler: (...args: unknown[]) => void) {
      handlers.set(event, handler)
      return room
    },
    remoteParticipants: new Map(),
    localParticipant: {
      identity: 'person',
      setTrackSubscriptionPermissions: (...args: unknown[]) => {
        permissions.push(args)
      },
      publishTrack: async () => undefined,
    },
    connect: async () => undefined,
    startAudio: async () => undefined,
    disconnect: async () => undefined,
  }
  return { room: room as unknown as Room, handlers, permissions }
}

function heard() {
  const seen = { captions: [] as string[], participants: [] as unknown[] }
  const signals: RoomSignals = {
    participant: (p) => seen.participants.push(p),
    participantLeft: () => undefined,
    track: () => undefined,
    data: () => undefined,
    caption: (text) => seen.captions.push(text),
    disconnected: () => undefined,
  }
  return { seen, signals }
}

describe('the assistant’s worker', () => {
  it('is an agent that publishes on no one’s behalf: not Runway’s avatar, not a person', () => {
    expect(isWorker({ kind: ParticipantKind.AGENT, attributes: {} })).toBe(true)
    expect(
      isWorker({ kind: ParticipantKind.AGENT, attributes: { 'lk.publish_on_behalf': 'agent-1' } }),
    ).toBe(false)
    expect(isWorker({ kind: ParticipantKind.STANDARD, attributes: {} })).toBe(false)
  })
})

describe('the real room', () => {
  it('lets only the identities named subscribe to the microphone', async () => {
    const { room, permissions } = fakeRoom()
    await liveRoom(heard().signals, room).allowSubscribers(['agent-1'])
    expect(permissions).toEqual([[false, [{ participantIdentity: 'agent-1', allowAll: true }]]])
  })

  it('says which joining participant is the worker, with its state', () => {
    const { room, handlers } = fakeRoom()
    const { seen, signals } = heard()
    liveRoom(signals, room)
    handlers.get(RoomEvent.ParticipantConnected)?.({
      identity: 'agent-1',
      kind: ParticipantKind.AGENT,
      attributes: { 'lk.agent.state': 'listening' },
    })
    handlers.get(RoomEvent.ParticipantConnected)?.({
      identity: 'avatar',
      kind: ParticipantKind.AGENT,
      attributes: { 'lk.publish_on_behalf': 'agent-1' },
    })
    expect(seen.participants).toEqual([
      { identity: 'agent-1', agent: true, state: 'listening' },
      { identity: 'avatar', agent: false, state: undefined },
    ])
  })

  it('captions Claire’s words, never the person’s own', () => {
    const { room, handlers } = fakeRoom()
    const { seen, signals } = heard()
    liveRoom(signals, room)
    const transcribed = handlers.get(RoomEvent.TranscriptionReceived)
    transcribed?.([{ text: 'Bonjour' }], { identity: 'person' })
    transcribed?.([{ text: 'Votre' }, { text: 'Votre souscription' }], { identity: 'agent-1' })
    transcribed?.([{ text: 'Sans locuteur' }], undefined)
    expect(seen.captions).toEqual(['Votre souscription'])
  })
})
