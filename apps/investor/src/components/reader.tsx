'use client'

import type { Locale } from '@1vest/i18n'
import { DocumentViewer } from '@1vest/ui'
import { useRouter } from 'next/navigation'
import { downloadUrl } from '@/lib/download'
import { fileOf, PdfPage, sizedMeta, usePdf } from './pdf-pages'

/**
 * INV-81's viewer (D1 `Lecteur`): the document's pages, its page and zoom, « Télécharger » (a
 * download address of 300 seconds that `core` logs), « Plein écran », and « Fermer » back to the
 * list. The pages are the PDF's own, drawn by pdf.js (#692). A file `core` cannot read, or the
 * browser cannot draw, is said, with « Réessayer ».
 */
export function Reader({
  id,
  title,
  meta,
  pages,
  back,
  locale,
}: {
  id: string
  title: string
  meta: string
  pages: number | null
  back: string
  locale: Locale
}) {
  const router = useRouter()
  const { pdf, state, retry, fail, drawn, due, viewer } = usePdf(pages ? fileOf(id) : null)
  const download = async () => {
    const url = await downloadUrl(id)
    if (url) window.open(url, '_blank', 'noopener')
  }
  return (
    <DocumentViewer
      title={title}
      meta={meta}
      loadingMeta={sizedMeta(meta, viewer.progress?.total, locale)}
      pages={pages ?? 1}
      state={pages ? state : 'failed'}
      height={720}
      onDownload={() => void download()}
      onClose={() => router.push(back)}
      {...viewer}
      onRetry={pages ? retry : () => router.refresh()}
      locale={locale}
    >
      {pages && state === 'ready'
        ? Array.from({ length: pages }, (_, i) => i + 1).map((n) => (
            <PdfPage
              key={n}
              pdf={pdf}
              n={n}
              locale={locale}
              onFail={fail}
              onDrawn={drawn}
              due={due(n)}
              pending
            />
          ))
        : undefined}
    </DocumentViewer>
  )
}
