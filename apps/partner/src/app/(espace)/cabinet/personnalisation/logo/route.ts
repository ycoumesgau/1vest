import { partner } from '../../../../../lib/core'
import { logoResponse } from '../../../../../lib/logo-response'

export const dynamic = 'force-dynamic'

/**
 * PAR-61: the firm's logo, for the head of the partner space and the preview (`?v=` its
 * fingerprint, so that a new logo is fetched again). An SVG runs nothing: the policy `core` sets
 * travels with it.
 */
export async function GET(request: Request) {
  // `?firm=`: the shell's firm, for a member of more than one.
  const firm = new URL(request.url).searchParams.get('firm')
  let answer: Response
  try {
    answer = await partner.firmLogo(firm && /^[0-9a-f-]{36}$/i.test(firm) ? firm : undefined)
  } catch {
    return new Response(null, { status: 503 })
  }
  if (answer.status !== 200)
    return new Response(null, { status: answer.status === 401 ? 401 : 404 })
  return logoResponse(await answer.arrayBuffer(), answer.headers.get('content-type'))
}
