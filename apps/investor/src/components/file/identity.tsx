'use client'

import type { Locale } from '@1vest/i18n'
import { type Commune, loadCommunes } from '@1vest/places'
import {
  BirthPlace,
  type BirthPlaceValue,
  Button,
  Check,
  Combobox,
  type ComboEntry,
  Icon,
  type JourneyStep,
  StatusBanner,
  TextField,
} from '@1vest/ui'
import { useRouter } from 'next/navigation'
import type { ReactNode } from 'react'
import { useEffect, useRef, useState } from 'react'
import type { IdentityReading } from '@/app/(espace)/profil/dossier/mise-a-jour/actions'
import { ID_BACK_CUE, ID_FRONT_CUE } from '@/lib/cues'
import { Journey, type JourneyTexts } from '../journey'
import { sameAsRead } from './as-read'
import { DayField } from './day-field'
import { type Piece, PieceDrop, type PieceSend, type PieceTexts, PieceWait } from './piece'
import { Proposed, type ReadAnswer, ReadingWait, readCount, useReading } from './reading'
import { StepContact, type StepContactProps } from './step-contact'
import { SaveLine, StepHead } from './step-head'
import { type Save, useBlock } from './use-block'

export type IdentityTexts = {
  title: string
  /** D1 v207 `IdentiteRecto`: `front`, the front received and the back still asked. */
  lead: { arrival: string; received: string; front: string }
  piece: string
  pieceHelp: string
  backHelp: string
  /** One file holding both faces, read so (D1 (suite) v56 `IdentiteRectoVerso`): no back. */
  bothSides: string
  /** Its line's side, « Recto et verso ». */
  bothLabel: string
  /** « Recto et verso, scanné »: one scan of the app found both faces (D1 (suite) v56 2 b). */
  bothScanned: string
  /** A face's row: « {{side}} · {{read}} ». */
  sideRow: string
  /** While « Continuer » waits for the front, then the back (D0 v150 ActionCue). */
  cue?: { front: string; back: string }
  fields: string
  issuedOn: string
  expiresOn: string
  type: string
  types: ComboEntry[]
  number: string
  issuingCountry: string
  civility: string
  civilities: ComboEntry[]
  lastName: string
  birthName: string
  sameName: string
  firstNames: string
  firstNamesHelp: string
  birthDate: string
  nationality: string
  other: string
  otherNationality: string
  yes: string
  no: string
  dateError: string
  wait: { title: string; body: string }
  /** D1 v214 `IdentiteMineure`, `IdentiteEtatsUnis`: « Cette situation est prévue » and why. */
  minor: { title: string; body: string }
  usNationality: { title: string; body: string }
  front: PieceTexts
  back: PieceTexts
}

/**
 * The reading of the rail (D1 `Identite`, `IdentiteChamps`): each face dropped is read, its
 * values proposed field by field. Its words: the leads before, during and after the reading, the
 * row of the face being read and read, « saisir les informations moi-même », the fields' source.
 */
export type IdentityReader = {
  read: (documentId: string) => Promise<{ ok: true; reading: IdentityReading } | { ok: false }>
  /** The step in its file, for what was read to stay while the tab lives (`{fileId}:identity`). */
  store: string
  texts: {
    arrival: string
    reading: string
    read: string
    row: string
    count: { one: string; many: string; failed: string }
    note: string
    skip: string
    source: string
    sr: string
  }
}

/** What a reading proposes, by field: the piece's, and the person's birth place as one. */
type IdKey =
  | 'type'
  | 'number'
  | 'issuedOn'
  | 'expiresOn'
  | 'issuingCountry'
  | 'civility'
  | 'lastName'
  | 'firstNames'
  | 'birthDate'
  | 'birthPlace'
  | 'nationality'
const DOC_KEYS = ['type', 'number', 'issuedOn', 'expiresOn', 'issuingCountry'] as const
const PERSON_KEYS = ['civility', 'lastName', 'firstNames', 'birthDate'] as const

/** A reading's values as the block keeps them; the birth place, its country and words, as one. */
export function identityValues(r: IdentityReading): Partial<Record<IdKey, string>> {
  const values: Partial<Record<IdKey, string>> = {}
  for (const k of [...DOC_KEYS, ...PERSON_KEYS]) if (r[k]) values[k] = r[k] as string
  if (r.nationality) values.nationality = r.nationality
  if (r.birthCountry)
    values.birthPlace = JSON.stringify({ country: r.birthCountry, place: r.birthPlace ?? '' })
  return values
}

const fold = (v: string) =>
  v
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .replace(/[^a-zA-Z0-9]+/g, ' ')
    .trim()
    .toLowerCase()

/**
 * A birth place read, as the field holds it: in France, the commune whose name it is when one
 * alone bears it (a current one before a former); elsewhere, the city as written.
 */
