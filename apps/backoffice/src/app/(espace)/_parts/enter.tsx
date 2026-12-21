'use client'

import { inCountry, type Locale, pluralCountry, theCountry } from '@1vest/i18n'
import { sendToCore } from '@1vest/portal/upload'
import {
  Button,
  Check,
  Combobox,
  Dialog,
  FileDrop,
  FileRow,
  Icon,
  PhoneField,
  Proposal,
  SegmentedControl,
  Select,
  StatusBanner,
  TextArea,
  TextField,
  Toast,
  Toasts,
} from '@1vest/ui'
import { useRouter } from 'next/navigation'
import { startTransition, useActionState, useMemo, useRef, useState } from 'react'
import {
  addressText,
  type EntryForm,
  FIRST_COUNTRY,
  MAX_RESIDENCES,
  NO_TIN_REASONS,
  prefilled,
  type READ_COUNTS,
  type Reading,
  type Residence,
  readCount,
  type Source,
  sourcesOf,
  TYPED_KEYS,
  type Typed,
  type TypedKey,
} from '../../../lib/enter'
import {
  type BankTyped,
  bankStart,
  type IdentityTyped,
  identityStart,
  TWO_SIDES,
} from '../../../lib/enter-identity'
import { proposedTitle } from '../../../lib/enter-piece'
import { proofAge, proofAtAddress, proofNotes, proofSentence } from '../../../lib/enter-proof'
import {
  contentsShown,
  filledBank,
  filledIdentity,
  filledOrigins,
  filledResidences,
  filledTyped,
  type Held,
  proofRead,
  proposalOf,
  proposedSlice,
  type ReadWords,
  readSentence,
  readTitle,
  readValues,
} from '../../../lib/enter-reading'
import { addedOf, bothSides, onOtherSide, type Side, sideMissing } from '../../../lib/enter-sides'
import { typedDay, parisDay as typedToDay } from '../../../lib/paper'
import {
  enterAction,
  fileReceived,
  prepareReceived,
  readReceived,
  removeReceived,
} from '../enter-actions'
import { BankFields, type BankWords, IdentityFields, type IdentityWords } from './enter-identity'
import { ProofFields, type ProofFieldWords } from './enter-proof'

/** The largest piece D3 draws (« 10 Mo au plus »). */
const MAX_BYTES = 10 * 1024 * 1024
const ACCEPT = 'application/pdf,image/jpeg,image/png,image/heic,image/heif,.heic,.heif'

/** An entry the dialog offers, as the page words it. */
export type EnterChoice = {
  key: string
  /** The fields its form holds. */
  form: EntryForm
  label: string
  /** « Nouvelle adresse de résidence ». */
  legend: string
  /** « Adresse du dossier aujourd'hui : … ». */
  today: string
  /** Whether the piece is read for it (D3 v137 draws its « Lu … »). */
  read: boolean
  /** A line under the fields: the tax self-certification signed again. */
  after?: string
  /** The note atop the buttons: what follows the save, for this entry (D3 v130). */
  note: string
  /** The block's current answers the form starts from (the situation, the bands, the origin). */
  start: Partial<Typed>
  origins: string[]
  /** « Aujourd'hui : … » under each band, or « inchangé » once the value is the file's. */
  bandsToday?: Record<string, { code: string; other: string; same: string }>
  /** A note under the fields (D3 v128: « Six tranches par question… »). */
  hint?: string
  /** The file's countries of tax residence, which the tax entry starts from (D3 v132). */
  residences?: Residence[]
  /** The country of the holder's tax address, for the warning of another country (rule 8). */
  taxCountry?: string | null
  /** The identity entry's start: the person as the file holds her, the piece's fields empty. */
  identity?: IdentityTyped
  /** Under « Civilité »: unchanged, or what the file holds (D3 v132 `-identite`). */
  person?: { same: string; other: string }
  /** « Le dossier garde aussi : … », a third nationality the file holds. */
  third?: string
  /**
   * The residence's proof of address (D3 v137 `-justificatif`): « Justificatif du dossier
   * aujourd'hui : … », and the note atop the buttons once a proof goes with the address.
   */
  proof?: { today?: string; note: string }
  /**
   * « Une pièce reçue, sans champ » (D3 v136 `-piece`): « Titre dans ses documents », proposed
   * from the file's name without the holder's (`names`) as `titled` (« {{words}} du {{date}} »),
   * and « Classer la pièce ».
   */
  piece?: {
    names: string[]
    label: string
    help: string
    titled: string
    submit: string
    filed: Record<'one' | 'many', string>
  }
}

/** The tax entry's words (D3 v132 `BO-21-saisir-fiscal`, `-fiscal-pays`). */
export type TaxWords = {
  /** « Premier pays » … « Cinquième pays ». */
  ranks: string[]
  remove: string
  country: string
  tin: string
  has: string
  none: string
  /** With `{{in}}`: « Numéro fiscal en France ». */
  tinIn: string
  tinFrance: string
  reason: string
  reasons: Record<(typeof NO_TIN_REASONS)[number], string>
  detail: string
  add: string
  /** With `{{count}}`. */
  count: string
  /** With `{{country}}`. */
  elsewhere: string
  /** With `{{country}}`, a country named in the plural (« les Pays-Bas »). */
  elsewherePlural: string
  /** With `{{here}}`, `{{there}}`. */
  elsewhereText: string
}

type Option = { value: string; label: string }

/** INV-43's lists, as BO-94 holds them and the page words them. */
export type EnterLists = {
  statuses: Option[]
  sectors: Option[]
  bands: { field: string; label: string; options: Option[] }[]
  origins: Option[]
  /** The statuses with no sector. */
  noSector: readonly string[]
}

/** The sources that come with a piece; a call comes with none. */
type Sent = 'email' | 'post'

/** The piece received, from its drop to its filing and its reading. */
type Piece =
  | { phase: 'sending'; name: string; pct: number; stop: AbortController }
  | { phase: 'filing'; name: string }
  | { phase: 'reading'; name: string; documentId: string }
  | {
      phase: 'filed'
      name: string
      documentId: string
      /** How many pages `core` counted when it filed the piece, when it could (#385). */
      pages?: number | null
      reading: { state: 'read'; reading: Reading } | { state: 'empty' | 'unavailable' | 'none' }
      /** The entry the piece was read for: a reading fills that entry's fields only. */
      readFor: string
      /**
       * What the reading filled, when it did: the entry's fields then (`slice`), how many values
       * read they hold, and whether they hold every one (a value typed before was kept).
       */
      proposed?: { slice: string; n: number; agreed: boolean }
    }
  | { phase: 'error'; name: string; message: string }

/**
 * A card's other side, dropped as its own piece once the first was read on one side. `of` is the
 * first piece it joins, `token` this drop: a step that ends after the first piece was removed, or
 * after another drop, is not this side's any more.
 */
type OtherSide = { of: string; token: object; name: string } & (
  | { phase: 'sending'; pct: number; stop: AbortController }
  | { phase: 'filing' | 'reading' }
  | {
      phase: 'filed'
      documentId: string
      side: Side
      /**
       * Read and joined to the first side's reading (frames.md 1), or why not: its reading was
       * unavailable (frames.md 2), read nothing, or ended while another entry was chosen.
       */
      read: boolean
      unread?: 'unavailable' | 'empty' | 'elsewhere'
      /** The fields it filled, and those the first side gave, for each row's count. */
      added: number
      firstN: number | null
      /** What the join changed, to give it back when the side alone is removed. */
      undo?: {
        reading: Extract<Piece, { phase: 'filed' }>['reading']
        proposed: Extract<Piece, { phase: 'filed' }>['proposed']
        before: IdentityTyped
        after: IdentityTyped
      }
    }
  | { phase: 'error'; message: string }
  /** The same side again (D3 frames.md, `-identite-recto` 3): removed, the drop zone back. */
  | { phase: 'again'; kept: boolean }
)

