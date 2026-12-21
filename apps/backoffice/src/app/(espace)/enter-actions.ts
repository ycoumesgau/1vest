'use server'

import { loadCommunes } from '@1vest/places'
import { PATHS } from '@1vest/portal/server'
import { revalidatePath } from 'next/cache'
import { redirect } from 'next/navigation'
import { outcome, withParam } from '../../lib/answers'
import { bo, holderOf, subscriptionOf, write } from '../../lib/core'
import {
  adviserCallable,
  enterable,
  enterBody,
  entriesOf,
  MAX_RESIDENCES,
  type Posted,
  type Reading,
  type Residence,
  readingState,
  TYPED_KEYS,
} from '../../lib/enter'
import { BANK_FIELDS, ID_FIELDS } from '../../lib/enter-identity'
import { proofMonthsOf } from '../../lib/enter-proof'
import { communeNamed } from '../../lib/enter-reading'
import { parisDay, parisHour } from '../../lib/holders'
import { ownPath } from '../../lib/paths'
import { words } from '../../lib/say'

/**
 * « Saisir pour le compte de » (D3 v114 `BO-21-saisir-envoye`, v127 `BO-21-saisir-*`): the piece
 * received is filed as it came, read, then the entry is saved on the holder's file with its
 * source, its day and its reason. `core` decides each step; the holder and the file are read
 * again here from the order, never taken from the form.
 */

/**
 * The order's holder and current file, as `core` serves them to this session, when the order
 * takes an entry as the menu offers it: sent and not ended, an entry offered on the file, and
 * no paper form waiting (D3 v111 `BO-21-papier-390-actions`). A dialog left open, or a direct
 * call, is held to the same gates.
 */
async function placeOf(subscriptionId: string) {
  const s = await subscriptionOf(subscriptionId)
  const holder = s?.holderId ? await holderOf(s.holderId) : null
  const file = holder?.file ? await bo.file(holder.file.id) : null
  if (!s || !holder || !file || s.paperSignature) return null
  if (!enterable(s.status, entriesOf(file.staffEnters ?? []))) return null
  return { s, holderId: holder.id, file }
}

/** Whether a document is a piece received for this order, as `fileReceived` files it. */
async function receivedPiece(
  holderId: string,
  subscriptionId: string,
  documentId: string,
  /** The channel the piece must have come by, when another piece names it. */
  source?: string,
) {
  const docs = documentId ? await bo.holderDocuments(holderId) : null
  return !!docs?.some(
    (d) =>
      d.id === documentId &&
      d.category === 'correspondence' &&
      d.subscriptionId === subscriptionId &&
      // Filed by the staff, as `core`'s reading asks: never an adviser's piece of the order.
      d.uploadedBySide === 'staff' &&
      (d.source === 'email' || d.source === 'post') &&
      (!source || d.source === source),
  )
}

/**
 * Step 1 of the piece: `core` gives a signed URL of its bucket for the holder's order, which the
 * browser sends the bytes to, so they never pass through the portal's function.
 */
export async function prepareReceived(
  subscriptionId: string,
  file: { mimeType: string; sizeBytes: number },
): Promise<{ key: string; url: string } | { error: string }> {
  const place = await placeOf(subscriptionId)
  if (!place) return { error: 'unavailable' }
  const upload = await write<{ key?: string; url?: string }>('documents/uploads', {
    holderId: place.holderId,
    subscriptionId,
    mimeType: file.mimeType,
    sizeBytes: file.sizeBytes,
  })
  // The day's uploads of the account are spent (#216): said apart, it lasts until midnight.
  if (upload.status === 429 && upload.body.error === 'daily_cap') return { error: 'daily_cap' }
  // A type or a size `core` does not take.
  if (upload.status === 400) return { error: 'content' }
  if (upload.status !== 201 || !upload.body.key || !upload.body.url) return { error: 'unavailable' }
  return { key: upload.body.key, url: upload.body.url }
}

/**
 * Step 2: the bytes are there; the piece is filed among the holder's documents as it came
 * (`correspondence`, by e-mail or post). From then on the entry may be saved: the reading that
 * follows only proposes.
 */
