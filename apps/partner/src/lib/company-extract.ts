import { AID_SOURCES } from './aid-identity'
import type { RegistryLine, RegistryNote } from './core'
import { frenchDay, isoDay } from './file-blocks'

/**
 * « Modifier » on « Identité de la société » in « Aider le client » (D2 v184 `PAR-26-aide` 20 a):
 * a new register extract (Kbis) dropped, read, checked against the national register and the
 * file, and saved on the company's identity block. What the step holds, and what it sends.
 */

export const EXTRACT_KEYS = ['date', 'legalName', 'registrationNumber', 'president'] as const
export type ExtractKey = (typeof EXTRACT_KEYS)[number]
/** The fields as typed: the day as `JJ/MM/AAAA`, the SIREN as shown. */
export type ExtractFields = Record<ExtractKey, string>
/** What the reading gave (the day as `AAAA-MM-JJ`), or null. */
export type ExtractRead = Record<ExtractKey, string | null>

export type ExtractState = {
  piece: { documentId: string; name: string; read: boolean; pages?: number } | null
  source: string
  receivedOn: string
  fields: ExtractFields
  read: ExtractRead
  /** How the values compare (D2 v216 `PAR-26-kbis`), as `core` last said; null before. */
  note: RegistryNote | null
}

export const EMPTY_EXTRACT_READ: ExtractRead = {
  date: null,
  legalName: null,
  registrationNumber: null,
  president: null,
}
export const EMPTY_EXTRACT: ExtractState = {
  piece: null,
  source: '',
  receivedOn: '',
  fields: { date: '', legalName: '', registrationNumber: '', president: '' },
  read: EMPTY_EXTRACT_READ,
  note: null,
}

/** A SIREN typed or read: its nine digits, else null (« (fictif) » and spaces aside). */
export const sirenDigits = (value: string) => {
  const digits = value.replace(/\(.*?\)/g, '').replace(/\s/g, '')
  return /^\d{9}$/.test(digits) ? digits : null
}

/** A field as `core` takes it: the day as `AAAA-MM-JJ`, the SIREN's digits, a name trimmed. */
export function extractValue(key: ExtractKey, value: string): string | null {
  const v = value.trim()
  if (!v) return null
  if (key === 'date') return isoDay(v)
  if (key === 'registrationNumber') return sirenDigits(v)
  return v.slice(0, 200)
}

/** A value read as the field shows it: the day as `JJ/MM/AAAA`. */
export const shownExtract = (key: ExtractKey, value: string) =>
  key === 'date' ? frenchDay(value) : value

/** Whether a field stands as the reading gave it (« Lu sur l'extrait »). */
export function extractAsRead(state: ExtractState, key: ExtractKey) {
  const read = state.read[key]
  if (read === null) return false
  const value = extractValue(key, state.fields[key])
  return key === 'registrationNumber'
    ? value !== null && value === sirenDigits(read)
    : value === read
}

export type ExtractProblem = Partial<Record<ExtractKey | 'source' | 'receivedOn', string>>

/**
 * « Enregistrer et revenir »: the block's `registryExtract` as `core` takes it, with the fields
 * read as they were (`readFields`); or what is missing or wrong, field by field. `today` is
 * Paris's day, `AAAA-MM-JJ`.
 */
export function extractToSave(
  state: ExtractState,
  today: string,
): { extract: Record<string, unknown>; readFields: ExtractKey[] } | { problems: ExtractProblem } {
  const problems: ExtractProblem = {}
  const on = extractValue('date', state.fields.date)
  if (!state.fields.date.trim()) problems.date = 'required'
  else if (!on) problems.date = 'date'
  else if (on > today) problems.date = 'future'
  for (const k of ['legalName', 'president'] as const) {
    if (!state.fields[k].trim()) problems[k] = 'required'
  }
  const number = state.fields.registrationNumber.trim()
  if (!number) problems.registrationNumber = 'required'
  else if (!sirenDigits(number)) problems.registrationNumber = 'siren'
  if (!state.source) problems.source = 'required'
  const received = state.receivedOn.trim()
  const receivedOn = received ? isoDay(received) : null
  if (!received) problems.receivedOn = 'required'
  else if (!receivedOn) problems.receivedOn = 'date'
  else if (receivedOn > today) problems.receivedOn = 'future'
  if (!state.piece || Object.keys(problems).length > 0) return { problems }
  const readFields = EXTRACT_KEYS.filter((k) => extractAsRead(state, k))
  return {
    extract: {
      documentId: state.piece.documentId,
      on,
      legalName: extractValue('legalName', state.fields.legalName),
      registrationNumber: extractValue('registrationNumber', state.fields.registrationNumber),
      president: extractValue('president', state.fields.president),
      readFields,
      source: state.source,
      receivedOn,
    },
    readFields,
  }
}

