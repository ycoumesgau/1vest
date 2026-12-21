'use client'

import type { MessageKey } from '@1vest/i18n'
import {
  type ElementType,
  type FormEvent,
  Fragment,
  isValidElement,
  type KeyboardEvent,
  type ReactNode,
  useEffect,
  useId,
  useLayoutEffect,
  useRef,
  useState,
} from 'react'
import { createPortal } from 'react-dom'
import { Button, IconButton } from '../app/actions'
import { StatusBanner } from '../app/feedback'
import { cx, fill, Icon, tx, type WithLocale } from '../core'
import type { MicRefusal } from '../dictation'
import type { IconName } from '../icons'
import { companionShown } from '../layer'
import { AiTag } from './institutional'

export type ChatSource = { icon: IconName; label: string; href: string }

/** A link to a screen of the application, after an answer's sources (D0 v103): it shows, never writes. */
export type ChatAction = { label: string; href: string }

/** A paragraph of an answer, or a list between two paragraphs (D0 v103, five points at most). */
export type ChatBlock = ReactNode | { list: ReactNode[] }

const isList = (block: ChatBlock): block is { list: ReactNode[] } =>
  typeof block === 'object' && block !== null && !isValidElement(block) && 'list' in block

export type ChatMessage =
  | { id: string; from: 'user'; text: ReactNode }
  | {
      id: string
      from: 'ai'
      paragraphs: ChatBlock[]
      sources?: ChatSource[]
      actions?: ChatAction[]
      /**
       * « Pied de réponse » (D1 suite v40, #1106): the last line of a finished answer, its
       * « Signaler » button or « Réponse signalée ». `footDone` is the caption's margin.
       */
      foot?: ReactNode
      footDone?: boolean
    }
  /**
   * A generated view in the thread, right after the answer that drew it (D0 v103, on a phone and
   * on the copilot's page): a ViewContainer with `inThread`, the full width of the log.
   */
  | { id: string; from: 'view'; view: ReactNode }
  /**
   * The waiting bubble. With `step` (D0 v124, #870), `.iv-bubble--turn`: one muted line in Claire's
   * first person that says what she is doing, the dots before it; `late`, the second line after
   * 30 seconds; `continued`, under the answer whose words are coming: no name above it.
   */
  | {
      id: string
      from: 'ai'
      typing: true
      step?: ReactNode
      late?: ReactNode
      continued?: boolean
    }
  /** An answer that failed: a StatusBanner in the thread, with « Réessayer ». */
  | { id: string; from: 'ai'; error: ReactNode; onRetry?: () => void }

/** Claire's portrait in its disc (D0 v35): decorative, her name is written beside it. */
function Portrait({ src, size, small }: { src: string; size?: number; small?: boolean }) {
  return (
    <span className={cx('iv-avatar iv-avatar--photo', small && 'iv-avatar--sm')}>
      <img src={src} alt="" width={size} height={size} />
    </span>
  )
}

/**
 * ChatPanel: the assistant. It answers only through the platform's tools and cites its
 * sources; it gives no investment advice. R11 sits in the footer, always visible (D0 v14), and is
 * also the first message of a session (the caller's); the source chips wrap inside a bubble.
 *
 * Claire (D0 v35): `photo` is her portrait on its light background (`claire-fond-clair`), in the
 * head (40 px), above each answer (20 px) and in the invitation; the head's title reads « Claire »
 * with the AI tag, then « Assistante 1vest » (the region keeps the name « Claire, assistante
 * 1vest »). `onVideo` puts the named button « Appel vidéo » in the head, at any time of the
 * conversation, and, in the welcome state (no question asked yet), the invitation « Parler à
 * l'assistante en vidéo » across the thread, after the opening message: both open the session.
 *
 * `float` (D0 v52, `.iv-chat--float`): the written pane of an AssistantCompanion, once the
 * assistant has left its page. A 32 px portrait; in the head « Réduire l'assistante » and
 * « Fermer l'assistante »; under it `__tools`: « Appel vidéo » and « Agrandir » (the assistant's
 * page, with the same conversation). Escape in the pane minimises it. In the back office
 * (`office`, D0 v84), no video and no tools row: « Agrandir la conversation » is an icon of the
 * head, before « Réduire » and « Fermer », and R11 reads « Mes réponses sont informatives. ».
 *
 * Dictation (D0 v52): the field's microphone dictates a question, it never opens the video call,
 * and nothing is sent without the person. With `dictation`, the field gives way to
 * `.iv-chat__composer--dictating`: five moving bars (still under reduced motion), « Je vous
 * écoute… » then the words as they are understood, « Annuler » (nothing kept) and « Terminer »
 * (the words go to the field); Escape cancels. « Dictée en cours » is said once, the words are not
 * read one by one. The recognition, and its end after a silence, are the screen's. With
 * `input.dictated`, the field is a textarea that grows with the text up to five lines, then
 * scrolls, the caret at the end, and
 * « Texte dicté, à relire avant l'envoi » is said; Enter sends, Shift+Enter goes to the line.
 * `micRefused`: an information banner over the field (`.iv-chat__notice`, `role="alert"`), the
 * field still usable; it is closed (`onDismiss`) by its button, or as soon as the person writes.
 *
 * D0 v103 (#446). An answer holds a list between paragraphs (`{ list }`, `ul.iv-bubble__list`) and,
 * after its sources, one or two links to a screen (`actions`, `.iv-bubble__actions`). `role` is
 * the head's line and the region's name (« Copilote middle office », « Claire, copilote middle
 * office »); `office`, the back office's short R11 (the back office passes no `onVideo`).
 * `onHistory` adds « Vos conversations » (`clock`) to the head, after « Appel vidéo », before the
 * close: on a phone, it opens ConversationList in a full BottomSheet. On the page (`fullScreen`)
 * the title is the page's `h1`. `capped`: the day's cap reached (DemoLimits' message, given by the
 * app) sits over the field (`.iv-chat__notice-wrap`) and does not close; the field reads « Reprise
 * demain » and is off with « Dicter » and « Envoyer »; the thread stays readable, its sources and
 * actions usable. No suggestion is offered then: none could be sent.
 *
 * `suggestionsTitle` (D2 v156 `PAR-70`, « Pour continuer »): the suggestions that follow from an
 * answer, a group named by its caption; `suggestionsUntitled` (D3 v152 `BO-47-vue`) names it
 * without drawing the caption. `linkAs`: the actions' element (`next/link` in an
 * application).
 *
 * D0 v124 (#870): during a turn, the waiting bubble says what Claire is doing (a typing message
 * with `step`, then `late` after 30 seconds), and `answering` keeps the field and « Dicter » but
 * disables « Envoyer », described by `p.iv-chat__wait` under the field.
 */
