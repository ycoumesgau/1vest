import { createHmac } from 'node:crypto'
import { and, eq, gt, isNull, sql } from 'drizzle-orm'
import { authorize } from '../access/authorize'
import { isSessionRow } from '../account/sessions'
import { digest, newToken, sameDigest, unseal } from '../auth/secrets'
import type { Database } from '../db/client'
import * as t from '../db/schema'
import {
  atomically,
  invalid,
  notFound,
  type Outcome,
  ok,
  type Refusal,
  Refused,
  tooMany,
} from '../outcome'
import { record, type Tx, type Writer } from '../write'

/**
 * Face ID proved to the server (investor PRD 11.2 rule 2, #393, `2026-12-01-face-id-proof.md`).
 * At activation the shell gives the device a random 32-byte secret, kept in the keychain behind
 * Face ID and here sealed. To confirm an act, the calling session's device asks a challenge for
 * that act on that order or file; after Face ID the shell answers the HMAC-SHA256 of the
 * challenge's message under the secret. The challenge is used once, within two minutes.
 */

/** A challenge is answered within two minutes. */
export const CHALLENGE_SECONDS = 120
/** Challenges asked per phone in an hour, as the codes per order: each writes a row. */
export const CHALLENGES_PER_DEVICE_PER_HOUR = 10

/**
 * What Face ID confirms: an order's signature or mandate, a file's confirmation, and a redemption
 * (#439: her own, or one her adviser prepared), the holder's acts the code by e-mail confirms.
 */
export const FACE_ID_PURPOSES = ['sign', 'mandate', 'file', 'redemption'] as const
export type FaceIdPurpose = (typeof FACE_ID_PURPOSES)[number]

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i

/** 32 bytes in base64 or base64url, padded or not. */
const KEY = /^[A-Za-z0-9+/_-]{43}=?$/

/** The phone's secret as the shell sends it; null when it is not 32 bytes of base64. */
export function readSigningKey(value: unknown): string | null {
  if (typeof value !== 'string' || !KEY.test(value)) return null
  const bytes = Buffer.from(value.replace(/-/g, '+').replace(/_/g, '/'), 'base64')
  return bytes.length === 32 ? bytes.toString('base64url') : null
}

/**
 * The exact text the shell signs: the act, its order or file (a redemption: the keyed digest of
 * its act, so that the proof is computed over the act itself), and the challenge.
 */
export const challengeMessage = (purpose: FaceIdPurpose, subjectId: string, challenge: string) =>
  `1vest:face-id:v1:${purpose}:${subjectId}:${challenge}`

/** The answer to a challenge: HMAC-SHA256 of its message under the phone's secret, base64url. */
export const faceIdProof = (key: string, message: string) =>
  createHmac('sha256', Buffer.from(key, 'base64url')).update(message).digest('base64url')

export type ChallengeInput = {
  purpose?: unknown
  subscriptionId?: unknown
  investorFileId?: unknown
  holderId?: unknown
}

/**
 * What a challenge is for: an order or a file, read by the caller; or a redemption of a holder,
 * with the act it confirms (`redemptionAct`), checked by the redemptions' service before.
 */
export type ChallengeSubject =
  | { purpose: 'sign' | 'mandate'; subscriptionId: string }
  | { purpose: 'file'; investorFileId: string }
  | { purpose: 'redemption'; holderId: string; act: string }

/** The digest of the act a redemption's challenge confirms, as a code is sealed for its act. */
// `act:` keeps it apart from a challenge's own digest: a challenge is base64url, with no colon.
const actDigest = (secret: string, act: string) => digest(secret, 'challenge', `act:${act}`)

/**
 * A challenge for the caller's device: their own live device, the calling session's when the
 * session is a row, with Face ID on and its secret given. The order or file must be one the
 * caller reads. A new challenge spends the device's earlier ones.
 */
