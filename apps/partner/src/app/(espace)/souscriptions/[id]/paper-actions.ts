'use server'

import { type Refusal, refusalOf } from '@1vest/portal/refusal'
import { type PaperReading, partner } from '../../../../lib/core'
import { fileDocument } from '../../../../lib/documents'
import { moveOn } from '../../../../lib/move-on'
import type { Uploaded } from '../../../../lib/upload'

/**
 * D2 PAR-33 « Déposer un bulletin signé sur papier » (#243, core #280): the scans go from the
 * browser to `core`'s signed URL, are filed here on the order, then read; the filing takes the
 * documents read, the day of receipt and the mandate or the turn to the transfer.
 */

/** A scan: just sent (its key), or filed by an earlier reading (its id). */
export type Scan = { uploaded: Uploaded } | { documentId: string }

/** Why a reading or a filing failed, as the dialog says it. */
export type PaperError =
  | Refusal
  | 'plain'
  | 'unavailable'
  | 'readings'
  | 'waiting'
  | 'content'
  | 'differs'
  | 'date'
  | 'scan'
  /** A mandate core does not take for this order (one in force, or no longer a debit). */
  | 'mandate'

export type ReadAnswer =
  | {
      ok: true
      formDocumentId: string
      mandateDocumentId: string | null
      reading: PaperReading
    }
  | {
      ok: false
      error: PaperError
      /** Which scan was refused, when one was. */
      scan?: 'form' | 'mandate'
      /** The scans filed before the refusal: a new try reads them, without sending them again. */
      formDocumentId?: string
      mandateDocumentId?: string | null
    }

const isText = (v: unknown, max = 512): v is string =>
  typeof v === 'string' && v.length > 0 && v.length <= max

/** A scan as the browser describes it: checked in shape here, in substance by `core`. */
function scanOf(v: unknown): Scan | null {
  if (!v || typeof v !== 'object') return null
  const s = v as Record<string, unknown>
  if ('documentId' in s) return isText(s.documentId, 64) ? { documentId: s.documentId } : null
  const u = s.uploaded as Record<string, unknown> | undefined
  if (u && isText(u.key) && isText(u.mimeType, 64) && isText(u.title)) {
    return { uploaded: { key: u.key, mimeType: u.mimeType, title: u.title } }
  }
  return null
}

async function filed(
  scan: Scan,
  place: { holderId: string; subscriptionId: string },
  category: 'signed_paper_form' | 'paper_mandate',
): Promise<{ id: string } | { error: string }> {
  if ('documentId' in scan) return { id: scan.documentId }
  return fileDocument(scan.uploaded, { ...place, category })
}

/**
 * Files one scan on the order as soon as its bytes are at `core`'s signed URL, in its category:
 * its id, which every reading then takes. Filed alone, it is never filed twice.
 */
export async function fileScan(input: {
  id: string
  holderId: string
  which: 'form' | 'mandate'
  uploaded: unknown
}): Promise<{ id: string } | { error: 'content' | 'plain' }> {
  const id = isText(input.id, 64) ? input.id : null
  const holderId = isText(input.holderId, 64) ? input.holderId : null
  const scan = scanOf({ uploaded: input.uploaded })
  if (
    !id ||
    !holderId ||
    !scan ||
    !('uploaded' in scan) ||
    !['form', 'mandate'].includes(input.which)
  ) {
    return { error: 'plain' }
  }
  const stored = await fileDocument(scan.uploaded, {
    holderId,
    subscriptionId: id,
    category: input.which === 'form' ? 'signed_paper_form' : 'paper_mandate',
  })
  if ('error' in stored) return { error: stored.error === 'content' ? 'content' : 'plain' }
  return { id: stored.id }
}

/** A refusal of `core`, by its status and body, in the dialog's words. */
function refusal(status: number, body: { error?: string; feature?: string; gate?: string }) {
  if (status === 429) return 'readings' as const
  if (status === 503) return 'unavailable' as const
  if (status === 409 && body.gate === 'paper_waiting') return 'waiting' as const
  return refusalOf(status) ?? ('plain' as const)
}

