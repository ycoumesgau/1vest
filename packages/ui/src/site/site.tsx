import { type ElementType, type ReactNode, useId } from 'react'
import type { LinkAs } from '../app/navigation'
import { cx, tx, type WithLocale } from '../core'
import { logoOnDark, logoOnLight } from '../logos'
import {
  accessibilityIcon,
  arrowRightMintIcon,
  arrowUpWhiteIcon,
  instagramIcon,
  linkedinIcon,
  playMintIcon,
  searchGreyIcon,
  xIcon,
  youtubeIcon,
} from './site-icons'
import { SiteSort } from './sort'

// The components of the institutional site (1vest.app) and of its newsroom, as the design
// system draws them (components Header, HeaderMobile, Footer, Breadcrumb, PageHeader, Tabs,
// Card, DateCard, Tag, Table, Filter, CallToAction, CarouselArrow, Alert, NewsroomHero,
// ProfileHeader, ArticleHeader). The site keeps its own light ground in every theme: these sit
// in a SiteStage (`.iv-stage`), which gives them their type and colours.

/** A link of the site: a portal may pass its router's link through `linkAs`. */
export type SiteLink = { label: ReactNode; href: string; current?: boolean }

function A({
  as: As = 'a',
  link,
  className,
  children,
}: {
  as?: ElementType
  link: SiteLink
  className?: string
  children?: ReactNode
}) {
  return (
    <As href={link.href} className={className} aria-current={link.current ? 'page' : undefined}>
      {children ?? link.label}
    </As>
  )
}

/** A CSS `url()` of an address from props, quoted and escaped, so it cannot end the value. */
const cssUrl = (address: string) => `url(${JSON.stringify(address)})`

/** The site's logo: always the file drawn for its ground, never the theme's. */
function SiteLogo({ onDark, style, locale }: { onDark?: boolean; style?: object } & WithLocale) {
  return (
    <img src={onDark ? logoOnDark : logoOnLight} alt={tx('ui.logo.alt', locale)} style={style} />
  )
}

/**
 * SiteStage: the ground of the site's components: white, grey (`alt`) or ink (`dark`), with the
 * site's type (IBM Plex Sans 300, ink). The site does not follow the app themes.
 */
export function SiteStage({
  tone = 'light',
  className,
  children,
}: {
  tone?: 'light' | 'alt' | 'dark'
  className?: string
  children: ReactNode
}) {
  return (
    <div className={cx('iv-stage', tone !== 'light' && `iv-stage--${tone}`, className)}>
      {children}
    </div>
  )
}

// ---------- Header ----------

export type Social = { network: 'linkedin' | 'x' | 'youtube' | 'instagram'; href: string }

const socialIcon = {
  linkedin: linkedinIcon,
  x: xIcon,
  youtube: youtubeIcon,
  instagram: instagramIcon,
} as const

/**
 * Header: the ink top bar (languages, quick links, accessibility, the share price) over the
 * white main bar (logo, the six sections, search). Under 600 px, or inside `.iv-m`, it becomes
 * HeaderMobile's bar.
 */