export function ChatPanel({
  messages,
  suggestions,
  suggestionsTitle,
  suggestionsUntitled,
  onSuggest,
  input,
  onSend,
  onVideo,
  onClose,
  onDictate,
  fullScreen,
  docked,
  float,
  dictation,
  micRefused,
  micRefusal,
  photo,
  role,
  office,
  onHistory,
  capped,
  answering,
  videoCapped,
  linkAs: As = 'a',
  locale,
}: {
  messages: ChatMessage[]
  suggestions?: string[]
  /** The suggestions that follow from an answer, under their caption (« Pour continuer »). */
  suggestionsTitle?: string
  /** The group keeps its name for assistive technologies, with no caption drawn (D3). */
  suggestionsUntitled?: boolean
  onSuggest?: (text: string) => void
  /** `dictated`: the text came from a dictation, to read before it is sent. */
  input: { value: string; onChange: (value: string) => void; dictated?: boolean }
  onSend: () => void
  onVideo?: () => void
  onClose?: () => void
  onDictate?: () => void
  /** Claire's portrait, on its light background: a plain `src`. */
  photo?: string
  /** The assistant's page and the phone's full screen (kit addition, asked by D1 for INV-90). */
  fullScreen?: boolean
  /** Set beside cards: it follows its container's width and height, radius 8 px (D0 v14). */
  docked?: boolean
  /**
   * The written pane of an AssistantCompanion (D0 v52). `office` (D0 v84): in the back office, no
   * video, so no tools row: « Agrandir la conversation » is an icon of the head, and R11 is short.
   */
  float?: { onReduce: () => void; onExpand?: () => void; office?: boolean }
  /** A dictation listening: the words heard so far, and its two ways out (D0 v52). */
  dictation?: { heard?: string; onCancel: () => void; onFinish: () => void }
  /** The microphone was refused: where to allow it, and the banner's close. */
  micRefused?: { device?: 'browser' | 'phone'; onDismiss: () => void }
  /**
   * In the mobile app (D0 v116, #734): the banner's action « Ouvrir les réglages » when the system
   * will not ask again. Going from set to absent is the microphone allowed on return: said once.
   */
  micRefusal?: MicRefusal
  /** The head's line and the region's name, when not « Assistante 1vest » (D0 v103). */
  role?: { line: string; region: string }
  /** The back office (D0 v103): the short R11. */
  office?: boolean
  /** « Vos conversations » in the head (D0 v103): opens the list in a sheet. */
  onHistory?: () => void
  /** The day's cap reached: DemoLimits' message, over the field, which is off (D0 v103). */
  capped?: ReactNode
  /**
   * A turn under way (D0 v124, #870): the field stays editable and « Dicter » works, but
   * « Envoyer » is disabled and described by the line under the field, « Claire termine sa
   * réponse… »; Enter sends nothing; no suggestion is offered. No queue, no « Arrêter ».
   */
  answering?: boolean
  /**
   * The day's video calls used (D1 v239 `AssistantPlafondVideo`, #389): « Appel vidéo » is
   * disabled, and the invitation becomes a note that writing is still there.
   */
  videoCapped?: boolean
  /** The element of an answer's actions (`next/link` in an application). */
  linkAs?: ElementType
} & WithLocale) {
  const waitId = useId()
  const suggestionButtons = suggestions?.map((text) => (
    <button key={text} type="button" onClick={() => onSuggest?.(text)}>
      {text}
    </button>
  ))
  const log = useRef<HTMLDivElement>(null)
  const area = useRef<HTMLTextAreaElement>(null)
  const field = useRef<HTMLInputElement>(null)
  const listen = useRef<HTMLDivElement>(null)
  const listening = Boolean(dictation)
  // The microphone's button goes as the dictation starts: the focus goes to « Terminer ».
  useEffect(() => {
    if (listening) listen.current?.querySelector<HTMLElement>('.iv-button--primary')?.focus()
  }, [listening])
  // A dictated text comes to the field to be read: the focus there, the caret at its end.
  const dictated = Boolean(input.dictated)
  useLayoutEffect(() => {
    const field = area.current
    if (!dictated || !field) return
    field.focus()
    field.setSelectionRange(field.value.length, field.value.length)
  }, [dictated])
  // The dictated text's area grows with it, line by line; the sheet's `max-height` stops it at
  // five lines, then it scrolls (D0 v52).
  // biome-ignore lint/correctness/useExhaustiveDependencies: measured again at each change of the text
  useLayoutEffect(() => {
    const field = area.current
    if (!dictated || !field) return
    field.style.height = 'auto'
    field.style.height = `${field.scrollHeight}px`
  }, [dictated, input.value])
  // The log follows a new message and a streamed answer growing in its own, unless the person
  // scrolled up to read (#446); a message she sends brings her back to the end. The caller gives
  // a new message object at each change of its content.
  const last = messages[messages.length - 1]
  const following = useRef(true)
  // biome-ignore lint/correctness/useExhaustiveDependencies: follow each change of the last message
  useEffect(() => {
    const el = log.current
    if (last?.from === 'user') following.current = true
    if (el && following.current) el.scrollTo?.({ top: el.scrollHeight })
  }, [last])
  const onLogScroll = () => {
    const el = log.current
    if (el) following.current = el.scrollHeight - el.scrollTop - el.clientHeight < 48
  }
  // Back from the phone's settings, the microphone allowed (D0 v116): said once in the status
  // line, only when its refusal's banner was shown; gone with the next refusal or dictation.
  const [allowed, setAllowed] = useState(false)
  const wasRefusal = useRef(micRefusal)
  useEffect(() => {
    const before = wasRefusal.current
    wasRefusal.current = micRefusal
    if (before && !micRefusal && micRefused) setAllowed(true)
    else if (micRefusal || dictation || input.dictated) setAllowed(false)
  })
  // The refused microphone's banner goes as soon as the person writes (D0 v52).
  const write = (value: string) => {
    input.onChange(value)
    if (value && micRefused) micRefused.onDismiss()
  }
  const submit = (event: FormEvent) => {
    event.preventDefault()
    if (!input.value.trim() || capped || answering) return
    // « Envoyer » is disabled as the turn starts (D0 v124): the focus it held goes back to the
    // field, never to the page's body.
    const form = event.currentTarget as HTMLFormElement
    if (form.contains(document.activeElement) && document.activeElement?.tagName === 'BUTTON') {
      field.current?.focus()
    }
    onSend()
  }
  const keys = (event: KeyboardEvent<HTMLElement>) => {
    if (event.key !== 'Escape' || event.defaultPrevented) return
    // An Escape from a layer a message opened (a term's sheet, a dialog) is that layer's: React
    // brings it here through the portal, but it is not in the pane.
    if (!event.currentTarget.contains(event.target as Node)) return
    if (dictation) {
      event.stopPropagation()
      dictation.onCancel()
    } else if (float) {
      event.stopPropagation()
      float.onReduce()
    }
  }
  const call = onVideo && (
    <Button
      variant="secondary"
      size="sm"
      icon="videocam"
      className="iv-chat__call"
      disabled={videoCapped}
      onClick={onVideo}
    >
      {tx('ui.chat.call', locale)}
    </Button>
  )
  const name = role?.region ?? tx('ui.chat.name', locale)
  // On a page (docked), the chat is a section of it (RGAA 9.1: no level skipped under the page's h1).
  const Title = fullScreen ? 'h1' : docked ? 'h2' : 'h3'
  const by = (
    <p className="iv-bubble__by">
      {photo && <Portrait src={photo} size={20} />}
      {tx('ui.chat.by', locale)} <AiTag locale={locale} />
    </p>
  )
  // The welcome state: the invitation goes with the first question.
  const welcome = !messages.some((message) => message.from === 'user')
  return (
    <section
      className={cx(
        'iv-chat',
        fullScreen && 'iv-chat--page',
        docked && 'iv-chat--docked',
        float && 'iv-chat--float',
      )}
      aria-label={name}
      onKeyDown={keys}
    >
      <div className="iv-chat__head">
        {photo && <Portrait src={photo} size={float ? 32 : 40} small={Boolean(float)} />}
        <Title className="iv-chat__title">
          <span className="iv-chat__name">
            {tx('ui.chat.by', locale)} <AiTag locale={locale} />
          </span>
          <span className="iv-chat__role">{role?.line ?? tx('ui.chat.role', locale)}</span>
        </Title>
        {!float && call}
        {onHistory && (
          <IconButton
            icon="clock"
            label={tx('ui.chat.history', locale)}
            aria-haspopup="dialog"
            onClick={onHistory}
          />
        )}
        {float?.office && float.onExpand && (
          <IconButton
            icon="fullscreen"
            label={tx('ui.chat.expand.office', locale)}
            onClick={float.onExpand}
          />
        )}
        {float && (
          <IconButton
            icon="chevron-down"
            label={tx('ui.chat.reduce', locale)}
            onClick={float.onReduce}
          />
        )}
        {onClose && (
          <IconButton icon="close" label={tx('ui.chat.close', locale)} onClick={onClose} />
        )}
      </div>
      {float && !float.office && (call || float.onExpand) && (
        <div className="iv-chat__tools">
          {call}
          {float.onExpand && (
            <Button variant="tertiary" size="sm" icon="fullscreen" onClick={float.onExpand}>
              {tx('ui.chat.expand', locale)}
            </Button>
          )}
        </div>
      )}
      <div className="iv-chat__log" ref={log} onScroll={onLogScroll}>
        {messages.map((message) =>
          message.from === 'user' ? (
            <div key={message.id} className="iv-bubble iv-bubble--user">
              <span className="iv-sr">{tx('ui.chat.you', locale)}</span>
              {message.text}
            </div>
          ) : message.from === 'view' ? (
            <Fragment key={message.id}>{message.view}</Fragment>
          ) : 'error' in message ? (
            <div
              key={message.id}
              className="iv-banner iv-banner--error iv-chat__error"
              role="alert"
            >
              <Icon name="error" />
              <div className="iv-banner__body">
                <p>{message.error}</p>
                {message.onRetry && (
                  <Button variant="secondary" size="sm" icon="refresh" onClick={message.onRetry}>
                    {tx('ui.retry', locale)}
                  </Button>
                )}
              </div>
            </div>
          ) : 'typing' in message && message.step ? (
            // Not atomic: a new step reads that line, the late line reads alone, never her name.
            <div
              key={message.id}
              className="iv-bubble iv-bubble--ai iv-bubble--turn"
              role="status"
              aria-atomic="false"
            >
              {!message.continued && by}
              <p className="iv-bubble__step">
                <span className="iv-typing" aria-hidden="true">
                  <i />
                  <i />
                  <i />
                </span>
                {message.step}
              </p>
              {message.late && <p className="iv-bubble__late">{message.late}</p>}
            </div>
          ) : 'typing' in message ? (
            <div key={message.id} className="iv-bubble iv-bubble--ai" role="status">
              {by}
              <span className="iv-typing" aria-hidden="true">
                <i />
                <i />
                <i />
              </span>
              <span className="iv-sr">{tx('ui.chat.typing', locale)}</span>
            </div>
          ) : (
            <div key={message.id} className="iv-bubble iv-bubble--ai">
              {by}
              {message.paragraphs.map((block, i) =>
                isList(block) ? (
                  // biome-ignore lint/suspicious/noArrayIndexKey: blocks of one answer, fixed
                  <ul key={i} className="iv-bubble__list">
                    {block.list.map((item, j) => (
                      // biome-ignore lint/suspicious/noArrayIndexKey: points of one list, fixed
                      <li key={j}>{item}</li>
                    ))}
                  </ul>
                ) : (
                  // biome-ignore lint/suspicious/noArrayIndexKey: blocks of one answer, fixed
                  <p key={i}>{block}</p>
                ),
              )}
              {message.sources && message.sources.length > 0 && (
                <ul className="iv-sources" aria-label={tx('ui.chat.sources', locale)}>
                  {message.sources.map((source) => (
                    <li key={source.href}>
                      <a className="iv-source" href={source.href}>
                        <Icon name={source.icon} />
                        <span>{source.label}</span>
                      </a>
                    </li>
                  ))}
                </ul>
              )}
              {message.actions && message.actions.length > 0 && (
                <div className="iv-bubble__actions">
                  {message.actions.map((action) => (
                    <As
                      key={action.href}
                      className="iv-button iv-button--secondary iv-button--sm"
                      href={action.href}
                    >
                      {action.label}
                    </As>
                  ))}
                </div>
              )}
              {message.foot && (
                <div className={cx('iv-bubble__foot', message.footDone && 'iv-bubble__foot--done')}>
                  {message.foot}
                </div>
              )}
            </div>
          ),
        )}
        {onVideo && welcome && videoCapped && (
          <div
            className="iv-chat__invite"
            role="note"
            style={{ cursor: 'default', background: 'var(--surface-alt)' }}
          >
            {photo && <Portrait src={photo} size={40} />}
            <span className="iv-chat__invitetext">
              <b>{tx('ui.chat.invite.capped', locale)}</b>
              <span>{tx('ui.chat.invite.capped.text', locale)}</span>
            </span>
          </div>
        )}
        {onVideo && welcome && !videoCapped && (
          <button type="button" className="iv-chat__invite" onClick={onVideo}>
            {photo && <Portrait src={photo} size={40} />}
            <span className="iv-chat__invitetext">
              <b>{tx('ui.chat.invite', locale)}</b>
              <span>{tx('ui.chat.invite.text', locale)}</span>
            </span>
            <span className="iv-chat__invitego">
              <Icon name="videocam" />
            </span>
          </button>
        )}
      </div>
      {!capped &&
        !answering &&
        suggestions &&
        suggestions.length > 0 &&
        (suggestionsTitle ? (
          // biome-ignore lint/a11y/useSemanticElements: buttons that send a question, not a form group (D2 v156)
          <div className="iv-suggest" role="group" aria-label={suggestionsTitle}>
            {!suggestionsUntitled && (
              <p className="iv-t-caption iv-muted iv-suggest__title">{suggestionsTitle}</p>
            )}
            {suggestionButtons}
          </div>
        ) : (
          <div className="iv-suggest">{suggestionButtons}</div>
        ))}
      {/* One region, there from the start, so that each state is said once as it comes: a region
          mounted with its text already in it is not read by every screen reader. */}
      <p className="iv-sr" role="status">
        {dictation
          ? tx('ui.chat.dictating', locale)
          : input.dictated
            ? tx('ui.chat.dictated', locale)
            : allowed
              ? tx('ui.dictate.allowed', locale)
              : ''}
      </p>
      {capped && <div className="iv-chat__notice-wrap">{capped}</div>}
      {micRefused && !dictation && !capped && (
        <div className="iv-banner iv-chat__notice" role="alert">
          <Icon name="info" />
          <div className="iv-banner__body">
            <b>{tx('ui.chat.mic.title', locale)}</b>
            {tx(
              micRefusal?.canAsk
                ? 'ui.dictate.refused.ask'
                : micRefused.device === 'phone' || micRefusal
                  ? 'ui.chat.mic.phone'
                  : 'ui.chat.mic.browser',
              locale,
            )}
            {micRefusal && !micRefusal.canAsk && (
              <div className="iv-banner__actions">
                <Button
                  variant="secondary"
                  size="sm"
                  icon="settings"
                  onClick={micRefusal.onOpenSettings}
                >
                  {tx('ui.dictate.settings', locale)}
                </Button>
              </div>
            )}
          </div>
          <IconButton
            icon="close"
            size="sm"
            label={tx('ui.chat.mic.close', locale)}
            onClick={micRefused.onDismiss}
          />
        </div>
      )}
      {dictation && !capped ? (
        <div className="iv-chat__composer iv-chat__composer--dictating" ref={listen}>
          <p className="iv-chat__dictate">
            <span className="iv-chat__level" aria-hidden="true">
              <i />
              <i />
              <i />
              <i />
              <i />
            </span>
            {/* The words heard are not read one by one: only the state is announced. */}
            <span className={cx('iv-chat__heard', !dictation.heard && 'is-waiting')}>
              {dictation.heard || tx('ui.chat.listening', locale)}
            </span>
          </p>
          <Button variant="tertiary" size="sm" onClick={dictation.onCancel}>
            {tx('ui.chat.dictate.cancel', locale)}
          </Button>
          <Button size="sm" onClick={dictation.onFinish}>
            {tx('ui.chat.dictate.finish', locale)}
          </Button>
        </div>
      ) : (
        <form className="iv-chat__composer" onSubmit={submit}>
          {input.dictated && !capped ? (
            <div className="iv-input iv-chat__area">
              <textarea
                ref={area}
                rows={1}
                aria-label={tx('ui.chat.question', locale)}
                value={input.value}
                onChange={(event) => write(event.target.value)}
                onKeyDown={(event) => {
                  // Enter sends, Shift+Enter goes to the line.
                  if (event.key !== 'Enter' || event.shiftKey) return
                  event.preventDefault()
                  if (input.value.trim() && !answering) onSend()
                }}
              />
            </div>
          ) : (
            <div className="iv-input">
              <input
                ref={field}
                type="text"
                aria-label={tx('ui.chat.question', locale)}
                placeholder={tx(capped ? 'ui.chat.capped' : 'ui.chat.placeholder', locale)}
                value={capped ? '' : input.value}
                disabled={Boolean(capped)}
                onChange={(event) => write(event.target.value)}
              />
            </div>
          )}
          {onDictate && (
            <IconButton
              icon="mic"
              label={tx('ui.chat.dictate', locale)}
              disabled={Boolean(capped)}
              onClick={onDictate}
            />
          )}
          <IconButton
            icon="send"
            variant="filled"
            type="submit"
            label={tx('ui.chat.send', locale)}
            disabled={Boolean(capped) || Boolean(answering)}
            aria-describedby={answering && !capped ? waitId : undefined}
          />
        </form>
      )}
      {answering && !capped && !dictation && (
        <p className="iv-chat__wait" id={waitId}>
          {tx('ui.chat.wait', locale)}
        </p>
      )}
      <p className="iv-chat__ai">
        {tx(float?.office || office ? 'ui.chat.r11.short' : 'ui.chat.r11', locale)}
      </p>
    </section>
  )
}

