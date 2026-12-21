'use client'

import type { Locale } from '@1vest/i18n'
import { type FaceIdSigning, useFaceIdSignature } from '@1vest/portal/native/face-id'
import { failedText } from '@1vest/portal/refusal'
import {
  Check,
  DocumentRow,
  DocumentViewer,
  type JourneyStep,
  SignatureBlock,
  type Signer,
  StatusBanner,
} from '@1vest/ui'
import { useRouter } from 'next/navigation'
import { type ReactNode, useEffect, useRef, useState, useTransition } from 'react'
import { downloadUrl } from '@/lib/download'
import { Journey, type JourneyTexts } from './journey'
import { fileOf, PdfPage, sizedMeta, usePdf } from './pdf-pages'

type Done =
  | { ok: true }
  | { ok: false; status: number; error?: string; gate?: string; fields?: Record<string, string> }

/** A document to read before signing, as `core` records it, its texts in the session's language. */
export type ToRead = {
  /** The line's name: its category (`kid`, `regulation`, `subscription_form`). */
  key: string
  version: string
  /** The stored document, or null for the form before its signature (`formHref`). */
  documentId: string | null
  title: string
  pages: number
  page: number
  /** « 25/11/2026 » and « 09:58 », once read to its end. */
  read: { date: string; time: string } | null
  /** « PDF · 6 pages ». */
  meta: string
  /** A document built by `core` before its signature, from its own route (D1 (suite) v64 3 a). */
  href?: string
}

export type SignatureTexts = {
  title: string
  signTitle: string
  warning: string
  /** The caption by the phone's biometrics: Face ID's, or Android's in the Android app (#375). */
  caption: { faceid: string; android: string }
  /** The caption inside the app, where the gesture already says Face ID (D1 `MSignature`). */
  captionApp?: string
  /** « Nous l'envoyons à c•••••@exemple.fr. Il est valable 10 minutes. » */
  hint: string
  /** « Code envoyé à {{to}}, valable 10 minutes. Trois essais. » */
  sent: string
  of: string
  unavailable: string
  failed: string
  code: { invalid: string; expired: string; attempts: string; short: string }
  /** The gesture's and the final button's words where the screen names them (D1 (suite) v64 3). */
  request?: string
  action?: string
}

/**
 * INV-54's signature (D1 `Signature`, `SignatureLecteur`, `SignaturePrete`, `SignatureCode`):
 * « 1. Lisez les documents », each read in the full-screen viewer to its last page, `core`
 * recording the page reached and the end; « 2. Signez », the code asked by the client once all
 * is read, then typed. `core` refuses the code and the signature while a document is unread.
 */
