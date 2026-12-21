import { t } from '@1vest/i18n'
import { PageCrumb, PageTitle } from '@1vest/portal/client'
import { core } from '@1vest/portal/server'
import { Avatar, Badge, type BadgeTone, Button, ButtonLink, Icon } from '@1vest/ui'
import NextLink from 'next/link'
import { notFound } from 'next/navigation'
import type { ReactNode } from 'react'
import { ClientTabs, MoreActions } from '../../../../components/client-record'
import { ClientRefused, REFUSED_ID } from '../../../../components/client-refused'
import { ClientRestricted, RESTRICTED_ID } from '../../../../components/client-restricted'
import { attachProps } from '../../../../lib/attach'
import { clientRecord, IN_PROGRESS } from '../../../../lib/client'
import { stepHref } from '../../../../lib/client-file'
import { addCompanyHref } from '../../../../lib/company-file'
import { partner } from '../../../../lib/core'
import { fileHelp } from '../../../../lib/file-help'
import { day, holderName, say, sayMaybe } from '../../../../lib/format'
import { genderOf } from '../../../../lib/household'
import { session } from '../../../../lib/session'

const FILE_TONE: Record<string, BadgeTone> = {
  approved: 'success',
  update_due: 'warning',
  restricted: 'error',
  rejected: 'error',
}