/**
 * What a ViewContainer says in its foot after « Épingler à l'accueil », « Retirer » or « Exporter en
 * PDF » (D0 v108): one compact StatusBanner at a time (`div.iv-banner.iv-view__msg`), never a toast
 * alone. `max_pins`: the home holds its maximum, the view is not pinned and its button stays;
 * `pin_failed`: a network failure, a new click retries; `pin_refused`: today's rights no longer
 * fill the view, its pin button goes; `unpin_failed`: the view is still pinned; `export_failed`:
 * « Réessayer » takes the place of « Exporter en PDF ».
 */
export type ViewNotice =
  | 'max_pins'
  | 'pin_failed'
  | 'pin_refused'
  | 'unpin_failed'
  | 'export_failed'

const NOTICE: Record<
  Exclude<ViewNotice, 'max_pins'>,
  { title: MessageKey; body: MessageKey; icon: IconName }
> = {
  pin_failed: { title: 'ui.view.pinfailed.title', body: 'ui.view.pinfailed', icon: 'warning' },
  pin_refused: { title: 'ui.view.pinrefused.title', body: 'ui.view.pinrefused', icon: 'block' },
  unpin_failed: {
    title: 'ui.view.unpinfailed.title',
    body: 'ui.view.unpinfailed',
    icon: 'warning',
  },
  export_failed: {
    title: 'ui.view.exportfailed.title',
    body: 'ui.view.exportfailed',
    icon: 'warning',
  },
}

