import { AID_SOURCES, type AidSide } from './aid-identity'
import { isoDay } from './file-blocks'

/**
 * « Aider le client » on a declared tax residence (D2 v184 `PAR-26-aide` 19 a to 19 d): what the
 * drawer holds, the proof of the new residence and its fields, joined with the foot's button and
 * kept as the adviser's draft with « Enregistrer » (18 f).
 */

/** The kinds of proof, as the drop zone names them (D2 v173 `PAR-26-suite` state 4). */
export const RESIDENCE_TYPES = ['tax_notice', 'residence_certificate', 'lease']
export const RESIDENCE_KEYS = ['type', 'country', 'name', 'date'] as const
export type ResidenceKey = (typeof RESIDENCE_KEYS)[number]
/** The fields as typed: a type's code, a country's ISO code, a name, a day as `JJ/MM/AAAA`. */
export type ResidenceFields = Record<ResidenceKey, string>
/** What the reading gave (the day as `AAAA-MM-JJ`), or null. */
export type ResidenceReadValues = Record<ResidenceKey, string | null>

/** The proof filed: as a face of the identity drawer, with its pages when `core` counted them. */
export type ResidencePiece = AidSide & { pages?: number }
export type AidResidenceState = {
  proof: ResidencePiece | null
  source: string
  receivedOn: string
  fields: ResidenceFields
  read: ResidenceReadValues
}

export const EMPTY_RESIDENCE_FIELDS: ResidenceFields = { type: '', country: '', name: '', date: '' }
export const EMPTY_RESIDENCE_READ: ResidenceReadValues = {
  type: null,
  country: null,
  name: null,
  date: null,
}
export const EMPTY_RESIDENCE: AidResidenceState = {
  proof: null,
  source: '',
  receivedOn: '',
  fields: EMPTY_RESIDENCE_FIELDS,
  read: EMPTY_RESIDENCE_READ,
}

const UUID = /^[0-9a-f-]{36}$/i
const text = (v: unknown, max: number) => (typeof v === 'string' && v.length <= max ? v : null)
const obj = (v: unknown): Record<string, unknown> =>
  v && typeof v === 'object' && !Array.isArray(v) ? (v as Record<string, unknown>) : {}

/**
 * The drawer's state as the browser or a draft gives it: each value checked and bounded, the
 * rest dropped. Null when it is not one.
 */
export function residenceStateOf(value: unknown): AidResidenceState | null {
  let raw: unknown = value
  if (typeof value === 'string') {
    if (value.length > 16_000) return null
    try {
      raw = JSON.parse(value)
    } catch {
      return null
    }
  }
  const o = obj(raw)
  if (Object.keys(o).length === 0) return null
  const p = obj(o.proof)
  const id = text(p.documentId, 64)
  const name = text(p.name, 256)
  const pages =
    typeof p.pages === 'number' && Number.isInteger(p.pages) && p.pages > 0 && p.pages < 1000
      ? p.pages
      : null
  const proof =
    id && UUID.test(id) && name !== null
      ? { documentId: id, name, read: p.read === true, ...(pages ? { pages } : {}) }
      : null
  // A proof named that does not hold is refused whole: never read as « no proof » (a reminder alone).
  if (o.proof != null && !proof) return null
  const f = obj(o.fields)
  const r = obj(o.read)
  const source = text(o.source, 32) ?? ''
  const type = text(f.type, 32) ?? ''
  return {
    proof,
    source: (AID_SOURCES as readonly string[]).includes(source) ? source : '',
    receivedOn: text(o.receivedOn, 10) ?? '',
    fields: {
      type: RESIDENCE_TYPES.includes(type) ? type : '',
      country: text(f.country, 2) ?? '',
      name: text(f.name, 200) ?? '',
      date: text(f.date, 10) ?? '',
    },
    read: {
      type: text(r.type, 32),
      country: text(r.country, 2),
      name: text(r.name, 200),
      date: text(r.date, 10),
    },
  }
}

/** A field as `core` takes it: a day typed `JJ/MM/AAAA` as `AAAA-MM-JJ`, a text trimmed. */
export const residenceValue = (key: ResidenceKey, value: string) =>
  key === 'date' ? isoDay(value.trim()) : value.trim() || null

/** Whether a field stands as the reading gave it (« Lu sur le justificatif »). */
export const residenceAsRead = (state: AidResidenceState, key: ResidenceKey) =>
  state.read[key] !== null && residenceValue(key, state.fields[key]) === state.read[key]

/**
 * What the foot's button sends `core` (19 c): the proof, its origin and day, each field checked
 * and how it came (read, corrected, typed), and what was read. Null when anything is missing.
 */
export function residenceProofOf(state: AidResidenceState) {
  if (!state.proof) return null
  const receivedOn = isoDay(state.receivedOn.trim())
  if (!receivedOn || !state.source) return null
  const fields: Record<string, string> = {}
  const marks: Record<string, string> = {}
  for (const k of RESIDENCE_KEYS) {
    const v = residenceValue(k, state.fields[k])
    if (!v) return null
    fields[k] = v
    marks[k] = residenceAsRead(state, k) ? 'read' : state.read[k] !== null ? 'corrected' : 'typed'
  }
  if (!RESIDENCE_TYPES.includes(fields.type as string)) return null
  return {
    documentId: state.proof.documentId,
    source: state.source,
    receivedOn,
    fields,
    marks,
    read: { ...state.read },
  }
}
