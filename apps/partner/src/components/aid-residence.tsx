'use client'

import { inCountry, type MessageKey, t, theCountry } from '@1vest/i18n'
import {
  Combobox,
  type ComboEntry,
  FieldGrid,
  FileDrop,
  FileRow,
  fill,
  Mark,
  Note,
  Select,
  StatusBanner,
  TextField,
} from '@1vest/ui'
import { useRouter } from 'next/navigation'
import {
  type ComponentProps,
  type ReactNode,
  useCallback,
  useEffect,
  useRef,
  useState,
} from 'react'
import { withdrawAidPieces } from '../app/(espace)/clients/mises-a-jour/aid-identity-actions'
import {
  dropResidenceProof,
  remindWithResidence,
  saveAidResidenceDraft,
} from '../app/(espace)/clients/mises-a-jour/aid-residence-actions'
import { AID_SOURCES } from '../lib/aid-identity'
import {
  type AidResidenceState,
  EMPTY_RESIDENCE,
  EMPTY_RESIDENCE_READ,
  RESIDENCE_KEYS,
  RESIDENCE_TYPES,
  type ResidenceKey,
  type ResidenceReadValues,
  residenceAsRead,
  residenceProofOf,
  residenceValue,
} from '../lib/aid-residence'
import type { ResidenceReading } from '../lib/core'
import { frenchDay, isoDay } from '../lib/file-blocks'
import { ACCEPTED_DOCUMENTS, MAX_DOCUMENT_BYTES } from '../lib/upload'
import { prepareFileDocument } from '../lib/upload-actions'
import { AidPanel } from './aid-panel'
import { sendToCore } from './send-to-core'
import './aid.css'

type Busy = { name: string; phase: 'sending' | 'reading'; progress: number }
type Trouble =
  | { kind: 'unreadable' | 'closed' }
  | { kind: 'upload'; name: string; message: MessageKey }

/** `core`'s 48 hours between two reminders to the same person (PAR-26). */
const REMIND_EVERY_MS = 48 * 3_600_000

const UPLOAD: Record<string, MessageKey> = {
  daily_cap: 'partner.pay.file.daily_cap',
  too_large: 'partner.file.doc.error.too_large',
  content: 'partner.file.doc.error.content',
  // `core`'s cap on the upload (#897); a file no longer open is the drawer's `closed`.
  limit: 'ui.refusal.limit',
}

/** A banner's first sentence in bold, as the frames set it. */
const lead = (text: string) => {
  const end = text.indexOf('. ')
  return end < 0 ? (
    <b>{text}</b>
  ) : (
    <>
      <b>{text.slice(0, end + 1)}</b>
      {text.slice(end + 1)}
    </>
  )
}

const readOf = (r: ResidenceReading | null): ResidenceReadValues => ({
  type: r?.type && RESIDENCE_TYPES.includes(r.type) ? r.type : null,
  country: r?.country ?? null,
  name: r?.name ?? null,
  date: r?.date ?? null,
})
const idOf = (s: AidResidenceState) => (s.proof ? [s.proof.documentId] : [])
const anyRead = (r: ResidenceReadValues) => RESIDENCE_KEYS.some((k) => r[k] !== null)
/** A value read, as its field shows it: the day as `JJ/MM/AAAA`. */
const shown = (key: ResidenceKey, value: string | null) =>
  value === null ? '' : key === 'date' ? frenchDay(value) : value

/**
 * The proof's part of the drawer: under its heading, in a box, once a proof is dropped (19 a);
 * before, the drop zone and its origin straight under her declaration (PAR-26-suite state 4).
 */
function Piece({
  boxed,
  id,
  title,
  children,
}: {
  boxed: boolean
  id: string
  title: string
  children: ReactNode
}) {
  if (!boxed) return <>{children}</>
  return (
    <section className="iv-box iv-vstack par-aid-id__box" aria-labelledby={id}>
      <h3 id={id} className="iv-t-headline">
        {title}
      </h3>
      {children}
    </section>
  )
}

