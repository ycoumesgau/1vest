'use server'

import { redirect } from 'next/navigation'
import { holderId, ID, write } from '@/lib/core'
import { type Done, done } from '@/lib/done'

/**
 * INV-31 « Souscrire »: opens a draft of the session's holder in the class, without an amount
 * (`core` decides the channel: advised when the holder has an adviser), then the journey's first
 * step (INV-50). `core` refuses a class not open to the session, and a direct client's draft on
 * a fund subscribed through an adviser only (#248: 400 `fields.shareClassId: 'adviser_only'`). A
 * refusal is said on the page, never hidden.
 */
export async function startSubscription(shareClassId: string, _before: Done | null): Promise<Done> {
  const holder = await holderId()
  if (!holder) return { ok: false, status: 403 }
  const answer = await write<{ id?: string }>('subscriptions', { holderId: holder, shareClassId })
  // Only an id of `core`'s own form goes into the path, as every other id the portal reads.
  const id = answer.status === 201 ? answer.body.id : undefined
  if (id && ID.test(id)) redirect(`/souscrire/${id}/informations`)
  return answer.status === 201 ? { ok: false, status: 502 } : done(answer)
}

/**
 * « Souscrire » of an LP team member (the owner, 7 December 2026): opens an institutional
 * subscription of its group in the class, which `core` starts at INV-60 and tells sales of,
 * then the tunnel's first phase, the vehicle. `core` refuses a member who may not prepare.
 */
export async function startInstitutional(
  clientGroupId: string,
  fundId: string,
  shareClassId: string,
  _before: Done | null,
): Promise<Done> {
  const answer = await write<{ id?: string }>('subscriptions', {
    clientGroupId,
    fundId,
    shareClassId,
  })
  // The tunnel's vehicle phase (`phasePath`), with only an id of `core`'s own form in the path.
  const id = answer.status === 201 ? answer.body.id : undefined
  if (id && ID.test(id)) redirect(`/engagement/${id}/entite`)
  return answer.status === 201 ? { ok: false, status: 502 } : done(answer)
}
