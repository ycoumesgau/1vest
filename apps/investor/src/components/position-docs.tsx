'use client'

import type { Locale } from '@1vest/i18n'
import { DocumentRow, DocumentViewer, List } from '@1vest/ui'
import { useEffect, useRef, useState } from 'react'
import { downloadUrl } from '@/lib/download'
import { fileOf, PdfPage, sizedMeta, usePdf } from './pdf-pages'

export type PositionDoc = {
  id: string
  title: string
  /** « PDF ». */
  type: string
  /** The row's line: its date, else its type. */
  meta: string
  /** The viewer's line: « VCE 3 · PDF ». */
  viewerMeta: string
  fresh: boolean
}

/**
 * INV-21's documents (owner's test of 16/12/2026): a document opens in the viewer on the position's
 * page, under its list, as INV-51 shows its own (`KidPanel`); « Fermer » closes it. « Tous les
 * documents du fonds » stays the way to INV-80. The pages are counted by pdf.js once it has read
 * the file.
 */
export function PositionDocs({ docs, locale }: { docs: PositionDoc[]; locale: Locale }) {
  const [shown, setShown] = useState<string | null>(null)
  const doc = docs.find((d) => d.id === shown)
  const reading = usePdf(doc ? fileOf(doc.id) : null)
  const pages = reading.pdf?.numPages ?? 0
  const place = useRef<HTMLDivElement>(null)
  // The viewer opens under the list: it is brought into view once, when a document is chosen.
  useEffect(() => {
    if (shown) place.current?.scrollIntoView({ block: 'nearest', behavior: 'smooth' })
  }, [shown])
  const download = async (id: string) => {
    const url = await downloadUrl(id)
    if (url) window.open(url, '_blank', 'noopener')
  }
  return (
    <>
      <div className="iv-box">
        <List>
          {docs.map((d) => (
            <DocumentRow
              key={d.id}
              title={d.title}
              type={d.type}
              meta={d.meta}
              fresh={d.fresh}
              onPreview={() => setShown(d.id)}
              onDownload={() => void download(d.id)}
              locale={locale}
            />
          ))}
        </List>
      </div>
      <div ref={place}>
        {doc && (
          <DocumentViewer
            key={doc.id}
            title={doc.title}
            meta={doc.viewerMeta}
            loadingMeta={sizedMeta(doc.viewerMeta, reading.viewer.progress?.total, locale)}
            pages={pages || 1}
            state={reading.state}
            height={560}
            onDownload={() => void download(doc.id)}
            onClose={() => setShown(null)}
            {...reading.viewer}
            locale={locale}
          >
            {reading.state === 'ready' && pages > 0
              ? Array.from({ length: pages }, (_, i) => i + 1).map((n) => (
                  <PdfPage
                    key={n}
                    pdf={reading.pdf}
                    n={n}
                    locale={locale}
                    onFail={reading.fail}
                    onDrawn={reading.drawn}
                    due={reading.due(n)}
                    pending
                  />
                ))
              : undefined}
          </DocumentViewer>
        )}
      </div>
    </>
  )
}