/**
 * ViewContainer: a view the assistant generated (a chart, a table), with its date and sources,
 * « Épingler à l'accueil » and « Exporter en PDF ».
 *
 * D0 v108: `pinning` while core answers a pin (the button `aria-busy`); `exporting` while the PDF
 * is prepared (the button keeps its place and its words, « Préparation du PDF… », with its wait
 * line); `notice`, the one message of the foot. `max` is core's maximum of pins, written in the
 * `max_pins` message, and `manage` the link of that message to the home's pinned views (`as`: a
 * router's link).
 *
 * On a home (D1 v241 `AccueilVuesEpinglees`, D2 v159 `Main`): `pinnedHead` puts « Épinglée à
 * l'accueil » in the head and makes `onUnpin` the foot's « Retirer », secondary; `badge` takes its
 * place in the head (D1: « Plus disponible »); `quietExport`, « Exporter en PDF » as D1's home
 * draws it, tertiary.
 */
/** The lines of a home card's skeleton while its figures are read (D0 v146). */
const SKELETON_LINES = ['92%', '70%', '58%', '40%', '34%'] as const

export function ViewContainer({
  title,
  children,
  meta,
  loading,
  loadingLabel,
  pinned,
  onPin,
  onUnpin,
  onExport,
  onClose,
  wide,
  inThread,
  pinning,
  exporting,
  notice,
  max,
  manage,
  pinnedHead,
  pinnedWide,
  level = 3,
  badge,
  quietExport,
  locale,
}: {
  title: ReactNode
  children?: ReactNode
  /** « Chiffres au 30/09/2026. Sources : rapports de vos fonds. » */
  meta: ReactNode
  loading?: boolean
  /** What a view waiting for its figures says to assistive technologies. */
  loadingLabel?: string
  pinned?: boolean
  onPin?: () => void
  onUnpin?: () => void
  onExport?: () => void
  onClose?: () => void
  /** Follows the width of its container, with no maximum width (D0 v14 `.iv-wide`). */
  wide?: boolean
  /** In ChatPanel's thread, after its answer (D0 v103 `.iv-chat__view`): the log's full width. */
  inThread?: boolean
  pinning?: boolean
  exporting?: boolean
  notice?: ViewNotice
  max?: number
  manage?: { href: string; as?: ElementType }
  pinnedHead?: boolean
  /** A view pinned whole, its charts several: across a home's grid, side by side (D0 v146). */
  pinnedWide?: boolean
  /** The title's heading level, under the page's own (D1 v241's home: h4 under its h3). */
  level?: 2 | 3 | 4
  badge?: ReactNode
  quietExport?: boolean
} & WithLocale) {
  const Title = `h${level}` as const
  const Manage = manage?.as ?? 'a'
  const message =
    notice === 'max_pins' ? (
      <StatusBanner
        tone="warning"
        icon="info"
        className="iv-view__msg"
        title={fill(tx('ui.view.max.title', locale), { max: max ?? '' })}
        locale={locale}
      >
        {tx('ui.view.max', locale)}
        {manage && (
          <p className="iv-view__msgact">
            <Manage className="iv-link" href={manage.href}>
              {tx('ui.view.max.manage', locale)}
            </Manage>
          </p>
        )}
      </StatusBanner>
    ) : notice ? (
      <StatusBanner
        tone="error"
        icon={NOTICE[notice].icon}
        className="iv-view__msg"
        title={tx(NOTICE[notice].title, locale)}
        locale={locale}
      >
        {tx(NOTICE[notice].body, locale)}
      </StatusBanner>
    ) : null
  const mark = (
    <span className="iv-view__pinned">
      <Icon name="check-circle" size={pinnedHead ? 'sm' : undefined} />
      {tx('ui.view.pinned', locale)}
    </span>
  )
  return (
    <section
      className={cx(
        'iv-view',
        loading && 'iv-view--loading',
        wide && 'iv-wide',
        inThread && 'iv-chat__view',
        // A home's card (D0 v144): « Épinglée à l'accueil » goes under the title on a phone.
        pinnedHead && 'iv-view--pinnedcard',
        pinnedWide && 'iv-view--pinnedwide',
      )}
      aria-label={tx('ui.view.name', locale)}
      aria-busy={loading || undefined}
    >
      <div className="iv-view__head">
        <Title className="iv-view__title">
          <small>
            {tx('ui.view.by', locale)} <AiTag locale={locale} />
          </small>
          {title}
        </Title>
        {badge ?? (pinnedHead && pinned && mark)}
        {onClose && (
          <IconButton icon="close" label={tx('ui.view.close', locale)} onClick={onClose} />
        )}
      </div>
      {loading && pinnedHead ? (
        // A home's card (D0 v146): its title at once, its body a skeleton announced once.
        <div className="iv-view__body" role="status">
          <span className="iv-sr">{loadingLabel ?? tx('ui.view.loading', locale)}</span>
          {SKELETON_LINES.map((width) => (
            <span key={width} className="iv-skeleton" style={{ height: 20, width }} />
          ))}
        </div>
      ) : loading ? (
        // D2 v159 `PAR-10-vues` state 3: a table's skeleton, hidden; one sentence for assistive
        // technologies, the section being `aria-busy` (no live region per view).
        <div className="iv-view__body">
          <div className="iv-skeletontable" aria-hidden="true">
            <div className="iv-skeletontable__row iv-skeletontable__row--head" />
            <div className="iv-skeletontable__row" />
            <div className="iv-skeletontable__row" />
            <div className="iv-skeletontable__row" />
          </div>
          <p className="iv-sr">{loadingLabel ?? tx('ui.view.loading', locale)}</p>
        </div>
      ) : (
        <div className="iv-view__body">{children}</div>
      )}
      {/* A view waiting for its figures says so in its foot (D2 v159 `PAR-10-vues` state 3). */}
      {loading && !pinnedHead && meta && (
        <div className="iv-view__foot">
          <p className="iv-view__meta">{meta}</p>
        </div>
      )}
      {!loading && (
        <div className="iv-view__foot">
          <p className="iv-view__meta">{meta}</p>
          {message}
          {exporting && (
            <p className="iv-view__wait" role="status">
              {tx('ui.view.exporting.wait', locale)}
            </p>
          )}
          {pinnedHead ? null : pinned ? (
            <>
              {mark}
              {onUnpin && (
                <Button variant="tertiary" size="sm" onClick={onUnpin}>
                  {tx('ui.view.unpin', locale)}
                </Button>
              )}
            </>
          ) : (
            onPin &&
            notice !== 'pin_refused' && (
              <Button variant="secondary" size="sm" icon="pin" busy={pinning} onClick={onPin}>
                {tx('ui.view.pin', locale)}
              </Button>
            )
          )}
          {onExport &&
            (exporting ? (
              <Button
                variant={quietExport ? 'tertiary' : 'secondary'}
                size="sm"
                className="iv-view__busy"
                disabled
              >
                <span className="iv-view__spin" aria-hidden="true" />
                {tx('ui.view.exporting', locale)}
              </Button>
            ) : notice === 'export_failed' ? (
              <Button variant="secondary" size="sm" icon="refresh" onClick={onExport}>
                {tx('ui.retry', locale)}
              </Button>
            ) : (
              <Button
                variant={quietExport ? 'tertiary' : 'secondary'}
                size="sm"
                icon="download"
                onClick={onExport}
              >
                {tx('ui.view.export', locale)}
              </Button>
            ))}
          {pinnedHead && onUnpin && (
            <Button variant="secondary" size="sm" onClick={onUnpin}>
              {tx('ui.view.unpin', locale)}
            </Button>
          )}
        </div>
      )}
    </section>
  )
}

