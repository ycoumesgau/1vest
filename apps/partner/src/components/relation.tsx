'use client'

import { type Locale, type MessageKey, t } from '@1vest/i18n'
import { saidFor } from '@1vest/portal/refusal'
import {
  Button,
  ButtonLink,
  FieldsNote,
  fill,
  KeyValue,
  Note,
  Outcome,
  StatusBanner,
  TextArea,
} from '@1vest/ui'
import NextLink from 'next/link'
import { useActionState } from 'react'
import type { RelationActionState } from '../app/(espace)/clients/relations/actions'
import type { RelationState } from '../lib/relation'

type Action = (state: RelationActionState, form: FormData) => Promise<RelationActionState>

const RULE_9 = ['holds_an_amount', 'holds_a_holding', 'names_a_fund']

/** The message refused: empty, or holding an amount, units or a fund's name (rule 9, #253). */
const errorOf = (state: RelationActionState, locale: Locale) => {
  const code = state?.fields?.message
  if (!code) return undefined
  if (code === 'required') return t('partner.relation.error.message', locale)
  return t(
    RULE_9.includes(code) ? 'partner.relation.error.rule9' : 'partner.relation.error',
    locale,
  )
}

/**
 * PAR-20-relation's main box (D2 v123): « Inviter … dans votre cabinet », her e-mail address and
 * the referent adviser 1vest proposed, the proposed message (dictation), « Envoyer
 * l'invitation » and « Lui écrire d'abord » (her address, by the adviser's own e-mail).
 */
export function RelationInvite({
  action,
  requestId,
  name,
  female,
  email,
  referent,
  message,
  locale,
}: {
  action: Action
  requestId: string
  name: string
  female: boolean
  email: string
  referent: { id: string; label: string }
  message: string
  locale: Locale
}) {
  const [state, send, busy] = useActionState(action, null)
  const g = (key: string) => (female ? key : `${key}.m`) as MessageKey
  return (
    <form action={send} className="iv-box iv-vstack par-relation">
      <div className="iv-box__head">
        <h2 className="iv-box__title">
          {fill(t('partner.relation.invite.title', locale), { name })}
        </h2>
      </div>
      <input type="hidden" name="requestId" value={requestId} />
      <input type="hidden" name="referent" value={referent.id} />
      <input type="hidden" name="locale" value={locale} />
      <p className="iv-t-body">{t(g('partner.relation.invite.body'), locale)}</p>
      <KeyValue
        items={[
          {
            key: 'email',
            label: t('partner.relation.email', locale),
            value: (
              <>
                {email}
                <small className="iv-t-footnote iv-muted">
                  {t('partner.relation.email.help', locale)}
                </small>
              </>
            ),
          },
          {
            key: 'referent',
            label: t('partner.relation.referent', locale),
            value: (
              <>
                {referent.label}
                <small className="iv-t-footnote iv-muted">
                  {t('partner.relation.referent.help', locale)}
                </small>
              </>
            ),
          },
        ]}
      />
      <FieldsNote locale={locale} />
      <TextArea
        label={t(g('partner.relation.message'), locale)}
        name="message"
        rows={12}
        defaultValue={message}
        help={t('partner.relation.message.help', locale)}
        error={errorOf(state, locale)}
        locale={locale}
      />
      <p className="iv-t-footnote iv-muted">{t(g('partner.relation.invite.after'), locale)}</p>
      {state?.error && (
        <StatusBanner tone="error" locale={locale}>
          {saidFor(state.error, t('partner.relation.error', locale), locale)}
        </StatusBanner>
      )}
      <div className="iv-box__foot">
        <Button variant="primary" type="submit" busy={busy}>
          {t('partner.relation.invite.send', locale)}
        </Button>
        <ButtonLink variant="secondary" icon="mail" href={`mailto:${email}`}>
          {t('partner.relation.write_first', locale)}
        </ButtonLink>
      </div>
    </form>
  )
}

/**
 * PAR-20-relation after the invitation (D2 v123, states 2 to 5): sent and awaiting her answer
 * (« Renvoyer » or « Annuler »); accepted (her page, a new subscription); declined; expired
 * (« Renvoyer », « Lui écrire »).
 */
