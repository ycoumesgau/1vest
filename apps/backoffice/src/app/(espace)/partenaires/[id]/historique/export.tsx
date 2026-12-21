'use client'

import type { Locale } from '@1vest/i18n'
import { Button, Icon, StatusBanner } from '@1vest/ui'
import { type FormEvent, useEffect, useRef, useState } from 'react'
import { createPortal } from 'react-dom'
import { fetchExport } from '../../../administration/journal-d-audit/fetch-export'
import { EXPORT_SLOT } from './slot'

export type HistoryExportTexts = {
  export: string
  busy: string
  /** « Préparation du fichier, depuis {{time}}… ». */
  since: string
  failedTitle: string
  failed: string
  retry: string
  /** The file's name when the route gives none. */
  file: string
}

/**
 * BO-51 « Historique » → « Exporter » (D3 v201 `BO-51-historique`, state 9): the workbook of
 * every line of the firm, with the register's hashes, asked by the page (`POST`) so that the wait shows.
 * While it works: the spinner, « Export en cours », the time it started; past a minute it stops.
 * A failure: the error banner above the filters, until the next export or its closing, and
 * « Réessayer l'export ». One button throughout, so that the focus stays on it. Without the
 * page's script, the form posts to the route, which sends the file or the tab back.
 */
export function HistoryExport({
  href,
  failedBefore,
  disabled,
  texts,
  locale,
}: {
  href: string
  /** Nothing to export yet: the firm has no line (D3 v201 state 1). */
  disabled?: boolean
  /** The route failed when posted to without the page's script (`?erreur=export`). */
  failedBefore?: boolean
  texts: HistoryExportTexts
  locale: Locale
}) {
  const [started, setStarted] = useState<Date | null>(null)
  const [failed, setFailed] = useState(Boolean(failedBefore))
  const [slot, setSlot] = useState<HTMLElement | null>(null)
  const page = useRef<AbortController | null>(null)
  useEffect(() => {
    const left = new AbortController()
    page.current = left
    setSlot(document.getElementById(EXPORT_SLOT))
    return () => left.abort()
  }, [])

  async function run(event: FormEvent) {
    event.preventDefault()
    if (started || disabled) return
    setFailed(false)
    setStarted(new Date())
    const end = await fetchExport(href, { fallback: texts.file, signal: page.current?.signal })
    if (page.current?.signal.aborted) return
    if (end.end === 'file') {
      const url = URL.createObjectURL(end.blob)
      const link = document.createElement('a')
      link.href = url
      link.download = end.name
      link.click()
      setTimeout(() => URL.revokeObjectURL(url), 1_000)
    } else if (end.end === 'sign-in') {
      window.location.assign(end.url)
    } else {
      setFailed(true)
    }
    setStarted(null)
  }

  const time = started
    ? new Intl.DateTimeFormat(locale, {
        hour: '2-digit',
        minute: '2-digit',
        timeZone: 'Europe/Paris',
      }).format(started)
    : ''
  const banner =
    failed && !started ? (
      <StatusBanner
        tone="error"
        title={texts.failedTitle}
        wide
        onDismiss={() => setFailed(false)}
        locale={locale}
      >
        {texts.failed}
      </StatusBanner>
    ) : null
  return (
    <>
      {slot && banner ? createPortal(banner, slot) : null}
      <form className="bo51h-exportform" method="post" action={href} onSubmit={run}>
        <Button
          type="submit"
          variant="secondary"
          disabled={Boolean(disabled) || Boolean(started)}
          aria-describedby={started ? 'bo51h-export-note' : undefined}
        >
          {started ? (
            <span className="iv-spinner iv-spinner--sm" aria-hidden="true" />
          ) : (
            !failed && <Icon name="download" size="sm" />
          )}
          {started ? texts.busy : failed ? texts.retry : texts.export}
        </Button>
      </form>
      {started && slot
        ? createPortal(
            <p className="iv-note" id="bo51h-export-note" role="status">
              <Icon name="clock" />
              <span>{texts.since.replace('{{time}}', time)}</span>
            </p>,
            slot,
          )
        : null}
    </>
  )
}
