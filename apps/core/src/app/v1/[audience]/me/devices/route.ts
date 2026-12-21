import { authConfig, database } from '../../../../../api/context'
import { answer, route } from '../../../../../api/domain'
import { type DeviceInput, registerDevice } from '../../../../../domain/account/devices'

export const dynamic = 'force-dynamic'

/**
 * MOB-02: the app's device registered for the calling session, by the investor portal's server
 * with the facts the shell sent over the bridge. 201 `{ id, sessionExpiresAt }` when made, 200
 * when the session already had one; 403 from a session not opened in the app. `sessionExpiresAt`
 * is the latest end of the session now that it keeps the app's days (#441), for the portal's
 * cookie.
 */
export const POST = route(
  async ({ body, writer, userAgent }) => {
    const made = await registerDevice(
      database(),
      writer(),
      body as DeviceInput,
      userAgent,
      authConfig().secret,
    )
    return made.ok
      ? answer(
          {
            ok: true,
            value: { id: made.value.id, sessionExpiresAt: made.value.sessionEndsAt.toISOString() },
          },
          made.value.created ? 201 : 200,
        )
      : answer(made)
  },
  { body: true },
)
