import type { ReactNode } from 'react'
import { cx, fill, tx, type WithLocale } from '../core'
import { initials } from '../helpers'
import { logoOnLight } from '../logos'

// ---------- EmailMessage (D0 v53) ----------

/** The six digits of a code, grouped by three with a no-break space: « 482 913 ». */
const grouped = (digits: string) => digits.replace(/(\d{3})(?=\d)/g, '$1 ')

/**
 * EmailMessage (D0 v53, foundations 12, brand guide 6): an e-mail of the demo drawn as it is
 * received, always on the light theme (`data-theme="light"`), for a preview (the e-mails' texts
 * in the back office, the gallery). The e-mail that leaves is built by `core`: a one-column table
 * with its styles inline, and a text version with the same sentences, the whole link and the
 * code. An e-mail says what happened or what is awaited in one or two sentences and leads to the
 * space: never an amount, a fund's name, a document's or a piece's name, bank details or an
 * attachment (rule 9). Its button is a link named by where it leads. `code` (E1, E2) writes the
 * six digits beside the link, grouped by three; `adviser` (E2) names the adviser and the firm
 * under the button, never in the head; `ignore` (E1 to E4, a request or an invitation) writes the brand guide's sentence (6.1, rule 5),
 * as `core` does; `preferences`, the
 * link to the notification settings, is left out for security (E1). R12 and R10 close every one.
 * `tag` writes « Exemple de démonstration » under the title, for an invented date (E10).
 * `compact`: the same, small, for a list of previews.
 */
export function EmailMessage({
  app = 'investor',
  title,
  greeting,
  tag,
  children,
  action,
  small,
  code,
  adviser,
  sign = 'wealth',
  ignore,
  preferences,
  compact,
  level = 1,
  locale,
}: (
  | {
      app?: 'investor'
      /** E1 from the application, E2 from the space: the six digits. */
      code?: { digits: string; from: 'app' | 'space' }
    }
  | {
      /** The partner space has no mobile application: its code is typed in the space. */
      app: 'partner'
      code?: { digits: string; from: 'space' }
    }
) & {
  /** One sentence: « Votre lien de connexion ». */
  title: string
  /** The person's name: « Bonjour Camille Vasseur, ». */
  greeting?: string
  /** « Exemple de démonstration » under the title (an invented date, E10). */
  tag?: boolean
  /** The paragraphs (`<p>`): what happened, in one or two sentences. */
  children?: ReactNode
  action: { label: string; href: string }
  /** Under the button: « Ce lien est valable 15 minutes et ne fonctionne qu'une fois. ». */
  small?: ReactNode
  /** E2: the adviser and the firm; `feminine` says « Votre conseillère ». */
  adviser?: { name: string; firm: string; feminine?: boolean }
  /** « L'équipe 1vest », or Investor Relations for an institutional team. */
  sign?: 'wealth' | 'ir'
  /** « Si vous n'êtes pas à l'origine de cette demande, ignorez cet e-mail. » (E1 to E4). */
  ignore?: boolean
  /** The link to the notification settings; left out for security. */
  preferences?: string
  compact?: boolean
  /** The title's level: 1 in an e-mail on its own, lower inside a page or a MailView. */
  level?: 1 | 2 | 3 | 4
} & WithLocale) {
  const Title = `h${level}` as const
  return (
    <article className={cx('iv-mail', compact && 'iv-mail--compact')} data-theme="light">
      <div className="iv-mail__card">
        <div className="iv-mail__brand">
          <span className="iv-cobrand__logos">
            <img className="iv-cobrand__ez" src={logoOnLight} alt={tx('ui.logo.alt', locale)} />
          </span>
          <span className="iv-mail__app">{tx(`app.${app}.name`, locale)}</span>
        </div>
        <Title className="iv-mail__title">{title}</Title>
        {tag && <p className="iv-mail__tag">{tx('ui.event.demo', locale)}</p>}
        {greeting && <p>{fill(tx('ui.mail.hello', locale), { name: greeting })}</p>}
        {children}
        <p className="iv-mail__action">
          <a className="iv-button iv-button--primary iv-mail__btn" href={action.href}>
            {action.label}
          </a>
        </p>
        {small && <p className="iv-mail__small">{small}</p>}
        {code && (
          <div className="iv-mail__code">
            <p>
              {tx(code.from === 'app' ? 'ui.mail.code.app' : `ui.mail.code.space.${app}`, locale)}
            </p>
            <b>{grouped(code.digits)}</b>
          </div>
        )}
        {adviser && (
          <div className="iv-mail__contact">
            <span className="iv-avatar" aria-hidden="true">
              {initials(adviser.name)}
            </span>
            <p>
              <span>{tx(adviser.feminine ? 'ui.mail.adviser.f' : 'ui.mail.adviser', locale)}</span>
              <b>{`${adviser.name}, ${adviser.firm}`}</b>
            </p>
          </div>
        )}
        <p className="iv-mail__sign">{tx(`ui.mail.sign.${sign}`, locale)}</p>
      </div>
      <footer className="iv-mail__foot">
        {ignore && <p>{tx('ui.mail.ignore', locale)}</p>}
        <p>{tx('ui.mail.security', locale)}</p>
        <p className="iv-mail__demo">
          <b>{tx('ui.mail.demo.lead', locale)}</b> {tx('ui.mail.demo.text', locale)}
        </p>
        {preferences && (
          <p>
            {tx(`ui.mail.why.${app}`, locale)}{' '}
            <a href={preferences}>{tx('ui.mail.preferences', locale)}</a>
          </p>
        )}
      </footer>
    </article>
  )
}

