'use client'

import type { Locale } from '@1vest/i18n'
import { failedText } from '@1vest/portal/refusal'
import {
  Button,
  ButtonLink,
  FileDrop,
  FileRow,
  jpegOf,
  Outcome,
  RequestThread,
  StatusBanner,
  type ThreadMessage,
} from '@1vest/ui'
import NextLink from 'next/link'
import { useRouter } from 'next/navigation'
import { useRef, useState, useTransition } from 'react'
import type { Done } from '@/lib/done'
import { PhoneCode, type PieceCapture } from './file/phone-code'
import { UploadCap } from './file/piece'

const ACCEPT = 'application/pdf,image/jpeg,image/png'
const MAX_BYTES = 20 * 1024 * 1024

type Texts = {
  doc: string
  drop: string
  over: string
  hint: string
  kept: string
  address: string
  sent: string
  failed: string
  type: string
  size: string
  thread: string
  threadMeta: string
  reply: string
  replyFailed: string
  you: string
  /** « Photo avec mon téléphone », with a capture link (MOB-06). */
  phone?: string
  /** « Je l'ai envoyé par e-mail » and its failure (#985). */
  emailed?: { go: string; failed: string }
}

/**
 * INV-56's answer (D1 `Demande`): the piece first, dropped or chosen, sent to the bucket with
 * its progress then filed by `core` on the requirement; and the thread of the request, where
 * the client writes. The previous piece and its refusal stay above the drop.
 */
