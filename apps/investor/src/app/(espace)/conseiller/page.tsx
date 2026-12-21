import { PageHead } from '@1vest/portal/client'
import {
  AdviserCard,
  ButtonLink,
  Icon,
  type IconName,
  Outcome,
  PageColumns,
  StatusBanner,
} from '@1vest/ui'
import NextLink from 'next/link'
import { redirect } from 'next/navigation'
import type { ReactNode } from 'react'
import { IntroductionButton } from '@/components/adviser'
import { InvitationAnswer } from '@/components/firm-invitation'
import { type AdviserRequest, api, type FirmInvitation, holderId } from '@/lib/core'
import { subscribedAlone } from '@/lib/direct-orders'
import {
  adviserGender,
  ofFirmKey,
  paragraphs,
  partnerKey,
  shownInvitation,
} from '@/lib/firm-invitation'
import type { Texts } from '@/lib/text'
import { sayer } from '@/lib/text'
import { answerInvitation, askAnotherAdviser } from './actions'
import './conseiller.css'

/**
 * INV-03 « Un conseiller vous invite » (#253; D1 v236 `InvitationCabinet`, `MInvitationCabinet`,
 * `InvitationCabinetEtats`): the invitation of the firm 1vest proposed to a client who asked to
 * be put in touch, its message, what accepting changes, and her answer; then how it ended. The
 * notice and the home's banner lead here (`InvitationCabinetArrivee`). With no invitation, her
 * « Mon conseiller ».
 */