/**
 * MailView (D0 v53): a neutral mailbox around an EmailMessage, for a preview only: the subject,
 * the sender (« 1vest · Espace investisseur · Démo »), its address, the addressee and the time.
 * It imitates no real mailbox.
 */
export function MailView({
  subject,
  app = 'investor',
  address,
  to,
  time,
  dateTime,
  level = 3,
  children,
  locale,
}: {
  subject: string
  app?: 'investor' | 'partner'
  /** The demo mailbox's address; an example address in a preview. */
  address: string
  /** The addressee's name. */
  to: string
  /** As shown: « 28/11/2026 09:42 ». */
  time: string
  /** The same, machine-readable: « 2026-11-28T09:42 ». */
  dateTime?: string
  /** The subject's level in the page; the EmailMessage inside takes the next one. */
  level?: 1 | 2 | 3
  /** The EmailMessage. */
  children: ReactNode
} & WithLocale) {
  const Subject = `h${level}` as const
  return (
    <div className="iv-mailview">
      <header className="iv-mailview__head">
        <Subject className="iv-mailview__subject">{subject}</Subject>
        <AppIcon round />
        <p className="iv-mailview__from">
          <b>{tx(`ui.mail.sender.${app}`, locale)}</b>
          <span>{address}</span>
          <span>{fill(tx('ui.mail.to', locale), { name: to })}</span>
        </p>
        <time className="iv-mailview__time" dateTime={dateTime}>
          {time}
        </time>
      </header>
      {children}
    </div>
  )
}

// ---------- PushNotification (D0 v53) ----------

/** The E of the official logo, its first path, drawn white on ink by the tile. */
const letterE =
  'M169.68,214.14H41.22v-63.8h72.08c14.31,0,26.57-10.25,29.09-24.34l3.03-16.88H41.22v-62.5h129.54c2.64,0,4.78-2.14,4.78-4.78V10.19c0-2.64-2.14-4.78-4.78-4.78H7.51C3.36,5.41,0,8.77,0,12.92v234.92c0,4.15,3.36,7.51,7.51,7.51h162.16c4.15,0,7.51-3.36,7.51-7.51v-26.19c0-4.15-3.36-7.51-7.51-7.51'

/**
 * AppIcon (D0 v53): the application's tile, the E of the logo in white on ink (38 px; `lg`, the
 * home screen's 60 px; `round`, the sender's disc of a MailView). `badge` counts the actions
 * awaited, never the messages. Decorative: the name beside it says what it is.
 */
