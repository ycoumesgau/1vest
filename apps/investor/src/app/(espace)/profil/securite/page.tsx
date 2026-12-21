import { type MessageKey, t } from '@1vest/i18n'
import { biometricOnServer } from '@1vest/portal/native/server'
import { appearance } from '@1vest/portal/server'
import { PageColumns } from '@1vest/ui'
import { EraseBox } from '@/components/account-erase-box'
import { Devices, Notifications, Settings } from '@/components/security'
import { PushOffNote, ThisDevice } from '@/components/this-device'
import { onBiometric, onEachBiometric } from '@/lib/biometric'
import { api, holderId, NOTIFICATION_CATEGORIES } from '@/lib/core'
import { deviceRows } from '@/lib/devices'
import { sayer } from '@/lib/text'
import { saveSetting, setNotification, signOutDevice, signOutOthers } from './actions'

/**
 * INV-103 « Sécurité et préférences » (D1 v219 `SecuritePreferences`, `MSecuritePreferences`;
 * v224 `SecuritePreferencesDemo`), from INV-100 « Profil »: the devices signed in to the account,
 * what is sent beside the bell, the language, the theme and the portfolio's view. Face ID is set
 * in the app, on the phone: the web says so. Last of the side column, « Supprimer mon compte »
 * (#1105, D1 suite v39 and v42).
 */
export default async function SecurityPage() {
  const x = await sayer()
  const holder = await holderId()
  const [devices, notifications, preferences, owner, theme, erasure] = await Promise.all([
    api.sessions(),
    api.notificationSettings(),
    api.preferences(),
    holder ? api.holder(holder) : null,
    appearance('investor'),
    api.erasure(),
  ])
  // In the Android app the note names the fingerprint or the face, not Face ID (#375).
  const biometric = await biometricOnServer()
  const g = owner?.person?.civility === 'Mme' ? 'f' : 'm'
  const demo = devices?.demoProfile ?? preferences?.demoProfile ?? false
  const rows = NOTIFICATION_CATEGORIES.map((category) => {
    const set = notifications?.find((n) => n.category === category)
    return {
      category,
      name: x.say(`inv.sec.notif.${category}` as MessageKey),
      body: x.say(`inv.sec.notif.${category}.body` as MessageKey),
      email: set?.email ?? category === 'security',
      push: set?.push ?? category === 'security',
      locked: set?.locked ?? category === 'security',
    }
  })

  // A text for an iPhone and for an Android phone (D1 v253 draws the iPhone's).
  const phones = (key: string) => ({
    faceid: x.say(key as MessageKey),
    android: x.say(`${key}.android` as MessageKey),
  })
  return (
    <PageColumns
      sideWidth="320px"
      stay
      main={
        <div className="inv-stack inv-gap24">
          <ThisDevice
            texts={{
              title: x.say('inv.sec.here'),
              faceId: onEachBiometric('inv.sec.here.faceid', (key) => x.say(key)),
              help: onEachBiometric('inv.sec.here.faceid.help', (key) => x.say(key)),
              none: x.say('inv.sec.here.none'),
              notifications: {
                label: phones('inv.sec.here.notif'),
                on: phones('inv.sec.here.notif.on'),
                off: phones('inv.sec.here.notif.off'),
                denied: phones('inv.sec.here.notif.denied'),
                settings: phones('inv.sec.here.notif.settings'),
              },
            }}
          />
          {devices && (
            <Devices
              rows={deviceRows(devices.sessions, x, g)}
              demo={demo}
              texts={{
                title: x.say('inv.sec.devices'),
                this: x.say('inv.sec.this'),
                signout: x.say('inv.sec.signout'),
                signoutLabel: x.say('inv.sec.signout.label'),
                note: x.say(demo ? 'inv.sec.demo' : 'inv.sec.unknown'),
                others: x.say('inv.sec.others'),
                done: x.say('inv.sec.others.done'),
                failed: x.say('inv.sec.failed'),
                faceId: x.say(onBiometric('inv.sec.faceid.app', biometric)),
              }}
              actions={{ signOut: signOutDevice, signOutOthers }}
              locale={x.l}
            />
          )}
          {notifications && (
            <Notifications
              rows={rows}
              texts={{
                title: x.say('inv.sec.notif'),
                lead: x.say('inv.sec.notif.lead'),
                caption: x.say('inv.sec.notif.caption'),
                category: x.say('inv.sec.notif.category'),
                email: x.say('inv.sec.notif.email'),
                push: x.say('inv.sec.notif.push'),
                emailLabel: x.say('inv.sec.notif.email.label'),
                pushLabel: x.say('inv.sec.notif.push.label'),
                lockedLabel: x.say('inv.sec.notif.locked.label'),
                foot: x.say(`inv.sec.notif.foot.${g}`),
                failed: x.say('inv.sec.notif.failed'),
              }}
              save={setNotification}
              notice={<PushOffNote texts={phones('inv.sec.notif.off')} />}
              locale={x.l}
            />
          )}
        </div>
      }
      side={
        <div className="inv-stack inv-gap24">
          {preferences && (
            <Settings
              initial={{
                locale: x.l,
                // The theme the page wears (this browser's choice, else the account's), so that the
                // control never says another than the one shown.
                appearance: theme ?? 'auto',
                detailedPortfolio: preferences.detailedPortfolio,
              }}
              texts={{
                language: x.say('inv.sec.language'),
                // Each language in its own words, as INV-01's selector writes them.
                french: t('portal.language.fr', 'fr'),
                english: t('portal.language.en', 'en'),
                appearance: x.say('inv.sec.appearance'),
                light: x.say('inv.sec.appearance.light'),
                dark: x.say('inv.sec.appearance.dark'),
                auto: x.say('inv.sec.appearance.auto'),
                appearanceHelp: x.say('inv.sec.appearance.help'),
                portfolio: x.say('inv.sec.portfolio'),
                detailed: x.say('inv.sec.portfolio.detailed'),
                portfolioHelp: x.say('inv.sec.portfolio.help'),
                failed: x.say('inv.sec.setting.failed'),
              }}
              save={saveSetting}
              locale={x.l}
            />
          )}
          {erasure && <EraseBox erasure={erasure} x={x} />}
        </div>
      }
    />
  )
}