export type VideoState = 'connecting' | 'speaking' | 'listening' | 'thinking' | 'voice' | 'ended'

/** What stands in the frame instead of the feed (D1 v239, #389): connecting, failed, voice only. */
export type VideoStage = {
  /** The spinner of « Connexion à Claire… ». */
  spinner?: boolean
  /** The ghost's icon: `videocam` for a call that could not start, `mic` for the voice alone. */
  icon?: IconName
  title: ReactNode
  text?: ReactNode
}

/**
 * VideoFrame: the video session with the assistant, labelled « Claire, assistante IA » (D0 v30) (AI Act art.
 * 50), its state in words, captions, and mute, captions and end. The stream is the consumer's.
 *
 * The feed (D0 v35) fills the frame, framed on the top, named « Claire, l'assistante, à
 * l'image » as D0's guide asks: `stream`, the session's video element, which the kit places in
 * the feed, or before the first sound `still`, Claire's picture on its ink background
 * (`claire-fond-marine`). Ended,
 * `photo` (her portrait on its light background) sits above the duration, at 56 px.
 *
 * `mini` (D0 v52, `.iv-video--mini`): the bubble of an AssistantCompanion, while the person
 * browses. A ink card of 320 px: Claire in an 88 px disc, her portrait on its light background
 * (`photo`, required with `mini`, D0 v76: the chat's, standing out on the dark card; `still`
 * stays the full size's), « Claire, assistante IA » and the state beside it (`__who`), the captions across, then five buttons: the microphone, the
 * captions, « Passer à l'écrit » (the session ends and the written pane opens on the same
 * conversation), « Agrandir la vidéo » (the session full size) and « Terminer la session ».
 *
 * The moments of D1 v239 (#389), from the kit's own classes: `state` `connecting` (« Connexion »,
 * drawn as thinking) and `voice` (« Voix seule »), or none (a call that could not start);
 * `stage`, what stands in place of the feed at full size (the spinner while connecting, the ghost
 * of a failed call or of the voice alone); `badge`, the time left beside the bubble's state (a
 * warning under one minute). Each button of the bar shows when its action is given, in the
 * frames' order: « Réessayer l'appel vidéo », the microphone, the captions, « Passer à l'écrit »
 * or « Continuer par écrit » (`writeLabel`), « Agrandir la vidéo », « Terminer la session » or
 * « Annuler l'appel » (`endLabel`), « Fermer ».
 */
