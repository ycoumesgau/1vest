import './profil.css'
import { type MessageKey, t } from '@1vest/i18n'
import {
  Avatar,
  Icon,
  type IconName,
  KeyValue,
  List,
  ListItem,
  NavBar,
  Note,
  PageColumns,
} from '@1vest/ui'
import NextLink from 'next/link'
import {
  ContactCard,
  Devices,
  LanguagePick,
  NotificationSettings,
  ShowSection,
  SummarySample,
} from '../../../components/account'
import { HelpLinks } from '../../../components/help-links'
import {
  deviceIcon,
  deviceMeta,
  devicesInOrder,
  deviceTitle,
  sampleTime,
} from '../../../lib/account'
import { PARTNER_CATEGORIES, partner, SUMMARY_HOURS } from '../../../lib/core'
import { counted, day, say } from '../../../lib/format'
import { session } from '../../../lib/session'
import {
  saveContact,
  saveLocale,
  setChannel,
  setSummaryHour,
  signOutDevice,
  signOutOthers,
} from './actions'

const SECTIONS = ['profil', 'coordonnees', 'securite', 'langue', 'notifications', 'aide'] as const
type Section = (typeof SECTIONS)[number]
const TITLES: Record<Section, MessageKey> = {
  profil: 'partner.acc.profile',
  coordonnees: 'partner.acc.contact',
  securite: 'partner.acc.security',
  langue: 'partner.acc.language',
  notifications: 'partner.acc.notifications',
  aide: 'partner.acc.help',
}
const ICONS: Record<Section, IconName> = {
  profil: 'person',
  coordonnees: 'call',
  securite: 'shield-check',
  langue: 'language',
  notifications: 'notifications',
  aide: 'help',
}

/**
 * PAR-80 « Profil et préférences » (D2 v144 « PAR-80 » and its states): who the adviser is and
 * who holds it, the contact details clients see on « Votre conseiller », the devices signed in,
 * the language, what is received and the daily summary, and the help. The sections' list leads
 * at desk width; on a phone the page is that list, each line opening its section alone
 * (`?section=`), with a way back (states 5 and 6).
 */
