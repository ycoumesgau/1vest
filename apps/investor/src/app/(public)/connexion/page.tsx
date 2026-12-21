import { type MessageKey, t } from '@1vest/i18n'
import { locale, SignInPage } from '@1vest/portal/server'

/**
 * INV-01: the e-mail, then the demo profiles. After « Supprimer mon compte » (#1105, D1 suite
 * v39 state 6): the success banner, without the profiles.
 */
export default async function Page({
  searchParams,
}: {
  searchParams: Promise<{ erreur?: string; supprime?: string }>
}) {
  const { erreur, supprime } = await searchParams
  if (supprime !== '1') return <SignInPage audience="investor" error={erreur} />
  const l = await locale('investor')
  const say = (key: MessageKey) => t(key, l)
  return (
    <SignInPage
      audience="investor"
      error={erreur}
      noProfiles
      noticeTitle={say('inv.erase.done.title')}
      notice={say('inv.erase.done.body')}
    />
  )
}
