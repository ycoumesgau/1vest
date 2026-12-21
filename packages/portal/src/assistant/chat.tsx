'use client'

import { type Locale, type MessageKey, t } from '@1vest/i18n'
import {
  AssistantCompanion,
  type ChatBlock,
  type ChatMessage,
  ChatPanel,
  type ChatSource,
  fill,
  formatDate,
  StatusBanner,
} from '@1vest/ui'
import NextLink from 'next/link'
import { usePathname, useRouter } from 'next/navigation'
import { type ReactNode, useEffect, useMemo, useState } from 'react'
import type { Audience } from '../core'
import { useChatDictation } from './dictation'
import { PINNED_HREF, pinKey } from './pins'
import { CLAIRE_PHOTO } from './portrait'
import {
  blocksOf,
  followUpsOf,
  offersOf,
  plainOf,
  type Source,
  sourcesOf,
  type View,
  viewsOf,
} from './present'
import { type Message, useAssistant, useAssistantMaybe } from './provider'
import { answerWords } from './report'
import { ReportAnswer } from './report-answer'
import { stepKey, stepOf, useTurnLine } from './turn'
import { VideoBubble } from './video/bubble'
import { useVideoMaybe, VIDEO_PAGE } from './video/provider'
import { CHARTS, type ChartPin, GeneratedView, type ViewActions } from './view'

/**
 * The conversation drawn with the kit's ChatPanel (D0 v52, v84), on the assistant's page and in
 * the companion: the welcome state (greeting, the invitation to the video call where the portal
 * offers one, the suggestions), the questions and answers with their source chips, the waiting
 * bubble that says what Claire is doing (D0 v124, `turn.ts`), the drawn error with « Réessayer », the dictation of a question
 * (`dictation.ts`). R11 is the kit's footer and the opening of `core`'s first answer, never
 * written here.
 */

const time = (iso: string, locale: Locale) =>
  new Intl.DateTimeFormat(locale === 'fr' ? 'fr-FR' : 'en-GB', {
    hour: '2-digit',
    minute: '2-digit',
    timeZone: 'Europe/Paris',
  }).format(new Date(iso))

/** A date value of a chip, as the frames write it (« 30/10/2026 », « 12/11/2026, 09:40 »). */
function chipDate(value: string, locale: Locale) {
  if (!/^\d{4}-\d{2}-\d{2}/.test(value)) return value
  return value.length > 10
    ? `${formatDate(value, locale)}, ${time(value, locale)}`
    : formatDate(value, locale)
}

/** A chip's words. */
export function sourceLabel(source: Source, locale: Locale) {
  const values = Object.fromEntries(
    Object.entries(source.values).map(([k, v]) => [k, k === 'date' ? chipDate(v, locale) : v]),
  )
  return fill(t(source.key, locale), values)
}

const chipsOf = (m: Message, audience: Audience, locale: Locale): ChatSource[] =>
  sourcesOf(m.parts, audience, m.createdAt ?? null).map((s) => ({
    icon: s.icon,
    label: sourceLabel(s, locale),
    href: s.href,
  }))

/** An answer's paragraphs; its list items, one after the other, make one list (D0 v103). */
export function paragraphsOf(m: Message): ChatBlock[] {
  const out: ChatBlock[] = []
  let list: ReactNode[] | null = null
  for (const block of blocksOf(m.parts)) {
    const runs = block.runs.map((run, i) =>
      // biome-ignore lint/suspicious/noArrayIndexKey: the runs of one paragraph, fixed
      run.bold ? <b key={i}>{run.text}</b> : <span key={i}>{run.text}</span>,
    )
    if (!block.item) {
      list = null
      out.push(runs)
    } else if (list) list.push(runs)
    else {
      list = [runs]
      out.push({ list })
    }
  }
  return out
}

