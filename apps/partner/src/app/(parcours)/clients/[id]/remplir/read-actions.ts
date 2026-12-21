'use server'

import { partner } from '../../../../../lib/core'

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i

/** The piece of a step of PAR-24 that `core` reads (« la pièce d'abord »). */
export type StepPiece = 'identity' | 'address' | 'bank'

/**
 * What the reading of a step's piece answers: the values read, as the block keeps them (`null`
 * where the engine is not sure), and how many; or why nothing was read: `readings`, the day's
 * share spent; `unavailable`, no engine or any other failure. The piece stays filed either way.
 */
export type StepReadAnswer =
  | {
      ok: true
      values: Record<string, string | null>
      count: number
      /** The faces the file shows, when `core` says (`front`, `back`, `both`). */
      sides?: string | null
    }
  | { ok: false; unread: 'readings' | 'unavailable' }

const READERS = {
  identity: partner.identityReading,
  address: partner.addressReading,
  bank: partner.bankReading,
} as const

/**
 * The piece a step of PAR-24 rests on, read once filed on the client's file (one reading of the
 * day's share): its values are proposed to the adviser, who checks them (D2 v107, « la pièce
 * d'abord »). Nothing read is written here: the step's own save writes what the form holds.
 */
export async function readStepPiece(input: {
  fileId: unknown
  piece: unknown
  documentId: unknown
}): Promise<StepReadAnswer> {
  const { fileId, documentId, piece } = input
  if (typeof fileId !== 'string' || !UUID.test(fileId)) return { ok: false, unread: 'unavailable' }
  if (typeof documentId !== 'string' || !UUID.test(documentId)) {
    return { ok: false, unread: 'unavailable' }
  }
  if (piece !== 'identity' && piece !== 'address' && piece !== 'bank') {
    return { ok: false, unread: 'unavailable' }
  }
  const answer = await READERS[piece](fileId, { documentId }).catch(() => null)
  if (answer?.status === 429) return { ok: false, unread: 'readings' }
  if (answer?.status !== 200) return { ok: false, unread: 'unavailable' }
  const { read, documentId: _id, sides, ...rest } = answer.body as Record<string, unknown>
  const values: Record<string, string | null> = {}
  for (const [k, v] of Object.entries(rest)) {
    if (k === 'error' || k === 'fields') continue
    values[k] = typeof v === 'string' && v.trim() !== '' ? v : null
  }
  return {
    ok: true,
    values,
    count: typeof read === 'number' ? read : 0,
    ...(sides === 'front' || sides === 'back' || sides === 'both' ? { sides } : {}),
  }
}
