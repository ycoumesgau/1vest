import { isoDay, parisDay } from './file-blocks'

/**
 * « Rencontre avec le client » and « Note pour 1vest », typed at step 1 of PAR-24 as D2 draws
 * them, and given to `core` only with « Envoyer au client » (`send_to_holder`, PR #256: the file
 * has no place for them before). Until then they stay in this browser's tab, by file; nothing
 * reaches `core` before the sending.
 */
export type MetStatement = { stated: boolean; on: string; note: string }

// By file and by adviser (their user id, never a name two may share): another adviser signed in on the same tab never finds this one's
// statement ticked as theirs (reviewer-risk, round 1).
const KEY = (fileId: string, who: string) => `par-file-send:${fileId}:${who}`
const EMPTY: MetStatement = { stated: false, on: '', note: '' }

export function readStatement(fileId: string, who: string): MetStatement {
  try {
    const raw = globalThis.sessionStorage?.getItem(KEY(fileId, who))
    if (!raw) return EMPTY
    const value = JSON.parse(raw) as Partial<MetStatement>
    return {
      stated: value.stated === true,
      on: typeof value.on === 'string' ? value.on : '',
      note: typeof value.note === 'string' ? value.note : '',
    }
  } catch {
    return EMPTY
  }
}

export function writeStatement(fileId: string, who: string, value: MetStatement) {
  try {
    globalThis.sessionStorage?.setItem(KEY(fileId, who), JSON.stringify(value))
  } catch {
    // A private window may refuse storage: the step still works, the values stay on screen.
  }
}

export function clearStatement(fileId: string, who: string) {
  try {
    globalThis.sessionStorage?.removeItem(KEY(fileId, who))
  } catch {}
}

/** The meeting's day as `core` takes it: a real day, not after today in Paris; else why not. */
export function meetingDay(
  statement: MetStatement,
  today = new Date(),
): { iso: string } | { error: 'required' | 'invalid' | 'in_future' } | null {
  if (!statement.stated) return null
  if (!statement.on.trim()) return { error: 'required' }
  const iso = isoDay(statement.on)
  if (!iso) return { error: 'invalid' }
  if (iso > parisDay(today)) return { error: 'in_future' }
  return { iso }
}