export async function requestChallenge(
  db: Database,
  w: Writer,
  deviceId: string,
  input: ChallengeInput,
  secret: string,
): Promise<Outcome<{ challenge: string; message: string; expiresAt: Date }>> {
  if (w.rights.audience !== 'investor' || !UUID.test(deviceId)) return notFound()
  // A redemption's challenge is asked through the redemptions' service, which checks its act.
  const purpose = (['sign', 'mandate', 'file'] as const).find((p) => p === input.purpose)
  if (!purpose) return invalid({ purpose: 'sign|mandate|file|redemption' })
  const subjectId = purpose === 'file' ? input.investorFileId : input.subscriptionId
  const field = purpose === 'file' ? 'investorFileId' : 'subscriptionId'
  if (typeof subjectId !== 'string' || !UUID.test(subjectId)) return invalid({ [field]: 'invalid' })
  const decision =
    purpose === 'file'
      ? await authorize(db, w.rights, 'file.read', { kind: 'investor_file', id: subjectId })
      : await authorize(db, w.rights, 'subscription.read', { kind: 'subscription', id: subjectId })
  // The device is checked first: another phone's challenge is a 404 whatever the order.
  const device = await faceIdDevice(db, w, deviceId)
  if (!device) return notFound()
  if (!device.signingKey) return invalid({ deviceId: 'face_id_off' })
  if (!decision.allowed) return notFound()
  return issueChallenge(
    db,
    w,
    deviceId,
    purpose === 'file'
      ? { purpose, investorFileId: subjectId }
      : { purpose, subscriptionId: subjectId },
    secret,
  )
}

/**
 * The device's check before an act's (#439): her own live device with Face ID on, so another
 * phone is a 404 whatever the act, as `requestChallenge` answers. Null when the device may ask.
 */
export async function deviceRefusal(
  db: Database,
  w: Writer,
  deviceId: string,
): Promise<Refusal | null> {
  if (w.rights.audience !== 'investor' || !UUID.test(deviceId)) return notFound()
  const device = await faceIdDevice(db, w, deviceId)
  if (!device) return notFound()
  return device.signingKey ? null : invalid({ deviceId: 'face_id_off' })
}

/**
 * A challenge for one act of the caller's device, once the act was checked: the device's own,
 * with Face ID on and its secret. Ten an hour a phone; a new one spends the device's earlier ones.
 */
export async function issueChallenge(
  db: Database,
  w: Writer,
  deviceId: string,
  s: ChallengeSubject,
  secret: string,
): Promise<Outcome<{ challenge: string; message: string; expiresAt: Date }>> {
  if (w.rights.audience !== 'investor' || !UUID.test(deviceId)) return notFound()
  const device = await faceIdDevice(db, w, deviceId)
  if (!device) return notFound()
  if (!device.signingKey) return invalid({ deviceId: 'face_id_off' })
  const subjectId =
    s.purpose === 'file'
      ? s.investorFileId
      : s.purpose === 'redemption'
        ? s.holderId
        : s.subscriptionId
  const challenge = newToken()
  const expiresAt = new Date(w.now.getTime() + CHALLENGE_SECONDS * 1000)
  return atomically(db, async (tx) => {
    // Counted under the chain's lock, so a burst cannot pass it.
    const [asked] = await tx
      .select({ n: sql<number>`count(*)::int` })
      .from(t.signingChallenge)
      .where(
        and(
          eq(t.signingChallenge.deviceId, device.id),
          gt(t.signingChallenge.createdAt, new Date(w.now.getTime() - 3_600_000)),
        ),
      )
    if ((asked?.n ?? 0) >= CHALLENGES_PER_DEVICE_PER_HOUR) return tooMany()
    // The holder the act is about, for the reads filtered by holder, as a code's row.
    const [subject] =
      s.purpose === 'redemption'
        ? [{ holderId: s.holderId }]
        : s.purpose === 'file'
          ? await tx
              .select({ holderId: t.investorFile.holderId })
              .from(t.investorFile)
              .where(eq(t.investorFile.id, s.investorFileId))
          : await tx
              .select({ holderId: t.subscription.holderId })
              .from(t.subscription)
              .where(eq(t.subscription.id, s.subscriptionId))
    await tx
      .update(t.signingChallenge)
      .set({ usedAt: w.now })
      .where(and(eq(t.signingChallenge.deviceId, device.id), isNull(t.signingChallenge.usedAt)))
    await tx.insert(t.signingChallenge).values({
      userId: w.rights.userId,
      deviceId: device.id,
      purpose: s.purpose,
      subscriptionId: s.purpose === 'sign' || s.purpose === 'mandate' ? s.subscriptionId : null,
      investorFileId: s.purpose === 'file' ? s.investorFileId : null,
      holderId: s.purpose === 'redemption' ? s.holderId : null,
      actHash: s.purpose === 'redemption' ? actDigest(secret, s.act) : null,
      challengeHash: digest(secret, 'challenge', challenge),
      expiresAt,
      createdAt: w.now,
    })
    // Staff-only, as a code's sending: the act asked, never the challenge.
    await record(tx, w, {
      subjectType:
        s.purpose === 'file'
          ? 'investor_file'
          : s.purpose === 'redemption'
            ? 'holder'
            : 'subscription',
      subjectId,
      holderId: subject?.holderId ?? null,
      action: 'device.face_id_challenge',
      after: { deviceId: device.id, purpose: s.purpose },
      staffOnly: true,
    })
    const named = s.purpose === 'redemption' ? actDigest(secret, s.act) : subjectId
    return ok({ challenge, message: challengeMessage(s.purpose, named, challenge), expiresAt })
  })
}

