'use client'

import { type MessageKey, t } from '@1vest/i18n'
import {
  Button,
  FieldGrid,
  FileDrop,
  FileRow,
  fill,
  jpegOf,
  Mark,
  Note,
  Select,
  StatusBanner,
  TextField,
} from '@1vest/ui'
import { useRouter } from 'next/navigation'
import {
  type ComponentProps,
  Fragment,
  type ReactNode,
  useCallback,
  useEffect,
  useMemo,
  useRef,
  useState,
} from 'react'
import {
  dropAidPiece,
  saveAidIdentityDraft,
  sendAidIdentity,
  withdrawAidPieces,
} from '../app/(espace)/clients/mises-a-jour/aid-identity-actions'
import {
  AID_SOURCES,
  type AidFields,
  type AidIdentityState,
  type AidRead,
  type AidSide,
  asRead,
  EMPTY_FIELDS,
  EMPTY_READ,
  ID_TYPES,
  identityBlockOf,
  TWO_SIDED,
  typedValue,
} from '../lib/aid-identity'
import type { IdentityReading } from '../lib/core'
import { frenchDay, isoDay } from '../lib/file-blocks'
import { ACCEPTED_DOCUMENTS, MAX_DOCUMENT_BYTES } from '../lib/upload'
import { prepareFileDocument } from '../lib/upload-actions'
import { AidPanel } from './aid-panel'
import { sendToCore } from './send-to-core'
import './aid.css'

type Side = 'front' | 'back'
type Busy = { name: string; phase: 'sending' | 'reading'; progress: number }
/** What went wrong with a face: the frame's 18 c, PAR-24-verso's states 3, an upload refused. */
type Trouble =
  | { kind: 'unreadable' | 'closed' }
  | { kind: 'again' | 'mismatch'; name: string }
  | { kind: 'upload'; name: string; message: MessageKey }

const EMPTY: AidIdentityState = {
  front: null,
  back: null,
  source: '',
  receivedOn: '',
  fields: EMPTY_FIELDS,
  read: EMPTY_READ,
}
const KEYS: (keyof AidFields)[] = ['type', 'number', 'expiresOn', 'issuedOn']
const DAYS: (keyof AidFields)[] = ['expiresOn', 'issuedOn']

const idsOf = (s: AidIdentityState) =>
  [s.front?.documentId, s.back?.documentId].filter((id): id is string => Boolean(id))
/** The back shows nothing of its own: a file holding both faces fills both slots (PAR-24-verso). */
const sameFile = (s: AidIdentityState) =>
  Boolean(s.front && s.back && s.front.documentId === s.back.documentId)
const twoSided = (s: AidIdentityState) => TWO_SIDED.includes(s.fields.type)
/** A banner's first sentence in bold, as the frames set it (« <b>Ce fichier n'a pas pu être lu.</b> … »). */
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
/** A value read, as its field shows it: a day as `JJ/MM/AAAA`. */
const shown = (key: keyof AidFields, value: string | null) =>
  value === null ? '' : DAYS.includes(key) ? frenchDay(value) : value
const fold = (v: string) =>
  v
    .normalize('NFD')
    .replace(/[̀-ͯ]/g, '')
    .replace(/[\s-]+/g, ' ')
    .trim()
    .toLowerCase()

const readOf = (r: IdentityReading | null): AidRead => ({
  type: r?.type && ID_TYPES.includes(r.type) ? r.type : null,
  number: r?.number ?? null,
  expiresOn: r?.expiresOn ?? null,
  issuedOn: r?.issuedOn ?? null,
  issuingCountry: r?.issuingCountry ?? null,
  lastName: r?.lastName ?? null,
  firstNames: r?.firstNames ?? null,
})
const anyRead = (r: AidRead) => KEYS.some((k) => r[k] !== null) || r.lastName !== null
/** The first of two readings wins; the other fills what it left. */
const combine = (a: AidRead, b: AidRead): AidRead => ({
  type: a.type ?? b.type,
  number: a.number ?? b.number,
  expiresOn: a.expiresOn ?? b.expiresOn,
  issuedOn: a.issuedOn ?? b.issuedOn,
  issuingCountry: a.issuingCountry ?? b.issuingCountry,
  lastName: a.lastName ?? b.lastName,
  firstNames: a.firstNames ?? b.firstNames,
})

