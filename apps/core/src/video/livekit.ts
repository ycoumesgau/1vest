import { AccessToken, RoomAgentDispatch, RoomServiceClient, TrackSource } from 'livekit-server-sdk'
import { VIDEO_AGENT, type VideoRooms } from '../domain/assistant/video'

/**
 * LiveKit Cloud for the video session (`2026-12-01-video-session.md`): `core` creates the room
 * with the worker dispatched to it and signs the visitor's token. The keys (`LIVEKIT_URL`,
 * `LIVEKIT_API_KEY`, `LIVEKIT_API_SECRET`, Vercel `core`) are never printed.
 */

/** A room nobody joined is closed after a minute; a room left, after twenty seconds. */
export const EMPTY_SECONDS = 60
export const DEPARTURE_SECONDS = 20
/** The visitor, the worker, and Runway's avatar. */
export const MAX_PARTICIPANTS = 3

type RoomService = Pick<RoomServiceClient, 'createRoom' | 'deleteRoom'>

/** The API's address from the project's: `wss://x.livekit.cloud` is served over `https://`. */
export const apiUrl = (url: string) => url.replace(/^ws(s?):\/\//, 'http$1://')

export function liveKitRooms(
  config: { url: string; key: string; secret: string },
  service: RoomService = new RoomServiceClient(apiUrl(config.url), config.key, config.secret),
): VideoRooms {
  return {
    url: config.url,
    open: async ({ room, identity, locale, metadata, joinSeconds }) => {
      await service.createRoom({
        name: room,
        emptyTimeout: EMPTY_SECONDS,
        departureTimeout: DEPARTURE_SECONDS,
        maxParticipants: MAX_PARTICIPANTS,
        // The metadata reaches the dispatched worker's job only, not the room's participants.
        agents: [new RoomAgentDispatch({ agentName: VIDEO_AGENT, metadata })],
      })
      const token = new AccessToken(config.key, config.secret, {
        identity,
        ttl: joinSeconds,
        attributes: { locale },
      })
      token.addGrant({
        room,
        roomJoin: true,
        canPublish: true,
        canPublishSources: [TrackSource.MICROPHONE],
        canSubscribe: true,
        canPublishData: false,
        canUpdateOwnMetadata: false,
      })
      return { token: await token.toJwt() }
    },
    close: async (room) => {
      await service.deleteRoom(room)
    },
  }
}

/** LiveKit from the environment; null while a key is missing (503 `video_unavailable`). */
export function videoRoomsFrom(env: Record<string, string | undefined> = process.env) {
  const url = env.LIVEKIT_URL?.trim()
  const key = env.LIVEKIT_API_KEY?.trim()
  const secret = env.LIVEKIT_API_SECRET?.trim()
  return url && key && secret ? liveKitRooms({ url, key, secret }) : null
}
