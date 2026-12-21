import { type Locale, type MessageKey, t } from '@1vest/i18n'
import { MinimalTemplate } from '@payloadcms/next/templates'
import Link from 'next/link'
import { redirect } from 'next/navigation'
import type { AdminViewServerProps } from 'payload'
import type { ReactNode } from 'react'
import { type InvalidAuthorizeReason, validateAuthorizeRequest } from '../oauth/authorize-request'
import { signConsentTicket } from '../oauth/tokens'
import { mcpOAuthConfig } from '../runtime'
import { ConsentForm } from './consent-form'
import { consentLocale } from './locale'

/**
 * The consent screen of the CMS connector (`2026-12-06-cms-connector.md`), at
 * `/admin/oauth/consent`.
 *
 * Payload does not require a session for a custom view, so this view does it itself and sends the
 * builder to the sign-in with the request intact. The request is validated here, before anything is
 * shown: an invalid one never shows « Allow » and redirects nowhere. A valid one is frozen in a
 * signed ticket bound to the account, which the form hands to `POST /oauth/authorize`.
 */
const INVALID: Record<InvalidAuthorizeReason, MessageKey> = {
  client: 'cms.connector.refused.client',
  redirect: 'cms.connector.refused.redirect',
  pkce: 'cms.connector.refused.pkce',
  malformed: 'cms.connector.refused.malformed',
  resource: 'cms.connector.refused.resource',
}

const fill = (text: string, values: Record<string, string>) =>
  text.replace(/\{\{(\w+)\}\}/g, (all, name: string) => values[name] ?? all)

const toSearchParams = (raw: AdminViewServerProps['searchParams']): URLSearchParams => {
  const params = new URLSearchParams()
  for (const [name, value] of Object.entries(raw ?? {})) {
    if (Array.isArray(value)) for (const v of value) params.append(name, String(v))
    else if (value !== undefined) params.append(name, String(value))
  }
  return params
}

// The admin around it is in English: the screen says which language it speaks.
const Shell = ({ children, locale }: { readonly children: ReactNode; readonly locale: Locale }) => (
  <MinimalTemplate width="normal">
    <div
      lang={locale}
      style={{ display: 'flex', flexDirection: 'column', gap: 'calc(var(--base) * 0.75)' }}
    >
      {children}
    </div>
  </MinimalTemplate>
)

const Refusal = ({ reason, locale }: { readonly reason: MessageKey; readonly locale: Locale }) => (
  <Shell locale={locale}>
    <h2>{t('cms.connector.refused.title', locale)}</h2>
    <p style={{ color: 'var(--theme-error-500)' }}>{t(reason, locale)}</p>
    <p>{t('cms.connector.refused.nothing', locale)}</p>
    <p>
      <Link href="/admin">{t('cms.connector.refused.back', locale)}</Link>
    </p>
  </Shell>
)

export async function McpConsentView(props: AdminViewServerProps) {
  const { initPageResult, searchParams } = props
  const locale = consentLocale(initPageResult.req.headers)
  const loaded = await mcpOAuthConfig()
  if (!loaded.ok) return <Refusal reason="cms.connector.refused.closed" locale={locale} />

  const params = toSearchParams(searchParams)
  const user = initPageResult.req.user ?? null
  if (!user) {
    redirect(
      `/admin/login?redirect=${encodeURIComponent(`/admin/oauth/consent?${params.toString()}`)}`,
    )
  }
  if (user.collection !== 'builders') {
    return <Refusal reason="cms.connector.refused.account" locale={locale} />
  }

  const validated = validateAuthorizeRequest(params, { resource: loaded.config.resource })
  if (!validated.ok) return <Refusal reason={INVALID[validated.reason]} locale={locale} />

  const { client } = validated.request
  const ticket = await signConsentTicket(
    { userId: String(user.id), request: validated.request },
    loaded.config,
    new Date(),
  )
  const values = { client: client.name, email: String(user.email ?? ''), host: client.redirectHost }
  return (
    <Shell locale={locale}>
      <h2>{fill(t('cms.connector.consent.title', locale), values)}</h2>
      <p>{fill(t('cms.connector.consent.who', locale), values)}</p>
      <ul style={{ margin: 0 }}>
        <li>{t('cms.connector.consent.can', locale)}</li>
        <li>{t('cms.connector.consent.cannot', locale)}</li>
        <li>{t('cms.connector.consent.journal', locale)}</li>
      </ul>
      <p>
        {t('cms.connector.consent.lasts', locale)}{' '}
        <Link href="/admin/collections/mcp-connections">
          {t('cms.connector.consent.connections', locale)}
        </Link>
      </p>
      <ConsentForm
        ticket={ticket}
        labels={{
          allow: t('cms.connector.consent.allow', locale),
          allowing: t('cms.connector.consent.allowing', locale),
          deny: t('cms.connector.consent.deny', locale),
          failed: t('cms.connector.consent.failed', locale),
        }}
      />
    </Shell>
  )
}
