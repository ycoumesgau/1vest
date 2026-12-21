'use client'

import { type Locale, t } from '@1vest/i18n'
import { Button, ButtonLink, Check, Dialog, StatusBanner, TextArea } from '@1vest/ui'
import NextLink from 'next/link'
import { useActionState, useState } from 'react'
import { useFormStatus } from 'react-dom'
import { ANSWER_MAX } from '../../lib/company-reports'
import { say } from '../../lib/format'
import { answerReport, type ReportFormState, resendReport, transmitReport } from './actions'

type Where = { company: string; page: string; section?: string }

function Hidden({ where }: { where: Where }) {
  return (
    <>
      <input type="hidden" name="company" value={where.company} />
      <input type="hidden" name="page" value={where.page} />
      {where.section && <input type="hidden" name="section" value={where.section} />}
    </>
  )
}

function Send({ children }: { children: string }) {
  const { pending } = useFormStatus()
  return (
    <Button variant="primary" type="submit" busy={pending}>
      {children}
    </Button>
  )
}

/**
 * The reported block's actions (D2 v212 2, 4; v219 1): « Corriger » opens the step in update mode,
 * a full page, asked first once an answer is kept (« Corriger le bloc ? »: the correction withdraws
 * it); « Répondre sans corriger », or « Modifier la réponse » with its text, opens the window,
 * the answer required, 1 000 characters at most, kept until « Renvoyer ».
 */
export function CorrectActions({
  where,
  correct,
  correctBlocked = null,
  confirmCorrect,
  answer,
  name,
  block,
  locale,
}: {
  where: Where
  correct: string | null
  /** « Corriger » disabled, its reason underneath (D2 v219 3): nowhere for its step to open. */
  correctBlocked?: string | null
  /** « Corriger le bloc ? »: the window's sentence once an answer is kept (v219 1 b, v220 1). */
  confirmCorrect: string | null
  /** `edit`: the answer kept, reopened; null for a first answer. */
  answer: { edit: string | null } | null
  /** The client, who reads the answer in the block. */
  name: string
  block: string
  locale: Locale
}) {
  const [open, setOpen] = useState(false)
  const [asking, setAsking] = useState(false)
  const [state, act, sending] = useActionState<ReportFormState, FormData>(answerReport, null)
  const error = state?.fields?.text
  const form = `cr-answer-${where.section}`
  const editing = answer?.edit != null
  const why = `cr-correct-why-${where.section}`
  // « Corriger » names its block, the visible word first (one per reported block in the panel).
  const label = say('partner.cr.correct.label', locale, { step: block })
  return (
    <div className="par-cr__actions">
      {!correct && correctBlocked && (
        <Button
          variant="secondary"
          size="sm"
          icon="edit"
          disabled
          aria-describedby={why}
          aria-label={label}
        >
          {t('partner.cr.correct', locale)}
        </Button>
      )}
      {correct &&
        (confirmCorrect ? (
          <Button
            variant="secondary"
            size="sm"
            icon="edit"
            onClick={() => setAsking(true)}
            aria-label={label}
          >
            {t('partner.cr.correct', locale)}
          </Button>
        ) : (
          <ButtonLink
            as={NextLink}
            variant="secondary"
            size="sm"
            icon="edit"
            href={correct}
            aria-label={label}
          >
            {t('partner.cr.correct', locale)}
          </ButtonLink>
        ))}
      {correct && confirmCorrect && (
        <Dialog
          open={asking}
          onClose={() => setAsking(false)}
          title={t('partner.cr.correct.title', locale)}
          phoneSheet
          actions={
            <>
              <Button variant="secondary" onClick={() => setAsking(false)}>
                {t('partner.cr.correct.cancel', locale)}
              </Button>
              <ButtonLink as={NextLink} variant="primary" href={correct}>
                {t('partner.cr.correct.go', locale)}
              </ButtonLink>
            </>
          }
          locale={locale}
        >
          <p>{confirmCorrect}</p>
        </Dialog>
      )}
      {answer && (
        <Button variant="tertiary" size="sm" onClick={() => setOpen(true)}>
          {t(editing ? 'partner.cr.answer.edit' : 'partner.cr.answer', locale)}
        </Button>
      )}
      {answer && (
        <Dialog
          open={open}
          onClose={() => setOpen(false)}
          title={t('partner.cr.answer.title', locale)}
          phoneSheet
          actions={
            <>
              <Button variant="secondary" onClick={() => setOpen(false)}>
                {t('partner.cr.answer.cancel', locale)}
              </Button>
              <Button variant="primary" type="submit" form={form} busy={sending}>
                {t('partner.cr.answer.send', locale)}
              </Button>
            </>
          }
          locale={locale}
        >
          <form id={form} action={act} className="iv-vstack">
            <Hidden where={where} />
            <p>{say('partner.cr.answer.body', locale, { name })}</p>
            <TextArea
              name="text"
              label={t('partner.cr.answer.field', locale)}
              help={t('partner.cr.answer.help', locale)}
              keepHelp
              maxLength={ANSWER_MAX}
              rows={4}
              defaultValue={answer.edit ?? undefined}
              error={
                error === 'too_long'
                  ? t('partner.cr.answer.too_long', locale)
                  : error
                    ? t('partner.cr.answer.missing', locale)
                    : undefined
              }
              locale={locale}
            />
            {state?.failed && (
              <StatusBanner tone="error" locale={locale}>
                {t('partner.cr.answer.failed', locale)}
              </StatusBanner>
            )}
          </form>
        </Dialog>
      )}
      {!correct && correctBlocked && (
        <p className="iv-t-footnote iv-muted par-cr__why" id={why}>
          {correctBlocked}
        </p>
      )}
    </div>
  )
}

