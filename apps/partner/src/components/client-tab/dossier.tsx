import { t } from '@1vest/i18n'
import { Badge, DataTable, EmptyState } from '@1vest/ui'
import { blockStateKey, blockStateTone } from '../../lib/block-state'
import { clientRecord } from '../../lib/client'
import { day, holderName, say, sayMaybe } from '../../lib/format'
import { session } from '../../lib/session'

/**
 * PAR-21 « Dossier »: the investor file's sections and their state, read only. Helping the
 * client update it is PAR-24, a later ticket.
 */
export async function ClientFileTab({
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
  const blocks = record.file?.blocks ?? []
  if (blocks.length === 0) {
    return <EmptyState icon="folder" title={t('partner.client.file.none', locale)} />
  }
  return (
    <DataTable
      id={`${scope}client-file`}
      caption={say('partner.client.file.caption', locale, { name: holderName(record.holder) })}
      hideCaption
      stack
      rows={blocks}
      rowKey={(b) => b.id}
      columns={[
        {
          key: 'block',
          header: t('partner.client.file.block', locale),
          cell: (b) => sayMaybe(`partner.client.block.${b.kind}`, locale) ?? b.kind,
        },
        {
          key: 'state',
          header: t('partner.client.file.state', locale),
          cell: (b) => (
            <Badge tone={blockStateTone(b.status)}>{t(blockStateKey(b.status), locale)}</Badge>
          ),
        },
        {
          key: 'valid',
          header: t('partner.client.file.valid_until', locale),
          cell: (b) => (b.validUntil ? day(b.validUntil, locale) : t('partner.dash', locale)),
        },
      ]}
      locale={locale}
    />
  )
}
