'use server'

import { type Refusal, refusedAs } from '@1vest/portal/refusal'
import { revalidatePath } from 'next/cache'
import {
  FILE_STEPS,
  type FileStepKey,
  nextStep,
  returnTo,
  stepHref,
} from '../../../../../lib/client-file'
import { partner } from '../../../../../lib/core'
import { fileDocument, uploadedIn } from '../../../../../lib/documents'
import {
  blockOf,
  documentsOf,
  isoDay,
  mergeBlock,
  setAt,
  twoSided,
} from '../../../../../lib/file-blocks'
import { dropAt, nulled, refusalsOf, valueAt } from '../../../../../lib/file-write'
import { moveOn } from '../../../../../lib/move-on'

/** What a step of PAR-24 shows back: the fields marked, by name, or a general failure. */
export type FileStepState = {
  error?: 'failed' | Refusal
  fields?: Record<string, string>
  /** The documents sent were tried: their keys are not offered again (#185). */
  spent?: boolean
  /** The documents filed on the client's file by this call, by name: never filed twice. */
  filed?: Record<string, string>
  /** « 10:47 », Paris time, when the step's blocks were written (investor PRD 1.3). */
  saved?: string
} | null

const text = (form: FormData, name: string) => {
  const value = form.get(name)
  return typeof value === 'string' ? value.trim() : ''
}

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i

/** A block of the file as `core` holds it now, or nothing. */
async function blockData(fileId: string, kind: string): Promise<Record<string, unknown>> {
  const file = await partner.file(fileId)
  return file?.blocks?.find((b) => b.kind === kind)?.data ?? {}
}

/** Paris's « 10:47 » now. */
const savedAt = () =>
  new Intl.DateTimeFormat('fr-FR', {
    timeZone: 'Europe/Paris',
    hour: '2-digit',
    minute: '2-digit',
  }).format(new Date())

/**
 * Writes a step of PAR-24 on the client's behalf: its documents filed first, then its blocks,
 * merged into what they hold. `strict` is « Continuer », which checks the step and writes
 * nothing while a field the step asks is empty or wrong; otherwise a save as one types
 * (investor PRD 1.3): what is typed is written, a value `core` refuses is left out and marked.
 */
async function writeStep(form: FormData, strict: boolean): Promise<FileStepState> {
  const holderId = text(form, 'holderId')
  const fileId = text(form, 'fileId')
  const key = text(form, 'step') as FileStepKey
  const step = FILE_STEPS.find((s) => s.key === key)
  if (!holderId || !fileId || !step) return { error: 'failed' }
  const built = blockOf(key, form)
  const before = step.block ? await blockData(fileId, step.block) : {}
  const documents = documentsOf(key, form).map((doc) => {
    const filed = text(form, `${doc.name}.filed`)
    const kept = text(form, `${doc.name}.kept`) === '1' ? valueAt(before, doc.id) : undefined
    return {
      ...doc,
      uploaded: uploadedIn(form, doc.name),
      // An id the browser holds from a save of this visit, or the block's own: `core` checks
      // either is the holder's (`blocks.ts`).
      known: UUID.test(filed) ? filed : typeof kept === 'string' && UUID.test(kept) ? kept : null,
    }
  })
  const marks: Record<string, string> = { ...built.fields }
  for (const doc of documents) {
    // A request's document is given when it is there: the step does not wait on it.
    if (!doc.uploaded && !doc.known && !doc.requirementId) marks[doc.name] = 'missing'
    // A document the block names carries its origin and its date of receipt (#210).
    if (doc.meta !== undefined) {
      const received = text(form, `${doc.name}.receivedOn`)
      if (!received) marks[`${doc.name}.receivedOn`] = 'required'
      else if (!isoDay(received)) marks[`${doc.name}.receivedOn`] = 'date'
    }
  }
  // « Continuer » checks the step before anything is filed or written.
  if (strict && Object.keys(marks).length > 0) return { fields: marks }
  const shown = strict
    ? {}
    : Object.fromEntries(
        // A save as one types marks only what is wrong, not what is not typed yet.
        Object.entries(marks).filter(([, code]) => code !== 'required' && code !== 'missing'),
      )
  const filed: Record<string, string> = {}
  const tried = documents.some((doc) => doc.uploaded)
  const failed = (state: FileStepState): FileStepState => ({
    ...state,
    ...(tried ? { spent: true } : {}),
    ...(Object.keys(filed).length > 0 ? { filed } : {}),
  })
  for (const doc of documents) {
    if (!doc.uploaded) continue
    const stored = await fileDocument(doc.uploaded, {
      holderId,
      investorFileId: fileId,
      category: doc.category,
      ...(doc.requirementId ? { requirementId: doc.requirementId } : {}),
    })
    if ('error' in stored) return failed({ fields: { ...shown, [doc.name]: stored.error } })
    filed[doc.name] = stored.id
  }
  if (built.data) {
    for (const doc of documents) {
      const id = filed[doc.name] ?? doc.known
      if (id && doc.id) setAt(built.data, doc.id, id)
    }
    // One file holding both faces of the card (D2 v176 `PAR-24-verso`): it is the back too.
    // One file as both faces, for a card or a permit only: never a passport (D2 v176).
    if (key === 'identity' && text(form, 'back.same') === '1' && twoSided(text(form, 'docType'))) {
      const front = valueAt(built.data, 'idDocument.documentId')
      if (typeof front === 'string') setAt(built.data, 'idDocument.backDocumentId', front)
    }
    for (const doc of documents) {
      if (doc.meta === undefined) continue
      const at = doc.meta ? `${doc.meta}.` : ''
      setAt(built.data, `${at}source`, text(form, `${doc.name}.source`) || null)
      setAt(built.data, `${at}receivedOn`, isoDay(text(form, `${doc.name}.receivedOn`)))
    }
  }
  const writes: { kind: string; data: Record<string, unknown>; before: Record<string, unknown> }[] =
    []
  if (step.block && built.data) {
    writes.push({ kind: step.block, data: nulled(built.data) as Record<string, unknown>, before })
  }
  if (built.also) {
    const other = await blockData(fileId, built.also.kind)
    writes.push({ kind: built.also.kind, data: built.also.data, before: other })
  }
  const refused: Record<string, string> = {}
  for (const write of writes) {
    // A PUT replaces the whole block: what the step writes is merged into what it holds.
    let data = mergeBlock(write.before, write.data)
    let answer = await partner.saveBlock(fileId, write.kind, data)
    if (!strict && answer.status === 400 && answer.body.fields) {
      // As one types: the values `core` refuses are left out, marked, and the rest is written.
      const given = answer.body.fields as Record<string, string>
      Object.assign(refused, given)
      data = structuredClone(data)
      for (const path of Object.keys(given)) dropAt(data, path)
      answer = await partner.saveBlock(fileId, write.kind, data)
    }
    if (answer.status === 400 && answer.body.fields) {
      const { fields, unmatched } = refusalsOf(answer.body.fields, form)
      return failed({ fields: { ...shown, ...fields }, ...(unmatched ? { error: 'failed' } : {}) })
    }
    if (answer.status !== 200) return failed({ error: refusedAs(answer.status) })
  }
  const { fields, unmatched } = refusalsOf(refused, form)
  return {
    saved: savedAt(),
    ...(Object.keys(filed).length > 0 ? { filed } : {}),
    ...(Object.keys({ ...shown, ...fields }).length > 0 ? { fields: { ...shown, ...fields } } : {}),
    ...(unmatched ? { error: 'failed' as const } : {}),
  }
}

