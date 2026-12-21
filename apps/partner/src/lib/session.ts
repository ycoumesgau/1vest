import { locale as localeOf, PATHS, viewer } from '@1vest/portal/server'
import { redirect } from 'next/navigation'

/** The signed-in adviser and the language, for a page of the space (its layout checked both). */
export async function session() {
  const me = await viewer('partner')
  if (!me) redirect(PATHS.signIn)
  const locale = await localeOf('partner')
  const firm = me.firms[0]
  return { me, locale, firmAdmin: firm?.role === 'firm_admin' }
}