export default async function FirmInvitationPage() {
  const x = await sayer()
  const holder = await holderId()
  const [requests, owner, alone] = await Promise.all([
    api.adviserRequests(),
    holder ? api.holder(holder) : null,
    subscribedAlone(),
  ])
  const shown = shownInvitation(requests)
  if (!shown) redirect('/profil/conseiller')
  const { request, invitation } = shown
  const a = adviserGender(invitation)
  const c = owner?.person?.civility === 'Mme' ? 'f' : 'm'
  const adviser = invitation.adviser.name ?? ''
  const firm = invitation.firm.name ?? ''
  const head = (
    <PageHead
      title={x.say(`inv.firminv.title.${a}`)}
      back={{ href: '/', label: x.say('inv.firminv.back') }}
    />
  )
  const card = (label: string) => (
    <AdviserCard
      label={label}
      name={adviser}
      title={
        invitation.firm.city
          ? x.say(`inv.firminv.card.title.city.${a}`, { city: invitation.firm.city })
          : x.say(`inv.firminv.card.title.${a}`)
      }
      firm={firm}
      actions={contactOf(invitation, x)}
      locale={x.l}
    />
  )

  if (invitation.status !== 'pending') {
    return (
      <div className="inv-page inv-stack inv-gap24">
        {head}
        <Answered
          request={request}
          invitation={invitation}
          card={card(x.say(`inv.firminv.card.yours.${a}`))}
          x={x}
        />
      </div>
    )
  }

  const ofFirm = x.say(ofFirmKey(firm), { firm })
  const intro = [
    request.requestedAt
      ? x.say(`inv.firminv.asked.${c}`, { date: x.day(request.requestedAt) })
      : x.say(`inv.firminv.asked.nodate.${c}`),
    invitation.firm.city
      ? x.say('inv.firminv.proposed.city', { adviser, ofFirm, city: invitation.firm.city })
      : x.say('inv.firminv.proposed', { adviser, ofFirm }),
    x.say(`inv.firminv.invites.${a}`),
  ].join(' ')
  const introShort = [
    request.requestedAt
      ? x.say(`inv.firminv.asked.${c}`, { date: x.day(request.requestedAt) })
      : x.say(`inv.firminv.asked.nodate.${c}`),
    x.say('inv.firminv.proposed.short', { adviser }),
    x.say(`inv.firminv.invites.${a}`),
  ].join(' ')
  const changes: [IconName, string, string][] = [
    [
      'person',
      x.say(`inv.firminv.if.adviser.${a}`, { adviser }),
      x.say('inv.firminv.if.adviser.body'),
    ],
    ['signature', x.say(`inv.firminv.if.prepare.${a}`), x.say('inv.firminv.if.prepare.body')],
    ['lock', x.say(`inv.firminv.if.private.${c}`), x.say('inv.firminv.if.private.body')],
    ['home', x.say('inv.firminv.if.space'), x.say('inv.firminv.if.space.body')],
  ]
  const fund = request.fund?.name
  return (
    <div className="inv-page">
      {head}
      <PageColumns
        sideWidth="340px"
        stay
        main={
          <div className="inv-stack inv-gap24">
            <p className="iv-t-body inv-flush inv-wide-only">{intro}</p>
            <p className="iv-t-body inv-flush inv-narrow-only">{introShort}</p>
            {/* At 390 px the adviser comes under the introduction (`MInvitationCabinet`). */}
            <div className="inv-narrow-only">{card(x.say(`inv.firminv.band.${a}`))}</div>
            {invitation.message && (
              <section className="iv-box inv-stack inv-gap12" aria-labelledby="h-msg">
                <div className="iv-hstack inv-firminv-head">
                  <h2 className="iv-t-headline" id="h-msg">
                    {x.say('inv.firminv.message')}
                  </h2>
                  <span className="iv-t-footnote iv-muted">
                    {x.say('inv.firminv.message.at', {
                      date: x.day(invitation.sentAt),
                      time: x.hour(invitation.sentAt),
                    })}
                  </span>
                </div>
                <blockquote className="iv-t-subhead inv-firminv-quote">
                  {paragraphs(invitation.message).map((p) => (
                    <p key={p}>{p}</p>
                  ))}
                </blockquote>
              </section>
            )}
            <InvitationAnswer
              labelledBy="h-if"
              what={
                <>
                  <h2 className="iv-t-headline" id="h-if">
                    {x.say('inv.firminv.if')}
                  </h2>
                  <ul className="inv-firminv-list">
                    {changes.map(([icon, lead, body]) => (
                      <li key={icon} className="iv-hstack inv-firminv-item">
                        <Icon name={icon} />
                        <span className="iv-t-subhead">
                          <b>{lead}</b> {body}
                        </span>
                      </li>
                    ))}
                  </ul>
                </>
              }
              texts={{
                switchLabel: x.say(`inv.adv.switch.${c}`),
                switchHelp: x.say('inv.firminv.switch.help'),
                accept: x.say(`inv.firminv.accept.${a}`),
                decline: x.say('inv.firminv.decline'),
                nothing: x.say('inv.firminv.nothing', { adviser }),
                failed: x.say('inv.firminv.failed'),
              }}
              // She made orders on her own before: she may show them (D1 v189, INV-102's rule).
              withSwitch={alone}
              answer={answerInvitation.bind(null, invitation.id)}
              locale={x.l}
            />
            <p className="iv-t-caption iv-muted inv-flush">{x.say('inv.r12')}</p>
          </div>
        }
        side={
          <div className="inv-stack inv-gap24 inv-wide-only">
            {card(x.say(`inv.firminv.band.${a}`))}
            <section className="iv-box inv-stack inv-gap8" aria-labelledby="h-why">
              <h2 className="iv-t-headline" id="h-why">
                {x.say(`inv.firminv.why.${a}`)}
              </h2>
              <p className="iv-t-subhead inv-flush">
                {fund
                  ? x.say(`inv.firminv.why.fund.${a}`, {
                      ofFund: x.say(ofFirmKey(fund), { firm: fund }),
                    })
                  : x.say(`inv.firminv.why.nofund.${a}`)}{' '}
                {firm && x.say(partnerKey(firm), { firm })}
              </p>
            </section>
          </div>
        }
      />
    </div>
  )
}