type Words = {
  tax: TaxWords
  identity: IdentityWords
  bank: BankWords
  /** The identity piece's row: « Recto et verso » or « Page d'identité », filed by you. */
  filedSides: { one: string; two: string }
  phone: string
  profession: string
  sector: string
  company: string
  other: string
  title: string
  lead: string
  what: string
  whatHelp: string
  source: string
  sources: Record<Source, string>
  drop: Record<Sent, string>
  over: string
  hint: Record<Sent, string>
  /** « Au téléphone avec »: the holder, and her adviser when an adviser follows the order. */
  callee: string
  callees: { client: string; adviser?: string }
  calledOn: string
  calledAt: string
  calledAtPlaceholder: string
  /** « Sans pièce : la saisie s'appuie sur l'appel… ». */
  call: string
  read: Record<(typeof READ_COUNTS)[number], string>
  /** « {{n}} pages : {{parts}}. {{read}} » (D3 v138 `-justificatif-etats`), and each part's words. */
  contents: Record<'many' | 'one' | 'none', string>
  parts: Record<string, string>
  proof: ProofFieldWords
  filed: string
  filing: string
  view: string
  fileError: Record<'daily_cap' | 'content' | 'failed' | 'removed', string>
  readTitle: Record<Sent | 'piece' | 'front' | 'back' | 'rib' | 'notice', string>
  /** « 1 information lue … », « {{n}} informations lues … » (D3 v137). */
  readN: Record<'one' | 'many', string>
  /** « {{sides}}, {{read}} »: « Recto et verso, 12 informations lues… » (D3 v137 `-identite`). */
  readSides: string
  sides: Record<'one' | 'two' | Side, string>
  /** A card or a permit received on one side (D3 v137 `-identite-recto`), by `{side}.{type}`. */
  side: {
    missing: Record<string, string>
    text: Record<string, string>
    /** « Ouvrir une demande », when the person may open one on this order. */
    ask: { href: string; label: string } | null
    colon: string
    stop: string
    drop: Record<Side, string>
    hint: string
    pending: Record<Side, string>
    why: Record<string, string>
    /** « Recto », « Verso »: a row holding one side, beside the other's (frames.md 1). */
    face: Record<Side, string>
    /** « Verso. Déposé par vous », a side filed but not read (frames.md 2). */
    filed: Record<Side, string>
    /** « Au verso : saisissez-la en le regardant. », by the side and the field (frames.md 2). */
    unread: Record<Side, Record<string, string>>
    /** « Ce fichier montre encore le recto : déposez le verso. », by the side asked (frames.md 3). */
    again: Record<Side, string>
  }
  /** The words of « Lu dans … » for each entry but the address (D3 v137). */
  reads: ReadWords
  /** With `{{address}}`. */
  readAddress: string
  /** With `{{date}}`. */
  readSent: Record<Sent, string>
  readSource: string
  empty: string
  emptyText: string
  unavailable: string
  unavailableText: string
  line1: string
  line1Placeholder: string
  line2: string
  line2Placeholder: string
  postalCode: string
  city: string
  country: string
  help: Record<'drop' | 'reading' | 'hand' | 'call', string>
  received: string
  receivedPlaceholder: string
  reason: string
  reasonHelp: string
  why: string
  /** The same, for an entry taken from a piece only (« La pièce reçue est obligatoire … »). */
  whyPiece: string
  submit: string
  close: string
}

const fill = (text: string, values: Record<string, string>) =>
  text.replace(/\{\{(\w+)\}\}/g, (_, key: string) => values[key] ?? '')

/**
 * « Saisir pour le compte de » (D3 v127 `BO-21-saisir-depot`, `-lecture`, `-envoye`, `-echec`,
 * `-indispo`, `-liste`; v128 labels): what is entered, its source, the piece received (filed as
 * it came, then read for the entry, D3 v137), the new address, the day received and the reason.
 * The reading fills the empty fields, for the person to check. A refusal stays in the dialog with
 * what was typed and the piece filed; a save goes back to the page.
 */
