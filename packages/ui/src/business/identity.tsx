import type { ReactNode } from 'react'
import { cx, tx, type WithLocale } from '../core'

// The 2026 identity (D0 v147, the owner's approval of 14 December 2026 on the projection's sixth
// version): the asset class colours of the funds, the image band of a fund's card, the page hero
// with its offset plate, and the entry hero with its notch and its arrow. Server-safe: no state,
// no handler; the arrow is a link to the next section.

/** A fund's asset class as `core` sends it (`app.fund_asset_class`). */
export type FundAssetClass =
  | 'private_equity'
  | 'growth'
  | 'venture'
  | 'private_debt'
  | 'secondaries'
  | 'real_estate'

/** The site's three families, each with its colour: private equity, private debt, real assets. */
export type AssetFamily = 'pe' | 'pd' | 'ra'

/** The family of a fund's class: debt is private debt, real estate a real asset, the rest equity. */
export const assetFamily = (assetClass: FundAssetClass): AssetFamily =>
  assetClass === 'private_debt' ? 'pd' : assetClass === 'real_estate' ? 'ra' : 'pe'

/** The site's pictures a fund's band and hero take. */
export type FundVisual = 'secondaries' | 'growth' | 'future' | 'debt' | 'real-estate'

/**
 * The picture of a fund, from its class: the site's strategy pictures. A private equity fund
 * whose name says growth or founders takes the growth picture, the others the secondaries
 * one, as the approved projection drew them.
 */
export function fundVisual(assetClass: FundAssetClass, name = ''): FundVisual {
  switch (assetClass) {
    case 'private_debt':
      return 'debt'
    case 'real_estate':
      return 'real-estate'
    case 'venture':
      return 'future'
    case 'growth':
      return 'growth'
    case 'secondaries':
      return 'secondaries'
    default:
      return /founders|scale-up|growth|croissance/i.test(name) ? 'growth' : 'secondaries'
  }
}

/** AssetDot: the colour of a fund's family before its name in a list; decorative. */
export function AssetDot({ assetClass }: { assetClass: FundAssetClass }) {
  return (
    <span
      className={cx('iv-assetdot', `iv-asset--${assetFamily(assetClass)}`)}
      aria-hidden="true"
    />
  )
}

/** AssetPill: the family of a fund in words, with its dot (cards, heroes). */
export function AssetPill({
  assetClass,
  onImage,
  locale,
}: { assetClass: FundAssetClass; onImage?: boolean } & WithLocale) {
  const family = assetFamily(assetClass)
  return (
    <span className={cx('iv-assetpill', `iv-asset--${family}`, onImage && 'iv-assetpill--onimage')}>
      {tx(`ui.asset.${family}`, locale)}
    </span>
  )
}

/** FundMedia: the picture at the top of a fund's card, its rule and pill in the family's colour. */
export function FundMedia({
  assetClass,
  name,
  locale,
}: { assetClass: FundAssetClass; name?: string } & WithLocale) {
  return (
    <div
      className={cx(
        'iv-fund__media',
        `iv-asset--${assetFamily(assetClass)}`,
        'iv-visual',
        `iv-visual--${fundVisual(assetClass, name)}`,
      )}
    >
      <AssetPill assetClass={assetClass} onImage locale={locale} />
    </div>
  )
}

/**
 * PageHero: a page's head on a picture, its right edge slanted, a plate offset behind it in the
 * family's colour (bronze for a greeting). The investor's greeting (`greeting`) and a fund's
 * sheet (`assetClass`, its pill and picture). `title` is said once to a screen reader: the page
 * names it as its heading (the shell's title, hidden on a wide screen) or as `heading`.
 */