export function Header({
  languages,
  quick,
  accessHref,
  stock,
  nav,
  searchHref,
  homeHref = '/',
  linkAs,
  locale,
}: {
  /** « FR », « EN »…, the current one marked. */
  languages: SiteLink[]
  /** « Shareholders », « Limited Partners »… */
  quick?: SiteLink[]
  accessHref?: string
  /** The share price as published: « 00,00 € » and « +0,0 % ». */
  stock?: { price: ReactNode; change: ReactNode }
  nav: SiteLink[]
  searchHref: string
  homeHref?: string
} & LinkAs &
  WithLocale) {
  return (
    <header>
      <div className="iv-topbar">
        <nav className="iv-lang" aria-label={tx('ui.site.languages', locale)}>
          {languages.map((link) => (
            <A
              key={link.href}
              as={linkAs}
              link={link}
              className={link.current ? 'is-active' : undefined}
            />
          ))}
        </nav>
        <div className="iv-topbar__end">
          {quick && quick.length > 0 && (
            <nav className="iv-quick" aria-label={tx('ui.site.quick', locale)}>
              {quick.map((link) => (
                <A key={link.href} as={linkAs} link={link} />
              ))}
            </nav>
          )}
          {accessHref && (
            <A
              as={linkAs}
              className="iv-access"
              link={{ href: accessHref, label: tx('ui.site.access', locale) }}
            >
              <img src={accessibilityIcon} alt="" />
              {tx('ui.site.access', locale)}
            </A>
          )}
          {stock && (
            <span className="iv-stock">
              {tx('ui.site.stock', locale)} <b>{stock.price}</b> {stock.change}
            </span>
          )}
        </div>
      </div>
      <div className="iv-mainbar">
        <A as={linkAs} link={{ href: homeHref, label: '' }} className="iv-mainbar__home">
          <SiteLogo locale={locale} />
        </A>
        <nav aria-label={tx('ui.site.main', locale)}>
          {nav.map((link) => (
            <A key={link.href} as={linkAs} link={link} />
          ))}
        </nav>
        <A as={linkAs} link={{ href: searchHref, label: '' }} className="iv-mainbar__search">
          <img className="iv-search" src={searchGreyIcon} alt={tx('ui.site.search', locale)} />
        </A>
      </div>
    </header>
  )
}

/**
 * HeaderMobile: the site's bar on a phone: the current language, the logo, search and the menu
 * button (`aria-expanded` follows `menuOpen`).
 */
export function HeaderMobile({
  language,
  searchHref,
  homeHref = '/',
  menuOpen = false,
  menuId,
  onMenu,
  linkAs,
  locale,
}: {
  language: SiteLink
  searchHref: string
  homeHref?: string
  menuOpen?: boolean
  /** The id of the menu the button opens. */
  menuId?: string
  onMenu?: () => void
} & LinkAs &
  WithLocale) {
  return (
    <header className="iv-m">
      <div className="iv-topbar">
        <nav className="iv-lang" aria-label={tx('ui.site.languages', locale)}>
          <A as={linkAs} link={language} className="is-active" />
        </nav>
      </div>
      <div className="iv-mainbar">
        <A as={linkAs} link={{ href: homeHref, label: '' }} className="iv-mainbar__home">
          <SiteLogo locale={locale} style={{ width: 104 }} />
        </A>
        <A as={linkAs} link={{ href: searchHref, label: '' }} className="iv-mainbar__search">
          <img className="iv-search" src={searchGreyIcon} alt={tx('ui.site.search', locale)} />
        </A>
        <button
          type="button"
          className="iv-burger"
          aria-label={tx('ui.site.menu', locale)}
          aria-expanded={menuOpen}
          aria-controls={menuId}
          onClick={onMenu ? () => onMenu() : undefined}
        >
          <i />
        </button>
      </div>
    </header>
  )
}

// ---------- Footer ----------

/**
 * Footer: « Suivez-nous » and the networks, « Haut de page », then the logo and the columns of
 * links, on ink.
 */
export function Footer({
  social,
  columns,
  topHref = '#top',
  linkAs,
  locale,
}: {
  social: Social[]
  /** « Rester connecté », « Informations », each with its links. */
  columns: { title: ReactNode; links: SiteLink[] }[]
  /** The anchor of the page's top. */
  topHref?: string
} & LinkAs &
  WithLocale) {
  return (
    <footer className="iv-footer">
      <div className="iv-footer__social">
        <p className="iv-footer__label">{tx('ui.site.follow', locale)}</p>
        <div className="iv-footer__icons">
          {social.map((item) => (
            <a
              key={item.network}
              href={item.href}
              aria-label={tx(`ui.social.${item.network}`, locale)}
            >
              <img src={socialIcon[item.network]} alt="" />
            </a>
          ))}
        </div>
        <a className="iv-totop" href={topHref}>
          {tx('ui.site.top', locale)}
          <img src={arrowUpWhiteIcon} alt="" />
        </a>
      </div>
      <div className="iv-footer__links">
        <div>
          <SiteLogo onDark locale={locale} />
        </div>
        {columns.map((column, i) => (
          // biome-ignore lint/suspicious/noArrayIndexKey: columns of a fixed footer
          <div key={i}>
            <h4>{column.title}</h4>
            {column.links.map((link) => (
              <A key={link.href} as={linkAs} link={link} />
            ))}
          </div>
        ))}
      </div>
    </footer>
  )
}

