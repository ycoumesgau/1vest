'use server'

import { revalidatePath } from 'next/cache'
import { ID, write } from '@/lib/core'
import { dossierPath, fileAt } from '@/lib/file-key'
import { readEntityFile } from '@/lib/tunnel'

/**
 * A piece deposited on its line, on a section's page of INV-61's file (D1 (suite) v29 point 1):
 * the bytes to the bucket at the place `core` signs, then filed on the item it answers, which
 * `core` marks received. Where it goes is read again here from the file, by the item's id: a line
 * the reader may neither provide nor replace takes nothing, and the portal never trusts a place
 * the page would send. `core` decides again on each write.
 */

/** Refused for its type or content, its size, a send cut short, or the day's cap reached (429). */
export type Refusal = 'type' | 'size' | 'cut' | 'cap'

type Place = {
  holderId: string
  investorFileId?: string
  subscriptionId?: string
  requirementId: string
  category: string
}

async function placeOf(id: string, itemId: string): Promise<Place | null> {
  if (typeof id !== 'string' || typeof itemId !== 'string' || !ID.test(id) || !ID.test(itemId))
    return null
  const file = await readEntityFile(id)
  const item = file?.sections.flatMap((s) => s.items).find((i) => i.id === itemId)
  if (!file || !item || !(item.can.provide || item.can.replace)) return null
  // An item of the file goes in the entity's file; one of this order, on the order.
  if (item.on === 'file' && !file.fileId) return null
  return {
    holderId: file.holderId,
    ...(item.on === 'file' ? { investorFileId: file.fileId as string } : { subscriptionId: id }),
    requirementId: item.id,
    category: item.kind,
  }
}

/** Step 1: `core` names the place in the bucket and signs its upload. */
export async function prepareItemPiece(
  id: string,
  itemId: string,
  file: { mimeType: string; sizeBytes: number },
): Promise<{ ok: true; key: string; url: string } | { ok: false; refused: Refusal }> {
  const place = await placeOf(id, itemId)
  if (!place || typeof file?.mimeType !== 'string' || !Number.isFinite(file.sizeBytes))
    return { ok: false, refused: 'cut' }
  const answer = await write<{ key?: string; url?: string; fields?: Record<string, string> }>(
    'documents/uploads',
    {
      holderId: place.holderId,
      ...(place.investorFileId ? { investorFileId: place.investorFileId } : {}),
      ...(place.subscriptionId ? { subscriptionId: place.subscriptionId } : {}),
      mimeType: file.mimeType,
      sizeBytes: file.sizeBytes,
    },
  )
  const { key, url, fields } = answer.body ?? {}
  if ((answer.status === 201 || answer.status === 200) && key && url) return { ok: true, key, url }
  return { ok: false, refused: answer.status === 429 ? 'cap' : refusalOf(fields) }
}

/** Step 2: the bytes are in the bucket; `core` checks them and files them on the item. */
export async function fileItemPiece(
  id: string,
  itemId: string,
  piece: { key: string; mimeType: string; name: string },
): Promise<{ ok: true; id: string } | { ok: false; refused: Refusal }> {
  const place = await placeOf(id, itemId)
  if (!place || typeof piece?.key !== 'string' || typeof piece.mimeType !== 'string')
    return { ok: false, refused: 'cut' }
  const name = typeof piece.name === 'string' ? piece.name.trim().slice(0, 200) : ''
  const answer = await write<{ id?: string; fields?: Record<string, string> }>('documents', {
    holderId: place.holderId,
    ...(place.investorFileId ? { investorFileId: place.investorFileId } : {}),
    ...(place.subscriptionId ? { subscriptionId: place.subscriptionId } : {}),
    requirementId: place.requirementId,
    key: piece.key,
    category: place.category,
    title: name || place.category,
    mimeType: piece.mimeType,
  })
  revalidatePath(dossierPath(id), 'layout')
  // The piece's id: the rule's dialog names it as the proof ((suite) v31 14 b).
  if ((answer.status === 201 || answer.status === 200) && answer.body?.id)
    return { ok: true, id: answer.body.id }
  return {
    ok: false,
    refused: answer.status === 429 ? 'cap' : refusalOf(answer.body?.fields),
  }
}

/** `core`'s refusal of the bytes (`checkUpload`: type, size, content), else a send cut short. */
function refusalOf(fields: Record<string, string> | undefined): Refusal {
  const why = fields?.file ?? fields?.mimeType ?? fields?.sizeBytes
  if (why === 'type' || why === 'content' || why === 'not_accepted') return 'type'
  if (why === 'size' || why === 'too_large') return 'size'
  return 'cut'
}

/**
 * Step 3, the annual accounts (frame 1f): `core` reads the piece just filed and proposes the
 * three thresholds of « Taille de l'entité ». Nothing to say when it reads nothing: the badge
 * « Reçu » stays, and the thresholds are answered by hand.
 */
export async function readItemAccounts(id: string, itemId: string): Promise<{ ok: boolean }> {
  if (typeof id !== 'string' || typeof itemId !== 'string' || !ID.test(id) || !ID.test(itemId))
    return { ok: false }
  const answer = await write(fileAt(id)`/accounts-reading`, {
    requirementId: itemId,
  })
  revalidatePath(dossierPath(id), 'layout')
  return { ok: answer.status === 200 }
}

/**
 * The ownership chart or the capitalisation table just filed (D1 (suite) v30 point 2): `core`
 * reads it and proposes its links in the graph, dashed. A piece that cannot be read stays « Reçu »;
 * the page says so from INV-63's readings, never an error here.
 */
export async function readItemOwnership(id: string, itemId: string): Promise<{ ok: boolean }> {
  if (typeof id !== 'string' || typeof itemId !== 'string' || !ID.test(id) || !ID.test(itemId))
    return { ok: false }
  const answer = await write(`subscriptions/${id}/entity-file/ownership-reading`, {
    requirementId: itemId,
  })
  revalidatePath(`/engagement/${id}/dossier`, 'layout')
  return { ok: answer.status === 200 }
}