export function RequestAnswer({
  current,
  upload,
  prepare,
  register,
  reply,
  messages,
  status,
  closed,
  addressHref,
  capture,
  thread = true,
  emailed = null,
  notFound = null,
  sendByEmail,
  texts,
  locale,
}: {
  /** The piece already sent for this requirement, with its state. */
  current: { name: string; state: 'error' | 'ok' | 'reading'; message?: string } | null
  /** The piece can be sent (an open request with a requirement). */
  upload: boolean
  prepare?: (file: {
    mimeType: string
    sizeBytes: number
  }) => Promise<Done & { key?: string; url?: string }>
  /**
   * Files the piece. `note`: what she typed in the thread, sent with a document that answers a
   * question (« un document, un message ou les deux », D1 suite v11 `DossierDemande`).
   */
  register?: (key: string, mimeType: string, note?: string) => Promise<Done>
  reply: ((body: string) => Promise<Done>) | null
  messages: ThreadMessage[]
  status: { tone: 'warning' | 'info' | 'neutral'; label: string }
  closed?: string
  /** « Corriger mon adresse », for a proof of address. */
  addressHref?: string
  /**
   * MOB-06: a capture link bound to the requirement (D1 `Demande` draws the phone in its drop):
   * `core` files each photo on it, as a drop.
   */
  capture?: PieceCapture
  /**
   * The block « Échanges », false for a piece asked with no request, on which 1vest wrote no
   * message (D1 suite v11 `DossierDemande`).
   */
  thread?: boolean
  /**
   * She said she sent it by e-mail (D1 suite v18 `DossierEnvoyeEmail`, #985): this box takes the
   * place of the drop zone and its buttons; the thread stays, where a document or a message
   * still answers.
   */
  emailed?: { title: string; body: string; thread: string } | null
  /** « Pièce introuvable »: the middle office found no such e-mail; the drop zone is back. */
  notFound?: { title: string; body: string } | null
  /** « Je l'ai envoyé par e-mail », one click, no confirmation (v18); absent when not offered. */
  sendByEmail?: () => Promise<Done>
  texts: Texts
  locale: Locale
}) {
  const router = useRouter()
  const [sending, setSending] = useState<{ name: string; progress: number } | null>(null)
  const [sent, setSent] = useState<string | null>(null)
  const [error, setError] = useState('')
  // The day's uploads are spent: the banner of the demo's limits over the drop zone (#227).
  const [capped, setCapped] = useState(false)
  const [draft, setDraft] = useState('')
  const [replyError, setReplyError] = useState('')
  const [phone, setPhone] = useState(false)
  const [emailError, setEmailError] = useState('')
  const [emailing, startEmail] = useTransition()
  const picker = useRef<HTMLInputElement>(null)
  const sayEmailed = () =>
    startEmail(async () => {
      if (!sendByEmail || !texts.emailed) return
      setEmailError('')
      const result = await sendByEmail().catch(() => null)
      if (!result?.ok) setEmailError(failedText(result?.status, texts.emailed.failed, locale))
      // Done or refused (the request closed meanwhile), the page is read again.
      router.refresh()
    })
  // Said sent by e-mail, a document still answers from the thread (v18).
  const attach =
    emailed && upload && prepare && register ? () => picker.current?.click() : undefined

  const send = async (file: File) => {
    setError('')
    setCapped(false)
    setSent(null)
    if (!ACCEPT.split(',').includes(file.type)) return setError(texts.type)
    if (file.size > MAX_BYTES) return setError(texts.size)
    if (!prepare || !register) return setError(texts.failed)
    setSending({ name: file.name, progress: 0 })
    const fail = (status?: number) => {
      setSending(null)
      setError(failedText(status, texts.failed, locale))
    }
    const ready = await prepare({ mimeType: file.type, sizeBytes: file.size }).catch(() => null)
    if (ready && !ready.ok && ready.status === 429 && ready.error === 'daily_cap') {
      setSending(null)
      return setCapped(true)
    }
    if (!ready?.ok || !ready.key || !ready.url) return fail(ready && !ready.ok ? ready.status : 0)
    const put = await new Promise<boolean>((resolve) => {
      const xhr = new XMLHttpRequest()
      xhr.open('PUT', ready.url as string)
      xhr.setRequestHeader('content-type', file.type)
      xhr.upload.onprogress = (event) => {
        if (event.lengthComputable)
          setSending({ name: file.name, progress: (event.loaded / event.total) * 100 })
      }
      xhr.onload = () => resolve(xhr.status >= 200 && xhr.status < 300)
      xhr.onerror = () => resolve(false)
      xhr.send(file)
    })
    if (!put) return fail()
    const note = thread && reply && !closed ? draft.trim() || undefined : undefined
    const filed = await register(ready.key, file.type, note).catch(() => null)
    if (!filed?.ok) {
      fail(filed?.status)
      // The request may have closed meanwhile: the page says so, and offers nothing more.
      return router.refresh()
    }
    if (note) setDraft('')
    setSending(null)
    // A piece dropped from the computer ends the code: a later photo would replace it unseen.
    setPhone(false)
    setSent(file.name)
    router.refresh()
  }

  const answer = async (text: string) => {
    if (!reply || !text.trim()) return
    setReplyError('')
    const result = await reply(text.trim()).catch(() => null)
    if (!result?.ok) return setReplyError(failedText(result?.status, texts.replyFailed, locale))
    setDraft('')
    router.refresh()
  }

  return (
    <>
      <section className="inv-stack" aria-labelledby="h-doc">
        <h2 className="iv-t-headline" id="h-doc">
          {texts.doc}
        </h2>
        {current && !sent && (
          <FileRow
            name={current.name}
            state={current.state}
            message={current.message}
            locale={locale}
          />
        )}
        {sending && (
          <FileRow
            name={sending.name}
            state="sending"
            progress={sending.progress}
            locale={locale}
          />
        )}
        {sent && <FileRow name={sent} state="ok" message={texts.sent} locale={locale} />}
        {error && (
          <StatusBanner tone="error" wide locale={locale}>
            {error}
          </StatusBanner>
        )}
        {emailed && !sent && !sending && (
          <>
            <div role="status">
              <Outcome state="resolved" title={emailed.title}>
                {emailed.body}
              </Outcome>
            </div>
            {thread && <p className="iv-t-caption iv-muted inv-flat">{emailed.thread}</p>}
          </>
        )}
        {notFound && !emailed && (
          <StatusBanner tone="warning" wide title={notFound.title} locale={locale}>
            {notFound.body}
          </StatusBanner>
        )}
        {attach && (
          <input
            ref={picker}
            type="file"
            hidden
            accept={ACCEPT}
            onChange={(event) => {
              const [file] = event.currentTarget.files ?? []
              event.currentTarget.value = ''
              if (file) void jpegOf(file).then(send)
            }}
          />
        )}
        {capped && <UploadCap onDismiss={() => setCapped(false)} locale={locale} />}
        {upload && prepare && !sending && !emailed && (
          <FileDrop
            title={texts.drop}
            overTitle={texts.over}
            hint={texts.hint}
            accept={ACCEPT}
            maxBytes={MAX_BYTES}
            phone={
              capture && texts.phone && !phone ? (
                <Button
                  variant="tertiary"
                  size="sm"
                  icon="smartphone"
                  // At the desk only: a phone does not scan its own screen (`investor.css`).
                  className="inv-piece-desk"
                  onClick={() => setPhone(true)}
                >
                  {texts.phone}
                </Button>
              ) : undefined
            }
            onFiles={(files) => {
              const [file] = files
              if (file) void send(file)
            }}
            locale={locale}
          />
        )}
        {upload && capture && phone && !emailed && (
          <div className="inv-piece-desk">
            <PhoneCode
              capture={capture}
              onPhoto={() => {
                setError('')
                setSent(capture.texts.photo)
                router.refresh()
              }}
            />
          </div>
        )}
        {upload && !emailed && <p className="iv-t-caption iv-muted inv-flat">{texts.kept}</p>}
        {!emailed && (addressHref || (sendByEmail && texts.emailed)) && (
          <div className="iv-hstack" style={{ gap: '8px 16px', flexWrap: 'wrap' }}>
            {addressHref && (
              <ButtonLink href={addressHref} variant="secondary" size="sm" as={NextLink}>
                {texts.address}
              </ButtonLink>
            )}
            {sendByEmail && texts.emailed && (
              <Button variant="tertiary" size="sm" icon="mail" busy={emailing} onClick={sayEmailed}>
                {texts.emailed.go}
              </Button>
            )}
          </div>
        )}
        {emailError && (
          <StatusBanner tone="error" wide locale={locale}>
            {emailError}
          </StatusBanner>
        )}
      </section>

      {thread && (
        <RequestThread
          id="h-fil"
          title={texts.thread}
          meta={texts.threadMeta}
          status={status}
          messages={messages}
          reply={reply && !closed ? { value: draft, onChange: setDraft } : undefined}
          onReply={reply && !closed ? (text) => void answer(text) : undefined}
          onAttach={reply && !closed ? attach : undefined}
          replyLabel={texts.reply}
          closed={closed}
          locale={locale}
        />
      )}
      {replyError && (
        <StatusBanner tone="error" wide locale={locale}>
          {replyError}
        </StatusBanner>
      )}
    </>
  )
}
