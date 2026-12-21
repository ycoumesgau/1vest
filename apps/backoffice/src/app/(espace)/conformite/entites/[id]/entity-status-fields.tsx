'use client'

import type { Locale } from '@1vest/i18n'
import { Check, DateField, Select, TextField } from '@1vest/ui'
import { useEffect, useRef, useState } from 'react'
import { isoDay } from '../../../../../lib/days'

/** A public source's name, as `core` takes it (D3 v232 4 bis). */
const SOURCE_MAX = 300

/** What « Confirmer le statut » may send, as typed. */
export type StatusSourceInput = {
  on: 'document' | 'public' | null
  documentId: string
  sourceName: string
  consultedOn: string
  /** Today, as `YYYY-MM-DD`: a day consulted is not in the future. */
  today: string
}

/**
 * Whether « Confirmer » may send (#897): a piece of the file chosen, or a source named and the day
 * it was consulted, a date up to today.
 */
export function statusSourceReady(v: StatusSourceInput): boolean {
  if (v.on === 'document') return v.documentId !== ''
  if (v.on !== 'public') return false
  const name = v.sourceName.trim()
  const day = isoDay(v.consultedOn)
  return name !== '' && name.length <= SOURCE_MAX && day !== null && day <= v.today
}

/**
 * « Sur quoi » of « Confirmer le statut » (D3 v232 4 bis): a piece of the file (the holder's
 * pieces) or a public source named, with the day it was consulted. The panel's button waits on
 * `ready`.
 */
export function StatusSourceFields({
  form,
  documents,
  t,
  locale,
}: {
  form: string
  documents: { id: string; title: string }[]
  t: Record<string, string>
  locale: Locale
}) {
  const [on, setOn] = useState<'document' | 'public' | null>(documents.length > 0 ? null : 'public')
  const [documentId, setDocumentId] = useState('')
  const [sourceName, setSourceName] = useState('')
  const [consultedOn, setConsultedOn] = useState('')
  const flag = useRef<HTMLInputElement>(null)
  const ready = statusSourceReady({
    on,
    documentId,
    sourceName,
    consultedOn,
    today: new Date().toISOString().slice(0, 10),
  })
  useEffect(() => {
    if (flag.current) flag.current.value = ready ? '1' : ''
    document.getElementById(form)?.dispatchEvent(new Event('change', { bubbles: true }))
  }, [ready, form])
  return (
    <section className="bo-stack">
      <h3 className="iv-t-label" style={{ margin: 0 }}>
        {t.on}
      </h3>
      <input ref={flag} type="hidden" name="ready" defaultValue="" />
      <input type="hidden" name="on" value={on ?? ''} />
      <fieldset style={{ margin: 0, padding: 0, border: 0, minWidth: 0 }}>
        <legend className="iv-sr">{t.on}</legend>
        <Check
          type="radio"
          name="onChoice"
          value="document"
          label={t.onDocument}
          checked={on === 'document'}
          disabled={documents.length === 0}
          onChange={() => setOn('document')}
        />
        <Check
          type="radio"
          name="onChoice"
          value="public"
          label={t.onPublic}
          checked={on === 'public'}
          onChange={() => setOn('public')}
        />
      </fieldset>
      {on === 'document' && (
        <Select
          name="documentId"
          label={t.piece}
          value={documentId}
          onChange={(e) => setDocumentId(e.target.value)}
          options={documents.map((d) => ({ value: d.id, label: d.title }))}
          locale={locale}
        />
      )}
      {on === 'public' && (
        <>
          <TextField
            name="sourceName"
            label={t.source}
            help={t.sourceHint}
            value={sourceName}
            onChange={(e) => setSourceName(e.target.value)}
            maxLength={SOURCE_MAX}
            locale={locale}
          />
          <DateField
            name="consultedOn"
            label={t.consulted}
            value={consultedOn}
            onChange={(e) => setConsultedOn(e.target.value)}
            locale={locale}
          />
        </>
      )}
    </section>
  )
}
