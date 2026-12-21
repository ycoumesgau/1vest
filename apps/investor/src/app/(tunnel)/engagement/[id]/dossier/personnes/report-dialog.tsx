'use client'

import type { Locale } from '@1vest/i18n'
import {
  Button,
  Combobox,
  Dialog,
  type DictationSettle,
  FieldsNote,
  Icon,
  RadioCard,
  RadioCards,
  StatusBanner,
  TextArea,
} from '@1vest/ui'
import { useId, useRef, useState, useTransition } from 'react'
import { REQUEST_MAX } from '@/lib/entity-identity'
import {
  PERSON_REPORT_DATA,
  PERSON_REPORT_INFOS,
  type PersonReportField,
  type PersonReportInfo,
} from '@/lib/entity-people'
import { reportPerson } from './actions'

export type PersonReportTexts = Record<
  | 'action'
  | 'title'
  | 'body'
  | 'infos'
  | 'identity'
  | 'document'
  | 'function'
  | 'other'
  | 'data'
  | 'missingData'
  | 'text'
  | 'note'
  | 'cancel'
  | 'send'
  | 'missingInfo'
  | 'missingText'
  | 'failed'
  | 'closed',
  string
> & { fields: Record<PersonReportField, string> }

/**
 * « Signaler une erreur » on a person's card (D1 (suite) v31 `PersonnesFiche` 10 c, #1095): which
 * information, which data for « Identité » and « Pièce d'identité » (v47 `PersonnesSignalementDonnee`),
 * what is exact (dictation), sent to 1vest. The card keeps its value until 1vest
 * answers; sent, the card reads « Erreur signalée le … » (v33 state 0).
 */
export function ReportDialog({
  id,
  personId,
  name,
  texts,
  onClose,
  onDone,
  locale,
}: {
  id: string
  personId: string
  name: string
  texts: PersonReportTexts
  onClose: () => void
  onDone: () => void
  locale: Locale
}) {
  const [info, setInfo] = useState<PersonReportInfo | null>(null)
  const [data, setData] = useState<PersonReportField | null>(null)
  const [text, setText] = useState('')
  const [missing, setMissing] = useState<{ info?: boolean; data?: boolean; text?: boolean }>({})
  const [failed, setFailed] = useState<'failed' | 'closed' | null>(null)
  const [busy, start] = useTransition()
  const settle = useRef<DictationSettle | null>(null)
  const field = useId()
  const dataId = useId()
  const choices: readonly PersonReportField[] =
    info === 'identity' || info === 'document' ? PERSON_REPORT_DATA[info] : []
  const go = () =>
    start(async () => {
      // A dictation under way gives its last words first (D0 v90).
      const words = settle.current ? await settle.current() : text
      if (words !== text) setText(words)
      // Said on « Envoyer le signalement », never before (v47 4).
      const lacks = { info: !info, data: choices.length > 0 && !data, text: !words.trim() }
      setMissing(lacks)
      if (lacks.info || lacks.data || lacks.text || !info) {
        if (!lacks.info) document.getElementById(lacks.data ? dataId : field)?.focus()
        return
      }
      setFailed(null)
      const result = await reportPerson(id, personId, {
        info,
        ...(choices.length > 0 && data ? { field: data } : {}),
        text: words,
      }).catch(() => ({ ok: false, status: 500 }) as const)
      if (result.ok) return onDone()
      if ('fields' in result && (result.fields?.text || result.fields?.field)) {
        setMissing({ data: Boolean(result.fields.field), text: Boolean(result.fields.text) })
        return
      }
      // The file left the team's hands meanwhile (sent, or taken by 1vest): no retry helps.
      setFailed(result.status === 409 ? 'closed' : 'failed')
    })
  return (
    <Dialog
      open
      wide
      stack
      onClose={onClose}
      title={texts.title.replace('{{name}}', name)}
      locale={locale}
      actions={
        <>
          <Button variant="secondary" onClick={onClose}>
            {texts.cancel}
          </Button>
          {failed !== 'closed' && (
            <Button variant="primary" busy={busy} onClick={go}>
              {texts.send}
            </Button>
          )}
        </>
      }
    >
      {failed && (
        <StatusBanner tone="error" locale={locale}>
          {failed === 'closed' ? texts.closed : texts.failed}
        </StatusBanner>
      )}
      <p className="iv-t-subhead inv-flat">{texts.body}</p>
      <FieldsNote locale={locale} />
      <RadioCards legend={texts.infos} row error={missing.info ? texts.missingInfo : undefined}>
        {PERSON_REPORT_INFOS.map((i) => (
          <RadioCard
            key={i}
            name={`ep-report-${personId}`}
            value={i}
            label={texts[i]}
            checked={info === i}
            onChange={() => {
              setInfo(i)
              // Another information forgets the data chosen (v47 2).
              setData(null)
              setMissing((m) => ({ ...m, info: false, data: false }))
            }}
          />
        ))}
      </RadioCards>
      {choices.length > 0 && (
        <Combobox
          id={dataId}
          label={texts.data}
          entries={choices.map((c) => ({ value: c, label: texts.fields[c] }))}
          value={data}
          onChange={(value) => {
            const chosen = choices.find((c) => c === value) ?? null
            setData(chosen)
            if (chosen) setMissing((m) => ({ ...m, data: false }))
          }}
          error={missing.data ? texts.missingData : undefined}
          locale={locale}
        />
      )}
      <TextArea
        id={field}
        label={texts.text}
        value={text}
        onChange={(value) => {
          setText(value.slice(0, REQUEST_MAX))
          if (missing.text && value.trim()) setMissing((m) => ({ ...m, text: false }))
        }}
        maxLength={REQUEST_MAX}
        rows={3}
        error={missing.text ? texts.missingText : undefined}
        settle={settle}
        locale={locale}
      />
      <p className="iv-note">
        <Icon name="info" />
        <span>{texts.note}</span>
      </p>
    </Dialog>
  )
}