export function VideoFrame({
  state,
  stream,
  captions,
  showCaptions,
  onToggleCaptions,
  muted,
  onToggleMute,
  onEnd,
  endLabel = 'end',
  onWrite,
  writeLabel = 'write',
  onExpand,
  onRetry,
  onClose,
  actions,
  ended,
  stage,
  badge,
  portrait,
  still,
  photo,
  mini,
  locale,
}: {
  /** The state said beside the label; none for a call that could not start. */
  state?: VideoState
  /** The video element of the session; the kit places it in the named feed. */
  stream?: ReactNode
  /** Claire's picture on its ink background, before the first sound, at full size: a plain `src`. */
  still?: string
  /** Claire's portrait on its light background: the screen of the end, and the bubble's disc. */
  photo?: string
  captions?: ReactNode
  showCaptions?: boolean
  onToggleCaptions?: () => void
  muted?: boolean
  onToggleMute?: () => void
  onEnd?: () => void
  /** « Terminer la session », or « Annuler l'appel » while connecting. */
  endLabel?: 'end' | 'cancel'
  /**
   * Actions of the bubble's own, before the others (D1 v267 `AssistantVideoMicroEtats`: « J'ai
   * autorisé le micro », « Voir comment autoriser le micro »): an icon and its label each.
   */
  actions?: { icon: IconName; label: string; onClick: () => void }[]
  /** Back to writing, on the same conversation. */
  onWrite?: () => void
  /** « Passer à l'écrit » during a call, « Continuer par écrit » once it could not go on. */
  writeLabel?: 'write' | 'continue'
  onExpand?: () => void
  /** « Réessayer l'appel vidéo ». */
  onRetry?: () => void
  /** « Fermer »: the bubble of a call refused by the day's cap. */
  onClose?: () => void
  /** Once ended: the duration and where the summary is. */
  ended?: { title: ReactNode; text: ReactNode }
  /** What stands in place of the feed, at full size. */
  stage?: VideoStage
  /** The time left, beside the bubble's state. */
  badge?: { text: ReactNode; warning?: boolean }
  portrait?: boolean
} & (
  | { mini?: undefined }
  | {
      /** The bubble of an AssistantCompanion (D0 v52); its two ways to another form, if given here. */
      mini: true | { onWrite: () => void; onExpand: () => void }
      /** The bubble's disc has only this picture (D0 v76): it is required with `mini`. */
      photo: string
    }
) &
  WithLocale) {
  const isEnded = state === 'ended' && !mini
  const write = onWrite ?? (typeof mini === 'object' ? mini.onWrite : undefined)
  const expand = onExpand ?? (typeof mini === 'object' ? mini.onExpand : undefined)
  // The bubble's disc takes the light portrait (D0 v76); the frame at full size, the ink one.
  const picture = mini ? photo : still
  const shownStage = mini ? undefined : stage
  const label = <span className="iv-video__label">{tx('ui.video.label', locale)}</span>
  const status = state && (
    <span
      className={cx(
        'iv-video__state',
        (state === 'thinking' || state === 'connecting') && 'iv-video__state--think',
      )}
      role="status"
    >
      <i />
      {tx(`ui.video.${state}`, locale)}
    </span>
  )
  const hasBar = Boolean(
    actions?.length ||
      onRetry ||
      onToggleMute ||
      onToggleCaptions ||
      write ||
      expand ||
      onEnd ||
      onClose,
  )
  return (
    <section
      className={cx(
        'iv-video',
        showCaptions && !!captions && !isEnded && 'iv-video--captions',
        isEnded && 'iv-video--ended',
        portrait && !mini && 'iv-video--portrait',
        mini && 'iv-video--mini',
      )}
      aria-label={tx('ui.video.name', locale)}
    >
      {isEnded ? (
        <div className="iv-video__stage">
          {photo && (
            <span className="iv-avatar iv-avatar--photo iv-avatar--lg">
              <img src={photo} alt="" width={56} height={56} />
            </span>
          )}
          <p>
            <b>{ended?.title ?? tx('ui.video.ended', locale)}</b>
          </p>
          {ended?.text && <p>{ended.text}</p>}
        </div>
      ) : shownStage ? (
        <div className="iv-video__stage">
          {shownStage.spinner ? (
            <span className="iv-spinner" aria-hidden="true" />
          ) : (
            <span className="iv-video__ghost">
              <Icon name={shownStage.icon ?? 'videocam'} />
            </span>
          )}
          <p>
            <b>{shownStage.title}</b>
          </p>
          {shownStage.text && <p>{shownStage.text}</p>}
        </div>
      ) : stream || picture ? (
        <div
          className="iv-video__feed"
          role="img"
          aria-label={tx('ui.video.feed', locale)}
          style={stream ? undefined : { backgroundImage: `url(${JSON.stringify(picture)})` }}
        >
          {stream}
        </div>
      ) : (
        <div className="iv-video__stage" aria-hidden="true">
          <span className="iv-video__ghost">
            <Icon name="videocam" />
          </span>
          <span>{tx('ui.video.placeholder', locale)}</span>
        </div>
      )}
      {mini ? (
        <div className="iv-video__who">
          {label}
          {badge ? (
            <span className="iv-hstack" style={{ gap: 6 }}>
              {status}
              <span
                className={cx(
                  'iv-badge iv-tnum',
                  badge.warning ? 'iv-badge--warning' : 'iv-badge--plain',
                )}
              >
                {badge.text}
              </span>
            </span>
          ) : (
            status
          )}
        </div>
      ) : (
        label
      )}
      {!isEnded && (
        <>
          {!mini && status}
          {showCaptions && captions && <p className="iv-video__captions">{captions}</p>}
          {hasBar && (
            <div className="iv-video__bar">
              {actions?.map((action) => (
                <IconButton
                  key={action.label}
                  icon={action.icon}
                  label={action.label}
                  onClick={action.onClick}
                />
              ))}
              {onRetry && (
                <IconButton icon="refresh" label={tx('ui.video.retry', locale)} onClick={onRetry} />
              )}
              {onToggleMute && (
                <IconButton
                  icon="mic"
                  label={tx('ui.video.mute', locale)}
                  aria-pressed={!!muted}
                  onClick={onToggleMute}
                />
              )}
              {onToggleCaptions && (
                <IconButton
                  icon="captions"
                  label={tx('ui.video.captions', locale)}
                  aria-pressed={!!showCaptions}
                  onClick={onToggleCaptions}
                />
              )}
              {write && (
                <IconButton
                  icon="assistant"
                  label={tx(
                    writeLabel === 'continue' ? 'ui.video.continue' : 'ui.video.write',
                    locale,
                  )}
                  onClick={write}
                />
              )}
              {expand && (
                <IconButton
                  icon="fullscreen"
                  label={tx('ui.video.expand', locale)}
                  onClick={expand}
                />
              )}
              {onEnd && (
                <IconButton
                  icon="call-end"
                  label={tx(endLabel === 'cancel' ? 'ui.video.cancel' : 'ui.video.end', locale)}
                  className="iv-video__end"
                  onClick={onEnd}
                />
              )}
              {onClose && (
                <IconButton icon="close" label={tx('ui.video.close', locale)} onClick={onClose} />
              )}
            </div>
          )}
        </>
      )}
    </section>
  )
}

