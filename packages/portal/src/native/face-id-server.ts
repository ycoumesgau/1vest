// Face ID in the app (MOB-04; `core`'s `2026-12-01-face-id-proof.md`), on the investor portal's
// server: the phone registered with `core` (#391), the challenge of one act, and the
// confirmation an act sends with its proof (#393). The phone's secret never stays here: it is
// relayed to `core` once. Each call goes with the caller's session, as every call of a portal.
import { createHash } from 'node:crypto'
import { cookies, headers } from 'next/headers'
import { callCore } from '../core'
import { type RedemptionAsk, redemptionAsk } from '../redemptions/server'
import { caller, cookieOptions, SESSION_COOKIE } from '../session'
import { BRIDGE_TAG, challengeAct, readShellMessage } from './grammar'
import { shellPlatformOf } from './web'

/**
 * The phone's biometrics for a page the server renders: Android's « empreinte ou visage » when the
 * request comes from the Android shell, else Face ID (owner, 2026-12-01, #375).
 */
export async function biometricOnServer(): Promise<'faceid' | 'android'> {
  return shellPlatformOf((await headers()).get('user-agent')) === 'android' ? 'android' : 'faceid'
}

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/

async function investor(path: string, method: 'GET' | 'POST', body?: unknown) {
  const response = await callCore(`investor/${path}`, {
    ...(await caller()),
    method,
    ...(body === undefined ? {} : { body }),
  })
  const text = await response.text()
  let parsed: unknown = {}
  try {
    parsed = text ? JSON.parse(text) : {}
  } catch {
    parsed = {}
  }
  return { status: response.status, body: (parsed ?? {}) as Record<string, unknown> }
}

/** The session's device, when it confirms with Face ID; null in a browser or without its secret. */
export async function signingDevice(): Promise<string | null> {
  const me = await investor('me', 'GET')
  const { deviceId, deviceSigning } = me.body
  return me.status === 200 &&
    deviceSigning === true &&
    typeof deviceId === 'string' &&
    UUID.test(deviceId)
    ? deviceId
    : null
}

/** The last state of the phone this session relayed, as a mark: neither the token nor the state. */
const RELAYED = 'iv_inv_device'

/**
 * What the shell said of the phone, read again by the grammar here, sent to `core`
 * (`POST /me/devices`): `core` registers it as the session's, or changes it. A state this session
 * already relayed is not sent again (the shell is asked on each signed-in page); a new session,
 * even on the same phone, relays it again, so that its device and push token are its own; a
 * secret is always sent.
 */
export async function registerDevice(value: unknown): Promise<{ ok: boolean }> {
  if (typeof value !== 'object' || value === null) return { ok: false }
  const message = readShellMessage({ ...value, tag: BRIDGE_TAG })
  if (message?.type !== 'device') return { ok: false }
  const who = await caller()
  if (!who.token) return { ok: false }
  const { signingKey: _secret, ...state } = message
  const mark = createHash('sha256')
    .update(`${who.token}\n${JSON.stringify(state)}`)
    .digest('base64url')
    .slice(0, 32)
  const jar = await cookies()
  if (!message.signingKey && jar.get(RELAYED)?.value === mark) return { ok: true }
  const answer = await investor('me/devices', 'POST', {
    platform: message.platform,
    label: message.label,
    pushToken: message.pushToken,
    biometrics: message.faceId === 'on',
    ...(message.signingKey ? { signingKey: message.signingKey } : {}),
  })
  const ok = answer.status >= 200 && answer.status < 300
  // The session now keeps the app's days (#441): its cookie follows, past the web's hours.
  const ends = Date.parse(String(answer.body.sessionExpiresAt))
  if (ok && Number.isFinite(ends)) {
    const seconds = Math.floor((ends - Date.now()) / 1000)
    if (seconds > 60) jar.set(SESSION_COOKIE, who.token, cookieOptions(seconds))
  }
  if (ok)
    jar.set(RELAYED, mark, {
      httpOnly: true,
      sameSite: 'strict',
      secure: true,
      path: '/',
    })
  return { ok }
}

/**
 * The subject of a challenge: an order (to sign, or its mandate), the holder's file, or a
 * redemption of a holder (INV-26, D1 v256 #641): the request her adviser prepared, by its id, or
 * her own as she fills it in, by its figures (`redemptionAsk`), as its code is asked.
 */
export type FaceIdSubject =
  | { purpose: 'sign' | 'mandate'; subscriptionId: string }
  | { purpose: 'file'; investorFileId: string }
  | { purpose: 'redemption'; holderId: string; requestId: string }
  | { purpose: 'redemption'; holderId: string; ask: RedemptionAsk }

/**
 * What `core` is asked, or null when the subject is not well formed: an order's or a file's id;
 * a redemption's holder and its request, or its figures read again here.
 */
function bodyOf(s: FaceIdSubject): Record<string, unknown> | null {
  if (s.purpose === 'file') return UUID.test(s.investorFileId) ? s : null
  if (s.purpose !== 'redemption') return UUID.test(s.subscriptionId) ? s : null
  if (!UUID.test(s.holderId)) return null
  if ('requestId' in s)
    return UUID.test(s.requestId)
      ? { purpose: s.purpose, holderId: s.holderId, requestId: s.requestId }
      : null
  const ask = redemptionAsk(s.ask)
  return ask && { purpose: s.purpose, holderId: s.holderId, ...ask }
}

/**
 * Whether a challenge's text is the one `core` gives for this act and this order or file. A
 * redemption's names the keyed digest of its act, which only `core` computes: `core` checks the
 * act again when the proof comes back (`2026-12-01-face-id-proof.md`).
 */
function matches(message: unknown, subject: FaceIdSubject): message is string {
  if (challengeAct(message) !== subject.purpose) return false
  if (subject.purpose === 'redemption') return true
  const id = subject.purpose === 'file' ? subject.investorFileId : subject.subscriptionId
  return (message as string).split(':')[4] === id
}

/**
 * A challenge for one act from the session's device: the text Face ID signs; `core`'s status when
 * it refused the challenge (the act no longer open, the device's 10 an hour), so that the sheet
 * says why (#897); null when none was asked or what came back is not this act's.
 */
export async function challengeFor(subject: FaceIdSubject): Promise<ChallengeAnswer> {
  const body = bodyOf(subject)
  if (!body) return null
  const device = await signingDevice()
  if (!device) return null
  const answer = await investor(`me/devices/${device}/challenges`, 'POST', body)
  if (answer.status >= 400) return answer.status
  const message = answer.body.message
  return answer.status === 201 && matches(message, subject) ? message : null
}

/** What a challenge's request gives: its text, `core`'s refusal status, or nothing. */
export type ChallengeAnswer = string | number | null

/**
 * The confirmation an act sends `core` (`{ method: 'face_id', deviceId, challenge, proof }`),
 * from the challenge's text and the phone's proof; null when the text is not this act's.
 */
export async function faceIdConfirmation(subject: FaceIdSubject, message: string, proof: string) {
  if (!matches(message, subject) || !/^[A-Za-z0-9_-]{43}$/.test(proof)) return null
  const deviceId = await signingDevice()
  if (!deviceId) return null
  const challenge = message.split(':')[5] as string
  return { method: 'face_id' as const, deviceId, challenge, proof }
}
