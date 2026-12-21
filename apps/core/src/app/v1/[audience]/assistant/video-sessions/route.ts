import { authConfig, database } from '../../../../../api/context'
import { answer, route, videoRooms, videoUnavailable } from '../../../../../api/domain'
import { openVideoSession, VideoUnavailable } from '../../../../../domain/assistant/video'

export const dynamic = 'force-dynamic'

/**
 * INV-91: opens a video session with the assistant for the signed-in investor (#395),
 * `{ conversationId?, locale: 'fr' | 'en' }`. Answers 201 `{ url, token, room, conversationId,
 * endsAt }`: the LiveKit project's address and a token for that room only; 404 for another
 * audience or a conversation that is not the caller's; 429 `daily_cap` past the day's sessions;
 * 503 `video_unavailable` while LiveKit is not configured or does not answer.
 */
export const POST = route(
  async ({ body, writer }) => {
    try {
      return answer(
        await openVideoSession(
          database(),
          writer(),
          { conversationId: body.conversationId, locale: body.locale },
          videoRooms(),
          authConfig().secret,
        ),
        201,
      )
    } catch (e) {
      if (e instanceof VideoUnavailable) return videoUnavailable()
      throw e
    }
  },
  { body: true },
)
