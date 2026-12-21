'use client'

import { type Locale, type MessageKey, t } from '@1vest/i18n'
import { saidFor } from '@1vest/portal/refusal'
import {
  Button,
  ButtonLink,
  Dialog,
  type DictationSettle,
  FieldsNote,
  FileDrop,
  FileRow,
  fill,
  IconButton,
  Menu,
  type MenuEntry,
  StatusBanner,
  TextArea,
} from '@1vest/ui'
import NextLink from 'next/link'
import { useRouter } from 'next/navigation'
import {
  type ComponentProps,
  startTransition,
  useActionState,
  useEffect,
  useRef,
  useState,
} from 'react'
import type { TrackState } from '../app/(espace)/souscriptions/[id]/actions'
import { ACCEPTED_DOCUMENTS, MAX_DOCUMENT_BYTES } from '../lib/upload'
import { PaperForm } from './paper-form'
import { UploadCap } from './upload-cap'
import { useDocumentForm } from './use-document'

/** `core`'s cap on a reason given to an order (#202): the field takes no more. */
const REASON_MOST = 1000

type Action = (state: TrackState, form: FormData) => Promise<TrackState>

/**
 * The actions of PAR-33's head: « Répondre pour la cliente » while a request made to her is
 * open, and « Autres actions » (state 1) with what `core` allows now: « Renvoyer avec un
 * message », « Déposer un bulletin signé sur papier » (PAR-33-papier, #243) and « Annuler la
 * souscription » (state 5, its reason required). « Relancer » waits on `core`'s reminder (write 5,
 * asked).
 */
