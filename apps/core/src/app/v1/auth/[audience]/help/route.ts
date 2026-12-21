import { z } from 'zod'
import { authConfig, clientIp, database } from '../../../../../api/context'
import { audienceOf, body, json, notFound, type RouteContext } from '../../../../../api/handler'
import { inVisitor } from '../../../../../api/visitor'
import { sendSignInHelp } from '../../../../../domain/auth/help'
import { deliverAfterResponse } from '../../../../../email'

export const dynamic = 'force-dynamic'
/** Methods of this route open to an anonymous caller (auth ADR: the named list). */
export const anonymous = ['POST'] as const

const Input = z.object({ email: z.string().max(254), message: z.string().max(4000) })

/**
 * « Écrire à 1vest » of « Aide à la connexion » (D0 v162-v163, #1242): a visitor who cannot
 * sign in writes to the demo mailbox, under its caps; nothing goes to the address typed.
 */
async function post(request: Request, context: RouteContext) {
  const audience = await audienceOf(context)
  if (!audience) return notFound()
  const input = Input.safeParse(await body(request))
  if (!input.success) {
    // The field the schema refused, the address's or the message's.
    const fields = Object.fromEntries(
      input.error.issues.map((issue) => [String(issue.path[0] ?? 'message'), 'invalid']),
    )
    return json(400, { error: 'invalid', fields })
  }
  const outcome = await sendSignInHelp(database(), authConfig(), {
    audience,
    ...input.data,
    ip: clientIp(request),
  })
  if (!outcome.ok) {
    const { ok: _ok, status, ...rest } = outcome
    return json(status, rest)
  }
  deliverAfterResponse()
  return json(202, { status: 'sent' })
}

/** Inside the browser's visitor context (guided journeys ADR, point D). */
export const POST = inVisitor(post)
