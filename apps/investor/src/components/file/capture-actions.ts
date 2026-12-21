'use server'

import { callCore, caller } from '@1vest/portal/server'
import { named } from '@/lib/capture-texts'
import { ID, write } from '@/lib/core'
import type { PiecePlace } from './actions'

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i

/** What the computer's drop zone follows of its link (capture links ADR). */
export type CaptureLinkState = {
  state: 'waiting' | 'opened' | 'received' | 'finished' | 'expired'
  documentId: string | null
  /** Every photo of the sitting, in order: the first is the piece, the next its other face. */
  documentIds: string[]
}

/**
 * « Photo avec mon téléphone » (MOB-06): `core` makes a link bound to this piece of this file,
 * for ten minutes and one sitting; the page builds the QR code's address from `path` on its own
 * host. Only the session's investor, with `file.fill` on the file, gets one.
 */
export async function openCaptureLink(
  place: PiecePlace,
): Promise<{ ok: true; id: string; path: string } | { ok: false }> {
  if (
    typeof place?.fileId !== 'string' ||
    !ID.test(place.fileId) ||
    typeof place.category !== 'string' ||
    // A request's piece (INV-56) is a « proof » filed on its requirement.
    !(named(place.category) || (place.category === 'proof' && place.requirementId)) ||
    (place.requirementId !== undefined && !ID.test(place.requirementId)) ||
    // A person's piece is on its item (INV-64).
    (place.personId !== undefined && !(ID.test(place.personId) && place.requirementId))
  )
    return { ok: false }
  const answer = await write<{ id?: string; path?: string }>(
    `files/${place.fileId}/capture-links`,
    {
      category: place.category,
      ...(place.requirementId ? { requirementId: place.requirementId } : {}),
      ...(place.personId ? { personId: place.personId } : {}),
    },
  )
  const { id, path } = answer.body
  return answer.status === 201 &&
    typeof id === 'string' &&
    typeof path === 'string' &&
    /^\/capture\/[A-Za-z0-9_-]{43}$/.test(path)
    ? { ok: true, id, path }
    : { ok: false }
}

/** Where the link is: polled by the drop zone; null when `core` refuses or fails. */
export async function captureLinkState(id: string): Promise<CaptureLinkState | null> {
  if (typeof id !== 'string' || !UUID.test(id)) return null
  const response = await callCore(`investor/capture-links/${id}`, await caller()).catch(() => null)
  if (response?.status !== 200) return null
  const body = (await response.json().catch(() => null)) as Partial<CaptureLinkState> | null
  const states = ['waiting', 'opened', 'received', 'finished', 'expired']
  if (!body || typeof body.state !== 'string' || !states.includes(body.state)) return null
  return {
    state: body.state,
    documentId: typeof body.documentId === 'string' ? body.documentId : null,
    documentIds: Array.isArray(body.documentIds)
      ? body.documentIds.filter((d): d is string => typeof d === 'string' && UUID.test(d))
      : [],
  }
}
