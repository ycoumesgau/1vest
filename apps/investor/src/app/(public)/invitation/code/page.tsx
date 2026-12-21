import { CodePage, core, INVITATION_COOKIE, type Landing } from '@1vest/portal/server'
import { cookies } from 'next/headers'
import { sayer } from '@/lib/text'

type Query = { erreur?: string; essais?: string; envoye?: string }

/**
 * INV-02 after INV-03 (D1 `InvitationConseiller` leads to `Code`): the code asked from the
 * invitation, sent to the invited address, which `core` shows masked. No invitation waiting in its
 * cookie, or one that no longer works, sends back to the landing.
 */
export default async function Page({ searchParams }: { searchParams: Promise<Query> }) {
  const query = await searchParams
  const token = (await cookies()).get(INVITATION_COOKIE)?.value ?? ''
  // A token of core's shape only; core not answering sends back to open the invitation again.
  const answer = /^[A-Za-z0-9_-]{20,100}$/.test(token)
    ? await core.invitation(token).catch(() => null)
    : null
  const landing = answer?.status === 200 ? (answer.body as Landing) : null
  const email = landing?.state === 'open' ? landing.email : null
  // The legal representative invited with the tax form: the code opens the form (#1152, v51 4 b).
  const lead = landing?.signature ? (await sayer()).say('inv.sig.code.lead') : undefined
  return (
    <CodePage
      audience="investor"
      email={email}
      error={query.erreur}
      attempts={query.essais}
      sent={query.envoye === '1'}
      invitation
      lead={lead}
    />
  )
}