export function PageHero({
  title,
  sub,
  greeting,
  assetClass,
  name,
  heading,
  ownsTitle,
  className,
  locale,
}: {
  title: string
  /** The line under the title; hidden on a phone, where the hero stays short. */
  sub?: ReactNode
  /** A greeting (« Bonjour Camille »): its own size, the bronze plate, the entry's picture. */
  greeting?: boolean
  /** A fund's class: its pill over the title, its colour on the plate, its picture. */
  assetClass?: FundAssetClass
  /** The fund's name, for its picture (`fundVisual`). */
  name?: string
  /** The title is the page's heading (`h2` under the shell's `h1`); otherwise it is shown only. */
  heading?: 'h1' | 'h2'
  /**
   * The hero shows the page's title (a fund's name): on a wide screen the shell's `h1` leaves the
   * eye and stays for assistive technology, which the hero's copy is hidden from.
   */
  ownsTitle?: boolean
  className?: string
} & WithLocale) {
  const family = assetClass ? assetFamily(assetClass) : null
  const Title = heading ?? 'p'
  return (
    <div
      className={cx(
        'iv-pagehero',
        family ? 'iv-pagehero--fund' : 'iv-pagehero--greet',
        family && `iv-asset--${family}`,
        'iv-visual',
        assetClass ? `iv-visual--${fundVisual(assetClass, name)}` : 'iv-visual--hero',
        ownsTitle && 'iv-pagehero--title',
        className,
      )}
    >
      <div className="iv-pagehero__plate" aria-hidden="true" />
      <div className="iv-pagehero__img">
        {assetClass && (
          <div className="iv-pagehero__pills">
            <AssetPill assetClass={assetClass} onImage locale={locale} />
          </div>
        )}
        <Title
          className={greeting ? 'iv-pagehero__greet' : 'iv-pagehero__title'}
          aria-hidden={heading ? undefined : true}
        >
          {title}
        </Title>
        {sub && <p className="iv-pagehero__sub">{sub}</p>}
      </div>
    </div>
  )
}

/**
 * EntryHero (D0 v147): the entry of the demonstration and of the sign-in pages, drawn on the
 * site's home hero. The picture runs full bleed under the head (`head`, its header made
 * transparent, the white logo), a veil darkens its top, a progressive blur its foot, a reading
 * veil the whole (white text at 6:1 at least); the notch is a layer in the colour of the page,
 * never a cut of the picture, and never comes without its arrow, a link to the next section.
 * Below the hero, `children` start 60 px under the notch. The root is the page's: it lays the
 * picture over the head's row and the hero's (a subgrid of `main`).
 */
export function EntryHero({
  head,
  hero,
  next,
  children,
  footer,
  after,
  className,
  locale,
}: {
  /** The page's header (CoBrandHeader): over the picture. */
  head: ReactNode
  /** The hero's content: the title, its lead, what goes with them. */
  hero: ReactNode
  /** The id of the next section, which the arrow leads to. */
  next: string
  /** The page under the hero. */
  children: ReactNode
  footer?: ReactNode
  /** After the footer (a panel the page opens). */
  after?: ReactNode
  className?: string
} & WithLocale) {
  return (
    <div className={cx('iv-entryhero', className)}>
      <div className="iv-entryhero__bg iv-visual iv-visual--hero" aria-hidden="true">
        <span className="iv-entryhero__blur" />
        <span className="iv-entryhero__notch" />
      </div>
      {head}
      <main id="contenu" tabIndex={-1} className="iv-entryhero__main">
        <div className="iv-entryhero__hero">
          {hero}
          <a className="iv-entryhero__down" href={`#${next}`}>
            <span className="iv-sr">{tx('ui.hero.down', locale)}</span>
            <svg
              viewBox="0 0 24 24"
              fill="none"
              stroke="currentColor"
              strokeLinecap="round"
              strokeLinejoin="round"
              aria-hidden="true"
              focusable="false"
            >
              <path d="M12 5v14M19 12l-7 7-7-7" />
            </svg>
          </a>
        </div>
        <div className="iv-entryhero__next" id={next} tabIndex={-1}>
          {children}
        </div>
      </main>
      {footer}
      {after}
    </div>
  )
}
