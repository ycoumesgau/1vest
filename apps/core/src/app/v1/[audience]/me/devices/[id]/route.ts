import { authConfig, database } from '../../../../../../api/context'
import { answer, route } from '../../../../../../api/domain'
import {
  type DeviceInput,
  revokeDevice,
  updateDevice,
} from '../../../../../../domain/account/devices'

export const dynamic = 'force-dynamic'

/** The push token, Face ID (and its secret, #393) or label of one of the caller's devices. */
export const PATCH = route(
  async ({ params, body, writer, userAgent }) =>
    answer(
      await updateDevice(
        database(),
        writer(),
        params.id as string,
        body as DeviceInput,
        authConfig().secret,
        userAgent,
      ),
    ),
  { body: true },
)

/** INV-103 « Retirer cet appareil », and the shell's sign-out: 204. */
export const DELETE = route(async ({ params, writer }) => {
  const revoked = await revokeDevice(database(), writer(), params.id as string)
  return revoked.ok ? new Response(null, { status: 204 }) : answer(revoked)
})
