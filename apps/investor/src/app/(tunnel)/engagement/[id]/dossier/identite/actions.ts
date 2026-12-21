'use server'

import { revalidatePath } from 'next/cache'
import { ID, write } from '@/lib/core'
import { type Done, done } from '@/lib/done'
import { type IdentityAnswers, REPORT_LINES, type ReportLine } from '@/lib/entity-identity'
import { dossierPath, fileAt } from '@/lib/file-key'
import { sayer } from '@/lib/text'

export type { Done }

/**
 * INV-62's writes (D1 v269 `IdentiteEntite`, v248 `IdentiteEntiteEtats`), each one call of `core`
 * with the session, which decides whether the reader may and checks every answer: its refusal
 * comes back as it is. Only the values the screen knows leave the portal.
 */

const refused = { ok: false, status: 400 } as const
/** `core`'s bound of a report's text (`TEXT_MAX`). */
const TEXT_MAX = 2000
/** What a piece of the section may be filed as: a justification of the request, of a report. */
const CATEGORIES = ['elective_professional_evidence', 'registry_report_evidence'] as const
export type PieceCategory = (typeof CATEGORIES)[number]

const dossier = (id: string) => revalidatePath(dossierPath(id), 'layout')

/** The answers as the page holds them, whole (`core` replaces the previous ones). */
export async function saveAnswers(id: string, answers: IdentityAnswers): Promise<Done> {
  if (typeof answers !== 'object' || answers === null || Array.isArray(answers)) return refused
  const answer = await write(fileAt(id)`/identity`, { answers }, 'PUT')
  dossier(id)
  return done(answer)
}

/** « Envoyer pour revue »: the section goes to 1vest; `core` refuses it with its reason. */
export async function sendIdentity(id: string): Promise<Done> {
  const answer = await write(fileAt(id)`/sections/identity/review`, {})
  dossier(id)
  return done(answer)
}

/** « Envoyer le signalement »: the line, what is exact, and a piece if one was joined. */
export async function reportError(
  id: string,
  report: { line: ReportLine; text: string; documentId?: string },
): Promise<Done> {
  const text = typeof report?.text === 'string' ? report.text.trim() : ''
  if (!(REPORT_LINES as readonly string[]).includes(report?.line)) return refused
  if (!text) return { ok: false, status: 400, fields: { text: 'required' } }
  if (text.length > TEXT_MAX) return { ok: false, status: 400, fields: { text: 'too_long' } }
  if (report.documentId !== undefined && !ID.test(report.documentId)) return refused
  const answer = await write(fileAt(id)`/identity/report`, {
    lines: [report.line],
    text,
    ...(report.documentId ? { documentId: report.documentId } : {}),
  })
  dossier(id)
  return done(answer)
}

/** Where a piece of the section goes: the entity's holder and its file. */
export type Place = { holderId: string; fileId: string; category: PieceCategory }
const placed = (place: Place) =>
  typeof place?.holderId === 'string' &&
  typeof place.fileId === 'string' &&
  ID.test(place.holderId) &&
  ID.test(place.fileId) &&
  (CATEGORIES as readonly string[]).includes(place.category)

/** Step 1 of a piece: `core` names the place in the bucket and signs its upload. */
export async function preparePiece(
  place: Place,
  file: { mimeType: string; sizeBytes: number },
): Promise<{ ok: boolean; key?: string; url?: string; error?: string }> {
  if (!placed(place) || typeof file?.mimeType !== 'string' || !Number.isFinite(file.sizeBytes))
    return { ok: false }
  const answer = await write<{ key?: string; url?: string; error?: string }>('documents/uploads', {
    holderId: place.holderId,
    investorFileId: place.fileId,
    mimeType: file.mimeType,
    sizeBytes: file.sizeBytes,
  })
  const ok = answer.status === 201 || answer.status === 200
  if (ok) return { ok, key: answer.body?.key, url: answer.body?.url }
  // The day's uploads are spent: the drop zone says so (#227).
  return answer.status === 429 && answer.body?.error === 'daily_cap'
    ? { ok: false, error: 'daily_cap' }
    : { ok: false }
}

/** Step 2: the bytes are in the bucket; `core` checks them and files them in the entity's file. */
export async function filePiece(
  place: Place,
  piece: { key: string; mimeType: string; name: string },
): Promise<{ ok: boolean; id?: string; title?: string }> {
  if (!placed(place) || typeof piece?.key !== 'string' || typeof piece.mimeType !== 'string')
    return { ok: false }
  const name = typeof piece.name === 'string' ? piece.name : ''
  const answer = await write<{ id?: string; title?: string }>('documents', {
    holderId: place.holderId,
    investorFileId: place.fileId,
    key: piece.key,
    category: place.category,
    title: name.trim().slice(0, 200) || place.category,
    mimeType: piece.mimeType,
  })
  const ok = (answer.status === 201 || answer.status === 200) && Boolean(answer.body?.id)
  return ok ? { ok, id: answer.body?.id, title: answer.body?.title } : { ok: false }
}

/** An order in progress whose class no longer waives its minimum (#1298 1 b). */
export type NoLongerWaived = { subscriptionId: string; fund: string; classCode: string }

/**
 * « Quel type de fonds ? » in INV-62's block « Nature de l'entité » (#1298): saved as chosen.
 * `core` refuses it once 1vest has decided, or for an entity that is not a fund; its answer
 * names the orders in progress no longer without minimum.
 */
export async function changeFundType(
  id: string,
  fundType: string,
): Promise<{ ok: boolean; notes: string[]; stale?: boolean }> {
  if (!['aif', 'ucits', 'other'].includes(fundType)) return { ok: false, notes: [] }
  const answer = await write<{ noLongerWaived?: NoLongerWaived[] }>(
    fileAt(id)`/identity/fund-type`,
    { fundType },
    'PUT',
  )
  dossier(id)
  // A 409: 1vest decided, or the file left the team, meanwhile: the page reads it again.
  if (answer.status === 409) return { ok: false, notes: [], stale: true }
  if (answer.status !== 200) return { ok: false, notes: [] }
  // 1 b, said at once under the cards: one line per order in progress.
  const x = await sayer()
  return {
    ok: true,
    notes: (answer.body?.noLongerWaived ?? []).map((o) =>
      x.say('inv.en.fund.no_longer', { fund: o.fund, code: o.classCode }),
    ),
  }
}
