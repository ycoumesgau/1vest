import { t } from '@1vest/i18n'
import { PageCrumb, PageTitle } from '@1vest/portal/client'
import { core } from '@1vest/portal/server'
import { Avatar, Badge, Button, ButtonLink } from '@1vest/ui'
import NextLink from 'next/link'
import { notFound } from 'next/navigation'
import type { ReactNode } from 'react'
import { ClientTabs, MoreActions } from '../../../../../components/client-record'
import { ClientRestricted, RESTRICTED_ID } from '../../../../../components/client-restricted'
import { type HelpItem, HelpUpdate } from '../../../../../components/household-actions'
import { membersLine } from '../../../../../components/household-box'
import {
  type BlockedSubscriber,
  HOUSEHOLD_NONE_ID,
  HouseholdRefused,
} from '../../../../../components/household-refused'
import { stepHref } from '../../../../../lib/client-file'
import { partner } from '../../../../../lib/core'
import { householdHelpItem } from '../../../../../lib/file-help'
import { day, fileStatusLabel, parisDay, say } from '../../../../../lib/format'
import { genderOf, waits } from '../../../../../lib/household'
import { session } from '../../../../../lib/session'

/**
 * PAR-21 « Fiche d'un foyer » (D2 v148 `PAR-21-foyer`): its head, its actions and its tabs, over
 * each tab's page. Any adviser of the household's firm reads it; `core` answers 404 to anyone
 * else.
 */