/**
 * A view's actions (#447), once its answer is whole (`core` keeps an answer only at its end, and
 * pins or prints only a view it keeps): « Exporter en PDF » in the three portals (D0 v104 prints
 * the back office's too), « Épingler à l'accueil » on the investor's and the adviser's (the back
 * office pins nothing, D3 `BO-47-vue`), each with its state and its one message (D0 v108).
 */
export function viewActionsOf(
  a: ReturnType<typeof useAssistant>,
  view: View,
  whole: boolean,
): ViewActions & { chartPin?: (index: number) => ChartPin | undefined } {
  const toolCallId = view.id
  if (!a.conversationId || !whole) return {}
  const ui = a.views[toolCallId] ?? {}
  const exporting = { onExport: () => void a.exportView(toolCallId), exporting: ui.exporting }
  if (a.audience === 'backoffice') return { ...exporting, notice: ui.notice }
  // A view of several charts pins each chart on its own; its foot only exports (D0 v144, the
  // owner, 8 December 2026: one pins a chart, not every chart of an answer at once).
  // A view of several with no chart (two tables) is pinned whole, from its foot.
  if (view.components.length > 1 && view.components.some((c) => CHARTS.has(c.type))) {
    const charts = view.components.map((_, i) => a.views[pinKey(toolCallId, i)] ?? {})
    // A chart's failure says itself in the view's one message; the home's maximum, under every
    // chart of the view not pinned, once one was refused at it (D0 v144).
    const failed = charts.find((c) => c.notice && c.notice !== 'max_pins')?.notice
    const full =
      a.homeFull ?? charts.find((c) => c.notice === 'max_pins' && c.max !== undefined)?.max
    return {
      ...exporting,
      notice: ui.notice ?? failed,
      chartPin: (i) => {
        const c = charts[i] ?? {}
        return {
          pinned: Boolean(c.pinId),
          pinning: c.pinning,
          ...(full !== undefined && !c.pinId && { max: full }),
          ...(!c.refused && { onPin: () => void a.pinView(toolCallId, i) }),
          onUnpin: () => void a.unpinView(toolCallId, i),
        }
      },
    }
  }
  return {
    ...exporting,
    notice: ui.notice,
    pinned: Boolean(ui.pinId),
    pinning: ui.pinning,
    ...(!ui.refused && { onPin: () => void a.pinView(toolCallId) }),
    onUnpin: () => void a.unpinView(toolCallId),
    max: ui.max,
    manage: { href: PINNED_HREF, as: NextLink },
  }
}

/** The suggestions that follow from the latest answer (`suggest_follow_ups`), none while one comes. */
export function useFollowUps(): string[] {
  const { messages, status } = useAssistant()
  return useMemo(() => {
    const last = messages.at(-1)
    if (status === 'answering' || last?.role !== 'assistant' || last.streaming) return []
    return followUpsOf(last.parts)
  }, [messages, status])
}

/** The views of the conversation, the latest last, each with the words of its answer's chips. */
export function useViews(): { view: View; sources: string[] }[] {
  const { messages, audience, locale } = useAssistant()
  return useMemo(
    () =>
      messages
        .filter((m) => m.role === 'assistant')
        .flatMap((m) => {
          const sources = chipsOf(m, audience, locale).map((c) => c.label)
          return viewsOf(m.parts).map((view) => ({ view, sources }))
        }),
    [messages, audience, locale],
  )
}

/**
 * The thread as the kit draws it. With `views` (D0 v103: on a phone, and on the copilot's page),
 * each generated view follows the answer that drew it, in the thread; the investor's closes.
 */
