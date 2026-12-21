'use client'

import { type Locale, t } from '@1vest/i18n'
import { failedText } from '@1vest/portal/refusal'
import {
  Button,
  FieldsNote,
  FileDrop,
  FileRow,
  jpegOf,
  RadioCard,
  RadioCards,
  TextArea,
  Toast,
  Toasts,
} from '@1vest/ui'
import { useRouter, useSearchParams } from 'next/navigation'
import { useRef, useState } from 'react'
import { prepareReviewDocument } from '../app/(espace)/clients/foyers/actions'
import type { SpotAnswerKind } from '../lib/core'
import { say } from '../lib/format'
import { type Dropped, refusedFile, spotWhy } from '../lib/spot'
import type { Uploaded } from '../lib/upload'
import { sendToCore } from './send-to-core'
import { answerSpotRequest } from './spot-actions'

/** The address's word once an answer left: its toast (D2 v194 9 c, v195 9 c bis). */
export const SPOT_SENT = 'envoye'

/** « Compte rendu envoyé à 1vest. » or « Réponse envoyée à 1vest. », once. */
export function SpotSentToast({ locale }: { locale: Locale }) {
  const router = useRouter()
  const sent = useSearchParams().get(SPOT_SENT)
  if (sent !== 'document' && sent !== 'message') return null
  return (
    <Toasts>
      <Toast
        onClose={() => router.replace(window.location.pathname, { scroll: false })}
        locale={locale}
      >
        {t(sent === 'message' ? 'partner.spot.sent.message' : 'partner.spot.sent.document', locale)}
      </Toast>
    </Toasts>
  )
}

/**
 * The answer under a sampling request's thread (D2 v194 9 a to 9 c, v195, v196 9 e): the report
 * recorded with the review first, another document, or no document; a message, optional with a
 * document. A refused file is never sent, and keeps « Envoyer à 1vest » disabled.
 */