// ---------- Breadcrumb, PageHeader, Tabs ----------

/** Breadcrumb: where the page sits; the last item is the page itself, not a link. */
export function Breadcrumb({ items, linkAs, locale }: { items: SiteLink[] } & LinkAs & WithLocale) {
  return (
    <nav aria-label={tx('ui.site.crumb', locale)}>
      <ol className="iv-crumb">
        {items.map((item, i) =>
          i === items.length - 1 ? (
            <li key={item.href} aria-current="page">
              {item.label}
            </li>
          ) : (
            <li key={item.href}>
              <A as={linkAs} link={item} />
            </li>
          ),
        )}
      </ol>
    </nav>
  )
}

/**
 * PageHeader: the photo band with its ink block (rounded top-right corner and bronze tab), the
 * breadcrumb above the page's title.
 */
export function PageHeader({
  crumb,
  title,
  image,
  linkAs,
  locale,
}: {
  crumb: SiteLink[]
  title: ReactNode
  /** The band's photo, decorative. */
  image?: string
} & LinkAs &
  WithLocale) {
  return (
    <div
      className="iv-pagehead"
      style={image ? { backgroundImage: cssUrl(image), backgroundSize: 'cover' } : undefined}
    >
      <nav className="iv-pagehead__crumb" aria-label={tx('ui.site.crumb', locale)}>
        {crumb.map((item, i) => (
          <span key={item.href}>
            {i > 0 && <span aria-hidden="true">{' › '}</span>}
            {i === crumb.length - 1 ? (
              <b aria-current="page">{item.label}</b>
            ) : (
              <A as={linkAs} link={item} />
            )}
          </span>
        ))}
      </nav>
      <div className="iv-pagehead__block">
        <span className="iv-pagehead__tab" />
        <h1>{title}</h1>
      </div>
    </div>
  )
}

/** Tabs: the sections of a business page (« Vue d'ensemble », « Stratégie »…), as links. */
export function Tabs({
  label,
  items,
  linkAs,
}: {
  /** The name of the list, for assistive technologies. */
  label: string
  items: SiteLink[]
} & LinkAs) {
  return (
    <nav aria-label={label}>
      <ul className="iv-tabs">
        {items.map((item) => (
          <li key={item.href}>
            <A as={linkAs} link={item} className={cx('iv-tab', item.current && 'is-active')} />
          </li>
        ))}
      </ul>
    </nav>
  )
}

// ---------- Tag, Card, DateCard ----------

/** Tag: « Capital », grey for a past state (« Cédée »), plain for a category; a link if `href`. */
export function Tag({
  tone,
  href,
  linkAs,
  children,
}: { tone?: 'grey' | 'plain'; href?: string; children: ReactNode } & LinkAs) {
  const className = cx('iv-tag', tone && `iv-tag--${tone}`)
  if (href) return <A as={linkAs} link={{ href, label: children }} className={className} />
  return <span className={className}>{children}</span>
}

/**
 * Card: the site's three cards: a person (photo, name, role), a piece of news (date and kind,
 * title, « En savoir plus »), an investment of the portfolio (visual, tags, name).
 */
