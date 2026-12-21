import { AdviserCard, ButtonLink, ContactCard, PageColumns } from '@1vest/ui'
import { DirectOrdersSwitch, IntroductionButton } from '@/components/adviser'
import { AdviserMessages } from '@/components/adviser-messages'
import { api, holderId } from '@/lib/core'
import { subscribedAlone } from '@/lib/direct-orders'
import { writeHref } from '@/lib/file-refused'
import { INVESTOR_RELATIONS } from '@/lib/relations'
import { sayer } from '@/lib/text'
import { askIntroduction, showDirectOrders } from './actions'
import { teamOf } from './team'

/**
 * INV-102 « Mon conseiller » (D1 v219 `MonConseiller`, `MonConseillerDirect`,
 * `MonConseillerAncienneDirecte` and their 390 px frames), from INV-100 « Profil »: her adviser
 * and what the firm sees, or, without one, « Être mis en relation »; a change of adviser goes
 * through 1vest's investor relations. A client who subscribed on her own before joining her firm
 * chooses whether the firm sees those subscriptions (v189).
 */
export default async function AdviserPage() {
  const x = await sayer()
  const holder = await holderId()
  const [owner, alone, messages] = holder
    ? await Promise.all([api.holder(holder), subscribedAlone(), api.adviserMessages(holder)])
    : [null, false, null]
  const adviser = owner?.referent
  const firm = owner?.adviserFirm
  // D1 suite v69 state 2 (#1307): an LP team reads the messages of every entity this adviser
  // follows for it, newest first, each filed with its entity.
  const team =
    owner && owner.type !== 'person' && holder && adviser && firm ? await teamOf(holder) : null
  const teamMessages = team
    ? [
        ...new Map(
          (
            await Promise.all(
              team.entities.map(async (e) =>
                e.id === holder ? (messages ?? []) : ((await api.adviserMessages(e.id)) ?? []),
              ),
            )
          )
            .flat()
            .map((m) => [m.id, m]),
        ).values(),
      ].sort((a, b) => b.createdAt.localeCompare(a.createdAt) || b.id.localeCompare(a.id))
    : null
  // D1 suite v66 2 b (#1258): her messages to the firm that follows her; without an adviser, all
  // of them under « Vos anciens messages » (4 a).
  const current = (teamMessages ?? messages ?? []).filter((m) => firm && m.firm.id === firm.id)
  const former = messages ?? []
  const g = owner?.person?.civility === 'Mme' ? 'f' : 'm'
  const contact = (
    <ContactCard
      plain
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

  if (!adviser || !firm) {
    return (
      <PageColumns
        sideWidth="360px"
        stay
        main={
          <div className="inv-stack inv-gap24">
            <section className="iv-box inv-stack inv-gap12" aria-labelledby="h-none">
              <h2 className="iv-t-headline" id="h-none">
                {x.say('inv.adv.none')}
              </h2>
              <p className="iv-t-subhead inv-flush">{x.say(`inv.adv.none.body.${g}`)}</p>
              <p className="iv-t-subhead inv-flush">
                <b>{x.say('inv.adv.none.have')}</b> {x.say('inv.adv.none.have.body')}
              </p>
              <p className="iv-t-subhead inv-flush">
                <b>{x.say('inv.adv.none.not')}</b> {x.say('inv.adv.none.not.body')}
              </p>
              <IntroductionButton
                texts={{
                  ask: x.say('inv.relation.ask'),
                  sent: x.say('inv.relation.sent'),
                  body: x.say('inv.relation.sent.body'),
                  failed: x.say('inv.relation.failed'),
                }}
                ask={askIntroduction.bind(null, undefined)}
                locale={x.l}
              />
            </section>
            <AdviserMessages messages={former} adviser={null} x={x} />
          </div>
        }
        side={
          <section className="iv-box inv-stack inv-gap16" aria-labelledby="h-question">
            <h2 className="iv-t-headline" id="h-question">
              {x.say('inv.adv.question')}
            </h2>
            <p className="iv-t-subhead inv-flush">{x.say('inv.adv.question.body')}</p>
            {contact}
          </section>
        }
      />
    )
  }

  // « Écrire » opens « Écrire à mon conseiller » (D1 suite v66 2 b, #1258), for an entity « Au nom
  // de » it (3 c); else the address the adviser shows.
  const form = writeHref(owner)
  const writable = form !== null
  // She subscribed on her own before her firm: her switch (D1 v219 `MonConseillerAncienneDirecte`).
  const formerDirect = alone

  return (
    <PageColumns
      sideWidth="360px"
      stay
      main={
        <div className="inv-stack inv-gap24">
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
              // « Appeler » when the adviser shows a number (PAR-80 « Coordonnées vues par vos
              // clients »); the address is the one they chose to show, else their sign-in one.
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
          {writable && (
            <p className="iv-t-footnote iv-muted inv-flush">
              {x.say('inv.adv.msg.side', { name: adviser.name })}
            </p>
          )}
          <AdviserMessages
            messages={current}
            adviser={{ name: adviser.name, firm: firm.name }}
            team={team !== null}
            write={form ?? undefined}
            x={x}
          />
          <section
            className={`iv-box inv-stack ${formerDirect ? 'inv-gap16' : 'inv-gap8'}`}
            aria-labelledby="h-sees"
          >
            <h2 className="iv-t-headline" id="h-sees">
              {x.say('inv.adv.sees')}
            </h2>
            {formerDirect ? (
              <>
                <p className="iv-t-subhead inv-flush">
                  {x.say(owner?.adviserSince ? 'inv.adv.since' : 'inv.adv.since.nodate', {
                    adviser: adviser.name,
                    firm: firm.name,
                    date: owner?.adviserSince ? x.day(owner.adviserSince) : '',
                  })}{' '}
                  {x.say('inv.adv.sees.firm')}
                </p>
                <DirectOrdersSwitch
                  shown={owner?.directOrdersShown ?? false}
                  texts={{
                    label: x.say(`inv.adv.switch.${g}`),
                    help: x.say('inv.adv.switch.help'),
                    on: x.say(`inv.adv.switch.on.${g}`),
                    off: x.say(`inv.adv.switch.off.${g}`),
                    failed: x.say('inv.adv.switch.failed'),
                  }}
                  save={showDirectOrders.bind(null, holder ?? '')}
                  locale={x.l}
                />
              </>
            ) : (
              <p className="iv-t-subhead inv-flush">
                {x.say('inv.adv.sees.body', { firm: firm.name })}
              </p>
            )}
          </section>
        </div>
      }
      side={
        <section className="iv-box inv-stack inv-gap16" aria-labelledby="h-change">
          <h2 className="iv-t-headline" id="h-change">
            {x.say('inv.adv.change')}
          </h2>
          <p className="iv-t-subhead inv-flush">{x.say('inv.adv.change.body')}</p>
          {contact}
        </section>
      }
    />
  )
}
