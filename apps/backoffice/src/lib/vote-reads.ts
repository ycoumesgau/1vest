import { callCore, caller } from '@1vest/portal/server'
import type { AssemblyVote } from './votes'

/** The vote of an assembly; `null` when `core` refuses the read or serves none. */
export async function assemblyVote(eventId: string): Promise<AssemblyVote | null> {
  const response = await callCore(`backoffice/fund-events/${encodeURIComponent(eventId)}/vote`, {
    ...(await caller()),
  })
  if (response.status >= 500) throw new Error(`core answered ${response.status}`)
  return response.status === 200 ? ((await response.json()) as AssemblyVote) : null
}

/** BO-82 « Résultat en PDF »: a closed vote's result, as `core` prints it. */
export async function voteResultPdf(eventId: string, locale: string) {
  return callCore(`backoffice/fund-events/${encodeURIComponent(eventId)}/vote/pdf`, {
    ...(await caller()),
    query: { locale },
  })
}