/** A face read: its reading kept, and every field empty, or still as read, shows the new one. */
function merged(
  s: AidIdentityState,
  side: Side,
  piece: AidSide,
  got: AidRead,
  both: boolean,
): AidIdentityState {
  const read =
    side === 'front'
      ? combine(got, s.back && !sameFile(s) ? s.read : EMPTY_READ)
      : combine(s.read, got)
  const fields = { ...s.fields }
  for (const k of KEYS) {
    const stood = fields[k] === '' || asRead(s, k)
    if (stood && read[k] !== null) fields[k] = shown(k, read[k])
  }
  if (side === 'back') return { ...s, back: piece, read, fields }
  return {
    ...s,
    front: piece,
    back: both ? piece : s.back && !sameFile(s) ? s.back : null,
    read,
    fields,
  }
}

const UPLOAD: Record<string, MessageKey> = {
  daily_cap: 'partner.pay.file.daily_cap',
  too_large: 'partner.file.doc.error.too_large',
  content: 'partner.file.doc.error.content',
  // `core`'s cap on the upload (#897); a file no longer open is the drawer's `closed`.
  limit: 'ui.refusal.limit',
}

export type AidIdentityProps = {
  /** The drawer's own: its head, its neighbours, its foot's words. */
  panel: Omit<ComponentProps<typeof AidPanel>, 'children' | 'unsaved' | 'send' | 'form'>
  holderId: string
  fileId: string
  name: string
  female: boolean
  /** The adviser's draft (18 f), as it was saved; none the first time. */
  initial: AidIdentityState | null
  /** « Avant »: the piece the file holds now. */
  before: { type: string | null; until: string | null }
  /** The name the client's file holds, to compare with the one read. */
  record: string | null
  /** « Coordonnées », « Situation financière » and their lines. */
  others: { label: string; value: string }[]
  /** The list once sent: its toast, and the line « À confirmer par le client ». */
  sentHref: string
  /** Today in Paris, `JJ/MM/AAAA`: « Saisi par vous le … ». */
  today: string
}

/**
 * « Aider le client » on an identity piece (D2 v184 `PAR-26-aide` 18 a to 18 f): the new piece
 * dropped, face by face (D2 v176 `PAR-24-verso`), filed on the client's file but kept from the
 * client, read, then checked and sent for the client's confirmation. Until « Envoyer », nothing
 * joins the file: a change of client or a closing with something new asks whether to keep it as
 * the adviser's draft, or to drop what was added since the drawer opened or was last saved.
 */