/** The three forms of the companion, one at a time (D0 v52). */
export type CompanionForm = 'chat' | 'video' | 'mini'

/**
 * AssistantCompanion (D0 v52): the discreet form of the assistant once the person leaves its page
 * for another screen (the assistant opened it, « Ouvrir le suivi », or the person called it from
 * there, « Demander à l'assistante »): the conversation follows, at the bottom of the window on
 * the end side, without hiding or holding the page. One form at a time: the written pane (`chat`,
 * a ChatPanel with `float`), the video bubble (`video`, a VideoFrame with `mini`), or the reduced
 * form (`.iv-companion__mini`: Claire's portrait, her name with the AI tag, « Reprendre la
 * conversation », « Nouvelle réponse » once an answer came in, or « Appel terminé » after a call,
 * and « Fermer l'assistante »).
 *
 * The region (`div.iv-companion`, level 4: over the page and its pinned bars, under the drawers,
 * the dialogs and the toasts) is no dialog: no scrim, no focus trap, the page stays usable. It is
 * drawn at the end of the nearest `.iv-app`, and sits over what stays at the top and the bottom
 * (`--iv-sticky-top`, `--iv-sticky-bottom`). As it opens and at each change of form, the focus
 * goes into the new form (the pane's field, the bubble's microphone, the reduced form's button);
 * as it closes, it goes back to what had it as the region opened, or else to the main content.
 * While it is shown, the toasts move beside (`.iv-toasts--beside`). The screen shows it only while
 * a conversation is under way, never on the assistant's page nor during the full-size video.
 */
