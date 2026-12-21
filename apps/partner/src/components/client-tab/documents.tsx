import { t } from '@1vest/i18n'
import { DocumentLine, DocumentShelf } from '@1vest/portal/documents'
import { EmptyState, List } from '@1vest/ui'
import { clientRecord } from '../../lib/client'
import { partner } from '../../lib/core'
import { day, holderName, say, sayMaybe } from '../../lib/format'
import { session } from '../../lib/session'

const TYPE: Record<string, string> = {
  'application/pdf': 'PDF',
  'image/jpeg': 'JPG',
  'image/png': 'PNG',
}

/** PAR-21 « Documents »: the client's documents the adviser reads, newest first. */
export async function ClientDocumentsTab({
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
  // Newest first, as `core` lists them.
  const documents = await partner.holderDocuments(id)
  if (documents.length === 0) {
    return <EmptyState icon="document" title={t('partner.client.documents.empty', locale)} />
  }
  const name = holderName(record.holder)
  const rows = documents.map((d) => {
    const type = TYPE[d.mimeType] ?? 'PDF'
    const category = sayMaybe(`partner.document.category.${d.category}`, locale)
    const date = d.publishedAt ? day(d.publishedAt, locale) : null
    return {
      href: `/telecharger/${d.id}`,
      title: d.title,
      type,
      row: [category, type, date].filter(Boolean).join(' · '),
      meta: [name, category, date].filter(Boolean).join(' · '),
    }
  })
  return (
    <section
      className="iv-box"
      aria-label={say('partner.client.documents.caption', locale, {
        name,
      })}
    >
      {/* D2 v213 PAR-visionneuse: each title opens the viewer, whose arrows go through the tab. */}
      <DocumentShelf documents={rows} locale={locale}>
        <List>
          {rows.map((d) => (
            <DocumentLine
              key={d.href}
              href={d.href}
              title={d.title}
              type={d.type}
              meta={d.row}
              locale={locale}
            />
          ))}
        </List>
      </DocumentShelf>
    </section>
  )
}