/**
 * Files the scans not filed yet on the order, then reads them (one reading of the day's cap,
 * `core` counts it). The scans filed stay filed on a refusal, and come back to the dialog.
 */
export async function readScans(input: {
  id: string
  holderId: string
  form: unknown
  mandate?: unknown
}): Promise<ReadAnswer> {
  const id = isText(input.id, 64) ? input.id : null
  const holderId = isText(input.holderId, 64) ? input.holderId : null
  const form = scanOf(input.form)
  const mandate = input.mandate ? scanOf(input.mandate) : null
  if (!id || !holderId || !form || (input.mandate && !mandate)) return { ok: false, error: 'plain' }
  const place = { holderId, subscriptionId: id }
  const formDoc = await filed(form, place, 'signed_paper_form')
  if ('error' in formDoc) {
    return { ok: false, scan: 'form', error: formDoc.error === 'content' ? 'content' : 'plain' }
  }
  const mandateDoc = mandate ? await filed(mandate, place, 'paper_mandate') : null
  if (mandateDoc && 'error' in mandateDoc) {
    return {
      ok: false,
      scan: 'mandate',
      error: mandateDoc.error === 'content' ? 'content' : 'plain',
      formDocumentId: formDoc.id,
    }
  }
  const mandateDocumentId = mandateDoc && 'id' in mandateDoc ? mandateDoc.id : null
  const answer = await partner.paperReading(id, {
    documentId: formDoc.id,
    ...(mandateDocumentId ? { mandateDocumentId } : {}),
  })
  if (answer.status !== 200 || !answer.body.formChecks) {
    const fields = answer.body.fields ?? {}
    return {
      ok: false,
      // A scan core does not take for this order (not its own, or from before « À signer »).
      error: fields.documentId
        ? 'scan'
        : fields.mandateDocumentId
          ? 'mandate'
          : refusal(answer.status, answer.body),
      ...(fields.documentId ? { scan: 'form' as const } : {}),
      ...(fields.mandateDocumentId ? { scan: 'mandate' as const } : {}),
      formDocumentId: formDoc.id,
      mandateDocumentId,
    }
  }
  const { error: _e, gate: _g, feature: _f, ...reading } = answer.body
  return { ok: true, formDocumentId: formDoc.id, mandateDocumentId, reading }
}

/**
 * « Déposer le bulletin »: `file_paper_form` with the scans read, the day of receipt (a Paris
 * day) and the mandate or the turn to the transfer. Back on the order with the toast of
 * PAR-33-papier state 8.
 */
export async function filePaper(input: {
  id: string
  formDocumentId: string
  mandateDocumentId: string | null
  /** « Le client n'a pas signé de mandat papier »: the order turns to the transfer. */
  transfer: boolean
  receivedAt: string
}): Promise<{ error: PaperError } | undefined> {
  const id = isText(input.id, 64) ? input.id : null
  const form = isText(input.formDocumentId, 64) ? input.formDocumentId : null
  const mandate = isText(input.mandateDocumentId, 64) ? input.mandateDocumentId : null
  const day = typeof input.receivedAt === 'string' ? input.receivedAt : ''
  if (!id || !form || !/^\d{4}-\d{2}-\d{2}$/.test(day)) return { error: 'plain' }
  const answer = await partner.act(id, 'file_paper_form', {
    documentId: form,
    receivedAt: day,
    ...(mandate ? { mandateDocumentId: mandate } : {}),
    ...(!mandate && input.transfer === true ? { transfer: true } : {}),
  })
  if (answer.status !== 200) {
    const fields = answer.body.fields ?? {}
    if (fields.receivedAt) return { error: 'date' }
    if (fields.documentId === 'differs') return { error: 'differs' }
    return { error: refusal(answer.status, answer.body) }
  }
  moveOn(`/souscriptions/${id}?papier=1`, `/souscriptions/${id}`)
}