export function useThread({ views = false }: { views?: boolean } = {}): ChatMessage[] {
  const a = useAssistant()
  const { messages, status, resumed, audience, locale, firstName, retry } = a
  const [closed, setClosed] = useState<string[]>([])
  // The turn under way (D0 v124, #870): what Claire is doing, and since when it was asked.
  const last = messages.at(-1)
  const streaming = last?.role === 'assistant' && last.streaming ? last : null
  const inTurn = (status === 'answering' && last?.role === 'user') || streaming !== null
  const asked = [...messages].reverse().find((m) => m.role === 'user')?.createdAt
  const since = asked ? Date.parse(asked) : Number.NaN
  const line = useTurnLine(
    inTurn ? (resumed ? 'finishing' : stepOf(streaming?.parts ?? [])) : null,
    inTurn && !Number.isNaN(since) ? since : null,
  )
  return useMemo(() => {
    const waiting = (id: string, continued: boolean): ChatMessage => ({
      id,
      from: 'ai',
      typing: true,
      step: t(stepKey(line.step ?? 'reading'), locale),
      ...(line.late && { late: t('ui.chat.late', locale) }),
      ...(continued && { continued }),
    })
    const out: ChatMessage[] = []
    if (!messages.some((m) => m.role === 'user')) {
      const intro =
        audience === 'investor'
          ? 'assistant.intro.investor'
          : audience === 'partner'
            ? 'assistant.intro.partner'
            : null
      out.push({
        id: 'welcome',
        from: 'ai',
        paragraphs: [
          fill(t('assistant.welcome', locale), { name: firstName }),
          ...(intro ? [t(intro as MessageKey, locale)] : []),
        ],
      })
    }
    for (const m of messages) {
      if (m.role === 'user') {
        out.push({ id: m.id, from: 'user', text: plainOf(m.parts) })
        continue
      }
      const paragraphs = paragraphsOf(m)
      if (paragraphs.length === 0) {
        // One key for the waiting bubble through the turn: its status region is never mounted
        // again with its text already in it, which not every screen reader reads.
        if (m.streaming) out.push(waiting('typing', false))
        continue
      }
      const chips = chipsOf(m, audience, locale)
      const actions = offersOf(m.parts, audience).map((o) => ({
        label: t(o.key, locale),
        href: o.href,
      }))
      // « Signaler cette réponse » (#1106, D1 suite v40): on a finished written answer only, never
      // while it is written, on a spoken one, on the welcome or on the error line.
      // A cut answer, or one with no words, is not one `core` holds as it was shown: no control
      // that could only end in an error.
      const reportable =
        !m.streaming &&
        !m.cut &&
        m.channel !== 'video' &&
        a.conversationId !== null &&
        answerWords(m.parts).trim() !== ''
      out.push({
        id: m.id,
        from: 'ai',
        paragraphs,
        sources: chips,
        actions,
        ...(reportable && {
          foot: (
            <ReportAnswer
              reported={m.reported === true}
              excerpt={answerWords(m.parts)}
              onReport={(reason, details) => a.reportAnswer(m.id, reason, details)}
              locale={locale}
            />
          ),
          footDone: m.reported === true,
        }),
      })
      if (!views) continue
      for (const view of viewsOf(m.parts)) {
        const id = `${m.id}:${view.id}`
        if (closed.includes(id)) continue
        out.push({
          id,
          from: 'view',
          view: (
            <GeneratedView
              view={view}
              sources={chips.map((c) => c.label)}
              audience={audience}
              inThread
              {...viewActionsOf(a, view, !m.streaming)}
              onClose={
                audience === 'investor' ? () => setClosed((list) => [...list, id]) : undefined
              }
              locale={locale}
            />
          ),
        })
      }
    }
    const lastIsQuestion = last?.role === 'user'
    // While an answer is still being written, the waiting bubble stays under what came of it (its
    // views included), with no name above it: her first words (R11) may come long before the rest,
    // which her tools and the model take.
    const writing = streaming !== null && paragraphsOf(streaming).length > 0
    if ((status === 'answering' && lastIsQuestion) || writing) out.push(waiting('typing', writing))
    if (status === 'failed' || status === 'unavailable') {
      out.push({
        id: 'error',
        from: 'ai',
        error: (
          <>
            <b>{t('assistant.error.title', locale)}</b>{' '}
            {lastIsQuestion ? t('assistant.error.kept', locale) : null}
          </>
        ),
        onRetry: () => void retry(),
      })
    }
    return out
  }, [
    messages,
    status,
    audience,
    locale,
    firstName,
    retry,
    views,
    closed,
    a,
    last,
    streaming,
    line.step,
    line.late,
  ])
}

