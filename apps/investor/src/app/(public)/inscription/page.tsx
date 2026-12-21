import { t } from '@1vest/i18n'
import { locale as localeOf, PATHS, PublicFrame, viewer } from '@1vest/portal/server'
import { List, ListItem, Note } from '@1vest/ui'
import { redirect } from 'next/navigation'
import { SignUpForm } from '../../../components/sign-up'
import { signUp } from './actions'

/**
 * INV-05 (D1 v182 `CreationCompte`): the direct sign-up, reached from « Créer un compte » of
 * INV-01. The card on the left, « Ce qui vous attend ensuite » on the right, as INV-01 places its
 * demo profiles.
 */
export default async function Page() {
  if (await viewer('investor')) redirect(PATHS.home)
  const locale = await localeOf('investor')
  const say = (key: Parameters<typeof t>[0]) => t(key, locale)
  return (
    <PublicFrame audience="investor" back="/inscription">
      <SignUpForm action={signUp} locale={locale} />
      <section className="iv-portal-profiles" aria-labelledby="ensuite">
        <h2 className="iv-t-headline" id="ensuite">
          {say('inv.signup.next')}
        </h2>
        <List>
          <ListItem
            icon="folder"
            title={say('inv.signup.next.file')}
            meta={say('inv.signup.next.file.meta')}
          />
          <ListItem
            icon="add"
            title={say('inv.signup.next.fund')}
            meta={say('inv.signup.next.fund.meta')}
          />
          <ListItem
            icon="signature"
            title={say('inv.signup.next.order')}
            meta={say('inv.signup.next.order.meta')}
          />
        </List>
        <Note>{say('inv.signup.adviser')}</Note>
      </section>
    </PublicFrame>
  )
}
