'use client'

import { openPhoneSettings, useShellDevice } from '@1vest/portal/native'
import { Button, Note, Switch } from '@1vest/ui'
import { useId } from 'react'

type ByPhone = { faceid: string; android: string }

/**
 * INV-103 « Sur cet appareil », in the app only (D1 `MSecuritePreferences`, v253
 * `MSecuriteAppareilEtats`, #1265): Face ID and the notifications on this phone, as the shell
 * says them, turned on or off by the shell (`settings`). Turning Face ID off asks Face ID first,
 * and a refusal leaves the switch as it was; turning the notifications on asks the phone. Without
 * Face ID nor a fingerprint, the note that a code comes by e-mail instead; notifications refused
 * by the phone, the switch is off and disabled, with « Ouvrir les réglages ». Nothing on the web.
 * The secret the shell draws when Face ID is turned on reaches `core` through the layout's
 * `ShellSignedIn onDevice` (`(espace)/layout.tsx`): this section stays under a layout that mounts it.
 */
export function ThisDevice({
  texts,
}: {
  texts: {
    title: string
    faceId: ByPhone
    help: ByPhone
    /** D1 v253: a phone with neither Face ID nor a fingerprint. */
    none: string
    notifications: { label: ByPhone; on: ByPhone; off: ByPhone; denied: ByPhone; settings: ByPhone }
  }
}) {
  const { device, pending, change } = useShellDevice()
  const id = useId()
  if (!device) return null
  const which = device.platform === 'android' ? 'android' : 'faceid'
  const n = texts.notifications
  const denied = device.notifications === 'denied'
  return (
    <section className="inv-stack inv-gap12" aria-labelledby={`${id}-h`}>
      <h2 className="iv-t-title-3" id={`${id}-h`}>
        {texts.title}
      </h2>
      {device.faceId === 'unavailable' ? (
        <Note icon="lock">{texts.none}</Note>
      ) : (
        <div className="inv-stack inv-gap4">
          <Switch
            label={texts.faceId[which]}
            className="inv-switch-wide"
            checked={device.faceId === 'on'}
            disabled={pending}
            aria-describedby={`${id}-d`}
            onChange={(event) => change({ faceId: event.currentTarget.checked })}
          />
          <p className="iv-t-footnote iv-muted inv-flush" id={`${id}-d`}>
            {texts.help[which]}
          </p>
        </div>
      )}
      <div className="inv-stack inv-gap4">
        <Switch
          label={n.label[which]}
          className="inv-switch-wide"
          checked={device.notifications === 'on'}
          disabled={pending || denied}
          aria-describedby={`${id}-n`}
          onChange={(event) => change({ notifications: event.currentTarget.checked })}
        />
        <p className="iv-t-footnote iv-muted inv-flush" id={`${id}-n`}>
          {(denied ? n.denied : device.notifications === 'on' ? n.on : n.off)[which]}
        </p>
        {denied && (
          <div>
            <Button variant="tertiary" size="sm" onClick={() => openPhoneSettings()}>
              {n.settings[which]}
            </Button>
          </div>
        )}
      </div>
    </section>
  )
}

/**
 * The note atop « Notifications » when this phone receives none (D1 v253): what is ticked under
 * « Sur le téléphone » still holds for the account's other phones. Nothing on the web.
 */
export function PushOffNote({ texts }: { texts: ByPhone }) {
  const { device } = useShellDevice()
  if (!device || device.notifications === 'on') return null
  return <Note>{texts[device.platform === 'android' ? 'android' : 'faceid']}</Note>
}
