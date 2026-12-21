// Android says « empreinte ou visage » where the iPhone says Face ID (owner, 2026-12-01, #375):
// the one place a page's Face ID text takes its Android variant.
import type { MessageKey } from '@1vest/i18n'

const PAIRED = {
  'inv.sign.caption': 'inv.sign.caption.android',
  'inv.done.by.face': 'inv.done.by.face.android',
  'inv.sec.faceid': 'inv.sec.faceid.android',
  'inv.sec.faceid.app': 'inv.sec.faceid.app.android',
  'inv.sec.here.faceid': 'inv.sec.here.faceid.android',
  'inv.sec.here.faceid.help': 'inv.sec.here.faceid.help.android',
} as const satisfies Record<string, MessageKey>

export type FaceIdKey = keyof typeof PAIRED

/** The text a page shows for `key` on this phone's biometrics. */
export const onBiometric = (key: FaceIdKey, biometric: 'faceid' | 'android'): MessageKey =>
  biometric === 'android' ? PAIRED[key] : key

/** Both variants of `key`, for a component that picks by the phone it runs on. */
export const onEachBiometric = (key: FaceIdKey, say: (key: MessageKey) => string) => ({
  faceid: say(key),
  android: say(PAIRED[key]),
})

export const FACE_ID_KEYS = Object.keys(PAIRED) as FaceIdKey[]

/**
 * How the order was signed, from the latest signed line (a retail order signed again has two):
 * Face ID or not, and the phone that signed when `core` names it (#494, `platform` beside
 * `method: 'face_id'`); else the mandate's line, signed in the same gesture.
 */
export function signedWith(
  timeline: { action: string; occurredAt: string; after: Record<string, unknown> | null }[],
): { face: boolean; platform?: 'faceid' | 'android' } {
  const latest = (action: string) =>
    timeline
      .filter((l) => l.action === action && typeof l.after?.method === 'string')
      .sort((a, b) => a.occurredAt.localeCompare(b.occurredAt))
      .at(-1)?.after
  const after = latest('subscription.signed') ?? latest('subscription.mandate_signed')
  if (after?.method !== 'face_id') return { face: false }
  const platform =
    after.platform === 'android' ? 'android' : after.platform === 'ios' ? 'faceid' : undefined
  return platform ? { face: true, platform } : { face: true }
}

/**
 * How the mandate in force was signed (D1 `ReglementMandatSigne`, v239 #455): the latest
 * `subscription.mandate_signed` line about that mandate (`after.mandate`, its reference), Face ID
 * with the phone `core` names, or a code by e-mail; null when no line says (a paper mandate is
 * another action).
 */
export function mandateSignedWith(
  timeline: { action: string; occurredAt: string; after: Record<string, unknown> | null }[],
  reference: string,
): 'code' | 'faceid' | 'android' | null {
  const after = timeline
    .filter(
      (l) =>
        l.action === 'subscription.mandate_signed' &&
        l.after?.mandate === reference &&
        typeof l.after?.method === 'string',
    )
    .sort((a, b) => a.occurredAt.localeCompare(b.occurredAt))
    .at(-1)?.after
  if (!after) return null
  if (after.method !== 'face_id') return 'code'
  return after.platform === 'android' ? 'android' : 'faceid'
}
