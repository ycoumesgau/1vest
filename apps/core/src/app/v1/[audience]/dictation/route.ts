import { database } from '../../../../api/context'
import { json, withSession } from '../../../../api/handler'
import { transcribeDictation } from '../../../../dictation/route'
import { dictationSettings } from '../../../../domain/dictation/settings'

export const dynamic = 'force-dynamic'

/**
 * Whether the session's portal offers the dictation, and its longest duration (dictation ADR):
 * read by the portal's server, which gives its fields an engine only when it is offered.
 */
export const GET = withSession(async () => json(200, await dictationSettings(database())))

/**
 * One phrase of a dictation, as `audio/wav` (PCM 16 bits, mono, 16 kHz, 30 s at most), sent by
 * the portal's server with the user's session: answers its words, `{ text }`. Nothing is kept.
 */
export const POST = withSession(async (request) =>
  transcribeDictation(request, await dictationSettings(database())),
)
