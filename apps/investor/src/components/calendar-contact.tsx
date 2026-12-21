import { AdviserCard, ButtonLink, ContactCard } from '@1vest/ui'
import type { Holder } from '@/lib/core'
import { writeHref } from '@/lib/file-refused'
import { INVESTOR_RELATIONS } from '@/lib/relations'
import type { Texts } from '@/lib/text'

/**
 * Who to ask, beside INV-27 and INV-25 (D1 `Calendrier`, `Echeance`): her adviser with « Écrire »
 * and « Appeler » (the address and number they show, as INV-102 does), else, for a team or a
 * client without one, 1vest's investor relations (`CalendrierInstit`, `EcheanceAppel`).
 */
export function CalendarContact({ owner, x }: { owner: Holder | null; x: Texts }) {
  const adviser = owner?.referent
  const firm = owner?.adviserFirm
  // « Écrire » opens « Écrire à mon conseiller » (D1 suite v66 2 b, #1258), for an entity « Au nom
  // de » it (3 c); else the address the adviser shows.
  const form = writeHref(owner)
  const writable = form !== null
  if (!adviser || !firm)
    return (
      <ContactCard
        contact={{
          name: x.say('inv.ir.name'),
          role: x.say('inv.ir.role'),
          email: INVESTOR_RELATIONS.email,
          phone: INVESTOR_RELATIONS.phone,
          tel: INVESTOR_RELATIONS.tel,
        }}
        locale={x.l}
      />
    )
  return (
    <AdviserCard
      name={adviser.name}
      title={
        firm.city
          ? x.say('inv.adviser.title.city', { city: firm.city })
          : x.say('inv.adviser.title')
      }
      firm={firm.name}
      color={firm.color ?? undefined}
      actions={
        writable || adviser.email || adviser.phone ? (
          <>
            {(writable || adviser.email) && (
              <ButtonLink
                href={form ?? `mailto:${adviser.email}`}
                variant="secondary"
                size="sm"
                icon="mail"
              >
                {x.say('inv.adv.write')}
              </ButtonLink>
            )}
            {adviser.phone && (
              <ButtonLink
                href={`tel:${adviser.phone.replace(/[ .]/g, '')}`}
                variant="secondary"
                size="sm"
                icon="call"
              >
                {x.say('inv.adv.call')}
              </ButtonLink>
            )}
          </>
        ) : undefined
      }
      locale={x.l}
    />
  )
}
