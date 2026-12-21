'use client'

import { type Locale, type MessageKey, t } from '@1vest/i18n'
import { isRefusal } from '@1vest/portal/refusal'
import {
  Badge,
  Button,
  Check,
  CheckSummary,
  Compare,
  Dialog,
  FileDrop,
  FileRow,
  formatNumber,
  Icon,
  IconButton,
  jpegOf,
  ProposedField,
  StatusBanner,
  Toast,
  Toasts,
} from '@1vest/ui'
import { useEffect, useRef, useState, useSyncExternalStore } from 'react'
import type { PaperError, ReadAnswer, Scan } from '../app/(espace)/souscriptions/[id]/paper-actions'
import type { PaperReading } from '../lib/core'
import { say } from '../lib/format'
import {
  type CheckRow,
  dateProblem,
  formRows,
  mandateRows,
  markedParts,
  type PaperStep,
  parisDay,
  readDay,
  showDay,
  whyNot,
} from '../lib/paper'
import { ACCEPTED_DOCUMENTS, type Uploaded } from '../lib/upload'
import { prepareDocument } from '../lib/upload-actions'
import { photosToPdf } from './photo-pdf'
import { sendToCore } from './send-to-core'
import { UploadCap } from './upload-cap'

type Read = (input: {
  id: string
  holderId: string
  form: Scan
  mandate?: Scan
}) => Promise<ReadAnswer>
type Store = (input: {
  id: string
  holderId: string
  which: 'form' | 'mandate'
  uploaded: Uploaded
}) => Promise<{ id: string } | { error: 'content' | 'plain' }>
type File_ = (input: {
  id: string
  formDocumentId: string
  mandateDocumentId: string | null
  transfer: boolean
  receivedAt: string
}) => Promise<{ error: PaperError } | undefined>

/** One scan of the dialog: the file, its bytes sent (its key), then filed on the order (its id). */
type Slot = {
  file: File | null
  progress: number | null
  uploaded: Uploaded | null
  documentId: string | null
  /** Why the file was refused: a code of `partner.attest.report.*`. */
  error: string | null
}

/** « 10 Mo au plus », as the frame writes it (core takes up to 20 MB). */
export const PAPER_MAX_BYTES = 10 * 1024 * 1024

const empty: Slot = { file: null, progress: null, uploaded: null, documentId: null, error: null }

/** The phone's width, where the Dialog is a sheet and « Prendre en photo » is offered (state 10). */
const PHONE = '(max-width: 599.98px)'
const subscribe = (done: () => void) => {
  const media = window.matchMedia(PHONE)
  media.addEventListener('change', done)
  return () => media.removeEventListener('change', done)
}
const usePhone = () =>
  useSyncExternalStore(
    subscribe,
    () => window.matchMedia(PHONE).matches,
    () => false,
  )

/** « Lu · 4 pages · 2,1 Mo », or « Lu · 2,1 Mo » when the pages are not known. */
const sized = (file: File, locale: Locale, pages?: number | null) => {
  const size = formatNumber(Math.max(0.1, file.size / 1_048_576), locale, 1)
  if (!pages) return say('partner.paper.read', locale, { size })
  if (pages === 1) return say('partner.paper.read.page', locale, { size })
  return say('partner.paper.read.pages', locale, { count: pages, size })
}

/**
 * D2 PAR-33 « Déposer un bulletin signé sur papier » (v132, #243): the documents first, read by
 * `core`, then checked by the adviser. Section 1, the form: its checks against the order and the
 * day of receipt read on it, to accept or correct. Section 2, when the order pays by a debit with
 * no mandate in force: the paper mandate and its checks, or « Le client n'a pas signé de mandat
 * papier », which turns the order to the transfer. Then the reminder that only the signature
 * comes from the paper, and « Déposer le bulletin », off with its reason until all is good.
 */