export function TrackActions({
  id,
  name,
  female,
  summary,
  answerHref,
  fillHref,
  canSendBack,
  canCancel,
  sendBack,
  cancel,
  paper,
  locale,
}: {
  id: string
  name: string
  female: boolean
  /** « Camille Vasseur · VCE 3, part A · 20 000 € », in the cancel dialog. */
  summary: string
  answerHref: string | null
  /** « Remplir pour le client » (D2 PAR-33 state 1, PAR-33-remplir), first of the menu. */
  fillHref?: string | null
  canSendBack: boolean
  canCancel: boolean
  sendBack: Action
  cancel: Action
  /** The paper form's dialog, when the order may take one now (`mayFilePaper`). */
  paper?: Omit<ComponentProps<typeof PaperForm>, 'open' | 'onClose' | 'locale'> | null
  locale: Locale
}) {
  const f = female ? '.f' : ''
  const router = useRouter()
  const [open, setOpen] = useState(false)
  const [dialog, setDialog] = useState<'send_back' | 'cancel' | 'paper' | null>(null)
  const [backState, back, backBusy] = useActionState(sendBack, null)
  const [cancelState, doCancel, cancelBusy] = useActionState(cancel, null)
  const box = useRef<HTMLDivElement>(null)
  useEffect(() => {
    if (!open) return
    const away = (event: MouseEvent | KeyboardEvent) => {
      if (event instanceof KeyboardEvent && event.key !== 'Escape') return
      if (event instanceof MouseEvent && box.current?.contains(event.target as Node)) return
      setOpen(false)
    }
    document.addEventListener('mousedown', away)
    document.addEventListener('keydown', away)
    return () => {
      document.removeEventListener('mousedown', away)
      document.removeEventListener('keydown', away)
    }
  }, [open])
  useEffect(() => {
    if (open) box.current?.querySelector<HTMLElement>('[role="menuitem"]')?.focus()
  }, [open])
  const pick = (which: 'send_back' | 'cancel' | 'paper') => () => {
    setOpen(false)
    setDialog(which)
  }
  const items: MenuEntry[] = [
    ...(fillHref
      ? [
          {
            label: t(`partner.fill.menu${f}` as MessageKey, locale),
            onSelect: () => {
              setOpen(false)
              router.push(fillHref)
            },
          },
        ]
      : []),
    ...(canSendBack
      ? [{ label: t('partner.track.send_back', locale), onSelect: pick('send_back') }]
      : []),
    ...(paper ? [{ label: t('partner.paper.menu', locale), onSelect: pick('paper') }] : []),
    ...((fillHref || canSendBack || paper) && canCancel ? (['separator'] as const) : []),
    ...(canCancel
      ? [{ label: t('partner.track.cancel', locale), danger: true, onSelect: pick('cancel') }]
      : []),
  ]
  if (!answerHref && items.length === 0) return null
  return (
    <div className="par-client__actions">
      {answerHref && (
        <ButtonLink as={NextLink} variant="secondary" href={answerHref}>
          {t(`partner.track.answer${f}` as MessageKey, locale)}
        </ButtonLink>
      )}
      {items.length > 0 && (
        <div className="par-more" ref={box}>
          <IconButton
            icon="more"
            label={t('partner.track.more', locale)}
            aria-haspopup="menu"
            aria-expanded={open}
            onClick={() => setOpen((o) => !o)}
          />
          {open && (
            <div className="par-more__menu">
              <Menu label={t('partner.track.more', locale)} items={items} />
            </div>
          )}
        </div>
      )}
      {paper && (
        <PaperForm
          {...paper}
          open={dialog === 'paper'}
          onClose={() => setDialog(null)}
          locale={locale}
        />
      )}
      <Dialog
        open={dialog === 'send_back'}
        onClose={() => setDialog(null)}
        title={fill(t('partner.track.send_back.title', locale), { name })}
        actions={
          <>
            <Button variant="secondary" onClick={() => setDialog(null)}>
              {t('partner.track.cancel.back', locale)}
            </Button>
            <Button variant="primary" type="submit" form="renvoyer" busy={backBusy}>
              {t('partner.track.send_back.action', locale)}
            </Button>
          </>
        }
        locale={locale}
      >
        <form id="renvoyer" action={back} className="iv-vstack par-form">
          <input type="hidden" name="id" value={id} />
          <p>{t(`partner.track.send_back.body${f}` as MessageKey, locale)}</p>
          <FieldsNote locale={locale} />
          <TextArea
            label={t('partner.track.send_back.message', locale)}
            name="reason"
            maxLength={REASON_MOST}
            error={
              backState?.fields?.reason ? t('partner.track.send_back.missing', locale) : undefined
            }
            locale={locale}
          />
          {backState?.error && (
            <StatusBanner tone="error">
              {saidFor(backState.error, t('partner.track.error', locale), locale)}
            </StatusBanner>
          )}
        </form>
      </Dialog>
      <Dialog
        open={dialog === 'cancel'}
        onClose={() => setDialog(null)}
        title={t('partner.track.cancel.title', locale)}
        actions={
          <>
            <Button variant="secondary" onClick={() => setDialog(null)}>
              {t('partner.track.cancel.back', locale)}
            </Button>
            <Button variant="danger" type="submit" form="annuler" busy={cancelBusy}>
              {t('partner.track.cancel', locale)}
            </Button>
          </>
        }
        locale={locale}
      >
        <form id="annuler" action={doCancel} className="iv-vstack par-form">
          <input type="hidden" name="id" value={id} />
          <p>{summary}</p>
          <FieldsNote locale={locale} />
          <TextArea
            label={t('partner.track.cancel.reason', locale)}
            name="reason"
            maxLength={REASON_MOST}
            rows={3}
            help={t('partner.track.cancel.help', locale)}
            error={
              cancelState?.fields?.reason ? t('partner.track.cancel.missing', locale) : undefined
            }
            locale={locale}
          />
          {cancelState?.error && (
            <StatusBanner tone="error">
              {saidFor(cancelState.error, t('partner.track.error', locale), locale)}
            </StatusBanner>
          )}
        </form>
      </Dialog>
    </div>
  )
}

/**
 * PAR-34, drawn as PAR-33 state 3: under the thread, the document received (dropped first),
 * then « Votre réponse », a composer with dictation; « Envoyer » or Ctrl+Enter (⌘+Enter) sends.
 * A dictation under way is settled first, so its last words go with the answer (D0 v90).
 */