export function SpotAnswer({
  requestId,
  householdId,
  recorded,
  late,
  paths,
  locale,
}: {
  requestId: string
  householdId: string
  recorded: { title: string; reviewedOn: string } | null
  late: boolean
  paths: string[]
  locale: Locale
}) {
  const router = useRouter()
  const [kind, setKind] = useState<SpotAnswerKind>(recorded ? 'recorded' : 'document')
  const [body, setBody] = useState('')
  const [file, setFile] = useState<Dropped | null>(null)
  const [busy, setBusy] = useState(false)
  const [failed, setFailed] = useState<number | false>(false)
  const uploaded = useRef<Uploaded | null>(null)
  const sentFile = useRef<{ file: File; uploaded: Uploaded } | null>(null)
  const picker = useRef<HTMLInputElement>(null)

  const drop = async (files: File[]) => {
    const f = files[0]
    if (!f) return
    uploaded.current = null
    const refused = refusedFile(f, locale)
    if (refused) {
      setFile({ name: f.name, state: 'error', message: refused })
      return
    }
    setFile({ name: f.name, state: 'sending', progress: 0 })
    const answer = await sendToCore(f, householdId, prepareReviewDocument, sentFile, {
      progress: (pct) => setFile((s) => (s?.state === 'sending' ? { ...s, progress: pct } : s)),
    })
    if ('error' in answer) {
      setFile(
        answer.error === 'cancelled'
          ? null
          : { name: f.name, state: 'error', message: t('partner.spot.form.refused.send', locale) },
      )
      return
    }
    uploaded.current = answer
    setFile({ name: f.name, state: 'ok' })
  }
  const remove = () => {
    uploaded.current = null
    sentFile.current = null
    setFile(null)
  }
  const why = spotWhy(kind, body, file, Boolean(recorded))
  const submit = async () => {
    if (why || busy) return
    setBusy(true)
    setFailed(false)
    // « Un autre document » with none dropped, on a review with no report: the message alone.
    const as: SpotAnswerKind = kind === 'document' && !uploaded.current ? 'message' : kind
    const answer = await answerSpotRequest({
      requestId,
      kind: as,
      body,
      document: as === 'document' ? uploaded.current : null,
      paths,
    })
    setBusy(false)
    if (!answer.ok) {
      setFailed(answer.status ?? 0)
      return
    }
    // The toast outlives the form, which leaves with the open request (D2 v194 9 c).
    router.replace(
      `${window.location.pathname}?${SPOT_SENT}=${as === 'message' ? 'message' : 'document'}#demandes-onevest`,
      {
        scroll: false,
      },
    )
  }
  const zone =
    kind === 'document' &&
    (file ? (
      <FileRow
        name={file.name}
        state={file.state === 'ok' ? 'filed' : file.state}
        progress={file.state === 'sending' ? file.progress : undefined}
        message={
          file.state === 'error'
            ? file.message
            : file.state === 'ok'
              ? t('partner.spot.form.filed', locale)
              : undefined
        }
        onReplace={file.state === 'error' ? () => picker.current?.click() : undefined}
        onRemove={file.state !== 'sending' ? remove : undefined}
        removeLabel={say('partner.spot.form.remove', locale, { name: file.name })}
        locale={locale}
      />
    ) : (
      <FileDrop
        title={t('partner.spot.form.drop', locale)}
        overTitle={t('partner.spot.form.drop.over', locale)}
        hint={t('partner.spot.form.drop.hint', locale)}
        onFiles={drop}
        locale={locale}
      />
    ))
  return (
    <div className="iv-vstack par-spot-answer">
      {late && <p className="iv-muted">{t('partner.spot.form.late', locale)}</p>}
      <FieldsNote locale={locale} />
      {recorded ? (
        <RadioCards legend={t('partner.spot.form.choice', locale)} more={zone || null}>
          <RadioCard
            name={`spot-${requestId}`}
            checked={kind === 'recorded'}
            onChange={() => setKind('recorded')}
            label={t('partner.spot.form.recorded', locale)}
            description={say('partner.spot.form.recorded.help', locale, {
              title: recorded.title,
              date: new Intl.DateTimeFormat(locale === 'en' ? 'en-GB' : 'fr-FR').format(
                new Date(`${recorded.reviewedOn}T12:00:00Z`),
              ),
            })}
          />
          <RadioCard
            name={`spot-${requestId}`}
            checked={kind === 'document'}
            onChange={() => setKind('document')}
            label={t('partner.spot.form.other', locale)}
            description={t('partner.spot.form.other.help', locale)}
          />
          <RadioCard
            name={`spot-${requestId}`}
            checked={kind === 'message'}
            onChange={() => {
              remove()
              setKind('message')
            }}
            label={t('partner.spot.form.none', locale)}
            description={t('partner.spot.form.none.help', locale)}
          />
        </RadioCards>
      ) : (
        // A review recorded with no report: no choice, the drop zone and the message (v195 9 b).
        <div className="iv-field">
          <span className="iv-field__label">{t('partner.spot.form.no_report', locale)}</span>
          {zone}
        </div>
      )}
      <input
        ref={picker}
        type="file"
        hidden
        tabIndex={-1}
        aria-hidden="true"
        onChange={(event) => {
          const f = event.currentTarget.files?.[0]
          event.currentTarget.value = ''
          if (f) void jpegOf(f).then((file) => drop([file]))
        }}
      />
      <TextArea
        label={t(
          kind === 'message' ? 'partner.spot.form.message' : 'partner.spot.form.message.optional',
          locale,
        )}
        value={body}
        onChange={setBody}
        maxLength={2000}
        locale={locale}
      />
      <div className="par-spot-answer__send">
        <Button
          variant="primary"
          onClick={submit}
          disabled={Boolean(why) || busy}
          aria-describedby={why ? `spot-why-${requestId}` : undefined}
        >
          {t('partner.spot.form.send', locale)}
        </Button>
        {why && (
          <p className="iv-field__help" id={`spot-why-${requestId}`}>
            {t(`partner.spot.form.why.${why}`, locale)}
          </p>
        )}
        {failed !== false && (
          <p className="iv-field__error" role="alert">
            {failedText(failed, t('partner.spot.form.failed', locale), locale)}
          </p>
        )}
      </div>
    </div>
  )
}