export default async function HouseholdLayout({
  children,
  params,
}: {
  children: ReactNode
  params: Promise<{ id: string }>
}) {
  const { id } = await params
  const { locale } = await session()
  const file = await partner.household(id)
  if (!file) notFound()
  const profiles = await core.profiles('partner')
  const main = file.members.find((m) => m.mainContact) ?? file.members[0]
  const name = file.name ?? main?.name ?? ''
  const referentGender = genderOf(
    (profiles.body.items ?? []).find((p) => p.userId === file.referent?.id)?.civility,
  )
  const facts = [
    membersLine(file.members, locale),
    main ? say('partner.household.facts.main', locale, { name: main.name }) : null,
    file.referent
      ? say(`partner.household.facts.referent.${referentGender}`, locale, {
          name: file.referent.name,
        })
      : null,
  ].filter(Boolean)
  const today = parisDay(new Date())
  const restricted = file.subscribers.filter((s) => s.line?.file?.status === 'restricted')
  // D2 v197 PAR-avant-clic 1 c: every subscriber restricted, « Nouvelle souscription » stays in
  // place, inactive, and points to the banner (#897).
  const allRestricted = file.subscribers.length > 0 && restricted.length === file.subscribers.length
  const restrictedAt =
    restricted
      .map((s) => s.line?.file?.restrictedAt ?? null)
      .filter((d): d is string => d !== null)
      .sort()
      .at(-1) ?? null
  // No subscriber who can take an order (#1009): each restricted or refused by 1vest.
  const noneOpen =
    file.subscribers.length > 0 &&
    file.subscribers.every((s) => ['restricted', 'rejected'].includes(s.line?.file?.status ?? ''))
  // D2 v202 PAR-dossier-refuse 2 and 3 (#1057): who 1vest refused, and the day; a refusal
  // wins over a restriction of the same subscriber (a file has one status).
  const refused = file.subscribers.filter((s) => s.line?.file?.status === 'rejected')
  const refusedOn =
    refused
      .map((s) => s.line?.file?.rejectedOn ?? null)
      .filter((d): d is string => d !== null)
      .sort()
      .at(-1) ?? null
  // Nobody can subscribe, one at least refused: the banner of state 3, one line each.
  const blocked: BlockedSubscriber[] =
    noneOpen && refused.length > 0
      ? file.subscribers.map((s) => {
          const f = s.line?.file
          if (f?.status === 'rejected')
            return {
              name: s.name,
              block: { kind: 'rejected', on: f.rejectedOn ?? null },
              help: null,
            }
          const member = file.members.find((m) => m.holderId === s.holderId)
          return {
            name: s.name,
            block: { kind: 'restricted', at: f?.restrictedAt ?? null },
            help:
              s.type === 'person'
                ? {
                    first: member?.firstNames?.split(' ')[0] ?? s.name,
                    href: stepHref(s.holderId, 'identity'),
                  }
                : null,
          }
        })
      : []
  const late = file.subscribers.some((s) => s.line?.file && waits(s.line.file, today) === 'overdue')

  // « Aider à mettre à jour » (D2 v151 state 12): the files waiting first, then the table's
  // order. A person in their own name opens PAR-24; a company's file in adviser mode (PAR-22 ·
  // Dossier de la société) comes with lot 6 (#146), so it is not offered yet.
  const help: HelpItem[] = file.subscribers
    .flatMap((s, order) => {
      const f = s.line?.file
      // A file 1vest refused no longer changes (D2 v202): never offered for an update.
      if (s.type !== 'person' || !f || f.status === 'rejected') return []
      const state = waits(f, today)
      return [{ order, state, item: householdHelpItem(s, f, state, locale) }]
    })
    .sort((a, b) => Number(b.state !== 'none') - Number(a.state !== 'none') || a.order - b.order)
    .map((x) => x.item)

  const base = `/clients/foyers/${file.id}`
  // « Fiche du foyer Santerre »: a household's name is lowered in French only; a household with
  // no name is its main contact's (« Fiche de Thibault Lescure »).
  const lower =
    file.name && locale === 'fr' ? name.charAt(0).toLocaleLowerCase(locale) + name.slice(1) : name
  return (
    <div className="iv-vstack par-page">
      <PageTitle title={name} />
      <PageCrumb items={[{ label: t('partner.clients.title', locale), href: '/clients' }]} />
      <div className="par-head par-head--own par-client">
        <div className="par-client__who">
          <Avatar name={main?.name ?? name} size="lg" decorative />
          <div className="iv-vstack par-head__text">
            <p className="iv-t-title-2 par-head__title" aria-hidden="true">
              {name}
            </p>
            <p className="iv-t-footnote iv-muted">{facts.join(' · ')}</p>
            {refused.length > 0 && (
              <div className="par-household__restricted">
                <Badge tone="error">{t('partner.client.file.rejected', locale)}</Badge>
                {blocked.length === 0 && (
                  <span className="iv-t-footnote iv-muted">
                    {refusedOn
                      ? say('partner.household.rejected.only', locale, {
                          name: refused.map((s) => s.name).join(', '),
                          date: day(refusedOn, locale),
                        })
                      : say('partner.household.rejected.only.undated', locale, {
                          name: refused.map((s) => s.name).join(', '),
                        })}
                  </span>
                )}
              </div>
            )}
            {restricted.length > 0 && blocked.length > 0 && (
              <div className="par-household__restricted">
                <Badge tone="error">{fileStatusLabel('restricted', locale)}</Badge>
              </div>
            )}
            {restricted.length > 0 && blocked.length === 0 && (
              <div className="par-household__restricted">
                <Badge tone="error">{fileStatusLabel('restricted', locale)}</Badge>
                <span className="iv-t-footnote iv-muted">
                  {say(
                    restricted.every((s) => (s.line?.file?.dueOn ?? today) < today)
                      ? 'partner.household.restricted.overdue'
                      : 'partner.household.restricted.only',
                    locale,
                    { name: restricted.map((s) => s.name).join(', ') },
                  )}
                </span>
              </div>
            )}
          </div>
        </div>
        <div className="par-client__actions">
          {noneOpen ? (
            <Button
              variant="primary"
              disabled
              aria-describedby={
                allRestricted ? RESTRICTED_ID : blocked.length > 0 ? HOUSEHOLD_NONE_ID : undefined
              }
            >
              {t('partner.client.new_subscription', locale)}
            </Button>
          ) : (
            <ButtonLink as={NextLink} variant="primary" href="/souscriptions/nouvelle">
              {t('partner.client.new_subscription', locale)}
            </ButtonLink>
          )}
          <HelpUpdate
            items={help}
            single={file.subscribers.length === 1}
            labels={{
              button: say('partner.household.help', locale),
              menu: say('partner.household.help.menu', locale),
              which: say('partner.household.help.which', locale),
            }}
            locale={locale}
          />
          <MoreActions
            labels={{
              more: t('partner.client.more', locale),
              changeFirm: t('partner.client.change_firm', locale),
              body: t('partner.client.change_firm.body', locale),
              contact: t('partner.client.change_firm.contact', locale),
              close: t('partner.client.close', locale),
            }}
            locale={locale}
          />
        </div>
      </div>
      {allRestricted && (
        <ClientRestricted restrictedAt={restrictedAt} helpHref={null} locale={locale} />
      )}
      {blocked.length > 0 && <HouseholdRefused subscribers={blocked} locale={locale} />}
      <ClientTabs
        label={say(file.name ? 'partner.household.tabs' : 'partner.household.tabs.person', locale, {
          name: lower,
        })}
        tabs={[
          { href: base, label: t('partner.client.tab.overview', locale) },
          { href: `${base}/portefeuille`, label: t('partner.client.tab.portfolio', locale) },
          { href: `${base}/souscriptions`, label: t('partner.client.tab.subscriptions', locale) },
          {
            href: `${base}/dossiers`,
            label: say('partner.household.tab.files', locale),
            dot: late ? 'error' : undefined,
            said: late ? say('partner.household.tab.files.said', locale) : undefined,
          },
          { href: `${base}/documents`, label: t('partner.client.tab.documents', locale) },
          { href: `${base}/activite`, label: t('partner.client.tab.activity', locale) },
        ]}
        locale={locale}
      />
      {children}
    </div>
  )
}