/**
 * The caller's own live device with Face ID on; when the call comes from a session row, it must
 * be that session's device (#391). A writer whose session is not a row (the demo's scripts, the
 * tests) has no device of its own.
 */
async function faceIdDevice(db: Database, w: Writer, deviceId: string) {
  if (isSessionRow(w.rights.sessionId)) {
    const [session] = await db
      .select({ id: t.session.id })
      .from(t.session)
      .where(
        and(
          eq(t.session.id, w.rights.sessionId),
          eq(t.session.userId, w.rights.userId),
          eq(t.session.deviceId, deviceId),
          isNull(t.session.revokedAt),
        ),
      )
    if (!session) return null
  }
  const [device] = await db
    .select({ id: t.device.id, signingKey: t.device.signingKey })
    .from(t.device)
    .where(
      and(
        eq(t.device.id, deviceId),
        eq(t.device.userId, w.rights.userId),
        eq(t.device.biometricsEnabled, true),
        isNull(t.device.revokedAt),
      ),
    )
  return device ?? null
}

/**
 * Checks Face ID's answer, before the write it confirms: the device as above, a challenge of
 * that device for this act on this order or file, unused and unexpired, and its proof. A wrong
 * proof spends the challenge, kept although the act is refused: it is not tried again. A right
 * one answers the challenge to use up inside the write (`consumeChallenge`), so that a write
 * refused for another reason leaves it to the shell to try again, as a code.
 */