export function Signature({
  steps,
  phases,
  layout,
  signers,
  rule,
  summary,
  signSummary,
  docs: given,
  read,
  request,
  sign,
  formHref,
  next,
  mask,
  texts,
  journey,
  locale,
  saved,
  faceId,
  suspended,
  consent,
  bare,
}: {
  /** A retail journey's rail; or, in an institutional tunnel, `phases` (INV-68). */
  steps?: JourneyStep[]
  /** The PhaseBar and its WhoActs line, in place of the rail (INV-68). */
  phases?: ReactNode
  /**
   * Where the summary and the block go: by default, two columns (D1 `Signature`); an
   * institutional tunnel lays them out its own way (D1 v269 `SignaturesEntite`).
   */
  layout?: (parts: { summary: ReactNode; block: ReactNode }) => ReactNode
  /** Several signatories, each with their state, and the rule (INV-68, joint signature). */
  signers?: Signer[]
  rule?: ReactNode
  /** The order's summary and the declarations, the left column. */
  summary: ReactNode
  signSummary: { label: string; value: string }[]
  /** Null while `core` does not serve the readings. */
  docs: ToRead[] | null
  read: (category: string, version: string, page: number, done: boolean) => Promise<Done>
  /** The form's PDF before its signature, from the portal (`souscrire/[id]/bulletin`). */
  formHref: string
  request: () => Promise<Done & { to?: string }>
  /** The code, and the box's state where the page has one (`consent`). */
  sign: (code: string, agreed?: boolean) => Promise<Done>
  next: string
  mask: string
  texts: SignatureTexts
  journey: JourneyTexts
  locale: Locale
  /** « Enregistré à … » in the step's head. */
  saved?: string
  /** « Signer avec Face ID » in the app (MOB-04); the code by e-mail stays its fallback. */
  faceId?: FaceIdSigning
  /** A restricted file suspends the signature (#897): « 2. Signez » holds this box. */
  suspended?: ReactNode
  /**
   * The box ticked before the code (D1 (suite) v64 3 a, a company's documents): its words, and
   * the reason said under the gesture while it is not ticked.
   */
  consent?: { label: string; why: string; whyRead?: string }
  /** In the space's own shell, its head set by the page (D1 (suite) v64 3 a): no journey. */
  bare?: boolean
}) {
  const router = useRouter()
  const [docs, setDocs] = useState(given ?? [])
  const [open, setOpenId] = useState<string | null>(null)
  // The page in view: a document opens at the one reached, then follows the reader (the viewer
  // shows the page it is given: a page held still kept « Page suivante » on page 2, J1's replay).
  const [at, setAt] = useState(1)
  const setOpen = (key: string | null) => {
    const doc = docs.find((d) => d.key === key)
    setAt(doc && !doc.read ? Math.max(1, doc.page) : 1)
    setOpenId(key)
  }
  const [mount, setMount] = useState(0)
  const [to, setTo] = useState<string | null>(null)
  const [code, setCode] = useState('')
  const [error, setError] = useState<ReactNode>(null)
  // The refused write's status (0 when none came back): its class picks the text (#897 lot E).
  const [failed, setFailed] = useState<number | false>(false)
  const [busy, start] = useTransition()
  const [agreed, setAgreed] = useState(false)
  // Face ID's answer comes back after a render: the box as it stands then.
  const ticked = useRef(false)
  ticked.current = agreed
  // Where a box is to tick, nothing is asked nor signed while it is not (D1 (suite) v64 3 a).
  const held = Boolean(consent) && !agreed

  // The code sent, its first box takes the focus: the next gesture is to type it.
  useEffect(() => {
    if (to) document.querySelector<HTMLInputElement>('.iv-sign__code input')?.focus()
  }, [to])

  const left = docs.filter((d) => !d.read)
  // The reason under the gesture: the documents to read first, then the box (3 a).
  const whyHeld = left.length > 0 ? (consent?.whyRead ?? consent?.why) : consent?.why
  const shown = docs.find((d) => d.key === open)
  // The form before its signature is read from its own route; a stored document from the portal's.
  const reading = usePdf(
    shown ? (shown.documentId ? fileOf(shown.documentId) : (shown.href ?? formHref)) : null,
  )
  const index = shown ? docs.indexOf(shown) : -1
  const now = () => {
    const at = new Date()
    const f = (o: Intl.DateTimeFormatOptions) =>
      new Intl.DateTimeFormat(locale === 'en' ? 'en-GB' : 'fr-FR', {
        timeZone: 'Europe/Paris',
        ...o,
      }).format(at)
    return {
      date: f({ day: '2-digit', month: '2-digit', year: 'numeric' }),
      time: f({ hour: '2-digit', minute: '2-digit' }),
    }
  }
  const update = (id: string, change: Partial<ToRead>) =>
    setDocs((all) => all.map((d) => (d.key === id ? { ...d, ...change } : d)))

  const onPage = (page: number) => {
    setAt(page)
    if (!shown || shown.read || page <= shown.page) return
    update(shown.key, { page })
    void read(shown.key, shown.version, page, false)
  }
  const onRead = () => {
    if (!shown) return
    const id = shown.key
    update(id, { page: shown.pages, read: now() })
    start(async () => {
      const result = await read(id, shown.version, shown.pages, true)
      setFailed(!result.ok && result.status)
      if (!result.ok) {
        update(id, { read: null })
        setMount((m) => m + 1)
      }
    })
  }
  const after = () => {
    const rest = docs.filter((d) => !d.read && d.key !== open)
    setOpen(rest[0]?.key ?? null)
  }
  const download = async (doc: ToRead) => {
    const url = doc.documentId ? await downloadUrl(doc.documentId) : (doc.href ?? formHref)
    if (url) window.open(url, '_blank', 'noopener')
  }

  const ask = () => {
    if (held) return
    start(async () => {
      const result = await request()
      if (result.ok) {
        setTo(result.to ?? mask)
        setError(null)
        setFailed(false)
      } else setFailed(result.status)
    })
  }
  const face = useFaceIdSignature({
    signing:
      faceId && consent
        ? {
            ...faceId,
            sign: (message: string, proof: string) =>
              ticked.current
                ? (faceId.sign as (m: string, p: string, agreed: boolean) => Promise<Done>)(
                    message,
                    proof,
                    true,
                  )
                : Promise.resolve({ ok: false as const, status: 0 }),
          }
        : faceId,
    next,
    onCode: () => ask(),
    onRefused: (status) => setFailed(status ?? 0),
    locale,
  })

  const go = () => {
    if (held) return
    if (code.length !== 6) return setError(texts.code.short)
    start(async () => {
      const result = consent ? await sign(code, agreed) : await sign(code)
      if (result.ok) {
        router.push(next)
        return
      }
      const why = !result.ok ? result.fields?.code : undefined
      if (why === 'expired') setError(texts.code.expired)
      else if (why === 'attempts') setError(texts.code.attempts)
      else if (why) setError(texts.code.invalid)
      else setFailed(result.status)
    })
  }

  const block = (
    <>
      {given === null && (
        <StatusBanner tone="warning" wide locale={locale}>
          {texts.unavailable}
        </StatusBanner>
      )}
      {failed !== false && (
        <StatusBanner tone="error" wide locale={locale}>
          {failedText(failed, texts.failed, locale)}
        </StatusBanner>
      )}
      <SignatureBlock
        id="h-sign"
        biometric={face.biometric}
        title={texts.signTitle}
        summary={signSummary.length ? signSummary : undefined}
        warning={texts.warning || undefined}
        consent={
          consent && (
            <Check
              label={consent.label}
              checked={agreed}
              // Read first: the box opens once every document is read (3 a).
              disabled={left.length > 0 || given === null}
              onChange={(event) => setAgreed(event.target.checked)}
            />
          )
        }
        read={{
          rows: docs.map((d) => (
            <DocumentRow
              key={d.key}
              title={d.title}
              type="PDF"
              meta={d.meta}
              toRead={
                d.read
                  ? { state: 'read', ...d.read, onRead: () => setOpen(d.key) }
                  : d.page > 0
                    ? {
                        state: 'started',
                        page: d.page,
                        pages: d.pages,
                        onRead: () => setOpen(d.key),
                      }
                    : { state: 'new', onRead: () => setOpen(d.key) }
              }
              locale={locale}
            />
          )),
          // With nothing served to read, the gesture stays locked.
          left: given === null ? 1 : left.length,
          total: Math.max(1, docs.length),
          onFirst: () => left[0] && setOpen(left[0].key),
        }}
        request={
          face.active
            ? {
                channel: 'faceid',
                onRequest: face.open,
                onFallback: ask,
                busy: busy && !to,
                expanded: face.expanded,
                held: held ? whyHeld : undefined,
              }
            : {
                onRequest: ask,
                busy: busy && !to,
                hint: texts.hint.replace('{{to}}', mask),
                label: texts.request,
                held: held ? whyHeld : undefined,
              }
        }
        code={
          to
            ? {
                value: code,
                onChange: (value) => {
                  setCode(value)
                  setError(null)
                },
                hint: texts.sent.replace('{{to}}', to),
                onResend: ask,
                error,
              }
            : undefined
        }
        onSign={to && !held ? go : undefined}
        signLabel={texts.action}
        busy={busy && Boolean(to)}
        signers={signers}
        rule={rule}
        illustration={!phases && !bare}
        stacked
        suspended={suspended}
        // Suspended, no way to sign is named: the box's own caption alone (D1 suite v10).
        note={
          suspended
            ? undefined
            : face.active
              ? (texts.captionApp ?? texts.caption.faceid)
              : texts.caption[face.biometric]
        }
        locale={locale}
      />
    </>
  )

  const body = (
    <>
      {(layout ?? twoColumns)({ summary, block })}
      {face.sheet}
      {shown && (
        <DocumentViewer
          key={`${shown.key}-${mount}`}
          title={shown.title}
          meta={texts.of
            .replace('{{n}}', String(index + 1))
            .replace('{{total}}', String(docs.length))
            .replace('{{meta}}', shown.meta)}
          loadingMeta={texts.of
            .replace('{{n}}', String(index + 1))
            .replace('{{total}}', String(docs.length))
            .replace('{{meta}}', sizedMeta(shown.meta, reading.viewer.progress?.total, locale))}
          pages={shown.pages}
          page={at}
          state={reading.state}
          {...reading.viewer}
          onPage={onPage}
          onDownload={() => download(shown)}
          onClose={() => setOpen(null)}
          read={{
            done: Boolean(shown.read),
            at: shown.read ?? undefined,
            left: left.length,
            total: docs.length,
            onRead,
            onNext: after,
          }}
          locale={locale}
        >
          {/* A file the browser cannot draw is said failed, never drawn as blank sheets to read
              and sign; « Télécharger » gives the file. */}
          {reading.state === 'ready' &&
            Array.from({ length: shown.pages }, (_, i) => i + 1).map((n) => (
              <PdfPage
                key={n}
                pdf={reading.pdf}
                n={n}
                locale={locale}
                onFail={reading.fail}
                onDrawn={reading.drawn}
                due={reading.due(n)}
                pending
              />
            ))}
        </DocumentViewer>
      )}
    </>
  )
  if (bare) return body
  return (
    <Journey
      {...(phases ? { phases } : { steps })}
      title={texts.title}
      saved={saved}
      texts={journey}
      locale={locale}
    >
      {body}
    </Journey>
  )
}

/** D1 `Signature`: the summary on the left, the block on the right. */
function twoColumns({ summary, block }: { summary: ReactNode; block: ReactNode }) {
  return (
    <div className="inv-cols inv-cols--sign">
      <div className="inv-stack inv-gap16">{summary}</div>
      <div className="inv-stack inv-gap16">{block}</div>
    </div>
  )
}
