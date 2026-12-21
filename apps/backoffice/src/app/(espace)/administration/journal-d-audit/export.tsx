'use client'

import type { Locale } from '@1vest/i18n'
import { Badge, Button, Icon, StatusBanner } from '@1vest/ui'
import { type FormEvent, useEffect, useRef, useState } from 'react'
import { fetchExport } from './fetch-export'

export type ExportTexts = {
  readonly: string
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
 * BO-91 « Exporter » (D3 v170 `BO-91-journal`, `BO-91-etats` states 1 to 4): the register's
 * workbook asked by the page (`POST`), so that the wait shows. While it works: the spinner,
 * « Export en cours », and the note with the time it started; past a minute it stops. A failure:
 * the error banner above the filters, until the next export or its closing, and « Réessayer
 * l'export ». One button throughout, so that the focus stays on it. Open whatever the log shows,
 * empty or unreadable: the file is the whole register. Signed out, the sign-in the route sends
 * to. Without the page's script, the form posts to the route, which sends the file or the log
 * back.
 */
export function Exporter({
  href,
  failedBefore,
  texts,
  locale,
}: {
  href: string
  /** The route failed when posted to without the page's script (`?erreur=export`). */
  failedBefore?: boolean
  texts: ExportTexts
  locale: Locale
}) {
  const [started, setStarted] = useState<Date | null>(null)
  const [failed, setFailed] = useState(Boolean(failedBefore))
  const page = useRef<AbortController | null>(null)
  useEffect(() => {
    const left = new AbortController()
    page.current = left
    return () => left.abort()
  }, [])

  async function run(event: FormEvent) {
    event.preventDefault()
    if (started) return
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
  return (
    <>
      {/* D3 v168 `BO-91-etats`, state 4: the banner, then « Réessayer l'export ». */}
      {failed && !started && (
        <StatusBanner
          tone="error"
          title={texts.failedTitle}
          wide
          onDismiss={() => setFailed(false)}
          locale={locale}
        >
          {texts.failed}
        </StatusBanner>
      )}
      <form className="bo-head" method="post" action={href} onSubmit={run}>
        <div className="bo-actions">
          <Badge tone="plain">{texts.readonly}</Badge>
          <Button
            type="submit"
            variant="secondary"
            disabled={Boolean(started)}
            aria-describedby={started ? 'bo91-export-note' : undefined}
          >
            {started ? (
              <span className="iv-spinner iv-spinner--sm" aria-hidden="true" />
            ) : (
              !failed && <Icon name="download" size="sm" />
            )}
            {started ? texts.busy : failed ? texts.retry : texts.export}
          </Button>
        </div>
      </form>
      {started && (
        <p className="iv-note" id="bo91-export-note" role="status">
          <Icon name="clock" />
          <span>{texts.since.replace('{{time}}', time)}</span>
        </p>
      )}
    </>
  )
}
