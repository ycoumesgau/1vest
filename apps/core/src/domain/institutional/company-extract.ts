import { DOCUMENT_SOURCES, isDay } from '../files/fields'
import { sirenOf } from '../registry/siren'

/**
 * A company's register extract (Kbis), as « Aider le client » enters it on the company's identity
 * block (D2 v184 `PAR-26-aide` 20 a): the piece, read then checked by the adviser, with the
 * values it gives, how it reached the adviser and when. The block keeps the extract it replaces
 * (`replaces`), so that the adviser's drawer and the representative's confirmation show « Avant »
 * (20 b; D1 (suite) v64, section 5). Pure: no database.
 */

/** The category a register extract is filed under, as the item that asks it. */
export const REGISTRY_CATEGORY = 'registration_extract'

const FIELDS = ['date', 'legalName', 'registrationNumber', 'president'] as const
type Field = (typeof FIELDS)[number]

export type CompanyExtract = {
  documentId: string
  /** The day the extract is dated. */
  on: string
  legalName: string | null
  registrationNumber: string | null
  president: string | null
  /** The values kept as read (« Lu sur l'extrait »); the others were typed or corrected. */
  readFields: Field[]
  source: (typeof DOCUMENT_SOURCES)[number] | null
  receivedOn: string | null
  /**
   * How it compared with the register when saved (D2 v216 `PAR-26-kbis`), set by the core:
   * `unavailable` is compared again once the register answers.
   */
  compared?: {
    on: string
    state: 'match' | 'differs' | 'none' | 'blocked' | 'unavailable'
    /** Who saved it: told of a gap the night finds (`registry-recheck.ts`). */
    by?: string
  }
}

/** The extract the block held before, as « Avant » shows it, with the name it gave the file. */
export type ReplacedExtract = { documentId: string | null; on: string; legalName?: string | null }

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i
const isObject = (v: unknown): v is Record<string, unknown> =>
  typeof v === 'object' && v !== null && !Array.isArray(v)

/** `000000081` → `000 000 081`. */
const spaced = (siren: string) => `${siren.slice(0, 3)} ${siren.slice(3, 6)} ${siren.slice(6)}`

/**
 * The extract as sent, checked: its piece's id, a day not to come, names of a sensible length, a
 * SIREN of nine digits, a known origin. Unknown keys are refused, as a block's are.
 */
export function parseExtract(
  value: unknown,
  today: string,
): { extract: CompanyExtract } | { refused: Record<string, string> } {
  if (!isObject(value)) return { refused: { registryExtract: 'invalid' } }
  const refused: Record<string, string> = {}
  const known = new Set([
    'documentId',
    'on',
    'legalName',
    'registrationNumber',
    'president',
    'readFields',
    'source',
    'receivedOn',
  ])
  for (const k of Object.keys(value)) if (!known.has(k)) refused[`registryExtract.${k}`] = 'unknown'
  const at = (k: string) => `registryExtract.${k}`
  const { documentId, on, source, receivedOn, readFields } = value
  if (typeof documentId !== 'string' || !UUID.test(documentId))
    refused[at('documentId')] = 'required'
  if (typeof on !== 'string' || !isDay(on)) refused[at('on')] = 'required'
  else if (on > today) refused[at('on')] = 'future'
  const name = (k: 'legalName' | 'president') => {
    const v = value[k]
    if (v === undefined || v === null || v === '') return null
    if (typeof v !== 'string' || v.trim().length > 200) {
      refused[at(k)] = 'invalid'
      return null
    }
    return v.trim() || null
  }
  const legalName = name('legalName')
  const president = name('president')
  let registrationNumber: string | null = null
  const number = value.registrationNumber
  if (number !== undefined && number !== null && number !== '') {
    const siren = typeof number === 'string' ? sirenOf(number) : null
    if (!siren) refused[at('registrationNumber')] = 'invalid'
    else registrationNumber = spaced(siren)
  }
  let kept: Field[] = []
  if (readFields !== undefined) {
    if (
      !Array.isArray(readFields) ||
      !readFields.every((f) => (FIELDS as readonly unknown[]).includes(f))
    )
      refused[at('readFields')] = 'invalid'
    else kept = [...new Set(readFields as Field[])]
  }
  if (
    source !== undefined &&
    source !== null &&
    !(DOCUMENT_SOURCES as readonly unknown[]).includes(source)
  )
    refused[at('source')] = 'unknown_choice'
  if (receivedOn !== undefined && receivedOn !== null) {
    if (typeof receivedOn !== 'string' || !isDay(receivedOn)) refused[at('receivedOn')] = 'invalid'
    else if (receivedOn > today) refused[at('receivedOn')] = 'future'
  }
  if (Object.keys(refused).length > 0) return { refused }
  return {
    extract: {
      documentId: (documentId as string).toLowerCase(),
      on: on as string,
      legalName,
      registrationNumber,
      president,
      readFields: kept,
      source: (source as CompanyExtract['source']) ?? null,
      receivedOn: (receivedOn as string | null | undefined) ?? null,
    },
  }
}

/** The extract a block holds, if any: its piece and its day. */
export function extractOf(data: unknown): (CompanyExtract & { replaces?: ReplacedExtract }) | null {
  const e = isObject(data) ? data.registryExtract : null
  return isObject(e) && typeof e.on === 'string'
    ? (e as CompanyExtract & { replaces?: ReplacedExtract })
    : null
}

/**
 * The block's data with the new extract: it keeps what it held (the register's facts, the
 * answers) and names the extract it replaces (« Avant »). The drawer saves the block once, with
 * its sending (`files/sending.ts`), so the one before is the file's until then.
 */
export function withExtract(
  previous: Record<string, unknown> | null | undefined,
  extract: CompanyExtract,
  /** The file takes the extract's name: it differs from the file, and the register agrees. */
  takeName = false,
): Record<string, unknown> {
  const before = extractOf(previous)
  const held = typeof previous?.legalName === 'string' ? previous.legalName : null
  const named = takeName && extract.legalName !== null && extract.legalName !== held
  const replaces: ReplacedExtract | null =
    before && before.documentId !== extract.documentId
      ? {
          documentId: before.documentId ?? null,
          on: before.on,
          ...(named ? { legalName: held } : {}),
        }
      : (before?.replaces ?? null)
  return {
    ...(previous ?? {}),
    ...(named ? { legalName: extract.legalName } : {}),
    registryExtract: { ...extract, ...(replaces ? { replaces } : {}) },
  }
}
