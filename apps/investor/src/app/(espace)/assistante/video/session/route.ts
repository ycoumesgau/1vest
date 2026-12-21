import { videoSessionRoute } from '@1vest/portal/assistant/server'

export const dynamic = 'force-dynamic'

/** Opens the video call's room at the person's click, relayed to `core` with the session (#395). */
export const POST = videoSessionRoute().POST
