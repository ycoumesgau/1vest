import { Icon } from '@1vest/ui'
import Link from 'next/link'
import type { ReactNode } from 'react'
import { short, type Words } from '../../../../../lib/say'

export const HERE = '/administration/parametres/conformite'
export const AUDIT = '/administration/journal-d-audit'

/**
 * « Modifié le 07/12/2026 par Camille R. (vous). Était « Renforcée ». » (D3 v189 state 1), under a
 * value its history changed; nothing for a change no one made (the seed's first value).
 */
export function Changed({
  change,
  was,
  w,
}: {
  change: { at: string; by: { id: string; name: string | null } | null }
  was: string
  w: Words
}) {
  if (!change.by) return null
  // « Camille R. » carries its own period, which the sentence's ends: « … par Camille R. Était ».
  const name = short(change.by.name)
  return (
    <span className="bo-sub">
      {w.say('bo.params.co.changed', {
        date: w.date(change.at),
        name:
          change.by.id === w.me?.user.id
            ? w.say('bo.params.co.you', { name })
            : name.replace(/\.$/, ''),
        was,
      })}
    </span>
  )
}

/** « Le changement est tracé dans le journal d'audit, avec votre nom. » after a panel's note. */
export function Traced({ lead, w }: { lead: ReactNode; w: Words }) {
  return (
    <p className="iv-note">
      <Icon name="info" />
      <span>
        {lead} {w.say('bo.params.co.traced.lead')}{' '}
        <Link className="iv-link" href={AUDIT}>
          {w.say('bo.params.audit.link')}
        </Link>
        {w.say('bo.params.co.traced.end')}
      </span>
    </p>
  )
}
