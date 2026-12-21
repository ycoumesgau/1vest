'use client'

import { type Locale, type MessageKey, t } from '@1vest/i18n'
import { loadCommunes } from '@1vest/places'
import { saidFor } from '@1vest/portal/refusal'
import {
  BirthPlace,
  type BirthPlaceValue,
  Button,
  Check,
  ChoiceGroup,
  Combobox,
  type ComboEntry,
  type Commune,
  FieldGrid,
  FileDrop,
  FileRow,
  FillableInput,
  fill,
  JourneyShell,
  type JourneyStep,
  Mark,
  Note,
  ofName,
  SaveState,
  Select,
  StatusBanner,
  TextArea,
  TextField,
} from '@1vest/ui'
import NextLink from 'next/link'
import { useRouter } from 'next/navigation'
import {
  type ReactNode,
  type RefObject,
  useActionState,
  useCallback,
  useEffect,
  useRef,
  useState,
} from 'react'
import { type FileStepState, saveFileDraft } from '../app/(parcours)/clients/[id]/remplir/actions'
import { twoSided } from '../lib/file-blocks'
import { identityRead, placeText } from '../lib/file-read-values'
import { type MetStatement, meetingDay, readStatement, writeStatement } from '../lib/met-statement'
import { ACCEPTED_DOCUMENTS, MAX_DOCUMENT_BYTES } from '../lib/upload'
import { useStepReading } from './file-reading'
import { type FileDocument, useFileDocuments, useSubmitWithDocuments } from './use-file-documents'

type Action = (state: FileStepState, form: FormData) => Promise<FileStepState>

/** A back read with another number than the front's: another card (D2 v176, state 3). */
export function otherCard(back: string | null | undefined, front: string): 'other' | null {
  const plain = (v: string) => v.replace(/[^0-9a-z]/gi, '').toUpperCase()
  return back && plain(front) !== '' && plain(back) !== '' && plain(back) !== plain(front)
    ? 'other'
    : null
}

/**
 * What the frame of a step reads: the step's last answer, how « Continuer » sends its form,
 * whether it goes, the save line, how a change is saved, and the form itself.
 */
export type ShellState = {
  current: FileStepState
  go: (form: HTMLFormElement) => unknown
  busy: boolean
  save: 'saving' | 'saved' | 'error' | null
  savedAt?: string
  edited: (form: HTMLFormElement, now?: boolean) => void
  form: RefObject<HTMLFormElement | null>
}

/** The origins of a document received outside the application (#210, `DOCUMENT_SOURCES`). */
const DOCUMENT_SOURCES = ['meeting', 'email', 'post', 'client_upload'] as const

const say = (key: MessageKey, locale: Locale, values: Record<string, string> = {}) =>
  fill(t(key, locale), values)

/** A field's error from `core`'s code or the portal's, in the screen's words. */
export function fieldError(state: FileStepState, name: string, locale: Locale): string | undefined {
  const code = state?.fields?.[name]
  if (!code) return undefined
  const text = t(`partner.file.error.${code}` as MessageKey, locale) as string | undefined
  return text ?? t('partner.file.error.invalid', locale)
}

/** « Saisi par vous » under a field the adviser typed (D2 v119). */
export const typed = (locale: Locale) => (
  <Mark icon="edit" text={t('partner.file.mark.typed', locale)} />
)

/**
 * The frame of a step of PAR-24 (D2 v119): the rail of six steps, the on-behalf banner in the
 * body, « Reprendre plus tard » and « Continuer » in the foot. The step is a form: « Continuer »
 * saves its block, then opens the next step.
 */
