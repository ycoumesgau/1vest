'use server'

import { revalidatePath } from 'next/cache'
import { redirect } from 'next/navigation'
import { partner } from '../../../../../lib/core'

const ID = /^[0-9a-f-]{36}$/i

/**
 * D2 v214 state 1: opening a message marks it read for the reader, and the tab's dot, the
 * Synthèse's line and PAR-20's dot are read again. Not a recipient, or `core` refuses: nothing.
 */
export async function readMessage(holderId: string, messageId: string): Promise<boolean> {
  if (!ID.test(String(holderId)) || !ID.test(String(messageId))) return false
  const answer = await partner.markClientMessage(holderId, messageId, 'read')
  if (answer.status !== 200) return false
  revalidatePath(`/clients/${holderId}`, 'layout')
  revalidatePath('/clients')
  return true
}

/** « Marquer comme non lu »: the reader's mark set back; the message stays open, unread. */
export async function keepUnread(holderId: string, messageId: string): Promise<void> {
  if (!ID.test(String(holderId)) || !ID.test(String(messageId))) return
  await partner.markClientMessage(holderId, messageId, 'unread')
  revalidatePath(`/clients/${holderId}`, 'layout')
  revalidatePath('/clients')
  redirect(`/clients/${holderId}/messages?message=${messageId}&garde=1`)
}