export function Card(
  props: (
    | { variant: 'person'; name: ReactNode; position: ReactNode; photo?: string }
    | {
        variant: 'news'
        meta: ReactNode
        title: ReactNode
        href: string
        /** « En savoir plus ». */
        cta: ReactNode
      }
    | {
        variant: 'portfolio'
        title: ReactNode
        tags: { label: ReactNode; tone?: 'grey' | 'plain' }[]
        visual?: string
      }
  ) &
    LinkAs,
) {
  if (props.variant === 'person')
    return (
      <div className="iv-person">
        {props.photo ? (
          <img className="iv-person__photo" src={props.photo} alt="" />
        ) : (
          <div className="iv-person__photo" />
        )}
        <div className="iv-person__text">
          <p className="iv-person__name">{props.name}</p>
          <h3 className="iv-person__role">{props.position}</h3>
        </div>
      </div>
    )
  if (props.variant === 'news')
    return (
      <article className="iv-news">
        <p className="iv-news__meta">{props.meta}</p>
        <h3 className="iv-news__title">{props.title}</h3>
        <A as={props.linkAs} link={{ href: props.href, label: props.cta }} className="iv-btn" />
      </article>
    )
  return (
    <div className="iv-portfolio">
      <div
        className="iv-portfolio__visual"
        style={props.visual ? { background: `center/cover ${cssUrl(props.visual)}` } : undefined}
      />
      {props.tags.map((tag, i) => (
        // biome-ignore lint/suspicious/noArrayIndexKey: tags of one card
        <Tag key={i} tone={tag.tone}>
          {tag.label}
        </Tag>
      ))}
      <h3>{props.title}</h3>
    </div>
  )
}

/** DateCard: a date of the financial calendar, the day large and the month under it. */
export function DateCard({
  day,
  month,
  title,
}: {
  day: ReactNode
  /** « mai », written by `Intl` from the date. */
  month: ReactNode
  title: ReactNode
}) {
  return (
    <div className="iv-date">
      <span className="iv-date__day">{day}</span>
      <span className="iv-date__month">{month}</span>
      <h3>{title}</h3>
    </div>
  )
}

// ---------- Table, Filter ----------

/**
 * Table: the site's plain table (financial calendar, publications); the last column may carry
 * the format in grey (`info`). It takes the focus, since it scrolls sideways on a phone.
 */
export function Table({
  caption,
  headers,
  rows,
  info,
}: {
  /** Shown to assistive technologies only when the page's heading already names the table. */
  caption: ReactNode
  headers: ReactNode[]
  rows: { key: string; cells: ReactNode[] }[]
  /** The column, from 0, written as information. */
  info?: number
}) {
  return (
    // At 390 px the table scrolls sideways (D0): it is a tab stop, named by its caption, so the
    // keyboard can scroll it (WCAG 2.1.1).
    // biome-ignore lint/a11y/noNoninteractiveTabindex: a region that scrolls must take the focus
    <table className="iv-table" tabIndex={0}>
      <caption className="iv-sr">{caption}</caption>
      <thead>
        <tr>
          {headers.map((header, i) => (
            // biome-ignore lint/suspicious/noArrayIndexKey: columns of a fixed table
            <th key={i} scope="col">
              {header}
            </th>
          ))}
        </tr>
      </thead>
      <tbody>
        {rows.map((row) => (
          <tr key={row.key}>
            {row.cells.map((cell, i) => (
              // biome-ignore lint/suspicious/noArrayIndexKey: cells of a fixed row
              <td key={i} className={i === info ? 'info' : undefined}>
                {cell}
              </td>
            ))}
          </tr>
        ))}
      </tbody>
    </table>
  )
}

/**
 * Filter: the site's sort selector (« Trier », its own list, D0 v98: `SiteSort`), or its search
 * panel (« Rechercher sur le site », a search form).
 */
