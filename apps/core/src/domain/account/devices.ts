import { and, eq, isNull, ne } from 'drizzle-orm'
import { seal } from '../auth/secrets'
import { appSessionEnd } from '../auth/signIn'
import type { Database } from '../db/client'
import * as t from '../db/schema'
import { atomically, forbidden, invalid, notFound, type Outcome, ok } from '../outcome'
import { readSigningKey } from '../signing/face-id'
import { record, type Tx, type Writer } from '../write'
import { isAppAgent, isSessionRow } from './sessions'

/**
 * The mobile shell's device (investor PRD 11.2, MOB-02, INV-103): registered by the investor
 * portal's server when the shell reports its facts over the bridge, with the caller's session.
 * Only a session opened in the app registers one: the call's user agent, forwarded by the portal,
 * and the one the session was opened with both carry `APP_MARKER/`. The device is the session's
 * own (`app.session.device_id`), and ends with it (`endDevicesOf`). A push token belongs to one
 * device: the phone's earlier registrations lose it. A user reads and changes their own devices
 * only; the partner and back-office audiences have none.
 */
export type DeviceInput = {
  platform?: unknown
  label?: unknown
  pushToken?: unknown
  biometrics?: unknown
  /** The phone's secret for Face ID, 32 bytes in base64, given with `biometrics: true` (#393). */
  signingKey?: unknown
}

/** The iPhone and, since the owner's choice of 1 December 2026, Android (#464; MOB-02). */
export const PLATFORMS = ['ios', 'android'] as const

/** Expo's push token, as `expo-notifications` hands it: `ExponentPushToken[…]`. */
const PUSH_TOKEN = /^Expo(nent)?PushToken\[[A-Za-z0-9_-]{10,200}\]$/

/**
 * Reads the fields a write may carry; `undefined` for a field the body leaves out, an `invalid`
 * field for one it gives wrong. The label is the phone's model as the system gives it (« iPhone
 * 15 »), never the device's own name, which often holds a first name (the shell's rule).
 */
function fieldsOf(input: DeviceInput, creating: boolean, secret: string) {
  const wrong: Record<string, string> = {}
  const fields: {
    platform?: string
    label?: string | null
    pushToken?: string | null
    biometricsEnabled?: boolean
    signingKey?: string | null
  } = {}
  if (creating || input.platform !== undefined) {
    if (!(PLATFORMS as readonly unknown[]).includes(input.platform)) wrong.platform = 'invalid'
    else fields.platform = input.platform as string
  }
  if (input.label !== undefined) {
    if (input.label === null) fields.label = null
    else if (
      typeof input.label === 'string' &&
      input.label.trim().length > 0 &&
      input.label.length <= 60
    )
      fields.label = input.label.trim()
    else wrong.label = 'invalid'
  }
  if (input.pushToken !== undefined) {
    if (input.pushToken === null) fields.pushToken = null
    else if (typeof input.pushToken === 'string' && PUSH_TOKEN.test(input.pushToken))
      fields.pushToken = input.pushToken
    else wrong.pushToken = 'invalid'
  }
  if (creating || input.biometrics !== undefined) {
    if (typeof input.biometrics !== 'boolean') wrong.biometrics = 'invalid'
    else fields.biometricsEnabled = input.biometrics
  }
  // Face ID off drops the secret; a secret comes only with Face ID on, and replaces the earlier.
  if (input.signingKey !== undefined) {
    const key = readSigningKey(input.signingKey)
    if (input.biometrics !== true) wrong.signingKey = 'needs_biometrics'
    else if (!key) wrong.signingKey = 'invalid'
    else fields.signingKey = seal(secret, { k: key })
  } else if (fields.biometricsEnabled === false) fields.signingKey = null
  return { fields, wrong }
}

/** The calling session, when it is a row opened in the app and the call comes from it; null otherwise. */
async function appSession(db: Database | Tx, w: Writer, userAgent: string | null) {
  if (!isSessionRow(w.rights.sessionId) || !isAppAgent(userAgent)) return null
  const [session] = await db
    .select({ id: t.session.id, userAgent: t.session.userAgent, deviceId: t.session.deviceId })
    .from(t.session)
    .where(and(eq(t.session.id, w.rights.sessionId), eq(t.session.userId, w.rights.userId)))
  return session && isAppAgent(session.userAgent) ? session : null
}

