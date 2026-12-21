import { t } from '@1vest/i18n'
import { DataTable, EmptyState } from '@1vest/ui'
import NextLink from 'next/link'
import { clientRecord } from '../../lib/client'
import { partner } from '../../lib/core'
import { counted, feminine, holderName, isCompany, when } from '../../lib/format'
import { eventRows } from '../../lib/lines'
import { session } from '../../lib/session'

/** PAR-21 « Activité » (state 1): who did what, on behalf of whom, when. */
export async function ClientActivityTab({
  id,
  scope = '',
}: {
  id: string
  /** Prefixes the ids of its boxes when several clients' tabs share a page (a household). */
  scope?: string
}) {
  const { locale } = await session()
  const record = await clientRecord(id)
  if (!record) return null
  const name = holderName(record.holder)
  const rows = eventRows(
    await partner.holderTimeline(id),
    { id, name, female: feminine(record.holder), company: isCompany(record.holder) },
    locale,
  )
  if (rows.length === 0) {
    return <EmptyState icon="clock" title={t('partner.client.events.empty', locale)} />
  }
  return (
    <DataTable
      id={`${scope}client-activity`}
      caption={t('partner.client.activity.caption', locale)}
      note={counted('partner.client.activity.count', rows.length, locale, { name })}
      density="compact"
      stack
      rows={rows}
      rowKey={(r) => r.id}
      columns={[
        {
          key: 'date',
          header: t('partner.client.activity.date', locale),
          cell: (r) => when(r.at, locale),
        },
        {
          key: 'event',
          header: t('partner.client.activity.event', locale),
          cell: (r) =>
            r.href ? (
              <>
                {r.label}{' '}
                <NextLink className="iv-link" href={r.href}>
                  {t('partner.client.activity.read_message', locale)}
                </NextLink>
              </>
            ) : r.reference ? (
              // « Rachat préparé, VCE 3, part A · RACH-2026-00007 » (D2 v180 4).
              <>
                {`${r.label} · `}
                {r.reference.href ? (
                  <NextLink
                    className="iv-link iv-nowrap"
                    href={r.reference.href}
                    scroll={r.reference.panel ? false : undefined}
                  >
                    {r.reference.text}
                  </NextLink>
                ) : (
                  <span className="iv-nowrap">{r.reference.text}</span>
                )}
              </>
            ) : r.detail ? (
              // A company report's line (D2 v219 4): the block, the field, what left.
              <>
                {r.label}
                <span className="iv-muted">{` · ${r.detail}`}</span>
              </>
            ) : (
              r.label
            ),
        },
        {
          key: 'by',
          header: t('partner.client.activity.by', locale),
          cell: (r) => r.by ?? t('partner.client.activity.onevest', locale),
        },
        {
          key: 'for',
          header: t('partner.client.activity.for', locale),
          cell: (r) => r.forName ?? t('partner.dash', locale),
        },
      ]}
      locale={locale}
    />
  )
}