export function birthOf(raw: string, communes: readonly Commune[]): BirthPlaceValue {
  let read: { country?: unknown; place?: unknown } = {}
  try {
    read = JSON.parse(raw) as typeof read
  } catch {
    // Nothing of it.
  }
  const country = typeof read.country === 'string' ? read.country : null
  const place = typeof read.place === 'string' ? read.place : ''
  if (country !== 'FR') return { country, commune: null, department: null, city: place }
  const named = place ? communes.filter((c) => fold(c.name) === fold(place)) : []
  const current = named.filter((c) => !c.former)
  const one = current.length === 1 ? current[0] : named.length === 1 ? named[0] : undefined
  return {
    country,
    commune: one?.code ?? null,
    department: one?.department.code ?? null,
    city: '',
  }
}

/** The pieces with two sides (`core`: the back is asked for a card or a residence permit). */
const TWO_SIDES = ['identity_card', 'residence_permit']

const objectOf = (value: unknown) =>
  value && typeof value === 'object' && !Array.isArray(value)
    ? (value as Record<string, unknown>)
    : {}
const textOf = (value: unknown) => (typeof value === 'string' ? value : '')
const without = (data: Record<string, unknown>, ...keys: string[]) =>
  Object.fromEntries(Object.entries(data).filter(([key]) => !keys.includes(key)))

/** Every field `core` asks of the block (`fields.ts`, `required`), for « Enregistrer » in place. */
export function identityComplete(data: Record<string, unknown>): boolean {
  const doc = objectOf(data.idDocument)
  const has = (v: unknown) => (Array.isArray(v) ? v.length > 0 : textOf(v) !== '')
  const place = data.birthCountry === 'FR' ? data.birthCommune || data.birthPlace : data.birthPlace
  return (
    ['civility', 'lastName', 'birthName', 'firstNames', 'birthDate', 'birthCountry'].every((k) =>
      has(data[k]),
    ) &&
    has(place) &&
    has(data.nationalities) &&
    ['type', 'number', 'issuingCountry', 'issuedOn', 'expiresOn', 'documentId'].every((k) =>
      has(doc[k]),
    ) &&
    (!TWO_SIDES.includes(textOf(doc.type)) || has(doc.backDocumentId))
  )
}

/**
 * #335: the block saved is the one the reading of the front filled, value for value. Only what a
 * reading cannot give by design may differ: the commune of a birth in France, which she picks from
 * the official list, and the back of a card, which she drops.
 */
export function keptAsRead(data: Record<string, unknown>, filled: Record<string, unknown>) {
  const mine = (d: Record<string, unknown>) => ({
    ...(d.birthCountry === 'FR' ? without(d, 'birthCommune', 'birthDepartment', 'birthPlace') : d),
    idDocument: without(objectOf(d.idDocument), 'backDocumentId'),
  })
  return sameAsRead(mine(data), mine(filled))
}

/** The communes, loaded on this step only (about a megabyte, `@1vest/places`). */
function useCommunes() {
  const [list, setList] = useState<readonly Commune[]>([])
  useEffect(() => {
    let live = true
    void loadCommunes().then((communes) => {
      if (live) setList(communes)
    })
    return () => {
      live = false
    }
  }, [])
  return list
}

/** Under 18 today, from a birth day as `core` keeps it (« 2011-07-22 »); false for no day. */
export function underAge(birth: string, today = new Date()): boolean {
  const m = /^(\d{4})-(\d{2})-(\d{2})$/.exec(birth)
  if (!m) return false
  // `core`'s day (`parisDay`) and count (`yearsBetween`): the instant box never says other than
  // the point `core` raises on the saved block.
  const day = new Intl.DateTimeFormat('en-CA', { timeZone: 'Europe/Paris' }).format(today)
  const [ty, tm, td] = day.split('-').map(Number) as [number, number, number]
  const [fy, fm, fd] = [Number(m[1]), Number(m[2]), Number(m[3])]
  if (birth > day) return false
  return ty - fy - (tm < fm || (tm === fm && td < fd) ? 1 : 0) < 18
}

/**
 * INV-41 « Identité » (D1 v201 `IdentiteNonLue`, v203 `IdentiteArrivee`; step 3 of the direct
 * rail, 2 of the file on its own): the identity document first, its two sides for a card or a
 * residence permit, then the fields copied from it, which 1vest's teams compare with the piece.
 * The block `identity`, saved as it goes.
 */
