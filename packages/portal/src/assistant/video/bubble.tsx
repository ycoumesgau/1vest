'use client'

import { t } from '@1vest/i18n'
import { VideoFrame, type VideoState } from '@1vest/ui'
import { CLAIRE_PHOTO } from '../portrait'
import { useAssistant } from '../provider'
import type { Snapshot } from './call'
import { useVideo, type VideoApi } from './provider'

/** « 2:46 »: the time left as the frames write it. */
export const clock = (seconds: number) =>
  `${Math.floor(seconds / 60)}:${String(seconds % 60).padStart(2, '0')}`

/** Under a minute left, or the worker's warning said: the badge turns to a warning. */
export const isEnding = (
  v: Pick<VideoApi, 'left'> & { snapshot: Pick<Snapshot, 'ending' | 'phase'> },
) => v.snapshot.ending || v.snapshot.phase === 'closing' || (v.left !== null && v.left < 60)

/** The state said beside the label, from the call's phase and Claire's own state. */
export function stateOf(s: Snapshot): VideoState | undefined {
  switch (s.phase) {
    case 'connecting':
      return 'connecting'
    case 'running':
    case 'closing':
      return s.videoLost ? 'voice' : (s.agent ?? 'listening')
    case 'ended':
      return 'ended'
    default:
      return undefined
  }
}

/**
 * The video bubble that follows the person from page to page (D1 v239 `AssistantVideoEtats`, the
 * same at 1280 and 390 px; D0 v52 `iv-video--mini`): connecting, running with the time left,
 * voice only, under a minute, closing; refused (« Réessayer l'appel vidéo ») or capped; the
 * microphone refused, blocked, missing (D1 v267, #712), busy elsewhere (v268, #717), or refused to
 * the mobile app (v270, #722: « Ouvrir les réglages », « Continuer par écrit »). Ended, the
 * companion takes its reduced form, « Appel terminé ».
 */
export function VideoBubble() {
  const v = useVideo()
  const { locale } = useAssistant()
  const s = v.snapshot
  const common = { photo: CLAIRE_PHOTO, mini: true as const, locale }
  if (s.phase === 'failed' && s.failure && s.failure !== 'start') {
    // D1 v267-v268 `AssistantVideoMicroEtats` (#712, #717); a block still kept after the recheck is said as
    // a block.
    const blocked = s.failure === 'mic-blocked' || s.failure === 'mic-still'
    // In the mobile app (D1 v270, #722): the phone's settings, and « Continuer par écrit ».
    const app = s.failure === 'mic-app'
    const refused = s.failure === 'mic-refused'
    const busy = s.failure === 'mic-busy'
    return (
      <VideoFrame
        {...common}
        showCaptions
        captions={t(
          app
            ? 'assistant.video.mic.app.bubble'
            : blocked
              ? 'assistant.video.mic.blocked.bubble'
              : refused
                ? 'assistant.video.mic.refused.bubble'
                : busy
                  ? 'assistant.video.mic.busy.bubble'
                  : 'assistant.video.mic.missing.bubble',
          locale,
        )}
        actions={
          app
            ? [
                {
                  icon: 'mic',
                  label: t('assistant.video.mic.settings', locale),
                  onClick: v.openSettings,
                },
              ]
            : blocked
              ? [
                  {
                    icon: 'mic',
                    label: t('assistant.video.mic.allowed', locale),
                    onClick: v.microphoneAllowed,
                  },
                  { icon: 'info', label: t('assistant.video.mic.how', locale), onClick: v.expand },
                ]
              : refused
                ? [{ icon: 'mic', label: t('assistant.video.mic.allow', locale), onClick: v.retry }]
                : undefined
        }
        onRetry={blocked || refused || app ? undefined : v.retry}
        onWrite={() => v.toWriting('pane')}
        writeLabel="continue"
      />
    )
  }
  if (s.phase === 'failed') {
    return (
      <VideoFrame
        {...common}
        showCaptions
        captions={t('assistant.video.failed.bubble', locale)}
        onRetry={v.retry}
        onWrite={() => v.toWriting('pane')}
        writeLabel="continue"
      />
    )
  }
  if (s.phase === 'capped') {
    return (
      <VideoFrame
        {...common}
        showCaptions
        captions={t('assistant.video.capped.bubble', locale)}
        onWrite={() => v.toWriting('pane')}
        writeLabel="continue"
        onClose={v.dismiss}
      />
    )
  }
  if (s.phase === 'connecting') {
    return (
      <VideoFrame
        {...common}
        state="connecting"
        showCaptions
        captions={t('assistant.video.connecting.bubble', locale)}
        onWrite={() => v.toWriting('pane')}
        onEnd={v.end}
        endLabel="cancel"
      />
    )
  }
  const closing = s.phase === 'closing'
  const words = s.videoLost && !s.captions ? t('assistant.video.voice.bubble', locale) : s.captions
  return (
    <VideoFrame
      {...common}
      state={stateOf(s)}
      badge={v.left === null ? undefined : { text: clock(v.left), warning: isEnding(v) }}
      captions={words || undefined}
      showCaptions={v.captions}
      onToggleMute={closing ? undefined : v.toggleMute}
      muted={s.muted}
      onToggleCaptions={closing ? undefined : v.toggleCaptions}
      onWrite={() => v.toWriting('pane')}
      onExpand={closing || s.videoLost ? undefined : v.expand}
      onEnd={v.end}
    />
  )
}