export function FileShell({
  steps,
  railTitle,
  title,
  name,
  female,
  hidden,
  state,
  children,
  send,
  locale,
}: {
  steps: JourneyStep[]
  railTitle: string
  title: string
  name: string
  female: boolean
  /** The step's fixed values: the file, the holder, the step. */
  hidden: Record<string, string>
  state: ShellState
  children: ReactNode
  /** The last step's « Envoyer au client », with its icon, in place of « Continuer ». */
  send?: string
  locale: Locale
}) {
  const router = useRouter()
  const { current, go, busy, save, savedAt, edited, form } = state
  return (
    <form
      ref={form}
      className="par-file-form"
      onSubmit={(event) => {
        // Sent by `go`, outside React's form action, so the rows' bars move while bytes go.
        event.preventDefault()
        void go(event.currentTarget)
      }}
      // Saved as one types (investor PRD 1.3): a text when the focus leaves it, a choice at once.
      onBlur={(event) => {
        const target = event.target as unknown as HTMLInputElement
        if (
          target.name &&
          (target.type === 'text' ||
            target.tagName === 'TEXTAREA' ||
            target.type === 'tel' ||
            target.type === 'email')
        ) {
          edited(event.currentTarget)
        }
      }}
      onChange={(event) => {
        const target = event.target as unknown as HTMLInputElement
        if (target.type === 'radio' || target.type === 'checkbox' || target.tagName === 'SELECT') {
          edited(event.currentTarget, true)
        } else edited(event.currentTarget)
      }}
    >
      {Object.entries(hidden).map(([k, v]) => (
        <input key={k} type="hidden" name={k} value={v} />
      ))}
      <JourneyShell
        railTitle={railTitle}
        railLabel={t('partner.file.rail.label', locale)}
        steps={steps}
        title={title}
        // The last step is the sending: nothing to fill there (D0 v156).
        fields={send ? undefined : 'required'}
        heading="h1"
        linkAs={NextLink}
        later={{
          label: t('partner.file.later', locale),
          // What is typed is saved before leaving: nothing typed is lost (investor PRD 1.3).
          onClick: () => {
            if (form.current) edited(form.current, true)
            router.push('/clients')
          },
        }}
        save={save ? <SaveState state={save} time={savedAt} locale={locale} /> : undefined}
        next={{
          label: send ?? t('partner.file.continue', locale),
          type: 'submit',
          busy,
          icon: send ? 'send' : undefined,
        }}
        locale={locale}
      >
        <div className="iv-vstack par-file">
          <StatusBanner
            tone="info"
            icon="edit"
            title={say('partner.file.behalf.title', locale, { name, of: ofName(name, locale) })}
            wide
          >
            {t(female ? 'partner.file.behalf.body.f' : 'partner.file.behalf.body', locale)}
          </StatusBanner>
          {current?.error && (save !== 'error' || current.error !== 'failed') && (
            <StatusBanner tone="error" wide>
              {saidFor(current.error, t('partner.file.error', locale), locale)}
            </StatusBanner>
          )}
          {children}
        </div>
      </JourneyShell>
    </form>
  )
}

/** A document's error from the portal, the browser's send or `core`, in the screen's words. */
const documentError = (code: string, locale: Locale) =>
  // `core`'s refusal of the upload (`prepareFileDocument`), by its class (#897).
  code === 'closed'
    ? t('ui.refusal.changed', locale)
    : code === 'limit'
      ? t('ui.refusal.limit', locale)
      : ((t(`partner.file.doc.error.${code}` as MessageKey, locale) as string | undefined) ??
        t('partner.file.doc.error.unavailable', locale))

/** « Origine de la pièce » and « Date de réception » of a document received outside the app. */
export function DocumentMeta({
  name,
  source,
  receivedOn,
  state,
  locale,
}: {
  /** The prefix of the fields: `{name}.source`, `{name}.receivedOn`. */
  name: string
  source: string
  receivedOn: string
  state: FileStepState
  locale: Locale
}) {
  return (
    <FieldGrid>
      <Select
        label={t('partner.file.doc.source', locale)}
        name={`${name}.source`}
        defaultValue={source}
        options={DOCUMENT_SOURCES.map((s) => ({
          value: s,
          label: t(`partner.file.doc.source.${s}`, locale),
        }))}
        locale={locale}
      />
      <TextField
        label={t('partner.file.doc.received', locale)}
        name={`${name}.receivedOn`}
        inputMode="numeric"
        defaultValue={receivedOn}
        error={fieldError(state, `${name}.receivedOn`, locale)}
        locale={locale}
      />
    </FieldGrid>
  )
}

/**
 * The document a step rests on, deposited first (investor PRD 1.4): the file, sent from the
 * browser to `core` when the step is saved (#185), then its origin and its date of receipt.
 */
