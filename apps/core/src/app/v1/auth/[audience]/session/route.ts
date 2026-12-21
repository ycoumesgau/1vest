import { z } from 'zod'
import { authConfig, database } from '../../../../../api/context'
import {
  audienceOf,
  body,
  json,
  notFound,
  type RouteContext,
  withSession,
} from '../../../../../api/handler'
import { inVisitor } from '../../../../../api/visitor'
import {
  invitedAddress,
  revokeSession,
  verifyCode,
  verifyLink,
} from '../../../../../domain/auth/signIn'

export const dynamic = 'force-dynamic'
/** Methods of this route open to an anonymous caller (auth ADR: the named list). */
export const anonymous = ['POST'] as const

const Input = z.union([
  z.object({ email: z.string().max(254), code: z.string().max(20) }),
  /** INV-03: the code asked from the invitation's token, whose address the page never shows. */
  z.object({ invitation: z.string().max(200), code: z.string().max(20) }),
  z.object({ token: z.string().min(20).max(200) }),
])

/** Opens a session from a code or from the e-mail's link. */
async function post(request: Request, context: RouteContext) {
  const audience = await audienceOf(context)
  if (!audience) return notFound()
  const input = Input.safeParse(await body(request))
  if (!input.success) return json(400, { error: 'invalid_request' })
  const userAgent = request.headers.get('user-agent')
  const result =
    'token' in input.data
      ? await verifyLink(database(), authConfig(), {
          audience,
          token: input.data.token,
          userAgent,
        })
      : await verifyCode(database(), authConfig(), {
          audience,
          // A token no invitation holds names no address: the code is refused as any wrong one.
          email:
            'invitation' in input.data
              ? ((await invitedAddress(
                  database(),
                  authConfig(),
                  audience,
                  input.data.invitation,
                )) ?? '')
              : input.data.email,
          code: input.data.code,
          userAgent,
        })
  switch (result.status) {
    case 'opened':
      return json(201, { token: result.token, expiresAt: result.expiresAt.toISOString() })
    case 'invalid_code':
      return json(400, { error: 'invalid_code', attemptsLeft: result.attemptsLeft })
    default:
      return json(400, { error: result.status })
  }
}

/** Signs out the session that calls. */
export const DELETE = withSession(async (_request, rights) => {
  await revokeSession(database(), authConfig(), rights)
  return new Response(null, { status: 204 })
})

/** Inside the browser's visitor context (guided journeys ADR, point D). */
export const POST = inVisitor(post)