export async function fileReceived(
  subscriptionId: string,
  piece: { key: string; mimeType: string; title: string; source: string },
): Promise<{ documentId: string; pages: number | null } | { error: string }> {
  const place = await placeOf(subscriptionId)
  if (!place) return { error: 'unavailable' }
  if (piece.source !== 'email' && piece.source !== 'post') return { error: 'invalid' }
  const filed = await write<{ id?: string; pageCount?: unknown }>('documents', {
    holderId: place.holderId,
    subscriptionId,
    key: piece.key,
    mimeType: piece.mimeType,
    title: piece.title,
    category: 'correspondence',
    source: piece.source,
  })
  if (filed.status === 401) redirect(PATHS.signIn)
  if (filed.status !== 201 || !filed.body.id) {
    return { error: outcome(filed.status, filed.body) ?? 'failed' }
  }
  // How many pages `core` counted (#385): none when it could not count them.
  const pages = filed.body.pageCount
  return {
    documentId: filed.body.id,
    pages: Number.isInteger(pages) && (pages as number) > 0 ? (pages as number) : null,
  }
}

/**
 * Step 3 (ADR of 30/11/2026, received reading; `core` #344): `core` reads the piece filed
 * (`received-reading`); the dialog fills the entry's empty fields, for the person to check.
 */
export async function readReceived(subscriptionId: string, documentId: string) {
  // Held to the same gates as the other steps: a reading is paid for (`CAPS`).
  const place = await placeOf(subscriptionId)
  if (!place || !(await receivedPiece(place.holderId, subscriptionId, documentId))) {
    return readingState(null)
  }
  const read = await write<Partial<Reading>>(
    `subscriptions/${encodeURIComponent(subscriptionId)}/received-reading`,
    { documentId },
  ).catch(() => null)
  // A birth in France is entered by its commune (INV-41): found here by the name read, once.
  const id = read?.status === 200 ? read.body.identity : null
  if (id && id.birthCountry === 'FR' && id.birthPlace) {
    const commune = communeNamed(id.birthPlace, await loadCommunes())
    id.birthCommune = commune?.code ?? null
    id.birthTown = commune?.name ?? null
  }
  return readingState(read)
}

/** « Retirer le document »: the piece filed is taken off the holder's documents. */
export async function removeReceived(
  subscriptionId: string,
  documentId: string,
): Promise<{ ok: boolean }> {
  // Only a piece received for this order's holder, as this dialog files it: never another
  // document of the file.
  const place = await placeOf(subscriptionId)
  if (!place || !(await receivedPiece(place.holderId, subscriptionId, documentId))) {
    return { ok: false }
  }
  // `core` removes a document with a reason, kept with the removal (`deleteDocument`).
  const { say } = await words()
  const answer = await write(
    `documents/${encodeURIComponent(documentId)}`,
    { reason: say('bo.enter.remove.reason') },
    'DELETE',
  )
  return { ok: answer.status >= 200 && answer.status < 300 }
}

/** What the dialog keeps after a refusal: its code, and what it says. */
export type EnterState = { error: string; message: string } | null

/** A refusal as the dialog says it: its own text, its kind's, or the generic one. */
async function refused(error: string): Promise<EnterState> {
  const { say } = await words()
  const message =
    say(`bo.error.${error}`) || say(`bo.error.${error.split('.')[0]}`) || say('bo.error.failed')
  return { error, message }
}

const text = (form: FormData, name: string) => {
  const value = form.get(name)
  return typeof value === 'string' ? value : ''
}

/**
 * The countries of tax residence posted, in their order (`residence.0.country`, `.mode`, `.tin`,
 * `.reason`, `.other`), up to one more than `core` keeps, so that too many is said, not cut.
 */
function residencesOf(form: FormData): Residence[] {
  const rows: Residence[] = []
  for (let i = 0; i <= MAX_RESIDENCES && form.has(`residence.${i}.country`); i++) {
    const at = (name: string) => text(form, `residence.${i}.${name}`)
    rows.push({
      country: at('country'),
      mode: at('mode') === 'none' ? 'none' : 'tin',
      tin: at('tin'),
      reason: at('reason'),
      other: at('other'),
    })
  }
  return rows
}

/**
 * « Enregistrer la saisie »: the entry checked here, then saved by `core` on the holder's file,
 * with the source, the day received and the reason. A refusal stays in the dialog with what
 * was typed; a save goes back to the page, which says it.
 */