export function DocumentFirst({
  title,
  heading = 'h2',
  description,
  name,
  doc,
  existing,
  meta = true,
  source,
  receivedOn,
  state,
  read,
  children,
  label,
  drop,
  before,
  anchor,
  photo,
  onKeptRemoved,
  locale,
}: {
  /**
   * « Prendre en photo » beside « Choisir un fichier », first at 390 px with the phone's words
   * (D2 v176 `PAR-24-verso`, states 1, 5 and 7).
   */
  photo?: { title: string; hint: string }
  /** The piece already on the file taken away (« Retirer »). */
  onKeptRemoved?: () => void
  title: string
  /** The face the row shows, before what it says (« Recto · lu automatiquement », D2 v176). */
  label?: string
  /** The drop's own words, for a face (« Déposez le verso de la carte d'identité »). */
  drop?: { title: string; hint: string }
  /** Between the title and the file: a face refused, with why (D2 v176, state 3). */
  before?: ReactNode
  /** The section's id, for a link to it (« Déposer le verso »). */
  anchor?: string
  /**
   * The piece's reading (« Lecture de la pièce… », « 4 informations lues »), once it is filed;
   * `whole` when the message names the face itself (« Recto · carte nationale d'identité, lue
   * automatiquement »).
   */
  read?: { state?: 'reading'; message: string; whole?: boolean } | null
  /** An h3 for one of several documents (the host's three, D2 v120); none under a heading. */
  heading?: 'h2' | 'h3' | 'none'
  description?: string
  children?: ReactNode
  /** The form's name for the document and the prefix of its origin and date. */
  name: string
  doc: FileDocument
  existing: { title: string; depositedOn: string } | null
  /** Its own origin and date; the host's three share one, under the three (#210). */
  meta?: boolean
  source: string
  receivedOn: string
  state: FileStepState
  locale: Locale
}) {
  const [kept, setKept] = useState(existing)
  const camera = useRef<HTMLInputElement | null>(null)
  const code = doc.error ?? state?.fields?.[name]
  const error = code ? documentError(code, locale) : undefined
  const said = (message: string) =>
    label ? say('partner.file.doc.face', locale, { face: label, message }) : message
  return (
    <section className="iv-vstack par-file__section" aria-label={title} id={anchor}>
      {heading === 'h2' ? (
        <h2 className="iv-t-title-3">{title}</h2>
      ) : heading === 'h3' ? (
        <h3 className="iv-t-headline">{title}</h3>
      ) : null}
      {description && <p className="iv-t-footnote iv-muted">{description}</p>}
      {before}
      {doc.file ? (
        <FileRow
          name={doc.file.name}
          state={doc.sending ? 'sending' : error ? 'error' : (read?.state ?? 'ok')}
          progress={doc.progress}
          message={
            error ??
            (read?.whole
              ? read.message
              : said(read?.message ?? t('partner.file.doc.chosen', locale)))
          }
          onCancel={doc.cancel}
          onRemove={() => doc.take([])}
          onReplace={() => doc.take([])}
          locale={locale}
        />
      ) : kept ? (
        <FileRow
          name={kept.title}
          state="ok"
          message={said(say('partner.file.doc.deposited', locale, { date: kept.depositedOn }))}
          onRemove={() => {
            setKept(null)
            onKeptRemoved?.()
          }}
          locale={locale}
        />
      ) : (
        <FileDrop
          title={
            photo ? (
              <>
                <span className="par-file__wide">
                  {drop?.title ?? t('partner.file.doc.drop', locale)}
                </span>
                <span className="par-file__narrow">{photo.title}</span>
              </>
            ) : (
              (drop?.title ?? t('partner.file.doc.drop', locale))
            )
          }
          overTitle={t('partner.file.doc.drop.over', locale)}
          hint={
            photo ? (
              <>
                <span className="par-file__wide">
                  {drop?.hint ?? t('partner.file.doc.hint', locale)}
                </span>
                <span className="par-file__narrow">{photo.hint}</span>
              </>
            ) : (
              (drop?.hint ?? t('partner.file.doc.hint', locale))
            )
          }
          accept={ACCEPTED_DOCUMENTS.join(',')}
          maxBytes={MAX_DOCUMENT_BYTES}
          onFiles={doc.take}
          phone={
            photo ? (
              <span className="par-file__photo">
                <Button
                  variant="secondary"
                  size="sm"
                  icon="camera"
                  onClick={() => camera.current?.click()}
                >
                  {t('partner.aid.id.photo', locale)}
                </Button>
                <input
                  ref={camera}
                  type="file"
                  className="iv-sr"
                  tabIndex={-1}
                  aria-hidden="true"
                  accept="image/*"
                  capture="environment"
                  onChange={(event) => {
                    const files = Array.from(event.target.files ?? [])
                    event.target.value = ''
                    if (files.length > 0) doc.take(files)
                  }}
                />
              </span>
            ) : undefined
          }
          locale={locale}
        />
      )}
      {kept && !doc.file && <input type="hidden" name={`${name}.kept`} value="1" />}
      {!doc.file && error && (
        <p className="iv-field__error" role="alert">
          {error}
        </p>
      )}
      {meta && (
        <DocumentMeta
          name={name}
          source={source}
          receivedOn={receivedOn}
          state={state}
          locale={locale}
        />
      )}
      {children}
    </section>
  )
}

/** A text's pause before it is saved, when the focus stays in it. */
const TYPING_PAUSE_MS = 1500

/**
 * The action of a step and its documents (#185), and its save as one types (investor PRD 1.3):
 * a change waits a short pause, then the form is written as it stands, one save at a time; a
 * document chosen is sent and filed at once. « Continuer » checks the step and goes on.
 */