/** PAR-21 (D2 v115): the head of a client's record and its tabs, over each tab's page. */
export default async function ClientLayout({
  children,
  params,
}: {
  children: ReactNode
  params: Promise<{ id: string }>
}) {
  const { id } = await params
  const { locale } = await session()
  const record = await clientRecord(id)
  if (!record) notFound()
  const { holder, file, subscriptions } = record
  const name = holderName(holder)
  const base = `/clients/${holder.id}`
  const status = file?.status ?? holder.file?.status
  const fileLabel = status
    ? (sayMaybe(`partner.client.file.${status}`, locale) ??
      t('partner.client.file.in_progress', locale))
    : null
  const referent = holder.referent?.name ?? null
  const facts = [
    t(holder.type === 'person' ? 'partner.client.person' : 'partner.client.organisation', locale),
    holder.type === 'person' ? t('partner.client.own_name', locale) : null,
    referent ? say('partner.client.referent', locale, { name: referent }) : null,
  ].filter(Boolean)
  const inProgress = subscriptions.some((s) => IN_PROGRESS.includes(s.status))
  // #897, D2 v197 PAR-avant-clic 1 a: a restricted file disables « Nouvelle souscription »,
  // and the banner under the head says why and how out, before any click.
  const restricted = status === 'restricted'
  const help = holder.type === 'person' ? fileHelp(holder.id, status, file) : null
  const female = holder.person?.civility === 'Mme'
  // D2 v202 PAR-dossier-refuse 1 a (#1057): a file 1vest refused disables it too, the banner
  // saying the decision and its day; the file no longer changes, so no « Aider à mettre à jour ».
  const rejected = status === 'rejected'
  const options = restricted || rejected ? await partner.startOptions(holder.id) : null
  // D2 v214 « Messages »: the tab exists once the client wrote; its dot, the reader's unread. A
  // company's messages are filed with it, in its panel, never in a tab (D2 v217 state 7).
  const messages = holder.type === 'person' ? await partner.clientMessages(holder.id) : null
  const restrictedAt = restricted ? (options?.restrictedAt ?? null) : null
  const rejectedOn = rejected ? (options?.fileRejectedOn ?? null) : null
  // « Rattacher à un foyer » (D2 v150 state 3): a person of the firm, in a household.
  const current =
    holder.type === 'person' && holder.personId && holder.householdId
      ? await partner.household(holder.householdId)
      : null
  const attach =
    current && holder.personId
      ? await (async () => {
          const [households, profiles] = await Promise.all([
            partner.firmHouseholds(),
            core.profiles('partner'),
          ])
          const civility = new Map<string, string | null>([
            ...(profiles.body.items ?? []).map((p) => [p.userId, p.civility ?? null] as const),
            ...households.flatMap((h) => h.clients.map((c) => [c.personId, c.civility] as const)),
          ])
          return attachProps({
            person: {
              personId: holder.personId as string,
              name,
              gender: genderOf(holder.person?.civility),
            },
            current,
            households,
            genderOf: (id) => genderOf(civility.get(id)),
            locale,
            day: (iso) => day(iso, locale),
          })
        })()
      : null
  return (
    <div className="iv-vstack par-page">
      <PageTitle title={name} />
      <PageCrumb items={[{ label: t('partner.clients.title', locale), href: '/clients' }]} />
      <div className="par-head par-head--own par-client">
        <div className="par-client__who">
          <Avatar name={name} size="lg" decorative />
          <div className="iv-vstack par-head__text">
            <p className="iv-t-title-2 par-head__title" aria-hidden="true">
              {name}
            </p>
            <p className="iv-t-footnote iv-muted">{facts.join(' · ')}</p>
            {fileLabel && (
              <div className="par-client__file">
                <Badge tone={FILE_TONE[status ?? ''] ?? 'info'}>{fileLabel}</Badge>
                {restricted && restrictedAt && (
                  <span className="iv-t-footnote iv-muted">
                    {say('partner.client.restricted.since', locale, {
                      date: day(restrictedAt, locale),
                    })}
                  </span>
                )}
                {rejected && rejectedOn && (
                  <span className="iv-t-footnote iv-muted">
                    {say('partner.client.rejected.by', locale, {
                      date: day(rejectedOn, locale),
                    })}
                  </span>
                )}
                {!restricted && !rejected && file?.nextReviewAt && (
                  <span className="iv-t-footnote iv-muted">
                    {say('partner.client.next_review', locale, {
                      date: day(file.nextReviewAt, locale),
                    })}
                  </span>
                )}
              </div>
            )}
          </div>
        </div>
        <div className="par-client__actions">
          {restricted || rejected ? (
            // A file 1vest refused takes no new order either (#1009, `core` answers 409): the
            // button stays, inactive, and points to its banner (D2 v202 1 a).
            <Button
              variant="primary"
              disabled
              aria-describedby={restricted ? RESTRICTED_ID : REFUSED_ID}
            >
              {t('partner.client.new_subscription', locale)}
            </Button>
          ) : (
            <ButtonLink
              as={NextLink}
              variant="primary"
              href={`/souscriptions/nouvelle?client=${holder.id}`}
            >
              {t('partner.client.new_subscription', locale)}
            </ButtonLink>
          )}
          {!restricted && help && (help.kind === 'help' || help.kind === 'view') && (
            // « Aider à mettre à jour » (D2 PAR-21), « Voir l'envoi » once sent to the client
            // (D2 v197 PAR-avant-clic 2 c): the client's file on their behalf, PAR-24. A
            // restricted client's is in the banner only (1 a).
            <ButtonLink as={NextLink} variant="secondary" href={help.href}>
              {help.kind === 'view'
                ? t('partner.updates.view', locale)
                : say('partner.household.help', locale)}
            </ButtonLink>
          )}
          <MoreActions
            attach={attach}
            addCompany={
              holder.type === 'person' && !restricted && !rejected
                ? { label: t('partner.company.add', locale), href: addCompanyHref(holder.id) }
                : null
            }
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
      {help?.kind === 'review' && (
        // D2 v197 PAR-avant-clic 2 a: why « Aider à mettre à jour » is not offered (#897).
        <p className="iv-t-footnote iv-muted par-client__note">
          <Icon name="info" size="sm" />
          <span>
            {help.since
              ? say(
                  female ? 'partner.client.review.line.female' : 'partner.client.review.line',
                  locale,
                  { date: day(help.since, locale) },
                )
              : t(
                  female
                    ? 'partner.client.review.line.undated.female'
                    : 'partner.client.review.line.undated',
                  locale,
                )}
          </span>
        </p>
      )}
      {rejected && (
        <ClientRefused
          name={name}
          rejectedOn={rejectedOn}
          form={holder.type === 'person' ? (female ? 'female' : 'male') : 'entity'}
          locale={locale}
        />
      )}
      {restricted && (
        <ClientRestricted
          restrictedAt={restrictedAt}
          helpHref={holder.type === 'person' ? stepHref(holder.id, 'identity') : null}
          locale={locale}
        />
      )}
      <ClientTabs
        label={say('partner.client.tabs', locale, { name })}
        tabs={[
          { href: base, label: t('partner.client.tab.overview', locale) },
          { href: `${base}/portefeuille`, label: t('partner.client.tab.portfolio', locale) },
          {
            href: `${base}/souscriptions`,
            label: t('partner.client.tab.subscriptions', locale),
            dot: inProgress,
            said: inProgress ? t('partner.client.tab.subscriptions.said', locale) : undefined,
          },
          { href: `${base}/dossier`, label: t('partner.client.tab.file', locale) },
          { href: `${base}/documents`, label: t('partner.client.tab.documents', locale) },
          ...(messages && messages.items.length > 0
            ? [
                {
                  href: `${base}/messages`,
                  label: t('partner.client.tab.messages', locale),
                  dot: messages.unread > 0,
                  said:
                    messages.unread > 0
                      ? say('partner.client.tab.messages.said', locale, {
                          n: String(messages.unread),
                        })
                      : undefined,
                },
              ]
            : []),
          { href: `${base}/activite`, label: t('partner.client.tab.activity', locale) },
        ]}
        locale={locale}
      />
      {children}
    </div>
  )
}
