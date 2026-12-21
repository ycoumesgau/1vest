'use server'

import { refusedAs } from '@1vest/portal/refusal'
import { partner } from '../../../../../lib/core'
import { fileDocument } from '../../../../../lib/documents'
import {
  DETAIL_MAX,
  EVIDENCE_CATEGORY,
  knownKind,
  ORIGINS,
  type Origin,
  type Proposal,
  SOURCES,
} from '../../../../../lib/fill'
import { moveOn } from '../../../../../lib/move-on'
import type { StepState } from '../../actions'

const text = (form: FormData, name: string) => {
  const value = form.get(name)
  return typeof value === 'string' ? value : null
}

/** A real day of the calendar, « 2026-11-26 »: not « 2026-02-31 ». */
function isDay(text: string) {
  if (!/^(19|20)\d{2}-\d{2}-\d{2}$/.test(text)) return false
  const day = new Date(`${text}T00:00:00Z`)
  return !Number.isNaN(day.getTime()) && day.toISOString().slice(0, 10) === text
}

const parisToday = () =>
  new Intl.DateTimeFormat('en-CA', { timeZone: 'Europe/Paris' }).format(new Date())

const isText = (v: unknown, max = 512): v is string =>
  typeof v === 'string' && v.length > 0 && v.length <= max

/** What the drop of the evidence answers the form (#239). */
export type EvidenceAnswer =
  | {
      ok: true
      /** The evidence filed on the order: « Enregistrer » gives it its origin and day. */
      documentId: string
      /** What the reading proposes; null when it could not read (`unread` says why). */
      reading: (Proposal & { read: number }) | null
      unread?: 'unavailable' | 'readings' | 'failed'
    }
  | { ok: false; error: 'content' | 'plain' | 'closed' }

/**
 * D2 PAR-33-remplir, the document first (#239): the evidence's bytes are at `core`'s signed URL;
 * it is filed on the order at once, as the adviser's, then read (one reading of the day's cap,
 * `core` counts it). Its origin and the day it came are given at « Enregistrer », with the answers.
 * Filed but unread, it stays: the adviser enters the answers, and a new try reads it by its id.
 */
export async function dropEvidence(input: {
  id: unknown
  uploaded?: unknown
  documentId?: unknown
}): Promise<EvidenceAnswer> {
  if (!isText(input.id, 64)) return { ok: false, error: 'plain' }
  const id = input.id
  let documentId: string
  if (input.documentId !== undefined) {
    if (!isText(input.documentId, 64)) return { ok: false, error: 'plain' }
    documentId = input.documentId
  } else {
    const u = (input.uploaded ?? {}) as Record<string, unknown>
    if (!isText(u.key) || !isText(u.mimeType, 64) || !isText(u.title)) {
      return { ok: false, error: 'plain' }
    }
    const current = await partner.subscription(id)
    // No longer the adviser's to fill: nothing is filed on the order.
    if (
      current?.status !== 'awaiting_investor' ||
      current.declarationsAccepted.some((d) => d.key === 'source_of_funds')
    ) {
      return { ok: false, error: 'closed' }
    }
    // The order's own holder, not the browser's.
    const stored = await fileDocument(
      { key: u.key, mimeType: u.mimeType, title: u.title },
      { holderId: current.holderId ?? '', subscriptionId: id, category: EVIDENCE_CATEGORY },
    )
    if ('error' in stored)
      return { ok: false, error: stored.error === 'content' ? 'content' : 'plain' }
    documentId = stored.id
  }
  const read = await partner.evidenceReading(id, { documentId }).catch(() => null)
  if (read?.status === 200) {
    const b = read.body
    return {
      ok: true,
      documentId,
      reading: {
        kind: knownKind(b.kind),
        sourceOfFunds: (b.sourceOfFunds ?? []).filter((c) =>
          (SOURCES as readonly string[]).includes(c),
        ),
        sourceOfFundsDetail: b.sourceOfFundsDetail?.slice(0, DETAIL_MAX) || null,
        read: typeof b.read === 'number' ? b.read : 0,
      },
    }
  }
  // No longer the adviser's to fill (accepted meanwhile, or the order moved).
  if (read?.status === 403 || read?.status === 409) {
    // Filed by this drop and no longer the adviser's to give: it does not stay on the order.
    if (input.documentId === undefined) await partner.withdrawDocument(documentId).catch(() => null)
    return { ok: false, error: 'closed' }
  }
  const unread = read?.status === 429 ? 'readings' : read?.status === 503 ? 'unavailable' : 'failed'
  return { ok: true, documentId, reading: null, unread }
}