export function useFileStep(
  action: Action,
  hidden: Record<string, string>,
  names: readonly string[],
) {
  const [checked, submit, busy] = useActionState(action, null)
  const docs = useFileDocuments(
    { holderId: hidden.holderId ?? '', investorFileId: hidden.fileId ?? '' },
    names,
  )
  const go = useSubmitWithDocuments(docs, checked, submit)
  const form = useRef<HTMLFormElement | null>(null)
  const [drafted, setDrafted] = useState<FileStepState>(null)
  const [save, setSave] = useState<ShellState['save']>(null)
  const [savedAt, setSavedAt] = useState<string>()
  const [latest, setLatest] = useState<'checked' | 'drafted'>('checked')
  const timer = useRef<ReturnType<typeof setTimeout> | null>(null)
  const running = useRef(false)
  const again = useRef(false)
  const { prepare, settle } = docs
  const run = useCallback(async () => {
    if (!form.current) return
    if (running.current) {
      again.current = true
      return
    }
    running.current = true
    setSave('saving')
    try {
      const data = await prepare(form.current)
      if (!data) {
        setSave('error')
        return
      }
      const answer = await saveFileDraft(null, data)
      settle(answer)
      setDrafted(answer)
      setLatest('drafted')
      if (answer?.saved) {
        setSavedAt(answer.saved)
        setSave('saved')
      } else setSave('error')
    } catch {
      setSave('error')
    } finally {
      running.current = false
      if (again.current) {
        again.current = false
        void run()
      }
    }
  }, [prepare, settle])
  const edited = useCallback(
    (_: HTMLFormElement, now = false) => {
      if (timer.current) clearTimeout(timer.current)
      timer.current = setTimeout(() => void run(), now ? 0 : TYPING_PAUSE_MS)
    },
    [run],
  )
  // A document chosen is sent and filed at once.
  const chosen = Object.values(docs.files)
    .map((f) => (f ? `${f.name}:${f.size}:${f.lastModified}` : ''))
    .join('|')
  // Once per document chosen: `edited` changes with each drawing (its `prepare` does), and a
  // save draws the page again, so an effect on it saved for ever, and held a link of the rail
  // (J2, the replay of 8 December after #1019).
  const edit = useRef(edited)
  edit.current = edited
  useEffect(() => {
    if (chosen.replace(/\|/g, '') && form.current) edit.current(form.current, true)
  }, [chosen])
  useEffect(() => {
    if (checked) setLatest('checked')
  }, [checked])
  useEffect(
    () => () => {
      if (timer.current) clearTimeout(timer.current)
    },
    [],
  )
  const current = latest === 'drafted' ? drafted : checked
  const shell: ShellState = {
    current,
    go,
    busy: busy || docs.sending,
    save,
    savedAt,
    edited,
    form,
  }
  return { current, docs, shell }
}

/** The fields of step 1 a reading of the identity piece can fill (#933). */
type IdKey =
  | 'docType'
  | 'docNumber'
  | 'docCountry'
  | 'issuedOn'
  | 'expiresOn'
  | 'civility'
  | 'lastName'
  | 'birthName'
  | 'firstNames'
  | 'birthDate'
  | 'birthPlace'
  | 'nationality'

export type IdentityValues = {
  docType: string
  docNumber: string
  docCountry: string | null
  issuedOn: string
  expiresOn: string
  civility: string
  lastName: string
  birthName: string
  firstNames: string
  birthDate: string
  birthPlace: BirthPlaceValue
  nationality: string | null
  otherNationality: string | null
  met: boolean
  metOn: string
  note: string
}

/**
 * The front's row once read, as D2 v176 words it: « Recto · carte nationale d'identité, lue
 * automatiquement », « Page avec la photo · passeport, lu automatiquement », « Recto et verso »;
 * once a back is held or refused beside it, « Recto · lu automatiquement ».
 */
export function frontReadKey(r: {
  both: boolean
  twoSides: boolean
  typeRead: boolean
  kind: 'identity_card' | 'residence_permit'
  backSeen?: boolean
}): MessageKey {
  if (r.both) return 'partner.aid.id.read.both'
  if (!r.twoSides) return 'partner.aid.id.read.single'
  return r.typeRead && !r.backSeen
    ? `partner.aid.id.read.front.${r.kind}`
    : 'partner.aid.id.read.front'
}

/**
 * Step 1 « Identité » (D2 v119, PAR-24): the identity document first, its origin and date; the
 * fields read on it (D2 v107, « Lu sur la pièce d'identité », #933), else typed, « Saisi par vous »;
 * the birth place
 * by country then commune; « J'ai rencontré le client » made by the adviser personally, dated;
 * « Note pour 1vest », with dictation.
 */
