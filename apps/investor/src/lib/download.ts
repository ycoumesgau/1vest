'use server'

import { api } from '@/lib/core'

/** A document's download address of 300 seconds, asked when the client clicks (`core` logs it). */
export async function downloadUrl(documentId: string): Promise<string | null> {
  return (await api.download(documentId))?.url ?? null
}