export function Filter(
  props: (
    | {
        variant: 'select'
        /** « Trier »: the field's text until a choice. */
        label: string
        /** The field's name, read and hidden (« Trier les actualités »); the label without it. */
        name?: string
        options: { value: string; label: string }[]
        value?: string
        onChange?: (value: string) => void
      }
    | { variant: 'search'; action: string; name?: string }
  ) &
    WithLocale,
) {
  if (props.variant === 'select')
    return (
      <SiteSort
        label={props.label}
        name={props.name}
        options={props.options}
        value={props.value}
        onChange={props.onChange}
      />
    )
  const label = tx('ui.site.search_site', props.locale)
  return (
    <search>
      <form className="iv-searchpanel" action={props.action}>
        <input
          className="iv-searchpanel__field"
          type="search"
          name={props.name ?? 'q'}
          placeholder={label}
          aria-label={label}
        />
        <button
          className="iv-searchpanel__go"
          type="submit"
          aria-label={tx('ui.site.search', props.locale)}
        >
          <img src={searchGreyIcon} alt="" width={22} height={21} />
        </button>
      </form>
    </search>
  )
}

// ---------- CallToAction, CarouselArrow ----------

/**
 * CallToAction: a link with the arrow (`button`, inverse on ink), a download (title and date),
 * the accent link on a light ground, or the play button of a video.
 */
export function CallToAction(
  props: (
    | { variant: 'button'; href: string; children: ReactNode; inverse?: boolean }
    | { variant: 'download'; href: string; title: ReactNode; meta: ReactNode }
    | { variant: 'accent'; href: string; children: ReactNode }
    | { variant: 'play'; onPlay?: () => void }
  ) &
    LinkAs &
    WithLocale,
) {
  if (props.variant === 'play')
    return (
      <button
        type="button"
        className="iv-btn-play"
        aria-label={tx('ui.site.play', props.locale)}
        onClick={props.onPlay ? () => props.onPlay?.() : undefined}
      >
        <img src={playMintIcon} alt="" />
      </button>
    )
  if (props.variant === 'download')
    return (
      <A as={props.linkAs} link={{ href: props.href, label: '' }} className="iv-download">
        <b>{props.title}</b>
        <small>{props.meta}</small>
      </A>
    )
  if (props.variant === 'accent')
    return (
      <A
        as={props.linkAs}
        link={{ href: props.href, label: props.children }}
        className="iv-link--accent"
      />
    )
  return (
    <A
      as={props.linkAs}
      link={{ href: props.href, label: props.children }}
      className={cx('iv-btn', props.inverse && 'iv-btn--inverse')}
    />
  )
}

/** CarouselArrow: previous or next, a bronze ring on ink; the arrow turns with the direction. */
export function CarouselArrow({
  direction,
  onClick,
  disabled,
  locale,
}: { direction: 'prev' | 'next'; onClick?: () => void; disabled?: boolean } & WithLocale) {
  return (
    <button
      type="button"
      className={cx('iv-arrow', direction === 'prev' && 'iv-arrow--prev')}
      aria-label={tx(direction === 'prev' ? 'ui.site.prev' : 'ui.site.next', locale)}
      aria-disabled={disabled || undefined}
      onClick={onClick && !disabled ? () => onClick() : undefined}
    >
      <img src={arrowRightMintIcon} alt="" />
    </button>
  )
}

// ---------- Alert, NewsroomHero, CookieConsent ----------

/**
 * Alert: the flash bar at the top of the site (one sentence and its link), or the vigilance
 * pop-in on ink (title, text, link, close).
 */
export function Alert(
  props: (
    | { variant: 'flash'; children: ReactNode; link?: SiteLink }
    | {
        variant: 'popin'
        title: ReactNode
        children: ReactNode
        link?: SiteLink
        onClose?: () => void
      }
  ) &
    LinkAs &
    WithLocale,
) {
  const id = useId()
  if (props.variant === 'flash')
    return (
      <div className="iv-flash" role="note">
        {props.children}
        {props.link && <A as={props.linkAs} link={props.link} />}
      </div>
    )
  return (
    <section className="iv-popin iv-on-dark" aria-labelledby={id}>
      {props.onClose && (
        <button
          type="button"
          className="iv-popin__close"
          aria-label={tx('ui.close', props.locale)}
          onClick={props.onClose ? () => props.onClose?.() : undefined}
        />
      )}
      <h4 id={id}>{props.title}</h4>
      <p>{props.children}</p>
      {props.link && (
        <A as={props.linkAs} link={props.link} className="iv-btn iv-btn--inverse iv-btn--fit" />
      )}
    </section>
  )
}

