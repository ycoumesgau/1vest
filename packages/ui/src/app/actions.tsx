import type { AnchorHTMLAttributes, ButtonHTMLAttributes, ElementType, ReactNode } from 'react'
import { cx, Icon, tx, type WithLocale } from '../core'
import { counted } from '../helpers'
import type { IconName } from '../icons'

export type ButtonVariant = 'primary' | 'secondary' | 'tertiary' | 'danger'
export type ButtonSize = 'sm' | 'md' | 'lg'

type ButtonOwnProps = {
  variant?: ButtonVariant
  size?: ButtonSize
  /** Full width (with `lg`, the main action of a phone screen). */
  block?: boolean
  icon?: IconName
  /** In progress: `aria-busy`, the label stays for screen readers. */
  busy?: boolean
  children: ReactNode
}

const buttonClass = ({ variant = 'primary', size = 'md', block }: ButtonOwnProps) =>
  cx(
    'iv-button',
    `iv-button--${variant}`,
    size !== 'md' && `iv-button--${size}`,
    block && 'iv-button--block',
  )

/**
 * Button (design system, App · Actions): one primary per screen or dialog; `danger` for an
 * irreversible action, always followed by a confirmation. A disabled button keeps its focus
 * (`aria-disabled`) and says why next to it.
 */
export function Button({
  variant,
  size,
  block,
  icon,
  busy,
  children,
  className,
  type = 'button',
  disabled,
  onClick,
  ...rest
}: ButtonOwnProps & Omit<ButtonHTMLAttributes<HTMLButtonElement>, 'children'>) {
  return (
    <button
      // A disabled or busy button keeps its focus (aria-disabled) but neither submits its form
      // nor runs its action: it becomes a plain button with no handler. No closure, so a server
      // component may render it.
      type={disabled || busy ? 'button' : type}
      className={cx(buttonClass({ variant, size, block, children }), className)}
      aria-busy={busy || undefined}
      aria-disabled={disabled || undefined}
      onClick={disabled || busy ? undefined : onClick}
      {...rest}
    >
      {icon && <Icon name={icon} size="sm" />}
      {children}
    </button>
  )
}

/** A link styled as a button, for a navigation; `as` takes a router's link (Next's `Link`). */
export function ButtonLink({
  as: As = 'a',
  variant,
  size,
  block,
  icon,
  children,
  className,
  ...rest
}: Omit<ButtonOwnProps, 'busy'> &
  Omit<AnchorHTMLAttributes<HTMLAnchorElement>, 'children'> & { as?: ElementType }) {
  return (
    <As className={cx(buttonClass({ variant, size, block, children }), className)} {...rest}>
      {icon && <Icon name={icon} size="sm" />}
      {children}
    </As>
  )
}

/**
 * IconButton: an icon alone, named for assistive technologies by `label`. A `badge` counts
 * what happened (the bell's unread notifications, D0 v85): neutral, inside the button, « 99+ »
 * at most, none at zero; the label says it too. `badgeTone="danger"` is the sheet's red count,
 * which no screen of the three spaces uses (D0 v89): kept for the sheet, never for a
 * notification.
 */
export function IconButton({
  icon,
  label,
  variant = 'plain',
  badge,
  badgeTone = 'neutral',
  size = 'md',
  className,
  type = 'button',
  ...rest
}: {
  icon: IconName
  label: string
  variant?: 'plain' | 'outline' | 'filled'
  /**
   * A count shown on the button (unread notifications); the label must hold what it shows
   * (« Notifications, 3 non lues »; « plus de 99 » for « 99+ »), WCAG 2.5.3.
   */
  badge?: number
  badgeTone?: 'neutral' | 'danger'
  size?: 'sm' | 'md'
} & Omit<ButtonHTMLAttributes<HTMLButtonElement>, 'children'>) {
  const count = counted(badge)
  const neutral = count > 0 && badgeTone === 'neutral'
  const button = (
    <button
      type={type}
      className={cx('iv-iconbtn', variant !== 'plain' && `iv-iconbtn--${variant}`, className)}
      aria-label={label}
      {...rest}
    >
      <Icon name={icon} size={size} />
      {neutral && (
        <span className="iv-iconbtn__badge iv-iconbtn__badge--neutral" aria-hidden="true">
          {count > 99 ? '99+' : count}
        </span>
      )}
    </button>
  )
  if (neutral || count === 0) return button
  return (
    <span className="iv-iconbtn-wrap">
      {button}
      <span className="iv-iconbtn__badge" aria-hidden="true">
        {count > 99 ? '99+' : count}
      </span>
    </span>
  )
}

/**
 * TextButton (kit addition, asked by D1): an inline text action, the style of ProposedField's
 * « Annuler », with a 44 px target.
 */
export function TextButton({
  children,
  className,
  type = 'button',
  ...rest
}: ButtonHTMLAttributes<HTMLButtonElement>) {
  return (
    <button type={type} className={cx('iv-proposed__undo', className)} {...rest}>
      {children}
    </button>
  )
}

/**
 * A text link of the apps (`.iv-link`), `accent` on a light ground uses `bronze-ink`. `alone`: the
 * link stands alone on its line (`.iv-link--alone`), so under 600 px it is a 44 px target (D0
 * v19); a link inside a sentence keeps its line.
 */
export function Link({
  accent,
  alone,
  back,
  className,
  external,
  children,
  locale,
  ...rest
}: {
  accent?: boolean
  alone?: boolean
  /**
   * The back link of a page's head (D0 v34, `.iv-link--back`), above the title of a detail page:
   * named by the page it leads to (« Souscriptions »), never « Retour » alone; after a chevron.
   * One per page; 44 px high under 600 px.
   */
  back?: boolean
  /** Opens elsewhere: an icon and the words « nouvelle fenêtre » for screen readers. */
  external?: boolean
} & AnchorHTMLAttributes<HTMLAnchorElement> &
  WithLocale) {
  return (
    <a
      className={cx(
        'iv-link',
        accent && 'iv-link--accent',
        alone && 'iv-link--alone',
        back && 'iv-link--back',
        className,
      )}
      {...(external ? { target: '_blank', rel: 'noreferrer' } : {})}
      {...rest}
    >
      {back && <Icon name="chevron-left" />}
      {children}
      {external && (
        <>
          <Icon name="open-in-new" size="sm" />
          <span className="iv-sr">{tx('ui.link.new_window', locale)}</span>
        </>
      )}
    </a>
  )
}
