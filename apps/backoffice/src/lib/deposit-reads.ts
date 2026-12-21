import { callCore, caller } from '@1vest/portal/server'
import type { Deposit, DepositAudience } from './deposit'

/** BO-71's reads of `core` (`GET /v1/backoffice/documents/deposits`, `…/{id}/audience`). */

/** The caller's open deposit; `null` for none; `undefined` when `core` refuses it. */
export async function openDepositOf(): Promise<Deposit | null | undefined> {
  const response = await callCore('backoffice/documents/deposits', { ...(await caller()) })
  if (response.status >= 500) throw new Error(`core answered ${response.status}`)
  if (response.status !== 200) return undefined
  return ((await response.json()) as { deposit: Deposit | null }).deposit
}

/** « Qui verra quoi »: each accepted file counted; `null` when `core` could not count. */
export async function depositAudience(id: string): Promise<DepositAudience[] | null> {
  const response = await callCore(`backoffice/documents/deposits/${id}/audience`, {
    ...(await caller()),
  })
  if (response.status !== 200) return null
  return ((await response.json()) as { files: DepositAudience[] }).files
}
