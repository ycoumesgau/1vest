'use server'

import { revalidatePath } from 'next/cache'
import { redirect } from 'next/navigation'
import { partner } from '../../lib/core'

const ID = /^[0-9a-f-]{36}$/i
/** The pages that hold an entity's line: a client's, a household's (D2 v217 state 2). */
const PAGE = /^\/clients\/(foyers\/)?[0-9a-f-]{36}$/i

/**
 * D2 v217 state 1: opening a message in the panel marks it read for the reader; the page that
 * holds the entity's line, its dot in PAR-20 and the bell are read again. Not a recipient, or
 * `core` refuses: nothing.
 */
export async function readEntityMessage(
  entityId: string,
  messageId: string,
  page: string,
): Promise<boolean> {
  if (!ID.test(String(entityId)) || !ID.test(String(messageId)) || !PAGE.test(String(page)))
    return false
  const answer = await partner.markClientMessage(entityId, messageId, 'read')
  if (answer.status !== 200) return false
  revalidatePath(page, 'layout')
  revalidatePath('/clients')
  return true
}

/** « Marquer comme non lu »: the reader's mark set back; the panel stays open on it, unread. */
export async function keepEntityUnread(
  entityId: string,
  messageId: string,
  page: string,
): Promise<void> {
  if (!ID.test(String(entityId)) || !ID.test(String(messageId)) || !PAGE.test(String(page))) return
  await partner.markClientMessage(entityId, messageId, 'unread')
  revalidatePath(page, 'layout')
  revalidatePath('/clients')
  redirect(`${page}?societe=${entityId}&message=${messageId}&garde=1`)
}