export function AssistantCompanion({
  form,
  chat,
  video,
  mini,
  photo,
  locale,
}: {
  form: CompanionForm
  /** The written pane: a ChatPanel with `float` and `onClose`. */
  chat?: ReactNode
  /** The video bubble: a VideoFrame with `mini` and `photo` (its disc's portrait, D0 v76). */
  video?: ReactNode
  /** The reduced form: back to the pane, the close, and what its line says (resume by default). */
  mini: { onOpen: () => void; onClose: () => void; hint?: 'resume' | 'new' | 'ended' }
  /** Claire's portrait, on its light background, in the reduced form (40 px). */
  photo?: string
} & WithLocale) {
  const anchor = useRef<HTMLSpanElement>(null)
  const region = useRef<HTMLDivElement>(null)
  const [layer, setLayer] = useState<HTMLElement | null>(null)
  useLayoutEffect(() => {
    const root = anchor.current?.closest<HTMLElement>('.iv-app') ?? document.body
    const node = document.createElement('div')
    node.setAttribute('data-iv-companion', '')
    root.append(node)
    setLayer(node)
    return () => node.remove()
  }, [])
  // While the region is shown, the toasts go beside it.
  useEffect(() => companionShown.add(), [])
  // The focus at the opening is where it goes back at the close.
  const opener = useRef<HTMLElement | null>(null)
  useLayoutEffect(() => {
    opener.current = document.activeElement instanceof HTMLElement ? document.activeElement : null
    return () => {
      const at = document.activeElement
      const lost = !at || at === document.body || Boolean(region.current?.contains(at))
      if (!lost) return
      const back =
        opener.current?.isConnected && opener.current !== document.body ? opener.current : undefined
      ;(back ?? document.querySelector<HTMLElement>('main, [role="main"]'))?.focus()
    }
  }, [])
  // The focus goes into each new form.
  useLayoutEffect(() => {
    const box = region.current
    if (!layer || !box) return
    const into = {
      chat: '.iv-chat__composer input, .iv-chat__composer textarea, .iv-chat__composer button',
      video: '.iv-video__bar button',
      mini: '.iv-companion__open',
    }[form]
    box.querySelector<HTMLElement>(into)?.focus()
  }, [form, layer])
  const hint = mini.hint ?? 'resume'
  const reduced = (
    <div className="iv-companion__mini">
      <button type="button" className="iv-companion__open" onClick={mini.onOpen}>
        {photo && <Portrait src={photo} size={40} />}
        <span className="iv-companion__text">
          <span className="iv-companion__name">
            {tx('ui.chat.by', locale)} <AiTag locale={locale} />
          </span>
          <span className={cx('iv-companion__hint', hint === 'new' && 'is-new')} role="status">
            {tx(`ui.companion.${hint}`, locale)}
          </span>
        </span>
      </button>
      <IconButton icon="close" label={tx('ui.chat.close', locale)} onClick={mini.onClose} />
    </div>
  )
  if (!layer) return <span hidden ref={anchor} />
  return createPortal(
    <div className="iv-companion iv-anim-enter" ref={region}>
      {form === 'chat' ? chat : form === 'video' ? video : reduced}
    </div>,
    layer,
  )
}