export function AppIcon({
  size = 'md',
  round,
  badge,
}: {
  size?: 'md' | 'lg'
  round?: boolean
  /** The actions awaited (a red disc); the text beside the icon says it too. */
  badge?: number
}) {
  return (
    <span
      className={cx('iv-appicon', size === 'lg' && 'iv-appicon--lg', round && 'iv-appicon--round')}
      aria-hidden="true"
    >
      <svg viewBox="-60 -40 300 340" aria-hidden="true">
        <path d={letterE} fill="currentColor" />
      </svg>
      {badge !== undefined && badge > 0 && <span className="iv-appicon__badge">{badge}</span>}
    </span>
  )
}

/**
 * PushNotification (D0 v53, foundations 12.1, brand guide 6.2): what the person sees of the
 * mobile application without opening it, for the mock-ups and the previews; the phone's system
 * draws the real one. « 1vest Démo », the time, a title that says alone what happened (40
 * signs at most) and a line (80 at most, two lines shown). Never an amount, a fund's name, a
 * document's or a person's name (rule 9). `banner`: the same, at the top of the screen over
 * another application. An open application shows a Toast instead.
 */
export function PushNotification({
  title,
  text,
  time,
  banner,
  locale,
}: {
  title: string
  text: string
  /** « maintenant », then the time, then « hier ». */
  time: string
  banner?: boolean
} & WithLocale) {
  return (
    <div className={cx('iv-push', banner && 'iv-push--banner')}>
      <AppIcon />
      <div className="iv-push__body">
        <p className="iv-push__meta">
          <span className="iv-push__app">{tx('ui.push.app', locale)}</span>
          <time>{time}</time>
        </p>
        <p className="iv-push__title">{title}</p>
        <p className="iv-push__text">{text}</p>
      </div>
    </div>
  )
}

const otherApp = [60, 90, 80, 95, 70, 85, 50]

/**
 * LockScreen (D0 v53, PushNotification's mock-ups): a phone's screen drawn around the
 * notifications, for a mock-up or a preview only; it imitates no real system. `locked` (the
 * default): the date, the time, then the notifications (`children`, PushNotification, one or
 * several, grouped by the system). `app`: another application open, in grey blocks, and the
 * notification (a `banner`) over it. `home`: the home screen, the application's icon with its
 * badge (the actions awaited) and its name. One image for assistive technologies, named by
 * `label` (« Écran verrouillé avec trois notifications de 1vest Démo »).
 */
export function LockScreen({
  form = 'locked',
  label,
  date,
  clock,
  badge,
  children,
  locale,
}: {
  form?: 'locked' | 'app' | 'home'
  /** What the image shows, said in one sentence. */
  label: string
  /** `locked`: « samedi 28 novembre ». */
  date?: string
  /** `locked`: « 09:41 ». */
  clock?: string
  /** `home`: the actions awaited, on the icon. */
  badge?: number
  /** `locked`: the notifications; `app`: the banner. */
  children?: ReactNode
} & WithLocale) {
  return (
    <div
      className={cx('iv-lockscreen', form !== 'locked' && `iv-lockscreen--${form}`)}
      role="img"
      aria-label={label}
    >
      {form === 'locked' && (
        <>
          <p className="iv-lockscreen__date">{date}</p>
          <p className="iv-lockscreen__clock">{clock}</p>
          <div className="iv-lockscreen__list">{children}</div>
        </>
      )}
      {form === 'app' && (
        <>
          <div className="iv-lockscreen__other" aria-hidden="true">
            {otherApp.map((width) => (
              <i key={width} style={{ width: `${width}%` }} />
            ))}
          </div>
          {children}
        </>
      )}
      {form === 'home' && (
        <div className="iv-lockscreen__grid">
          {otherApp.map((width) => (
            <span key={width} className="iv-lockscreen__tile" aria-hidden="true" />
          ))}
          <span className="iv-lockscreen__app">
            <AppIcon size="lg" badge={badge} />
            <span>{tx('ui.push.app', locale)}</span>
          </span>
        </div>
      )}
    </div>
  )
}