const LINES = [
  'legal_name',
  'legal_form',
  'siren',
  'registered_on',
  'registered_office',
  'activity',
  'share_capital',
  'officers',
  'other',
] as const

/**
 * A value read on the register (D2 v212 5): no « Corriger »; « Déposer un extrait plus récent »
 * (the identity step, the piece first) or « Transmettre à 1vest », INV-62's dialog filled with
 * the line, the client's sentence and his proof.
 */
export function RegisterActions({
  where,
  extract,
  lines,
  text,
  documentId,
  locale,
}: {
  where: Where
  extract: string
  lines: string[]
  text: string
  /** His proof, if he attached one: sent with the report. */
  documentId: string | null
  locale: Locale
}) {
  const [open, setOpen] = useState(false)
  const [state, act, sending] = useActionState<ReportFormState, FormData>(transmitReport, null)
  const form = `cr-transmit-${where.section}`
  return (
    <div className="par-cr__actions">
      {extract && (
        <ButtonLink as={NextLink} variant="secondary" size="sm" icon="upload" href={extract}>
          {t('partner.cr.register.extract', locale)}
        </ButtonLink>
      )}
      <Button variant="secondary" size="sm" onClick={() => setOpen(true)}>
        {t('partner.cr.register.transmit', locale)}
      </Button>
      <Dialog
        open={open}
        onClose={() => setOpen(false)}
        title={t('inv.ei.report.title', locale)}
        phoneSheet
        actions={
          <>
            <Button variant="secondary" onClick={() => setOpen(false)}>
              {t('inv.ei.report.cancel', locale)}
            </Button>
            <Button variant="primary" type="submit" form={form} busy={sending}>
              {t('inv.ei.report.send', locale)}
            </Button>
          </>
        }
        locale={locale}
      >
        <form id={form} action={act} className="iv-vstack">
          <Hidden where={where} />
          {documentId && <input type="hidden" name="documentId" value={documentId} />}
          <fieldset className="iv-vstack par-cr__lines">
            <legend className="iv-t-subhead">{t('inv.ei.report.lines', locale)}</legend>
            {LINES.map((line) => (
              <Check
                key={line}
                name="lines"
                value={line}
                defaultChecked={lines.includes(line)}
                label={t(`inv.ei.registry.${line}`, locale)}
              />
            ))}
            {state?.fields?.lines && (
              <p className="iv-field__error">{t('inv.ei.report.missing.lines', locale)}</p>
            )}
          </fieldset>
          <TextArea
            name="text"
            label={t('inv.ei.report.text', locale)}
            defaultValue={text}
            rows={3}
            error={state?.fields?.text ? t('inv.ei.report.missing.text', locale) : undefined}
            locale={locale}
          />
          {documentId && (
            <p className="iv-t-footnote">
              {t('partner.cr.quote.proof', locale)}
              {' · '}
              <NextLink className="iv-link" href={`/telecharger/${documentId}`} target="_blank">
                {t('partner.cr.quote.open', locale)}
              </NextLink>
            </p>
          )}
          {state?.failed && (
            <StatusBanner tone="error" locale={locale}>
              {t('inv.ei.report.failed', locale)}
            </StatusBanner>
          )}
        </form>
      </Dialog>
    </div>
  )
}

/**
 * The panel's foot (D2 v212 2, 3): « Fermer » and « Renvoyer à … », disabled with its reason
 * until every reported block is corrected or answered.
 */
export function ResendButtons({
  where,
  label,
  why,
  close,
  locale,
}: {
  where: Where
  label: string | null
  why: string | null
  close: string
  locale: Locale
}) {
  const [state, act] = useActionState<ReportFormState, FormData>(resendReport, null)
  return (
    <>
      <ButtonLink as={NextLink} variant="secondary" href={close}>
        {t('partner.cr.close', locale)}
      </ButtonLink>
      {label && (
        <form action={act} className="par-cr__resend">
          <Hidden where={where} />
          {why ? (
            <Button variant="primary" disabled aria-describedby="cr-why">
              {label}
            </Button>
          ) : (
            <Send>{label}</Send>
          )}
          {state?.failed && (
            <span className="iv-field__error" role="alert">
              {t('partner.cr.resend.failed', locale)}
            </span>
          )}
        </form>
      )}
    </>
  )
}