export function PaperForm({
  open,
  onClose,
  id,
  holderId,
  name,
  female,
  lead,
  fundLine,
  order,
  attestedOn,
  asksMandate,
  total,
  store,
  read,
  file,
  locale,
}: {
  open: boolean
  onClose: () => void
  id: string
  holderId: string
  name: string
  female: boolean
  /** « Thibault Lescure · VCE 3, part A · 35 000 € · règlement par prélèvement SEPA ». */
  lead: string
  /** « VCE 3, part A ». */
  fundLine: string
  order: { amount: number | null; entryFeeBp: number | null; currency: string }
  /** The day the order came to « À signer », `YYYY-MM-DD`. */
  attestedOn: string
  asksMandate: boolean
  /** « 36 050 € », for the turn to the transfer (state 7). */
  total: string
  store: Store
  read: Read
  file: File_
  locale: Locale
}) {
  const g = female ? '.f' : ''
  const phone = usePhone()
  const [form, setForm] = useState<Slot>(empty)
  const [mandate, setMandate] = useState<Slot>(empty)
  const [declined, setDeclined] = useState(false)
  const [reading, setReading] = useState<PaperReading | null>(null)
  /** The scans the reading read: a newer scan is read again. */
  const [readOf, setReadOf] = useState<{ form: string; mandate: string | null } | null>(null)
  const [busyReading, setBusyReading] = useState(false)
  /** The reading under way reads the mandate too (state 3: else it waits its turn). */
  const [readingMandate, setReadingMandate] = useState(false)
  const [date, setDate] = useState<{ text: string; state: PaperStep['date']['state'] }>({
    text: '',
    state: 'unread',
  })
  const [touched, setTouched] = useState(false)
  const [error, setError] = useState<PaperError | null>(null)
  /** The last reading did not come back (the day's readings, the engine, core): to try again. */
  const [failed, setFailed] = useState(false)
  const [capped, setCapped] = useState(false)
  const [filing, setFiling] = useState(false)
  /**
   * The pages photographed one by one (states 12 to 14): kept on the phone until the PDF is made,
   * then only the PDF goes; kept again when it could not be made.
   */
  const [photos, setPhotos] = useState<{
    which: 'form' | 'mandate'
    pages: { id: number; blob: Blob; at: string }[]
    making?: boolean
    failed?: boolean
  } | null>(null)
  const chooser = useRef<HTMLInputElement>(null)
  const sentForm = useRef<{ file: File; uploaded: Uploaded } | null>(null)
  const sentMandate = useRef<{ file: File; uploaded: Uploaded } | null>(null)
  const camera = useRef<HTMLInputElement>(null)
  /** The scans filed on the order, by slot, as they stand now (state lags a render behind). */
  const docs = useRef<{ form: string | null; mandate: string | null }>({
    form: null,
    mandate: null,
  })
  /** The file each slot holds now: an upload for a file since replaced is let go. */
  const slotFile = useRef<{ form: File | null; mandate: File | null }>({
    form: null,
    mandate: null,
  })
  /** A reading runs; another is asked once it is done. */
  const inflight = useRef(false)
  const again = useRef(false)
  /** Bumped by each new or removed scan: an answer for an older one is let go. */
  const turn = useRef(0)
  /** Each page photographed, numbered for its row: two shots may share a minute. */
  const shotId = useRef(0)
  /** Bumped by each PDF begun or stopped: a PDF made after its row was removed is not sent. */
  const making = useRef(0)

  const reset = () => {
    setForm(empty)
    setMandate(empty)
    setDeclined(false)
    setReading(null)
    setReadOf(null)
    setDate({ text: '', state: 'unread' })
    setTouched(false)
    setError(null)
    setFailed(false)
    setCapped(false)
    setPhotos(null)
    sentForm.current = null
    sentMandate.current = null
    docs.current = { form: null, mandate: null }
    slotFile.current = { form: null, mandate: null }
    turn.current += 1
  }
  const close = () => {
    reset()
    onClose()
  }

  /**
   * The scan sent to `core`'s signed URL (the slot's row moves with the bytes), then filed on the
   * order: its id, or null when refused (the slot says why).
   */
  const upload = async (which: 'form' | 'mandate', chosen: File) => {
    const set = which === 'form' ? setForm : setMandate
    set({ ...empty, file: chosen, progress: 0 })
    const sent = await sendToCore(
      chosen,
      { holderId, subscriptionId: id },
      prepareDocument,
      which === 'form' ? sentForm : sentMandate,
      { progress: (pct) => set((s) => (s.file === chosen ? { ...s, progress: pct } : s)) },
    )
    if ('error' in sent) {
      if (sent.error === 'daily_cap') {
        set(empty)
        setCapped(true)
      } else if (sent.error !== 'cancelled') set({ ...empty, file: chosen, error: sent.error })
      return null
    }
    set((s) => (s.file === chosen ? { ...s, uploaded: sent } : s))
    // Filed at once, alone: a reading then takes it by its id, never by its key again.
    const filed = await store({ id, holderId, which, uploaded: sent }).catch(() => ({
      error: 'plain' as const,
    }))
    // The key was offered to `core`: a new try sends the bytes again (#185).
    ;(which === 'form' ? sentForm : sentMandate).current = null
    if ('error' in filed) {
      set((s) => (s.file === chosen ? { ...s, progress: null, error: filed.error } : s))
      return null
    }
    if (slotFile.current[which] !== chosen) return null
    docs.current[which] = filed.id
    set((s) => (s.file === chosen ? { ...s, progress: null, documentId: filed.id } : s))
    return filed.id
  }

  /**
   * Reads the scans filed, one reading at a time (one of the day's cap each): a scan filed while
   * a reading runs waits for it (state 3), then all are read again together. An answer for scans
   * no longer in the dialog is let go.
   */
  const pump = async () => {
    if (inflight.current) {
      again.current = true
      return
    }
    inflight.current = true
    try {
      do {
        again.current = false
        const formId = docs.current.form
        if (!formId) break
        const mandateId = docs.current.mandate
        const mine = turn.current
        setBusyReading(true)
        setReadingMandate(Boolean(mandateId))
        setError(null)
        setFailed(false)
        const answer = await read({
          id,
          holderId,
          form: { documentId: formId },
          ...(mandateId ? { mandate: { documentId: mandateId } } : {}),
        }).catch((): ReadAnswer => ({ ok: false, error: 'plain' }))
        setBusyReading(false)
        // A scan removed or replaced meanwhile: this answer is not about the dialog's scans.
        if (
          mine !== turn.current ||
          docs.current.form !== formId ||
          docs.current.mandate !== mandateId
        ) {
          continue
        }
        if (!answer.ok) {
          setError(answer.error)
          // A mandate refused is not tried again: it is removed, or « pas de mandat » ticked.
          setFailed(answer.error !== 'mandate')
          break
        }
        setReading(answer.reading)
        setReadOf({ form: formId, mandate: mandateId })
        // The day read: proposed when it may be filed; read but out of the possible days,
        // proposed as uncertain (state 6); not read, typed (ProposedField `unread`).
        setDate((d) => {
          if (d.state === 'accepted' || d.state === 'corrected') return d
          const day = answer.reading.receivedOn ?? answer.reading.form.receivedOn
          return day ? { text: showDay(day), state: 'proposed' } : { text: '', state: 'unread' }
        })
      } while (again.current)
    } finally {
      inflight.current = false
      setBusyReading(false)
    }
  }

  const take = async (which: 'form' | 'mandate', files: File[]) => {
    const chosen = files[0]
    if (!chosen) return
    // Not too big, whatever the way in (the drop checks it, « Choisir un fichier » and a PDF of
    // photos do not): « 10 Mo au plus », as the hint says.
    if (chosen.size > PAPER_MAX_BYTES) {
      const set = which === 'form' ? setForm : setMandate
      setPhotos(null)
      set({ ...empty, file: chosen, error: 'size' })
      return
    }
    setPhotos(null)
    // A new form: an answer about the old one is let go. A mandate dropped meanwhile does not
    // void the form's reading under way: it is read with it once filed, and if it is refused,
    // the form's answer still stands (the `docs` check lets go only what no longer matches).
    if (which === 'form') turn.current += 1
    docs.current[which] = null
    slotFile.current[which] = chosen
    if (which === 'form') {
      // A new form: what was read on the old one goes, the day with it.
      setReading(null)
      setReadOf(null)
      setDate({ text: '', state: 'unread' })
      setTouched(false)
    } else setDeclined(false)
    const filed = await upload(which, chosen)
    if (!filed || slotFile.current[which] !== chosen) return
    await pump()
  }

  const remove = (which: 'form' | 'mandate') => {
    turn.current += 1
    docs.current[which] = null
    slotFile.current[which] = null
    setError(null)
    setFailed(false)
    if (which === 'form') {
      setForm(empty)
      sentForm.current = null
      setReading(null)
      setReadOf(null)
      setDate({ text: '', state: 'unread' })
      setTouched(false)
      return
    }
    setMandate(empty)
    sentMandate.current = null
    setReading((r) => (r ? { ...r, mandate: null, mandateChecks: null } : r))
    setReadOf((r) => (r ? { ...r, mandate: null } : r))
    // The form's checks stand without the mandate. Read again only when no reading of this form
    // is held, or one with the mandate is under way (its answer will be let go).
    if (docs.current.form && (inflight.current || readOf?.form !== docs.current.form)) void pump()
  }

  // What the dialog stands at (PAR-33-papier states 2 to 7).
  const formRead =
    Boolean(reading) && readOf !== null && readOf.form === form.documentId && !busyReading
  const formState: PaperStep['form'] =
    !form.file || form.error ? 'none' : formRead ? 'read' : 'reading'
  const mandateRead =
    formRead && Boolean(mandate.documentId) && readOf?.mandate === mandate.documentId
  const mandateState: PaperStep['mandate'] = declined
    ? 'declined'
    : !mandate.file || mandate.error
      ? 'none'
      : mandateRead
        ? 'read'
        : 'reading'
  const today = parisDay(new Date())
  const iso = date.text.trim() ? readDay(date.text) : null
  const step: PaperStep = {
    form: formState,
    read: formRead ? reading : null,
    date: { iso, state: date.state },
    attestedOn,
    today,
    asksMandate,
    mandate: mandateState,
  }
  const why = whyNot(step)
  // A reading that did not come back: said in the line, to try again (above all the rest).
  const footnote =
    photos && photos.pages.length > 0
      ? photos.making
        ? 'making'
        : 'photos'
      : failed
        ? 'failed'
        : why
  // The bulletin differs (state 5): no day to accept on a form that cannot go.
  const formDiffers =
    formRead && reading !== null && !Object.values(reading.formChecks).every((c) => c === 'conform')
  const signedOn = reading?.form.signedOn ?? null
  const problem =
    formRead && date.text.trim() ? dateProblem(iso, attestedOn, today, signedOn) : null
  const dateError =
    problem && (problem !== 'invalid' || touched)
      ? say(`partner.paper.date.${problem}` as MessageKey, locale, {
          date: showDay(problem === 'before_signature' && signedOn ? signedOn : attestedOn),
        })
      : undefined

  const fileNow = async () => {
    if (why || !form.documentId || !iso || filing) return
    setFiling(true)
    setError(null)
    const answer = await file({
      id,
      formDocumentId: form.documentId,
      mandateDocumentId: mandateState === 'read' ? mandate.documentId : null,
      transfer: asksMandate && declined,
      receivedAt: iso,
    })
    // A filing done redirects (Next.js throws it through): here only a refusal comes back.
    setFiling(false)
    if (answer?.error) setError(answer.error)
  }

  const ctx = { sub: order, name, female, fundLine, attestedOn, locale }
  const rowsOfForm = formRead && reading ? formRows(reading, ctx) : []
  const rowsOfMandate = mandateRead && reading ? mandateRows(reading, { name, locale }) : []

  const errorText = (code: string) =>
    (t(`partner.attest.report.${code}` as MessageKey, locale) as string | undefined) ??
    t('partner.paper.error.content', locale)

  /** « Lu · 2,1 Mo », « Lecture du bulletin… · 2,1 Mo », « En attente de lecture · 0,4 Mo ». */
  const row = (which: 'form' | 'mandate', slot: Slot, state: 'reading' | 'read' | 'none') => {
    if (!slot.file) return null
    const size = formatNumber(Math.max(0.1, slot.file.size / 1_048_576), locale, 1)
    const itsTurn = which === 'form' || readingMandate
    return (
      <FileRow
        name={slot.file.name}
        state={
          slot.progress !== null
            ? 'sending'
            : slot.error || failed
              ? 'error'
              : state === 'read'
                ? 'ok'
                : 'reading'
        }
        progress={slot.progress ?? 0}
        message={
          slot.error
            ? slot.error === 'content' || slot.error === 'size'
              ? t(`partner.paper.error.${slot.error}`, locale)
              : errorText(slot.error)
            : failed
              ? t('partner.paper.error.reading', locale)
              : state === 'read'
                ? sized(
                    slot.file,
                    locale,
                    which === 'form' ? reading?.formPageCount : reading?.mandatePageCount,
                  )
                : say(
                    (itsTurn
                      ? `partner.paper.reading.${which}`
                      : 'partner.paper.reading.waiting') as MessageKey,
                    locale,
                    { size },
                  )
        }
        onRemove={() => remove(which)}
        onReplace={() => remove(which)}
        locale={locale}
      />
    )
  }

  const drop = (which: 'form' | 'mandate') => (
    <FileDrop
      title={t(
        which === 'form'
          ? phone
            ? 'partner.paper.form.drop.phone'
            : 'partner.paper.form.drop'
          : 'partner.paper.mandate.drop',
        locale,
      )}
      overTitle={t(`partner.paper.${which}.drop.over` as MessageKey, locale)}
      hint={t(`partner.paper.${which}.hint` as MessageKey, locale)}
      accept={ACCEPTED_DOCUMENTS.join(',')}
      maxBytes={PAPER_MAX_BYTES}
      onFiles={(files) => void take(which, files)}
      phone={
        phone ? (
          <Button
            variant="secondary"
            size="sm"
            icon="camera"
            onClick={() => {
              setPhotos({ which, pages: [] })
              camera.current?.click()
            }}
          >
            {t('partner.paper.photo', locale)}
          </Button>
        ) : undefined
      }
      locale={locale}
    />
  )

  // State 10: one page per shot, then « Ajouter une page »; « Terminer » makes the PDF.
  /** « Terminer et créer le PDF »: the pages in one PDF, then sent and read as a scan is. */
  const makePdf = async (which: 'form' | 'mandate') => {
    if (!photos || photos.making) return
    const mine = ++making.current
    setPhotos({ ...photos, making: true, failed: false })
    const pdf = await photosToPdf(
      photos.pages.map((p) => p.blob),
      t(`partner.paper.photo.name.${which}` as MessageKey, locale),
    ).catch(() => null)
    // The row « Création du PDF… » removed meanwhile: nothing is sent.
    if (mine !== making.current) return
    // Not made (state 14): nothing is lost, the pages stay to try again or to choose a file.
    if (!pdf) return setPhotos((p) => (p ? { ...p, making: false, failed: true } : p))
    setPhotos(null)
    await take(which, [pdf])
  }

  const count = photos?.pages.length ?? 0
  const pagesWord = (key: 'making' | 'done') =>
    say(`partner.paper.photo.${key}${count === 1 ? '.one' : ''}` as MessageKey, locale, { count })

  /** States 12 to 14: the pages photographed for one scan, in the place of its drop zone. */
  const shots = (which: 'form' | 'mandate') => {
    if (photos?.which !== which || count === 0) return null
    const list = (
      <>
        <div className="iv-vstack par-photos__count">
          <p className="iv-t-body par-photos__n" role="status">
            {count === 1
              ? t('partner.paper.photo.page', locale)
              : say('partner.paper.photo.pages', locale, { count })}
          </p>
          <p className="iv-field__help">
            {t(`partner.paper.photo.help.${which}` as MessageKey, locale)}
          </p>
        </div>
        <ol
          className="iv-vstack par-photos__list"
          aria-label={t('partner.paper.photo.list', locale)}
        >
          {photos.pages.map((page, i) => (
            <li key={page.id} className="iv-file iv-file--ok">
              <span className="iv-file__thumb">
                <Icon name="camera" />
              </span>
              <span className="iv-file__text">
                <span className="iv-file__name">
                  {say('partner.paper.photo.item', locale, { n: i + 1 })}
                </span>
                <span className="iv-file__meta">
                  <Icon name="check-circle" />
                  {say('partner.paper.photo.at', locale, { time: page.at })}
                </span>
              </span>
              <IconButton
                icon="delete"
                label={say('partner.paper.photo.remove', locale, { n: i + 1 })}
                onClick={() =>
                  setPhotos((p) => (p ? { ...p, pages: p.pages.filter((_, j) => j !== i) } : p))
                }
              />
            </li>
          ))}
        </ol>
      </>
    )
    const name = t(`partner.paper.photo.name.${which}` as MessageKey, locale)
    if (photos.making) {
      return (
        <>
          <FileRow
            name={name}
            state="reading"
            message={pagesWord('making')}
            onRemove={() => {
              making.current += 1
              setPhotos((p) => (p ? { ...p, making: false } : p))
            }}
            locale={locale}
          />
          <p className="iv-field__help">{t('partner.paper.photo.making.help', locale)}</p>
        </>
      )
    }
    if (photos.failed) {
      return (
        <>
          <FileRow
            name={name}
            state="error"
            message={t('partner.paper.photo.failed.row', locale)}
            locale={locale}
          />
          <StatusBanner
            tone="error"
            wide
            title={
              count === 1
                ? t('partner.paper.photo.failed.title.one', locale)
                : say('partner.paper.photo.failed.title', locale, { count })
            }
          >
            {` ${t('partner.paper.photo.failed', locale)}`}
          </StatusBanner>
          <div className="iv-vstack par-photos__actions">
            <Button variant="primary" icon="refresh" onClick={() => void makePdf(which)}>
              {t('partner.paper.retry', locale)}
            </Button>
            <Button variant="secondary" onClick={() => chooser.current?.click()}>
              {t('partner.paper.photo.choose', locale)}
            </Button>
          </div>
          {list}
        </>
      )
    }
    return (
      <>
        {list}
        <div className="iv-vstack par-photos__actions">
          <Button variant="secondary" icon="camera" onClick={() => camera.current?.click()}>
            {t('partner.paper.photo.more', locale)}
          </Button>
          <Button variant="primary" onClick={() => void makePdf(which)}>
            {pagesWord('done')}
          </Button>
        </div>
        <p className="iv-t-footnote iv-muted">{t('partner.paper.photo.local', locale)}</p>
      </>
    )
  }

  const checks = (label: string, rows: CheckRow[], aria: string) => (
    <ul className="iv-checks" aria-label={aria}>
      <CheckSummary
        inList
        label={label}
        // « Aucun bloquant » is not drawn (states 1 and 5): an unknown count says nothing.
        counts={{
          ok: rows.filter((r) => r.ok).length,
          look: 0,
          seen: 0,
          block: rows.filter((r) => !r.ok).length || Number.NaN,
        }}
        locale={locale}
      />
      {rows.map((r) => (
        <li key={r.key}>
          <div className={r.ok ? 'iv-checkrow' : 'iv-checkrow iv-checkrow--block'}>
            <Icon
              name={r.ok ? 'check-circle' : 'error'}
              className={r.ok ? 'par-paper__ok' : 'par-paper__ko'}
            />
            <span>
              <span className="iv-checkrow__label">{r.label}</span>
              {r.source && <span className="iv-checkrow__src">{r.source}</span>}
            </span>
            {r.compare && (
              <div className="par-compare">
                <Compare
                  sides={[
                    {
                      icon: 'document',
                      source: t('partner.paper.check.order', locale),
                      value: r.compare.order,
                    },
                    {
                      icon: 'document',
                      source: r.compare.page
                        ? say('partner.paper.check.paper.page', locale, { page: r.compare.page })
                        : t('partner.paper.check.paper', locale),
                      value: markedParts(r.compare.paper, r.compare.marks).map((part, i) =>
                        part.mark ? (
                          // biome-ignore lint/suspicious/noArrayIndexKey: the parts of one fixed text
                          <mark key={i}>{part.text}</mark>
                        ) : (
                          part.text
                        ),
                      ),
                    },
                  ]}
                />
              </div>
            )}
            {r.blocked && (
              <p className="iv-checkrow__block">
                <span>{r.blocked}</span>
              </p>
            )}
          </div>
        </li>
      ))}
    </ul>
  )

  return (
    <Dialog
      open={open}
      onClose={close}
      wide
      stack
      title={t('partner.paper.title', locale)}
      actions={
        <>
          <Button variant="secondary" onClick={close}>
            {t('partner.paper.cancel', locale)}
          </Button>
          <Button
            variant="primary"
            // Pages being photographed leave a slot empty, so `why` holds the button off too.
            disabled={Boolean(why) || failed}
            busy={filing}
            onClick={() => void fileNow()}
          >
            {t('partner.paper.submit', locale)}
          </Button>
        </>
      }
      // Above the buttons, why « Déposer le bulletin » stays off (states 2 to 7).
      note={footnote ? t(`partner.paper.why.${footnote}` as MessageKey, locale) : undefined}
      locale={locale}
    >
      <p>{`${lead}. ${t('partner.paper.lead', locale)}`}</p>
      {capped && <UploadCap onDismiss={() => setCapped(false)} locale={locale} />}
      <section className="iv-vstack par-paper__part" aria-labelledby="papier-1">
        <div className="par-paper__head">
          <h3 id="papier-1" className="iv-t-headline">
            {t('partner.paper.form', locale)}
          </h3>
          <Badge>{t('partner.paper.form.badge', locale)}</Badge>
        </div>
        {form.file
          ? row('form', form, formState === 'read' ? 'read' : 'reading')
          : (shots('form') ?? drop('form'))}
        {formState === 'reading' && !form.error && (
          <p className="iv-field__help">{t('partner.paper.form.wait', locale)}</p>
        )}
        {formRead &&
          checks(
            t('partner.paper.checks.form', locale),
            rowsOfForm,
            t('partner.paper.checks.form', locale),
          )}
        {formRead && !formDiffers && (
          <ProposedField
            label={t('partner.paper.date', locale)}
            state={date.state}
            confidence={reading?.receivedOn ? 'high' : 'low'}
            source={say('partner.paper.date.src', locale, {
              read: reading?.formPages?.receivedOn
                ? say('partner.paper.check.read.page', locale, {
                    page: reading.formPages.receivedOn,
                  })
                : t('partner.paper.check.read', locale),
            })}
            read={reading?.form.receivedOn ? showDay(reading.form.receivedOn) : undefined}
            value={date.text}
            placeholder={t('partner.paper.date.placeholder', locale)}
            inputMode="numeric"
            aria-invalid={dateError ? true : undefined}
            onChange={(event) => {
              const text = event.target.value
              setDate((d) => ({
                text,
                state: d.state === 'unread' ? 'unread' : 'corrected',
              }))
            }}
            onBlur={() => setTouched(true)}
            // A day refused is corrected, never accepted (state 6).
            onAccept={problem ? undefined : () => setDate((d) => ({ ...d, state: 'accepted' }))}
            onUndo={() => setDate((d) => ({ ...d, state: 'proposed' }))}
            locale={locale}
          />
        )}
        {formRead && !formDiffers && dateError && (
          <p className="iv-field__error" role="alert">
            {dateError}
          </p>
        )}
        {formRead && !formDiffers && date.state === 'unread' && !date.text.trim() && (
          <p className="iv-field__help">{t('partner.paper.date.unread', locale)}</p>
        )}
      </section>
      {asksMandate && (
        <section className="iv-vstack par-paper__part" aria-labelledby="papier-2">
          <div className="par-paper__head">
            <h3 id="papier-2" className="iv-t-headline">
              {t('partner.paper.mandate', locale)}
            </h3>
            <Badge>{t('partner.paper.mandate.badge', locale)}</Badge>
          </div>
          <p>{t('partner.paper.mandate.why', locale)}</p>
          {mandate.file
            ? row('mandate', mandate, mandateState === 'read' ? 'read' : 'reading')
            : !declined && (shots('mandate') ?? drop('mandate'))}
          {mandateRead &&
            checks(
              t('partner.paper.checks.mandate', locale),
              rowsOfMandate,
              t('partner.paper.checks.mandate', locale),
            )}
          {!mandate.file && (
            <Check
              label={t(`partner.paper.mandate.none${g}` as MessageKey, locale)}
              description={say(`partner.paper.mandate.none.help${g}` as MessageKey, locale, {
                name,
              })}
              checked={declined}
              onChange={(event) => setDeclined(event.target.checked)}
            />
          )}
          {declined && (
            <StatusBanner wide>
              {say('partner.paper.mandate.transfer', locale, { total })}
            </StatusBanner>
          )}
        </section>
      )}
      <StatusBanner wide icon="shield-check" title={t('partner.paper.safe.title', locale)}>
        {` ${say(`partner.paper.safe${g}` as MessageKey, locale, { name })}`}
      </StatusBanner>
      {error && (
        <StatusBanner
          tone="error"
          wide
          actions={
            failed ? (
              <Button variant="secondary" size="sm" onClick={() => void pump()}>
                {t('partner.paper.retry', locale)}
              </Button>
            ) : undefined
          }
        >
          {error === 'differs' || error === 'date'
            ? t(`partner.paper.why.${error}` as MessageKey, locale)
            : isRefusal(error)
              ? t(`ui.refusal.${error}`, locale)
              : t(
                  (error === 'plain'
                    ? failed
                      ? 'partner.paper.error.reading'
                      : 'partner.paper.error'
                    : `partner.paper.error.${error}`) as MessageKey,
                  locale,
                )}
        </StatusBanner>
      )}
      {/* State 14: « Choisir un fichier », a file already scanned in the place of the photos. */}
      <input
        ref={chooser}
        type="file"
        accept={ACCEPTED_DOCUMENTS.join(',')}
        className="iv-sr"
        tabIndex={-1}
        aria-hidden="true"
        onChange={(event) => {
          const chosen = event.target.files?.[0]
          event.target.value = ''
          if (chosen && photos) {
            const which = photos.which
            void jpegOf(chosen).then((file) => take(which, [file]))
          }
        }}
      />
      <input
        ref={camera}
        type="file"
        accept="image/*"
        capture="environment"
        className="iv-sr"
        tabIndex={-1}
        aria-hidden="true"
        onChange={(event) => {
          const chosen = event.target.files?.[0]
          event.target.value = ''
          // A page photographed, or chosen on a computer: a HEIC as its JPEG (#887).
          if (!chosen) return
          void jpegOf(chosen).then((shot) => {
            const at = new Intl.DateTimeFormat(locale === 'fr' ? 'fr-FR' : 'en-GB', {
              hour: '2-digit',
              minute: '2-digit',
            }).format(new Date())
            setPhotos((p) =>
              p
                ? {
                    ...p,
                    failed: false,
                    pages: [...p.pages, { id: ++shotId.current, blob: shot, at }],
                  }
                : p,
            )
          })
        }}
      />
    </Dialog>
  )
}

/**
 * PAR-33-papier state 8: back on the order after the filing, « Bulletin papier déposé. 1vest
 * enregistre la signature. », a short toast that goes by itself or by « Fermer ».
 */
export function PaperFiled({ locale }: { locale: Locale }) {
  const [shown, setShown] = useState(true)
  useEffect(() => {
    const timer = window.setTimeout(() => setShown(false), 6000)
    return () => window.clearTimeout(timer)
  }, [])
  return (
    <Toasts>
      {shown && (
        <Toast
          icon="check-circle"
          title={t('partner.paper.toast', locale)}
          onClose={() => setShown(false)}
          locale={locale}
        >
          {t('partner.paper.toast.body', locale)}
        </Toast>
      )}
    </Toasts>
  )
}