export default async function Profile({
  searchParams,
}: {
  searchParams: Promise<Record<string, string | undefined>>
}) {
  const query = await searchParams
  const open = SECTIONS.find((s) => s === query.section) ?? null
  const { me, locale } = await session()
  const [preferences, settings, devices, counts] = await Promise.all([
    partner.preferences(),
    partner.settings(),
    partner.sessions(),
    partner.summary(),
  ])
  const account = preferences?.account
  const name = me.user.displayName
  const firm = account?.firm ?? null
  const firmLine = firm ? (firm.city ? `${firm.name}, ${firm.city}` : firm.name) : null
  const role = t(`partner.acc.role.${firm?.role ?? 'adviser'}` as MessageKey, locale)
  const email = account?.email ?? ''
  const rows = devicesInOrder(devices?.sessions ?? []).map((s) => ({
    id: s.id,
    icon: deviceIcon(s),
    title: deviceTitle(s, locale),
    meta: deviceMeta(s, locale),
    current: s.current,
  }))
  const hour = settings?.dailySummaryHour ?? null
  const boxClass = (s: Section) => (open === s ? 'is-open' : '')
  const head = (s: Section) => (
    <div className="iv-box__head">
      <h2 id={`h-${s}`} className="iv-box__title">
        {t(TITLES[s], locale)}
      </h2>
    </div>
  )

  const profile = (
    <section
      className={`iv-box par-acc__box ${boxClass('profil')}`}
      id="profil"
      aria-labelledby="h-profil"
    >
      {head('profil')}
      <div className="iv-hstack par-acc__who">
        <Avatar name={name} size="lg" decorative />
        <KeyValue
          className="par-acc__grow"
          items={[
            { label: t('partner.acc.name', locale), value: name },
            { label: t('partner.acc.role', locale), value: role },
            ...(firmLine ? [{ label: t('partner.acc.firm', locale), value: firmLine }] : []),
            ...(email ? [{ label: t('partner.acc.login', locale), value: email }] : []),
          ]}
        />
      </div>
      <div className="par-acc__note">
        <Note>
          {account?.head === 'self'
            ? t('partner.acc.held.self', locale)
            : account?.head
              ? say('partner.acc.held', locale, { head: account.head })
              : t('partner.acc.held.nohead', locale)}
        </Note>
      </div>
    </section>
  )

  const contact = (
    <ContactCard
      id="coordonnees"
      open={boxClass('coordonnees')}
      initial={{
        phone: preferences?.contactPhone ?? null,
        email: preferences?.contactEmail ?? null,
      }}
      firm={firmLine}
      save={saveContact}
      texts={{
        title: t('partner.acc.contact', locale),
        edit: t('partner.acc.edit', locale),
        phone: t('partner.acc.phone', locale),
        email: t('partner.acc.email', locale),
        firm: t('partner.acc.firm', locale),
        none: t('partner.acc.none', locale),
        note: t('partner.acc.contact.note', locale),
        help: t('partner.acc.email.help', locale),
        save: t('partner.acc.save', locale),
        cancel: t('partner.acc.cancel', locale),
        saved: t('partner.acc.saved', locale),
        errors: {
          phone: t('partner.acc.error.phone', locale),
          email: t('partner.acc.error.email', locale),
          failed: t('partner.acc.error.failed', locale),
        },
      }}
      locale={locale}
    />
  )

  const security = (
    <section
      className={`iv-box par-acc__box ${boxClass('securite')}`}
      id="securite"
      aria-labelledby="h-securite"
    >
      {head('securite')}
      {email && (
        <KeyValue
          items={[
            {
              label: t('partner.acc.signin', locale),
              value: say('partner.acc.signin.value', locale, { email }),
            },
          ]}
        />
      )}
      <h3 className="iv-t-headline par-acc__sub">{t('partner.acc.devices', locale)}</h3>
      <Devices
        rows={rows}
        demo={devices?.demoProfile ?? false}
        actions={{ signOut: signOutDevice, signOutOthers }}
        texts={{
          this: t('partner.acc.device.thisbadge', locale),
          signout: t('partner.acc.signout', locale),
          signoutLabel: t('partner.acc.signout.label', locale),
          others: t('partner.acc.signout.others', locale),
          ask: t('partner.acc.signout.ask', locale),
          body: t('partner.acc.signout.body', locale),
          othersAsk: t('partner.acc.signout.others.ask', locale),
          othersBody: t('partner.acc.signout.others.body', locale),
          done: t('partner.acc.signout.done', locale),
          othersDone: t('partner.acc.signout.others.done', locale),
          failed: t('partner.acc.signout.failed', locale),
          cancel: t('partner.acc.cancel', locale),
        }}
        locale={locale}
      />
      <div className="par-acc__note">
        <Note icon="shield-check">{t('partner.acc.security.note', locale)}</Note>
      </div>
    </section>
  )

  const language = (
    <section
      className={`iv-box par-acc__box ${boxClass('langue')}`}
      id="langue"
      aria-labelledby="h-langue"
    >
      {head('langue')}
      <LanguagePick
        value={locale}
        save={saveLocale}
        texts={{
          label: t('partner.acc.language.label', locale),
          fr: t('partner.acc.lang.fr', locale),
          en: t('partner.acc.lang.en', locale),
          failed: t('partner.acc.setting.failed', locale),
        }}
      />
      <p className="iv-t-subhead iv-muted par-acc__after">
        {t('partner.acc.language.help', locale)}
      </p>
    </section>
  )

  const lines = (['subscriptions', 'requests', 'unread'] as const).map((k) =>
    counted(`email.summary.${k}`, counts?.[k] ?? 0, locale, { n: counts?.[k] ?? 0 }),
  )
  const sampleHour = hour ?? 8
  const notifications = settings && (
    <section
      className={`iv-box par-acc__box ${boxClass('notifications')}`}
      id="notifications"
      aria-labelledby="h-notifications"
    >
      {head('notifications')}
      <p className="iv-t-subhead iv-muted par-acc__lead">
        {t('partner.acc.notifications.help', locale)}
      </p>
      <NotificationSettings
        initial={settings}
        actions={{ setChannel, setSummaryHour }}
        texts={{
          table: t('partner.acc.table', locale),
          category: t('partner.acc.category', locale),
          inApp: t('partner.acc.inapp', locale),
          email: t('partner.acc.byemail', locale),
          always: t('partner.acc.always', locale),
          box: t('partner.acc.box', locale),
          alwaysBoth: t('partner.acc.always.both', locale),
          categories: Object.fromEntries(
            PARTNER_CATEGORIES.map((c) => [
              c,
              {
                title: t(`partner.acc.cat.${c}` as MessageKey, locale),
                body: t(`partner.acc.cat.${c}.body` as MessageKey, locale),
              },
            ]),
          ) as Record<(typeof PARTNER_CATEGORIES)[number], { title: string; body: string }>,
          failed: t('partner.acc.setting.failed', locale),
          summary: t('partner.acc.summary', locale),
          summaryHelp: t('partner.acc.summary.help', locale),
          hour: t('partner.acc.summary.hour', locale),
          hours: SUMMARY_HOURS.map((h) => ({
            value: String(h),
            label: say('partner.acc.summary.at', locale, { hour: h }),
          })),
          sample: t('partner.acc.summary.sample', locale),
        }}
        sample={{
          title: t('partner.acc.summary.sample.title', locale),
          close: t('partner.acc.close', locale),
          body: (
            <SummarySample
              to={email || name}
              time={sampleTime(new Date(), sampleHour, locale)}
              subject={t('email.summary.subject', locale)}
              greeting={say('email.summary.hello', locale, { name })}
              intro={t('email.summary.intro', locale)}
              lines={lines}
              open={t('partner.acc.summary.open', locale)}
              small={
                <>
                  {t('email.summary.safety', locale)}
                  <br />
                  {t('email.summary.why', locale)}
                </>
              }
              locale={locale}
            />
          ),
        }}
        locale={locale}
      />
      <div className="par-acc__note">
        <Note>{t('partner.acc.web', locale)}</Note>
      </div>
    </section>
  )

  const help = (
    <section
      className={`iv-box par-acc__box ${boxClass('aide')}`}
      id="aide"
      aria-labelledby="h-aide"
    >
      {head('aide')}
      <div className="par-acc__help">
        <HelpLinks
          labels={{
            legal: t('partner.acc.legal', locale),
            privacy: t('partner.acc.privacy', locale),
            accessibility: t('partner.acc.accessibility', locale),
            about: t('partner.acc.about', locale),
            write: t('partner.acc.write', locale),
            lexicon: t('partner.acc.lexicon', locale),
          }}
          locale={locale}
        />
      </div>
      <p className="iv-t-subhead iv-muted par-acc__after">{t('partner.acc.help.note', locale)}</p>
    </section>
  )

  const metaOf: Partial<Record<Section, string>> = {
    securite: counted('partner.acc.devices.count', rows.length, locale, { n: rows.length }),
    langue: t(`partner.acc.lang.${locale}` as MessageKey, locale),
    notifications:
      hour === null
        ? t('partner.acc.summary.off', locale)
        : say('partner.acc.summary.short', locale, { hour }),
  }

  return (
    <div className="iv-vstack par-page par-acc" data-section={open ?? undefined}>
      <div className="par-head par-acc__head">
        <div className="iv-vstack par-head__text">
          <p className="iv-t-body iv-muted">{t('partner.acc.lead', locale)}</p>
        </div>
      </div>
      {/* At 390 px: the list of the sections (state 5), or one section and the way back (6). */}
      <div className="par-acc__phone">
        <div className="iv-hstack par-acc__phone-who">
          <Avatar name={name} decorative />
          <span>
            <b>{name}</b>
            <br />
            <small className="iv-muted">
              {firm ? say('partner.acc.who', locale, { role, firm: firm.name }) : role}
            </small>
          </span>
        </div>
        <div className="par-acc__phone-list">
          <List>
            {SECTIONS.map((s) => (
              <ListItem
                key={s}
                href={`/profil?section=${s}`}
                linkAs={NextLink}
                icon={ICONS[s]}
                title={t(TITLES[s], locale)}
                meta={metaOf[s]}
              />
            ))}
          </List>
        </div>
        <p className="iv-t-subhead iv-muted">{t('partner.acc.phone.list', locale)}</p>
      </div>
      {open && <ShowSection id={open} />}
      {/* State 6: the section's bar, its way back and its title, in place of the page's. */}
      {open && (
        <div className="par-acc__navbar">
          <NavBar
            title={t(TITLES[open], locale)}
            leading={
              <NextLink
                className="iv-iconbtn"
                href="/profil"
                aria-label={t('partner.acc.back.label', locale)}
              >
                <Icon name="chevron-left" />
              </NextLink>
            }
            actions={<span className="par-acc__navbar-end" aria-hidden="true" />}
            locale={locale}
          />
        </div>
      )}
      <PageColumns
        sections={{
          label: t('partner.acc.sections', locale),
          links: SECTIONS.map((s, i) => ({
            key: s,
            href: `#${s}`,
            label: t(TITLES[s], locale),
            current: open ? open === s : i === 0,
          })),
        }}
        main={
          <div className="iv-vstack par-acc__main">
            {profile}
            {contact}
            {security}
            {language}
            {notifications}
            {help}
          </div>
        }
      />
    </div>
  )
}