export function IdentityStep({
  action,
  steps,
  railTitle,
  name,
  female,
  hidden,
  initial,
  document,
  back = null,
  sameFile = false,
  countries,
  nationalities,
  adviser,
  adviserId,
  locale,
}: {
  action: Action
  steps: JourneyStep[]
  railTitle: string
  name: string
  female: boolean
  hidden: Record<string, string>
  initial: IdentityValues
  document: { title: string; depositedOn: string; source: string; receivedOn: string } | null
  /** The back of a card or a residence permit the block names (D2 v176 `PAR-24-verso`). */
  back?: { title: string; depositedOn: string; source: string; receivedOn: string } | null
  /** The block names one file as both faces. */
  sameFile?: boolean
  countries: ComboEntry[]
  nationalities: ComboEntry[]
  /** The adviser signed in, who makes the statement personally (« Julien Abadie »). */
  adviser: string
  adviserId: string
  /** Their user id: the statement typed is kept under it, never under a name two may share. */
  locale: Locale
}) {
  const { current, docs, shell } = useFileStep(action, hidden, ['document', 'back'])
  const frontDoc = docs.of('document')
  const backDoc = docs.of('back')
  // D2 v176 `PAR-24-verso`: the kind chosen by the adviser, else the one read or saved.
  const [chosenType, setChosenType] = useState<string | null>(null)
  // The saved back let go once a passport is chosen: its save clears it, so a card chosen again
  // asks a back anew (#1197).
  const [backDropped, setBackDropped] = useState(false)
  // One file read as both faces: it fills both places, and no « Verso » is shown.
  const [same, setSame] = useState<'saved' | 'read' | null>(sameFile ? 'saved' : null)
  // Another front, or none: what said both faces no longer holds, until its reading says so.
  const frontFile = frontDoc.file
  const lastFront = useRef(frontFile)
  useEffect(() => {
    if (lastFront.current !== frontFile) setSame(null)
    lastFront.current = frontFile
  }, [frontFile])
  // A back that shows the front again, or another card's: not kept, and why (state 3); it goes
  // at the next drop.
  const [refused, setRefused] = useState<{ name: string; why: 'front' | 'other' } | null>(null)
  const backFile = backDoc.file
  useEffect(() => {
    if (backFile) setRefused(null)
  }, [backFile])
  // Saved once the back refused is let go: a save asked in the same turn would still name it.
  const resave = useRef(shell.edited)
  resave.current = shell.edited
  useEffect(() => {
    if (refused && shell.form.current) resave.current(shell.form.current, true)
  }, [refused, shell.form])
  const formValue = (field: string) => {
    const el = shell.form.current?.elements.namedItem(field)
    return el && 'value' in el ? String(el.value) : ''
  }
  // The communes (about a megabyte) come in their own chunk, once the step is shown.
  const [communes, setCommunes] = useState<readonly Commune[]>([])
  useEffect(() => {
    let live = true
    void loadCommunes().then((all) => {
      if (live) setCommunes(all)
    })
    return () => {
      live = false
    }
  }, [])
  const [docCountry, setDocCountry] = useState(initial.docCountry)
  const [birthPlace, setBirthPlace] = useState(initial.birthPlace)
  // The guide's example (DL-08): the place as the form posts it.
  const fillPlace = (value: string) => {
    try {
      const v = JSON.parse(value) as Partial<BirthPlaceValue>
      setBirthPlace({
        country: typeof v.country === 'string' ? v.country : null,
        commune: typeof v.commune === 'string' ? v.commune : null,
        department: typeof v.department === 'string' ? v.department : null,
        city: typeof v.city === 'string' ? v.city : '',
      })
    } catch {
      // Not a place: the field stays as it is.
    }
  }
  const [nationality, setNationality] = useState(initial.nationality)
  const [other, setOther] = useState(initial.otherNationality !== null)
  const [otherNationality, setOtherNationality] = useState(initial.otherNationality)
  const f = female ? '.f' : ''
  const err = (field: string) => fieldError(current, field, locale)
  // The piece read once filed (#933): each value read fills its field, the adviser checks it.
  const reading = useStepReading<IdKey>({
    fileId: hidden.fileId ?? '',
    piece: 'identity',
    documentId: current?.filed?.document ?? null,
    toValues: (r) => identityRead(r, communes),
    controlled: {
      docCountry: (v) => setDocCountry(v || null),
      nationality: (v) => setNationality(v || null),
      birthPlace: (v) => fillPlace(v),
    },
    // Not given yet: the list's first kind, the civility and names of the client's record (the
    // piece proves them), an empty birth place.
    open: {
      docType: 'identity_card',
      civility: initial.civility,
      lastName: initial.lastName,
      firstNames: initial.firstNames,
      birthPlace: placeText({}),
    },
    accept: ({ values, sides }) => {
      setSame(sides === 'both' && (!values.type || twoSided(values.type)) ? 'read' : null)
      return true
    },
    shell,
    locale,
  })
  // The back is read too: it gives the days a card carries on its back (D2 v176, state 2), and
  // is refused when it shows the front again or another card (state 3).
  const backReading = useStepReading<IdKey>({
    fileId: hidden.fileId ?? '',
    piece: 'identity',
    documentId: current?.filed?.back ?? null,
    toValues: (r) => {
      const all = identityRead(r, communes)
      return {
        ...(all.issuedOn ? { issuedOn: all.issuedOn } : {}),
        ...(all.expiresOn ? { expiresOn: all.expiresOn } : {}),
      }
    },
    accept: ({ values, sides }) => {
      const why = sides === 'front' ? 'front' : otherCard(values.number, formValue('docNumber'))
      if (!why) return true
      setRefused({ name: backDoc.file?.name ?? '', why })
      backDoc.take([])
      return false
    },
    shell,
    locale,
  })
  const docType = chosenType ?? reading.valueOf('docType', initial.docType)
  const twoSides = docType === '' || twoSided(docType)
  // « Verso » once the kind is known: read on the front, chosen by the adviser, or saved; and
  // where « Continuer » found it missing (D2 v176, rule « Quand »).
  const typeRead = reading.wasRead('docType')
  const known =
    chosenType !== null ||
    typeRead ||
    (document !== null && initial.docType !== '') ||
    current?.fields?.back === 'missing'
  const both = same !== null && twoSides
  const showBack = twoSides && !both && known
  const frontIn = frontDoc.file !== null || document !== null
  const keptBack = backDropped ? null : back
  const backIn = backDoc.file !== null || keptBack !== null
  const backDue = showBack && frontIn && !backIn
  const sideKind = docType === 'residence_permit' ? 'residence_permit' : 'identity_card'
  // The rows as D2 v176 words them: the face, the kind read, « lu automatiquement ».
  const done = (r: typeof reading) => r.phase === 'done' && !r.unread && r.count > 0
  const frontRow = done(reading)
    ? {
        whole: true,
        message: t(
          frontReadKey({
            both,
            twoSides,
            typeRead,
            kind: sideKind,
            backSeen: backIn || refused !== null,
          }),
          locale,
        ),
      }
    : reading.row()
  const backRow =
    backReading.phase === 'reading'
      ? { state: 'reading' as const, message: t('partner.file.id.back.reading', locale) }
      : done(backReading)
        ? { whole: true, message: t('partner.aid.id.read.back', locale) }
        : backReading.row()
  const text = (field: IdKey & keyof IdentityValues, label: MessageKey, extra: object = {}) => {
    // The days a card carries on its back are read on either face.
    const onBack = field === 'issuedOn' || field === 'expiresOn'
    const front = reading.valueOf(field, initial[field] as string)
    const later =
      onBack && backDue && front === '' ? (
        <span className="iv-t-footnote iv-muted">{t('partner.file.id.back.later', locale)}</span>
      ) : (
        typed(locale)
      )
    return (
      <TextField
        key={onBack ? `${reading.keyOf(field)}~${backReading.keyOf(field)}` : reading.keyOf(field)}
        label={t(label, locale)}
        name={field}
        defaultValue={onBack ? backReading.valueOf(field, front) : front}
        onChange={(event) => {
          reading.touch(field, event.currentTarget.value)
          if (onBack) backReading.touch(field, event.currentTarget.value)
        }}
        help={
          onBack ? backReading.mark(field, reading.mark(field, later)) : reading.mark(field, later)
        }
        error={err(field)}
        locale={locale}
        {...extra}
      />
    )
  }
  return (
    <FileShell
      steps={steps}
      railTitle={railTitle}
      title={t('partner.file.step.identity', locale)}
      name={name}
      female={female}
      hidden={hidden}
      state={shell}
      locale={locale}
    >
      {current?.fields?.back === 'missing' && (
        <StatusBanner tone="error" title={t('partner.file.id.back.missing', locale)} wide>
          <a className="iv-link" href="#par-file-back">
            {t('partner.file.id.back.missing.link', locale)}
          </a>
        </StatusBanner>
      )}
      <section className="iv-vstack par-file__section" aria-labelledby="par-file-piece">
        <h2 id="par-file-piece" className="iv-t-title-3">
          {t('partner.file.id.document', locale)}
        </h2>
        <DocumentFirst
          title={t(
            both
              ? 'partner.file.id.side.both'
              : twoSides
                ? 'partner.file.id.side.front'
                : 'partner.file.id.side.page',
            locale,
          )}
          heading="h3"
          label={t(
            both
              ? 'partner.file.id.side.both'
              : twoSides
                ? 'partner.file.id.side.front'
                : 'partner.file.id.side.page',
            locale,
          )}
          name="document"
          doc={frontDoc}
          existing={document}
          meta={false}
          source={document?.source ?? 'meeting'}
          receivedOn={document?.receivedOn ?? ''}
          state={current}
          read={frontRow}
          onKeptRemoved={() => setSame(null)}
          locale={locale}
        />
        {both && <input type="hidden" name="back.same" value="1" />}
        {showBack && (
          <DocumentFirst
            title={t('partner.file.id.side.back', locale)}
            heading="h3"
            label={t('partner.file.id.side.back', locale)}
            anchor="par-file-back"
            name="back"
            doc={backDoc}
            existing={keptBack}
            meta={false}
            source={keptBack?.source ?? 'meeting'}
            receivedOn={keptBack?.receivedOn ?? ''}
            state={current}
            read={backRow}
            drop={{
              title: t(`partner.aid.id.drop.back.${sideKind}`, locale),
              hint: t('partner.aid.id.drop.back.hint', locale),
            }}
            photo={{
              title: t(`partner.aid.id.photo.back.${sideKind}`, locale),
              hint: t('partner.aid.id.photo.back.hint', locale),
            }}
            before={
              refused && !backDoc.file ? (
                <>
                  <FileRow
                    name={refused.name}
                    state="error"
                    message={t(
                      refused.why === 'front'
                        ? 'partner.file.id.back.front'
                        : 'partner.file.id.back.other',
                      locale,
                    )}
                    onRemove={() => setRefused(null)}
                    locale={locale}
                  />
                  {refused.why === 'front' && (
                    <StatusBanner
                      tone="warning"
                      title={t('partner.file.id.back.front.title', locale)}
                      wide
                    >
                      <span className="par-file__wide">
                        {t('partner.file.id.back.front.body', locale)}
                      </span>
                      <span className="par-file__narrow">
                        {t('partner.aid.id.again.back.note.phone', locale)}
                      </span>
                    </StatusBanner>
                  )}
                </>
              ) : undefined
            }
            locale={locale}
          />
        )}
        {backDue && !refused && typeRead && chosenType === null && (
          <Note icon="info">{t(`partner.file.id.back.due.${sideKind}`, locale)}</Note>
        )}
        <DocumentMeta
          name="document"
          source={document?.source ?? 'meeting'}
          receivedOn={document?.receivedOn ?? ''}
          state={current}
          locale={locale}
        />
      </section>
      <section className="iv-vstack par-file__section" aria-labelledby="par-file-id">
        <h2 id="par-file-id" className="iv-t-title-3">
          {t('partner.file.id.read', locale)}
        </h2>
        {reading.note(<Note icon="edit">{t('partner.file.typed.note', locale)}</Note>)}
        <FieldGrid>
          <Select
            key={reading.keyOf('docType')}
            label={t('partner.file.id.type', locale)}
            name="docType"
            defaultValue={reading.valueOf('docType', initial.docType)}
            onChange={(event) => {
              const kind = event.currentTarget.value
              reading.touch('docType', kind)
              setChosenType(kind)
              // A passport has no back: the one dropped goes (D2 v176, state 4).
              if (!twoSided(kind)) {
                backDoc.take([])
                setRefused(null)
                setSame(null)
                setBackDropped(true)
              }
            }}
            options={(['identity_card', 'passport', 'residence_permit'] as const).map((k) => ({
              value: k,
              label: t(`partner.file.id.type.${k}`, locale),
            }))}
            help={reading.mark('docType', typed(locale))}
            locale={locale}
          />
          {chosenType && twoSided(chosenType) && showBack && !backIn && (
            <div className="iv-fieldgrid__wide">
              <Note icon="info">{t(`partner.file.id.back.corrected.${sideKind}`, locale)}</Note>
            </div>
          )}
          {text('docNumber', 'partner.file.id.number')}
          <Combobox
            label={t('partner.file.id.country', locale)}
            entries={countries}
            first={['FR']}
            value={docCountry}
            onChange={(v) => {
              setDocCountry(v)
              reading.touch('docCountry', v ?? '')
            }}
            name="docCountry"
            help={reading.mark('docCountry', typed(locale))}
            error={err('docCountry')}
            locale={locale}
          />
          {text('issuedOn', 'partner.file.id.issued', { inputMode: 'numeric' })}
          {text('expiresOn', 'partner.file.id.expires', { inputMode: 'numeric' })}
        </FieldGrid>
        <FieldGrid>
          <Select
            key={reading.keyOf('civility')}
            label={t('partner.file.id.civility', locale)}
            name="civility"
            defaultValue={reading.valueOf('civility', initial.civility)}
            onChange={(event) => reading.touch('civility', event.currentTarget.value)}
            options={[
              { value: 'M.', label: t('partner.new.civility.mr', locale) },
              { value: 'Mme', label: t('partner.new.civility.mrs', locale) },
            ]}
            help={reading.mark('civility', typed(locale))}
            locale={locale}
          />
          {text('lastName', 'partner.file.id.last_name')}
          {text('birthName', 'partner.file.id.birth_name')}
          {text('firstNames', 'partner.file.id.first_names')}
          {text('birthDate', 'partner.file.id.birth_date', { inputMode: 'numeric' })}
          <BirthPlace
            countries={countries}
            communes={communes}
            value={birthPlace}
            onChange={(v) => {
              setBirthPlace(v)
              reading.touch('birthPlace', placeText(v))
            }}
            errors={{
              country: err('birthCountry'),
              commune: err('birthCommune'),
              city: err('birthPlace'),
            }}
            locale={locale}
          />
          {reading.mark('birthPlace', null) && (
            <p className="iv-field__help iv-fieldgrid__wide">{reading.mark('birthPlace', null)}</p>
          )}
          <FillableInput
            onFill={fillPlace}
            type="hidden"
            name="birthPlace"
            value={JSON.stringify(birthPlace)}
          />
          <input
            type="hidden"
            name="birthCommuneName"
            value={communes.find((c) => c.code === birthPlace.commune)?.name ?? ''}
          />
          <Combobox
            label={t('partner.file.id.nationality', locale)}
            entries={nationalities}
            first={['FR']}
            value={nationality}
            onChange={(v) => {
              setNationality(v)
              reading.touch('nationality', v ?? '')
            }}
            name="nationality"
            help={reading.mark('nationality', typed(locale))}
            error={err('nationality')}
            locale={locale}
          />
        </FieldGrid>
        <ChoiceGroup legend={t(`partner.file.id.other${f}` as MessageKey, locale)}>
          <div className="iv-hstack par-file__inline">
            <Check
              type="radio"
              name="hasOther"
              value="yes"
              checked={other}
              onChange={() => setOther(true)}
              label={t('partner.file.yes', locale)}
            />
            <Check
              type="radio"
              name="hasOther"
              value="no"
              checked={!other}
              onChange={() => setOther(false)}
              label={t('partner.file.no', locale)}
            />
          </div>
        </ChoiceGroup>
        {other && (
          <Combobox
            label={t('partner.file.id.other_nationality', locale)}
            entries={nationalities}
            value={otherNationality}
            onChange={setOtherNationality}
            name="otherNationality"
            help={typed(locale)}
            error={err('otherNationality')}
            locale={locale}
          />
        )}
      </section>
      <MeetingStatement
        fileId={hidden.fileId ?? ''}
        adviser={adviser}
        adviserId={adviserId}
        female={female}
        locale={locale}
      />
    </FileShell>
  )
}