export async function checkFaceId(
  db: Database,
  w: Writer,
  purpose: FaceIdPurpose,
  subjectId: string,
  how: { deviceId?: unknown; challenge?: unknown; proof?: unknown },
  secret: string,
  /** A redemption's act (`redemptionAct`): the challenge must have been asked for that act. */
  act?: string,
): Promise<Outcome<{ challengeId: string }>> {
  if (typeof how.deviceId !== 'string' || !UUID.test(how.deviceId))
    return invalid({ deviceId: 'invalid' })
  const device = await faceIdDevice(db, w, how.deviceId)
  if (!device) return invalid({ deviceId: 'invalid' })
  if (!device.signingKey) return invalid({ deviceId: 'face_id_off' })
  const { challenge, proof } = how
  if (typeof challenge !== 'string' || challenge.length === 0 || challenge.length > 100)
    return invalid({ challenge: 'invalid' })
  if (typeof proof !== 'string' || proof.length === 0 || proof.length > 100)
    return invalid({ proof: 'invalid' })
  if (purpose === 'redemption' && !act) return invalid({ method: 'invalid' })
  const subject =
    purpose === 'file'
      ? eq(t.signingChallenge.investorFileId, subjectId)
      : purpose === 'redemption'
        ? and(
            eq(t.signingChallenge.holderId, subjectId),
            eq(t.signingChallenge.actHash, actDigest(secret, act ?? '')),
          )
        : eq(t.signingChallenge.subscriptionId, subjectId)
  // A secret sealed under a former `AUTH_SECRET` opens no more: Face ID is off until enrolled again.
  let key: string | undefined
  try {
    key = unseal(secret, device.signingKey).k
  } catch {
    return invalid({ deviceId: 'face_id_off' })
  }
  type Checked = { challengeId: string | null; refused?: 'challenge' | 'proof' }
  const checked = await atomically<Checked>(db, async (tx) => {
    const [row] = await tx
      .select({ id: t.signingChallenge.id })
      .from(t.signingChallenge)
      .where(
        and(
          eq(t.signingChallenge.challengeHash, digest(secret, 'challenge', challenge)),
          eq(t.signingChallenge.userId, w.rights.userId),
          eq(t.signingChallenge.deviceId, device.id),
          eq(t.signingChallenge.purpose, purpose),
          subject,
          isNull(t.signingChallenge.usedAt),
          gt(t.signingChallenge.expiresAt, w.now),
        ),
      )
      .for('update')
    if (!row) return ok({ challengeId: null, refused: 'challenge' })
    const named = purpose === 'redemption' ? actDigest(secret, act ?? '') : subjectId
    const expected = faceIdProof(key ?? '', challengeMessage(purpose, named, challenge))
    if (key && sameDigest(proof, expected)) return ok({ challengeId: row.id })
    // The wrong answer is kept: the refusal is the answer, not a rollback.
    await tx
      .update(t.signingChallenge)
      .set({ usedAt: w.now })
      .where(eq(t.signingChallenge.id, row.id))
    return ok({ challengeId: null, refused: 'proof' })
  })
  if (!checked.ok) return checked
  const { challengeId, refused } = checked.value
  return refused || !challengeId
    ? invalid({ [refused ?? 'challenge']: 'invalid' })
    : ok({ challengeId })
}

/**
 * Uses the challenge inside the write it confirms: once only, while unexpired and not replaced
 * by a newer one of the device (`requestChallenge`). Two writes racing on one answer: one only.
 */
export async function consumeChallenge(tx: Tx, challengeId: string | null | undefined, now: Date) {
  if (!challengeId) return
  const used = await tx
    .update(t.signingChallenge)
    .set({ usedAt: now })
    .where(
      and(
        eq(t.signingChallenge.id, challengeId),
        isNull(t.signingChallenge.usedAt),
        gt(t.signingChallenge.expiresAt, now),
      ),
    )
    .returning({ id: t.signingChallenge.id })
  if (used.length === 0) throw new Refused(invalid({ challenge: 'invalid' }))
}

/**
 * How an act was signed, as its timeline line says it (#494): the method, and with Face ID the
 * platform of the phone that signed (`ios` or `android`, #464), so that a page reopened on
 * another device says how the act was signed. Written with the line, never read again later.
 */
export async function signedWith(
  tx: Tx,
  method: 'email_code' | 'face_id',
  deviceId: string | null,
): Promise<{ method: 'email_code' | 'face_id'; platform?: 'ios' | 'android' }> {
  if (method !== 'face_id' || !deviceId) return { method }
  // Face ID is proved on the session's own device (`checkFaceId`), so the device is there.
  const [device] = await tx
    .select({ platform: t.device.platform })
    .from(t.device)
    .where(eq(t.device.id, deviceId))
  // `platform` is one of `PLATFORMS`, checked when the device was registered (#464).
  return device ? { method, platform: device.platform as 'ios' | 'android' } : { method }
}
