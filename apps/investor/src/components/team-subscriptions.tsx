import { SubscriptionCards } from '@1vest/ui'
import type { ReactNode } from 'react'
import type { Subscription } from '@/lib/core'
import type { Texts } from '@/lib/text'
import {
  indexOf,
  phasePath,
  phasesOf,
  readTunnel,
  readVehicle,
  type Tunnel,
  type Vehicle,
  whoActsOf,
} from '@/lib/tunnel'
import { TeamSubscriptionCard } from './team-subscription-card'

/** The statuses after which an institutional order has nothing left to do in its tunnel. */
const ENDED = new Set(['commitment_confirmed', 'units_issued', 'rejected', 'cancelled'])

/**
 * « Souscriptions en cours » on an LP team's home (D1 v236 `AccueilInstit`, PRD 9.2), the whole
 * width: one SubscriptionCard per institutional order the session reads whose tunnel still has a
 * phase in progress, with the phase and who must act. D1 v270 `AccueilInstitCarteEtats` (#723
 * points 5 to 7, v271 point 11): « Reprendre » when the phase waits for the reader; « Ouvrir »
 * (secondary) to INV-60 in reading (`VehiculeLecture`) when a colleague chooses; no button while
 * the sales contact has not sent the file; « Signature impossible » once 1vest refused the
 * entity's file (#1009). A card is shown only when its button leads to a built
 * screen (the later phases come with steps 3c to 3e), or for the sales contact's state. Before the
 * entity is chosen, the card names the group, with the group's icon, when the order's entities are
 * the session's group's. Nothing when there is none: the section is absent, as the frame has no
 * empty state.
 */
export async function TeamSubscriptions({
  subs,
  group,
  x,
  empty = null,
}: {
  subs: Subscription[]
  group: { name: string; holders: string[] } | null
  x: Texts
  /** What stands in its place when no card is shown (a retail home's own section). */
  empty?: ReactNode
}) {
  const open = subs.filter((s) => s.channel === 'institutional' && !ENDED.has(s.status))
  const read = await Promise.all(open.map((s) => readTunnel(s.id).catch(() => null)))
  const cards = (
    await Promise.all(
      read.map(async (t) => {
        if (!t?.current) return null
        // INV-60's entities, while the entity is to choose: the group's name, and whether the
        // step has anything to read.
        const { entity, ours, vehicle } = await entityOf(t, group, x)
        const button = buttonOf(t, vehicle)
        if (button === null) return null
        return { t, button, entity, group: ours }
      }),
    )
  ).filter((c) => c !== null)
  if (cards.length === 0) return empty
  return (
    <section className="inv-stack inv-wide" aria-labelledby="h-sous-instit">
      <h3 className="iv-t-title-3" id="h-sous-instit">
        {x.say('inv.home.ongoing')}
      </h3>
      <SubscriptionCards locale={x.l}>
        {cards.map(({ t, button, entity, group: named }) => {
          const current = t.current ?? 'vehicle'
          const who = whoActsOf(t, x) ?? { who: 'onevest' as const, children: '' }
          return (
            <TeamSubscriptionCard
              key={t.subscriptionId}
              fund={t.fund.name}
              entity={entity}
              group={named}
              phases={phasesOf(t, x)}
              at={indexOf(current)}
              // The line as drawn on the card: who and what, no date, a named person with the
              // person icon, not an avatar (v270, #721 point 18).
              who={{ who: who.who, children: who.children, plain: true }}
              resume={button.href ? { href: button.href } : undefined}
              open={button.open}
              stopped={
                button.stopped
                  ? {
                      label: x.say('inv.lp.sign.impossible'),
                      reason: x.say('inv.lp.sign.impossible.reason'),
                    }
                  : undefined
              }
              locale={x.l}
            />
          )
        })}
      </SubscriptionCards>
    </section>
  )
}

/**
 * The card's button, or null when the card is not shown: « Reprendre » to a built phase that
 * waits for the reader; « Ouvrir » to INV-60 in reading when a colleague chooses and the step has
 * entities to read (else it sends the reader home); none for the sales contact's state, the file
 * not sent yet (v270: nothing to open before it is).
 */
export function buttonOf(
  t: Tunnel,
  vehicle: Vehicle | null,
): { href?: string; open: boolean; stopped?: boolean } | null {
  const e = t.expected
  const current = t.current
  if (!current) return null
  // The entity's file refused (D1 (suite) v19 `SignaturesEntiteRefuse`, « Ailleurs »; #1009):
  // « Signature impossible », and « Ouvrir » to the phase that says why.
  // `core` serves it at the signatures phase only; the link goes there whatever it says.
  if (e.party === 'none' && e.suspended === 'file_rejected') {
    const signatures = phasePath(t.subscriptionId, 'signatures')
    return { ...(signatures ? { href: signatures } : {}), open: true, stopped: true }
  }
  if (e.party === 'none') return null
  const href = phasePath(t.subscriptionId, current)
  if (e.party === 'onevest')
    return current === 'vehicle' && e.team === 'sales' && t.contact?.name ? { open: false } : null
  if (!href) return null
  if (e.party === 'you') return { href, open: false }
  // INV-60 reads only with someone named to choose and entities to show; else it sends home.
  return current === 'vehicle' && e.names.length > 0 && (vehicle?.entities.length ?? 0) > 0
    ? { href, open: true }
    : null
}

/**
 * The entity an LP order names, as the home's card and INV-33 word it: the chosen entity; before
 * it is chosen, « Groupe Montclar, entité à choisir » when INV-60's entities are the session's
 * group's (`ours`); else nothing. INV-60 is read only while the entity is to choose; `vehicle` is
 * what it read, for the card's button.
 */
export async function entityOf(
  t: Tunnel,
  group: { name: string; holders: string[] } | null,
  x: Texts,
): Promise<{ entity: string; ours: boolean; vehicle: Vehicle | null }> {
  const vehicle =
    t.current === 'vehicle' ? await readVehicle(t.subscriptionId).catch(() => null) : null
  const ours =
    !t.entity &&
    group !== null &&
    (vehicle?.entities.some((e) => group.holders.includes(e.holderId)) ?? false)
  const entity = t.entity
    ? t.entity.name
    : ours && group
      ? x.say('inv.tunnel.group.to_choose', { group: group.name })
      : ''
  return { entity, ours, vehicle }
}