/**
 * « Rencontre avec le client » and « Note pour 1vest » (D2 v119, step 1): the statement made by
 * the adviser personally, with the meeting's day, and a note compliance alone reads. Neither has a
 * place on the file before the sending: they are kept in this tab (`lib/met-statement`) and go
 * with « Envoyer au client ». The inputs carry no name, so the step's own save never sees them.
 */
/** What `core` keeps of « Note pour 1vest » (`files/sending.ts`). */
const NOTE_MAX = 2000

function MeetingStatement({
  fileId,
  adviser,
  adviserId,
  female,
  locale,
}: {
  fileId: string
  adviser: string
  adviserId: string
  female: boolean
  locale: Locale
}) {
  const [value, setValue] = useState<MetStatement>({ stated: false, on: '', note: '' })
  const [touched, setTouched] = useState(false)
  useEffect(() => setValue(readStatement(fileId, adviserId)), [fileId, adviserId])
  const change = (next: Partial<MetStatement>) => {
    setValue((all) => {
      const merged = { ...all, ...next }
      writeStatement(fileId, adviserId, merged)
      return merged
    })
  }
  const f = female ? '.f' : ''
  const day = meetingDay(value)
  const dayError =
    touched && day && 'error' in day
      ? t(
          `partner.file.error.${day.error === 'invalid' ? 'date' : day.error}` as MessageKey,
          locale,
        )
      : undefined
  return (
    <>
      <section className="iv-box iv-vstack par-file__met" aria-labelledby="par-file-met">
        <h2 id="par-file-met" className="iv-box__title">
          {t(`partner.file.met.title${f}` as MessageKey, locale)}
        </h2>
        <Check
          checked={value.stated}
          onChange={(event) => change({ stated: event.target.checked })}
          label={t(`partner.file.met.check${f}` as MessageKey, locale)}
          description={fill(t('partner.file.met.small', locale), { name: adviser })}
        />
        {value.stated && (
          <TextField
            label={t('partner.file.met.date', locale)}
            inputMode="numeric"
            value={value.on}
            onChange={(event) => change({ on: event.target.value })}
            onBlur={() => setTouched(true)}
            error={dayError}
            className="par-file__met-date"
            locale={locale}
          />
        )}
        <Note>{t(`partner.file.met.note${f}` as MessageKey, locale)}</Note>
      </section>
      <TextArea
        label={t('partner.file.note', locale)}
        optional
        rows={3}
        maxLength={NOTE_MAX}
        value={value.note}
        onChange={(note) => change({ note })}
        placeholder={t('partner.file.note.placeholder', locale)}
        className="par-file__note"
        locale={locale}
      />
    </>
  )
}
