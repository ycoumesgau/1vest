'use client'

import type { Locale } from '@1vest/i18n'
import { failedText } from '@1vest/portal/refusal'
import {
  ActionCue,
  Badge,
  Button,
  DocumentOpened,
  DocumentRow,
  DocumentViewer,
  List,
  StatusBanner,
} from '@1vest/ui'
import { useRouter } from 'next/navigation'
import { type ReactNode, useState, useTransition } from 'react'
import { KID_CUE } from '@/lib/cues'
import { downloadUrl } from '@/lib/download'
import { fileOf, PdfPage, sizedMeta, usePdf } from './pdf-pages'

export type PanelDoc = {
  id: string
  title: string
  /** « PDF ». */
  type: string
  /** « Février 2026 · ouvert le 25/11/2026 à 09:44 ». */
  meta: string
  /** « Version de février 2026 · PDF · 3 pages ». */
  viewerMeta: string
  pages: number | null
  kid?: boolean
  version?: string
}

/**
 * INV-51's « Informations clés » (D1 `FondsPart`): the key information document and the fund's
 * rules, one shown at a time in the viewer. Opening the document records its version and time
 * in `core` (`subscriptions/{id}/kid`); its badge then says « Document lu ».
 */
export function KidPanel({
  docs,
  opened,
  openedAt,
  open,
  facts,
  texts,
  locale,
}: {
  docs: PanelDoc[]
  /** The key information document was opened, by `core`'s record. */
  opened: boolean
  /** When the key information document was opened, and its version. */
  openedAt?: { date: string; time: string; version: string }
  open: (version: string) => Promise<{ ok: boolean; status?: number }>
  facts: ReactNode
  texts: {
    title: string
    read: string
    toRead: string
    open: string
    given: string
    missing: string
    failed: string
    risk: string
  }
  locale: Locale
}) {
  const router = useRouter()
  const [shown, setShown] = useState<string | null>(
    opened ? (docs.find((d) => d.kid)?.id ?? null) : null,
  )
  const [failed, setFailed] = useState<number | false>(false)
  const [, start] = useTransition()
  const doc = docs.find((d) => d.id === shown)
  const reading = usePdf(doc?.pages ? fileOf(doc.id) : null)
  const kid = docs.find((d) => d.kid)
  const show = (d: PanelDoc) => {
    setShown(d.id)
    if (d.kid && !opened)
      start(async () => {
        const result = await open(d.version ?? '')
        setFailed(!result.ok && (result.status ?? 0))
        if (result.ok) router.refresh()
      })
  }
  const download = async (id: string) => {
    const url = await downloadUrl(id)
    if (url) window.open(url, '_blank', 'noopener')
  }
  return (
    <section className="iv-box inv-stack inv-gap16" aria-labelledby="h-cles">
      <div className="iv-box__head">
        <h2 className="iv-box__title" id="h-cles">
          {texts.title}
        </h2>
        {kid && (
          <Badge tone={opened ? 'success' : 'warning'}>{opened ? texts.read : texts.toRead}</Badge>
        )}
      </div>
      {!kid && (
        <StatusBanner tone="warning" wide locale={locale}>
          {texts.missing}
        </StatusBanner>
      )}
      {failed !== false && (
        <StatusBanner tone="error" wide locale={locale}>
          {failedText(failed, texts.failed, locale)}
        </StatusBanner>
      )}
      <List className="iv-flat">
        {docs.map((d) =>
          d.kid && opened ? (
            <DocumentRow
              key={d.id}
              title={d.title}
              type={d.type}
              meta={d.meta}
              reading="read"
              onPreview={() => show(d)}
              locale={locale}
            />
          ) : (
            <li key={d.id}>
              <div className="iv-docrow">
                <span className="iv-docrow__icon">{d.type}</span>
                <span className="iv-docrow__text">
                  <span className="iv-docrow__title">{d.title}</span>
                  <span className="iv-docrow__meta">{d.meta}</span>
                </span>
                {d.kid ? (
                  // The gesture the step waits for (D0 v150): « Continuer » points here.
                  <ActionCue name={KID_CUE}>
                    <Button variant="primary" size="sm" onClick={() => show(d)}>
                      {texts.open}
                      <span className="iv-sr"> {d.title}</span>
                    </Button>
                  </ActionCue>
                ) : (
                  <Button variant="secondary" size="sm" onClick={() => show(d)}>
                    {texts.open}
                    <span className="iv-sr"> {d.title}</span>
                  </Button>
                )}
              </div>
            </li>
          ),
        )}
      </List>
      {doc && (
        <DocumentViewer
          key={doc.id}
          title={doc.title}
          meta={doc.viewerMeta}
          loadingMeta={sizedMeta(doc.viewerMeta, reading.viewer.progress?.total, locale)}
          pages={doc.pages ?? 1}
          state={doc.pages ? reading.state : 'failed'}
          height={420}
          onDownload={() => download(doc.id)}
          {...reading.viewer}
          onRetry={doc.pages ? reading.retry : () => router.refresh()}
          foot={doc.kid && openedAt ? <DocumentOpened {...openedAt} locale={locale} /> : undefined}
          locale={locale}
        >
          {doc.pages && reading.state === 'ready'
            ? Array.from({ length: doc.pages }, (_, i) => i + 1).map((n) => (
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
      {kid && <p className="iv-t-caption iv-muted inv-flat">{texts.given}</p>}
      {facts}
      <p className="iv-t-caption iv-muted inv-flat">{texts.risk}</p>
    </section>
  )
}
