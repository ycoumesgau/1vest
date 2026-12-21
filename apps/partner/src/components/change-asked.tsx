'use client'

import { type Locale, type MessageKey, t } from '@1vest/i18n'
import { saidFor } from '@1vest/portal/refusal'
import { ButtonLink, fill, Icon, RequestThread, StatusBanner } from '@1vest/ui'
import NextLink from 'next/link'
import { startTransition, useActionState, useState } from 'react'
import type { StepState } from '../app/(parcours)/souscriptions/actions'

type Action = (state: StepState, form: FormData) => Promise<StepState>

const none: Action = async () => null

/** The anchor of the thread's title: the locked « Attester avec un code » leads to it. */
export const CHANGE_THREAD = 'fil-modification'

/**
 * The change the client asked before signing (INV-52, « Demander une modification »), drawn by
 * D2 v116 as a RequestThread « À traiter » with the client's message:
 * - `attest`, at the head of the attestation (PAR-32 state 5): « Modifier le montant ou les
 *   frais » opens « Montant et règlement », or « Ou répondre sans modifier », whose answer sends
 *   the order back to the client (`send_back`, the answer as its reason);
 * - `track`, at the head of the order's wide column (PAR-33 state 8): « Répondre ou modifier »
 *   opens the attestation.
 */
export function ChangeThread({
  mode,
  id,
  change,
  name,
  female,
  at,
  sendBack,
  canAnswer = true,
  locale,
}: {
  mode: 'attest' | 'track'
  id: string
  change: { reason: string; by: string | null; at: string }
  name: string
  female: boolean
  /** « 24/11/2026 à 18:12 », the time of the message. */
  at: string
  sendBack?: Action
  /** `track`: whether the reader may attest, so « Répondre ou modifier » leads somewhere. */
  canAnswer?: boolean
  locale: Locale
}) {
  const f = female ? '.f' : ''
  const [text, setText] = useState('')
  const [state, back, pending] = useActionState(sendBack ?? none, null)
  const reply = (value: string) => {
    if (pending) return
    const form = new FormData()
    form.set('id', id)
    form.set('reason', value)
    startTransition(() => back(form))
  }
  const writer = change.by ?? name
  return (
    <div className="iv-vstack par-change">
      <RequestThread
        id={CHANGE_THREAD}
        title={fill(t('partner.change.title', locale), { name: writer })}
        meta={t(
          (mode === 'attest'
            ? `partner.change.meta${f}`
            : 'partner.change.meta.short') as MessageKey,
          locale,
        )}
        status={{ tone: 'warning', label: t('partner.change.status', locale) }}
        messages={[
          { id: 'change', who: writer, time: at, dateTime: change.at, body: change.reason },
        ]}
        {...(mode === 'attest'
          ? {
              reply: { value: text, onChange: setText },
              onReply: reply,
              replyLabel: t('partner.change.reply', locale),
              replyHelp: t(`partner.change.reply.help${f}` as MessageKey, locale),
              sendLabel: fill(t('partner.change.send', locale), { name: writer }),
              busy: pending,
            }
          : {})}
        locale={locale}
      >
        {(mode === 'attest' || canAnswer) && (
          <div className="iv-vstack par-change__act">
            {mode === 'attest' ? (
              <ButtonLink
                as={NextLink}
                variant="primary"
                icon="edit"
                href={`/souscriptions/${encodeURIComponent(id)}/montant`}
              >
                {t('partner.change.edit', locale)}
              </ButtonLink>
            ) : (
              <ButtonLink
                as={NextLink}
                variant="primary"
                href={`/souscriptions/${encodeURIComponent(id)}/attestation`}
              >
                {t('partner.change.open', locale)}
              </ButtonLink>
            )}
            <p className="iv-t-footnote iv-muted">
              {mode === 'attest'
                ? fill(t('partner.change.edit.help', locale), { name })
                : t('partner.change.open.help', locale)}
            </p>
          </div>
        )}
      </RequestThread>
      {state?.fields?.reason && (
        <p className="iv-field__error" role="alert">
          {t('partner.change.reply.missing', locale)}
        </p>
      )}
      {state?.error && (
        <StatusBanner tone="error">
          {saidFor(state.error, t('partner.journey.error', locale), locale)}
        </StatusBanner>
      )}
    </div>
  )
}

/**
 * The change the client asked, once answered (D2 v118, PAR-33 state 11): the same thread, closed,
 * « Traitée », with the adviser's answer when they answered without a change, and what was done.
 */
export function ChangeDone({
  name,
  writer,
  message,
  answer,
  closed,
  locale,
}: {
  name: string
  /** Who asked: the signatory, else the client. */
  writer: string
  message: { at: string; time: string; text: string }
  answer: { by: string; at: string; time: string; text: string } | null
  /** « Demande traitée le 24/11/2026 à 18:40 par Julien Abadie : … ». */
  closed: string
  locale: Locale
}) {
  return (
    <div className="iv-vstack par-change">
      <RequestThread
        id={CHANGE_THREAD}
        title={fill(t('partner.change.title', locale), { name: writer || name })}
        meta={t('partner.change.meta.short', locale)}
        status={{ tone: 'neutral', label: t('partner.change.handled', locale) }}
        messages={[
          {
            id: 'change',
            who: writer,
            time: message.time,
            dateTime: message.at,
            body: message.text,
          },
          ...(answer
            ? [
                {
                  id: 'answer',
                  who: answer.by,
                  time: answer.time,
                  dateTime: answer.at,
                  body: answer.text,
                  mine: true,
                },
              ]
            : []),
        ]}
        closed={
          <>
            <Icon name="lock" />
            <span>{closed}</span>
          </>
        }
        locale={locale}
      />
    </div>
  )
}