/**
 * « Retirer le document » (#239): the evidence dropped and let go before « Enregistrer » is
 * withdrawn from the order, so that a wrong file does not stay on the client's order. `core`
 * takes it only for the adviser's own drop with no origin given yet; any refusal leaves it be.
 */
export async function withdrawEvidence(input: { documentId: unknown }): Promise<void> {
  if (!isText(input.documentId, 64)) return
  await partner.withdrawDocument(input.documentId).catch(() => null)
}

/**
 * D2 PAR-33-remplir, « Enregistrer »: the origin of the funds the client gave, filled for them.
 * With the evidence dropped, `core` gives it where it came from and the day it was received in
 * the same writing as the answers (#239), which the client then accepts alone.
 */
export async function fillForClient(_: StepState, form: FormData): Promise<StepState> {
  const id = text(form, 'id') ?? ''
  const fields: Record<string, string> = {}
  const sources = form.getAll('sourceOfFunds').filter((v): v is string => typeof v === 'string')
  const known = sources.filter((s) => (SOURCES as readonly string[]).includes(s))
  // Unknown or twice the same: core refuses both, so nothing is filed before it would.
  if (known.length === 0 || known.length !== sources.length || new Set(known).size !== known.length)
    fields.sourceOfFunds = 'missing'
  const detail = (text(form, 'sourceOfFundsDetail') ?? '').trim()
  if (detail.length > DETAIL_MAX) fields.sourceOfFundsDetail = 'too_long'
  const evidence = text(form, 'evidenceId')
  const origin = text(form, 'origin')
  const receivedOn = text(form, 'receivedOn')
  if (evidence) {
    if (!origin || !(ORIGINS as readonly string[]).includes(origin)) fields.origin = 'missing'
    if (!receivedOn || !isDay(receivedOn)) fields.receivedOn = 'missing'
    else if (receivedOn > parisToday()) fields.receivedOn = 'future'
  }
  if (Object.keys(fields).length > 0) return { fields }
  const current = await partner.subscription(id)
  // Accepted by the client meanwhile, or no longer theirs to finish: nothing is filled for them.
  if (
    current?.status !== 'awaiting_investor' ||
    current.declarationsAccepted.some((d) => d.key === 'source_of_funds')
  ) {
    return { error: 'closed' }
  }
  const filled = await partner.fill(id, {
    answers: { sourceOfFunds: known, sourceOfFundsDetail: detail },
    ...(evidence
      ? { evidence: { documentId: evidence, source: origin as Origin, receivedAt: receivedOn } }
      : {}),
  })
  // The client accepted the group between the read above and this write: `core` refuses it
  // under its lock (#254), and nothing was written, the evidence's origin neither.
  if (filled.status === 409 && filled.body.gate === 'group_accepted') return { error: 'closed' }
  if (filled.status === 400 && filled.body.fields) {
    const refused = refusedOf(filled.body.fields)
    if (refused) return { fields: refused }
  }
  if (filled.status !== 200) return { error: refusedAs(filled.status) }
  moveOn(`/souscriptions/${id}/remplir`, `/souscriptions/${id}`)
}

/** `core`'s refusals of the evidence (#239), on the form's fields; null for any other. */
function refusedOf(given: Record<string, string>): Record<string, string> | null {
  const fields: Record<string, string> = {}
  for (const [key, code] of Object.entries(given)) {
    if (key === 'evidence.receivedAt') fields.receivedOn = code === 'future' ? 'future' : 'missing'
    else if (key === 'evidence.source') fields.origin = 'missing'
    else if (key === 'evidence.documentId') fields.evidence = 'gone'
    else if (key === 'sourceOfFunds') fields.sourceOfFunds = 'missing'
    else if (key === 'sourceOfFundsDetail') fields.sourceOfFundsDetail = 'too_long'
    else return null
  }
  return Object.keys(fields).length > 0 ? fields : null
}

/** « Envoyer à … pour confirmation »: the client is told the answers wait for them (state 10). */
export async function sendForConfirmation(_: StepState, form: FormData): Promise<StepState> {
  const id = text(form, 'id') ?? ''
  const answer = await partner.act(id, 'send_for_confirmation')
  if (answer.status !== 200) return { error: refusedAs(answer.status) }
  moveOn(`/souscriptions/${id}?confirmation=1`, `/souscriptions/${id}`)
}
