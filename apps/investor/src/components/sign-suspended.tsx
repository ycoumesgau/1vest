import { ButtonLink, StatusBanner } from '@1vest/ui'
import NextLink from 'next/link'
import type { signSuspended } from '@/lib/sign-suspended'
import type { Texts } from '@/lib/text'

/** Where « Faire la mise à jour » leads (D1 `MiseAJour`). */
const UPDATE = '/profil/dossier/mise-a-jour'

/**
 * « La signature est suspendue » (D1 suite v10 `SignatureRestreinte`, #897), in « 2. Signez »
 * and under « À signer » on the tracking: the update to make, by its date, with its way.
 */
export function SignSuspended({
  state,
  x,
}: {
  state: NonNullable<ReturnType<typeof signSuspended>>
  x: Texts
}) {
  return (
    <div className="inv-stack inv-gap8">
      <StatusBanner
        tone="warning"
        icon="lock"
        title={x.say('inv.sign.suspended.title')}
        locale={x.l}
      >
        {state.dueBy
          ? x.say('inv.sign.suspended.late', { date: x.day(state.dueBy) })
          : x.say('inv.sign.suspended.late.undated')}
      </StatusBanner>
      {/* `core` takes the update from the holder in person alone (#897). */}
      {state.updates && (
        <ButtonLink as={NextLink} href={UPDATE} block>
          {x.say('inv.sign.suspended.go')}
        </ButtonLink>
      )}
      <p className="iv-t-caption iv-muted">{x.say('inv.sign.suspended.late.caption')}</p>
    </div>
  )
}