/** « Écrire » and « Appeler », as the adviser shows them to clients (PAR-80). */
function contactOf(invitation: FirmInvitation, x: Texts) {
  const { email, phone } = invitation.adviser
  if (!email && !phone) return undefined
  return (
    <>
      {email && (
        <ButtonLink href={`mailto:${email}`} variant="secondary" size="sm" icon="mail">
          {x.say('inv.adv.write')}
        </ButtonLink>
      )}
      {phone && (
        <ButtonLink
          href={`tel:${phone.replace(/[ .]/g, '')}`}
          variant="secondary"
          size="sm"
          icon="call"
        >
          {x.say('inv.adv.call')}
        </ButtonLink>
      )}
    </>
  )
}

/** After her answer, or without one (D1 `InvitationCabinetEtats`). */
function Answered({
  request,
  invitation,
  card,
  x,
}: {
  request: AdviserRequest
  invitation: FirmInvitation
  card: ReactNode
  x: Texts
}) {
  const a = adviserGender(invitation)
  const adviser = invitation.adviser.name ?? ''
  const at = invitation.answeredAt
  const home = (
    <ButtonLink href="/" as={NextLink} variant="tertiary">
      {x.say('inv.firminv.home')}
    </ButtonLink>
  )
  const other = (variant: 'secondary' | 'tertiary') => (
    <IntroductionButton
      texts={{
        ask: x.say('inv.firminv.other'),
        sent: x.say('inv.relation.sent'),
        body: x.say('inv.relation.sent.body'),
        failed: x.say('inv.relation.failed'),
      }}
      ask={askAnotherAdviser.bind(null, request.id, request.to)}
      variant={variant}
      locale={x.l}
    />
  )
  if (invitation.status === 'accepted') {
    // Its last class marks the accepted state alone: the guide's J4 reads its way on from it.
    return (
      <section className="iv-box inv-stack inv-gap16 inv-firminv-state inv-firminv-accepted">
        <Outcome state="resolved" title={x.say(`inv.firminv.accepted.${a}`, { adviser })}>
          {at && x.say(`inv.firminv.accepted.body.${a}`, { date: x.day(at), time: x.hour(at) })}
        </Outcome>
        {card}
        <div>
          <ButtonLink href="/" as={NextLink} variant="primary">
            {x.say('inv.firminv.home')}
          </ButtonLink>
        </div>
      </section>
    )
  }
  if (invitation.status === 'declined') {
    return (
      <section className="iv-box inv-stack inv-gap16 inv-firminv-state">
        <StatusBanner tone="info" title={x.say('inv.firminv.declined')} wide locale={x.l}>
          {x.say('inv.firminv.declined.body', { date: at ? x.day(at) : '', adviser })}
        </StatusBanner>
        <p className="iv-t-subhead inv-flush">{x.say('inv.firminv.declined.other')}</p>
        <div className="iv-hstack inv-gap12">
          {other('secondary')}
          {home}
        </div>
      </section>
    )
  }
  if (invitation.status === 'expired') {
    return (
      <section className="iv-box inv-stack inv-gap16 inv-firminv-state">
        <StatusBanner tone="warning" title={x.say('inv.firminv.expired')} wide locale={x.l}>
          {x.say('inv.firminv.expired.body', { adviser })}
        </StatusBanner>
        <div className="iv-hstack inv-gap12">
          {invitation.adviser.email && (
            <ButtonLink href={`mailto:${invitation.adviser.email}`} variant="secondary" icon="mail">
              {x.say('inv.firminv.expired.write')}
            </ButtonLink>
          )}
          {other('tertiary')}
        </div>
      </section>
    )
  }
  return (
    <section className="iv-box inv-stack inv-gap16 inv-firminv-state">
      <StatusBanner tone="info" title={x.say('inv.firminv.revoked')} wide locale={x.l}>
        {x.say('inv.firminv.revoked.body', { adviser })}
      </StatusBanner>
      <div className="iv-hstack inv-gap12">
        {other('secondary')}
        {home}
      </div>
    </section>
  )
}
