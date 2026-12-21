'use client'

import { type Locale, type MessageKey, t } from '@1vest/i18n'
import { saidFor } from '@1vest/portal/refusal'
import {
  ButtonLink,
  fill,
  Icon,
  type IconName,
  type JourneyStep,
  OwnerBadge,
  StatusBanner,
} from '@1vest/ui'
import NextLink from 'next/link'
import { useActionState } from 'react'
import { type SendState, sendCompanyFile } from '../app/(parcours)/clients/[id]/societe/actions'
import type { TodoItem } from '../lib/company-edit'
import { CompanyShell } from './company-shell'

const say = (key: MessageKey, locale: Locale, values: Record<string, string> = {}) =>
  fill(t(key, locale), values)

/** A refusal of « Envoyer à … », in the screen's words. */
function sendError(error: NonNullable<SendState>['error'], locale: Locale): string | null {
  if (!error) return null
  if (
    error === 'no_representative' ||
    error === 'not_this_person' ||
    error === 'representative_not_invitable' ||
    error === 'closed'
  ) {
    return t(`partner.company.send.error.${error}`, locale)
  }
  return saidFor(error, t('partner.company.send.error.failed', locale), locale)
}

/**
 * PAR-22 step 6 « Envoi au représentant légal » (D2 v198 `PAR-22-societe-etats` 5): what remains,
 * and for whom; « Envoyer à … » sends the whole file to the company's legal representative.
 */