export function Identity({
  steps,
  next,
  initial,
  savedAt,
  save,
  pieces,
  send,
  countries,
  nationalities,
  texts,
  journey,
  contact,
  inline,
  reader,
  locale,
}: {
  /** The journey's rail and next step; none in place (`inline`). */
  steps?: JourneyStep[]
  next?: string
  initial: Record<string, unknown>
  savedAt: string | null
  save: Save
  /** The sides the block names, with their names in the file. */
  pieces: { front: Piece | null; back: Piece | null }
  send: PieceSend
  countries: readonly ComboEntry[]
  nationalities: readonly ComboEntry[]
  texts: IdentityTexts
  journey?: JourneyTexts
  /** Her request for a minor's subscription, or a United States citizen's (D1 v214). */
  contact?: { minor?: StepContactProps; us?: StepContactProps }
  /**
   * In place in INV-106 (D1 v228 `MiseAJourRevue`, « Modifier » of « Identité »): the piece, then
   * its fields once it is dropped, with no rail, heading or « Continuer »; `waiting` stands in
   * for the fields until then.
   */
  inline?: {
    waiting?: ReactNode
    /**
     * « Nous y lisons vos informations » (D1 v228 `MiseAJourRevue`): the front just filed, read;
     * what it gives fills the fields, which she checks.
     */
    read?: (documentId: string) => Promise<{ ok: true; reading: IdentityReading } | { ok: false }>
    readTexts?: { doing: string; check: string; unread: string; save: string }
  }
  /** In the rail: each face dropped read, its values proposed (D1 `IdentiteChamps`). */
  reader?: IdentityReader
  locale: Locale
}) {
  const router = useRouter()
  const block = useBlock(initial, save, savedAt, inline ? {} : { kind: 'identity' })
  // « Pièce d'abord » in place (foundations 11.1, rule 3): a new piece and what is read on it
  // are hers to accept. They are held here, never saved as they come, until « Enregistrer ».
  const [draft, setDraft] = useState<Record<string, unknown> | null>(null)
  const holding = useRef(false)
  const data = draft ?? block.data
  // The block as it stands when a reading comes back: what she typed meanwhile is kept.
  const latest = useRef(data)
  latest.current = data
  const change = (next: Record<string, unknown>) => {
    latest.current = next
    if (holding.current) setDraft(next)
    else block.change(next)
  }
  const [held, setHeld] = useState(pieces)
  const [leaving, setLeaving] = useState(false)
  const arrived = useRef(false)
  const communes = useCommunes()
  // The rail's reading (D1 `IdentiteChamps`): each value read is proposed on its field, and only
  // what she accepts or types goes into the block.
  const rail = useReading<IdKey>(reader?.store ?? '', [
    held.front?.id ?? null,
    held.back?.id ?? null,
  ])
  const readOn = reader !== undefined && !inline
  /** The block with one field set from a reading, or emptied. */
  const put = (base: Record<string, unknown>, k: IdKey, value: string | undefined) => {
    if ((DOC_KEYS as readonly string[]).includes(k)) {
      const d = objectOf(base.idDocument)
      return { ...base, idDocument: value === undefined ? without(d, k) : { ...d, [k]: value } }
    }
    if (k === 'birthPlace') {
      const next = without(base, 'birthCountry', 'birthCommune', 'birthDepartment', 'birthPlace')
      if (value === undefined) return next
      const b = birthOf(value, communes)
      const commune = b.commune ? communes.find((c) => c.code === b.commune) : undefined
      return {
        ...next,
        ...(b.country ? { birthCountry: b.country } : {}),
        ...(b.commune ? { birthCommune: b.commune } : {}),
        ...(b.department ? { birthDepartment: b.department } : {}),
        ...(b.country === 'FR'
          ? commune
            ? { birthPlace: commune.name }
            : {}
          : b.city
            ? { birthPlace: b.city }
            : {}),
      }
    }
    if (k === 'nationality') {
      const list = Array.isArray(base.nationalities) ? (base.nationalities as string[]) : []
      const rest = list.slice(1).filter((n) => n !== value)
      const nationalities = value === undefined ? rest : [value, ...rest]
      return nationalities.length ? { ...base, nationalities } : without(base, 'nationalities')
    }
    const next = value === undefined ? without(base, k) : { ...base, [k]: value }
    // A name read fills the birth name while « Identique au nom » holds.
    if (k === 'lastName' && (!textOf(base.birthName) || base.birthName === base.lastName))
      return value === undefined ? without(next, 'birthName') : { ...next, birthName: value }
    return next
  }
  const shownOver = (base: Record<string, unknown>) => {
    let shown = base
    for (const k of [...DOC_KEYS, ...PERSON_KEYS, 'birthPlace', 'nationality'] as IdKey[]) {
      const read = rail.readOf(k)
      if (rail.fateOf(k) === 'proposed' && read !== undefined) shown = put(shown, k, read)
    }
    return shown
  }
  // What the fields show: the block, and over it each value still proposed.
  const view = readOn ? shownOver(data) : data
  const has = (k: IdKey, base: Record<string, unknown> = data) => {
    if ((DOC_KEYS as readonly string[]).includes(k))
      return textOf(objectOf(base.idDocument)[k]) !== ''
    if (k === 'birthPlace') return textOf(base.birthCountry) !== ''
    if (k === 'nationality')
      return Array.isArray(base.nationalities) && base.nationalities.length > 0
    return textOf(base[k]) !== ''
  }
  const acceptRead = (k: IdKey) => {
    const read = rail.readOf(k)
    // A birth in France is a commune of the official list: accepted once the list is here.
    if (read === undefined || (k === 'birthPlace' && communes.length === 0)) return
    rail.accept(k)
    // #335: the block holds one piece's reading as read, every value accepted and nothing else
    // in it: the save says so. A value she typed where nothing was read, or one face's values
    // beside the other's, and the save is hers.
    const keys = [...DOC_KEYS, ...PERSON_KEYS, 'birthPlace', 'nationality'] as IdKey[]
    const piece = rail.fromOf(k)
    const whole = keys.every((o) =>
      o === k
        ? true
        : rail.fateOf(o) === null
          ? !has(o, latest.current)
          : rail.fateOf(o) === 'accepted' && rail.fromOf(o) === piece,
    )
    block.change(put(latest.current, k, read), whole ? piece : undefined)
  }
  const undoRead = (k: IdKey) => {
    rail.undo(k)
    block.change(put(latest.current, k, undefined))
  }
  const doc = objectOf(view.idDocument)
  const lastName = textOf(view.lastName)
  const [sameName, setSameName] = useState(
    () => !textOf(data.birthName) || data.birthName === data.lastName,
  )
  const held2 = Array.isArray(view.nationalities) ? (view.nationalities as string[]) : []
  const [other, setOther] = useState<boolean | null>(held2.length > 1 ? true : null)
  const open = held.front !== null
  // INV-41 rules 5 and 6: under 18 on the day of entry, the journey stops; a United States
  // nationality is recorded, and the file can still be finished.
  const minor = underAge(textOf(view.birthDate))
  const american = held2.includes('US')

  useEffect(() => {
    if (!open || !arrived.current) return
    arrived.current = false
    document.getElementById('inv-id-issued')?.focus()
  }, [open])

  const set = (field: string, value: unknown) => {
    if (readOn) rail.typed(field as IdKey)
    change(
      value === undefined || value === null || value === ''
        ? without(data, field)
        : { ...data, [field]: value },
    )
  }
  const setDoc = (field: string, value: unknown) => {
    if (readOn) rail.typed(field as IdKey)
    const now = objectOf(data.idDocument)
    change({
      ...data,
      idDocument:
        value === undefined || value === null || value === ''
          ? without(now, field)
          : { ...now, [field]: value },
    })
  }
  // A side received today: `core` writes the piece's origin and day again (one for both sides).
  // In place (INV-106): once a new piece is saved, the page reads the file again, so that the
  // block counts as done there.
  const reread = useRef(false)
  const [reading, setReading] = useState<'idle' | 'reading' | 'read' | 'unread'>('idle')
  // #335: what the reading of the front held proposed, and of which piece.
  const proposal = useRef<{ documentId: string; values: Record<string, unknown> } | null>(null)
  // A file that shows both faces (the reading says `both`) is the back too, for a piece that has
  // one: `core` takes the same document as both sides, and no second drop is asked.
  const bothIn = (r: IdentityReading) =>
    r.sides === 'both' && (!r.type || TWO_SIDES.includes(r.type))
  const fill = (r: IdentityReading, documentId: string) => {
    const d = latest.current
    const given = <K extends keyof IdentityReading>(k: K) => r[k] ?? undefined
    const fields: Record<string, unknown> = {}
    for (const k of ['civility', 'lastName', 'firstNames', 'birthDate'] as const)
      if (given(k)) fields[k] = given(k)
    // A place of birth in France is a commune she picks; elsewhere, the city as written. Another
    // country read leaves nothing of the former place.
    const nextData: Record<string, unknown> = { ...d }
    if (r.birthCountry && r.birthCountry !== d.birthCountry) {
      for (const k of ['birthCommune', 'birthDepartment', 'birthPlace']) delete nextData[k]
    }
    if (r.birthCountry) fields.birthCountry = r.birthCountry
    if (r.birthPlace && r.birthCountry && r.birthCountry !== 'FR') fields.birthPlace = r.birthPlace
    if (given('lastName') && (!d.birthName || d.birthName === d.lastName))
      fields.birthName = given('lastName')
    Object.assign(nextData, fields)
    if (r.nationality) {
      const others = (Array.isArray(d.nationalities) ? (d.nationalities as string[]) : []).filter(
        (n) => n !== r.nationality,
      )
      nextData.nationalities = [r.nationality, ...others]
    }
    const docNow = objectOf(d.idDocument)
    const docRead: Record<string, unknown> = {}
    for (const k of ['type', 'number', 'issuedOn', 'expiresOn', 'issuingCountry'] as const)
      if (given(k)) docRead[k] = given(k)
    nextData.idDocument = { ...docNow, ...docRead }
    if (bothIn(r)) {
      nextData.idDocument = { ...objectOf(nextData.idDocument), backDocumentId: documentId }
      setHeld((h) => (h.front?.id === documentId ? { ...h, back: h.front } : h))
    }
    proposal.current = { documentId, values: nextData }
    change(nextData)
  }
  useEffect(() => {
    if (!reread.current || block.view.state !== 'saved' || !block.view.at) return
    reread.current = false
    router.refresh()
  }, [block.view, router])
  // The front being read: a reading that comes back for a piece since removed is dropped.
  const readFor = useRef<string | null>(null)
  const filed = (side: 'front' | 'back') => (piece: Piece) => {
    if (side === 'front' && !open) arrived.current = true
    setHeld((h) => ({ ...h, [side]: piece }))
    const read = inline?.read
    if (side === 'front' && read) {
      // A new piece: nothing of the one it replaces (its kind, number, days, back) is kept.
      holding.current = true
      proposal.current = null
      change({ ...latest.current, idDocument: { documentId: piece.id } })
      readFor.current = piece.id
      setReading('reading')
      void read(piece.id).then((result) => {
        if (readFor.current !== piece.id) return
        if (result.ok && result.reading.read > 0) {
          fill(result.reading, piece.id)
          setReading('read')
        } else setReading('unread')
      })
      return
    }
    if (inline && !holding.current) reread.current = true
    const key = side === 'front' ? 'documentId' : 'backDocumentId'
    const now = objectOf(latest.current.idDocument)
    // A new front read in the rail: nothing the old piece gave (its kind, number, days) stays
    // under the new one; its reading proposes them again.
    // A back that was the old front itself (one file read as both faces) goes with it (#1197).
    const ownBack = typeof now.backDocumentId === 'string' && now.backDocumentId !== now.documentId
    if (readOn && side === 'front' && typeof now.backDocumentId === 'string' && !ownBack) {
      const old = now.backDocumentId
      setHeld((h) => (h.back?.id === old ? { ...h, back: null } : h))
    }
    const kept =
      readOn && side === 'front'
        ? ownBack
          ? { backDocumentId: now.backDocumentId }
          : {}
        : without(now, 'source', 'receivedOn')
    change({ ...latest.current, idDocument: { ...kept, [key]: piece.id } })
    // The rail reads each face (D1 `Identite`): a new front starts a new reading, a back adds to it.
    if (readOn && reader) {
      const run = async (): Promise<ReadAnswer<IdKey>> => {
        const answer = await reader.read(piece.id)
        if (answer.ok && side === 'front' && bothIn(answer.reading)) {
          const now = objectOf(latest.current.idDocument)
          if (now.documentId === piece.id && typeof now.backDocumentId !== 'string') {
            setHeld((h) => (h.front?.id === piece.id ? { ...h, back: piece } : h))
            change({ ...latest.current, idDocument: { ...now, backDocumentId: piece.id } })
          }
        }
        return answer.ok
          ? { ok: true, values: identityValues(answer.reading), count: answer.reading.read }
          : { ok: false }
      }
      rail.start(piece.id, run, side === 'front')
    }
  }
  // « Enregistrer »: what she checked is saved, then the page reads the file again.
  const accept = async () => {
    if (!draft) return
    holding.current = false
    reread.current = true
    // #335: the reading accepted as proposed is said with the save, of the piece it read.
    const read = proposal.current
    const accepted =
      read !== null &&
      objectOf(draft.idDocument).documentId === read.documentId &&
      keptAsRead(draft, read.values)
    block.change(draft, accepted ? read.documentId : undefined)
    proposal.current = null
    setDraft(null)
    await block.settle()
  }
  const removed = (side: 'front' | 'back') => () => {
    if (side === 'front' && holding.current) {
      // The new piece taken back: the block stands as it was saved.
      holding.current = false
      readFor.current = null
      proposal.current = null
      setDraft(null)
      setReading('idle')
      setHeld({ front: null, back: null })
      return
    }
    const gone = held[side]
    if (readOn && gone) rail.drop(gone.id)
    // The file that held both faces goes with both.
    const both = side === 'front' && gone !== null && held.back?.id === gone.id
    setHeld((h) => (both ? { front: null, back: null } : { ...h, [side]: null }))
    const key = side === 'front' ? 'documentId' : 'backDocumentId'
    const keys = both ? ['documentId', 'backDocumentId'] : [key]
    change({ ...data, idDocument: without(objectOf(data.idDocument), ...keys) })
  }
  const birth: BirthPlaceValue = {
    country: textOf(view.birthCountry) || null,
    commune: textOf(view.birthCommune) || null,
    department: textOf(view.birthDepartment) || null,
    city: view.birthCountry === 'FR' ? '' : textOf(view.birthPlace),
  }
  const setBirth = (value: BirthPlaceValue) => {
    if (readOn) rail.typed('birthPlace')
    const commune = value.commune ? communes.find((c) => c.code === value.commune) : undefined
    const place = value.country === 'FR' ? (commune?.name ?? '') : value.city
    const nextData: Record<string, unknown> = without(
      data,
      'birthCountry',
      'birthCommune',
      'birthDepartment',
      'birthPlace',
    )
    if (value.country) nextData.birthCountry = value.country
    if (value.commune) nextData.birthCommune = value.commune
    if (value.department) nextData.birthDepartment = value.department
    if (place) nextData.birthPlace = place
    change(nextData)
  }
  const setNationality = (at: number, iso2: string | null) => {
    if (readOn && at === 0) rail.typed('nationality')
    const list = [...held2]
    if (iso2) list[at] = iso2
    else list.splice(at, 1)
    set('nationalities', list.filter(Boolean).length ? list.filter(Boolean) : undefined)
  }
  const goOn = async () => {
    setLeaving(true)
    if ((await block.settle()) && next) router.push(next)
    else setLeaving(false)
  }
  const type = textOf(doc.type)
  const twoSides = !type || TWO_SIDES.includes(type)
  // D1 v207 `IdentiteRecto`: the back is asked, and « Continuer » waits for it.
  const backDue = open && twoSides && held.back === null
  const sameFile = held.front !== null && held.back?.id === held.front.id
  const saveLine = <SaveLine view={block.view} onRetry={() => void block.retry()} locale={locale} />
  // A face's row while it is read, then what it gave (D1 `Identite`, `IdentiteChamps`).
  const rowRead = (piece: Piece | null, side?: string) =>
    readOn && reader && piece
      ? {
          running: rail.status === 'reading' && rail.countOf(piece.id) === null,
          // « Recto et verso · 11 informations lues… » (D1 (suite) v56 `IdentiteRectoVerso`).
          message: ((count: string | null) =>
            side && count
              ? texts.sideRow.replace('{{side}}', side).replace('{{read}}', count)
              : (side ?? count))(readCount(rail.countOf(piece.id), reader.texts.count)),
          texts: { running: reader.texts.row },
        }
      : undefined
  const pieceSection = (
    <section className="inv-stack inv-gap12" aria-labelledby="inv-id-piece">
      {/* In place, the box's own title says what it is (D1 v228 `MiseAJourRevue`). */}
      <h2 className={inline ? 'iv-sr' : 'iv-t-headline'} id="inv-id-piece">
        {texts.piece}
      </h2>
      {/* What to drop, before it is: the received frames (D1 v201, v214) draw the files only. */}
      {!open && !inline && <p className="iv-t-footnote iv-muted inv-flat">{texts.pieceHelp}</p>}
      <PieceDrop
        piece={held.front}
        send={send}
        onFiled={filed('front')}
        // The phone's second photo, « Photographier l'autre face », is the back (MOB-06).
        onMore={twoSides ? filed('back') : undefined}
        onRemove={removed('front')}
        texts={texts.front}
        locale={locale}
        cue={open ? undefined : ID_FRONT_CUE}
        kept={!inline && !(open && twoSides)}
        read={rowRead(
          held.front,
          sameFile && twoSides
            ? held.front?.scanned
              ? texts.bothScanned
              : texts.bothLabel
            : undefined,
        )}
      />
      {backDue && <p className="iv-t-footnote iv-muted inv-flat">{texts.backHelp}</p>}
      {open && twoSides && sameFile && (
        // D1 (suite) v56 `IdentiteRectoVerso`: once, under the file's line.
        <p className="iv-note" role="status">
          <Icon name="info" />
          <span>{texts.bothSides}</span>
        </p>
      )}
      {open && twoSides && !sameFile && (
        <PieceDrop
          piece={held.back}
          send={send}
          onFiled={filed('back')}
          onRemove={removed('back')}
          texts={texts.back}
          locale={locale}
          cue={backDue ? ID_BACK_CUE : undefined}
          read={rowRead(held.back)}
        />
      )}
    </section>
  )
  // A field the reading proposes, accepts, or says it did not read (D1 `IdentiteChamps`).
  const day = (v: string) => v.split('-').reverse().join('/')
  const labelOf = (entries: readonly ComboEntry[]) => (v: string) =>
    String(entries.find((e) => e.value === v)?.label ?? v)
  const shownOf: Partial<Record<IdKey, (v: string) => string>> = {
    issuedOn: day,
    expiresOn: day,
    birthDate: day,
    type: labelOf(texts.types),
    civility: labelOf(texts.civilities),
    issuingCountry: labelOf(countries),
    nationality: labelOf(nationalities),
    birthPlace: (v) => {
      const b = birthOf(v, communes)
      const commune = b.commune ? communes.find((c) => c.code === b.commune) : undefined
      const where = labelOf(countries)(b.country ?? '')
      return [commune?.name ?? b.city, where].filter(Boolean).join(', ')
    },
  }
  const proposed = (k: IdKey, field: ReactNode, className?: string) =>
    readOn && reader ? (
      <Proposed
        field={k}
        reading={rail}
        shown={shownOf[k]}
        filled={has(k)}
        source={reader.texts.source}
        onAccept={() => acceptRead(k)}
        onUndo={() => undoRead(k)}
        className={className}
        locale={locale}
      >
        {field}
      </Proposed>
    ) : className ? (
      <div className={className}>{field}</div>
    ) : (
      field
    )
  // A day read arrives after its field: the field takes it then (`DayField` keeps its text).
  const dayKey = (k: IdKey) => `${k}-${rail.readOf(k) ?? ''}`
  const fieldsSection = (
    <section className="inv-stack inv-gap16" aria-labelledby="inv-id-fields">
      <h2 className="iv-t-headline" id="inv-id-fields">
        {texts.fields}
      </h2>
      {!open ? (
        <PieceWait {...texts.wait} />
      ) : readOn && reader && rail.waiting ? (
        <ReadingWait
          label={reader.texts.sr}
          note={reader.texts.note}
          skip={reader.texts.skip}
          onSkip={rail.skip}
        />
      ) : (
        <>
          <div className="inv-pair">
            {proposed(
              'issuedOn',
              <DayField
                key={dayKey('issuedOn')}
                id="inv-id-issued"
                label={texts.issuedOn}
                value={textOf(doc.issuedOn) || undefined}
                onDay={(day) => setDoc('issuedOn', day)}
                error={texts.dateError}
                locale={locale}
              />,
            )}
            {proposed(
              'expiresOn',
              <DayField
                key={dayKey('expiresOn')}
                id="inv-id-expires"
                label={texts.expiresOn}
                value={textOf(doc.expiresOn) || undefined}
                onDay={(day) => setDoc('expiresOn', day)}
                error={texts.dateError}
                locale={locale}
              />,
            )}
            {proposed(
              'type',
              <Combobox
                id="inv-id-type"
                label={texts.type}
                entries={texts.types}
                value={type || null}
                onChange={(value) => setDoc('type', value)}
                locale={locale}
              />,
            )}
            {proposed(
              'number',
              <TextField
                id="inv-id-number"
                label={texts.number}
                value={textOf(doc.number)}
                autoComplete="off"
                spellCheck={false}
                maxLength={40}
                onChange={(event) => setDoc('number', event.currentTarget.value)}
                locale={locale}
              />,
            )}
            {proposed(
              'issuingCountry',
              <Combobox
                id="inv-id-country"
                label={texts.issuingCountry}
                entries={countries}
                first={['FR']}
                value={textOf(doc.issuingCountry) || null}
                onChange={(value) => setDoc('issuingCountry', value)}
                locale={locale}
              />,
            )}
            {proposed(
              'civility',
              <Combobox
                id="inv-id-civility"
                label={texts.civility}
                entries={texts.civilities}
                value={textOf(view.civility) || null}
                onChange={(value) => set('civility', value)}
                autoComplete="honorific-prefix"
                locale={locale}
              />,
            )}
            {proposed(
              'lastName',
              <TextField
                id="inv-id-last"
                label={texts.lastName}
                value={lastName}
                autoComplete="family-name"
                maxLength={100}
                onChange={(event) => {
                  if (readOn) rail.typed('lastName')
                  const name = event.currentTarget.value
                  const nextData = name ? { ...data, lastName: name } : without(data, 'lastName')
                  change(
                    sameName
                      ? name
                        ? { ...nextData, birthName: name }
                        : without(nextData, 'birthName')
                      : nextData,
                  )
                }}
                locale={locale}
              />,
            )}
            <div className="inv-stack inv-gap4">
              <TextField
                id="inv-id-birthname"
                label={texts.birthName}
                value={sameName ? lastName : textOf(view.birthName)}
                maxLength={100}
                onChange={(event) => {
                  // A birth name typed apart from the name unticks « Identique au nom ».
                  const name = event.currentTarget.value
                  setSameName(name !== '' && name === lastName)
                  set('birthName', name)
                }}
                locale={locale}
              />
              <Check
                label={texts.sameName}
                checked={sameName}
                onChange={(event) => {
                  const same = event.currentTarget.checked
                  setSameName(same)
                  if (same) set('birthName', textOf(data.lastName) || undefined)
                }}
              />
            </div>
            {proposed(
              'firstNames',
              <TextField
                id="inv-id-first"
                label={texts.firstNames}
                help={texts.firstNamesHelp}
                value={textOf(view.firstNames)}
                autoComplete="given-name"
                maxLength={200}
                onChange={(event) => set('firstNames', event.currentTarget.value)}
                locale={locale}
              />,
            )}
            {proposed(
              'birthDate',
              <DayField
                key={dayKey('birthDate')}
                id="inv-id-born"
                label={texts.birthDate}
                value={textOf(view.birthDate) || undefined}
                onDay={(day) => set('birthDate', day)}
                autoComplete="bday"
                error={texts.dateError}
                locale={locale}
              />,
            )}
            {minor && (
              <div className="inv-span-all">
                <StepContact
                  id="inv-id-minor"
                  title={texts.minor.title}
                  body={texts.minor.body}
                  contact={contact?.minor}
                  locale={locale}
                />
              </div>
            )}
            {readOn ? (
              proposed(
                'birthPlace',
                <div className="inv-pair">
                  <BirthPlace
                    idPrefix="inv-id-birth"
                    countries={countries}
                    communes={communes}
                    value={birth}
                    onChange={setBirth}
                    locale={locale}
                  />
                </div>,
                'inv-span-all',
              )
            ) : (
              <BirthPlace
                idPrefix="inv-id-birth"
                countries={countries}
                communes={communes}
                value={birth}
                onChange={setBirth}
                locale={locale}
              />
            )}
            {proposed(
              'nationality',
              <Combobox
                id="inv-id-nationality"
                label={texts.nationality}
                entries={nationalities}
                first={['FR']}
                value={held2[0] ?? null}
                onChange={(value) => setNationality(0, value)}
                locale={locale}
              />,
            )}
          </div>
          <fieldset className="inv-qset">
            <legend className="iv-field__label">{texts.other}</legend>
            <div className="iv-hstack inv-tax-links">
              <Check
                type="radio"
                name="inv-id-other"
                value="yes"
                label={texts.yes}
                checked={other === true}
                onChange={() => setOther(true)}
              />
              <Check
                type="radio"
                name="inv-id-other"
                value="no"
                label={texts.no}
                checked={other === false}
                onChange={() => {
                  setOther(false)
                  if (held2.length > 1) set('nationalities', held2.slice(0, 1))
                }}
              />
            </div>
          </fieldset>
          {other && (
            <div className="inv-pair">
              <Combobox
                id="inv-id-nationality-2"
                label={texts.otherNationality}
                entries={nationalities}
                value={held2[1] ?? null}
                onChange={(value) => setNationality(1, value)}
                locale={locale}
              />
            </div>
          )}
          {american && (
            <StepContact
              id="inv-id-us"
              title={texts.usNationality.title}
              body={texts.usNationality.body}
              contact={contact?.us}
              locale={locale}
            />
          )}
        </>
      )}
    </section>
  )
  if (inline)
    return (
      <div className="inv-stack inv-gap16">
        {pieceSection}
        {inline.readTexts && reading === 'reading' && (
          <p className="iv-t-footnote inv-flat" role="status">
            {inline.readTexts.doing}
          </p>
        )}
        {inline.readTexts && reading === 'read' && (
          <p className="iv-confirm__by inv-flat" role="status">
            <Icon name="document" />
            <span>{inline.readTexts.check}</span>
          </p>
        )}
        {inline.readTexts && reading === 'unread' && (
          <StatusBanner tone="info" wide locale={locale}>
            {inline.readTexts.unread}
          </StatusBanner>
        )}
        {open && reading !== 'reading' ? fieldsSection : inline.waiting}
        {draft && reading !== 'reading' && inline.readTexts && (
          <div>
            <Button
              busy={block.view.state === 'saving'}
              disabled={!identityComplete(draft)}
              onClick={() => void accept()}
            >
              {inline.readTexts.save}
            </Button>
          </div>
        )}
        {open && !draft && saveLine}
      </div>
    )
  return (
    <Journey
      fields="required"
      steps={steps ?? []}
      save={saveLine}
      next={{
        href: next ?? '',
        // Nothing read is kept until accepted: « Continuer » waits for every value proposed.
        blocked: !open || backDue || (readOn && (rail.status === 'reading' || rail.pending)),
        cue: !texts.cue
          ? undefined
          : !open
            ? { name: ID_FRONT_CUE, reason: texts.cue.front }
            : backDue
              ? { name: ID_BACK_CUE, reason: texts.cue.back }
              : undefined,
        held: minor,
        waitsFor: minor ? 'inv-id-minor' : undefined,
        onClick: () => void goOn(),
        busy: leaving,
      }}
      texts={journey as JourneyTexts}
      locale={locale}
    >
      <div className="inv-journey-body inv-top">
        <StepHead
          title={texts.title}
          lead={
            readOn && reader
              ? !open
                ? reader.texts.arrival
                : rail.status === 'reading'
                  ? reader.texts.reading
                  : rail.status === 'read'
                    ? reader.texts.read
                    : backDue
                      ? texts.lead.front
                      : texts.lead.received
              : backDue
                ? texts.lead.front
                : open
                  ? texts.lead.received
                  : texts.lead.arrival
          }
          received={open}
          view={block.view}
          onRetry={() => void block.retry()}
          locale={locale}
        />
        <div className="inv-file-cols inv-file-cols--identity">
          {pieceSection}
          {fieldsSection}
        </div>
      </div>
    </Journey>
  )
}
