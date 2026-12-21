import { SignInPage } from '@1vest/portal/server'
import { resetSignIn } from '../../../lib/reset-signin'
import { words } from '../../../lib/say'

/**
 * BO-01, as INV-01: the e-mail, then the demo profiles. After BO-94's reset or checkpoint the
 * demo profiles' sessions have ended (every session, on the full reset): the page says which
 * (`?remise=demo|full`, `?reprise={key}`; D3 v235 and v237, state 5), once, closable.
 */
export default async function Page({
  searchParams,
}: {
  searchParams: Promise<{ erreur?: string; remise?: string; reprise?: string }>
}) {
  const query = await searchParams
  const { say } = await words()
  const { variants, asked } = resetSignIn(say, query)
  return (
    <SignInPage audience="backoffice" error={query.erreur} reset={asked} resetVariants={variants} />
  )
}
