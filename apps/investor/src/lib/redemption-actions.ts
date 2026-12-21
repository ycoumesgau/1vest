'use server'

import { type ChallengeAnswer, challengeFor, faceIdConfirmation } from '@1vest/portal/native/server'
import { redemptionAsk, redemptionCalls } from '@1vest/portal/redemptions/server'

/**
 * INV-26's calls to `core` (lot 7, #439 step 2), as server actions: her code, her own request
 * with it, the request her adviser prepared confirmed with its code, « Annuler ma demande »; in
 * the app, both confirmed with Face ID (D1 v256 #641).
 * Their arguments come from the browser; `redemptionCalls` checks them and `core` decides.
 */
const calls = redemptionCalls('investor')

export async function askRedemptionCode(
  holderId: string,
  act: { requestId: string } | { ask: unknown },
) {
  return calls.askCode(holderId, act)
}

export async function askRedemption(holderId: string, ask: unknown, code: string) {
  const done = await calls.ask(holderId, ask, code)
  return done.ok ? { ok: true as const, id: done.value.id } : done
}

export async function confirmRedemption(id: string, code: string) {
  const done = await calls.confirm(id, code)
  return done.ok ? { ok: true as const, id: done.value.id } : done
}

export async function cancelRedemption(id: string) {
  const done = await calls.cancel(id)
  return done.ok ? { ok: true as const } : done
}

/**
 * In the app (D1 v256 #641): `core`'s challenge for the act a code would confirm, the request her
 * adviser prepared or her own as she fills it in; `core`'s status when it refused it (the sheet
 * offers the code by e-mail, unless `core` refused the act outright: 403, 404, 409); null when
 * none is given.
 */
export async function redemptionChallenge(
  holderId: string,
  act: { requestId: string } | { ask: unknown },
): Promise<ChallengeAnswer> {
  // From the browser: anything but one of the two shapes asks nothing.
  if (typeof act !== 'object' || act === null) return null
  if ('ask' in act) {
    const ask = redemptionAsk(act.ask)
    return ask ? challengeFor({ purpose: 'redemption', holderId, ask }) : null
  }
  if (!('requestId' in act)) return null
  return challengeFor({ purpose: 'redemption', holderId, requestId: act.requestId })
}

/** Her own request, confirmed with the phone's proof over that very act. */
export async function askRedemptionWithFaceId(
  holderId: string,
  ask: unknown,
  message: string,
  proof: string,
) {
  const asked = redemptionAsk(ask)
  if (!asked) return { ok: false as const, status: 400 }
  const how = await faceIdConfirmation(
    { purpose: 'redemption', holderId, ask: asked },
    message,
    proof,
  )
  if (!how) return { ok: false as const, status: 400 }
  const done = await calls.askWithFaceId(holderId, asked, how)
  return done.ok ? { ok: true as const, id: done.value.id } : done
}

/** The request her adviser prepared, confirmed with the phone's proof. */
export async function confirmRedemptionWithFaceId(
  holderId: string,
  requestId: string,
  message: string,
  proof: string,
) {
  const how = await faceIdConfirmation(
    { purpose: 'redemption', holderId, requestId },
    message,
    proof,
  )
  if (!how) return { ok: false as const, status: 400 }
  const done = await calls.confirmWithFaceId(requestId, how)
  return done.ok ? { ok: true as const, id: done.value.id } : done
}