export function EnterDialog({
  subscription,
  close,
  entries,
  first,
  countries,
  nationalities,
  choices,
  words: w,
  max,
  locale,
}: {
  subscription: string
  /** The page beneath, where « Fermer » and a save go back to. */
  close: string
  entries: EnterChoice[]
  first: string
  countries: { value: string; label: string }[]
  nationalities: { value: string; label: string; aliases?: string[] }[]
  choices: EnterLists
  words: Words
  /** The longest reason `core` keeps. */
  max: number
  locale: Locale
}) {
  const router = useRouter()
  const [state, action, pending] = useActionState(enterAction, null)
  const [entryKey, setEntryKey] = useState(first)
  const entry = entries.find((e) => e.key === entryKey) ?? entries[0]
  const [source, setSource] = useState<Source>('email')
  const [piece, setPiece] = useState<Piece | null>(null)
  const [other, setOther] = useState<OtherSide | null>(null)
  // The piece and its other side as they are now, for the steps of a drop that end later.
  const pieceNow = useRef(piece)
  pieceNow.current = piece
  const otherNow = useRef(other)
  otherNow.current = other
  // A side core would not remove stays filed, and the dialog says so under it.
  const [otherKept, setOtherKept] = useState(false)
  const [reason, setReason] = useState('')
  // « Titre dans ses documents » as the person typed it; untouched, the file name's proposal.
  const [title, setTitle] = useState<string | null>(null)
  // The fields of every entry, each starting from the file's answers where the entry changes a
  // set of them: an entry changed and changed back keeps what was typed.
  const typedAt = useMemo<Typed>(() => {
    const empty = Object.fromEntries(TYPED_KEYS.map((k) => [k, ''])) as Typed
    return Object.assign(
      empty,
      { country: FIRST_COUNTRY, callee: 'client' },
      ...entries.map((e) => e.start),
    )
  }, [entries])
  const [typed, setTyped] = useState<Typed>(typedAt)
  const originsAt = useMemo(
    () => entries.find((e) => e.form === 'origin')?.origins ?? [],
    [entries],
  )
  const [origins, setOrigins] = useState<string[]>(originsAt)
  // Every country of the file (D3 v132: « Tous les pays du dossier sont repris ici »), or one, in
  // the country of the tax address.
  const rowsAt = useMemo<Residence[]>(() => {
    const tax = entries.find((e) => e.form === 'tax')
    return tax?.residences?.length
      ? tax.residences
      : [{ country: tax?.taxCountry ?? FIRST_COUNTRY, mode: 'tin', tin: '', reason: '', other: '' }]
  }, [entries])
  const [rows, setRows] = useState<Residence[]>(rowsAt)
  const identityAt = entries.find((e) => e.form === 'identity')?.identity ?? identityStart(null)
  const [ident, setIdent] = useState<IdentityTyped>(identityAt)
  const [bank, setBank] = useState<BankTyped>(bankStart)
  const setRow = (at: number, change: Partial<Residence>) =>
    setRows((now) => now.map((row, i) => (i === at ? { ...row, ...change } : row)))
  const sent = useRef(null)
  // The entry chosen now, for a reading that ends after the person changed it.
  const chosen = useRef(entryKey)
  chosen.current = entryKey
  // The source and the fields now, for a reading that ends later: it fills from what is there then.
  const sourceNow = useRef(source)
  sourceNow.current = source
  const heldNow = useRef<Held>({ typed, origins, rows, ident, bank })
  heldNow.current = { typed, origins, rows, ident, bank }
  const set = (key: TypedKey) => (value: string) => setTyped((t) => ({ ...t, [key]: value }))
  const countryName = (iso2: string) => countries.find((c) => c.value === iso2)?.label ?? iso2
  // What « Lu dans … » names, in the page's words (D3 v137).
  const labels = {
    band: (field: string, code: string) =>
      choices.bands.find((b) => b.field === field)?.options.find((o) => o.value === code)?.label ??
      code,
    idType: (code: string) => w.identity.types[code as keyof typeof w.identity.types] ?? code,
    theCountry: (iso2: string) => theCountry(iso2, countryName(iso2), locale),
    inCountry: (iso2: string) => inCountry(iso2, countryName(iso2), locale),
    countryName,
    nationality: (iso2: string) => {
      const word = nationalities.find((x) => x.value === iso2)?.label ?? iso2
      // « française »; a country's name, where the list has no adjective, keeps its capitals.
      return locale === 'fr' && /^[\p{L}-]+$/u.test(word) ? word.toLowerCase() : word
    },
    time: (instant: string) => {
      const at = new Date(instant)
      return Number.isNaN(at.getTime())
        ? null
        : new Intl.DateTimeFormat(locale === 'fr' ? 'fr-FR' : 'en-GB', {
            hour: '2-digit',
            minute: '2-digit',
            timeZone: 'Europe/Paris',
          }).format(at)
    },
    civility: ident.civility,
  }
  const back = () => router.push(close, { scroll: false })

  const drop = async (files: File[]) => {
    const file = files[0]
    if (!file || !entry) return
    // A new piece starts with no other side: one still on its way drops itself (`mine`).
    const was = otherNow.current
    if (was?.phase === 'sending') was.stop.abort()
    setOther(null)
    if (was?.phase === 'filed') void removeReceived(subscription, was.documentId).catch(() => null)
    const stop = new AbortController()
    setPiece({ phase: 'sending', name: file.name, pct: 0, stop })
    const uploaded = await sendToCore(file, subscription, prepareReceived, sent, {
      progress: (pct) =>
        setPiece((p) => (p?.phase === 'sending' && p.stop === stop ? { ...p, pct } : p)),
      signal: stop.signal,
    })
    sent.current = null
    if ('error' in uploaded) {
      if (uploaded.error === 'cancelled') return setPiece(null)
      const code = uploaded.error === 'daily_cap' || uploaded.error === 'content'
      return setPiece({
        phase: 'error',
        name: file.name,
        message: w.fileError[code ? (uploaded.error as 'daily_cap' | 'content') : 'failed'],
      })
    }
    setPiece({ phase: 'filing', name: file.name })
    const filed = await fileReceived(subscription, { ...uploaded, source }).catch(() => ({
      error: 'failed',
    }))
    if ('error' in filed)
      return setPiece({ phase: 'error', name: file.name, message: w.fileError.failed })
    const { documentId, pages } = filed
    const readFor = entry.key
    if (!entry.read) {
      return setPiece({
        phase: 'filed',
        name: file.name,
        documentId,
        pages,
        reading: { state: 'none' },
        readFor,
      })
    }
    // Filed, the entry may be saved while the reading runs (D3 v127 `-lecture`).
    setPiece({ phase: 'reading', name: file.name, documentId })
    const reading = await readReceived(subscription, documentId).catch(
      () => ({ state: 'unavailable' }) as const,
    )
    // A reading never fills another entry's fields, if the person changed it meanwhile, nor a
    // call's; it fills its own entry's empty or untouched fields (D3 v137), for the person to check.
    let proposed: { slice: string; n: number; agreed: boolean } | undefined
    const status = heldNow.current.typed.professionalStatus ?? ''
    if (
      reading.state === 'read' &&
      chosen.current === readFor &&
      source !== 'phone' &&
      sourceNow.current === source &&
      // Values for this entry, or an e-mail's day for « Reçu le » (D3 v127 `-envoye`).
      (readValues(readFor, reading.reading, choices.noSector, status) > 0 ||
        (source === 'email' && !!reading.reading.sentOn))
    ) {
      const r = reading.reading
      const fillOf = (now: Held): Held => ({
        typed:
          readFor === 'residence'
            ? prefilled(now.typed as Typed, r, source)
            : filledTyped(readFor, now.typed as Typed, r, source, entry.start, choices.noSector),
        origins: readFor === 'origin' ? filledOrigins(now.origins, r) : now.origins,
        rows:
          readFor === 'tax'
            ? filledResidences(now.rows as Residence[], r, MAX_RESIDENCES, rowsAt)
            : now.rows,
        ident: readFor === 'identity' ? filledIdentity(now.ident, r, identityAt) : now.ident,
        bank: readFor === 'bank' ? filledBank(now.bank, r) : now.bank,
      })
      const next = fillOf(heldNow.current)
      setTyped(next.typed as Typed)
      setOrigins([...next.origins])
      setRows(next.rows as Residence[])
      setIdent(next.ident)
      setBank(next.bank)
      // The same reading on the file's answers: what it proposed, field by field.
      const fromFile = fillOf({
        typed: typedAt,
        origins: originsAt,
        rows: rowsAt,
        ident: identityAt,
        bank: bankStart(),
      })
      proposed = proposalOf(readFor, r, next, choices.noSector, fromFile)
    }
    // Removed while it was read: the reading is dropped.
    setPiece((p) =>
      p?.phase === 'reading' && p.documentId === documentId
        ? { phase: 'filed', name: file.name, documentId, pages, reading, readFor, proposed }
        : p,
    )
  }

  // D3 v137 `-identite-recto`: the side not received, dropped as its own piece by the same
  // channel, read, and its values added to the first side's where they are missing.
  const dropOther = async (files: File[], side: Side) => {
    const file = files[0]
    if (!file || piece?.phase !== 'filed') return
    const first = piece
    const of = first.documentId
    const token = {}
    const base = { of, token, name: file.name }
    // Still this side of the same first piece: neither removed nor dropped anew since.
    const mine = () =>
      otherNow.current?.token === token &&
      pieceNow.current?.phase === 'filed' &&
      pieceNow.current.documentId === of
    // The side now, for a step that reads it before the next render.
    const set = (next: OtherSide) => {
      if (!mine()) return
      otherNow.current = next
      setOther(next)
    }
    const stop = new AbortController()
    const sending: OtherSide = { ...base, phase: 'sending', pct: 0, stop }
    otherNow.current = sending
    setOther(sending)
    const uploaded = await sendToCore(file, subscription, prepareReceived, sent, {
      progress: (pct) =>
        setOther((p) => (p?.phase === 'sending' && p.token === token ? { ...p, pct } : p)),
      signal: stop.signal,
    })
    sent.current = null
    if ('error' in uploaded) {
      if (!mine()) return
      if (uploaded.error === 'cancelled') return setOther(null)
      const code = uploaded.error === 'daily_cap' || uploaded.error === 'content'
      return set({
        ...base,
        phase: 'error',
        message: w.fileError[code ? (uploaded.error as 'daily_cap' | 'content') : 'failed'],
      })
    }
    // Stale already: nothing is filed for a piece that is gone.
    if (!mine()) return
    set({ ...base, phase: 'filing' })
    const filed = await fileReceived(subscription, { ...uploaded, source }).catch(() => ({
      error: 'failed',
    }))
    if ('error' in filed) return set({ ...base, phase: 'error', message: w.fileError.failed })
    // Filed after its first piece was removed: it goes too, never held for another card.
    const drop = () => removeReceived(subscription, filed.documentId).catch(() => null)
    if (!mine()) return void drop()
    set({ ...base, phase: 'reading' })
    const reading = await readReceived(subscription, filed.documentId).catch(
      () => ({ state: 'unavailable' }) as const,
    )
    if (!mine()) return void drop()
    // The same side again, as core reads it: removed, and the side still asked.
    const seen = reading.state === 'read' ? reading.reading.identity?.sides : null
    // A file showing both sides, a scan of the whole card, is taken as the side asked.
    if (seen && seen !== side && seen !== 'both') {
      const done = await drop()
      return set({ ...base, phase: 'again', kept: !done?.ok })
    }
    const firstN = first.proposed?.n ?? null
    // Its values join the first side's, where the first gave none, for the person to check; a
    // reading that ends on another entry fills nothing behind the person.
    // Read, with a value of the piece: a back that read nothing is said as such.
    const back =
      reading.state === 'read' &&
      Object.entries(reading.reading.identity ?? {}).some(
        ([k, v]) => k !== 'sides' && k !== 'type' && v !== null && v !== undefined && v !== '',
      )
        ? reading.reading
        : null
    if (back && first.reading.state === 'read' && chosen.current === 'identity') {
      const { reading: r } = bothSides(first.reading.reading, back)
      const now = heldNow.current
      // Only what the back added fills a field: one the person cleared stays clear.
      const after = filledIdentity(now.ident, addedOf(first.reading.reading, back), identityAt)
      const added = (Object.keys(after) as (keyof IdentityTyped)[]).filter(
        (k) => after[k] !== now.ident[k],
      ).length
      setIdent(after)
      const fromFile = {
        typed: typedAt,
        origins: originsAt,
        rows: rowsAt,
        ident: filledIdentity(identityAt, r, identityAt),
        bank: bankStart(),
      }
      const proposed = first.proposed
        ? proposalOf('identity', r, { ...now, ident: after }, choices.noSector, fromFile)
        : undefined
      setPiece((p) =>
        p?.phase === 'filed' && p.documentId === of
          ? { ...p, reading: { state: 'read', reading: r }, proposed }
          : p,
      )
      const undo = {
        reading: first.reading,
        proposed: first.proposed,
        before: now.ident,
        after,
      }
      return set({
        ...base,
        phase: 'filed',
        documentId: filed.documentId,
        side,
        read: true,
        added,
        firstN,
        undo,
      })
    }
    set({
      ...base,
      phase: 'filed',
      documentId: filed.documentId,
      side,
      read: false,
      unread:
        reading.state === 'unavailable'
          ? 'unavailable'
          : reading.state === 'read' && back && chosen.current !== 'identity'
            ? 'elsewhere'
            : 'empty',
      added: 0,
      firstN,
    })
  }

  // The other side alone removed: the banner, the drop zone and the held save come back, and
  // the values it added go where the person did not change them.
  const removeOther = async () => {
    const o = otherNow.current
    if (o?.phase !== 'filed') return
    const done = await removeReceived(subscription, o.documentId).catch(() => ({ ok: false }))
    setOtherKept(!done.ok)
    if (!done.ok || otherNow.current?.token !== o.token) return
    const undo = o.undo
    if (undo) {
      setPiece((p) =>
        p?.phase === 'filed' && p.documentId === o.of
          ? { ...p, reading: undo.reading, proposed: undo.proposed }
          : p,
      )
      setIdent((now) => {
        const back = { ...now }
        for (const k of Object.keys(undo.after) as (keyof IdentityTyped)[])
          if (now[k] === undo.after[k] && undo.after[k] !== undo.before[k])
            Object.assign(back, { [k]: undo.before[k] })
        return back
      })
    }
    setOther(null)
  }

  // A piece `core` would not remove stays filed, and the dialog says so under it.
  const [kept, setKept] = useState(false)
  const remove = async (documentId: string) => {
    const done = await removeReceived(subscription, documentId).catch(() => ({ ok: false }))
    setKept(!done.ok)
    if (!done.ok) return
    setPiece(null)
    // A proof belongs to its piece, unlike an address: the next piece's reading fills it anew.
    setTyped((t) => ({ ...t, proofType: typedAt.proofType, proofDate: typedAt.proofDate }))
    // The other side goes with the piece it joined, as it is now (`set` keeps `otherNow` up to
    // date): one still on its way is stopped, and drops itself once filed (`mine`).
    const o = otherNow.current
    if (o?.phase === 'sending') o.stop.abort()
    setOther(null)
    setOtherKept(false)
    if (o?.phase === 'filed') await removeReceived(subscription, o.documentId).catch(() => null)
  }

  const call = source === 'phone'
  const documentId =
    !call && (piece?.phase === 'filed' || piece?.phase === 'reading') ? piece.documentId : ''
  // With an e-mail or a letter, the piece is filed first (D3 v127 `-depot`); a call has none.
  const held = !call && !documentId
  // The title proposed from the name of the piece filed (D3 v136 `-piece`), none before.
  const titleOf = (p: NonNullable<EnterChoice['piece']>) => {
    if (piece?.phase !== 'filed') return ''
    const { words, day } = proposedTitle(piece.name, p.names)
    return day ? fill(p.titled, { words, date: day }) : words
  }
  // Read for this entry, and with something for it: an address's own day counts for it alone.
  // Read for this entry, and its fields filled: a reading that ended on another entry fills none.
  const proposed =
    entry && piece?.phase === 'filed' && piece.readFor === entry.key ? piece.proposed : undefined
  const read =
    proposed && piece?.phase === 'filed' && piece.reading.state === 'read' ? piece.reading : null
  // Read, and nothing for this entry: as « La lecture automatique n'a rien pu lire ».
  const readEmpty =
    piece?.phase === 'filed' &&
    piece.readFor === entry?.key &&
    (piece.reading.state === 'empty' ||
      (piece.reading.state === 'read' &&
        readValues(
          piece.readFor,
          piece.reading.reading,
          choices.noSector,
          typed.professionalStatus,
        ) === 0 &&
        !(source === 'email' && piece.reading.reading.sentOn)))
  // The proof of address, for the residence with a piece filed (D3 v137 `-justificatif`), filled
  // by the reading when it found one, typed by hand when it did not or could not read (v138 6).
  const proofShown = entry?.key === 'residence' && !!documentId
  const proof = (proofShown && read && proofRead(read.reading) && read.reading.proof) || null
  const here = proof ? proofAtAddress(proof, typed, read?.reading.address ?? null) : null
  // Its age at « Reçu le », by the kind chosen: one too old is saved as none (v138 2).
  const age = proofShown
    ? proofAge(
        typed.proofType,
        typed.proofDate,
        w.proof.months,
        typedToDay(typed.received.trim()) ?? w.proof.today,
      )
    : null
  const proofOld = age === 'old'
  // A refusal of the proof's fields, said under the field it names (D3 v139), not atop.
  // A title emptied is a check of its field, said under it (D3 frames.md, v136 `-piece`, 1).
  const titleError =
    entry?.piece && /^invalid\.title\./.test(state?.error ?? '') ? state?.message : null
  const proofError =
    proofShown && state?.error.startsWith('invalid.proof.')
      ? {
          field: state.error.startsWith('invalid.proof.type')
            ? ('proofType' as const)
            : ('proofDate' as const),
          message: state.message,
        }
      : null
  // What the reading's checks say; with no proof read, a kind chosen by hand was not compared.
  const proofChecks = proof
    ? proofNotes(proof.nameMatches, here)
    : proofShown && piece?.phase === 'filed' && typed.proofType
      ? proofNotes(null, null)
      : []
  // The save keeps the reading's values as it proposed them, untouched since (`readingOf`, ADR
  // file update: « only when she saves the fields as a reading proposed them »).
  const asProposed =
    !!entry &&
    !!proposed?.agreed &&
    // A proof too old is not saved: the save took less than the reading gave.
    !proofOld &&
    proposedSlice(entry.key, { typed, origins, rows, ident, bank }) === proposed.slice
  // A card or a permit read on one side (D3 v137 `-identite-recto`): the side it misses, until
  // that side is filed too.
  // The type is the one typed: a card the person corrects to a passport asks for no other side.
  // The piece's own reading, whichever entry it was read for: a card dropped on another entry,
  // or read while another was chosen, asks its other side all the same.
  const pieceRead =
    piece?.phase === 'filed' && piece.reading.state === 'read' ? piece.reading.reading : null
  const oneSide =
    entry?.form === 'identity' && pieceRead
      ? sideMissing({
          type: ident.type || pieceRead.identity?.type || null,
          sides: pieceRead.identity?.sides,
        })
      : null
  // The other side of this piece, filed: its own row, and named in the save.
  const joined = other?.phase === 'filed' && piece?.phase === 'filed' ? other : null
  const missing = oneSide && !joined ? oneSide : null
  const missingKey = missing ? `${missing}.${ident.type || pieceRead?.identity?.type || ''}` : ''
  // Filed but not read (D3 frames.md, `-identite-recto` 2): « Au verso : saisissez-la… ».
  const unread = entry?.form === 'identity' && joined && !joined.read ? joined : null
  // What each row holds: « Recto seulement » while a side is missing, « Recto » beside its
  // « Verso » row, « Recto et verso » when core read both sides, else by the piece's type (a card
  // whose sides core did not read keeps its label from its type).
  const sidesKey = (): 'one' | 'two' | Side => {
    const sides = read?.reading.identity?.sides
    if (missing) return missing === 'back' ? 'front' : 'back'
    if (sides === 'both') return 'two'
    return TWO_SIDES.includes(ident.type) ? 'two' : 'one'
  }
  const firstFace: Side | null = joined ? (joined.side === 'back' ? 'front' : 'back') : null
  const sentence =
    read && entry && entry.key !== 'residence'
      ? readSentence(entry.key, read.reading, source as Sent, w.reads, labels)
      : ''
  const help = call
    ? w.help.call
    : piece === null
      ? entry?.read
        ? w.help.drop
        : null
      : piece.phase === 'reading' || piece.phase === 'filing'
        ? entry?.read
          ? w.help.reading
          : null
        : piece.phase === 'filed' && !read
          ? w.help.hand
          : null
  if (!entry) return null
  // « 2 pages : une lettre et une facture. » before what was read (D3 v138 `-etats`, 9).
  const withContents = (said: string) => {
    const shown = read ? contentsShown(entry.key, read.reading.contents) : null
    if (!shown) return said
    const parts = new Intl.ListFormat(locale, { type: 'conjunction' }).format(
      shown.parts.map((p) => w.parts[p] ?? w.parts.other ?? p),
    )
    if (shown.pages === null) {
      return fill(w.contents.none, {
        parts: parts.charAt(0).toLocaleUpperCase(locale) + parts.slice(1),
        read: said,
      })
    }
    return fill(w.contents[shown.pages === 1 ? 'one' : 'many'], {
      n: String(shown.pages),
      parts,
      read: said,
    })
  }
  // « 4 informations lues, reprises ci-dessous »; « Recto et verso, … » for a piece of two sides.
  const readMeta = (n: number) => {
    const count = fill(w.readN[n === 1 ? 'one' : 'many'], { n: String(n) })
    return entry.form === 'identity' && ident.type
      ? fill(w.readSides, {
          // « Recto seulement, 11 informations lues… » while the other side is not received.
          sides: firstFace ? w.side.face[firstFace] : w.sides[sidesKey()],
          read: count,
        })
      : count
  }
  return (
    <Dialog
      open
      onClose={back}
      title={w.title}
      wide
      stack
      locale={locale}
      actions={
        <>
          <button type="button" className="iv-button iv-button--tertiary" onClick={back}>
            {w.close}
          </button>
          <Button
            type="submit"
            form="bo21-saisir"
            variant="primary"
            busy={pending}
            disabled={held || !!missing}
            aria-describedby={held || missing ? 'bo21-saisir-why' : undefined}
          >
            {entry.piece?.submit ?? w.submit}
          </Button>
        </>
      }
    >
      {state && !proofError && !titleError && (
        <StatusBanner tone="error" wide locale={locale}>
          {state.message}
        </StatusBanner>
      )}
      <p>{w.lead}</p>
      <form
        id="bo21-saisir"
        className="bo-stack"
        // Sent by hand rather than by `action`, which empties the form after each answer: a
        // refusal keeps what was typed.
        onSubmit={(event) => {
          event.preventDefault()
          if (held || missing || pending) return
          const data = new FormData(event.currentTarget)
          startTransition(() => action(data))
        }}
      >
        <input type="hidden" name="subscription" value={subscription} />
        <input type="hidden" name="back" value={close} />
        <input type="hidden" name="source" value={source} />
        <input type="hidden" name="documentId" value={documentId} />
        <Select
          name="entry"
          label={w.what}
          help={w.whatHelp}
          value={entry.key}
          onChange={(event) => {
            const key = event.target.value
            setEntryKey(key)
            if (!sourcesOf(key).includes(source)) setSource('email')
          }}
          options={entries.map((e) => ({ value: e.key, label: e.label }))}
          locale={locale}
        />
        <fieldset className="bo-fs">
          <legend className="iv-field__label">{w.source}</legend>
          <SegmentedControl
            className="bo-start"
            label={w.source}
            // An identity or a RIB comes as a piece, never by phone (D3 v133).
            options={sourcesOf(entry.key).map((s) => ({ value: s, label: w.sources[s] }))}
            value={source}
            onChange={setSource}
            // The piece is filed with its source: another source starts with another piece.
            disabled={piece !== null && piece.phase !== 'error'}
          />
        </fieldset>
        {call ? (
          <>
            {/* D3 v127 `-telephone`: whom, the day and the hour of the call, and no piece. */}
            {w.callees.adviser ? (
              <fieldset className="bo-fs">
                <legend className="iv-field__label">{w.callee}</legend>
                <input type="hidden" name="callee" value={typed.callee} />
                <SegmentedControl
                  className="bo-start"
                  label={w.callee}
                  options={[
                    { value: 'client', label: w.callees.client },
                    { value: 'adviser', label: w.callees.adviser },
                  ]}
                  value={typed.callee}
                  onChange={set('callee')}
                />
              </fieldset>
            ) : (
              // D3 (frames.md, after v132): one person to speak with is said, not chosen.
              <div className="iv-field">
                <span className="iv-field__label">{w.callee}</span>
                <input type="hidden" name="callee" value="client" />
                <p className="bo-callee">{w.callees.client}</p>
              </div>
            )}
            <div className="bo-when">
              <TextField
                name="received"
                label={w.calledOn}
                inputMode="numeric"
                placeholder={w.receivedPlaceholder}
                value={typed.received}
                onChange={(event) => set('received')(event.currentTarget.value)}
                locale={locale}
              />
              <TextField
                name="calledAt"
                label={w.calledAt}
                inputMode="numeric"
                placeholder={w.calledAtPlaceholder}
                maxLength={5}
                value={typed.calledAt}
                onChange={(event) => set('calledAt')(event.currentTarget.value)}
                locale={locale}
              />
            </div>
            <p className="iv-note">
              <Icon name="call" />
              <span>{w.call}</span>
            </p>
          </>
        ) : piece === null ? (
          <FileDrop
            title={w.drop[source as Sent]}
            overTitle={w.over}
            hint={w.hint[source as Sent]}
            accept={ACCEPT}
            maxBytes={MAX_BYTES}
            onFiles={drop}
            locale={locale}
          />
        ) : piece.phase === 'sending' ? (
          <FileRow
            name={piece.name}
            state="sending"
            progress={piece.pct}
            onCancel={() => piece.stop.abort()}
            locale={locale}
          />
        ) : piece.phase === 'reading' || piece.phase === 'filing' ? (
          // Filing is no reading: « Dépôt du document… » until it is filed.
          <FileRow
            name={piece.name}
            state="reading"
            message={piece.phase === 'filing' ? w.filing : undefined}
            locale={locale}
          />
        ) : piece.phase === 'error' ? (
          <FileRow
            name={piece.name}
            state="error"
            message={piece.message}
            onReplace={() => setPiece(null)}
            locale={locale}
          />
        ) : (
          <FileRow
            name={piece.name}
            state={read && !missing ? 'ok' : 'filed'}
            message={
              read && proposed && (entry.key === 'residence' || proposed.n > 0)
                ? withContents(
                    entry.key === 'residence'
                      ? w.read[readCount(read.reading)]
                      : readMeta(joined?.read ? (joined.firstN ?? proposed.n) : proposed.n),
                  )
                : entry.form === 'identity' && ident.type
                  ? missing
                    ? w.sides[sidesKey()]
                    : w.filedSides[sidesKey() === 'two' ? 'two' : 'one']
                  : entry.piece && piece.pages
                    ? fill(entry.piece.filed[piece.pages === 1 ? 'one' : 'many'], {
                        n: new Intl.NumberFormat(locale === 'en' ? 'en-GB' : 'fr-FR').format(
                          piece.pages,
                        ),
                      })
                    : w.filed
            }
            view={{ href: `/piece/${encodeURIComponent(piece.documentId)}`, label: w.view }}
            onRemove={() => remove(piece.documentId)}
            locale={locale}
          />
        )}
        {!call && kept && piece?.phase === 'filed' && (
          <p className="iv-field__error" role="alert">
            {w.fileError.removed}
          </p>
        )}
        {readEmpty && (
          <StatusBanner tone="warning" title={w.empty} wide locale={locale}>
            {w.emptyText}
          </StatusBanner>
        )}
        {piece?.phase === 'filed' &&
          piece.readFor === entry.key &&
          piece.reading.state === 'unavailable' && (
            <StatusBanner tone="info" title={w.unavailable} wide locale={locale}>
              {w.unavailableText}
            </StatusBanner>
          )}
        {joined && entry.form === 'identity' && (
          <>
            <FileRow
              name={joined.name}
              state={joined.read ? 'ok' : 'filed'}
              message={
                joined.read
                  ? fill(w.readSides, {
                      sides: w.side.face[joined.side],
                      read: fill(w.readN[joined.added === 1 ? 'one' : 'many'], {
                        n: String(joined.added),
                      }),
                    })
                  : w.side.filed[joined.side]
              }
              view={{
                href: `/piece/${encodeURIComponent(joined.documentId)}`,
                label: w.view,
              }}
              onRemove={removeOther}
              locale={locale}
            />
            {otherKept && (
              <p className="iv-field__error" role="alert">
                {w.fileError.removed}
              </p>
            )}
            {unread?.unread === 'unavailable' && (
              <StatusBanner tone="info" title={w.unavailable} wide locale={locale}>
                {w.unavailableText}
              </StatusBanner>
            )}
            {unread?.unread === 'empty' && (
              <StatusBanner tone="warning" title={w.empty} wide locale={locale}>
                {w.emptyText}
              </StatusBanner>
            )}
            {/* Named in the save only for a piece of two sides: a passport takes none. */}
            {TWO_SIDES.includes(ident.type) && (
              <>
                <input type="hidden" name="otherDocumentId" value={joined.documentId} />
                <input type="hidden" name="otherSide" value={joined.side} />
              </>
            )}
          </>
        )}
        {missing && (
          <>
            <StatusBanner tone="warning" title={w.side.missing[missingKey]} wide locale={locale}>
              {w.side.text[missingKey]}
              {w.side.ask ? (
                <>
                  {w.side.colon}
                  <a className="iv-link" href={w.side.ask.href}>
                    {w.side.ask.label}
                  </a>
                </>
              ) : null}
              {w.side.stop}
            </StatusBanner>
            {other === null || other.phase === 'again' || other.phase === 'filed' ? (
              <>
                <FileDrop
                  title={w.side.drop[missing]}
                  overTitle={w.over}
                  hint={w.side.hint}
                  accept={ACCEPT}
                  maxBytes={MAX_BYTES}
                  onFiles={(files) => dropOther(files, missing)}
                  locale={locale}
                />
                {other?.phase === 'again' && (
                  <p className="iv-field__error" role="alert">
                    {other.kept ? w.fileError.removed : w.side.again[missing]}
                  </p>
                )}
              </>
            ) : other.phase === 'sending' ? (
              <FileRow
                name={other.name}
                state="sending"
                progress={other.pct}
                onCancel={() => other.stop.abort()}
                locale={locale}
              />
            ) : other.phase === 'error' ? (
              <FileRow
                name={other.name}
                state="error"
                message={other.message}
                onReplace={() => setOther(null)}
                locale={locale}
              />
            ) : (
              <FileRow
                name={other.name}
                state="reading"
                message={other.phase === 'filing' ? w.filing : undefined}
                locale={locale}
              />
            )}
          </>
        )}
        {read && !call && (entry.key === 'residence' || sentence) && (
          <Proposal
            title={w.readTitle[readTitle(entry.key, source as Sent, read.reading)]}
            source={w.readSource}
            locale={locale}
          >
            {entry.key === 'residence'
              ? [
                  read.reading.address &&
                    fill(w.readAddress, {
                      address: addressText(read.reading.address, countryName),
                    }),
                  read.reading.sentOn &&
                    fill(w.readSent[source as Sent], { date: typedDay(read.reading.sentOn) }),
                  proof && proofSentence(proof, w.proof.read, typedDay, here),
                ]
                  .filter(Boolean)
                  .join(' ')
              : sentence}
          </Proposal>
        )}
        {/* The save took the reading's values (`core` #344): `ai_proposal_accepted`. */}
        {read && !call && asProposed && (
          <input type="hidden" name="readingOf" value={read.reading.documentId} />
        )}
        {entry.form === 'address' && (
          <fieldset className="bo-fs">
            <legend className="iv-field__label">{entry.legend}</legend>
            <p className="iv-field__help bo-fs__lede">{entry.today}</p>
            <div className="bo-addr">
              <TextField
                className="bo-span"
                name="line1"
                label={w.line1}
                placeholder={w.line1Placeholder}
                autoComplete="address-line1"
                maxLength={200}
                value={typed.line1}
                onChange={(event) => set('line1')(event.currentTarget.value)}
                locale={locale}
              />
              <TextField
                className="bo-span"
                name="line2"
                label={w.line2}
                optional
                placeholder={w.line2Placeholder}
                autoComplete="address-line2"
                maxLength={200}
                value={typed.line2}
                onChange={(event) => set('line2')(event.currentTarget.value)}
                locale={locale}
              />
              <TextField
                name="postalCode"
                label={w.postalCode}
                autoComplete="postal-code"
                inputMode="numeric"
                maxLength={20}
                value={typed.postalCode}
                onChange={(event) => set('postalCode')(event.currentTarget.value)}
                locale={locale}
              />
              <TextField
                name="city"
                label={w.city}
                autoComplete="address-level2"
                maxLength={100}
                value={typed.city}
                onChange={(event) => set('city')(event.currentTarget.value)}
                locale={locale}
              />
              <Combobox
                className="iv-selectbox"
                name="country"
                label={w.country}
                entries={countries}
                value={typed.country || null}
                onChange={(value) => set('country')(value ?? '')}
                first={['FR']}
                locale={locale}
              />
            </div>
            {help && <p className="iv-field__help">{help}</p>}
            {entry.after && <p className="iv-field__help">{entry.after}</p>}
          </fieldset>
        )}
        {proofShown && (
          <ProofFields
            value={{ proofType: typed.proofType, proofDate: typed.proofDate }}
            set={(field, value) => set(field)(value)}
            proof={proof}
            age={age}
            notes={proofChecks}
            lede={entry.proof?.today ?? ''}
            error={proofError}
            w={w.proof}
            locale={locale}
          />
        )}
        {entry.form === 'phone' && (
          // D3 v128 `-mobile`: one field, the file's number under it; the kit's PhoneField (D0
          // v114, #620) posts « + » and the digits, the form `enterBody` checks.
          <PhoneField
            name="phone"
            autoComplete="off"
            label={w.phone}
            help={entry.today}
            defaultValue={typed.phone}
            onChange={(_value, number) => set('phone')(number)}
            locale={locale}
          />
        )}
        {entry.form === 'work' && (
          <>
            <fieldset className="bo-fs">
              <legend className="iv-field__label">{entry.legend}</legend>
              <p className="iv-field__help bo-fs__lede">{entry.today}</p>
              <div className="bo-radiogrid">
                {choices.statuses.map((o) => (
                  <Check
                    key={o.value}
                    type="radio"
                    name="professionalStatus"
                    value={o.value}
                    label={o.label}
                    checked={typed.professionalStatus === o.value}
                    onChange={() => set('professionalStatus')(o.value)}
                  />
                ))}
              </div>
            </fieldset>
            <div className="bo-grid2">
              <TextField
                name="profession"
                label={w.profession}
                maxLength={100}
                value={typed.profession}
                onChange={(event) => set('profession')(event.currentTarget.value)}
                locale={locale}
              />
              {!choices.noSector.includes(typed.professionalStatus) && (
                <Combobox
                  className="iv-selectbox"
                  name="sector"
                  label={w.sector}
                  entries={choices.sectors}
                  value={typed.sector || null}
                  onChange={(value) => set('sector')(value ?? '')}
                  locale={locale}
                />
              )}
              {typed.professionalStatus === 'executive' && (
                <TextField
                  name="company"
                  label={w.company}
                  maxLength={200}
                  value={typed.company}
                  onChange={(event) => set('company')(event.currentTarget.value)}
                  locale={locale}
                />
              )}
            </div>
          </>
        )}
        {entry.form === 'means' && (
          <div className="bo-grid2">
            {choices.bands.map((band) => {
              const today = entry.bandsToday?.[band.field]
              const value = typed[band.field as TypedKey]
              return (
                <Combobox
                  key={band.field}
                  className="iv-selectbox"
                  name={band.field}
                  label={band.label}
                  help={today && (value && value === today.code ? today.same : today.other)}
                  entries={band.options}
                  value={value || null}
                  onChange={(next) => set(band.field as TypedKey)(next ?? '')}
                  locale={locale}
                />
              )
            })}
          </div>
        )}
        {entry.form === 'origin' && (
          <fieldset className="bo-fs" aria-describedby="bo21-saisir-origin">
            <legend className="iv-field__label">{entry.legend}</legend>
            <p className="iv-field__help bo-fs__lede" id="bo21-saisir-origin">
              {entry.today}
            </p>
            <div className="bo-radiogrid">
              {choices.origins.map((o) => (
                <Check
                  key={o.value}
                  name="sourceOfFunds"
                  value={o.value}
                  label={o.label}
                  checked={origins.includes(o.value)}
                  onChange={(event) => {
                    const on = event.currentTarget.checked
                    setOrigins((now) =>
                      on ? [...now, o.value] : now.filter((value) => value !== o.value),
                    )
                  }}
                />
              ))}
            </div>
            {origins.includes('other') && (
              <TextField
                name="sourceOfFundsDetail"
                label={w.other}
                maxLength={500}
                value={typed.sourceOfFundsDetail}
                onChange={(event) => set('sourceOfFundsDetail')(event.currentTarget.value)}
                locale={locale}
              />
            )}
          </fieldset>
        )}
        {entry.form === 'tax' && (
          <TaxResidences
            rows={rows}
            setRow={setRow}
            setRows={setRows}
            legend={entry.legend}
            today={entry.today}
            taxCountry={entry.taxCountry ?? null}
            countries={countries}
            countryName={countryName}
            w={w.tax}
            locale={locale}
          />
        )}
        {entry.form === 'identity' && entry.person && (
          <IdentityFields
            value={ident}
            start={identityAt}
            set={(change) => setIdent((now) => ({ ...now, ...change }))}
            legend={entry.legend}
            today={entry.today}
            person={entry.person}
            third={entry.third}
            pending={
              missing && pieceRead
                ? { fields: onOtherSide(pieceRead?.identity), help: w.side.pending[missing] }
                : unread && pieceRead
                  ? { fields: onOtherSide(pieceRead.identity), help: w.side.unread[unread.side] }
                  : undefined
            }
            countries={countries}
            nationalities={nationalities}
            w={w.identity}
            locale={locale}
          />
        )}
        {entry.form === 'bank' && (
          <BankFields
            value={bank}
            set={(change) => setBank((now) => ({ ...now, ...change }))}
            legend={entry.legend}
            today={entry.today}
            w={w.bank}
            locale={locale}
          />
        )}
        {entry.piece && (
          <TextField
            name="title"
            label={entry.piece.label}
            help={entry.piece.help}
            error={titleError ?? undefined}
            value={title ?? titleOf(entry.piece)}
            onChange={(event) => setTitle(event.currentTarget.value)}
            locale={locale}
          />
        )}
        {entry.hint && (
          <p className="iv-note">
            {/* A change of account is sensitive: its note has D3's lock (`-banque`). */}
            <Icon name={entry.form === 'bank' ? 'lock' : 'info'} />
            <span>{entry.hint}</span>
          </p>
        )}
        {/* « Reçu le » for an e-mail or a letter; a call has its day above. */}
        {!call && (
          <div className="bo-when">
            <TextField
              name="received"
              label={w.received}
              inputMode="numeric"
              placeholder={w.receivedPlaceholder}
              value={typed.received}
              onChange={(event) => set('received')(event.currentTarget.value)}
              locale={locale}
            />
          </div>
        )}
        <TextArea
          name="reason"
          label={w.reason}
          help={w.reasonHelp}
          required
          rows={2}
          maxLength={max}
          value={reason}
          onChange={setReason}
          locale={locale}
        />
        <p className="iv-note">
          <Icon name="info" />
          {/* A proof goes with the address only valid at « Reçu le » (D3 v138 `-etats`, 2). */}
          <span>
            {(age === 'fresh' || age === 'any') && entry.proof ? entry.proof.note : entry.note}
          </span>
        </p>
        {(held || missing) && (
          <p className="iv-note bo-dlg-why" id="bo21-saisir-why">
            <Icon name="info" />
            {/* An entry from a piece only has no source to name (D3 v135). */}
            <span>
              {held
                ? sourcesOf(entry.key).includes('phone')
                  ? w.why
                  : w.whyPiece
                : w.side.why[missingKey]}
            </span>
          </p>
        )}
      </form>
    </Dialog>
  )
}

