'use server'

import { locale as localeOf, PATHS } from '@1vest/portal/server'
import { revalidatePath } from 'next/cache'
import { redirect } from 'next/navigation'
import { outcome, withParam } from '../../../../lib/answers'
import { holdingKey, type InstructionProposal } from '../../../../lib/attributions'
import { write } from '../../../../lib/core'
import { dayOfInput } from '../../../../lib/events'
import { formatsOf } from '../../../../lib/formats'

/**
 * BO-85's writes (D3 v145 `BO-85-attributions`, `BO-85-changement`): the client's instruction
 * sent to `core`'s signed URL and read, the change of firm it asks, and « Sans cabinet » on a
 * line of « À attribuer ». `core` decides every right (the middle office's
 * `attribution.change`) and every rule (an issued quarter never changes).
 */
const PAGE = '/partenaires/attributions'

const text = (form: FormData, name: string) => {
  const value = form.get(name)
  return typeof value === 'string' ? value.trim() : ''
}

/** What a refusal of `core` says, in the caller's language: the dialog keeps its entry. */
async function refusal(answer: { status: number; body: Parameters<typeof outcome>[1] }) {
  const code = outcome(answer.status, answer.body) ?? 'failed'
  const { say } = formatsOf(await localeOf('backoffice'))
  return say(`bo.error.attrib.${code}`) || say(`bo.error.${code}`) || say('bo.error.failed')
}

/** Step 1: `core`'s signed URL for the instruction, counted among the day's uploads (#160). */
export async function prepareInstruction(
  _place: null,
  file: { mimeType: string; sizeBytes: number },
): Promise<{ key: string; url: string } | { error: string }> {
  const upload = await write<{ key?: string; url?: string }>('attributions/uploads', {
    mimeType: file.mimeType,
    sizeBytes: file.sizeBytes,
  })
  if (upload.status === 401) redirect(PATHS.signIn)
  if (upload.status === 429 && upload.body.error === 'daily_cap') return { error: 'daily_cap' }
  if (upload.status === 400) return { error: 'content' }
  if (upload.status !== 201 || !upload.body.key || !upload.body.url) return { error: 'unavailable' }
  return { key: upload.body.key, url: upload.body.url }
}

/**
 * Step 2: the automatic reading of the instruction dropped, matched by `core` with the holdings
 * and the firms. Nothing is filed before « Enregistrer le changement ».
 */
export async function readInstructionAction(uploaded: {
  key: string
  mimeType: string
}): Promise<InstructionProposal | { error: 'unavailable' | 'daily_cap' | 'content' }> {
  const read = await write<Partial<InstructionProposal>>('attributions/instruction-reading', {
    key: uploaded.key,
    mimeType: uploaded.mimeType,
  })
  if (read.status === 401) redirect(PATHS.signIn)
  if (read.status === 429 && read.body.error === 'daily_cap') return { error: 'daily_cap' }
  if (read.status === 400) return { error: 'content' }
  if (read.status !== 200) return { error: 'unavailable' }
  return read.body as InstructionProposal
}

/** What the dialog posts: the holding, where it goes, from when, why, and the instruction. */
export type ChangeEntry = {
  holderId: string
  shareClassId: string
  fromFirmId: string | null
  operationId: string | null
  /** Null: « Sans cabinet ». */
  firmId: string | null
  /** As typed, `16/08/2026`. */
  effectiveOn: string
  reason: string
  key: string
  mimeType: string
  title: string
  instructionOn: string | null
}

/**
 * « Enregistrer le changement »: the change in `core`, then the page with what happened and the
 * holding's history; a refusal comes back to the dialog, which keeps the instruction and the
 * fields.
 */
export async function changeFirmAction(
  entry: ChangeEntry,
): Promise<{ error: string; field: string | null } | undefined> {
  const effectiveOn = dayOfInput(entry.effectiveOn)
  if (!effectiveOn) {
    const { say } = formatsOf(await localeOf('backoffice'))
    return { error: say('bo.error.attrib.invalid.effectiveOn.invalid'), field: 'effectiveOn' }
  }
  const answer = await write('attributions/changes', {
    holderId: entry.holderId,
    shareClassId: entry.shareClassId,
    fromFirmId: entry.fromFirmId,
    operationId: entry.operationId,
    firmId: entry.firmId,
    effectiveOn,
    reason: entry.reason,
    key: entry.key,
    mimeType: entry.mimeType,
    title: entry.title.replace(/\.[a-z0-9]{2,4}$/i, '').slice(0, 200),
    instructionOn: entry.instructionOn,
  })
  if (answer.status === 401) redirect(PATHS.signIn)
  if (answer.status !== 201) {
    // A refused field is said under it (D3 v172 `BO-85-etats` 6): the dialog's name for it.
    const [field] = Object.keys(answer.body.fields ?? {})
    const named = field === 'firmId' ? 'firm' : field === 'holderId' ? 'holding' : (field ?? null)
    return { error: await refusal(answer), field: named }
  }
  revalidatePath(PAGE)
  const done = entry.operationId ? 'attrib.assigned' : 'attrib.changed'
  redirect(
    `${withParam(PAGE, 'fait', done)}&detention=${holdingKey(entry.holderId, entry.shareClassId)}`,
  )
}

/**
 * « Sans cabinet » on a line of « À attribuer »: a transfer stays outside any statement, or the
 * holding of a firm whose agreement ended leaves it; the reason is required.
 */
export async function keepWithoutFirmAction(form: FormData) {
  const operationId = text(form, 'operationId')
  const answer = await write('attributions/without-firm', {
    ...(operationId
      ? { operationId }
      : {
          holderId: text(form, 'holderId'),
          shareClassId: text(form, 'shareClassId'),
          fromFirmId: text(form, 'fromFirmId'),
        }),
    reason: text(form, 'reason'),
  })
  if (answer.status === 401) redirect(PATHS.signIn)
  const error = outcome(answer.status, answer.body)
  revalidatePath(PAGE)
  if (error) redirect(withParam(PAGE, 'erreur', `attrib.${error}`))
  // The holding kept, shown in the history with its reason (D3 v172 `BO-85-etats` 11).
  const kept = answer.body as { holderId?: string; shareClassId?: string }
  redirect(
    kept.holderId && kept.shareClassId
      ? `${withParam(PAGE, 'fait', 'attrib.kept')}&detention=${holdingKey(kept.holderId, kept.shareClassId)}`
      : withParam(PAGE, 'fait', 'attrib.kept'),
  )
}