export function AidIdentity({
  panel,
  holderId,
  fileId,
  name,
  female,
  initial,
  before,
  record,
  others,
  sentHref,
  today,
}: AidIdentityProps) {
  const { locale } = panel
  const say = (key: MessageKey, values?: Record<string, string | number>) =>
    values ? fill(t(key, locale), values) : t(key, locale)
  const router = useRouter()
  const [state, setState] = useState<AidIdentityState>(initial ?? EMPTY)
  const [saved, setSaved] = useState<AidIdentityState>(initial ?? EMPTY)
  const [busy, setBusy] = useState<Partial<Record<Side, Busy>>>({})
  const [trouble, setTrouble] = useState<Partial<Record<Side, Trouble>>>({})
  const [unread, setUnread] = useState<'unavailable' | 'readings' | null>(null)
  /** Why « Envoyer » did not send (18 a, 18 b), shown atop the drawer until the next change. */
  const [held, setHeld] = useState<'reading' | 'back' | 'piece' | 'fields' | null>(null)
  const [failed, setFailed] = useState<'send' | 'closed' | 'limit' | 'draft' | null>(null)
  const [sending, setSending] = useState(false)
  const now = useRef({ state, saved })
  now.current = { state, saved }
  const turn = useRef<Record<Side, number>>({ front: 0, back: 0 })
  const abort = useRef<Partial<Record<Side, AbortController>>>({})
  /** Sent: the pieces are the client's now, never withdrawn as the drawer goes. */
  const done = useRef(false)
  const backDrop = useRef<HTMLDivElement>(null)
  const camera = useRef<Partial<Record<Side, HTMLInputElement | null>>>({})
  const id = `aid-id-${fileId}`

  /** A piece let go: withdrawn at once, unless the draft holds it (withdrawn once saved without). */
  const letGo = useCallback((documentId: string) => {
    if (idsOf(now.current.saved).includes(documentId)) return
    void withdrawAidPieces({ documentIds: [documentId] }).catch(() => undefined)
  }, [])

  // Leaving: what was added since the last save and not sent goes, and an answer still awaited
  // is let go as it arrives.
  useEffect(
    () => () => {
      turn.current.front += 1
      turn.current.back += 1
      abort.current.front?.abort()
      abort.current.back?.abort()
      if (done.current) return
      const kept = idsOf(now.current.saved)
      const added = idsOf(now.current.state).filter((x) => !kept.includes(x))
      if (added.length > 0) void withdrawAidPieces({ documentIds: added }).catch(() => undefined)
    },
    [],
  )

  const changed = JSON.stringify(state) !== JSON.stringify(saved)
  const dirty = changed || Boolean(busy.front || busy.back)
  // Closing the tab keeps the browser's own warning (18 f).
  useEffect(() => {
    if (!dirty) return
    const warn = (event: BeforeUnloadEvent) => event.preventDefault()
    window.addEventListener('beforeunload', warn)
    return () => window.removeEventListener('beforeunload', warn)
  }, [dirty])

  const update = (next: (s: AidIdentityState) => AidIdentityState) => {
    setHeld(null)
    setFailed(null)
    setState(next)
  }

  /** A change that arrives late (a face read): held at once, for a save or a leaving to see it. */
  const put = (next: (s: AidIdentityState) => AidIdentityState) => {
    const value = next(now.current.state)
    now.current = { ...now.current, state: value }
    setState(value)
  }
  /** The faces being sent or read: « Enregistrer » waits for them (18 f, « la lecture continue »). */
  const pending = useRef<Partial<Record<Side, Promise<void>>>>({})
  const take = (side: Side, files: File[]) => {
    const run = takeNow(side, files)
    pending.current[side] = run
    return run
  }
  const takeNow = async (side: Side, files: File[]) => {
    const file = files[0]
    if (!file) return
    const mine = ++turn.current[side]
    abort.current[side]?.abort()
    setHeld(null)
    setFailed(null)
    setTrouble((t) => ({ ...t, [side]: undefined }))
    const present = now.current.state[side]
    if (present) {
      letGo(present.documentId)
      put((s) => ({ ...s, [side]: null }))
    }
    setBusy((b) => ({ ...b, [side]: { name: file.name, phase: 'sending', progress: 0 } }))
    const controller = new AbortController()
    abort.current[side] = controller
    const uploaded = await sendToCore(
      file,
      { holderId, investorFileId: fileId },
      prepareFileDocument,
      { current: null },
      {
        progress: (pct) => {
          if (mine === turn.current[side]) {
            setBusy((b) => ({ ...b, [side]: { name: file.name, phase: 'sending', progress: pct } }))
          }
        },
        signal: controller.signal,
      },
    )
    if (mine !== turn.current[side]) return
    if ('error' in uploaded) {
      setBusy((b) => ({ ...b, [side]: undefined }))
      if (uploaded.error === 'closed') setTrouble((t) => ({ ...t, [side]: { kind: 'closed' } }))
      else if (uploaded.error !== 'cancelled') {
        const message = UPLOAD[uploaded.error] ?? 'partner.file.doc.error.unavailable'
        setTrouble((t) => ({ ...t, [side]: { kind: 'upload', name: file.name, message } }))
      }
      return
    }
    setBusy((b) => ({ ...b, [side]: { name: file.name, phase: 'reading', progress: 100 } }))
    const answer = await dropAidPiece({ fileId, holderId, side, uploaded }).catch(
      () => ({ ok: false, error: 'failed' }) as const,
    )
    if (mine !== turn.current[side]) {
      if (answer.ok)
        void withdrawAidPieces({ documentIds: [answer.documentId] }).catch(() => undefined)
      return
    }
    setBusy((b) => ({ ...b, [side]: undefined }))
    if (!answer.ok) {
      const kind = answer.error === 'failed' || answer.error === 'limit' ? 'upload' : answer.error
      const next: Trouble =
        kind === 'again'
          ? { kind, name: file.name }
          : kind === 'upload'
            ? {
                kind,
                name: file.name,
                message:
                  answer.error === 'limit'
                    ? 'ui.refusal.limit'
                    : 'partner.file.doc.error.unavailable',
              }
            : { kind }
      setTrouble((t) => ({ ...t, [side]: next }))
      // An unreadable file goes, with its origin and its date when it was the only one (18 c).
      if (kind === 'unreadable' && !now.current.state.front && !now.current.state.back) {
        put((s) => ({ ...s, source: '', receivedOn: '' }))
      }
      return
    }
    const got = readOf(answer.reading)
    const known = now.current.state.read.number
    // A back of another card is not kept (PAR-24-verso, state 3).
    if (side === 'back' && got.number && known && fold(got.number) !== fold(known)) {
      void withdrawAidPieces({ documentIds: [answer.documentId] }).catch(() => undefined)
      setTrouble((t) => ({ ...t, back: { kind: 'mismatch', name: file.name } }))
      return
    }
    if (side === 'front') setUnread(answer.unread ?? null)
    const piece: AidSide = { documentId: answer.documentId, name: file.name, read: anyRead(got) }
    put((s) => merged(s, side, piece, got, answer.reading?.sides === 'both'))
  }

  const remove = (side: Side) => {
    turn.current[side] += 1
    abort.current[side]?.abort()
    setBusy((b) => ({ ...b, [side]: undefined }))
    setTrouble((t) => ({ ...t, [side]: undefined }))
    const s = now.current.state
    const piece = s[side]
    if (piece) letGo(piece.documentId)
    update((cur) => {
      if (side === 'back') return { ...cur, back: null }
      // The front gone, what stood as read on it goes too; a back of its own stays.
      const fields = { ...cur.fields }
      for (const k of KEYS) if (asRead(cur, k)) fields[k] = ''
      const back = cur.back && !sameFile(cur) ? cur.back : null
      return {
        ...cur,
        front: null,
        back,
        fields,
        read: EMPTY_READ,
        ...(back ? {} : { source: '', receivedOn: '' }),
      }
    })
  }

  const setField = (key: keyof AidFields, value: string) =>
    update((s) => {
      const next = { ...s, fields: { ...s.fields, [key]: value } }
      // A passport has no back: one dropped goes (PAR-24-verso, state 4).
      if (key === 'type' && !TWO_SIDED.includes(value) && s.back && !sameFile(s)) {
        letGo(s.back.documentId)
        return { ...next, back: null }
      }
      return next
    })

  const send = async () => {
    setFailed(null)
    const s = now.current.state
    if (busy.front || busy.back) return setHeld('reading')
    if (!s.front) return setHeld('piece')
    if (twoSided(s) && !s.back) {
      setHeld('back')
      return
    }
    if (!identityBlockOf(s, {})) return setHeld('fields')
    setHeld(null)
    setSending(true)
    const result = await sendAidIdentity({
      holderId,
      fileId,
      state: s,
      orphans: idsOf(now.current.saved),
      locale,
    }).catch(() => 'failed' as const)
    if (result === 'sent') {
      done.current = true
      router.push(sentHref, { scroll: false })
      return
    }
    setSending(false)
    setFailed(result === 'closed' || result === 'limit' ? result : 'send')
  }

  const save = async () => {
    // A face still read joins the draft as it arrives, read or kept; then the drawer is saved.
    await Promise.all([pending.current.front, pending.current.back])
    const s = now.current.state
    const ok = await saveAidIdentityDraft({ fileId, state: s }).catch(() => false as const)
    if (ok !== true) {
      // A file no longer open, or `core`'s cap, says why (#897); anything else, the draft's words.
      setFailed(ok === 'closed' || ok === 'limit' ? ok : 'draft')
      return false
    }
    // The draft no longer holds what it held and the drawer let go: it goes now.
    const kept = idsOf(s)
    const gone = idsOf(now.current.saved).filter((x) => !kept.includes(x))
    if (gone.length > 0) void withdrawAidPieces({ documentIds: gone }).catch(() => undefined)
    // Held at once: the drawer may go before it renders again, and what it leaves is read here.
    now.current = { state: s, saved: s }
    setSaved(s)
    return true
  }
  const discard = () => {
    const kept = idsOf(now.current.saved)
    const added = idsOf(now.current.state).filter((x) => !kept.includes(x))
    turn.current.front += 1
    turn.current.back += 1
    abort.current.front?.abort()
    abort.current.back?.abort()
    if (added.length > 0) void withdrawAidPieces({ documentIds: added }).catch(() => undefined)
    setBusy({})
    setState(now.current.saved)
  }
  const newPiece =
    state.front?.documentId !== saved.front?.documentId ||
    state.back?.documentId !== saved.back?.documentId ||
    Boolean(busy.front || busy.back)
  const f = female ? '.f' : ''
  const unsaved = dirty
    ? {
        onSave: save,
        onDiscard: discard,
        words: {
          text: say(`partner.aid.id.unsaved.${newPiece ? 'piece' : 'fields'}${f}` as MessageKey, {
            name,
          }),
          discard: say('partner.aid.id.unsaved.discard'),
          cancel: say('partner.aid.id.unsaved.cancel'),
        },
      }
    : undefined

  // ---------- What the drawer shows ----------

  const pieceShown = Boolean(state.front || state.back || busy.front || busy.back)
  const passport = state.fields.type === 'passport'
  const showBack = twoSided(state) && !sameFile(state)
  const typeLabel = (type: string | null) =>
    type && ID_TYPES.includes(type) ? say(`partner.file.id.type.${type}` as MessageKey) : ''

  const meta = (side: Side, piece: AidSide) => {
    if (sameFile(state)) {
      return say(piece.read ? 'partner.aid.id.read.both' : 'partner.aid.id.kept.both')
    }
    if (side === 'front' && passport) {
      return say(piece.read ? 'partner.aid.id.read.single' : 'partner.aid.id.kept.single')
    }
    if (!piece.read) return say(`partner.aid.id.kept.${side}`)
    // The back awaited, the front names what it read (18 b).
    if (side === 'front' && showBack && !state.back && !busy.back) {
      return say(`partner.aid.id.read.front.${state.fields.type}` as MessageKey)
    }
    return say(`partner.aid.id.read.${side}`)
  }

  const slot = (side: Side) => {
    const piece = state[side]
    const going = busy[side]
    const trouble_ = trouble[side]
    const label =
      side === 'back'
        ? 'partner.aid.id.back'
        : passport
          ? 'partner.aid.id.single'
          : 'partner.aid.id.front'
    const kind = state.fields.type === 'residence_permit' ? 'residence_permit' : 'identity_card'
    // At 390 px the phone's camera comes first, in the phone's words (PAR-24-verso, states 5, 7).
    const wide = (node: ReactNode) => <span className="par-aid-id__wide">{node}</span>
    const narrow = (node: ReactNode) => <span className="par-aid-id__narrow">{node}</span>
    const drop = (
      <FileDrop
        title={
          side === 'front' ? (
            <>
              {wide(say('partner.aid.id.drop'))}
              {narrow(say('partner.aid.id.photo.front'))}
            </>
          ) : (
            <>
              {wide(say(`partner.aid.id.drop.back.${kind}`))}
              {narrow(say(`partner.aid.id.photo.back.${kind}`))}
            </>
          )
        }
        overTitle={say('partner.file.doc.drop.over')}
        hint={
          side === 'front' ? (
            say('partner.aid.id.drop.hint')
          ) : (
            <>
              {wide(say('partner.aid.id.drop.back.hint'))}
              {narrow(say('partner.aid.id.photo.back.hint'))}
            </>
          )
        }
        accept={ACCEPTED_DOCUMENTS.join(',')}
        maxBytes={MAX_DOCUMENT_BYTES}
        onFiles={(files) => void take(side, files)}
        phone={
          <span className="par-aid-id__photo">
            <Button
              variant="secondary"
              size="sm"
              icon="camera"
              onClick={() => camera.current[side]?.click()}
            >
              {say('partner.aid.id.photo')}
            </Button>
            <input
              ref={(el) => {
                camera.current[side] = el
              }}
              type="file"
              className="iv-sr"
              tabIndex={-1}
              aria-hidden="true"
              accept="image/*"
              capture="environment"
              onChange={(event) => {
                const files = Array.from(event.target.files ?? [])
                event.target.value = ''
                if (files.length > 0) void Promise.all(files.map(jpegOf)).then((f) => take(side, f))
              }}
            />
          </span>
        }
        locale={locale}
      />
    )
    return (
      <div className="iv-vstack par-aid-id__slot" ref={side === 'back' ? backDrop : undefined}>
        <h4 className="iv-t-subhead" id={`${id}-${side}`} tabIndex={-1}>
          {say(label)}
        </h4>
        {going ? (
          <FileRow
            name={going.name}
            state={going.phase}
            progress={going.progress}
            message={
              going.phase === 'reading'
                ? say(
                    side === 'back'
                      ? 'partner.aid.id.reading.back'
                      : 'partner.aid.id.reading.front',
                  )
                : undefined
            }
            onCancel={() => remove(side)}
            onRemove={() => remove(side)}
            removeLabel={say('partner.aid.id.remove', { name: going.name })}
            icon="id-card"
            locale={locale}
          />
        ) : piece ? (
          <FileRow
            name={piece.name}
            state="ok"
            message={meta(side, piece)}
            onRemove={() => remove(side)}
            removeLabel={say('partner.aid.id.remove', { name: piece.name })}
            icon="id-card"
            locale={locale}
          />
        ) : (
          <>
            {trouble_ && 'name' in trouble_ && (
              <FileRow
                name={trouble_.name}
                state="error"
                message={
                  trouble_.kind === 'upload'
                    ? say(trouble_.message)
                    : trouble_.kind === 'mismatch'
                      ? say('partner.aid.id.mismatch')
                      : say(`partner.aid.id.again.${side}`)
                }
                locale={locale}
              />
            )}
            {trouble_ && (trouble_.kind === 'again' || trouble_.kind === 'mismatch') && (
              <StatusBanner tone="warning" wide locale={locale}>
                {trouble_.kind === 'again' && side === 'back' ? (
                  <>
                    {wide(lead(say('partner.aid.id.again.back.note')))}
                    {narrow(lead(say('partner.aid.id.again.back.note.phone')))}
                  </>
                ) : (
                  lead(
                    say(
                      trouble_.kind === 'mismatch'
                        ? 'partner.aid.id.mismatch.note'
                        : `partner.aid.id.again.${side}.note`,
                    ),
                  )
                )}
              </StatusBanner>
            )}
            {drop}
          </>
        )}
      </div>
    )
  }

  const errorOf = (key: keyof AidFields) => {
    if (held !== 'fields') return undefined
    const value = state.fields[key].trim()
    if (!value) return say('partner.file.error.required')
    if (DAYS.includes(key) && !isoDay(value)) return say('partner.file.error.date')
    return undefined
  }
  const helpOf = (key: keyof AidFields) => {
    const read = state.read[key]
    if (read !== null) {
      return asRead(state, key) ? (
        <Mark icon="document" text={say('partner.aid.id.mark.read')} />
      ) : (
        <Mark
          icon="edit"
          text={say('partner.aid.id.mark.corrected', {
            value: key === 'type' ? typeLabel(read) : shown(key, read),
          })}
        />
      )
    }
    if (state.fields[key].trim()) return <Mark icon="edit" text={say('partner.file.mark.typed')} />
    // Read on the front, the day of issue of a card is on its back (18 b).
    if (key === 'issuedOn' && state.front?.read && showBack && !state.back) {
      return say('partner.aid.id.help.back')
    }
    return say('partner.aid.id.help.missing')
  }
  const field = (key: keyof AidFields, label: MessageKey) =>
    key === 'type' ? (
      <Select
        label={say(label)}
        value={state.fields.type}
        options={ID_TYPES.map((v) => ({ value: v, label: typeLabel(v) }))}
        onChange={(event) => setField('type', event.target.value)}
        help={helpOf('type')}
        error={errorOf('type')}
        locale={locale}
      />
    ) : (
      <TextField
        label={say(label)}
        value={state.fields[key]}
        inputMode={DAYS.includes(key) ? 'numeric' : 'text'}
        onChange={(event) => setField(key, event.target.value)}
        help={helpOf(key)}
        error={errorOf(key)}
        locale={locale}
      />
    )

  const readName = [state.read.firstNames, state.read.lastName].filter(Boolean).join(' ')
  const sameName = record !== null && readName !== '' && fold(readName) === fold(record)
  const until = typedValue('expiresOn', state.fields.expiresOn)
  const docWords = AID_SOURCES.includes(state.source as (typeof AID_SOURCES)[number])
    ? say(`partner.aid.id.doc.${state.source}` as MessageKey)
    : ''
  const confirm =
    // Ready to send (18 e): the piece whole, both faces of a card or a residence permit.
    state.front && (!twoSided(state) || state.back) && ID_TYPES.includes(state.fields.type) && until
      ? {
          after: say('partner.aid.id.confirm.line', {
            type: typeLabel(state.fields.type),
            date: frenchDay(until),
          }),
          before:
            before.type && before.until
              ? say('partner.aid.id.confirm.line', {
                  type: typeLabel(before.type),
                  date: frenchDay(before.until),
                })
              : null,
          note: `${say(
            docWords ? 'partner.updates.aid.entered.mine.doc' : 'partner.updates.aid.entered.mine',
            { date: today, doc: docWords },
          )} ${say('partner.updates.aid.confirm_by', { name })}`,
        }
      : null

  return (
    <AidPanel
      {...panel}
      form={`${id}-form`}
      {...(unsaved ? { unsaved } : {})}
      send={{ busy: sending, onClick: () => void send() }}
    >
      <div className="iv-vstack par-aid par-aid-id" id={`${id}-form`}>
        {held && (
          <StatusBanner tone="error" wide locale={locale}>
            <b>{say(`partner.aid.id.banner.${held}`)}</b>
            {held === 'back' && (
              <>
                {' '}
                <a
                  className="iv-link"
                  href={`#${id}-back`}
                  onClick={(event) => {
                    event.preventDefault()
                    const target = backDrop.current
                    target?.scrollIntoView({ block: 'center' })
                    target?.querySelector<HTMLElement>('h4')?.focus({ preventScroll: true })
                  }}
                >
                  {say('partner.aid.id.banner.back.link')}
                </a>
              </>
            )}
          </StatusBanner>
        )}
        {failed && (
          <StatusBanner tone="error" wide locale={locale}>
            {say(
              failed === 'send'
                ? 'partner.updates.aid.failed'
                : failed === 'closed'
                  ? 'partner.aid.id.closed'
                  : failed === 'limit'
                    ? 'ui.refusal.limit'
                    : 'partner.aid.id.unsaved.failed',
            )}
          </StatusBanner>
        )}
        <Note>{say(`partner.aid.id.note${f}` as MessageKey)}</Note>
        <section className="iv-box iv-vstack par-aid-id__box" aria-labelledby={`${id}-piece`}>
          <h3 id={`${id}-piece`} className="iv-t-headline">
            {say('partner.aid.id.piece')}
          </h3>
          {(trouble.front?.kind === 'unreadable' || trouble.back?.kind === 'unreadable') && (
            <StatusBanner tone="error" wide locale={locale}>
              {lead(say('partner.aid.id.unreadable'))}
            </StatusBanner>
          )}
          {(trouble.front?.kind === 'closed' || trouble.back?.kind === 'closed') && (
            <StatusBanner tone="error" wide locale={locale}>
              {say('partner.aid.id.closed')}
            </StatusBanner>
          )}
          {slot('front')}
          {showBack && slot('back')}
          {pieceShown && (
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
          )}
        </section>
        {state.front && (
          <section className="iv-box iv-vstack par-aid-id__box" aria-labelledby={`${id}-fields`}>
            <h3 id={`${id}-fields`} className="iv-t-headline">
              {say(
                anyRead(state.read) ? 'partner.aid.id.fields.read' : 'partner.aid.id.fields.typed',
              )}
            </h3>
            {!anyRead(state.read) && (
              <StatusBanner tone="warning" wide locale={locale}>
                {lead(
                  say(
                    unread === 'unavailable'
                      ? 'partner.aid.id.unavailable'
                      : unread === 'readings'
                        ? 'partner.aid.id.readings'
                        : 'partner.aid.id.nothing',
                  ),
                )}
              </StatusBanner>
            )}
            <FieldGrid>
              {field('type', 'partner.file.id.type')}
              {field('number', 'partner.file.id.number')}
              {field('expiresOn', 'partner.file.id.expires')}
              {field('issuedOn', 'partner.file.id.issued')}
            </FieldGrid>
            {/* The type turned two-sided by the adviser: the back asked for (PAR-24-verso, 4). */}
            {state.front &&
              !state.back &&
              !busy.back &&
              TWO_SIDED.includes(state.fields.type) &&
              state.fields.type !== state.read.type && (
                <Note icon="info">
                  {say(`partner.aid.id.two_sided.${state.fields.type}` as MessageKey)}
                </Note>
              )}
            {readName && record && (
              <Note icon={sameName ? 'check-circle' : 'warning'}>
                {sameName
                  ? say('partner.aid.id.name.same', { name: readName })
                  : say('partner.aid.id.name.differs', { read: readName, file: record })}
              </Note>
            )}
          </section>
        )}
        {confirm && (
          <div className="iv-confirm">
            <dl className="iv-kv par-aid__kv">
              <dt>{say('partner.aid.id.confirm.new')}</dt>
              <dd>{confirm.after}</dd>
              {confirm.before && (
                <>
                  <dt>{say('partner.updates.aid.before')}</dt>
                  <dd>{confirm.before}</dd>
                </>
              )}
            </dl>
            <p className="iv-t-footnote iv-muted par-aid-id__entered">{confirm.note}</p>
          </div>
        )}
        {others.length > 0 && (
          <dl className="iv-kv par-aid-id__others">
            {others.map((o) => (
              <Fragment key={o.label}>
                <dt>{o.label}</dt>
                <dd>{o.value}</dd>
              </Fragment>
            ))}
          </dl>
        )}
      </div>
    </AidPanel>
  )
}

/** For the tests: a face read merged into the drawer, and a reading as the drawer keeps it. */
export const aidIdentityMerge = { merged, readOf }
