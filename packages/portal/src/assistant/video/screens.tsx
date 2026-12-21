'use client'

import { type Locale, t } from '@1vest/i18n'
import { Button, cx, fill, Icon, List, ListItem, VideoFrame } from '@1vest/ui'
import { useRouter } from 'next/navigation'
import { type ComponentProps, type ReactNode, useEffect, useState } from 'react'
import { LatestView, useShownView } from '../pages'
import { CLAIRE_PHOTO, CLAIRE_STILL } from '../portrait'
import { useAssistant } from '../provider'
import { Split, useWidth } from '../split'
import { clock, isEnding, stateOf } from './bubble'
import { captionCharacters, captionPiece } from './captions'
import { LastAnswerCard, useLastAnswer } from './last-answer'
import { SESSION_MINUTES, useVideo } from './provider'

/** Whether the window is a phone's (INV-91 at 390 px, D1 v239 `MAssistantVideo`). */
function usePhone() {
  const [phone, setPhone] = useState(false)
  useEffect(() => {
    const query = window.matchMedia('(max-width: 839px)')
    const update = () => setPhone(query.matches)
    update()
    query.addEventListener('change', update)
    return () => query.removeEventListener('change', update)
  }, [])
  return phone
}

/** The two promises under the call (D1 v239): the voice is not kept, the limits are the chat's. */
function Promises({ locale, microphone }: { locale: Locale; microphone?: boolean }) {
  return (
    <List>
      <ListItem
        lead={<Icon name="mic" />}
        title={t('assistant.video.voice.kept', locale)}
        meta={
          microphone
            ? `${t('assistant.video.voice.kept.mic', locale)} ${t('assistant.video.voice.kept.text', locale)}`
            : t('assistant.video.voice.kept.text', locale)
        }
      />
      <ListItem
        lead={<Icon name="assistant" />}
        title={t('assistant.video.limits', locale)}
        meta={t('assistant.video.limits.text', locale)}
      />
    </List>
  )
}

/** The line under the frame: the clock's note, and its action. */
function Note({ icon, children }: { icon: ComponentProps<typeof Icon>['name']; children: string }) {
  return (
    <p className="iv-note" style={{ margin: 0 }}>
      <Icon name={icon} />
      <span>{children}</span>
    </p>
  )
}

/** « Temps restant : 2:46. … »: the time in bold tabular figures, as the frames set it. */
function TimeLeft({ text, time, minutes }: { text: string; time: string; minutes: number }) {
  const [before = '', after = ''] = text.split('{{time}}')
  return (
    <span>
      {fill(before, { minutes })}
      <b className="iv-tnum">{time}</b>
      {fill(after, { minutes })}
    </span>
  )
}

/**
 * INV-91 « Session vidéo » (D1 v239 `AssistantVideo`, `AssistantVideoConnexion`,
 * `AssistantVideoErreur`, `AssistantVideoFinProche`, `AssistantVideoFin`; at 390 px
 * `MAssistantVideo`, `MAssistantVideoEtats`): the call full size, its note and the way back to
 * writing, the two promises, and the view Claire drew beside it, from the shared conversation.
 * With no call, the assistant's page.
 */
