'use server'

import { revalidatePath } from 'next/cache'
import { at, ID, write } from '@/lib/core'
import { type Done, done } from '@/lib/done'
import type { ItemMessage } from '@/lib/entity-file'
import { dossierPath, holderOf } from '@/lib/file-key'
import { sayer } from '@/lib/text'
import { readItemThread } from '@/lib/tunnel'

export type { Done }

/**
 * INV-61's writes (D1 (suite) v20), each one call of `core` with the session, which decides
 * whether the reader may: its answer comes back as it is, and the step says a refusal where it
 * happened. Only the values the screen knows leave the portal.
 */

const refused = { ok: false, status: 400 } as const

/** The pages to read again: the order's tunnel, or the entity's file outside an order (#1176). */
const again = (id: string) =>
  holderOf(id)
    ? revalidatePath(dossierPath(id), 'layout')
    : revalidatePath(`/engagement/${id}`, 'layout')
/** `core`'s bound of a reason or a message (`TEXT_MAX`). */
const TEXT_MAX = 2000

/** « Attribuer à … »: the piece given to someone of the team; `core` checks who may take it. */
export async function assignItem(id: string, requirementId: string, userId: string): Promise<Done> {
  if (!ID.test(requirementId) || !ID.test(userId)) return refused
  const answer = await write(at`requirements/${requirementId}/assignee`, { userId })
  again(id)
  return done(answer)
}

/** « Demander la dispense »: the reason, required, 2 000 characters at most. */
export async function askWaiver(id: string, requirementId: string, reason: string): Promise<Done> {
  const text = typeof reason === 'string' ? reason.trim() : ''
  if (!ID.test(requirementId)) return refused
  if (!text) return { ok: false, status: 400, fields: { reason: 'required' } }
  if (text.length > TEXT_MAX) return { ok: false, status: 400, fields: { reason: 'too_long' } }
  const answer = await write(at`requirements/${requirementId}/waiver-request`, { reason: text })
  again(id)
  return done(answer)
}

/** One message of an item's thread, worded for the reader (D1 (suite) v20 state 4). */
export type ThreadLine = {
  id: string
  who: string
  initials?: string
  time: string
  dateTime: string
  mine: boolean
  body: string
}

/**
 * An item's thread, oldest first, and whether the reader may write in it (only where 1vest
 * asked something); null when `core` refuses it or fails, which the window says.
 */
export async function threadOf(
  requirementId: string,
): Promise<{ lines: ThreadLine[]; canWrite: boolean } | null> {
  if (!ID.test(requirementId)) return null
  const answer = await readItemThread(requirementId).catch(() => null)
  if (!answer) return null
  const x = await sayer()
  return {
    canWrite: answer.canWrite,
    lines: answer.messages.map((m: ItemMessage) => ({
      id: m.id,
      who: m.author.you
        ? x.say('inv.ef.thread.you.who')
        : m.author.onevest
          ? x.say('inv.ef.thread.onevest')
          : m.author.name,
      ...(m.author.onevest ? { initials: x.say('inv.ef.thread.onevest.initials') } : {}),
      time: x.say('inv.ef.thread.at', { date: x.day(m.at), time: x.hour(m.at) }),
      dateTime: m.at,
      mine: m.author.you,
      body: m.waiver ? x.say('inv.ef.thread.waiver', { body: m.body }) : m.body,
    })),
  }
}

/** « Votre réponse »: a message in the item's open request; `core` refuses it where none is. */
export async function replyItem(id: string, requirementId: string, body: string): Promise<Done> {
  const text = typeof body === 'string' ? body.trim() : ''
  if (!ID.test(requirementId) || !text || text.length > TEXT_MAX) return refused
  const answer = await write(at`requirements/${requirementId}/messages`, { body: text })
  again(id)
  return done(answer)
}

/**
 * « Continuer » on a file 1vest already validated (D1 (suite) v20 state 7): the order goes to
 * 1vest's review of the entity for this subscription (`start_kyb`), and on to the commitment.
 */
export async function startReview(id: string): Promise<Done> {
  if (!ID.test(id)) return refused
  const answer = await write(at`subscriptions/${id}/actions/start_kyb`, {})
  revalidatePath(`/engagement/${id}`, 'layout')
  return done(answer)
}