/** The caller's own device, not revoked. */
const own = (w: Writer, id: string) =>
  and(eq(t.device.id, id), eq(t.device.userId, w.rights.userId), isNull(t.device.revokedAt))

/**
 * A push token now held by `keep`: any other device carrying it is an earlier registration of
 * the same phone. It loses the token, so that a phone gets one push per notice and none of an
 * account no longer signed in on it; the caller's own such device is revoked as well.
 */
async function releaseToken(tx: Tx, w: Writer, token: string | null | undefined, keep: string) {
  if (!token) return
  const taken = await tx
    .update(t.device)
    .set({ pushToken: null })
    .where(
      and(
        eq(t.device.pushToken, token),
        ne(t.device.id, keep),
        ne(t.device.userId, w.rights.userId),
      ),
    )
    .returning({ id: t.device.id, userId: t.device.userId })
  for (const device of taken) {
    await record(tx, w, {
      subjectType: 'user',
      subjectId: device.userId,
      action: 'device.updated',
      after: { deviceId: device.id, push: false, by: 'same_phone' },
      staffOnly: true,
    })
  }
  const revoked = await tx
    .update(t.device)
    .set({ revokedAt: w.now, pushToken: null, biometricsEnabled: false, signingKey: null })
    .where(
      and(
        eq(t.device.pushToken, token),
        ne(t.device.id, keep),
        eq(t.device.userId, w.rights.userId),
        isNull(t.device.revokedAt),
      ),
    )
    .returning({ id: t.device.id })
  for (const device of revoked) {
    await record(tx, w, {
      subjectType: 'user',
      subjectId: w.rights.userId,
      action: 'device.revoked',
      after: { deviceId: device.id, by: 'same_phone' },
      staffOnly: true,
    })
  }
}

/**
 * Registers the app's device for the signed-in investor and makes it the calling session's. A
 * session that already has a live device gets it back, changed by the body (`created: false`).
 */
export async function registerDevice(
  db: Database,
  w: Writer,
  input: DeviceInput,
  userAgent: string | null,
  secret: string,
): Promise<Outcome<{ id: string; created: boolean; sessionEndsAt: Date }>> {
  if (w.rights.audience !== 'investor') return notFound()
  const { fields, wrong } = fieldsOf(input, true, secret)
  if (Object.keys(wrong).length > 0) return invalid(wrong)
  const registered = await atomically<{ id: string; created: boolean }>(db, async (tx) => {
    const session = await appSession(tx, w, userAgent)
    if (!session) return forbidden()
    if (session.deviceId) {
      // The platform is the device's from its birth, as on PATCH.
      const { platform: _platform, ...change } = fields
      const [kept] = await tx
        .update(t.device)
        .set({ ...change, lastSeenAt: w.now })
        .where(own(w, session.deviceId))
        .returning({ id: t.device.id })
      if (kept) {
        await releaseToken(tx, w, fields.pushToken, kept.id)
        await record(tx, w, {
          subjectType: 'user',
          subjectId: w.rights.userId,
          action: 'device.updated',
          after: {
            deviceId: kept.id,
            biometrics: fields.biometricsEnabled,
            signingKey: fields.signingKey === undefined ? undefined : Boolean(fields.signingKey),
            push: Boolean(fields.pushToken),
          },
          staffOnly: true,
        })
        return ok({ id: kept.id, created: false })
      }
    }
    const [made] = await tx
      .insert(t.device)
      .values({
        userId: w.rights.userId,
        platform: fields.platform as string,
        label: fields.label ?? null,
        pushToken: fields.pushToken ?? null,
        biometricsEnabled: fields.biometricsEnabled === true,
        signingKey: fields.signingKey ?? null,
        lastSeenAt: w.now,
      })
      .returning({ id: t.device.id })
    if (!made) throw new Error('device not inserted')
    await tx.update(t.session).set({ deviceId: made.id }).where(eq(t.session.id, session.id))
    await releaseToken(tx, w, fields.pushToken, made.id)
    await record(tx, w, {
      subjectType: 'user',
      subjectId: w.rights.userId,
      action: 'device.registered',
      after: {
        deviceId: made.id,
        platform: fields.platform,
        biometrics: fields.biometricsEnabled === true,
        signingKey: Boolean(fields.signingKey),
      },
      staffOnly: true,
    })
    return ok({ id: made.id, created: true })
  })
  if (!registered.ok) return registered
  // The session now keeps the app's days (#441): the portal keeps its cookie until then.
  const sessionEndsAt = await appSessionEnd(db, w.rights.sessionId)
  if (!sessionEndsAt) throw new Error('session not found')
  return ok({ ...registered.value, sessionEndsAt })
}

