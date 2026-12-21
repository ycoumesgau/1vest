import { z } from 'zod'
import { authConfig, clientIp, database } from '../../../../../api/context'
import { audienceOf, body, json, notFound, type RouteContext } from '../../../../../api/handler'
import { inVisitor } from '../../../../../api/visitor'
import { invitedAddress, isEmail, requestCode } from '../../../../../domain/auth/signIn'
import { deliverAfterResponse } from '../../../../../email'

export const dynamic = 'force-dynamic'
/** Methods of this route open to an anonymous caller (auth ADR: the named list). */
export const anonymous = ['POST'] as const

const Input = z.object({
  /** Left out with an invitation: the code goes to the invited address (INV-03). */
  email: z.string().max(254).optional(),
  /** INV-03: the invitation's token, so the invited address gets its account and a code. */
  invitation: z.string().max(200).optional(),
  /** The direct sign-up of the investor portal (auth ADR, the one open door), INV 9.1. */
  signUp: z
    .object({
      firstNames: z.string().trim().min(1).max(120),
      lastName: z.string().trim().min(1).max(120),
      phone: z.string().regex(/^\+\d{6,15}$/),
      consent: z.literal(true),
    })
    .optional(),
})

/**
 * Asks for a sign-in code (E1). Same answer for a known and an unknown address, and whether an
 * invitation or a sign-up created the account or not.
 */
async function post(request: Request, context: RouteContext) {
  const audience = await audienceOf(context)
  if (!audience) return notFound()
  const input = Input.safeParse(await body(request))
  if (!input.success) {
    // A sign-up's form is checked before anything else; the address is never looked up for it.
    const field = input.error.issues[0]?.path[0]
    return json(400, { error: field === 'signUp' ? 'invalid_sign_up' : 'invalid_email' })
  }
  // « C'est bien moi, recevoir mon code »: the token alone names the address, never shown.
  const byInvitation = input.data.email === undefined && audience === 'investor'
  const email = byInvitation
    ? input.data.invitation &&
      (await invitedAddress(database(), authConfig(), audience, input.data.invitation))
    : input.data.email
  if (byInvitation && !input.data.invitation) return json(400, { error: 'invalid_email' })
  // A token no invitation holds gets the answer any address gets, and nothing is sent.
  if (byInvitation && !email) return json(202, { status: 'sent' })
  if (!email || !isEmail(email.trim())) return json(400, { error: 'invalid_email' })
  const result = await requestCode(database(), authConfig(), {
    audience,
    email,
    invitation: input.data.invitation ?? null,
    signUp: input.data.signUp ?? null,
    ip: clientIp(request),
    userAgent: request.headers.get('user-agent'),
  })
  if (result.status === 'limited') return json(429, { error: 'too_many_requests' })
  if (result.status === 'daily_cap') {
    return json(429, { error: 'daily_cap', feature: 'outside_emails' })
  }
  // The code's e-mail leaves after the answer, which says the same for any address.
  deliverAfterResponse()
  return json(202, { status: 'sent' })
}

/** Inside the browser's visitor context (guided journeys ADR, point D). */
export const POST = inVisitor(post)