/** « La Belgique », the first letter of a sentence. */
const capital = (text: string) => text.charAt(0).toLocaleUpperCase('fr') + text.slice(1)

/**
 * « Résidence fiscale » (D3 v132 `BO-21-saisir-fiscal`, `-fiscal-pays`): a box per country, each
 * with its number or why there is none, « Retirer ce pays » but on the first, « Ajouter un autre
 * pays » up to five; a country other than the tax address's is said (rule 8).
 */
function TaxResidences({
  rows,
  setRow,
  setRows,
  legend,
  today,
  taxCountry,
  countries,
  countryName,
  w,
  locale,
}: {
  rows: Residence[]
  setRow: (at: number, change: Partial<Residence>) => void
  setRows: (change: (rows: Residence[]) => Residence[]) => void
  legend: string
  today: string
  taxCountry: string | null
  countries: { value: string; label: string }[]
  countryName: (iso2: string) => string
  w: TaxWords
  locale: Locale
}) {
  const where = (iso2: string) => inCountry(iso2, countryName(iso2), locale)
  const elsewhere = rows.filter(
    (row, i) =>
      !!taxCountry &&
      !!row.country &&
      row.country !== taxCountry &&
      rows.findIndex((r) => r.country === row.country) === i,
  )
  return (
    <>
      <fieldset className="bo-fs">
        <legend className="iv-field__label">{legend}</legend>
        <p className="iv-field__help bo-fs__lede">{today}</p>
        <div className="bo-stack">
          {rows.map((row, i) => (
            // The rows have no id of their own: a row removed renumbers those after it.
            // biome-ignore lint/suspicious/noArrayIndexKey: the rank is the row's identity here.
            <fieldset key={i} className="bo-repeat" aria-label={w.ranks[i]}>
              <div className="bo-repeat__head">
                <h3 className="bo-repeat__title">{w.ranks[i]}</h3>
                {i > 0 && (
                  <Button
                    variant="tertiary"
                    size="sm"
                    icon="delete"
                    onClick={() => setRows((now) => now.filter((_, at) => at !== i))}
                  >
                    {w.remove}
                  </Button>
                )}
              </div>
              <Combobox
                className="iv-selectbox"
                name={`residence.${i}.country`}
                label={w.country}
                entries={countries}
                value={row.country || null}
                onChange={(value) => setRow(i, { country: value ?? '' })}
                first={['FR']}
                locale={locale}
              />
              <fieldset className="bo-fs">
                <legend className="iv-field__label">{w.tin}</legend>
                <div className="bo-radiorow">
                  {(['tin', 'none'] as const).map((mode) => (
                    <Check
                      key={mode}
                      type="radio"
                      name={`residence.${i}.mode`}
                      value={mode}
                      label={mode === 'tin' ? w.has : w.none}
                      checked={row.mode === mode}
                      onChange={() => setRow(i, { mode })}
                    />
                  ))}
                </div>
              </fieldset>
              {row.mode === 'tin' ? (
                <TextField
                  name={`residence.${i}.tin`}
                  label={row.country ? fill(w.tinIn, { in: where(row.country) }) : w.tin}
                  help={row.country === 'FR' ? w.tinFrance : undefined}
                  autoComplete="off"
                  spellCheck={false}
                  maxLength={40}
                  value={row.tin}
                  onChange={(event) => setRow(i, { tin: event.currentTarget.value })}
                  locale={locale}
                />
              ) : (
                <fieldset className="bo-fs">
                  <legend className="iv-field__label">{w.reason}</legend>
                  <div className="bo-radiocol">
                    {NO_TIN_REASONS.map((reason) => (
                      <Check
                        key={reason}
                        type="radio"
                        name={`residence.${i}.reason`}
                        value={reason}
                        label={w.reasons[reason]}
                        checked={row.reason === reason}
                        onChange={() => setRow(i, { reason })}
                      />
                    ))}
                  </div>
                </fieldset>
              )}
              {row.mode === 'none' && row.reason === 'other' && (
                <TextArea
                  name={`residence.${i}.other`}
                  label={w.detail}
                  rows={2}
                  maxLength={500}
                  value={row.other}
                  onChange={(other) => setRow(i, { other })}
                  locale={locale}
                />
              )}
            </fieldset>
          ))}
          <div className="bo-row">
            {/* D3 v132: the button goes at five countries. */}
            {rows.length < MAX_RESIDENCES && (
              <Button
                variant="secondary"
                size="sm"
                icon="add"
                onClick={() =>
                  setRows((now) => [
                    ...now,
                    { country: '', mode: 'tin', tin: '', reason: '', other: '' },
                  ])
                }
              >
                {w.add}
              </Button>
            )}
            <span className="iv-field__help">{fill(w.count, { count: String(rows.length) })}</span>
          </div>
        </div>
      </fieldset>
      {taxCountry &&
        elsewhere.map((row) => (
          <StatusBanner
            key={row.country}
            tone="warning"
            title={fill(pluralCountry(row.country, locale) ? w.elsewherePlural : w.elsewhere, {
              country: capital(theCountry(row.country, countryName(row.country), locale)),
            })}
            wide
            locale={locale}
          >
            {fill(w.elsewhereText, { here: where(taxCountry), there: where(row.country) })}
          </StatusBanner>
        ))}
    </>
  )
}

/**
 * The entry saved (D3 v127 `BO-21-saisir-enregistree`): « Adresse de résidence enregistrée »,
 * for whom, and who confirms it, until closed; closing drops `?fait=` so that a reload does not
 * say it again.
 */
export function EnterDone({
  title,
  text,
  close,
  locale,
}: {
  title: string
  text: string
  close: string
  locale: Locale
}) {
  const router = useRouter()
  const [open, setOpen] = useState(true)
  return (
    <Toasts>
      {open && (
        <Toast
          title={title}
          onClose={() => {
            setOpen(false)
            router.replace(close, { scroll: false })
          }}
          locale={locale}
        >
          {text}
        </Toast>
      )}
    </Toasts>
  )
}
