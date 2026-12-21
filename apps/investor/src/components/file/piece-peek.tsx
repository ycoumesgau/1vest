'use client'

import { type Locale, t } from '@1vest/i18n'
import { useStoredFile } from '@1vest/portal/documents'
import { Button } from '@1vest/ui'
import { useState } from 'react'
import { fileOf, PdfPage, usePdf } from '../pdf-pages'

/**
 * The piece read, small, beside the values to accept (owner's test of 16/12/2026): the bank
 * details statement or the identity document in the piece's column, so that an IBAN or a date is
 * checked on it without opening the file elsewhere. Folded by « Masquer la pièce », opened full
 * size in a new tab by « Agrandir ». A file it cannot draw shows nothing but those two.
 */
export function PiecePeek({ id, name, locale }: { id: string; name: string; locale: Locale }) {
  const [shown, setShown] = useState(true)
  const href = fileOf(id)
  const read = useStoredFile(shown ? href : null, id)
  const ready = read.state === 'ready' ? read : null
  const pdf = usePdf(shown && ready?.kind === 'pages' ? ready.url : null)
  const pages = ready?.kind === 'pages' ? (ready.pages ?? pdf.pdf?.numPages ?? 0) : 0
  return (
    <div className="inv-piecepeek">
      {shown && (
        // biome-ignore lint/a11y/noNoninteractiveTabindex: a region that scrolls is reached by the keyboard
        <section className="inv-piecepeek__sheets" aria-label={name} tabIndex={0}>
          {ready?.kind === 'image' && ready.url ? (
            // biome-ignore lint/performance/noImgElement: a stored image read in the browser, a blob address
            <img src={ready.url} alt={name} />
          ) : pdf.state === 'ready' && pages > 0 ? (
            Array.from({ length: pages }, (_, i) => i + 1).map((n) => (
              <PdfPage key={n} pdf={pdf.pdf} n={n} locale={locale} onFail={pdf.fail} due />
            ))
          ) : read.state === 'failed' || pdf.state === 'failed' ? null : (
            <span
              className="iv-spinner"
              role="status"
              aria-label={t('ui.viewer.loading', locale)}
            />
          )}
        </section>
      )}
      <div className="iv-hstack inv-gap12">
        <Button variant="tertiary" size="sm" onClick={() => setShown(!shown)}>
          {t(shown ? 'inv.file.peek.hide' : 'inv.file.peek.show', locale)}
        </Button>
        <a className="iv-link inv-piecepeek__open" href={href} target="_blank" rel="noopener">
          {t('inv.file.peek.open', locale)}
        </a>
      </div>
    </div>
  )
}
