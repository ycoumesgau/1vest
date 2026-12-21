import { CodePage, SIGNIN_COOKIE } from '@1vest/portal/server'
import { cookies } from 'next/headers'

type Query = { erreur?: string; essais?: string; envoye?: string }

/** As INV-02: the code sent by e-mail. */
export default async function Page({ searchParams }: { searchParams: Promise<Query> }) {
  const query = await searchParams
  const email = (await cookies()).get(SIGNIN_COOKIE)?.value ?? null
  return (
    <CodePage
      audience="backoffice"
      email={email}
      error={query.erreur}
      attempts={query.essais}
      sent={query.envoye === '1'}
    />
  )
}
