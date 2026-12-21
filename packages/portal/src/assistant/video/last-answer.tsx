'use client'

import { type Locale, t } from '@1vest/i18n'
import { AiTag, fill } from '@1vest/ui'
import NextLink from 'next/link'
import { type ReactNode, useId, useMemo } from 'react'
import { paragraphsOf } from '../chat'
import { followUpsOf, offersOf } from '../present'
import { type Message, useAssistant } from '../provider'
import { useVideo } from './provider'

const time = (iso: string, locale: Locale) =>
  new Intl.DateTimeFormat(locale === 'fr' ? 'fr-FR' : 'en-GB', {
    hour: '2-digit',
    minute: '2-digit',
    timeZone: 'Europe/Paris',
  }).format(new Date(iso))

const SKEW_MS = 120_000

export type LastAnswer =
  | { kind: 'answer'; message: Message; offers: { label: string; href: string }[]; next: string[] }
  | { kind: 'asked'; question: string; at: string }

/**
 * What the card « Dernière réponse de Claire » shows beside the call (#861, D1 (suite) v6
 * `AssistantVideoActions`): this call's latest spoken answer, whole, with its « Ouvrir … » offers
 * and, while the call runs, its follow-ups; or, after a follow-up was asked, the question until
 * the answer that follows. Null when the column has nothing to hold: an answer with no screen
 * and no follow-up opens no column, unless a view is there (`withView`).
 */
export function useLastAnswer(withView: boolean): LastAnswer | null {
  const { messages, audience, locale } = useAssistant()
  const v = useVideo()
  const running = v.snapshot.phase === 'running'
  const ending = v.snapshot.ending
  const { asked, before, canAsk } = v
  return useMemo(() => {
    const latest = [...messages].reverse().find(
      (m) =>
        m.role === 'assistant' &&
        m.channel === 'video' &&
        !m.streaming &&
        !before.ids.has(m.id) &&
        // Two minutes of leeway for the server's clock against the browser's.
        !(m.createdAt && Date.parse(m.createdAt) < before.since - SKEW_MS) &&
        paragraphsOf(m).length > 0,
    )
    if (asked && running && (latest?.id ?? null) === asked.after) {
      return { kind: 'asked', question: asked.question, at: asked.at }
    }
    if (!latest) return null
    const offers = offersOf(latest.parts, audience).map((o) => ({
      label: t(o.key, locale),
      href: o.href,
    }))
    // The call over, its follow-ups go: they could only be asked in it. Nor while it ends:
    // Claire's closing words cannot be interrupted, a question asked then would be lost.
    const next = running && !ending && canAsk ? followUpsOf(latest.parts) : []
    if (offers.length === 0 && next.length === 0 && !withView) return null
    return { kind: 'answer', message: latest, offers, next }
  }, [messages, before, asked, canAsk, running, ending, audience, locale, withView])
}

/** The card itself (D1 (suite) v6 `AssistantVideoActions`, `MAssistantVideoActions`). */
export function LastAnswerCard({ last, phone }: { last: LastAnswer; phone: boolean }) {
  const { locale } = useAssistant()
  const v = useVideo()
  const id = useId()
  if (last.kind === 'asked') {
    return (
      <section className="iv-box" aria-labelledby={`${id}t`}>
        <div className="iv-box__head" style={{ marginBottom: 8 }}>
          <h2 className="iv-box__title" id={`${id}t`}>
            {t('ui.chat.question', locale)}
          </h2>
          <span className="iv-t-caption iv-muted">{time(last.at, locale)}</span>
        </div>
        <div style={{ display: 'flex', flexDirection: 'column' }}>
          <div className="iv-bubble iv-bubble--user">
            <span className="iv-sr">{t('ui.chat.you', locale)}</span>
            {last.question}
          </div>
        </div>
        <p className="iv-t-caption iv-muted" style={{ marginTop: 12 }}>
          {t('assistant.video.last.asked', locale)}
        </p>
      </section>
    )
  }
  const { message, offers, next } = last
  const count = offers.length
  return (
    <section className="iv-box" aria-labelledby={`${id}t`}>
      <div className="iv-box__head" style={{ marginBottom: 8 }}>
        <h2
          className="iv-box__title"
          id={`${id}t`}
          style={{ display: 'inline-flex', alignItems: 'center', gap: 8 }}
        >
          {t('assistant.video.last.title', locale)} <AiTag locale={locale} />
        </h2>
        {message.createdAt && (
          <span className="iv-t-caption iv-muted">{time(message.createdAt, locale)}</span>
        )}
      </div>
      {paragraphsOf(message).map((block, i) =>
        Array.isArray(block) ? (
          // biome-ignore lint/suspicious/noArrayIndexKey: the paragraphs of one answer, fixed
          <p key={i} className="iv-t-subhead" style={i > 0 ? { marginTop: 8 } : undefined}>
            {block}
          </p>
        ) : (
          // biome-ignore lint/suspicious/noArrayIndexKey: the paragraphs of one answer, fixed
          <ul key={i} className="iv-t-subhead" style={{ marginTop: 8, paddingInlineStart: 20 }}>
            {(block as { list: ReactNode[] }).list.map((item, j) => (
              // biome-ignore lint/suspicious/noArrayIndexKey: the items of one list, fixed
              <li key={j}>{item}</li>
            ))}
          </ul>
        ),
      )}
      {count > 0 && (
        <div
          style={
            phone
              ? { display: 'flex', flexDirection: 'column', gap: 8, marginTop: 12 }
              : { display: 'flex', flexWrap: 'wrap', gap: 8, marginTop: 12 }
          }
        >
          {offers.map((o) => (
            <NextLink
              key={o.href}
              className={`iv-button iv-button--secondary iv-button--sm${phone ? ' iv-button--block' : ''}`}
              href={o.href}
            >
              {o.label}
            </NextLink>
          ))}
        </div>
      )}
      {next.length > 0 && (
        // biome-ignore lint/a11y/useSemanticElements: buttons that ask a question, not a form group (D1 (suite) v6)
        <div
          className="iv-suggest"
          role="group"
          aria-labelledby={`${id}n`}
          style={{ padding: 0, marginTop: 16 }}
        >
          <span className="iv-t-caption iv-muted" id={`${id}n`} style={{ flexBasis: '100%' }}>
            {t('ui.chat.followups', locale)}
          </span>
          {next.map((q) => (
            <button key={q} type="button" onClick={() => v.ask(q)}>
              {q}
            </button>
          ))}
        </div>
      )}
      {/* Said once, politely, as the offers come (the frame's visually hidden line). */}
      <p className="iv-sr" role="status">
        {count === 0
          ? ''
          : count === 1
            ? t('assistant.video.last.offers.one', locale)
            : fill(t('assistant.video.last.offers.many', locale), { count })}
      </p>
    </section>
  )
}