export type AidResidenceProps = {
  /** The drawer's own: its head, its neighbours, its foot's « Annuler ». */
  panel: Omit<ComponentProps<typeof AidPanel>, 'children' | 'unsaved' | 'send' | 'form' | 'submit'>
  holderId: string
  fileId: string
  name: string
  female: boolean
  /** The adviser's draft (18 f), as it was saved; none the first time. */
  initial: AidResidenceState | null
  /** The change she declared: the country (ISO) and the day she declared it (D2 v191). */
  declared: { country: string; on: string }
  countries: ComboEntry[]
  /** The 48 hours since the last reminder not passed: until when, and that reminder's day. */
  held: { until: string; last: string | null } | null
  /** The list once done: its toast, and the line's « Envoyé à l'instant ». */
  doneHref: string
}

/**
 * « Aider le client » on a declared tax residence (D2 v173 `PAR-26-suite` state 4, D2 v184
 * `PAR-26-aide` 19 a to 19 d): only the client signs her new self-certification; the adviser may
 * drop the proof of her new residence, filed on her file but kept from her, read, checked, then
 * joined with the reminder to sign (« Rappeler à … de signer »), or alone within 48 hours of a
 * reminder (« Joindre le justificatif »). A change of client or a closing with something new asks
 * whether to keep it as the adviser's draft (18 f).
 */
