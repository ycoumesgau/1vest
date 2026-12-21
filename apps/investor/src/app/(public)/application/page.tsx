import type { MessageKey } from '@1vest/i18n'
import { QrCode } from '@1vest/portal/native/qr'
import {
  appLinks,
  locale as localeOf,
  PATHS,
  type Platform,
  PublicFrame,
  portalUrls,
} from '@1vest/portal/server'
import { ButtonLink, Icon } from '@1vest/ui'
import { headers } from 'next/headers'
import { redirect } from 'next/navigation'
import { applicationView } from '@/lib/application'
import { texts } from '@/lib/text'
import './application.css'

export const dynamic = 'force-dynamic'

/**
 * `/application` (#1107, D1 suite v41 `ApplicationPublique`): the target of the home card's QR
 * code and of its phone button. A phone whose platform has its link goes straight to its store,
 * with no screen; anyone else sees the page: the choices there are (1, 2, 4 b), the platform
 * without its link (4 a), or no link at all (3). The links are the CMS's (`app-links`).
 */
export default async function Page() {
  const [links, agent, locale] = await Promise.all([
    appLinks().catch(() => null),
    headers().then((h) => h.get('user-agent')),
    localeOf('investor'),
  ])
  const view = applicationView(links, agent)
  if (view.kind === 'store') redirect(view.to)
  const x = texts(locale)
  const address = `${portalUrls().investor.replace(/\/+$/, '')}/application`
  return (
    <PublicFrame audience="investor" back="/application" app={x.say('inv.app.page.name')}>
      <div className="inv-app-page">
        <div>
          <h1 className="iv-t-title-2">{x.say('inv.app.page.title')}</h1>
          <p className="iv-t-subhead iv-muted inv-app-page__lead">{x.say('inv.app.page.lead')}</p>
        </div>
        {view.kind === 'choose' ? (
          <>
            {/^https?:\/\//.test(address) && (
              <div className="inv-app-page__qr">
                <QrCode value={address} label={x.say('inv.app.page.qr')} large />
                <p className="iv-t-subhead">{x.say('inv.app.page.scan')}</p>
              </div>
            )}
            {view.links.ios && view.links.android ? (
              <p className="iv-t-subhead inv-app-page__choose">{x.say('inv.app.page.choose')}</p>
            ) : (
              <p className="iv-t-subhead">
                {x.say(view.links.ios ? 'inv.app.page.only.ios' : 'inv.app.page.only.android')}
              </p>
            )}
            <div className="inv-app-page__stores">
              {(['ios', 'android'] as const).map((platform) => {
                const href = view.links[platform]
                return href ? (
                  <Store key={platform} platform={platform} href={href} say={x.say} />
                ) : null
              })}
            </div>
            <p className="iv-t-footnote iv-muted">{x.say('inv.app.page.sign.in')}</p>
            <p>
              <a className="iv-link iv-t-subhead" href={PATHS.signIn}>
                {x.say('inv.app.page.site')}
              </a>
            </p>
          </>
        ) : (
          <>
            <div className="iv-banner iv-banner--info">
              <Icon name="info" />
              <div className="iv-banner__body">
                <strong>
                  {x.say(
                    view.kind === 'none'
                      ? 'inv.app.page.none'
                      : (`inv.app.page.missing.${view.platform}` as const),
                  )}
                </strong>
                <p>
                  {x.say(
                    view.kind === 'none' ? 'inv.app.page.none.body' : 'inv.app.page.missing.body',
                  )}
                </p>
              </div>
            </div>
            <p>
              <ButtonLink variant="primary" href={PATHS.signIn}>
                {x.say('inv.app.page.open')}
              </ButtonLink>
            </p>
          </>
        )}
      </div>
    </PublicFrame>
  )
}

/** One store's choice: its name, how it installs, and its link in a new tab. */
function Store({
  platform,
  href,
  say,
}: {
  platform: Platform
  href: string
  say: (key: MessageKey) => string
}) {
  const id = `app-store-${platform}`
  return (
    <section className="iv-box inv-app-page__store" aria-labelledby={id}>
      <h2 className="iv-t-headline" id={id}>
        <Icon name="smartphone" />
        {say(`inv.app.page.${platform}`)}
      </h2>
      <p className="iv-t-subhead iv-muted">{say(`inv.app.page.${platform}.how`)}</p>
      <p>
        <a
          className="iv-button iv-button--secondary"
          href={href}
          target="_blank"
          rel="noopener noreferrer"
        >
          {say(`inv.app.page.${platform}.open`)}
          <Icon name="open-in-new" size="sm" />
          <span className="iv-sr"> {say('inv.app.page.new.tab')}</span>
        </a>
      </p>
    </section>
  )
}