const UUID = /^[0-9a-f-]{36}$/i
const text = (v: unknown, max: number) => (typeof v === 'string' && v.length <= max ? v : null)
const obj = (v: unknown): Record<string, unknown> =>
  v && typeof v === 'object' && !Array.isArray(v) ? (v as Record<string, unknown>) : {}

/** The step's state as the browser posts it, each value checked and bounded; else null. */
export function extractStateOf(value: unknown): ExtractState | null {
  if (typeof value !== 'string' || value.length > 16_000) return null
  let raw: unknown
  try {
    raw = JSON.parse(value)
  } catch {
    return null
  }
  const o = obj(raw)
  const p = obj(o.piece)
  const id = text(p.documentId, 64)
  const name = text(p.name, 256)
  if (!id || !UUID.test(id) || name === null) return null
  const f = obj(o.fields)
  const r = obj(o.read)
  const source = text(o.source, 32) ?? ''
  return {
    piece: { documentId: id, name, read: p.read === true },
    source: (AID_SOURCES as readonly string[]).includes(source) ? source : '',
    receivedOn: text(o.receivedOn, 10) ?? '',
    fields: {
      date: text(f.date, 10) ?? '',
      legalName: text(f.legalName, 200) ?? '',
      registrationNumber: text(f.registrationNumber, 32) ?? '',
      president: text(f.president, 200) ?? '',
    },
    read: {
      date: text(r.date, 10),
      legalName: text(r.legalName, 200),
      registrationNumber: text(r.registrationNumber, 32),
      president: text(r.president, 200),
    },
    note: null,
  }
}

/** The adviser's draft of a company's drawer (`aid-draft/identity`), as 20 a saved it. */
export type CompanyDraft = {
  state: ExtractState
  extract: Record<string, unknown> & { documentId: string; on: string }
  readingOf: string | null
}

/** The draft read back: its state checked again, its extract as saved; else null. */
export function companyDraftOf(data: unknown): CompanyDraft | null {
  const c = obj(obj(data).company)
  const state = extractStateOf(JSON.stringify(c.state ?? null))
  const e = obj(c.extract)
  const documentId = text(e.documentId, 64)
  const on = text(e.on, 10)
  if (!state || !documentId || !UUID.test(documentId) || !on) return null
  const readingOf = text(c.readingOf, 64)
  return {
    state,
    extract: { ...e, documentId, on },
    readingOf: readingOf && UUID.test(readingOf) ? readingOf : null,
  }
}

/** A SIREN passes the Luhn check: a real one does; the demo's are made to fail it. */
export function luhn(digits: string) {
  let sum = 0
  for (let i = 0; i < digits.length; i++) {
    let d = Number(digits[digits.length - 1 - i])
    if (i % 2 === 1) {
      d *= 2
      if (d > 9) d -= 9
    }
    sum += d
  }
  return sum % 10 === 0
}

/** The values `core` compares, as the fields stand: the SIREN's digits, names trimmed. */
export const comparedValues = (state: ExtractState) => ({
  legalName: extractValue('legalName', state.fields.legalName),
  registrationNumber: extractValue('registrationNumber', state.fields.registrationNumber),
  president: extractValue('president', state.fields.president),
})

/** The note's line for a field (« Au registre : … »), if any. */
export const lineFor = (note: RegistryNote | null, key: ExtractKey) =>
  note?.lines.find(
    (l): l is Extract<RegistryLine, { kind: 'register_differs' }> =>
      l.kind === 'register_differs' && l.field === key,
  ) ?? null

/**
 * Whether a field stands as the register gives it while the reading gave something else
 * (« Reprendre la valeur du registre », the mark « Saisi par vous, d'après le registre »).
 */
export function fromRegister(state: ExtractState, key: 'legalName' | 'president') {
  const held = state.note?.register?.[key] ?? null
  const value = extractValue(key, state.fields[key])
  return held !== null && value === held && !extractAsRead(state, key)
}

/** D2 v216 1 b: the extract is another company's, whose name the register gives; else null. */
export const otherCompanyOf = (note: RegistryNote | null) =>
  note?.lines.find(
    (l): l is Extract<RegistryLine, { kind: 'other_company' }> => l.kind === 'other_company',
  ) ?? null
