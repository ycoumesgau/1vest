import { isoDay } from './file-blocks'

/** The pieces with two faces (`core` asks the back of a card or a residence permit, INV-41). */
export const TWO_SIDED = ['identity_card', 'residence_permit']
/** The origins of a piece received outside the app (#210), as PAR-24 offers them. */
export const AID_SOURCES = ['meeting', 'email', 'post', 'client_upload'] as const
/** The pieces the block takes (INV-41), in the order the field offers them. */
export const ID_TYPES = ['identity_card', 'passport', 'residence_permit']

/** A face filed in the drawer: its id, its file's name, and whether the reading gave anything. */
export type AidSide = { documentId: string; name: string; read: boolean }
/** The four fields the drawer shows (D2 v184 18 b, 18 e), as typed (days as `JJ/MM/AAAA`). */
export type AidFields = { type: string; number: string; expiresOn: string; issuedOn: string }
/** What the reading gave, as the block holds it (days as `AAAA-MM-JJ`), or null. */
export type AidRead = {
  type: string | null
  number: string | null
  expiresOn: string | null
  issuedOn: string | null
  issuingCountry: string | null
  lastName: string | null
  firstNames: string | null
}

/**
 * « Aider le client » on an identity piece (D2 v184 `PAR-26-aide` 18 a to 18 f): what the drawer
 * holds, sent with « Envoyer » and kept as the adviser's draft with « Enregistrer ».
 */
export type AidIdentityState = {
  front: AidSide | null
  back: AidSide | null
  source: string
  receivedOn: string
  fields: AidFields
  read: AidRead
}

export const EMPTY_READ: AidRead = {
  type: null,
  number: null,
  expiresOn: null,
  issuedOn: null,
  issuingCountry: null,
  lastName: null,
  firstNames: null,
}
export const EMPTY_FIELDS: AidFields = { type: '', number: '', expiresOn: '', issuedOn: '' }

const UUID = /^[0-9a-f-]{36}$/i
const text = (v: unknown, max: number) => (typeof v === 'string' && v.length <= max ? v : null)
const obj = (v: unknown): Record<string, unknown> =>
  v && typeof v === 'object' && !Array.isArray(v) ? (v as Record<string, unknown>) : {}
const sideOf = (v: unknown): AidSide | null => {
  const o = obj(v)
  const id = text(o.documentId, 64)
  const name = text(o.name, 256)
  return id && UUID.test(id) && name !== null
    ? { documentId: id, name, read: o.read === true }
    : null
}

/**
 * The drawer's state as the browser or a draft gives it: each value checked and bounded, the
 * rest dropped. Null when it is not one.
 */
export function readStateOf(value: unknown): AidIdentityState | null {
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
  const f = obj(o.fields)
  const r = obj(o.read)
  const source = text(o.source, 32) ?? ''
  return {
    front: sideOf(o.front),
    back: sideOf(o.back),
    source: (AID_SOURCES as readonly string[]).includes(source) ? source : '',
    receivedOn: text(o.receivedOn, 10) ?? '',
    fields: {
      type: ID_TYPES.includes(text(f.type, 32) ?? '') ? (f.type as string) : '',
      number: text(f.number, 40) ?? '',
      expiresOn: text(f.expiresOn, 10) ?? '',
      issuedOn: text(f.issuedOn, 10) ?? '',
    },
    read: {
      type: text(r.type, 32),
      number: text(r.number, 40),
      expiresOn: text(r.expiresOn, 10),
      issuedOn: text(r.issuedOn, 10),
      issuingCountry: text(r.issuingCountry, 2),
      lastName: text(r.lastName, 100),
      firstNames: text(r.firstNames, 200),
    },
  }
}

/** A field as the block takes it: a day typed `JJ/MM/AAAA` as `AAAA-MM-JJ`, a text trimmed. */
export const typedValue = (key: keyof AidFields, value: string) =>
  key === 'expiresOn' || key === 'issuedOn' ? isoDay(value.trim()) : value.trim() || null

/** Whether a field stands as the reading gave it (« Lu sur la pièce d'identité »). */
export const asRead = (state: AidIdentityState, key: keyof AidFields) =>
  state.read[key] !== null && typedValue(key, state.fields[key]) === state.read[key]

/**
 * The identity block's `idDocument` the drawer writes: the new piece replaces the old one whole
 * (its back, its days, its effective expiry); the country it was issued in, read or as it was.
 * `readingOf` is the front's when every field stands as read (`ai_proposal_accepted`). Null
 * when a field the block needs is missing or wrong.
 */
export function identityBlockOf(
  state: AidIdentityState,
  before: Record<string, unknown>,
): { data: Record<string, unknown>; readingOf?: string } | null {
  if (!state.front) return null
  const type = state.fields.type
  if (!ID_TYPES.includes(type)) return null
  const twoSided = TWO_SIDED.includes(type)
  if (twoSided && !state.back) return null
  const number = typedValue('number', state.fields.number)
  const expiresOn = typedValue('expiresOn', state.fields.expiresOn)
  const issuedOn = typedValue('issuedOn', state.fields.issuedOn)
  const receivedOn = isoDay(state.receivedOn.trim())
  if (!number || !expiresOn || !issuedOn || !receivedOn || !state.source) return null
  const previous = obj(before.idDocument)
  const idDocument: Record<string, unknown> = {
    type,
    number,
    issuingCountry: state.read.issuingCountry ?? previous.issuingCountry ?? null,
    issuedOn,
    expiresOn,
    documentId: state.front.documentId,
    ...(twoSided && state.back ? { backDocumentId: state.back.documentId } : {}),
    source: state.source,
    receivedOn,
  }
  const keys: (keyof AidFields)[] = ['type', 'number', 'expiresOn', 'issuedOn']
  const accepted = state.front.read && keys.every((k) => asRead(state, k))
  return {
    data: { idDocument },
    ...(accepted ? { readingOf: state.front.documentId } : {}),
  }
}
