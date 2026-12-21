import { cx, Icon, tx, type WithLocale } from '../core'

/**
 * BuilderCredit (D0 v167): the signature of the demonstration, « Construit par » the builder, with
 * the two addresses the CMS holds (app links `linkedin` and `website`, never typed in a page). A
 * link whose address is empty is left out, with no placeholder. Two places: under the diagram of
 * « Présentation du projet » (`BuilderCredit`), and the last line of every footer
 * (`BuilderFooterLine`, drawn by `AppFooter`). Without any hook, so a server component draws them.
 */
export type BuilderLinks = { linkedin?: string | null; website?: string | null }

const MIDDLE_DOT = '·'

const linksOf = (links: BuilderLinks, locale: WithLocale['locale']) =>
  [
    { key: 'linkedin', href: links.linkedin, label: tx('ui.credit.linkedin', locale) },
    { key: 'site', href: links.website, label: tx('ui.credit.site', locale) },
  ].filter((l): l is { key: string; href: string; label: string } => Boolean(l.href))

/** The block under the diagram of the presentation window: photo, name, links. */
export function BuilderCredit({
  links,
  photo,
  locale,
}: { links: BuilderLinks; photo?: string } & WithLocale) {
  const shown = linksOf(links, locale)
  return (
    <div className="iv-credit">
      {photo && <img className="iv-credit__photo" src={photo} alt="" width={44} height={44} />}
      <div className="iv-credit__text">
        <p className="iv-credit__by">
          {tx('ui.credit.by', locale)} <b>{tx('ui.credit.name', locale)}</b>
        </p>
        {shown.length > 0 && (
          <ul className="iv-credit__links">
            {shown.map((l) => (
              <li key={l.key}>
                <a href={l.href} target="_blank" rel="noopener noreferrer">
                  {l.label}
                  <Icon name="open-in-new" size="sm" />
                  <span className="iv-sr">{tx('ui.credit.newtab', locale)}</span>
                </a>
              </li>
            ))}
          </ul>
        )}
      </div>
    </div>
  )
}

/** The last line of a footer: « Démonstration construite par Yoann Coumes-Gauchet · LinkedIn · Site personnel ». */
export function BuilderFooterLine({
  links,
  locale,
  className,
}: { links: BuilderLinks; className?: string } & WithLocale) {
  const shown = linksOf(links, locale)
  return (
    <p className={cx('iv-appfooter__credit', className)}>
      {tx('ui.credit.footer', locale)}{' '}
      <span className="iv-appfooter__name">{tx('ui.credit.name', locale)}</span>
      {shown.map((l) => (
        <span key={l.key}>
          <span className="iv-appfooter__dot" aria-hidden="true">
            {MIDDLE_DOT}
          </span>
          <a href={l.href} target="_blank" rel="noopener noreferrer">
            {l.label}
            <span className="iv-sr">{tx('ui.credit.newtab', locale)}</span>
          </a>
        </span>
      ))}
    </p>
  )
}