export function RelationFollowUp({
  act,
  state: shown,
  requestId,
  invitationId,
  holderId,
  name,
  female,
  email,
  answeredAt,
  locale,
}: {
  act: Action
  state: Exclude<RelationState, 'to_invite'>
  requestId: string
  invitationId: string | null
  holderId: string
  name: string
  female: boolean
  email: string
  answeredAt: { date: string; time: string } | null
  locale: Locale
}) {
  const [state, send, busy] = useActionState(act, null)
  const g = (key: string) => (female ? key : `${key}.m`) as MessageKey
  const hidden = (
    <>
      <input type="hidden" name="requestId" value={requestId} />
      <input type="hidden" name="invitationId" value={invitationId ?? ''} />
    </>
  )
  const failed = state?.error && (
    <StatusBanner tone="error" locale={locale}>
      {saidFor(state.error, t('partner.relation.error', locale), locale)}
    </StatusBanner>
  )
  const done = state?.done === 'resent' && (
    <p className="iv-t-footnote" role="status">
      {t('partner.relation.resent', locale)}
    </p>
  )
  if (shown === 'accepted') {
    return (
      <section className="iv-box iv-vstack">
        <Outcome
          state="resolved"
          title={fill(t('partner.relation.accepted.title', locale), { name })}
        >
          {answeredAt && (
            <span className="iv-t-footnote iv-muted">
              {fill(t(g('partner.relation.accepted.body'), locale), answeredAt)}
            </span>
          )}
        </Outcome>
        <div className="iv-hstack">
          <ButtonLink as={NextLink} variant="primary" size="sm" href={`/clients/${holderId}`}>
            {t('partner.relation.open', locale)}
          </ButtonLink>
          <ButtonLink
            as={NextLink}
            variant="secondary"
            size="sm"
            href={`/souscriptions/nouvelle?client=${holderId}`}
          >
            {t('partner.relation.subscribe', locale)}
          </ButtonLink>
        </div>
        <Note icon="visibility-off">{t(g('partner.relation.accepted.own'), locale)}</Note>
        <p className="iv-t-footnote iv-muted">{t('partner.relation.accepted.closed', locale)}</p>
      </section>
    )
  }
  if (shown === 'declined') {
    return (
      <section className="iv-box iv-vstack">
        <StatusBanner
          tone="info"
          title={fill(t('partner.relation.declined.title', locale), { name })}
          locale={locale}
        >
          {fill(t('partner.relation.declined.body', locale), { date: answeredAt?.date ?? '' })}
        </StatusBanner>
        <p className="iv-t-footnote iv-muted">{t('partner.relation.declined.note', locale)}</p>
      </section>
    )
  }
  if (shown === 'expired') {
    return (
      <form action={send} className="iv-box iv-vstack">
        {hidden}
        <StatusBanner
          tone="warning"
          title={t('partner.relation.expired.title', locale)}
          locale={locale}
        >
          {fill(t('partner.relation.expired.body', locale), { name })}
        </StatusBanner>
        {failed}
        {done}
        <div className="iv-hstack">
          <Button
            variant="secondary"
            size="sm"
            type="submit"
            name="action"
            value="resend"
            busy={busy}
          >
            {t('partner.relation.resend', locale)}
          </Button>
          <ButtonLink variant="tertiary" size="sm" icon="mail" href={`mailto:${email}`}>
            {t('partner.relation.write', locale)}
          </ButtonLink>
        </div>
      </form>
    )
  }
  return (
    <form action={send} className="iv-box iv-vstack">
      {hidden}
      <StatusBanner tone="success" title={t('partner.relation.sent.title', locale)} locale={locale}>
        {fill(t(g('partner.relation.sent.body'), locale), { name, email })}
      </StatusBanner>
      {failed}
      {done}
      <div className="iv-hstack">
        <Button
          variant="secondary"
          size="sm"
          type="submit"
          name="action"
          value="resend"
          busy={busy}
        >
          {t('partner.relation.resend', locale)}
        </Button>
        <Button variant="tertiary" size="sm" type="submit" name="action" value="revoke" busy={busy}>
          {t('partner.relation.revoke', locale)}
        </Button>
      </div>
      <Note icon="visibility-off">{t(g('partner.relation.sent.own'), locale)}</Note>
    </form>
  )
}