/**
 * A save as one types (investor PRD 1.3): a choice or a document at once, a text when the focus
 * leaves it. Nothing is checked as required; what is wrong is marked.
 */
export async function saveFileDraft(_: FileStepState, form: FormData): Promise<FileStepState> {
  return writeStep(form, false)
}

/**
 * « Continuer » on a step of PAR-24: the step checked and written, its documents filed on the
 * client's file first; then the next step.
 */
export async function saveFileStep(_: FileStepState, form: FormData): Promise<FileStepState> {
  const state = await writeStep(form, true)
  if (!state?.saved || state.fields || state.error) return state
  const key = text(form, 'step') as FileStepKey
  // Opened from PAR-26's « Aider le client »: back to its drawer (D2 v173 `PAR-26-suite` 3).
  const back = returnTo(text(form, 'back'))
  const changed = `/clients/${text(form, 'holderId')}`
  if (back) moveOn(back, changed)
  const next = nextStep(key)
  moveOn(next ? stepHref(text(form, 'holderId'), next) : '/clients', changed)
}

/** What « Envoyer au client » shows back: sent, or why not (the statement's date, the note). */
export type SendState = {
  sent?: boolean
  error?: 'failed' | Refusal
  fields?: Record<string, string>
} | null

/**
 * « Envoyer au client » (D2 PAR-24 · États, state 2): `core` sends the file to the client, who
 * reads it, answers what is theirs, certifies and validates it with a code
 * (`docs/adr/2026-11-30-file-confirmation.md`). With it go the adviser's statement « J'ai
 * rencontré le client » and its date, and « Note pour 1vest », both typed at step 1; a client
 * with no account gets E2 in the adviser's language.
 */
export async function sendFile(_: SendState, form: FormData): Promise<SendState> {
  const fileId = text(form, 'fileId')
  if (!fileId) return { error: 'failed' }
  const met = text(form, 'metInPersonOn')
  const note = text(form, 'note')
  const answer = await partner.fileAction(fileId, 'send_to_holder', {
    ...(met ? { metInPersonOn: met } : {}),
    ...(note ? { note } : {}),
    locale: text(form, 'locale') === 'en' ? 'en' : 'fr',
  })
  if (answer.status === 200 || answer.status === 201) {
    // The banner above the step reads the file again: « En attente du client », not « Brouillon ».
    revalidatePath(`/clients/${text(form, 'holderId')}`, 'layout')
    return { sent: true }
  }
  const fields = answer.body.fields ?? {}
  if (answer.status === 400 && (fields.metInPersonOn || fields.note)) {
    return {
      fields: Object.fromEntries(
        Object.entries(fields).filter(([k]) => k === 'metInPersonOn' || k === 'note'),
      ),
    }
  }
  return { error: refusedAs(answer.status) }
}