/**
 * The suggestions, as each frame draws them: in the welcome state and again under an answer (D1
 * `Assistant`), never while an answer is prepared; none in the back office's welcome. When an
 * answer suggests what to ask next (`suggest_follow_ups`, #448), those come under « Pour
 * continuer » in every portal (D2 `PAR-70`, D1 v241 `Assistant`, D3 v152 `BO-47-vue`).
 */
export function suggestionsOf(audience: Audience, locale: Locale): string[] {
  if (audience === 'backoffice') return []
  return [1, 2, 3].map((i) => t(`assistant.suggest.${audience}.${i}` as MessageKey, locale))
}

/**
 * DemoLimits' message for the assistant at its cap (D0 v102): an information banner, never red,
 * « Limite du jour atteinte. » The panel holds it over its field, which is off (D0 v103); it does
 * not close while the cap holds.
 */
export function AssistantCap({ locale, onDismiss }: { locale: Locale; onDismiss?: () => void }) {
  return (
    <StatusBanner
      className="iv-demolimit"
      title={t('assistant.cap.title', locale)}
      onDismiss={onDismiss}
      locale={locale}
    >
      {' '}
      <span>{t('assistant.cap.body', locale)}</span>
    </StatusBanner>
  )
}

/** The day's cap reached ends a dictation still listening: the panel hides it then (D0 v103). */
export function useCapEndsDictation(
  capped: boolean,
  dictation: { onCancel: () => void } | undefined,
) {
  const listening = Boolean(dictation)
  const cancel = dictation?.onCancel
  // biome-ignore lint/correctness/useExhaustiveDependencies: once, as the cap arrives while listening
  useEffect(() => {
    if (capped && listening) cancel?.()
  }, [capped, listening])
}

/** The back office's copilot named by the person's role (D0 v103), else the kit's own name. */
function roleOf(a: ReturnType<typeof useAssistant>) {
  if (a.audience !== 'backoffice' || !a.copilot) return undefined
  return {
    line: t(`assistant.copilot.role.${a.copilot}` as MessageKey, a.locale),
    region: t(`assistant.copilot.role.${a.copilot}.region` as MessageKey, a.locale),
  }
}

/**
 * The chat, docked on the assistant's page (`fullScreen` on a phone). `views`: the generated
 * views in the thread; `onHistory`: « Vos conversations » in the head (D0 v103).
 */
export function AssistantChat({
  fullScreen,
  views,
  onHistory,
}: {
  fullScreen?: boolean
  views?: boolean
  onHistory?: () => void
}) {
  const a = useAssistant()
  const video = useVideoMaybe()
  const messages = useThread({ views })
  const voice = useChatDictation(a.input, a.setInput)
  useCapEndsDictation(a.status === 'capped', voice.dictation)
  const welcome = !a.messages.some((m) => m.role === 'user')
  const followUps = useFollowUps()
  return (
    <>
      <ChatPanel
        messages={messages}
        suggestions={
          followUps.length > 0
            ? followUps
            : a.status === 'answering' || (a.audience === 'partner' && !welcome)
              ? undefined
              : suggestionsOf(a.audience, a.locale)
        }
        suggestionsTitle={followUps.length > 0 ? t('ui.chat.followups', a.locale) : undefined}
        // D3 v152 names the group without a caption.
        suggestionsUntitled={a.audience === 'backoffice'}
        onSuggest={(text) => void a.send(text)}
        input={{ value: a.input, onChange: a.setInput, dictated: voice.dictated }}
        onSend={() => void a.send()}
        onDictate={voice.onDictate}
        dictation={voice.dictation}
        micRefused={voice.micRefused}
        micRefusal={voice.micRefusal}
        onVideo={a.audience === 'backoffice' ? undefined : () => a.video?.()}
        videoCapped={video?.capped}
        onHistory={onHistory}
        linkAs={NextLink}
        role={roleOf(a)}
        office={a.audience === 'backoffice'}
        capped={a.status === 'capped' ? <AssistantCap locale={a.locale} /> : undefined}
        answering={a.status === 'answering'}
        photo={CLAIRE_PHOTO}
        docked={!fullScreen}
        fullScreen={fullScreen}
        locale={a.locale}
      />
    </>
  )
}