export function CompanySend({
  clientId,
  companyId,
  representative,
  office,
  complete,
  todo = [],
  held,
  us = null,
  closed = null,
  steps,
  railTitle,
  backHref,
  savedAt,
  locale,
}: {
  clientId: string
  companyId: string
  /** The register's legal representative, the client: who confirms and signs. */
  representative: string
  /** What the representative signs as, in their gender: « présidente », « gérant ». */
  office: string
  /** Every section owes nothing on the adviser's side. */
  complete: boolean
  /**
   * Why « Envoyer à … » cannot go, said before the click (core's refusals): the file no longer
   * open to the firm, or no legal representative left on step 3.
   */
  held: 'closed' | 'no_representative' | 'todo' | null
  /** What is left (D2 v215 10): the adviser's first, « À vous », with the step that takes it. */
  todo?: (TodoItem & { href: string })[]
  /** State 13: an American person among the company's people, or an American entity. */
  us?: string | null
  /** A file sent or with 1vest (10 b): why nothing changes here. */
  closed?: { tone: 'success' | 'warning' | 'info'; text: string } | null
  steps: JourneyStep[]
  railTitle: string
  backHref: string
  savedAt: string | null
  locale: Locale
}) {
  const [state, send, sending] = useActionState<SendState, FormData>(sendCompanyFile, null)
  const error = sendError(state?.error, locale)
  const mine = todo.filter((i) => i.who === 'you')
  const left = todo.filter((i) => i.who === 'representative')
  // « Encore 2 éléments à donner : statuts à jour, preuve de la règle de signature. » (10).
  const lower = (text: string) => text.charAt(0).toLocaleLowerCase(locale) + text.slice(1)
  const heldText =
    held === 'todo'
      ? say(
          mine.length === 1
            ? 'partner.company.edit.send.held.one'
            : 'partner.company.edit.send.held',
          locale,
          { count: String(mine.length), what: mine.map((i) => lower(i.title)).join(', ') },
        )
      : held
        ? t(`partner.company.send.error.${held}`, locale)
        : null
  const rows: { icon: IconName; title: MessageKey; meta: MessageKey; who: 'rep' | 'onevest' }[] = [
    {
      icon: 'person',
      title: 'partner.company.send.confirm',
      meta: 'partner.company.send.confirm.meta',
      who: 'rep',
    },
    {
      icon: 'signature',
      title: 'partner.company.send.sign',
      meta: 'partner.company.send.sign.meta',
      who: 'rep',
    },
    {
      icon: 'shield-check',
      title: 'partner.company.send.validate',
      meta: 'partner.company.send.validate.meta',
      who: 'onevest',
    },
  ]
  return (
    <form action={send}>
      <input type="hidden" name="clientId" value={clientId} />
      <input type="hidden" name="companyId" value={companyId} />
      <input type="hidden" name="locale" value={locale} />
      <CompanyShell
        steps={steps}
        railTitle={railTitle}
        title={t('partner.company.send.title', locale)}
        savedAt={savedAt}
        fields={null}
        back={
          closed
            ? {
                label: t('partner.company.edit.back_to_client', locale),
                href: `/clients/${clientId}`,
              }
            : { label: t('partner.company.back', locale), href: backHref }
        }
        next={
          closed
            ? undefined
            : {
                label: say('partner.company.send.go', locale, { name: representative }),
                type: 'submit',
                icon: 'send',
                busy: sending,
                disabled: held !== null,
                describedBy: held ? 'company-send-held' : undefined,
              }
        }
        locale={locale}
      >
        <div className="iv-vstack par-company__todo">
          {closed && (
            <StatusBanner tone={closed.tone} wide locale={locale}>
              {closed.text}
            </StatusBanner>
          )}
          {us && (
            <StatusBanner tone="info" wide locale={locale}>
              {us}
            </StatusBanner>
          )}
          {held && held !== 'todo' && !closed && (
            <StatusBanner tone="warning" wide>
              {heldText}
            </StatusBanner>
          )}
          {error && (
            <StatusBanner tone="error" wide>
              {error}
            </StatusBanner>
          )}
          <p className="iv-t-body iv-muted">
            {mine.length > 0
              ? say(
                  mine.length === 1
                    ? 'partner.company.edit.send.lead.one'
                    : 'partner.company.edit.send.lead',
                  locale,
                  { count: String(mine.length) },
                )
              : t(
                  complete ? 'partner.company.send.lead' : 'partner.company.send.lead.open',
                  locale,
                )}
          </p>
          <ul className="iv-reqs iv-flat">
            {[...mine, ...left].map((item) => (
              <li key={item.key} className="iv-req">
                <span className="iv-req__icon">
                  <Icon name={item.who === 'you' ? 'edit' : 'document'} />
                </span>
                <div>
                  <p className="iv-req__title">{item.title}</p>
                  <p className="iv-req__meta">{item.meta}</p>
                  <p className="iv-req__meta">
                    {t('partner.company.send.who', locale)}{' '}
                    {item.who === 'you' ? (
                      <OwnerBadge
                        owner="me"
                        label={t('partner.company.edit.send.you', locale)}
                        locale={locale}
                      />
                    ) : (
                      <OwnerBadge
                        owner="other"
                        icon="person"
                        label={representative}
                        locale={locale}
                      />
                    )}
                  </p>
                </div>
                {item.who === 'you' && item.action && !closed && (
                  <ButtonLink as={NextLink} variant="secondary" size="sm" href={item.href}>
                    {t(
                      item.action === 'drop'
                        ? 'partner.company.edit.send.drop'
                        : 'partner.company.edit.send.complete',
                      locale,
                    )}
                  </ButtonLink>
                )}
              </li>
            ))}
            {rows.map((row) => (
              <li key={row.title} className="iv-req">
                <span className="iv-req__icon">
                  <Icon name={row.icon} />
                </span>
                <div>
                  <p className="iv-req__title">{t(row.title, locale)}</p>
                  <p className="iv-req__meta">
                    <OwnerBadge
                      owner="other"
                      icon={row.who === 'onevest' ? 'entity' : 'person'}
                      label={
                        row.who === 'onevest'
                          ? t('partner.company.send.onevest', locale)
                          : representative
                      }
                      locale={locale}
                    />{' '}
                    {say(row.meta, locale, { office })}
                  </p>
                </div>
              </li>
            ))}
          </ul>
          <p className="iv-t-footnote iv-muted">
            {say('partner.company.send.reminders', locale, { name: representative })}
          </p>
          {held === 'todo' && (
            <p className="iv-t-footnote iv-muted" id="company-send-held">
              {heldText}
            </p>
          )}
        </div>
      </CompanyShell>
    </form>
  )
}
