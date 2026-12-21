import type { MessageKey } from '@1vest/i18n'
import { AdviserCard, ButtonLink, PageColumns } from '@1vest/ui'
import { redirect } from 'next/navigation'
import { api, holderId } from '@/lib/core'
import { IN_PROGRESS } from '@/lib/orders'
import { sayer } from '@/lib/text'
import { prepareAttachment } from '../../aide/actions'
import { teamOf } from '../team'
import { sendForEntity, sendToAdviser } from './actions'
import { subjectOf, textsOf } from './texts'
import { WriteForm } from './write-form'

/**
 * « Écrire à mon conseiller » (D1 suite v66 `EcrireConseiller`, `EcrireConseillerEtats`,
 * `MEcrireConseiller`; #1258), from INV-102 and the sentences that send her to her adviser: INV-105's
 * form addressed to her adviser, one way, the button naming them. Beside, the adviser's card with
 * « Appeler » only. Without an adviser the page does not exist: back to « Mon conseiller ». An LP
 * team writes « Au nom de » one of the entities this adviser follows (3 c), the one it came from
 * (`?entite=`) chosen first. A retail client who represents a company her adviser follows writes
 * « Au nom de » herself or the company (D1 suite v69 3 a): herself from « Mon conseiller », the
 * company from the company (`?entite=`); its message is filed with it (#1307).
 */
export default async function WriteToAdviserPage({
  searchParams,
}: {
  searchParams: Promise<Record<string, string | string[] | undefined>>
}) {
  const x = await sayer()
  const asked = await searchParams
  // Her own page when she has one, unless she came from an entity's section (`?entite=`).
  const own = await holderId()
  const ownHolder = own ? await api.holder(own) : null
  const entity = typeof asked.entite === 'string' ? asked.entite : null
  // D1 suite v69 3 a: her companies, beside her own name, when she is a retail client.
  const companies = ownHolder?.type === 'person' ? (ownHolder.writesFor ?? []) : []
  const represents =
    companies.length > 0 && (!entity || companies.some((c) => c.holderId === entity))
  const team = !represents && (entity || ownHolder?.type !== 'person') ? await teamOf(entity) : null
  const holder = team ? team.origin : own
  const owner = team ? await api.holder(team.origin) : ownHolder
  const adviser = owner?.referent
  const firm = owner?.adviserFirm
  if (
    !holder ||
    !owner ||
    (entity && !team && !represents) ||
    (!team && owner.type !== 'person') ||
    !adviser ||
    !firm
  )
    redirect('/profil/conseiller')

  const subject = subjectOf(asked.sujet)
  const self = represents && ownHolder ? ownHolder : null
  const onBehalf = self
    ? [
        {
          id: self.id,
          name: x.say('inv.em.self', {
            name: self.person ? `${self.person.firstNames} ${self.person.lastName}` : '',
          }),
          description: x.say('inv.em.self.desc'),
          self: true,
        },
        ...companies.map((c) => ({
          id: c.holderId,
          name: c.name,
          description: x.say('inv.em.company.desc', { role: x.say(officeOf(c.legalForm)) }),
        })),
      ]
    : team?.entities
  const mine = new Set(
    self
      ? [self.id, ...companies.map((c) => c.holderId)]
      : team
        ? team.entities.map((e) => e.id)
        : [holder],
  )
  // D1 v66 1 a: her subscriptions in progress, with or without this adviser; 3 c: each entity's.
  const subscriptions = (await api.subscriptions()).filter(
    (s) => s.holderId !== null && mine.has(s.holderId) && IN_PROGRESS.includes(s.status),
  )
  const entries = subscriptions.map((s) => ({
    ...((team || self) && s.holderId ? { for: s.holderId } : {}),
    value: s.id,
    label: s.shareClass?.code
      ? x.say('inv.adv.msg.about.entry', {
          fund: s.fund?.name ?? s.reference,
          code: s.shareClass.code,
        })
      : (s.fund?.name ?? s.reference),
    meta: x.say(s.signedAt ? 'inv.adv.msg.about.signed' : 'inv.adv.msg.about.prepared', {
      status: x.say(`status.investor.${s.status}` as MessageKey),
      date: x.day(s.signedAt ?? s.createdAt),
    }),
  }))
  const chosen =
    subject === 'subscription' && typeof asked.souscription === 'string'
      ? entries.find((e) => e.value === asked.souscription && (!team || e.for === team.origin))
          ?.value
      : undefined

  return (
    <PageColumns
      sideWidth="360px"
      stay
      main={
        <>
          <WriteForm
            texts={textsOf(
              x,
              {
                name: adviser.name,
                firm: firm.name,
                team: Boolean(team),
                only: team?.entities.length === 1 ? team.entities[0]?.name : undefined,
              },
              x.day(new Date()),
            )}
            about={{
              subscription: {
                label: x.say('inv.adv.msg.about'),
                help: x.say(team ? 'inv.adv.msg.about.help.entity' : 'inv.adv.msg.about.help', {
                  name: adviser.name,
                }),
                placeholder: x.say('inv.adv.msg.about.placeholder'),
                gone: x.say('inv.adv.msg.about.gone'),
                required: x.say('inv.adv.msg.about.required'),
                needed: true,
                select: true,
                entries,
              },
            }}
            subject={subject}
            aboutOnArrival={chosen}
            prepare={prepareAttachment}
            onBehalf={onBehalf}
            onBehalfOnArrival={self ? (entity ?? self.id) : team?.origin}
            send={
              onBehalf
                ? sendForEntity.bind(
                    null,
                    onBehalf.map((e) => e.id),
                  )
                : sendToAdviser.bind(null, holder)
            }
            locale={x.l}
            adviser={adviser.name}
            adviserId={adviser.id}
            recipient={firm.name}
            aboutApart
          />
          <p className="iv-t-caption iv-muted">
            {x.say('inv.adv.msg.demo', { name: adviser.name })}
          </p>
        </>
      }
      side={
        <section className="inv-stack inv-gap8">
          <AdviserCard
            label={x.say('inv.adv.band')}
            name={adviser.name}
            title={
              firm.city
                ? x.say('inv.adviser.title.city', { city: firm.city })
                : x.say('inv.adviser.title')
            }
            firm={firm.name}
            color={firm.color ?? undefined}
            actions={
              // No « Écrire » here: she is on the form (D1 v66 1 a).
              adviser.phone ? (
                <ButtonLink
                  href={`tel:${adviser.phone.replace(/[ .]/g, '')}`}
                  variant="secondary"
                  size="sm"
                  icon="call"
                >
                  {x.say('inv.adv.call')}
                </ButtonLink>
              ) : undefined
            }
            locale={x.l}
          />
          <p className="iv-t-footnote iv-muted inv-flush">
            {x.say('inv.adv.msg.side', { name: adviser.name })}
          </p>
        </section>
      }
    />
  )
}

/** « au titre de la présidence »: a company's representative's office, by its form, ungendered. */
function officeOf(legalForm: string | null) {
  const form = (legalForm ?? '').toUpperCase()
  return /\bSAS/.test(form) || form === 'SA'
    ? ('inv.em.role.president' as const)
    : /SARL|EURL|SCI|SC\b/.test(form)
      ? ('inv.em.role.manager' as const)
      : ('inv.em.role.legal' as const)
}