export function AidResidence({
  panel,
  holderId,
  fileId,
  name,
  female,
  initial,
  declared,
  countries,
  held: served,
  doneHref,
}: AidResidenceProps) {
  const { locale } = panel
  const say = (key: MessageKey, values?: Record<string, string | number>) =>
    values ? fill(t(key, locale), values) : t(key, locale)
  const router = useRouter()
  const [state, setState] = useState<AidResidenceState>(initial ?? EMPTY_RESIDENCE)
  const [saved, setSaved] = useState<AidResidenceState>(initial ?? EMPTY_RESIDENCE)
  const [busy, setBusy] = useState<Busy | null>(null)
  const [trouble, setTrouble] = useState<Trouble | null>(null)
  const [unread, setUnread] = useState<'unavailable' | 'readings' | null>(null)
  const [held, setHeld] = useState<'reading' | 'fields' | null>(null)
  const [failed, setFailed] = useState<'send' | 'join' | 'closed' | 'limit' | 'draft' | null>(null)
  // The 48 hours of a reminder: as the list served them, or as `core` answered meanwhile.
  const [wait, setWait] = useState(served)
  const [sending, setSending] = useState(false)
  const now = useRef({ state, saved })
  now.current = { state, saved }
  const turn = useRef(0)
  const abort = useRef<AbortController | null>(null)
  const pending = useRef<Promise<void> | null>(null)
  /** Joined: the proof is the client's now, never withdrawn as the drawer goes. */
  const done = useRef(false)
  const id = `aid-res-${fileId}`

  /** A proof let go: withdrawn at once, unless the draft holds it (withdrawn once saved without). */
  const letGo = useCallback((documentId: string) => {
    if (now.current.saved.proof?.documentId === documentId) return
    void withdrawAidPieces({ documentIds: [documentId] }).catch(() => undefined)
  }, [])

  // Leaving: a proof added since the last save and not joined goes.
  useEffect(
    () => () => {
      turn.current += 1
      abort.current?.abort()
      if (done.current) return
      const kept = idOf(now.current.saved)
      const added = idOf(now.current.state).filter((x) => !kept.includes(x))
      if (added.length > 0) void withdrawAidPieces({ documentIds: added }).catch(() => undefined)
    },
    [],
  )

  const changed = JSON.stringify(state) !== JSON.stringify(saved)
  const dirty = changed || Boolean(busy)
  useEffect(() => {
    if (!dirty) return
    const warn = (event: BeforeUnloadEvent) => event.preventDefault()
    window.addEventListener('beforeunload', warn)
    return () => window.removeEventListener('beforeunload', warn)
  }, [dirty])

  const update = (next: (s: AidResidenceState) => AidResidenceState) => {
    setHeld(null)
    setFailed(null)
    setState(next)
  }
  /** A change that arrives late (the proof read): held at once, for a save or a leaving. */
  const put = (next: (s: AidResidenceState) => AidResidenceState) => {
    const value = next(now.current.state)
    now.current = { ...now.current, state: value }
    setState(value)
  }

  const take = (files: File[]) => {
    const run = takeNow(files)
    pending.current = run
    return run
  }
  const takeNow = async (files: File[]) => {
    const file = files[0]
    if (!file) return
    const mine = ++turn.current
    abort.current?.abort()
    setHeld(null)
    setFailed(null)
    setTrouble(null)
    const present = now.current.state.proof
    if (present) {
      letGo(present.documentId)
      put((s) => ({ ...s, proof: null }))
    }
    setBusy({ name: file.name, phase: 'sending', progress: 0 })
    const controller = new AbortController()
    abort.current = controller
    const uploaded = await sendToCore(
      file,
      { holderId, investorFileId: fileId },
      prepareFileDocument,
      { current: null },
      {
        progress: (pct) => {
          if (mine === turn.current) setBusy({ name: file.name, phase: 'sending', progress: pct })
        },
        signal: controller.signal,
      },
    )
    if (mine !== turn.current) return
    if ('error' in uploaded) {
      setBusy(null)
      if (uploaded.error === 'closed') setTrouble({ kind: 'closed' })
      else if (uploaded.error !== 'cancelled') {
        const message = UPLOAD[uploaded.error] ?? 'partner.file.doc.error.unavailable'
        setTrouble({ kind: 'upload', name: file.name, message })
      }
      return
    }
    setBusy({ name: file.name, phase: 'reading', progress: 100 })
    const answer = await dropResidenceProof({ fileId, holderId, uploaded }).catch(
      () => ({ ok: false, error: 'failed' }) as const,
    )
    if (mine !== turn.current) {
      if (answer.ok) {
        void withdrawAidPieces({ documentIds: [answer.documentId] }).catch(() => undefined)
      }
      return
    }
    setBusy(null)
    if (!answer.ok) {
      setTrouble(
        answer.error === 'failed' || answer.error === 'limit'
          ? {
              kind: 'upload',
              name: file.name,
              message:
                answer.error === 'limit'
                  ? 'ui.refusal.limit'
                  : 'partner.file.doc.error.unavailable',
            }
          : { kind: answer.error },
      )
      // An unreadable file goes, with its origin and its date (18 c).
      if (answer.error === 'unreadable') put((s) => ({ ...s, source: '', receivedOn: '' }))
      return
    }
    const got = readOf(answer.reading)
    setUnread(answer.unread ?? null)
    put((s) => {
      const fields = { ...s.fields }
      for (const k of RESIDENCE_KEYS) {
        const stood = fields[k] === '' || residenceAsRead(s, k)
        if (stood && got[k] !== null) fields[k] = shown(k, got[k])
      }
      return {
        ...s,
        proof: {
          documentId: answer.documentId,
          name: file.name,
          read: anyRead(got),
          ...(answer.pages ? { pages: answer.pages } : {}),
        },
        fields,
        read: got,
      }
    })
  }

  const remove = () => {
    turn.current += 1
    abort.current?.abort()
    setBusy(null)
    setTrouble(null)
    const piece = now.current.state.proof
    if (piece) letGo(piece.documentId)
    update((s) => {
      // The proof gone, what stood as read on it goes too, with its origin and its date.
      const fields = { ...s.fields }
      for (const k of RESIDENCE_KEYS) if (residenceAsRead(s, k)) fields[k] = ''
      return { ...s, proof: null, fields, read: EMPTY_RESIDENCE_READ, source: '', receivedOn: '' }
    })
  }

  const setField = (key: ResidenceKey, value: string) =>
    update((s) => ({ ...s, fields: { ...s.fields, [key]: value } }))

  const send = async () => {
    setFailed(null)
    const s = now.current.state
    if (busy) return setHeld('reading')
    if (s.proof && !residenceProofOf(s)) return setHeld('fields')
    // Without a proof, the button waits for the 48 hours (19 d): nothing to send.
    if (!s.proof && wait) return
    setHeld(null)
    setSending(true)
    const result = await remindWithResidence({ holderId, state: s }).catch(
      () => ({ ok: false, error: 'failed' }) as const,
    )
    if (result.ok) {
      done.current = true
      router.push(doneHref, { scroll: false })
      return
    }
    setSending(false)
    if (result.error === 'later') {
      // A reminder sent meanwhile elsewhere: the button waits, as in 19 d, until `core`'s day.
      const last = new Date(Date.parse(result.nextAt) - REMIND_EVERY_MS).toISOString()
      setWait({ until: result.nextAt, last })
      return
    }
    // What failed is what was attempted: within the 48 hours, the proof joins alone.
    setFailed(result.error === 'failed' ? (wait ? 'join' : 'send') : result.error)
  }

  const save = async () => {
    // A proof still read joins the draft as it arrives, read or kept; then the drawer is saved.
    await pending.current
    const s = now.current.state
    const ok = await saveAidResidenceDraft({ fileId, state: s }).catch(() => false as const)
    if (ok !== true) {
      // A file no longer open, or `core`'s cap, says why (#897); anything else, the draft's words.
      setFailed(ok === 'closed' || ok === 'limit' ? ok : 'draft')
      return false
    }
    const kept = idOf(s)
    const gone = idOf(now.current.saved).filter((x) => !kept.includes(x))
    if (gone.length > 0) void withdrawAidPieces({ documentIds: gone }).catch(() => undefined)
    now.current = { state: s, saved: s }
    setSaved(s)
    return true
  }
  const discard = () => {
    const kept = idOf(now.current.saved)
    const added = idOf(now.current.state).filter((x) => !kept.includes(x))
    turn.current += 1
    abort.current?.abort()
    if (added.length > 0) void withdrawAidPieces({ documentIds: added }).catch(() => undefined)
    setBusy(null)
    setState(now.current.saved)
  }
  const f = female ? '.f' : ''
  const newPiece = state.proof?.documentId !== saved.proof?.documentId || Boolean(busy)
  const unsaved = dirty
    ? {
        onSave: save,
        onDiscard: discard,
        words: {
          text: say(`partner.aid.res.unsaved.${newPiece ? 'piece' : 'fields'}${f}` as MessageKey, {
            name,
          }),
          discard: say('partner.aid.id.unsaved.discard'),
          cancel: say('partner.aid.id.unsaved.cancel'),
        },
      }
    : undefined

  // ---------- The foot (19 c, 19 d) ----------
  const dayOf = (iso: string | null) =>
    iso
      ? new Intl.DateTimeFormat(locale === 'en' ? 'en-GB' : 'fr-FR', {
          timeZone: 'Europe/Paris',
          day: '2-digit',
          month: '2-digit',
          year: 'numeric',
        }).format(new Date(iso))
      : ''
  // « 04/12/2026, 14:05 » (19 d), the day and the time apart, as the list's « Possible à partir du ».
  const at = (iso: string) =>
    `${dayOf(iso)}, ${new Intl.DateTimeFormat(locale === 'en' ? 'en-GB' : 'fr-FR', {
      timeZone: 'Europe/Paris',
      hour: '2-digit',
      minute: '2-digit',
    }).format(new Date(iso))}`
  const withProof = Boolean(state.proof || busy)
  const submit =
    wait && withProof ? say('partner.aid.res.join') : say('partner.aid.res.remind', { name })
  const note = wait
    ? say(withProof ? 'partner.aid.res.held.proof' : 'partner.aid.res.held', {
        next: at(wait.until),
        date: dayOf(wait.last),
      })
    : null

  // ---------- What the drawer shows ----------
  const typeLabel = (type: string | null) =>
    type && RESIDENCE_TYPES.includes(type) ? say(`partner.aid.res.type.${type}` as MessageKey) : ''
  const countryLabel = (iso: string | null) =>
    (iso && countries.find((c) => c.value === iso)?.label) || iso || ''
  // « en Belgique », « la Belgique »: French takes the country's article.
  const where = (iso: string) => inCountry(iso, countryLabel(iso), locale)
  const which = (iso: string) => theCountry(iso, countryLabel(iso), locale)
  const errorOf = (key: ResidenceKey) => {
    if (held !== 'fields') return undefined
    const value = state.fields[key].trim()
    if (!value) return say('partner.file.error.required')
    if (key === 'date' && !isoDay(value)) return say('partner.file.error.date')
    return undefined
  }
  const helpOf = (key: ResidenceKey) => {
    const read = state.read[key]
    if (read !== null) {
      return residenceAsRead(state, key) ? (
        <Mark icon="document" text={say('partner.aid.res.mark.read')} />
      ) : (
        <Mark
          icon="edit"
          text={say('partner.aid.res.mark.corrected', {
            value:
              key === 'type'
                ? typeLabel(read)
                : key === 'country'
                  ? countryLabel(read)
                  : shown(key, read),
          })}
        />
      )
    }
    if (state.fields[key].trim()) return <Mark icon="edit" text={say('partner.file.mark.typed')} />
    return say('partner.aid.res.help.missing')
  }
  const country = residenceValue('country', state.fields.country)
  const pages = state.proof?.pages ?? null
  const meta = state.proof?.read
    ? pages
      ? say('partner.aid.res.read.pages', {
          pages:
            pages === 1
              ? say('partner.aid.res.page')
              : say('partner.aid.res.pages', { count: pages }),
        })
      : say('partner.aid.res.read')
    : say('partner.aid.res.kept')

  return (
    <AidPanel
      {...panel}
      form={`${id}-form`}
      submit={submit}
      {...(unsaved ? { unsaved } : {})}
      send={{
        busy: sending,
        onClick: () => void send(),
        held: Boolean(wait && !withProof),
        note,
      }}
    >
      <div className="iv-vstack par-aid par-aid-id" id={`${id}-form`}>
        {held && (
          <StatusBanner tone="error" wide locale={locale}>
            <b>{say(`partner.aid.res.banner.${held}`)}</b>
          </StatusBanner>
        )}
        {failed && (
          <StatusBanner tone="error" wide locale={locale}>
            {say(
              failed === 'send'
                ? 'partner.aid.res.failed'
                : failed === 'join'
                  ? 'partner.aid.res.failed.join'
                  : failed === 'limit'
                    ? 'ui.refusal.limit'
                    : failed === 'closed'
                      ? 'partner.aid.id.closed'
                      : 'partner.aid.id.unsaved.failed',
            )}
          </StatusBanner>
        )}
        <StatusBanner tone="info" wide locale={locale}>
          {lead(say(`partner.aid.res.note${f}` as MessageKey, { name }))}
        </StatusBanner>
        <div className="iv-confirm">
          <dl className="iv-kv par-aid-res__kv">
            <dt>{say('partner.aid.res.declared')}</dt>
            <dd>
              {say('partner.aid.res.declared.value', {
                country: where(declared.country),
                date: frenchDay(declared.on),
              })}
            </dd>
            <dt>{say('partner.aid.res.todo')}</dt>
            <dd>{say('partner.aid.res.todo.value')}</dd>
          </dl>
        </div>
        <Piece
          boxed={Boolean(state.proof || busy)}
          id={`${id}-piece`}
          title={say('partner.aid.res.piece')}
        >
          {trouble?.kind === 'unreadable' && (
            <StatusBanner tone="error" wide locale={locale}>
              {lead(say('partner.aid.res.unreadable'))}
            </StatusBanner>
          )}
          {trouble?.kind === 'closed' && (
            <StatusBanner tone="error" wide locale={locale}>
              {say('partner.aid.id.closed')}
            </StatusBanner>
          )}
          {busy ? (
            <FileRow
              name={busy.name}
              state={busy.phase}
              progress={busy.progress}
              message={busy.phase === 'reading' ? say('partner.aid.res.reading') : undefined}
              onCancel={remove}
              onRemove={remove}
              removeLabel={say('partner.aid.id.remove', { name: busy.name })}
              locale={locale}
            />
          ) : state.proof ? (
            <FileRow
              name={state.proof.name}
              state="ok"
              message={meta}
              onRemove={remove}
              removeLabel={say('partner.aid.id.remove', { name: state.proof.name })}
              locale={locale}
            />
          ) : (
            <>
              {trouble?.kind === 'upload' && (
                <FileRow
                  name={trouble.name}
                  state="error"
                  message={say(trouble.message)}
                  locale={locale}
                />
              )}
              <FileDrop
                title={say('partner.aid.res.drop')}
                overTitle={say('partner.file.doc.drop.over')}
                hint={say('partner.aid.res.drop.hint')}
                accept={ACCEPTED_DOCUMENTS.join(',')}
                maxBytes={MAX_DOCUMENT_BYTES}
                onFiles={(files) => void take(files)}
                locale={locale}
              />
            </>
          )}
          {state.proof && (
            <>
              {!anyRead(state.read) && (
                <StatusBanner tone="warning" wide locale={locale}>
                  {lead(
                    say(
                      unread === 'unavailable'
                        ? 'partner.aid.res.unavailable'
                        : unread === 'readings'
                          ? 'partner.aid.res.readings'
                          : 'partner.aid.res.nothing',
                    ),
                  )}
                </StatusBanner>
              )}
              <FieldGrid>
                <Select
                  label={say('partner.aid.res.type')}
                  value={state.fields.type}
                  options={RESIDENCE_TYPES.map((v) => ({ value: v, label: typeLabel(v) }))}
                  onChange={(event) => setField('type', event.target.value)}
                  help={helpOf('type')}
                  error={errorOf('type')}
                  locale={locale}
                />
                <Combobox
                  label={say('partner.aid.res.country')}
                  entries={countries}
                  value={state.fields.country || null}
                  onChange={(value) => setField('country', value ?? '')}
                  help={helpOf('country')}
                  error={errorOf('country')}
                  locale={locale}
                />
                <TextField
                  label={say('partner.aid.res.name')}
                  value={state.fields.name}
                  onChange={(event) => setField('name', event.target.value)}
                  help={helpOf('name')}
                  error={errorOf('name')}
                  locale={locale}
                />
                <TextField
                  label={say('partner.aid.res.date')}
                  value={state.fields.date}
                  inputMode="numeric"
                  onChange={(event) => setField('date', event.target.value)}
                  help={helpOf('date')}
                  error={errorOf('date')}
                  locale={locale}
                />
              </FieldGrid>
              {/* Her declaration against the country of the proof (19 a, 19 b): never blocking. */}
              {country &&
                (country === declared.country ? (
                  <Note icon="check-circle">
                    {say(`partner.aid.res.matches${f}` as MessageKey, {
                      country: which(declared.country),
                    })}
                  </Note>
                ) : (
                  <StatusBanner tone="warning" wide locale={locale}>
                    {lead(
                      say('partner.aid.res.differs', {
                        read: which(country),
                        name,
                        declared: which(declared.country),
                      }),
                    )}
                  </StatusBanner>
                ))}
            </>
          )}
          {/* Under the drop zone too, before any proof (PAR-26-suite state 4, D2 v191). */}
          <div className="par-aid-id__meta">
            <div className="par-aid-id__source">
              <Select
                label={say('partner.file.doc.source')}
                value={state.source}
                options={AID_SOURCES.map((v) => ({
                  value: v,
                  label: say(`partner.file.doc.source.${v}` as MessageKey),
                }))}
                onChange={(event) => update((s) => ({ ...s, source: event.target.value }))}
                error={
                  held === 'fields' && !state.source
                    ? say('partner.file.error.required')
                    : undefined
                }
                locale={locale}
              />
            </div>
            <div className="par-aid-id__received">
              <TextField
                label={say('partner.file.doc.received')}
                value={state.receivedOn}
                inputMode="numeric"
                onChange={(event) => update((s) => ({ ...s, receivedOn: event.target.value }))}
                error={
                  held === 'fields'
                    ? !state.receivedOn.trim()
                      ? say('partner.file.error.required')
                      : !isoDay(state.receivedOn.trim())
                        ? say('partner.file.error.date')
                        : undefined
                    : undefined
                }
                locale={locale}
              />
            </div>
          </div>
        </Piece>
      </div>
    </AidPanel>
  )
}