/**
 * NewsroomHero: the newsroom's ink head: its trail, its title and the chips of its kinds (the
 * current one marked). The newsroom is a third-party platform; the chips are its links.
 */
export function NewsroomHero({
  crumb,
  title,
  chips,
  linkAs,
  locale,
}: {
  crumb: ReactNode
  title: ReactNode
  chips: SiteLink[]
} & LinkAs &
  WithLocale) {
  return (
    <div className="iv-nr">
      <p className="iv-nr__crumb">{crumb}</p>
      <h1>{title}</h1>
      <nav aria-label={tx('ui.site.kinds', locale)}>
        {chips.map((chip) => (
          <A key={chip.href} as={linkAs} link={chip} className="iv-nr__chip" />
        ))}
      </nav>
    </div>
  )
}

/** CookieConsent: the newsroom's cookie banner, « Refuser » as plain as « Accepter ». */
export function CookieConsent({
  onRefuse,
  onAccept,
  locale,
}: { onRefuse?: () => void; onAccept?: () => void } & WithLocale) {
  return (
    <section className="iv-consent" aria-label={tx('ui.site.cookies', locale)}>
      <b>{tx('ui.site.cookies', locale)}</b>
      <div className="iv-consent__btns">
        <button
          className="iv-consent__choice"
          type="button"
          onClick={onRefuse ? () => onRefuse() : undefined}
        >
          <span className="iv-consent__label">{tx('ui.site.refuse', locale)}</span>
        </button>
        <button
          className="iv-consent__choice"
          type="button"
          onClick={onAccept ? () => onAccept() : undefined}
        >
          <span className="iv-consent__label">{tx('ui.site.accept', locale)}</span>
        </button>
      </div>
    </section>
  )
}

// ---------- ProfileHeader, ArticleHeader ----------

/** ProfileHeader: the head of a team member's page: photo, name, position. */
export function ProfileHeader({
  name,
  job,
  photo,
}: {
  name: ReactNode
  job: ReactNode
  photo?: string
}) {
  return (
    <div className="iv-profile">
      {photo ? (
        <img className="iv-profile__photo" src={photo} alt="" />
      ) : (
        <div className="iv-profile__photo" />
      )}
      <div>
        <h1>{name}</h1>
        <p className="iv-profile__job">{job}</p>
      </div>
    </div>
  )
}

/**
 * ArticleHeader: an article's tags, title and date with reading time, the « Partager sur » row,
 * then its body (`children`, in the body style).
 */
export function ArticleHeader({
  tags,
  title,
  meta,
  share,
  children,
  locale,
}: {
  tags: { label: ReactNode; tone?: 'grey' | 'plain' }[]
  title: ReactNode
  /** « 05/11/2026 · 6 min de lecture ». */
  meta: ReactNode
  share?: Social[]
  children?: ReactNode
} & WithLocale) {
  return (
    <article className="iv-article">
      <div className="iv-row iv-row--tight">
        {tags.map((tag, i) => (
          // biome-ignore lint/suspicious/noArrayIndexKey: tags of one article
          <Tag key={i} tone={tag.tone}>
            {tag.label}
          </Tag>
        ))}
      </div>
      <h1>{title}</h1>
      <p className="iv-article__meta">{meta}</p>
      {share && share.length > 0 && (
        <div className="iv-share">
          <p className="iv-share__label">{tx('ui.site.share', locale)}</p>
          {share.map((item) => (
            <a
              key={item.network}
              href={item.href}
              aria-label={tx(`ui.social.${item.network}`, locale)}
            >
              <i style={{ '--iv-icon': `url(${socialIcon[item.network]})` } as object} />
            </a>
          ))}
        </div>
      )}
      {children}
    </article>
  )
}
