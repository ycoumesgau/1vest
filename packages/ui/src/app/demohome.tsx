import { type ReactNode, useId } from 'react'
import { cx, Icon, Logo, tx, type WithLocale } from '../core'

/**
 * DemoHome (D0 v101, 01/12/2026): the home page of the demonstration, at `1vest.app`. It says in
 * two sentences what the visitor will see and leads to the three applications: one h1, a section
 * of three link cards (the whole card is the link), a section of three numbered steps. Sober on
 * purpose: no image, no figure, no fund, no promise. The demonstration banner is the page's own
 * (the portal's body draws it above); `end` holds the language Select and `footer` the AppFooter,
 * both of the consumer (they are client components of the portal). `page` drops the frame of the
 * specimen when the component is the page itself.
 *
 * Guided (D0 v120, DL-01 and DL-02): `guided` puts the presentation video (its block on a first
 * visit, then the discreet « Revoir la présentation »), the progress book of a returning visitor
 * and the catalogue of the guided journeys under the intro; « Comment l'essayer » gives way to
 * « Ou visitez librement », the three spaces with their sentence.
 */
export function DemoHome({
  hosts,
  end,
  footer,
  page,
  guided,
  locale,
}: {
  /** The address each card leads to, with its scheme (`https://investor.1vest.app`). */
  hosts: { investor: string; partner: string; backoffice: string }
  /** The language Select, at the end of the head. */
  end?: ReactNode
  /** The AppFooter, centred, under the page. */
  footer?: ReactNode
  page?: boolean
  guided?: {
    /** IntroVideo or IntroVideoAgain; nothing while the video's address is not set. */
    video?: ReactNode
    /** JourneyProgress, once a journey was played. */
    progress?: ReactNode
    /** The JourneyCatalog. */
    catalogue: ReactNode
  }
} & WithLocale) {
  const id = useId()
  const entries = [
    { key: 'investor', icon: 'portfolio' },
    { key: 'partner', icon: 'group' },
    { key: 'backoffice', icon: 'fact-check' },
  ] as const
  return (
    <div
      className={cx('iv-demohome', page && 'iv-demohome--page', guided && 'iv-demohome--guided')}
    >
      <header className="iv-cobrand iv-demohome__head">
        <div className="iv-cobrand__logos">
          <Logo className="iv-cobrand__ez" locale={locale} />
        </div>
        <span className="iv-cobrand__app">{tx('ui.demohome.tag', locale)}</span>
        {end && <div className="iv-cobrand__end">{end}</div>}
      </header>
      <main id="contenu" tabIndex={-1} className="iv-demohome__main">
        <div className="iv-demohome__intro">
          <h1 className="iv-demohome__title">{tx('ui.demohome.title', locale)}</h1>
          <p className="iv-demohome__lead">{tx('ui.demohome.lead', locale)}</p>
          {guided?.video}
        </div>
        {guided?.progress}
        {guided?.catalogue}
        <section className="iv-demohome__section" aria-labelledby={`${id}-choose`}>
          <h2 className="iv-demohome__h2" id={`${id}-choose`}>
            {tx(guided ? 'ui.demohome.free' : 'ui.demohome.choose', locale)}
          </h2>
          {guided && <p className="iv-demohome__sublead">{tx('ui.demohome.free.lead', locale)}</p>}
          <ul className="iv-demohome__entries">
            {entries.map(({ key, icon }) => (
              <li key={key}>
                <a className="iv-demohome__entry" href={hosts[key]}>
                  <span className="iv-demohome__icon">
                    <Icon name={icon} />
                  </span>
                  <span className="iv-demohome__name">{tx(`ui.demohome.${key}.name`, locale)}</span>
                  <span className="iv-demohome__what">{tx(`ui.demohome.${key}.what`, locale)}</span>
                  <span className="iv-demohome__host">
                    {hosts[key].replace(/^https?:\/\//, '')}
                    <Icon name="arrow-forward" size="sm" />
                  </span>
                </a>
              </li>
            ))}
          </ul>
        </section>
        {!guided && (
          <section className="iv-demohome__section" aria-labelledby={`${id}-how`}>
            <h2 className="iv-demohome__h2" id={`${id}-how`}>
              {tx('ui.demohome.how', locale)}
            </h2>
            <ol className="iv-demohome__steps">
              {([1, 2, 3] as const).map((n) => (
                <li key={n}>
                  <span className="iv-demohome__num" aria-hidden="true">
                    {n}
                  </span>
                  <span>{tx(`ui.demohome.step.${n}`, locale)}</span>
                </li>
              ))}
            </ol>
          </section>
        )}
      </main>
      {footer}
    </div>
  )
}
