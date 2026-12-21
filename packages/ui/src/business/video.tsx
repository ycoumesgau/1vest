'use client'

import { useEffect, useRef, useState } from 'react'
import { Button } from '../app/actions'
import { cx, fill, Icon, ofName, tx, type WithLocale } from '../core'

type Stage = 'poster' | 'wait' | 'ready' | 'fail'

/**
 * The video and its page on the host's site go together (D0 v49: a failure offers « Réessayer »
 * and the link to the host); without either, the still.
 */
type VideoSource =
  | {
      /** The address of the host's player, loaded at the click only. */
      src: string
      /** The video's page on its host's site, offered when the player does not load. */
      hostHref: string
    }
  | { src?: undefined; hostHref?: undefined }

/**
 * VideoBlock (D0 v49): the presentation video of a fund page, and its visual (INV-31, PAR-41,
 * previewed in BO-61). A poster of ours (16 by 9, no text in it, `alt=""`), its title written as
 * text over it (`__over`: « Présentation du fonds », then the fund's name, on a ink veil on the
 * text's side), and a play button named « Lire la vidéo de présentation d’… »; the figure carries
 * that name too. Nothing under the stage. Nothing of the host loads before the click (no player,
 * no tracker), and nothing plays by itself. After the click the focus stays in the frame: on
 * « Chargement du lecteur… », then on the host's player (an `iframe` with its `title`). When the
 * player has not loaded after `timeout`, « La vidéo ne se charge pas. », « Réessayer » and a link
 * to the video on its host's site.
 *
 * Without `src`, the fund has no video: the same poster and title, no button
 * (`.iv-videoblock--still`), never an empty « Vidéo à venir ». `demo`: the video played is a
 * public video taken as an example; « Exemple de démonstration » appears over it once it plays,
 * never on the poster nor around it. In a `.iv-box` the block goes flat by itself. In the app,
 * the click opens the host's player in the web view, on the same terms.
 */
export function VideoBlock({
  title,
  kicker,
  poster,
  src,
  hostHref,
  demo,
  timeout = 15000,
  className,
  locale,
}: {
  /** The fund's name, written over the poster. */
  title: string
  /** The line above it: « Présentation du fonds » by default. */
  kicker?: string
  /** The poster's address: an image of ours, 1280 by 720 px at least, with no text in it. */
  poster: string
  /** The video is an example: the demonstration mention shows over it once it plays. */
  demo?: boolean
  /** How long the player may take to load before the block says it does not (ms). */
  timeout?: number
  /** `iv-flat` outside a card, on a surface already raised. */
  className?: string
} & VideoSource &
  WithLocale) {
  const [stage, setStage] = useState<Stage>('poster')
  const wait = useRef<HTMLDivElement>(null)
  const frame = useRef<HTMLIFrameElement>(null)
  const box = useRef<HTMLDivElement>(null)
  const of = ofName(title, locale)
  // The focus follows the stage, inside the frame: the wait, the player, « Réessayer »; only
  // while it is still in the frame, or lost with the node that held it. A user who went on
  // elsewhere keeps their place.
  useEffect(() => {
    const at = document.activeElement
    if (at && at !== document.body && !box.current?.contains(at)) return
    if (stage === 'wait') wait.current?.focus()
    if (stage === 'ready') frame.current?.focus()
    if (stage === 'fail')
      box.current?.querySelector<HTMLElement>('.iv-videoblock__fail button')?.focus()
  }, [stage])
  useEffect(() => {
    if (stage !== 'wait') return
    const late = window.setTimeout(() => setStage('fail'), timeout)
    return () => window.clearTimeout(late)
  }, [stage, timeout])
  const start = () => setStage('wait')
  const still = !src
  return (
    <figure
      className={cx('iv-videoblock', still && 'iv-videoblock--still', className)}
      aria-label={still ? undefined : fill(tx('ui.video.name.fund', locale), { of })}
    >
      <div className="iv-videoblock__stage" ref={box}>
        {stage === 'poster' && (
          <>
            <img className="iv-videoblock__poster" src={poster} alt="" />
            <div className="iv-videoblock__over">
              <p className="iv-videoblock__kicker">{kicker ?? tx('ui.video.kicker', locale)}</p>
              <p className="iv-videoblock__title">{title}</p>
            </div>
            {!still && (
              <button
                type="button"
                className="iv-videoblock__play"
                aria-label={fill(tx('ui.video.play', locale), { of })}
                onClick={start}
              >
                <span>
                  <Icon name="play" />
                </span>
              </button>
            )}
          </>
        )}
        {src && (stage === 'wait' || stage === 'ready') && (
          <iframe
            ref={frame}
            className="iv-videoblock__frame"
            src={src}
            title={fill(tx('ui.video.frame', locale), { of })}
            allow="autoplay; fullscreen; picture-in-picture"
            allowFullScreen
            onLoad={() => setStage('ready')}
          />
        )}
        {demo && stage === 'ready' && (
          <span className="iv-demotag iv-demotag--inverse iv-videoblock__tag">
            {tx('ui.event.demo', locale)}
          </span>
        )}
        {stage === 'wait' && (
          <div className="iv-videoblock__wait" role="status" tabIndex={-1} ref={wait}>
            <span className="iv-spinner" aria-hidden="true" />
            {tx('ui.video.wait', locale)}
          </div>
        )}
        {stage === 'fail' && (
          <div className="iv-videoblock__fail" role="alert">
            <span>{tx('ui.video.fail', locale)}</span>
            <Button variant="secondary" size="sm" onClick={start}>
              {tx('ui.retry', locale)}
            </Button>
            {hostHref && (
              <a
                className="iv-link iv-link--alone"
                href={hostHref}
                target="_blank"
                rel="noreferrer"
              >
                {tx('ui.video.host', locale)}
                <Icon name="open-in-new" size="sm" />
                <span className="iv-sr">{tx('ui.link.new_window', locale)}</span>
              </a>
            )}
          </div>
        )}
      </div>
    </figure>
  )
}