export function AnswerForm({
  id,
  holderId,
  requestId,
  action,
  locale,
}: {
  id: string
  holderId: string
  requestId: string
  action: Action
  locale: Locale
}) {
  const [state, submit, busy] = useActionState(action, null)
  const [body, setBody] = useState('')
  // The document received goes from the browser to `core` before the answer is sent (#185).
  const doc = useDocumentForm({ holderId, subscriptionId: id }, 'document', {
    state,
    busy,
    submit,
  })
  const file = doc.file
  const take = doc.take
  const form = useRef<HTMLFormElement>(null)
  const settle = useRef<DictationSettle | null>(null)
  const settled = useRef(false)
  // Under the day's cap the banner speaks alone: no earlier refusal stays under the zone (#216).
  const documentCode = doc.capped ? undefined : (doc.error ?? state?.fields?.document)
  const documentError = documentCode
    ? ((t(`partner.attest.report.${documentCode}` as MessageKey, locale) as string | undefined) ??
      t('partner.attest.report.content', locale))
    : undefined
  return (
    <form
      ref={form}
      className="iv-vstack par-answer"
      onSubmit={(event) => {
        // Sent by `send`, outside React's form action, so the row's bar moves while the bytes go.
        event.preventDefault()
        // The dictation's last words first (D0 v90): the form is sent again once they are in.
        if (!settled.current && settle.current) {
          const again = (done: string) => {
            setBody(done)
            settled.current = true
            requestAnimationFrame(() => form.current?.requestSubmit())
          }
          const words = settle.current()
          if (typeof words !== 'string') {
            void words.then(again)
            return
          }
          if (words !== body) return again(words)
        }
        settled.current = false
        // An empty answer is refused before any byte goes: the server says so.
        void doc.send(event.currentTarget, !body.trim())
      }}
    >
      <input type="hidden" name="id" value={id} />
      <input type="hidden" name="holderId" value={holderId} />
      <input type="hidden" name="requestId" value={requestId} />
      <input type="hidden" name="body" value={body} />
      {doc.capped && <UploadCap onDismiss={doc.dismissCap} locale={locale} />}
      {file ? (
        <FileRow
          name={file.name}
          state={doc.sending ? 'sending' : documentError ? 'error' : 'ok'}
          progress={doc.progress}
          onCancel={doc.cancel}
          message={documentError ?? t('partner.track.reply.by_you', locale)}
          onRemove={() => take([])}
          onReplace={() => take([])}
          locale={locale}
        />
      ) : (
        <FileDrop
          title={t('partner.track.reply.drop', locale)}
          overTitle={t('partner.track.reply.drop.over', locale)}
          hint={t('partner.track.reply.drop.hint', locale)}
          accept={ACCEPTED_DOCUMENTS.join(',')}
          maxBytes={MAX_DOCUMENT_BYTES}
          onFiles={take}
          locale={locale}
        />
      )}
      {!file && documentError && (
        <p className="iv-field__error" role="alert">
          {documentError}
        </p>
      )}
      <div className="iv-composer">
        <TextArea
          label={t('partner.track.reply', locale)}
          rows={1}
          grow
          value={body}
          onChange={setBody}
          settle={settle}
          // The error says the field was empty when sent: it goes once something is written.
          error={
            state?.fields?.body && !body.trim()
              ? t('partner.track.reply.missing', locale)
              : undefined
          }
          onKeyDown={(event) => {
            // Enter goes to the line; Ctrl+Enter (⌘+Enter on a Mac) sends (D0 v84).
            if (event.key !== 'Enter' || !(event.ctrlKey || event.metaKey)) return
            event.preventDefault()
            form.current?.requestSubmit()
          }}
          locale={locale}
        />
        <IconButton
          icon="send"
          variant="filled"
          type="submit"
          label={t('partner.track.reply.send', locale)}
          aria-busy={doc.busy || undefined}
          aria-disabled={doc.busy || undefined}
        />
      </div>
      {state?.error && (
        <StatusBanner tone="error">
          {saidFor(state.error, t('partner.track.error', locale), locale)}
        </StatusBanner>
      )}
    </form>
  )
}
