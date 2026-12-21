import {
  createLocalAudioTrack,
  type Participant,
  ParticipantKind,
  type RemoteParticipant,
  type RemoteTrack,
  Room,
  RoomEvent,
  Track,
  type TranscriptionSegment,
} from 'livekit-client'
import { inMicrophoneShell } from '../../native/web'
import type {
  CallDeps,
  CallRoom,
  Microphone,
  MicrophonePermission,
  RemoteMedia,
  RoomSignals,
} from './call'

/** The attributes the assistant's side sets (LiveKit Agents). */
const AGENT_STATE = 'lk.agent.state'
const ON_BEHALF = 'lk.publish_on_behalf'

/** The assistant's worker: an agent participant that does not publish on another's behalf (Runway). */
export const isWorker = (p: Pick<Participant, 'kind' | 'attributes'>) =>
  p.kind === ParticipantKind.AGENT && !p.attributes[ON_BEHALF]

const mediaOf = (track: RemoteTrack): RemoteMedia | null =>
  track.kind === Track.Kind.Audio || track.kind === Track.Kind.Video
    ? (track as unknown as RemoteMedia)
    : null

/**
 * The real room: LiveKit's client, its events turned into the call's signals. Captions are
 * LiveKit's transcriptions of Claire's speech; the person's own words are not shown.
 */
export function liveRoom(
  signals: RoomSignals,
  room: Room = new Room({ adaptiveStream: true, dynacast: true }),
): CallRoom {
  const seen = (p: RemoteParticipant) =>
    signals.participant({
      identity: p.identity,
      agent: isWorker(p),
      state: p.attributes[AGENT_STATE],
    })
  room
    .on(RoomEvent.ParticipantConnected, seen)
    .on(RoomEvent.ParticipantAttributesChanged, (_changed, p) => {
      if (p !== room.localParticipant) seen(p as RemoteParticipant)
    })
    .on(RoomEvent.ParticipantDisconnected, (p) => signals.participantLeft(p.identity, isWorker(p)))
    .on(RoomEvent.TrackSubscribed, (track) => {
      const media = mediaOf(track)
      if (media) signals.track(media, true)
    })
    .on(RoomEvent.TrackUnsubscribed, (track) => {
      const media = mediaOf(track)
      if (media) signals.track(media, false)
    })
    .on(RoomEvent.DataReceived, (payload, _p, _kind, topic) => signals.data(topic, payload))
    .on(RoomEvent.TranscriptionReceived, (segments: TranscriptionSegment[], p?: Participant) => {
      if (!p || p.identity === room.localParticipant.identity) return
      const text = segments.at(-1)?.text
      if (text) signals.caption(text)
    })
    .on(RoomEvent.Disconnected, () => signals.disconnected())
  return {
    connect: async (url, token) => {
      await room.connect(url, token, { autoSubscribe: true })
      for (const p of room.remoteParticipants.values()) seen(p)
    },
    allowSubscribers: (identities) =>
      room.localParticipant.setTrackSubscriptionPermissions(
        false,
        identities.map((participantIdentity) => ({ participantIdentity, allowAll: true })),
      ),
    publish: async (microphone) => {
      await room.localParticipant.publishTrack(microphone as never, {
        source: Track.Source.Microphone,
      })
    },
    startAudio: () => room.startAudio(),
    disconnect: () => room.disconnect(),
    // No `sendText` yet: the visitor's token publishes no data (ADR 2026-12-01-video-session), so
    // the card's follow-ups stay hidden until the owner opens it (#861).
  }
}

/** The person's microphone, echo cancelled (Claire's voice plays in the same room). */
async function microphone(): Promise<Microphone> {
  return createLocalAudioTrack({
    echoCancellation: true,
    noiseSuppression: true,
    autoGainControl: true,
  })
}

/** The microphone's permission as the browser keeps it, without asking (#712); null unknown. */
async function permission(): Promise<MicrophonePermission> {
  try {
    const status = await navigator.permissions.query({ name: 'microphone' as PermissionName })
    return status.state
  } catch {
    // Some browsers cannot be asked about the microphone: the call learns it by trying.
    return null
  }
}

/** The call's real dependencies: the portal's route, the browser's microphone, LiveKit's room. */
export function liveDeps(route: string): CallDeps {
  return {
    open: async (body) => {
      const answer = await fetch(route, {
        method: 'POST',
        headers: { 'content-type': 'application/json' },
        body: JSON.stringify(body),
        cache: 'no-store',
      })
      return { status: answer.status, body: await answer.json().catch(() => null) }
    },
    microphone,
    permission,
    // The bridge's test, from the shell that declares the microphone: « Ouvrir les réglages » is
    // shown only where it can post and the phone's settings have the switch.
    inApp: () => inMicrophoneShell(),
    room: liveRoom,
  }
}