/** Changes the push token, Face ID (and its secret) or label of one of the caller's live devices. */
export async function updateDevice(
  db: Database,
  w: Writer,
  id: string,
  input: DeviceInput,
  secret: string,
  userAgent: string | null = null,
): Promise<Outcome<{ id: string }>> {
  if (w.rights.audience !== 'investor') return notFound()
  const { fields, wrong } = fieldsOf({ ...input, platform: undefined }, false, secret)
  if (input.platform !== undefined) wrong.platform = 'read_only'
  if (Object.keys(wrong).length > 0) return invalid(wrong)
  if (Object.keys(fields).length === 0) return invalid({ body: 'nothing_to_change' })
  return atomically(db, async (tx) => {
    // The phone's secret comes from that phone only: the app's session whose device it is,
    // never a browser or another phone of the account (#393).
    if (fields.signingKey) {
      const session = await appSession(tx, w, userAgent)
      if (session?.deviceId !== id) return invalid({ signingKey: 'not_this_device' })
    }
    const [changed] = await tx
      .update(t.device)
      .set({ ...fields, lastSeenAt: w.now })
      .where(own(w, id))
      .returning({ id: t.device.id })
    if (!changed) return notFound()
    await releaseToken(tx, w, fields.pushToken, id)
    await record(tx, w, {
      subjectType: 'user',
      subjectId: w.rights.userId,
      action: 'device.updated',
      after: {
        deviceId: id,
        biometrics: fields.biometricsEnabled,
        signingKey: fields.signingKey === undefined ? undefined : Boolean(fields.signingKey),
        push: fields.pushToken === undefined ? undefined : Boolean(fields.pushToken),
      },
      staffOnly: true,
    })
    return ok({ id })
  })
}

/**
 * INV-103 « Retirer cet appareil », and the shell's sign-out: the device is revoked, its push
 * token dropped, and Face ID no longer confirms anything with it (`checkConfirmation`).
 */
export async function revokeDevice(
  db: Database,
  w: Writer,
  id: string,
): Promise<Outcome<{ id: string }>> {
  if (w.rights.audience !== 'investor') return notFound()
  return atomically(db, async (tx) => {
    const [revoked] = await tx
      .update(t.device)
      .set({ revokedAt: w.now, pushToken: null, biometricsEnabled: false, signingKey: null })
      .where(own(w, id))
      .returning({ id: t.device.id })
    if (!revoked) return notFound()
    await record(tx, w, {
      subjectType: 'user',
      subjectId: w.rights.userId,
      action: 'device.revoked',
      after: { deviceId: id },
      staffOnly: true,
    })
    return ok({ id })
  })
}

/**
 * The calling session's live device, for the portal to draw Face ID's state (`GET /me`):
 * `deviceSigning` once the phone gave its secret, when Face ID can confirm an act (#393).
 */
export async function sessionDevice(
  db: Database,
  rights: { sessionId: string; userId: string },
): Promise<{
  deviceId: string | null
  deviceBiometrics: boolean | null
  deviceSigning: boolean | null
}> {
  const none = { deviceId: null, deviceBiometrics: null, deviceSigning: null }
  if (!isSessionRow(rights.sessionId)) return none
  const [row] = await db
    .select({
      id: t.device.id,
      biometrics: t.device.biometricsEnabled,
      key: t.device.signingKey,
    })
    .from(t.session)
    .innerJoin(
      t.device,
      and(
        eq(t.device.id, t.session.deviceId),
        eq(t.device.userId, t.session.userId),
        isNull(t.device.revokedAt),
      ),
    )
    .where(and(eq(t.session.id, rights.sessionId), eq(t.session.userId, rights.userId)))
  return row
    ? {
        deviceId: row.id,
        deviceBiometrics: row.biometrics,
        deviceSigning: row.biometrics && !!row.key,
      }
    : none
}
