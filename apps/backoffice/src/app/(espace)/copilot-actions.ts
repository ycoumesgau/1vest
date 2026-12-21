'use server'

import type { DraftOutcome, DraftStatus } from '@1vest/portal/assistant'
import { decideDraft, draftStatus } from '../../lib/copilot'

/**
 * The person's answers to a draft of the copilot (BO-46, BO-24, #437), called from the panel and
 * from BO-24's draft box: `core` checks the draft is the caller's and logs each answer.
 */

/** « Écarter »: recorded, already decided elsewhere, or refused. */
export async function dismissDraft(id: string): Promise<DraftOutcome> {
  return decideDraft(String(id), 'dismiss')
}

/** « Reprendre ce brouillon »: recorded, already decided elsewhere, or refused. */
export async function takeDraft(id: string): Promise<DraftOutcome> {
  return decideDraft(String(id), 'accept')
}

/**
 * These drafts' statuses (the latest ten: a panel shows few, and the latest are in view); one
 * `core` does not find is left out.
 */
export async function draftStates(ids: string[]): Promise<Record<string, DraftStatus>> {
  const asked = (Array.isArray(ids) ? ids : []).map(String).slice(-10)
  const found = await Promise.all(asked.map(async (id) => [id, await draftStatus(id)] as const))
  return Object.fromEntries(found.filter(([, s]) => s !== null)) as Record<string, DraftStatus>
}