export async function enterAction(_: EnterState, form: FormData): Promise<EnterState> {
  const subscriptionId = text(form, 'subscription')
  const back = ownPath(text(form, 'back'), `/souscriptions/${subscriptionId}`)
  const place = await placeOf(subscriptionId)
  if (!place) return refused('unavailable')
  const posted: Posted = {
    entry: text(form, 'entry'),
    source: text(form, 'source'),
    documentId: text(form, 'documentId'),
    readingOf: text(form, 'readingOf'),
    otherSide: { documentId: text(form, 'otherDocumentId'), side: text(form, 'otherSide') },
    received: text(form, 'received'),
    reason: text(form, 'reason'),
    fields: Object.fromEntries(TYPED_KEYS.map((k) => [k, text(form, k)])),
    origins: form.getAll('sourceOfFunds').filter((v): v is string => typeof v === 'string'),
    residences: residencesOf(form),
    identity: Object.fromEntries(ID_FIELDS.map((k) => [k, text(form, `id.${k}`)])),
    bank: Object.fromEntries(BANK_FIELDS.map((k) => [k, text(form, `bank.${k}`)])),
    title: text(form, 'title'),
  }
  const offered = entriesOf(place.file.staffEnters ?? [])
  const block = (kind: string | null) =>
    kind ? (place.file.blocks.find((b) => b.kind === kind)?.data ?? null) : null
  const entry = offered.find((e) => e.key === posted.entry)
  // How old a proof of address may be, as BO-94 holds it (D3 v138 `-justificatif-etats`).
  if (entry?.key === 'residence' && posted.fields.proofType) {
    const choices = await bo.fileChoices()
    // Not read, the age the dialog showed cannot be held: never a proof dropped on a guess.
    if (!choices) return refused('failed')
    posted.proofMonths = proofMonthsOf(choices)
  }
  const read = enterBody(posted, offered, block(entry?.block ?? null), parisDay(), parisHour())
  if ('error' in read) return refused(read.error)
  // « Au téléphone avec » her adviser only on an order an adviser follows, not a direct one.
  if (read.body.callee === 'adviser' && !adviserCallable(place.s)) {
    return refused('invalid.callee.required')
  }
  // The piece named is one received for this order, filed by this dialog's first step; a call
  // names none (D3 v127 `-telephone`: « Sans pièce »). The piece alone is published as it is, so
  // it came by the channel the form says.
  if (
    read.body.source !== 'phone' &&
    !(await receivedPiece(
      place.holderId,
      subscriptionId,
      posted.documentId,
      read.kind ? undefined : read.body.source,
    ))
  ) {
    return refused('invalid.document.required')
  }
  // A card's other side, its own piece received for this order, by the same channel.
  const other = posted.otherSide?.documentId
  if (
    other &&
    (posted.entry !== 'identity' ||
      !(await receivedPiece(place.holderId, subscriptionId, other, read.body.source)))
  ) {
    return refused('invalid.document.required')
  }
  // « Une pièce reçue, sans champ » (D3 v136 `-piece`) writes no block: `core` publishes the piece
  // filed held, with the reason, the day received and the title she reads (#353).
  if (!read.kind) {
    const { documentId, reason, receivedAt, title } = read.body
    // Always there: an e-mail or a letter names its piece (`enterBody`), checked above.
    if (!documentId) return refused('unavailable')
    const filed = await write(`documents/${encodeURIComponent(documentId)}/publish`, {
      reason,
      receivedAt,
      title,
    })
    if (filed.status === 401) redirect(PATHS.signIn)
    // A piece already published: said as the piece's own (« déjà classée »), not as a status any
    // other object shares (a share class answers the same 409).
    const published =
      filed.status === 409 &&
      (filed.body as { error?: string; status?: string }).error === 'wrong_status' &&
      (filed.body as { status?: string }).status === 'published'
    const error = published ? 'conflict.piece.published' : outcome(filed.status, filed.body)
    if (error) return refused(error)
    revalidatePath('/', 'layout')
    // The toast names the piece by the title she reads (D3 v136 `-piece-classee`).
    redirect(withParam(withParam(back, 'piece', documentId), 'fait', 'enter.piece'))
  }
  const answer = await write(
    `files/${encodeURIComponent(place.file.id)}/blocks/${encodeURIComponent(read.kind)}`,
    read.body,
    'PUT',
  )
  if (answer.status === 401) redirect(PATHS.signIn)
  const error = outcome(answer.status, answer.body)
  if (error) return refused(error)
  revalidatePath('/', 'layout')
  // The toast says whether a proof of address went with it (D3 v138 `-justificatif-etats`, 8).
  const proof = (read.body.data as { proof?: { documentId?: string } } | undefined)?.proof
  const withProof =
    posted.entry === 'residence' && !!posted.documentId && proof?.documentId === posted.documentId
  redirect(withParam(back, 'fait', `enter.${posted.entry}${withProof ? '.proof' : ''}`))
}
