'use client'

import { type Locale, type MessageKey, t } from '@1vest/i18n'
import { saidFor } from '@1vest/portal/refusal'
import {
  Button,
  Check,
  ChoiceGroup,
  Dialog,
  FileDrop,
  FileRow,
  fill,
  JourneyShell,
  type JourneyStep,
  KeyValue,
  StatusBanner,
  TextArea,
  TextField,
} from '@1vest/ui'
import NextLink from 'next/link'
import { useRouter } from 'next/navigation'
import { type ReactNode, useActionState, useEffect, useState } from 'react'
import type { StepState } from '../app/(parcours)/souscriptions/actions'
import { ACCEPTED_DOCUMENTS, MAX_DOCUMENT_BYTES } from '../lib/upload'
import { CHANGE_THREAD } from './change-asked'
import { UploadCap } from './upload-cap'
import { useDocumentForm } from './use-document'

type Action = (state: StepState, form: FormData) => Promise<StepState>

const STATEMENTS = ['assessed', 'suitable', 'delivered'] as const

/**
 * PAR-32 (D2 v115): the assessment, the three statements, the suitability statement (the
 * document first), the solicitation; beside it, the order and what is printed. « Renvoyer à la
 * cliente avec un commentaire » is state 2.
 */
export function AttestForm({
  action,
  sendBack,
  steps,
  railTitle,
  id,
  holderId,
  name,
  female,
  canSendBack,
  today,
  order,
  printed,
  mentions,
  notice,
  locked,
  locale,
}: {
  action: Action
  sendBack: Action
  steps: JourneyStep[]
  railTitle: string
  id: string
  holderId: string
  name: string
  female: boolean
  canSendBack: boolean
  today: string
  order: { label: string; value: string }[]
  printed: { label: string; value: string }[]
  /** The firm's legal line (status, ORIAS number), printed at the attestation's foot. */
  mentions?: string
  /** What the order brings back to the adviser: the change the client asked (INV-52). */
  notice?: ReactNode
  /**
   * While that change is open, the foot's sentence (« Répondez d'abord à la demande de … ») and
   * « Attester avec un code » locked, leading to the thread (D2 v116, PAR-32 state 5).
   */
  locked?: string
  locale: Locale
}) {
  const router = useRouter()
  const [state, submit, busy] = useActionState(action, null)
  // `core` held a change the client asked meanwhile (#203): the page is drawn again, locked as
  // D2 v116 draws state 5, the statement's key let go (`spent`).
  const heldByChange = state?.error === 'change_asked'
  useEffect(() => {
    if (heldByChange) router.refresh()
  }, [heldByChange, router])
  const [backState, back, backBusy] = useActionState(sendBack, null)
  // The statement goes from the browser to `core` before the form is sent (#185).
  const doc = useDocumentForm({ holderId, subscriptionId: id }, 'report', { state, busy, submit })
  const file = doc.file
  const take = doc.take
  const [backOpen, setBackOpen] = useState(false)
  // Kept here so a refused attempt keeps what was ticked, and the foot counts what is left.
  const [ticked, setTicked] = useState<Record<string, boolean>>({})
  const [solicitation, setSolicitation] = useState<string | null>(null)
  const missing = [
    ...STATEMENTS.filter((k) => !ticked[k]).map((k) => ({
      name: t(`partner.attest.next.${k}` as MessageKey, locale),
      href: `#statement-${k}`,
    })),
    ...(file ? [] : [{ name: t('partner.attest.next.report', locale), href: '#declaration' }]),
    ...(solicitation
      ? []
      : [{ name: t('partner.attest.next.solicitation', locale), href: '#demarchage-oui' }]),
  ]
  const f = female ? '.f' : ''
  // Under the day's cap the banner speaks alone: no earlier refusal stays under the zone (#216).
  const reportCode = doc.capped ? undefined : (doc.error ?? state?.fields?.report)
  const reportError = reportCode
    ? ((t(`partner.attest.report.${reportCode}` as MessageKey, locale) as string | undefined) ??
      t('partner.attest.report.content', locale))
    : undefined
  return (
    <>
      <form
        onSubmit={(event) => {
          // Sent by `send`, outside React's form action, so the row's bar moves while the bytes go.
          event.preventDefault()
          void doc.send(event.currentTarget)
        }}
      >
        <input type="hidden" name="id" value={id} />
        <input type="hidden" name="holderId" value={holderId} />
        <JourneyShell
          fields="required"
          railTitle={railTitle}
          railLabel={t('partner.journey.rail', locale)}
          steps={steps}
          title={t('partner.journey.step.attest', locale)}
          linkAs={NextLink}
          later={{
            label: t('partner.journey.later', locale),
            onClick: () => router.push(`/souscriptions/${id}`),
          }}
          next={{
            label: t('partner.attest.submit', locale),
            type: 'submit',
            busy: doc.busy,
          }}
          left={
            locked
              ? {
                  left: 1,
                  nature: 'points',
                  say: locked,
                  next: { name: '', href: `#${CHANGE_THREAD}` },
                }
              : { left: missing.length, nature: 'points', next: missing[0] }
          }
          locale={locale}
        >
          {state?.error && state.error !== 'change_asked' && (
            <StatusBanner tone="error">
              {saidFor(state.error, t('partner.journey.error', locale), locale)}
            </StatusBanner>
          )}
          {notice}
          <p className="iv-t-body iv-muted">{t('partner.attest.form.lead', locale)}</p>
          <div className="par-cols">
            <div className="iv-vstack par-cols__main">
              <section className="iv-box iv-vstack par-form" aria-labelledby="evaluation">
                <h3 id="evaluation" className="iv-box__title">
                  {t('partner.attest.evaluation', locale)}
                </h3>
                <TextField
                  label={t('partner.attest.date', locale)}
                  name="assessedOn"
                  type="date"
                  defaultValue={today}
                  max={today}
                  locale={locale}
                />
                <ChoiceGroup legend={t('partner.attest.statements', locale)}>
                  {STATEMENTS.map((k) => (
                    <Check
                      key={k}
                      id={`statement-${k}`}
                      name={k}
                      checked={Boolean(ticked[k])}
                      onChange={(event) => setTicked((v) => ({ ...v, [k]: event.target.checked }))}
                      label={t(`partner.attest.statement.${k}` as MessageKey, locale)}
                    />
                  ))}
                </ChoiceGroup>
                {state?.fields?.statements && (
                  <p className="iv-field__error" role="alert">
                    {t('partner.attest.statements.missing', locale)}
                  </p>
                )}
              </section>
              <section className="iv-box iv-vstack par-form" aria-labelledby="declaration">
                <h3 id="declaration" className="iv-box__title">
                  {t('partner.attest.report', locale)}
                </h3>
                <p className="iv-t-footnote iv-muted">{t('partner.attest.report.help', locale)}</p>
                {doc.capped && <UploadCap onDismiss={doc.dismissCap} locale={locale} />}
                {file ? (
                  <FileRow
                    name={file.name}
                    state={doc.sending ? 'sending' : reportError ? 'error' : 'ok'}
                    progress={doc.progress}
                    message={reportError}
                    onCancel={doc.cancel}
                    onRemove={() => take([])}
                    onReplace={() => take([])}
                    locale={locale}
                  />
                ) : (
                  <FileDrop
                    title={t('partner.attest.drop', locale)}
                    overTitle={t('partner.attest.drop.over', locale)}
                    hint={t('partner.attest.drop.hint', locale)}
                    accept={ACCEPTED_DOCUMENTS.join(',')}
                    maxBytes={MAX_DOCUMENT_BYTES}
                    onFiles={take}
                    locale={locale}
                  />
                )}
                {!file && reportError && (
                  <p className="iv-field__error" role="alert">
                    {reportError}
                  </p>
                )}
              </section>
              <section className="iv-box iv-vstack par-form" aria-labelledby="demarchage">
                <ChoiceGroup legend={t('partner.attest.solicitation', locale)}>
                  <div className="par-choices">
                    <Check
                      type="radio"
                      id="demarchage-oui"
                      name="solicitation"
                      value="yes"
                      checked={solicitation === 'yes'}
                      onChange={() => setSolicitation('yes')}
                      label={t('partner.attest.solicitation.yes', locale)}
                    />
                    <Check
                      type="radio"
                      name="solicitation"
                      value="no"
                      checked={solicitation === 'no'}
                      onChange={() => setSolicitation('no')}
                      label={t('partner.attest.solicitation.no', locale)}
                    />
                  </div>
                </ChoiceGroup>
                <p id="demarchage" className="iv-field__help">
                  {t('partner.attest.solicitation.help', locale)}
                </p>
                {state?.fields?.solicitation && (
                  <p className="iv-field__error" role="alert">
                    {t('partner.attest.solicitation.missing', locale)}
                  </p>
                )}
              </section>
              {canSendBack && !locked && (
                <div>
                  <Button variant="tertiary" icon="arrow-back" onClick={() => setBackOpen(true)}>
                    {t(`partner.attest.send_back${f}` as MessageKey, locale)}
                  </Button>
                </div>
              )}
            </div>
            <aside className="iv-vstack par-cols__side par-sticky">
              <section className="iv-box" aria-labelledby="souscription">
                <div className="iv-box__head">
                  <h3 id="souscription" className="iv-box__title">
                    {t('partner.attest.order', locale)}
                  </h3>
                </div>
                <KeyValue stacked items={order.map((o) => ({ ...o, key: o.label }))} />
              </section>
              <section className="iv-box" aria-labelledby="imprime">
                <div className="iv-box__head">
                  <h3 id="imprime" className="iv-box__title">
                    {t('partner.attest.printed', locale)}
                  </h3>
                </div>
                <KeyValue stacked items={printed.map((o) => ({ ...o, key: o.label }))} />
                {mentions && <p className="iv-box__foot iv-muted">{mentions}</p>}
              </section>
            </aside>
          </div>
        </JourneyShell>
      </form>
      <Dialog
        open={backOpen}
        onClose={() => setBackOpen(false)}
        title={fill(t('partner.attest.send_back.title', locale), { name })}
        actions={
          <>
            <Button variant="secondary" onClick={() => setBackOpen(false)}>
              {t('partner.attest.cancel', locale)}
            </Button>
            <Button variant="primary" type="submit" form="renvoyer" busy={backBusy}>
              {t('partner.attest.send_back.action', locale)}
            </Button>
          </>
        }
        locale={locale}
      >
        <form id="renvoyer" action={back} className="iv-vstack par-form">
          <input type="hidden" name="id" value={id} />
          <p>{t(`partner.attest.send_back.body${f}` as MessageKey, locale)}</p>
          <TextArea
            label={t('partner.attest.send_back.comment', locale)}
            name="reason"
            error={
              backState?.fields?.reason ? t('partner.attest.send_back.missing', locale) : undefined
            }
            locale={locale}
          />
          {backState?.error && (
            <StatusBanner tone="error">
              {saidFor(backState.error, t('partner.journey.error', locale), locale)}
            </StatusBanner>
          )}
        </form>
      </Dialog>
    </>
  )
}