/**
 * The companion (D0 v52 AssistantCompanion): once the person leaves the assistant's page with a
 * conversation under way, it follows, at the bottom on the end side, until closed. Never on the
 * assistant's page; never before a first question. « Agrandir » goes back to the page on the same
 * conversation; « Fermer » keeps it in the history. In the back office, the office pane (D0 v84,
 * D3 BO-47-suit): no video, « Agrandir la conversation » in the head.
 */
export function CompanionMount() {
  const a = useAssistantMaybe()
  const video = useVideoMaybe()
  const path = usePathname() ?? '/'
  if (!a) return null
  // A video call follows the person everywhere but on its own page (#389, `AssistantVideoEtats`).
  const inCall = Boolean(video && video.snapshot.phase !== 'idle')
  if (inCall) return path === VIDEO_PAGE ? null : <Companion />
  const onPage = path === a.base || path.startsWith(`${a.base}/`)
  const underWay = a.messages.some((m) => m.role === 'user')
  // Opened from a call (« Passer à l'écrit »), it shows even before a first question.
  if (onPage || a.companion.closed || !(underWay || a.companion.held)) return null
  return <Companion />
}

function Companion() {
  const a = useAssistant()
  const router = useRouter()
  const messages = useThread()
  const voice = useChatDictation(a.input, a.setInput)
  useCapEndsDictation(a.status === 'capped', voice.dictation)
  const office = a.audience === 'backoffice'
  const expand = () => router.push(a.base)
  const video = useVideoMaybe()
  const call = video?.snapshot.phase ?? 'idle'
  // During a call, its bubble; once it ended, the reduced form says so (« Appel terminé »).
  const form =
    call === 'ended'
      ? 'mini'
      : call !== 'idle'
        ? 'video'
        : a.companion.form === 'video'
          ? 'chat'
          : a.companion.form
  return (
    <AssistantCompanion
      form={form}
      photo={CLAIRE_PHOTO}
      video={call !== 'idle' && call !== 'ended' ? <VideoBubble /> : undefined}
      chat={
        <ChatPanel
          messages={messages}
          input={{ value: a.input, onChange: a.setInput, dictated: voice.dictated }}
          onSend={() => void a.send()}
          onDictate={voice.onDictate}
          dictation={voice.dictation}
          micRefused={voice.micRefused}
          micRefusal={voice.micRefusal}
          onVideo={office ? undefined : () => a.video?.()}
          videoCapped={video?.capped}
          onClose={a.closeCompanion}
          float={{ onReduce: () => a.setForm('mini'), onExpand: expand, office }}
          linkAs={NextLink}
          role={roleOf(a)}
          capped={a.status === 'capped' ? <AssistantCap locale={a.locale} /> : undefined}
          answering={a.status === 'answering'}
          photo={CLAIRE_PHOTO}
          locale={a.locale}
        />
      }
      mini={
        call === 'ended' && video
          ? { onOpen: () => video.toWriting('pane'), onClose: video.dismiss, hint: 'ended' }
          : {
              onOpen: () => a.setForm('chat'),
              onClose: a.closeCompanion,
              hint: a.companion.fresh ? 'new' : 'resume',
            }
      }
      locale={a.locale}
    />
  )
}
