// The shell's Face ID decisions (#426), with the phone's effects injected so that each path is
// tested off the phone: turning Face ID on and off, a new session, and answering the page's
// `biometric.request`. `App.tsx` gives the effects (the keychain, Face ID, the bridge).
import type { Outcome } from './native/biometrics'
import type { Proof } from './native/signing'
import { drawsOnSession, mayProve } from './secret'

export type FaceIdEffects = {
  /** Face ID's own prompt, for turning it on or off. */
  confirm: () => Promise<Outcome>
  ready: () => Promise<boolean>
  /** A new secret in the keychain, the former deleted; null when the keychain refuses it. */
  draw: () => Promise<string | null>
  drop: () => Promise<void>
  /** Reading the secret behind Face ID, then the HMAC over the message. */
  prove: (message: string) => Promise<Proof>
  setFaceId: (on: boolean) => void
  /** `device` to the page, with the secret when one was just drawn. */
  sendDevice: (signingKey: string | null) => Promise<void>
  haptic: (kind: 'success' | 'error') => void
}

/** Face ID turned on: confirmed by Face ID, then the secret drawn and given once. */
export async function turnOn(fx: FaceIdEffects): Promise<void> {
  const outcome = await fx.confirm()
  fx.setFaceId(outcome === 'ok')
  if (outcome === 'ok') fx.haptic('success')
  await fx.sendDevice(outcome === 'ok' ? await fx.draw() : null)
}

/**
 * Face ID turned off only after a Face ID, or when the phone no longer has it: a page cannot turn
 * it off for someone else. The secret goes with it. True when turned off.
 */
export async function turnOff(fx: FaceIdEffects): Promise<boolean> {
  const outcome = await fx.confirm()
  if (outcome !== 'ok' && outcome !== 'unavailable') return false
  fx.setFaceId(false)
  await fx.drop()
  return true
}

/**
 * A page says « signed in »: a new session (`core` dropped the former secret with its session)
 * draws a new one, Face ID chosen and available (owner, 2026-12-01, #460).
 */
export async function onSignedIn(
  wasSignedIn: boolean,
  faceIdOn: boolean,
  fx: FaceIdEffects,
): Promise<void> {
  if (drawsOnSession(wasSignedIn, faceIdOn, await fx.ready())) await fx.sendDevice(await fx.draw())
}

export type BiometricAnswer =
  | { type: 'biometric.result'; id: string; ok: true; proof: string }
  | {
      type: 'biometric.result'
      id: string
      ok: false
      reason: 'cancelled' | 'failed' | 'unavailable'
    }

/**
 * The answer to `biometric.request`: nothing proved unless Face ID was chosen on this phone; the
 * shell vibrates on a Face ID failure only, the signature's haptic coming from the page once
 * `core` has signed (PRD 11.2, rule 6).
 */
export async function answerBiometric(
  id: string,
  message: string,
  faceIdOn: boolean,
  fx: FaceIdEffects,
): Promise<BiometricAnswer> {
  if (!mayProve(faceIdOn)) return { type: 'biometric.result', id, ok: false, reason: 'unavailable' }
  const answer = await fx.prove(message)
  if (!answer.ok && answer.reason === 'failed') fx.haptic('error')
  return answer.ok
    ? { type: 'biometric.result', id, ok: true, proof: answer.proof }
    : { type: 'biometric.result', id, ok: false, reason: answer.reason }
}
