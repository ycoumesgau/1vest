import { type Locale, type MessageKey, t } from '@1vest/i18n'
import { PageCrumb, PageTitle } from '@1vest/portal/client'
import { Avatar, Badge, type BadgeTone, Note, PageColumns, StatusTimeline } from '@1vest/ui'
import { notFound } from 'next/navigation'
import { RelationFollowUp, RelationInvite } from '../../../../../components/relation'
import { partner } from '../../../../../lib/core'
import { clock, day, say, when } from '../../../../../lib/format'
import {
  proposedMessage,
  type RelationState,
  relationState,
  relationSteps,
} from '../../../../../lib/relation'
import { session } from '../../../../../lib/session'
import { actOnInvitation, inviteFromRequest } from '../actions'

const TONE: Record<RelationState, BadgeTone> = {
  to_invite: 'info',
  invited: 'warning',
  accepted: 'success',
  declined: 'neutral',
  expired: 'warning',
}

/** The badge under her name: « À inviter », « Invitée, en attente de sa réponse »… */
function statusLabel(state: RelationState, female: boolean, locale: Locale) {
  const key = `partner.relation.status.${state}`
  const gendered = state === 'invited' || state === 'accepted'
  return t((gendered && !female ? `${key}.m` : key) as MessageKey, locale)
}

/**
 * PAR-20-relation (D2 v123): a person 1vest proposes to the firm (« Être mis en relation »).
 * Before she accepts, the firm reads her name and e-mail address only (#253); its adviser
 * invites her, then follows her answer here.
 */
export default async function RelationPage({ params }: { params: Promise<{ id: string }> }) {
  const { id } = await params
  const { me, locale } = await session()
  const request = await partner.adviserRequest(id)
  if (!request?.person) notFound()
  const { person } = request
  const name = `${person.firstNames} ${person.lastName}`
  const female = person.civility === 'Mme'
  const g = (key: string) => (female ? key : `${key}.m`) as MessageKey
  const state = relationState(request)
  const adviser = request.adviser
  const adviserName = adviser?.name ?? (adviser?.id === me.user.id ? me.user.displayName : '')
  const adviserLabel = adviser
    ? adviser.id === me.user.id
      ? say('partner.relation.you', locale, { name: adviserName })
      : adviserName
    : ''
  const firm = me.firms[0]?.name ?? ''
  const answered = request.invitation?.answeredAt
  const main =
    state === 'to_invite' ? (
      <RelationInvite
        action={inviteFromRequest}
        requestId={request.id}
        name={name}
        female={female}
        email={person.email}
        referent={{ id: adviser?.id ?? me.user.id, label: adviserLabel }}
        message={proposedMessage(person, adviserName || me.user.displayName, firm, locale)}
        locale={locale}
      />
    ) : (
      <RelationFollowUp
        act={actOnInvitation}
        state={state}
        requestId={request.id}
        invitationId={request.invitation?.id ?? null}
        holderId={request.holderId ?? ''}
        name={name}
        female={female}
        email={person.email}
        answeredAt={
          answered ? { date: day(answered, locale), time: clock(answered, locale) } : null
        }
        locale={locale}
      />
    )
  const side = (
    <>
      <section className="iv-box iv-vstack">
        <div className="iv-box__head">
          <h2 className="iv-box__title">{t('partner.relation.request', locale)}</h2>
        </div>
        <StatusTimeline flat steps={relationSteps(request, state, locale)} locale={locale} />
        {request.proposalMessage && (
          <div className="iv-vstack">
            <p className="iv-t-footnote iv-muted">{t('partner.relation.onevest_wrote', locale)}</p>
            <p className="iv-t-body">
              {say('partner.relation.quoted', locale, { text: request.proposalMessage })}
            </p>
          </div>
        )}
      </section>
      {state === 'to_invite' && (
        <section className="iv-box">
          <div className="iv-box__head">
            <h2 className="iv-box__title">{t('partner.relation.next', locale)}</h2>
          </div>
          <div className="iv-vstack">
            <Note icon="check-circle">{t(g('partner.relation.next.accept'), locale)}</Note>
            <Note icon="lock">{t('partner.relation.next.private', locale)}</Note>
            <Note icon="visibility-off">{t(g('partner.relation.next.own'), locale)}</Note>
            <Note icon="info">{t(g('partner.relation.next.decline'), locale)}</Note>
          </div>
        </section>
      )}
    </>
  )
  return (
    <div className="iv-vstack par-page">
      <PageTitle title={name} />
      <PageCrumb
        items={[{ label: t('partner.clients.title', locale), href: '/clients' }]}
        current={t('partner.relation.crumb', locale)}
      />
      <div className="par-head">
        <div className="par-client__who">
          <Avatar name={name} size="lg" decorative />
          <div className="iv-vstack par-head__text">
            <p className="iv-t-footnote iv-muted">
              {say('partner.relation.received', locale, {
                when: when(request.proposedAt ?? request.requestedAt, locale),
                adviser: adviserLabel,
              })}
            </p>
            <div className="iv-hstack">
              <Badge tone={TONE[state]}>{statusLabel(state, female, locale)}</Badge>
              {state !== 'accepted' && (
                <span className="iv-t-footnote iv-muted">
                  {t(g('partner.relation.not_yet'), locale)}
                </span>
              )}
            </div>
          </div>
        </div>
      </div>
      <PageColumns sideWidth="40%" main={main} side={side} />
    </div>
  )
}
