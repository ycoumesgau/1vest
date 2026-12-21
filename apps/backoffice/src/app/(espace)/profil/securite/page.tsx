import '../account.css'
import { Icon, KeyValue, List, ListItem, Note, PageColumns, StatusBanner } from '@1vest/ui'
import NextLink from 'next/link'
import { account, STAFF_CATEGORIES, type StaffCategory } from '../../../../lib/account'
import { deviceMeta, deviceTitle } from '../../../../lib/notification-lines'
import { words } from '../../../../lib/say'
import { saveLocale, setChannel } from '../actions'
import { LanguagePick, NotificationTable } from '../settings'

const SECTIONS = [
  { key: 'conn', label: 'bo.acc.signin' },
  { key: 'dev', label: 'bo.acc.devices' },
  { key: 'lang', label: 'bo.acc.language' },
  { key: 'notif', label: 'bo.acc.notifications' },
] as const

/**
 * BO-10 « Sécurité et préférences » (D3 v238 `BO-10-securite-preferences`, its 390 px frame and
 * states 3 and 4 of `BO-10-compte-pages-etats`, #1244): how the member signs in, the devices
 * signed in (on a demo profile, this one only) with « Se déconnecter », the language, and what
 * arrives by category, in the space and by e-mail, each box saved alone.
 */
export default async function Security() {
  const { say, locale } = await words()
  const [preferences, settings, sessions] = await Promise.all([
    account.preferences(),
    account.settings(),
    account.sessions(),
  ])
  const demo = preferences?.demoProfile ?? sessions?.demoProfile ?? false
  // A demo profile shows the device in use alone (D3 v238, as D1 v224).
  const devices = (sessions?.sessions ?? []).filter((s) => !demo || s.current)
  const categories = Object.fromEntries(
    STAFF_CATEGORIES.map((c) => [
      c,
      { title: say(`bo.notif.group.${c}`), body: say(`bo.notif.group.${c}.body`) },
    ]),
  ) as Record<StaffCategory, { title: string; body: string }>
  const main = (
    <div className="bo-stack">
      <section className="iv-box" id="conn" aria-labelledby="h-conn">
        <div className="iv-box__head">
          <h2 className="iv-box__title" id="h-conn">
            {say('bo.acc.signin')}
          </h2>
        </div>
        <KeyValue
          items={[
            {
              label: say('bo.acc.signin.how'),
              value: say(demo ? 'bo.acc.signin.demo' : 'bo.acc.signin.code'),
            },
            ...(preferences?.staff
              ? [{ label: say('bo.acc.address'), value: preferences.staff.email }]
              : []),
          ]}
        />
      </section>
      <section className="iv-box" id="dev" aria-labelledby="h-dev">
        <div className="iv-box__head">
          <h2 className="iv-box__title" id="h-dev">
            {say('bo.acc.devices')}
          </h2>
        </div>
        {sessions ? (
          <List>
            {devices.map((s) => (
              <ListItem
                key={s.id}
                icon="shield-check"
                title={s.current ? say('bo.acc.device.this') : deviceTitle(s, say)}
                meta={deviceMeta(s, say, locale)}
              />
            ))}
          </List>
        ) : (
          <StatusBanner tone="error" locale={locale}>
            {say('bo.acc.unreadable')}
          </StatusBanner>
        )}
        {demo && <Note>{say('bo.acc.devices.demo')}</Note>}
        <form className="iv-box__foot" method="post" action="/auth/deconnexion">
          <button type="submit" className="iv-button iv-button--secondary">
            <Icon name="logout" size="sm" />
            {say('bo.acc.signout')}
          </button>
        </form>
      </section>
      <section className="iv-box" id="lang" aria-labelledby="h-lang">
        <div className="iv-box__head">
          <h2 className="iv-box__title" id="h-lang">
            {say('bo.acc.language')}
          </h2>
        </div>
        <p className="bo-sub bo-acc-lead">{say('bo.acc.language.body')}</p>
        <LanguagePick
          value={locale}
          save={saveLocale}
          texts={{
            label: say('bo.acc.language'),
            fr: say('bo.acc.fr'),
            en: say('bo.acc.en'),
            saved: say('bo.acc.language.saved'),
            failed: say('bo.acc.language.failed'),
          }}
          locale={locale}
        />
      </section>
      <section className="iv-box" id="notif" aria-labelledby="h-notif">
        <div className="iv-box__head">
          <h2 className="iv-box__title" id="h-notif">
            {say('bo.acc.notifications')}
          </h2>
        </div>
        {settings ? (
          <NotificationTable
            initial={settings}
            setChannel={setChannel}
            texts={{
              caption: say('bo.acc.table'),
              captionBody: say('bo.acc.table.body'),
              category: say('bo.acc.col.category'),
              inApp: say('bo.acc.inapp'),
              email: say('bo.acc.byemail'),
              inAppLower: say('bo.acc.inapp.lower'),
              emailLower: say('bo.acc.byemail.lower'),
              box: say('bo.acc.box'),
              categories,
              saved: say('bo.acc.saved'),
              said: {
                emailOff: say('bo.acc.saved.email.off'),
                emailOn: say('bo.acc.saved.email.on'),
                inAppOff: say('bo.acc.saved.inapp.off'),
                inAppOn: say('bo.acc.saved.inapp.on'),
              },
              notSaved: say('bo.acc.not.saved'),
              notSavedBody: say('bo.acc.not.saved.body'),
            }}
            locale={locale}
          />
        ) : (
          <StatusBanner tone="error" locale={locale}>
            {say('bo.acc.unreadable')}
          </StatusBanner>
        )}
        <p className="bo-sub bo-acc-after">
          {say('bo.acc.mailbox.before')}{' '}
          <NextLink className="iv-link" href="/notifications">
            {say('bo.acc.mailbox.link')}
          </NextLink>
          {say('bo.acc.mailbox.after')}
        </p>
      </section>
    </div>
  )
  return (
    <PageColumns
      sections={{
        label: say('bo.acc.sections'),
        links: SECTIONS.map((s, i) => ({
          key: s.key,
          href: `#${s.key}`,
          label: say(s.label),
          current: i === 0,
        })),
      }}
      main={main}
    />
  )
}