export function VideoPage() {
  const v = useVideo()
  const a = useAssistant()
  const router = useRouter()
  const phone = usePhone()
  const s = v.snapshot
  const locale = a.locale
  // The side holds Claire's latest view until its close; with none, the call takes the whole
  // width. Beside it, the handle (D1 (suite) v24 `AssistantPoignee`), 50/50 at first.
  const view = useShownView()
  const hasView = view.shown !== null
  // Beside the call, the card « Dernière réponse de Claire » (#861), above the view if any.
  const last = useLastAnswer(hasView)
  // The call's column, whose width sets how much of a sentence the captions show.
  const [mainRef, mainWidth] = useWidth()
  // The worker's length once it started; before, the length the screens say by default.
  const minutes = s.seconds ? Math.max(1, Math.round(s.seconds / 60)) : SESSION_MINUTES
  useEffect(() => {
    if (s.phase === 'idle') router.replace(a.base)
  }, [s.phase, router, a.base])
  if (s.phase === 'idle' || s.phase === 'capped') return null

  const continueLink = (
    <button type="button" className="iv-link iv-t-footnote" onClick={() => v.toWriting('page')}>
      {t('assistant.video.continue', locale)}
    </button>
  )
  let frame: ReactNode
  let below: ReactNode
  let side = false
  if (s.phase === 'connecting') {
    frame = (
      <VideoFrame
        state="connecting"
        stage={{
          spinner: true,
          title: t('assistant.video.connecting.title', locale),
          text: t('assistant.video.connecting.text', locale),
        }}
        onToggleMute={v.toggleMute}
        muted={s.muted}
        onToggleCaptions={v.toggleCaptions}
        showCaptions={v.captions}
        onEnd={v.end}
        endLabel="cancel"
        portrait={phone}
        locale={locale}
      />
    )
    below = (
      <div className="iv-hstack" style={{ justifyContent: 'space-between', gap: '8px 16px' }}>
        <Note icon="clock">{fill(t('assistant.video.connecting.note', locale), { minutes })}</Note>
        {continueLink}
      </div>
    )
  } else if (s.phase === 'failed' && s.failure && s.failure !== 'start') {
    // D1 v267 `AssistantVideoMicro`, `MAssistantVideoMicro`, `AssistantVideoMicroEtats` (#712);
    // v268 `AssistantVideoMicroOccupe`, `MAssistantVideoMicroOccupe` (#717); in the mobile app,
    // v267's « dans l'application » (#714).
    const failure = s.failure
    const app = failure === 'mic-app'
    const missing = failure === 'mic-missing'
    const busy = failure === 'mic-busy'
    frame = (
      <VideoFrame
        stage={{
          icon: 'mic',
          title: t(
            missing
              ? 'assistant.video.mic.missing.title'
              : busy
                ? 'assistant.video.mic.busy.title'
                : 'assistant.video.mic.title',
            locale,
          ),
          text: t(
            missing
              ? 'assistant.video.mic.missing.text'
              : busy
                ? 'assistant.video.mic.busy.text'
                : 'assistant.video.mic.text',
            locale,
          ),
        }}
        portrait={phone}
        locale={locale}
      />
    )
    const still = failure === 'mic-still'
    const title =
      failure === 'mic-blocked' || app
        ? t('assistant.video.mic.blocked', locale)
        : still
          ? t('assistant.video.mic.still', locale)
          : failure === 'mic-refused'
            ? t('assistant.video.mic.refused', locale)
            : busy
              ? t('assistant.video.mic.busy', locale)
              : null
    const text = t(
      app
        ? 'assistant.video.mic.app.text'
        : failure === 'mic-blocked'
          ? phone
            ? 'assistant.video.mic.blocked.text.phone'
            : 'assistant.video.mic.blocked.text'
          : still
            ? phone
              ? 'assistant.video.mic.still.text.phone'
              : 'assistant.video.mic.still.text'
            : failure === 'mic-refused'
              ? 'assistant.video.mic.refused.text'
              : busy
                ? 'assistant.video.mic.busy.banner'
                : 'assistant.video.mic.missing.banner',
      locale,
    )
    // « Réessayer » only where it can succeed: a refusal the browser keeps would fail unasked.
    const [label, act] = app
      ? [t('assistant.video.mic.settings', locale), v.openSettings]
      : failure === 'mic-blocked' || still
        ? [t('assistant.video.mic.allowed', locale), v.microphoneAllowed]
        : failure === 'mic-refused'
          ? [t('assistant.video.mic.allow', locale), v.retry]
          : [t('assistant.video.retry', locale), v.retry]
    below = (
      <div
        className={cx('iv-banner', still ? 'iv-banner--error' : 'iv-banner--warning')}
        role={still ? 'alert' : 'status'}
        style={{ maxWidth: 'none' }}
      >
        <Icon name={still ? 'error' : 'warning'} />
        <div className="iv-banner__body">
          {title && <b>{title}</b>}
          {text}
          <div className="iv-banner__actions">
            <Button size="sm" onClick={act}>
              {label}
            </Button>
            <Button size="sm" variant="secondary" onClick={() => v.toWriting('page')}>
              {t('assistant.video.continue', locale)}
            </Button>
          </div>
        </div>
      </div>
    )
  } else if (s.phase === 'failed') {
    frame = (
      <VideoFrame
        stage={{
          icon: 'videocam',
          title: t('assistant.video.failed.title', locale),
          text: t('assistant.video.failed.text', locale),
        }}
        portrait={phone}
        locale={locale}
      />
    )
    below = (
      <div className="iv-banner iv-banner--error" role="alert" style={{ maxWidth: 'none' }}>
        <Icon name="error" />
        <div className="iv-banner__body">
          {!phone && <b>{t('assistant.video.failed.title', locale)}</b>}
          {fill(
            t(
              phone ? 'assistant.video.failed.banner.phone' : 'assistant.video.failed.banner',
              locale,
            ),
            { minutes },
          )}
          <div className="iv-banner__actions">
            <Button size="sm" onClick={v.retry}>
              {t('assistant.video.retry', locale)}
            </Button>
            <Button size="sm" variant="secondary" onClick={() => v.toWriting('page')}>
              {t('assistant.video.continue', locale)}
            </Button>
          </div>
        </div>
      </div>
    )
  } else if (s.phase === 'ended') {
    side = true
    frame = (
      <VideoFrame
        state="ended"
        photo={CLAIRE_PHOTO}
        ended={{
          title: t('assistant.video.ended.title', locale),
          text: t('assistant.video.ended.text', locale),
        }}
        portrait={phone}
        locale={locale}
      />
    )
    below = (
      <>
        <div
          className={phone ? undefined : 'iv-hstack'}
          style={phone ? { display: 'flex', flexDirection: 'column', gap: 8 } : { gap: '8px 12px' }}
        >
          <Button block={phone} onClick={() => v.toWriting('page')}>
            {t('assistant.video.continue', locale)}
          </Button>
          <Button
            block={phone}
            variant="secondary"
            onClick={() => {
              v.dismiss()
              router.push('/')
            }}
          >
            {t('assistant.video.close', locale)}
          </Button>
        </div>
        <Note icon="history">
          {t(
            phone || !hasView ? 'assistant.video.ended.note.phone' : 'assistant.video.ended.note',
            locale,
          )}
        </Note>
      </>
    )
  } else {
    side = true
    const ending = isEnding(v)
    const voice = s.videoLost
    frame = (
      <VideoFrame
        state={stateOf(s)}
        stream={voice ? undefined : <video ref={v.videoRef} autoPlay playsInline muted />}
        still={CLAIRE_STILL}
        stage={
          voice
            ? {
                icon: 'mic',
                title: t('assistant.video.voice.title', locale),
                text: t('assistant.video.voice.text', locale),
              }
            : undefined
        }
        // Two lines at most, that follow the voice (D0 v142).
        captions={captionPiece(s.captions, captionCharacters(mainWidth)) || undefined}
        showCaptions={v.captions}
        onToggleMute={v.toggleMute}
        muted={s.muted}
        onToggleCaptions={v.toggleCaptions}
        onWrite={phone ? () => v.toWriting('page') : undefined}
        onEnd={v.end}
        portrait={phone}
        locale={locale}
      />
    )
    const time = clock(v.left ?? minutes * 60)
    const short = phone
    const note = (
      <p className="iv-note" style={{ margin: 0 }}>
        <Icon name="clock" />
        <TimeLeft
          text={t(
            ending
              ? short
                ? 'assistant.video.left.ending.phone'
                : 'assistant.video.left.ending'
              : 'assistant.video.left',
            locale,
          )}
          time={time}
          minutes={minutes}
        />
      </p>
    )
    const after = ending ? (
      <Button size="sm" variant="secondary" onClick={v.end}>
        {t(short ? 'assistant.video.stop.phone' : 'assistant.video.stop.now', locale)}
      </Button>
    ) : (
      continueLink
    )
    below = (
      <div className="iv-hstack" style={{ justifyContent: 'space-between', gap: '8px 16px' }}>
        {note}
        {after}
      </div>
    )
  }
  const showPromises = s.phase !== 'ended' && !phone
  const promises = showPromises && (
    <Promises
      locale={locale}
      microphone={s.phase === 'failed' && !!s.failure && s.failure !== 'start'}
    />
  )
  // D1 (suite) v24 `AssistantPoignee`: a view beside the call, the handle between them; on a
  // phone, the view under the call. One tree, so that the call's video is never remounted.
  const split = !phone && side && hasView
  const card = side && last ? <LastAnswerCard last={last} phone={phone} /> : null
  return (
    <div className="asst-video">
      <Split
        on={split}
        className="asst-video__split"
        off="asst-video__cols"
        conversation={
          <div className="asst-video__main" ref={mainRef}>
            {frame}
            {below}
            {promises}
            {phone && card}
            {phone && side && hasView && <LatestView view={view} />}
          </div>
        }
        // A desktop too narrow for the handle: the view beside the call, wrapping under it.
        // Without a view, the card alone in a column of 360 px (D1 (suite) v6).
        view={(beside) =>
          phone ? null : beside || split ? (
            <div className="asst-video__side">
              {card}
              <LatestView view={view} />
            </div>
          ) : card ? (
            <div className="asst-video__side asst-video__side--card">{card}</div>
          ) : null
        }
      />
    </div>
  )
}
